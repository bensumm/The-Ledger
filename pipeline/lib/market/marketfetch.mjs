/* marketfetch.mjs — the ONE node-side fetch layer for the pipeline analysis scripts
   (quote-items.mjs, screen-flip-niches.mjs, watch-positions.mjs, trigger-alerts.mjs; loadMapping is also the shared name/id
   loader for monitor-offers.mjs / add-manual-fill.mjs). DOM-free; pairs with js/quotecore.js (which
   owns ALL the quote/tax/regime MATH — this file only fetches raw inputs and feeds them in).

   Data sources (identical to what the browser app uses in js/market.js + js/state.js):
     - live/series/24h prices : prices.runescape.wiki  /latest /timeseries /24h /mapping
     - GE guide price         : chisel.weirdgloop.org os_dump.json bulk dump
                                (node has no CORS wall, so we can always read the richest
                                 dump directly — same source market.js reaches for first).
   Caching: mapping + guide + the bulk 24h/latest screen inputs are cached under
   pipeline/.cache/ (gitignored) with short TTLs so a session doesn't hammer the API.
   Per-item 5m and 1h series are read from the SQLite archive once it is current to the newest
   published bucket (archive-first, below), so they carry the rows a per-item request would. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { open as openArchive } from './archive.mjs';   // D0: Tier-1 SQLite market archive
import { seriesV1, TS_LOOKBACK, TS_STEP_S } from './series-v1.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CACHE_DIR = path.join(HERE, '..', '..', '.cache'); // pipeline/.cache/ — this file lives in pipeline/lib/ (OR2)
const DAILY_DIR = path.join(CACHE_DIR, 'daily');       // whole-market 1h window archive @6h spacing (regime proxy)
const TS_DIR = path.join(CACHE_DIR, 'ts');             // per-item timeseries cache (screen re-fetch avoidance)
const OB_DIR = path.join(CACHE_DIR, 'outcomes-bands'); // per-item REDUCED historical 5m bands (join-outcomes.mjs; tiny)
const OD_DIR = path.join(CACHE_DIR, 'outcomes-daily'); // per-item REDUCED historical 1h@6h series (YF1 loadHistDaily; tiny)
const MAP_CACHE = path.join(CACHE_DIR, 'mapping.cache.json'); // under pipeline/.cache/ (OR2); shared name<->id loader

export const API = 'https://prices.runescape.wiki/api/v2/osrs';
const MAP_URL = API + '/mapping';
const GUIDE_DUMP = 'https://chisel.weirdgloop.org/gazproj/gazbot/os_dump.json';
export const UA = 'TheCoffer-analysis (bensumm; github.com/bensumm/The-Ledger)';   // no version token: one here only ever lagged APP_VERSION

const DAY = 24 * 3600 * 1000;

function ensureCacheDir() { try { fs.mkdirSync(CACHE_DIR, { recursive: true }); } catch {} }
// read a {ts,data} cache file if younger than ttlMs; else null
function readCache(name, ttlMs) {
  try {
    const p = path.join(CACHE_DIR, name);
    const o = JSON.parse(fs.readFileSync(p, 'utf8'));
    if (o && Date.now() - o.ts < ttlMs) return o.data;
  } catch {}
  return null;
}
function writeCache(name, data) {
  ensureCacheDir();
  try { fs.writeFileSync(path.join(CACHE_DIR, name), JSON.stringify({ ts: Date.now(), data })); } catch {}
}

export async function jget(url) {
  const ctrl = new AbortController(); const to = setTimeout(() => ctrl.abort(), 20000);
  try {
    const r = await fetch(url, { signal: ctrl.signal, headers: { 'user-agent': UA } });
    if (!r.ok) throw new Error('http ' + r.status + ' for ' + url);
    return roundAverages(await r.json());
  } finally { clearTimeout(to); }
}
function roundAverages(j) {
  const d = j && j.data;
  const rows = Array.isArray(d) ? d : (d && typeof d === 'object' ? Object.values(d) : []);
  for (const p of rows) {
    if (!p || typeof p !== 'object') continue;
    if (typeof p.avgHighPrice === 'number') p.avgHighPrice = Math.round(p.avgHighPrice);
    if (typeof p.avgLowPrice === 'number') p.avgLowPrice = Math.round(p.avgLowPrice);
  }
  return j;
}
export const sleep = ms => new Promise(r => setTimeout(r, ms));

// an empty payload is stored only once the bucket has been closed EMPTY_SETTLE_MS: sooner, the wiki answers {} for a bucket it fills later.
export const BUCKET_STEP = { '1h': 3600, '5m': 300 };
export const EMPTY_SETTLE_MS = 120_000;
export const settledAt = (grain, ts, at) => at - (ts + BUCKET_STEP[grain]) * 1000 >= EMPTY_SETTLE_MS;
export const storable = (grain, ts, data, now = Date.now()) => !!data && (Object.keys(data).length > 0 || settledAt(grain, ts, now));

/* --- mapping (id<->name, buy limit). 24h TTL, cache shared with add-manual-fill.mjs.
   Returns { byId:{id:{name,limit}}, resolve(nameOrId)->{id,name}|null } --- */
export async function loadMapping() {
  let arr = null;
  try {
    if (Date.now() - fs.statSync(MAP_CACHE).mtimeMs < DAY) {
      const cached = JSON.parse(fs.readFileSync(MAP_CACHE, 'utf8'));
      // add-manual-fill.mjs writes a flat {id:name} map; we want {id:{name,limit}} — only
      // reuse the cache if it's our richer shape, else refetch to get limits.
      if (cached && typeof cached === 'object' && !Array.isArray(cached)) {
        const sample = cached[Object.keys(cached)[0]];
        if (sample && typeof sample === 'object' && 'name' in sample) return buildMapping(objToArr(cached));
      }
    }
  } catch {}
  try {
    arr = await jget(MAP_URL);
    const rich = {}; for (const it of arr) rich[it.id] = { name: it.name, limit: it.limit ?? null };
    ensureCacheDir(); // MAP_CACHE now lives under .cache/ (OR2) — make sure it exists before writing
    fs.writeFileSync(MAP_CACHE, JSON.stringify(rich));
    return buildMapping(arr);
  } catch (e) {
    // last resort: whatever is on disk (possibly the flat name map)
    try {
      const cached = JSON.parse(fs.readFileSync(MAP_CACHE, 'utf8'));
      return buildMapping(objToArr(cached));
    } catch { throw new Error('mapping unavailable and no cache: ' + (e && e.message || e)); }
  }
}
function objToArr(obj) {
  return Object.entries(obj).map(([id, v]) => (v && typeof v === 'object')
    ? { id: +id, name: v.name, limit: v.limit ?? null }
    : { id: +id, name: v, limit: null });
}
function buildMapping(arr) {
  const byId = {}, byName = {};
  for (const it of arr) { byId[it.id] = { name: it.name, limit: it.limit ?? null }; byName[String(it.name).toLowerCase()] = it.id; }
  return {
    byId,
    resolve(token) {
      const t = String(token).trim();
      if (/^\d+$/.test(t)) { const id = +t; return byId[id] ? { id, name: byId[id].name } : { id, name: '#' + id }; }
      const id = byName[t.toLowerCase()];
      return id ? { id, name: byId[id].name } : null;
    }
  };
}

