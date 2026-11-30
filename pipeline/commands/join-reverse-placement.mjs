#!/usr/bin/env node
// @does Registered EPL2c test: relative reverse-flip timing vs the lane's rule, basket-adjusted
// @ask "run the EPL2c test" => [--json path]
// @read powered from 2027-02
/* join-reverse-placement.mjs — EPL2c, read-only over the 1h + 5m archive, on the EPL2a harness (placement.mjs).
 * FROZEN-AT: <to be filled>. A real-archive run refuses until this holds a sha; the output says whether this file
 *   and its dependencies (DEPS below) still match that commit.
 * PRE-REGISTERED RULE (copied from plans/PLAN-ENTRY-PLACEMENT.md, EPL2c):
 *   Arms, paired by origin: CUR = the lane's own rule (sell at the 2h band top, rebuy at the band floor, the 3%
 *     swing floor), reconstructed as in `reverse-gate-study.mjs`; REL = sell when the median of the last 3 readable
 *     hourly mids ≥ 1.05 × the trailing 7-day median mid (reference frozen at origin), list at that level, filled by
 *     a later avgHigh > S with volume ≥ 1 within 24h; rebuy bid 7% under the reference, within 14 days, else a forced
 *     rebuy at the median hourly mid of the final 24h. One primary cell; other k, j, H descriptive only.
 *   Outcome: r = (S − tax(S) − P_rebuy) / S, the cycle against holding. r_adj = r + R_basket, where R_basket is the
 *     leave-one-out equal-weight return of the ≥1m low-limit gear basket's daily median mid from the sell fill to
 *     the rebuy. r_adj decides; r is shown beside it.
 *   Universe: ≥1m low-limit gear, owned-items.json keeps as a stratum; Ben's real keep sells as a descriptive
 *     different-source check.
 *   Win: REL − CUR on r_adj > 0, interval (wider of day-cluster and 14-day moving-block) excluding zero in both eras.
 *     UNDERPOWERED (fewer than 8 independent 14-day blocks in an era) counts as null for the lane. Win → it sets the
 *     reverse lane's rule and rebuy depth (7%). Null → the lane is deleted at its decide-by. The gate is retired only
 *     if REL on gate-rejected shapes ≥ REL on passed shapes in both eras.
 *   AMENDED pre-data (`2026-11-30`, before any real-archive run of this script):
 *     (a) CUR needs the 5m archive (from `2026-07-09`), so the pre era spans 5 blocks at most and "8 blocks in both
 *     eras" could never hold — the rule would delete the lane by construction. The 8-block count applies to the post
 *     era only; both eras' intervals must still exclude zero.
 *     (b) REL − CUR > 0 can hold while REL itself does not beat holding (CUR losing, REL rarely acting). A WIN also
 *     needs REL's own per-origin r_adj interval above zero in the post era; otherwise neither beats holding → null.
 *     (c) While the post era is underpowered no post-era number is printed or saved (no peek before the decision).
 * PRIOR LOOKS at this archive (disclosed): `reverse-gate-study.mjs` ran on it first (rising shapes revert more than
 *   they continue; its junk single-hour forced-rebuy prints are why the plan's forced rebuy is median24). The gate
 *   check and the forced-rebuy rule were written after those were seen.
 * POST-HOC rule: anything added after FROZEN-AT is labelled POST-HOC in its output line and decides nothing. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as archive from '../lib/market/archive.mjs';
import { aggregate1hTo6h } from '../lib/market/archive-series.mjs';
import { scoreRoundTrip, restingFill, bailPrice, readableCut, lastSeen, median } from '../lib/market/placement.mjs';
import { pairedClusterCI } from '../lib/signal/cluster-ci.mjs';
import { frozenAt, frozenCheck, refuseRun } from '../lib/signal/frozen.mjs';
import { windowStats } from '../../js/windowread.mjs';
import { termStructure } from '../../js/termstructure.mjs';
import { computeQuote } from '../../js/quotecore.js';
import { reverseFlipGate, invertedRegimeGate, REVERSE_MIN_SWING_PCT } from '../../js/reverseflip.mjs';
import { tax } from '../../js/money-math.js';
import { parseArgs } from '../lib/render/cli.mjs';

/* INTERPRETATIONS (plan-silent details, fixed before the first run):
 *   clock: the process runs at TZ Etc/GMT+8, so production code's local-time day cuts fall on the fixed UTC−8 days
 *     used everywhere here, on any machine (production itself cut at UTC−7 until 11-01).
 *   origins: every item at 01/07/13/19 fixed UTC−8, from `2026-07-10` (the first whole day of 5m); an origin is
 *     scored only when both arms can read their levels and t + 24h + 14d is covered.
 *   CUR: the reverse-gate study's shapeAt/quoteAt; S = optSell ?? quickSell; surfaced iff the regime gate and the
 *     non-regime gate both ≠ reject; rebuy B = floor(S × (1 − 3%)): "the band floor, the 3% swing floor" is read as
 *     the lane's 3% lap, as the gate study did (a band floor above break-even would make CUR's cycle a loss by
 *     construction). Not surfaced → holds (r = 0).
 *   REL: mid = (avgHigh + avgLow)/2 of an hourly bucket with both; the last 3 readable mids, the newest within 2h;
 *     reference = the median mid over the 7 days before the origin hour, needing half the hours; "that level" = the
 *     median of the 3 mids that met the trigger, rounded; B = floor(0.93 × reference). Not triggered → holds.
 *   both arms: the harness (strict, volume ≥ 1, median24 forced rebuy); a sale that never fills nets 0.
 *   R_basket: daily median mid on the fixed UTC−8 days of the fill and of the rebuy (a forced rebuy: the window end);
 *     the basket is the broad universe (owned keeps outside it are not in it), items missing either day are skipped.
 *   blocks = floor(span of resolved origin days in the era / 14).
 *   gate check: among REL-triggered origins, mean r_adj where the production regime gate rejects the shape (rising,
 *     elevated) vs where it does not; point estimates, as written. It applies only alongside a WIN.
 *   descriptive cells (decide nothing): k 1.03 / j 0.95; k 1.08 / j 0.90; H 7d; each vs CUR. The owned stratum. */
