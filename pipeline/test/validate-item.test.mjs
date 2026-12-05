/* validate-item.test.mjs — rolling 24h slicing, time-to-fill replay, size frontier, speed grid, peak re-verify, probes. */
import assert from 'node:assert/strict';
import { rungLevels, speedGrid, honestStatus, probePairs, INSTANT, throughLive } from '../commands/validate-item.mjs';
import { rollingBlocks, kOfN, unitsAt, timeToFill, sizeLevel, frontier, BLOCKS } from '../lib/market/levelvol.mjs';
import { netMargin } from '../../js/money-math.js';

let pass = 0;
const ok = (name, fn) => { fn(); pass++; console.log('  ✓ ' + name); };
const DAY = 86400, END = 1_800_000_000 - 7 * 3600 - 1500;   // deliberately not midnight- or hour-aligned (5m-aligned)
const bar = (ts, lo, lv, hi = null, hv = 0) => ({ timestamp: ts, avgLowPrice: lo, lowPriceVolume: lv, avgHighPrice: hi, highPriceVolume: hv });

ok('blocks are rolling 24h windows ending at the given second, not calendar days', () => {
  const m5 = [bar(END - 300, 10, 1), bar(END - DAY, 11, 1), bar(END - DAY - 300, 12, 1), bar(END, 13, 1)];
  const b = rollingBlocks(m5, END);
  assert.equal(b.length, BLOCKS);
  assert.deepEqual(b[0].rows.map(r => r.avgLowPrice), [10, 11]);
  assert.deepEqual(b[1].rows.map(r => r.avgLowPrice), [12]);
  assert.equal(b[0].to, END);
  assert.equal(b[7].from, END - 8 * DAY);
});

// Block i's low is 100 + i; each block's high is 200 − i.
const series = Array.from({ length: 8 }, (_, i) => [bar(END - i * DAY - 3600, 100 + i, 10, 200 - i, 10), bar(END - i * DAY - 7200, 150, 1000, 160, 1000)]).flat();
const blocks = rollingBlocks(series, END);

ok('k-of-n levels: bid = k-th lowest block low, ask = k-th highest block high', () => {
  assert.equal(kOfN(blocks, 'bid', 6), 105);
  assert.equal(kOfN(blocks, 'ask', 6), 195);
  const lv = rungLevels(blocks);
  assert.equal(lv.bid.everyDay, 107);
  assert.equal(lv.bid.q50, 103);
  assert.equal(lv.ask.everyDay, 193);
  assert.equal(lv.ask.recent50, 199);   // 2nd highest of the 3 newest blocks (200, 199, 198)
});

ok('units at a level count only buckets at or beyond it', () => {
  assert.equal(unitsAt(blocks[0].rows, 'bid', 100), 10);
  assert.equal(unitsAt(blocks[0].rows, 'bid', 150), 1010);
  assert.equal(unitsAt(blocks[0].rows, 'ask', 160), 1010);
});

ok('time to fill: replayed from the time of day of endSec on each prior day; a full 24h horizon per start; never fills → >24h', () => {
  const flat = [];
  for (let t = END - 9 * DAY; t < END; t += 300) flat.push(bar(t, 100, 100));
  const r = timeToFill(flat, { side: 'bid', level: 100, size: 1200, endSec: END });
  assert.equal(r.starts, BLOCKS);
  assert.equal(r.median, 1);
  assert.equal(r.within4, 1);
  const none = timeToFill(flat, { side: 'bid', level: 99, size: 1, endSec: END });
  assert.equal(none.median, Infinity);
  assert.equal(none.within24, 0);
  const diurnal = [];
  for (let t = END - 9 * DAY; t < END; t += 300) diurnal.push(bar(t, 100, ((t - END) % DAY + DAY) % DAY < 2 * 3600 ? 100 : 1));
  assert.equal(timeToFill(diurnal, { side: 'bid', level: 100, size: 1200, endSec: END }).median, 1, 'a start at the busy hour of day fills in an hour');
  assert.ok(timeToFill(diurnal, { side: 'bid', level: 100, size: 1200, endSec: END + 12 * 3600 }).median > 10, 'the same series from a quiet hour takes far longer');
});
ok('instant: a level at or through the live print fills on placement', () => {
  const lt = { low: 100, high: 110, lowTime: 1000, highTime: 1000 }, at = (side, L, x = lt, now = 1600) => throughLive(side, L, x, now);
  assert.deepEqual([at('bid', 110), at('bid', 109), at('ask', 100), at('ask', 101), at('bid', 999, null)], [true, false, true, false, false]);
  assert.deepEqual([at('bid', 110, lt, 1000 + 15 * 60), at('bid', 110, lt, 1001 + 15 * 60), at('ask', 100, { low: 100 })], [true, false, false], 'a print older than 15m (or undated) proves nothing');
  assert.deepEqual([INSTANT.median, INSTANT.within24, INSTANT.instant], [0, 1, true]);
});

