/* suggestlog.test.mjs — BUSINESS REQUIREMENTS pinned here:
 *
 * 1. The suggestions ledger path resolves to REPO-ROOT suggestions.jsonl — never inside
 *    pipeline/. This regressed once: OR2 moved suggestlog.mjs from pipeline/ into
 *    pipeline/lib/ and the relative '..' silently forked the O1 accrual data (the dataset
 *    F1 is gated on) into an untracked pipeline/suggestions.jsonl for half a day
 *    (2026-07-05 10:21→15:39, 345 rows). The path is load-bearing: sync-fills commits the
 *    repo-root file, so a wrong path means suggestions are written but never published.
 * 2. suggestionEntry never fabricates a number — absent row fields become null.
 * 3. liqClassOf thresholds: <100 thin, <1000 mid, else liquid; null → 'unknown'.
 * 4. YS2 forward fields (posture/tripwire/fillWindowHrs/thesis) — and the SF-3 `volSrc`
 *    tag — are LEAN-INCLUDED: written only when supplied, so a legacy call (no such fields) is
 *    byte-identical to before. (Full SF-3 class/source parity is pinned in sf3-volsrc.test.mjs.)
 * 5. SR1 rotation/compaction: completed months move OUT of the active ledger into monthly archive
 *    files with ZERO row loss (active ∪ archives == original set, always), idempotently, across
 *    multiple accumulated months; the current month is NEVER rotated; readSuggestionLines reunites
 *    active + archives so the F1 calibration set is never silently halved.
 */
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { LEDGER, suggestionEntry, liqClassOf, liquidityAtPlacement, LIQ_CLASSES, rotateLedger, readSuggestionLines, currentMonthKey, isCoLogRow, COLOG_ESTCONF_FROM, windowExitShadow, excludedShadow } from '../lib/render/suggestlog.mjs';
import { ownFillRow } from '../lib/thesis/ownfill.mjs';

let n = 0;
function ok(name, fn) { fn(); n++; console.log('  ✓ ' + name); }

ok('LEDGER resolves to the repo root, not pipeline/', () => {
  const dir = path.dirname(LEDGER);
  assert.notEqual(path.basename(dir), 'pipeline', 'ledger must not live inside pipeline/');
  assert.notEqual(path.basename(dir), 'lib', 'ledger must not live inside pipeline/lib/');
  // The repo root is identifiable: it holds index.html (the deployed app entry).
  assert.ok(fs.existsSync(path.join(dir, 'index.html')), 'ledger dir should be the repo root (has index.html)');
  assert.equal(path.basename(LEDGER), 'suggestions.jsonl');
});

ok('suggestionEntry nulls absent fields, never fabricates', () => {
  const e = suggestionEntry({}, { itemId: 4151, cls: 'liquid', verdict: null });
  assert.deepEqual(e, { itemId: 4151, quickBuy: null, optBuy: null, quickSell: null,
    optSell: null, mom: null, regime: null, class: 'liquid', verdict: null });
});

ok('YS2 forward fields are omitted when absent (legacy row stays byte-identical)', () => {
  const legacy = suggestionEntry({ quickBuy: 100 }, { itemId: 1, cls: 'mid', verdict: 'BUY' });
  assert.ok(!('posture' in legacy) && !('tripwire' in legacy) && !('fillWindowHrs' in legacy) &&
    !('thesis' in legacy), 'no forward keys when none supplied');
  assert.ok(!('path' in legacy), 'P4c: no path key when none supplied — clean row byte-identical');
  assert.ok(!('volSrc' in legacy), 'SF-3: no volSrc key when none supplied (watch-positions.mjs rows stay byte-identical)');
});

ok('SF-3: volSrc is lean-included (present only when supplied)', () => {
  const bulk = suggestionEntry({}, { itemId: 8, cls: 'mid', verdict: 'A', volSrc: 'bulk' });
  assert.equal(bulk.volSrc, 'bulk', 'supplied volSrc is written');
  const peritem = suggestionEntry({}, { itemId: 9, cls: 'thin', verdict: 'A', volSrc: 'peritem' });
  assert.equal(peritem.volSrc, 'peritem');
  const none = suggestionEntry({}, { itemId: 10, cls: 'liquid', verdict: 'A' });
  assert.ok(!('volSrc' in none), 'absent volSrc stays absent (lean, byte-identity)');
});

