/* strategy-sim.mjs — the PLAN-LONG-HORIZON day rule (LHZ2 + LHZ11 stand-aside, LHZ13 trailing rank). PURE.
 * Rows are archive 5m rows ascending by ts (seconds): { ts, avgLowPrice, avgHighPrice, lowPriceVolume,
 * highPriceVolume }. Levels at row i read only rows before i. One unit, one position at a time per item. */
import { tax } from '../../../js/money-math.js';
import { breakEven } from '../../../js/quotecore.js';

const DAY = 86400;

export const netOf = p => p - tax(p);
export const marginOf = L => (L ? netOf(L.ask) - L.bid : -Infinity);
const quantile = (sorted, p) => sorted[Math.floor(p * (sorted.length - 1))];

/* Trailing-window levels ending before index i (or before `ts` when i = rows.length). */
export function levelsAt(rows, i, rule, ts = rows[i]?.ts) {
  const lo = [], hi = [];
  for (let j = i - 1; j >= 0 && rows[j].ts >= ts - rule.lookbackSec; j--) {
    if (rows[j].avgLowPrice) lo.push(rows[j].avgLowPrice);
    if (rows[j].avgHighPrice) hi.push(rows[j].avgHighPrice);
  }
  if (lo.length < rule.minPrints || hi.length < rule.minPrints) return null;
  hi.sort((a, b) => a - b);
  return { bid: Math.min(...lo), ask: quantile(hi, rule.askQuantile) };
}

/* Levels per row, recomputed when rule.refreshSec has passed since the last refresh. */
export function levelSeries(rows, rule) {
  const out = new Array(rows.length);
  let cur = null, tRef = -Infinity;
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].ts - tRef >= rule.refreshSec) { cur = levelsAt(rows, i, rule); tRef = rows[i].ts; }
    out[i] = cur;
  }
  return out;
}

/* Calendar dates 'YYYY-MM-DD' → local-midnight epoch seconds. */
export const eventTimes = dates => dates.map(d => { const [y, m, dd] = d.split('-').map(Number); return new Date(y, m - 1, dd).getTime() / 1000; });

export const inStandAside = (ts, events, rule) =>
  events.some(e => ts >= e - rule.standAsideBeforeDays * DAY && ts < e + rule.standAsideAfterDays * DAY);

/* One-unit simulation. Entries only when entryFrom ≤ ts < entryUntil and at most maxTrades trades.
 * → [{ t0, t1, cost, exit, pct, how: 'sold'|'forced'|'open' }]; an 'open' trade is marked at the last avgLow. */
export function simulateOneUnit(rows, { rule, events = [], levels = levelSeries(rows, rule), entryFrom = -Infinity, entryUntil = Infinity, maxTrades = Infinity } = {}) {
  const trades = [];
  const close = (st, i, exit, how) => trades.push({ t0: rows[st.i].ts, t1: rows[i].ts, cost: st.cost, exit, pct: (netOf(exit) - st.cost) / st.cost * 100, how });
  let st = null;
  for (let i = 0; i < rows.length; i++) {
    const x = rows[i], L = levels[i];
    if (!L) continue;
    if (!st) {
      if (trades.length >= maxTrades || x.ts < entryFrom || x.ts >= entryUntil) continue;
      if (inStandAside(x.ts, events, rule) || marginOf(L) <= 0) continue;
      if (x.avgLowPrice && x.lowPriceVolume >= 1 && x.avgLowPrice <= L.bid) st = { i, cost: L.bid };
      continue;
    }
    if (i === st.i) continue;
    const target = netOf(L.ask) < st.cost ? breakEven(st.cost) : L.ask;
    if (x.avgHighPrice && x.highPriceVolume >= 1 && x.avgHighPrice >= target) { close(st, i, target, 'sold'); st = null; }
    else if ((x.ts - rows[st.i].ts) / DAY >= rule.holdDays && x.avgLowPrice) { close(st, i, x.avgLowPrice, 'forced'); st = null; }
  }
  if (st) {
    let k = rows.length - 1;
    while (k > st.i && !rows[k].avgLowPrice) k--;
    close(st, k, rows[k].avgLowPrice || st.cost, 'open');
  }
  return trades;
}

/* Sum of pct over closed trades that exited before ts and entered within the trailing window. */
export const trailingScore = (trades, ts, rule) =>
  trades.reduce((a, t) => a + (t.how !== 'open' && t.t1 < ts && t.t0 >= ts - rule.trailDays * DAY ? t.pct : 0), 0);

/* candidates: [{ id, name, levels, score }] → the top rule.slots by score with score > 0 and positive margin. */
export function rankPicks(candidates, { rule, standAside = false }) {
  if (standAside) return [];
  return candidates
    .filter(c => c.score > 0 && marginOf(c.levels) > 0)
    .sort((a, b) => b.score - a.score || String(a.name).localeCompare(String(b.name)))
    .slice(0, rule.slots)
    .map((c, k) => ({ ...c, rank: k + 1 }));
}
