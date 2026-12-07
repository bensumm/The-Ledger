#!/usr/bin/env node
/**
 * flip-niches.test.mjs — the CONFORMANCE suite for the declarative strategy registry (js/flip-niches.mjs,
 * Pipeline v2 chunk P4c).
 *
 * The registry re-expresses the screen's niches (band/churn + provisional scalp/value; spread/rising were
 * DELETED in Steps 3+4) as DATA-SHAPED specs that pipeline/lib/gatecandidates.mjs drives instead of
 * branching on the niche name. This file is the
 * conformance harness the P4c spec calls for: it iterates the registry and asserts every spec's
 * STRUCTURAL contract (required fields, edge callable, default-path key in js/held-item-strategy.mjs's vocabulary,
 * gates well-formed), proves the checker BITES on a deliberately-malformed spec, and runs each edge over
 * the shared replay archetypes for NO-THROW + DETERMINISM — so when P5 registers the scalp/value specs
 * they get conformance-checked for free. Pure + offline — NO live API (CLAUDE.md rule 4).
 *
 * The byte-identity of the edge MATH (that the specs reproduce the old inline gateCandidates logic) is
 * pinned separately + more strongly by the P1 replay goldens (replay.test.mjs) and gatecandidates.test.mjs
 * — this suite owns the spec CONTRACT, not the numeric acceptance.
 * Run: `node pipeline/test/flip-niches.test.mjs`  (exits non-zero on any failure). Auto-discovered by run-tests.mjs.
 */
import assert from 'node:assert/strict';
import {
  FLIP_NICHE_LIST, FLIP_NICHES, MODE_KEYS, ALL_MODE_KEYS, ENTRY_PATH_KEYS,
  validateNicheSpec, CHURN_MIN_VOL, nicheRow,
} from '../../js/flip-niches.mjs';
import { netMargin } from '../../js/money-math.js';
import { quotedPair } from '../../js/estimators.mjs';
import { PATH_KEYS } from '../../js/held-item-strategy.mjs';
import { ESTIMATOR_FAMILIES } from '../lib/signal/estimators.mjs';
import { DEFAULT_THRESHOLDS } from '../lib/signal/gatecandidates.mjs';
import { buildSnapshot } from '../lib/render/replay.mjs';

let pass = 0;
const ok = (name, fn) => { fn(); pass++; console.log('  ✓ ' + name); };
const VALID_PATH_KEYS = new Set(Object.values(PATH_KEYS));

console.log('flip-niches.mjs conformance:');

/* --- registry shape ------------------------------------------------------------------------------- */
ok('the registry holds the niches (spread/rising/amplitude deleted; RF2 added reverse), in order, keyed correctly', () => {
  assert.deepEqual(MODE_KEYS, ['band', 'churn', 'scalp', 'value', 'reverse']);
  assert.deepEqual(FLIP_NICHE_LIST.map(s => s.key), MODE_KEYS);
  for (const s of FLIP_NICHE_LIST) assert.equal(FLIP_NICHES[s.key], s, `${s.key} indexed by key`);
  // the deleted specs are truly gone from the registry.
  for (const k of ['spread', 'rising', 'amplitude']) assert.equal(FLIP_NICHES[k], undefined, `${k} spec deleted`);
});

ok('--mode all is the inAll specs (band/churn); scalp and value stay explicit-only', () => {
  assert.deepEqual(ALL_MODE_KEYS, ['band', 'churn']);
  assert.equal(FLIP_NICHES.scalp.inAll, false, 'scalp is off-by-default');
  assert.equal(FLIP_NICHES.value.inAll, false, 'value is out of --mode all (still runnable via --mode value/invest)');
  assert.deepEqual(FLIP_NICHE_LIST.filter(s => s.inAll).map(s => s.key), ALL_MODE_KEYS);
});

ok('value is relabelled Invest (label-only; the KEY stays value so the suggestions ledger/goldens don\'t fork)', () => {
  assert.equal(FLIP_NICHES.value.label, 'Invest', 'value display label is Invest (§3)');
  assert.equal(FLIP_NICHES.value.key, 'value', 'the value KEY is untouched (§3 — a key rename forks the retro history)');
});

