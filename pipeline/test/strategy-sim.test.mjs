#!/usr/bin/env node
/* strategy-sim.test.mjs — pins pipeline/lib/market/strategy-sim.mjs on synthetic series: levels, touch fill,
 * sell at target, break-even raise, 7-day forced exit, stand-aside, entry window, trailing score, top-8 ranking,
 * and the shadow arm: daily stats, scan score, volume-capped size, blend ranking. */
import assert from 'node:assert/strict';
import { tax } from '../../js/money-math.js';
import { breakEven } from '../../js/quotecore.js';
import { levelsAt, levelSeries, eventTimes, inStandAside, simulateOneUnit, trailingScore, rankPicks, marginOf, dayKey, dailyStats, scanScore, shadowSize, rankBlend } from '../lib/market/strategy-sim.mjs';

let pass = 0;
const ok = (name, fn) => { fn(); pass++; console.log('  ✓ ' + name); };
const RULE = { lookbackSec: 86400, minPrints: 5, askQuantile: 0.75, refreshSec: 3600, holdDays: 7, standAsideBeforeDays: 8, standAsideAfterDays: 7, trailDays: 14, slots: 8 };
const DAY = 86400, T0 = 1_800_000_000;
const row = (ts, lo, hi, lv = 1, hv = 0) => ({ ts, avgLowPrice: lo, avgHighPrice: hi, lowPriceVolume: lv, highPriceVolume: hv });
const pctOf = (cost, exit) => (exit - tax(exit) - cost) / cost * 100;

ok('levels: bid = min avgLow, ask = p75 avgHigh over the prior 24h; under 5 prints is null', () => {
  const rows = [row(T0 - 2 * DAY, 1, 9999)];
  for (let k = 0; k < 8; k++) rows.push(row(T0 + k * 300, 1000 + k, 1100 + 10 * k));
  rows.push(row(T0 + 8 * 300, 2000, 2000));
  const L = levelsAt(rows, rows.length - 1, RULE);
  assert.deepEqual(L, { bid: 1000, ask: 1150 });
  assert.equal(levelsAt(rows, 5, RULE), null);
  const nulls = rows.map(r => ({ ...r, avgHighPrice: r.ts === T0 ? 1100 : null }));
  assert.equal(levelsAt(nulls, nulls.length - 1, RULE), null);
});

ok('levels refresh hourly, not every bucket', () => {
  const rows = [];
  for (let k = 0; k < 30; k++) rows.push(row(T0 + k * 300, 1000 - k, 1100));
  const L = levelSeries(rows, RULE);
  assert.equal(L[11], null);
  assert.equal(L[12].bid, 1000 - 11);
  assert.equal(L[23], L[12]);
  assert.equal(L[24].bid, 1000 - 23);
});

const flat = (n, lo, hi) => Array.from({ length: n }, (_, k) => row(T0 + k * 300, lo, hi));
const levelsFor = (rows, bid, ask) => rows.map(() => ({ bid, ask }));

ok('touch fill at the bid needs avgLow ≤ bid and lowPriceVolume ≥ 1; sells at the ask when avgHigh reaches it', () => {
  const rows = flat(10, 1050, 1100);
  rows[3] = row(rows[3].ts, 990, 1100, 0);
  rows[4] = row(rows[4].ts, 1000, 1100, 1);
  rows[6] = row(rows[6].ts, 1050, 1100, 1, 1);
  const [t, more] = simulateOneUnit(rows, { rule: RULE, levels: levelsFor(rows, 1000, 1100) });
  assert.equal(more, undefined);
  assert.deepEqual({ t0: t.t0, t1: t.t1, cost: t.cost, exit: t.exit, how: t.how }, { t0: rows[4].ts, t1: rows[6].ts, cost: 1000, exit: 1100, how: 'sold' });
  assert.equal(t.pct, pctOf(1000, 1100));
});

ok('no entry while the margin after tax is not positive', () => {
  const rows = flat(10, 1000, 1100);
  assert.deepEqual(simulateOneUnit(rows, { rule: RULE, levels: levelsFor(rows, 1000, 1020) }), []);
});

