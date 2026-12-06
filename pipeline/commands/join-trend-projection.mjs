#!/usr/bin/env node
// @does Registered TP1 test: which forward trend term projects tomorrow's daily low/high best (flat, OLS-5, Theil-Sen, damped)?
// @ask "which trend projection is right?", "run the trend backtest", "run TP1" => [--json path]
// @read read the verdict line; flat winning deletes the forward extrapolation (TP2)
/* join-trend-projection.mjs — TP1 (plans/PLAN-TREND-PROJECTION.md, rulings R-TP-1..7), read-only over the archive.
 * FROZEN-AT: <placeholder: set by the freeze commit>
 *   A scoring run refuses unless this file and DEPS match that commit. At the placeholder only a --db naming another file runs.
 * PRE-REGISTERED RULE (drafted blind: no projection error was computed before the freeze):
 *   Days: per item, archive 1h rows in [FIRST_TS, ARCHIVE_END) (archiveSeries) through windowStats full-day buckets (wStart = wEnd = 0), local
 *     time America/Los_Angeles, completed days before ARCHIVE_END; a day's low/high are its min avgLow / max avgHigh.
 *   Universe: items with >= MIN_DAYS completed days whose median daily low >= MIN_LOW gp (sub-1k items move in whole-gp
 *     steps that dominate a log loss; the median spans outcome days too, alike for every candidate).
 *   Origin: every completed day d with >= FIT_N scored days ending at d (the production window: the last FIT_N scored
 *     days ending at d, gaps allowed; d is the newest of the five, as projectTrajectory reads them). Outcome at horizon h: the calendar day exactly h days after d; absent → no outcome at h.
 *   Tracks: floor (low) and ceiling (high), each projected from its own FIT_N values.
 *   Candidates (R-TP-1): flat = latest; OLS = production projectTrajectory(recentN = minDays = FIT_N, projectN = h);
 *     THEIL = latest + median pairwise slope × h; DAMPED = Holt on log values over the same FIT_N points (level = y0,
 *     trend = y1 − y0, updated through y1..y4), forecast exp(level + trend × Σ φ^k, k = 1..h). DAMPED's (α, β, φ) is
 *     the GRID point with the lowest era-1 h = 1 loss
 *     averaged over tracks, not pooled per origin (R-TP-2), then frozen for era 2; era 1 is printed in-sample.
 *   Loss: |ln(actual / max(projected, 1))|: a projection at or below 0 scores as 1 gp, never dropped. A window or an
 *     outcome holding a value <= 0 is skipped for every candidate alike. An origin's primary loss = the mean over the
 *     tracks it has at h = 1; its strata come from its floor track when it has one.
 *   PRIMARY (R-TP-4): per candidate, era 2, h = 1: mean loss, and the paired difference candidate − flat with a 95%
 *     item-cluster bootstrap (pairedClusterCI, ITERS, SEED).
 *   VERDICT (R-TP-5): among candidates whose era-2 interval vs flat lies wholly below -MIN_EFFECT (0.1 percentage
 *     point of log loss: at thousands of items a negligible edge would otherwise clear; no Holm step on top), the lowest mean loss wins;
 *     then, in order flat < OLS < THEIL < DAMPED, the simplest candidate that also beats flat and whose paired interval
 *     against the winner contains 0 takes it. None beats flat → FLAT. Line: `VERDICT: <name> wins`.
 *   Descriptive (decides nothing): h = 2; each track alone; pinball loss on u = ln(actual/projected) at τ 0.25 and 0.75;
 *     strata: class by the latest value (< 100k, mid, isBigTicketUnit), the incumbent's dir (rising/flat/falling), SLOWING (the
 *     last step has the OLS slope's sign and under half its size) and SPEEDING (same sign, over twice its size).
 *   Leakage: windows end at the origin day. The last era-1 origin's outcome is the first era-2 day, which no era-2
 *     origin scores (era-2 outcomes start a day later), so fit and score share no outcome day.
 *   Coverage: two days in range hold under 23 stored hours (18 and 22); they are scored as built.
 * PRIOR LOOKS: Ghrazi rapier at PLAN-TREND-PROJECTION's drafting (one item, one origin, floor track: OLS 16,810,695 vs flat 17,029,705 vs a
 *   linear-price Holt at an arbitrary α = β = 0.5, φ = 0.8 16,935,307). Era 1 is RuneLite-only data (the source change at ERA2_DAY).
 *   POST-HOC: anything added after FROZEN-AT is labelled POST-HOC in its output line and decides nothing. */
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as archive from '../lib/market/archive.mjs';
import { archiveSeries } from '../lib/market/archive-series.mjs';
import { windowStats, projectTrajectory } from '../../js/windowread.mjs';
import { isBigTicketUnit } from '../../js/quotecore.js';
import { pairedClusterCI } from '../lib/signal/cluster-ci.mjs';
import { frozenCheck, refuseRun } from '../lib/signal/frozen.mjs';