process.env.TZ = 'Etc/GMT+8';
const H = 3600, DAY = 86400, OFF = 8 * H;
export const CFG = Object.freeze({
  hours: [1, 7, 13, 19], startKey: '2026-07-10', sellH: 24, rebuyH: 336, k: 1.05, j: 0.93,
  refDays: 7, minRefCover: 0.5, maxMidAgeH: 2, blockDays: 14, minBlocks: 8, iters: 4000,
  uni: { limitMax: 70, minMid: 1_000_000, minCover: 0.5 },
  desc: [{ name: 'REL k1.03 j0.95', k: 1.03, j: 0.95, h: 336 }, { name: 'REL k1.08 j0.90', k: 1.08, j: 0.90, h: 336 }, { name: 'REL H7d', k: 1.05, j: 0.93, h: 168 }],
});
export const SEED = 20261130;
export const dayIdx = ts => Math.floor((ts - OFF) / DAY);
export const dayStartTs = d => d * DAY + OFF;
const keyDay = k => Date.parse(`${k}T00:00:00Z`) / 1000 / DAY;
export const ERA_DAY = keyDay('2026-09-30');
export const START_DAY = keyDay(CFG.startKey);
const eraOf = d => (d < ERA_DAY ? 'pre' : 'post');
const mean = xs => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const midOf = b => (b.avgHighPrice != null && b.avgLowPrice != null ? (b.avgHighPrice + b.avgLowPrice) / 2 : null);

/* ---- REL levels: the last 3 readable mids and the trailing 7-day median mid, nothing at or after t ---- */
export function relLevels(series, t) {
  const cut = readableCut(series, t), h0 = Math.floor(t / H) * H, mids = [], ref = [];
  for (let i = cut - 1; i >= 0 && mids.length < 3; i--) { const m = midOf(series[i]); if (m != null) mids.push({ ts: series[i].ts, m }); }
  if (mids.length < 3 || mids[0].ts < t - CFG.maxMidAgeH * H) return null;
  for (let i = cut - 1; i >= 0 && series[i].ts >= h0 - CFG.refDays * DAY; i--) { const m = midOf(series[i]); if (m != null) ref.push(m); }
  if (ref.length < CFG.refDays * 24 * CFG.minRefCover) return null;
  return { mid3: median(mids.map(x => x.m)), ref: median(ref), asOf: mids[0].ts };
}
export const relDecision = (lv, k = CFG.k, j = CFG.j) => (lv.mid3 >= k * lv.ref ? { act: true, S: Math.round(lv.mid3), B: Math.floor(j * lv.ref) } : { act: false });

/* ---- CUR: the lane's production read at t (reverse-gate-study.mjs recipe; h1/m5 rows carry `timestamp`) ---- */
const lowerBound = (a, ts) => { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m].timestamp < ts) lo = m + 1; else hi = m; } return lo; };
function shapeAt(h1, t) {
  const slice = h1.slice(lowerBound(h1, t - 365 * H), lowerBound(h1, t - H + 1));
  if (!slice.length) return 'unknown';
  const ws = windowStats(slice, { nights: 28, wStart: 0, wEnd: 0, now: new Date(t * 1000) });
  if (!ws || !ws.days || ws.days.length < 6) return 'unknown';
  const N = ws.days.length;
  const series = ws.days.map(([, n], i) => ({ ts: t - (N - 1 - i) * DAY, mid: n.low != null && n.hi != null ? (n.low + n.hi) / 2 : n.low ?? n.hi }));
  const rich = termStructure(series, { now: t });
  return rich && rich.hasData !== false && rich.trajectory ? rich.trajectory.shape : 'unknown';
}
function quoteAt(h1, m5, t) {
  const j1 = lowerBound(m5, t - 300 + 1);
  let lt = null;
  for (let k = j1 - 1; k >= 0 && m5[k].timestamp > t - 6 * H; k--) {
    const r = m5[k];
    lt ||= { high: null, low: null, highTime: null, lowTime: null };
    if (lt.high == null && r.avgHighPrice != null) { lt.high = r.avgHighPrice; lt.highTime = r.timestamp; }
    if (lt.low == null && r.avgLowPrice != null) { lt.low = r.avgLowPrice; lt.lowTime = r.timestamp; }
    if (lt.high != null && lt.low != null) break;
  }
  if (!lt || lt.high == null || lt.low == null) return null;
  const ts5m = m5.slice(lowerBound(m5, t - 2 * H + 1), j1);
  const ts6h = aggregate1hTo6h(h1.slice(lowerBound(h1, t - 90 * DAY), lowerBound(h1, dayStartTs(dayIdx(t)))));
  const last24 = h1.slice(lowerBound(h1, t - 24 * H), lowerBound(h1, t - H + 1));
  const vol24 = { highPriceVolume: last24.reduce((s, r) => s + (r.highPriceVolume || 0), 0), lowPriceVolume: last24.reduce((s, r) => s + (r.lowPriceVolume || 0), 0) };
  const row = computeQuote({ latest: lt, ts5m, ts6h, vol24, guide: null, limit: null, held: true, now: t * 1000 });
  const sellRef = row.optSell ?? row.quickSell ?? null, rebuyRef = row.optBuy ?? row.quickBuy ?? null;
  if (sellRef == null || rebuyRef == null) return null;
  return { sellRef, rebuyRef, sellLegVol: vol24.highPriceVolume, rebuyLegVol: vol24.lowPriceVolume };
}
/* → { shape, regimeReject, surfaced, S, B, asOf } | null when the lane cannot quote at t. */
export function curDecide(q, shape, t) {
  const regime = invertedRegimeGate(shape === 'unknown' ? null : shape).decision;
  const ok = reverseFlipGate({ ...q, trajectory: 'flat' }).decision !== 'reject';
  const S = q.sellRef;
  return { shape, regimeReject: regime === 'reject', surfaced: ok && regime !== 'reject', S, B: Math.floor(S * (1 - REVERSE_MIN_SWING_PCT)), asOf: t - 300 };
}
export function curAtProd(h1, m5, t) {
  const q = quoteAt(h1, m5, t);
  return q ? curDecide(q, shapeAt(h1, t), t) : null;
}

/* ---- scoring ---- */
const HOLD = Object.freeze({ status: 'hold', netFrac: 0, fillTs: null, exitTs: null });
function scoreSell(series, t, S, B, asOf, h, nowSec) {
  const r = scoreRoundTrip(series, t, { legs: [{ side: 'sell', price: S, windowH: CFG.sellH, asOf }, { price: B, windowH: h, asOf }], fill: { strict: true, minVol: 1 }, bail: { mode: 'median24' }, clampBE: false, cover: true, nowSec });
  return r.status === 'censored' ? null : { status: r.status, netFrac: r.netFrac, fillTs: r.fillTs, exitTs: r.exitTs, S, B };
}

