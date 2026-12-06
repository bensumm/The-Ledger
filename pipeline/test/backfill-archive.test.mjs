/* backfill-archive.test.mjs — BUSINESS REQUIREMENTS for the archive hole-repair job
 * (pipeline/commands/backfill-archive.mjs, added 2026-07-27).
 *
 * HERMETIC + OFFLINE + TIMEZONE-INVARIANT by construction:
 *   - TZ pinned to UTC and every `now` injected — the window grid is computed from epoch math, so a
 *     suite that read the wall clock or a local zone would pass locally and fail on UTC CI.
 *   - NOTHING here touches the network or the real .sqlite: only the two PURE exports are exercised.
 *     Importing the module must not run `main()` (its CLI guard keys off process.argv[1], which is
 *     this test file) — if that regressed, this suite would hang on a live fetch instead of passing.
 *
 * Requirements pinned:
 *   1. windowsFor: returns `days`-worth of slots on the grain's grid, newest-first.
 *   2. windowsFor: the newest slot is the last COMPLETE bucket — never the in-progress one (fetching
 *      a partial bucket would archive a half-formed hour as if it were final).
 *   3. windowsFor: grid alignment holds for a `now` at an arbitrary offset inside a bucket.
 *   4. windowsFor: an unknown grain throws rather than silently walking a bogus step.
 *   5. holeRuns: merges CONTIGUOUS missing buckets, splits on a gap, returns ascending — this is what
 *      turns 1012 bare timestamps into a legible 51-run report.
 *   6. holeRuns: tolerates a descending input (the caller filters a descending window list).
 *   7. failureBackoff: consecutive failed requests back off exponentially and stop the run at the cap,
 *      so a struggling wiki API is never hit at full pace.
 */
process.env.TZ = 'UTC';   // pin BEFORE any Date use; every `now` below is injected explicitly too

import assert from 'node:assert/strict';
import { windowsFor, holeRuns, spanLine, failureBackoff, MAX_CONSEC_FAIL, prematureZero } from '../commands/backfill-archive.mjs';
import { storable, EMPTY_SETTLE_MS } from '../lib/market/marketfetch.mjs';

let n = 0;
function ok(name, fn) { fn(); n++; console.log('  ✓ ' + name); }

const HOUR = 3600;
// A `now` deliberately 37m12s INTO the 12:00 bucket, so "last complete" must be 11:00 — not 12:00.
const NOW = Date.UTC(2026, 0, 15, 12, 37, 12);

// ── 1/2/3. windowsFor: count, grid, and the last-COMPLETE-bucket rule ────────────────────────────
ok('windowsFor(1h): 2 days → 48 slots, newest-first, exactly 1h apart', () => {
  const w = windowsFor('1h', 2, NOW);
  assert.equal(w.length, 48, '2 days of hourly slots');
  for (let i = 1; i < w.length; i++) {
    assert.equal(w[i - 1] - w[i], HOUR, `slot ${i} is one hour older than its predecessor`);
  }
});

ok('windowsFor(1h): newest slot is the last COMPLETE bucket, never the in-progress one', () => {
  const w = windowsFor('1h', 1, NOW);
  assert.equal(w[0], Math.floor(Date.UTC(2026, 0, 15, 11, 0, 0) / 1000),
    'now=12:37 ⇒ newest requested bucket is 11:00 (12:00 is still filling)');
});

ok('windowsFor(5m): grid-aligns to the 5m step from an off-grid now', () => {
  const w = windowsFor('5m', 1, NOW);
  assert.equal(w.length, 288, 'one day of 5m slots');
  assert.equal(w[0], Math.floor(Date.UTC(2026, 0, 15, 12, 30, 0) / 1000),
    'now=12:37:12 ⇒ last complete 5m bucket is 12:30');
  assert.equal(w[0] % 300, 0, 'every slot sits on the 5m grid the API accepts');
});

// ── 4. Unknown grain fails loudly ────────────────────────────────────────────────────────────────
ok('windowsFor: an unknown grain throws (never walks a bogus step)', () => {
  assert.throws(() => windowsFor('6h', 1, NOW), /unknown grain/i);
});