ok('AZ-forward: `grade` letter is lean-included (present only when supplied)', () => {
  const graded = suggestionEntry({}, { itemId: 11, cls: 'liquid', verdict: 'A-', grade: 'A-' });
  assert.equal(graded.grade, 'A-', 'supplied grade letter is written');
  const none = suggestionEntry({}, { itemId: 12, cls: 'liquid', verdict: 'HOLD' });
  assert.ok(!('grade' in none), 'absent grade stays absent (quote/watch rows byte-identical)');
});

ok('R7: `cappedBy` names the binding grade ceiling — lean-included (present only when set)', () => {
  const capped = suggestionEntry({}, { itemId: 13, cls: 'liquid', verdict: 'B', grade: 'B', cappedBy: 'reach' });
  assert.equal(capped.cappedBy, 'reach', 'the binding ceiling is logged for the retro');
  const uncapped = suggestionEntry({}, { itemId: 14, cls: 'liquid', verdict: 'A', grade: 'A' });
  assert.ok(!('cappedBy' in uncapped), 'an uncapped row stays byte-identical (no cappedBy field)');
});

ok('EF-0a: via/preRank/prePool/askPlacement are lean-included admission-provenance fields', () => {
  const e = suggestionEntry({}, { itemId: 20, cls: 'mid', verdict: 'B', via: 'reserve', preRank: 12, prePool: 178, askPlacement: 0.85 });
  assert.equal(e.via, 'reserve');
  assert.equal(e.preRank, 12);
  assert.equal(e.prePool, 178);
  assert.equal(e.askPlacement, 0.85);
  const none = suggestionEntry({}, { itemId: 21, cls: 'mid', verdict: 'B' });
  assert.ok(!('via' in none) && !('preRank' in none) && !('prePool' in none) && !('askPlacement' in none),
    'absent admission-provenance fields stay absent (quote/watch + --admission legacy rows byte-identical)');
});

ok('EF1: repriced / exemptionBounded / rankPre are lean-included rank-leg-honesty shadows', () => {
  const rep = { bid: 46_099, ask: 49_199, net: 2_116, pFill: 0.97, rank: 1_200_000 };
  const e = suggestionEntry({}, { itemId: 22, cls: 'mid', verdict: 'B', repriced: rep, exemptionBounded: true, rankPre: 14_440_000 });
  assert.deepEqual(e.repriced, rep, 'the dead-bid repriced-entry alternative rides whole (EF1(a))');
  assert.equal(e.exemptionBounded, true, 'the placement-bound drop marker rides (EF1(b))');
  assert.equal(e.rankPre, 14_440_000, 'the pre-bound rank rides beside it (the R-1 visible-swap pair)');
  const none = suggestionEntry({}, { itemId: 23, cls: 'mid', verdict: 'B' });
  assert.ok(!('repriced' in none) && !('exemptionBounded' in none) && !('rankPre' in none),
    'absent EF1 fields stay absent — every pre-EF1 row shape is byte-identical (YS2)');
});

ok('EF-0a: excludedShadow — lean crowded-out shape; null when nothing was excluded', () => {
  assert.equal(excludedShadow([]), null, 'legacy admission / fully-fetched pool → no aggregate line');
  assert.equal(excludedShadow(null), null);
  const ex = excludedShadow([
    { id: 5, reason: 'thin-reserve-full', expGpDay: 1234.6, preRank: 7, mid: 100, thin: true, limitVol: 9 },
    { id: 6, reason: 'value-top-n' },   // value/amplitude candidates carry no expGpDay/preRank-optional inputs
  ]);
  assert.deepEqual(ex, [
    { id: 5, reason: 'thin-reserve-full', preRank: 7, expGpDay: 1235 },
    { id: 6, reason: 'value-top-n' },
  ], 'only id/reason (+ lean preRank/rounded expGpDay) survive — never the whole candidate object');
});