ok('P5/A2 per-spec falling doctrine + gate selector are registered as designed', () => {
  for (const k of ['band', 'churn']) assert.equal(FLIP_NICHES[k].falling, 'inform', `${k} shows a faller labelled (RL2)`);
  assert.equal(FLIP_NICHES.scalp.falling, 'accept', 'scalp EXPECTS a falling wide band');
  assert.equal(FLIP_NICHES.value.falling, 'knife-guard', 'value rejects the knife but accepts a value-low');
  for (const k of ['band', 'churn', 'scalp']) assert.equal(FLIP_NICHES[k].gate, 'band', `${k} uses the shared gate stack`);
  assert.equal(FLIP_NICHES.value.gate, 'value', 'value routes to the term-structure gate');
  assert.equal(FLIP_NICHES.scalp.defaultPath, PATH_KEYS.SCALP);
  assert.equal(FLIP_NICHES.value.defaultPath, PATH_KEYS.VALUE_HOLD);
  assert.equal(FLIP_NICHES.value.rank, 'value', 'value ranks by valueScore');
});

ok('RF2 reverse niche is registered as an explicit-only, ownership-gated console spec', () => {
  const r = FLIP_NICHES.reverse;
  assert.ok(r, 'reverse spec exists');
  assert.equal(r.inAll, false, 'reverse is explicit-only (--mode reverse), like scalp — not in --mode all');
  assert.equal(r.gate, 'reverse', 'reverse routes to gateReverseFlipCandidates (the owned-item gate)');
  assert.equal(r.label, 'Reverse-flip');
  assert.equal(r.falling, 'accept', 'the inverted read wants a knife/faller; real regime decision is invertedRegimeGate');
  assert.deepEqual(r.validators, [], 'reverseFlipGate does its own gating — the standard validator registry does not apply');
  assert.equal(r.driftInform, undefined, 'reverse has its own inverted regime read → no per-thesis driftInform note');
  assert.equal(r.defaultPath, PATH_KEYS.VALUE_HOLD, 'the rebuy leg reacquires-and-holds a keep item');
  assert.equal(validateNicheSpec(r).length, 0, 'reverse spec is structurally conformant');
});

// REGRESSION GUARD (2026-08-08): trajectory is inform EVERYWHERE, value included. It gated in value from
// 2026-07-09 ("buy the base, never the knife" + a hold asymmetry) until forward-scoring found the premise
// inverted — knife +4.08% excess 28d return vs rising −7.28%, and the asymmetry reversed (extra upside
// +2.68pp vs extra downside −0.78pp). A would-reject knife is now TIER-DEMOTED buy-now → watch in
// renderValueMode, never dropped. Re-promoting this cell to 'gate' would restore the only row-dropping
// validator in the stack — and with it the censoring that made the rule unjudgeable. Don't, without a
// fresh measurement in a NEW regime (the 71-day window is one regime) or an event study of post-update
// gear dumps, the case the pooled average cannot see. Full reasoning: the value spec in js/flip-niches.mjs.
ok('trajectory is INFORM in every flip-niche — value included (2026-08-08 demotion; measured backwards)', () => {
  const trajMode = k => FLIP_NICHES[k].validators.find(v => v.key === 'trajectory')?.mode;
  assert.equal(trajMode('value'), 'inform', 'value DEMOTES a knife buy-now→watch; it no longer drops it');
  for (const k of ['band', 'churn', 'scalp']) assert.equal(trajMode(k), 'inform', `${k} keeps trajectory inform`);
});

// The demotion is only honest if the finding still SURFACES. trajectory must be in value's inform specs so
// renderValueMode picks it up via valueInformSpecs → informFlags → a "(would reject)" note, and so
// leanValidators writes it to the ledger. If it were dropped from the spec entirely the knife would go
// silent — a worse outcome than the gate it replaced.
ok('value still RUNS trajectory (demotion must not silence it)', () => {
  const spec = FLIP_NICHES.value.validators.find(v => v.key === 'trajectory');
  assert.ok(spec, 'trajectory is still registered on the value spec — the note and the ledger row depend on it');
  assert.equal(spec.mode, 'inform', 'inform ⇒ clamped to pass with gatedStatus preserved for the demotion check');
});

