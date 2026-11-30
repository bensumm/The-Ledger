#!/usr/bin/env node
// @does Registered EPL2 test: does a bid deeper in the daily-low range beat the screen's band bid
// @ask "run the EPL2 placement test", "does a deeper bid beat the band bid?" => [--json path]
// @read pre-registered: read the verdict lines
/* join-entry-placement.mjs — EPL2, read-only over the 1h archive, on the EPL2a harness (placement.mjs).
 * FROZEN-AT: <to be filled with the commit sha>. A real-archive run refuses until this holds a sha; the output says
 *   whether this file still matches that commit.
 * PRE-REGISTERED RULE (copied from plans/PLAN-ENTRY-PLACEMENT.md, EPL2):
 *   Setups: origins at 13:00 local (fixed UTC−8 days) on a 72h grid; items with ≥20k/d low-side volume in the 14
 *     days BEFORE each 30-day block; origins the production `regimeLabel` reads falling are excluded.
 *   Arms: control bid = the band proxy, the min avgLow of the last two readable 1h buckets; deep bid = p25 of the
 *     prior 14 daily lows. Admitted only if the shared ask ≥ breakEven(control bid); the excluded share is printed.
 *     Bids rest 24h. Fill = a later bucket with avgLow < bid strictly and lowPriceVolume ≥ 1.
 *   Exit: the shared ask (p25 of the prior 14 daily highs) reached strictly, highPriceVolume ≥ 1, within 24h of the
 *     fill; else bail at the median avgLow of the window's final 24h. 48h and 96h are sign checks. Printed per arm:
 *     fill, win and bail rates, mean win, mean bail, and mid drift on bail vs win.
 *   Statistic: mean net % of the arm's own bid per setup, after tax, unfilled = 0, no clip; paired deep − control.
 *     95% intervals, 4,000 draws, seed SEED below; decide on the wider of the day-cluster and item-cluster.
 *   Win: the paired interval excludes zero in both eras (pre/post the `2026-09-30` boundary) and the sign agrees at
 *     48h and 96h. UNDERPOWERED: fewer than 20 origin days post-era → no claim, EPL1 stays to its decide-by, one
 *     re-run. Otherwise "no detectable edge" → EPL3 does not open, EPL1's placement line is deleted, one BACKLOG line.
 *   Secondary: p50 depth alone (amended pre-data: the bottom-quarter cohort is degenerate once depth is capped at
 *     control, so it is DESCRIPTIVE and no Holm step remains). EPL3 uses p25 only, never a secondary's depth.
 *   Descriptive only: the bottom-quarter cohort (p25's own net vs zero), p10/p90, decision hours, class and volume
 *     splits, a deep bid under today's low on a fading cushion, EV per slot-hour.
 * Below-guide caution (own registration): items over 1m trading >1% under the guide vs within 1%, market-adjusted
 *   24h return, non-overlapping origins, from `2026-09-30`; the variant without `10-17..10-31` decides. Win (interval
 *   excludes zero in both halves) → a WARN is proposed, never a gate; null → one BACKLOG line. Guide series: the
 *   Weird Gloop 90-day per-item cache at pipeline/.cache/guide-series/<id>.json; absent → skipped.
 * Big-ticket multi-day (own registration): items ≥1m; origins every 5 days at 13:00; bid p50 of the prior 14 daily
 *   lows resting 24h; ask p50 of the prior 14 daily highs, admitted only if ≥ BE(bid); exit within 96h, robust bail.
 *   Win: EV per setup > 0 with the interval excluding zero in both eras → a plan to reopen a big-ticket lane; null →
 *   the amplitude BACKLOG line stands.
 * Fixed here where the plan is silent (each is a reviewed reading, not a tuned choice): see INTERPRETATIONS below.
 * POST-HOC rule: anything added after FROZEN-AT is labelled POST-HOC in its output line and decides nothing. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import * as archive from '../lib/market/archive.mjs';
import { aggregate1hTo6h } from '../lib/market/archive-series.mjs';
import { scorePaired, scoreRoundTrip, bailPrice, readableCut, lastSeen, median } from '../lib/market/placement.mjs';
import { pairedClusterCI } from '../lib/signal/cluster-ci.mjs';
import { breakEven, regimeDrift, regimeLabel } from '../../js/quotecore.js';
import { reachMargin } from '../../js/windowread.mjs';
import { parseArgs } from '../lib/render/cli.mjs';

/* INTERPRETATIONS (plan-silent details, fixed before the first run):
 *   quantile pK of n values = sorted[floor(K·(n−1))], an actual daily low/high; exactly 14 completed days required.
 *   daily low/high = min avgLow / max avgHigh over the fixed UTC−8 day (production windowStats semantics).
 *   control: the last two readable buckets, the newer within 2h of t, min of their avgLows.
 *   30-day blocks and every grid are anchored at the era boundary day; volume = Σ lowPriceVolume / 14 days.
 *   regime: the production regimeDrift → regimeLabel on 6h buckets aggregated from the 40 days of 1h before the
 *     origin's day (completed days only); 'unknown' is kept, as the scan keeps it.
 *   a contrast keeps a setup only when both arms resolved (censored rows dropped and counted).
 *   win needs both eras' intervals on the same side of zero and the 48h and 96h point estimates of that sign in
 *     each era; "control beats deep" is printed when that side is below zero, and opens nothing.
 *   AMENDED pre-data (`2026-11-30`): every depth arm is capped at the control bid — a GE bid above market fills at
 *     market; uncapped, p25 > control on 744/10,142 pre and 513/6,661 post setups, 0.8–2.0pp of mechanical bias.
 *   secondary p50: significant at the wider interval's p ≤ ALPHA in both eras with one sign. bottom quarter =
 *     control ≤ the UNCAPPED p25 (where the cap sets p25 = control). Big-ticket has one bid: nothing to cap.
 *   coverage: a horizon is scored only when t + (fill + exit window) ≤ the archive's last bucket, else censored.
 *   fewer than 4 clusters or no rows → INSUFFICIENT DATA, never a null verdict.
 *   mid drift = the median hourly mid of the exit window's final 24h over the fill price, − 1.
 *   slot-hours = t to the end of the exit bucket (bail: the window end); unfilled = the 24h rest.
 *   big-ticket: ≥1m read off its bid; no volume floor, freshness test or regime exclusion (the registration names none).
 *   below-guide: price = the median of the last 3 readable hourly mids, the newest within 2h; guide = the latest guide point before t;
 *     market = the equal-weight mean 24h return of every cached ≥1m item at that origin; halves split the distinct
 *     origin days in time order; interval = the wider of day- and item-cluster, as the primary; the WARN is proposed
 *     only when under-guide items UNDERperform (outperforming is a null for a caution). */