export const FIRST_TS = Date.UTC(2026, 5, 29, 7) / 1000;             // local midnight, America/Los_Angeles
export const ARCHIVE_END = Date.UTC(2026, 11, 6, 8) / 1000;          // local midnight, America/Los_Angeles
export const ERA2_DAY = '2026-09-30';
export const FIT_N = 5, MIN_DAYS = 20, MIN_LOW = 1000, HORIZONS = [1, 2];
export const MIN_EFFECT = 0.001;
export const ITERS = 4000, SEED = 20261207, MIN_ITEMS = 15;
export const CANDIDATES = ['FLAT', 'OLS', 'THEIL', 'DAMPED'];
export const GRID = { alpha: [0.2, 0.4, 0.6, 0.8], beta: [0.1, 0.3, 0.5], phi: [0.5, 0.7, 0.8, 0.9, 0.95] };
export const DEPS = [
  'js/money-format.js',
  'js/money-math.js',
  'js/quotecore.js',
  'js/windowread.mjs',
  'pipeline/lib/market/archive-series.mjs',
  'pipeline/lib/market/archive.mjs',
  'pipeline/lib/signal/cluster-ci.mjs',
  'pipeline/lib/signal/frozen.mjs',
];
export const eraOf = key => (key < ERA2_DAY ? 1 : 2);
const DAY_MS = 86400e3;
const median = xs => { const s = [...xs].sort((a, b) => a - b); const n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : null; };
const addDays = (key, h) => { const d = new Date(key + 'T12:00:00Z'); return new Date(d.getTime() + h * DAY_MS).toISOString().slice(0, 10); };

/* projections for one track window (FIT_N values, oldest first) at horizon h → { FLAT, OLS, THEIL, DAMPED }. */
export function theil(ys) { const m = []; for (let i = 0; i < ys.length; i++) for (let j = i + 1; j < ys.length; j++) m.push((ys[j] - ys[i]) / (j - i)); return median(m); }
export function damped(ys, h, { alpha, beta, phi }) {
  const ls = ys.map(Math.log);
  let L = ls[0], T = ls[1] - ls[0];
  for (let i = 1; i < ls.length; i++) { const Lp = L; L = alpha * ls[i] + (1 - alpha) * (Lp + phi * T); T = beta * (L - Lp) + (1 - beta) * phi * T; }
  let s = 0, p = 1; for (let k = 1; k <= h; k++) { p *= phi; s += p; }
  return Math.exp(L + T * s);
}
export function project(ys, h, params) {
  const latest = ys[ys.length - 1];
  const days = ys.map((v, i) => [String(i), { v }]);
  const ols = projectTrajectory(days, n => n.v, { recentN: FIT_N, minDays: FIT_N, projectN: h });
  return { FLAT: latest, OLS: ols?.projected?.value ?? null, THEIL: latest + theil(ys) * h, DAMPED: params ? damped(ys, h, params) : null };
}
export const candidatesFor = params => (params ? CANDIDATES : CANDIDATES.filter(c => c !== 'DAMPED'));
export const loss = (actual, proj) => (actual > 0 && Number.isFinite(proj) ? Math.abs(Math.log(actual / Math.max(proj, 1))) : null);
export const pinball = (actual, proj, tau) => { if (!(actual > 0 && Number.isFinite(proj))) return null; const u = Math.log(actual / Math.max(proj, 1)); return u >= 0 ? tau * u : (tau - 1) * u; };