ok('AZ-forward: `depth` {hpv,lpv} is derived off row.pressure; no pressure → no field', () => {
  const withP = suggestionEntry({ quickBuy: 100, quickSell: 110, pressure: { hpv: 3050, lpv: 1910, ratio: 1.6 } },
    { itemId: 13, cls: 'liquid', verdict: 'B' });
  assert.deepEqual(withP.depth, { hpv: 3050, lpv: 1910 }, 'depth snapshots the two 24h flow sides');
  const noP = suggestionEntry({ quickBuy: 100, quickSell: 110 }, { itemId: 14, cls: 'liquid', verdict: 'B' });
  assert.ok(!('depth' in noP), 'no /24h pressure → no depth field (lean, byte-identity)');
  const nullSides = suggestionEntry({ pressure: { hpv: null, lpv: null, ratio: null } }, { itemId: 15, cls: 'mid', verdict: 'B' });
  assert.ok(!('depth' in nullSides), 'pressure with both sides null → no depth field');
  const oneSide = suggestionEntry({ pressure: { hpv: 500, lpv: null, ratio: null } }, { itemId: 16, cls: 'mid', verdict: 'B' });
  assert.deepEqual(oneSide.depth, { hpv: 500, lpv: null }, 'a one-sided read is kept with the null side explicit');
});

ok('P4c: the inferred entry `path` is lean-included (present only when supplied)', () => {
  const e = suggestionEntry({}, { itemId: 5, cls: 'liquid', verdict: 'A', path: 'scalp' });
  assert.equal(e.path, 'scalp', 'supplied path is written');
  const none = suggestionEntry({}, { itemId: 6, cls: 'liquid', verdict: 'A' });
  assert.ok(!('path' in none), 'absent path stays absent (SL1-style byte-identity)');
});

ok('PLAN-LANE-ADMISSION Chunk E: `pathA` is lean-included (present only when supplied) and round-trips', () => {
  const paObj = { gpDay: 1_250_000, marginU: 42, captureFrac: 0.62, cyclesDay: 3.1, units: 9600, price: 5, intradayRange: 68, lane: 'churn', rankInLane: 2 };
  const withPa = suggestionEntry({}, { itemId: 21, cls: 'liquid', verdict: 'B', grade: 'B', pathA: paObj });
  assert.deepEqual(withPa.pathA, paObj, 'the full pathA object is written through unchanged');
  // survives a JSON serialize/parse round-trip (it lands in suggestions.jsonl as a JSON line — IDs/prices only, no PII)
  assert.deepEqual(JSON.parse(JSON.stringify(withPa)).pathA, paObj);
  const none = suggestionEntry({}, { itemId: 22, cls: 'liquid', verdict: 'A' });
  assert.ok(!('pathA' in none), 'absent pathA stays absent (YS2 byte-identity — a null-Path-A / non-screen row)');
  const nullPa = suggestionEntry({}, { itemId: 23, cls: 'liquid', verdict: 'A', pathA: null });
  assert.ok(!('pathA' in nullPa), 'an explicit null pathA (no intraday range) writes no field');
});

ok('YS2 forward fields are included only when supplied (lean, non-null)', () => {
  const e = suggestionEntry({}, { itemId: 2, cls: 'liquid', verdict: null,
    posture: 'overnight', tripwire: 'support 17.2m', fillWindowHrs: 8, thesis: 'guide re-anchor' });
  assert.equal(e.posture, 'overnight');
  assert.equal(e.tripwire, 'support 17.2m');
  assert.equal(e.fillWindowHrs, 8);
  assert.equal(e.thesis, 'guide re-anchor');
  // a predicted velocityClass was accepted here until 2026-08-10; removed as dead (no caller ever
  // supplied it, so it was absent on all 15,660 logged rows). The MEASURED class is unaffected.
  assert.ok(!('velocityClass' in e), 'the dead predicted velocityClass is no longer accepted');
  // a partial supply includes ONLY the supplied one
  const p = suggestionEntry({}, { itemId: 3, posture: 'active' });
  assert.equal(p.posture, 'active');
  assert.ok(!('tripwire' in p), 'unsupplied forward field stays absent');
});

