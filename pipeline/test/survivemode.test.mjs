#!/usr/bin/env node
/**
 * survivemode.test.mjs — acceptance fixtures for surviveMode() (P1).
 *
 * surviveMode() is the POST-fetch survival doctrine renderMode() applies to each fetched+quoted row:
 * the SPEC-DRIVEN confirm (a spec with confirm:'falling', i.e. scalp, requires a falling regime and never rests
 * overnight) and the overnight-POSTURE filters. Pins the discardReason→disc-counter map. The falling label
 * itself drops nothing.
 *
 * No live data (CLAUDE.md rule 4).
 * Run: `node pipeline/test/survivemode.test.mjs`  (exits non-zero on any failure).
 */
import assert from 'node:assert/strict';
import { surviveMode } from '../lib/signal/gatecandidates.mjs';

let pass = 0;
const ok = (name, fn) => { fn(); pass++; console.log('  ✓ ' + name); };

// a clean, surviving quote row; individual tests override fields via spread.
const row = (over = {}) => ({ falling: false, rising: false, mom: 'ranging', regimeLabel: 'flat', reliable: true, optBuy: 1000, ...over });

// a 24h+ 5m series whose 16–24h-ago overnight window prints a low below bid*0.97 → overnightStaleRisk true.
function stale5m(bid) {
  const now = Date.now() / 1000, pts = [];
  for (let h = 24; h >= 0; h -= 0.25) {                 // 15-min spacing over 24h → ~97 points (≥24)
    const inWin = h >= 16 && h <= 24;                   // the OVERNIGHT_SPAN_H=8 forward window
    pts.push({ timestamp: now - h * 3600, avgLowPrice: inWin ? Math.round(bid * 0.90) : bid });
  }
  return pts;
}

console.log('surviveMode() acceptance:');

/* --- falling-exclusion (+ phase rescue) --------------------------------------------------- */
ok('a clean (non-falling) band row survives with no discard reason', () => {
  const sv = surviveMode('band', row(), { phase: 'base' }, {});
  assert.deepEqual(sv, { keep: true, discardReason: null });
});

ok('no niche drops a row for the falling label alone (the value knife guard lives in valueGate)', () => {
  // MUTANT: re-add a falling drop for any doctrine — red.
  for (const mode of ['band', 'churn', 'scalp', 'value', 'reverse', 'nope'])
    assert.deepEqual(surviveMode(mode, row({ falling: true, regimeLabel: 'falling' }), { phase: 'decay' }, {}), { keep: true, discardReason: null }, mode);
});

/* --- P5: the falling doctrine is PER-SPEC (Ben's 2026-07-08 amendment) --------------------- */
ok('scalp (spec.falling="accept") KEEPS a falling row — falling is the scalp thesis, not a veto', () => {
  const sv = surviveMode('scalp', row({ falling: true }), { phase: 'decay' }, {});
  assert.deepEqual(sv, { keep: true, discardReason: null });
});
ok('band and churn (spec.falling="inform") KEEP a falling row with no override flag, active and overnight', () => {
  // MUTANT: restore the drop for a non-accept doctrine, or the overnight flat/rising-only line — red.
  for (const mode of ['band', 'churn']) for (const posture of ['active', 'overnight']) {
    const sv = surviveMode(mode, row({ falling: true, regimeLabel: 'falling' }), { phase: 'decay' }, { posture });
    assert.deepEqual(sv, { keep: true, discardReason: null }, `${mode} ${posture}`);
  }
});
// Step 5 (Ben 2026-07-09): scalp is STRICT falling-only — a non-falling scalp is a band flip band owns.
ok('scalp DROPS a non-falling row ("notFalling") — scalp requires falling, not just accepts it', () => {
  const sv = surviveMode('scalp', row({ falling: false }), { phase: 'base' }, {});
  assert.deepEqual(sv, { keep: false, discardReason: 'notFalling' });
});
ok('scalp (confirm:"falling") is EMPTY under the overnight posture — a clean falling row drops "posture"', () => {
  // MUTANT: delete the fallers-only overnight drop — this reliable, non-thin, non-stale faller is kept — red.
  const sv = surviveMode('scalp', row({ falling: true, regimeLabel: 'falling' }), { phase: 'decay' }, { posture: 'overnight', thin: false, series5m: null });
  assert.deepEqual(sv, { keep: false, discardReason: 'posture' });
  assert.equal(surviveMode('scalp', row({ falling: true, regimeLabel: 'falling' }), null, { posture: 'active' }).keep, true, 'active scalp unaffected');
});

