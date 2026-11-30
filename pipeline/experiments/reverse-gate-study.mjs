#!/usr/bin/env node
/**
 * reverse-gate-study.mjs — is the reverse-flip lane's `invertedRegimeGate` (js/reverseflip.mjs) rejecting
 * the WRONG shapes? A read-only replay of the lane's own decision over the 1h/5m market archive.
 *
 * WHAT THE GATE IS FOR (from the folded plan, `git show de5bb97^:PLAN-REVERSE-FLIP.md`, "Regime asymmetry"
 * + Ruling §7, and the RF1 CHANGELOG entry). The lane sells an OWNED keep into the peak and rebuys it at the
 * dip. `rising` → REJECT because "sell now, rebuy at a HIGHER floor tomorrow; the cycle loses money by
 * construction" — i.e. the gate assumes a rising shape CONTINUES over the rebuy horizon. `elevated` → REJECT
 * in code ("same buy-back-higher risk"), although the plan table calls elevated "good to SELL" and Ruling §7
 * said "sell-side OK but flag the rebuy leg" (a caution, not a reject) — code and ruling already disagree.
 * The plan itself says the magnitude is unmeasured ("a heuristic, not a proven edge"). So the TESTABLE claim
 * is: a cycle started on a rising/elevated shape has LOWER expected after-tax value (rebuy below break-even
 * less likely, forced rebuy dearer) than one started on a passed shape. "Inverted" means the data say the
 * opposite: rejected shapes carry HIGHER EV per opportunity than the passed ones.
 *
 * ── PRE-REGISTERED DESIGN AND DECISION RULE (written 2026-11-30 BEFORE the first run) ────────────────────
 * Decision points. Every item in the universe, every 6h (UTC 00/06/12/18) from 2026-07-25 (5m archive
 * from 07-09 + a 15-day 1h warmup) to archive end minus the horizon + 1d. Era by decision time:
 * PRE < 2026-09-30 local ≤ POST.
 * What the lane would show at t (production code, not reimplemented):
 *   shape     — richFrom1h's recipe re-run with now=t: the 365 1h rows ending at t → windowStats(nights 28,
 *               full day, completed days only) → daily mid → termStructure → classifyTrajectory. <6 days →
 *               'unknown' (trajectoryFrom1h returns null → the gate's caution).
 *   sellRef   — computeQuote(...).optSell ?? quickSell; rebuyRef = optBuy ?? quickBuy. `latest` = the most
 *               recent 5m avgHigh/avgLow at or before t (≤6h old, else no decision); ts5m = 5m rows in
 *               (t−2h, t]; ts6h = aggregate1hTo6h of the prior 90 days' 1h rows, completed local days only
 *               (regimeDrift reads windowStats with the wall-clock now, so the cut is applied here);
 *               vol24 = Σ of the 24 1h rows before t.
 *   gate      — the real reverseFlipGate({trajectory, sellRef, rebuyRef, sellLegVol, rebuyLegVol}).
 *               Non-regime part = reverseFlipGate with trajectory:'flat' (regime pass). An arm SURFACES a
 *               point iff its regime decision ≠ reject AND the non-regime part ≠ reject.
 * Arms (surfaced set; caution still surfaces, so "rising → caution" and "no gate" surface the same set):
 *   CUR  — production: rising, elevated rejected.
 *   R7   — Ruling §7 literal: elevated → caution (surfaced), rising rejected.
 *   PROP — elevated → pass, rising → caution (= NONE for the surfaced set).
 * Outcome per surfaced point, per unit, as a FRACTION OF S (primary; gp is descriptive):
 *   S = sellRef, BE = S − tax(S) (canonical js/money-math.js tax()).
 *   Sell leg fills iff some 1h avgHighPrice ≥ S in (t, t+24h] (an hourly AVERAGE ≥ S implies a trade ≥ S —
 *   conservative). No fill → outcome 0 (nothing happened; still counts as a surfaced opportunity).
 *   Rebuy bid B (PRIMARY) = 0.97·S (the lane's own REVERSE_MIN_SWING_PCT lap). Fills iff some 1h avgLowPrice
 *   ≤ B within H after the sell-fill hour → r = (S − tax(S) − B)/S. Never fills → forced rebuy at the
 *   horizon: the last 1h avgHighPrice in the final 24h of H (instant-buy cost; fallback avgLow, then no
 *   outcome) → r = (S − tax(S) − P_H)/S, which is negative whenever P_H > BE. Baseline = holding = 0.
 *   PRIMARY horizon H = 14d (reconstruct.mjs SHORT_MAX_AGE_DAYS, the book's undeclared-short settle).
 *   Sensitivity (descriptive, decides nothing): H = 7d; B = 0.95·S; B = BE − 1 (rebuy just under break-even).
 * Statistic. EV_arm = mean r over the arm's surfaced points. Uncertainty: bootstrap over DECISION DAYS
 *   (all items' points on a local day resampled together), 4,000 draws, seeded mulberry32(20261130); the
 *   arms are recomputed on the same draw, so D = EV_PROP − EV_CUR is paired by draw. Because H spans 14
 *   days, adjacent days share outcome windows: a 14-day MOVING-BLOCK bootstrap is ALSO reported, and the
 *   decision uses the WIDER of the two CIs.
 * PASS (change the gate to PROP): D > 0 with the 95% CI excluding 0 in BOTH eras, AND the incremental set
 *   (points PROP surfaces that CUR rejects) has EV > 0 with CI excluding 0 in both eras.
 * REFUTE "inverted" (the gate does what it is for): D < 0 with CI excluding 0 in both eras, OR the
 *   incremental set's EV CI lies entirely below 0 in both eras.
 * Otherwise INCONCLUSIVE (no change on this evidence). Same rule applied to R7 vs CUR, reported second.
 * UNDERPOWERED: an era whose incremental set spans < 30 distinct decision days cannot satisfy PASS.
 * DIFFERENT-SOURCE ARM (rule 11): Ben's actual keep sells (positions.json closed banked:true /
 *   keepRoundTrip, settled[] aged-out shorts, reverse-flip-state.json open cycles) — real S and real t, shape
 *   computed at t, the same outcome rules. n ≈ a dozen: DESCRIPTIVE ONLY, decides nothing, reported per row.
 * Everything else (per-shape tables, gp, sensitivity, rebuy-completion rates) is DESCRIPTIVE.
 * ─────────────────────────────────────────────────────────────────────────────────────────────────────────
 * POST-HOC (added after run 1, 2026-11-30; NOT part of the pre-registered rule). Run 1 showed the forced
 * rebuy price (one hour's avgHigh) picks up junk prints (a 52k item "rebought" at ~1.4m, r = −2605%), and the
 * means are outlier-driven. `--robust-forced` prices the forced rebuy at the median hourly mid of the final
 * 24h instead. Its verdict line is a robustness check on the pre-registered one, never a replacement. The
 * per-shape forward-drift table (median 24h mid at t+13..14d vs t−1d..t) is the gate's MECHANISM check
 * ("does a rising shape keep rising?") — descriptive.
 *
 * Universe. The lane's real pool is owned-items.json `keep` (25 items, skip-worktree'd locally) — reported as
 * its own sub-table — plus a broad "owned-like" universe: mapping limit ≤ 70 (gear-like), median 1h mid over
 * the archive ≥ 1m, and 1h rows on ≥ 50% of archive hours.
 *
 * HONESTY. Touch proxies on hourly averages (no queue, competition, partial fill) — fill rates are upper
 * bounds for the sell leg's exact level and lower bounds for the rebuy (an average hides the hour's low).
 * Decision points overlap heavily (6h cadence, 14d horizon, correlated items): effective n ≈ the number of
 * non-overlapping 14-day blocks per era (single digits), which the block bootstrap approximates. One archive,
 * one season per era. The lane surfaces to Ben, who picks timing (the tool holds state, Ben drives timing),
 * so "every surfaced point" is a population proxy, not his decisions — the real-sell arm is the check.
 *
 * Reads the archive READ-ONLY; writes nothing the pipeline reads. `--json <path>` dumps the point table.
 * Run: `node pipeline/experiments/reverse-gate-study.mjs [--json out.json] [--limit N] [--robust-forced]`
 */
