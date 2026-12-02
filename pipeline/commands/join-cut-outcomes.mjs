#!/usr/bin/env node
// @does Registered BT6 test: hold vs cut when a fresh big-ticket fill draws a Gate-2 CUT
/* join-cut-outcomes.mjs — BT6 (plans/PLAN-BIG-TICKET.md), read-only over the 1h + 5m archive, on EPL2's grid.
 * FROZEN-AT: <to be filled>. A real-archive run refuses until this holds a sha and this file and DEPS match it; run it
 *   from a worktree at that commit, --power first (PLAN-ENTRY-PLACEMENT build rules).
 * PRE-REGISTERED RULE (BT6; decides whether BT9 reopens, ruling 1):
 *   Cell 1. Origins: EPL2's grid (01/07/13/19 fixed UTC−8, 72h steps anchored at `2026-09-30`). Universe at the origin:
 *     trailing 14-day median hourly mid ≥ 10m. Bid = EPL2's band proxy (the trailing 2h low), resting 24h, filled by
 *     placement.mjs (avgLow < bid, volume ≥ 1). Event: production momVerdict reads a Gate-2 CUT within 1h of the fill.
 *     Fills with the bid at or under the 45-day base floor leave the primary, the pass bar and --power (own descriptive
 *     stratum). Arms from the CUT: (a) sell at the instabuy; (b) hold to the base-floor tripwire, resting an ask at the
 *     every-day rung; a breach (instabuy at or under the floor, as production; the τ read's breaches at τ, sold as (a))
 *     exits at the next instabuy; unexited, marked to market at the horizon (after tax); (c) as (b), but cut at the
 *     instabuy if the Gate-2 CUT still reads PERSIST minutes later; (d) as (b), but cut if any CUT reads at FRESH_HOURS
 *     (Gate D included, as production). Inputs trail the origin. A, c and d sell via execAt (INTERPRETATIONS).
 *   Outcome: after-tax net per unit over the bid. Arm b's ask leg is weighted by the EPL2d fill model (expectedfill.mjs,
 *     sha MODEL_SHA256); touch-as-fill is a labelled sensitivity that decides nothing.
 *   Pass: any of (b), (c), (d) − (a) clearing every condition (three tries; the passing arm is named and only it reopens
 *     BT9): 72h interval lower bound above zero in the pre AND post-09-30 eras, the wider of date- and item-cluster, the
 *     24h and 48h points above zero in both eras, and that arm's touch-as-fill 72h point above zero in both eras. NULL:
 *     every contrast's 72h interval inside ±MDE spanning zero in both eras → BT9 closed, one BACKLOG line. Neither → no null.
 *   Power (--power, arm-blind): MDE = z × the wider of the step- and item-cluster SEs of the per-fill 72h MTM net.
 *     A post-era MDE over MDE_BAR prints UNDERPOWERED with a projected re-run date; BT9 stays closed without a null and
 *     no post-era arm number is printed or saved. The pre era cannot grow: its MDE is reported, and a null needs it
 *     under the bar too.
 *   Cell 2 (descriptive): Ben's lots ≥ 10m per unit; the own-fill stratum (ledger rows with ownFill:true, or quickBuy =
 *     the lot's fill price within FRESH_HOURS) prints the `own-fill-not-break` numbers.
 *   Cell 3 (decides `cut-trigger-level` only): origins whose instabuy is under the production cut-trigger against the
 *     nearest unbreached origin of the same item and hour; forward 24/48/72h instabuy return; 72h interval (wider of
 *     date/item cluster) wholly below zero decides, eras pooled; 24h/48h print as context; no interval → INSUFFICIENT.
 *   Stratum (decides `bigticket-base-token` only): top minus bottom tercile of 45-day base position at the bid, arm b
 *     at 72h, interval (wider of date/item cluster) excluding zero.
 * BLIND SPOT: the 5m archive holds averaged prints, so "the lot's own fill is the breaking print" cannot be seen in cell
 *   1. The proxy stratum (breaking 5m bucket low-side volume ≤ the bid quantity) is descriptive; a cell-1 null does not
 *   close BT18. Cell 2 scores the real thing.
 * HONESTY: the hourly fill rule finds fills late and deep (a 5m print under the bid in an hour whose average holds is
 *   skipped). The fill model only adds reach beyond the hourly average, so expected fill falls below touch for arm b only
 *   rarely (when the exit price beats the ask). Adjacent 72h steps overlap: an origin's fill (≤ 24h) plus its 72h
 *   outcome window can share up to ~25h with the next step's; the step-cluster intervals and MDE absorb it.
 * PRIOR LOOKS: break-size-study.mjs (registered, null: 2h-break loss does not rise with size, every break, 4h). This
 *   test adds the fresh-fill condition, units ≥ 10m, a policy comparison after tax and 24–72h horizons.
 * POST-HOC rule: anything added after FROZEN-AT is labelled POST-HOC in its output line and decides nothing. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as archive from '../lib/market/archive.mjs';
import { aggregate1hTo6h } from '../lib/market/archive-series.mjs';
import { restingFill, roundTripNet, lastSeen, median } from '../lib/market/placement.mjs';
import { fillCurve, loadFillModel } from '../lib/market/expectedfill.mjs';
import { pairedClusterCI } from '../lib/signal/cluster-ci.mjs';
import { frozenAt, frozenCheck, refuseRun } from '../lib/signal/frozen.mjs';
import { structuralSupport, cutTrigger } from '../lib/signal/levels.mjs';
import { buyFillTimes } from '../lib/reconstruct/positions.mjs';
import { dailyTable, levelsAt, dayIdx, dayStartTs, dayKey, ERA_DAY, CFG as EPL2 } from './join-entry-placement.mjs';
import { computeQuote, momVerdict, breakEven, FRESH_HOURS, BIG_TICKET_GP } from '../../js/quotecore.js';
import { parseArgs } from '../lib/render/cli.mjs';

/* INTERPRETATIONS (plan-silent details, fixed before the first run):
 *   clock: TZ America/Los_Angeles as EPL2b; grid, eras and days are fixed UTC−8. An origin's era is its day's.
 *   universe mid: per hour (avgHigh + avgLow)/2, else the side that printed; ≥ 24 hours in [hour(t) − 14d, hour(t)).
 *   no falling-regime exclusion (the plan names none); quantity = 1 unit, lot value = bid (the plan names none).
 *   fill instant: the end of the first 5m bucket inside the 1h fill bucket with avgLow < bid and volume ≥ 1; none → the
 *     origin is dropped (no5m). CUT reads every 5m from that instant to one hour after it.
 *   the production read at τ: latest = the newest 5m avgLow and avgHigh before τ (≤ 6h old, stamped at bucket start);
 *     band = the 30h of 5m slots before the newest bucket, missing slots as empty points (the live series shape);
 *     6h = aggregate1hTo6h of the 90 days of completed hours; vol24 = the 24 completed hours. lotCtx = { buyTs: fill }.
 *     The raw momVerdict: BT18's equality rule never fires on averaged prints.
 *   base: min daily low / max daily high over the 45 days before the origin day (BT3's lookback); position =
 *     (bid − floor)/(ceiling − floor). Ask = max(every-day rung, breakEven(bid)), every-day = the min of the 14 prior
 *     daily highs EPL2's levelsAt reads (the skill's "every-day rung that clears BE").
 *   arms on 1h buckets after τ up to τ + H (placement's window): a breach is avgHigh ≤ floor (null skipped); its exit
 *     is the next avgHigh after it, even past the window; the ask needs avgHigh > ask, volume ≥ 1, in a bucket before the breach. A
 *     re-read cut (c, d) at r ends the path at r: only buckets ending by r can fill or breach first. Mark to market =
 *     the last avgHigh in the window, whose bucket can run ≤ 1h past the horizon (every arm alike). Any missing exit
 *     price, or a window past the archive, censors that horizon. Every arm sells at the avgHigh convention, so the
 *     residual spread bias likely favours (a). Arm (d) ≈ "cut about an hour later": Gate D fires once the fresh window
 *     lapses whenever the band sits under break-even, as it usually does on a deep fill.
 *   execution (a, c, d): a 5m bucket stamped in [t, t + EXEC_WAIT_MIN) with an avgHigh, else the first seen 1h avgHigh
 *     stamped at or after t; none → arm a drops the event (noExec), a re-read cut censors that horizon. below-base = a
 *     bid at or under the base floor; the base stratum uses in-base fills only. 24h/48h sign points: all-three-horizon rows.
 *   PERSIST = 30 minutes. Clusters: the origin's date; the item; a deciding interval needs MIN_CLUSTERS of each, else
 *     INSUFFICIENT. Tercile cuts: the event positions' 1/3 and 2/3 order
 *     statistics. While the post era is underpowered the strata use pre-era events only.
 *   cell 3: price = the newest readable 1h avgHigh within 2h; support = structuralSupport of the up-to-5 latest daily
 *     lows among the 14 prior days; return = the last avgHigh in (t, t + h] over price; control = same item and hour,
 *     unbreached, covered at every horizon, nearest grid day within 5 steps (tie → earlier).
 *   cell 2: a lot's fill = its first buy fill (fills.json) at or after buyTs and before sellTs, else buyTs; one ledger
 *     row per lot (the first); "next print lower" = the first 5m avgLow after the row's bucket is under its quickBuy;
 *     hold = mark to market at 24/48/72h. A --db run skips cell 2 unless --own-dir names its inputs. */
const H = 3600, DAY = 86400, FIVE = 300;
export const CFG = Object.freeze({
  hours: EPL2.decisionHours, gridDays: EPL2.gridDays, minPrice: 10_000_000, uniDays: 14, uniMinPts: 24, fillH: 24,
  cutWindowMin: 60, persistMin: 30, horizons: [24, 48, 72], primaryH: 72, baseDays: 45, m5Hours: 30, latestMaxAgeH: 6,
  sixHourDays: 90, qty: 1, z: 2.8, iters: 4000, matchSteps: 5, cell3MaxAgeH: 2, levelDays: EPL2.levelDays,
});
export const MDE_BAR = 0.01;   // placeholder (ruling 9), against the 2% tax
export const SEED = 20261201;
export const MODEL_SHA256 = '3f8993f02fbe84d482a218f4d9578e970f82256d1124dec15b381cf43e5b333f';   // EPL2d's saved model
export const MIN_CLUSTERS = 10;
export const EXEC_WAIT_MIN = 60;
export const INSUFFICIENT = 'INSUFFICIENT DATA — no claim';
const ARMS = ['b', 'c', 'd'];
const eraOf = d => (d < ERA_DAY ? 'pre' : 'post');
const stepOf = d => Math.round((d - ERA_DAY) / CFG.gridDays);
const mod = (a, n) => ((a % n) + n) % n;
const mean = xs => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const lowerTs = (s, ts) => { let lo = 0, hi = s.length; while (lo < hi) { const m = (lo + hi) >> 1; if (s[m].ts < ts) lo = m + 1; else hi = m; } return lo; };
const afterTs = (s, ts) => { let lo = 0, hi = s.length; while (lo < hi) { const m = (lo + hi) >> 1; if (s[m].ts <= ts) lo = m + 1; else hi = m; } return lo; };
const midOf = b => (b.avgHighPrice != null && b.avgLowPrice != null ? (b.avgHighPrice + b.avgLowPrice) / 2 : b.avgHighPrice ?? b.avgLowPrice ?? null);
export const net = (bid, px) => roundTripNet('buy', bid, px).netFrac;