ok('DE3 + RC-S1: the reachability head-to-head shadow fields are lean-included (co-log contract)', () => {
  // watch held rows co-log the exit estimators on ONE row for the F1 head-to-head
  // (PLAN-REACHABILITY-CONSOLIDATION): estSell (reachRelief), asym (fixed-quantile). Each is
  // lean-included — present only when supplied. `reachable` (the pressure band) is no longer written
  // (deleted 2026-12-04): a caller still passing it is ignored.
  const full = suggestionEntry({ quickBuy: 393, quickSell: 396 }, { itemId: 566, cls: 'liquid', verdict: 'HOLD',
    reachable: { ask: 401, bid: 383, pressure: 1.66, reliability: 1, bandLow: 6, bandHigh: 2 },
    estBuy: 385, estSell: 396, estConfidence: { askHit: 7, askDays: 14, reachRelief: 0.75 },
    asym: { bid: 379, ask: 396, pAsk: 0.86, pBid: 0.29, n: 14, rank: 1200 } });
  assert.ok(!('reachable' in full), 'reachable is retired — never emitted');
  assert.equal(full.estSell, 396); assert.equal(full.asym.ask, 396);
  assert.equal(full.estConfidence.reachRelief, 0.75, 'reachRelief number rides estConfidence for the head-to-head');
  // absent → byte-identical (a bid/target watch row, or any legacy row)
  const none = suggestionEntry({ quickBuy: 100 }, { itemId: 7, cls: 'mid', verdict: 'BID-OK' });
  assert.ok(!('reachable' in none) && !('estSell' in none) && !('asym' in none),
    'no reachability shadow keys when none supplied — bid/target/legacy rows stay byte-identical');
});

// PLAN-REMOVE-DEPTH-PRESSURE-READS chunk 2: the DC3 demandRegime shadow-field test was removed with the field.
ok('a removed shadow field (demandRegime) is silently ignored — the destructure just drops it', () => {
  const e = suggestionEntry({}, { itemId: 566, cls: 'liquid', verdict: 'A', demandRegime: { regime: 'buy-heavy' } });
  assert.ok(!('demandRegime' in e), 'the field is no longer emitted (destructure ignores the unknown key)');
});

ok('isCoLogRow: historical rows admit on reachable, new rows on estConfidence; a bare row does not', () => {
  const NEW = COLOG_ESTCONF_FROM, OLD = COLOG_ESTCONF_FROM - 86400;
  assert.equal(isCoLogRow({ ts: OLD, reachable: { bid: 383 } }), true, 'a historical row carrying reachable');
  assert.equal(isCoLogRow({ ts: OLD, estConfidence: { askHit: 7 } }), false, 'a historical row WITHOUT reachable stays out — the old pool is unchanged');
  assert.equal(isCoLogRow({ ts: NEW, estConfidence: { askHit: 7, askDays: 14 } }), true, 'a new co-log row (no reachable)');
  assert.equal(isCoLogRow({ ts: NEW, estConfidence: {} }), true, 'an empty estConfidence object is still the co-log');
  assert.equal(isCoLogRow({ ts: NEW, quickSell: 396 }), false, 'no co-log fields → not admitted');
  assert.equal(isCoLogRow({ ts: NEW, estConfidence: null, reachable: null }), false);
  assert.equal(isCoLogRow(null), false);
  // what the live writer emits for a co-log row passes the predicate
  const live = suggestionEntry({ quickBuy: 393, quickSell: 396 }, { itemId: 566, estSell: 396, estConfidence: { askHit: 7, askDays: 14 } });
  // logSuggestions stamps ts at write time; stamp it here the same way.
  assert.equal(isCoLogRow({ ...live, ts: Math.floor(Date.now() / 1000) }), true, 'suggestionEntry output for a co-logged read is admitted');
});

