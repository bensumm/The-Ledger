// Volume at a price level over rolling 24h blocks of 5m buckets: units at or beyond a level, the level that covers a
// size, the size frontier (k of n blocks) and time to fill. One home for every consumer (PLAN-SIZE-FRONTIER).
import { breakEven } from '../../../js/quotecore.js';
import { netMargin } from '../../../js/money-math.js';

export const BLOCKS = 8, FILL_K = 6, TTF_CAP_H = 24;
const DAY = 86400, H = 3600;
const fin = Number.isFinite;

// Rolling 24h blocks: block 0 = [end − 24h, end), block i ends i×24h earlier. Never calendar days.
export function rollingBlocks(m5, endSec, n = BLOCKS) {
  return Array.from({ length: n }, (_, i) => {
    const to = endSec - i * DAY, from = to - DAY;
    return { from, to, rows: m5.filter(b => b.timestamp >= from && b.timestamp < to) };
  });
}
export const px = (b, side) => side === 'bid' ? b.avgLowPrice : b.avgHighPrice;
export const vol = (b, side) => (side === 'bid' ? b.lowPriceVolume : b.highPriceVolume) || 0;
export const beyond = (p, side, L) => fin(p) && (side === 'bid' ? p <= L : p >= L);
export const unitsAt = (rows, side, L) => rows.reduce((s, b) => s + (beyond(px(b, side), side, L) ? vol(b, side) : 0), 0);
const extreme = (rows, side) => {
  const ps = rows.filter(b => vol(b, side) > 0 && fin(px(b, side))).map(b => px(b, side));
  return ps.length ? (side === 'bid' ? Math.min(...ps) : Math.max(...ps)) : null;
};

// The level reached in at least k of the blocks (bid: k-th lowest block low; ask: k-th highest block high).
export function kOfN(blocks, side, k) {
  const ex = blocks.map(b => extreme(b.rows, side)).filter(fin).sort((a, b) => side === 'bid' ? a - b : b - a);
  return ex.length >= k ? ex[k - 1] : null;
}

// Replay: from every whole-hour start in [end − 8×24h, end − 24h) (a full 24h horizon each), hours until the units
// traded at-or-beyond L reach size. Infinity = not within TTF_CAP_H.
export function timeToFill(m5, { side, level, size, endSec, n = BLOCKS }) {
  const rows = m5.filter(b => beyond(px(b, side), side, level) && vol(b, side) > 0).sort((a, b) => a.timestamp - b.timestamp);
  const t = [];
  for (let st = Math.ceil((endSec - n * DAY) / H) * H; st < endSec - TTF_CAP_H * H; st += H) {
    let c = 0, done = Infinity;
    for (const b of rows) {
      if (b.timestamp < st) continue;
      if (b.timestamp >= st + TTF_CAP_H * H) break;
      c += vol(b, side);
      if (c >= size) { done = (b.timestamp + 300 - st) / H; break; }
    }
    t.push(done);
  }
  if (!t.length) return null;
  const s = [...t].sort((a, b) => a - b), w = h => t.filter(x => x <= h).length / t.length;
  return { median: s[Math.floor(s.length / 2)], within4: w(4), within24: w(TTF_CAP_H), starts: t.length };
}

// Per block, the level at which cumulative volume first covers size; the frontier is the k-th best of those.
export function sizeLevel(rows, side, size) {
  const sorted = rows.filter(b => vol(b, side) > 0 && fin(px(b, side))).sort((a, b) => side === 'bid' ? px(a, side) - px(b, side) : px(b, side) - px(a, side));
  let c = 0;
  for (const b of sorted) { c += vol(b, side); if (c >= size) return px(b, side); }
  return null;
}
export function frontier(blocks, size, k = FILL_K) {
  const best = side => {
    const lv = blocks.map(b => sizeLevel(b.rows, side, size)).filter(fin).sort((a, b) => side === 'bid' ? a - b : b - a);
    return lv.length >= k ? lv[k - 1] : null;
  };
  const bid = best('bid'), ask = best('ask');
  return { size, bid, ask, net: fin(bid) && fin(ask) && ask >= breakEven(bid) ? netMargin(bid, ask) : null };
}