ok('size frontier: per-block size level, the 6th best of 8 on each leg', () => {
  assert.equal(sizeLevel(blocks[0].rows, 'bid', 10), 100);
  assert.equal(sizeLevel(blocks[0].rows, 'bid', 11), 150);
  const small = frontier(blocks, 10);
  assert.deepEqual([small.bid, small.ask], [105, 195]);
  assert.equal(small.net, netMargin(105, 195));
  const big = frontier(blocks, 500);
  assert.deepEqual([big.bid, big.ask], [150, 160]);
  assert.equal(frontier(blocks, 5000).bid, null);
  const today = [{ rows: [{ timestamp: 0, avgLowPrice: 120, lowPriceVolume: 10, avgHighPrice: 130, highPriceVolume: 10 }] }, ...Array.from({ length: 7 }, () => ({ rows: [{ timestamp: 0, avgLowPrice: 90, lowPriceVolume: 10, avgHighPrice: 200, highPriceVolume: 10 }] }))];
  assert.deepEqual([frontier(today, 10).bid, frontier(today, 10).ask], [120, 130], 'today must cover too: cheaper (and richer) old days never vouch alone');
  assert.equal(frontier([{ rows: [] }, ...today.slice(1)], 10).bid, null, 'nothing traded today → no frontier');
});

ok('speed grid: pairs with net > 0 only, marks the gp/hour-best and gp/flip-best rows', () => {
  const t = { 'bid|100': { median: 10, within24: 0.8 }, 'bid|110': { median: 1, within24: 1 }, 'ask|150': { median: 1, within24: 1 }, 'ask|200': { median: 9, within24: 0.5 } };
  const g = speedGrid([100, 110], [150, 200, 90], (side, L) => t[`${side}|${L}`], 10);
  assert.equal(g.rows.length, 4);
  assert.equal(g.bestFlip.bid, 100); assert.equal(g.bestFlip.ask, 200);
  assert.equal(g.bestHour.bid, 110); assert.equal(g.bestHour.ask, 150);
  assert.equal(g.bestHour.trip, 2);
  assert.equal(g.rows.find(r => r.bid === 100 && r.ask === 200).both, 0.4);
});

ok('a warned PASS (ask above the peak level) shows the status re-verified at the peak', () => {
  const warned = { f: { peak: { gap: 50, level: 1000 } }, j: { status: 'PASS' } };
  assert.deepEqual(honestStatus(warned, { f: { ask: 1000 }, j: { status: 'FAIL' } }), { status: 'FAIL', reverified: true, peakAsk: 1000 });
  const clean = { f: { peak: { gap: -5, level: 1000 } }, j: { status: 'PASS' } };
  assert.deepEqual(honestStatus(clean, { f: { ask: 1000 }, j: { status: 'FAIL' } }), { status: 'PASS', reverified: false });
  assert.equal(honestStatus({ ...warned, j: { status: 'FAIL' } }, { f: {}, j: { status: 'PASS' } }).status, 'FAIL');
});

ok('probe pairs: 1-unit buy then sell within 15 min, sell shown gross (worth + tax)', () => {
  const e = (ts, type, spent, x = {}) => ({ ts, type, state: 'complete', itemId: 7, qty: 1, filled: 1, spent, ...x });
  const p = probePairs([e(100, 'buy', 4132), e(110, 'sell', 3958, { worthNet: true, taxAmt: 80 }), e(5000, 'buy', 4100), e(9000, 'sell', 4000)], 7);
  assert.deepEqual(p, [{ ts: 110, buy: 4132, sell: 4038, sellWorth: 3958 }]);
});

console.log(`validate-item: ${pass} passed`);