ok('WC1: the windowExit ask-rung shadow is lean-included (present only when supplied)', () => {
  const we = { list: 12_000_000, live: 11_600_000, peakWindow: [1, 3],
    hiReach: { reached: 9, n: 14, recentHit: 1, recentDays: 3, placement: 0.62 },
    fiveReach: { reached: 5, n: 11, placement: 0.55 } };
  const withWE = suggestionEntry({ quickSell: 11_600_000 }, { itemId: 27_226, cls: 'liquid', verdict: 'HOLD', windowExit: we });
  assert.deepEqual(withWE.windowExit, we, 'both reach signals + peakWindow + list/live serialize as supplied');
  const none = suggestionEntry({ quickSell: 11_600_000 }, { itemId: 27_226, cls: 'liquid', verdict: 'HOLD' });
  assert.ok(!('windowExit' in none), 'absent windowExit → byte-identical (non-big-ticket / every other row)');
});

ok('WC1: fiveReach:null is PRESERVED, never dropped or faked, when the 5m read is absent', () => {
  const thin = { list: 44_340_000, live: 43_000_000, peakWindow: [2, 3],
    hiReach: { reached: 4, n: 14, recentHit: 0, recentDays: 3, placement: 0.71 }, fiveReach: null };
  const e = suggestionEntry({}, { itemId: 27_235, cls: 'liquid', verdict: 'HOLD', windowExit: thin });
  assert.ok('fiveReach' in e.windowExit, 'the fiveReach key is present (honesty: says "no 5m read", not silence)');
  assert.equal(e.windowExit.fiveReach, null, 'and it is explicitly null — never a fabricated 5m reach');
});

ok('WC1: windowExitShadow maps askExitRead fields (reachedDays→reached, nDays→n; recency→recentHit/Days)', () => {
  // shape mirrors js/windowread.mjs askExitRead: ask:{level,reachedDays,nDays,placement,recency}, grain5m:{...}
  const aer = {
    nDays: 14, askSide: {},
    ask: { level: 12_000_000, reachedDays: 9, nDays: 14, placement: 0.6234,
      recency: { recentHit: 1, recentDays: 3, fullFrac: 0.64, recentFrac: 0.33 } },
    grain5m: { reachedDays: 5, nDays: 11, placement: 0.5487 },
  };
  const s = windowExitShadow(aer, { list: 12_000_000, live: 11_600_000, peakWindow: [1, 3] });
  assert.deepEqual(s, { list: 12_000_000, live: 11_600_000, peakWindow: [1, 3],
    hiReach: { reached: 9, n: 14, recentHit: 1, recentDays: 3, placement: 0.62 },
    fiveReach: { reached: 5, n: 11, placement: 0.55 }, reachMargin: null },
    'placement rounded to 2dp; both signals side-by-side; reachMargin null when the aer carries none');
  // reachMargin present on the aer ⇒ summarized (scalars only, perDay dropped, cushions rounded, pace kept)
  const withRm = windowExitShadow({ ask: { reachedDays: 9, nDays: 14, placement: 0.6, recency: {},
      reachMargin: { side: 'ask', level: 12_000_000, trend: 'fading', cushionNow: 100_100.7, cushionFrom: 900_400.2,
        cushionTo: 600_200.9, reachedRecent: 6, nRecent: 6, perDay: [{ key: '2026-07-19', cushion: 100_100, reached: true }],
        pace: { hour: 16, liveNow: 11_600_000, medianAtHour: 12_400_000, gap: -800_000.4, onPace: false, n: 15 } } },
      grain5m: null }, { list: 12_000_000, live: 11_600_000, peakWindow: [1, 3] });
  assert.deepEqual(withRm.reachMargin, { trend: 'fading', cushionNow: 100_101, cushionFrom: 900_400, cushionTo: 600_201,
    reachedRecent: 6, nRecent: 6, pace: { gap: -800_000, onPace: false, hour: 16, n: 15 } },
    'reachMargin summarized: cushions rounded, perDay dropped, pace kept');
  // a stale-refusal pace ({hour, stale, ageMin, n} — no gap) keeps its refusal shape in the ledger.
  // MUTANT: serialize it through the fresh branch — red (gap:null fabricated, stale/ageMin dropped).
  const withStale = windowExitShadow({ ask: { reachedDays: 9, nDays: 14, placement: 0.6, recency: {},
      reachMargin: { side: 'ask', level: 12_000_000, trend: 'fading', cushionNow: 100_100.7, cushionFrom: 900_400.2,
        cushionTo: 600_200.9, reachedRecent: 6, nRecent: 6, perDay: [],
        pace: { hour: 16, stale: true, ageMin: 64, n: 15 } } },
      grain5m: null }, { list: 12_000_000, live: 11_600_000, peakWindow: [1, 3] });
  assert.deepEqual(withStale.reachMargin.pace, { stale: true, ageMin: 64, hour: 16, n: 15 },
    'a refusal logs as a refusal — never a fabricated gap:null reading');
  // no scored ask (list null → askExitRead returns ask:null) ⇒ nothing to log
  assert.equal(windowExitShadow({ nDays: 14, ask: null, grain5m: null }, { list: null }), null);
  assert.equal(windowExitShadow(null, {}), null, 'no read → null (degrade, never a fake record)');
  // 5m absent ⇒ fiveReach null (honesty item 5), the hi signal still logs
  const noFive = windowExitShadow({ ask: { reachedDays: 4, nDays: 14, placement: 0.7, recency: {} }, grain5m: null },
    { list: 1, live: 1, peakWindow: [2, 3] });
  assert.equal(noFive.fiveReach, null);
  assert.deepEqual(noFive.hiReach, { reached: 4, n: 14, recentHit: null, recentDays: null, placement: 0.7 },
    'a missing recency sub-object degrades recentHit/Days to null, not a throw');
});

