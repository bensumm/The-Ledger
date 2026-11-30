#!/usr/bin/env node
/**
 * falling-exclusion-study.mjs — does the band/churn FALLING EXCLUSION throw away good entries?
 *
 * WHAT IT ANSWERS. `regimeDrift` → `regimeLabel` (js/quotecore.js) labels an item `falling` when
 * `floorCeilingTrack` (js/windowread.mjs) reads `crash-risk` (latest daily low under the prior 13
 * lows) or `cooling` (5-day floor AND ceiling slopes both down). For band/churn, `surviveMode`
 * (pipeline/lib/signal/gatecandidates.mjs) then drops the row (discardReason 'falling'), the
 * overnight posture drops anything not flat/rising, and the path-less `offerVerdict` CANCEL-BIDs a
 * resting bid on `row.falling`. HYPOTHESIS UNDER TEST: those labels fire at the trough phase of
 * multi-day oscillations, so the dropped rows are BETTER-than-average band entries, not worse.
 * The DECISION measured is the band/churn pick itself — an after-tax round trip at the production
 * bid/ask — not a mid-price mark.
 *
 * ── PRE-REGISTERED DECISION RULE (written 2026-11-30 BEFORE the first run) ──────────────────────
 * ARMS (A = current behaviour, falling excluded; B = falling admitted, inform-only):
 *   L (PRIMARY, logged): the production rows the live scans LOGGED (pipeline/suggestions-archive/*
 *     + suggestions.jsonl), script 'screen', posture ≠ 'overnight'. Label = the LOGGED `regime`
 *     (production's own ts6h read at scan time); bid/ask = the LOGGED `bid`/`ask` (fallback
 *     optBuy/optSell) — production pricing, nothing reproduced. Falling band/churn rows are dropped
 *     before logging, so B's added rows are proxied by WATCHLIST-mode rows (gate-exempt, same
 *     computeQuote pricing incl. the falling optSell=quickSell clamp) labelled falling, plus the
 *     few band/churn rows logged falling (held/rescue survivors). Groups:
 *       A   = band/churn rows labelled flat|rising            (what the board admits today)
 *       B+  = watchlist ∪ band/churn rows labelled falling     (what B would add)
 *       W-  = watchlist rows labelled flat|rising             (same items, same machinery: the
 *                                                              within-population comparator)
 *     Every row must pass the band edge the board applies: net = ask − tax(ask) − bid > 0 and
 *     net/bid ≥ 1.5% (churn rows: net > 0 only). Dedup: first row per (item, mode-group, local day).
 *   R (CORROBORATING, archive replay over a volume-screened universe, incl. churn): label recomputed
 *     with the PRODUCTION regimeDrift/regimeLabel on 6h buckets aggregated from the 1h archive,
 *     restricted to completed local days (production excludes the forming day); band pricing proxied
 *     from the last two 1h buckets (bid = min avgLow, ask = falling ? last avgHigh : max avgHigh).
 *     A = flat|rising candidates, B+ = falling candidates; band edge as above; churn = limitVol ≥
 *     CHURN_MIN_VOL ∧ limit > 0 ∧ net > 0. One deterministic evaluation hour per item-day.
 *   P (DESCRIPTIVE, realised): positions.json closed lots (real fills, real sells), label recomputed
 *     at buy time. Ben's own selection; decides nothing.
 * OUTCOME per pick (1h archive, touch ≠ fill — every rate is an upper bound): bid fills if a bucket
 *   starting at/after the pick within FILL_H=12h (retrojoin HORIZON_INTRADAY_SEC) has avgLow < bid
 *   (touched THROUGH); exit at the ask if a later bucket within HOLD_H=48h of the fill bucket has
 *   avgHigh > ask; else BAIL at the last avgLow (instasell) in that window. roi = (sell − tax(sell) −
 *   bid)/bid. EV per pick = mean over picks of (filled ? roi : 0). Sensitivity HOLD_H 24h/96h is
 *   descriptive only.
 * STATISTIC. D = EV(B+) − EV(A) per era (pre / post 2026-09-30 local, the guide-era boundary) and
 *   Dw = EV(B+ watchlist) − EV(W-). 95% CIs: day-cluster bootstrap (local pick day), 2000 draws,
 *   seeded mulberry32(20261130). Item-cluster bootstrap reported as a sensitivity.
 * VERDICT (arm L decides; arm R must agree in sign of D in each era or the verdict is INCONCLUSIVE):
 *   · CONFIRMED  (falling rows are BETTER entries): in BOTH eras D's CI lower bound > 0 AND
 *                EV(B+) CI lower bound > 0, AND no knife stratum loses materially (below).
 *   · ADMIT-SAFE (not better, not harmful): in BOTH eras EV(B+) CI lower bound > 0 AND D's CI lower
 *                bound > −0.5pp (non-inferiority margin), and no knife stratum loses materially.
 *   · REFUTED    (the exclusion is right): in EITHER era D's CI upper bound < 0, OR EV(B+) CI upper
 *                bound ≤ 0. This is what refutes the hypothesis.
 *   · UNDERPOWERED: an era with < 100 B+ picks or < 20 distinct B+ days → no claim for that era.
 *   · INCONCLUSIVE: anything else.
 * KNIFE STRATA (pre-registered; evaluated on B+ rows of arm L and R): K1 recomputed classification
 *   'crash-risk' (vs 'cooling'); K2 crash-risk with the latest low ≥ 5% under the prior floor (deep
 *   break); K3 post-update calendar window, pick in Wed 10:00 UTC – Fri 00:00 UTC (weekly game
 *   update; individual update dates NOT identified — calendar proxy only); K4 big-ticket, bid ≥ 10m.
 *   "Loses materially" = stratum n ≥ 30 picks on ≥ 10 days with EV-per-pick CI upper bound < 0. A
 *   materially-losing stratum keeps its gate in any recommendation (narrower rule), whatever the
 *   headline verdict.
 * ── AMENDMENT (2026-11-30, written BEFORE any admitSkip:'falling' row was scored) ──
 *   From 0.76.6 the scan logs falling-excluded band/churn rows (admitSkip 'falling'; active posture only),
 *   so post-era B+ is real board rows. The pre era is frozen and INCONCLUSIVE, so the re-run decides on the
 *   POST-2026-09-30 era alone, with the same statistic, margins, knife strata and UNDERPOWERED floor.
 * Everything else (tiers, fill/completion rates, gp/day at buy limits, label agreement, label flip
 * rate, arm P) is DESCRIPTIVE. gp/day uses qty = min(limit, 5% of the prior-24h min-side volume) —
 * an INFERRED sizing, not a measured one.
 * ─────────────────────────────────────────────────────────────────────────────────────────────────
 *
 * HONESTY. 1h averages are a touch proxy (no queue, no partials, no competition); the 1h-derived 6h
 * series is not the wiki's live 6h (archive-series.mjs header), so arm R's label can disagree with the
 * logged one (agreement is printed). Logged rows are a SELECTED population (watchlist = items Ben
 * tracks). Read-only on the archive and every tracked file; writes only `--json <path>`.
 * Run: `node pipeline/experiments/falling-exclusion-study.mjs [--arms L,R,P] [--json out.json]`
 */