/* --- GE guide dump (id -> price). 10-min cache. Same parse as js/market.js:
   keys may be item names; the numeric id is o.id. --- */
export async function loadGuide() {
  const cached = readCache('guide.json', 10 * 60 * 1000);
  if (cached) return cached;
  try {
    const raw = await jget(GUIDE_DUMP);
    const g = {};
    for (const k in raw) {
      if (k[0] === '%') continue; const o = raw[k]; if (!o || typeof o !== 'object') continue;
      const id = (+o.id) || (+k); if (!id) continue;
      if (o.price != null) g[id] = o.price;
    }
    writeCache('guide.json', g);
    return g;
  } catch { return readCache('guide.json', Infinity) || {}; }
}

/* --- single-item live inputs (quote-items.mjs / --positions) --- */
export async function fetchLatest(id) { const j = await jget(API + '/latest?id=' + id); return (j.data && (j.data[id] || j.data[String(id)])) || null; }
export async function fetchTsLive(id, step) {
  const lb = TS_LOOKBACK[step];
  if (!lb) throw new Error('fetchTs: unknown step ' + step);
  const j = await jget(API + '/timeseries?id=' + id + '&lookback=' + lb);
  if (j.timestep !== TS_STEP_S[step] || (j.startTimestamp != null && j.startTimestamp % TS_STEP_S[step] !== 0)) {
    const msg = `wiki v2 timestep changed: lookback ${lb} served ${j.timestep}s from ${j.startTimestamp}, expected ${TS_STEP_S[step]}s aligned (item ${id})`;
    process.stderr.write(msg + '\n');
    throw new Error(msg);
  }
  return { rows: j.data || [], liveFrom: j.startTimestamp ?? null };
}
let tsArchive;
let tsShort = 0;
let tailWriter = null;
// @test-only: point the stitch (and, archive-first, the tail fill) at a fixture archive handle (null = live-only).
export function setTsArchive(h) { tsArchive = h; tailWriter = h || null; afCover.clear(); }
export function tsDepthShortCount() { return tsShort; }
function tsHandle() {
  if (tsArchive === undefined) { try { tsArchive = openArchive(undefined, { readonly: true }); } catch (e) { tsArchive = null; process.stderr.write(`series: no archive (${e.message}); per-item series are v2-depth only
`); } }
  return tsArchive;
}
export async function fetchTs(id, step) {
  if (await archiveServes(step)) {
    let r = null;
    try { r = seriesV1(tsHandle(), id, step, [], { liveFrom: Math.floor(Date.now() / 1000) }); } catch { /* per-item below */ }
    if (r) {
      afStats.archive++;
      if (r.short) tsShort++;
      return r.series;
    }
  }
  if (archiveFirst) afStats.live++;
  const { rows, liveFrom } = await fetchTsLive(id, step);
  const r = seriesV1(tsHandle(), id, step, rows, { liveFrom });
  if (r.short) tsShort++;
  return r.series;
}

/* --- Archive-first series, on by default (COFFER_ARCHIVE_FIRST=0 turns it off). fetchTs builds the 5m and 1h
   series from the archive alone when every bulk bucket in the window the per-item request would have served
   (COVER) is stored; older rows come from the archive on either path, so the two can differ only inside that
   window. Missing buckets are bulk-filled first (ensureTail) when tailPlan says the bulk side is cheaper and
   the gap is under TAIL_GAP_CAP; otherwise that step goes per item. The check reruns when a bucket closes, and
   every NEWEST_RETRY_MS while the newest closed bucket is not yet published.
   6h stays per item: many archive-built 6h windows differ from the wiki's by 1gp on a price side (the hourly
   averages are stored rounded), enough to move a regime label that sits on a threshold.
   Side by side: pipeline/experiments/archive-series-parity.mjs. --- */
let archiveFirst = process.env.COFFER_ARCHIVE_FIRST !== '0';
let afItems = 1;
const afCover = new Map();
const afStats = { archive: 0, live: 0, tailFetched: 0, tailMissing: 0, capped: [] };
// @test-only: archive-first switch for fixture tests and the side-by-side comparison.
export function setArchiveFirst(on) { archiveFirst = !!on; afCover.clear(); }
// How many items this process expects to read: the per-item side of tailPlan's comparison.
export function archiveFirstFor(items) { afItems = Math.max(1, items | 0); }
export function archiveFirstStats() { return { on: archiveFirst, ...afStats, capped: [...afStats.capped] }; }
const ARCHIVE_FIRST_STEPS = new Set(['5m', '1h']);
export const COVER = Object.freeze({ '5m': { grain: '5m', span: 24 * 3600 }, '1h': { grain: '1h', span: 7 * 86400 }, '6h': { grain: '1h', span: 30 * 86400 } });
export const TAIL_GAP_CAP = Object.freeze({ '5m': 72, '1h': 48 });
const NEWEST_RETRY_MS = 15_000;
const lastBucket = (grain, nowMs) => Math.floor(nowMs / 1000 / BUCKET_STEP[grain]) * BUCKET_STEP[grain] - BUCKET_STEP[grain];
const lastSettled = (grain, nowMs) => { let t = lastBucket(grain, nowMs); while (!settledAt(grain, t, nowMs)) t -= BUCKET_STEP[grain]; return t; };
function missingBuckets(db, grain, from, to) {
  const step = BUCKET_STEP[grain], out = [];
  for (let t = Math.ceil(from / step) * step; t <= to; t += step) if (!db.hasBucket(grain, t)) out.push(t);
  return out;
}
/* tailPlan → 'none' (covered), 'bulk' (fill the gap) or 'per-item'. Bulk wins a tie: one bulk bucket serves every item. */
export function tailPlan({ missing, items, cap }) {
  if (missing <= 0) return 'none';
  if (missing > cap) return 'per-item';
  return missing <= items ? 'bulk' : 'per-item';
}
/* ensureTail(grain, fromTs) → { missing, fetched }: bulk-fetch each bucket from fromTs to the last complete one
   that the archive lacks, paced like every bulk loader, appended through archive.append. Shared with loadBands
   and loadAll24hRolling. */
