#!/usr/bin/env node
// @does Registered EPL2e test: does a bid at the trailing-24h low beat the band bid?
// @ask "run the EPL2e test" => [--json path]
// @read read the verdict line
/* join-trail-bid.mjs — EPL2e (plans/PLAN-ENTRY-PLACEMENT.md), read-only over the 1h and 5m archive.
 * FROZEN-AT: <to be filled>. A real run refuses unless this file and DEPS match that commit: run it from a worktree at
 *   that commit with --db and --model pointing at the main checkout. At the placeholder only --synthetic runs, on a
 *   non-archive --db.
 * PRE-REGISTERED RULE (frozen blind: no EPL2e arm outcome was computed before the freeze):
 *   Setups: origin days from 2026-12-03 (fixed UTC−8 days; EPL2's data is spent), decision hours HOURS (local), every
 *     day. Universe per item-day: ≥ MIN_LOW_VOL low-side units/day over the 14 prior days, or a control bid ≥ BIG_PRICE
 *     with ≥ BIG_FLOW gp/day of low-side flow over the 14 prior days. Excluded and counted: ask < breakEven(control);
 *     origins the production regime reads falling (EPL2's frame).
 *   Arms, each capped at the control bid: control = EPL2's band proxy; trail12 / trail24 = the min avgLow of the readable
 *     1h buckets in [t − 12h, t) / [t − 24h, t); trail24-ahead / trail12-ahead = that trail only when some hour of the
 *     item's dip window (hourProfile over the 14 nights before t) is after the decision hour today and
 *     windowReliability is true, else the control; dipRef = the dip's 7-day typical level (control when absent).
 *   Exit: EPL2's shared ask (p25 of the prior 14 daily highs), resting 24h from the fill bucket; else bail at the
 *     median avgLow of that window (median24). Bids rest 24h. Unfilled nets 0.
 *   Fill model: PRIMARY = EPL2f reach (reachfill.mjs: per-hour reach from the item's trailing-72h 5m excursions shrunk
 *     to the EPL2d cell, hours as a max), the prior fixed at the decision hour for both legs. Bounds: strict (a crossed
 *     average) and EF1 (the EPL2d cell, hours independent).
 *   Statistic (primary ruled by Ben 2026-12-04, before the freeze): E[net] % of the arm's own bid per setup; paired
 *     trail24 − control (no dip condition) over setups under BIG_PRICE whose 48h window is covered. trail24-ahead −
 *     control and the ≥ 1m cell print the same way and decide nothing. Intervals: ITERS draws, seed SEED, the wider of day- and item-cluster; the distinct origin days split in
 *     time order into two halves.
 *   Verdict: WIN iff both halves' intervals sit above zero and neither half's strict point is below zero (else, with
 *     both intervals above zero, FILL-FRAGILE: neither a win nor a null). Fewer than 4 clusters in a half →
 *     INSUFFICIENT. Anything else → NULL. WIN → EPL3 reopens for the bid convention; NULL → EPL1-R's WARN
 *     (bid-trail-premium, which carries no dip condition) is deleted and the 2h band bid stands; FILL-FRAGILE → the WARN stays to its decide-by.
 *   Power: fewer than MIN_DAYS origin days with a covered 13:00 window → refused (prints the count).
 *   Descriptive, deciding nothing: every arm's fill rate, net per setup, per fill and per capital-hour under each
 *     model; the window table (trail12, trail24, dipRef − control); per decision hour; the ≥ 1m cell; the share of
 *     setups whose ahead arm fell back to the control (dip passed, UNRELIABLE, or no profile).
 * PRIOR LOOKS: the universe floor was sized on the 14 days before FIRST_DAY (inputs only). The fill model's choice read
 *   Ben's offers, some placed inside this window (disclosed in the plan). No arm outcome was computed.
 * POST-HOC rule: anything added after FROZEN-AT is labelled POST-HOC in its output line and decides nothing. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as archive from '../lib/market/archive.mjs';
import { lastSeen, bailPrice, roundTripNet, readableCut, scoreRoundTrip } from '../lib/market/placement.mjs';
import { fillProb } from '../lib/market/fillmodel.mjs';
import { loadFillModel, expectedRoundTrip } from '../lib/market/expectedfill.mjs';
import { hourExcursions, priorAt, hourReach, expectedPair, completeHours } from '../lib/market/reachfill.mjs';
import { pairedClusterCI } from '../lib/signal/cluster-ci.mjs';
import { frozenAt, frozenCheck, refuseRun } from '../lib/signal/frozen.mjs';
import { dailyTable, levelsAt, regimeAt, dayIdx, dayStartTs } from './join-entry-placement.mjs';
import { parseArgs } from '../lib/render/cli.mjs';
import { breakEven } from '../../js/quotecore.js';
import { hourProfile, windowReliability } from '../../js/windowread.mjs';

/* INTERPRETATIONS (plan-silent details, fixed before the first run):
 *   ask = sorted[floor(0.25 · 13)] of exactly 14 prior daily highs (EPL2's quant); levels and control from EPL2's levelsAt.
 *   trail asOf = the newest bucket in the trail window; a trail window with no avgLow → the control.
 *   profile and reliability series: the 1h rows in [t − 15d, cut) as { timestamp, … }, now = t (local hours, TZ
 *     America/Los_Angeles, which is UTC−8 across the window). Dip hours = profile.dip.hours.
 *   reach prior: hourExcursions over hours whose twelve 5m market buckets exist; priorAt(t) for both legs.
 *   a model's setup is dropped (and counted) when a bail print is missing; the paired row needs both arms scored.
 *   capital-hours: from t to the exit bucket's end, the bail window's end, or the 24h rest when unfilled.
 *   per fill = Σ E[net] / Σ pFill over an arm's setups; per capital-hour = Σ E[net] / Σ hours. */