/* --- N2 (2026-07-14): confirm is SPEC-DRIVEN; the "rising" niche + its hardcoded confirm are DELETED --- */
ok('an unknown/deleted mode (e.g. "rising") has no spec → no confirm; a clean row survives', () => {
  // The old `mode === 'rising'` branch was dead code kept alive ONLY by this test (the rising spec was
  // deleted in Steps 3+4). N2 removed it and made confirm read spec.confirm, so an unknown mode simply has
  // no spec → nothing to confirm → it falls through to the posture/keep path.
  const sv = surviveMode('rising', row({ rising: false }), { phase: 'base' }, {});
  assert.equal(sv.keep, true, 'no spec ⇒ no confirm ⇒ kept');
});

ok('band (confirm:null) applies no confirm — a non-falling band row survives', () => {
  const sv = surviveMode('band', row({ falling: false }), { phase: 'base' }, {});
  assert.equal(sv.keep, true);
});

/* --- overnight posture filters ------------------------------------------------------------ */
ok('overnight drops a thin row (no thin fast-lane)', () => {
  const sv = surviveMode('band', row(), { phase: 'base' }, { posture: 'overnight', thin: true });
  assert.deepEqual(sv, { keep: false, discardReason: 'posture' });
});

ok('overnight drops an unknown-regime, non-rising row (needs confident flat/rising)', () => {
  const sv = surviveMode('band', row({ regimeLabel: 'unknown', rising: false }), { phase: 'base' }, { posture: 'overnight' });
  assert.deepEqual(sv, { keep: false, discardReason: 'posture' });
});

ok('overnight keeps a rising row even when regimeLabel isn\'t flat', () => {
  const sv = surviveMode('band', row({ regimeLabel: 'unknown', rising: true }), { phase: 'base' }, { posture: 'overnight' });
  assert.equal(sv.keep, true);
});

ok('overnight drops an unreliable-band row', () => {
  const sv = surviveMode('band', row({ reliable: false }), { phase: 'base' }, { posture: 'overnight' });
  assert.deepEqual(sv, { keep: false, discardReason: 'posture' });
});

ok('overnight drops a breakdown row', () => {
  const sv = surviveMode('band', row({ mom: 'breakdown' }), { phase: 'base' }, { posture: 'overnight' });
  assert.deepEqual(sv, { keep: false, discardReason: 'posture' });
});

ok('overnight drops a row whose overnight window would be stale/underwater by morning', () => {
  const sv = surviveMode('band', row({ optBuy: 1000 }), { phase: 'base' }, { posture: 'overnight', series5m: stale5m(1000) });
  assert.deepEqual(sv, { keep: false, discardReason: 'posture' });
});

ok('overnight keeps a confident flat/reliable/non-breakdown row with a non-stale (null) series', () => {
  const sv = surviveMode('band', row(), { phase: 'base' }, { posture: 'overnight', thin: false, series5m: null });
  assert.deepEqual(sv, { keep: true, discardReason: null });
});

ok('active posture (default) applies NONE of the overnight filters', () => {
  const sv = surviveMode('band', row({ thin: true, reliable: false, regimeLabel: 'unknown' }), { phase: 'base' }, { posture: 'active', thin: true });
  assert.equal(sv.keep, true, 'active never runs the posture gate');
});

console.log(`\nAll ${pass} acceptance checks passed.`);
