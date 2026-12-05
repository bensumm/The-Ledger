#!/usr/bin/env node
import assert from 'node:assert/strict';
import { mergeM5, ownFillDeltas, subtractOwn, sizeAtBid } from '../lib/market/levelvol.mjs';

let pass = 0;
const ok = (name, fn) => { fn(); pass++; console.log('  ✓ ' + name); };

ok('mergeM5: one row per bucket, the live row wins, sorted by time', () => {
  const m = mergeM5([{ timestamp: 600, lowPriceVolume: 1 }, { timestamp: 300, lowPriceVolume: 2 }], [{ timestamp: 600, lowPriceVolume: 9 }, { timestamp: 900, lowPriceVolume: 3 }]);
  assert.deepEqual(m.map(b => [b.timestamp, b.lowPriceVolume]), [[300, 2], [600, 9], [900, 3]]);
  assert.equal(mergeM5([], null).length, 0);
});
ok('ownFillDeltas: filled deltas per slot episode in 5m buckets; a re-placed offer restarts its count; one side only', () => {
  const ev = [{ ts: 1000, slot: 1, type: 'buy', state: 'placed', itemId: 7, price: 50, filled: 0 }, { ts: 1100, slot: 1, type: 'buy', state: 'partial', itemId: 7, price: 50, filled: 40 },
    { ts: 1400, slot: 1, type: 'buy', state: 'cancelled', itemId: 7, price: 50, filled: 60 }, { ts: 1500, slot: 1, type: 'buy', state: 'placed', itemId: 7, price: 50, filled: 0 },
    { ts: 1600, slot: 1, type: 'buy', state: 'partial', itemId: 7, price: 50, filled: 25 }, { ts: 1600, slot: 2, type: 'sell', state: 'partial', itemId: 7, price: 60, filled: 99 },
    { ts: 1600, slot: 3, type: 'buy', state: 'partial', itemId: 8, price: 60, filled: 99 }];
  const u = (at, from, qty, price) => ({ at, from, qty, price, crossed: false });
  assert.deepEqual(ownFillDeltas(7, ev), [u(900, 900, 40, 50), u(1200, 900, 20, 50), u(1500, 1500, 25, 50)]);
  assert.deepEqual(ownFillDeltas(7, ev, 'sell'), [u(1500, 1500, 99, 60)]);
  assert.deepEqual(ownFillDeltas(7, null), []);
});
ok('subtractOwn: buys off the low volume, sells off the high, spilling back to from and never below 0', () => {
  const m5 = [0, 300, 600].map(t => ({ timestamp: t, lowPriceVolume: 10, highPriceVolume: 5 }));
  const r = subtractOwn(m5, { buy: [{ at: 600, from: 300, qty: 14 }], sell: [{ at: 300, from: 0, qty: 99 }] });
  assert.deepEqual(r.map(b => [b.lowPriceVolume, b.highPriceVolume]), [[10, 0], [6, 0], [0, 5]], 'buy spills 600→300 and stops at from; sell clamps at 0 back to from');
  assert.deepEqual(m5[2], { timestamp: 600, lowPriceVolume: 10, highPriceVolume: 5 }, 'input untouched');
  assert.deepEqual(subtractOwn(m5).map(b => b.lowPriceVolume), [10, 10, 10]);
});
ok('ownFillDeltas: a fill that beat its price crossed (sells grossed up from net); slot bound and count reset across items; manual lines stand alone', () => {
  const B = (ts, slot, state, filled, spent, o = {}) => ({ ts, slot, type: 'buy', state, itemId: 7, price: 100, qty: 10, filled, spent, ...o });
  assert.equal(ownFillDeltas(7, [B(0, 1, 'placed', 0, 0), B(300, 1, 'partial', 10, 950)])[0].crossed, true, 'avg 95 under a 100 bid: it swept the asks');
  assert.equal(ownFillDeltas(7, [B(0, 1, 'placed', 0, 0), B(300, 1, 'partial', 10, 1000)])[0].crossed, false);
  const S = { type: 'sell', worthNet: true };
  assert.equal(ownFillDeltas(7, [B(0, 1, 'placed', 0, 0, S), B(300, 1, 'complete', 10, 1030, { ...S, taxAmt: 20 })], 'sell')[0].crossed, true, 'gross 1,050 over 10 beats a 100 ask');
  const ev = [B(0, 1, 'placed', 0, 0), B(300, 1, 'partial', 10, 1000), { ...B(3000, 1, 'placed', 0, 0), itemId: 9 }, { ...B(3300, 1, 'complete', 10, 1000), itemId: 9 }, B(9000, 1, 'complete', 5, 500)];
  assert.deepEqual(ownFillDeltas(7, ev).map(o => [o.at, o.from, o.qty]), [[300, 0, 10], [9000, 3300, 5]], 'another item in the slot resets the count and bounds from');
  const M = [B(1000, 8, 'complete', 2, 200), B(2000, 8, 'complete', 3, 300)];
  assert.deepEqual(ownFillDeltas(7, M).map(o => [o.at, o.from, o.qty]), [[900, 900, 2], [1800, 1800, 3]]);
});
ok('subtractOwn: a crossed fill comes off the other side; the spill is by time only', () => {
  const m5 = [0, 300, 600].map((t, i) => ({ timestamp: t, lowPriceVolume: 10, highPriceVolume: 10, avgLowPrice: [99, 110, 100][i], avgHighPrice: [120, 105, 101][i] }));
  const x = subtractOwn(m5, { buy: [{ at: 600, from: 600, qty: 4, price: 100, crossed: true }] });
  assert.deepEqual(x.map(b => [b.lowPriceVolume, b.highPriceVolume]), [[10, 10], [10, 10], [10, 6]], 'a crossing buy thins the instabuy side');
  const y = subtractOwn(m5, { buy: [{ at: 600, from: 0, qty: 15, price: 100 }] });
  assert.deepEqual(y.map(b => b.lowPriceVolume), [10, 5, 0], 'the spill drains the next bucket back whatever its average price');
  const s = subtractOwn(m5, { sell: [{ at: 600, from: 600, qty: 3, price: 100, crossed: true }] });
  assert.deepEqual(s.map(b => [b.lowPriceVolume, b.highPriceVolume]), [[10, 10], [10, 10], [7, 10]], 'a crossing sell thins the instasell side');
});
ok('sizeAtBid: the largest of size, ½, ¼ the frontier covers at or under the bid, with its hours to fill', () => {
  const E = 1_800_000_000 - (1_800_000_000 % 300), m5 = [];
  for (let d = 0; d < 9; d++) for (let h = 0; h < 24; h++) m5.push({ timestamp: E - d * 86400 - (h + 1) * 3600, avgLowPrice: 100, lowPriceVolume: 10 });
  assert.deepEqual(sizeAtBid(m5, { bid: 100, size: 200, endSec: E }), { units: 200, of: 200, hours: (19 * 3600 + 300) / 3600 }, '240 a day at 100 covers the limit; the 20th 10-unit bucket closes 19h05 after the start');
  assert.deepEqual(sizeAtBid(m5, { bid: 100, size: 800, endSec: E }), { units: 200, of: 800, hours: (19 * 3600 + 300) / 3600 }, 'size and ½ uncovered, ¼ = 200 covered');
  assert.deepEqual(sizeAtBid(m5, { bid: 100, size: 2000, endSec: E }), { units: 0, of: 2000, hours: null }, 'not even ¼');
  assert.equal(sizeAtBid(m5, { bid: 99, size: 200, endSec: E }).units, 0, 'nothing traded at or under 99');
  assert.deepEqual([sizeAtBid(m5, { bid: 100, size: null, endSec: E }), sizeAtBid([], { bid: 100, size: 200, endSec: E }), sizeAtBid(m5, { bid: null, size: 200, endSec: E })], [null, null, null]);
});
console.log(`levelvol: ${pass} passed`);