import { pathToFileURL } from 'node:url';
import * as path from 'node:path';
import * as fs from 'node:fs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', '..');
const imp = rel => import(pathToFileURL(path.join(ROOT, rel)).href);

const { open } = await imp('pipeline/lib/market/archive.mjs');
const { archiveSeries, aggregate1hTo6h } = await imp('pipeline/lib/market/archive-series.mjs');
const { regimeDrift, regimeLabel } = await imp('js/quotecore.js');
const { windowStats, floorCeilingTrack } = await imp('js/windowread.mjs');
const { tax } = await imp('js/money-math.js');
const { CHURN_MIN_VOL } = await imp('js/flip-niches.mjs');

const args = process.argv.slice(2);
const argv = k => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const ARMS = (argv('--arms') || 'L,R,P').split(',');
const JSON_OUT = argv('--json');
const H = 3600, DAY = 86400;
const FILL_H = 12, HOLD_H = Number(argv('--hold') || 48), SENS_HOLDS = [24, 96];
const MIN_ROI = 0.015, BOOT_N = 2000, SEED = 20261130, NI_MARGIN = -0.005;
const ERA_SPLIT = Math.floor(new Date(2026, 8, 30).getTime() / 1000);   // 2026-09-30 local midnight
const R_MAX_ITEMS = Number(argv('--r-items') || 500);

