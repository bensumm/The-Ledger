#!/usr/bin/env node
/* reachfill.test.mjs — EPL2f: hand-computed excursions, the trailing window, shrinkage, crossed and untraded hours,
 * and the running max over a rest. */
import assert from 'node:assert/strict';
import { hourExcursions, priorAt, shrunkReach, hourReach, expectedPair, MIN_LOCAL, SHRINK_K } from '../lib/market/reachfill.mjs';

const H = 3600, T0 = Date.UTC(2026, 9, 1) / 1000;
let pass = 0;
const ok = (name, fn) => { fn(); pass++; console.log('  ✓ ' + name); };
const hour = (k, lo, hi, v = 10) => ({ ts: T0 + k * H, avgLowPrice: lo, avgHighPrice: hi, lowPriceVolume: v, highPriceVolume: v });
const five = (k, j, lo, hi) => ({ ts: T0 + k * H + j * 300, avgLowPrice: lo, avgHighPrice: hi, lowPriceVolume: 1, highPriceVolume: 1 });
const EMPTY = { cuts: {}, cells: {} };
// A pooled cell model that says 0.5 at any distance in (0, 0.5): stored excursions 0 and 0.5.
const POOL = { cuts: { 'buy|0': { vol: [], gap: [] }, 'sell|0': { vol: [], gap: [] } }, cells: { 'buy|0': [0, 0.5], 'sell|0': [0, 0.5] } };

ok('excursions: the lowest 5m low under the hour average (buy), the highest high over it (sell)', () => {
  const hx = hourExcursions([hour(0, 100, 110)], [five(0, 0, 99, 111), five(0, 1, 98, 112), five(0, 2, 101, 109)], 'buy');
  assert.equal(hx.get(T0).ext, 98);
  assert.ok(Math.abs(hx.get(T0).x - 0.02) < 1e-12);
  const hs = hourExcursions([hour(0, 100, 110)], [five(0, 0, 99, 111), five(0, 1, 98, 112)], 'sell');
  assert.ok(Math.abs(hs.get(T0).x - 2 / 110) < 1e-12);
});
ok('excursions: incomplete hours are skipped when a complete set is given; an hour with no 5m print is skipped', () => {
  const h1 = [hour(0, 100, 110), hour(1, 100, 110)], m5 = [five(0, 0, 99, 111), five(1, 0, 99, 111)];
  assert.equal(hourExcursions(h1, m5, 'buy', new Set([T0 + H])).size, 1);
  assert.equal(hourExcursions(h1, [five(0, 0, 99, 111)], 'buy').size, 1);
});
ok('prior: only hours that ended by t, inside the trailing window', () => {
  const hx = new Map([[T0, { x: 0.1 }], [T0 + 70 * H, { x: 0.2 }], [T0 + 72 * H, { x: 0.3 }], [T0 + 73 * H, { x: 0.4 }]]);
  assert.deepEqual(priorAt(hx, T0 + 73 * H), [0.2, 0.3]);
  assert.deepEqual(priorAt(hx, T0 + 72 * H), [0.1, 0.2]);
});
ok('shrinkage: under MIN_LOCAL prior hours the pool alone; else (k·pool + count beyond d) / (k + n)', () => {
  assert.equal(shrunkReach(0.4, Array(MIN_LOCAL - 1).fill(1), 0.01), 0.4);
  const prior = [...Array(6).fill(0.02), ...Array(6).fill(0.005)];
  assert.equal(shrunkReach(0.5, prior, 0.01), (SHRINK_K * 0.5 + 6) / (SHRINK_K + 12));
  assert.equal(shrunkReach(0.5, prior, 0.02), (SHRINK_K * 0.5 + 0) / (SHRINK_K + 12), 'an excursion equal to d does not count');
});
ok('hourReach: a crossed hour is 1, an untraded hour 0, otherwise the shrunk pool', () => {
  const prior = Array(12).fill(0);
  assert.equal(hourReach(POOL, { side: 'buy', level: 101, bucket: hour(0, 100, 110), prior }), 1);
  assert.equal(hourReach(POOL, { side: 'buy', level: 99, bucket: { ...hour(0, 100, 110), lowPriceVolume: 0 }, prior }), 0);
  assert.equal(hourReach(POOL, { side: 'buy', level: 99, bucket: hour(0, 100, 110), prior }), (SHRINK_K * 0.5) / 24);
  assert.equal(hourReach(EMPTY, { side: 'buy', level: 99, bucket: hour(0, 100, 110), prior: Array(12).fill(0.05) }), 12 / 24, 'no pooled cell: shrinks toward 0 with weight k');
});
ok('expectedPair: max vs indep, the ask leg after the fill bucket, bail, capital-hours', () => {
  const ts = [1, 2, 3, 4].map(k => T0 + k * H), bail = () => -0.1;
  const a = expectedPair({ t: T0, ts, pE: [0.5, 0.5, 0, 0], pX: [1, 0, 1, 0], agg: 'max', fillH: 2, exitH: 2, askNet: 0.2, bailNetAt: bail });
  assert.ok(Math.abs(a.pFill - 0.5) < 1e-12 && Math.abs(a.eNetFrac - 0.1) < 1e-12 && Math.abs(a.pRT - 0.5) < 1e-12, 'fills in bucket 1 only; its ask reaches in bucket 3, not its own bucket');
  assert.ok(Math.abs(a.hours - (0.5 * 4 + 0.5 * 2)) < 1e-12, 'filled: to the end of the exit bucket; unfilled: the fillH rest');
  const b = expectedPair({ t: T0, ts, pE: [0.5, 0.5, 0, 0], pX: [0, 0, 0, 0], agg: 'indep', fillH: 2, exitH: 2, askNet: 0.2, bailNetAt: bail });
  assert.ok(Math.abs(b.pFill - 0.75) < 1e-12 && Math.abs(b.eNetFrac + 0.075) < 1e-12, 'indep compounds; unreached asks bail');
  assert.equal(expectedPair({ t: T0, ts, pE: [1, 0, 0, 0], pX: [0, 0, 0, 0], fillH: 2, exitH: 2, askNet: 0.2, bailNetAt: () => null }), null, 'no bail print → censored');
});
console.log(`reachfill: ${pass} passed`);