ok('liqClassOf thresholds', () => {
  assert.equal(liqClassOf(null), 'unknown');
  assert.equal(liqClassOf(99), 'thin');
  assert.equal(liqClassOf(100), 'mid');
  assert.equal(liqClassOf(999), 'mid');
  assert.equal(liqClassOf(1000), 'liquid');
});

// The retro must bucket a fill by the liquidity MEASURED then, not by today's — and must not swallow
// watch-positions' foreign taxonomy while doing it.
ok('liquidityAtPlacement prefers the logged basis, and rejects a foreign taxonomy', () => {
  // 1. logged scalar wins over today's map, even when they disagree
  assert.deepEqual(liquidityAtPlacement({ volDay: 40, class: 'thin' }, 50_000),
    { cls: 'thin', basis: 'logged-volday', volDay: 40 },
    'an item thin AT PLACEMENT stays thin even though it is liquid today');
  // 2. no scalar → the logged class, still point-in-time
  assert.deepEqual(liquidityAtPlacement({ class: 'thin' }, 50_000),
    { cls: 'thin', basis: 'logged-class', volDay: null });
  // 3. THE TRAP: watch-positions logs classify() into the same field. Must fall back, never emit a
  //    column no table has — that silently dropped 102 of 459 campaigns in the naive version.
  for (const foreign of ['STABLE_LIQUID', 'FALLING', 'THIN_BIG_TICKET_VOLATILE', 'LIQUID_RANGING_WIDE']) {
    const r = liquidityAtPlacement({ class: foreign }, 50_000);
    assert.equal(r.basis, 'current', `${foreign} is not the liqClass vocabulary — must not be trusted as a class`);
    assert.ok(LIQ_CLASSES.has(r.cls), `${foreign} must resolve to a real column, got ${r.cls}`);
  }
  // 4. no suggestion at all → present-day fallback, never a dropped row
  assert.deepEqual(liquidityAtPlacement(null, 50_000), { cls: 'liquid', basis: 'current', volDay: null });
  assert.deepEqual(liquidityAtPlacement(null, null), { cls: 'unknown', basis: 'current', volDay: null });
  // 5. volDay 0 is MEASURED thin, not missing — the 0.74.2 lesson, same trap one layer down
  assert.equal(liquidityAtPlacement({ volDay: 0 }, 50_000).cls, 'thin', 'a measured zero is thin, not unknown');
});