ok('P6b per-thesis estimator family + price-basis fields are registered as designed', () => {
  // estimator family: band/scalp share the intraday family; churn ranks the LAP (Step 6); value has its own.
  for (const k of ['band', 'scalp']) assert.equal(FLIP_NICHES[k].estimator, 'intraday', `${k} → intraday estimator`);
  assert.equal(FLIP_NICHES.churn.estimator, 'churn', 'churn → churn estimator (per-lap rank, Step 6)');
  assert.equal(FLIP_NICHES.value.estimator, 'value', 'value → value estimator');
  // price basis: band/churn/scalp post the 2h band edges; value computes its own surface pair.
  for (const k of ['band', 'churn', 'scalp']) assert.equal(FLIP_NICHES[k].priceBasis, 'opt', `${k} = patient 2h band edges`);
  assert.equal(FLIP_NICHES.value.priceBasis, 'term', 'value = term-structure pair');
  // and every declared family is one the estimators registry actually serves (no typo).
  for (const s of FLIP_NICHE_LIST) assert.ok(ESTIMATOR_FAMILIES.includes(s.estimator), `${s.key} family in the registry`);
});

ok('PLAN-OSCILLATION-CYCLE Chunk 6: band/churn/scalp/value declare a driftInform label', () => {
  for (const k of ['band', 'churn', 'scalp', 'value']) {
    assert.ok(FLIP_NICHES[k].driftInform && typeof FLIP_NICHES[k].driftInform.label === 'string' && FLIP_NICHES[k].driftInform.label,
      `${k} carries a non-empty driftInform.label`);
  }
  // the checker BITES on a malformed driftInform
  assert.ok(validateNicheSpec({ ...FLIP_NICHES.band, driftInform: { label: '' } }).some(e => /driftInform\.label/.test(e)), 'empty label rejected');
  assert.ok(validateNicheSpec({ ...FLIP_NICHES.band, driftInform: 'nope' }).some(e => /driftInform must be an object/.test(e)), 'non-object rejected');
});

ok('a validator window outside 1..24 hours is rejected (validate.mjs wraps it mod 24; bug 16a)', () => {
  const withWin = wh => validateNicheSpec({ ...FLIP_NICHES.band, validators: [{ key: 'reach', window: { windowHours: wh } }] });
  assert.ok(withWin(30).some(e => /windowHours must be 1\.\.24/.test(e)));
  assert.ok(withWin(0).some(e => /windowHours must be 1\.\.24/.test(e)));
  assert.equal(withWin(24).length, 0);
});

/* --- every registered spec is structurally conformant --------------------------------------------- */
ok('every registered spec passes validateNicheSpec (no violations)', () => {
  for (const s of FLIP_NICHE_LIST) {
    const errs = validateNicheSpec(s);
    assert.deepEqual(errs, [], `${s.key} conformant, got: ${errs.join('; ')}`);
  }
});

ok('every spec\'s defaultPath is a valid ENTRY path key in js/held-item-strategy.mjs\'s vocabulary', () => {
  for (const s of FLIP_NICHE_LIST) {
    assert.ok(VALID_PATH_KEYS.has(s.defaultPath), `${s.key} defaultPath "${s.defaultPath}" is a PATH_KEYS value`);
    assert.ok(ENTRY_PATH_KEYS.includes(s.defaultPath), `${s.key} defaultPath is an unheld-enumerable entry thesis`);
  }
});

