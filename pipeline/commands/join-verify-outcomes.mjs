#!/usr/bin/env node
// @does Registered SCP2 test: do verify-pick's statuses, warnings and notes separate what each pick then did?
// @ask "do verify-pick's warnings mean anything?", "score the verify rows", "run the SCP2 test" => [--json path]
/* join-verify-outcomes.mjs — SCP2 (plans/PLAN-SCAN-PRECISION.md), read-only over verify rows (suggestions.jsonl +
 * pipeline/suggestions-archive) and the 1h archive.
 * FROZEN-AT: <to be filled>. A real run refuses unless this file and DEPS match that commit. Run it from a worktree at
 *   that commit with --db, --model, --ledger and --archive-dir pointing at the main checkout (the worktree's own
 *   ledger is stale). At the placeholder it runs only with --synthetic on a non-archive --db.
 * PRE-REGISTERED RULE (frozen blind: built and self-tested on synthetic data; no real row's outcome was computed):
 *   Rows: script 'verify' with an item, bid, ask, ts and status; the first row per item × fixed UTC−8 day × bid × ask ×
 *     status. BT22 exclusion (R-SCP-4): a row whose ownPrint flags either side, or (no ownPrint logged) whose ownOffers
 *     hold a buy at live.low or a sell at live.high. Zero verify rows read → refused.
 *   Outcome per row and horizon H ∈ {2, 6, 24, 72}h: the bid rests on 1h buckets in (ts, ts + H]; the ask rests from the
 *     bucket after the bid's fill bucket to ts + H. E[net] (% of bid after tax) = Σ_k P(bid first fills in k) × [P(ask
 *     fills after k) × net(ask) + P(not) × net(mark)], mark = the last avgLow in the window; unfilled = 0. A window
 *     with no avgLow print cannot fill: pBid = E[net] = 0. A window past the archive's last seen bucket is censored.
 *     pBid (bid filled by H) and pRT (round trip by H) print beside every E[net] (R-SCP-1's three outcomes).
 *   Fill rule (R-SCP-1 as amended pre-data 2026-12-04, accepted by Ben): PRIMARY = max-hour on the EPL2d cell (the
 *     running max of each bucket's fillProb), whatever EPL2f finds (an EPL2f model may print only as POST-HOC).
 *     Strict (an average crossed) and EF1 (hours independent) are bounds: they print beside each primary and set
 *     FILL-FRAGILE. */

/* PRE-REGISTERED RULE, continued.
 *   Cells (the primary is E[net] at H = 24h, group minus reference, unless named):
 *     S. status: PASS⚠(rule) per warning rule and NOT NOW(rule) per gating rule, each minus PASS-clean (no warning).
 *        Holm across S. UNKNOWN is a count.
 *     R. reach rules on resting bids (verify rows whose ownOffers hold a buy at the row's bid, drawn before the
 *        main dedupe, first such row per item × day × bid × ask): pBid by 6h, rule warned/failed minus ok, for
 *        bidNotTouched, bidPullingAway, fadingBidAboveTodaysLow, staleReach. Holm across R.
 *     L. PASS rows: live instasell above maxBuy (the quote's "not profitably buyable now"), and the live spread net
 *        after tax ≤ 0 (its dwell FILL-NOW), each true minus false.
 *     D. PASS rows: askReachDecay decaying minus not, within strata of day-count ask reach (hit/n ≥ DECAY_REACH_CUT vs
 *        below), weighted by stratum rows; a stratum lacking either group is dropped.
 *     F. PASS rows: `▽ exit side fading` as the quote fires it (fade.trigger or fade.hours set) true minus false.
 *     P. PASS rows, per peak rule (askAbovePeakLevel, askRarelyReached): warned minus ok on reliable and on UNRELIABLE
 *        profiles (windowReliability on the archive's 1h rows before the row's hour; null excluded), and the
 *        interaction (reliable difference minus UNRELIABLE difference).
 *     M. NOT NOW rows whose ONLY non-ok gating rule is sellEarlyTrigger (gating = not in the row's params.warnRules),
 *        split by room = peak.ask.cushionNow ÷ ask at ROOM_CUT: high minus all PASS, low minus all PASS, high minus low.
 *   Interval: item-day cluster bootstrap (the clusters holding any row of the cell are redrawn and the statistic
 *     recomputed), BOOT_ITERS draws, seed BOOT_SEED, 2.5–97.5 percentiles; p = two-sided bootstrap p of zero.
 *   Verdicts: under MIN_ROWS rows or MIN_CLUSTERS clusters in either group → DESCRIPTIVE. Interval excluding zero (in S
 *     and R also Holm-adjusted p < 0.05) → SEPARATES worse|better; a "better" whose group pBid is ≥ FEWER_FILLS lower
 *     → BETTER VIA FEWER FILLS. Interval inside ±DELTA (±DELTA_P for pBid cells) → NO SEPARATION. Anything else →
 *     INCONCLUSIVE. A separation whose point has the opposite sign under strict or EF1 → FILL-FRAGILE. P summary: YES iff
 *     the interaction and the reliable cell both SEPARATE worse. M summary: ROOM SEPARATES iff low − PASS separates
 *     worse, high − PASS does not, and high − low separates better. A FILL-FRAGILE or DESCRIPTIVE part carries into its
 *     summary. */