/* ---- trailing reads at the origin ---- */
export function uniPrice(h1, t) {
  const h0 = Math.floor(t / H) * H, xs = [];
  for (let i = lowerTs(h1, h0 - CFG.uniDays * DAY); i < h1.length && h1[i].ts < h0; i++) { const m = midOf(h1[i]); if (m != null) xs.push(m); }
  return xs.length >= CFG.uniMinPts ? median(xs) : null;
}
export function baseAt(days, d) {
  let floor = null, ceiling = null;
  for (let k = d - CFG.baseDays; k < d; k++) {
    const e = days.get(k);
    if (e?.low != null && (floor == null || e.low < floor)) floor = e.low;
    if (e?.hi != null && (ceiling == null || e.hi > ceiling)) ceiling = e.hi;
  }
  return floor == null || ceiling == null ? null : { floor, ceiling };
}
export const basePos = (bid, b) => (b && b.ceiling > b.floor ? (bid - b.floor) / (b.ceiling - b.floor) : null);
export const askOf = (his, bid) => Math.max(Math.min(...his), breakEven(bid));

/* ---- the production read at τ ---- */
function dense5m(m5, from, to) {
  const out = [];
  for (let s = from, i = lowerTs(m5, from); s < to; s += FIVE) {
    while (i < m5.length && m5[i].ts < s) i++;
    const r = i < m5.length && m5[i].ts === s ? m5[i] : null;
    out.push({ timestamp: s, avgHighPrice: r?.avgHighPrice ?? null, avgLowPrice: r?.avgLowPrice ?? null, highPriceVolume: r?.highPriceVolume ?? 0, lowPriceVolume: r?.lowPriceVolume ?? 0 });
  }
  return out;
}
export function quoteAt(h1, m5, tau) {
  let lo = null, hi = null, newest = null;
  for (let k = lowerTs(m5, tau) - 1; k >= 0 && m5[k].ts >= tau - CFG.latestMaxAgeH * H; k--) {
    const r = m5[k];
    if (newest == null && (r.avgLowPrice != null || r.avgHighPrice != null)) newest = r.ts;
    if (lo == null && r.avgLowPrice != null) lo = r;
    if (hi == null && r.avgHighPrice != null) hi = r;
    if (lo && hi) break;
  }
  if (!lo || !hi) return null;
  const ts5m = dense5m(m5, newest - CFG.m5Hours * H, newest), h0 = Math.floor(tau / H) * H;
  const done = h1.slice(lowerTs(h1, tau - CFG.sixHourDays * DAY), lowerTs(h1, h0));
  const ts6h = aggregate1hTo6h(done.map(x => ({ timestamp: x.ts, avgHighPrice: x.avgHighPrice, avgLowPrice: x.avgLowPrice, highPriceVolume: x.highPriceVolume, lowPriceVolume: x.lowPriceVolume })));
  const d24 = done.filter(x => x.ts >= h0 - 24 * H), vol24 = { highPriceVolume: d24.reduce((s, x) => s + (x.highPriceVolume || 0), 0), lowPriceVolume: d24.reduce((s, x) => s + (x.lowPriceVolume || 0), 0) };
  const latest = { low: lo.avgLowPrice, lowTime: lo.ts, high: hi.avgHighPrice, highTime: hi.ts };
  return { row: computeQuote({ latest, ts5m, ts6h, vol24, guide: null, limit: null, held: true, now: tau * 1000 }), ts5m, breakVol: lo.lowPriceVolume ?? null };
}
export function verdictAt(h1, m5, bid, fillAt, tau, anyGate = false) {
  const q = quoteAt(h1, m5, tau);
  if (!q) return null;
  const mv = momVerdict(q.row, breakEven(bid), bid * CFG.qty, q.ts5m, tau * 1000, { buyTs: fillAt, askFilling: false });
  return { cut: !!mv && mv.action === 'CUT' && (anyGate || mv.gate === 2), px: q.row.quickSell, breakVol: q.breakVol };
}
export function fillInstant(m5, fillTs, bid) {
  for (let i = lowerTs(m5, fillTs); i < m5.length && m5[i].ts < fillTs + H; i++) if (m5[i].avgLowPrice != null && m5[i].avgLowPrice < bid && (m5[i].lowPriceVolume ?? 0) >= 1) return m5[i].ts + FIVE;
  return null;
}
export function findCut(h1, m5, bid, fillAt) {
  let reads = 0;
  for (let tau = Math.ceil(fillAt / FIVE) * FIVE; tau <= fillAt + CFG.cutWindowMin * 60; tau += FIVE) {
    const v = verdictAt(h1, m5, bid, fillAt, tau);
    if (!v) continue;
    reads++;
    if (v.cut) return { tau, px: v.px, breakVol: v.breakVol, reads };
  }
  return { tau: null, reads };
}
/* A market sell decided at t fills at the first 5m avgHigh stamped at or after t within EXEC_WAIT_MIN, else the next seen
 * 1h avgHigh (the tripwire's rule); null → censored. */
export function execAt(h1, m5, t, nowSec) {
  for (let i = lowerTs(m5, t); i < m5.length && m5[i].ts < t + EXEC_WAIT_MIN * 60; i++) if (m5[i].avgHighPrice != null) return m5[i].avgHighPrice;
  for (let i = lowerTs(h1, t); i < h1.length && h1[i].ts <= lastSeen(nowSec); i++) if (h1[i].avgHighPrice != null) return h1[i].avgHighPrice;
  return null;
}
const reread = (h1, m5, bid, fillAt, r, nowSec, anyGate = false) => { const v = verdictAt(h1, m5, bid, fillAt, r, anyGate); return v && v.cut ? { at: r, px: execAt(h1, m5, r, nowSec) } : null; };

/* ---- arm outcomes on 1h buckets after τ ---- */
function lastHigh(s, i0, i1) { for (let i = i1 - 1; i >= i0; i--) if (s[i].avgHighPrice != null) return s[i].avgHighPrice; return null; }
export function mtmNet(s, tau, h, bid, nowSec) {
  const end = tau + h * H;
  if (end > lastSeen(nowSec)) return null;
  const px = lastHigh(s, afterTs(s, tau), afterTs(s, end));
  return px == null ? null : net(bid, px);
}
/* → { touch, exp, how } | null (censored). cut = { at, px } ends the path at a re-read; tripPx = sold at a breach at τ. */
export function holdOutcome(s, tau, { bid, ask, floor, h, cut = null, nowSec, model = null, tripPx = null }) {
  const end = tau + h * H;
  if (end > lastSeen(nowSec)) return null;
  if (tripPx != null) return { touch: net(bid, tripPx), exp: model ? net(bid, tripPx) : null, how: 'tripwire' };
  const i0 = afterTs(s, tau), iEnd = afterTs(s, end);
  let iStop = iEnd;
  if (cut) { iStop = i0; while (iStop < iEnd && s[iStop].ts + H <= cut.at) iStop++; }
  let iB = -1;
  for (let i = i0; i < iStop; i++) if (s[i].avgHighPrice != null && s[i].avgHighPrice <= floor) { iB = i; break; }
  let px, how;
  if (iB >= 0) { px = null; for (let i = iB + 1; i < s.length && s[i].ts <= lastSeen(nowSec); i++) if (s[i].avgHighPrice != null) { px = s[i].avgHighPrice; break; } how = 'tripwire'; }
  else if (cut) { px = cut.px; how = 'cut'; }
  else { px = lastHigh(s, i0, iEnd); how = 'mtm'; }
  if (px == null) return null;
  const askEnd = iB >= 0 ? iB : iStop, nAsk = net(bid, ask), nOut = net(bid, px);
  let touch = nOut, tHow = how;
  for (let i = i0; i < askEnd; i++) if (s[i].avgHighPrice != null && (s[i].highPriceVolume ?? 0) >= 1 && s[i].avgHighPrice > ask) { touch = nAsk; tHow = 'ask'; break; }
  let exp = null;
  if (model) {
    const wEnd = askEnd < iEnd ? s[askEnd].ts - 1 : end, c = fillCurve(model, s, tau, ask, { side: 'sell', windowH: (wEnd - tau) / H, nowSec });
    exp = c.curve.reduce((a, x) => a + x.p * nAsk, 0) + c.pNone * nOut;
  }
  return { touch, exp, how: tHow };
}

/* ---- cell 1: one item → events ---- */
export function collectItem(id, h1, m5, nowSec, { model = null, arms = true } = {}) {
  const days = dailyTable(h1), events = [];
  const counts = { origins: 0, outside: 0, unreadable: 0, noBase: 0, pending: 0, nofill: 0, no5m: 0, noRead: 0, noCut: 0, noCutSubBigLot: 0, noExec: 0 };
  if (!h1.length) return { events, counts };
  const first = dayIdx(h1[0].ts) + CFG.baseDays + 1, last = dayIdx(lastSeen(nowSec));
  for (let d = first + mod(ERA_DAY - first, CFG.gridDays); d <= last; d += CFG.gridDays) for (const hour of CFG.hours) {
    counts.origins++;
    const t = dayStartTs(d) + hour * H, px = uniPrice(h1, t);
    if (px == null || px < CFG.minPrice) { counts.outside++; continue; }
    const lv = levelsAt(h1, days, d, hour);
    if (!lv) { counts.unreadable++; continue; }
    const base = baseAt(days, d);
    if (!base) { counts.noBase++; continue; }
    const bid = lv.control, f = restingFill(h1, t, bid, { side: 'buy', windowH: CFG.fillH, strict: true, minVol: 1, nowSec });
    if (f.status === 'pending') { counts.pending++; continue; }
    if (f.status !== 'filled') { counts.nofill++; continue; }
    const fillAt = fillInstant(m5, f.ts, bid);
    if (fillAt == null) { counts.no5m++; continue; }
    const c = findCut(h1, m5, bid, fillAt);
    if (!c.reads) { counts.noRead++; continue; }
    if (c.tau == null) { counts.noCut++; if (bid * CFG.qty < BIG_TICKET_GP) counts.noCutSubBigLot++; continue; }
    const aPx = execAt(h1, m5, c.tau, nowSec);
    if (aPx == null) { counts.noExec++; continue; }
    const ev = { id, day: d, step: stepOf(d), hour, era: eraOf(d), bid, fillAt, tau: c.tau, readPx: c.px, aPx, a: net(bid, aPx), breakVol: c.breakVol,
      proxy: c.breakVol != null && c.breakVol <= CFG.qty, pos: basePos(bid, base), belowBase: bid <= base.floor, tripTau: c.px != null && c.px <= base.floor, mtm: {}, b: {}, c: {}, d: {} };
    for (const h of CFG.horizons) ev.mtm[h] = mtmNet(h1, c.tau, h, bid, nowSec);
    if (arms) {
      const ask = askOf(lv.his, bid), rc = reread(h1, m5, bid, fillAt, c.tau + CFG.persistMin * 60, nowSec), rd = reread(h1, m5, bid, fillAt, fillAt + FRESH_HOURS * H, nowSec, true);
      ev.ask = ask;
      for (const h of CFG.horizons) {
        const o = { bid, ask, floor: base.floor, h, nowSec, model, tripPx: ev.tripTau ? aPx : null };
        ev.b[h] = holdOutcome(h1, c.tau, o);
        ev.c[h] = holdOutcome(h1, c.tau, { ...o, cut: rc });
        ev.d[h] = holdOutcome(h1, c.tau, { ...o, cut: rd });
      }
    }
    events.push(ev);
  }
  return { events, counts };
}