export const HOURS = [1, 7, 13, 19], FILL_H = 24, EXIT_H = 24, MIN_DAYS = 20;
export const FIRST_DAY = dayIdx(Date.UTC(2026, 11, 3, 8) / 1000);
export const MIN_LOW_VOL = 20_000, BIG_PRICE = 1_000_000, BIG_FLOW = 100_000_000;
export const ITERS = 4000, SEED = 20261205;
export const MODEL_SHA256 = '3f8993f02fbe84d482a218f4d9578e970f82256d1124dec15b381cf43e5b333f';   // EPL2d's saved model
export const ARMS = ['control', 'trail12', 'trail24', 'trail24ahead', 'trail12ahead', 'dipRef'];
export const PRIMARY = ['trail24', 'control'];
const H = 3600, DAY = 86400, EMPTY_MODEL = { cuts: {}, cells: {} };
export const MODELS = { reach: { agg: 'max' }, strict: { agg: 'max' }, ef1: { agg: 'indep' } };

export function trailLow(series, t, hours) {
  let low = null, asOf = null;
  for (let i = readableCut(series, t) - 1; i >= 0 && series[i].ts >= t - hours * H; i--) {
    const v = series[i].avgLowPrice;
    if (v != null && (low == null || v < low)) low = v;
    asOf ??= series[i].ts;
  }
  return low == null ? null : { low, asOf };
}

export const dipAhead = (dipHours, hour) => Array.isArray(dipHours) && dipHours.some(h => h > hour);   // the rest starts after the decision hour's bucket

/* The local dip read at t: { ahead: bool, reason, typical }. */
export function dipRead(series, t, hour) {
  const cut = readableCut(series, t), rows = [];
  for (let i = cut - 1; i >= 0 && series[i].ts >= t - 15 * DAY; i--) rows.push({ ...series[i], timestamp: series[i].ts });
  rows.reverse();
  const now = new Date(t * 1000), prof = hourProfile(rows, { now });
  if (!prof?.dip) return { ahead: false, reason: 'no profile', typical: null };
  const typical = prof.dip.reality?.typicalLevel ?? null;
  if (windowReliability(rows, { now }).reliable !== true) return { ahead: false, reason: 'unreliable', typical };
  const hrs = prof.dip.hours?.map(x => (typeof x === 'number' ? x : x.h));
  return dipAhead(hrs, hour) ? { ahead: true, reason: 'ahead', typical } : { ahead: false, reason: 'passed', typical };
}

/* Per-day gp of low-side flow. */
function dailyFlow(series) {
  const m = new Map();
  for (const b of series) if (b.avgLowPrice != null) { const d = dayIdx(b.ts); m.set(d, (m.get(d) || 0) + (b.lowPriceVolume ?? 0) * b.avgLowPrice); }
  return m;
}

