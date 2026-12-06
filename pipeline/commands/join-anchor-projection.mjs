#!/usr/bin/env node
// @does Registered TP3 test (prospective): does a latest-price anchor project tomorrow's daily low/high better than today's extreme?
// @read powered once the archive reaches SCORE_END; read the verdict line; --fit prints the coefficient fit and scores nothing
/* join-anchor-projection.mjs — TP3 (plans/PLAN-TREND-PROJECTION.md), read-only over the archive.
 * FROZEN-AT: <placeholder: set by the freeze commit>
 *   A scoring run refuses unless this file and DEPS match that commit, and until the archive reaches SCORE_END.
 *   THE OFFICIAL RUN takes no --db: if DEPS have moved by then, run from a worktree at FROZEN-AT with a copy of the
 *   archive at its default path. Any --db run is labelled SYNTHETIC and decides nothing. --fit reads days before
 *   SCORE_FROM only.
 * PRE-REGISTERED RULE (prospective: no scored outcome day was complete, or read, when this file was frozen):
 *   Days: per item, archive 1h rows from FIRST_TS, local days America/Los_Angeles; a day's low/high are its min avgLow /
 *     max avgHigh; its LATE price per side is the median of that side's hourly averages in local hours >= LATE_HOUR.
 *   Universe (fixed before scoring): items with >= MIN_DAYS days before SCORE_FROM whose median daily low >= MIN_LOW.
 *   Origin: a day d with FIT_N scored days ending at d on a track; outcome = the calendar day d + 1 on that track.
 *     Scored origins: outcome day in [SCORE_FROM, SCORE_END). Values <= 0 are skipped for every candidate alike.
 *   Candidates, per track, projection = today × exp(offset):
 *     FLAT       offset 0 (TP1's winner: tomorrow's extreme = today's).
 *     ANCHOR     offset = a + b × ln(late / today); no late price → offset 0.
 *     ANCHOR+REV offset = a + b × ln(late / today) + c × ln(median of the last 7 scored days / today); a missing term
 *                contributes 0; big-ticket rows use ANCHOR's coefficients (reversion was nil there).
 *     COEF holds (a, b, c) per track × class (class by today's value: < CHURN_GP, mid, >= BIG_GP;
 *     both thresholds are pinned here, not read from production), fitted by least
 *     absolute deviation on origins whose outcome day is before SCORE_FROM, and written into this file before the freeze.
 *   Loss: |ln(actual / max(projected, 1))|; an origin's loss = the mean over the tracks it has.
 *   PRIMARY: per candidate, mean loss over scored origins, and candidate − FLAT with a 95% item-cluster bootstrap.
 *   VERDICT: among candidates whose interval vs FLAT lies wholly below -MIN_EFFECT, the lowest mean loss wins; ANCHOR
 *     takes it from ANCHOR+REV when ANCHOR also clears FLAT and their paired interval contains 0. None clears, or
 *     under MIN_ITEMS items (no interval) → FLAT. Four lines, the same rule on four row sets: `VERDICT all:` and one
 *     per class (`churn`, `mid`, `big`). A class's own line decides that class's use; `all` decides nothing a class
 *     line contradicts (cheap items are most of the universe and must not carry the big-ticket lane, or the reverse).
 *   Coverage: the run prints the stored 1h buckets in the scoring window out of its hours; no floor is set (a gap in
 *     the late hours scores those origins as FLAT for every candidate, which can only shrink a difference).
 *   Descriptive (decides nothing): each track, the share of origins with a late price.
 * PRIOR LOOKS: the post-hoc screen that proposed this (fit on era 1, scored on era 2 through SCORE_FROM): ANCHOR
 *   16.40% vs FLAT 16.96% overall, big-ticket 2.06% vs 2.43%; 7-day reversion helped below the big-ticket line only.
 *   Those days decide nothing here. The live use would read the current price, not a late-evening median: untested.
 *   POST-HOC: anything added after FROZEN-AT is labelled POST-HOC in its output line and decides nothing. */
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as archive from '../lib/market/archive.mjs';
import { archiveSeries } from '../lib/market/archive-series.mjs';
import { pairedClusterCI } from '../lib/signal/cluster-ci.mjs';
import { frozenCheck, refuseRun } from '../lib/signal/frozen.mjs';