export async function ensureTail(grain, fromTs, { db, now = Date.now() } = {}) {
  const missing = missingBuckets(db, grain, fromTs, lastBucket(grain, now));
  let fetched = 0;
  for (const w of missing) {
    let resp = null;
    try { resp = await jget(API + '/' + grain + '?timestamp=' + w); } catch { resp = null; }
    await sleep(70);
    if (!resp || !storable(grain, w, resp.data)) continue;
    try { db.append(grain, Number.isFinite(resp.timestamp) ? resp.timestamp : w, resp.data); fetched++; } catch {}
  }
  return { missing: missing.length, fetched };
}
async function archiveServes(step) {
  try { return archiveFirst && ARCHIVE_FIRST_STEPS.has(step) && !!tsHandle() && await coverReady(step); } catch { return false; }
}
function coverReady(step, now = Date.now()) {
  const { grain, span } = COVER[step], h = tsHandle();
  const last = lastBucket(grain, now), from = last - span + BUCKET_STEP[grain];
  const key = `${step}:${last}:${h.hasBucket(grain, last) ? '' : Math.floor(now / NEWEST_RETRY_MS)}`;
  if (!afCover.has(key)) afCover.set(key, (async () => {
    let gap;
    try { gap = missingBuckets(h, grain, from, last).length; } catch { return false; }
    const cap = TAIL_GAP_CAP[grain];
    const plan = tailPlan({ missing: gap, items: afItems, cap });
    if (plan === 'per-item' && gap > cap) afStats.capped.push(`${step} ${gap}`);
    if (plan === 'bulk') {
      let w = tailWriter, own = false;
      try {
        if (!w) { w = openArchive(); own = true; }
        const r = await ensureTail(grain, from, { db: w, now });
        afStats.tailFetched += r.fetched; afStats.tailMissing += r.missing;
      } catch { return false; } finally { if (own && w) w.close(); }
    }
    try { return missingBuckets(h, grain, from, lastSettled(grain, now)).length === 0; } catch { return false; }
  })());
  return afCover.get(key);
}
/* --- fetchItemInputs(id): latest + 5m, 6h and 1h series, and vol24, for every per-item consumer, with
   polite 60ms spacing. Feeds straight into computeQuote({ ...inp, guide, limit, … }). vol24 is the trailing
   24h rolled up from the 1h series (vol24FromInputs). When the archive served the 1h series its tail is proven
   stored, so a missing newest hour means no trades and the sum stands; otherwise an item the guard rejects
   (too new, or no trade in the last complete hour) gets the warm bulk /24h file, else null. No per-item
   /24h request. A { ts1h } option from a caller is ignored: ts1h is always read. --- */
export async function fetchItemInputs(id) {
  const latest = await fetchLatest(id); await sleep(60);
  const ts5m = await fetchTs(id, '5m'); await sleep(60);
  const ts6h = await fetchTs(id, '6h'); await sleep(60);
  const ts1h = await fetchTs(id, '1h');
  const r = vol24FromInputs({ ts1h, vol24: null });
  let vol24 = r.vol24;
  if (r.volSrc !== 'rolling') {
    const deep = ts1h.length > 0 && ts1h[0].timestamp <= lastCompleteHour() - (ROLL24_HOURS - 1) * 3600;
    if (deep && await archiveServes('1h')) vol24 = rolling24FromTs1h(ts1h);
    else { const warm = readWarmAll24h(); vol24 = (warm && (warm[id] || warm[String(id)])) || null; }
  }
  return { latest, ts5m, ts6h, ts1h, vol24 };
}

/* --- fetchTsCached(id, step, ttlMs): fetchTs with a short-TTL per-item disk cache under .cache/ts/,
   for reads where a few-minutes-stale BUCKETED series is fine. The live book (/latest, and the series
   behind a position verdict) stays on the uncached fetchTs. Prune with pruneCache('ts', …).
   fetchTsCachedAged returns { data, cachedAgeMs }: the served copy's age on a hit, null on a live
   fetch, so a surface can SHOW the staleness (owner ruling: cached is fine if its age is surfaced).
   A step the archive serves skips the disk copy: the cache is only for per-item fallbacks and 6h. --- */
export const TS_TTL_1H = 15 * 60 * 1000;   // the one TTL for a cached 1h series
let tsDirEnsured = false;   // PERF: the TS_DIR mkdir is idempotent — do it ONCE per process, not per call.
export async function fetchTsCachedAged(id, step, ttlMs) {
  if (await archiveServes(step)) return { data: await fetchTs(id, step), cachedAgeMs: null };
  if (!tsDirEnsured) { ensureCacheDir(); try { fs.mkdirSync(TS_DIR, { recursive: true }); } catch {} tsDirEnsured = true; }
  const p = path.join(TS_DIR, id + '-' + step + '.json');
  try { const o = JSON.parse(fs.readFileSync(p, 'utf8')); const age = o ? Date.now() - o.ts : NaN; if (age < ttlMs) return { data: o.data, cachedAgeMs: Math.max(0, age) }; } catch {}
  const data = await fetchTs(id, step);
  try { fs.writeFileSync(p, JSON.stringify({ ts: Date.now(), data })); } catch {}
  return { data, cachedAgeMs: null };
}
export async function fetchTsCached(id, step, ttlMs) { return (await fetchTsCachedAged(id, step, ttlMs)).data; }
export function cachedAgeToken(cachedAgeMs) { return cachedAgeMs == null ? '' : `1h series cached ${Math.floor(cachedAgeMs / 60000)}m ago`; }
/* delete files in a .cache subdir older than maxAgeMs (bounds the ts cache growth) */
export function pruneCache(subdir, maxAgeMs) {
  const dir = path.join(CACHE_DIR, subdir);
  let files = []; try { files = fs.readdirSync(dir); } catch { return; }
  const now = Date.now();
  for (const f of files) {
    try { if (now - fs.statSync(path.join(dir, f)).mtimeMs > maxAgeMs) fs.unlinkSync(path.join(dir, f)); } catch {}
  }
}

/* --- bulk inputs (screen-flip-niches.mjs). 10-min cache; these are the whole-market snapshots. --- */
export const ALL24H_TTL = 10 * 60 * 1000;   // ONE source of the bulk /24h freshness window (loadAll24h + the warm read)
export async function loadAll24h() {
  const cached = readWarmAll24h();
  if (cached) return cached;
  const j = await jget(API + '/24h'); const d = j.data || {};
  writeCache('all24h.json', d); return d;
}
/* SF-3 — warm-ONLY read of the bulk /24h snapshot (the CONVERGENCE layer for the logged liquidity
   `class`). Returns the whole-market { id: {highPriceVolume, lowPriceVolume, …} } map ONLY IF
   all24h.json is present AND within ALL24H_TTL (a recent screen wrote it) — a PURE, SYNCHRONOUS
   FILE READ, ZERO network. Returns null when the cache is cold / stale / absent so the caller keeps
   its already-fetched per-item volume. HARD CONSTRAINT (SF-3): this must NEVER trigger the ~4000-item
   bulk /24h fetch for a 1-item ask — it reuses the readCache path and by construction cannot fetch
   (no `await`/`jget`). readWarmAll24h(dir, ttl, now) is the dir-injectable primitive (fixture-testable
   without the network, mirroring FC1's _fetchCacheGet); loadAll24hWarm() is the production wrapper. */
export function readWarmAll24h(dir = CACHE_DIR, ttlMs = ALL24H_TTL, now = Date.now()) {
  try {
    const o = JSON.parse(fs.readFileSync(path.join(dir, 'all24h.json'), 'utf8'));
    if (o && (now - o.ts) < ttlMs) return o.data;
  } catch {}
  return null;   // cold / stale / absent — caller must NOT fetch (keeps the per-item volume instead)
}
export function loadAll24hWarm() { return readWarmAll24h(); }
export async function loadAllLatest() {
  const cached = readCache('latest.json', 3 * 60 * 1000);
  if (cached) return cached;
  const j = await jget(API + '/latest'); const d = j.data || {};
  writeCache('latest.json', d); return d;
}