/* One item → setups [{ id, day, hour, big, control, ask, levels: {arm: price}, fallback, res: {model: {arm: r}} }]
 * plus counts. series5 = the item's 5m rows (any span covering the priors); complete = complete-hour set. */
export function collect(id, series, series5, { nowSec, model, complete = null, firstDay = FIRST_DAY }) {
  const days = dailyTable(series), flow = dailyFlow(series), out = [], counts = { universe: 0, excluded: 0, falling: 0, censored: 0, noBail: 0, priorOk: 0 };
  const hxB = hourExcursions(series, series5, 'buy', complete), hxS = hourExcursions(series, series5, 'sell', complete);
  const seen = lastSeen(nowSec), regimes = new Map();
  for (let d = firstDay; dayStartTs(d) <= seen; d++) {
    let lv = 0, gp = 0;
    for (let k = d - 14; k < d; k++) { lv += days.get(k)?.lowVol ?? 0; gp += flow.get(k) ?? 0; }
    for (const hour of HOURS) {
      const L = levelsAt(series, days, d, hour);
      if (!L) continue;
      const big = L.control >= BIG_PRICE;
      if (!(lv / 14 >= MIN_LOW_VOL || (big && gp / 14 >= BIG_FLOW))) continue;
      counts.universe++;
      const ask = [...L.his].sort((a, b) => a - b)[Math.floor(0.25 * (L.his.length - 1))];
      if (ask < breakEven(L.control)) { counts.excluded++; continue; }
      if (!regimes.has(d)) regimes.set(d, regimeAt(series, d));
      if (regimes.get(d) === 'falling') { counts.falling++; continue; }
      if (L.t + (FILL_H + EXIT_H) * H > seen) { counts.censored++; continue; }
      const cap = p => (p == null ? L.control : Math.min(p, L.control));
      const t12 = trailLow(series, L.t, 12), t24 = trailLow(series, L.t, 24), dip = dipRead(series, L.t, hour);
      const levels = { control: L.control, trail12: cap(t12?.low), trail24: cap(t24?.low), dipRef: cap(dip.typical) };
      levels.trail24ahead = dip.ahead ? levels.trail24 : L.control;
      levels.trail12ahead = dip.ahead ? levels.trail12 : L.control;
      const win = series.filter(b => b.ts > L.t && b.ts <= L.t + (FILL_H + EXIT_H) * H), ts = win.map(b => b.ts);
      const pb = priorAt(hxB, L.t), ps = priorAt(hxS, L.t), bails = new Map();
      if (pb.length >= 12) counts.priorOk++;
      let bailMiss = false;
      const bailPx = f => (bails.has(f) ? bails.get(f) : bails.set(f, bailPrice(series, f, EXIT_H, 'median24')).get(f));
      const res = {};
      for (const [m, { agg }] of Object.entries(MODELS)) {
        const p = (side, level, bucket, prior) => (m === 'reach' ? hourReach(model, { side, level, bucket, prior }) : fillProb(m === 'strict' ? EMPTY_MODEL : model, { side, level, bucket }));
        const pX = win.map(b => p('sell', ask, b, ps));
        res[m] = {};
        for (const arm of ARMS) {
          const bid = levels[arm];
          const r = expectedPair({ t: L.t, ts, pE: win.map(b => p('buy', bid, b, pb)), pX, agg, fillH: FILL_H, exitH: EXIT_H,
            askNet: roundTripNet('buy', bid, ask).netFrac, bailNetAt: f => { const x = bailPx(f); return x == null ? null : roundTripNet('buy', bid, x).netFrac; } });
          if (!r) { bailMiss = true; res[m] = null; break; }
          res[m][arm] = r;
        }
      }
      if (bailMiss) counts.noBail++;
      out.push({ id, day: d, hour, big, control: L.control, ask, levels, fallback: dip.reason, priorSig: [pb.length, ps.length, pb.reduce((a, x) => a + x, 0), ps.reduce((a, x) => a + x, 0)], res });
    }
  }
  return { setups: out, counts };
}

function wider(a, b) {
  if (!a || !b) return null;
  return a.hi - a.lo >= b.hi - b.lo ? { ...a, by: 'day' } : { ...b, by: 'item' };
}
const mean = xs => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);