// Archive 5m plus the live 5m tail, one row per bucket (live wins).
export const mergeM5 = (arch, live) => [...new Map([...arch, ...(live || [])].map(b => [b.timestamp, b])).values()].sort((a, b) => a.timestamp - b.timestamp);

// Own fills of one side, per slot episode: logged at `at`, filled in [from, at], from = the slot's previous log line for any
// item (a logged-out fill logs at login). Manual slots (8+) are one trade per line. `crossed`: the fill beat its own
// price, so it took the other side of the book (an at-touch cross is invisible and stays uncrossed).
export function ownFillDeltas(itemId, events, type = 'buy') {
  const out = [], last = new Map(), lastAny = new Map();
  for (const e of (events || []).filter(x => x && (x.type === 'buy' || x.type === 'sell')).sort((a, b) => a.ts - b.ts)) {
    const anyTs = lastAny.get(e.slot);
    lastAny.set(e.slot, e.ts);
    if (e.itemId !== itemId || e.type !== type) { last.delete(e.slot); continue; }
    const manual = e.slot >= 8, key = `${e.slot}|${e.price}`, p = last.get(e.slot), cont = !manual && p && p.key === key && e.state !== 'placed';
    const prev = cont ? p.filled : 0, prevGp = cont ? p.gp : 0, gp = (e.spent || 0) + (e.worthNet ? e.taxAmt || 0 : 0);
    const d = (e.filled || 0) - prev, at = Math.floor(e.ts / 300) * 300, avg = (gp - prevGp) / d;
    if (d > 0) out.push({ at, from: manual ? at : Math.floor((anyTs ?? e.ts) / 300) * 300, qty: d, price: e.price, crossed: e.spent > 0 && (type === 'buy' ? avg < e.price : avg > e.price) });
    last.set(e.slot, { key, filled: Math.max(prev, e.filled || 0), gp: Math.max(prevGp, gp) });
  }
  return out;
}

// A resting buy or a crossing sell prints as instasell (low) volume; a resting sell or a crossing buy as instabuy (high).
// What the logged bucket cannot absorb spills back toward `from`, only into buckets whose price that fill could print at.
export function subtractOwn(m5, { buy = [], sell = [] } = {}) {
  const rule = (list, crossed, key, atOrUnder) => list.filter(o => !!o.crossed === crossed).map(o => ({ ...o, key, atOrUnder }));
  const low = [...rule(buy, false, 'avgLowPrice', true), ...rule(sell, true, 'avgLowPrice', false)].sort((a, b) => a.at - b.at);
  const high = [...rule(sell, false, 'avgHighPrice', false), ...rule(buy, true, 'avgHighPrice', true)].sort((a, b) => a.at - b.at);
  const take = (rows, vkey, own) => {
    const v = new Map(rows.map(b => [b.timestamp, b[vkey] || 0])), byT = new Map(rows.map(b => [b.timestamp, b]));
    const fits = (o, b) => !fin(o.price) || !fin(b[o.key]) || (o.atOrUnder ? b[o.key] <= o.price : b[o.key] >= o.price);
    for (const o of own) {
      let left = o.qty;
      for (let t = o.at; left > 0 && t >= o.from; t -= 300) {
        if (!v.has(t) || (t !== o.at && !fits(o, byT.get(t)))) continue;
        const x = Math.min(left, v.get(t)); v.set(t, v.get(t) - x); left -= x;
      }
    }
    return rows.map(b => ({ ...b, [vkey]: v.get(b.timestamp) }));
  };
  return take(take(m5 || [], 'lowPriceVolume', low), 'highPriceVolume', high);
}