/* PRE-REGISTERED RULE, continued.
 *   Decision table (SCP3 acts; DESCRIPTIVE, INCONCLUSIVE, FILL-FRAGILE and BETTER VIA FEWER FILLS change nothing):
 *     S warning: worse → candidate gate; better → delete the warning; NO SEPARATION → delete the warning.
 *     S gate: worse → stays; better → demote to a warning or delete; NO SEPARATION → delete.
 *     R: worse (bids fill less) → the rule stays; better or NO SEPARATION → delete it.
 *     L: worse → the quote's live read becomes a pitch caution; else SCP4's price label is enough.
 *     D: worse → ask-reach-decay passes; better or NO SEPARATION → the note is deleted.
 *     F: worse → the fade note stays; better or NO SEPARATION → it is deleted.
 *     P: YES → a reliability check where that rule reads the profile; else none.
 *     M: ROOM SEPARATES → sellEarlyTrigger gates only under the room cut; else unchanged.
 * PRIOR LOOKS: SCP1's schema from one real row; row counts by status from a run with every outcome censored; the
 *   review's input-field counts. The 2026-12-04 fill calibration that chose max-hour read archive bars from that day,
 *   when verify rows began; no verify row's outcome was computed.
 * DISCLOSED: Ben's own fills print in the archive buckets of picks he placed, which can make PASS rows look more
 *   fillable than unplaced NOT NOW rows; sweep-level (day) shocks are not clustered beyond item-day.
 * POST-HOC rule: anything added after FROZEN-AT is labelled POST-HOC in its output line and decides nothing. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as archive from '../lib/market/archive.mjs';
import { lastSeen, roundTripNet } from '../lib/market/placement.mjs';
import { fillProb } from '../lib/market/fillmodel.mjs';
import { loadFillModel } from '../lib/market/expectedfill.mjs';
import { holm } from '../lib/signal/cluster-ci.mjs';
import { frozenAt, frozenCheck, refuseRun } from '../lib/signal/frozen.mjs';
import { readSuggestionLines } from '../lib/render/suggestlog.mjs';
import { parseArgs } from '../lib/render/cli.mjs';
import { windowReliability } from '../../js/windowread.mjs';
import { tax } from '../../js/money-math.js';

/* INTERPRETATIONS (plan-silent details, fixed before the first run):
 *   day = floor((ts − 8h) / 86400) (fixed UTC−8); clusters are item × day. TZ America/Los_Angeles is set in main and
 *     the selftest (windowReliability's local days).
 *   a bucket fills with fillProb(model, { side, level, bucket }); strict = the same call on an empty model. Missing
 *     buckets contribute 0.
 *   L uses the trio's maxBuy at the pick's own ask, a proxy for the quote's maxBuyForExit(optSell).
 *   live spread net = live.high − tax(live.high) − live.low; a row missing a field is excluded from that cell only.
 *   reliability series: the archive's 1h rows in [hour(ts) − 20d, hour(ts)) as { timestamp, … }, now = ts.
 *   resting bid = an ownOffers buy with price === row.bid (any fill state).
 *   M: a gating rule's unknown counts as non-ok (judge would say UNKNOWN, not PASS, with the trigger demoted).
 *   dedupe runs before the BT22 drop: a flagged first row claims its key. */
export const HORIZONS = [2, 6, 24, 72], PRIMARY_H = 24, BID_READ_H = 6;
export const MIN_ROWS = 20, MIN_CLUSTERS = 10, BOOT_ITERS = 2000, BOOT_SEED = 20261204;
export const DELTA = 0.005, DELTA_P = 0.10, FEWER_FILLS = 0.05;   // equivalence margins and the fewer-fills cut
export const DECAY_REACH_CUT = 0.7, ROOM_CUT = 0.005;   // placeholders, frozen with the scorer
export const MODEL_SHA256 = '3f8993f02fbe84d482a218f4d9578e970f82256d1124dec15b381cf43e5b333f';   // EPL2d's saved model
export const REACH_RULES = ['bidNotTouched', 'bidPullingAway', 'fadingBidAboveTodaysLow', 'staleReach'];
export const PEAK_RULES = ['askAbovePeakLevel', 'askRarelyReached'];
const H = 3600, EMPTY_MODEL = { cuts: {}, cells: {} };
export const dayOf = ts => Math.floor((ts - 8 * H) / 86400);

export function cumulative(ps, agg) {
  let F = 0, q = 1;
  return ps.map(p => { if (agg === 'max') F = Math.max(F, p); else { q *= 1 - Math.min(1, Math.max(0, p)); F = 1 - q; } return F; });
}

export const FILL_RULES = { maxhour: { agg: 'max', empty: false }, strict: { agg: 'max', empty: true }, ef1: { agg: 'indep', empty: false } };

export function scoreRow(series, row, h, { model, rule, nowSec }) {
  const { agg, empty } = FILL_RULES[rule], m = empty ? EMPTY_MODEL : model, end = row.ts + h * H;
  if (end > lastSeen(nowSec)) return { status: 'censored' };
  const win = series.filter(b => b.ts > row.ts && b.ts <= end);
  let mark = null;
  for (const b of win) if (b.avgLowPrice != null) mark = b.avgLowPrice;
  if (mark == null) return { status: 'scored', pBid: 0, pRT: 0, eNet: 0 };
  const pb = win.map(b => fillProb(m, { side: 'buy', level: row.bid, bucket: b }));
  const F = cumulative(pb, agg), nAsk = roundTripNet('buy', row.bid, row.ask).netFrac, nMark = roundTripNet('buy', row.bid, mark).netFrac;
  let eNet = 0, pRT = 0;
  for (let k = 0; k < win.length; k++) {
    const Pk = F[k] - (k ? F[k - 1] : 0);
    if (Pk <= 0) continue;
    const pa = win.slice(k + 1).map(b => fillProb(m, { side: 'sell', level: row.ask, bucket: b }));
    const G = pa.length ? cumulative(pa, agg)[pa.length - 1] : 0;
    eNet += Pk * (G * nAsk + (1 - G) * nMark);
    pRT += Pk * G;
  }
  return { status: 'scored', pBid: F.length ? F[F.length - 1] : 0, pRT, eNet };
}

export function bt22Flag(row) {
  if (row.ownPrint) return !!(row.ownPrint.bid || row.ownPrint.ask);
  const L = row.live || {};
  return (row.ownOffers || []).some(o => (o.side === 'buy' && o.price === L.low) || (o.side === 'sell' && o.price === L.high));
}

export const restingBid = r => (r.ownOffers || []).some(o => o.side === 'buy' && o.price === r.bid);