ok('the default-entry-path proposal is the documented mapping (Ben-vetoable)', () => {
  // band/churn are flip-first "buy the low, sell the top" plays → the intraday scalp thesis;
  // value is a hold-for-the-cycle move → value-hold. See the flip-niches.mjs header for the /scan grounding.
  assert.equal(FLIP_NICHES.band.defaultPath, PATH_KEYS.SCALP);
  assert.equal(FLIP_NICHES.churn.defaultPath, PATH_KEYS.SCALP);
  assert.equal(FLIP_NICHES.scalp.defaultPath, PATH_KEYS.SCALP);
  assert.equal(FLIP_NICHES.value.defaultPath, PATH_KEYS.VALUE_HOLD);
});

ok('no shipped spec ranks by proxy (rising deleted); ranks are velocity/value', () => {
  // rising was the only spec that ranked by 'proxy'; its fetch-ordering mechanism is now the rankAndSlice
  // rising reserve (proxyDrift-based). band/churn/scalp rank by velocity; value ranks by valueScore.
  for (const k of ['band', 'churn', 'scalp']) assert.equal(FLIP_NICHES[k].rank, 'velocity', `${k} ranks by velocity`);
  assert.equal(FLIP_NICHES.value.rank, 'value');
});

/* --- the checker BITES on a malformed spec (so P5 additions can't ship broken) --------------------- */
ok('validateNicheSpec catches a deliberately-malformed spec', () => {
  const bad = {
    key: '', label: 42, inAll: 'yes',
    pool: null, edge: 'not-a-fn', rank: 'sideways', confirm: 7,
    validators: 'none', defaultPath: 'not-a-real-path',
  };
  const errs = validateNicheSpec(bad);
  assert.ok(errs.length >= 8, `expected many violations, got ${errs.length}: ${errs.join('; ')}`);
  // spot-check the specific ones the P4c contract names
  assert.ok(errs.some(e => /key/.test(e)), 'flags empty key');
  assert.ok(errs.some(e => /edge must be a function/.test(e)), 'flags non-function edge');
  assert.ok(errs.some(e => /rank must be/.test(e)), 'flags bad rank');
  assert.ok(errs.some(e => /defaultPath/.test(e)), 'flags an unknown default path');
});

ok('a held-only path key is rejected as a surfacing defaultPath (must be an entry thesis)', () => {
  const spec = { ...FLIP_NICHES.band, defaultPath: PATH_KEYS.CUT };   // cut is a held-lot exit, not an entry
  const errs = validateNicheSpec(spec);
  assert.ok(errs.some(e => /ENTRY/.test(e)), 'a non-entry path key is rejected');
});

/* --- edge functions: no-throw + determinism over the shared replay archetypes --------------------- */
// Reconstruct each archetype's edge inputs from the committed replay snapshot (the same raw v24/band
// the gate stack feeds spec.edge), then run every spec's edge over every archetype.
function edgeInputsFrom(snap) {
  const out = [];
  for (const idStr in snap.items) {
    const it = snap.items[idStr];
    const limitVol = Math.min(it.v24.highPriceVolume || 0, it.v24.lowPriceVolume || 0);
    out.push({
      name: it.name,
      inp: {
        avgHigh: it.v24.avgHighPrice, avgLow: it.v24.avgLowPrice,
        band: it.band, limitVol, limit: it.limit, thin: limitVol < DEFAULT_THRESHOLDS.FLOOR,
      },
    });
  }
  return out;
}
const ARCHE_INPUTS = edgeInputsFrom(buildSnapshot());

ok('every spec\'s edge runs over every archetype WITHOUT throwing', () => {
  for (const s of FLIP_NICHE_LIST) {
    for (const { name, inp } of ARCHE_INPUTS) {
      assert.doesNotThrow(() => s.edge(inp, DEFAULT_THRESHOLDS), `${s.key} edge on ${name}`);
    }
  }
});

ok('every edge returns null OR a well-shaped { modeNet, modeRoi, activeWin } (numbers / null win)', () => {
  for (const s of FLIP_NICHE_LIST) {
    for (const { name, inp } of ARCHE_INPUTS) {
      const e = s.edge(inp, DEFAULT_THRESHOLDS);
      if (e === null) continue;
      assert.equal(typeof e.modeNet, 'number', `${s.key}/${name} modeNet is a number`);
      assert.equal(typeof e.modeRoi, 'number', `${s.key}/${name} modeRoi is a number`);
      assert.ok(e.activeWin === null || typeof e.activeWin === 'number', `${s.key}/${name} activeWin null|number`);
    }
  }
});

