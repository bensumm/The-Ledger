/* placement.mjs — the shared placement harness (PLAN-ENTRY-PLACEMENT EPL2a): where an order rests against an
 * item's own recent prints, and what the round trip nets after tax with a bail. PURE over archive-shaped 1h
 * series ({ts, avgHighPrice, avgLowPrice, highPriceVolume, lowPriceVolume}, ts = bucket START, seconds).
 *
 * Clock (forward-reach.mjs): a decision at t reads buckets readableCut admits (ts < hour(t)); an order rests on
 * buckets in (from, from + H] and the second leg starts strictly after the first leg's fill bucket. Only buckets
 * with ts ≤ lastSeen(nowSec) are known, so a window that runs past it unresolved is censored, never a miss.
 * Side convention (js/quotecore.js): a BUY fills against avgLow, a SELL against avgHigh; a print needs ≥ 1 unit
 * on that side. Every lane study calls this rather than a private replay. */
import { readableCut, firstIndexAfter, endLowWithin, endHighWithin, HOUR } from '../../../js/forward-reach.mjs';
import { breakEven } from '../../../js/quotecore.js';
import { tax } from '../../../js/money-math.js';

export { readableCut };
export const lastSeen = nowSec => Math.floor(nowSec / HOUR) * HOUR - HOUR;
export const BAIL_WINDOW_H = 24;
const SIDE = {
  buy: { px: 'avgLowPrice', vol: 'lowPriceVolume' },
  sell: { px: 'avgHighPrice', vol: 'highPriceVolume' },
};
const other = side => (side === 'buy' ? 'sell' : 'buy');
const midOf = b => (b.avgHighPrice != null && b.avgLowPrice != null ? (b.avgHighPrice + b.avgLowPrice) / 2 : null);