/* origins for one item's completed days ([[key, {low, hi}], ...] oldest first). Raw track windows, no projection yet. */
export function originsOf(id, days) {
  const byKey = new Map(days), out = [];
  for (const track of ['low', 'hi']) {
    const scored = days.filter(([, n]) => n[track] != null);
    for (let i = FIT_N - 1; i < scored.length; i++) {
      const win = scored.slice(i - FIT_N + 1, i + 1), key = win[FIT_N - 1][0], ys = win.map(([, n]) => n[track]);
      if (ys.some(v => !(v > 0))) continue;
      const outcome = {}; for (const h of HORIZONS) { const o = byKey.get(addDays(key, h)); if (o && o[track] > 0) outcome[h] = o[track]; }
      if (Object.keys(outcome).length) out.push({ id, key, track, ys, outcome });
    }
  }
  return out;
}

/* strata labels for an origin (descriptive). */
export function strataOf(o) {
  const latest = o.ys[FIT_N - 1], ols = projectTrajectory(o.ys.map((v, i) => [String(i), { v }]), n => n.v, { recentN: FIT_N, minDays: FIT_N });
  const slope = ols?.slope ?? 0, last = o.ys[FIT_N - 1] - o.ys[FIT_N - 2];
  const same = slope !== 0 && Math.sign(last) === Math.sign(slope);
  return {
    cls: latest < 100_000 ? 'churn <100k' : isBigTicketUnit(latest) ? 'large (big-ticket)' : 'mid',
    dir: ols?.dir ?? 'n/a',
    shape: same && Math.abs(last) < Math.abs(slope) / 2 ? 'SLOWING' : same && Math.abs(last) > 2 * Math.abs(slope) ? 'SPEEDING' : 'other',
  };
}

/* per-origin primary rows at horizon h: { id, key, era, v: { cand: mean loss over tracks } } (origins grouped by id+key). */
export function rowsAt(origins, h, params, lossFn = loss, track = null) {
  const g = new Map(), cands = candidatesFor(params);
  for (const o of origins) {
    if (o.outcome[h] == null || (track && o.track !== track)) continue;
    const p = project(o.ys, h, params), k = o.id + '|' + o.key;
    const r = g.get(k) ?? g.set(k, { id: o.id, key: o.key, era: eraOf(o.key), acc: Object.fromEntries(cands.map(c => [c, []])), strata: strataOf(o) }).get(k);
    for (const c of cands) { const l = lossFn(o.outcome[h], p[c]); if (l != null) r.acc[c].push(l); }
  }
  const rows = [];
  for (const r of g.values()) {
    if (cands.some(c => !r.acc[c].length)) continue;
    rows.push({ id: r.id, key: r.key, era: r.era, strata: r.strata, v: Object.fromEntries(cands.map(c => [c, r.acc[c].reduce((a, b) => a + b, 0) / r.acc[c].length])) });
  }
  return rows;
}

export function fitDamped(origins) {
  const era1 = origins.filter(o => eraOf(o.key) === 1 && o.outcome[1] != null);
  let best = null;
  for (const alpha of GRID.alpha) for (const beta of GRID.beta) for (const phi of GRID.phi) {
    let s = 0, n = 0;
    for (const o of era1) { const l = loss(o.outcome[1], damped(o.ys, 1, { alpha, beta, phi })); if (l != null) { s += l; n++; } }
    if (n && (!best || s / n < best.loss)) best = { alpha, beta, phi, loss: s / n, n };
  }
  return best;
}