/* Paired a − b under model m over setups → { n, days, items, point, ci }. */
export function contrast(setups, a, b, m = 'reach', { iters = ITERS } = {}) {
  const ok = setups.filter(s => s.res?.[m]?.[a] && s.res[m][b]);
  const rows = key => ok.map(s => ({ rec: { itemId: key(s) }, per: { A: { edgeFrac: s.res[m][a].eNetFrac }, B: { edgeFrac: s.res[m][b].eNetFrac } } }));
  const o = { iters, seed: SEED };
  const ci = iters ? wider(pairedClusterCI(rows(s => s.day), 'A', 'B', o), pairedClusterCI(rows(s => s.id), 'A', 'B', o)) : null;
  return { n: ok.length, days: new Set(ok.map(s => s.day)).size, items: new Set(ok.map(s => s.id)).size, point: mean(ok.map(s => s.res[m][a].eNetFrac - s.res[m][b].eNetFrac)), ci };
}

export function halves(setups) {
  const ds = [...new Set(setups.map(s => s.day))].sort((x, y) => x - y), cut = ds[Math.ceil(ds.length / 2)] ?? Infinity;
  return [setups.filter(s => s.day < cut), setups.filter(s => s.day >= cut)];
}

export function verdict(all, { iters = ITERS } = {}) {
  const setups = all.filter(x => !x.big);
  const hs = halves(setups).map(h => ({ reach: contrast(h, ...PRIMARY, 'reach', { iters }), strict: contrast(h, ...PRIMARY, 'strict', { iters: 0 }), ef1: contrast(h, ...PRIMARY, 'ef1', { iters: 0 }) }));
  if (hs.some(h => !h.reach.ci)) return { verdict: 'INSUFFICIENT', hs };
  const above = hs.every(h => h.reach.ci.lo > 0);
  if (!above) return { verdict: 'NULL', hs };
  return { verdict: hs.some(h => h.strict.point != null && h.strict.point < 0) ? 'FILL-FRAGILE' : 'WIN', hs };
}

export function armTable(setups, m) {
  return Object.fromEntries(ARMS.map(arm => {
    const rs = setups.map(s => s.res?.[m]?.[arm]).filter(Boolean), sum = f => rs.reduce((a, r) => a + r[f], 0);
    return [arm, { n: rs.length, pFill: rs.length ? sum('pFill') / rs.length : null, perSetup: rs.length ? sum('eNetFrac') / rs.length : null,
      perFill: sum('pFill') > 0 ? sum('eNetFrac') / sum('pFill') : null, perHour: sum('hours') > 0 ? sum('eNetFrac') / sum('hours') : null }];
  }));
}

const pct = (x, d = 2) => (x == null || !Number.isFinite(x) ? '—' : `${(100 * x).toFixed(d)}%`);
const ciTxt = c => (c?.ci ? `[${pct(c.ci.lo)}, ${pct(c.ci.hi)}] by ${c.ci.by}` : '(no interval)');
export function render(setups, counts, meta) {
  const v = verdict(setups), L = [];
  L.push(`join-trail-bid (EPL2e) — archive end ${meta.archiveEnd}; FROZEN-AT ${meta.frozen.sha ?? '(placeholder)'} ${meta.frozen.state}${meta.postHoc ? ' — POST-HOC RUN, decides nothing' : ''}${meta.synthetic ? ' — SYNTHETIC RUN, decides nothing' : ''}`);
  L.push(`power: ${meta.powerDays} origin days with a covered 13:00 window (floor ${MIN_DAYS}); items ${meta.items}; setups ${setups.length} (universe ${counts.universe}, excluded on BE ${counts.excluded}, falling ${counts.falling}, window not covered ${counts.censored}, no bail print ${counts.noBail}); 5m reach prior ≥ 12 hours on ${pct(counts.priorOk / Math.max(1, setups.length), 0)} of setups`);
  L.push(`fill: EPL2f reach primary (model ${meta.modelNote}); strict and EF1 bounds`);
  L.push(`VERDICT: ${v.verdict} — trail24 − control, E[net] per setup at 24h, items under ${BIG_PRICE / 1e6}m`);
  v.hs.forEach((h, i) => L.push(`  half ${i + 1}: reach ${pct(h.reach.point)} ${ciTxt(h.reach)} n ${h.reach.n} days ${h.reach.days} items ${h.reach.items} | strict ${pct(h.strict.point)} | EF1 ${pct(h.ef1.point)}`));
  const fb = {};
  for (const s of setups) fb[s.fallback] = (fb[s.fallback] || 0) + 1;
  L.push(`  ahead arm: ${Object.entries(fb).map(([k, n]) => `${k} ${n} (${pct(n / setups.length, 0)})`).join(', ')}; every non-ahead setup bids the control`);
  L.push('', 'Descriptive (decides nothing):');
  for (const m of Object.keys(MODELS)) {
    const t = armTable(setups, m);
    L.push(`  ${m}: ` + ARMS.map(a => `${a} fill ${pct(t[a].pFill, 0)} setup ${pct(t[a].perSetup)} fill ${pct(t[a].perFill)} /h ${pct(t[a].perHour, 3)}`).join(' | '));
  }
  const small = setups.filter(x => !x.big);
  for (const a of ['trail24ahead', 'trail12', 'dipRef', 'trail12ahead']) { const c = contrast(small, a, 'control'); L.push(`  window ${a} − control: ${pct(c.point)} ${ciTxt(c)}`); }
  for (const h of HOURS) { const c = contrast(small.filter(s => s.hour === h), ...PRIMARY); L.push(`  hour ${String(h).padStart(2, '0')}: ${pct(c.point)} ${ciTxt(c)} n ${c.n}`); }
  for (const a of ['trail24', 'trail24ahead']) { const bg = contrast(setups.filter(s => s.big), a, 'control'); L.push(`  ≥1m ${a} − control: ${pct(bg.point)} ${ciTxt(bg)} n ${bg.n} items ${bg.items}`); }
  return { text: L.join('\n'), verdict: v };
}