import { pathToFileURL } from 'node:url';
import * as path from 'node:path';
import * as fs from 'node:fs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', '..');
const imp = rel => import(pathToFileURL(path.join(ROOT, rel)).href);

const { open } = await imp('pipeline/lib/market/archive.mjs');
const { archiveSeries, aggregate1hTo6h } = await imp('pipeline/lib/market/archive-series.mjs');
const { windowStats } = await imp('js/windowread.mjs');
const { termStructure } = await imp('js/termstructure.mjs');
const { computeQuote } = await imp('js/quotecore.js');
const { reverseFlipGate, invertedRegimeGate, REVERSE_MIN_SWING_PCT } = await imp('js/reverseflip.mjs');
const { tax } = await imp('js/money-math.js');

const args = process.argv.slice(2);
const argv = k => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const JSON_OUT = argv('--json');
const ROBUST = args.includes('--robust-forced');   // POST-HOC (after run 1): forced rebuy = median hourly mid of the final 24h
const LIMIT = argv('--limit') ? Number(argv('--limit')) : Infinity;

const H = 3600, DAY = 86400;
const START = Date.parse('2026-07-25T00:00:00Z') / 1000;
const ERA = new Date(2026, 8, 30).getTime() / 1000;          // 2026-09-30 00:00 local
const HORIZONS = [14, 7];
const BOOT_N = 4000, SEED = 20261130, BLOCK_DAYS = 14;
const UNI_LIMIT_MAX = 70, UNI_MIN_MID = 1_000_000, UNI_MIN_COVER = 0.5;