// ---- SR1 rotation/compaction ---------------------------------------------------------------
// Synthetic ledgers in a temp dir (never touch the real repo-root LEDGER). ts anchors:
const MAY = Math.floor(Date.parse('2026-05-15T00:00:00Z') / 1000);
const JUN = Math.floor(Date.parse('2026-06-20T00:00:00Z') / 1000);
const JUL = Math.floor(Date.parse('2026-07-03T00:00:00Z') / 1000);
const NOW = Date.parse('2026-07-08T00:00:00Z');   // "current" month = 2026-07
const row = (ts, itemId) => JSON.stringify({ ts, script: 'quote', itemId });

function tmpFixture(lines) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sr1-'));
  const ledger = path.join(dir, 'suggestions.jsonl');
  const archiveDir = path.join(dir, 'suggestions-archive');
  fs.writeFileSync(ledger, lines.join('\n') + '\n');
  return { dir, ledger, archiveDir };
}
function allLines({ ledger, archiveDir }) {
  return readSuggestionLines({ ledger, archiveDir }).slice().sort();
}

ok('rotation moves completed months out, keeps the current month, loses ZERO rows', () => {
  const original = [row(MAY, 1), row(JUN, 2), row(JUL, 3), row(JUL, 4)];
  const fx = tmpFixture(original);
  const before = allLines(fx);
  const res = rotateLedger(NOW, { ledger: fx.ledger, archiveDir: fx.archiveDir });
  assert.equal(res.rotated, 2, 'the two prior-month rows rotated');
  assert.deepEqual(res.months.sort(), ['2026-05', '2026-06']);
  // active file now holds ONLY the current month
  const active = fs.readFileSync(fx.ledger, 'utf8').split(/\r?\n/).filter(l => l.trim());
  assert.equal(active.length, 2, 'active keeps exactly the current-month rows');
  assert.ok(active.every(l => JSON.parse(l).ts === JUL));
  // archives exist, one per rotated month
  assert.ok(fs.existsSync(path.join(fx.archiveDir, 'suggestions-2026-05.jsonl')));
  assert.ok(fs.existsSync(path.join(fx.archiveDir, 'suggestions-2026-06.jsonl')));
  // ZERO row loss: active ∪ archives == original
  assert.deepEqual(allLines(fx), before);
  assert.deepEqual(allLines(fx), original.slice().sort());
});

ok('rotation is idempotent — a second pass moves nothing and preserves every row', () => {
  const original = [row(MAY, 1), row(JUN, 2), row(JUL, 3)];
  const fx = tmpFixture(original);
  rotateLedger(NOW, { ledger: fx.ledger, archiveDir: fx.archiveDir });
  const afterFirst = allLines(fx);
  const res2 = rotateLedger(NOW, { ledger: fx.ledger, archiveDir: fx.archiveDir });
  assert.equal(res2.rotated, 0, 'nothing left to rotate');
  assert.deepEqual(allLines(fx), afterFirst, 'no duplication, no loss on re-run');
  assert.deepEqual(allLines(fx), original.slice().sort());
});

ok('re-rotation merges into an existing archive without duplicating', () => {
  // First rotation archives the May row; then a NEW May row appears in the active file and rotates.
  const fx = tmpFixture([row(MAY, 1), row(JUL, 9)]);
  rotateLedger(NOW, { ledger: fx.ledger, archiveDir: fx.archiveDir });
  fs.appendFileSync(fx.ledger, row(MAY, 2) + '\n');           // a second, distinct May row
  const res = rotateLedger(NOW, { ledger: fx.ledger, archiveDir: fx.archiveDir });
  assert.equal(res.rotated, 1, 'only the new May row is added to the archive');
  const arch = fs.readFileSync(path.join(fx.archiveDir, 'suggestions-2026-05.jsonl'), 'utf8')
    .split(/\r?\n/).filter(l => l.trim());
  assert.equal(arch.length, 2, 'both distinct May rows archived, no duplicate');
});