export const FIRST_TS = Date.UTC(2026, 5, 29, 7) / 1000, MIN_DAYS = 20, MIN_LOW = 1000, CHURN_GP = 100_000, BIG_GP = 10_000_000;
export const SCORE_FROM = '2026-12-06', SCORE_END = '2027-01-05';
export const SCORE_END_TS = Date.UTC(2027, 0, 5, 8) / 1000;           // local midnight, America/Los_Angeles
export const FIT_N = 5, REV_N = 7, LATE_HOUR = 21, MIN_EFFECT = 0.001, ITERS = 4000, SEED = 20261208, MIN_ITEMS = 15;
export const CANDIDATES = ['FLAT', 'ANCHOR', 'ANCHOR+REV'];
export const CLASSES = ['churn', 'mid', 'big'];
/* (a, b) for ANCHOR and (a, b, c) for ANCHOR+REV, per `track|class`. Written by --fit before the freeze. */
export const COEF = {
  ANCHOR: { 'low|churn': [-0.0055, 0.4219], 'low|mid': [-0.0069, 0.5531], 'low|big': [-0.0079, 0.7848], 'hi|churn': [0, 0.0018], 'hi|mid': [0.0075, 0.5423], 'hi|big': [0.0084, 0.8215] },
  'ANCHOR+REV': { 'low|churn': [-0.0039, 0.3222, 0.3608], 'low|mid': [-0.007, 0.5303, 0.1134], 'hi|churn': [0.0001, 0.01, 0.0202], 'hi|mid': [0.0062, 0.4956, 0.158] },
};
export const DEPS = [
  'pipeline/lib/market/archive-series.mjs',
  'pipeline/lib/market/archive.mjs',
  'pipeline/lib/signal/cluster-ci.mjs',
  'pipeline/lib/signal/frozen.mjs',
];
const DAY_MS = 86400e3;
export const median = xs => { const s = xs.filter(Number.isFinite).sort((a, b) => a - b); const n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : NaN; };
const dayKey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const addDays = (key, n) => new Date(new Date(key + 'T12:00:00Z').getTime() + n * DAY_MS).toISOString().slice(0, 10);
export const classOf = v => (v < CHURN_GP ? 'churn' : v >= BIG_GP ? 'big' : 'mid');

/* 1h rows → [[key, { low, hi, lateLow, lateHi }], ...] oldest first; days with neither side are dropped. */
export function buildDays(series) {
  const days = new Map();
  for (const p of series) {
    const d = new Date(p.timestamp * 1000), k = dayKey(d);
    const n = days.get(k) ?? days.set(k, { low: null, hi: null, ll: [], lh: [] }).get(k);
    if (p.avgLowPrice != null && (n.low == null || p.avgLowPrice < n.low)) n.low = p.avgLowPrice;
    if (p.avgHighPrice != null && (n.hi == null || p.avgHighPrice > n.hi)) n.hi = p.avgHighPrice;
    if (d.getHours() >= LATE_HOUR) { if (p.avgLowPrice != null) n.ll.push(p.avgLowPrice); if (p.avgHighPrice != null) n.lh.push(p.avgHighPrice); }
  }
  return [...days].filter(([, n]) => n.low != null || n.hi != null).sort((a, b) => a[0].localeCompare(b[0]))
    .map(([k, n]) => [k, { low: n.low, hi: n.hi, lateLow: median(n.ll), lateHi: median(n.lh) }]);
}