ok('edges are DETERMINISTIC — the same input yields a deep-equal result twice', () => {
  for (const s of FLIP_NICHE_LIST) {
    for (const { inp } of ARCHE_INPUTS) {
      assert.deepEqual(s.edge(inp, DEFAULT_THRESHOLDS), s.edge(inp, DEFAULT_THRESHOLDS));
    }
  }
});

/* --- a couple of targeted edge behaviors (the niche-defining gates) ------------------------------- */
ok('band edge returns null when the traded-band ROI can\'t clear the ROI floor (not thin)', () => {
  // a razor-thin traded band on a cheap liquid item: net barely positive, ROI < MIN_ROI, not thin → null.
  const band = { bandLo: 1000, bandHi: 1005, active5m: 20 };
  const inp = { avgHigh: 1005, avgLow: 1000, band, limitVol: 500, limit: 100, thin: false };
  assert.equal(FLIP_NICHES.band.edge(inp, DEFAULT_THRESHOLDS), null);
});

ok('churn edge requires a TRADED band + volume ≥ CHURN_MIN_VOL + a real buy limit', () => {
  const band = { bandLo: 1000, bandHi: 1030, active5m: 20 };
  const t = DEFAULT_THRESHOLDS;
  // below the churn volume floor → null
  assert.equal(FLIP_NICHES.churn.edge({ avgHigh: 1030, avgLow: 1000, band, limitVol: CHURN_MIN_VOL - 1, limit: 5000, thin: false }, t), null);
  // no buy limit → null
  assert.equal(FLIP_NICHES.churn.edge({ avgHigh: 1030, avgLow: 1000, band, limitVol: CHURN_MIN_VOL + 1, limit: null, thin: false }, t), null);
  // liquid enough + a limit + a traded band → an edge (churn accepts a tiny ROI, no MIN_ROI gate)
  const e = FLIP_NICHES.churn.edge({ avgHigh: 1030, avgLow: 1000, band, limitVol: CHURN_MIN_VOL + 1, limit: 5000, thin: false }, t);
  assert.ok(e && e.modeNet != null && e.activeWin === 20);
});

ok('Bar D: a low-density band (tradedWin below MIN_TRADED) yields null for band mode', () => {
  const t = DEFAULT_THRESHOLDS;
  const spike = { bandLo: 1000, bandHi: 1200, active5m: 2, tradedWin: 2, sawLow: true, sawHigh: true };   // 2 < MIN_TRADED 6
  assert.equal(FLIP_NICHES.band.edge({ avgHigh: 1200, avgLow: 1000, band: spike, limitVol: 500, limit: 100, thin: false }, t), null);
});

ok('Bar D: a thin big ticket with active5m 0 but tradedWin ≥ MIN_TRADED_THIN + two-sided PASSES', () => {
  const t = DEFAULT_THRESHOLDS;
  // the exact bug: never two-sided within one 5m bucket (active5m 0), but 8 windows traded + both sides seen.
  const bigTicket = { bandLo: 14_700_000, bandHi: 15_400_000, active5m: 0, tradedWin: 8, sawLow: true, sawHigh: true };
  const e = FLIP_NICHES.band.edge({ avgHigh: 15_400_000, avgLow: 14_700_000, band: bigTicket, limitVol: 20, limit: 8, thin: true }, t);
  assert.ok(e && e.modeNet > 0, 'admitted on tradedWin+two-sided despite active5m 0');
  assert.equal(e.activeWin, 8, 'activeWin now reports tradedWin (density), not active5m');
});