const h = open(undefined, { readonly: true });
const mapping = JSON.parse(fs.readFileSync(path.join(ROOT, 'pipeline/.cache/mapping.cache.json'), 'utf8'));
const limitOf = id => (mapping[id] && mapping[id].limit) || null;
const nameOf = id => (mapping[id] && mapping[id].name) || String(id);
const ARCH_END = h.db.prepare("select max(ts) t from buckets where grain='1h'").get().t;

const seriesCache = new Map();
function series(id) {
  if (!seriesCache.has(id)) {
    if (seriesCache.size > 300) seriesCache.delete(seriesCache.keys().next().value);
    seriesCache.set(id, archiveSeries(h, id, '1h', { days: 400 }));
  }
  return seriesCache.get(id);
}
function lowerIdx(rows, t) { let lo = 0, hi = rows.length; while (lo < hi) { const m = (lo + hi) >> 1; if (rows[m].timestamp < t) lo = m + 1; else hi = m; } return lo; }
const localMidnight = t => { const d = new Date(t * 1000); d.setHours(0, 0, 0, 0); return Math.floor(d.getTime() / 1000); };
const dayKey = t => { const d = new Date(t * 1000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const eraOf = t => t < ERA_SPLIT ? 'pre' : 'post';
const tierOf = b => b < 1e4 ? 't1 <10k' : b < 1e6 ? 't2 10k-1m' : b < 1e7 ? 't3 1m-10m' : 't4 >=10m';
const postUpdate = t => { const d = new Date(t * 1000); const dow = d.getUTCDay(), hr = d.getUTCHours(); return (dow === 3 && hr >= 10) || dow === 4; };

// --- the regime read at time T, production semantics (completed local days only) ----------------
function regimeAt(rows, T) {
  const cut = localMidnight(T);
  const i0 = lowerIdx(rows, cut - 40 * DAY), i1 = lowerIdx(rows, cut);
  const six = aggregate1hTo6h(rows.slice(i0, i1)).filter(p => p.timestamp < cut);
  const rd = regimeDrift(six);
  const rl = regimeLabel(rd);
  let gapPct = null;
  if (rd.ok) {
    const st = windowStats(six, { nights: 20, wStart: 0, wEnd: 0, now: new Date(T * 1000) });
    const fc = st && floorCeilingTrack(st.days);
    if (fc && fc.floorBreak && fc.floorBreak.priorFloor) gapPct = (fc.floorBreak.priorFloor - fc.floorBreak.latest) / fc.floorBreak.priorFloor;
  }
  return { label: rl.label, cls: rd.ok ? rd.classification : null, gapPct };
}

// --- the round trip ------------------------------------------------------------------------------
function outcome(rows, ts, bid, ask, holdH = HOLD_H) {
  if (ts + (FILL_H + holdH + 1) * H > ARCH_END) return null;               // not enough forward data
  let i = lowerIdx(rows, ts), fillAt = -1;
  for (; i < rows.length && rows[i].timestamp < ts + FILL_H * H; i++)
    if (rows[i].avgLowPrice != null && rows[i].avgLowPrice < bid) { fillAt = i; break; }
  if (fillAt < 0) return { filled: false, completed: false, roi: 0 };
  const tEnd = rows[fillAt].timestamp + H + holdH * H;
  let sell = null, completed = false, lastLow = rows[fillAt].avgLowPrice;
  for (let k = fillAt + 1; k < rows.length && rows[k].timestamp < tEnd; k++) {
    if (rows[k].avgHighPrice != null && rows[k].avgHighPrice > ask) { sell = ask; completed = true; break; }
    if (rows[k].avgLowPrice != null) lastLow = rows[k].avgLowPrice;
  }
  if (sell == null) sell = lastLow;
  const net = sell - tax(sell) - bid;
  return { filled: true, completed, roi: net / bid, net };
}
function limitVol24(rows, ts) {
  const i1 = lowerIdx(rows, ts), i0 = lowerIdx(rows, ts - DAY);
  let lo = 0, hi = 0; for (let k = i0; k < i1; k++) { lo += rows[k].lowPriceVolume || 0; hi += rows[k].highPriceVolume || 0; }
  return Math.min(lo, hi);
}
const passesEdge = (bid, ask, churn) => {
  if (!(bid > 0 && ask > 0)) return false;
  const net = ask - tax(ask) - bid;
  return churn ? net > 0 : net > 0 && net / bid >= MIN_ROI;
};

// --- stats ---------------------------------------------------------------------------------------
function mulberry32(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const mean = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : NaN;
const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.max(0, Math.floor(p * (s.length - 1))))]; };
// cluster bootstrap of EV(g1) and EV(g1) − EV(g2), resampling clusters shared by both groups
function boot(g1, g2 = null, key = 'day') {
  const cl = new Map();
  for (const [gi, g] of [[0, g1], [1, g2 || []]]) for (const p of g) { const c = cl.get(p[key]) || [[], []]; c[gi].push(p.o.roi); cl.set(p[key], c); }
  const keys = [...cl.keys()], rnd = mulberry32(SEED);
  const ev1 = [], dd = [];
  for (let b = 0; b < BOOT_N; b++) {
    let s1 = 0, n1 = 0, s2 = 0, n2 = 0;
    for (let k = 0; k < keys.length; k++) { const c = cl.get(keys[Math.floor(rnd() * keys.length)]); for (const x of c[0]) { s1 += x; n1++; } for (const x of c[1]) { s2 += x; n2++; } }
    if (n1) ev1.push(s1 / n1);
    if (g2 && n1 && n2) dd.push(s1 / n1 - s2 / n2);
  }
  return { ev: [q(ev1, 0.025), q(ev1, 0.975)], d: g2 ? [q(dd, 0.025), q(dd, 0.975)] : null };
}
function summ(g) {
  const f = g.filter(p => p.o.filled), c = f.filter(p => p.o.completed);
  return { n: g.length, days: new Set(g.map(p => p.day)).size, items: new Set(g.map(p => p.id)).size,
    fill: f.length / g.length, comp: f.length ? c.length / f.length : NaN, roiFilled: mean(f.map(p => p.o.roi)), ev: mean(g.map(p => p.o.roi)) };
}
const pp = x => Number.isFinite(x) ? (x * 100).toFixed(2) : '  -  ';
const pct = x => Number.isFinite(x) ? (x * 100).toFixed(0) + '%' : '-';
const ci = c => c ? `[${pp(c[0])}, ${pp(c[1])}]` : '';
function line(label, g, ref = null, key = 'day') {
  if (!g.length) { console.log(`  ${label.padEnd(30)} n=0`); return null; }
  const s = summ(g), b = boot(g, ref, key);
  console.log(`  ${label.padEnd(30)} n=${String(s.n).padStart(5)} d=${String(s.days).padStart(3)} it=${String(s.items).padStart(4)}  fill ${pct(s.fill).padStart(4)}  comp|fill ${pct(s.comp).padStart(4)}  roi|fill ${pp(s.roiFilled).padStart(6)}  EV ${pp(s.ev).padStart(6)} ${ci(b.ev)}${ref ? `  D ${pp(s.ev - mean(ref.map(p => p.o.roi)))} ${ci(b.d)}` : ''}`);
  return { ...s, evCI: b.ev, dCI: b.d };
}
const OUT = {};

