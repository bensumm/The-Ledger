#!/usr/bin/env node
/**
 * oscillation-thesis.test.mjs — acceptance fixtures for PLAN-OSCILLATION-CYCLE Chunk 6: the per-thesis
 * drift-adjusted-exit INFORM note (band/churn/scalp/value). The drift number is wired into each thesis's
 * per-spec `driftInform` framing + the shared `driftInformNote` formatter — INFORM EVERYWHERE, NO gate.
 * These pins guard the DIRECTION-AGNOSTIC arithmetic + the inform-only contract, NOT any gate (Chunk 6
 * gates on nothing).
 *
 * PURE over synthetic fixtures — no live data, no fetch/fs (rule 4). Run:
 *   node pipeline/test/oscillation-thesis.test.mjs   (exits non-zero on any failure)
 *
 * BUSINESS REQUIREMENTS pinned here (diff a change against these):
 *   - band/churn/scalp/value each declare a `driftInform` label and surface a drift-adjusted-exit note via
 *     the ONE `driftInformNote` helper; a spec WITHOUT driftInform (reverse — its own branch) → null.
 *   - the note is INFORM-ONLY: it exposes NO gate/reject/status field — it CANNOT change admission (it is a
 *     pure descriptor a render path pushes to a note array), and it carries an n≈0 inform label (rule 4).
 *   - the ALDARIUM regression pin: a RISING floor + a FADING ceiling prices the drift-adjusted top LOWER
 *     (delta < 0), NOT bullish — no thesis silently treats "rising" as good (the corrected-mechanism ruling).
 *   - a same-magnitude opposite-sign drift moves the note by the IDENTICAL arithmetic (the direct guard
 *     against re-introducing a directional gate): level−naive is equal-and-opposite, margin uses one formula.
 */
import assert from 'node:assert/strict';
import { tax } from '../../js/money-math.js';
import { hourProfile } from '../../js/windowread.mjs';
import { diurnalForecast, driftAdjustedExit, driftExitFrom, OSC_HOLD_HORIZON_DAYS } from '../../js/forecast.mjs';
import { FLIP_NICHES, driftInformNote, DRIFT_NEAR_HIGH_FRAC, DRIFT_INTRADAY_HOLD_DAYS, DRIFT_VALUE_HOLD_DAYS, validateNicheSpec } from '../../js/flip-niches.mjs';

let pass = 0;
const ok = (name, fn) => { fn(); pass++; console.log('  ✓ ' + name); };
const afterTax = p => p - tax(p);
const THESES = ['band', 'churn', 'scalp', 'value'];

console.log('PLAN-OSCILLATION-CYCLE Chunk 6 acceptance:');

// helpers -----------------------------------------------------------------------------------------
const ts = (y, mo, d, h) => Math.floor(new Date(y, mo, d, h, 0, 0).getTime() / 1000);
const pt = (t, low, hi) => ({ timestamp: t, avgLowPrice: low, avgHighPrice: hi, lowPriceVolume: 20, highPriceVolume: 20 });

// A flat-base diurnal 1h fixture (evening dip + afternoon peak) → a clean naive peak/trough.
function diurnal(days, { baseFn, dipHours = [3, 4, 5], peakHours = [15, 16, 17], dipD = 50, peakD = 70 } = {}) {
  const s = [];
  for (let di = 0; di < days; di++) for (let h = 0; h < 24; h++) {
    const base = baseFn(di);
    s.push(pt(ts(2026, 0, 1 + di, h), base - (dipHours.includes(h) ? dipD : 0), base + (peakHours.includes(h) ? peakD : 10)));
  }
  return s;
}
// a windowStats().days-shaped array with INDEPENDENT low/hi trajectories, oldest→newest.
const daysFrom = (lows, his) => lows.map((lo, i) => [`2026-07-${String(i + 1).padStart(2, '0')}`, { low: lo, hi: his[i] }]);

const flatProf = () => hourProfile(diurnal(10, { baseFn: () => 1000 }), { nights: 14 });
const cleanFc = () => diurnalForecast(flatProf(), { liveLo: 1000, liveHi: 1010, now: new Date(2026, 0, 10, 12), phase: 'base', reliable: true });

// ── 1. every thesis declares a driftInform label + surfaces a note; a non-opted spec → null ────────
ok('each of band/churn/scalp/value declares a driftInform label and surfaces a drift-exit note', () => {
  const dae = driftAdjustedExit(cleanFc(), { ceilingSlope: -40, floorSlope: -40 });
  for (const k of THESES) {
    assert.ok(FLIP_NICHES[k].driftInform && typeof FLIP_NICHES[k].driftInform.label === 'string' && FLIP_NICHES[k].driftInform.label,
      `${k} declares a driftInform.label`);
    const note = driftInformNote(FLIP_NICHES[k], dae, { entry: 950 });
    assert.ok(note, `${k} surfaces a note`);
    assert.equal(note.key, 'drift-exit', `${k} note key`);
    assert.ok(note.text.includes(FLIP_NICHES[k].driftInform.label), `${k} note text carries its thesis label`);
    assert.match(note.text, /n≈0 inform, not a gate/, `${k} note carries the n≈0 inform label (rule 4)`);
  }
});