ok('break-even raise: an ask whose net is under cost is lifted to breakEven(cost)', () => {
  const rows = flat(10, 1050, 1015);
  rows[1] = row(rows[1].ts, 1000, 1015, 1);
  rows[5] = row(rows[5].ts, 1050, 1015, 1, 1);
  rows[7] = row(rows[7].ts, 1050, breakEven(1000), 1, 1);
  const levels = rows.map((_, k) => (k <= 1 ? { bid: 1000, ask: 1100 } : { bid: 900, ask: 1015 }));
  const [t] = simulateOneUnit(rows, { rule: RULE, levels });
  assert.equal(t.t1, rows[7].ts);
  assert.equal(t.exit, breakEven(1000));
  assert.ok(t.exit - tax(t.exit) >= 1000);
});

ok('forced out at avgLow − tax once held 7 days without a sale', () => {
  const rows = Array.from({ length: 24 * 8 + 2 }, (_, h) => row(T0 + h * 3600, 1050, 1080));
  rows[0] = row(T0, 1000, 1080, 1);
  const forcedAt = 24 * 7;
  rows[forcedAt] = row(rows[forcedAt].ts, 950, 1080);
  const [t] = simulateOneUnit(rows, { rule: RULE, levels: levelsFor(rows, 1000, 1100) });
  assert.equal(t.how, 'forced');
  assert.equal(t.t1, T0 + 7 * DAY);
  assert.equal(t.pct, pctOf(1000, 950));
});

ok('an unsold unit at the series end is open, marked at the last avgLow', () => {
  const rows = flat(10, 1050, 1080);
  rows[2] = row(rows[2].ts, 1000, 1080);
  rows[9] = row(rows[9].ts, null, 1080);
  const [t] = simulateOneUnit(rows, { rule: RULE, levels: levelsFor(rows, 1000, 1100) });
  assert.equal(t.how, 'open');
  assert.equal(t.t1, rows[8].ts);
});

ok('stand-aside: no entry from 8 days before to 7 days after an update', () => {
  const [ev] = eventTimes(['2027-03-10']);
  assert.equal(ev, new Date(2027, 2, 10).getTime() / 1000);
  assert.equal(inStandAside(ev - 8 * DAY, [ev], RULE), true);
  assert.equal(inStandAside(ev - 8 * DAY - 1, [ev], RULE), false);
  assert.equal(inStandAside(ev + 7 * DAY - 1, [ev], RULE), true);
  assert.equal(inStandAside(ev + 7 * DAY, [ev], RULE), false);
  const rows = [row(ev - DAY, 1000, 1100), row(ev + 3 * DAY, 1000, 1100), row(ev + 7 * DAY, 1000, 1100)];
  const [t] = simulateOneUnit(rows, { rule: RULE, events: [ev], levels: levelsFor(rows, 1000, 1100) });
  assert.equal(t.t0, ev + 7 * DAY);
});

ok('entry window and maxTrades bound the forward score', () => {
  const rows = flat(20, 1000, 1100).map((r, k) => ({ ...r, highPriceVolume: k % 2 }));
  const levels = levelsFor(rows, 1000, 1100);
  const all = simulateOneUnit(rows, { rule: RULE, levels });
  assert.ok(all.length > 2);
  const one = simulateOneUnit(rows, { rule: RULE, levels, entryFrom: rows[5].ts, entryUntil: rows[7].ts, maxTrades: 1 });
  assert.equal(one.length, 1);
  assert.equal(one[0].t0, rows[5].ts);
  assert.deepEqual(simulateOneUnit(rows, { rule: RULE, levels, entryFrom: rows[19].ts + 1 }), []);
});

ok('trailing score: only trades closed before ts that entered inside the 14-day window', () => {
  const ts = T0 + 30 * DAY;
  const trades = [
    { t0: ts - 3 * DAY, t1: ts - DAY, pct: 2, how: 'sold' },
    { t0: ts - 13 * DAY, t1: ts - 12 * DAY, pct: -1, how: 'forced' },
    { t0: ts - 15 * DAY, t1: ts - 10 * DAY, pct: 50, how: 'sold' },
    { t0: ts - DAY, t1: ts + DAY, pct: 50, how: 'sold' },
    { t0: ts - DAY, t1: ts, pct: 50, how: 'sold' },
    { t0: ts - 2 * DAY, t1: ts - DAY, pct: 50, how: 'open' },
  ];
  assert.equal(trailingScore(trades, ts, RULE), 1);
});