// ================================ ARM L — logged production rows ================================
function armL() {
  console.log('\n=== ARM L (PRIMARY): logged production rows, logged label + logged bid/ask ===');
  const dir = path.join(ROOT, 'pipeline/suggestions-archive');
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.jsonl')).map(f => path.join(dir, f)).concat([path.join(ROOT, 'suggestions.jsonl')]);
  const seen = new Set(), picks = [];
  let raw = 0;
  for (const f of files) for (const l of fs.readFileSync(f, 'utf8').split('\n')) {
    if (!l.trim()) continue; let r; try { r = JSON.parse(l); } catch { continue; }
    if (r.script !== 'screen' || !['band', 'churn', 'watchlist'].includes(r.mode) || r.itemId == null) continue;
    if (r.posture === 'overnight') continue;
    if (!['flat', 'rising', 'falling'].includes(r.regime)) continue;
    const bid = r.bid ?? r.optBuy, ask = r.ask ?? r.optSell;
    if (!passesEdge(bid, ask, r.mode === 'churn')) continue;
    raw++;
    const fam = r.mode === 'watchlist' ? 'W' : 'BC';
    const k = `${r.itemId}|${fam}|${dayKey(r.ts)}`;
    if (seen.has(k)) continue; seen.add(k);
    picks.push({ id: r.itemId, ts: r.ts, mode: r.mode, fam, label: r.regime, bid, ask });
  }
  const out = [];
  let agree = 0, agreeN = 0;
  for (const p of picks) {
    const rows = series(p.id); if (!rows.length) continue;
    const o = outcome(rows, p.ts, p.bid, p.ask); if (!o) continue;
    const rg = regimeAt(rows, p.ts);
    if (rg.label !== 'unknown') { agreeN++; if ((rg.label === 'falling') === (p.label === 'falling')) agree++; }
    const lim = limitOf(p.id), lv = limitVol24(rows, p.ts);
    const qty = Math.max(1, Math.min(lim || Infinity, Math.floor(0.05 * lv)));
    const sens = Object.fromEntries(SENS_HOLDS.map(hh => [hh, outcome(rows, p.ts, p.bid, p.ask, hh)]));
    out.push({ ...p, o, sens, day: dayKey(p.ts), era: eraOf(p.ts), tier: tierOf(p.bid), cls: rg.cls, gapPct: rg.gapPct, gp: o.filled ? o.net * qty : 0, qty });
  }
  console.log(`rows passing the band edge ${raw}; deduped picks ${picks.length}; with forward data ${out.length}; recomputed-vs-logged falling agreement ${pct(agree / agreeN)} (n=${agreeN})`);
  const A = out.filter(p => p.fam === 'BC' && p.label !== 'falling');
  const B = out.filter(p => p.label === 'falling');
  const Wm = out.filter(p => p.fam === 'W' && p.label !== 'falling');
  const Bw = B.filter(p => p.fam === 'W');
  const res = {};
  for (const era of ['pre', 'post', 'all']) {
    const f = g => era === 'all' ? g : g.filter(p => p.era === era);
    console.log(`\n -- era ${era} --`);
    res[era] = {
      A: line('A  band/churn flat|rising', f(A)),
      B: line('B+ falling (all)  vs A', f(B), f(A)),
      Wm: line('W- watchlist flat|rising', f(Wm)),
      Bw: line('B+ watchlist falling vs W-', f(Bw), f(Wm)),
      BwItem: line('  (item-cluster CI) vs W-', f(Bw), f(Wm), 'id'),
    };
  }
  console.log('\n -- B+ by niche of origin / tier (all eras) --');
  line('B+ from band/churn rows', B.filter(p => p.fam === 'BC'));
  for (const t of ['t1 <10k', 't2 10k-1m', 't3 1m-10m', 't4 >=10m']) {
    line(`B+ ${t} vs W- same tier`, B.filter(p => p.tier === t), Wm.filter(p => p.tier === t));
    line(`A  ${t}`, A.filter(p => p.tier === t));
  }
  knife('L', B, Wm);
  explore('L', B, Wm);
  console.log('\n -- hold-horizon sensitivity (descriptive): EV B+ / W- / A --');
  for (const hh of SENS_HOLDS) {
    const ev = g => pp(mean(g.filter(p => p.sens[hh]).map(p => p.sens[hh].roi)));
    console.log(`  hold ${hh}h: B+ ${ev(B)}  W- ${ev(Wm)}  A ${ev(A)}`);
  }
  console.log('\n -- within-item paired (watchlist items with both labels): mean over items of EV(falling) − EV(rest) --');
  const byItem = new Map();
  for (const p of [...Bw, ...Wm]) { const e = byItem.get(p.id) || { f: [], r: [] }; (p.label === 'falling' ? e.f : e.r).push(p.o.roi); byItem.set(p.id, e); }
  const diffs = [...byItem.values()].filter(e => e.f.length >= 3 && e.r.length >= 3).map(e => mean(e.f) - mean(e.r));
  console.log(`  items ${diffs.length}; mean diff ${pp(mean(diffs))}pp; median ${pp(q(diffs, 0.5))}; items positive ${diffs.filter(d => d > 0).length}/${diffs.length}`);
  const gpd = (g, era) => { const gg = g.filter(p => era === 'all' || p.era === era); const d = new Set(gg.map(p => p.day)).size; return d ? gg.reduce((s, p) => s + p.gp, 0) / d : 0; };
  console.log(`\n -- gp/day at inferred qty (descriptive): A ${Math.round(gpd(A, 'all')).toLocaleString()}  B+ ${Math.round(gpd(B, 'all')).toLocaleString()}  W- ${Math.round(gpd(Wm, 'all')).toLocaleString()}`);
  OUT.L = { res, n: out.length };
}