ok('Bar D: a one-sided ghost (sawHigh false) yields null even with high density', () => {
  const t = DEFAULT_THRESHOLDS;
  const ghost = { bandLo: 1000, bandHi: 1200, active5m: 0, tradedWin: 12, sawLow: true, sawHigh: false };
  assert.equal(FLIP_NICHES.band.edge({ avgHigh: 1200, avgLow: 1000, band: ghost, limitVol: 500, limit: 100, thin: false }, t), null);
});

ok('Bar D: legacy band record without tradedWin falls back to active5m (back-compat)', () => {
  const t = DEFAULT_THRESHOLDS;
  const legacy = { bandLo: 1000, bandHi: 1200, active5m: 10 };   // no tradedWin/sawLow/sawHigh → density=10, two-sided no-op
  const e = FLIP_NICHES.band.edge({ avgHigh: 1200, avgLow: 1000, band: legacy, limitVol: 500, limit: 100, thin: false }, t);
  assert.ok(e && e.activeWin === 10, 'legacy record survives via the active5m fallback');
});

/* --- the BOND opt-in on the edge input (PLAN-BOOK-SELF-HEAL H2) ------------------------------------
   Every edge costs through netMargin, which cannot see an itemId — gatecandidates.mjs passes
   `bond`/`guide`. Without them the band edge over-taxes a bond AND skips its 10%-of-guide retrade fee,
   which is the larger of the two by ~5×; the fee turns a "profitable" band into a loss. */
ok('the band edge costs a bond row through the retrade-fee model, not the 2% sell tax', () => {
  const t = DEFAULT_THRESHOLDS;
  const band = { bandLo: 11_110_000, bandHi: 11_810_000, tradedWin: 20, sawLow: true, sawHigh: true };
  const inp = { avgHigh: 11_810_000, avgLow: 11_110_000, band, limitVol: 500, limit: 5, thin: false };
  const taxed = FLIP_NICHES.band.edge(inp, t);
  assert.equal(taxed.modeNet, 463_800, 'no opt-in ⇒ the old tax-model number (unchanged for every non-bond item)');
  const bonded = FLIP_NICHES.band.edge({ ...inp, bond: true, guide: 11_410_000 }, t);
  assert.equal(bonded, null, 'bond model: 700k spread − 1.141m retrade fee ⇒ negative ROI ⇒ the row is dropped');
  assert.equal(FLIP_NICHES.band.edge({ ...inp, bond: true, guide: null }, t), null, 'unknown guide ⇒ refused, never fee-free');
});

ok('scalp exits at the live instabuy on a falling row; band on the same row keeps the band top', () => {
  // MUTANT: drop scalp's askAt, or make nicheRow return the row untouched — the scalp ask reads the band top — red.
  const row = { quickBuy: 1000, quickSell: 1010, optBuy: 980, optSell: 1100, optNet: netMargin(980, 1100), optRoi: 1, falling: true, guide: 1000, retradeFee: null };
  const sc = nicheRow(FLIP_NICHES.scalp, row), bd = nicheRow(FLIP_NICHES.band, row);
  assert.equal(sc.optSell, 1010);
  assert.equal(sc.optNet, netMargin(980, 1010), 'net recomputed at the instabuy');
  assert.equal(sc.optRoi, netMargin(980, 1010) / 980 * 100);
  assert.equal(quotedPair(FLIP_NICHES.scalp, sc).ask, 1010, 'the estimator pair reads the same ask');
  assert.equal(bd, row, 'band: the row is returned untouched');
  assert.equal(quotedPair(FLIP_NICHES.band, bd).ask, 1100);
  assert.equal(row.optSell, 1100, 'the shared row is never mutated');
  assert.equal(nicheRow(FLIP_NICHES.churn, row), row);
  assert.equal(nicheRow(FLIP_NICHES.scalp, null), null);
  assert.ok(validateNicheSpec({ ...FLIP_NICHES.scalp, askAt: 'band' }).length > 0, 'an unknown askAt is refused');
  assert.ok(validateNicheSpec({ ...FLIP_NICHES.band, falling: 'exclude' }).length > 0, "the 'exclude' doctrine is gone");
});

console.log(`\nAll ${pass} conformance checks passed.`);