const H = 3600, DAY = 86400, OFF = 8 * H;
export const CFG = Object.freeze({
  originHour: 13, gridDays: 3, blockDays: 30, volDays: 14, minLowVolPerDay: 20_000, levelDays: 14,
  deepQ: 0.25, askQ: 0.25, secondaryQ: 0.5, descQ: [0.1, 0.9], fillH: 24, exitH: 24, signH: [48, 96],
  maxControlAgeH: 2, regimeDays: 40, minPostDays: 20, alpha: 0.05, iters: 4000,
  decisionHours: [1, 7, 13, 19],
  big: { minPrice: 1_000_000, gridDays: 5, q: 0.5, exitH: 96 },
  guide: { minPrice: 1_000_000, under: -0.01, within: 0.01, excludeFrom: '2026-10-17', excludeTo: '2026-10-31' },
});
export const SEED = 20261130;
export const dayIdx = ts => Math.floor((ts - OFF) / DAY);
export const dayStartTs = d => d * DAY + OFF;
export const dayKey = d => new Date(d * DAY * 1000).toISOString().slice(0, 10);
export const ERA_DAY = Date.UTC(2026, 8, 30) / 1000 / DAY;
const keyDay = k => Date.parse(`${k}T00:00:00Z`) / 1000 / DAY;
const eraOf = d => (d < ERA_DAY ? 'pre' : 'post');
const mod = (a, n) => ((a % n) + n) % n;
const quant = (xs, q) => [...xs].sort((a, b) => a - b)[Math.floor(q * (xs.length - 1))];
const mean = xs => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const midOf = b => (b.avgHighPrice != null && b.avgLowPrice != null ? (b.avgHighPrice + b.avgLowPrice) / 2 : null);
const ARMS = ['control', 'p25', 'p50', 'p10', 'p90'];
const Q = { p25: CFG.deepQ, p50: CFG.secondaryQ, p10: CFG.descQ[0], p90: CFG.descQ[1] };

/* Per-item day table: fixed UTC−8 day → { low, hi, lowVol }. */
export function dailyTable(series) {
  const m = new Map();
  for (const b of series) {
    const d = dayIdx(b.ts), e = m.get(d) || { low: null, hi: null, lowVol: 0 };
    if (b.avgLowPrice != null && (e.low == null || b.avgLowPrice < e.low)) e.low = b.avgLowPrice;
    if (b.avgHighPrice != null && (e.hi == null || b.avgHighPrice > e.hi)) e.hi = b.avgHighPrice;
    e.lowVol += b.lowPriceVolume ?? 0;
    m.set(d, e);
  }
  return m;
}

function prior(days, d, n, field) {
  const out = [];
  for (let k = d - n; k < d; k++) { const v = days.get(k)?.[field]; if (v == null) return null; out.push(v); }
  return out;
}

/* Mean low-side units per day over the volDays before the 30-day block holding day d. */
export function blockVolume(days, d) {
  const start = ERA_DAY + Math.floor((d - ERA_DAY) / CFG.blockDays) * CFG.blockDays;
  let v = 0;
  for (let k = start - CFG.volDays; k < start; k++) v += days.get(k)?.lowVol ?? 0;
  return v / CFG.volDays;
}

export function regimeAt(series, d) {
  const cut = dayStartTs(d), from = cut - CFG.regimeDays * DAY, rows = [];
  for (let i = readableCut(series, from); i < series.length && series[i].ts < cut; i++) {
    const b = series[i];
    rows.push({ timestamp: b.ts, avgHighPrice: b.avgHighPrice, avgLowPrice: b.avgLowPrice, highPriceVolume: b.highPriceVolume, lowPriceVolume: b.lowPriceVolume });
  }
  return regimeLabel(regimeDrift(aggregate1hTo6h(rows).filter(p => p.timestamp < cut))).label;
}

/* The two levels every arm reads at t: the band-proxy control and the prior daily lows/highs. Null when unreadable. */
export function levelsAt(series, days, d, hour) {
  const t = dayStartTs(d) + hour * H, cut = readableCut(series, t);
  if (cut < 2 || series[cut - 1].ts < t - CFG.maxControlAgeH * H) return null;
  const lows2 = [series[cut - 1].avgLowPrice, series[cut - 2].avgLowPrice].filter(v => v != null);
  const lows = prior(days, d, CFG.levelDays, 'low'), his = prior(days, d, CFG.levelDays, 'hi');
  if (!lows2.length || !lows || !his) return null;
  let todayLow = null;
  for (let i = cut - 1; i >= 0 && series[i].ts >= dayStartTs(d); i--) if (series[i].avgLowPrice != null && (todayLow == null || series[i].avgLowPrice < todayLow)) todayLow = series[i].avgLowPrice;
  return { t, control: Math.min(...lows2), controlAsOf: series[cut - 1].ts, levelAsOf: dayStartTs(d) - H, lows, his, todayLow };
}

const leg = (price, asOf, windowH = CFG.fillH) => ({ side: 'buy', price, windowH, asOf });
const SCORE = nowSec => ({ fill: { strict: true, minVol: 1 }, bail: { mode: 'median24' }, clampBE: false, cover: true, nowSec });

/* Every primary-family setup for one item: { id, day, hour, era, ... , res: { [H]: { arm: result } } }. */
export function collectPrimary(id, series, nowSec, { hours = CFG.decisionHours } = {}) {
  const days = dailyTable(series), out = [], regimes = new Map(), counts = {};
  const first = dayIdx(series[0].ts) + CFG.levelDays, last = dayIdx(lastSeen(nowSec));
  for (let d = first + mod(ERA_DAY - first, CFG.gridDays); d <= last; d += CFG.gridDays) {
    const vol = blockVolume(days, d);
    if (vol < CFG.minLowVolPerDay) continue;
    for (const hour of hours) {
      const L = levelsAt(series, days, d, hour), c = (counts[hour] ||= { levels: 0, universe: 0, falling: 0, excluded: 0 });
      if (!L) { c.levels++; continue; }
      c.universe++;
      const ask = quant(L.his, CFG.askQ);
      if (ask < breakEven(L.control)) { c.excluded++; out.push({ id, day: d, hour, era: eraOf(d), excluded: true }); continue; }
      if (!regimes.has(d)) regimes.set(d, regimeAt(series, d));
      if (regimes.get(d) === 'falling') { c.falling++; continue; }
      const deep = Object.fromEntries(Object.entries(Q).map(([k, q]) => [k, Math.min(quant(L.lows, q), L.control)]));
      const arms = { control: leg(L.control, L.controlAsOf), ...Object.fromEntries(Object.entries(deep).map(([k, p]) => [k, leg(p, L.levelAsOf)])) };
      const horizons = hour === CFG.originHour ? [CFG.exitH, ...CFG.signH] : [CFG.exitH];
      const res = Object.fromEntries(horizons.map(h => [h, scorePaired(series, L.t, { arms, exit: { price: ask, windowH: h, asOf: L.levelAsOf }, ...SCORE(nowSec) })]));
      const drift = Object.fromEntries(ARMS.map(k => { const r = res[CFG.exitH][k]; return [k, r.fillTs == null || r.status === 'censored' ? null : bailPrice(series, r.fillTs, CFG.exitH, 'median24', { exitSide: 'buy' }) / r.fillPx - 1]; }));
      const days14 = L.lows.map((low, i) => [dayKey(d - CFG.levelDays + i), { low, hi: L.his[i] }]);
      const fading = reachMargin(days14, 'bid', deep.p25)?.trend === 'fading';
      out.push({ id, day: d, hour, era: eraOf(d), t: L.t, vol, control: L.control, ask, deep, todayLow: L.todayLow, fadingConflict: fading && L.todayLow != null && L.todayLow > deep.p25, bottomQ: L.control <= quant(L.lows, Q.p25), regime: regimes.get(d), res, drift });
    }
  }
  return { setups: out, counts };
}