function knife(arm, B, ref) {
  console.log(`\n -- knife strata, arm ${arm} (B+ rows; D vs the arm's comparator, same stratum where meaningful) --`);
  const strata = {
    'K0 cooling (not a break)': p => p.cls === 'cooling',
    'K1 crash-risk (floor break)': p => p.cls === 'crash-risk',
    'K2 deep break >=5%': p => p.cls === 'crash-risk' && p.gapPct >= 0.05,
    'K3 post-update Wed10-Fri UTC': p => postUpdate(p.ts),
    'K3c not post-update': p => !postUpdate(p.ts),
    'K4 big-ticket bid>=10m': p => p.bid >= 1e7,
  };
  OUT[`knife${arm}`] = {};
  for (const [k, fn] of Object.entries(strata)) {
    const refS = k.startsWith('K3') ? ref.filter(fn) : k.startsWith('K4') ? ref.filter(fn) : ref;
    for (const era of ['pre', 'post']) OUT[`knife${arm}`][`${k} ${era}`] = line(`${k} ${era}`, B.filter(p => fn(p) && p.era === era), refS.filter(p => p.era === era));
  }
}

// POST-HOC (added after the first run; decides nothing): the deep-break stratum by price tier, to see
// whether K2's result is a cheap-item 1h-average artifact.
function explore(arm, B, ref) {
  if (!args.includes('--explore')) return;
  console.log(`\n -- POST-HOC, arm ${arm}: K2 deep break by tier (vs comparator, same tier) --`);
  for (const t of ['t1 <10k', 't2 10k-1m', 't3 1m-10m', 't4 >=10m']) for (const era of ['pre', 'post'])
    line(`K2 ${t} ${era}`, B.filter(p => p.cls === 'crash-risk' && p.gapPct >= 0.05 && p.tier === t && p.era === era), ref.filter(p => p.tier === t && p.era === era));
}