/* ---- statistics ---- */
export const wider = (a, b) => (!a || !b ? null : a.hi - a.lo >= b.hi - b.lo ? a : b);
const ciBy = (rows, val, key) => { if (new Set(rows.map(key)).size < MIN_CLUSTERS) return null; const c = pairedClusterCI(rows.map(r => ({ rec: { itemId: key(r) }, per: { A: { edgeFrac: val(r) }, Z: { edgeFrac: 0 } } })), 'A', 'Z', { iters: CFG.iters, seed: SEED }); return c && { lo: c.lo, hi: c.hi }; };
export function summary(rows, val) {
  return { n: rows.length, items: new Set(rows.map(r => r.id)).size, point: mean(rows.map(val)), ci: wider(ciBy(rows, val, r => dayKey(r.day)), ciBy(rows, val, r => r.id)) };
}
/* Unpaired difference of group means, cluster bootstrap. */
function diffCI(rows, inA, inB, val, key) {
  const g = new Map();
  for (const r of rows) { const k = key(r), e = g.get(k) || g.set(k, { sa: 0, na: 0, sb: 0, nb: 0 }).get(k); if (inA(r)) { e.sa += val(r); e.na++; } if (inB(r)) { e.sb += val(r); e.nb++; } }
  const cl = [...g.values()];
  if (cl.length < MIN_CLUSTERS) return null;
  let x = SEED >>> 0;
  const rnd = () => { x = (x * 1664525 + 1013904223) >>> 0; return x / 4294967296; }, out = [];
  for (let i = 0; i < CFG.iters; i++) {
    let sa = 0, na = 0, sb = 0, nb = 0;
    for (let k = 0; k < cl.length; k++) { const e = cl[Math.floor(rnd() * cl.length)]; sa += e.sa; na += e.na; sb += e.sb; nb += e.nb; }
    if (na && nb) out.push(sa / na - sb / nb);
  }
  if (out.length < CFG.iters / 4) return null;
  out.sort((a, b) => a - b);
  return { lo: out[Math.floor(out.length * 0.025)], hi: out[Math.floor(out.length * 0.975)] };
}
/* Cluster-robust SE of the mean, clusters by key; null under two clusters. */
function clusterSE(rows, xs, key) {
  const g = new Map();
  rows.forEach((r, i) => { const k = key(r), e = g.get(k) || g.set(k, { s: 0, n: 0 }).get(k); e.s += xs[i]; e.n++; });
  const B = g.size, N = rows.length;
  if (B < 2) return { B, se: null };
  const m = mean(xs), ss = [...g.values()].reduce((a, e) => a + (e.s - e.n * m) ** 2, 0);
  return { B, se: Math.sqrt(ss * B / (B - 1)) / N };
}
/* MDE = z × the wider of the 72h-step and item cluster SEs (the pass interval's wider-of rule). */
export function mde(rows, val) {
  const xs = rows.map(val), st = clusterSE(rows, xs, r => r.step), it = clusterSE(rows, xs, r => r.id);
  return { n: rows.length, blocks: st.B, items: it.B, mde: st.se == null || it.se == null ? null : CFG.z * Math.max(st.se, it.se) };
}
export function powerOf(events, era) {
  const rows = events.filter(r => r.era === era && !r.belowBase && r.mtm[CFG.primaryH] != null), p = mde(rows, r => r.mtm[CFG.primaryH]);
  const items = new Set(rows.map(r => r.id)).size, dates = new Set(rows.map(r => r.day)).size;
  return { ...p, items, dates, below: events.filter(r => r.era === era && r.belowBase).length, tripTau: events.filter(r => r.era === era && !r.belowBase && r.tripTau).length, clustersOk: items >= MIN_CLUSTERS && dates >= MIN_CLUSTERS, underpowered: p.mde == null || p.mde > MDE_BAR };
}
/* The archive end at which the post era's MDE would reach the bar, scaling as 1/√blocks. */
export function rerunDate(p) {
  if (!p.mde || !p.blocks) return 'unknown (too few post-era blocks to project)';
  const need = Math.ceil(p.blocks * (p.mde / MDE_BAR) ** 2);
  return new Date((dayStartTs(ERA_DAY + need * CFG.gridDays) + (CFG.fillH + 1 + CFG.primaryH) * H) * 1000).toISOString().slice(0, 10);
}
const armVal = (X, h, mode) => r => r[X][h][mode] - r.a;
const has = (X, h, mode) => r => r[X][h] != null && r[X][h][mode] != null;
export function contrasts(events, mode) {
  const out = {};
  for (const X of ARMS) {
    out[X] = {};
    for (const era of ['pre', 'post']) {
      const rows = events.filter(r => r.era === era);
      const common = rows.filter(r => CFG.horizons.every(h => has(X, h, mode)(r)));
      out[X][era] = { s72: summary(rows.filter(has(X, CFG.primaryH, mode)), armVal(X, CFG.primaryH, mode)), signs: [24, 48].map(h => mean(common.map(armVal(X, h, mode)))) };
    }
  }
  return out;
}
const ARM_NAME = { b: '(b) hold to tripwire', c: '(c) persistence', d: '(d) FRESH softening' };
export function cell1Verdict({ power, con, touch }) {
  if (power.post.underpowered) return { key: 'underpowered', text: `UNDERPOWERED — post-era MDE ${pct(power.post.mde)} over the ${pct(MDE_BAR)} bar: no post-era arm number shown; BT9 stays closed without a null; re-run at an archive end ≥ ${rerunDate(power.post)}` };
  if (ARMS.some(X => ['pre', 'post'].some(e => !con[X][e].s72.ci))) return { key: 'insufficient', text: INSUFFICIENT };
  const passed = ARMS.filter(X => ['pre', 'post'].every(e => con[X][e].s72.ci.lo > 0 && con[X][e].signs.every(s => s != null && s > 0) && touch?.[X]?.[e]?.s72?.point > 0));
  if (passed.length) return { key: 'pass', arms: passed, text: `PASS — ${passed.map(X => ARM_NAME[X]).join(', ')} beat(s) cutting at the instabuy in both eras: BT9 reopens for that arm ((c) → BT9a, (b)/(d) → BT9b)` };
  const inside = !power.pre.underpowered && ARMS.every(X => ['pre', 'post'].every(e => { const c = con[X][e].s72.ci, m = power[e].mde; return c.lo >= -m && c.hi <= m && c.lo <= 0 && c.hi >= 0; }));
  if (inside) return { key: 'null', text: 'NULL — every contrast sits inside ±MDE in both eras: BT9 closed; one BACKLOG line' };
  return { key: 'inconclusive', text: 'INCONCLUSIVE — no arm passes and no null: BT9 stays closed (ruling 1); no BACKLOG null line' };
}
export function baseStratum(events, mode = 'exp') {
  const h = CFG.primaryH, rows = events.filter(r => r.pos != null && r.b[h] != null && r.b[h][mode] != null);
  if (rows.length < 6) return { n: rows.length, ci: null, key: 'insufficient' };
  const s = rows.map(r => r.pos).sort((a, b) => a - b), q1 = s[Math.floor(s.length / 3)], q2 = s[Math.floor((2 * s.length) / 3)];
  const bot = r => r.pos < q1, top = r => r.pos >= q2, val = r => r.b[h][mode];
  const point = mean(rows.filter(top).map(val)) - mean(rows.filter(bot).map(val));
  const ci = wider(diffCI(rows, top, bot, val, r => dayKey(r.day)), diffCI(rows, top, bot, val, r => r.id));
  return { n: rows.length, top: rows.filter(top).length, bottom: rows.filter(bot).length, cuts: [q1, q2], point, ci, key: !ci ? 'insufficient' : ci.lo > 0 || ci.hi < 0 ? 'pass' : 'null' };
}

/* ---- cell 3: the cut-trigger level ---- */
export function collectCell3(id, h1, nowSec) {
  const days = dailyTable(h1), rows = [];
  if (!h1.length) return rows;
  const first = dayIdx(h1[0].ts) + CFG.uniDays + 1, last = dayIdx(lastSeen(nowSec));
  for (let d = first + mod(ERA_DAY - first, CFG.gridDays); d <= last; d += CFG.gridDays) for (const hour of CFG.hours) {
    const t = dayStartTs(d) + hour * H, u = uniPrice(h1, t);
    if (u == null || u < CFG.minPrice) continue;
    let price = null;
    for (let i = lowerTs(h1, Math.floor(t / H) * H) - 1; i >= 0 && h1[i].ts >= t - CFG.cell3MaxAgeH * H; i--) if (h1[i].avgHighPrice != null) { price = h1[i].avgHighPrice; break; }
    const lows = [];
    for (let k = d - CFG.levelDays; k < d; k++) if (days.get(k)?.low != null) lows.push(days.get(k).low);
    const trig = cutTrigger(structuralSupport(lows));
    if (price == null || trig == null) continue;
    const r = {};
    for (const h of CFG.horizons) { const e = t + h * H; const p = e > lastSeen(nowSec) ? null : lastHigh(h1, afterTs(h1, t), afterTs(h1, e)); r[h] = p == null ? null : p / price - 1; }
    rows.push({ id, day: d, step: stepOf(d), hour, era: eraOf(d), breached: price < trig, price, trig, r });
  }
  return rows;
}
const covered = r => CFG.horizons.every(h => r.r[h] != null);
export function matchCell3(rows) {
  const out = [];
  for (const b of rows) {
    if (!b.breached || !covered(b)) continue;
    let best = null;
    for (const c of rows) {
      if (c.breached || c.id !== b.id || c.hour !== b.hour || !covered(c)) continue;
      const dd = Math.abs(c.day - b.day);
      if (dd > CFG.matchSteps * CFG.gridDays) continue;
      if (!best || dd < Math.abs(best.day - b.day) || (dd === Math.abs(best.day - b.day) && c.day < best.day)) best = c;
    }
    if (best) out.push({ id: b.id, day: b.day, step: b.step, era: b.era, diff: Object.fromEntries(CFG.horizons.map(h => [h, b.r[h] - best.r[h]])) });
  }
  return out;
}
export function cell3Verdict(pairs) {
  const s72 = summary(pairs, r => r.diff[72]), signs = [24, 48].map(h => mean(pairs.map(r => r.diff[h])));
  const key = !s72.ci ? 'insufficient' : s72.ci.hi < 0 ? 'pass' : 'null';
  return { s72, signs, key };
}

