#!/usr/bin/env node
// @does Registered EPL2b test: today's hard exit gate vs a replayed expected-net policy on archive-replayed pairs
/* join-exit-placement.mjs — EPL2b, read-only over the 1h archive, on the EPL2a harness and EPL2's frozen helpers.
 * FROZEN-AT: <to be filled>. A real-archive run refuses unless this file and DEPS match that commit; run it from a
 *   worktree at that commit (plan, "Build plan").
 * PRE-REGISTERED RULE (plans/PLAN-ENTRY-PLACEMENT.md, EPL2b v2; decides `askNeverReached`):
 *   Pairs: EPL2's universe and grid (≥20k/d low-side volume in the 14 days before each 30-day block; 01/07/13/19
 *     fixed UTC−8 on a 72h grid anchored at `2026-09-30`; production-falling origins excluded). Bid = EPL2's band proxy;
 *     ask = the max avgHigh of the same two buckets; admitted only if ask ≥ breakEven(bid). Pre era from the `07-02` block.
 *   Policies: P0 = place all. A = place iff k ≥ 2 or n < 10 (production's all-day count, verify-pick's call). B =
 *     place iff E[net] > 0, replayed at h−1/h/h+1 on every prior day within 60 days, each replay's own 7-day median ×
 *     the pair's offsets; fewer than 10 fill days → A's call. E[net] per horizon.
 *   Outcome: net % of bid after tax, unfilled = 0; fill strict within 24h; the ask strict within H = 72h, else the
 *     median24 bail. 24h and 168h are sign checks on pairs covered at all three.
 *   Primary: B − A = mean net × (1[B] − 1[A]) with rescue and veto cells. Win: B − A > 0 and B − P0 > 0, intervals
 *     above zero in both eras, the 24h/168h points the same sign. Veto-carried (the rescue interval includes zero in
 *     either era) → B ships only as a WARN. Intervals: the wider of item-cluster and a moving-block bootstrap over grid
 *     steps (block ⌈(24 + H)/72⌉), 4,000 draws, seed SEED.
 *   UNDERPOWERED: under 15 non-overlapping 2-step blocks in an era, or under 10 holding a disagreement pair. The pre era
 *     is final at the first run (underpowered → the primary is null). The post era: re-run at POWERED_FROM; still
 *     underpowered then → the primary is null and gate validity alone decides.
 *   Gate validity: the refused cohort's (k ≤ 1, n ≥ 10) mean net, same interval and power (blocks holding a refused
 *     pair): wholly below zero in both eras → the FAIL stays; wholly above in both → deleted; else it stays. If the proxy's
 *     k ≤ 1 share of admitted pairs is under half PRODUCTION_SHARE, this line is descriptive.
 *   Secondary (EPL2d): outcomes from expectedRoundTrip, policies unchanged. Fill-fragile = its B − A point at 72h ≤ 0 in
 *     either era, or the model missing / its sha256 ≠ MODEL_SHA256 (SECONDARY NOT RUN). Never creates or removes a
 *     win; makes EPL3b wait for Ben. Big-ticket cell (bid ≥ 1m, no volume floor) and the descriptive lines decide nothing.
 *   While the post era is underpowered no post-era number is printed or saved.
 * PRIOR LOOKS: EPL2d's validation (Ben's own offers) and the trade-log diagnostic; neither read this test's outcomes.
 * POST-HOC rule: anything added after FROZEN-AT is labelled POST-HOC in its output line and decides nothing. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as archive from '../lib/market/archive.mjs';
import { scoreRoundTrip, readableCut, lastSeen, median } from '../lib/market/placement.mjs';
import { expectedRoundTrip, loadFillModel } from '../lib/market/expectedfill.mjs';
import { pairedClusterCI } from '../lib/signal/cluster-ci.mjs';
import { frozenAt, frozenCheck, refuseRun } from '../lib/signal/frozen.mjs';
import { dailyTable, blockVolume, regimeAt, levelsAt, dayIdx, dayStartTs, ERA_DAY, CFG as EPL2 } from './join-entry-placement.mjs';
import { windowStats, recencySplit } from '../../js/windowread.mjs';
import { breakEven } from '../../js/quotecore.js';
import { parseArgs } from '../lib/render/cli.mjs';

/* INTERPRETATIONS (plan-silent details, fixed before the first run):
 *   clock: main and the selftest set TZ America/Los_Angeles (production's days for A; it also governs regimeAt, so the
 *     universe matches EPL2's as run on Ben's machine). Grid, eras and blocks use fixed UTC−8 days.
 *   A: the 365 1h rows before hour(t) as { timestamp }, windowStats nights 14, now = t.
 *   B: hourly mid = (avgHigh + avgLow)/2 where both printed; 7-day median over [hour − 7d, hour) needing ≥ 84 mids, else
 *     the replay (or, at t, B itself → A's call) is skipped; replay levels rounded to whole gp; replays scored with
 *     nowSec t and cover (so their windows end before t); a fill day = a replay day with exit or bail.
 *   pairs: an unreadable level, a missing ask, a falling origin or ask < BE are counted and dropped; the big-ticket cell
 *     applies the same rules without the volume floor; a pair's era is its origin's.
 *   blocks: non-overlapping 2-step blocks aligned at the era's first grid step (pre −30, post 0); the moving-block
 *     bootstrap draws ⌈S/L⌉ blocks of L consecutive steps over the era's step span.
 *   production share: screen band/churn rows (no admitSkip) in suggestions.jsonl + pipeline/suggestions-archive, one
 *     per item and fixed UTC−8 day, estSell in (0, 1m); share = rows with k ≤ 1 and n ≥ 10 by A's call over all such rows.
 *     The proxy share is the same ratio over admitted main-universe pairs.
 *   a replay whose rounded level is under 1 gp is skipped; a run after POWERED_FROM is scored as of it (series cut there).
 *   veto-carried = a rescue interval not wholly above zero in either era (so rescues that lose also make B a WARN).
 *   slot-hours (descriptive): from t to the exit bucket's end, the bail's window end, or the 24h rest when unfilled. */
const H = 3600, DAY = 86400;
export const CFGB = Object.freeze({
  hours: EPL2.decisionHours, gridDays: EPL2.gridDays, horizons: [24, 72, 168], primaryH: 72, fillH: 24,
  replayDays: 60, replayFillDays: 10, refDays: 7, refMinMids: 84, nights: 14, kRefuse: 1, nMin: 10,
  minBlocks: 15, minDisagreeBlocks: 10, iters: 4000, preStartDay: ERA_DAY - 90, big: 1_000_000,
});
export const SEED = 20261130;
export const PRODUCTION_SHARE = 979 / 7798;   // --production-share at the freeze, 2026-11-30
export const MODEL_SHA256 = '3f8993f02fbe84d482a218f4d9578e970f82256d1124dec15b381cf43e5b333f';   // EPL2d's saved model
export const POWERED_FROM = new Date((dayStartTs(ERA_DAY + CFGB.gridDays * (2 * CFGB.minBlocks - 1)) + (CFGB.hours[0] + CFGB.fillH + CFGB.primaryH) * H) * 1000).toISOString().slice(0, 13) + 'h UTC';
const POWERED_TS = Date.parse(POWERED_FROM.replace('h UTC', ':00:00Z')) / 1000;
const eraOf = d => (d < ERA_DAY ? 'pre' : 'post');
const stepOf = d => Math.round((d - ERA_DAY) / CFGB.gridDays);
const mean = xs => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const midOf = b => (b.avgHighPrice != null && b.avgLowPrice != null ? (b.avgHighPrice + b.avgLowPrice) / 2 : null);
const lowerTs = (s, ts) => { let lo = 0, hi = s.length; while (lo < hi) { const m = (lo + hi) >> 1; if (s[m].ts < ts) lo = m + 1; else hi = m; } return lo; };