// ================================ ARM R — archive replay ========================================
function armR() {
  console.log('\n=== ARM R (CORROBORATING): archive replay, recomputed label, 1h band proxy ===');
  const from = ARCH_END - 14 * DAY;
  const stats = h.db.prepare(`select itemId, avg(avgLowPrice) px, sum(lowPriceVolume) lv, sum(highPriceVolume) hv, count(*) n
     from observations where grain='1h' and ts>=? group by itemId`).all(from);
  const uni = stats.filter(s => s.px >= 100 && Math.min(s.lv, s.hv) / 14 >= (s.px >= 5e6 ? 5 : 100) && s.n >= 14 * 20 && limitOf(s.itemId))
    .map(s => s.itemId).sort((a, b) => a - b);
  const stride = Math.max(1, Math.floor(uni.length / R_MAX_ITEMS));
  const ids = uni.filter((_, i) => i % stride === 0).slice(0, R_MAX_ITEMS);
  console.log(`universe ${uni.length} items; sampled ${ids.length}`);
  const out = [];
  let flips = 0, flipN = 0;
  for (const id of ids) {
    const rows = archiveSeries(h, id, '1h', { days: 400 }); if (rows.length < 24 * 40) continue;
    const lim = limitOf(id);
    const prevLab = new Map();
    for (let D = localMidnight(rows[0].timestamp + 25 * DAY); D + (FILL_H + HOLD_H + 2) * H < ARCH_END; D += DAY) {
      const hr = (id * 7 + Math.floor(D / DAY) * 5) % 24;
      const T = D + hr * H;
      const i = lowerIdx(rows, T); if (i < 2) continue;
      const b1 = rows[i - 1], b2 = rows[i - 2];
      if (b1.timestamp < T - 2 * H || b1.avgLowPrice == null || b1.avgHighPrice == null) continue;
      const lv = limitVol24(rows, T);
      const rg = regimeAt(rows, T);
      if (rg.label === 'unknown') continue;
      const dk = Math.floor(D / DAY); prevLab.set(dk, rg.label === 'falling');
      if (prevLab.has(dk - 2)) { flipN++; if (prevLab.get(dk - 2) !== (rg.label === 'falling')) flips++; }
      const lows = [b1.avgLowPrice, b2.avgLowPrice].filter(v => v != null), his = [b1.avgHighPrice, b2.avgHighPrice].filter(v => v != null);
      const bid = Math.min(...lows);
      const ask = rg.label === 'falling' ? b1.avgHighPrice : Math.max(...his);
      for (const niche of ['band', 'churn']) {
        const churn = niche === 'churn';
        if (churn && !(lv >= CHURN_MIN_VOL && lim > 0)) continue;
        if (!churn && lv < 10) continue;
        if (!passesEdge(bid, ask, churn)) continue;
        const o = outcome(rows, T, bid, ask); if (!o) continue;
        const qty = Math.max(1, Math.min(lim || Infinity, Math.floor(0.05 * lv)));
        out.push({ id, ts: T, niche, label: rg.label, cls: rg.cls, gapPct: rg.gapPct, bid, ask, o, day: dayKey(T), era: eraOf(T), tier: tierOf(bid), gp: o.filled ? o.net * qty : 0 });
      }
    }
  }
  console.log(`picks ${out.length}; falling share of band picks ${pct(out.filter(p => p.niche === 'band' && p.label === 'falling').length / out.filter(p => p.niche === 'band').length)}; label flip rate 2 days apart ${pct(flips / flipN)} (n=${flipN})`);
  const res = {};
  for (const niche of ['band', 'churn']) for (const era of ['pre', 'post']) {
    const g = out.filter(p => p.niche === niche && p.era === era);
    const A = g.filter(p => p.label !== 'falling'), B = g.filter(p => p.label === 'falling');
    console.log(`\n -- ${niche} era ${era} --`);
    res[`${niche} ${era}`] = { A: line('A  flat|rising', A), B: line('B+ falling vs A', B, A), Bi: line('  (item-cluster CI)', B, A, 'id') };
    for (const t of ['t1 <10k', 't2 10k-1m', 't3 1m-10m', 't4 >=10m']) line(`  ${t} B+ vs A`, B.filter(p => p.tier === t), A.filter(p => p.tier === t));
    const days = new Set(g.map(p => p.day)).size;
    const gp = arr => days ? arr.reduce((s, p) => s + p.gp, 0) / days : 0;
    console.log(`  gp/day at inferred qty (descriptive, sampled universe): A ${Math.round(gp(A)).toLocaleString()}  B+ adds ${Math.round(gp(B)).toLocaleString()}`);
  }
  const band = out.filter(p => p.niche === 'band');
  knife('R', band.filter(p => p.label === 'falling'), band.filter(p => p.label !== 'falling'));
  explore('R', band.filter(p => p.label === 'falling'), band.filter(p => p.label !== 'falling'));
  OUT.R = { res, n: out.length };
}