/* ---- cell 2: Ben's own lots ---- */
export function ownCell({ positions, fillEvents, ledger, seriesOf, nowSec }) {
  const ft = buyFillTimes(fillEvents || []), big = l => l && l.buyEach >= CFG.minPrice && l.buyTs != null;
  const lots = [...(positions?.closed || []).filter(big).map(l => ({ ...l, closed: true })), ...(positions?.open || []).filter(l => big(l) && l.qty > 0)];
  const out = { lots: lots.length, closed: 0, with5m: 0, cuts: 0, post: 0, realizedCut: [], armACut: [], realizedNoCut: [] };
  const fillOf = l => (ft.byItem.get(l.itemId) || []).find(t => t >= l.buyTs && (l.sellTs == null || t <= l.sellTs)) ?? l.buyTs;
  const rows = (ledger || []).filter(r => (r.script === 'watch' || r.script === 'quote') && r.quickBuy != null).sort((a, b) => a.ts - b.ts);
  const own = { fired: 0, joined: 0, nextLower: 0, nextKnown: 0, cutVerdict: 0, diff: Object.fromEntries(CFG.horizons.map(h => [h, []])) };
  for (const l of lots) {
    const fillTs = fillOf(l), { h1, m5 } = seriesOf(l.itemId);
    if (l.closed) out.closed++;
    if (fillTs >= dayStartTs(ERA_DAY)) out.post++;
    const c = findCut(h1, m5, l.buyEach, fillTs);
    if (c.reads) out.with5m++;
    const realized = l.closed && l.qty ? l.realised / (l.qty * l.buyEach) : null;
    const ex = c.tau != null ? execAt(h1, m5, c.tau, nowSec) : null;
    if (c.tau != null) { out.cuts++; if (ex != null) out.armACut.push(net(l.buyEach, ex)); if (realized != null) out.realizedCut.push(realized); }
    else if (c.reads && realized != null) out.realizedNoCut.push(realized);
    const r = rows.find(x => x.itemId === l.itemId && x.ts >= fillTs && x.ts < fillTs + FRESH_HOURS * H && (x.ownFill === true || x.quickBuy === l.buyEach));
    if (!r) continue;
    if (r.ownFill === true) own.fired++; else own.joined++;
    if (/CUT/.test(String(r.verdict ?? ''))) own.cutVerdict++;
    const nx = m5.slice(afterTs(m5, Math.floor(r.ts / FIVE) * FIVE)).find(b => b.avgLowPrice != null);
    if (nx) { own.nextKnown++; if (nx.avgLowPrice < r.quickBuy) own.nextLower++; }
    if (r.quickSell != null) for (const h of CFG.horizons) { const m = mtmNet(h1, r.ts, h, l.buyEach, nowSec); if (m != null) own.diff[h].push({ id: l.itemId, day: dayIdx(r.ts), v: m - net(l.buyEach, r.quickSell) }); }
  }
  return { ...out, own };
}

/* ---- report ---- */
export function report(events, counts, { cell3 = [], own = null, model = true } = {}) {
  const power = { pre: powerOf(events, 'pre'), post: powerOf(events, 'post') }, suppressed = power.post.underpowered;
  const all = suppressed ? events.filter(r => r.era === 'pre') : events, vis = all.filter(r => !r.belowBase);
  const con = model ? contrasts(vis, 'exp') : null, touch = contrasts(vis, 'touch');
  const verdict = !model ? { key: 'insufficient', text: 'PRIMARY NOT RUN — the fill model is missing or its sha256 ≠ MODEL_SHA256' } : cell1Verdict({ power, con: suppressed ? { b: { pre: con.b.pre, post: { s72: {} } }, c: { pre: con.c.pre, post: { s72: {} } }, d: { pre: con.d.pre, post: { s72: {} } } } : con, touch });
  const strip = x => (suppressed && x ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, { pre: v.pre }])) : x);
  const proxy = model ? strip(contrasts(vis.filter(r => r.proxy), 'exp')) : null, below = model ? strip(contrasts(all.filter(r => r.belowBase), 'exp')) : null;
  const c3 = cell3Verdict(matchCell3(cell3));
  const c3era = Object.fromEntries(['pre', 'post'].map(e => [e, summary(matchCell3(cell3).filter(r => r.era === e), r => r.diff[72])]));
  return { power, suppressed, verdict, con: strip(con), touch: strip(touch), proxy, below, base: model ? baseStratum(vis, 'exp') : { n: 0, ci: null, key: 'insufficient' }, baseEras: suppressed ? 'pre' : 'pre+post',
    cell3: { ...c3, eras: c3era, breached: cell3.filter(r => r.breached).length, origins: cell3.length }, own, counts,
    events: { pre: events.filter(r => r.era === 'pre').length, post: events.filter(r => r.era === 'post').length, belowBase: events.filter(r => r.belowBase).length, tripAtTau: { pre: events.filter(r => r.era === 'pre' && !r.belowBase && r.tripTau).length, post: events.filter(r => r.era === 'post' && !r.belowBase && r.tripTau).length }, bExits72: Object.fromEntries((suppressed ? ['pre'] : ['pre', 'post']).map(e => [e, vis.filter(r => r.era === e).reduce((m, r) => { const k = r.b[CFG.primaryH]?.how ?? 'censored'; m[k] = (m[k] ?? 0) + 1; return m; }, {})])), proxy: events.filter(r => r.proxy).length } };
}
export function run(items, nowSec, { model = null, power = false } = {}) {
  const events = [], counts = {}, cell3 = [];
  for (const { id, h1, m5 } of items) {
    const c = collectItem(id, h1, m5, nowSec, { model, arms: !power });
    events.push(...c.events);
    for (const [k, v] of Object.entries(c.counts)) counts[k] = (counts[k] || 0) + v;
    if (!power) cell3.push(...collectCell3(id, h1, nowSec));
  }
  return { events, counts, cell3 };
}

/* ---- rendering ---- */
const pct = v => (v == null || Number.isNaN(v) ? '—' : `${v >= 0 ? '+' : ''}${(v * 100).toFixed(3)}%`);
const ciTxt = c => (!c ? 'no interval' : `[${pct(c.lo)}, ${pct(c.hi)}]`);
const sLine = (label, s) => `  ${label.padEnd(28)} ${pct(s.point).padStart(9)}  ${ciTxt(s.ci)}  n=${s.n} items=${s.items}`;
const powLine = (e, p) => `  ${e}: ${p.n} events in ${p.blocks} 72h blocks, ${p.items} items, ${p.dates} dates (min ${MIN_CLUSTERS}/${MIN_CLUSTERS}${p.clustersOk ? ' met' : ': INSUFFICIENT-BY-CONSTRUCTION'}), ${p.below ?? '—'} below-base excluded, ${p.tripTau ?? '—'} tripwire at τ, MDE ${pct(p.mde)} (bar ${pct(MDE_BAR)})${p.underpowered ? (e === 'post' ? ` UNDERPOWERED — re-run at ≥ ${rerunDate(p)}` : ' over the bar (final: the pre era cannot grow)') : ''}`;
export function renderPower(power, meta) {
  return [`BT6 power (arm-blind) — archive to ${meta.archiveEnd}, ${meta.items} items.`, frozenLine(meta), `Origins ${JSON.stringify(meta.counts)}`, powLine('pre', power.pre), powLine('post', power.post)].filter(Boolean).join('\n');
}
const frozenLine = meta => (meta.frozen ? `FROZEN-AT ${meta.frozen.sha ?? 'placeholder'}: ${meta.frozen.state}${meta.frozen.deps?.length ? `; dependencies DIFFER: ${meta.frozen.deps.join(', ')}` : ''}${meta.db ? ` (--db ${meta.db})` : ''}.` : null);
export function render(r, meta) {
  const fz = meta.frozen, ph = meta.postHoc || !fz || fz.state !== 'matches' || !fz.deps || fz.deps.length > 0, tag = ph ? ' (POST-HOC, decides nothing)' : '';
  const L = [`BT6 cut outcomes — archive to ${meta.archiveEnd}, ${meta.items} items; fill model: ${meta.modelNote}.`, frozenLine(meta), `Origins ${JSON.stringify(r.counts)}; events ${JSON.stringify(r.events)}`, '', 'POWER (arm-blind)', powLine('pre', r.power.pre), powLine('post', r.power.post), '', `CELL 1 (contrast − (a), 72h; 24h/48h points)`];
  const block = (title, con) => { if (!con) return; L.push(`  ${title}`); for (const X of ARMS) for (const [e, v] of Object.entries(con[X])) if (v.s72) L.push(sLine(`${X} − a ${e}`, v.s72) + `  signs ${v.signs.map(pct).join(', ')}`); };
  block('primary (expected fill)', r.con);
  L.push(`  touch sign agreement (72h points): ${ARMS.map(X => `${X} ${Object.entries(r.touch[X]).map(([e, v]) => `${e} ${pct(v.s72.point)}`).join(' ')}`).join('; ')}`, `  VERDICT${tag}: ${r.verdict.text}`);
  block('sensitivity (touch-as-fill; decides nothing)', r.touch);
  block('proxy stratum (breaking 5m low-side volume ≤ bid qty; descriptive)', r.proxy);
  block('below-base stratum (bid at or under the 45-day floor; out of the primary; descriptive)', r.below);
  const b = r.base;
  L.push('', `bigticket-base-token${tag}: ${b.key === 'pass' ? 'PASS — keep the token' : b.key === 'null' ? 'NULL — DELETE the verify-pick base token' : `${INSUFFICIENT} — DELETE at the decide-by`}; top − bottom tercile, arm b 72h ${pct(b.point)} ${ciTxt(b.ci)} n=${b.n} (top ${b.top ?? '—'}, bottom ${b.bottom ?? '—'}; ${r.baseEras})`);
  const c = r.cell3;
  L.push(`cut-trigger-level${tag}: ${c.key === 'pass' ? 'PASS — keep cutTrigger' : c.key === 'null' ? 'NULL — DELETE cutTrigger and the structural escalation, keep support as description' : INSUFFICIENT}; breached − matched 72h ${pct(c.s72.point)} ${ciTxt(c.s72.ci)} n=${c.s72.n} items=${c.s72.items}; 24h/48h (context) ${c.signs.map(pct).join(', ')}; ${c.breached} breached of ${c.origins} origins; eras (descriptive) pre ${pct(c.eras.pre.point)} n=${c.eras.pre.n}, post ${pct(c.eras.post.point)} n=${c.eras.post.n}`);
  const o = r.own;
  if (!o) L.push('', 'CELL 2: skipped (a --db run without --own-dir)');
  else {
    L.push('', `CELL 2 (descriptive) — ${o.lots} lots ≥ 10m per unit (${o.closed} closed, ${o.post} since 09-30), ${o.with5m} with a 5m read, ${o.cuts} drew a Gate-2 CUT within 1h`,
      `  CUT lots: realized ${pct(mean(o.realizedCut))} (n ${o.realizedCut.length}) vs cut-at-instabuy ${pct(mean(o.armACut))} (n ${o.armACut.length}); no-CUT lots realized ${pct(mean(o.realizedNoCut))} (n ${o.realizedNoCut.length})`);
    const w = o.own;
    L.push(`own-fill-not-break (small n; descriptive): ${w.fired} rows with ownFill:true + ${w.joined} joined pre-ship rows (${w.cutVerdict} with a CUT verdict); next print lower ${w.nextLower} of ${w.nextKnown}; hold − cut-at-logged-price ${CFG.horizons.map(h => `${h}h ${pct(mean(w.diff[h].map(x => x.v)))} (n ${w.diff[h].length})`).join(', ')}`);
  }
  return L.filter(x => x != null).join('\n');
}