ok('ranking: top 8 by score, score > 0 and positive margin only; none under stand-aside', () => {
  const good = { bid: 1000, ask: 1100 }, bad = { bid: 1000, ask: 1010 };
  const cands = Array.from({ length: 10 }, (_, k) => ({ id: k, name: 'i' + k, levels: good, score: k + 1 }));
  cands.push({ id: 90, name: 'neg-margin', levels: bad, score: 99 }, { id: 91, name: 'no-levels', levels: null, score: 98 }, { id: 92, name: 'zero', levels: good, score: 0 });
  assert.equal(marginOf(null), -Infinity);
  const picks = rankPicks(cands, { rule: RULE });
  assert.deepEqual(picks.map(p => p.id), [9, 8, 7, 6, 5, 4, 3, 2]);
  assert.deepEqual(picks.map(p => p.rank), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(rankPicks(cands, { rule: RULE, standAside: true }), []);
});

const SH = { dayOffsetSec: 0, scanDays: 14, scanMinDays: 8, slotBudgetGp: 150e6, volCapFrac: 0.06, volCapDays: 14, volCapMinDays: 8 };
const D0 = 20000 * DAY; // a day boundary when dayOffsetSec = 0

ok('shadow: daily stats keep the day low and both volumes; day key honours the offset', () => {
  const st = dailyStats([row(D0 + 10, 100, 120, 3, 4), row(D0 + 20, 90, null, 2, 0), row(D0 + DAY, 80, 85, 1, 1)], SH);
  assert.deepEqual(st.get(20000), { min: 90, lv: 5, hv: 4 });
  assert.equal(st.get(20001).min, 80);
  assert.equal(dayKey(D0 + 10, { dayOffsetSec: 3600 }), 19999);
});

ok('shadow: scan score = margin fraction × share of days whose low reached the prior day low; needs 8 days', () => {
  const days = new Map(); const now = D0 + 20 * DAY + 3600; const k = dayKey(now, SH);
  for (let j = 1; j <= 15; j++) days.set(k - j, { min: j % 2 ? 100 : 110, lv: 0, hv: 0 }); // odd j (lower day) reached the day before
  const L = { bid: 1000, ask: 1100 };
  const hits = [...Array(14).keys()].map(i => i + 1).filter(j => days.get(k - j).min <= days.get(k - j - 1).min).length;
  assert.equal(scanScore(days, L, now, SH), (marginOf(L) / 1000) * hits / 14);
  assert.equal(scanScore(days, { bid: 1000, ask: 1010 }, now, SH), 0);
  const few = new Map([...days].slice(0, 6));
  assert.equal(scanScore(few, L, now, SH), 0);
});

ok('shadow: size = slot budget capped at 6% of mean thin-side volume, at least 1; budget only with <8 days', () => {
  const now = D0 + 20 * DAY, k = dayKey(now, SH), days = new Map();
  for (let j = 1; j <= 14; j++) days.set(k - j, { min: 1, lv: 500, hv: 200 }); // thin side 200 → cap 12
  assert.equal(shadowSize(days, { bid: 10e6 }, now, SH), 12);
  assert.equal(shadowSize(days, { bid: 50e6 }, now, SH), 3);
  for (let j = 1; j <= 14; j++) days.set(k - j, { min: 1, lv: 5, hv: 5 });
  assert.equal(shadowSize(days, { bid: 10e6 }, now, SH), 1);
  assert.equal(shadowSize(new Map(), { bid: 10e6 }, now, SH), 15);
  assert.equal(shadowSize(new Map(), { bid: 900e6 }, now, SH), 1);
});

ok('shadow: blend ranks by summed positions on trailing and scan; either positive; positive margin; stand-aside empties', () => {
  const g = { bid: 1000, ask: 1100 };
  const c = [
    { name: 'a', levels: g, score: 5, scan: 0.01 }, { name: 'b', levels: g, score: 1, scan: 0.05 },
    { name: 'c', levels: g, score: 3, scan: 0.03 }, { name: 'd', levels: g, score: 0, scan: 0 },
    { name: 'e', levels: { bid: 1000, ask: 1010 }, score: 9, scan: 0.09 }, { name: 'f', levels: g, score: -1, scan: 0.02 },
  ];
  // positions: score a0 c1 b2 f3 · scan b0 c1 f2 a3 → sums a3 b2 c2 f5 → b, c (name tie-break), a, f
  assert.deepEqual(rankBlend(c, { rule: RULE }).map(p => p.name), ['b', 'c', 'a', 'f']);
  assert.deepEqual(rankBlend(c, { rule: RULE }).map(p => p.rank), [1, 2, 3, 4]);
  assert.deepEqual(rankBlend(c, { rule: RULE, standAside: true }), []);
});

console.log(`strategy-sim: ${pass} passed`);