/* Big-ticket multi-day registration setups for one item. */
export function collectBig(id, series, nowSec) {
  const days = dailyTable(series), out = [], B = CFG.big;
  const first = dayIdx(series[0].ts) + CFG.levelDays, last = dayIdx(lastSeen(nowSec));
  for (let d = first + mod(ERA_DAY - first, B.gridDays); d <= last; d += B.gridDays) {
    const lows = prior(days, d, CFG.levelDays, 'low'), his = prior(days, d, CFG.levelDays, 'hi');
    if (!lows || !his) continue;
    const bid = quant(lows, B.q), ask = quant(his, B.q), t = dayStartTs(d) + CFG.originHour * H, asOf = dayStartTs(d) - H;
    if (bid < B.minPrice) continue;
    if (ask < breakEven(bid)) { out.push({ id, day: d, era: eraOf(d), excluded: true }); continue; }
    const r = scoreRoundTrip(series, t, { legs: [leg(bid, asOf), { price: ask, windowH: B.exitH, asOf }], ...SCORE(nowSec) });
    out.push({ id, day: d, era: eraOf(d), bid, ask, r });
  }
  return out;
}

/* Below-guide registration: one row per item per origin day from the era boundary. guide = [{ts, price}] ascending. */
export function collectGuide(id, series, guide, nowSec) {
  const out = [], G = CFG.guide, last = dayIdx(lastSeen(nowSec));
  const px = t => {
    const cut = readableCut(series, t), mids = [];
    let newest = null;
    for (let i = cut - 1; i >= 0 && mids.length < 3; i--) { const m = midOf(series[i]); if (m != null) { mids.push(m); newest ??= series[i].ts; } }
    return mids.length === 3 && newest >= t - CFG.maxControlAgeH * H ? median(mids) : null;
  };
  for (let d = ERA_DAY; d <= last; d++) {
    const t = dayStartTs(d) + CFG.originHour * H;
    if (t + DAY > lastSeen(nowSec) + H) break;
    const p0 = px(t), p1 = px(t + DAY);
    let g = null;
    for (const x of guide) { if (x.ts < t) g = x.price; else break; }
    if (p0 == null || p1 == null || g == null || p0 < G.minPrice) continue;
    const gap = p0 / g - 1;
    out.push({ id, day: d, gap, group: gap < G.under ? 'under' : Math.abs(gap) <= G.within ? 'within' : 'other', ret: p1 / p0 - 1 });
  }
  return out;
}

/* ---- statistics ---- */
const resolved = r => r && r.status !== 'censored' && r.status !== 'excluded';

function wider(day, item) {
  if (!day || !item) return null;
  return item.hi - item.lo >= day.hi - day.lo ? { ...item, by: 'item' } : { ...day, by: 'day' };
}

/* Paired a − b at horizon h over setups; cluster unit day and item; decide on the wider interval. */
export function contrast(setups, a, b, h = CFG.exitH) {
  const ok = setups.filter(s => s.res && s.res[h] && resolved(s.res[h][a]) && resolved(s.res[h][b]));
  const rows = key => ok.map(s => ({ rec: { itemId: key(s) }, per: { A: { edgeFrac: s.res[h][a].netFrac }, B: { edgeFrac: s.res[h][b].netFrac } } }));
  const o = { iters: CFG.iters, seed: SEED };
  const day = pairedClusterCI(rows(s => s.day), 'A', 'B', o), item = pairedClusterCI(rows(s => s.id), 'A', 'B', o);
  return { a, b, h, n: ok.length, days: new Set(ok.map(s => s.day)).size, items: new Set(ok.map(s => s.id)).size, dropped: setups.filter(s => s.res).length - ok.length, point: mean(ok.map(s => s.res[h][a].netFrac - s.res[h][b].netFrac)), day, item, ci: wider(day, item) };
}

/* One-sample mean against zero through the paired interval (the second leg nets 0). */
function ownMean(rows, value) {
  const mk = key => rows.map(r => ({ rec: { itemId: key(r) }, per: { A: { edgeFrac: value(r) }, Z: { edgeFrac: 0 } } }));
  const o = { iters: CFG.iters, seed: SEED };
  const day = pairedClusterCI(mk(r => r.day), 'A', 'Z', o), item = pairedClusterCI(mk(r => r.id), 'A', 'Z', o);
  return { n: rows.length, days: new Set(rows.map(r => r.day)).size, items: new Set(rows.map(r => r.id)).size, point: mean(rows.map(value)), day, item, ci: wider(day, item) };
}

/* Unpaired two-group difference mean(g1) − mean(g0), clusters resampled whole (same LCG as cluster-ci). */
export function twoGroupCI(rows, key, g1, g0, value, { iters = CFG.iters, seed = SEED } = {}) {
  const cl = new Map();
  for (const r of rows) { const c = cl.get(key(r)) || { s1: 0, n1: 0, s0: 0, n0: 0 }; if (r.group === g1) { c.s1 += value(r); c.n1++; } else if (r.group === g0) { c.s0 += value(r); c.n0++; } cl.set(key(r), c); }
  const cs = [...cl.values()];
  if (cs.length < 4) return null;
  let s = seed >>> 0;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const out = [];
  for (let i = 0; i < iters; i++) {
    let s1 = 0, n1 = 0, s0 = 0, n0 = 0;
    for (let k = 0; k < cs.length; k++) { const c = cs[Math.floor(rnd() * cs.length)]; s1 += c.s1; n1 += c.n1; s0 += c.s0; n0 += c.n0; }
    if (n1 && n0) out.push(s1 / n1 - s0 / n0);
  }
  if (out.length < iters / 4) return null;
  out.sort((a, b) => a - b);
  const below = out.filter(x => x <= 0).length, above = out.filter(x => x >= 0).length;
  return { lo: out[Math.floor(out.length * 0.025)], hi: out[Math.floor(out.length * 0.975)], p: Math.min(1, (2 * Math.min(below, above)) / out.length) };
}

const side = c => (!c || !c.ci ? 0 : c.ci.lo > 0 ? 1 : c.ci.hi < 0 ? -1 : 0);

