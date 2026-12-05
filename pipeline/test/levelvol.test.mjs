#!/usr/bin/env node
import assert from 'node:assert/strict';
import { mergeM5, ownFillDeltas, subtractOwn } from '../lib/market/levelvol.mjs';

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
  assert.deepEqual(ownFillDeltas(7, ev), [{ at: 900, from: 900, qty: 40 }, { at: 1200, from: 900, qty: 20 }, { at: 1500, from: 1500, qty: 25 }]);
  assert.deepEqual(ownFillDeltas(7, ev, 'sell'), [{ at: 1500, from: 1500, qty: 99 }]);
  assert.deepEqual(ownFillDeltas(7, null), []);
});
ok('subtractOwn: buys off the low volume, sells off the high, spilling back to from and never below 0', () => {
  const m5 = [0, 300, 600].map(t => ({ timestamp: t, lowPriceVolume: 10, highPriceVolume: 5 }));
  const r = subtractOwn(m5, { buy: [{ at: 600, from: 300, qty: 14 }], sell: [{ at: 300, from: 0, qty: 99 }] });
  assert.deepEqual(r.map(b => [b.lowPriceVolume, b.highPriceVolume]), [[10, 0], [6, 0], [0, 5]], 'buy spills 600→300 and stops at from; sell clamps at 0 back to from');
  assert.deepEqual(m5[2], { timestamp: 600, lowPriceVolume: 10, highPriceVolume: 5 }, 'input untouched');
  assert.deepEqual(subtractOwn(m5).map(b => b.lowPriceVolume), [10, 10, 10]);
});
console.log(`levelvol: ${pass} passed`);