// ── 5/6. holeRuns: the report-shaping primitive ──────────────────────────────────────────────────
ok('holeRuns: merges contiguous buckets and splits on a gap, ascending', () => {
  const base = Math.floor(Date.UTC(2026, 0, 15, 0, 0, 0) / 1000);
  // three contiguous, a one-bucket gap, then two contiguous
  const missing = [base, base + HOUR, base + 2 * HOUR, base + 4 * HOUR, base + 5 * HOUR];
  const runs = holeRuns(missing, HOUR);
  assert.equal(runs.length, 2, 'the present bucket at +3h splits the holes into two runs');
  assert.deepEqual(
    runs.map(r => [r.from, r.to, r.n]),
    [[base, base + 2 * HOUR, 3], [base + 4 * HOUR, base + 5 * HOUR, 2]],
  );
});

ok('holeRuns: a descending input (the caller\'s window order) still yields ascending runs', () => {
  const base = Math.floor(Date.UTC(2026, 0, 15, 0, 0, 0) / 1000);
  const runs = holeRuns([base + 2 * HOUR, base + HOUR, base], HOUR);
  assert.equal(runs.length, 1, 'the three are contiguous regardless of input order');
  assert.deepEqual([runs[0].from, runs[0].to, runs[0].n], [base, base + 2 * HOUR, 3]);
});

ok('holeRuns: an isolated bucket is a run of 1; an empty input is no runs', () => {
  const base = Math.floor(Date.UTC(2026, 0, 15, 0, 0, 0) / 1000);
  assert.deepEqual(holeRuns([base], HOUR).map(r => r.n), [1]);
  assert.deepEqual(holeRuns([], HOUR), []);
});

ok('spanLine: states the real depth in days, and says so plainly on a cold grain', () => {
  const o = Math.floor(Date.UTC(2026, 4, 29, 3, 0, 0) / 1000), nw = o + 10 * 86400 + 12 * HOUR;
  assert.equal(spanLine('1h', o, nw, 252), 'span /1h: 2026-05-29T03:00:00Z → 2026-06-08T15:00:00Z (10.5d) · 252 bucket(s) stored');
  assert.match(spanLine('5m', null, null, 0), /empty/);
});

// ── 7. failureBackoff: courtesy to the wiki ────────────────────────────────────────────────────
ok('failureBackoff: no wait before any failure; 2s, 4s, 8s… then STOP at the cap', () => {
  assert.deepEqual(failureBackoff(0), { waitMs: 0, stop: false });
  assert.deepEqual(failureBackoff(1), { waitMs: 2000, stop: false });
  assert.deepEqual(failureBackoff(2), { waitMs: 4000, stop: false });
  for (let k = 1; k < MAX_CONSEC_FAIL; k++) assert.equal(failureBackoff(k).stop, false, `failure ${k} keeps going`);
  assert.equal(failureBackoff(MAX_CONSEC_FAIL).stop, true, 'the cap stops the run');
  assert.ok(failureBackoff(MAX_CONSEC_FAIL - 1).waitMs <= 60000, 'the longest wait stays under a minute');
});

ok('an empty payload is stored only after the settle margin; a stored early zero is a hole', () => {
  const ts = Math.floor(Date.UTC(2026, 7, 17, 5, 0, 0) / 1000), close = (ts + 300) * 1000;
  assert.equal(storable('5m', ts, {}, close + 4000), false, 'asked seconds after the close: not stored');
  assert.equal(storable('5m', ts, {}, close + EMPTY_SETTLE_MS), true, 'still empty after the margin: real downtime, stored');
  assert.equal(storable('5m', ts, { 2: {} }, close + 4000), true, 'a payload with rows is always stored');
  assert.equal(storable('5m', ts, null, close + 4000), false);
  assert.equal(prematureZero('5m', { ts, rows: 0, storedAt: close + 4000 }), true);
  assert.equal(prematureZero('5m', { ts, rows: 0, storedAt: close + 10 * 60000 }), false, 'a late zero is downtime');
  assert.equal(prematureZero('5m', { ts, rows: 1500, storedAt: close + 4000 }), false);
  assert.equal(prematureZero('1h', { ts, rows: 0, storedAt: (ts + 3600) * 1000 + 4000 }), true, 'the margin counts from the 1h close');
});

console.log(`All ${n} checks passed.`);