/* The primary verdict from the per-era 24h contrasts, the per-era sign checks and the post-era origin-day count. */
const NULL_ACTIONS = "EPL3 does not open; EPL1's placement line is deleted; one BACKLOG line";
export const INSUFFICIENT = 'INSUFFICIENT DATA — no claim';
export function primaryVerdict({ eras, signs, postDays }) {
  if (postDays < CFG.minPostDays) return { key: 'underpowered', line: `UNDERPOWERED — ${postDays} post-era origin days (< ${CFG.minPostDays}): no claim; EPL1 stays to its decide-by; one re-run` };
  if (!eras.pre.ci || !eras.post.ci) return { key: 'insufficient', line: INSUFFICIENT };
  const s = side(eras.pre);
  const agree = s !== 0 && side(eras.post) === s && signs.every(c => c.point != null && Math.sign(c.point) === s);
  if (agree && s > 0) return { key: 'deep', line: 'deep (p25) beats control in both eras, signs agree at 48h and 96h — EPL3 may open (Ben decides)' };
  if (agree) return { key: 'control', line: `control beats deep (p25) in both eras — no case for a deeper bid; ${NULL_ACTIONS}` };
  return { key: 'null', line: `no detectable edge — ${NULL_ACTIONS}` };
}

/* The lone secondary: p ≤ ALPHA in both eras, intervals on one side of zero. */
export function secondarySignificant(eras) {
  const s = side(eras[0]);
  return s !== 0 && eras.every(x => x.ci && x.ci.p <= CFG.alpha && side(x) === s);
}

function armStats(setups, k, h = CFG.exitH) {
  const rs = setups.map(s => ({ s, r: s.res[h][k] })).filter(x => resolved(x.r));
  const filled = rs.filter(x => x.r.status !== 'nofill'), win = filled.filter(x => x.r.status === 'exit'), bail = filled.filter(x => x.r.status === 'bail');
  const slot = x => (x.r.status === 'nofill' ? CFG.fillH : (x.r.exitTs + (x.r.status === 'exit' ? H : 0) - x.s.t) / H);
  const drift = xs => mean(xs.map(x => x.s.drift?.[k]).filter(v => v != null));
  return {
    n: rs.length, fill: rs.length ? filled.length / rs.length : null, win: filled.length ? win.length / filled.length : null, bail: filled.length ? bail.length / filled.length : null,
    meanWin: mean(win.map(x => x.r.netFrac)), meanBail: mean(bail.map(x => x.r.netFrac)), driftWin: drift(win), driftBail: drift(bail),
    ev: mean(rs.map(x => x.r.netFrac)), evPerSlotH: rs.length ? rs.reduce((a, x) => a + x.r.netFrac, 0) / rs.reduce((a, x) => a + slot(x), 0) : null,
    fill8h: rs.length ? rs.filter(x => x.r.fillTs != null && x.r.fillTs + H <= x.s.t + 8 * H).length / rs.length : null,
    gap: k === 'control' ? 0 : median(setups.map(s => (s.control - s.deep[k]) / s.control)),
  };
}

const classOf = p => (p < 1e4 ? '<10k' : p < 1e6 ? '10k-1m' : p < 1e7 ? '1m-10m' : '>=10m');
const volOf = v => (v < 1e5 ? '20k-100k/d' : v < 1e6 ? '100k-1m/d' : '>=1m/d');

export function report({ primary, big, guide, counts }) {
  const at13 = primary.filter(s => s.hour === CFG.originHour);
  const scored = at13.filter(s => !s.excluded), byEra = e => scored.filter(s => s.era === e);
  const eras = { pre: contrast(byEra('pre'), 'p25', 'control'), post: contrast(byEra('post'), 'p25', 'control') };
  const signs = CFG.signH.flatMap(h => ['pre', 'post'].map(e => ({ era: e, ...contrast(byEra(e), 'p25', 'control', h) })));
  const verdict = primaryVerdict({ eras, signs, postDays: eras.post.days });
  const p50 = ['pre', 'post'].map(e => ({ ...contrast(byEra(e), 'p50', 'control'), era: e }));
  const secondary = { key: 'p50 depth', byEra: p50, significant: secondarySignificant(p50) };
  const cohort = ['pre', 'post'].map(e => {
    const rows = byEra(e).filter(s => s.bottomQ && resolved(s.res[CFG.exitH].p25));
    return { label: `bottom-quarter cohort, p25 own net vs 0, ${e}`, ...ownMean(rows, s => s.res[CFG.exitH].p25.netFrac) };
  });
  const split = (label, f) => [...new Set(scored.map(f))].sort().flatMap(g => ['pre', 'post'].map(e => ({ label: `${label} ${g} ${e}`, ...contrast(byEra(e).filter(s => f(s) === g), 'p25', 'control') })));
  const allHours = primary.filter(s => !s.excluded);
  const descriptive = [
    ...cohort,
    ...['p10', 'p90'].flatMap(k => ['pre', 'post'].map(e => ({ label: `${k} depth ${e}`, ...contrast(byEra(e), k, 'control') }))),
    ...CFG.decisionHours.flatMap(hr => ['pre', 'post'].map(e => ({ label: `decision hour ${String(hr).padStart(2, '0')}:00 ${e}`, ...contrast(allHours.filter(s => s.hour === hr && s.era === e), 'p25', 'control') }))),
    ...split('class', s => classOf(s.control)),
    ...split('volume', s => volOf(s.vol)),
    ...['pre', 'post'].flatMap(e => [true, false].map(f => ({ label: `${f ? 'deep under today\'s low, fading cushion' : 'rest (not that conflict)'} ${e}`, ...contrast(byEra(e).filter(s => s.fadingConflict === f), 'p25', 'control') }))),
  ];
  const arms = Object.fromEntries(['pre', 'post'].map(e => [e, Object.fromEntries(ARMS.map(k => [k, armStats(byEra(e), k)]))]));
  const bigRows = big.filter(r => !r.excluded && resolved(r.r));
  const bigEras = Object.fromEntries(['pre', 'post'].map(e => [e, ownMean(bigRows.filter(r => r.era === e), r => r.r.netFrac)]));
  const bigWin = ['pre', 'post'].every(e => bigEras[e].ci && bigEras[e].ci.lo > 0);
  const bigBlock = {
    n: big.length, excluded: big.filter(r => r.excluded).length, censored: big.filter(r => !r.excluded && !resolved(r.r)).length, eras: bigEras,
    fill: bigRows.length ? bigRows.filter(r => r.r.status !== 'nofill').length / bigRows.length : null,
    win: bigRows.filter(r => r.r.status === 'exit').length, bail: bigRows.filter(r => r.r.status === 'bail').length,
    verdict: ['pre', 'post'].some(e => !bigEras[e].ci) ? INSUFFICIENT : bigWin ? 'EV per setup > 0 in both eras — a plan to reopen a big-ticket lane' : 'null — the amplitude BACKLOG line stands',
  };
  return { verdict, eras, signs, secondary, descriptive, arms, counts, big: bigBlock, guide: guide ? guideReport(guide) : null };
}