ok('an all-current-month ledger rotates nothing (the live repo state today)', () => {
  const original = [row(JUL, 1), row(JUL, 2), row(JUL, 3)];
  const fx = tmpFixture(original);
  const res = rotateLedger(NOW, { ledger: fx.ledger, archiveDir: fx.archiveDir });
  assert.equal(res.rotated, 0);
  assert.equal(res.months.length, 0);
  assert.ok(!fs.existsSync(fx.archiveDir), 'no archive dir created when nothing rotates');
  assert.deepEqual(allLines(fx), original.slice().sort());
});

ok('unparseable / ts-less lines are KEPT in the active file, never dropped', () => {
  const junk = 'not-json{';
  const noTs = JSON.stringify({ script: 'quote', itemId: 7 });   // no ts
  const fx = tmpFixture([row(MAY, 1), junk, noTs, row(JUL, 3)]);
  rotateLedger(NOW, { ledger: fx.ledger, archiveDir: fx.archiveDir });
  const active = fs.readFileSync(fx.ledger, 'utf8').split(/\r?\n/).filter(l => l.trim());
  assert.ok(active.includes(junk), 'unparseable line stays active');
  assert.ok(active.includes(noTs), 'ts-less line stays active');
  assert.ok(active.includes(row(JUL, 3)), 'current-month row stays active');
  assert.ok(!active.includes(row(MAY, 1)), 'the dated prior-month row rotated out');
});

ok('falling-excluded rows are read only on request; every other row is untouched', () => {
  const rows = [JSON.stringify({ ts: 1, itemId: 1, verdict: 'A' }),
    JSON.stringify({ ts: 2, itemId: 2, verdict: null, admitSkip: 'falling' }),
    JSON.stringify({ ts: 3, itemId: 3, verdict: null, admitSkip: 'below-shown-net' })];
  const t = tmpFixture(rows);
  try {
    assert.deepEqual(readSuggestionLines({ ledger: t.ledger, archiveDir: t.archiveDir }), [rows[0], rows[2]]);
    assert.deepEqual(readSuggestionLines({ ledger: t.ledger, archiveDir: t.archiveDir, includeFallingSkips: true }), rows);
  } finally { fs.rmSync(t.dir, { recursive: true, force: true }); }
});

ok('verify rows (SCP1) are read only on request', () => {
  const rows = [JSON.stringify({ ts: 1, script: 'screen', itemId: 1 }), JSON.stringify({ ts: 2, script: 'verify', itemId: 1, status: 'PASS' })];
  const t = tmpFixture(rows);
  try {
    assert.deepEqual(readSuggestionLines({ ledger: t.ledger, archiveDir: t.archiveDir }), [rows[0]]);
    assert.deepEqual(readSuggestionLines({ ledger: t.ledger, archiveDir: t.archiveDir, includeVerify: true }), rows);
  } finally { fs.rmSync(t.dir, { recursive: true, force: true }); }
});

ok('currentMonthKey is UTC YYYY-MM', () => {
  assert.equal(currentMonthKey(NOW), '2026-07');
  assert.equal(currentMonthKey(Date.parse('2026-01-01T00:00:00Z')), '2026-01');
});

ok('momPct only when non-zero (the raw size on an own-fill row)', () => {
  const plain = suggestionEntry({ mom: 'clean', momPct: 0 }, { itemId: 1 });
  assert.ok(!('momPct' in plain));
  const brk = { quickBuy: 100, mom: 'breakdown', momPct: 0.0123456 };
  assert.equal(suggestionEntry(brk, { itemId: 1 }).momPct, 0.01235);
  const own = ownFillRow(brk, [{ buyEach: 100, fillTs: 1000 }], 1000_000 + 60_000);
  const e = suggestionEntry(own, { itemId: 1 });
  assert.equal(e.mom, 'breakdown'); assert.equal(e.momPct, 0.01235); assert.equal(e.ownFill, true);
});

console.log(`All ${n} checks passed.`);