// ================================ ARM P — realised closed lots ==================================
function armP() {
  console.log('\n=== ARM P (DESCRIPTIVE): positions.json closed lots, label at buy time ===');
  const pos = JSON.parse(fs.readFileSync(path.join(ROOT, 'positions.json'), 'utf8'));
  const lots = new Map();
  for (const c of pos.closed) {
    if (c.banked || c.withdrawn || c.buyTs == null || !c.qty || !c.buyEach) continue;
    const k = `${c.itemId}|${c.buyTs}`;
    const e = lots.get(k) || { id: c.itemId, ts: c.buyTs, cost: 0, realised: 0, hold: 0 };
    e.cost += c.qty * c.buyEach; e.realised += c.realised || 0; e.hold = Math.max(e.hold, (c.sellTs || c.buyTs) - c.buyTs);
    lots.set(k, e);
  }
  const g = {};
  for (const e of lots.values()) {
    const rows = series(e.id); if (!rows.length) continue;
    const rg = regimeAt(rows, e.ts);
    const k = `${rg.label}|${eraOf(e.ts)}`;
    (g[k] = g[k] || []).push({ roi: e.realised / e.cost, gp: e.realised, hold: e.hold / H, id: e.id });
  }
  for (const k of Object.keys(g).sort()) {
    const a = g[k];
    console.log(`  ${k.padEnd(14)} lots ${String(a.length).padStart(4)}  mean roi ${pp(mean(a.map(x => x.roi)))}%  median ${pp(q(a.map(x => x.roi), 0.5))}%  win ${pct(a.filter(x => x.gp > 0).length / a.length)}  gp ${Math.round(a.reduce((s, x) => s + x.gp, 0)).toLocaleString()}  med hold ${q(a.map(x => x.hold), 0.5).toFixed(1)}h`);
  }
  OUT.P = Object.fromEntries(Object.entries(g).map(([k, a]) => [k, { n: a.length, meanRoi: mean(a.map(x => x.roi)) }]));
  const falls = Object.entries(g).filter(([k]) => k.startsWith('falling')).flatMap(([, a]) => a);
  if (falls.length) console.log(`  falling-labelled lots by item: ${[...new Set(falls.map(x => nameOf(x.id)))].slice(0, 20).join(', ')}`);
}

console.log(`falling-exclusion-study — archive 1h end ${new Date(ARCH_END * 1000).toISOString()}; FILL ${FILL_H}h HOLD ${HOLD_H}h; era split ${new Date(ERA_SPLIT * 1000).toISOString()}`);
if (ARMS.includes('L')) armL();
if (ARMS.includes('R')) armR();
if (ARMS.includes('P')) armP();
if (JSON_OUT) fs.writeFileSync(JSON_OUT, JSON.stringify(OUT, null, 1));
h.close?.();