export function guideReport(rows) {
  const byDay = new Map();
  for (const r of rows) { const a = byDay.get(r.day) || []; a.push(r.ret); byDay.set(r.day, a); }
  const adj = rows.map(r => ({ ...r, adj: r.ret - mean(byDay.get(r.day)) })).filter(r => r.group !== 'other');
  const lo = keyDay(CFG.guide.excludeFrom), hi = keyDay(CFG.guide.excludeTo);
  const variant = (label, xs) => {
    const ds = [...new Set(xs.map(r => r.day))].sort((a, b) => a - b), cut = ds[Math.ceil(ds.length / 2)] ?? Infinity;
    const halves = [xs.filter(r => r.day < cut), xs.filter(r => r.day >= cut)].map(h => {
      const ci = wider(twoGroupCI(h, r => r.day, 'under', 'within', r => r.adj), twoGroupCI(h, r => r.id, 'under', 'within', r => r.adj));
      const u = h.filter(r => r.group === 'under'), w = h.filter(r => r.group === 'within');
      return { nUnder: u.length, nWithin: w.length, days: new Set(h.map(r => r.day)).size, point: u.length && w.length ? mean(u.map(r => r.adj)) - mean(w.map(r => r.adj)) : null, ci };
    });
    const s = side(halves[0]);
    return { label, halves, win: s !== 0 && side(halves[1]) === s, sign: s };
  };
  const decides = variant(`without ${CFG.guide.excludeFrom}..${CFG.guide.excludeTo}`, adj.filter(r => r.day < lo || r.day > hi));
  return {
    decides, full: variant('all days', adj),
    verdict: decides.halves.some(h => !h.ci) ? INSUFFICIENT
      : decides.win && decides.sign < 0 ? 'under-guide UNDERperforms within-guide in both halves — a WARN is proposed, never a gate'
      : decides.win ? 'under-guide OUTperforms within-guide in both halves — no WARN; one BACKLOG line' : 'null — one BACKLOG line',
  };
}

/* ---- rendering ---- */
const pct = v => (v == null || Number.isNaN(v) ? '—' : `${v >= 0 ? '+' : ''}${(v * 100).toFixed(2)}%`);
const rate = v => (v == null ? '—' : `${(v * 100).toFixed(0)}%`);
const ciTxt = c => (!c.ci ? 'no interval (< 4 clusters)' : `[${pct(c.ci.lo)}, ${pct(c.ci.hi)}] by ${c.ci.by} p=${c.ci.p === 0 ? '<0.001' : c.ci.p.toFixed(3)}`);
const line = (label, c) => `  ${label.padEnd(46)} Δ ${pct(c.point).padStart(8)}  ${ciTxt(c)}  n=${c.n} days=${c.days} items=${c.items}${c.dropped ? ` (${c.dropped} censored dropped)` : ''}`;

export function render(r, meta) {
  const L = [];
  L.push(`VERDICT: ${r.verdict.line}.`);
  L.push(`BIG-TICKET (own registration): ${r.big.verdict}.`);
  L.push(`BELOW-GUIDE (own registration): ${r.guide ? r.guide.verdict : 'no guide cache — skipped'}.`);
  L.push(`join-entry-placement — EPL2, 1h archive to ${meta.archiveEnd}; ${meta.items} items read; seed ${SEED}, ${CFG.iters} draws.`);
  const fz = meta.frozen;
  if (fz) L.push(`FROZEN-AT ${fz.sha ?? 'placeholder'}: ${fz.state === 'placeholder' ? `not frozen${meta.db ? ' (--db run)' : ''}` : fz.state === 'unverified' ? 'unverified (git unavailable)' : `this file ${fz.state === 'matches' ? 'matches' : 'DIFFERS from'} that commit`}.`);
  L.push('Touch is not fill: 1h averages, no queue — every fill rate is an upper bound. Net = % of the arm\'s own bid, unfilled = 0.');
  const c = r.counts[CFG.originHour] || { levels: 0, universe: 0, falling: 0, excluded: 0 };
  L.push('', `Setups at 13:00: in universe ${c.universe}; ask under BE(control) excluded ${c.excluded} (${rate(c.universe ? c.excluded / c.universe : null)}); falling excluded ${c.falling}; levels unreadable ${c.levels}.`);
  L.push('', `PRIMARY (pre-registered) — p25 − control, 24h exit, wider of day/item cluster`);
  for (const e of ['pre', 'post']) L.push(line(`era ${e}`, r.eras[e]));
  for (const s of r.signs) L.push(line(`sign check ${s.h}h, era ${s.era}`, s));
  L.push('', `Per arm, 24h (fill / win|fill / bail|fill / mean win / mean bail / mid drift win, bail / EV / EV per slot-hour / filled ≤8h / median gap under control)`);
  for (const e of ['pre', 'post']) for (const k of ARMS) {
    const a = r.arms[e][k];
    L.push(`  ${e.padEnd(4)} ${k.padEnd(7)} n=${a.n} fill ${rate(a.fill)} win ${rate(a.win)} bail ${rate(a.bail)} win ${pct(a.meanWin)} bail ${pct(a.meanBail)} drift ${pct(a.driftWin)}, ${pct(a.driftBail)} EV ${pct(a.ev)} EV/slot-h ${pct(a.evPerSlotH)} ≤8h ${rate(a.fill8h)} gap ${pct(a.gap)}`);
  }
  L.push('', `SECONDARY — p50 − control, one test (α ${CFG.alpha}, no correction); never the headline, never EPL3's depth`);
  for (const x of r.secondary.byEra) L.push(`${line(`${r.secondary.key}, era ${x.era}`, x)}${r.secondary.significant ? ' *' : ''}`);
  L.push('', 'DESCRIPTIVE — decides nothing');
  for (const d of r.descriptive) L.push(line(d.label, d));
  L.push('', `BIG-TICKET — p50 bid / p50 ask, 24h rest, 96h exit, robust bail; setups ${r.big.n}, ask under BE excluded ${r.big.excluded}, censored ${r.big.censored}, fill ${rate(r.big.fill)}, wins ${r.big.win}, bails ${r.big.bail}`);
  for (const e of ['pre', 'post']) L.push(line(`EV per setup, era ${e}`, r.big.eras[e]));
  if (r.guide) {
    L.push('', 'BELOW-GUIDE — under (>1% below guide) − within (±1%), market-adjusted 24h return, by time half');
    for (const v of [r.guide.decides, r.guide.full]) v.halves.forEach((h, i) => L.push(`  ${`${v.label}, half ${i + 1}`.padEnd(46)} Δ ${pct(h.point).padStart(8)}  ${ciTxt(h)}  under ${h.nUnder} within ${h.nWithin} days ${h.days}${v === r.guide.decides ? '' : '  (descriptive)'}`));
  }
  return L.join('\n');
}

/* ---- data ---- */
export function readGuideCache(dir, id) {
  const f = path.join(dir, `${id}.json`);
  if (!fs.existsSync(f)) return null;
  const j = JSON.parse(fs.readFileSync(f, 'utf8'));
  const arr = Array.isArray(j) ? j : (j[String(id)] ?? Object.values(j)[0] ?? []);
  return arr.filter(x => x && x.price != null && x.timestamp != null)
    .map(x => ({ ts: x.timestamp > 1e12 ? Math.floor(x.timestamp / 1000) : x.timestamp, price: x.price }))
    .sort((a, b) => a.ts - b.ts);
}