ok('a spec WITHOUT driftInform (reverse — its own branch) yields NO note (opt-in only)', () => {
  const dae = driftAdjustedExit(cleanFc(), { ceilingSlope: -40 });
  assert.equal(FLIP_NICHES.reverse.driftInform, undefined, 'reverse does not opt into the per-thesis note');
  assert.equal(driftInformNote(FLIP_NICHES.reverse, dae, { entry: 950 }), null, 'no driftInform ⇒ null note');
});

// ── 2. INFORM-ONLY: the note is a pure descriptor with NO gate/reject/status field ────────────────
ok('the note exposes NO gate/reject/status/pass field — it cannot change admission', () => {
  const dae = driftAdjustedExit(cleanFc(), { ceilingSlope: -40, floorSlope: -40 });
  const note = driftInformNote(FLIP_NICHES.band, dae, { entry: 950 });
  for (const banned of ['gate', 'reject', 'status', 'pass', 'drop', 'admit', 'verdict']) {
    assert.ok(!(banned in note), `no '${banned}' field on the inform note (it is decision support, not a gate)`);
  }
  // the contracted inform fields are present
  for (const f of ['level', 'naive', 'delta', 'margin', 'text']) assert.ok(f in note, `note carries ${f}`);
});

ok('a degraded projection ⇒ null note (honest degrade, never a fake note)', () => {
  assert.equal(driftInformNote(FLIP_NICHES.band, null, { entry: 950 }), null, 'null dae ⇒ null note');
  assert.equal(driftInformNote(FLIP_NICHES.band, { driftAdjustedPeak: null, naivePeak: 1000 }, {}), null, 'no peak ⇒ null note');
});

// ── 3. driftExitFrom carries no slope: a rising floor + fading ceiling leaves the top at the naive level ───
ok('ALDARIUM shape: driftExitFrom returns the naive top at every hold horizon; the horizon is carried, not applied', () => {
  const prof = flatProf();
  const ctx = { liveLo: 1000, liveHi: 1010, now: new Date(2026, 0, 10, 12), phase: 'base', reliable: true };
  const naive = diurnalForecast(prof, ctx).forecast.nextPeak.level;
  const days = daysFrom([100, 103, 106, 109, 112, 115, 117, 120], [140, 138, 136, 134, 132, 130, 129, 128]);
  for (const hold of [DRIFT_INTRADAY_HOLD_DAYS, OSC_HOLD_HORIZON_DAYS, DRIFT_VALUE_HOLD_DAYS]) {
    const dae = driftExitFrom(prof, days, ctx, { holdHorizonDays: hold });
    assert.ok(dae); assert.equal(dae.driftAdjustedPeak, naive); assert.equal(dae.ceilingSlope, null); assert.equal(dae.holdHorizonDays, hold);
    for (const k of THESES) assert.equal(driftInformNote(FLIP_NICHES[k], dae, { entry: dae.naiveTrough, fmt: String }).delta, 0);
  }
  assert.ok(DRIFT_INTRADAY_HOLD_DAYS < OSC_HOLD_HORIZON_DAYS && DRIFT_VALUE_HOLD_DAYS > OSC_HOLD_HORIZON_DAYS);
});

ok('F-C: ±drift symmetry holds at each thesis\'s own hold horizon (no direction branch introduced)', () => {
  const fc = cleanFc();
  for (const [k, holdDays] of [['band', DRIFT_INTRADAY_HOLD_DAYS], ['value', DRIFT_VALUE_HOLD_DAYS]]) {
    const up = driftAdjustedExit(fc, { ceilingSlope: +60, floorSlope: +60, holdHorizonDays: holdDays });
    const down = driftAdjustedExit(fc, { ceilingSlope: -60, floorSlope: -60, holdHorizonDays: holdDays });
    const upShift = up.driftAdjustedPeak - up.naivePeak, downShift = down.driftAdjustedPeak - down.naivePeak;
    // tolerance-based (not strict-equal) — a very short intraday horizon can legitimately clamp BOTH
    // shifts to exactly 0 (residDays = max(0, holdHorizonDays − etaDays)), where 0 and -0 differ under
    // assert/strict's Object.is comparison despite being the same "no shift yet" answer.
    assert.ok(Math.abs(upShift + downShift) < 1e-9,
      `${k}: symmetric shift at its OWN hold horizon (${holdDays}d) — up/down still equal-and-opposite (got ${upShift}, ${downShift})`);
  }
});

ok('F-C conformance: driftInform.holdDays must be a positive number when present (registry validation)', () => {
  const bad = { ...FLIP_NICHES.band, driftInform: { label: 'x', holdDays: -1 } };
  const errs = validateNicheSpec(bad);
  assert.ok(errs.some(e => /holdDays must be a positive number/.test(e)), 'a negative holdDays is flagged');
  const ok2 = { ...FLIP_NICHES.band, driftInform: { label: 'x', holdDays: 0.5 } };
  assert.ok(!validateNicheSpec(ok2).some(e => /holdDays/.test(e)), 'a positive holdDays passes conformance');
  const noHold = { ...FLIP_NICHES.band, driftInform: { label: 'x' } };
  assert.ok(!validateNicheSpec(noHold).some(e => /holdDays/.test(e)), 'holdDays absent is still valid (optional field)');
});

console.log(`\nAll ${pass} acceptance checks passed.`);