/* → { rows (main population), resting (R's population), drop }. */
export function selectRows(rows) {
  const seen = new Set(), seenR = new Set(), out = [], resting = [], drop = { invalid: 0, duplicate: 0, bt22: 0 };
  for (const r of [...rows].sort((a, b) => a.ts - b.ts)) {
    if (r.script !== 'verify') continue;
    if (r.itemId == null || !(r.bid > 0) || !(r.ask > 0) || !(r.ts > 0) || !['PASS', 'FAIL', 'UNKNOWN'].includes(r.status)) { drop.invalid++; continue; }
    r.rules ||= {};
    const flagged = bt22Flag(r), pair = `${r.itemId}|${dayOf(r.ts)}|${r.bid}|${r.ask}`;
    if (!flagged && restingBid(r) && !seenR.has(pair)) { seenR.add(pair); resting.push(r); }
    const key = `${pair}|${r.status}`;
    if (seen.has(key)) { drop.duplicate++; continue; }
    seen.add(key);
    if (flagged) { drop.bt22++; continue; }
    out.push(r);
  }
  return { rows: out, resting, drop };
}

const clusterOf = r => `${r.itemId}|${dayOf(r.ts)}`;
const meanOf = (xs, v) => xs.reduce((s, r) => s + v(r), 0) / xs.length;

/* Item-day cluster bootstrap of stat(rows) over `rows` (a resample repeats rows; stat must count repeats). */
export function clusterBoot(rows, stat, { iters = BOOT_ITERS, seed = BOOT_SEED } = {}) {
  const point = stat(rows);
  if (point == null) return { point: null, lo: null, hi: null, p: null };
  if (!iters) return { point, lo: null, hi: null, p: null };
  const byCl = new Map();
  for (const r of rows) (byCl.get(clusterOf(r)) || byCl.set(clusterOf(r), []).get(clusterOf(r))).push(r);
  const cs = [...byCl.values()];
  let s = seed >>> 0;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const out = [];
  for (let i = 0; i < iters; i++) {
    const draw = [];
    for (let k = 0; k < cs.length; k++) draw.push(...cs[Math.floor(rnd() * cs.length)]);
    const v = stat(draw);
    if (v != null) out.push(v);
  }
  if (out.length < iters / 4) return { point, lo: null, hi: null, p: null };
  out.sort((x, y) => x - y);
  const below = out.filter(x => x <= 0).length, above = out.filter(x => x >= 0).length;
  return { point, lo: out[Math.floor(out.length * 0.025)], hi: out[Math.floor(out.length * 0.975)], p: Math.min(1, (2 * Math.min(below, above)) / out.length) };
}

/* mean(A) − mean(B) on value; strata → the stratum-row-weighted mean of within-stratum differences. */
export function groupDiff(A, B, value, { strata = null, iters = BOOT_ITERS, seed = BOOT_SEED } = {}) {
  const a = A.filter(r => Number.isFinite(value(r))), b = B.filter(r => Number.isFinite(value(r)));
  const inA = new Set(a), inB = new Set(b);
  const diff = (ga, gb) => (ga.length && gb.length ? meanOf(ga, value) - meanOf(gb, value) : null);
  const stat = rs => {
    const ga = rs.filter(r => inA.has(r)), gb = rs.filter(r => inB.has(r));
    if (!strata) return diff(ga, gb);
    let w = 0, s = 0;
    for (const k of new Set(rs.map(strata))) {
      const d = diff(ga.filter(r => strata(r) === k), gb.filter(r => strata(r) === k));
      if (d == null) continue;
      const n = ga.filter(r => strata(r) === k).length + gb.filter(r => strata(r) === k).length;
      s += d * n; w += n;
    }
    return w ? s / w : null;
  };
  const nCl = xs => new Set(xs.map(clusterOf)).size;
  return { nA: a.length, nB: b.length, cA: nCl(a), cB: nCl(b), ...clusterBoot([...new Set([...a, ...b])], stat, { iters, seed }) };
}

const powered = d => d.nA >= MIN_ROWS && d.nB >= MIN_ROWS && d.cA >= MIN_CLUSTERS && d.cB >= MIN_CLUSTERS;
export function verdict(d, { bounds = [], pAdj, delta = DELTA, pBidDiff = null } = {}) {
  if (d.point == null || d.lo == null || !powered(d)) return 'DESCRIPTIVE';
  const excl = d.lo > 0 || d.hi < 0, holmOk = pAdj === undefined || (pAdj != null && pAdj < 0.05);
  if (excl && holmOk) {
    if (bounds.some(b => b != null && b * d.point < 0)) return 'FILL-FRAGILE';
    if (d.point < 0) return 'SEPARATES worse';
    return pBidDiff != null && pBidDiff <= -FEWER_FILLS ? 'BETTER VIA FEWER FILLS' : 'SEPARATES better';
  }
  return d.lo >= -delta && d.hi <= delta ? 'NO SEPARATION' : 'INCONCLUSIVE';
}

export function scoreAll(rows, seriesOf, { model, nowSec }) {
  return rows.map(r => {
    const s = seriesOf(r.itemId), o = {};
    for (const rule of Object.keys(FILL_RULES)) { o[rule] = {}; for (const h of HORIZONS) o[rule][h] = scoreRow(s, r, h, { model, rule, nowSec }); }
    return o;
  });
}

const val = (rule, h, f = 'eNet') => r => (r.sc?.[rule]?.[h]?.status === 'scored' ? r.sc[rule][h][f] : NaN);
const prim = val('maxhour', PRIMARY_H);
const gatingNonOk = r => {
  const warn = new Set(r.params?.warnRules || []);
  return Object.entries(r.rules).filter(([k, v]) => !warn.has(k) && v !== 'ok' && v !== 'warn').map(([k]) => k);
};