/* --- /24h volume — THIS BLOCK IS THE ONE HOME. Every other site points here. -------------
   FACT. Neither /24h endpoint is a trailing-24h source. Both serve a COMPLETE, bit-exact UTC-DAY
   aggregate whose top-level `timestamp` T is that day's START (T % 86400 == 0).
     bulk /24h      T = day start; that day closed 24-48h before the read.
     per-item ?id=  T = bulk T + exactly 24h; that day closed 0-24h before the read.
   Evidence: sum an item's own /1h over [T, T+23h] vs served — 30/30 exact. vs the TRUE trailing
   24h — 4/30. Bulk offset scan, full market: 3767/3767 at offset 0; 414 at -1h, 383 at +1h (thin
   items with empty boundary hours also match, so it is overwhelming, not zero — do not claim 0).
   Do NOT use a ±10% band to identify the window; offset -1h scores 244/247 within ±10%.
   v2 rejects ?id=; nothing reads a per-item day any more (fetchItemInputs rolls vol24 up from the 1h series).

   ⚠⚠ TRAP THAT COST THREE REVIEW ROUNDS. lastCompleteHour() makes the composed trailing window
   coincide with PER-ITEM's served day ONLY during 00:00-01:00 UTC (= 17:00-18:00 PDT, the hour
   these sessions habitually run in). Measured in that hour, composed == per-item endpoint 19/24
   and the wave concluded "per-item is correct, vol24FromInputs is a no-op". Same script one hour
   later: 4/24. CHECK THE CLOCK before concluding the two agree.

   CONSEQUENCE: both corrections do real work. loadAll24hRolling replaces bulk; vol24FromInputs
   moves the per-item number ~23h/day. Any claim that a fallback here "moves no live number" is
   false (measured to -10.2%). Composed EXCEEDS the endpoint about as often as it falls short
   (8/24, up to +56%) — different windows, not truncation.
   The ~10-27x under-report (2026-07-13) is HISTORY; bulk measures ~1.0x vs the day it labels.
   Why the endpoint changed is UNKNOWN — do not invent a mechanism.
   Full retraction history: CHANGELOG 2026-08-10 / 2026-08-11 entries, `a3e08de:PLAN.md` VOL24.

   /5m, /1h, /6h are healthy. Composers that reconstruct the TRUE trailing 24h from /1h:
     • rolling24FromTs1h  — sums an ALREADY-FETCHED per-item /timeseries?1h (zero new fetch).
     • loadAll24hRolling  — walks the last 24 complete bulk /1h?timestamp windows, reusing the
       Tier-1 SQLite 1h archive (check-before-fetch). Emits loadAll24h's per-id shape, so callers
       swap sources with no shape change; avg prices are true VWAPs of the hourly avgs.
       ⚠ THE 24-WINDOW WALK IS NOT AN UNEXAMINED COST — do not "optimise" it into one fetch.
       There is NO single-fetch bulk source of true rolling-24h volume. The tempting one is
       /volumes, and it does not work: one unsplit daily number, ~13h stale, with no hpv/lpv
       split, so it cannot feed the two-sided liquidity gate at all. That was measured and
       rejected before this walk was written.
   `rolling` IS THE SCREEN DEFAULT (since 2026-07-13; --vol-source fallback:'rolling', pinned by
   compose.test.mjs). `--vol-source legacy` is an escape hatch, not the default. */
export const ROLL24_HOURS = 24;
// last COMPLETE 1h bucket start (unix sec); the trailing-24h window is [anchor-23h, anchor].
function lastCompleteHour(now = Date.now()) { return Math.floor(now / 1000 / 3600) * 3600 - 3600; }
// volume-weighted mean of [[avgPrice, vol], …] (skips null price / zero-vol pairs); null if no volume.
function vwap(pairs) {
  let num = 0, den = 0;
  for (const [p, v] of pairs) { if (p == null || !(v > 0)) continue; num += p * v; den += v; }
  return den > 0 ? Math.round(num / den) : null;
}
export function rolling24FromTs1h(ts1h, now = Date.now()) {
  if (!Array.isArray(ts1h) || !ts1h.length) return null;
  const anchor = lastCompleteHour(now);
  const from = anchor - (ROLL24_HOURS - 1) * 3600;
  let hpv = 0, lpv = 0; const hi = [], lo = [];
  for (const p of ts1h) {
    if (!p || !(p.timestamp >= from) || p.timestamp > anchor) continue;
    hpv += p.highPriceVolume || 0; lpv += p.lowPriceVolume || 0;
    hi.push([p.avgHighPrice, p.highPriceVolume || 0]); lo.push([p.avgLowPrice, p.lowPriceVolume || 0]);
  }
  return { highPriceVolume: hpv, lowPriceVolume: lpv, avgHighPrice: vwap(hi), avgLowPrice: vwap(lo) };
}
/* vol24FromInputs(inp, now) → { vol24, volSrc, buckets } — the CORRECTED per-item volume for a quote/watch read.
   Prefers the TRUE trailing 24h composed from the item's IN-HAND 1h series (rolling24FromTs1h, zero new
   fetch: quote COD-4, watch window line). DEGRADES to inp.vol24 (volSrc 'peritem-24h'; fetchItemInputs passes the warm bulk /24h row or null) when that
   series is absent or fails the coverage guard below. Returns computeQuote's vol24 shape, so it is a
   drop-in override that also corrects the pressure ratio + the avgLow24/avgHigh24 dip reference.
   computeQuote itself is untouched (js/quotecore.js is app-imported, byte-identical).
   NOT a no-op: it moves the number ~23h/day. It is a no-op only inside 00:00-01:00 UTC — see the TRAP in
   the ONE HOME block above, which is where every figure about these endpoints lives.
   `volSrc`/`buckets` are DIAGNOSTIC — no production caller reads either (both sites take .vol24 and drop
   the rest); kept for hand-probing a degraded read. check-dead-exports sees exports, not returned fields,
   so nothing catches this automatically. Do not claim callers "judge coverage" on `buckets` until one does. */
