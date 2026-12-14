/* strategy-sim.mjs — the PLAN-LONG-HORIZON day rule (LHZ2 + LHZ11 stand-aside, LHZ13 trailing rank; blend + volume-cap shadow arm). PURE.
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

/* Shadow arm (blend rank + volume-capped size). Day keys are floor((ts - dayOffsetSec) / DAY), as the prototype. */
export const dayKey = (ts, shadow) => Math.floor((ts - shadow.dayOffsetSec) / DAY);

/* rows → Map(dayKey → { min, lv, hv }): the day's lowest avgLow and its low/high traded volume. */
export function dailyStats(rows, shadow) {
  const out = new Map();
  for (const x of rows) {
    const k = dayKey(x.ts, shadow);
    const d = out.get(k) || { min: Infinity, lv: 0, hv: 0 };
    if (x.avgLowPrice) d.min = Math.min(d.min, x.avgLowPrice);
    d.lv += x.lowPriceVolume || 0; d.hv += x.highPriceVolume || 0;
    out.set(k, d);
  }
  return out;
}

/* Margin fraction × share of prior days whose low reached the day before's low (a 24h-low bid filling). */
export function scanScore(days, levels, ts, shadow) {
  if (!levels || marginOf(levels) <= 0) return 0;
  const k = dayKey(ts, shadow);
  let hit = 0, n = 0;
  for (let j = 1; j <= shadow.scanDays; j++) {
    const a = days.get(k - j), b = days.get(k - j - 1);
    if (a && b && a.min < Infinity && b.min < Infinity) { n++; if (a.min <= b.min) hit++; }
  }
  return n >= shadow.scanMinDays ? (marginOf(levels) / levels.bid) * hit / n : 0;
}

/* Units: the slot budget, capped at volCapFrac of the mean thin-side daily volume over prior days; at least 1. */
export function shadowSize(days, levels, ts, shadow) {
  const byBudget = Math.floor(shadow.slotBudgetGp / levels.bid);
  const k = dayKey(ts, shadow), v = [];
  for (let j = 1; j <= shadow.volCapDays; j++) { const d = days.get(k - j); if (d) v.push(Math.min(d.lv, d.hv)); }
  if (v.length < shadow.volCapMinDays) return Math.max(1, byBudget);
  const cap = Math.max(1, Math.floor(shadow.volCapFrac * v.reduce((a, b) => a + b, 0) / v.length));
  return Math.max(1, Math.min(byBudget, cap));
}

/* candidates: [{ name, levels, score, scan }] → top rule.slots by summed rank position on trailing score and scan
 * score, among items with positive margin and either score positive. */
export function rankBlend(candidates, { rule, standAside = false }) {
  if (standAside) return [];
  const z = candidates.filter(c => marginOf(c.levels) > 0 && (c.score > 0 || c.scan > 0));
  const byName = (a, b) => String(a.name).localeCompare(String(b.name));
  const pos = key => new Map([...z].sort((a, b) => b[key] - a[key] || byName(a, b)).map((c, i) => [c, i]));
  const rt = pos('score'), rs = pos('scan');
  return z.map(c => ({ c, m: rt.get(c) + rs.get(c) }))
    .sort((a, b) => a.m - b.m || byName(a.c, b.c))
    .slice(0, rule.slots)
    .map(({ c }, k) => ({ ...c, rank: k + 1 }));
}