/* ---- policy A: production's all-day count ---- */
export function aOf(series, t, ask) {
  const end = lowerTs(series, Math.floor(t / H) * H), rows = series.slice(Math.max(0, end - 365), end).map(b => ({ ...b, timestamp: b.ts }));
  const ws = windowStats(rows, { nights: CFGB.nights, wStart: 0, wEnd: 0, now: new Date(t * 1000) });
  const { fullHit: k, fullN: n } = recencySplit(ws?.days ?? [], 'ask', ask);
  return { k, n, place: n < CFGB.nMin || k > CFGB.kRefuse };
}

/* ---- policy B: the 7-day median and the replays ---- */
export function refMaker(series) {
  const cache = new Map();
  return t => {
    const h0 = Math.floor(t / H) * H;
    if (cache.has(h0)) return cache.get(h0);
    const xs = [];
    for (let i = lowerTs(series, h0 - CFGB.refDays * DAY); i < series.length && series[i].ts < h0; i++) { const m = midOf(series[i]); if (m != null) xs.push(m); }
    const r = xs.length >= CFGB.refMinMids ? median(xs) : null;
    cache.set(h0, r);
    return r;
  };
}
const SCORE = (nowSec, cover = true) => ({ fill: { strict: true, minVol: 1 }, bail: { mode: 'median24' }, clampBE: false, cover, nowSec });
const legsOf = (bid, ask, asOf, h) => [{ side: 'buy', price: bid, windowH: CFGB.fillH, asOf }, { price: ask, windowH: h, asOf }];
/* A replay's levels: its own 7-day median × the pair's offsets, whole gp; null when either rounds under 1 gp. */
export function replayLevels(r2, r0, bid, ask) {
  const b = Math.round((r2 * bid) / r0), a = Math.round((r2 * ask) / r0);
  return b >= 1 && a >= 1 ? { bid: b, ask: a } : null;
}
export const placeOf = e => e > 0;
export function bOf(series, ref, d, hour, t, bid, ask, h) {
  const r0 = ref(t);
  if (r0 == null) return { place: null, reason: 'no reference' };
  const nets = [], fillDays = new Set();
  let otherEra = 0, subGp = 0;
  for (let dd = d - CFGB.replayDays; dd < d; dd++) for (const hh of [hour - 1, hour, hour + 1]) {
    const t2 = dayStartTs(dd) + hh * H, r2 = ref(t2);
    if (r2 == null) continue;
    const lv = replayLevels(r2, r0, bid, ask);
    if (!lv) { subGp++; continue; }
    const res = scoreRoundTrip(series, t2, { legs: legsOf(lv.bid, lv.ask, t2 - H, h), ...SCORE(t) });
    if (res.status === 'censored') continue;
    nets.push(res.netFrac);
    if (res.status === 'exit' || res.status === 'bail') fillDays.add(dd);
    if (eraOf(dd) !== eraOf(d)) otherEra++;
  }
  if (fillDays.size < CFGB.replayFillDays) return { place: null, reason: 'thin', replays: nets.length, fillDays: fillDays.size, otherEra, subGp };
  const e = mean(nets);
  return { place: placeOf(e), e, replays: nets.length, fillDays: fillDays.size, otherEra, subGp };
}

/* ---- one item → pairs ---- */
export function collectItem(id, series, nowSec, { model = null, hours = CFGB.hours } = {}) {
  const days = dailyTable(series), ref = refMaker(series), regimes = new Map(), pairs = [];
  const counts = { origins: 0, unreadable: 0, noAsk: 0, belowBE: 0, falling: 0, outside: 0 };
  if (!series.length) return { pairs, counts };
  const last = dayIdx(series[series.length - 1].ts);
  for (let d = CFGB.preStartDay; d <= last; d += CFGB.gridDays) for (const hour of hours) {
    counts.origins++;
    const lv = levelsAt(series, days, d, hour);
    if (!lv) { counts.unreadable++; continue; }
    const cut = readableCut(series, lv.t), his = [series[cut - 1].avgHighPrice, series[cut - 2].avgHighPrice].filter(v => v != null);
    if (!his.length) { counts.noAsk++; continue; }
    const bid = lv.control, ask = Math.max(...his), t = lv.t;
    if (ask < breakEven(bid)) { counts.belowBE++; continue; }
    const main = blockVolume(days, d) >= EPL2.minLowVolPerDay, big = !main && bid >= CFGB.big;
    if (!main && !big) { counts.outside++; continue; }
    if (!regimes.has(d)) regimes.set(d, regimeAt(series, d));
    if (regimes.get(d) === 'falling') { counts.falling++; continue; }
    const a = aOf(series, t, ask), p = { id, day: d, step: stepOf(d), hour, era: eraOf(d), cell: main ? 'main' : 'big', bid, ask, k: a.k, n: a.n, A: a.place, B: {}, fallback: {}, otherEra: 0, replays: 0, out: {}, eout: {}, slot: {}, exitRate: {}, pExit: {} };
    for (const h of CFGB.horizons) {
      const b = bOf(series, ref, d, hour, t, bid, ask, h);
      p.fallback[h] = b.place == null;
      p.B[h] = b.place == null ? a.place : b.place;
      if (h === CFGB.primaryH) { p.otherEra = b.otherEra ?? 0; p.replays = b.replays ?? 0; }
      const legs = legsOf(bid, ask, lv.controlAsOf, h), r = scoreRoundTrip(series, t, { legs, ...SCORE(nowSec) });
      p.out[h] = r.status === 'censored' ? null : r.netFrac;
      p.slot[h] = r.status === 'censored' ? null : r.status === 'nofill' ? CFGB.fillH : r.status === 'exit' ? (r.exitTs + H - t) / H : (r.fillTs + h * H - t) / H;
      p.exitRate[h] = r.status === 'exit' ? 1 : r.status === 'bail' ? 0 : null;
      if (model) {
        const e = expectedRoundTrip(model, series, t, { legs, ...SCORE(nowSec) });
        p.eout[h] = e.status === 'scored' ? e.eNetFrac : null;
        p.pExit[h] = e.status === 'scored' ? e.pExitGivenFill : null;
      }
    }
    pairs.push(p);
  }
  return { pairs, counts };
}