export function vol24FromInputs(inp, now = Date.now()) {
  const ts1h = inp && inp.ts1h;
  const fallback = (buckets) => ({ vol24: inp ? (inp.vol24 ?? null) : null, volSrc: 'peritem-24h', buckets });
  if (Array.isArray(ts1h) && ts1h.length) {
    const anchor = lastCompleteHour(now);
    const from = anchor - (ROLL24_HOURS - 1) * 3600;
    let earliest = Infinity, latest = -Infinity, buckets = 0;
    for (const p of ts1h) {
      if (!p || !Number.isFinite(p.timestamp)) continue;
      if (p.timestamp < earliest) earliest = p.timestamp;
      if (p.timestamp > latest) latest = p.timestamp;
      if (p.timestamp >= from && p.timestamp <= anchor) buckets++;
    }
    // Coverage must hold at BOTH ends. `earliest <= from` alone left an END-OF-WINDOW hole: a series
    // reaching far enough back but stopping short of the anchor summed a PARTIAL window while still
    // reporting volSrc:'rolling'. `latest >= anchor` closes it. Pinned by vol24.test.mjs.
    // In practice only the FRONT end binds: /timeseries returns up to 365 points, so `earliest <= from`
    // fails only for a brand-new item (measured n=30: back-end failed 0, front-end 6).
    // DO NOT strengthen to `buckets === 24`. /timeseries OMITS no-trade hours (verified: zero returned
    // points have both volumes 0; up to 350 non-contiguous hour steps in a 365-point series), so a
    // missing interior bucket carries zero volume and the sum is still complete. Every series this guard
    // accepted with <24 in-window buckets was bit-identical to the endpoint, down to one in-window
    // bucket. `buckets === 24` would reject correct sparse thin-item series wholesale.
    // Cost of a false reject is REAL, not free: the fallback is a UTC-day aggregate, measured to -10.2%.
    if (earliest <= from && latest >= anchor) {
      const r = rolling24FromTs1h(ts1h, now);
      if (r && ((r.highPriceVolume || 0) > 0 || (r.lowPriceVolume || 0) > 0)) return { vol24: r, volSrc: 'rolling', buckets };
    }
    return fallback(buckets);
  }
  return fallback(0);   // DEGRADED: whatever inp.vol24 carries
}
export async function loadAll24hRolling({ db } = {}) {
  const cached = readCache('all24h-rolling.json', ALL24H_TTL);
  if (cached) return cached;
  const archive = db || openArchive();
  const ownArchive = !db;
  try {
    const anchor = lastCompleteHour();
    const windows = []; for (let i = 0; i < ROLL24_HOURS; i++) windows.push(anchor - i * 3600);
    await ensureTail('1h', windows.at(-1), { db: archive });   // only the /1h buckets the archive lacks
    // aggregate per item across the 24 windows from the archive (raw obs)
    const acc = {};                                            // id -> {hpv,lpv, hi:[[p,v]], lo:[[p,v]]}
    for (const w of windows) {
      const snap = archive.marketAt('1h', w);
      for (const id in snap) {
        const e = snap[id]; if (!e) continue;
        const a = acc[id] || (acc[id] = { hpv: 0, lpv: 0, hi: [], lo: [] });
        a.hpv += e.highPriceVolume || 0; a.lpv += e.lowPriceVolume || 0;
        a.hi.push([e.avgHighPrice, e.highPriceVolume || 0]); a.lo.push([e.avgLowPrice, e.lowPriceVolume || 0]);
      }
    }
    const out = {};
    for (const id in acc) {
      const a = acc[id];
      out[id] = { highPriceVolume: a.hpv, lowPriceVolume: a.lpv, avgHighPrice: vwap(a.hi), avgLowPrice: vwap(a.lo) };
    }
    writeCache('all24h-rolling.json', out);
    return out;
  } finally {
    if (ownArchive) archive.close();
  }
}

/* --- loadDailyRangeBulk(days, { db, ids }) — the thin marketfetch wrapper over the archive's
   dailyRangeBulk (PLAN-LANE-ADMISSION Chunk A). Reads the whole-market per-item per-DAY intraday
   range (MAX avgHigh / MIN avgLow over each day's /1h buckets) straight from the Tier-1 SQLite
   archive — READ-ONLY, ZERO fetch (unlike loadDaily/loadAll24hRolling, this NEVER backfills; it only
   reads what accrual has already stored). Powers Path-A's intraday-range margin (Chunk C).

   HONESTY (finding #1): full 24/24 hourly coverage only started 2026-07-13, so a `days`-back window
   can silently thin out for its oldest days. This wrapper NEVER assumes `days` of real depth — it
   reports `coverageDays` = the number of days in the window that actually have FULL 24-bucket 1h
   coverage (same pattern as loadDaily's `coverageWindows`). Do NOT hardcode 14 anywhere downstream;
   read coverageDays. `partialDays` is the count of days present but under-covered (<24 buckets).

   Returns { ranges, coverageDays, partialDays, coverage } where ranges is
   { [id]: { [dateKey]: {hi, lo} } } and coverage is { [dateKey]: nBuckets }. Degrades honestly on a
   cold archive: { ranges:{}, coverageDays:0, partialDays:0, coverage:{} }, never throws.
   `db`: reuse an already-open handle (mirrors loadDaily/loadBands); else opened + closed here. --- */
export const FULL_DAY_1H_BUCKETS = 24;   // a UTC day is fully covered when all 24 /1h buckets are stored
// @provisional-api: bulk daily-range loader for Path-A margin; consumed by the ranker at PLAN-LANE-ADMISSION Chunks D+E.
export function loadDailyRangeBulk(days = 14, { db, ids } = {}) {
  const archive = db || openArchive();
  const ownArchive = !db;
  try {
    const sinceTs = Math.floor(Date.now() / 1000) - Math.max(1, days) * 24 * 3600;
    const { ranges, coverage } = archive.dailyRangeBulk({ ids, sinceTs });
    let coverageDays = 0, partialDays = 0;
    for (const d in coverage) {
      if (coverage[d] >= FULL_DAY_1H_BUCKETS) coverageDays++;
      else if (coverage[d] > 0) partialDays++;
    }
    return { ranges, coverageDays, partialDays, coverage };
  } finally {
    if (ownArchive) archive.close();
  }
}

/* --- newest1hAgeHours({ db }) → hours since the newest /1h bucket in the archive, or null if the
   archive holds no /1h data yet (cold clone / :memory: CI). Thin READ-ONLY, ZERO-fetch wrapper over
   archive.newestBucket('1h') (mirrors loadDailyRangeBulk's shape) so the cache-warm guard
   (PLAN-DAEMON-SUBSYSTEM) can ask "how cold are we?" without opening the archive itself. Degrades
   honestly: null on a cold archive (the guard reads null as "cold"), never throws.
   `db`: reuse an already-open handle; else opened + closed here. --- */
// @provisional-api: /1h archive-freshness probe; consumed by the cache-warm module at PLAN-DAEMON-SUBSYSTEM Chunk 4.
export function newest1hAgeHours({ db, now = Date.now() } = {}) { return newestBucketAgeHours('1h', { db, now }); }
export function newest5mAgeHours({ db, now = Date.now() } = {}) { return newestBucketAgeHours('5m', { db, now }); }
function newestBucketAgeHours(grain, { db, now }) {
  const archive = db || openArchive();
  const ownArchive = !db;
  try {
    const ts = archive.newestBucket(grain);
    if (ts == null) return null;
    return (now - ts * 1000) / 3_600_000;
  } finally {
    if (ownArchive) archive.close();
  }
}