/* track rows for one item: { id, key, outKey, tr, cls, today, y, gap, rev } (gap / rev NaN when absent). */
export function rowsOf(id, days) {
  const byKey = new Map(days), out = [];
  for (const tr of ['low', 'hi']) {
    const sc = days.filter(([, n]) => n[tr] > 0);
    for (let i = FIT_N - 1; i < sc.length; i++) {
      const [key, n] = sc[i], today = n[tr], outKey = addDays(key, 1), o = byKey.get(outKey);
      if (!o || !(o[tr] > 0)) continue;
      const late = tr === 'low' ? n.lateLow : n.lateHi;
      const w = sc.slice(Math.max(0, i - REV_N + 1), i + 1).map(([, m]) => m[tr]);
      out.push({ id, key, outKey, tr, cls: classOf(today), today, y: Math.log(o[tr] / today),
        gap: late > 0 ? Math.log(late / today) : NaN, rev: w.length >= REV_N ? Math.log(median(w) / today) : NaN });
    }
  }
  return out;
}

export function offset(r, cand, coef = COEF) {
  if (cand === 'FLAT') return 0;
  const c = coef[cand === 'ANCHOR+REV' && r.cls === 'big' ? 'ANCHOR' : cand]?.[r.tr + '|' + r.cls];
  if (!c || !Number.isFinite(r.gap)) return 0;
  return c[0] + c[1] * r.gap + (c.length > 2 && Number.isFinite(r.rev) ? c[2] * r.rev : 0);
}
export const lossOf = (r, off) => Math.abs(Math.log(Math.exp(r.y) * r.today / Math.max(r.today * Math.exp(off), 1)));

function solve(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let i = 0; i < n; i++) {
    let p = i; for (let k = i + 1; k < n; k++) if (Math.abs(M[k][i]) > Math.abs(M[p][i])) p = k;
    [M[i], M[p]] = [M[p], M[i]]; if (Math.abs(M[i][i]) < 1e-12) return null;
    for (let k = i + 1; k < n; k++) { const f = M[k][i] / M[i][i]; for (let j = i; j <= n; j++) M[k][j] -= f * M[i][j]; }
  }
  const x = Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) { let s = M[i][n]; for (let j = i + 1; j < n; j++) s -= M[i][j] * x[j]; x[i] = s / M[i][i]; }
  return x;
}
/* least absolute deviation by iteratively reweighted least squares; rows = [[x1, x2, ...], y]. → [a, b, ...]. */
export function fitLAD(rows, k) {
  let c = null;
  for (let it = 0; it < 40; it++) {
    const A = Array.from({ length: k }, () => Array(k).fill(0)), b = Array(k).fill(0);
    for (const [x, y] of rows) {
      const v = [1, ...x], res = c ? y - v.reduce((s, z, i) => s + z * c[i], 0) : 1, w = 1 / Math.max(Math.abs(res), 1e-4);
      for (let i = 0; i < k; i++) { b[i] += w * v[i] * y; for (let j = 0; j < k; j++) A[i][j] += w * v[i] * v[j]; }
    }
    for (let i = 0; i < k; i++) A[i][i] += 1e-9;
    const next = solve(A, b); if (!next) break; c = next;
  }
  return c;
}
export function fitCoef(rows) {
  const out = { ANCHOR: {}, 'ANCHOR+REV': {} }, r4 = x => Math.round(x * 1e4) / 1e4;
  for (const tr of ['low', 'hi']) for (const cls of CLASSES) {
    const g = rows.filter(r => r.tr === tr && r.cls === cls && Number.isFinite(r.gap));
    if (g.length < 50) continue;
    out.ANCHOR[tr + '|' + cls] = fitLAD(g.map(r => [[r.gap], r.y]), 2).map(r4);
    if (cls !== 'big') out['ANCHOR+REV'][tr + '|' + cls] = fitLAD(g.filter(r => Number.isFinite(r.rev)).map(r => [[r.gap, r.rev], r.y]), 3).map(r4);
  }
  return out;
}

