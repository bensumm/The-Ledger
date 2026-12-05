#!/usr/bin/env node
// @does Registered SZF6b test: which ranking of a buy earns the most gp per slot-hour?
// @ask "run the SZF6b test", "which ranking earns the most gp per slot-hour?" => [--json path]
// @read read the verdict lines
/* join-rank-outcomes.mjs — SZF6b (plans/PLAN-SIZE-FRONTIER.md), read-only over fills.json, suggestions.jsonl and the 5m archive.
 * FROZEN-AT: (placeholder)
 * PRE-REGISTERED RULE (owner-approved; frozen blind: no candidate score was compared with an outcome before the freeze):
 *   Unit: a POSITION: same-item buy campaigns (campaignBase, not manual) merged when one is placed inside another's window [first
 *     offer tsOpen, last offer tsClose], transitively; placement = the earliest, bid = the qty-weighted first price, qty = the sum
 *     of first qtys. A FIFO closed lot (reconstructCampaigns' `closed`) joins the campaign of its itemId whose window holds its
 *     buyTs. Sold: realised = the joined lots' `realised` summed; slot-hours = first placement to the last sell's last fill (per
 *     lot, the last raw event of its sell offer whose filled rose, as stampFirstFill). Terminal never-filled positions are units
 *     at 0 gp, to the last offer's tsClose; still-open and filled-but-unsold are not. Outcome = realised gp per slot-hour.
 *     Under 8 days of 5m before placement: excluded. Eras: before `2026-09-30` 00:00 local (fixed UTC−8: 1h off PDT) is era 1.
 *   Inputs (archive 5m over [placement − 9d, placement), own fills logged before it subtracted): askEst = the median avgHighPrice
 *     of the prior 24h; net = netMargin(bid, askEst); vol24 = both sides' 5m units over the prior 24h.
 *   Candidates: (a) net × qty; (b) net ÷ (qty / vol24); (c) net × qty × (1 − exp(−c · vol24 / qty)), c the maximum-likelihood fit
 *     on era-1 units (event = completed within 24h); (d) the latest band screen row in suggestions.jsonl for the item in the 2h
 *     before placement, `rank` as its ascending ordinal in its run (same ts and mode; higher = better), scored where present.
 *   Metric: item-weighted Spearman: unweighted fractional ranks, then Pearson weighted 1 / (units of the item in the set).
 *   Ranking: margin = metric(candidate) − metric(a) on the same units, paired item-cluster bootstrap (items resampled within each
 *     stratum, B = 2000, fixed SEED). (b), (d): strata eras 1 and 2, combined = era margins weighted by unit count; (c): era 2 only.
 *     Pass = all of: Holm one-sided lower bound > 0 over the three (ascending p = share of resampled margins ≤ 0, against 0.05/3,
 *     0.05/2, 0.05, stopping at the first failure); for (b), (d) a point margin > 0 in each era with ≥ 15 units on ≥ 8 items;
 *     the scored set ≥ 30 units on ≥ 15 items. Adopt the largest Holm lower bound ("rank on <candidate>"); else the DECISION is
 *     "rank on net × size, no time term". Every verdict decides on today's data: no deferral, no re-run.
 *   Pace (raw archive, own fills not subtracted) = the last 5m avgHighPrice within 1h before placement ÷ the median same-clock-hour
 *     average high over the prior 13 days − 1; lagging < −1%; diff = lagging − non-lagging loss share (realised < 0), bar 0.10.
 *     Fast fill: fast = timeToFirstFill ≤ 900s, slow = filled and > 900s; drift = median avgLowPrice over [firstFill + 5h, + 7h)
 *     ÷ bid − 1; diff = slow − fast mean drift, bar 0.01 (a logged-out fill stamps at login: biased toward NO). Each: per-era
 *     diff, combined weighted by units, 95% item-cluster bootstrap CI; YES = combined meets the bar and every era with ≥ 10 per
 *     group has diff > 0, else NO; under 20 in either group combined → "NO (too few: n/m)".
 *   Descriptive only: Ns, items, (d) N, never-filled, filled-but-unsold by pace group, keep-item lots, merges, end fallbacks.
 * PINNED AT BUILD: lots are sales (withdrawn, banked, keep round trips skipped); a lot in several windows joins the campaign
 *   holding its buy offer, else the latest placed; its sell offer = same item, type sell, tsOpen = sellTs (no fill event →
 *   tsClose, no offer → sellTs). Open = a last offer neither complete nor cancelled; done24 = all campaigns done within 24h.
 *   Ranking combines only strata at the era floor with a defined margin (none → not pass); signs and size read those. 5m
 *   placement floor; 8 days = 8 rolling 24h blocks each with a bucket; medians average the middle pair; no askEst, vol24 0 or
 *   slot-hours ≤ 0: excluded. Same-hour average = mean 5m avgHighPrice; run ties share an ordinal. Bootstrap: c is not
 *   refitted; an undefined resampled margin counts as ≤ 0; quantiles interpolate; tied p order by letter; Holm lower bound =
 *   the α-quantile at the candidate's step; combined diffs weight eras by nx·ny/(nx+ny) where both groups exist.
 * PRIOR LOOKS (no candidate score met an outcome): monthly and big-ticket campaign counts; a post-hoc table (sell offers' 2h
 *   completion by 6h vs 24h drift, vs the frontier ask); the boots lagging-day loss (pace); bar redesigned after a blind noise simulation.
 * POST-HOC rule: anything added after FROZEN-AT is labelled POST-HOC in its output line and decides nothing. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as archive from '../lib/market/archive.mjs';
import { archiveSeries } from '../lib/market/archive-series.mjs';
import { rollingBlocks, ownFillDeltas, subtractOwn, BLOCKS } from '../lib/market/levelvol.mjs';
import { reconstructCampaigns, campaignBase } from '../lib/reconstruct/campaigns.mjs';
import { netMargin } from '../../js/money-math.js';
import { keepIds } from '../lib/capital/ownedledger.mjs';
import { frozenCheck, refuseRun } from '../lib/signal/frozen.mjs';
import { parseArgs } from '../lib/render/cli.mjs';

const DAY = 86400, H = 3600, EPS = 1e-9, fin = Number.isFinite;
export const ERA2_TS = Date.UTC(2026, 8, 30, 8) / 1000;
export const MIN_N = 30, MIN_ITEMS = 15, ERA_MIN_N = 15, ERA_MIN_ITEMS = 8, B = 2000, SEED = 6175, ALPHA = 0.05;
export const LAG = -0.01, LOSS_GAP = 0.10, FAST_S = 900, DRIFT_GAP = 0.01, SIGN_MIN = 10, READ_MIN = 20;
export const C_LO = 1e-9, C_HI = 1e9, INPUT_S = 9 * DAY, PACE_DAYS = 13, SUG_S = 2 * H, DRIFT_FROM = 5 * H, DRIFT_TO = 7 * H;
export const NO_PASS = 'rank on net × size, no time term';
export const CANDS = { a: 'net × qty', b: 'net ÷ (qty / vol24)', c: 'net × qty × P24', d: 'scan rank' };
export const DEPS = [
  'js/money-format.js',
  'js/money-math.js',
  'js/quotecore.js',
  'js/windowread.mjs',
  'pipeline/lib/capital/ownedledger.mjs',
  'pipeline/lib/market/archive-series.mjs',
  'pipeline/lib/market/archive.mjs',
  'pipeline/lib/market/levelvol.mjs',
  'pipeline/lib/reconstruct/campaigns.mjs',
  'pipeline/lib/reconstruct/reconstruct.mjs',
  'pipeline/lib/render/cli.mjs',
  'pipeline/lib/signal/frozen.mjs',
];

export const eraOf = ts => (ts < ERA2_TS ? 1 : 2);
export const median = xs => {
  const s = xs.filter(fin).sort((a, b) => a - b), m = s.length >> 1;
  return !s.length ? null : s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const mean = xs => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

export function joinLots(campaigns, closed) {
  const buys = campaigns.filter(c => c.type === 'buy').map(c => {
    const last = c.offers[c.offers.length - 1];
    return { c, base: campaignBase(c), from: c.offers[0].tsOpen, to: last.tsClose ?? Infinity, lots: [] };
  });
  const stat = { joined: 0, unjoined: 0, ambiguous: 0, skipped: 0 };
  for (const lot of closed) {
    if (lot.withdrawn || lot.banked || lot.keepRoundTrip) { stat.skipped++; continue; }
    const hits = buys.filter(b => b.c.itemId === lot.itemId && lot.buyTs >= b.from && lot.buyTs <= b.to);
    if (!hits.length) { stat.unjoined++; continue; }
    if (hits.length > 1) stat.ambiguous++;
    const own = hits.find(b => b.c.offers.some(o => o.tsOpen === lot.buyTs && o.type === 'buy'));
    (own ?? hits.reduce((x, y) => (y.from > x.from ? y : x))).lots.push(lot);
    stat.joined++;
  }
  return { buys, stat };
}

// Same-item buy campaigns placed inside another's window, transitively, are one position.
export function mergePositions(buys) {
  const byItem = new Map(), out = [];
  for (const b of buys) (byItem.get(b.c.itemId) ?? byItem.set(b.c.itemId, []).get(b.c.itemId)).push(b);
  for (const list of byItem.values()) {
    let cur = null;
    for (const b of [...list].sort((x, y) => x.from - y.from)) {
      if (cur && b.from <= cur.to) { cur.parts.push(b); cur.to = Math.max(cur.to, b.to); } else { cur = { itemId: b.c.itemId, from: b.from, to: b.to, parts: [b] }; out.push(cur); }
    }
  }
  return out.sort((x, y) => x.from - y.from);
}

// The last raw event in the offer's slot/item/type window whose filled rose (stampFirstFill's mirror); events sorted by ts.
export function lastFillTs(events, o) {
  let max = 0, ts = null;
  for (const e of events) if (e.slot === o.slot && e.itemId === o.itemId && e.type === o.type && e.ts >= o.tsOpen && e.ts <= o.tsClose && (e.filled || 0) > max) { max = e.filled; ts = e.ts; }
  return ts;
}

export function buildUnits(events, { keeps = new Set() } = {}) {
  const { deduped, closed, campaigns, offers } = reconstructCampaigns(events);
  const { buys, stat } = joinLots(campaigns, closed), positions = mergePositions(buys);
  const drop = { manual: 0, open: 0, slotHours: 0 }, units = [], fallback = { tsClose: 0, sellTs: 0 };
  const sellEnd = l => {
    const o = offers.find(x => x.itemId === l.itemId && x.type === 'sell' && x.tsOpen === l.sellTs), t = o ? lastFillTs(deduped, o) : null;
    if (t != null) return t;
    if (o && o.tsClose != null) { fallback.tsClose++; return o.tsClose; }
    fallback.sellTs++;
    return l.sellTs;
  };
  for (const p of positions) {
    const bases = p.parts.map(b => b.base), lots = p.parts.flatMap(b => b.lots);
    if (bases.some(x => x.manual)) { drop.manual++; continue; }
    if (bases.some(x => x.terminalState !== 'complete' && x.terminalState !== 'cancelled')) { drop.open++; continue; }
    const placementTs = p.from, firsts = p.parts.map(b => b.c.offers[0]), qty = firsts.reduce((s, o) => s + o.qty, 0);
    const filled = bases.reduce((s, x) => s + x.filledUnits, 0), ffs = bases.map(x => x.firstFillTs).filter(t => t != null);
    const firstFillTs = ffs.length ? Math.min(...ffs) : null, kind = lots.length ? 'sold' : filled > 0 ? 'unsold' : 'never';
    const endTs = kind === 'sold' ? Math.max(...lots.map(sellEnd)) : Math.max(...p.parts.map(b => b.to)), slotH = (endTs - placementTs) / H;
    if (kind !== 'unsold' && !(slotH > 0)) { drop.slotHours++; continue; }
    const realised = lots.reduce((s, l) => s + l.realised, 0);
    units.push({ itemId: p.itemId, placementTs, era: eraOf(placementTs), bid: firsts.reduce((s, o) => s + o.price * o.qty, 0) / qty, qty, kind,
      keepLots: keeps.has(p.itemId) ? lots.length : 0, realised, slotH, outcome: kind === 'unsold' ? null : realised / slotH,
      done24: bases.every(x => x.tsComplete != null) && Math.max(...bases.map(x => x.tsComplete)) - placementTs <= DAY,
      ttff: firstFillTs == null ? null : firstFillTs - placementTs, firstFillTs });
  }
  return { units, drop, lots: { ...stat, fallback }, campaigns: buys.length, positions: positions.length, merged: buys.length - positions.length };
}

export function paceAt(series, end) {
  const last = [...series].reverse().find(b => b.timestamp >= end - H && b.timestamp < end && fin(b.avgHighPrice));
  if (!last) return null;
  const h0 = Math.floor(last.timestamp / H) * H, refs = [];
  for (let k = 1; k <= PACE_DAYS; k++) {
    const m = mean(series.filter(b => b.timestamp >= h0 - k * DAY && b.timestamp < h0 - k * DAY + H && fin(b.avgHighPrice)).map(b => b.avgHighPrice));
    if (m != null) refs.push(m);
  }
  const ref = median(refs);
  return ref ? last.avgHighPrice / ref - 1 : null;
}

export function driftAt(series, firstFillTs, bid) {
  if (firstFillTs == null) return null;
  const m = median(series.filter(b => b.timestamp >= firstFillTs + DRIFT_FROM && b.timestamp < firstFillTs + DRIFT_TO).map(b => b.avgLowPrice));
  return m != null && bid > 0 ? m / bid - 1 : null;
}

// Band screen rows only; rank → its fractional ascending position in its own run (same ts and mode): higher = better.
export function scanOrdinals(suggestions) {
  const runs = new Map(), out = [];
  for (const s of suggestions) if (s?.script === 'screen' && s.mode === 'band' && fin(s.rank)) (runs.get(s.ts) ?? runs.set(s.ts, []).get(s.ts)).push(s);
  for (const run of runs.values()) { const r = ranks(run.map(s => s.rank)); run.forEach((s, i) => out.push({ ts: s.ts, itemId: s.itemId, ord: r[i] })); }
  return out;
}
export function scanRank(ords, itemId, placementTs) {
  let best = null;
  for (const s of ords) if (s.itemId === itemId && s.ts >= placementTs - SUG_S && s.ts < placementTs && (!best || s.ts >= best.ts)) best = s;
  return best ? best.ord : null;
}

export function buildRows(units, events, readSeries, suggestions = []) {
  const byItem = new Map(), rows = [], drop = { history: 0, inputs: 0 }, ords = scanOrdinals(suggestions);
  for (const u of units) (byItem.get(u.itemId) ?? byItem.set(u.itemId, []).get(u.itemId)).push(u);
  for (const [id, us] of byItem) {
    const lo = Math.min(...us.map(u => u.placementTs)) - (PACE_DAYS + 1) * DAY, hi = Math.max(...us.map(u => u.firstFillTs ?? u.placementTs)) + DRIFT_TO;
    const all = readSeries(id, lo, hi), own = { buy: ownFillDeltas(id, events, 'buy'), sell: ownFillDeltas(id, events, 'sell') };
    for (const u of us) {
      const end = Math.floor(u.placementTs / 300) * 300, raw = all.filter(b => b.timestamp >= end - INPUT_S && b.timestamp < end);
      if (rollingBlocks(raw, end).filter(b => b.rows.length).length < BLOCKS) { drop.history++; continue; }
      const pace = paceAt(all.filter(b => b.timestamp >= end - (PACE_DAYS + 1) * DAY && b.timestamp < end), end);
      if (u.kind === 'unsold') { rows.push({ ...u, pace }); continue; }
      const m5 = subtractOwn(raw, { buy: own.buy.filter(o => o.at < end), sell: own.sell.filter(o => o.at < end) });
      const day = m5.filter(b => b.timestamp >= end - DAY), askEst = median(day.map(b => b.avgHighPrice));
      const vol24 = day.reduce((s, b) => s + (b.lowPriceVolume || 0) + (b.highPriceVolume || 0), 0), net = askEst == null ? null : netMargin(u.bid, askEst);
      if (!fin(net) || !(vol24 > 0) || !(u.qty > 0)) { drop.inputs++; continue; }
      rows.push({ ...u, askEst, net, vol24, pace, drift: driftAt(all, u.firstFillTs, u.bid), dRank: scanRank(ords, id, u.placementTs) });
    }
  }
  return { rows, drop };
}

// MLE of c in P(done by 24h) = 1 − exp(−c·x), x = vol24 / qty: the score equation is decreasing in c, so bisect on log c.
export function fitC(rows) {
  const pts = rows.map(r => ({ x: r.vol24 / r.qty, e: !!r.done24 })).filter(p => p.x > 0);
  if (!pts.length) return null;
  const g = c => pts.reduce((s, p) => s + (p.e ? p.x * Math.exp(-c * p.x) / -Math.expm1(-c * p.x) : -p.x), 0);
  let lo = Math.log(C_LO), hi = Math.log(C_HI);
  if (g(C_LO) <= 0) return C_LO;
  if (g(C_HI) >= 0) return C_HI;
  for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (g(Math.exp(m)) > 0) lo = m; else hi = m; }
  return Math.exp((lo + hi) / 2);
}

export const candidate = (r, k, c) => k === 'a' ? r.net * r.qty : k === 'b' ? r.net * r.vol24 / r.qty
  : k === 'c' ? (c == null ? null : r.net * r.qty * -Math.expm1(-c * r.vol24 / r.qty)) : r.dRank;

export function ranks(xs) {
  const idx = xs.map((x, i) => i).sort((i, j) => xs[i] - xs[j]), out = new Array(xs.length);
  for (let i = 0; i < idx.length;) {
    let j = i;
    while (j + 1 < idx.length && xs[idx[j + 1]] === xs[idx[i]]) j++;
    for (let k = i; k <= j; k++) out[idx[k]] = (i + j) / 2 + 1;
    i = j + 1;
  }
  return out;
}

// rows { itemId, s (score), y (outcome) } → weighted Pearson on ranks, weight 1 / the item's rows in the set.
export function weightedSpearman(rows) {
  if (rows.length < 2) return null;
  const per = new Map();
  for (const r of rows) per.set(r.itemId, (per.get(r.itemId) ?? 0) + 1);
  const w = rows.map(r => 1 / per.get(r.itemId)), rx = ranks(rows.map(r => r.s)), ry = ranks(rows.map(r => r.y));
  const W = w.reduce((a, b) => a + b, 0), mx = rx.reduce((s, x, i) => s + w[i] * x, 0) / W, my = ry.reduce((s, y, i) => s + w[i] * y, 0) / W;
  let sxy = 0, sxx = 0, syy = 0;
  rx.forEach((x, i) => { sxy += w[i] * (x - mx) * (ry[i] - my); sxx += w[i] * (x - mx) ** 2; syy += w[i] * (ry[i] - my) ** 2; });
  return sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : null;
}

const items = set => new Set(set.map(r => r.itemId)).size;
const metric = (set, k, c) => {
  const xs = set.map(r => ({ itemId: r.itemId, s: candidate(r, k, c), y: r.outcome })).filter(x => fin(x.s));
  return xs.length === set.length ? weightedSpearman(xs) : null;
};
export const margin = (set, k, c) => { const x = metric(set, k, c), a = metric(set, 'a', c); return fin(x) && fin(a) ? x - a : null; };
// Strata margins weighted by their unit counts; null if any stratum's margin is.
export const combine = (ms, ns) => (ms.some(m => m == null) || !ns.reduce((a, b) => a + b, 0) ? null : ms.reduce((s, m, i) => s + m * ns[i], 0) / ns.reduce((a, b) => a + b, 0));

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
// Item-cluster resampler: per stratum, items drawn with replacement; each draw is relabelled, so a repeat is a new item.
export function resampler(strata) {
  const groups = strata.map(rows => { const m = new Map(); for (const r of rows) (m.get(r.itemId) ?? m.set(r.itemId, []).get(r.itemId)).push(r); return [...m.values()]; });
  return rand => groups.map(g => { const out = []; for (let k = 0; k < g.length; k++) for (const r of g[Math.floor(rand() * g.length)]) out.push({ ...r, itemId: k }); return out; });
}
// Linear-interpolated quantile; −Infinity stands for a resample whose statistic is undefined.
export function quantile(xs, q) {
  const s = [...xs].sort((a, b) => a - b), h = (s.length - 1) * q, lo = Math.floor(h);
  if (!s.length) return null;
  return lo + 1 >= s.length || h === lo || s[lo] === s[lo + 1] || s[lo] === -Infinity ? s[lo] : s[lo] + (h - lo) * (s[lo + 1] - s[lo]);
}
const ci = xs => [quantile(xs, 0.025), quantile(xs, 0.975)];
export function bootstrap(strata, stat) {
  const rand = mulberry32(SEED), draw = resampler(strata), out = [];
  for (let b = 0; b < B; b++) { const v = stat(draw(rand)); out.push(fin(v) ? v : -Infinity); }
  return out;
}

// Holm over one-sided p: ascending, the i-th smallest against ALPHA / (m − i), stopping at the first failure.
export function holm(ps) {
  const ks = Object.keys(ps).sort((x, y) => ps[x] - ps[y] || (x < y ? -1 : 1)), out = {};
  let ok = true;
  ks.forEach((k, i) => { const alpha = ALPHA / (ks.length - i); ok = ok && ps[k] < alpha; out[k] = { step: i + 1, alpha, pass: ok }; });
  return out;
}

export function rankCandidates(rows, c) {
  const era = e => rows.filter(r => r.era === e), sub = e => era(e).filter(r => fin(r.dRank));
  const strata = { b: [era(1), era(2)], c: [era(2)], d: [sub(1), sub(2)] }, out = {};
  for (const k of ['b', 'c', 'd']) {
    const st = strata[k], ns = st.map(s => s.length), eraM = st.map(s => margin(s, k, c)), eras = k === 'c' ? [2] : [1, 2];
    const use = st.map((s, i) => i).filter(i => st[i].length >= ERA_MIN_N && items(st[i]) >= ERA_MIN_ITEMS && fin(eraM[i]));
    const boots = [], pick = xs => use.map(i => xs[i]);
    const comb = bootstrap(st, rs => { const ms = rs.map(s => margin(s, k, c)); boots.push(ms); return use.length ? combine(pick(ms), pick(ns)) : null; });
    const perEra = st.map((_, i) => ci(boots.map(ms => (fin(ms[i]) ? ms[i] : -Infinity))));
    const all = use.flatMap(i => st[i]), sizeOk = all.length >= MIN_N && items(all) >= MIN_ITEMS, signOk = use.every(i => eraM[i] > 0);
    out[k] = { eras, used: use.map(i => eras[i]), n: ns, eraM, perEra, point: use.length ? combine(pick(eraM), pick(ns)) : null, ci: ci(comb),
      p: comb.filter(v => v <= 0).length / B, comb, sizeOk, signOk };
  }
  const h = holm(Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.p])));
  for (const k of Object.keys(out)) Object.assign(out[k], h[k], { lb: quantile(out[k].comb, h[k].alpha) }, { pass: h[k].pass && out[k].sizeOk && out[k].signOk && out[k].point != null });
  for (const v of Object.values(out)) delete v.comb;
  return out;
}
export function rankDecision(cands) {
  const win = Object.keys(cands).filter(k => cands[k].pass).sort((x, y) => cands[y].lb - cands[x].lb)[0] ?? null;
  return { winner: win, text: win ? `rank on (${win}) ${CANDS[win]}` : NO_PASS };
}

// eras [{ nx, ny, diff }] → YES / NO / NO (too few): combined diff (weighted by nx + ny) meets the bar and every era with
// ≥ SIGN_MIN in each group shows diff > 0.
export function decideDiff(eras, bar) {
  const nx = eras.reduce((s, e) => s + e.nx, 0), ny = eras.reduce((s, e) => s + e.ny, 0);
  const live = eras.filter(e => fin(e.diff)), wt = e => e.nx * e.ny / (e.nx + e.ny), w = live.reduce((s, e) => s + wt(e), 0);
  const comb = w ? live.reduce((s, e) => s + e.diff * wt(e), 0) / w : null;
  if (nx < READ_MIN || ny < READ_MIN) return { comb, nx, ny, text: `NO (too few: ${nx}/${ny})` };
  const signs = eras.every(e => !(e.nx >= SIGN_MIN && e.ny >= SIGN_MIN) || e.diff > 0);
  return { comb, nx, ny, text: fin(comb) && comb >= bar - EPS && signs ? 'YES' : 'NO' };
}
const lossShare = g => (g.length ? g.filter(r => r.realised < 0).length / g.length : null);
const meanDrift = g => mean(g.map(r => r.drift));
// split: row → 'x' | 'y' | null; diff = stat(x) − stat(y) per era.
function groupRead(rows, split, stat, bar) {
  const eraOfRows = e => rows.filter(r => r.era === e && split(r));
  const read = sets => sets.map(set => { const x = set.filter(r => split(r) === 'x'), y = set.filter(r => split(r) === 'y'); return { nx: x.length, ny: y.length, diff: x.length && y.length ? stat(x) - stat(y) : null }; });
  const strata = [eraOfRows(1), eraOfRows(2)], eras = read(strata), d = decideDiff(eras, bar);
  return { eras, ...d, ci: ci(bootstrap(strata, rs => decideDiff(read(rs), bar).comb)) };
}

export function score(all) {
  const rows = all.filter(r => r.kind !== 'unsold'), c = fitC(rows.filter(r => r.era === 1)), eras = {};
  for (const era of [1, 2]) {
    const set = rows.filter(r => r.era === era), sub = set.filter(r => fin(r.dRank)), unsold = all.filter(r => r.era === era && r.kind === 'unsold');
    eras[era] = { n: set.length, items: items(set), dN: sub.length, dItems: items(sub), never: set.filter(r => r.kind === 'never').length,
      keepLots: set.reduce((s, r) => s + (r.keepLots || 0), 0), m: { a: metric(set, 'a', c), b: metric(set, 'b', c), c: metric(set, 'c', c) },
      unsold: { lag: unsold.filter(r => fin(r.pace) && r.pace < LAG).length, non: unsold.filter(r => fin(r.pace) && r.pace >= LAG).length, none: unsold.filter(r => !fin(r.pace)).length } };
  }
  const cands = rankCandidates(rows, c), dec = rankDecision(cands);
  const pace = groupRead(rows, r => (!fin(r.pace) ? null : r.pace < LAG ? 'x' : 'y'), lossShare, LOSS_GAP);
  const fast = groupRead(rows, r => (!fin(r.drift) || r.ttff == null ? null : r.ttff > FAST_S ? 'x' : 'y'), meanDrift, DRIFT_GAP);
  return { c, eras, cands, winner: dec.winner, rankVerdict: dec.text, pace, fast, paceVerdict: pace.text, fastVerdict: fast.text };
}

const r3 = x => (x == null ? '—' : x === -Infinity ? '−∞' : x.toFixed(3)), iv = ([lo, hi]) => `[${r3(lo)}, ${r3(hi)}]`;
export function report(s) {
  const out = [`c (era-1 MLE) = ${s.c == null ? '—' : s.c.toPrecision(4)}${s.c != null && (s.c <= C_LO || s.c >= C_HI) ? ' (at the search bound)' : ''}`];
  for (const era of [1, 2]) {
    const e = s.eras[era];
    out.push(`era ${era}: ${e.n} units on ${e.items} items · (d) subset ${e.dN} on ${e.dItems} items · Spearman (a) ${r3(e.m.a)}, (b) ${r3(e.m.b)}, (c) ${r3(e.m.c)}${era === 1 ? ' (c in-sample, decides nothing)' : ''}`,
      `era ${era} descriptive: never-filled ${e.never} (outcome 0) · filled-but-unsold ${e.unsold.lag + e.unsold.non + e.unsold.none} (lagging ${e.unsold.lag}, non-lagging ${e.unsold.non}, no pace ${e.unsold.none}) · lots on keep items ${e.keepLots}`);
  }
  for (const [k, v] of Object.entries(s.cands)) {
    out.push(`(${k}) ${CANDS[k]} − (a): ${v.eras.map((e, i) => `era ${e} ${r3(v.eraM[i])} ${iv(v.perEra[i])} (n ${v.n[i]})`).join(' · ')} · combined over ${v.used.length ? v.used.map(e => `era ${e}`).join(' + ') : 'no qualifying era'} ${r3(v.point)} ${iv(v.ci)} · p ${v.p.toFixed(4)}, Holm step ${v.step} α ${v.alpha.toFixed(4)}, lower bound ${r3(v.lb)} · size ${v.sizeOk ? 'ok' : 'short'}, era signs ${v.signOk ? 'ok' : 'fail'} → ${v.pass ? 'PASS' : 'FAIL'}`);
  }
  const g = (name, x, lab) => `${name}: ${x.eras.map((e, i) => `era ${i + 1} ${r3(e.diff)} (${lab[0]} ${e.nx}, ${lab[1]} ${e.ny})`).join(' · ')} · combined ${r3(x.comb)} ${iv(x.ci)}`;
  out.push(g(`PACE lagging − non-lagging loss share (bar ${LOSS_GAP})`, s.pace, ['lagging', 'non']), g(`FAST slow − fast mean drift (bar ${DRIFT_GAP})`, s.fast, ['slow', 'fast']),
    `RANK DECISION: ${s.rankVerdict}`, `PACE DECISION: ${s.paceVerdict}`, `FAST-FILL DECISION: ${s.fastVerdict}`);
  return out;
}

export function run({ events, readSeries, suggestions, keeps }) {
  const u = buildUnits(events, { keeps }), b = buildRows(u.units, events, readSeries, suggestions), s = score(b.rows);
  const lines = [`buy campaigns ${u.campaigns} · lots joined ${u.lots.joined} (ambiguous ${u.lots.ambiguous}), unjoined ${u.lots.unjoined}, skipped ${u.lots.skipped} · ${u.merged} campaigns merged into overlapping positions (${u.positions} positions) · dropped: manual ${u.drop.manual}, still open ${u.drop.open}, slot-hours ≤ 0 ${u.drop.slotHours}, under ${BLOCKS} days of 5m ${b.drop.history}, no inputs ${b.drop.inputs} · rows ${b.rows.length}`,
    ...report(s), `descriptive: sell end fallbacks: no fill event → tsClose ${u.lots.fallback.tsClose}, no sell offer → sellTs ${u.lots.fallback.sellTs}`];
  return { lines, score: s, drop: { ...u.drop, ...b.drop }, lots: u.lots };
}

// A deterministic fixture market: never real data. Era-split campaigns on 16 items, a flat 5m tape, one screen row per campaign.
export function synthetic({ perEra = 32, items = 16 } = {}) {
  const events = [], series = new Map(), suggestions = [];
  const ts0 = [ERA2_TS - 40 * DAY, ERA2_TS + 5 * DAY];
  for (let i = 0; i < 2 * perEra; i++) {
    const era = i < perEra ? 0 : 1, id = 100 + (i % items), t = ts0[era] + (i % perEra) * 6 * H + 1, slot = i % 8;
    const qty = 10 + (i % 5) * 10, fast = i % 2 === 0, sellEach = 110 + (i % 7);
    events.push({ ts: t, slot, itemId: id, type: 'buy', state: 'placed', price: 100, qty, filled: 0, spent: 0 },
      { ts: t + (fast ? 300 : 1800), slot, itemId: id, type: 'buy', state: 'complete', price: 100, qty, filled: qty, spent: 100 * qty },
      { ts: t + 2 * H, slot, itemId: id, type: 'sell', state: 'placed', price: sellEach, qty, filled: 0, spent: 0 },
      { ts: t + 3 * H, slot, itemId: id, type: 'sell', state: 'complete', price: sellEach, qty, filled: qty, spent: sellEach * qty });
    for (let k = 0; k < 3; k++) suggestions.push({ ts: t - 600, script: 'screen', mode: 'band', itemId: k ? 900 + k : id, rank: k ? 4 : i % 9 });
  }
  const readSeries = (id, from, to) => {
    if (!series.has(id)) {
      const rows = [];
      for (let t = ts0[0] - 20 * DAY; t < ts0[1] + 40 * DAY; t += 300) rows.push({ timestamp: t, avgLowPrice: 100 + (id % 3), lowPriceVolume: 2, avgHighPrice: 112 + (id % 4), highPriceVolume: 2 });
      series.set(id, rows);
    }
    return series.get(id).filter(b => b.timestamp >= from && b.timestamp <= to);
  };
  return { events, readSeries, suggestions };
}

async function main() {
  const args = parseArgs(process.argv.slice(2)), SELF = fileURLToPath(import.meta.url), ROOT = path.resolve(path.dirname(SELF), '../..');
  if (args.synthetic) { console.log(['SZF6b — SYNTHETIC fixture market (no real data)', ...run(synthetic()).lines].join('\n')); return; }
  const frozen = frozenCheck({ text: fs.readFileSync(SELF, 'utf8'), rel: 'pipeline/commands/join-rank-outcomes.mjs', deps: DEPS, root: ROOT });
  if (refuseRun(args, frozen, archive.DEFAULT_DB)) { console.error(`SZF6b refuses: FROZEN-AT is ${frozen.state}${frozen.deps?.length ? `, dependencies differ (${frozen.deps.join(', ')})` : ''}; run from a worktree at the frozen commit with --fills and --suggestions pointing at the main checkout. (--synthetic runs a fixture market.)`); process.exit(2); }
  const ar = archive.open(args.db, { readonly: true });
  const events = JSON.parse(fs.readFileSync(args.fills ?? path.join(ROOT, 'fills.json'), 'utf8')).events || [];
  const sugPath = args.suggestions ?? path.join(ROOT, 'suggestions.jsonl');
  const suggestions = fs.existsSync(sugPath) ? fs.readFileSync(sugPath, 'utf8').split('\n').filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean) : [];
  const ownedPath = args.owned ?? path.join(ROOT, 'owned-items.json'), keeps = fs.existsSync(ownedPath) ? keepIds(JSON.parse(fs.readFileSync(ownedPath, 'utf8'))) : new Set();
  const r = run({ events, suggestions, keeps, readSeries: (id, from, to) => archiveSeries(ar, id, '5m', { from, to }) });
  console.log([`SZF6b — ranking vs gp per slot-hour (FROZEN-AT ${frozen.sha ?? 'placeholder'}: ${frozen.state}${args['post-hoc'] ? ', POST-HOC override' : ''})`, ...r.lines].join('\n'));
  if (args.json) fs.writeFileSync(args.json, JSON.stringify({ frozen, drop: r.drop, lots: r.lots, score: r.score }, null, 2));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