export function median(xs) {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/* An order resting from `from` for windowH hours. `price` is a number, or ts → price|null (a ladder).
 * Filled at the first bucket printing through it (strict) or at it (≤ / ≥) with ≥ max(1, minVol) units. */
export function restingFill(series, from, price, { side = 'buy', windowH, strict = true, minVol = 1, nowSec }) {
  const { px, vol } = SIDE[side], need = Math.max(1, minVol), end = from + windowH * HOUR, seen = lastSeen(nowSec);
  const at = typeof price === 'function' ? price : () => price;
  for (let i = firstIndexAfter(series, from); i < series.length && series[i].ts <= Math.min(end, seen); i++) {
    const b = series[i], p = at(b.ts), v = b[px];
    if (p == null || v == null || (b[vol] ?? 0) < need) continue;
    if (side === 'buy' ? (strict ? v < p : v <= p) : (strict ? v > p : v >= p)) return { status: 'filled', ts: b.ts, price: p };
  }
  return { status: end <= seen ? 'unfilled' : 'pending' };
}

/* The price an unfilled second leg settles at, over (from, from + windowH]. 'endLow'/'endHigh': the window's last
 * avgLow/avgHigh print. 'median24': the median avgLow of the window's final 24h, or for a forced REBUY (exitSide
 * 'buy') the median hourly mid — robust to one junk bucket. Null when nothing printed. */
export function bailPrice(series, from, windowH, mode, { exitSide = 'sell' } = {}) {
  if (mode === 'endLow' || mode === 'low') return endLowWithin(series, from, windowH);
  if (mode === 'endHigh' || mode === 'high') return endHighWithin(series, from, windowH);
  if (mode !== 'median24') throw new Error(`placement: unknown bail mode '${mode}'`);
  const end = from + windowH * HOUR, start = end - Math.min(BAIL_WINDOW_H, windowH) * HOUR, xs = [];
  for (let i = firstIndexAfter(series, start); i < series.length && series[i].ts <= end; i++) {
    const v = exitSide === 'buy' ? midOf(series[i]) : series[i].avgLowPrice;
    if (v != null) xs.push(v);
  }
  return median(xs);
}

/* Per-unit after-tax net of one round trip. Buy first: exit − tax(exit) − entry, over entry. Sell first (a
 * reverse flip against holding): entry − tax(entry) − rebuy, over entry. */
export function roundTripNet(entrySide, entryPx, exitPx) {
  const net = entrySide === 'buy' ? exitPx - tax(exitPx) - entryPx : entryPx - tax(entryPx) - exitPx;
  return { net, netFrac: net / entryPx };
}

/* The break-even second-leg price: the lowest ask that recovers a buy, the highest rebuy a sale can afford. */
export const breakEvenExit = (entrySide, entryPx) => (entrySide === 'buy' ? breakEven(entryPx) : entryPx - tax(entryPx));
const underwater = (entrySide, entryPx, exitPx) => (entrySide === 'buy' ? exitPx < breakEven(entryPx) : exitPx > breakEvenExit('sell', entryPx));

function assertLevel(leg, t, k) {
  if (!Number.isFinite(leg.price) || !(leg.price > 0)) throw new Error(`placement: legs[${k}].price must be a positive number`);
  if (!Number.isFinite(leg.asOf)) throw new Error(`placement: legs[${k}].asOf (newest bucket ts the level read) is required`);
  if (leg.asOf >= Math.floor(t / HOUR) * HOUR) throw new Error(`placement: legs[${k}] level read a bucket (ts ${leg.asOf}) not readable at t=${t}`);
}

/* One round trip from decision hour t. legs[0] = { side, price, windowH, asOf } rests from t; legs[1] = { price,
 * windowH, asOf } rests from the fill on the opposite side. fill = { strict, minVol }; bail = { mode }.
 * clampBE: 'exclude' → status 'excluded' when legs[1] is under break-even at the leg-0 price; 'raise' → move it to
 * break-even; false → as given. cover: censor unless the archive covers t + both windows (no early exits kept while
 * bails are dropped). status: nofill | exit | bail | censored (| excluded). Unfilled nets 0. */
export function scoreRoundTrip(series, t, { legs, fill = {}, bail = { mode: 'median24' }, clampBE = false, cover = false, nowSec }) {
  const [a, b] = legs, side = a.side ?? 'buy';
  assertLevel(a, t, 0);
  assertLevel(b, t, 1);
  if (!(nowSec > 0)) throw new Error('placement: nowSec is required');
  let exitLevel = b.price;
  if (underwater(side, a.price, exitLevel)) {
    if (clampBE === 'exclude') return { status: 'excluded', fillTs: null, fillPx: null, exitTs: null, exitPx: null, net: null, netFrac: null };
    if (clampBE === 'raise') exitLevel = breakEvenExit(side, a.price);
  }
  const o = { strict: fill.strict ?? true, minVol: fill.minVol ?? 1, nowSec };
  const none = { fillTs: null, fillPx: null, exitTs: null, exitPx: null };
  if (cover && t + (a.windowH + b.windowH) * HOUR > lastSeen(nowSec)) return { status: 'censored', reason: 'window not covered', ...none, net: null, netFrac: null };
  const f = restingFill(series, t, a.price, { ...o, side, windowH: a.windowH });
  if (f.status === 'pending') return { status: 'censored', ...none, net: null, netFrac: null };
  if (f.status === 'unfilled') return { status: 'nofill', ...none, net: 0, netFrac: 0 };
  const base = { fillTs: f.ts, fillPx: a.price };
  const x = restingFill(series, f.ts, exitLevel, { ...o, side: other(side), windowH: b.windowH });
  if (x.status === 'filled') return { status: 'exit', ...base, exitTs: x.ts, exitPx: exitLevel, ...roundTripNet(side, a.price, exitLevel) };
  if (x.status === 'pending') return { status: 'censored', ...base, exitTs: null, exitPx: null, net: null, netFrac: null };
  const p = bailPrice(series, f.ts, b.windowH, bail.mode, { exitSide: other(side) });
  if (p == null) return { status: 'censored', reason: 'no bail print', ...base, exitTs: null, exitPx: null, net: null, netFrac: null };
  return { status: 'bail', ...base, exitTs: f.ts + b.windowH * HOUR, exitPx: p, ...roundTripNet(side, a.price, p) };
}

/* Several entry arms against ONE shared exit and bail, so arms cannot desync. arms = { name: legs[0] }. */
export function scorePaired(series, t, { arms, exit, fill, bail, clampBE, cover, nowSec }) {
  return Object.fromEntries(Object.entries(arms).map(([k, leg]) => [k, scoreRoundTrip(series, t, { legs: [leg, exit], fill, bail, clampBE, cover, nowSec })]));
}