/* Every origin for one item: { id, day, hour, era, owned, broad, shape, regimeReject, arms: { name: result | null } }. */
export function collectItem({ id, h1, m5 = [], owned = false, broad = true }, nowSec, { start = START_DAY, curAt = curAtProd } = {}) {
  const rows = [], counts = { origins: 0, uncovered: 0, noRel: 0, noCur: 0 };
  if (!h1.length) return { rows, counts };
  const m5rows = typeof m5 === 'function' ? m5() : m5, seen = lastSeen(nowSec), maxH = Math.max(CFG.rebuyH, ...CFG.desc.map(c => c.h));
  for (let d = Math.max(start, dayIdx(h1[0].ts)); d <= dayIdx(h1[h1.length - 1].ts); d++) for (const hour of CFG.hours) {
    const t = dayStartTs(d) + hour * H;
    counts.origins++;
    if (t + (CFG.sellH + maxH) * H > seen) { counts.uncovered++; continue; }
    const lv = relLevels(h1, t);
    if (!lv) { counts.noRel++; continue; }
    const cur = curAt(h1, m5rows, t);
    if (!cur) { counts.noCur++; continue; }
    const arms = { CUR: cur.surfaced ? scoreSell(h1, t, cur.S, cur.B, cur.asOf, CFG.rebuyH, nowSec) : HOLD };
    for (const c of [{ name: 'REL', k: CFG.k, j: CFG.j, h: CFG.rebuyH }, ...CFG.desc]) {
      const dec = relDecision(lv, c.k, c.j);
      arms[c.name] = dec.act ? scoreSell(h1, t, dec.S, dec.B, lv.asOf, c.h, nowSec) : HOLD;
    }
    rows.push({ id, day: d, hour, era: eraOf(d), owned, broad, shape: cur.shape, regimeReject: cur.regimeReject, relActed: arms.REL !== HOLD, arms });
  }
  return { rows, counts };
}

/* ---- the gear basket ---- */
export function dailyMedMid(series) {
  const by = new Map();
  for (const b of series) { const m = midOf(b); if (m == null) continue; const d = dayIdx(b.ts); (by.get(d) || by.set(d, []).get(d)).push(m); }
  return new Map([...by].map(([d, xs]) => [d, median(xs)]));
}
/* (id, d0, d1) → the leave-one-out mean of dm[d1]/dm[d0] − 1 over the basket, or null with no other member. */
export function basketFn(tables) {
  const cache = new Map();
  return (id, d0, d1) => {
    const key = `${d0}:${d1}`;
    let c = cache.get(key);
    if (!c) {
      c = { sum: 0, n: 0, own: new Map() };
      for (const [j, t] of tables) { const a = t.get(d0), b = t.get(d1); if (a > 0 && b != null) { const r = b / a - 1; c.sum += r; c.n++; c.own.set(j, r); } }
      cache.set(key, c);
    }
    const own = c.own.get(id), n = c.n - (own != null ? 1 : 0);
    return n > 0 ? (c.sum - (own ?? 0)) / n : null;
  };
}
/* Adds R and radj to every arm result; a sold cycle without a basket return becomes null (dropped, counted). */
export function applyBasket(rows, basket) {
  let noBasket = 0;
  for (const r of rows) for (const k of Object.keys(r.arms)) {
    const a = r.arms[k];
    if (!a) continue;
    if (a.status === 'hold' || a.status === 'nofill') { r.arms[k] = { ...a, R: 0, radj: 0 }; continue; }
    const R = basket(r.id, dayIdx(a.fillTs), dayIdx(a.exitTs));
    if (R == null) { r.arms[k] = null; noBasket++; continue; }
    r.arms[k] = { ...a, R, radj: a.netFrac + R };
  }
  return noBasket;
}