/* per-origin rows: { id, cls, hasLate, v: { cand: mean loss over tracks } }. */
export function score(rows, coef = COEF, track = null) {
  const g = new Map();
  for (const r of rows) {
    if (track && r.tr !== track) continue;
    const k = r.id + '|' + r.key, o = g.get(k) ?? g.set(k, { id: r.id, cls: null, late: 0, n: 0, acc: Object.fromEntries(CANDIDATES.map(c => [c, 0])) }).get(k);
    if (r.tr === 'low' || !o.cls) o.cls = r.cls;
    o.n++; if (Number.isFinite(r.gap)) o.late++;
    for (const c of CANDIDATES) o.acc[c] += lossOf(r, offset(r, c, coef));
  }
  return [...g.values()].map(o => ({ id: o.id, cls: o.cls, hasLate: o.late > 0, v: Object.fromEntries(CANDIDATES.map(c => [c, o.acc[c] / o.n])) }));
}
export const meanLoss = (rows, c) => (rows.length ? rows.reduce((s, r) => s + r.v[c], 0) / rows.length : null);
export function contrast(rows, a, b, { iters = ITERS } = {}) {
  const items = new Set(rows.map(r => r.id)).size, n = rows.length;
  const ci = items >= MIN_ITEMS ? pairedClusterCI(rows.map(r => ({ rec: { itemId: r.id }, per: { X: { edgeFrac: r.v[a] }, Y: { edgeFrac: r.v[b] } } })), 'X', 'Y', { iters, seed: SEED }) : null;
  return { n, items, point: n ? meanLoss(rows, a) - meanLoss(rows, b) : null, lo: ci?.lo ?? null, hi: ci?.hi ?? null };
}
export function verdict(rows, opts = {}) {
  const vsFlat = { ANCHOR: contrast(rows, 'ANCHOR', 'FLAT', opts), 'ANCHOR+REV': contrast(rows, 'ANCHOR+REV', 'FLAT', opts) };
  const beats = Object.keys(vsFlat).filter(c => vsFlat[c].hi != null && vsFlat[c].hi < -MIN_EFFECT);
  if (!beats.length) return { winner: 'FLAT', vsFlat };
  let winner = beats.reduce((a, b) => (meanLoss(rows, b) < meanLoss(rows, a) ? b : a));
  if (winner === 'ANCHOR+REV' && beats.includes('ANCHOR')) { const t = contrast(rows, 'ANCHOR', 'ANCHOR+REV', opts); if (t.lo != null && t.lo <= 0 && t.hi >= 0) winner = 'ANCHOR'; }
  return { winner, vsFlat };
}

const pct = x => (x == null ? '—' : `${(x * 100).toFixed(3)}%`);
const ci = c => `${pct(c.point)} ${c.lo != null ? `[${pct(c.lo)}, ${pct(c.hi)}]` : '(no interval)'} n ${c.n} items ${c.items}`;
export function render(rows, meta) {
  const S = score(rows, meta.coef), v = verdict(S, meta), L = [];
  const byClass = Object.fromEntries(CLASSES.map(c => [c, verdict(S.filter(r => r.cls === c), meta)]));
  L.push(`join-anchor-projection (TP3) — outcome days from ${SCORE_FROM}, before ${SCORE_END}; FROZEN-AT ${meta.frozen.sha ?? '(placeholder)'} ${meta.frozen.state}${meta.postHoc ? ' — POST-HOC RUN, decides nothing' : ''}${meta.synthetic ? ' — SYNTHETIC RUN, decides nothing' : ''}`);
  L.push(`items ${meta.items}; scored origins ${S.length}; with a late price ${S.length ? (100 * S.filter(r => r.hasLate).length / S.length).toFixed(0) : 0}%`);
  if (meta.coverage) L.push(`coverage: ${meta.coverage.stored} of ${meta.coverage.hours} 1h buckets stored in the scoring window`);
  const block = (label, rs, vv) => { L.push(`VERDICT ${label}: ${vv.winner} wins`); for (const c of CANDIDATES) L.push(`  ${c.padEnd(10)} ${pct(meanLoss(rs, c))}${c === 'FLAT' ? '' : ` · vs FLAT ${ci(vv.vsFlat[c])}`}`); };
  L.push('  mean |ln(actual/projected)|, and candidate − FLAT (item-cluster 95%)');
  block('all', S, v);
  for (const c of CLASSES) block(c, S.filter(r => r.cls === c), byClass[c]);
  L.push('', 'Descriptive (decides nothing)');
  const line = (label, rs) => `  ${label}: ` + CANDIDATES.map(c => `${c} ${pct(meanLoss(rs, c))}`).join(' · ') + ` (n ${rs.length})`;
  for (const t of ['low', 'hi']) L.push(line(t === 'low' ? 'floor only' : 'ceiling only', score(rows, meta.coef, t)));
  return { text: L.join('\n'), verdict: { all: v, ...byClass } };
}