/* ---- main ---- */
const SELF = fileURLToPath(import.meta.url), ROOT = fileURLToPath(new URL('../../', import.meta.url)), REL = 'pipeline/commands/join-cut-outcomes.mjs';
export const DEPS = ['pipeline/lib/market/archive.mjs', 'pipeline/lib/market/archive-series.mjs', 'pipeline/lib/market/placement.mjs', 'pipeline/lib/market/expectedfill.mjs',
  'pipeline/lib/market/fillmodel.mjs', 'pipeline/lib/signal/cluster-ci.mjs', 'pipeline/lib/signal/frozen.mjs', 'pipeline/lib/signal/levels.mjs', 'pipeline/lib/reconstruct/positions.mjs',
  'pipeline/commands/join-entry-placement.mjs', 'pipeline/lib/render/cli.mjs', 'js/forward-reach.mjs', 'js/windowread.mjs', 'js/quotecore.js', 'js/money-math.js', 'js/money-format.js'];
export const MODEL_PATH = path.join(ROOT, 'pipeline/.cache/fill-model.json');
/* Real-archive refusal beyond refuseRun (which waves through --db from a worktree): a file named like the archive needs a
 * matching freeze, the fill model loaded (not for --power) and the whole universe (no --items), unless --post-hoc;
 * never the placeholder; and the model pin must be filled. */
export function extraRefusal(state, dbName, { modelSha = MODEL_SHA256, deps = [], postHoc = false, modelOk = true, items = false } = {}) {
  const real = String(dbName).toLowerCase() === '.market-archive.sqlite';
  if (state === 'placeholder' && real) return 'FROZEN-AT is the placeholder';
  if (real && !postHoc && (state !== 'matches' || !Array.isArray(deps) || deps.length)) return `FROZEN-AT is ${state}${deps?.length ? ' with changed dependencies' : ''}`;
  if (real && !postHoc && !modelOk) return 'the fill model is missing or its sha256 ≠ MODEL_SHA256 (pass --model)';
  if (real && !postHoc && items) return '--items limits the registered universe';
  if (state === 'matches' && modelSha == null) return 'MODEL_SHA256 is unfilled';
  return null;
}
const readJsonl = f => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean) : []);
const PREFILTER = "SELECT itemId FROM observations WHERE grain = '1h' GROUP BY itemId HAVING MAX(avgHighPrice) >= 10000000";