export const GUIDE_DIR = fileURLToPath(new URL('../.cache/guide-series/', import.meta.url));

/* The whole run over an iterable of { id, series } items. */
export function run(items, nowSec, { guideDir = GUIDE_DIR } = {}) {
  const primary = [], big = [], guideRows = [], counts = {};
  const hasGuides = fs.existsSync(guideDir) && fs.readdirSync(guideDir).some(f => f.endsWith('.json'));
  let n = 0;
  for (const { id, series } of items) {
    n++;
    if (!series.length) continue;
    const p = collectPrimary(id, series, nowSec);
    primary.push(...p.setups);
    for (const [h, c] of Object.entries(p.counts)) { const a = (counts[h] ||= { levels: 0, universe: 0, falling: 0, excluded: 0 }); for (const k of Object.keys(a)) a[k] += c[k]; }
    big.push(...collectBig(id, series, nowSec));
    const g = hasGuides ? readGuideCache(guideDir, id) : null;
    if (g && g.length) guideRows.push(...collectGuide(id, series, g, nowSec));
  }
  return { n, report: report({ primary, big, guide: hasGuides ? guideRows : null, counts }) };
}

const SELF = fileURLToPath(import.meta.url), ROOT = fileURLToPath(new URL('../../', import.meta.url));
export const frozenAt = text => (/^ \* FROZEN-AT: ([0-9a-f]{7,40})\b/m.exec(text) || [])[1] ?? null;

/* { sha, state: placeholder | matches | DIFFERS | unverified } — this file against the commit its header names. */
const gitShow = sha => execFileSync('git', ['show', `${sha}:pipeline/commands/join-entry-placement.mjs`], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
export function frozenCheck(text = fs.readFileSync(SELF, 'utf8'), show = gitShow) {
  const sha = frozenAt(text);
  if (!sha) return { sha: null, state: 'placeholder' };
  const norm = t => t.replace(/\r\n/g, '\n').replace(/^ \* FROZEN-AT: .*$/m, '');
  try {
    const old = show(sha);
    return { sha, state: norm(old) === norm(text) ? 'matches' : 'DIFFERS' };
  } catch {
    const git = args => { try { execFileSync('git', args, { cwd: ROOT, stdio: 'ignore' }); return true; } catch { return false; } };
    return { sha, state: git(['cat-file', '-e', `${sha}^{commit}`]) ? 'DIFFERS' : 'unverified' };
  }
}

/* A run on the real archive (no --db) needs a filled-in FROZEN-AT. */
export const refuseRun = (args, frozen) => frozen.state === 'placeholder'
  && (!args.db || path.resolve(args.db) === path.resolve(archive.DEFAULT_DB));

const PREFILTER = `SELECT itemId, MAX(avgHighPrice) AS mh, SUM(lowPriceVolume) AS lv FROM observations WHERE grain = '1h' GROUP BY itemId`;
const SERIES = `SELECT ts, avgHighPrice, avgLowPrice, highPriceVolume, lowPriceVolume FROM observations INDEXED BY obs_item WHERE grain = '1h' AND itemId = ? ORDER BY ts`;

function* fromArchive(db, ids) {
  const stmt = db.db.prepare(SERIES);
  for (const id of ids) yield { id, series: stmt.all(id).map(r => ({ ts: r.ts, avgHighPrice: r.avgHighPrice, avgLowPrice: r.avgLowPrice, highPriceVolume: r.highPriceVolume, lowPriceVolume: r.lowPriceVolume })) };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.selftest) { selftest(); return; }
  const frozen = frozenCheck();
  if (refuseRun(args, frozen)) {
    console.error('join-entry-placement: refused — FROZEN-AT is still the placeholder. Commit the reviewed script, write its sha into the header, then run. (--selftest and --db <synthetic archive> are allowed.)');
    process.exitCode = 2;
    return;
  }
  const db = archive.open(args.db || archive.DEFAULT_DB, { readonly: true });
  const last = db.db.prepare("SELECT MAX(ts) AS m FROM buckets WHERE grain = '1h'").get().m;
  const nowSec = last + H;
  const ids = db.db.prepare(PREFILTER).all().filter(r => r.lv >= CFG.volDays * CFG.minLowVolPerDay || r.mh >= CFG.big.minPrice).map(r => r.itemId)
    .slice(0, args.items ? Number(args.items) : undefined);
  const { n, report: r } = run(fromArchive(db, ids), nowSec);
  const meta = { archiveEnd: new Date(last * 1000).toISOString(), items: n, frozen, db: args.db || null };
  console.log(render(r, meta));
  if (typeof args.json === 'string') fs.writeFileSync(args.json, JSON.stringify({ meta, ...r }, null, 1));
}