export function contrast(rows, a, b, { iters = ITERS } = {}) {
  const n = rows.length, items = new Set(rows.map(r => r.id)).size;
  const point = n ? rows.reduce((s, r) => s + r.v[a] - r.v[b], 0) / n : null;
  const ci = items >= MIN_ITEMS ? pairedClusterCI(rows.map(r => ({ rec: { itemId: r.id }, per: { X: { edgeFrac: r.v[a] }, Y: { edgeFrac: r.v[b] } } })), 'X', 'Y', { iters, seed: SEED }) : null;
  return { n, items, point, lo: ci?.lo ?? null, hi: ci?.hi ?? null };
}
export const meanLoss = (rows, c) => (rows.length ? rows.reduce((s, r) => s + r.v[c], 0) / rows.length : null);

export function verdict(rows2, opts = {}, cands = CANDIDATES) {
  const vsFlat = Object.fromEntries(cands.filter(c => c !== 'FLAT').map(c => [c, contrast(rows2, c, 'FLAT', opts)]));
  const beats = Object.keys(vsFlat).filter(c => vsFlat[c].hi != null && vsFlat[c].hi < -MIN_EFFECT);
  if (!beats.length) return { winner: 'FLAT', vsFlat, tie: null };
  const best = beats.reduce((a, b) => (meanLoss(rows2, b) < meanLoss(rows2, a) ? b : a));
  for (const c of cands) {
    if (c === best) break;
    if (!beats.includes(c)) continue;
    const t = contrast(rows2, c, best, opts);
    if (t.lo != null && t.lo <= 0 && t.hi >= 0) return { winner: c, vsFlat, tie: { over: best, ...t } };
  }
  return { winner: best, vsFlat, tie: null };
}

const pct = x => (x == null ? '—' : `${(x * 100).toFixed(3)}%`);
const ci = c => `${pct(c.point)} ${c.lo != null ? `[${pct(c.lo)}, ${pct(c.hi)}]` : '(no interval)'} n ${c.n} items ${c.items}`;
export function render(origins, params, meta) {
  const L = [], rows = h => rowsAt(origins, h, params), r1 = rows(1), r2 = rows(2);
  const e = (rs, k) => rs.filter(r => r.era === k);
  const cands = candidatesFor(params), v = verdict(e(r1, 2), meta, cands);
  L.push(`join-trend-projection (TP1) — days before ${new Date(ARCHIVE_END * 1000).toISOString()}; FROZEN-AT ${meta.frozen.sha ?? '(placeholder)'} ${meta.frozen.state}${meta.postHoc ? ' — POST-HOC RUN, decides nothing' : ''}${meta.synthetic ? ' — SYNTHETIC RUN, decides nothing' : ''}`);
  L.push(`items ${meta.items}; origins era 1 ${e(r1, 1).length}, era 2 ${e(r1, 2).length} (h = 1, both tracks pooled per origin)`);
  L.push(params ? `DAMPED fitted on era 1: α ${params.alpha} β ${params.beta} φ ${params.phi} (era-1 loss ${pct(params.loss)}, n ${params.n})` : 'DAMPED unfitted: no era-1 origin, so it is not scored');
  L.push(`VERDICT: ${v.winner} wins${v.tie ? ` (tie with ${v.tie.over}: ${ci(v.tie)})` : ''}`);
  L.push('  PRIMARY, era 2, h = 1: mean |ln(actual/projected)|, and candidate − FLAT (item-cluster 95%)');
  for (const c of cands) L.push(`  ${c.padEnd(6)} ${pct(meanLoss(e(r1, 2), c))}${c === 'FLAT' ? '' : ` · vs FLAT ${ci(v.vsFlat[c])}`}`);
  L.push('', 'Descriptive (decides nothing)');
  const line = (label, rs) => `  ${label}: ` + cands.map(c => `${c} ${pct(meanLoss(rs, c))}`).join(' · ') + ` (n ${rs.length})`;
  L.push(line('era 1 h=1 (DAMPED in-sample)', e(r1, 1)), line('era 2 h=2', e(r2, 2)));
  for (const t of ['low', 'hi']) L.push(line(`era 2 h=1 ${t === 'low' ? 'floor' : 'ceiling'} only`, e(rowsAt(origins, 1, params, loss, t), 2)));
  for (const tau of [0.25, 0.75]) L.push(line(`era 2 h=1 pinball τ ${tau}`, e(rowsAt(origins, 1, params, (a, p) => pinball(a, p, tau)), 2)));
  for (const k of ['cls', 'dir', 'shape']) {
    const groups = [...new Set(e(r1, 2).map(r => r.strata[k]))].sort();
    for (const g of groups) L.push(line(`era 2 h=1 ${k} ${g}`, e(r1, 2).filter(r => r.strata[k] === g)));
  }
  return { text: L.join('\n'), verdict: v };
}