/* → { fit: rows whose outcome day < SCORE_FROM, scored: rows in [SCORE_FROM, SCORE_END), items }. */
export function load(h) {
  const fromTs = FIRST_TS, ids = h.db.prepare("SELECT DISTINCT itemId FROM observations WHERE grain = '1h' AND ts >= ? AND ts < ?").all(fromTs, SCORE_END_TS).map(r => r.itemId);
  const fit = [], scored = []; let items = 0;
  for (const id of ids) {
    const days = buildDays(archiveSeries(h, id, '1h', { from: fromTs, to: SCORE_END_TS - 1, now: SCORE_END_TS })).filter(([k]) => k < SCORE_END);
    const pre = days.filter(([k]) => k < SCORE_FROM);
    if (pre.length < MIN_DAYS || !(median(pre.map(([, n]) => n.low).filter(x => x != null)) >= MIN_LOW)) continue;
    items++;
    for (const r of rowsOf(id, days)) (r.outKey < SCORE_FROM ? fit : scored).push(r);
  }
  return { fit, scored, items };
}

const SELF = fileURLToPath(import.meta.url), ROOT = fileURLToPath(new URL('../../', import.meta.url));
function parse(argv) { const a = {}; for (let i = 0; i < argv.length; i++) { if (!argv[i].startsWith('--')) continue; const k = argv[i].slice(2); a[k] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true; } return a; }

async function main() {
  process.env.TZ = 'America/Los_Angeles';
  const args = parse(process.argv.slice(2));
  const refuse = why => { console.error(`join-anchor-projection: refused — ${why}`); process.exitCode = 2; };
  const h = archive.open(args.db ? String(args.db) : undefined, { readonly: true });
  if (args.fit) { const { fit, items } = load(h); console.log(`fit rows ${fit.length}, items ${items} (outcome days before ${SCORE_FROM}; scores nothing)\n` + JSON.stringify(fitCoef(fit), null, 1)); return; }
  const frozen = frozenCheck({ text: fs.readFileSync(SELF, 'utf8'), rel: 'pipeline/commands/join-anchor-projection.mjs', deps: DEPS, root: ROOT });
  if (refuseRun(args, frozen, archive.DEFAULT_DB)) return refuse(`FROZEN-AT ${frozen.sha ?? 'placeholder'} ${frozen.state}${frozen.deps?.length ? `; DEPS differ: ${frozen.deps.join(', ')}` : ''}. Run from a worktree at the frozen commit, or --post-hoc.`);
  const newest = h.db.prepare("SELECT MAX(ts) AS t FROM buckets WHERE grain = '1h'").get().t;
  if (!(newest >= SCORE_END_TS - 3600)) return refuse(`not powered: the archive's 1h rows end ${new Date((newest ?? 0) * 1000).toISOString()}, before SCORE_END ${SCORE_END}.`);
  const { scored, items } = load(h);
  const coef = args.db && args.coef ? JSON.parse(fs.readFileSync(String(args.coef), 'utf8')) : COEF;
  const from = Date.UTC(2026, 11, 6, 8) / 1000, coverage = { hours: (SCORE_END_TS - from) / 3600, stored: h.db.prepare("SELECT COUNT(*) AS n FROM buckets WHERE grain = '1h' AND ts >= ? AND ts < ?").get(from, SCORE_END_TS).n };
  const out = render(scored, { frozen, items, coef, coverage, postHoc: !!args['post-hoc'], synthetic: !!args.db });
  console.log(out.text);
  if (args.json) fs.writeFileSync(String(args.json), JSON.stringify({ verdict: out.verdict, items }, null, 1));
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