/* ---- statistics ---- */
const span = rows => { let lo = Infinity, hi = -Infinity; for (const r of rows) { if (r.day < lo) lo = r.day; if (r.day > hi) hi = r.day; } return rows.length ? { lo, D: hi - lo + 1 } : null; };
export const blocksOf = rows => { const s = span(rows); return s ? Math.floor(s.D / CFG.blockDays) : 0; };
function dayCI(rows, val) {
  const c = pairedClusterCI(rows.map(r => ({ rec: { itemId: r.day }, per: { A: { edgeFrac: val(r) }, Z: { edgeFrac: 0 } } })), 'A', 'Z', { iters: CFG.iters, seed: SEED });
  return c && { lo: c.lo, hi: c.hi, p: c.p };
}
/* Moving-block bootstrap over calendar days: ceil(D / block) blocks of `block` consecutive days, per-day sums kept. */
export function movingBlockCI(rows, val, { block = CFG.blockDays, iters = CFG.iters, seed = SEED } = {}) {
  const s = span(rows);
  if (!s || s.D < block) return null;
  const sum = new Float64Array(s.D), n = new Float64Array(s.D);
  for (const r of rows) { sum[r.day - s.lo] += val(r); n[r.day - s.lo]++; }
  const nb = Math.ceil(s.D / block), starts = s.D - block + 1, out = [];
  let x = seed >>> 0;
  const rnd = () => { x = (x * 1664525 + 1013904223) >>> 0; return x / 4294967296; };
  for (let i = 0; i < iters; i++) {
    let S = 0, N = 0;
    for (let k = 0; k < nb; k++) { const st = Math.floor(rnd() * starts); for (let j = st; j < st + block; j++) { S += sum[j]; N += n[j]; } }
    if (N) out.push(S / N);
  }
  if (out.length < iters / 4) return null;
  out.sort((a, b) => a - b);
  const below = out.filter(v => v <= 0).length, above = out.filter(v => v >= 0).length;
  return { lo: out[Math.floor(out.length * 0.025)], hi: out[Math.floor(out.length * 0.975)], p: Math.min(1, (2 * Math.min(below, above)) / out.length) };
}
export const wider = (day, blk) => (!day || !blk ? null : blk.hi - blk.lo >= day.hi - day.lo ? { ...blk, by: '14d-block' } : { ...day, by: 'day' });
const summary = (rows, val) => {
  const day = dayCI(rows, val), blk = movingBlockCI(rows, val);
  return { n: rows.length, days: new Set(rows.map(r => r.day)).size, items: new Set(rows.map(r => r.id)).size, blocks: blocksOf(rows), point: mean(rows.map(val)), day, blk, ci: wider(day, blk) };
};
/* Paired a − b on r_adj over origins where both arms resolved. */
export function contrast(rows, a, b) {
  const ok = rows.filter(r => r.arms[a] && r.arms[b]);
  return { a, b, dropped: rows.length - ok.length, ...summary(ok, r => r.arms[a].radj - r.arms[b].radj) };
}
export const INSUFFICIENT = 'INSUFFICIENT DATA — no claim';
/* The first archive end at which the post era can span minBlocks: the first origin of day ERA + 14·8 − 1, plus 24h + 14d. */
export const POWERED_FROM = new Date(dayStartTs(ERA_DAY + CFG.blockDays * CFG.minBlocks - 1) * 1000 + (CFG.hours[0] + CFG.sellH + CFG.rebuyH) * H * 1000).toISOString().slice(0, 13) + 'h UTC';
export function primaryVerdict({ pre, post, relPost }) {
  if (post.blocks < CFG.minBlocks) return { key: 'underpowered', text: `UNDERPOWERED — the post era spans ${post.blocks} of ${CFG.minBlocks} 14-day blocks (archive end ≥ ${POWERED_FROM} is needed): no claim, no post-era number shown; counts as null for the lane at its decide-by unless a powered re-run wins` };
  if (!post.ci || !pre.ci || !relPost?.ci) return { key: 'insufficient', text: INSUFFICIENT };
  if (post.ci.lo > 0 && pre.ci.lo > 0) {
    if (relPost.ci.lo > 0) return { key: 'win', text: "WIN — REL beats CUR and holding on r_adj: REL sets the reverse lane's rule and its 7% rebuy depth" };
    return { key: 'neither', text: 'REL beats CUR but not holding — a null for the lane: deleted at its decide-by' };
  }
  if (post.ci.hi < 0 && pre.ci.hi < 0) return { key: 'cur', text: 'CUR beats REL — REL is not adopted; a null for the lane: deleted at its decide-by' };
  return { key: 'null', text: 'no detectable edge — a null for the lane: deleted at its decide-by' };
}
/* The gate-retirement check: REL r_adj on regime-rejected vs passed shapes, per era; retire iff ≥ in both. */
export function gateCheck(rows) {
  const eras = {};
  for (const era of ['pre', 'post']) {
    const x = rows.filter(r => r.era === era && r.relActed && r.arms.REL);
    const rej = x.filter(r => r.regimeReject), pass = x.filter(r => !r.regimeReject);
    eras[era] = { nRej: rej.length, nPass: pass.length, rej: mean(rej.map(r => r.arms.REL.radj)), pass: mean(pass.map(r => r.arms.REL.radj)) };
  }
  const retire = ['pre', 'post'].every(e => eras[e].rej != null && eras[e].pass != null && eras[e].rej >= eras[e].pass);
  return { eras, retire };
}
function armStats(rows, k) {
  const ok = rows.filter(r => r.arms[k]), acted = ok.filter(r => r.arms[k].status !== 'hold');
  const sold = acted.filter(r => r.arms[k].status === 'exit' || r.arms[k].status === 'bail');
  const rate = (a, b) => (b.length ? a.length / b.length : null);
  return {
    n: ok.length, act: rate(acted, ok), sold: rate(sold, acted), rebought: rate(sold.filter(r => r.arms[k].status === 'exit'), sold),
    r: mean(sold.map(r => r.arms[k].netFrac)), R: mean(sold.map(r => r.arms[k].R)), radjSold: mean(sold.map(r => r.arms[k].radj)),
    own: summary(ok, r => r.arms[k].radj),
  };
}
export function report(rows, counts = {}) {
  const by = era => rows.filter(r => r.era === era && r.broad);
  const eras = { pre: contrast(by('pre'), 'REL', 'CUR'), post: contrast(by('post'), 'REL', 'CUR') };
  const arms = Object.fromEntries(['pre', 'post'].map(e => [e, Object.fromEntries(['CUR', 'REL'].map(k => [k, armStats(by(e), k)]))]));
  const desc = CFG.desc.flatMap(c => ['pre', 'post'].map(e => ({ label: `${c.name} − CUR, ${e}`, ...contrast(by(e), c.name, 'CUR') })));
  const owned = ['pre', 'post'].map(e => ({ label: `owned keeps REL − CUR, ${e}`, ...contrast(rows.filter(r => r.era === e && r.owned), 'REL', 'CUR') }));
  const verdict = primaryVerdict({ ...eras, relPost: arms.post.REL.own });
  const out = { eras, verdict, gate: gateCheck(rows.filter(r => r.broad)), arms, desc, owned, counts, suppressed: verdict.key === 'underpowered' };
  return out.suppressed ? suppressPost(out) : out;
}
/* No post-era number leaves the run while the post era is underpowered. */
function suppressPost(r) {
  const keepPre = x => !x.label.endsWith('post');
  return { ...r, eras: { pre: r.eras.pre, post: { blocks: r.eras.post.blocks } }, arms: { pre: r.arms.pre },
    desc: r.desc.filter(keepPre), owned: r.owned.filter(keepPre), gate: { eras: { pre: r.gate.eras.pre }, retire: false } };
}

/* The whole run over { id, h1, m5, owned, broad } items (h1 rows carry ts and timestamp). */
export function run(items, nowSec, { start = START_DAY, curAt = curAtProd, basketTables = null } = {}) {
  const rows = [], counts = { items: 0, origins: 0, uncovered: 0, noRel: 0, noCur: 0, noBasket: 0 }, tables = basketTables || new Map();
  for (const it of items) {
    counts.items++;
    if (!basketTables && it.broad) tables.set(it.id, dailyMedMid(it.h1));
    const c = collectItem(it, nowSec, { start, curAt });
    rows.push(...c.rows);
    for (const k of Object.keys(c.counts)) counts[k] += c.counts[k];
  }
  counts.noBasket = applyBasket(rows, basketFn(tables));
  return { rows, report: report(rows, counts) };
}