export function loadOrigins(h, { end = ARCHIVE_END, ids = null } = {}) {
  const universe = ids ?? h.db.prepare("SELECT DISTINCT itemId FROM observations WHERE grain = '1h' AND ts >= ? AND ts < ?").all(FIRST_TS, end).map(r => r.itemId);
  const origins = []; let items = 0;
  for (const id of universe) {
    const series = archiveSeries(h, id, '1h', { from: FIRST_TS, to: end - 1, now: end });
    if (!series.length) continue;
    const st = windowStats(series, { nights: 100000, wStart: 0, wEnd: 0, now: new Date(end * 1000) });
    if (!st || st.days.length < MIN_DAYS) continue;
    if (!(median(st.days.map(([, n]) => n.low).filter(x => x != null)) >= MIN_LOW)) continue;
    items++;
    origins.push(...originsOf(id, st.days));
  }
  return { origins, items };
}

const SELF = fileURLToPath(import.meta.url), ROOT = fileURLToPath(new URL('../../', import.meta.url));
function parse(argv) { const a = {}; for (let i = 0; i < argv.length; i++) { if (!argv[i].startsWith('--')) continue; const k = argv[i].slice(2); a[k] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true; } return a; }

async function main() {
  process.env.TZ = 'America/Los_Angeles';
  const args = parse(process.argv.slice(2));
  const frozen = frozenCheck({ text: fs.readFileSync(SELF, 'utf8'), rel: 'pipeline/commands/join-trend-projection.mjs', deps: DEPS, root: ROOT });
  if (refuseRun(args, frozen, archive.DEFAULT_DB)) {
    console.error(`join-trend-projection: refused — FROZEN-AT ${frozen.sha ?? 'placeholder'} ${frozen.state}${frozen.deps?.length ? `; DEPS differ: ${frozen.deps.join(', ')}` : ''}. Run from a worktree at the frozen commit, or --post-hoc.`);
    process.exitCode = 2; return;
  }
  const h = archive.open(args.db ? String(args.db) : undefined, { readonly: true });
  const newest = h.db.prepare("SELECT MAX(ts) AS t FROM buckets WHERE grain = '1h'").get().t;
  if (!(newest >= ARCHIVE_END - 3600)) { console.error(`join-trend-projection: refused — archive 1h ends ${new Date(newest * 1000).toISOString()}, before ARCHIVE_END.`); process.exitCode = 2; return; }
  const { origins, items } = loadOrigins(h);
  const params = fitDamped(origins);
  const out = render(origins, params, { frozen, items, postHoc: !!args['post-hoc'], synthetic: !!args.db });
  console.log(out.text);
  if (args.json) fs.writeFileSync(String(args.json), JSON.stringify({ verdict: out.verdict, params, items }, null, 1));
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
