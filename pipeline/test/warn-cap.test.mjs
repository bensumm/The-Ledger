/* warn-cap.test.mjs — check-warn-cap's overCap: over the cap fails, scored or small or old rows do not. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { overCap, MIN_N, WINDOW_DAYS } from '../ci/check-warn-cap.mjs';

const T = 1_800_000_000;
const rows = (n, warned, { ts = T, status = 'PASS' } = {}) => Array.from({ length: n }, (_, i) =>
  ({ script: 'verify', ts, status, rules: { r: i < warned ? 'warn' : 'ok' } }));

test('a rule warning on over a quarter of passing picks fails', () => {
  assert.deepEqual(overCap(rows(MIN_N, 11), ['r'], new Set()), [{ name: 'r', warned: 11, n: MIN_N }]);
});
test('at the cap, scored, under MIN_N, or a FAIL row: no finding', () => {
  assert.deepEqual(overCap(rows(MIN_N, 10), ['r'], new Set()), []);
  assert.deepEqual(overCap(rows(MIN_N, 30), ['r'], new Set(['r'])), []);
  assert.deepEqual(overCap(rows(MIN_N - 1, 30), ['r'], new Set()), []);
  assert.deepEqual(overCap(rows(MIN_N, 30, { status: 'FAIL' }), ['r'], new Set()), []);
});
test('only the window before the newest row counts; a deleted rule is never read', () => {
  const old = rows(MIN_N, MIN_N, { ts: T - (WINDOW_DAYS + 1) * 86400 });
  assert.deepEqual(overCap([...old, ...rows(MIN_N, 0)], ['r'], new Set()), []);
  assert.deepEqual(overCap(rows(MIN_N, MIN_N), ['gone'], new Set()), []);
});