/* ---- rendering ---- */
const pct = v => (v == null || Number.isNaN(v) ? '—' : `${v >= 0 ? '+' : ''}${(v * 100).toFixed(2)}%`);
const rate = v => (v == null ? '—' : `${(v * 100).toFixed(0)}%`);
const ciTxt = c => (!c ? 'no interval' : `[${pct(c.lo)}, ${pct(c.hi)}]${c.by ? ` by ${c.by}` : ''} p=${c.p === 0 ? '<0.001' : c.p.toFixed(3)}`);
const line = (label, c) => `  ${label.padEnd(34)} ${pct(c.point).padStart(8)}  ${ciTxt(c.ci)}  n=${c.n} days=${c.days} items=${c.items} blocks=${c.blocks}${c.dropped ? ` (${c.dropped} dropped)` : ''}`;
export function render(r, meta) {
  const L = [];
  L.push(`EPL2c reverse-flip placement — archive to ${meta.archiveEnd}, ${meta.items} items (${meta.broad} broad, ${meta.owned} owned keeps).`);
  const fz = meta.frozen;
  if (fz) {
    L.push(`FROZEN-AT ${fz.sha ?? 'placeholder'}: ${fz.state === 'placeholder' ? `not frozen${meta.db ? ' (--db run)' : ''}` : fz.state === 'unverified' ? 'unverified (git unavailable)' : fz.state === 'unknown-sha' ? 'that sha is not a commit here' : `this file ${fz.state === 'matches' ? 'matches' : 'DIFFERS from'} that commit`}.`);
    if (fz.deps && fz.deps.length) L.push(`  ⚠ dependencies DIFFER from that commit: ${fz.deps.join(', ')} — the numbers below are POST-HOC.`);
    if (fz.sha && fz.deps == null) L.push('  ⚠ dependencies unchecked (git unavailable).');
    if (meta.postHoc) L.push('  ⚠ --post-hoc run: nothing below decides.');
  }
  const c = r.counts;
  L.push(`Origins ${c.origins}: ${c.uncovered} not yet covered, ${c.noRel} without REL levels, ${c.noCur} without a CUR quote; ${c.noBasket} arm results dropped without a basket return.`);
  L.push('', 'PRIMARY — REL − CUR, mean r_adj per origin (broad universe; an arm that holds nets 0)');
  L.push(line('pre', r.eras.pre), r.suppressed ? '  post                               (suppressed while underpowered)' : line('post (8-block power)', r.eras.post));
  L.push(`  VERDICT: ${r.verdict.text}`);
  const g = r.gate;
  L.push('', `Gate check (applies only with a WIN): REL r_adj on regime-rejected vs passed shapes — ${Object.keys(g.eras).map(e => `${e} ${pct(g.eras[e].rej)} (n=${g.eras[e].nRej}) vs ${pct(g.eras[e].pass)} (n=${g.eras[e].nPass})`).join('; ')} → ${g.retire ? 'retire the gate' : 'keep the gate'}`);
  L.push('', 'Per arm (descriptive): act rate, sale fill rate, rebuy rate | mean r, R_basket, r_adj on sold cycles | mean r_adj per origin');
  for (const e of Object.keys(r.arms)) for (const k of ['CUR', 'REL']) {
    const a = r.arms[e][k];
    L.push(`  ${`${k} ${e}`.padEnd(9)} act ${rate(a.act).padStart(4)}  sold ${rate(a.sold).padStart(4)}  rebought ${rate(a.rebought).padStart(4)} | r ${pct(a.r)}  R ${pct(a.R)}  r_adj ${pct(a.radjSold)} | per origin ${pct(a.own.point)} ${ciTxt(a.own.ci)}`);
  }
  L.push('', 'Descriptive cells and the owned stratum (decide nothing)');
  for (const d of [...r.desc, ...r.owned]) L.push(line(d.label, d));
  if (meta.real) {
    L.push('', "Ben's real keep sells (different source, descriptive): REL trigger ratio at the sale, r (actual rebuy, else 0.97·S / forced at 14d), R_basket, r_adj");
    for (const x of meta.real) L.push(`  ${x.date}  ${String(x.name).slice(0, 26).padEnd(26)} S ${String(x.S).padStart(11)}  mid3/ref ${x.ratio == null ? '—' : x.ratio.toFixed(3)}  r ${pct(x.r)}  R ${pct(x.R)}  r_adj ${pct(x.radj)}  ${x.src}`);
  }
  return L.join('\n');
}

/* ---- the real keep sells: positions.json closed banked/keepRoundTrip + settled shorts ---- */
export function realSells(positions, seriesOf, basket, nowSec, names = {}) {
  const out = [], src = [];
  for (const c of positions.closed || []) if ((c.banked === true || c.keepRoundTrip) && c.sellEach >= 1_000_000) src.push({ id: c.itemId, S: c.sellEach, t: c.sellTs, rebuy: c.keepRoundTrip ? { px: c.buyEach, ts: c.buyTs } : null, src: c.keepRoundTrip ? 'rebought' : 'banked close' });
  for (const s of positions.settled || []) src.push({ id: s.itemId, S: s.sellEach, t: s.sellTs, rebuy: null, src: `settled ${s.reason}` });
  for (const x of src.sort((a, b) => a.t - b.t)) {
    const series = seriesOf(x.id), hb = Math.floor(x.t / H) * H, lv = series.length ? relLevels(series, hb + H) : null;
    let px = x.rebuy?.px ?? null, ts = x.rebuy?.ts ?? null;
    if (px == null && series.length) {
      const f = restingFill(series, hb, Math.floor(x.S * (1 - REVERSE_MIN_SWING_PCT)), { side: 'buy', windowH: CFG.rebuyH, nowSec });
      if (f.status === 'filled') ({ price: px, ts } = f);
      else if (f.status === 'unfilled') { px = bailPrice(series, hb, CFG.rebuyH, 'median24', { exitSide: 'buy' }); ts = hb + CFG.rebuyH * H; }
    }
    const r = px == null ? null : (x.S - tax(x.S) - px) / x.S, R = ts == null ? null : basket(x.id, dayIdx(x.t), dayIdx(ts));
    out.push({ t: x.t, date: new Date(x.t * 1000).toISOString().slice(0, 10), name: names[x.id] ?? x.id, S: x.S, ratio: lv ? lv.mid3 / lv.ref : null, r, R, radj: r != null && R != null ? r + R : null, src: x.src });
  }
  return out;
}