/* --- loadBands(hours): whole-market intraday band data for EVERY item, zero per-item
   timeseries calls (chunk 9.1). The wiki /5m endpoint is a bulk whole-market snapshot and
   accepts ?timestamp=<unix, divisible by 300> to fetch a past 5m window. We walk the last
   `hours` of 5m windows, reading each from the Tier-1 SQLite archive (PERF-1, 2026-07-19 —
   migrated off a flat-file-per-day cache under .cache/bands/) when present, else fetching it
   once and appending it. First cold 2h run ≈ 24 bulk calls (~70ms apart); every later run only
   backfills the windows minted since — mirrors loadAll24hRolling's check-before-fetch pattern.

   PERF-1: the old .cache/bands/*.json day-files were read IN FULL (every retained day, up to
   BANDS_RETENTION_DAYS=90) on every single call just to pull the ~24 needed windows — measured at
   45-70% of a whole `/scan` pass's wall time once the cache grew past a couple weeks (359MB / 17
   files at the time of the fix), and only getting worse as it accreted toward the 90d cap. The
   SQLite archive already indexes by (grain, ts) — `marketAt('5m', w)` reads exactly the requested
   window, no linear scan, no retention pruning needed here (archive.mjs `pruneBefore` keeps twelve months; its header lists
   the surfaces that read historical 5m). `loadHistBands` (below) is a SEPARATE
   function with its own per-item reduced cache (.cache/outcomes-bands/) for the outcome-join's
   past-window reconstruction — untouched by this change, do not conflate the two.

   Window alignment (verified live 2026-07-03 against id 560): `latest = floor(now/300)*300 - 300`
   is the last COMPLETE 5m window and equals the last point of /timeseries?timestep=5m; the 24
   windows [latest, latest-300, …] are byte-identical to that series' slice(-24). So the edges
   below == computeQuote's bandLo/bandHi over the same item — that is the mandatory sanity gate.

   Returns { [id]: { bandLo: min avgLowPrice, bandHi: max avgHighPrice, active5m: #windows two-sided
   WITHIN one 5m bucket (display/quality signal), tradedWin: #windows with ANY trade (Bar D density),
   sawLow / sawHigh: did each side print ≥1× across the window (Bar D two-sidedness) } } for every item
   seen in the windows. bandCore (js/flip-niches.mjs) gates on tradedWin + sawLow/sawHigh, not active5m.

   `db`: an already-open archive handle to share (mirrors loadAll24hRolling/loadSnapshot) — when
   omitted, loadBands opens and closes its own. --- */

/* --- Bar E (Ben 2026-07-10) — robustify the band EDGES so a lone flier print can't set bandHi/bandLo.
   robustBand + the three BAND_EDGE_* placeholders now live in js/quotecore.js (app+node shared home,
   Scope B) so the pipeline surfacing path here and the app-facing computeQuote Optimistic column
   robustify off the ONE implementation; re-exported here so callers/tests that import them from this
   module keep working. Doctrine (see the robustBand header in js/quotecore.js): DENSE side (≥
   BAND_EDGE_MIN_SAMPLE prints) → p90 high / p10 low; SPARSE side → raw extremum. SCOPE within this file:
   loadBands (the LIVE surfacing path) uses it; loadHistBands stays RAW min/max on purpose — its job is
   honest historical RECONSTRUCTION for the O1 backtest-join (the real band a trade sat in, flier and
   all), not surfacing. Thresholds are NAMED PLACEHOLDERS pending validation; rawBandLo/rawBandHi kept
   for audit. */
import { robustBand, BAND_EDGE_MIN_SAMPLE, BAND_EDGE_HI_Q, BAND_EDGE_LO_Q } from '../../../js/quotecore.js';
export { robustBand, BAND_EDGE_MIN_SAMPLE, BAND_EDGE_HI_Q, BAND_EDGE_LO_Q };   // re-export: callers/tests import from here

export async function loadBands(hours = 2, { db } = {}) {
  const archive = db || openArchive();
  const ownArchive = !db;
  try {
    const step = 300;
    const now = Math.floor(Date.now() / 1000);
    const latest = Math.floor(now / step) * step - step;       // last complete 5m window
    const nWin = Math.max(1, Math.ceil(hours * 3600 / step));
    const windows = []; for (let i = 0; i < nWin; i++) windows.push(latest - i * step);

    await ensureTail('5m', windows.at(-1), { db: archive });   // only the /5m buckets the archive lacks

    // aggregate per item across the requested windows (matches computeQuote min/max over ts.slice(-24))
    const bands = {};
    for (const w of windows) {
      const snap = archive.marketAt('5m', w);
      for (const id in snap) {
        const e = snap[id]; if (!e) continue;
        let b = bands[id]; if (!b) b = bands[id] = { los: [], his: [], active5m: 0, tradedWin: 0, sawLow: false, sawHigh: false };
        if (e.avgLowPrice)  b.los.push(e.avgLowPrice);   // Bar E: collect each side's prints; robustBand sets the edge below
        if (e.avgHighPrice) b.his.push(e.avgHighPrice);
        const lv = e.lowPriceVolume || 0, hv = e.highPriceVolume || 0;
        if (lv > 0 && hv > 0) b.active5m++;   // both sides in the SAME 5m window (a quality/display signal, no longer the gate)
        if (lv > 0 || hv > 0) b.tradedWin++;  // Bar D DENSITY: any trade this window (one-sided OK)
        if (lv > 0) b.sawLow = true;          // Bar D TWO-SIDEDNESS: each side printed ≥1× across the whole window
        if (hv > 0) b.sawHigh = true;
      }
    }
    // Bar E — set each band's edges from the collected prints (robust p90/p10 on a dense side, raw
    // extremum on a sparse one); rawBandLo/rawBandHi kept for audit. Drop the working arrays.
    for (const id in bands) {
      const b = bands[id];
      const r = robustBand(b.los, b.his);
      b.bandLo = r.bandLo; b.bandHi = r.bandHi; b.rawBandLo = r.rawBandLo; b.rawBandHi = r.rawBandHi;
      delete b.los; delete b.his;
    }
    return bands;
  } finally {
    if (ownArchive) archive.close();
  }
}

/* --- loadDaily(days, stepHours): a BULK multi-day mid-price series for EVERY item, zero per-item
   timeseries calls — the regime-proxy source (Fable's structural fix). The wiki /1h endpoint is a
   bulk whole-market snapshot that ALSO accepts ?timestamp=<unix divisible by 3600> for a past 1h
   window (verified live 2026-07-04 against id 560: a 6h-sampled /1h mid series tracks the real
   per-item /timeseries?timestep=6h mids within ~0.5%, well inside the noise a 3d-vs-14d MEDIAN
   proxy tolerates). We sample one window every `stepHours` over the last `days`.

   D0 RE-POINT: the window store is now the Tier-1 SQLite archive (pipeline/lib/archive.mjs), not the
   old per-UTC-day .cache/daily/*.json files. The archive holds ONLY the RAW /1h observations; the
   {ts, mid} regime-proxy series is DERIVED here via mid1h — byte-identical to the pre-D0 output for
   the same windows, because mid1h is the same reduction over the same inputs (proven: the old cache
   stored mid1h(entry); the DB stores the raw entry and we mid1h it at read time). The pre-D0 reduced
   mids are imported ONCE into the archive's `daily_seed` table (seedDailyFromCache) so the switchover
   keeps ~17d of history. Check-before-fetch (hasDailyWindow) means a fast re-run does ZERO network for
   windows already stored; a fetched window is appended keyed by the API-supplied bucket timestamp.
   Pass { db } to reuse an already-open archive handle (loadSnapshot does); otherwise a handle is
   opened + closed here.

   Returns { [id]: [{ ts, mid }] } ascending by ts — the input shape a regime-drift proxy consumes.
   This is a PROXY for picking the fetch pool; the DISPLAYED regime is still the real per-item
   computeQuote/regimeDrift, and the falling doctrine + rising-confirm remain post-fetch.

   { noFetch }: P3 — assemble the daily mids from ONLY what the archive already holds (raw obs + seed),
   skipping the whole-market /1h backfill. This is the read-only path a surface that must NOT change its
   fetch semantics uses (quote-items.mjs's per-item read feeds it to floorValidator's term structure): zero
   network, degrades to a sparse/empty series when the archive is cold. --- */