const SELF = fileURLToPath(import.meta.url), ROOT = fileURLToPath(new URL('../../', import.meta.url));
export const DEPS = [
  'js/forward-reach.mjs',
  'js/money-format.js',
  'js/money-math.js',
  'js/quotecore.js',
  'js/windowread.mjs',
  'pipeline/commands/join-entry-placement.mjs',
  'pipeline/lib/market/archive-series.mjs',
  'pipeline/lib/market/archive.mjs',
  'pipeline/lib/market/expectedfill.mjs',
  'pipeline/lib/market/fillmodel.mjs',
  'pipeline/lib/market/placement.mjs',
  'pipeline/lib/market/reachfill.mjs',
  'pipeline/lib/render/cli.mjs',
  'pipeline/lib/signal/cluster-ci.mjs',
  'pipeline/lib/signal/frozen.mjs',
];
export const MODEL_PATH = path.join(ROOT, 'pipeline/.cache/fill-model.json');

async function main() {
  process.env.TZ = 'America/Los_Angeles';
  const args = parseArgs(process.argv.slice(2));
  if (args.selftest) { selftest(); return; }
  const refuse = why => { console.error(`join-trail-bid: refused — ${why}`); process.exitCode = 2; };
  if (args.db && !fs.existsSync(String(args.db))) return refuse(`--db ${args.db} is not a file.`);
  const frozen = frozenCheck({ text: fs.readFileSync(SELF, 'utf8'), rel: 'pipeline/commands/join-trail-bid.mjs', deps: DEPS, root: ROOT });
  if (frozen.state === 'placeholder' && !args.synthetic) return refuse('FROZEN-AT is the placeholder (only --synthetic runs before the freeze).');
  if (args.synthetic && (!args.db || path.resolve(String(args.db)) === path.resolve(archive.DEFAULT_DB))) return refuse('--synthetic needs --db on a synthetic archive, never the real one.');
  if (refuseRun(args, frozen, archive.DEFAULT_DB)) return refuse(`FROZEN-AT is ${frozen.state}${frozen.deps?.length ? `, dependencies differ (${frozen.deps.join(', ')}): run from \`git worktree add <tmp> ${frozen.sha}\` with --db and --model pointing at this checkout` : ''}. --post-hoc runs anyway and labels the output.`);
  const lm = loadFillModel(args.model || MODEL_PATH), modelOk = !!lm && lm.sha256 === MODEL_SHA256;
  if (!modelOk && !args['post-hoc'] && !args.synthetic) return refuse(`fill model ${lm ? `sha256 ${lm.sha256.slice(0, 16)} ≠ frozen` : 'missing'}.`);
  const db = archive.open(args.db || archive.DEFAULT_DB, { readonly: true });
  const last = db.db.prepare("SELECT MAX(ts) AS m FROM buckets WHERE grain = '1h'").get().m, nowSec = last + H, seen = lastSeen(nowSec);
  let powerDays = 0;
  for (let d = FIRST_DAY; dayStartTs(d) + 13 * H + (FILL_H + EXIT_H) * H <= seen; d++) powerDays++;
  if (powerDays < MIN_DAYS && !args['post-hoc'] && !args.synthetic) return refuse(`${powerDays} origin days with a covered 13:00 window; the floor is ${MIN_DAYS}.`);
  const complete = completeHours(db.db.prepare("SELECT ts FROM buckets WHERE grain = '5m' AND rows > 0").all().map(r => r.ts));
  const from1 = dayStartTs(FIRST_DAY) - 20 * DAY, from5 = dayStartTs(FIRST_DAY) - 4 * DAY;
  const ids = db.db.prepare("SELECT itemId FROM observations WHERE grain = '1h' AND ts >= ? GROUP BY itemId HAVING SUM(lowPriceVolume) >= ? OR MAX(avgLowPrice) >= ?").all(from1, 14 * MIN_LOW_VOL, BIG_PRICE).map(r => r.itemId);
  const setups = [], counts = { universe: 0, excluded: 0, falling: 0, censored: 0, noBail: 0, priorOk: 0 };
  for (const id of ids) {
    const r = collect(id, db.seriesFor(id, '1h', { from: from1 }), db.seriesFor(id, '5m', { from: from5 }), { nowSec, model: lm?.model ?? EMPTY_MODEL, complete });
    setups.push(...r.setups);
    for (const k of Object.keys(counts)) counts[k] += r.counts[k];
  }
  const { text, verdict: v } = render(setups, counts, { archiveEnd: new Date(last * 1000).toISOString(), frozen, postHoc: !!args['post-hoc'], synthetic: !!args.synthetic, items: ids.length, powerDays, modelNote: modelOk ? `sha256 ${MODEL_SHA256.slice(0, 16)}` : 'NOT the frozen model' });
  console.log(text);
  if (typeof args.json === 'string') fs.writeFileSync(args.json, JSON.stringify({ counts, verdict: v }, null, 1));
}

/* ---- selftest: synthetic, in memory ---- */
export function selftest() {
  process.env.TZ = 'America/Los_Angeles';
  const assert = (c, m) => { if (!c) throw new Error(`selftest: ${m}`); };
  const near = (a, b, e = 1e-9) => Math.abs(a - b) < e;
  let s = 20261205;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const T0 = dayStartTs(FIRST_DAY);
  const series = [];
  let mid = 1000;
  for (let i = 0; i < 24 * 40; i++) { if (rnd() < 0.05) continue; mid *= 1 + (rnd() - 0.5) * 0.004; const cyc = 1 + 0.01 * Math.sin((2 * Math.PI * (i % 24)) / 24); series.push({ ts: T0 - 20 * DAY + i * H, avgLowPrice: Math.round(mid * cyc * 0.98), avgHighPrice: Math.round(mid * cyc * 1.02), lowPriceVolume: 1000 + Math.floor(rnd() * 2000), highPriceVolume: 1000 + Math.floor(rnd() * 2000) }); }
  const nowSec = series[series.length - 1].ts + 2 * H;
  // (1) Round-trip parity: strict 0/1 chances under the max = scoreRoundTrip; the EPL2d cell under independence = EF1.
  const M = { cuts: { 'buy|0': { vol: [1500, 2000, 2500, 2800], gap: [0.02, 0.021] }, 'sell|0': { vol: [1500, 2000, 2500, 2800], gap: [0.02, 0.021] } }, cells: { 'buy|0': [0, 0, 0.003, 0.01, 0.02, 0.04], 'sell|0': [0, 0, 0.003, 0.01, 0.02, 0.04] } };
  let checked = 0;
  for (let k = 0; k < 60; k++) {
    const t = T0 + Math.floor(rnd() * 15 * 24) * H, cut = readableCut(series, t);
    if (cut < 2) continue;
    const ref = series[cut - 1], bid = Math.round(ref.avgLowPrice * (0.97 + rnd() * 0.03)), ask = Math.round(ref.avgHighPrice * (1 + rnd() * 0.03)), asOf = ref.ts;
    const win = series.filter(b => b.ts > t && b.ts <= t + 48 * H), ts = win.map(b => b.ts);
    if (t + 48 * H > lastSeen(nowSec)) continue;
    const bailNetAt = f => { const x = bailPrice(series, f, EXIT_H, 'median24'); return x == null ? null : roundTripNet('buy', bid, x).netFrac; };
    const mk = (mod, agg) => expectedPair({ t, ts, pE: win.map(b => fillProb(mod, { side: 'buy', level: bid, bucket: b })), pX: win.map(b => fillProb(mod, { side: 'sell', level: ask, bucket: b })), agg, fillH: FILL_H, exitH: EXIT_H, askNet: roundTripNet('buy', bid, ask).netFrac, bailNetAt });
    const legs = [{ side: 'buy', price: bid, windowH: FILL_H, asOf }, { price: ask, windowH: EXIT_H, asOf }];
    const sr = scoreRoundTrip(series, t, { legs, fill: { strict: true, minVol: 1 }, bail: { mode: 'median24' }, cover: true, nowSec }), st = mk(EMPTY_MODEL, 'max');
    if (sr.status !== 'censored') { assert(st && near(st.eNetFrac, sr.netFrac), `strict parity at t=${t}: ${st?.eNetFrac} vs ${sr.netFrac}`); checked++; }
    const er = expectedRoundTrip(M, series, t, { legs, bail: { mode: 'median24' }, cover: true, nowSec }), ef = mk(M, 'indep');
    if (er.status === 'scored') assert(ef && near(ef.eNetFrac, er.eNetFrac) && near(ef.pFill, er.pFill), `EF1 parity at t=${t}`);
  }
  assert(checked >= 20, `enough strict parity cases (${checked})`);
  // (2) Arms: trail windows read only buckets before t; dip timing.
  const t = series[400].ts + H, tl = trailLow(series, t, 12);
  const want = Math.min(...series.filter(b => b.ts >= t - 12 * H && b.ts < t).map(b => b.avgLowPrice));
  assert(tl && tl.low === want && tl.asOf < t, 'trail12 = min avgLow of the readable buckets in [t − 12h, t)');
  assert(dipAhead([3, 4], 1) && !dipAhead([3, 4], 7) && dipAhead([22, 23, 0], 19) && !dipAhead([7], 7) && !dipAhead(null, 1), 'dip ahead iff a dip hour is after the decision hour');
  // (2b) No look-ahead through collect: scaling every bucket at or after a setup's t leaves its levels, ask and dip read unchanged.
  const five = series.flatMap(b => Array.from({ length: 12 }, (_, j) => ({ ...b, ts: b.ts + j * 300, avgLowPrice: Math.round(b.avgLowPrice * (1 - 0.002 * (j % 3))) })));
  const base = collect(1, series, five, { nowSec, model: EMPTY_MODEL }).setups;
  assert(base.length >= 20, `collect yields setups (${base.length})`);
  assert(base.some(x => x.fallback === 'ahead'), `the cycle gives readable, reliable dips (${[...new Set(base.map(x => x.fallback))]})`);
  for (const st of base.filter((_, i) => i % 5 === 0).slice(0, 10)) {
    const sc = b => (b.ts >= st.t0 ? { ...b, avgLowPrice: b.avgLowPrice * 0.5, avgHighPrice: b.avgHighPrice * 0.5 } : b);
    st.t0 = dayStartTs(st.day) + st.hour * H;
    const alt = collect(1, series.map(sc), five.map(b => (b.ts >= st.t0 ? { ...b, avgLowPrice: b.avgLowPrice * 0.4, avgHighPrice: b.avgHighPrice * 0.6 } : b)), { nowSec, model: EMPTY_MODEL, firstDay: st.day }).setups.find(x => x.day === st.day && x.hour === st.hour);
    assert(alt && JSON.stringify(alt.levels) === JSON.stringify(st.levels) && alt.ask === st.ask && alt.fallback === st.fallback && JSON.stringify(alt.priorSig) === JSON.stringify(st.priorSig), `no look-ahead at day ${st.day} hour ${st.hour}`);
    const own = b => (b.ts >= st.t0 && b.ts < st.t0 + H ? { ...b, avgLowPrice: b.avgLowPrice * 0.5, avgHighPrice: b.avgHighPrice * 0.5 } : b);
    const alt2 = collect(1, series.map(own), five.map(b => (b.ts >= st.t0 && b.ts < st.t0 + H ? { ...b, avgLowPrice: b.avgLowPrice * 0.4, avgHighPrice: b.avgHighPrice * 0.6 } : b)), { nowSec, model: EMPTY_MODEL, firstDay: st.day }).setups.find(x => x.day === st.day && x.hour === st.hour);
    assert(alt2 && JSON.stringify(alt2.res) === JSON.stringify(st.res) && JSON.stringify(alt2.priorSig) === JSON.stringify(st.priorSig), `the decision hour's own bucket is neither rested on nor in the prior (day ${st.day} hour ${st.hour})`);
  }
  // (3) Verdict known both ways on synthetic setup rows: 24 days × 30 items.
  const row = (day, id, a, b, sa = a, sb = b) => ({ id, day, hour: 1, big: false, fallback: 'ahead', res: {
    reach: { trail24: { eNetFrac: a, pFill: 1, hours: 10 }, control: { eNetFrac: b, pFill: 1, hours: 10 } },
    strict: { trail24: { eNetFrac: sa }, control: { eNetFrac: sb } }, ef1: { trail24: { eNetFrac: a }, control: { eNetFrac: b } } } });
  const world = f => { const out = []; for (let d = 0; d < 24; d++) for (let i = 0; i < 30; i++) out.push(f(FIRST_DAY + d, i)); return out; };
  const noise = () => (rnd() - 0.5) * 0.01;
  assert(verdict(world((d, i) => row(d, i, 0.02 + noise(), 0.01 + noise())), { iters: 400 }).verdict === 'WIN', 'a trail arm 1pp better on every day wins');
  assert(verdict(world((d, i) => row(d, i, 0.01 + noise(), 0.01 + noise())), { iters: 400 }).verdict === 'NULL', 'equal arms are a null');
  assert(verdict(world((d, i) => row(d, i, 0.02 + noise(), 0.01 + noise(), 0.0, 0.01)), { iters: 400 }).verdict === 'FILL-FRAGILE', 'a win that flips under strict is FILL-FRAGILE');
  assert(verdict(world((d, i) => row(d, i, 0.02 + noise(), 0.01 + noise())).filter(r => r.id < 3), { iters: 400 }).verdict === 'INSUFFICIENT', 'under 4 item clusters per half is insufficient');
  const oneFragile = world((d, i) => row(d, i, 0.02 + noise(), 0.01 + noise(), d - FIRST_DAY < 12 ? 0.0 : 0.02, 0.01));
  assert(verdict(oneFragile, { iters: 400 }).verdict === 'FILL-FRAGILE', 'one half flipping under strict is enough for FILL-FRAGILE');
  assert(verdict(world((d, i) => ({ ...row(d, i, 0.02 + noise(), 0.01 + noise()), big: true })), { iters: 400 }).verdict === 'INSUFFICIENT', 'big tickets never enter the primary');
  const halfWin = world((d, i) => row(d, i, (d - FIRST_DAY < 12 ? 0.02 : 0.01) + noise(), 0.01 + noise()));
  assert(verdict(halfWin, { iters: 400 }).verdict === 'NULL', 'a win in one half only is a null');
  // (4) DEPS = the static import closure.
  const closure = new Set(), visit = rel => {
    if (closure.has(rel)) return;
    closure.add(rel);
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    for (const m of src.matchAll(/^(?:import|export)\s[^;]*?from\s+'(\.[^']+)'/gm)) visit(path.posix.normalize(path.posix.join(path.posix.dirname(rel), m[1])));
  };
  visit('pipeline/commands/join-trail-bid.mjs');
  closure.delete('pipeline/commands/join-trail-bid.mjs');
  const wantD = [...closure].sort().join(), haveD = [...DEPS].sort().join();
  assert(wantD === haveD, `DEPS must equal the import closure:\n  closure ${wantD}\n  DEPS    ${haveD}`);
  assert(frozenAt(' * FROZEN-AT: <to be filled>') === null, 'placeholder parse');
  console.log('join-trail-bid selftest: PASS');
}

if (process.argv[1] && path.resolve(process.argv[1]) === SELF) main().catch(e => { console.error(e); process.exitCode = 1; });