/* ---- statistics ---- */
const span = rows => { let lo = Infinity, hi = -Infinity; for (const r of rows) { if (r.step < lo) lo = r.step; if (r.step > hi) hi = r.step; } return rows.length ? { lo, S: hi - lo + 1 } : null; };
export function movingBlockCI(rows, val, L, { iters = CFGB.iters, seed = SEED } = {}) {
  const s = span(rows);
  if (!s || s.S < L) return null;
  const sum = new Float64Array(s.S), n = new Float64Array(s.S);
  for (const r of rows) { sum[r.step - s.lo] += val(r); n[r.step - s.lo]++; }
  const nb = Math.ceil(s.S / L), starts = s.S - L + 1, out = [];
  let x = seed >>> 0;
  const rnd = () => { x = (x * 1664525 + 1013904223) >>> 0; return x / 4294967296; };
  for (let i = 0; i < iters; i++) {
    let S = 0, N = 0;
    for (let k = 0; k < nb; k++) { const st = Math.floor(rnd() * starts); for (let j = st; j < st + L; j++) { S += sum[j]; N += n[j]; } }
    if (N) out.push(S / N);
  }
  if (out.length < iters / 4) return null;
  out.sort((a, b) => a - b);
  return { lo: out[Math.floor(out.length * 0.025)], hi: out[Math.floor(out.length * 0.975)] };
}
export const wider = (a, b) => (!a || !b ? null : a.hi - a.lo >= b.hi - b.lo ? a : b);
export const blockLen = h => Math.ceil((24 + h) / (24 * CFGB.gridDays));
export function summary(rows, val, h) {
  const item = pairedClusterCI(rows.map(r => ({ rec: { itemId: r.id }, per: { A: { edgeFrac: val(r) }, Z: { edgeFrac: 0 } } })), 'A', 'Z', { iters: CFGB.iters, seed: SEED });
  const blk = movingBlockCI(rows, val, blockLen(h));
  return { n: rows.length, items: new Set(rows.map(r => r.id)).size, point: mean(rows.map(val)), ci: wider(item && { lo: item.lo, hi: item.hi }, blk) };
}
/* Non-overlapping 2-step blocks from the era's first step: { blocks, withFlag } where withFlag counts blocks holding a row with flag. */
export function power(rows, era, flag) {
  const first = era === 'pre' ? stepOf(CFGB.preStartDay) : 0, s = span(rows);
  if (!s) return { blocks: 0, withFlag: 0 };
  const lastStep = s.lo + s.S - 1, blocks = Math.floor((lastStep - first + 1) / 2), hit = new Set();
  for (const r of rows) if (flag(r)) hit.add(Math.floor((r.step - first) / 2));
  return { blocks, withFlag: [...hit].filter(b => b >= 0 && b < blocks).length };
}
const ind = b => (b ? 1 : 0);
export function eraStats(rows, h, outKey = 'out') {
  const ok = rows.filter(r => r[outKey][h] != null), net = r => r[outKey][h];
  return {
    n: ok.length,
    BA: summary(ok, r => net(r) * (ind(r.B[h]) - ind(r.A)), h),
    rescue: summary(ok, r => net(r) * ind(r.B[h] && !r.A), h),
    veto: summary(ok, r => net(r) * ind(r.A && !r.B[h]), h),
    BP0: summary(ok, r => -net(r) * ind(!r.B[h]), h),
    P0: mean(ok.map(net)),
    power: power(ok, ok[0]?.era ?? 'post', r => r.A !== r.B[h]),
  };
}
export function gateStats(rows, h) {
  const ok = rows.filter(r => r.out[h] != null), refused = ok.filter(r => r.n >= CFGB.nMin && r.k <= CFGB.kRefuse), passed = ok.filter(r => !(r.n >= CFGB.nMin && r.k <= CFGB.kRefuse));
  return { refused: summary(refused, r => r.out[h], h), passedMean: mean(passed.map(r => r.out[h])), power: power(ok, ok[0]?.era ?? 'post', r => r.n >= CFGB.nMin && r.k <= CFGB.kRefuse) };
}
const powered = p => p.blocks >= CFGB.minBlocks && p.withFlag >= CFGB.minDisagreeBlocks;
export const INSUFFICIENT = 'INSUFFICIENT DATA — no claim';
export function primaryVerdict({ eras, signs, rerunDue, secondary }) {
  const { pre, post } = eras;
  if (!powered(pre.power)) return { key: 'null', text: 'the pre era is underpowered (final): the primary is null; gate validity alone decides' };
  if (!powered(post.power)) return rerunDue ? { key: 'null', text: `the post era is still underpowered at ${POWERED_FROM}: the primary is null; gate validity alone decides` }
    : { key: 'underpowered', text: `UNDERPOWERED — the post era: no claim, no post-era number shown; re-run at an archive end ≥ ${POWERED_FROM}` };
  const cis = [pre.BA.ci, post.BA.ci, pre.BP0.ci, post.BP0.ci];
  if (cis.some(c => !c)) return { key: 'insufficient', text: INSUFFICIENT };
  const win = cis.every(c => c.lo > 0) && signs.every(s => s > 0);
  if (!win) return { key: 'null', text: 'no detectable edge for B — `askNeverReached` stays; one BACKLOG line (gate validity below may still act)' };
  const veto = [pre.rescue.ci, post.rescue.ci].some(c => !c || c.lo <= 0);
  const fragile = !secondary || secondary.some(x => x == null || x <= 0);
  return { key: 'win', veto, fragile, text: `WIN — B beats today's gate and placing everything${veto ? '; veto-carried: B ships only as a WARN' : ''}${fragile ? '; fill-fragile: EPL3b waits for Ben' : ''}` };
}
export function gateVerdict({ pre, post }, { proxyShare, productionShare }) {
  if (productionShare == null || proxyShare < 0.5 * productionShare) return { key: 'descriptive', text: `descriptive only — the proxy's k ≤ 1 share ${proxyShare == null ? "—" : proxyShare.toFixed(3)} is under half production's ${productionShare == null ? "—" : productionShare.toFixed(3)}` };
  const ok = e => e.power.blocks >= CFGB.minBlocks && e.power.withFlag >= CFGB.minDisagreeBlocks && e.refused.ci;
  if (!ok(pre) || !ok(post)) return { key: 'stays', text: '`askNeverReached` stays (gate validity underpowered)' };
  if (pre.refused.ci.hi < 0 && post.refused.ci.hi < 0) return { key: 'stays', text: '`askNeverReached` stays: the refused pairs lose money in both eras' };
  if (pre.refused.ci.lo > 0 && post.refused.ci.lo > 0) return { key: 'delete', text: '`askNeverReached` is deleted: the refused pairs make money in both eras' };
  return { key: 'stays', text: '`askNeverReached` stays (inconclusive)' };
}