/* One cell on (h, f): the max-hour primary with its bootstrap; strict/EF1, ΔpBid, ΔpRT and the other horizons at the same h and f. */
function measure(A, B, { h = PRIMARY_H, f = 'eNet' } = {}, extra = {}) {
  const d = groupDiff(A, B, val('maxhour', h, f), extra), pt = (rule, hh, ff) => groupDiff(A, B, val(rule, hh, ff), { ...extra, iters: 0 }).point;
  return { ...d, bounds: [pt('strict', h, f), pt('ef1', h, f)], pBidDiff: pt('maxhour', h, 'pBid'), pRTDiff: pt('maxhour', h, 'pRT'),
    horizons: HORIZONS.filter(x => x !== h).map(x => [x, pt('maxhour', x, f)]) };
}

export function cells(rows, resting = []) {
  const pass = rows.filter(r => r.status === 'PASS'), clean = pass.filter(r => !r.warned);
  const ruleNames = [...new Set(rows.flatMap(r => Object.keys(r.rules)))].sort();
  const out = { S: [], R: [], L: [], D: null, F: null, P: [], M: null, unknown: rows.filter(r => r.status === 'UNKNOWN').length,
    counts: { pass: pass.length, clean: clean.length, fail: rows.filter(r => r.status === 'FAIL').length, resting: resting.length } };
  for (const rule of ruleNames) {
    const warned = pass.filter(r => r.rules[rule] === 'warn'), failed = rows.filter(r => r.status === 'FAIL' && r.rules[rule] === 'fail');
    if (warned.length) out.S.push({ cell: `PASS⚠ ${rule}`, ...measure(warned, clean) });
    if (failed.length) out.S.push({ cell: `NOT NOW ${rule}`, ...measure(failed, clean) });
  }
  for (const rule of REACH_RULES) {
    const bad = resting.filter(r => ['warn', 'fail'].includes(r.rules[rule])), ok = resting.filter(r => r.rules[rule] === 'ok');
    out.R.push({ cell: `resting bid, ${rule}`, delta: DELTA_P, ...measure(bad, ok, { h: BID_READ_H, f: 'pBid' }) });
  }
  const has = r => r.live && Number.isFinite(r.live.low) && Number.isFinite(r.live.high);
  const nbn = r => r.live.low > r.maxBuy, spread = r => r.live.high - tax(r.live.high) - r.live.low <= 0;
  const lp = pass.filter(r => has(r) && Number.isFinite(r.maxBuy)), ls = pass.filter(has);
  out.L.push({ cell: 'PASS, live instasell > maxBuy', ...measure(lp.filter(nbn), lp.filter(r => !nbn(r))) });
  out.L.push({ cell: 'PASS, live spread net ≤ 0', ...measure(ls.filter(spread), ls.filter(r => !spread(r))) });
  const dp = pass.filter(r => r.decay && typeof r.decay.decaying === 'boolean' && r.day?.ask?.n > 0);
  out.D = { cell: 'PASS, ask-reach decaying (within day-reach strata)', ...measure(dp.filter(r => r.decay.decaying), dp.filter(r => !r.decay.decaying), {}, { strata: r => (r.day.ask.hit / r.day.ask.n >= DECAY_REACH_CUT ? 'hi' : 'lo') }) };
  const fp = pass.filter(r => r.fade), fading = r => r.fade.trigger === true || r.fade.hours != null;
  out.F = { cell: 'PASS, exit side fading', ...measure(fp.filter(fading), fp.filter(r => !fading(r))) };
  const pSum = [];
  for (const rule of PEAK_RULES) {
    const g = pass.filter(r => typeof r.reliable === 'boolean' && ['warn', 'ok'].includes(r.rules[rule]));
    const sub = rel => g.filter(r => r.reliable === rel), w = r => r.rules[rule] === 'warn';
    const rel = { cell: `PASS ${rule}, reliable profile`, ...measure(sub(true).filter(w), sub(true).filter(r => !w(r))) };
    const unr = { cell: `PASS ${rule}, UNRELIABLE profile`, ...measure(sub(false).filter(w), sub(false).filter(r => !w(r))) };
    const dOf = (rs, v) => { const a = rs.filter(w), b = rs.filter(r => !w(r)); return a.length && b.length ? meanOf(a, v) - meanOf(b, v) : null; };
    const ixOf = (v, iters) => clusterBoot(g.filter(r => Number.isFinite(v(r))), rs => { const x = dOf(rs.filter(r => r.reliable), v), y = dOf(rs.filter(r => !r.reliable), v); return x == null || y == null ? null : x - y; }, { iters });
    const inter = ixOf(prim, BOOT_ITERS), ixBounds = ['strict', 'ef1'].map(rl => ixOf(val(rl, PRIMARY_H), 0).point);
    const ix = { cell: `PASS ${rule}, interaction (reliable − UNRELIABLE)`, nA: Math.min(rel.nA, rel.nB), nB: Math.min(unr.nA, unr.nB), cA: Math.min(rel.cA, rel.cB), cB: Math.min(unr.cA, unr.cB), ...inter, bounds: ixBounds };
    out.P.push(rel, unr, ix);
    pSum.push({ rule, rel, unr, ix });
  }
  const sel = rows.filter(r => r.status === 'FAIL' && r.rules.sellEarlyTrigger === 'fail' && Number.isFinite(r.peak?.ask?.cushionNow) && gatingNonOk(r).join() === 'sellEarlyTrigger');
  const room = r => r.peak.ask.cushionNow / r.ask, hiR = sel.filter(r => room(r) >= ROOM_CUT), loR = sel.filter(r => room(r) < ROOM_CUT);
  out.M = { high: { cell: 'sellEarlyTrigger-only NOT NOW, room ≥ cut − PASS', ...measure(hiR, pass) }, low: { cell: 'sellEarlyTrigger-only NOT NOW, room < cut − PASS', ...measure(loR, pass) }, diff: { cell: 'room high − low', ...measure(hiR, loR) } };
  for (const fam of ['S', 'R']) {
    const adj = holm(out[fam].map(c => (powered(c) && c.p != null ? c.p : null)));
    out[fam].forEach((c, i) => { c.pAdj = adj[i] ?? null; c.verdict = verdict(c, { bounds: c.bounds, pAdj: c.pAdj, delta: c.delta ?? DELTA, pBidDiff: fam === 'S' ? c.pBidDiff : null }); });
  }
  for (const c of [...out.L, out.D, out.F, ...out.P, out.M.high, out.M.low, out.M.diff]) c.verdict = verdict(c, { bounds: c.bounds, pBidDiff: c.pBidDiff });
  const carry = parts => (parts.some(c => c.verdict === 'DESCRIPTIVE') ? 'DESCRIPTIVE' : parts.some(c => c.verdict === 'FILL-FRAGILE') ? 'FILL-FRAGILE' : null);
  out.Psum = pSum.map(({ rule, rel, unr, ix }) => ({ rule, verdict: carry([rel, unr, ix]) ?? (rel.verdict === 'SEPARATES worse' && ix.verdict === 'SEPARATES worse' ? 'YES' : 'NO') }));
  const m = out.M;
  m.verdict = carry([m.high, m.low, m.diff]) ?? (m.low.verdict === 'SEPARATES worse' && m.high.verdict !== 'SEPARATES worse' && m.diff.verdict === 'SEPARATES better' ? 'ROOM SEPARATES' : 'ROOM DOES NOT SEPARATE');
  return out;
}