export async function loadDaily(days = 17, stepHours = 6, { db, noFetch = false } = {}) {
  const archive = db || openArchive();
  const ownArchive = !db;
  try {
    try { archive.seedDailyFromCache(DAILY_DIR); } catch {}   // one-time migration of the pre-D0 mids
    const HOUR = 3600, step = stepHours * HOUR;
    const now = Math.floor(Date.now() / 1000);
    const lastHour = Math.floor(now / HOUR) * HOUR - HOUR;      // last complete 1h window
    const latest = Math.floor(lastHour / step) * step;         // align to the step grid (stable windows across runs)
    const nWin = Math.max(1, Math.ceil(days * 24 / stepHours));
    const windows = []; for (let i = 0; i < nWin; i++) windows.push(latest - i * step);

    // backfill only the windows the archive lacks (raw obs OR seed); bulk /1h once each, append RAW.
    // noFetch (read-only) skips this loop entirely — assemble from whatever is already stored.
    for (const w of noFetch ? [] : windows) {
      if (archive.hasDailyWindow(w)) continue;                  // check-before-fetch ⇒ no wasted network
      let resp = null;
      try { resp = await jget(API + '/1h?timestamp=' + w); } catch { resp = null; }
      await sleep(70);
      if (!resp || !storable('1h', w, resp.data)) continue;
      const bts = Number.isFinite(resp.timestamp) ? resp.timestamp : w;  // grid-aligned past window ⇒ bts === w
      try { archive.append('1h', bts, resp.data); } catch {}
    }

    // assemble per-item ascending {ts, mid} series from the archive (raw-derived + seed union)
    const series = {};
    const asc = [...windows].sort((a, b) => a - b);
    let coverageWindows = 0;
    for (const w of asc) {
      const mids = archive.dailyMidsAt(w);
      if (!mids || Object.keys(mids).length === 0) continue;
      coverageWindows++;
      for (const id in mids) (series[id] || (series[id] = [])).push({ ts: w, mid: mids[id] });
    }
    // coverageWindows (distinct requested windows present) lets the caller detect a cold archive
    return { series, coverageWindows };
  } finally {
    if (ownArchive) archive.close();
  }
}

/* --- loadHistBands(reqs, hours): the trailing `hours` 5m band for a SET of (item, endUnix)
   requests, sourced from the historical whole-market /5m?timestamp bulk endpoint (the ONLY way to
   read a PAST 5m window — per-item /timeseries?5m only reaches ~30h back). Powers join-outcomes.mjs's
   "band percentile at trade placement" enrichment: same basis as computeQuote's bandLo/bandHi
   (min avgLowPrice / max avgHighPrice over the last `hours`), evaluated AS OF each placement time.

   Efficiency + disk discipline: each distinct 5m window is fetched ONCE (whole-market), and while
   we have that snapshot we extract EVERY requested item from it, persisting only the REDUCED
   per-item datum {lo,hi,lv,hv} under .cache/outcomes-bands/<id>.json (a few KB/item — NOT the
   ~1.5MB whole snapshots loadBands keeps). RAM stays flat (one snapshot at a time). A window with
   no entry for an item is cached as null (item didn't trade) so it is never re-fetched for that item.

   reqs: [{ id, endUnix }]. Returns an array aligned to reqs:
     { bandLo, bandHi, active5m, tradedWin, sawLow, sawHigh, loVol, hiVol, nWin, covered }
   covered = how many of the nWin windows were resolvable (present in the archive or fetched);
   covered < nWin ⇒ the /5m history for that window is gone (see FILLS-PIPELINE.md retention note). --- */
export async function loadHistBands(reqs, hours = 2) {
  ensureCacheDir();
  try { fs.mkdirSync(OB_DIR, { recursive: true }); } catch {}
  const step = 300;
  const nWin = Math.max(1, Math.ceil(hours * 3600 / step));
  const align = t => Math.floor(t / step) * step;
  const ids = new Set(reqs.map(r => r.id));

  // load reduced per-item caches
  const store = new Map();                                   // id -> { window: {lo,hi,lv,hv}|null }
  for (const id of ids) { let s = {}; try { s = JSON.parse(fs.readFileSync(path.join(OB_DIR, id + '.json'), 'utf8')); } catch {} store.set(id, s); }

  // per-req trailing window list; collect the windows still missing for ANY requested item
  const reqWindows = reqs.map(r => { const latest = align(r.endUnix); const ws = []; for (let i = 0; i < nWin; i++) ws.push(latest - i * step); return ws; });
  const missing = new Set();
  reqs.forEach((r, idx) => { const s = store.get(r.id); for (const w of reqWindows[idx]) if (s[w] === undefined) missing.add(w); });

  // fetch each missing window once; extract EVERY item-of-interest present, cache reduced
  const dirty = new Set();
  const windows = [...missing].sort((a, b) => b - a);
  for (const w of windows) {
    let data = null;
    try { data = (await jget(API + '/5m?timestamp=' + w)).data || {}; } catch { data = null; }
    await sleep(70);
    for (const id of ids) {
      const s = store.get(id);
      if (s[w] !== undefined) continue;
      const e = data ? (data[id] || data[String(id)]) : null;
      // data===null (fetch failed) → leave undefined so a later run can retry; else cache datum|null
      if (data === null) continue;
      s[w] = e ? { lo: e.avgLowPrice ?? null, hi: e.avgHighPrice ?? null, lv: e.lowPriceVolume || 0, hv: e.highPriceVolume || 0 } : null;
      dirty.add(id);
    }
  }
  for (const id of dirty) { try { fs.writeFileSync(path.join(OB_DIR, id + '.json'), JSON.stringify(store.get(id))); } catch {} }

  // aggregate the band per request (same min-low / max-high basis as computeQuote's 2h band).
  // Bar E note: this RECONSTRUCTION path stays RAW min/max on purpose (the real band a historical
  // trade sat in, flier and all — the O1 backtest-join needs the actual band, not the surfacing-robust one).
  return reqs.map((r, idx) => {
    const s = store.get(r.id);
    let bandLo = null, bandHi = null, active5m = 0, tradedWin = 0, sawLow = false, sawHigh = false, loVol = 0, hiVol = 0, covered = 0;
    for (const w of reqWindows[idx]) {
      const d = s[w]; if (d === undefined) continue; covered++;
      if (!d) continue;
      if (d.lo) bandLo = bandLo == null ? d.lo : Math.min(bandLo, d.lo);
      if (d.hi) bandHi = bandHi == null ? d.hi : Math.max(bandHi, d.hi);
      loVol += d.lv; hiVol += d.hv;
      if (d.lv > 0 && d.hv > 0) active5m++;
      if (d.lv > 0 || d.hv > 0) tradedWin++;
      if (d.lv > 0) sawLow = true;
      if (d.hv > 0) sawHigh = true;
    }
    return { bandLo, bandHi, active5m, tradedWin, sawLow, sawHigh, loVol, hiVol, nWin, covered };
  });
}