const lowerBound = (a, ts) => { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m].timestamp < ts) lo = m + 1; else hi = m; } return lo; };
const median = a => { const s = a.filter(v => v != null && Number.isFinite(v)).sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
const mean = a => a.length ? a.reduce((s, v) => s + v, 0) / a.length : NaN;
const localDay = ts => { const d = new Date(ts * 1000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const localMidnight = ts => { const d = new Date(ts * 1000); d.setHours(0, 0, 0, 0); return d.getTime() / 1000; };

/* the lane's shape at t: richFrom1h's recipe (warm-term-structure.mjs) with now = t */
function shapeAt(h1, t) {
  const i1 = lowerBound(h1, t - H + 1), i0 = lowerBound(h1, t - 365 * H);
  const slice = h1.slice(i0, i1);
  if (!slice.length) return 'unknown';
  const ws = windowStats(slice, { nights: 28, wStart: 0, wEnd: 0, now: new Date(t * 1000) });
  if (!ws || !ws.days || ws.days.length < 6) return 'unknown';
  const N = ws.days.length;
  const series = ws.days.map(([, n], i) => ({ ts: t - (N - 1 - i) * DAY, mid: (n.low != null && n.hi != null) ? (n.low + n.hi) / 2 : (n.low != null ? n.low : n.hi) }));
  const rich = termStructure(series, { now: t });
  return rich && rich.hasData !== false && rich.trajectory ? rich.trajectory.shape : 'unknown';
}

/* the lane's sell/rebuy refs at t via the production computeQuote */
function quoteAt(h1, m5, t) {
  const j1 = lowerBound(m5, t - 300 + 1);
  let lt = null;
  for (let k = j1 - 1; k >= 0 && m5[k].timestamp > t - 6 * H; k--) {
    const r = m5[k];
    if (!lt) lt = { high: null, low: null, highTime: null, lowTime: null };
    if (lt.high == null && r.avgHighPrice != null) { lt.high = r.avgHighPrice; lt.highTime = r.timestamp; }
    if (lt.low == null && r.avgLowPrice != null) { lt.low = r.avgLowPrice; lt.lowTime = r.timestamp; }
    if (lt.high != null && lt.low != null) break;
  }
  if (!lt || lt.high == null || lt.low == null) return null;
  const ts5m = m5.slice(lowerBound(m5, t - 2 * H + 1), j1);
  const cut = localMidnight(t);
  const ts6h = aggregate1hTo6h(h1.slice(lowerBound(h1, t - 90 * DAY), lowerBound(h1, cut)));
  const i1 = lowerBound(h1, t - H + 1);
  const last24 = h1.slice(lowerBound(h1, t - 24 * H), i1);
  const vol24 = { highPriceVolume: last24.reduce((s, r) => s + (r.highPriceVolume || 0), 0), lowPriceVolume: last24.reduce((s, r) => s + (r.lowPriceVolume || 0), 0) };
  const row = computeQuote({ latest: lt, ts5m, ts6h, vol24, guide: null, limit: null, held: true, now: t * 1000 });
  const sellRef = row.optSell ?? row.quickSell ?? null, rebuyRef = row.optBuy ?? row.quickBuy ?? null;
  if (sellRef == null || rebuyRef == null) return null;
  return { sellRef, rebuyRef, sellLegVol: vol24.highPriceVolume, rebuyLegVol: vol24.lowPriceVolume };
}

/* median of hourly mids over (from, to] — the robust level used post-hoc and for the forward-drift diagnostic */
function midMedian(h1, from, to) {
  const v = [];
  for (let k = lowerBound(h1, from + 1); k < h1.length && h1[k].timestamp <= to; k++) { const r = h1[k]; const m = (r.avgHighPrice != null && r.avgLowPrice != null) ? (r.avgHighPrice + r.avgLowPrice) / 2 : (r.avgHighPrice ?? r.avgLowPrice); if (m != null) v.push(m); }
  return median(v);
}

/* forced rebuy price at `end`: the last 1h avgHigh in (end-24h, end], else avgLow */
function forcedPrice(h1, end) {
  const top = lowerBound(h1, end + 1) - 1;
  if (ROBUST) return midMedian(h1, end - 24 * H, end);
  for (const f of ['avgHighPrice', 'avgLowPrice']) for (let k = top; k >= 0 && h1[k].timestamp > end - 24 * H; k--) if (h1[k][f] != null) return h1[k][f];
  return null;
}

/* one cycle: sell S within 24h of t, rebuy bid B within hz days of the fill, else forced rebuy at hz */
function outcome(h1, t, S, B, hz, { sellAlreadyFilled = false } = {}) {
  let f = sellAlreadyFilled ? t : null;
  if (f == null) for (let k = lowerBound(h1, t); k < h1.length && h1[k].timestamp < t + 24 * H; k++) if (h1[k].avgHighPrice != null && h1[k].avgHighPrice >= S) { f = h1[k].timestamp; break; }
  if (f == null) return { sold: false, r: 0, gp: 0 };
  const end = f + hz * DAY;
  if (!h1.length || h1[h1.length - 1].timestamp < end) return null;
  for (let k = lowerBound(h1, f + 1); k < h1.length && h1[k].timestamp <= end; k++) if (h1[k].avgLowPrice != null && h1[k].avgLowPrice <= B) {
    return { sold: true, rebought: true, r: (S - tax(S) - B) / S, gp: S - tax(S) - B, days: (h1[k].timestamp - f) / DAY };
  }
  const ph = forcedPrice(h1, end);
  if (ph == null) return null;
  return { sold: true, rebought: false, r: (S - tax(S) - ph) / S, gp: S - tax(S) - ph };
}

const BIDS = { p97: S => Math.floor(S * (1 - REVERSE_MIN_SWING_PCT)), p95: S => Math.floor(S * 0.95), be: S => S - tax(S) - 1 };

function decide(shape, q) {
  const reg = invertedRegimeGate(shape === 'unknown' ? null : shape).decision;   // unknown → caution (production passes a null trajectory → 'unknown' string)
  const ok = reverseFlipGate({ ...q, trajectory: 'flat' }).decision !== 'reject';
  return { CUR: ok && reg !== 'reject', R7: ok && (reg !== 'reject' || shape === 'elevated'), PROP: ok };
}

// ---------------------------------------------------------------- main
const handle = open(undefined, { readonly: true });
const mapping = JSON.parse(fs.readFileSync(path.join(ROOT, 'pipeline/.cache/mapping.cache.json'), 'utf8'));
let owned = [];
try { owned = (JSON.parse(fs.readFileSync(path.join(ROOT, 'owned-items.json'), 'utf8')).items || []).filter(i => i.classification === 'keep').map(i => i.id); } catch {}
const ownedSet = new Set(owned);

const nowS = Math.floor(Date.now() / 1000);
const first1h = Date.parse('2026-05-29T03:00:00Z') / 1000;
const archiveHours = (nowS - first1h) / H;
const cands = Object.entries(mapping).filter(([, m]) => m && m.limit != null && m.limit <= UNI_LIMIT_MAX).map(([id]) => Number(id));
for (const id of owned) if (!cands.includes(id)) cands.push(id);

const points = [];
let nItems = 0;
const t0 = Date.now();
for (const id of cands) {
  if (nItems >= LIMIT) break;
  const h1 = archiveSeries(handle, id, '1h', { from: 0, to: nowS });
  const isOwned = ownedSet.has(id);
  if (!h1.length) continue;
  if (!isOwned) {
    if (h1.length < UNI_MIN_COVER * archiveHours) continue;
    const md = median(h1.map(r => (r.avgHighPrice != null && r.avgLowPrice != null) ? (r.avgHighPrice + r.avgLowPrice) / 2 : null));
    if (md == null || md < UNI_MIN_MID) continue;
  }
  const m5 = archiveSeries(handle, id, '5m', { from: 0, to: nowS });
  nItems++;
  const lastTs = h1[h1.length - 1].timestamp;
  for (let t = START; t <= lastTs - 8 * DAY; t += 6 * H) {
    const q = quoteAt(h1, m5, t);
    if (!q) continue;
    const shape = shapeAt(h1, t);
    const S = q.sellRef;
    const out = {};
    for (const hz of HORIZONS) for (const [bk, bf] of Object.entries(BIDS)) out[`${bk}_${hz}`] = outcome(h1, t, S, bf(S), hz);
    const m0 = midMedian(h1, t - 24 * H, t), m14 = h1[h1.length - 1].timestamp >= t + 14 * DAY ? midMedian(h1, t + 13 * DAY, t + 14 * DAY) : null;
    const fwd14 = m0 && m14 ? m14 / m0 - 1 : null;
    points.push({ fwd14, id, name: mapping[id]?.name, owned: isOwned, t, day: localDay(t), era: t < ERA ? 'PRE' : 'POST', shape, S, rebuyRef: q.rebuyRef, rebuyLegVol: q.rebuyLegVol, ...decide(shape, q), out });
  }
  if (nItems % 25 === 0) console.error(`items ${nItems}, points ${points.length}, ${((Date.now() - t0) / 1000).toFixed(0)}s`);
}
console.log(`universe items ${nItems} (owned keeps with points: ${new Set(points.filter(p => p.owned).map(p => p.id)).size}), decision points ${points.length}`);

// ---------------------------------------------------------------- stats
function mulberry32(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const SETS = { CUR: p => p.CUR, R7: p => p.R7, PROP: p => p.PROP, INC: p => p.PROP && !p.CUR, INC_R7: p => p.R7 && !p.CUR };
function analyse(pts, key) {
  const usable = pts.filter(p => p.out[key] != null);
  const days = [...new Set(usable.map(p => p.day))].sort();
  const dIdx = new Map(days.map((d, i) => [d, i]));
  const agg = {};
  for (const s of Object.keys(SETS)) agg[s] = { sum: new Float64Array(days.length), n: new Float64Array(days.length) };
  for (const p of usable) { const i = dIdx.get(p.day); for (const [s, f] of Object.entries(SETS)) if (f(p)) { agg[s].sum[i] += p.out[key].r; agg[s].n[i]++; } }
  const ev = (s, idxs) => { let a = 0, b = 0; for (const i of idxs) { a += agg[s].sum[i]; b += agg[s].n[i]; } return b ? a / b : NaN; };
  const all = days.map((_, i) => i);
  const point = {}; for (const s of Object.keys(SETS)) point[s] = ev(s, all);
  point.D = point.PROP - point.CUR; point.D_R7 = point.R7 - point.CUR;
  const boot = draw => { const rnd = mulberry32(SEED); const res = { D: [], D_R7: [], INC: [], INC_R7: [], CUR: [], PROP: [], R7: [] };
    for (let b = 0; b < BOOT_N; b++) { const idx = draw(rnd); const c = ev('CUR', idx), pr = ev('PROP', idx), r7 = ev('R7', idx);
      res.D.push(pr - c); res.D_R7.push(r7 - c); res.INC.push(ev('INC', idx)); res.INC_R7.push(ev('INC_R7', idx)); res.CUR.push(c); res.PROP.push(pr); res.R7.push(r7); }
    const ci = {}; for (const [k, v] of Object.entries(res)) { const s = v.filter(Number.isFinite).sort((a, b) => a - b); ci[k] = s.length ? [s[Math.floor(0.025 * s.length)], s[Math.floor(0.975 * s.length)]] : [NaN, NaN]; } return ci; };
  const ciDay = boot(rnd => all.map(() => Math.floor(rnd() * days.length)));
  const nb = Math.ceil(days.length / BLOCK_DAYS);
  const ciBlk = boot(rnd => { const idx = []; for (let k = 0; k < nb; k++) { const st = Math.floor(rnd() * Math.max(1, days.length - BLOCK_DAYS + 1)); for (let j = st; j < Math.min(days.length, st + BLOCK_DAYS); j++) idx.push(j); } return idx; });
  const wide = {}; for (const k of Object.keys(ciDay)) wide[k] = [Math.min(ciDay[k][0], ciBlk[k][0]), Math.max(ciDay[k][1], ciBlk[k][1])];
  const count = {}; for (const [s, f] of Object.entries(SETS)) { const x = usable.filter(f); count[s] = { n: x.length, days: new Set(x.map(p => p.day)).size, items: new Set(x.map(p => p.id)).size }; }
  return { point, ciDay, ciBlk, wide, count, nDays: days.length, dropped: pts.length - usable.length };
}
const pct = x => Number.isFinite(x) ? (x * 100).toFixed(2) + '%' : '—';
const ciS = c => `[${pct(c[0])}, ${pct(c[1])}]`;
const verdicts = {};
function report(label, pts, key) {
  console.log(`\n=== ${label} — outcome ${key} ===`);
  const v = {};
  for (const era of ['PRE', 'POST', 'ALL']) {
    const sub = era === 'ALL' ? pts : pts.filter(p => p.era === era);
    if (!sub.length) continue;
    const a = analyse(sub, key);
    v[era] = a;
    console.log(`-- ${era}: days ${a.nDays}, dropped (no forward data) ${a.dropped}`);
    for (const s of Object.keys(SETS)) console.log(`   ${s.padEnd(6)} n=${String(a.count[s].n).padStart(6)} days=${String(a.count[s].days).padStart(4)} items=${String(a.count[s].items).padStart(4)}  EV=${pct(a.point[s]).padStart(8)}  CIwide ${ciS(a.wide[s])}`);
    console.log(`   D=PROP-CUR ${pct(a.point.D)}  CIday ${ciS(a.ciDay.D)}  CIblk ${ciS(a.ciBlk.D)}`);
    console.log(`   D=R7-CUR   ${pct(a.point.D_R7)}  CIday ${ciS(a.ciDay.D_R7)}  CIblk ${ciS(a.ciBlk.D_R7)}`);
  }
  const rule = (dk, ik, ck) => {
    const eras = ['PRE', 'POST'].map(e => v[e]).filter(Boolean);
    if (eras.length < 2) return 'n/a';
    const pass = eras.every(a => a.count[ck].days >= 30 && a.wide[dk][0] > 0 && a.wide[ik][0] > 0);
    const refute = eras.every(a => a.wide[dk][1] < 0) || eras.every(a => a.wide[ik][1] < 0);
    const under = eras.some(a => a.count[ck].days < 30);
    return pass ? 'PASS' : refute ? 'REFUTE (gate does what it is for)' : under ? 'INCONCLUSIVE (underpowered era)' : 'INCONCLUSIVE';
  };
  console.log(`   RULE PROP vs CUR: ${rule('D', 'INC', 'INC')}   |   R7 vs CUR: ${rule('D_R7', 'INC_R7', 'INC_R7')}`);
  verdicts[`${label}|${key}`] = { PROP: rule('D', 'INC', 'INC'), R7: rule('D_R7', 'INC_R7', 'INC_R7') };
}
function shapeTable(pts, key) {
  console.log(`\n--- per shape (points whose non-regime gate passes), ${key} ---`);
  console.log('era  shape          n   days  P(sold)  P(rebuy|sold)   EV/opp  EV|sold  r|sold,no-rebuy  median r|sold');
  for (const era of ['PRE', 'POST']) for (const sh of ['rising', 'elevated', 'flat', 'based', 'oscillating', 'knife', 'unknown']) {
    const x = pts.filter(p => p.era === era && p.shape === sh && p.PROP && p.out[key] != null);
    if (!x.length) continue;
    const sold = x.filter(p => p.out[key].sold), rb = sold.filter(p => p.out[key].rebought), nr = sold.filter(p => !p.out[key].rebought);
    console.log(`${era.padEnd(4)} ${sh.padEnd(11)} ${String(x.length).padStart(6)} ${String(new Set(x.map(p => p.day)).size).padStart(5)}  ${pct(sold.length / x.length).padStart(7)}  ${pct(rb.length / (sold.length || NaN)).padStart(12)}  ${pct(mean(x.map(p => p.out[key].r))).padStart(7)}  ${pct(mean(sold.map(p => p.out[key].r))).padStart(7)}  ${pct(mean(nr.map(p => p.out[key].r))).padStart(15)}  ${pct(median(sold.map(p => p.out[key].r))).padStart(12)}`);
  }
}

console.log(ROBUST ? 'MODE: --robust-forced (POST-HOC robustness, not the pre-registered outcome)' : 'MODE: pre-registered outcome');
console.log('\n--- mechanism: forward 14d drift of the median mid, by shape (all points with forward data) ---');
console.log('era  shape          n   median fwd14   mean fwd14 (winsor ±50%)  P(fwd14 > +2%)  P(fwd14 < -2%)');
for (const era of ['PRE', 'POST']) for (const sh of ['rising', 'elevated', 'flat', 'based', 'oscillating', 'knife', 'unknown']) {
  const x = points.filter(p => p.era === era && p.shape === sh && p.fwd14 != null).map(p => p.fwd14);
  if (!x.length) continue;
  const w = x.map(v => Math.max(-0.5, Math.min(0.5, v)));
  console.log(`${era.padEnd(4)} ${sh.padEnd(11)} ${String(x.length).padStart(6)}  ${pct(median(x)).padStart(10)}  ${pct(mean(w)).padStart(14)}  ${pct(x.filter(v => v > 0.02).length / x.length).padStart(14)}  ${pct(x.filter(v => v < -0.02).length / x.length).padStart(14)}`);
}
report('BROAD universe (owned-like >=1m gear)', points, 'p97_14');
shapeTable(points, 'p97_14');
report('OWNED keeps only', points.filter(p => p.owned), 'p97_14');
shapeTable(points.filter(p => p.owned), 'p97_14');
console.log('\n##### SENSITIVITY (descriptive, decides nothing) #####');
for (const k of ['p97_7', 'p95_14', 'be_14']) report('BROAD', points, k);
shapeTable(points, 'p95_14');
shapeTable(points, 'be_14');

// ---------------------------------------------------------------- real-sell arm (different source)
const pos = JSON.parse(fs.readFileSync(path.join(ROOT, 'positions.json'), 'utf8'));
let rfs = []; try { rfs = JSON.parse(fs.readFileSync(path.join(ROOT, 'reverse-flip-state.json'), 'utf8')); } catch {}
const real = [];
for (const c of pos.closed || []) if ((c.banked === true || c.keepRoundTrip) && c.sellEach >= 1_000_000) real.push({ id: c.itemId, S: c.sellEach, t: c.sellTs, src: c.keepRoundTrip ? 'keepRoundTrip' : 'banked-close', actual: c.keepRoundTrip ? `rebought ${c.buyEach}` : 'banked basis' });
for (const s of pos.settled || []) real.push({ id: s.itemId, S: s.sellEach, t: s.sellTs, src: 'settled-' + s.reason, actual: 'no rebuy <=14d at <=BE' });
for (const s of rfs) if (!real.some(r => r.id === s.id && Math.abs(r.t - s.soldTs) < 3600)) real.push({ id: s.id, S: s.soldEach, t: s.soldTs, src: 'rf-state:' + s.state, actual: s.rebuyBidPrice ? `bid ${s.rebuyBidPrice}` : 'open' });
console.log("\n##### REAL-SELL ARM (Ben's actual keep sells; descriptive, n tiny) #####");
console.log('date        item                        S            shape       regime  source                 rebuy@0.97S 14d          rebuy@BE-1 14d           | actual');
for (const r of real.sort((a, b) => a.t - b.t)) {
  const h1 = archiveSeries(handle, r.id, '1h', { from: 0, to: nowS });
  const shape = h1.length && r.t - 15 * DAY > first1h ? shapeAt(h1, r.t) : 'pre-archive';
  const fmt = o => o == null ? 'pending/no data' : o.rebought ? `fill d${o.days.toFixed(1)} r=${pct(o.r)}` : `MISS forced r=${pct(o.r)}`;
  r.shape = shape; r.reg = invertedRegimeGate(shape === 'unknown' ? null : shape).decision;
  r.o97 = h1.length ? outcome(h1, r.t, r.S, Math.floor(r.S * 0.97), 14, { sellAlreadyFilled: true }) : null;
  r.obe = h1.length ? outcome(h1, r.t, r.S, r.S - tax(r.S) - 1, 14, { sellAlreadyFilled: true }) : null;
  console.log(`${localDay(r.t)}  ${String(mapping[r.id]?.name || r.id).slice(0, 26).padEnd(26)} ${String(r.S).padStart(11)}  ${shape.padEnd(11)} ${r.reg.padEnd(7)} ${r.src.padEnd(22)} ${fmt(r.o97).padEnd(24)} ${fmt(r.obe).padEnd(24)} | ${r.actual}`);
}

console.log('\nVERDICTS', JSON.stringify(verdicts));
if (JSON_OUT) fs.writeFileSync(JSON_OUT, JSON.stringify({ points, real }));
handle.close();