export function report(pairs, counts, { nowSec, model }) {
  const main = pairs.filter(p => p.cell === 'main'), big = pairs.filter(p => p.cell === 'big'), h = CFGB.primaryH;
  const byEra = (rows, e) => rows.filter(p => p.era === e);
  const eras = { pre: eraStats(byEra(main, 'pre'), h), post: eraStats(byEra(main, 'post'), h) };
  const signs = [];
  for (const e of ['pre', 'post']) for (const hh of [24, 168]) {
    const common = byEra(main, e).filter(p => CFGB.horizons.every(x => p.out[x] != null));
    signs.push(mean(common.map(p => p.out[hh] * (ind(p.B[hh]) - ind(p.A)))) ?? 0);
  }
  const secondary = model ? ['pre', 'post'].map(e => eraStats(byEra(main, e), h, 'eout').BA.point) : null;
  const rerunDue = lastSeen(nowSec) >= POWERED_TS;
  const verdict = primaryVerdict({ eras, signs, rerunDue, secondary });
  const proxyShare = main.length ? main.filter(p => p.n >= CFGB.nMin && p.k <= CFGB.kRefuse).length / main.length : null;
  const gate = { pre: gateStats(byEra(main, 'pre'), h), post: gateStats(byEra(main, 'post'), h) };
  const gv = gateVerdict(gate, { proxyShare, productionShare: PRODUCTION_SHARE });
  const kHist = Array.from({ length: 15 }, (_, k) => main.filter(p => p.k === k).length);
  const fallbackByK = Array.from({ length: 15 }, (_, k) => { const x = main.filter(p => p.k === k); return x.length ? x.filter(p => p.fallback[h]).length / x.length : null; });
  const band = p => (p.bid < 1e3 ? '<1k' : p.bid < 1e5 ? '1k-100k' : '100k-1m');
  const desc = {};
  for (const e of ['pre', 'post']) {
    const rows = byEra(main, e).filter(p => p.out[h] != null);
    const perItem = new Map();
    for (const p of rows) (perItem.get(p.id) || perItem.set(p.id, []).get(p.id)).push(p.out[h] * (ind(p.B[h]) - ind(p.A)));
    const slotEV = pol => { const x = rows.filter(pol); const s = x.reduce((a, p) => a + p.slot[h], 0); return s ? x.reduce((a, p) => a + p.out[h], 0) / s : null; };
    desc[e] = {
      bands: Object.fromEntries(['<1k', '1k-100k', '100k-1m'].map(b => [b, mean(rows.filter(p => band(p) === b).map(p => p.out[h] * (ind(p.B[h]) - ind(p.A))))])),
      itemEqual: mean([...perItem.values()].map(mean)),
      slotEV: { P0: slotEV(() => true), A: slotEV(p => p.A), B: slotEV(p => p.B[h]) },
      otherEra: rows.reduce((a, p) => a + p.otherEra, 0) / Math.max(1, rows.reduce((a, p) => a + p.replays, 0)),
      exitRate: mean(rows.map(p => p.exitRate[h]).filter(v => v != null)), pExit: mean(rows.map(p => p.pExit[h]).filter(v => v != null)),
      big: { BA: mean(byEra(big, e).filter(p => p.out[h] != null).map(p => p.out[h] * (ind(p.B[h]) - ind(p.A)))), refused: mean(byEra(big, e).filter(p => p.out[h] != null && p.n >= CFGB.nMin && p.k <= CFGB.kRefuse).map(p => p.out[h])), n: byEra(big, e).length },
    };
  }
  const r = { eras, signs, secondary, verdict, gate, gateVerdict: gv, proxyShare, kHist, fallbackByK, desc, counts, suppressed: !powered(eras.post.power) && !rerunDue };
  return r.suppressed ? { ...r, eras: { pre: r.eras.pre, post: { power: r.eras.post.power } }, signs: r.signs.slice(0, 2), secondary: r.secondary && [r.secondary[0]], gate: { pre: r.gate.pre }, desc: { pre: r.desc.pre } } : r;
}

export function run(items, nowSec, { model = null } = {}) {
  const pairs = [], counts = {};
  const seen = lastSeen(nowSec);
  for (const { id, series: full } of items) {
    const series = full.length && full[full.length - 1].ts > seen ? full.filter(b => b.ts <= seen) : full;
    const c = collectItem(id, series, nowSec, { model });
    pairs.push(...c.pairs);
    for (const [k, v] of Object.entries(c.counts)) counts[k] = (counts[k] || 0) + v;
  }
  return { pairs, report: report(pairs, counts, { nowSec, model }) };
}

/* ---- rendering ---- */
const pct = v => (v == null || Number.isNaN(v) ? '—' : `${v >= 0 ? '+' : ''}${(v * 100).toFixed(3)}%`);
const ciTxt = c => (!c ? 'no interval' : `[${pct(c.lo)}, ${pct(c.hi)}]`);
const line = (label, s) => `  ${label.padEnd(26)} ${pct(s.point).padStart(9)}  ${ciTxt(s.ci)}  n=${s.n} items=${s.items}`;
export function render(r, meta) {
  const L = [`EPL2b exit gate — archive to ${meta.archiveEnd}, ${meta.items} items; fill model: ${meta.modelNote}.`];
  const fz = meta.frozen, postHoc = meta.postHoc || !fz || fz.state !== 'matches' || !fz.deps || fz.deps.length > 0;
  if (fz) L.push(`FROZEN-AT ${fz.sha ?? 'placeholder'}: ${fz.state}${fz.deps?.length ? `; dependencies DIFFER: ${fz.deps.join(', ')}` : ''}${meta.db ? ` (--db ${meta.db})` : ''}.`);
  L.push(`Origins ${JSON.stringify(r.counts)}`, '', `PRIMARY (H = ${CFGB.primaryH}h, main universe; unfilled = 0)`);
  for (const e of Object.keys(r.eras)) {
    const s = r.eras[e];
    L.push(`  ${e}: power ${s.power.blocks} blocks, ${s.power.withFlag} with a disagreement`);
    if (s.BA) L.push(line(`B − A ${e}`, s.BA), line(`  rescue ${e}`, s.rescue), line(`  veto ${e}`, s.veto), line(`B − P0 ${e}`, s.BP0), `  P0 EV ${e} ${pct(s.P0)}`);
  }
  L.push(`  sign checks (24h, 168h B − A points): ${r.signs.map(pct).join(', ')}`);
  L.push(`  secondary (expected fill, B − A at 72h): ${r.secondary ? r.secondary.map(pct).join(', ') : 'SECONDARY NOT RUN'}`);
  L.push(`  VERDICT${postHoc ? ' (POST-HOC, decides nothing)' : ''}: ${r.verdict.text}`);
  L.push('', `GATE VALIDITY (refused = k ≤ 1 of n ≥ 10) — proxy k ≤ 1 share ${r.proxyShare?.toFixed(3) ?? '—'} vs production ${PRODUCTION_SHARE ?? 'not frozen'}`);
  for (const e of Object.keys(r.gate)) { const g = r.gate[e]; L.push(line(`refused ${e}`, g.refused) + `  (passed mean ${pct(g.passedMean)}; power ${g.power.blocks}/${g.power.withFlag})`); }
  L.push(`  GATE${postHoc ? ' (POST-HOC)' : ''}: ${r.gateVerdict.text}`);
  L.push('', 'Descriptive (decides nothing)', `  k histogram 0..14: ${r.kHist.join(' ')}`, `  fallback share by k: ${r.fallbackByK.map(v => (v == null ? '—' : v.toFixed(2))).join(' ')}`);
  for (const [e, d] of Object.entries(r.desc)) L.push(`  ${e}: bands ${Object.entries(d.bands).map(([b, v]) => `${b} ${pct(v)}`).join(', ')}; item-equal B − A ${pct(d.itemEqual)}; EV/slot-h P0 ${pct(d.slotEV.P0)} A ${pct(d.slotEV.A)} B ${pct(d.slotEV.B)}; other-era replays ${(d.otherEra * 100).toFixed(0)}%; strict exit rate ${pct(d.exitRate)} vs model P(exit|fill) ${pct(d.pExit)}; big-ticket (n ${d.big.n}) B − A ${pct(d.big.BA)}, refused ${pct(d.big.refused)}`);
  return L.join('\n');
}