/* --- loadHistDaily(reqs, days, stepHours): the PAST-ANCHORED sibling of loadHistBands (YF1). For a
   SET of (item, endUnix) requests it reconstructs the trailing `days` 6h-sampled series ENDING at
   each endUnix — the exact `[{avgLowPrice, avgHighPrice, timestamp}]` shape regimeDrift()/phase()
   consume — sourced from the historical whole-market /1h?timestamp bulk endpoint (the ONLY way to
   read a PAST 1h window; per-item /timeseries has no timestamp param). This is what lets
   lib/range-position.mjs classify regime + phase AS OF a fill, not just now.

   Same disk discipline as loadHistBands: each distinct 6h window (aligned to the step grid so
   nearby reqs share windows) is fetched ONCE whole-market, every requested item extracted from it,
   only the reduced per-item datum {lo,hi} persisted under .cache/outcomes-daily/<id>.json. A window
   with no entry for an item is cached as null so it is never re-fetched. Past windows are immutable.

   reqs: [{ id, endUnix }]. Returns an array aligned to reqs, each an ASCENDING points list
   [{ avgLowPrice, avgHighPrice, timestamp }] (windows with no trade for that item are dropped). --- */
export async function loadHistDaily(reqs, days = 17, stepHours = 6) {
  ensureCacheDir();
  try { fs.mkdirSync(OD_DIR, { recursive: true }); } catch {}
  const step = stepHours * 3600;                              // 6h = 21600, divisible by 3600 (grid-legal for /1h?timestamp)
  const nWin = Math.max(2, Math.ceil(days * 24 / stepHours));
  const align = t => Math.floor(t / step) * step;
  const ids = new Set(reqs.map(r => r.id));

  const store = new Map();                                    // id -> { window: {lo,hi}|null }
  for (const id of ids) { let s = {}; try { s = JSON.parse(fs.readFileSync(path.join(OD_DIR, id + '.json'), 'utf8')); } catch {} store.set(id, s); }

  const reqWindows = reqs.map(r => { const latest = align(r.endUnix); const ws = []; for (let i = 0; i < nWin; i++) ws.push(latest - i * step); return ws; });
  const missing = new Set();
  reqs.forEach((r, idx) => { const s = store.get(r.id); for (const w of reqWindows[idx]) if (s[w] === undefined) missing.add(w); });

  const dirty = new Set();
  for (const w of [...missing].sort((a, b) => b - a)) {
    let data = null;
    try { data = (await jget(API + '/1h?timestamp=' + w)).data || {}; } catch { data = null; }
    await sleep(70);
    for (const id of ids) {
      const s = store.get(id);
      if (s[w] !== undefined) continue;
      if (data === null) continue;                            // fetch failed → leave undefined for a later retry
      const e = data[id] || data[String(id)];
      s[w] = e ? { lo: e.avgLowPrice ?? null, hi: e.avgHighPrice ?? null } : null;
      dirty.add(id);
    }
  }
  for (const id of dirty) { try { fs.writeFileSync(path.join(OD_DIR, id + '.json'), JSON.stringify(store.get(id))); } catch {} }

  return reqs.map((r, idx) => {
    const s = store.get(r.id);
    const pts = [];
    for (const w of [...reqWindows[idx]].sort((a, b) => a - b)) {
      const d = s[w]; if (!d) continue;
      if (d.lo == null && d.hi == null) continue;
      pts.push({ avgLowPrice: d.lo, avgHighPrice: d.hi, timestamp: w });
    }
    return pts;
  });
}

/* --- loadSnapshot({ db, budgetIds }): the Pipeline-v2 (D0) per-pass CONTEXT. ONE immutable
   object describing the whole market AS OF one instant, composed ENTIRELY from the existing loaders
   (loadMapping / loadGuide / loadAll24h / loadAllLatest) — this function changes NO loader behavior,
   it just gathers them into a frozen context and, as a side effect, PASSIVELY ACCRUES the Tier-1
   archive: it appends the current bulk /1h and /5m buckets (the only endpoints we archive; keyed by
   the API-supplied bucket timestamp) using check-before-fetch, so a running watch loop that calls
   loadSnapshot each tick grows P6's backtest history at zero marginal fetch on an already-stored
   bucket. /latest is Tier-0 only and is NEVER archived (no idempotent bucket key).

   Shape (P0 will consume it — D0 only BUILDS it):
     { ts, latest, v24, mapping, guide, archive, series(id) }
   - ts        : Date.now() at pass start (the pass instant every derivation anchors to)
   - latest    : whole-market /latest map { id: {high,low,highTime,lowTime} } (loadAllLatest)
   - v24       : whole-market /24h map (loadAll24h)
   - mapping   : the id<->name/limit mapping (loadMapping)
   - guide     : id -> GE guide price (loadGuide)
   - archive   : the open Tier-1 handle (Tier-1 term structure / seriesFor reads)
   - series(id): memoized Tier-2 per-item read (fetchItemInputs) — BUDGETED to `budgetIds`; an id not
                 in the budget returns null so a caller can't accidentally fan out a whole-market
                 per-item fetch through the context.
   The caller owns the archive lifecycle when it passes `db`; otherwise loadSnapshot opens one and
   leaves it open (a per-pass context is short-lived; close via ctx.archive.close() when done). --- */
export async function loadSnapshot({ db, budgetIds = [] } = {}) {
  const ts = Date.now();
  const mapping = await loadMapping();
  const guide = await loadGuide();
  const v24 = await loadAll24h();
  const latest = await loadAllLatest();
  const archive = db || openArchive();

  // passively accrue Tier-1: append the current COMPLETE bulk /1h and /5m buckets (check-before-fetch).
  for (const grain of ['5m', '1h']) {
    try {
      const probe = await jget(API + '/' + grain);            // latest complete bucket + its API timestamp
      const bts = Number.isFinite(probe && probe.timestamp) ? probe.timestamp : null;
      if (bts != null && storable(grain, bts, probe.data) && !archive.hasBucket(grain, bts)) archive.append(grain, bts, probe.data);
    } catch {}
  }

  const budget = new Set((budgetIds || []).map(Number));
  const seriesCache = new Map();
  async function series(id) {
    const n = Number(id);
    if (!budget.has(n)) return null;                           // Tier-2 is budgeted — never a blind fan-out
    if (seriesCache.has(n)) return seriesCache.get(n);
    // Cache the in-flight PROMISE, not the resolved value (chunk 5): two concurrent series(n) calls
    // for the same id would both miss a value-cache and double-fetch. A rejection is evicted so a
    // later call can retry (matches the old resolved-value cache's fail-and-retry behavior).
    const p = fetchItemInputs(n);
    seriesCache.set(n, p);
    p.catch(() => { if (seriesCache.get(n) === p) seriesCache.delete(n); });
    return p;
  }

  return Object.freeze({ ts, latest, v24, mapping, guide, archive, series });
}