/* ---- main ---- */
const SELF = fileURLToPath(import.meta.url), ROOT = fileURLToPath(new URL('../../', import.meta.url));
export const DEPS = ['pipeline/lib/market/placement.mjs', 'pipeline/lib/market/archive-series.mjs', 'pipeline/lib/signal/cluster-ci.mjs', 'pipeline/lib/signal/frozen.mjs',
  'js/forward-reach.mjs', 'js/windowread.mjs', 'js/termstructure.mjs', 'js/quotecore.js', 'js/reverseflip.mjs', 'js/money-math.js',
  'js/money-format.js', 'pipeline/lib/market/archive.mjs', 'pipeline/lib/render/cli.mjs'];
const check = () => frozenCheck({ text: fs.readFileSync(SELF, 'utf8'), rel: 'pipeline/commands/join-reverse-placement.mjs', deps: DEPS, root: ROOT });
const readJson = (f, dflt) => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8')); } catch { return dflt; } };
const withTimestamp = rows => rows.map(r => ({ ts: r.ts, timestamp: r.ts, avgHighPrice: r.avgHighPrice, avgLowPrice: r.avgLowPrice, highPriceVolume: r.highPriceVolume, lowPriceVolume: r.lowPriceVolume }));

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.selftest) { selftest(); return; }
  const frozen = check();
  if (args.db && !fs.existsSync(String(args.db))) {
    console.error(`join-reverse-placement: refused — --db ${args.db} is not a file.`);
    process.exitCode = 2;
    return;
  }
  if (refuseRun(args, frozen, archive.DEFAULT_DB)) {
    console.error(`join-reverse-placement: refused — FROZEN-AT is ${frozen.state}${frozen.deps?.length ? `, dependencies differ (${frozen.deps.join(', ')})` : frozen.sha && !frozen.deps ? ', dependencies unchecked' : ''}. Freeze the reviewed script first; --post-hoc runs anyway and labels the output. (--selftest and --db <synthetic archive> are allowed.)`);
    process.exitCode = 2;
    return;
  }
  const db = archive.open(args.db || archive.DEFAULT_DB, { readonly: true });
  const q = sql => db.db.prepare(sql).get().m;
  const last = q("SELECT MAX(ts) AS m FROM buckets WHERE grain = '1h'"), first = q("SELECT MIN(ts) AS m FROM buckets WHERE grain = '1h'");
  const nowSec = last + H, hours = (last - first) / H;
  const mapping = readJson('pipeline/.cache/mapping.cache.json', {});
  if (!Object.keys(mapping).length) throw new Error('join-reverse-placement: pipeline/.cache/mapping.cache.json is missing or empty; refusing to report a universe of zero');
  const owned = new Set((readJson('owned-items.json', {}).items || []).filter(i => i.classification === 'keep').map(i => i.id));
  const cands = new Set([...Object.entries(mapping).filter(([, m]) => m && m.limit != null && m.limit <= CFG.uni.limitMax).map(([id]) => Number(id)), ...owned]);
  const items = [], tables = new Map(), h1Of = new Map();
  for (const id of cands) {
    const h1 = withTimestamp(db.seriesFor(id, '1h'));
    if (!h1.length) continue;
    const broad = h1.length >= CFG.uni.minCover * hours && (median(h1.map(midOf).filter(v => v != null)) ?? 0) >= CFG.uni.minMid;
    if (!broad && !owned.has(id)) continue;
    if (broad) tables.set(id, dailyMedMid(h1));
    h1Of.set(id, h1);
    items.push({ id, h1, m5: () => withTimestamp(db.seriesFor(id, '5m', { from: dayStartTs(START_DAY) - 2 * DAY })), owned: owned.has(id), broad });
    if (args.items && items.length >= Number(args.items)) break;
  }
  const { rows, report: r } = run(items, nowSec, { basketTables: tables });
  const names = Object.fromEntries(Object.entries(mapping).map(([id, m]) => [id, m?.name]));
  const seriesOf = id => h1Of.get(id) ?? withTimestamp(db.seriesFor(id, '1h'));
  const real = realSells(readJson('positions.json', {}), seriesOf, basketFn(tables), nowSec, names).filter(x => !r.suppressed || x.t < dayStartTs(ERA_DAY));
  const meta = { archiveEnd: new Date(last * 1000).toISOString(), items: items.length, broad: items.filter(i => i.broad).length, owned: items.filter(i => i.owned).length, frozen, db: args.db || null, postHoc: !!args['post-hoc'], real };
  console.log(render(r, meta));
  if (typeof args.json === 'string') fs.writeFileSync(args.json, JSON.stringify({ meta, ...r, rows: r.suppressed ? rows.filter(x => x.era === 'pre') : rows }, null, 1));
}

/* ---- selftest: a synthetic market end to end, every expectation hand-computed ----
 * Item X: hourly lows 990 / highs 1010 (mid 1000), 10 units a side; on a spike day (day − era ≡ 0 mod 10) hours
 * 07–16 print 1089 / 1111 (mid 1100); on a dip day (≡ 5) 03:00 prints a 900 low. A spike day's 13:00 origin reads mids
 * 1100 ×3 against a 7-day median 1000 → REL triggers: S 1100, B 930; it sells at 14:00 (1111 > 1100) and rebuys at
 * the dip-day 03:00 (900 < 930): r = (1100 − 22 − 930)/1100. No other origin triggers (07:00 reads 04–06; 19:00 reads
 * 1100/1000/1000). The CUR stub surfaces only that origin at S 1100, B floor(0.97·1100) = 1067: it rebuys at 17:00
 * (990): r = (1100 − 22 − 1067)/1100. A spike day's median mid stays 1000 (10 of 24 hours), so R_basket = 0. */