const pct = x => (x == null || !Number.isFinite(x) ? '—' : `${(100 * x).toFixed(2)}%`);
function line(c) {
  const ci = c.lo == null ? '' : ` [${pct(c.lo)}, ${pct(c.hi)}]`, hz = (c.horizons || []).map(([h, v]) => `${h}h ${pct(v)}`).join(' ');
  return `  ${c.verdict.padEnd(22)} ${c.cell}: ${pct(c.point)}${ci}${c.pAdj != null ? ` pHolm ${c.pAdj.toFixed(3)}` : ''} | n ${c.nA}/${c.nB} clusters ${c.cA}/${c.cB}`
    + (c.bounds?.length ? ` | strict ${pct(c.bounds[0])} EF1 ${pct(c.bounds[1])}` : '') + (c.pBidDiff !== undefined ? ` | ΔpBid ${pct(c.pBidDiff)} ΔpRT ${pct(c.pRTDiff)}` : '') + (hz ? ` | ${hz}` : '');
}
export function render(out, meta) {
  return [`join-verify-outcomes (SCP2) — archive end ${meta.archiveEnd}; FROZEN-AT ${meta.frozen.sha ?? '(placeholder)'} ${meta.frozen.state}${meta.postHoc ? ' — POST-HOC RUN, decides nothing' : ''}${meta.synthetic ? ' — SYNTHETIC RUN, decides nothing' : ''}`,
    `rows: ${meta.rows} scored (dropped: invalid ${meta.drop.invalid}, duplicate ${meta.drop.duplicate}, BT22 ${meta.drop.bt22}); PASS ${out.counts.pass} (clean ${out.counts.clean}), NOT NOW ${out.counts.fail}, UNKNOWN ${out.unknown} (count only); resting-bid rows ${out.counts.resting}`,
    `fill: max-hour primary (model ${meta.modelNote}); strict and EF1 bounds. Primary = E[net] at ${PRIMARY_H}h, group minus reference; NO SEPARATION needs the interval inside ±${pct(DELTA)} (±${pct(DELTA_P)} for pBid).`,
    '', 'S. status (Holm across S):', ...out.S.map(line), '', `R. reach rules on resting bids, pBid by ${BID_READ_H}h (Holm across R):`, ...out.R.map(line),
    '', 'L. live-price reads on PASS:', ...out.L.map(line), '', 'D. ask-reach decay:', line(out.D), '', 'F. exit side fading:', line(out.F),
    '', 'P. peak rules by profile reliability:', ...out.P.map(line), ...out.Psum.map(s => `  ${s.rule}: reliability matters: ${s.verdict}`),
    '', `M. sellEarlyTrigger room (cut ${ROOM_CUT * 100}%): ${out.M.verdict}`, line(out.M.high), line(out.M.low), line(out.M.diff)].join('\n');
}

const SELF = fileURLToPath(import.meta.url), ROOT = fileURLToPath(new URL('../../', import.meta.url));
export const DEPS = ['pipeline/lib/market/archive.mjs', 'pipeline/lib/market/placement.mjs', 'pipeline/lib/market/fillmodel.mjs',
  'pipeline/lib/market/expectedfill.mjs', 'pipeline/lib/signal/cluster-ci.mjs', 'pipeline/lib/signal/frozen.mjs', 'pipeline/lib/render/suggestlog.mjs', 'pipeline/lib/render/cli.mjs',
  'js/windowread.mjs', 'js/forward-reach.mjs', 'js/quotecore.js', 'js/money-math.js', 'js/money-format.js'];
export const MODEL_PATH = path.join(ROOT, 'pipeline/.cache/fill-model.json');

