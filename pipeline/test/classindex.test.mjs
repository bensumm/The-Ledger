#!/usr/bin/env node
/**
 * classindex.test.mjs — the per-class market index (PLAN-SURFACE-CONTEXT SVX5).
 *
 * BUSINESS REQUIREMENTS:
 *   - A class's index for a day is the median log change in level over its items, by local day.
 *   - A day with too few items moving has no entry, and a change spanning it is unknown, never a guess.
 *   - A missing, unreadable or old cache reads as no index.
 *
 * Synthetic fixtures only. Run: `node pipeline/test/classindex.test.mjs`.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { dailyLevels, buildClassIndex, indexChange, writeIndex, readIndex, dayKey, INDEX_MAX_AGE_H, INDEX_MIN_ITEMS } from '../lib/market/classindex.mjs';

let pass = 0, fail = 0;
const ok = (name, fn) => { try { fn(); pass++; console.log(`  ✓ ${name}`); } catch (e) { fail++; console.log(`  ✗ ${name}\n    ${e.message}`); } };
const K = d => dayKey(new Date(2026, 11, d, 12).getTime() / 1000);
/* An item at `base` that steps by `step` (log) into each day listed in `up`. Days 1..8 of December. */
const item = (base, up = {}, skip = []) => { const L = new Map(); let v = base; for (let d = 1; d <= 8; d++) { v *= Math.exp(up[d] ?? 0); if (!skip.includes(d)) L.set(K(d), v); } return L; };

ok('daily level: the median of a local day\'s priced buckets; a thin day is left out', () => {
  const t0 = new Date(2026, 11, 3, 0, 30).getTime() / 1000;
  const s = [...Array.from({ length: 9 }, (_, i) => ({ timestamp: t0 + i * 3600, avgHighPrice: 100 + i })), ...Array.from({ length: 5 }, (_, i) => ({ timestamp: t0 + 86400 + i * 3600, avgHighPrice: 500 })), { timestamp: t0 + 3600, avgHighPrice: null }];
  const L = dailyLevels(s);
  assert.equal(L.get(K(3)), 104); assert.equal(L.has(K(4)), false);
});
ok('index: the class median per day, classes apart; too few items is no entry', () => {
  const big = Array.from({ length: INDEX_MIN_ITEMS }, (_, i) => item(2e7 + i, { 5: 0.02, 6: i === 0 ? 0.5 : -0.01 }));
  const churn = Array.from({ length: INDEX_MIN_ITEMS - 1 }, () => item(5000, { 5: 0.1 }));
  const ix = buildClassIndex([...big, ...churn, item(500, { 5: 1 })]);
  assert.ok(Math.abs(ix.big[K(5)] - 0.02) < 1e-9); assert.ok(Math.abs(ix.big[K(6)] + 0.01) < 1e-9, 'one outlier does not move a median');
  assert.equal(ix.big[K(1)], undefined, 'no change into the first day'); assert.deepEqual(ix.churn, {}); assert.deepEqual(ix.mid, {});
});
ok('change: the sum over the days after `from` up to `to`; a gap in between is unknown', () => {
  const ix = buildClassIndex(Array.from({ length: INDEX_MIN_ITEMS }, () => item(2e7, { 5: 0.02, 6: -0.01, 7: 0.03 })));
  assert.ok(Math.abs(indexChange(ix, 'big', K(4), K(6)) - 0.01) < 1e-9);
  assert.ok(Math.abs(indexChange(ix, 'big', K(5), K(7)) - 0.02) < 1e-9);
  assert.equal(indexChange(ix, 'big', K(6), K(6)), null); assert.equal(indexChange(ix, 'mid', K(4), K(6)), null); assert.equal(indexChange(null, 'big', K(4), K(6)), null);
  const gap = buildClassIndex(Array.from({ length: INDEX_MIN_ITEMS }, () => item(2e7, { 5: 0.02 }, [6])));
  assert.equal(indexChange(gap, 'big', K(4), K(7)), null);
  const yr = dayKey(new Date(2027, 0, 1, 12).getTime() / 1000), ny = { big: { [yr]: 0.01, [K(31)]: 0.02 } };
  assert.ok(Math.abs(indexChange(ny, 'big', K(30), yr) - 0.03) < 1e-9, 'the day before the 1st is the 31st');
});
ok('cache: round trip, then missing, corrupt and old all read as no index', () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cix-')), 'i.json'), now = 1e12;
  assert.equal(readIndex({ now, file: f }), null);
  writeIndex({ big: { 20261205: 0.01 } }, { now, file: f });
  assert.deepEqual(readIndex({ now: now + 3600e3, file: f }), { big: { 20261205: 0.01 } });
  assert.equal(readIndex({ now: now + (INDEX_MAX_AGE_H + 1) * 3600e3, file: f }), null);
  fs.writeFileSync(f, '{'); assert.equal(readIndex({ now, file: f }), null);
});

console.log(`\nclassindex: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