export function selftest() {
  const assert = (c, m) => { if (!c) throw new Error(`selftest: ${m}`); };
  const near = (a, b, m) => assert(a != null && Math.abs(a - b) < 1e-9, `${m}: ${a} ≠ ${b}`);
  const ph = d => ((d - ERA_DAY) % 10 + 10) % 10;
  const mkX = (from, to, { dip = true, spike = true, shiftBack = false } = {}) => {
    const s = [];
    for (let d = from; d < to; d++) for (let h = 0; h < 24; h++) {
      let lo = 990, hi = 1010;
      if (spike && ph(d) === 0 && h >= 7 && h <= 16) { lo = 1089; hi = 1111; }
      if (dip && ph(d) === 5 && h === 3) lo = 900;
      if (shiftBack && d < shiftBack) { lo *= 2; hi *= 2; }
      const ts = dayStartTs(d) + h * H;
      s.push({ ts, timestamp: ts, avgLowPrice: lo, avgHighPrice: hi, lowPriceVolume: 10, highPriceVolume: 10 });
    }
    return s;
  };
  const isSpike13 = t => { const d = dayIdx(t); return ph(d) === 0 && t - dayStartTs(d) === 13 * H; };
  const stub = (S, B) => (h1, m5, t) => ({ shape: 'flat', regimeReject: false, surfaced: isSpike13(t), S, B, asOf: t - H });
  const from = ERA_DAY - 70, start = ERA_DAY - 62;
  // item 99 (flat, an owned keep outside the broad universe) must never reach the primary.
  const scenario = (toDay, curAt) => run([...[0, 1, 2, 3].map(i => ({ id: 10 + i, h1: mkX(from, toDay), broad: true })), { id: 99, h1: mkX(from, toDay, { spike: false, dip: false }), broad: false, owned: true }], dayStartTs(toDay), { start, curAt }).report;
  const rRel = (1100 - 22 - 930) / 1100, rCur = (1100 - 22 - 1067) / 1100;

  const win = scenario(ERA_DAY + 140, stub(1100, 1067));
  // post: origin days ERA..ERA+124 (an origin needs t + 360h covered), 13 spike days; pre: 62 days, 6 spike days.
  near(win.eras.post.point, (rRel - rCur) * 13 / (125 * 4), 'post REL − CUR');
  near(win.eras.pre.point, (rRel - rCur) * 6 / (62 * 4), 'pre REL − CUR');
  assert(win.eras.post.blocks === 8 && win.eras.pre.blocks === 4, `blocks post ${win.eras.post.blocks}, pre ${win.eras.pre.blocks}`);
  assert(win.eras.post.ci && win.eras.post.ci.lo > 0, 'post interval excludes zero');
  assert(win.eras.post.day.lo < win.eras.post.day.hi && win.eras.post.items === 4, 'the day interval clusters by day (identical items would collapse it)');
  assert(win.verdict.key === 'win', `verdict win (got ${win.verdict.key})`);
  assert(win.counts.noBasket === 0 && win.counts.noRel === 0 && win.counts.noCur === 0, 'every origin readable');
  const ap = win.arms.post;
  near(ap.REL.rebought, 1, 'REL rebuys every sale'); near(ap.REL.r, rRel, 'REL r'); near(ap.REL.R, 0, 'flat basket');
  near(ap.CUR.r, rCur, 'CUR r'); near(ap.CUR.act, 13 / 125 / 4, 'CUR acts on spike 13:00 only');
  assert(win.gate.retire === false && win.gate.eras.post.nRej === 0, 'no rejected shapes → the gate stays');

  const under = scenario(ERA_DAY + 60, stub(1100, 1067));
  assert(under.verdict.key === 'underpowered' && under.suppressed, 'post era of 45 days (3 blocks) is underpowered');
  assert(under.eras.post.point === undefined && !under.arms.post && under.desc.every(x => !x.label.endsWith('post')) && !under.gate.eras.post, 'no post-era number while underpowered');
  const runX = (opts, curAt) => run([0, 1, 2, 3].map(i => ({ id: 10 + i, h1: mkX(from, ERA_DAY + 140, opts), broad: true })), dayStartTs(ERA_DAY + 140), { start, curAt }).report;
  const forced = runX({ dip: false }, stub(1111, 1077));
  near(forced.arms.post.REL.rebought, 0, 'no dip → never rebought'); near(forced.arms.post.REL.r, (1100 - 22 - 1000) / 1100, 'forced rebuy at the median hourly mid of the final 24h');
  near(forced.arms.post.CUR.sold, 0, 'a sale at 1111 never fills on a 1111 high (strict)');
  const same = scenario(ERA_DAY + 140, stub(1100, 930));
  near(same.eras.post.point, 0, 'identical arms'); assert(same.verdict.key === 'null', `identical arms → null (got ${same.verdict.key})`);

  const X = mkX(from, ERA_DAY), t = dayStartTs(ERA_DAY - 10) + 13 * H, poison = X.map(b => (b.ts >= t ? { ...b, avgLowPrice: 1, avgHighPrice: 1e9 } : b));
  assert(JSON.stringify(relLevels(X, t)) === JSON.stringify(relLevels(poison, t)), 'REL levels read nothing at or after t');
  const lv = relLevels(X, t);
  assert(lv.mid3 === 1100 && lv.ref === 1000 && relDecision(lv).S === 1100 && relDecision(lv).B === 930, 'REL levels and decision');
  assert(!relDecision({ mid3: 1049, ref: 1000 }).act && relDecision({ mid3: 1050, ref: 1000 }).act, 'trigger at ≥ 1.05 × reference');
  assert(relLevels(X.filter(b => b.ts < t - 3 * H || b.ts >= t), t) === null, 'newest mid older than 2h → no levels');
  assert(relLevels(X.filter(b => b.ts >= t - 3 * DAY), t) === null, 'under half the 7-day hours → no reference');

  const tables = new Map([[1, new Map([[0, 100], [5, 100]])], [2, new Map([[0, 100], [5, 110]])], [3, new Map([[0, 200], [5, 180]])], [4, new Map([[0, 50]])]]);
  const bk = basketFn(tables);
  near(bk(1, 0, 5), 0, 'leave-one-out A'); near(bk(2, 0, 5), -0.05, 'leave-one-out B'); near(bk(3, 0, 5), 0.05, 'leave-one-out C'); near(bk(9, 0, 5), 0, 'non-member: all three');
  const rows = [{ id: 2, arms: { REL: { status: 'exit', netFrac: 0.1, fillTs: dayStartTs(0) + H, exitTs: dayStartTs(5) + H }, CUR: HOLD } }];
  assert(applyBasket(rows, bk) === 0, 'basket found'); near(rows[0].arms.REL.radj, 0.05, 'r_adj = r + R'); near(rows[0].arms.CUR.radj, 0, 'hold nets 0');
  assert(applyBasket([{ id: 1, arms: { REL: { status: 'bail', netFrac: 0, fillTs: dayStartTs(0), exitTs: dayStartTs(7) } } }], bk) === 1, 'no basket day → dropped');

  const flat = Array.from({ length: 28 }, (_, d) => ({ day: d, v: 0.03 }));
  const mb = movingBlockCI(flat, r => r.v);
  near(mb.lo, 0.03, 'block interval collapses on a constant'); near(mb.hi, 0.03, 'block interval hi');
  assert(movingBlockCI(flat.slice(0, 13), r => r.v) === null && blocksOf(flat) === 2, 'under one block: no interval; 28 days = 2 blocks');
  const gate = vals => gateCheck(vals.map(([era, rej, v]) => ({ era, relActed: true, regimeReject: rej, arms: { REL: { radj: v } } })));
  assert(gate([['pre', true, 0.02], ['pre', false, 0.01], ['post', true, 0.01], ['post', false, 0.01]]).retire, 'rejected ≥ passed in both eras retires the gate');
  assert(!gate([['pre', true, 0.02], ['pre', false, 0.01], ['post', true, 0.0], ['post', false, 0.01]]).retire, 'one era failing keeps the gate');
  const two = Array.from({ length: 28 }, (_, d) => ({ day: d, v: d < 14 ? 0 : 1 })), sp = movingBlockCI(two, r => r.v);
  assert(sp.lo < 0.15 && sp.hi > 0.85, `block interval spans the two levels (${sp.lo}, ${sp.hi})`);
  const w = wider({ lo: 0, hi: 1, p: 0.5 }, { lo: 0.4, hi: 0.5, p: 0.01 });
  assert(w.by === 'day' && w.lo === 0 && wider({ lo: 0.4, hi: 0.5 }, { lo: 0, hi: 1 }).by === '14d-block', 'decides on the WIDER interval');
  const ok = { lo: 0.01, hi: 0.02 }, V = (pre, post, rel) => primaryVerdict({ pre: { ci: pre }, post: { blocks: 8, ci: post }, relPost: { ci: rel } }).key;
  assert(V(ok, ok, ok) === 'win', 'both eras and REL vs holding → win');
  assert(V({ lo: -0.01, hi: 0.02 }, ok, ok) === 'null', 'the pre interval is still required');
  assert(V(ok, ok, { lo: -0.01, hi: 0.01 }) === 'neither', 'REL beating CUR but not holding is a null');
  assert(V({ lo: -0.02, hi: -0.01 }, { lo: -0.02, hi: -0.01 }, ok) === 'cur', 'CUR beats REL');
  const S = mkX(from, ERA_DAY, { shiftBack: ERA_DAY - 16 }), ts = dayStartTs(ERA_DAY - 10) + 13 * H;
  assert(relLevels(S, ts).ref === 1000, 'a level 8–14 days back is outside the 7-day reference');
  const q = { sellRef: 1100, rebuyRef: 1000, sellLegVol: 1000, rebuyLegVol: 1000 };
  const c0 = curDecide(q, 'flat', ts), cR = curDecide(q, 'rising', ts), cT = curDecide({ ...q, rebuyLegVol: 0 }, 'flat', ts);
  assert(c0.surfaced && c0.S === 1100 && c0.B === 1067 && !c0.regimeReject, 'CUR sells at sellRef, rebuys 3% under');
  assert(!cR.surfaced && cR.regimeReject, 'a rising shape is rejected by the regime gate');
  assert(!cT.surfaced && !cT.regimeReject, 'a thin rebuy leg is rejected by the non-regime gate');

  // CUR wiring: the production read runs on a synthetic 40-day 1h + 5m market and keeps the lane's 3% rebuy.
  const h1 = mkX(ERA_DAY - 40, ERA_DAY + 1), tc = dayStartTs(ERA_DAY) + 13 * H, m5 = [];
  for (let ts = tc - 6 * H; ts < tc; ts += 300) m5.push({ ts, timestamp: ts, avgLowPrice: 995, avgHighPrice: 1005, lowPriceVolume: 5, highPriceVolume: 5 });
  const cur = curAtProd(h1, m5, tc);
  assert(cur && Number.isFinite(cur.S) && cur.B === Math.floor(cur.S * (1 - REVERSE_MIN_SWING_PCT)) && typeof cur.shape === 'string' && typeof cur.surfaced === 'boolean', `curAtProd runs (${JSON.stringify(cur)})`);
  assert(curAtProd(h1, [], tc) === null, 'no 5m print → no CUR quote');

  assert(new Date(dayStartTs(ERA_DAY) * 1000).getHours() === 0, 'the process clock is pinned to UTC−8');
  assert(frozenAt(' * FROZEN-AT: <to be filled>') === null && frozenAt('x\n * FROZEN-AT: abc1234. y') === 'abc1234', 'FROZEN-AT parse');
  const body = 'a\n * FROZEN-AT: <to be filled>. b\nc', frozenText = body.replace('<to be filled>', 'abc1234');
  assert(frozenCheck({ text: body }).state === 'placeholder', 'placeholder detected');
  const fc = frozenCheck({ text: frozenText, show: () => body.replace(/\n/g, '\r\n'), diff: () => ['js/x.mjs'] });
  assert(fc.state === 'matches' && fc.deps[0] === 'js/x.mjs', 'only the FROZEN-AT line may differ; a changed dependency is named');
  assert(frozenCheck({ text: frozenText + 'd', show: () => body, diff: () => [] }).state === 'DIFFERS', 'any other edit DIFFERS');
  const D = archive.DEFAULT_DB;
  const M = { state: 'matches', deps: [] }, other = fileURLToPath(import.meta.url);
  assert(refuseRun({}, { state: 'placeholder' }, D) && refuseRun({ db: D }, { state: 'placeholder' }, D) && !refuseRun({ db: other }, { state: 'DIFFERS' }, D) && !refuseRun({}, M, D), 'the real archive needs a matching freeze');
  assert(refuseRun({ db: other + '.missing' }, M, D) && refuseRun({ db: D + '.' }, M, D), 'a --db path that does not resolve to a real file refuses');
  assert(refuseRun({}, { state: 'DIFFERS', deps: [] }, D) && refuseRun({}, { state: 'unknown-sha', deps: null }, D) && refuseRun({}, { ...M, deps: ['js/x.mjs'] }, D) && refuseRun({}, { ...M, deps: null }, D), 'DIFFERS, an unknown sha, a changed or unchecked dependency refuse');
  assert(!refuseRun({ 'post-hoc': true }, { state: 'DIFFERS', deps: [] }, D) && refuseRun({ 'post-hoc': true }, { state: 'placeholder' }, D), '--post-hoc overrides everything but the placeholder');
  console.log('join-reverse-placement selftest: PASS');
}

if (process.argv[1] && path.resolve(process.argv[1]) === SELF) main().catch(e => { console.error(e); process.exitCode = 1; });