/* ---- the production share (a freeze input) ---- */
export function productionShare(rows, seriesOf) {
  const seen = new Set();
  let all = 0, refused = 0;
  for (const r of rows) {
    if (r.script !== 'screen' || (r.mode !== 'band' && r.mode !== 'churn') || r.admitSkip || !(r.estSell > 0 && r.estSell < 1e6)) continue;
    const key = `${r.itemId}|${dayIdx(r.ts)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const s = seriesOf(r.itemId);
    if (!s.length) continue;
    const a = aOf(s, r.ts, r.estSell);
    all++;
    if (a.n >= CFGB.nMin && a.k <= CFGB.kRefuse) refused++;
  }
  return { all, refused, share: all ? refused / all : null };
}

/* ---- main ---- */
/* The scoring horizon: an archive past POWERED_FROM is scored as of it. */
export const scoringNow = last => (lastSeen(last + H) >= POWERED_TS ? POWERED_TS + H : last + H);
/* Real-archive refusal beyond refuseRun: a placeholder on a file named like the archive (any case, any path), and a
 * matching freeze whose frozen constants are unfilled. */
export function extraRefusal(state, dbName, { productionShare = PRODUCTION_SHARE, modelSha = MODEL_SHA256 } = {}) {
  if (state === 'placeholder' && String(dbName).toLowerCase() === '.market-archive.sqlite') return 'FROZEN-AT is the placeholder';
  if (state === 'matches' && (productionShare == null || modelSha == null)) return 'the frozen constants (PRODUCTION_SHARE, MODEL_SHA256) are unfilled';
  return null;
}
const SELF = fileURLToPath(import.meta.url), ROOT = fileURLToPath(new URL('../../', import.meta.url));
export const DEPS = ['pipeline/lib/market/archive.mjs', 'pipeline/lib/market/archive-series.mjs', 'pipeline/lib/market/placement.mjs', 'pipeline/lib/market/expectedfill.mjs',
  'pipeline/lib/market/fillmodel.mjs', 'pipeline/lib/signal/cluster-ci.mjs', 'pipeline/lib/signal/frozen.mjs', 'pipeline/commands/join-entry-placement.mjs', 'pipeline/lib/render/cli.mjs',
  'js/forward-reach.mjs', 'js/windowread.mjs', 'js/quotecore.js', 'js/money-math.js', 'js/money-format.js'];
export const MODEL_PATH = path.join(ROOT, 'pipeline/.cache/fill-model.json');
const PREFILTER = "SELECT itemId FROM observations WHERE grain = '1h' GROUP BY itemId HAVING SUM(lowPriceVolume) >= 280000 OR MAX(avgHighPrice) >= 1000000";

async function main() {
  process.env.TZ = 'America/Los_Angeles';
  const args = parseArgs(process.argv.slice(2));
  if (args.selftest) { selftest(); return; }
  const dbPath = args.db || archive.DEFAULT_DB;
  if (args.db && !fs.existsSync(String(args.db))) { console.error(`join-exit-placement: refused — --db ${args.db} is not a file.`); process.exitCode = 2; return; }
  const db = archive.open(dbPath, { readonly: true }), seriesOf = id => db.seriesFor(id, '1h');
  if (args['production-share']) {
    const files = [path.join(ROOT, 'suggestions.jsonl'), ...fs.readdirSync(path.join(ROOT, 'pipeline/suggestions-archive')).filter(f => f.endsWith('.jsonl')).map(f => path.join(ROOT, 'pipeline/suggestions-archive', f))];
    const rows = files.flatMap(f => fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean)).sort((a, b) => a.ts - b.ts);
    const ps = productionShare(rows, seriesOf), lm = loadFillModel(args.model || MODEL_PATH);
    console.log(`production share: ${ps.refused}/${ps.all} = ${ps.share}\nfill model sha256: ${lm?.sha256 ?? 'missing'} (EPL2d ${lm?.frozen ?? '—'})`);
    return;
  }
  const frozen = frozenCheck({ text: fs.readFileSync(SELF, 'utf8'), rel: 'pipeline/commands/join-exit-placement.mjs', deps: DEPS, root: ROOT });
  let realPath = String(dbPath);
  try { realPath = fs.realpathSync.native(realPath); } catch {}
  const extra = extraRefusal(frozen.state, path.basename(realPath));
  if (refuseRun(args, frozen, archive.DEFAULT_DB) || extra) {
    console.error(`join-exit-placement: refused — ${extra ?? `FROZEN-AT is ${frozen.state}`}${frozen.deps?.length ? `, dependencies differ (${frozen.deps.join(', ')}): run from \`git worktree add <tmp> ${frozen.sha}\` with --db and --model pointing at this checkout` : ''}.${frozen.state === 'placeholder' ? '' : ' --post-hoc runs a non-matching script anyway and labels the output.'}`);
    process.exitCode = 2;
    return;
  }
  const lm = loadFillModel(args.model || MODEL_PATH), modelOk = lm && MODEL_SHA256 && lm.sha256 === MODEL_SHA256;
  const last = db.db.prepare("SELECT MAX(ts) AS m FROM buckets WHERE grain = '1h'").get().m, nowSec = scoringNow(last);
  const ids = db.db.prepare(PREFILTER).all().map(r => r.itemId).slice(0, args.items ? Number(args.items) : undefined);
  function* items() { for (const id of ids) yield { id, series: seriesOf(id) }; }
  const { pairs, report: r } = run(items(), nowSec, { model: modelOk ? lm.model : null });
  const modelNote = modelOk ? `sha256 ${lm.sha256.slice(0, 16)} (EPL2d ${lm.frozen})` : lm ? `sha256 ${lm.sha256.slice(0, 16)} ≠ frozen ${MODEL_SHA256 ?? '(not frozen)'}` : 'missing';
  console.log(render(r, { archiveEnd: new Date(last * 1000).toISOString() + (nowSec !== last + H ? ` (scored as of ${POWERED_FROM})` : ''), items: ids.length, frozen, db: args.db || null, postHoc: !!args['post-hoc'], modelNote }));
  if (typeof args.json === 'string') fs.writeFileSync(args.json, JSON.stringify({ ...r, pairs: r.suppressed ? pairs.filter(p => p.era === 'pre') : pairs }, null, 1));
}

/* ---- selftest: hand-computed fixtures ---- */
export function selftest() {
  process.env.TZ = 'America/Los_Angeles';
  const assert = (c, m) => { if (!c) throw new Error(`selftest: ${m}`); };
  const near = (a, b, m) => assert(a != null && Math.abs(a - b) < 1e-9, `${m}: ${a} ≠ ${b}`);
  // A market: every hour low 990 / high 1000, except 03:00 low 980 and 20:00 high 1100 (10 units a side).
  const mk = (from, to, f = () => ({})) => {
    const s = [];
    for (let d = from; d < to; d++) for (let h = 0; h < 24; h++) {
      const ts = dayStartTs(d) + h * H;
      s.push({ ts, avgLowPrice: h === 3 ? 980 : 990, avgHighPrice: h === 20 ? 1100 : 1000, lowPriceVolume: 10, highPriceVolume: 10, ...f(d, h) });
    }
    return s;
  };
  const D = ERA_DAY + 30, S = mk(D - 80, D + 10), t = dayStartTs(D) + 13 * H;
  // A: the daily max high is 1100 every day → an ask of 1050 is reached 14/14; 1200 never.
  const a1 = aOf(S, t, 1050), a2 = aOf(S, t, 1200);
  assert(a1.k === 14 && a1.n === 14 && a1.place, `A places a reached ask (${a1.k}/${a1.n})`);
  assert(a2.k === 0 && a2.n === 14 && !a2.place, 'A refuses an ask never reached');
  assert(aOf(mk(D - 5, D + 1), t, 1200).place, 'n < 10 → A places');
  const once = mk(D - 80, D + 10, (d, h) => (h === 20 && d === D - 3 ? { avgHighPrice: 1200 } : {}));
  const twice = mk(D - 80, D + 10, (d, h) => (h === 20 && (d === D - 3 || d === D - 5) ? { avgHighPrice: 1200 } : {}));
  assert(aOf(once, t, 1150).k === 1 && !aOf(once, t, 1150).place && aOf(twice, t, 1150).k === 2 && aOf(twice, t, 1150).place, 'k = 1 refuses, k = 2 places');
  // B: bid 985 / ask 1050 against a 7-day median mid of 995 (995 every hour but 03:00 = 985 and 20:00 = 1045: median 995).
  const ref = refMaker(S);
  near(ref(t), 995, '7-day median mid');
  assert(refMaker(mk(D - 2, D + 1))(t) === null, 'under 84 mids → no reference');
  // every replay at 12/13/14h fills at 03:00 next day (980 < 985) and exits at 20:00 (1100 > 1050): net (1050 − 21 − 985)/985.
  const b = bOf(S, ref, D, 13, t, 985, 1050, 72);
  assert(b.place === true && b.fillDays >= CFGB.replayFillDays, `B places (${b.fillDays} fill days)`); near(b.e, (1050 - 21 - 985) / 985, 'replayed E[net]');
  assert(bOf(S, ref, D, 13, t, 970, 1050, 72).place === null, 'a bid nothing reaches → no fill days → thin (A decides)');
  const late = mk(D - 80, D + 10, (d, h) => (h === 3 && d < D - 6 ? { avgLowPrice: 990 } : {}));
  const bl = bOf(late, refMaker(late), D, 13, t, 985, 1050, 72);
  assert(bl.place === null && bl.fillDays > 0 && bl.fillDays < CFGB.replayFillDays, `fewer than 10 fill days → thin (${bl.fillDays})`);
  assert(bOf(S, ref, D, 13, t, 985, 1050, 168).replays < b.replays, 'H = 168 needs more headroom → fewer replays');
  // statistics
  const flat = Array.from({ length: 40 }, (_, i) => ({ id: i % 5, step: i, v: 0.02 }));
  const mb = movingBlockCI(flat, r => r.v, 2); near(mb.lo, 0.02, 'block interval collapses'); near(mb.hi, 0.02, 'block hi');
  assert(movingBlockCI(flat.slice(0, 1), r => r.v, 2) === null, 'under one block: no interval');
  assert(blockLen(72) === 2 && blockLen(24) === 1 && blockLen(168) === 3, 'block lengths ⌈(24 + H)/72⌉');
  const pw = power(Array.from({ length: 30 }, (_, i) => ({ step: i - 30, flag: i % 4 === 0 })), 'pre', r => r.flag);
  assert(pw.blocks === 15 && pw.withFlag === 8, `pre power: 15 blocks, 8 with a flag (${pw.blocks}, ${pw.withFlag})`);
  near(wider({ lo: 0, hi: 1 }, { lo: 0.4, hi: 0.5 }).hi, 1, 'the wider interval decides');
  // eraStats identities on a hand table: B − A = rescue − veto; B − P0 = −mean(net · 1[!B]).
  const rows = [[0.1, true, false], [0.05, false, true], [-0.02, true, true], [0.03, false, false]].map(([net, A, B], i) => ({ id: i, step: i, era: 'post', A, B: { 72: B }, out: { 72: net } }));
  const es = eraStats(rows, 72);
  near(es.BA.point, (0.05 - 0.1) / 4, 'B − A'); near(es.rescue.point - es.veto.point, es.BA.point, 'rescue − veto = B − A'); near(es.BP0.point, -(0.1 + 0.03) / 4, 'B − P0'); near(es.P0, 0.04, 'P0');
  const gs = gateStats([{ id: 1, step: 0, era: 'post', n: 5, k: 0, out: { 72: 0.1 } }, { id: 2, step: 0, era: 'post', n: 14, k: 0, out: { 72: -0.05 } }, { id: 3, step: 1, era: 'post', n: 14, k: 2, out: { 72: 0.2 } }], 72);
  near(gs.refused.point, -0.05, 'refused = k ≤ 1 of n ≥ 10 only'); near(gs.passedMean, 0.15, 'passed mean');
  // verdicts
  const P = (blocks, withFlag) => ({ blocks, withFlag }), ci = (lo, hi) => ({ lo, hi });
  const era = (ba, bp0, rescue, pw2 = P(15, 10)) => ({ power: pw2, BA: { ci: ba }, BP0: { ci: bp0 }, rescue: { ci: rescue } });
  const good = era(ci(0.01, 0.02), ci(0.01, 0.02), ci(0.01, 0.03));
  assert(primaryVerdict({ eras: { pre: good, post: good }, signs: [1, 1, 1, 1], secondary: [0.01, 0.01] }).key === 'win', 'win');
  const v1 = primaryVerdict({ eras: { pre: good, post: era(ci(0.01, 0.02), ci(0.01, 0.02), ci(-0.01, 0.03)) }, signs: [1, 1, 1, 1], secondary: [0.01, 0.01] });
  assert(v1.key === 'win' && v1.veto && !v1.fragile, 'a rescue interval with zero → veto-carried');
  assert(primaryVerdict({ eras: { pre: good, post: good }, signs: [1, 1, 1, 1], secondary: [0.01, -0.01] }).fragile, 'secondary ≤ 0 in an era → fill-fragile');
  assert(primaryVerdict({ eras: { pre: good, post: good }, signs: [1, 1, 1, 1], secondary: null }).fragile, 'secondary not run → fill-fragile');
  assert(primaryVerdict({ eras: { pre: good, post: good }, signs: [1, -1, 1, 1], secondary: [1, 1] }).key === 'null', 'a sign check disagreeing → null');
  assert(primaryVerdict({ eras: { pre: good, post: era(ci(0.01, 0.02), ci(-0.01, 0.02), ci(0.01, 0.02)) }, signs: [1, 1, 1, 1], secondary: [1, 1] }).key === 'null', 'B − P0 failing → null');
  assert(primaryVerdict({ eras: { pre: era(null, null, null, P(14, 10)), post: good }, signs: [], secondary: null }).key === 'null', 'pre underpowered → null at once');
  assert(primaryVerdict({ eras: { pre: good, post: era(null, null, null, P(10, 9)) }, signs: [], rerunDue: false }).key === 'underpowered', 'post underpowered before POWERED_FROM');
  assert(primaryVerdict({ eras: { pre: good, post: era(null, null, null, P(10, 9)) }, signs: [], rerunDue: true }).key === 'null', 'post still underpowered at the re-run → null');
  const g = (lo, hi, pw2 = P(15, 10)) => ({ refused: { ci: ci(lo, hi) }, power: pw2 });
  const sh = { proxyShare: 0.2, productionShare: 0.3 };
  assert(gateVerdict({ pre: g(-0.02, -0.01), post: g(-0.02, -0.01) }, sh).key === 'stays', 'refused lose → stays');
  assert(gateVerdict({ pre: g(0.01, 0.02), post: g(0.01, 0.02) }, sh).key === 'delete', 'refused make money → deleted');
  assert(gateVerdict({ pre: g(0.01, 0.02), post: g(-0.01, 0.02) }, sh).key === 'stays', 'inconclusive → stays');
  assert(gateVerdict({ pre: g(0.01, 0.02), post: g(0.01, 0.02) }, { proxyShare: 0.1, productionShare: 0.3 }).key === 'descriptive', 'proxy share under half production → descriptive');
  assert(gateVerdict({ pre: g(0.01, 0.02, P(14, 10)), post: g(0.01, 0.02) }, sh).key === 'stays', 'gate underpowered → stays');
  // production share: one row per item-day; only screen band/churn, no admitSkip, estSell in (0, 1m).
  const base = { script: 'screen', mode: 'band', itemId: 1, ts: t, estSell: 1200 };
  const ps = productionShare([base, { ...base, ts: t + 60 }, { ...base, itemId: 2, estSell: 1050 }, { ...base, itemId: 3, mode: 'watchlist' }, { ...base, itemId: 4, admitSkip: 'falling' }, { ...base, itemId: 5, estSell: 2e6 }], () => S);
  assert(ps.all === 2 && ps.refused === 1, `production share counts (${ps.refused}/${ps.all})`);
  // end to end: a synthetic market (identical items) runs, and a post-era-short archive suppresses post numbers.
  const items = [0, 1, 2, 3, 4].map(i => ({ id: i, series: mk(ERA_DAY - 170, ERA_DAY + 40, (d, h) => ({ avgHighPrice: h === 20 ? 1100 : 1030, lowPriceVolume: 2000, highPriceVolume: 2000 })) }));
  const e2e = run(items, dayStartTs(ERA_DAY + 40));
  assert(e2e.pairs.length > 0 && e2e.report.suppressed && !e2e.report.eras.post.BA && !e2e.report.desc.post && !e2e.report.gate.post, 'short post era → suppressed, no post numbers');
  assert(e2e.pairs.every(p => p.cell === 'main' && p.ask >= breakEven(p.bid)), 'admitted pairs clear break-even');
  // ---- review round 1 fixtures ----
  assert(JSON.stringify(CFGB) === JSON.stringify({ hours: [1, 7, 13, 19], gridDays: 3, horizons: [24, 72, 168], primaryH: 72, fillH: 24, replayDays: 60, replayFillDays: 10, refDays: 7, refMinMids: 84, nights: 14, kRefuse: 1, nMin: 10, minBlocks: 15, minDisagreeBlocks: 10, iters: 4000, preStartDay: ERA_DAY - 90, big: 1_000_000 }) && SEED === 20261130, 'registered constants');
  assert(POWERED_FROM === '2026-12-30T09h UTC', `POWERED_FROM (${POWERED_FROM})`);
  // B's levels: rescaled to the replay's own median, whole gp, null under 1 gp.
  assert(JSON.stringify(replayLevels(500, 1000, 985, 1051)) === '{"bid":493,"ask":526}', 'rescale + round');
  assert(replayLevels(1, 1000, 400, 1200) === null, 'a level rounding under 1 gp → skipped');
  assert(!placeOf(0) && placeOf(1e-9), 'B places only on E[net] > 0');
  // the replay set at H = 72: days D−60..D−1 × hours 12/13/14 whose window ends before t: 56 days × 3 + 1 = 169.
  assert(b.replays === 169, `replay count (${b.replays})`);
  // a fill that bails is still a fill day: ask 1200 never reached → every replay bails → B refuses.
  const bb = bOf(S, ref, D, 13, t, 985, 1200, 72);
  assert(bb.place === false && bb.fillDays >= CFGB.replayFillDays && bb.e < 0, 'bails count as fill days; E < 0 → B refuses');
  // a market whose level halves 30 days back: replays rescale, so B still fills and exits.
  const shift = mk(D - 80, D + 10, (d, h) => (d < D - 30 ? { avgLowPrice: (h === 3 ? 980 : 990) * 2, avgHighPrice: (h === 20 ? 1100 : 1000) * 2 } : {}));
  const bs = bOf(shift, refMaker(shift), D, 13, t, 985, 1050, 72);
  assert(bs.place === true && bs.fillDays >= 50, `rescaled replays fill across the shift (${bs.fillDays})`);
  // look-ahead: A and the reference read nothing at or after hour(t) (an hour-19 origin).
  const t19 = dayStartTs(D) + 19 * H, poisoned = S.map(x => (x.ts >= t19 ? { ...x, avgHighPrice: 9999, avgLowPrice: 1 } : x));
  assert(JSON.stringify(aOf(S, t19, 1050)) === JSON.stringify(aOf(poisoned, t19, 1050)) && refMaker(S)(t19) === refMaker(poisoned)(t19), 'A and the reference never read at or after t');
  assert(!aOf(mk(D - 10, D + 1), t, 1200).place && aOf(mk(D - 10, D + 1), t, 1200).n === 10, 'n = 10 → the count applies');
  // intervals: a two-level series pinned (seeded), and summary takes the wider of item and block.
  const two = Array.from({ length: 28 }, (_, i) => ({ id: i % 4, step: i, v: i < 14 ? 0 : 1 }));
  const m14 = movingBlockCI(two, r => r.v, 14);
  near(m14.lo, 3 / 28, 'two-level block lo'); near(m14.hi, 26 / 28, 'two-level block hi');
  const srows = Array.from({ length: 40 }, (_, i) => ({ id: i % 5, step: i, v: (i % 5) / 100 + (i < 20 ? 0 : 0.05) }));
  const sm = summary(srows, r => r.v, 72), itemCi = pairedClusterCI(srows.map(r => ({ rec: { itemId: r.id }, per: { A: { edgeFrac: r.v }, Z: { edgeFrac: 0 } } })), 'A', 'Z', { iters: CFGB.iters, seed: SEED }), blkCi = movingBlockCI(srows, r => r.v, 2);
  assert(JSON.stringify(sm.ci) === JSON.stringify(wider({ lo: itemCi.lo, hi: itemCi.hi }, blkCi)) && (itemCi.hi - itemCi.lo) !== (blkCi.hi - blkCi.lo), 'summary = the wider of item and block');
  // power: post alignment at step 0, odd spans floor, the disagreement flag is A ≠ B.
  const post = Array.from({ length: 31 }, (_, i) => ({ step: i, f: i === 1 || i === 2 }));
  const pp = power(post, 'post', r => r.f);
  assert(pp.blocks === 15 && pp.withFlag === 2, `post power (${pp.blocks}, ${pp.withFlag})`);
  assert(eraStats(rows.map(r => ({ ...r, B: { 72: r.A } })), 72).power.withFlag === 0, 'no disagreement → no flagged block');
  near(gateStats([{ id: 1, step: 0, era: 'post', n: 14, k: 1, out: { 72: -0.03 } }], 72).refused.point, -0.03, 'k = 1 is refused');
  // pair construction on a synthetic market: the ask is the max of the two buckets, the pre era starts at 07-02,
  // falling and thin origins are dropped and counted.
  const mkE = f2 => mk(ERA_DAY - 170, ERA_DAY + 40, (d, h) => ({ avgHighPrice: h === 20 ? 1100 : h === 12 ? 1040 : 1030, lowPriceVolume: 2000, highPriceVolume: 2000, ...f2(d, h) }));
  const ce = collectItem(9, mkE(() => ({})), dayStartTs(ERA_DAY + 40));
  assert(ce.pairs.filter(p => p.hour === 13).every(p => p.ask === 1040) && ce.pairs.filter(p => p.hour === 7).every(p => p.ask === 1030), 'ask = the max avgHigh of the two buckets');
  assert(Math.min(...ce.pairs.map(p => p.day)) === ERA_DAY - 90, 'the pre era starts at the 07-02 block');
  const thin = collectItem(9, mkE(() => ({ lowPriceVolume: 1, highPriceVolume: 1 })), dayStartTs(ERA_DAY + 40));
  assert(thin.pairs.length === 0 && thin.counts.outside > 0, 'under the volume floor and under 1m → outside');
  const slide = collectItem(9, mkE((d) => { const f2 = Math.pow(0.99, d - (ERA_DAY - 170)); return { avgLowPrice: 990 * f2, avgHighPrice: 1030 * f2 }; }), dayStartTs(ERA_DAY + 40));
  assert(slide.counts.falling > 0, 'falling origins are dropped and counted');
  // a thin B falls back to A's call.
  const fb = collectItem(9, mkE((d, h) => (h === 3 ? { avgLowPrice: 990 } : {})), dayStartTs(ERA_DAY + 40));
  assert(fb.pairs.length > 0 && fb.pairs.every(p => p.fallback[72] && p.B[72] === p.A), 'thin replays → B takes the A call');
  // report: the proxy share counts only n ≥ 10; sign checks use pairs covered at all three horizons; the secondary reads eout.
  const P2 = (id, step, era, A, B, out, eout, n = 14, k = 5) => ({ id, step, era, cell: 'main', bid: 500, k, n, A, B: { 24: B, 72: B, 168: B }, fallback: {}, otherEra: 0, replays: 1, out, eout, slot: { 72: 1 }, exitRate: {}, pExit: {} });
  const rp = [P2(1, 0, 'post', false, true, { 24: 0.01, 72: 0.01, 168: 0.01 }, { 72: -0.02 }, 14, 0), P2(2, 1, 'post', false, true, { 24: -0.5, 72: 0.01, 168: null }, { 72: -0.02 }, 5, 0)];
  const rep2 = report(rp, {}, { nowSec: dayStartTs(ERA_DAY + 400), model: {} });
  near(rep2.proxyShare, 0.5, 'proxy share counts n ≥ 10 only'); assert(rep2.signs[2] > 0, 'the 24h sign check ignores a pair missing 168h'); assert(rep2.secondary[1] < 0, 'the secondary reads expected-fill outcomes');
  // review round 2: the reference window excludes hour(t) — 84 mids before t (42 at 1000, 42 at 1100) give 1050;
  // the bucket at t (mid 2000) must not count.
  const th = dayStartTs(D) + 13 * H, refSer = [];
  for (let i = 84; i >= 1; i--) refSer.push({ ts: th - i * H, avgLowPrice: i % 2 ? 990 : 1090, avgHighPrice: i % 2 ? 1010 : 1110 });
  refSer.push({ ts: th, avgLowPrice: 1990, avgHighPrice: 2010 });
  near(refMaker(refSer)(th), 1050, 'the reference excludes the bucket at t');
  const ceLast = ce.pairs.filter(p => p.day === Math.max(...ce.pairs.map(q => q.day)));
  assert(ceLast.length && ceLast.every(p => p.out[72] === null), 'outcomes whose window passes the archive are censored');
  assert(ce.pairs.filter(p => p.day === ERA_DAY).every(p => p.era === 'post') && ce.pairs.some(p => p.day === ERA_DAY), 'the boundary day is post');
  const trend = Array.from({ length: 40 }, (_, i) => ({ id: i % 5, step: i, v: i < 20 ? 0 : 0.1 }));
  const st = summary(trend, r => r.v, 72), bt = movingBlockCI(trend, r => r.v, 2);
  assert(JSON.stringify(st.ci) === JSON.stringify(bt), 'the block interval decides when it is the wider');
  assert(primaryVerdict({ eras: { pre: good, post: good }, signs: [1, 0, 1, 1], secondary: [1, 1] }).key === 'null', 'a sign check at zero is not the same sign');
  assert(primaryVerdict({ eras: { pre: good, post: good }, signs: [1, 1, 1, 1], secondary: [0.01, 0] }).fragile, 'a secondary at zero is fill-fragile');
  assert(gateVerdict({ pre: g(-0.02, -0.01), post: g(0.01, 0.02) }, sh).key === 'stays', 'one era below, one above → stays');
  const bigItem = collectItem(9, mk(ERA_DAY - 170, ERA_DAY + 40, (d, h) => ({ avgLowPrice: (h === 3 ? 980 : 990) * 2000, avgHighPrice: (h === 20 ? 1100 : 1030) * 2000, lowPriceVolume: 2, highPriceVolume: 2 })), dayStartTs(ERA_DAY + 40));
  assert(bigItem.pairs.length > 0 && bigItem.pairs.every(p => p.cell === 'big'), 'a thin ≥ 1m item lands in the big-ticket cell');
  // review round 3: the scoring horizon, the extra refusals, the re-run branch at the cap, the veto boundary.
  near(scoringNow(POWERED_TS + 40 * DAY), POWERED_TS + H, 'a later archive is scored as of POWERED_FROM'); near(scoringNow(POWERED_TS - 10 * H), POWERED_TS - 9 * H, 'before it, as of the archive end');
  assert(extraRefusal('placeholder', '.MARKET-ARCHIVE.sqlite') && !extraRefusal('placeholder', 'syn.sqlite'), 'a placeholder refuses any file named like the archive');
  assert(extraRefusal('matches', 'x', { productionShare: null, modelSha: 'a' }) && extraRefusal('matches', 'x', { productionShare: 0.3, modelSha: null }) && !extraRefusal('matches', 'x', { productionShare: 0.3, modelSha: 'a' }), 'unfilled frozen constants refuse');
  const capRows = [P2(1, 0, 'pre', false, true, { 24: 0.01, 72: 0.01, 168: 0.01 }, {}), P2(2, 1, 'post', false, true, { 24: 0.01, 72: 0.01, 168: 0.01 }, {})];
  const atCap = report(capRows, {}, { nowSec: scoringNow(POWERED_TS + 5 * DAY), model: null });
  assert(atCap.verdict.key === 'null' && !atCap.suppressed, 'at the cap an underpowered post era is a null, shown');
  const vrow = rescue => primaryVerdict({ eras: { pre: good, post: era(ci(0.01, 0.02), ci(0.01, 0.02), rescue) }, signs: [1, 1, 1, 1], secondary: [1, 1] });
  assert(vrow(ci(0, 0.02)).veto && vrow(ci(-0.03, -0.01)).veto && !vrow(ci(0.001, 0.02)).veto, 'veto-carried unless the rescue interval is wholly above zero');
  const fullSer = mkE(() => ({})), capNow = dayStartTs(ERA_DAY + 20);
  const cut = fullSer.filter(x => x.ts <= lastSeen(capNow));
  assert(JSON.stringify(run([{ id: 1, series: fullSer }], capNow).report) === JSON.stringify(run([{ id: 1, series: cut }], capNow).report), 'nothing past the scoring horizon reaches the report');
  assert(collectItem(9, mkE(() => ({})), dayStartTs(ERA_DAY + 40)).pairs.some(p => p.ask === breakEven(p.bid)) || breakEven(990) <= 1030, 'an ask at break-even is admitted (ask ≥ BE)');
  // production share counts churn rows too.
  assert(productionShare([{ ...base, mode: 'churn' }], () => S).all === 1, 'churn rows count');
  // DEPS = the static import closure.
  const closure = new Set(), visit = rel => {
    if (closure.has(rel)) return;
    closure.add(rel);
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    for (const m of src.matchAll(/^import\s[^;]*?from\s+'(\.[^']+)'/gm)) visit(path.posix.normalize(path.posix.join(path.posix.dirname(rel), m[1])));
  };
  visit('pipeline/commands/join-exit-placement.mjs');
  closure.delete('pipeline/commands/join-exit-placement.mjs');
  const want = [...closure].sort().join(), have = [...DEPS].sort().join();
  assert(want === have, `DEPS must equal the import closure:\n  closure ${want}\n  DEPS    ${have}`);
  assert(frozenAt(' * FROZEN-AT: <to be filled>') === null, 'placeholder parse');
  console.log('join-exit-placement selftest: PASS');
}

if (process.argv[1] && path.resolve(process.argv[1]) === SELF) main().catch(e => { console.error(e); process.exitCode = 1; });