async function main() {
  process.env.TZ = 'America/Los_Angeles';
  const args = parseArgs(process.argv.slice(2));
  if (args.selftest) { selftest(); return; }
  const dbPath = args.db || archive.DEFAULT_DB;
  const refuse = why => { console.error(`join-verify-outcomes: refused — ${why}`); process.exitCode = 2; };
  if (args.db && !fs.existsSync(String(args.db))) return refuse(`--db ${args.db} is not a file.`);
  const frozen = frozenCheck({ text: fs.readFileSync(SELF, 'utf8'), rel: 'pipeline/commands/join-verify-outcomes.mjs', deps: DEPS, root: ROOT });
  if (frozen.state === 'placeholder' && !args.synthetic) return refuse('FROZEN-AT is the placeholder (only --synthetic runs before the freeze).');
  const lm = loadFillModel(args.model || MODEL_PATH), modelOk = !!lm && lm.sha256 === MODEL_SHA256;
  if (refuseRun(args, frozen, archive.DEFAULT_DB)) return refuse(`FROZEN-AT is ${frozen.state}${frozen.deps?.length ? `, dependencies differ (${frozen.deps.join(', ')}): run from \`git worktree add <tmp> ${frozen.sha}\` with --db, --model, --ledger and --archive-dir pointing at this checkout` : ''}. --post-hoc runs anyway and labels the output.`);
  if (!modelOk && !args['post-hoc'] && !args.synthetic) return refuse(`fill model ${lm ? `sha256 ${lm.sha256.slice(0, 16)} ≠ frozen` : 'missing'}.`);
  const lines = readSuggestionLines({ includeVerify: true, ...(args.ledger ? { ledger: String(args.ledger) } : {}), ...(args['archive-dir'] ? { archiveDir: String(args['archive-dir']) } : {}) });
  const raw = lines.map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  const { rows, resting, drop } = selectRows(raw);
  if (!rows.length) return refuse('zero verify rows read (from a worktree, pass --ledger and --archive-dir from the main checkout).');
  const db = archive.open(dbPath, { readonly: true }), cache = new Map();
  const seriesOf = id => cache.get(id) ?? cache.set(id, db.seriesFor(id, '1h')).get(id);
  const last = db.db.prepare("SELECT MAX(ts) AS m FROM buckets WHERE grain = '1h'").get().m, nowSec = last + H;
  const all = [...new Set([...rows, ...resting])], sc = scoreAll(all, seriesOf, { model: lm?.model ?? EMPTY_MODEL, nowSec });
  all.forEach((r, i) => {
    r.sc = sc[i];
    const hr = Math.floor(r.ts / H) * H, ser = seriesOf(r.itemId).filter(b => b.ts >= hr - 20 * 86400 && b.ts < hr).map(b => ({ ...b, timestamp: b.ts }));
    r.reliable = windowReliability(ser, { now: new Date(r.ts * 1000) }).reliable;
  });
  const out = cells(rows, resting);
  console.log(render(out, { archiveEnd: new Date(last * 1000).toISOString(), frozen, postHoc: !!args['post-hoc'], synthetic: !!args.synthetic, rows: rows.length, drop, modelNote: modelOk ? `sha256 ${MODEL_SHA256.slice(0, 16)}` : 'NOT the frozen model' }));
  if (typeof args.json === 'string') fs.writeFileSync(args.json, JSON.stringify({ drop, out }, null, 1));
}

/* ---- selftest: synthetic, in memory; the right answer is known both ways ---- */
export function selftest() {
  process.env.TZ = 'America/Los_Angeles';
  const assert = (c, m) => { if (!c) throw new Error(`selftest: ${m}`); };
  const near = (a, b, e = 1e-9) => Math.abs(a - b) < e;
  const mx = cumulative([0.2, 0.5, 0.3], 'max'), ind = cumulative([0.2, 0.5, 0.3], 'indep');
  assert(near(mx[0], 0.2) && near(mx[1], 0.5) && near(mx[2], 0.5), 'max curve is the running max');
  assert(near(ind[1], 0.6) && near(ind[2], 0.72), 'indep curve is 1 − Π(1 − p)');
  const T0 = 1_800_000_000 - (1_800_000_000 % H), b = (k, lo, hi) => ({ ts: T0 + k * H, avgLowPrice: lo, avgHighPrice: hi, lowPriceVolume: 5, highPriceVolume: 5 });
  const S1 = [b(1, 105, 110), b(2, 99, 108), b(3, 104, 115), b(4, 110, 121), b(5, 111, 118)];
  const row = { ts: T0 + 600, bid: 100, ask: 120 }, now = T0 + 40 * H;
  const r1 = scoreRow(S1, row, 6, { model: null, rule: 'strict', nowSec: now });
  assert(r1.status === 'scored' && near(r1.pBid, 1) && near(r1.pRT, 1) && near(r1.eNet, roundTripNet('buy', 100, 120).netFrac), 'strict: bid then ask fill → ask net');
  const r2 = scoreRow(S1, { ...row, ask: 130 }, 6, { model: null, rule: 'strict', nowSec: now });
  assert(near(r2.pRT, 0) && near(r2.eNet, roundTripNet('buy', 100, 111).netFrac), 'strict: no exit → marked at the last avgLow');
  assert(near(scoreRow(S1, { ...row, bid: 90 }, 6, { model: null, rule: 'strict', nowSec: now }).eNet, 0), 'unfilled nets 0');
  assert(scoreRow(S1, row, 72, { model: null, rule: 'strict', nowSec: now }).status === 'censored', 'a window past the last seen bucket is censored');
  assert(scoreRow(S1, row, 2, { model: null, rule: 'strict', nowSec: now }).pBid === 1 && scoreRow(S1, { ...row, ts: T0 + 2 * H + 1 }, 2, { model: null, rule: 'strict', nowSec: now }).pBid === 0, 'the bid rests only on buckets after ts');
  const noLow = scoreRow([{ ts: T0 + H, avgLowPrice: null, avgHighPrice: 110, lowPriceVolume: 0, highPriceVolume: 3 }], row, 2, { model: null, rule: 'strict', nowSec: now });
  assert(noLow.status === 'scored' && noLow.pBid === 0 && noLow.eNet === 0, 'a window with no low print scores unfilled, not censored');
  // a real (non-empty) model: max-hour credits a near miss that strict does not, and stays at or under EF1.
  const M = { cuts: { 'buy|0': { vol: [], gap: [] }, 'sell|0': { vol: [], gap: [] } }, cells: { 'buy|0': [0, 0, 0.005, 0.02, 0.05], 'sell|0': [0, 0, 0.005, 0.02, 0.05] } };
  const near1 = [b(1, 101, 104), b(2, 101, 104), b(3, 101, 104)];
  const pm = scoreRow(near1, row, 3, { model: M, rule: 'maxhour', nowSec: now }), ps = scoreRow(near1, row, 3, { model: M, rule: 'strict', nowSec: now }), pe = scoreRow(near1, row, 3, { model: M, rule: 'ef1', nowSec: now });
  assert(ps.pBid === 0 && near(pm.pBid, 0.4) && pe.pBid > pm.pBid, `max-hour credits a 1% near miss (got ${pm.pBid}); strict does not; EF1 exceeds max-hour`);
  assert(bt22Flag({ ownPrint: { bid: { price: 1 }, ask: null } }) && !bt22Flag({ ownPrint: { bid: null, ask: null } }), 'ownPrint decides when present');
  assert(bt22Flag({ live: { low: 7, high: 9 }, ownOffers: [{ side: 'sell', price: 9 }] }) && !bt22Flag({ live: { low: 7, high: 9 }, ownOffers: [{ side: 'buy', price: 6 }] }), 'ownOffers at live flag, elsewhere not');
  const base = { script: 'verify', itemId: 1, bid: 100, ask: 120, status: 'PASS', ts: T0, live: { low: 98, high: 104 } };
  const sel = selectRows([base, { ...base, ts: T0 + 60, ownOffers: [{ side: 'buy', price: 100 }] }, { ...base, status: 'FAIL', ts: T0 + 90 }, { ...base, script: 'quote' }, { ...base, itemId: 2, ownPrint: { bid: { price: 1 } } }]);
  assert(sel.rows.length === 2 && sel.drop.duplicate === 1 && sel.drop.invalid === 0 && sel.drop.bt22 === 1, 'dedupe per item-day-pair-status; BT22 dropped; non-verify rows skipped');
  assert(sel.resting.length === 1 && sel.resting[0].ts === T0 + 60, 'R draws its resting row before the main dedupe');
  assert(selectRows([{ ...base, bid: 0 }]).drop.invalid === 1, 'a verify row without a bid is invalid');
  // Known both ways on 40 items. Good markets rise through the ask after the bid fills; bad ones fall.
  const mkSeries = good => [b(1, 101, 104), b(2, 99, 103), b(3, good ? 112 : 92, good ? 121 : 95), ...Array.from({ length: 30 }, (_, k) => b(4 + k, good ? 115 : 90, good ? 122 : 93))];
  const mk = (i, o) => ({ script: 'verify', itemId: i + 1, ts: T0 + 600, bid: 100, ask: 120, maxBuy: 110, warned: false, status: 'PASS', params: { warnRules: ['wRule'] },
    rules: { zRule: 'ok', sellEarlyTrigger: 'ok', otherGate: 'ok', wRule: 'ok' }, live: { low: 100, high: 104 }, decay: { decaying: false }, fade: { trigger: false, hours: null },
    day: { ask: { hit: 10, n: 14 } }, peak: { ask: { cushionNow: 0 } }, ...o });
  const run = rows => { const sc = scoreAll(rows, id => mkSeries(rows[id - 1].good), { model: EMPTY_MODEL, nowSec: now }); rows.forEach((r, i) => { r.sc = sc[i]; }); return cells(rows); };
  const status = (bad, good) => Array.from({ length: 40 }, (_, i) => mk(i, { good: good(i), ...(bad(i) ? { status: 'FAIL', rules: { ...mk(i).rules, zRule: 'fail' } } : {}) }));
  const sep = run(status(i => i >= 20, i => i < 20)).S.find(c => c.cell === 'NOT NOW zRule');
  assert(sep && sep.verdict === 'SEPARATES worse' && sep.point < 0, `a gate whose picks lose separates worse (got ${sep?.verdict})`);
  const nul = run(status(i => i % 2 === 1, i => Math.floor(i / 2) % 2 === 0)).S.find(c => c.cell === 'NOT NOW zRule');
  assert(nul && nul.verdict === 'INCONCLUSIVE' && near(nul.point, 0), `a balanced unrelated gate is not a separation; its wide interval is INCONCLUSIVE, not a null (got ${nul?.verdict})`);
  const same = run(status(i => i % 2 === 1, () => true)).S.find(c => c.cell === 'NOT NOW zRule');
  assert(same.verdict === 'NO SEPARATION', `identical outcomes give an interval inside ±DELTA (got ${same.verdict})`);
  assert(run(status(i => i >= 35, i => i < 35)).S.find(c => c.cell === 'NOT NOW zRule').verdict === 'DESCRIPTIVE', 'a cell under MIN_ROWS is descriptive');
  // F: the quote's fading (hours set) on PASS rows, known both ways.
  const fadeRows = Array.from({ length: 40 }, (_, i) => mk(i, { good: i < 20, fade: { trigger: false, hours: i >= 20 ? 3 : null } }));
  assert(run(fadeRows).F.verdict === 'SEPARATES worse', 'F reads fade.hours, not only fade.trigger');
  // D: decaying rows lose within each reach stratum.
  const dRows = Array.from({ length: 40 }, (_, i) => mk(i, { good: i % 4 < 2, decay: { decaying: i % 4 >= 2 }, day: { ask: { hit: i % 2 ? 12 : 4, n: 14 } } }));
  assert(run(dRows).D.verdict === 'SEPARATES worse', 'D separates within strata');
  // M: only rows whose sole failing gate is sellEarlyTrigger enter; low room loses, high room wins.
  const mRows = [...Array.from({ length: 40 }, (_, i) => mk(i, { good: true })),
    ...Array.from({ length: 60 }, (_, i) => mk(40 + i, { status: 'FAIL', good: i < 30, rules: { ...mk(0).rules, sellEarlyTrigger: 'fail', ...(i % 10 === 9 ? { otherGate: 'fail' } : i % 10 === 3 ? { wRule: 'unknown' } : {}) }, peak: { ask: { cushionNow: i < 30 ? 2 : -2 } } }))];
  const mo = run(mRows).M;
  assert(mo.high.nA === 27 && mo.low.nA === 27, `rows failing another gate are excluded from M (high ${mo.high.nA}, low ${mo.low.nA})`);
  assert(mo.verdict === 'ROOM SEPARATES', `room separates when only low-room trigger picks lose (got ${mo.verdict})`);
  // P: the warning loses on reliable profiles and means nothing on UNRELIABLE ones.
  const pRows = Array.from({ length: 80 }, (_, i) => { const rel = i < 40, warn = i % 2 === 1; return mk(i, { reliable: rel, good: rel ? !warn : Math.floor(i / 2) % 2 === 0, rules: { ...mk(0).rules, askRarelyReached: warn ? 'warn' : 'ok', askAbovePeakLevel: 'ok' } }); });
  const po = run(pRows);
  const pix = po.P.find(c => c.cell === 'PASS askRarelyReached, interaction (reliable − UNRELIABLE)');
  assert(pix.bounds.length === 2 && pix.bounds.every(x => near(x, pix.point)), 'the interaction carries strict and EF1 bounds (equal to the point on an empty model)');
  assert(po.Psum.find(s => s.rule === 'askRarelyReached').verdict === 'YES', `reliability matters when the warning separates only on reliable profiles (got ${po.Psum.find(s => s.rule === 'askRarelyReached').verdict})`);
  const pRow = (i, rel, warn, good) => mk(i, { reliable: rel, good, rules: { ...mk(0).rules, askRarelyReached: warn ? 'warn' : 'ok', askAbovePeakLevel: 'ok' } });
  const both = run(Array.from({ length: 80 }, (_, i) => pRow(i, i < 40, i % 2 === 1, i % 2 === 0))).Psum.find(s => s.rule === 'askRarelyReached');
  assert(both.verdict === 'NO', `a warning that separates equally on both profiles is not a reliability effect (got ${both.verdict})`);
  const unrOnly = run(Array.from({ length: 80 }, (_, i) => pRow(i, i < 40, i % 2 === 1, i < 40 || i % 2 === 1))).Psum.find(s => s.rule === 'askRarelyReached');
  assert(unrOnly.verdict === 'NO', `an interaction without a reliable-profile separation is not YES (got ${unrOnly.verdict})`);
  const thin = run(Array.from({ length: 50 }, (_, i) => pRow(i, i < 40, i % 2 === 1, i < 40 ? i % 2 === 0 : true))).Psum.find(s => s.rule === 'askRarelyReached');
  assert(thin.verdict === 'DESCRIPTIVE', `a summary over an underpowered part is DESCRIPTIVE (got ${thin.verdict})`);
  // F: fading picks score better only because their bids never fill.
  const fewer = run(Array.from({ length: 40 }, (_, i) => mk(i, { good: false, ...(i >= 20 ? { bid: 80, fade: { trigger: false, hours: 2 } } : {}) }))).F;
  assert(fewer.verdict === 'BETTER VIA FEWER FILLS', `a better that fills less is labelled in a cell (got ${fewer.verdict})`);
  // R: pBid at 6h, margin ±DELTA_P, bounds and horizons at the cell's own horizon.
  const rest = Array.from({ length: 80 }, (_, i) => mk(i, { good: true, bid: i === 79 ? 80 : 100, rules: { ...mk(0).rules, bidNotTouched: i < 40 ? 'warn' : 'ok' } }));
  const rsc = scoreAll(rest, () => mkSeries(true), { model: EMPTY_MODEL, nowSec: now }); rest.forEach((r, i) => { r.sc = rsc[i]; });
  const rc = cells([], rest).R.find(c => c.cell.endsWith('bidNotTouched'));
  assert(rc.verdict === 'NO SEPARATION' && near(rc.point, 0.025), `R's pBid cell uses ±DELTA_P (got ${rc.verdict}, ${rc.point})`);
  assert(near(rc.bounds[0], rc.point), 'R bounds are read on pBid at BID_READ_H');
  assert(rc.horizons.map(x => x[0]).join() === '2,24,72', 'R cells read their bounds and horizons at BID_READ_H');
  // verdict: sign flip under a bound; zero bound is not a flip; fewer fills.
  const d0 = { point: -0.02, lo: -0.03, hi: -0.01, nA: 30, nB: 30, cA: 12, cB: 12 };
  assert(verdict(d0, { bounds: [0.01, -0.02] }) === 'FILL-FRAGILE' && verdict(d0, { bounds: [0, -0.02] }) === 'SEPARATES worse', 'only an opposite sign under a bound is FILL-FRAGILE');
  assert(verdict({ ...d0, point: 0.02, lo: 0.01, hi: 0.03 }, { pBidDiff: -0.2 }) === 'BETTER VIA FEWER FILLS', 'a better that fills less is labelled');
  const mkS = (k, v) => ({ itemId: k, ts: T0 + k * 86400 * 2, v, s: k % 2 ? 'a' : 'b' });
  assert(near(groupDiff([mkS(1, 1), mkS(3, 1), mkS(2, 5)], [mkS(5, 0), mkS(4, 5), mkS(6, 5)], r => r.v, { strata: r => r.s, iters: 0 }).point, 0.5), 'stratum-weighted difference');
  const closure = new Set(), visit = rel => {
    if (closure.has(rel)) return;
    closure.add(rel);
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    for (const m of src.matchAll(/^(?:import|export)\s[^;]*?from\s+'(\.[^']+)'/gm)) visit(path.posix.normalize(path.posix.join(path.posix.dirname(rel), m[1])));
  };
  visit('pipeline/commands/join-verify-outcomes.mjs');
  closure.delete('pipeline/commands/join-verify-outcomes.mjs');
  const want = [...closure].sort().join(), have = [...DEPS].sort().join();
  assert(want === have, `DEPS must equal the import closure:\n  closure ${want}\n  DEPS    ${have}`);
  assert(frozenAt(' * FROZEN-AT: <to be filled>') === null, 'placeholder parse');
  console.log('join-verify-outcomes selftest: PASS');
}

if (process.argv[1] && path.resolve(process.argv[1]) === SELF) main().catch(e => { console.error(e); process.exitCode = 1; });