/* ---- selftest: a synthetic market end to end, every expectation hand-computed ---- */
// Item A (3-day cycle, phase 0 on each grid day): lows 1000 except 03:00 = 900 on phase 1 (950 on phases 0 and 2),
// 12:00 = 1005 and 16:00 = 990 on phase 0, 16:00 = 980 on phase 1; highs 1040 except 20:00 = 1100 / 1120 / 1110 on
// phases 0 / 1 / 2; 1000 units/h a side. At 13:00 on a grid day: control = min(1000, 1005) = 1000; prior 14 daily
// lows = 5×900 + 9×950 → p25 = p10 = 900, p50 = p90 = 950; prior highs 4×1100 + 5×1110 + 5×1120 → ask p25 = 1100
// ≥ BE(1000) = 1021, admitted.
//   control fills at 16:00 (990 < 1000); no high > 1100 in (16:00, +24h] → bail at the median low of that window,
//     1000 (the window's last low is 980) → net 1000 − 20 − 1000 = −2.00%.  48h/96h: the phase-1 20:00 high 1120 → exit 1100 → (1100−22−1000)/1000.
//   p25 = 900: nothing prints under 900 → nofill, 0.   p50 = 950: fills phase-1 03:00 (900), exits phase-1 20:00 at
//     1100 → (1100 − 22 − 950)/950.
//   Primary p25 − control = +2.00% every setup, every era; 48h/96h = −7.80% → signs disagree → no detectable edge.
// Item B is A with every high capped at 1010 (ask 1010 < BE 1021 → every B setup excluded). Item F is A sliding 1% a
// day, which the production regime reads falling at every origin (excluded, never scored). Item C is A at 96
// units a day (out of the universe). Items G0..G7 (≥1m, no low volume) carry the below-guide check: G0..G3 fall 1%
// a day from 6m under an 8m guide, G4..G7 sit flat at 2.5m on their guide → adjusted Δ = −1% exactly, every day; their
// ask equals their bid, so every big-ticket setup on them is excluded on BE. Item 500 is A ×2000 at 4 units/h: p50 bid
// 1.9m and p50 ask 2.22m at every phase; only a phase-0 origin sees a print under 1.9m (phase-1 03:00), exiting at
// 2.22m that evening. Origin days resolved at 13:00: pre 10 (the first block with a full volume window starts 30
// days before the boundary), post 25.
export function selftest() {
  const assert = (c, m) => { if (!c) throw new Error(`selftest: ${m}`); };
  const near = (a, b, m) => assert(a != null && Math.abs(a - b) < 1e-9, `${m}: ${a} ≠ ${b}`);
  const mkA = (fromDay, toDay, { capHi = null, lv = 1000, x = 1, slide = 0 } = {}) => {
    const s = [];
    for (let d = fromDay; d < toDay; d++) for (let h = 0; h < 24; h++) {
      const ph = mod(d - ERA_DAY, 3);
      let lo = 1000, hi = 1040;
      if (h === 3) lo = ph === 1 ? 900 : 950;
      if (h === 12 && ph === 0) lo = 1005;
      if (h === 16) lo = ph === 0 ? 990 : ph === 1 ? 980 : lo;
      if (h === 20) hi = ph === 1 ? 1120 : ph === 2 ? 1110 : 1100;
      if (capHi != null) hi = Math.min(hi, capHi);
      const f = x * Math.pow(1 - slide, d - fromDay);
      s.push({ ts: dayStartTs(d) + h * H, avgLowPrice: lo * f, avgHighPrice: hi * f, lowPriceVolume: lv, highPriceVolume: lv });
    }
    return s;
  };
  const mkG = (fromDay, toDay, p0, daily) => {
    const s = [];
    for (let d = fromDay; d < toDay; d++) for (let h = 0; h < 24; h++) {
      const ts = dayStartTs(d) + h * H, p = p0 * Math.pow(1 + daily, (ts - dayStartTs(fromDay)) / DAY);
      s.push({ ts, avgLowPrice: p, avgHighPrice: p, lowPriceVolume: 0, highPriceVolume: 1 });
    }
    return s;
  };
  const BIG = mkA(ERA_DAY - 60, ERA_DAY + 75, { lv: 4, x: 2000 });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'epl2-selftest-'));
  const scenario = (toDay, withGuides) => {
    const from = ERA_DAY - 60, items = [];
    for (let i = 0; i < 4; i++) items.push({ id: 100 + i, series: mkA(from, toDay) });
    items.push({ id: 200, series: mkA(from, toDay, { capHi: 1010 }) }, { id: 300, series: mkA(from, toDay, { lv: 4 }) }, { id: 500, series: mkA(from, toDay, { lv: 4, x: 2000 }) }, { id: 600, series: mkA(from, toDay, { slide: 0.01 }) });
    const dir = path.join(tmp, withGuides ? 'g' : 'none');
    fs.mkdirSync(dir, { recursive: true });
    if (withGuides) for (let i = 0; i < 8; i++) {
      const id = 400 + i, under = i < 4, series = mkG(from, toDay, under ? 6_000_000 : 2_500_000, under ? -0.01 : 0);
      items.push({ id, series });
      const pts = [{ id, price: under ? 8_000_000 : 2_500_000, volume: 1, timestamp: (dayStartTs(from) + 1) * 1000 }];
      fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify({ [id]: pts }));
    }
    return run(items, dayStartTs(toDay) - H + H, { guideDir: dir });
  };
  try {
    const long = scenario(ERA_DAY + 75, true).report;
    const at13 = long.eras.post;
    const c13 = long.counts[CFG.originHour];
    assert(c13.excluded > 0 && c13.falling === c13.excluded, `B excluded on BE, every F origin falling (${c13.excluded}, ${c13.falling})`);
    near(c13.excluded / c13.universe, 1 / 6, 'excluded share = B / (A×4 + B + F)');
    near(at13.point, 0.02, 'primary p25 − control (post)');
    near(long.eras.pre.point, 0.02, 'primary p25 − control (pre)');
    near(at13.ci.lo, 0.02, 'interval collapses on identical setups');
    assert(at13.items === 4 && at13.days === 25 && long.eras.pre.days === 10, `origin days: pre ${long.eras.pre.days}, post ${at13.days}`);
    for (const s of long.signs) near(s.point, -(1100 - 22 - 1000) / 1000, `sign check ${s.h}h ${s.era}`);
    assert(long.verdict.key === 'null', `verdict null when the sign checks disagree (got ${long.verdict.key})`);
    const a = long.arms.post;
    near(a.control.fill, 1, 'control fills'); near(a.control.bail, 1, 'control bails'); near(a.control.meanBail, -0.02, 'control bail net');
    near(a.p25.fill, 0, 'p25 never fills'); near(a.p25.ev, 0, 'unfilled nets 0');
    near(a.p50.win, 1, 'p50 exits'); near(a.p50.meanWin, (1100 - 22 - 950) / 950, 'p50 win net');
    near(a.control.driftBail, 0.02, 'control mid drift on bail: median mid 1020 over the 1000 fill');
    near(long.secondary.byEra[1].point, (1100 - 22 - 950) / 950 + 0.02, 'secondary p50 − control');
    const sx = (lo, hi, p) => ({ ci: { lo, hi, p } });
    assert(!secondarySignificant([sx(0.01, 0.02, 0.001), sx(-0.01, 0.02, 0.4)]) && !secondarySignificant([sx(0.01, 0.02, 0.001), sx(-0.02, -0.01, 0.001)]), 'the secondary needs both eras, one sign');
    assert(long.secondary.significant, 'p50 alone, uncorrected: significant when both eras exclude zero on one side');
    assert(long.descriptive.filter(x => x.label.startsWith('bottom-quarter')).every(x => x.n === 0), 'no A setup sits at its bottom quarter');
    assert(long.big.verdict === INSUFFICIENT, 'big-ticket: one item → fewer than 4 clusters → INSUFFICIENT DATA');
    assert(long.big.excluded === long.big.n - collectBig(500, BIG, dayStartTs(ERA_DAY + 75)).length, 'big-ticket: the G items (ask = bid) are all excluded on BE');
    let filled = 0;
    for (const r of collectBig(500, BIG, dayStartTs(ERA_DAY + 75))) {
      assert(!r.excluded && r.bid === 1_900_000 && r.ask === 2_220_000, 'big-ticket levels: p50 low 1.9m, p50 high 2.22m');
      if (r.r.status === 'censored') continue;
      if (mod(r.day - ERA_DAY, 3) === 0) { filled++; assert(r.r.status === 'exit', 'phase-0 origin fills at the phase-1 03:00 low and exits'); near(r.r.netFrac, (2_220_000 - 44_400 - 1_900_000) / 1_900_000, 'big-ticket win net'); }
      else assert(r.r.status === 'nofill', 'phase-1/2 origins never print under 1.9m in 24h');
    }
    assert(filled > 0 && long.big.win === filled && long.big.bail === 0, 'big-ticket aggregate counts the phase-0 wins');
    const g = long.guide.decides;
    for (const h of g.halves) near(h.point, -0.01, 'below-guide adjusted Δ');
    assert(g.win && g.sign < 0, 'below-guide interval excludes zero in both halves');
    const A = mkA(ERA_DAY - 60, ERA_DAY + 75), dA = ERA_DAY + 30, tA = dayStartTs(dA) + CFG.originHour * H;
    const poison = A.map(b => (b.ts >= tA ? { ...b, avgLowPrice: 1, avgHighPrice: 1e9 } : b));
    assert(JSON.stringify(levelsAt(A, dailyTable(A), dA, CFG.originHour)) === JSON.stringify(levelsAt(poison, dailyTable(poison), dA, CFG.originHour)), 'levels read nothing at or after t');
    assert(regimeAt(A, dA) === regimeAt(poison, dA), 'the regime reads nothing at or after t');
    const grid = f => [0, 1, 2, 3].flatMap(i => [0, 1, 2, 3].map(j => ({ id: i, day: j, res: { [CFG.exitH]: { p25: { status: 'exit', netFrac: f(i, j) }, control: { status: 'nofill', netFrac: 0 } } } })));
    const byDay = contrast(grid((i, j) => j / 100), 'p25', 'control'), byItem = contrast(grid(i => i / 100), 'p25', 'control');
    assert(byDay.ci.by === 'day' && byDay.ci.lo < 0.015 && byItem.ci.by === 'item' && byItem.ci.lo < 0.015, 'decides on the WIDER of day- and item-cluster');
    const gRow = (day, id, group, ret) => ({ id, day: ERA_DAY + day, group, ret });
    const unbalanced = [1, 3].flatMap(d => [gRow(d, 1, 'under', 0.1), gRow(d, 2, 'under', 0.1), gRow(d, 3, 'within', 0.1), gRow(d + 1, 4, 'under', 0), gRow(d + 1, 5, 'within', 0), gRow(d + 1, 6, 'within', 0)]);
    for (const h of guideReport(unbalanced).decides.halves) near(h.point, 0, 'below-guide return is market-adjusted per origin day (raw would read +3.33%)');
    // K: flat days (lows 1000, 03:00 = 950; highs 1040, 20:00 = 1100), then on grid day K0 the 11:00/12:00 lows are 900
    // (control 900 < uncapped p25 950), the next 03:00 prints 890 and that evening's 20:00 high 1120.
    const K0 = ERA_DAY + 30, mkK = to => {
      const out = [];
      for (let d = K0 - 60; d < to; d++) for (let h = 0; h < 24; h++) {
        let lo = h === 3 ? 950 : 1000, hi = h === 20 ? 1100 : 1040;
        if (d === K0 && (h === 11 || h === 12)) lo = 900;
        if (d === K0 + 1 && h === 3) lo = 890;
        if (d === K0 + 1 && h === 20) hi = 1120;
        out.push({ ts: dayStartTs(d) + h * H, avgLowPrice: lo, avgHighPrice: hi, lowPriceVolume: 1000, highPriceVolume: 1000 });
      }
      return out;
    };
    const k = collectPrimary(700, mkK(K0 + 3), dayStartTs(K0 + 3)).setups.find(x => x.day === K0 && x.hour === CFG.originHour);
    assert(k && k.control === 900 && k.deep.p25 === 900 && k.deep.p50 === 900 && k.bottomQ, 'depth capped at control; the cohort reads the uncapped p25');
    near(k.res[CFG.exitH].p25.netFrac - k.res[CFG.exitH].control.netFrac, 0, 'control < p25 ⇒ Δ = 0');
    assert(k.res[CFG.exitH].control.status === 'exit', 'K exits inside the covered 24h horizon');
    assert(k.res[48].control.status === 'censored' && k.res[48].p25.status === 'censored', 'an exit printed before the archive end is still censored when t + 72h is not covered');
    const kr = report({ primary: collectPrimary(700, mkK(K0 + 3), dayStartTs(K0 + 3)).setups, big: [], guide: null, counts: {} });
    const kc = kr.descriptive.find(x => x.label.endsWith('post') && x.label.startsWith('bottom-quarter'));
    near(kc.point, (1100 - 22 - 900) / 900, 'bottom-quarter cohort reports p25 own net');
    assert(kr.verdict.key === 'underpowered', 'one origin day is underpowered');
    assert(primaryVerdict({ eras: { pre: { ci: null }, post: { ci: { lo: 0.01, hi: 0.02 } } }, signs: [], postDays: 30 }).key === 'insufficient', 'a null interval is INSUFFICIENT DATA, never null');
    const gl = [1, 2, 3, 4, 5, 6, 7, 8].flatMap(dd => [0, 1, 2, 3, 4, 5, 6, 7].map(i => ({ id: i, day: ERA_DAY + dd, group: i < 4 ? 'under' : 'within', ret: i < 4 ? 0.01 : 0 })));
    assert(/OUTperforms .* no WARN/.test(guideReport(gl).verdict), 'under-guide outperforming proposes no WARN');
    assert(/WARN is proposed/.test(long.guide.verdict), 'under-guide underperforming proposes the WARN');
    assert(guideReport([]).verdict === INSUFFICIENT, 'no below-guide rows → INSUFFICIENT DATA');
    assert(frozenAt(' * FROZEN-AT: <to be filled>') === null && frozenAt('x\n * FROZEN-AT: abc1234. y') === 'abc1234', 'FROZEN-AT parse');
    assert(frozenCheck(' * FROZEN-AT: <to be filled>').state === 'placeholder', 'placeholder detected');
    assert(refuseRun({}, { state: 'placeholder' }) && refuseRun({ db: archive.DEFAULT_DB }, { state: 'placeholder' }) && !refuseRun({ db: 'x.sqlite' }, { state: 'placeholder' }) && !refuseRun({}, { state: 'matches' }), 'the real archive is refused only while unfrozen, by any path');
    const body = 'a\n * FROZEN-AT: <to be filled>. b\nc', frozenText = body.replace('<to be filled>', 'abc1234');
    assert(frozenCheck(frozenText, () => body.replace(/\n/g, '\r\n')).state === 'matches', 'only the FROZEN-AT line (and line endings) may differ');
    assert(frozenCheck(frozenText + 'd', () => body).state === 'DIFFERS', 'any other edit DIFFERS');
    const short = scenario(ERA_DAY + 20, false).report;
    assert(short.verdict.key === 'underpowered', `short archive → UNDERPOWERED (got ${short.verdict.key})`);
    assert(short.guide === null, 'no guide cache → skipped');
    const ci = (lo, hi) => ({ ci: { lo, hi }, point: (lo + hi) / 2 });
    const win = primaryVerdict({ eras: { pre: ci(0.01, 0.03), post: ci(0.005, 0.02) }, signs: [{ point: 0.01 }, { point: 0.02 }], postDays: 20 });
    assert(win.key === 'deep', 'deep wins when both eras exclude zero above and the signs agree');
    assert(primaryVerdict({ eras: { pre: ci(-0.03, -0.01), post: ci(-0.02, -0.01) }, signs: [{ point: -0.01 }], postDays: 25 }).key === 'control', 'control side');
    assert(primaryVerdict({ eras: { pre: ci(0.01, 0.03), post: ci(-0.01, 0.02) }, signs: [{ point: 0.01 }], postDays: 25 }).key === 'null', 'one era spans zero');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  console.log('join-entry-placement selftest: PASS');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  await main();
}