async function main() {
  process.env.TZ = 'America/Los_Angeles';
  const args = parseArgs(process.argv.slice(2));
  if (args.selftest) { selftest(); return; }
  const dbPath = String(args.db || archive.DEFAULT_DB);
  if (args.db && !fs.existsSync(dbPath)) { console.error(`join-cut-outcomes: refused — --db ${args.db} is not a file.`); process.exitCode = 2; return; }
  const frozen = frozenCheck({ text: fs.readFileSync(SELF, 'utf8'), rel: REL, deps: DEPS, root: ROOT });
  let realPath = dbPath;
  try { realPath = fs.realpathSync.native(realPath); } catch {}
  const lm = args.power ? null : loadFillModel(String(args.model || MODEL_PATH)), modelOk = !!lm && lm.sha256 === MODEL_SHA256;
  const extra = extraRefusal(frozen.state, path.basename(realPath), { deps: frozen.deps, postHoc: !!args['post-hoc'], modelOk: args.power ? true : modelOk, items: !!args.items });
  if (refuseRun(args, frozen, archive.DEFAULT_DB) || extra) {
    console.error(`join-cut-outcomes: refused — ${extra ?? `FROZEN-AT is ${frozen.state}`}${frozen.deps?.length ? `, dependencies differ (${frozen.deps.join(', ')}): run from a worktree at the commit that WRITES FROZEN-AT ${frozen.sha} (not ${frozen.sha} itself) with --db, --model and --own-dir pointing at this checkout` : ''}. (--selftest and --db <synthetic archive> are allowed.)`);
    process.exitCode = 2;
    return;
  }
  const db = archive.open(dbPath, { readonly: true });
  const last = db.db.prepare("SELECT MAX(ts) AS m FROM buckets WHERE grain = '1h'").get().m, nowSec = last + H;
  const ids = db.db.prepare(PREFILTER).all().map(r => r.itemId).slice(0, args.items ? Number(args.items) : undefined);
  const seriesOf = id => ({ h1: db.seriesFor(id, '1h'), m5: db.seriesFor(id, '5m') });
  function* items() { for (const id of ids) yield { id, ...seriesOf(id) }; }
  const meta = { archiveEnd: new Date(last * 1000).toISOString(), items: ids.length, frozen, db: args.db || null, postHoc: !!args['post-hoc'] };
  if (args.power) {
    const { events, counts } = run(items(), nowSec, { power: true });
    console.log(renderPower({ pre: powerOf(events, 'pre'), post: powerOf(events, 'post') }, { ...meta, counts }));
    return;
  }
  const { events, counts, cell3 } = run(items(), nowSec, { model: modelOk ? lm.model : null });
  let own = null;
  if (!args.db || args['own-dir']) {
    const dir = String(args['own-dir'] || ROOT), j = f => { try { return JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { return null; } };
    const arch = path.join(dir, 'pipeline/suggestions-archive'), files = [path.join(dir, 'suggestions.jsonl'), ...(fs.existsSync(arch) ? fs.readdirSync(arch).filter(f => f.endsWith('.jsonl')).map(f => path.join(arch, f)) : [])];
    own = ownCell({ positions: j('positions.json'), fillEvents: j('fills.json')?.events, ledger: files.flatMap(readJsonl), seriesOf, nowSec });
  }
  const r = report(events, counts, { cell3, own, model: modelOk });
  const modelNote = modelOk ? `sha256 ${lm.sha256.slice(0, 16)}` : lm ? `sha256 ${lm.sha256.slice(0, 16)} ≠ frozen` : 'missing';
  console.log(render(r, { ...meta, modelNote }));
  if (typeof args.json === 'string') fs.writeFileSync(args.json, JSON.stringify({ ...r, rows: r.suppressed ? events.filter(e => e.era === 'pre') : events }, null, 1));
}

/* ---- selftest: a synthetic market, every expectation hand-computed ---- */
const M = 1e6;
function mkItem(from, to, f = () => ({})) {
  const h1 = [], m5 = [];
  for (let d = from; d < to; d++) for (let h = 0; h < 24; h++) {
    const ts = dayStartTs(d) + h * H, x = { avgLowPrice: 19.9 * M, avgHighPrice: 20.1 * M, lowPriceVolume: 12, highPriceVolume: 12, ...f(d, h, null) };
    h1.push({ ts, ...x });
    for (let k = 0; k < 12; k++) m5.push({ ts: ts + k * FIVE, avgLowPrice: 19.9 * M, avgHighPrice: 20.1 * M, lowPriceVolume: 1, highPriceVolume: 1, ...f(d, h, k) });
  }
  return { h1, m5 };
}
export function selftest() {
  process.env.TZ = 'America/Los_Angeles';
  const assert = (c, m) => { if (!c) throw new Error(`selftest: ${m}`); };
  const near = (a, b, m) => assert(a != null && Math.abs(a - b) < 1e-9, `${m}: ${a} ≠ ${b}`);
  assert(JSON.stringify(CFG.hours) === '[1,7,13,19]' && CFG.gridDays === 3 && CFG.primaryH === 72 && MDE_BAR === 0.01 && CFG.baseDays === 45, 'registered constants');
  // Dip market: on every grid day from D0, hour 14's 5m bucket k=2 prints 19.8m (1h avgLow 19.8m); hours 16–20 per variant.
  const D0 = ERA_DAY - 60, D1 = ERA_DAY + 75, isDip = d => d >= D0 && mod(d - ERA_DAY, 3) === 0;
  const variant = kind => (d, h, k) => {
    if (!isDip(d)) return {};
    if (h === 14) return k === null ? { avgLowPrice: 19.8 * M } : k === 2 ? { avgLowPrice: 19.8 * M } : {};
    if (h >= 16 && h <= 20 && kind === 'recover') return { avgHighPrice: 20.5 * M };
    if (h >= 16 && h <= 17 && kind === 'collapse') return { avgLowPrice: (18 - 0.01 * (d - D0)) * M, avgHighPrice: (18.02 - 0.01 * (d - D0)) * M };   // each collapse's instabuy undercuts the last floor
    return {};
  };
  const D = ERA_DAY + 30, t13 = dayStartTs(D) + 13 * H, bid = 19.9 * M, be = breakEven(bid);
  const X = mkItem(ERA_DAY - 120, D1, variant('flat')), nowX = dayStartTs(D1);
  // trailing reads ignore everything at or after the origin hour.
  const poison = s => s.map(b => (b.ts >= t13 ? { ...b, avgHighPrice: 1, avgLowPrice: 1 } : b));
  near(uniPrice(X.h1, t13), 20 * M, 'universe = trailing 14-day median mid');
  assert(uniPrice(poison(X.h1), t13) === uniPrice(X.h1, t13) && uniPrice(X.h1.filter(b => b.ts >= t13 - 23 * H), t13) === null, 'universe never reads at or after t');
  near(net(bid, 20.1 * M), (20.1e6 - 402_000 - 19.9e6) / 19.9e6, 'after-tax net (2% tax)');
  const days = dailyTable(X.h1), daysP = dailyTable(poison(X.h1)), lv = levelsAt(X.h1, days, D, 13);
  assert(JSON.stringify(baseAt(days, D)) === JSON.stringify(baseAt(daysP, D)) && JSON.stringify(levelsAt(poison(X.h1), daysP, D, 13).his) === JSON.stringify(lv.his), 'base and every-day rung never read the origin day');
  near(baseAt(days, D).floor, 19.8 * M, 'base floor = the 45-day min daily low (earlier dips)'); near(lv.control, bid, 'bid = the trailing 2h low');
  near(askOf(lv.his, bid), be, 'every-day rung 20.1m under BE → ask = BE');
  near(basePos(19.9 * M, { floor: 19.8 * M, ceiling: 20.1 * M }), 1 / 3, 'base position');
  // universe by price at the origin: an item at 20m that falls to 5m stays in for its early origins only.
  const fall = mkItem(ERA_DAY - 120, D1, (d, h, k) => (d >= ERA_DAY ? { avgLowPrice: 4.9 * M, avgHighPrice: 5.1 * M } : variant('flat')(d, h, k)));
  const fc = collectItem(7, fall.h1, fall.m5, nowX, { arms: false });
  assert(fc.events.length > 0 && fc.events.every(e => e.day < ERA_DAY) && fc.counts.outside > 0, 'universe is priced at the origin, never today');
  // fill and the production read: the dip bucket fills the bid at 14:10 → instant 14:15; the CUT reads at once.
  const f14 = dayStartTs(D) + 14 * H;
  assert(fillInstant(X.m5, f14, bid) === f14 + 3 * FIVE, 'fill instant = end of the first 5m bucket under the bid');
  const q = quoteAt(X.h1, X.m5, f14 + 3 * FIVE);
  assert(q.row.quickBuy === 19.8 * M && q.row.rawBandLo === 19.9 * M && q.row.mom === 'breakdown' && q.breakVol === 1, 'the newest 5m bucket is the live print, the band the slots before it');
  const late = b => (b.ts >= f14 ? { ...b, avgLowPrice: 1, avgHighPrice: 1, lowPriceVolume: 99, highPriceVolume: 99 } : b), qp = quoteAt(X.h1.map(late), X.m5.map(b => (b.ts >= f14 + 3 * FIVE ? late(b) : b)), f14 + 3 * FIVE);
  assert(JSON.stringify(qp.row) === JSON.stringify(q.row), 'the read at τ never sees a bucket at or after τ');
  const fcut = findCut(X.h1, X.m5, bid, f14 + 3 * FIVE);
  assert(fcut.tau === f14 + 3 * FIVE && fcut.px === 20.1 * M, `Gate-2 CUT at the fill (${fcut.tau})`);
  assert(findCut(X.h1, X.m5, bid, f14 + 3 * FIVE).reads === 1 && verdictAt(X.h1, X.m5, bid, f14 + 3 * FIVE, f14 + 6 * FIVE).cut === false, 'a non-repeating dip reads clean 15 min later');
  assert(findCut(X.h1, X.m5, bid, f14 + 3 * FIVE - 70 * 60).tau === null, 'a CUT first reading over an hour after the fill is not an event');
  assert(verdictAt(X.h1, X.m5, 19.0 * M, f14, f14 + 3 * FIVE).cut === false, 'a lot above water draws no CUT (CLEAR instead)');
  // hold outcomes, hand-built 1h path after τ = 0: hours 1..80.
  const path0 = over => Array.from({ length: 80 }, (_, i) => ({ ts: (i + 1) * H, avgLowPrice: 19.9 * M, avgHighPrice: 20.1 * M, lowPriceVolume: 5, highPriceVolume: 5, ...(over[i + 1] || {}) }));
  const now0 = 100 * H, base0 = { bid, ask: be, floor: 19.85 * M, h: 72, nowSec: now0 };
  const flat = holdOutcome(path0({}), 0, base0);
  assert(flat.how === 'mtm', 'never exits → marked to market'); near(flat.touch, net(bid, 20.1 * M), 'mark to market = the last avgHigh after tax');
  near(holdOutcome(path0({ 10: { avgHighPrice: 20.0 * M }, 72: { avgHighPrice: 20.2 * M }, 73: { avgHighPrice: 20.25 * M } }), 0, base0).touch, net(bid, 20.2 * M), 'mark to market = the last avgHigh inside the window');
  assert(holdOutcome([{ ts: 0, avgLowPrice: 19.9 * M, avgHighPrice: 25 * M, lowPriceVolume: 5, highPriceVolume: 5 }, ...path0({})], 900, base0).how === 'mtm', 'the bucket holding τ never fills the ask');
  const fill = holdOutcome(path0({ 5: { avgHighPrice: 20.5 * M } }), 0, base0);
  assert(fill.how === 'ask', 'ask reached'); near(fill.touch, net(bid, be), 'ask net');
  const trip = holdOutcome(path0({ 3: { avgHighPrice: 19.85 * M }, 4: { avgHighPrice: 18.2 * M }, 5: { avgHighPrice: 20.5 * M } }), 0, base0);
  assert(trip.how === 'tripwire', 'an instabuy at the floor breaches before the ask'); near(trip.touch, net(bid, 18.2 * M), 'breach exits at the next instabuy');
  assert(holdOutcome(path0({ 3: { avgLowPrice: 18 * M, avgHighPrice: null } }), 0, base0).how === 'mtm', 'an instasell under the floor is no breach; a null instabuy is skipped');
  assert(holdOutcome(path0({}), 0, { ...base0, nowSec: 72 * H }) === null, 'a window past the archive is censored');
  const cutAt = holdOutcome(path0({ 5: { avgHighPrice: 20.5 * M } }), 0, { ...base0, cut: { at: 1800, px: 19.95 * M } });
  assert(cutAt.how === 'cut', 'a re-read cut before any whole bucket ends the path'); near(cutAt.touch, net(bid, 19.95 * M), 'cut net');
  assert(holdOutcome(path0({ 1: { avgHighPrice: 20.5 * M } }), 0, { ...base0, cut: { at: 2 * H, px: 19.95 * M } }).how === 'ask', 'a bucket ending before the re-read fills first');
  assert(holdOutcome(path0({ 2: { avgHighPrice: 20.5 * M } }), 0, { ...base0, cut: { at: 2 * H, px: 19.95 * M } }).how === 'cut', 'a bucket starting at the re-read never fills');
  // expected fill: a strict model equals touch; a half-chance model mixes ask and mark to market.
  const strict = { cuts: {}, cells: {} };
  for (const ov of [{}, { 5: { avgHighPrice: 20.5 * M } }, { 3: { avgHighPrice: 18 * M }, 4: { avgHighPrice: 18.2 * M } }]) { const o = holdOutcome(path0(ov), 0, { ...base0, model: strict }); near(o.exp, o.touch, 'strict model = touch'); }
  const half = { cuts: { 'sell|2': { vol: [], gap: [] } }, cells: { 'sell|2': [0, 1] } };
  const one = holdOutcome(path0({}), 0, { ...base0, h: 1, model: half });
  near(one.exp, 0.5 * net(bid, be) + 0.5 * net(bid, 20.1 * M), 'one bucket at p = 0.5');
  // arms on the dip market, end to end: flat → b = a exactly (mark to market at the CUT's instabuy); recover → b > a;
  // collapse → b < a; persistence and FRESH re-reads see no fresh low → c = d = b.
  const fx = collectItem(1, X.h1, X.m5, nowX, { model: strict }).events.find(e => e.day === D && e.hour === 13);
  assert(fx && fx.tau === f14 + 3 * FIVE && fx.b[72].how === 'mtm', 'the flat event never exits');
  near(fx.b[72].exp - fx.a, 0, 'flat: b − a = 0'); near(fx.c[72].exp, fx.b[72].exp, 'c = b without a fresh low'); near(fx.d[72].exp, fx.b[72].exp, 'd = b without a fresh low');
  const Q = mkItem(ERA_DAY - 120, D1, (d, h, k) => (d === D && h === 14 && k === 3 ? { avgHighPrice: 20.05 * M } : variant('flat')(d, h, k)));
  const qx = collectItem(1, Q.h1, Q.m5, nowX, { arms: false }).events.find(e => e.day === D && e.hour === 13);
  assert(qx.readPx === 20.1 * M && qx.aPx === 20.05 * M, 'arm a decides on the 14:10 read and executes at the 14:15 print'); near(qx.a, net(bid, 20.05 * M), 'arm a net at the execution print');
  const R = mkItem(ERA_DAY - 120, D1, variant('recover')), C = mkItem(ERA_DAY - 120, D1, variant('collapse'));
  const rx = collectItem(1, R.h1, R.m5, nowX, { model: strict }).events.find(e => e.day === D && e.hour === 13);
  const cx = collectItem(1, C.h1, C.m5, nowX, { model: strict }).events.find(e => e.day === D && e.hour === 13);
  assert(rx.b[72].how === 'ask' && rx.b[72].exp - rx.a > 0, 'recover: b beats a');
  assert(cx.b[24].how === 'tripwire' && cx.b[24].exp - cx.a < 0, `collapse: b loses to a (${cx.b[24].how})`);
  // a persisting break: a fresh low in the 14:40 bucket → (c) re-reads a CUT at 14:45 and sells there.
  const P = mkItem(ERA_DAY - 120, D1, (d, h, k) => (d === D && h === 14 && k === 8 ? { avgLowPrice: 19.7 * M, avgHighPrice: 20.0 * M } : d === D && h === 14 && k === 9 ? { avgHighPrice: 20.02 * M } : variant('recover')(d, h, k)));
  const px = collectItem(1, P.h1, P.m5, nowX, { model: strict }).events.find(e => e.day === D && e.hour === 13);
  assert(px.c[72].how === 'cut' && px.b[72].how === 'ask', 'persistence re-read cuts on a fresh low; b still exits at the ask');
  assert(px.d[72].how === 'cut' && verdictAt(P.h1, P.m5, bid, px.fillAt, px.fillAt + H).cut === false, 'at FRESH_HOURS a Gate-D CUT-CANDIDATE (band under BE all day) also cuts arm d');
  near(px.c[72].exp, net(bid, 20.02 * M), 'c executes at the first 5m avgHigh at or after the re-read (14:45 prints 20.02m, not the 14:40 read)');
  assert(execAt(P.h1, P.m5, f14 + 9 * FIVE, nowX) === 20.02 * M && execAt(P.h1, P.m5.filter(b => b.ts < f14 + 9 * FIVE || b.ts >= f14 + 9 * FIVE + EXEC_WAIT_MIN * 60), f14 + 9 * FIVE, nowX) === 20.1 * M && execAt(P.h1.slice(0, 10), [], f14, nowX) === null, 'execution: next 5m print, else the next 1h print, else censored');
  const gap = P.m5.filter(b => !(b.ts >= f14 + 9 * FIVE && b.ts < f14 + 9 * FIVE + EXEC_WAIT_MIN * 60)), h1x = P.h1.map(b => (b.ts === f14 + H ? { ...b, avgHighPrice: 20.3 * M } : b));
  assert(execAt(h1x, gap, f14 + 9 * FIVE, nowX) === 20.3 * M, 'no 5m print inside EXEC_WAIT_MIN → the next 1h avgHigh');
  assert(execAt(P.h1, P.m5.map(b => (b.ts === f14 + 9 * FIVE ? { ...b, avgHighPrice: null } : b)), f14 + 9 * FIVE, nowX) === 20.1 * M, 'a 5m bucket without an avgHigh is skipped');
  // the τ read's instabuy already at the base floor (instasell not under it) → breach at τ, sold as (a); no later 1h breach.
  const U = mkItem(ERA_DAY - 120, D1, (d, h, k) => (d === D && h === 14 && k === 2 ? { avgLowPrice: 19.8 * M, avgHighPrice: 19.8 * M } : variant('recover')(d, h, k)));
  const ux = collectItem(1, U.h1, U.m5, nowX, { model: strict }).events.find(e => e.day === D && e.hour === 13);
  assert(ux && !ux.belowBase && ux.tripTau && ux.readPx === 19.8 * M && ARMS.every(Y => ux[Y][72].how === 'tripwire' && ux[Y][72].exp === ux.a), `a τ-read instabuy at the floor breaches at τ (${ux && ux.b[72].how})`);
  assert(JSON.stringify(report([ux, fx, { ...ux, belowBase: true }], {}, {}).events.tripAtTau) === '{"pre":0,"post":1}', 'the events line counts breaches at τ per era');
  const bx = report([ux, fx].map(e => ({ ...e, era: 'pre' })), {}, {}).events.bExits72; assert(bx.pre.tripwire === 1 && Object.values(bx.pre).reduce((a, b) => a + b, 0) === 2 && !('post' in bx) && JSON.stringify(report([ux, fx], {}, {}).events.bExits72) === '{"pre":{}}', 'arm b exits by kind, in-base, the post era hidden while underpowered');
  // statistics and verdicts
  const T = (p = 0.001) => Object.fromEntries(ARMS.map(Y => [Y, { pre: { s72: { point: p } }, post: { s72: { point: p } } }]));
  const P2 = (lo, hi) => ({ s72: { ci: { lo, hi } }, signs: [1, 1] }), pw = (m, u = false) => ({ mde: m, blocks: 20, n: 80, underpowered: u });
  const allArms = (pre, post) => Object.fromEntries(ARMS.map(Y => [Y, { pre, post }]));
  const pwr = { pre: pw(0.005), post: pw(0.005) };
  assert(cell1Verdict({ touch: T(), power: pwr, con: allArms(P2(0.01, 0.02), P2(0.01, 0.02)) }).key === 'pass', 'both eras above zero → pass');
  const tNeg = T(); tNeg.b.post.s72.point = -0.001; tNeg.c.post.s72.point = 0; tNeg.d.pre.s72.point = null;
  assert(cell1Verdict({ touch: tNeg, power: pwr, con: allArms(P2(0.01, 0.02), P2(0.01, 0.02)) }).key !== 'pass', 'touch point ≤ 0 or missing in an era → no pass');
  const tB = T(); tB.c.pre.s72.point = -0.001; tB.d.post.s72.point = -0.001;
  assert(cell1Verdict({ touch: tB, power: pwr, con: allArms(P2(0.01, 0.02), P2(0.01, 0.02)) }).arms.join() === 'b', 'touch disagreement removes only that arm');
  assert(cell1Verdict({ touch: T(), power: pwr, con: { ...allArms(P2(-0.004, 0.004), P2(-0.004, 0.004)), c: { pre: P2(0.01, 0.02), post: P2(0.001, 0.02) } } }).arms.join() === 'c', 'one arm passing → pass names it');
  assert(cell1Verdict({ touch: T(), power: pwr, con: allArms(P2(0.01, 0.02), P2(-0.001, 0.02)) }).key !== 'pass', 'one era touching zero → no pass');
  assert(cell1Verdict({ touch: T(), power: pwr, con: allArms(P2(0.01, 0.02), P2(0, 0.02)) }).key !== 'pass', 'a lower bound at zero → no pass');
  assert(cell1Verdict({ touch: T(), power: pwr, con: allArms(P2(0.01, 0.02), { s72: { ci: { lo: 0.01, hi: 0.02 } }, signs: [1, -1] }) }).key !== 'pass', 'a sign check disagreeing → no pass');
  assert(cell1Verdict({ touch: T(), power: pwr, con: allArms(P2(0.01, 0.02), { s72: { ci: { lo: 0.01, hi: 0.02 } }, signs: [1, 0] }) }).key !== 'pass', 'a sign check at zero → no pass');
  assert(cell1Verdict({ touch: T(), power: pwr, con: allArms(P2(-0.004, 0.004), P2(-0.005, 0.005)) }).key === 'null', 'inside ±MDE → null');
  assert(cell1Verdict({ touch: T(), power: pwr, con: allArms(P2(-0.004, 0.004), P2(-0.006, 0.005)) }).key === 'inconclusive', 'wider than MDE → inconclusive');
  assert(cell1Verdict({ touch: T(), power: pwr, con: allArms(P2(0.001, 0.004), P2(-0.004, 0.004)) }).key === 'inconclusive', 'an interval inside ±MDE but off zero → no null');
  assert(cell1Verdict({ power: { pre: pw(0.02, true), post: pw(0.005) }, con: allArms(P2(-0.004, 0.004), P2(-0.004, 0.004)) }).key === 'inconclusive', 'pre over the bar → no null');
  assert(cell1Verdict({ power: { pre: pw(0.005), post: pw(0.02, true) }, con: allArms(P2(0.01, 0.02), P2(0.01, 0.02)) }).key === 'underpowered', 'post underpowered → underpowered, never pass');
  assert(cell1Verdict({ touch: T(), power: pwr, con: allArms(P2(0.01, 0.02), { s72: { ci: null }, signs: [1, 1] }) }).key === 'insufficient', 'a missing interval → insufficient');
  const flatRows = Array.from({ length: 40 }, (_, i) => ({ id: i % 4, step: i % 20, v: 0.01 }));
  near(mde(flatRows, r => r.v).mde, 0, 'constant returns → zero MDE');
  const two = [{ id: 1, step: 0, v: 0 }, { id: 2, step: 0, v: 0 }, { id: 1, step: 1, v: 0.02 }, { id: 2, step: 1, v: 0.02 }], m2 = mde(two, r => r.v);
  near(m2.mde, CFG.z * Math.sqrt((0.0004 + 0.0004) * 2) / 4, 'MDE: step-cluster SE over block sums (item SE is zero here)');
  const byItem = [{ id: 1, step: 0, v: 0 }, { id: 1, step: 1, v: 0 }, { id: 2, step: 0, v: 0.02 }, { id: 2, step: 1, v: 0.02 }];
  near(mde(byItem, r => r.v).mde, CFG.z * Math.sqrt((0.0004 + 0.0004) * 2) / 4, 'MDE takes the item-cluster SE when it is the wider');
  assert(summary(Array.from({ length: 90 }, (_, i) => ({ id: i % 9, day: ERA_DAY + i })), () => 0.01).ci === null && summary(Array.from({ length: 90 }, (_, i) => ({ id: i % 10, day: ERA_DAY + i })), () => 0.01).ci !== null, 'under MIN_CLUSTERS items → no interval'); assert(mde([{ id: 1, step: 0, v: 1 }, { id: 2, step: 0, v: 1 }], r => r.v).mde === null, 'one block → no MDE');
  const pe = r => ({ id: r % 10, day: ERA_DAY + r, step: r, era: 'post', mtm: { 72: (r % 3) * 0.001 } });
  const p10 = powerOf(Array.from({ length: 30 }, (_, i) => pe(i)), 'post'), p9 = powerOf(Array.from({ length: 30 }, (_, i) => ({ ...pe(i), id: i % 9 })), 'post'), d9 = powerOf(Array.from({ length: 30 }, (_, i) => ({ ...pe(i), day: ERA_DAY + (i % 9) })), 'post');
  assert(p10.clustersOk && p10.items === 10 && p10.dates === 30 && !p9.clustersOk && !d9.clustersOk && /INSUFFICIENT-BY-CONSTRUCTION/.test(renderPower({ pre: p9, post: p10 }, { archiveEnd: 'x', items: 0, counts: {} })) && !/INSUFFICIENT/.test(powLine('post', p10)) && / 0 below-base excluded/.test(powLine('post', p10))
    && /, 2 below-base excluded, 1 tripwire at τ/.test(renderPower({ pre: powerOf([pe(0), { ...pe(1), tripTau: true }, { ...pe(2), belowBase: true, tripTau: true }, { ...pe(3), belowBase: true }].map(e => ({ ...e, era: 'pre' })), 'pre'), post: p10 }, { archiveEnd: 'x', items: 0, counts: {} })), 'power reports the below-base count per era, the per-era cluster counts and the 10/10 minimum');
  assert(rerunDate({ mde: 0.02, blocks: 10 }) === new Date((dayStartTs(ERA_DAY + 120) + 97 * H) * 1000).toISOString().slice(0, 10), 'projected re-run: blocks × (MDE/bar)²');
  // base stratum: top tercile +2%, bottom −2% → pass; no difference → null.
  const sr = Array.from({ length: 60 }, (_, i) => ({ id: i % 10, day: ERA_DAY + i, pos: i / 60, b: { 72: { exp: i < 20 ? -0.02 + (i % 3) * 0.001 : i >= 40 ? 0.02 + (i % 3) * 0.001 : 0 } } }));
  const bs = baseStratum(sr);
  assert(bs.key === 'pass' && bs.top === 20 && bs.bottom === 20, `base stratum pass (${bs.top}/${bs.bottom})`);
  assert(baseStratum(sr.map(r => ({ ...r, b: { 72: { exp: -r.b[72].exp } } }))).key === 'pass', 'a top tercile doing worse also passes (interval excludes zero)');
  assert(baseStratum(sr.map(r => ({ ...r, id: r.id % 9 }))).key === 'insufficient', 'under MIN_CLUSTERS items → the stratum decides nothing'); near(bs.point, 0.0401, 'top − bottom (0.02105 − −0.01905)');
  assert(baseStratum(sr.map(r => ({ ...r, b: { 72: { exp: (r.day % 3) * 0.001 } } }))).key === 'null', 'no tercile difference → null');
  // cell 3: breached origins lose 1% more than their matches → pass; the match is the nearest unbreached same item/hour.
  const c3 = [];
  for (let i = 0; i < 40; i++) for (const br of [true, false]) c3.push({ id: i % 10, day: ERA_DAY + 6 * i + (br ? 0 : 3), step: 2 * i + (br ? 0 : 1), hour: 13, era: 'post', breached: br, r: { 24: br ? -0.01 : 0, 48: br ? -0.01 : 0, 72: br ? -0.01 - (i % 4) * 0.001 : 0 } });
  const mt = matchCell3(c3);
  assert(mt.length === 40 && cell3Verdict(mt).key === 'pass', 'cell 3 pass');
  assert(cell3Verdict(matchCell3(c3.map(r => ({ ...r, r: { ...r.r, 24: r.breached ? 0.02 : 0, 48: r.breached ? 0.02 : 0 } })))).key === 'pass', 'cell 3: 24h/48h are context, 72h decides');
  assert(cell3Verdict([]).key === 'insufficient' && /INSUFFICIENT/.test(INSUFFICIENT), 'cell 3: no interval → insufficient, never a null');
  assert(cell3Verdict(matchCell3(c3.map(r => ({ ...r, r: { 24: r.breached ? -0.001 : 0, 48: r.breached ? -0.001 : 0, 72: r.breached ? (r.day % 4 ? 0.01 : -0.01) : 0 } })))).key === 'null', 'cell 3: an interval spanning zero → null');
  const z3 = { 24: 0, 48: 0 };
  assert(matchCell3([{ id: 1, day: 30, hour: 13, breached: true, r: { ...z3, 72: -0.01 } }, { id: 1, day: 30, hour: 7, breached: false, r: { ...z3, 72: 0.05 } }, { id: 1, day: 33, hour: 13, breached: false, r: { ...z3, 72: 0 } }])[0].diff[72] === -0.01, 'cell 3 matches the same hour only');
  assert(matchCell3([{ id: 1, day: 30, hour: 13, breached: true, r: { 24: 0, 48: 0, 72: 0 } }, { id: 1, day: 60, hour: 13, breached: false, r: { 24: 0, 48: 0, 72: 0 } }]).length === 0, 'no unbreached origin within 5 steps → unmatched');
  const c3x = collectCell3(1, mkItem(ERA_DAY - 30, ERA_DAY + 10, (d, h) => (d === ERA_DAY && h === 12 ? { avgHighPrice: 19 * M } : {})).h1, dayStartTs(ERA_DAY + 10));
  assert(c3x.find(r => r.day === ERA_DAY && r.hour === 13).breached && c3x.filter(r => r.breached).length === 1, 'cell 3 breach = instabuy under the production cut-trigger');
  // cell 2 on synthetic lots: one CUT lot with an own-fill ledger row.
  const fillTs = f14 + 3 * FIVE - 60, lots = { closed: [{ itemId: 1, qty: 1, buyEach: bid, buyTs: fillTs - 3 * H, sellTs: fillTs + 50 * H, realised: 100_000 }], open: [] };
  const evs = [{ ts: fillTs, slot: 0, type: 'buy', state: 'complete', itemId: 1, price: bid, qty: 1, filled: 1, spent: bid }];
  const ledger = [{ ts: fillTs + 120, script: 'watch', itemId: 1, quickBuy: bid, quickSell: 20.1 * M, verdict: 'CUT' }, { ts: fillTs + 200, script: 'watch', itemId: 1, quickBuy: bid, ownFill: true, quickSell: 20.1 * M }];
  const oc = ownCell({ positions: lots, fillEvents: evs, ledger, seriesOf: () => R, nowSec: nowX });
  assert(oc.lots === 1 && oc.with5m === 1 && oc.cuts === 1 && oc.own.joined === 1 && oc.own.fired === 0 && oc.own.cutVerdict === 1, `cell 2 counts ${JSON.stringify({ ...oc, own: 0 })}`);
  near(oc.realizedCut[0], 100_000 / bid, 'realized after tax per unit');
  const oLate = ownCell({ positions: lots, fillEvents: evs, ledger: [{ ...ledger[0], ts: fillTs + 2 * H }], seriesOf: () => R, nowSec: nowX });
  assert(oLate.own.joined === 0 && oLate.own.fired === 0, 'a ledger row past FRESH_HOURS is not an own-fill row'); assert(oc.own.diff[72].length === 1 && oc.own.nextKnown === 1 && oc.own.nextLower === 0, 'own-fill stratum scored');
  // refusals
  assert(extraRefusal('placeholder', '.MARKET-ARCHIVE.sqlite') && !extraRefusal('placeholder', 'syn.sqlite') && extraRefusal('matches', 'x', { modelSha: null }), 'extra refusals');
  assert(extraRefusal('DIFFERS', '.market-archive.sqlite') && extraRefusal('matches', '.market-archive.sqlite', { deps: ['js/quotecore.js'] }) && !extraRefusal('matches', '.market-archive.sqlite', { deps: [] }) && !extraRefusal('DIFFERS', '.market-archive.sqlite', { postHoc: true }) && extraRefusal('placeholder', '.market-archive.sqlite', { postHoc: true })
    && extraRefusal('matches', '.market-archive.sqlite', { modelOk: false }) && extraRefusal('matches', '.market-archive.sqlite', { items: true }) && !extraRefusal('matches', 'syn.sqlite', { modelOk: false, items: true }), 'the archive by --db needs a matching freeze unless --post-hoc');
  assert(refuseRun({}, { state: 'placeholder' }, path.join(ROOT, '.market-archive.sqlite')) && !refuseRun({ db: SELF }, { state: 'placeholder' }, path.join(ROOT, '.market-archive.sqlite')), 'the placeholder refuses the real archive, never a synthetic --db');
  assert(frozenAt(' * FROZEN-AT: <to be filled>') === null, 'placeholder parse');
  // end to end over two eras: recover → (b) passes; collapse → no pass; a post era too short → suppressed.
  const many = kind => [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(id => ({ id, ...mkItem(ERA_DAY - 120, D1, variant(kind)) }));
  const recX = run(many('recover'), nowX, { model: strict }), colX = run(many('collapse'), nowX, { model: strict });
  const rec = report(recX.events, recX.counts, { cell3: recX.cell3 }), col = report(colX.events, colX.counts, { cell3: colX.cell3 });
  assert(rec.events.pre > 0 && rec.events.post > 0 && !rec.suppressed, 'both eras present and powered');
  assert(rec.verdict.key === 'pass' && rec.verdict.arms.includes('b'), `recover → pass (${rec.verdict.text})`);
  const nb = recX.events.filter(e => e.belowBase).length;
  assert(nb > 0 && rec.events.belowBase === nb && rec.below.b.pre.s72.n > 0 && rec.con.b.pre.s72.n + rec.below.b.pre.s72.n === recX.events.filter(e => e.era === 'pre' && e.b[72]).length, 'below-base fills leave the primary for their own stratum');
  const inB = e => !e.belowBase && e.b[72]?.exp != null, belowP = recX.events.filter(e => e.era === 'pre' && e.belowBase && e.proxy && e.b[72]?.exp != null).length;
  assert(belowP > 0 && rec.base.n === recX.events.filter(e => inB(e) && e.pos != null).length && rec.proxy.b.pre.s72.n === recX.events.filter(e => e.era === 'pre' && e.proxy && inB(e)).length, 'the base stratum and proxy contrasts hold no below-base event');
  assert(powerOf(recX.events, 'pre').n === recX.events.filter(e => e.era === 'pre' && !e.belowBase && e.mtm[72] != null).length, '--power uses the in-base population');
  assert(col.verdict.key !== 'pass', `collapse → no pass (${col.verdict.text})`);
  const shortRun = run(many('recover'), dayStartTs(ERA_DAY + 4), { model: strict }), sh = report(shortRun.events, shortRun.counts, {});
  assert(sh.suppressed && sh.verdict.key === 'underpowered' && !sh.con.b.post && !sh.touch.b.post, 'a short post era → underpowered, post numbers withheld');
  const sev = sr.map((r, i) => ({ ...r, era: 'pre', step: i, belowBase: false, a: 0, mtm: { 72: (i % 3) * 0.001 }, b: { 72: { exp: r.b[72].exp, touch: r.b[72].exp } }, c: {}, d: {} }));
  assert(report(sev, {}, { model: true }).base.key === 'pass' && report(sev, {}, { model: false }).base.key === 'insufficient', 'no model → the base stratum never falls back to touch');
  const shTxt = render(sh, { archiveEnd: 'x', items: 0, frozen: null, modelNote: 'x' });
  assert(/cut-trigger-level[^\n]*INSUFFICIENT/.test(shTxt) && !/cut-trigger-level[^\n]*DELETE/.test(shTxt), 'cell 3 without an interval prints INSUFFICIENT, never DELETE');
  const nm = report(recX.events, {}, { model: false });
  assert(nm.verdict.key === 'insufficient' && nm.base.key === 'insufficient', 'no model → primary and base stratum not run');
  // DEPS = the static import closure.
  const closure = new Set(), visit = rel => {
    if (closure.has(rel)) return;
    closure.add(rel);
    for (const m of fs.readFileSync(path.join(ROOT, rel), 'utf8').matchAll(/^import\s[^;]*?from\s+'(\.[^']+)'/gm)) visit(path.posix.normalize(path.posix.join(path.posix.dirname(rel), m[1])));
  };
  visit(REL);
  closure.delete(REL);
  assert([...closure].sort().join() === [...DEPS].sort().join(), `DEPS must equal the import closure:\n  closure ${[...closure].sort().join()}\n  DEPS    ${[...DEPS].sort().join()}`);
  console.log('join-cut-outcomes selftest: PASS');
}

if (process.argv[1] && path.resolve(process.argv[1]) === SELF) main().catch(e => { console.error(e); process.exitCode = 1; });
