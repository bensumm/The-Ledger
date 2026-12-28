#!/usr/bin/env node
/**
 * quotecore.test.mjs — PLAN-3 acceptance fixtures for the underwater-triage decision tree.
 *
 * quotecore is PURE (no DOM, no network), so the whole gate tree is fixture-testable with
 * synthetic series — NO live data (per CLAUDE.md rule 4 / PLAN-3 "no live data in tests").
 * Run: `node pipeline/test/quotecore.test.mjs`  (exits non-zero on any failure).
 *
 * Coverage (PLAN-3 "Acceptance"):
 *   - stale-quote            → NO-READ, never CUT
 *   - seed-incident replica  → DIURNAL-WATCH; same fixture at a liquid window → falls through → CUT
 *   - bludgeon replica       → CUT (regression guard: the gates must not soften the real case)
 *   - ambiguous-shape break  → falls through to the momVerdict matrix (CUT)
 *   - shock shape            → SHOCK-WATCH (Gate 2 shock branch)
 *   - clean underwater thru a liquid window → CUT-CANDIDATE (D-escalation)
 *   - missing instabuy       → NO-READ (never CUT)
 *   - feed inversion (Q1)    → NO-READ (crossed feed: reliable:false/ordered:false, never a verdict)
 *   - quoteOrdered invariant untouched by the new fields
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeQuote, momVerdict, quoteOrdered, diurnalRead, moveShape, breakEven, maxBuyForExit, BIG_TICKET_GP, isBigTicketUnit, isBigTicketLot, FRESH_HOURS, isWaitUnit, isCooling } from '../../js/quotecore.js';
import { isOvernightNow, overnightStaleRisk, OVERNIGHT_START_HOUR, OVERNIGHT_END_HOUR } from '../../js/quotecore.js';   // S2 posture helpers
import { regimeLabel, regimeCellText, momCell, MOM_STRONG_PCT } from '../../js/quotecore.js';   // TD3 derivation/display helpers
import { phase, regimeDrift } from '../../js/quotecore.js';   // trajectory-phase classifier + regime regression guard
import { pressureText } from '../../js/quotecore.js';   // 24h buy/sell flow-imbalance display formatter
import { askHeadroomText } from '../../js/quotecore.js';   // Bar E ask-headroom inform-only signal formatter
import { quantileSorted, quantileOf, median } from '../../js/quotecore.js';   // SF-1 shared type-7 quantile/median home
import { tax, grossFromNet } from '../../js/quotecore.js';   // PLAN-SALE-LOG-TAX: the exact sell-side net inverse

const NOW_SEC = 1_720_000_000;          // arbitrary fixed "now" (unix seconds)
const NOW_MS  = NOW_SEC * 1000;
const FRESH   = NOW_SEC - 120;          // a 2-min-old print (not stale)

// Build a 5m series ending at NOW_SEC. fn(hoursAgo, idxFromEnd) → {low, high, vol}.
// idxFromEnd 0 = most recent window. Points are oldest-first (as the wiki returns them).
function mk5m(fn, hours = 30) {
  const pts = [], n = hours * 12;
  for (let k = n; k >= 1; k--) {
    const ts = NOW_SEC - k * 300, ha = (NOW_SEC - ts) / 3600, idxFromEnd = k - 1;
    const { low, high, vol } = fn(ha, idxFromEnd);
    pts.push({ timestamp: ts, avgLowPrice: low, avgHighPrice: high, lowPriceVolume: vol, highPriceVolume: vol });
  }
  return pts;
}
const rowOf = (latest, ts5m, opts = {}) =>
  computeQuote({ latest, ts5m, ts6h: [], vol24: null, guide: null, now: NOW_MS, ...opts });

let pass = 0;
const ok = (name, fn) => { fn(); pass++; console.log('  ✓ ' + name); };

console.log('PLAN-3 quotecore acceptance:');

const thin = r => ({ ...r, volDay: 9 });   // under WAIT_MIN_VOL: the cut matrix still answers

// --- 0. SF-1: type-7 quantile/median is the ONE shared home ---------------------------------
// Pins the byte-identical contract of both shapes so termstructure's quantile re-export and
// retrojoin's quantileOf alias (which the SF-1 consolidation rewired to import from here) can
// never drift. quantileSorted REQUIRES pre-sorted input; quantileOf/median sort a copy first.
ok('SF-1 quantileSorted: type-7 interp over a PRE-SORTED array (hand-checked)', () => {
  assert.equal(quantileSorted([10, 20, 30, 40, 50], 0.5), 30);   // odd n → middle
  assert.equal(quantileSorted([10, 20], 0.5), 15);               // even n → interp of the two middle
  assert.equal(quantileSorted([100, 200, 300, 400], 0.25), 175); // (n-1)*0.25=0.75 → 100+0.75·100
  assert.equal(quantileSorted([42], 0.9), 42, 'single element');
  assert.equal(quantileSorted([], 0.5), null, 'empty → null');
  assert.equal(quantileSorted([1, 2, 3, 4, 5], 1), 5, 'q clamps to [0,1]');
  assert.equal(quantileSorted([1, 2, 3, 4, 5], 0), 1);
});
ok('SF-1 quantileOf / median: sort a COPY, never mutate; empty/absent → null', () => {
  const raw = [30, 10, 50, 20, 40];
  assert.equal(quantileOf(raw, 0.5), 30, 'sorts internally (unlike quantileSorted)');
  assert.equal(quantileOf([20, 10], 0.5), 15);
  assert.equal(quantileOf([], 0.25), null);
  assert.equal(quantileOf(null, 0.25), null);
  assert.deepEqual(raw, [30, 10, 50, 20, 40], 'input array is NOT mutated');
  // median === classic mean-of-two-middle median === quantileOf(_, 0.5)
  assert.equal(median([3, 1, 2]), 2);          // odd
  assert.equal(median([4, 1, 3, 2]), 2.5);     // even → (2+3)/2
  assert.equal(median([7]), 7);
  assert.equal(median([]), null);
  assert.equal(median(undefined), null);
  assert.equal(median(raw), quantileOf(raw, 0.5), 'median is quantileOf at q=0.5');
});

// --- 1. Stale quote → NO-READ, never CUT --------------------------------------------------
ok('stale-quote → NO-READ (never CUT)', () => {
  const ts5m = mk5m(() => ({ low: 990, high: 1010, vol: 500 }));   // dense, liquid → stale thresh = 90m
  const latest = { low: 980, high: 1010, lowTime: NOW_SEC - 5 * 3600, highTime: NOW_SEC - 5 * 3600 }; // 5h stale
  const row = rowOf(latest, ts5m);
  assert.equal(row.reliable, false);
  assert.equal(row.reliableReason, 'stale-quote');
  const be = breakEven(1200);                     // 1225 > instabuy 1010 → underwater + breakdown
  const mv = momVerdict(row, be, 5000, ts5m, NOW_MS);
  assert.equal(mv.action, 'NO_READ');
  assert.notEqual(mv.action, 'CUT');
});

ok('quickStale: a print past QUICK_FRESH_MIN but under the 90-min reliability floor is DISPLAY-stale, still reliable (the 64-min godsword)', () => {
  const ts5m = mk5m(() => ({ low: 990, high: 1010, vol: 500 }));   // dense, liquid → reliability floor = 90m
  // instabuy 64m old (> QUICK_FRESH_MIN 15, < 90m floor), instasell fresh
  const latest = { low: 980, high: 1010, lowTime: NOW_SEC - 5 * 60, highTime: NOW_SEC - 64 * 60 };
  const row = rowOf(latest, ts5m);
  assert.equal(row.reliable, true, 'under the 90-min floor ⇒ the quote is still reliable (not NO-READ)');
  assert.equal(row.reliableReason, 'ok');
  assert.equal(row.quickStale.sell, true, 'the 64-min instabuy is DISPLAY-stale');
  assert.equal(row.quickStale.buy, false, 'the fresh instasell is not');
  assert.ok(Math.abs(row.quoteAgeMin.sell - 64) < 0.1, 'the instabuy age is exposed for the flag text');
});

// --- 2. Seed-incident replica → DIURNAL-WATCH; liquid variant → CUT ------------------------
// Two liquidity troughs (now, and ~24h ago) with a busy, higher-priced day between them.
function seedSeries(currentWindowBusy) {
  return mk5m((ha) => {
    const inTrough = ha < 2 || (ha >= 24 && ha < 26);
    const busy = inTrough ? (ha < 2 ? currentWindowBusy : false) : true;
    const vol = busy ? 1000 : 100;                // trough windows print, just thin (interpretation A, not E)
    const low = inTrough ? 28500 : 29800;
    const high = inTrough ? 29000 : 30200;
    return { low, high, vol };
  });
}
ok('seed incident (quiet trough, dipped+recovered yesterday) → DIURNAL-WATCH', () => {
  const ts5m = seedSeries(false);                 // current window quiet
  const d = diurnalRead(ts5m, NOW_MS);
  assert.equal(d.quiet, true);
  assert.equal(d.yesterdayDipped, true);
  assert.equal(d.yesterdayRecovered, true);
  const latest = { low: 28400, high: 29000, lowTime: FRESH, highTime: FRESH };  // underwater + a live breakdown
  const row = rowOf(latest, ts5m);
  assert.equal(row.reliable, true, 'a quiet-but-printing trough is still a reliable quote');
  const be = breakEven(30000);                    // 30613 > instabuy 29000 → underwater
  const mv = momVerdict(row, be, 1_000_000, ts5m, NOW_MS);
  assert.equal(mv.action, 'DIURNAL_WATCH');
  assert.equal(mv.gate, 1);
});
ok('seed fixture at a LIQUID window (defense spent) → falls through → CUT', () => {
  const ts5m = seedSeries(true);                  // current window now busy → not quiet
  assert.equal(diurnalRead(ts5m, NOW_MS).quiet, false);
  const latest = { low: 28400, high: 29000, lowTime: FRESH, highTime: FRESH };
  const row = thin(rowOf(latest, ts5m));
  const be = breakEven(30000);
  const mv = momVerdict(row, be, 1_000_000, ts5m, NOW_MS);
  assert.equal(mv.action, 'CUT');
});

// --- 3. Bludgeon replica → CUT (regression guard: byte-identical verdict identity) ---------
ok('bludgeon (volume-qualified bleed, liquid hours, big-ticket, underwater) → CUT', () => {
  const ts5m = mk5m((ha, i) => {
    if (ha >= 2) return { low: 99000, high: 99200, vol: 500 };     // flat high before the last 2h (no yday dip)
    const low = 99000 - (23 - i) * 90;            // monotone lower-lows across the last 24 → bleed
    return { low, high: low + 200, vol: 500 };    // uniform volume → no spike
  });
  assert.equal(moveShape(ts5m), 'bleed');
  const latest = { low: 96900, high: 97200, lowTime: FRESH, highTime: FRESH };
  const row = thin(rowOf(latest, ts5m));
  assert.equal(row.reliable, true);
  assert.equal(row.mom, 'breakdown');
  const be = breakEven(105000);                   // 107143 > instabuy 97200 → underwater
  const lotValue = 200 * 105000;                  // 21m ≥ BIG_TICKET_GP
  assert.ok(lotValue >= BIG_TICKET_GP);
  const mv = momVerdict(row, be, lotValue, ts5m, NOW_MS);
  assert.equal(mv.action, 'CUT');
  assert.equal(mv.verdict, 'CUT');
  assert.equal(mv.cls, 'loss');
  assert.equal(mv.listAt, 97200);                 // = the live instabuy
  assert.ok(mv.why.includes('cut at the instabuy'));
});

// --- 4. Ambiguous-shape breakdown → falls through to the matrix (CUT) ----------------------
ok('ambiguous breakdown, underwater → matrix → CUT (no softening)', () => {
  const ts5m = mk5m((ha, i) => {
    const low = i <= 1 ? 4950 : 5000;             // one shallow new low, no spike → ambiguous
    return { low, high: low + 100, vol: 500 };
  });
  assert.equal(moveShape(ts5m), 'ambiguous');
  const latest = { low: 4900, high: 4930, lowTime: FRESH, highTime: FRESH };
  const row = thin(rowOf(latest, ts5m));
  assert.equal(row.mom, 'breakdown');
  const be = breakEven(5000);                     // 5103 > 4930 → underwater
  const mv = momVerdict(row, be, 50_000, ts5m, NOW_MS);
  assert.equal(mv.action, 'CUT');
});

// --- 5. Shock shape → SHOCK-WATCH (Gate 2 shock branch) ------------------------------------
ok('small-lot shock (spike then stabilized) → SHOCK-WATCH', () => {
  const ts5m = mk5m((ha, i) => {
    if (ha >= 2) return { low: 5000, high: 5100, vol: 500 };
    let low = 5000, vol = 500;                    // last 24 windows (idxFromEnd 0..23)
    if (i === 4 || i === 5) { low = 4700; vol = 3000; }   // the dump: 2 windows, volume spike
    else if (i <= 3) low = 4700;                  // stabilized at the low since (trough not at the very end)
    return { low, high: low + 200, vol };
  });
  assert.equal(moveShape(ts5m), 'shock');
  const latest = { low: 4650, high: 4720, lowTime: FRESH, highTime: FRESH };
  const row = thin(rowOf(latest, ts5m));
  assert.equal(row.mom, 'breakdown');
  const be = breakEven(5000);                     // 5103 > 4720 → underwater
  const mv = momVerdict(row, be, 50_000, ts5m, NOW_MS);   // small lot, regime intact (ts6h empty)
  assert.equal(mv.action, 'SHOCK_WATCH');
  assert.equal(mv.listAt, be);
});

// --- 6. Clean mom, underwater through a liquid window → CUT-CANDIDATE (D-escalation) -------
ok('clean+underwater through a liquid peak → CUT-CANDIDATE (gate D)', () => {
  const ts5m = mk5m(() => ({ low: 4850, high: 4950, vol: 500 }));  // avgHigh 4950 < break-even for the whole span
  const latest = { low: 4880, high: 4900, lowTime: FRESH, highTime: FRESH };  // inside the band → mom clean
  const row = thin(rowOf(latest, ts5m));
  assert.equal(row.mom, 'clean');
  const be = breakEven(5000);                     // 5103 > 4900 → underwater
  const mv = momVerdict(row, be, 50_000, ts5m, NOW_MS);
  assert.equal(mv.action, 'CUT');
  assert.equal(mv.verdict, 'CUT-CANDIDATE');
  assert.equal(mv.gate, 'D');
});

// --- 7. Missing instabuy → NO-READ (never CUT) --------------------------------------------
ok('missing instabuy → NO-READ (never CUT)', () => {
  const ts5m = mk5m(() => ({ low: 990, high: 1010, vol: 500 }));
  const latest = { low: 980, high: null, lowTime: FRESH, highTime: FRESH };
  const row = rowOf(latest, ts5m);
  assert.equal(row.reliableReason, 'no-quote');
  const mv = momVerdict(row, breakEven(1200), 5000, ts5m, NOW_MS);
  assert.equal(mv.action, 'NO_READ');
});

// --- 7b. Feed inversion (crossed live feed) → NO-READ, never a decisive verdict (Q1) ------
// Live instasell (low) above the live instabuy (high) — a crossed feed, not a real price.
// Pre-Q1 this row was `reliable:true` (dense, fresh, two-sided band) but `ordered:false`, so
// momVerdict printed a decisive verdict off it (live 2026-07-04: CUT-CANDIDATE under the
// "⚠ feed inversion" footnote). Post-Q1 it must gate to NO-READ.
ok('feed inversion (instasell > instabuy) → NO-READ (never a decisive verdict)', () => {
  const ts5m = mk5m(() => ({ low: 990, high: 1010, vol: 500 }));   // healthy dense two-sided band
  const latest = { low: 1020, high: 1000, lowTime: FRESH, highTime: FRESH }; // CROSSED: instasell 1020 > instabuy 1000
  const row = rowOf(latest, ts5m);
  assert.equal(row.ordered, false, 'a crossed feed fails the ordering invariant');
  assert.equal(row.reliable, false, 'inversion is folded into the single reliability signal');
  assert.equal(row.reliableReason, 'feed-inversion');
  const be = breakEven(1100);                     // 1123 > instabuy 1000 → underwater (would have cut pre-Q1)
  const mv = momVerdict(row, be, 5000, ts5m, NOW_MS);
  assert.equal(mv.action, 'NO_READ');
  assert.equal(mv.verdict, 'NO-READ');
  assert.equal(mv.gate, 0);
  assert.notEqual(mv.action, 'CUT');
  assert.ok(mv.why.includes('feed-inversion'));
});

// --- 8. quoteOrdered invariant untouched, clean reliable row returns null verdict ----------
ok('quoteOrdered invariant holds + reliable clean not-underwater → null verdict', () => {
  const ts5m = mk5m(() => ({ low: 995, high: 1005, vol: 500 }));
  const latest = { low: 1000, high: 1002, lowTime: FRESH, highTime: FRESH };
  const row = rowOf(latest, ts5m);
  assert.equal(row.reliable, true);
  assert.equal(row.ordered, true);
  assert.equal(quoteOrdered(row), true);
  const be = breakEven(900);                      // 919 < instabuy 1002 → NOT underwater
  assert.equal(momVerdict(row, be, 5000, ts5m, NOW_MS), null);
});

// ============================================================================================
// V3 — lot-context softening of the Gate-D clean-momentum CUT-CANDIDATE.
//   BUSINESS REQUIREMENTS pinned here:
//   - lotCtx softens ONLY the Gate-D clean CUT-CANDIDATE, NEVER the Gate-2 breakdown CUT
//     (the byte-identical breakdown-cut invariant — the whole point of V3).
//   - a fresh (<FRESH_HOURS) underwater-through-a-liquid-window lot → WATCH — fresh entry.
//   - an own ask filling above the clear price → HOLD — ask filling.
//   - the softening is time-bounded (an aged lot still → CUT-CANDIDATE) and opt-in (no lotCtx →
//     unchanged CUT-CANDIDATE).
//   - lotCtx never leaks into Gate 0/1/2 (belt-and-suspenders).
// ============================================================================================
const FRESH_BUY = NOW_SEC - 30 * 60;                 // bought 30 min ago (< FRESH_HOURS=1h)
const OLD_BUY   = NOW_SEC - (FRESH_HOURS + 1) * 3600; // bought > FRESH_HOURS ago

// Reusable clean+underwater-through-a-liquid-peak row (identical to fixture 6 → CUT-CANDIDATE).
function cleanUnderwaterRow() {
  const ts5m = mk5m(() => ({ low: 4850, high: 4950, vol: 500 }));   // avgHigh 4950 < break-even span
  const latest = { low: 4880, high: 4900, lowTime: FRESH, highTime: FRESH };  // in-band → mom clean
  const row = thin(rowOf(latest, ts5m));
  return { row, ts5m, be: breakEven(5000) };         // 5103 > instabuy 4900 → underwater
}

// V3.1 — REGRESSION / THE INVARIANT: a real breakdown CUT is byte-identical with and without a
// fresh buyTs + filling ask. A fresh entry that GENUINELY breaks down still cuts; a filling ask
// does NOT rescue a breakdown. (Reuses the bludgeon breakdown+underwater+big-ticket setup.)
ok('V3 INVARIANT: breakdown CUT byte-identical with vs without lotCtx (fresh + askFilling)', () => {
  const ts5m = mk5m((ha, i) => {
    if (ha >= 2) return { low: 99000, high: 99200, vol: 500 };
    const low = 99000 - (23 - i) * 90;
    return { low, high: low + 200, vol: 500 };
  });
  assert.equal(moveShape(ts5m), 'bleed');
  const latest = { low: 96900, high: 97200, lowTime: FRESH, highTime: FRESH };
  const row = thin(rowOf(latest, ts5m));
  assert.equal(row.mom, 'breakdown');
  const be = breakEven(105000), lotValue = 200 * 105000;
  const base    = momVerdict(row, be, lotValue, ts5m, NOW_MS);
  const withCtx = momVerdict(row, be, lotValue, ts5m, NOW_MS, { buyTs: FRESH_BUY, askFilling: true });
  assert.equal(base.action, 'CUT');
  assert.deepEqual(withCtx, base, 'lotCtx must NOT alter the breakdown CUT (byte-identical)');
});

// V3.2 — no lotCtx → today's behavior unchanged (CUT-CANDIDATE).
ok('V3: clean+underwater liquid-window, NO lotCtx → CUT-CANDIDATE (unchanged)', () => {
  const { row, ts5m, be } = cleanUnderwaterRow();
  const mv = momVerdict(row, be, 50_000, ts5m, NOW_MS);   // no 6th arg
  assert.equal(mv.verdict, 'CUT-CANDIDATE');
  assert.equal(mv.action, 'CUT');
  assert.equal(mv.gate, 'D');
});

// V3.3 — fresh buyTs (< FRESH_HOURS) → softened to WATCH — fresh entry, not CUT.
ok('V3: same row + fresh buyTs (<FRESH_HOURS) → WATCH — fresh entry (softened)', () => {
  const { row, ts5m, be } = cleanUnderwaterRow();
  const mv = momVerdict(row, be, 50_000, ts5m, NOW_MS, { buyTs: FRESH_BUY });
  assert.equal(mv.verdict, 'WATCH — fresh entry');
  assert.equal(mv.action, 'HOLD_FRESH');
  assert.equal(mv.gate, 'D');
  assert.notEqual(mv.action, 'CUT');
  assert.equal(mv.listAt, be, 'holds the ask at break-even, not the clear price');
});

// V3.4 — aged buyTs (> FRESH_HOURS) → the softening is time-bounded → still CUT-CANDIDATE.
ok('V3: same row + aged buyTs (>FRESH_HOURS) → still CUT-CANDIDATE (time-bounded)', () => {
  const { row, ts5m, be } = cleanUnderwaterRow();
  const mv = momVerdict(row, be, 50_000, ts5m, NOW_MS, { buyTs: OLD_BUY });
  assert.equal(mv.verdict, 'CUT-CANDIDATE');
  assert.equal(mv.action, 'CUT');
});

// V3.5 — askFilling → suppressed to HOLD — ask filling (fill-progress beats repricing down).
ok('V3: same row + askFilling → HOLD — ask filling (suppressed)', () => {
  const { row, ts5m, be } = cleanUnderwaterRow();
  const mv = momVerdict(row, be, 50_000, ts5m, NOW_MS, { askFilling: true });
  assert.equal(mv.verdict, 'HOLD — ask filling');
  assert.equal(mv.action, 'HOLD_FILLING');
  assert.equal(mv.gate, 'D');
  assert.notEqual(mv.action, 'CUT');
  // askFilling wins over an aged lot too (fill-progress is the stronger positive evidence)
  const mv2 = momVerdict(row, be, 50_000, ts5m, NOW_MS, { askFilling: true, buyTs: OLD_BUY });
  assert.equal(mv2.action, 'HOLD_FILLING');
});

// V3.6 — lotCtx does NOT leak into Gate 0/1/2 (belt-and-suspenders). A stale quote still NO-READs,
// and the bludgeon breakdown still CUTs, regardless of a fresh/filling lotCtx.
ok('V3: lotCtx does not leak into Gate 0 (stale → NO-READ regardless of lotCtx)', () => {
  const ts5m = mk5m(() => ({ low: 990, high: 1010, vol: 500 }));
  const latest = { low: 980, high: 1010, lowTime: NOW_SEC - 5 * 3600, highTime: NOW_SEC - 5 * 3600 };
  const row = rowOf(latest, ts5m);
  const be = breakEven(1200);
  const mv = momVerdict(row, be, 5000, ts5m, NOW_MS, { buyTs: FRESH_BUY, askFilling: true });
  assert.equal(mv.action, 'NO_READ');   // Gate 0 fires first; lotCtx never consulted
});

// WAIT — an item up to 100m under break-even is waited out; over that, on a bond or a very thin item the cut matrix is unchanged.
const WAIT_COST = 20_000_000;
const waitSeries = (drop) => mk5m((ha, i) => {
  const base = WAIT_COST * 0.985;
  if (!drop || ha >= 2) return { low: base * 0.99, high: base, vol: 500 };
  const low = base * 0.99 - (23 - i) * base * 0.0009;
  return { low, high: low * 1.002, vol: 500 };
});
const waitRow = (drop, { ts6h = [], live = null } = {}) => {
  const ts5m = waitSeries(drop), hi = live ?? (drop ? WAIT_COST * 0.945 : WAIT_COST * 0.985);
  const row = rowOf({ low: drop ? hi * 0.995 : WAIT_COST * 0.976, high: hi, lowTime: FRESH, highTime: FRESH }, ts5m, { ts6h });
  return { row, ts5m, be: breakEven(WAIT_COST) };
};
const cool6h = r => Array.from({ length: 12 }, (_, i) => { const k = i >= 10 ? r : 1; return { timestamp: NOW_SEC - (12 - i) * 21600, avgLowPrice: 100 * k, avgHighPrice: 102 * k }; });
const ago = d => NOW_SEC - d * 86400;
ok('WAIT: a 2h breakdown under break-even on a 20m item holds, never CUT', () => {
  const { row, ts5m, be } = waitRow(true);
  assert.equal(row.mom, 'breakdown');
  const mv = momVerdict(row, be, WAIT_COST, ts5m, NOW_MS, { buyTs: ago(2) });
  assert.equal(mv.action, 'HOLD_WAIT'); assert.equal(mv.verdict, 'HOLD — wait'); assert.equal(mv.gate, 2);
  assert.ok(mv.listAt >= be);
});
ok('WAIT: persistence under break-even holds; day 7 asks break-even; unknown age reads early', () => {
  const { row, ts5m, be } = waitRow(false);
  assert.equal(row.mom, 'clean');
  const at = d => momVerdict(row, be, WAIT_COST, ts5m, NOW_MS, { buyTs: d == null ? null : ago(d) });
  assert.equal(at(2).phase, 'early'); assert.equal(at(null).phase, 'early');
  assert.equal(at(6.99).phase, 'early'); assert.equal(at(7).phase, 'break-even'); assert.equal(at(7).listAt, be);
  const ask = p => momVerdict(row, be, WAIT_COST, ts5m, NOW_MS, { buyTs: ago(2), askPrice: p }).listAt;
  assert.equal(ask(be + 900_000), be + 900_000, 'keeps the listed ask'); assert.ok(ask(be - 1) >= be);
  assert.equal(at(13.9).phase, 'break-even');
});
ok('WAIT: from day 14 the sale is an option at any depth, still listed at break-even', () => {
  const { row, ts5m, be } = waitRow(false);
  const mv = momVerdict(row, be, WAIT_COST, ts5m, NOW_MS, { buyTs: ago(14) });
  assert.equal(mv.phase, 'sell-option'); assert.equal(mv.verdict, 'WATCH — sell or hold'); assert.equal(mv.listAt, be);
});
ok('WAIT: cooling lowers the ask to the 24h 85th percentile, floored at break-even', () => {
  assert.equal(isCooling(cool6h(0.98)), true); assert.equal(isCooling(cool6h(0.995)), false); assert.equal(isCooling([]), null);
  const { row, be } = waitRow(false, { ts6h: cool6h(0.98) });
  assert.equal(row.cooling, true);
  const rich = mk5m(() => ({ low: WAIT_COST, high: be + 500_000, vol: 500 }));
  const mv = momVerdict(row, be, WAIT_COST, rich, NOW_MS, { buyTs: ago(2) });
  assert.equal(mv.phase, 'cooling'); assert.equal(mv.listAt, be + 500_000);
  const own = p => momVerdict(row, be, WAIT_COST, rich, NOW_MS, { buyTs: ago(2), askPrice: p }).listAt;
  assert.equal(own(be + 900_000), be + 500_000, 'lowered'); assert.equal(own(be + 100_000), be + 100_000, 'never raised');
  assert.equal(momVerdict(row, be, WAIT_COST, waitSeries(false), NOW_MS, { buyTs: ago(2) }).listAt, be, 'never under break-even');
});
ok('WAIT: gives way at the declared abort, on a bond, over 100m, and to a fresh or filling lot', () => {
  const { row, ts5m, be } = waitRow(true);
  const act = (r, b, ctx) => momVerdict(r, b, WAIT_COST, ts5m, NOW_MS, ctx).action;
  assert.equal(act(row, be, { buyTs: ago(2), abort: row.quickSell }), 'CUT');
  assert.equal(act(row, be, { buyTs: ago(2), abort: row.quickSell - 1 }), 'HOLD_WAIT');
  assert.equal(act({ ...row, volDay: 9 }, be, { buyTs: ago(2) }), 'CUT'); assert.equal(act({ ...row, volDay: 10 }, be, { buyTs: ago(2) }), 'HOLD_WAIT');
  assert.equal(act({ ...row, bond: true }, be, { buyTs: ago(2) }), 'CUT');
  assert.equal(act(row, breakEven(101_000_000), { buyTs: ago(2) }), 'CUT');
  assert.equal(isWaitUnit(4_999_999), false); assert.equal(isWaitUnit(5_000_000), true);
  assert.equal(act(row, breakEven(100_000_000), { buyTs: ago(2) }), 'HOLD_WAIT');
  const c = waitRow(false);
  assert.equal(momVerdict(c.row, c.be, WAIT_COST, c.ts5m, NOW_MS, { buyTs: FRESH_BUY }).action, 'HOLD_FRESH');
  assert.equal(momVerdict(c.row, c.be, WAIT_COST, c.ts5m, NOW_MS, { buyTs: ago(2), askFilling: true }).action, 'HOLD_FILLING');
});

ok('WAIT: cheap and bulk items are waited out too, on a 2h break and on persistence', () => {
  const lat = (low, high) => ({ low, high, lowTime: FRESH, highTime: FRESH });
  const bleed = k => mk5m((ha, i) => { const low = (ha >= 2 ? 99000 : 99000 - (23 - i) * 90) * k; return { low, high: low + 200 * k, vol: 500 }; });
  for (const k of [0.01, 1, 30]) {                 // about 1k, 105k and 3.1m a unit
    const ts5m = bleed(k), row = { ...rowOf(lat(96900 * k, 97200 * k), ts5m), volDay: 50_000 }, be = breakEven(105000 * k);
    assert.equal(row.mom, 'breakdown');
    const at = d => momVerdict(row, be, 21_000_000, ts5m, NOW_MS, { buyTs: ago(d) });
    assert.equal(at(2).verdict, 'HOLD — wait'); assert.ok(at(2).listAt >= be); assert.equal(at(7).phase, 'break-even'); assert.equal(at(14).phase, 'sell-option');
    assert.match(at(2).why, k < 1 ? /not clearly better than waiting/ : /lost to waiting in calm weeks/); assert.match(at(14).why, /about the same per slot-day/);
    assert.notEqual(momVerdict({ ...row, cooling: true }, be, 21_000_000, ts5m, NOW_MS, { buyTs: ago(2) }).phase, 'cooling', 'the cooling step stays 5-100m');
    assert.equal(momVerdict({ ...row, volDay: 9 }, be, 21_000_000, ts5m, NOW_MS, { buyTs: ago(2) }).action, 'CUT');
  }
  const c = cleanUnderwaterRow(), clean = { ...c.row, volDay: 50_000 };
  assert.equal(momVerdict(clean, c.be, 50_000, c.ts5m, NOW_MS, { buyTs: ago(2) }).action, 'HOLD_WAIT');
});

// ============================================================================================
// P4a — lotCtx.path is PLUMBED THROUGH ONLY (no gate reads it). A lotCtx carrying a dominant path
// key must yield a BYTE-IDENTICAL verdict to one that omits it, across every gate the path could
// plausibly reach. This mirrors the V3 INVARIANT: adding the new optional field changes NOTHING
// until P4b/P5 deliberately wire it. If this ever fails, a path read leaked into the verdict early.
// ============================================================================================
ok('P4a INVARIANT: lotCtx.path does NOT alter the Gate-D CUT-CANDIDATE (byte-identical)', () => {
  const { row, ts5m, be } = cleanUnderwaterRow();
  const base    = momVerdict(row, be, 50_000, ts5m, NOW_MS);
  const withPath = momVerdict(row, be, 50_000, ts5m, NOW_MS, { path: 'value-hold' });
  assert.equal(base.verdict, 'CUT-CANDIDATE');
  assert.deepEqual(withPath, base, 'a declared path must NOT change the verdict (plumbing-only)');
});
ok('P4a INVARIANT: lotCtx.path does NOT alter the breakdown CUT, alone or with V3 fields', () => {
  const ts5m = mk5m((ha, i) => {
    if (ha >= 2) return { low: 99000, high: 99200, vol: 500 };
    const low = 99000 - (23 - i) * 90;
    return { low, high: low + 200, vol: 500 };
  });
  const latest = { low: 96900, high: 97200, lowTime: FRESH, highTime: FRESH };
  const row = thin(rowOf(latest, ts5m));
  const be = breakEven(105000), lotValue = 200 * 105000;
  const base    = momVerdict(row, be, lotValue, ts5m, NOW_MS);
  const withPath = momVerdict(row, be, lotValue, ts5m, NOW_MS, { path: 'cut', buyTs: FRESH_BUY, askFilling: true });
  assert.equal(base.action, 'CUT');
  assert.deepEqual(withPath, base, 'path never reaches the Gate-2 breakdown CUT (Gate-2-CUT-exempt preserved)');
});

// ============================================================================================
// S2 POSTURE FIXTURES (overnight vs active) — appended block, independent of the momVerdict tree
// above. Exercises the new pure helpers isOvernightNow / overnightStaleRisk only.
// ============================================================================================
console.log('\nS2 posture acceptance:');

// --- 9. isOvernightNow honors the local overnight window ----------------------------------
ok('isOvernightNow: inside window true, daytime false, boundaries correct', () => {
  const atHour = h => new Date(2026, 0, 15, h, 0, 0).getTime();   // local wall-clock h:00
  assert.equal(isOvernightNow(atHour(23)), true);                 // deep overnight
  assert.equal(isOvernightNow(atHour(2)), true);                  // small hours
  assert.equal(isOvernightNow(atHour(12)), false);               // midday
  assert.equal(isOvernightNow(atHour(OVERNIGHT_START_HOUR)), true);      // 22:00 inclusive
  assert.equal(isOvernightNow(atHour(OVERNIGHT_END_HOUR)), false);       // 06:00 exclusive
  assert.equal(isOvernightNow(atHour(OVERNIGHT_END_HOUR - 1)), true);    // 05:00 still overnight
});

// --- 10. overnightStaleRisk flags a bid the last overnight window printed below ------------
// yesterday's forward-8h overnight span is the [now-24h, now-16h] slice (ha ∈ [16,24)).
function nightSeries(yesterdayOvernightLow) {
  return mk5m((ha) => {
    const low = (ha >= 16 && ha < 24) ? yesterdayOvernightLow : 1000;   // set only the yesterday-overnight window
    return { low, high: low + 20, vol: 500 };
  });
}
ok('overnightStaleRisk: yesterday overnight dipped below the bid → true', () => {
  const ts5m = nightSeries(900);                    // 900 ≤ 1000×(1-0.03)=970 → risk
  assert.equal(overnightStaleRisk(ts5m, 1000, NOW_MS), true);
});
ok('overnightStaleRisk: yesterday overnight held above the bid → false', () => {
  const ts5m = nightSeries(1000);                   // never below the bid overnight
  assert.equal(overnightStaleRisk(ts5m, 1000, NOW_MS), false);
});
ok('overnightStaleRisk: positive-evidence discipline (null bid / short series → false)', () => {
  assert.equal(overnightStaleRisk(nightSeries(900), null, NOW_MS), false);   // no bid to test
  const shortSeries = mk5m(() => ({ low: 900, high: 920, vol: 500 }), 1);    // <24 points
  assert.equal(overnightStaleRisk(shortSeries, 1000, NOW_MS), false);
});

// ============================================================================================
// BE1 BREAK-EVEN FIXTURES — breakEven(buy) = smallest integer sell price s with s - tax(s) ≥ buy,
// piecewise-consistent with money-math.js tax() across its THREE regions (exempt / uncapped / capped).
// A local brute-force reference (independent of the implementation) proves smallest-s correctness
// at every region boundary; explicit expected values pin the named cases.
// ============================================================================================
console.log('\nBE1 break-even acceptance:');
const TAXCAP = 5_000_000;
const taxRef = p => (!p || p < 50) ? 0 : Math.min(Math.floor(p * 0.02), TAXCAP);   // mirror money-math.js tax()
// smallest integer s ≥ 0 with s - taxRef(s) ≥ buy, by linear scan up from max(0,buy) (net ≤ s)
const bruteMin = buy => { for (let s = Math.max(0, buy); ; s++) if (s - taxRef(s) >= buy) return s; };

// --- 11. Three named regions hit their exact expected values ------------------------------
ok('breakEven: three regions (exempt / uncapped / capped) exact values', () => {
  assert.equal(breakEven(40), 40);                          // exempt: sell <50gp is tax-free → s = buy
  assert.equal(breakEven(49), 49);
  assert.equal(breakEven(18_052_000), Math.ceil(18_052_000 / 0.98));  // uncapped: unchanged legacy ceil (no-op)
  assert.equal(breakEven(1_633_000_000), 1_638_000_000);    // capped: 1.633b bow → buy+5m (was 1.666b uncapped — 28m too high)
  assert.equal(breakEven(300_000_000), 305_000_000);        // capped: buy+TAXCAP
});

// --- 12. Every result is VALID (nets ≥ buy) and, in the exempt+capped regions, truly minimal --
ok('breakEven: brute-force smallest-s at every region boundary', () => {
  const inExemptOrCapped = buy => buy < 50 || buy > TAXCAP / 0.02 - TAXCAP;   // 250m−5m = 245m crossover
  const sample = [];
  for (let b = 0; b <= 120; b++) sample.push(b);                              // exempt→uncapped boundary (50)
  for (let b = 244_999_990; b <= 245_000_010; b++) sample.push(b);            // uncapped→capped boundary (245m)
  sample.push(250_000_000, 400_000_000, 1_000_000_000, 5_000_000_000);        // deep capped
  for (const buy of sample) {
    const be = breakEven(buy);
    assert.ok(be - taxRef(be) >= buy, `breakEven(${buy})=${be} must net ≥ buy`);   // always valid (never lists below true BE)
    if (inExemptOrCapped(buy)) assert.equal(be, bruteMin(buy), `breakEven(${buy}) must be the smallest valid s`);
    else assert.ok(be >= bruteMin(buy), `breakEven(${buy}) must not undershoot true min`);  // uncapped ceil: valid, may +1
  }
  // the exact crossover: last uncapped value stays ceil, first capped value flips to buy+TAXCAP
  assert.equal(breakEven(245_000_000), Math.ceil(245_000_000 / 0.98));         // 250,000,000 (uncapped branch)
  assert.equal(breakEven(245_000_001), 250_000_001);                           // capped branch = brute min
  assert.equal(bruteMin(245_000_001), 250_000_001);
});

// --- 13. BOND break-even exception: buy + 10%-guide retrade fee, NO 2% sell tax -----------
ok('breakEven BOND opts: buy + 10%-guide fee, tax-free (never the 2% inverse)', () => {
  // guide 15m → fee 1.5m. Bond BE recovers buy + fee, with no sell tax.
  assert.equal(breakEven(15_000_000, { bond: true, guide: 15_000_000 }), 15_000_000 + 1_500_000);
  // contrast: the SAME buy without bond opts takes the tax-capped inverse (buy+TAXCAP here) — proves
  // the bond branch is a genuine exception, not incidentally equal.
  assert.notEqual(breakEven(15_000_000, { bond: true, guide: 15_000_000 }), breakEven(15_000_000));
  assert.equal(breakEven(15_000_000), Math.ceil(15_000_000 / 0.98));   // default path unchanged
  // no guide → refused (bug 21), never a fee-free break-even.
  assert.equal(breakEven(200, { bond: true, guide: 0 }), null);
  assert.equal(maxBuyForExit(1000, 0, { bond: true, guide: 0 }), null);
});

// --- 15. maxBuyForExit — the EXACT inverse of breakEven (PLAN-WINDOW-CLEAR B3) --------------
// For any (sell, margin), b = maxBuyForExit(sell,margin) must be the LARGEST buy with
// breakEven(buy)+margin ≤ sell: brute-verify validity AND maximality (b+1 overshoots) across all
// three regions + the boundaries, plus the bond path and the no-profitable-buy null.
ok('maxBuyForExit: max buy with breakEven(buy)+margin ≤ sell, brute-verified across regions', () => {
  const cases = [
    [2899, 60], [2899, 0], [100, 0], [52, 0], [51, 0], [50, 0], [49, 0], [10, 0],           // small + sub-50 region
    [18_052_000, 100_000], [18_052_000, 0],                                                  // uncapped mid region
    [250_000_000, 0], [251_000_000, 0], [260_000_000, 5_000_000], [1_638_000_000, 10_000_000], // capped region + knee
  ];
  for (const [sell, margin] of cases) {
    const b = maxBuyForExit(sell, margin);
    assert.ok(b != null && Number.isInteger(b), `maxBuyForExit(${sell},${margin}) → integer buy`);
    assert.ok(breakEven(b) + margin <= sell, `breakEven(${b})+${margin} must be ≤ ${sell}`);
    assert.ok(breakEven(b + 1) + margin > sell, `${b} must be MAXIMAL (b+1 overshoots ${sell})`);
  }
  // exit below the smallest break-even → no profitable buy → null (never a negative/garbage buy).
  assert.equal(maxBuyForExit(100, 150), null, 'sell − margin < 0 → null');
  assert.equal(maxBuyForExit(0, 0), 0, 'sell 0, margin 0 → buy 0 (breakEven(0)=0)');
  // BOND path: breakEven(buy)=buy+bondFee(guide), tax-free → invert through the same opts.
  const bopt = { bond: true, guide: 15_000_000 };   // fee 1.5m
  const bb = maxBuyForExit(20_000_000, 0, bopt);
  assert.ok(breakEven(bb, bopt) <= 20_000_000 && breakEven(bb + 1, bopt) > 20_000_000, 'bond inverse round-trips');
});

// --- 14. computeQuote BOND net: sell − (buy + 10%-guide fee), tax-free, row flags set ------
ok('computeQuote BOND: net reflects the 10%-guide fee + tax exemption; non-bond id unchanged', () => {
  const latest = { low: 15_000_000, high: 15_100_000, lowTime: FRESH, highTime: FRESH };
  const bond = computeQuote({ id: 13190, latest, ts5m: [], ts6h: [], vol24: null, guide: 15_000_000, now: NOW_MS });
  assert.equal(bond.bond, true);
  assert.equal(bond.retradeFee, 1_500_000);
  // quickNet = sell − buy − fee = 15.1m − 15.0m − 1.5m = −1.4m (the fee dwarfs the spread → a loss)
  assert.equal(bond.quickNet, 15_100_000 - 15_000_000 - 1_500_000);
  // same prices, a NON-bond id: the default after-tax path, and no bond flags leak in.
  const norm = computeQuote({ id: 4151, latest, ts5m: [], ts6h: [], vol24: null, guide: 15_000_000, now: NOW_MS });
  assert.equal(norm.bond, false);
  assert.equal(norm.retradeFee, null);
  assert.equal(norm.quickNet, (15_100_000 - taxRef(15_100_000)) - 15_000_000);
  assert.notEqual(bond.quickNet, norm.quickNet);
});

// ============================================================================================
// TD3.1 — computeQuote DERIVATION + display helpers (ordering clamp, mom, falling cap, labels).
// Pins the row-model derivation the app tables + scripts all read, independent of the momVerdict
// tree above. Synthetic 5m/6h series only.
//   BUSINESS REQUIREMENTS pinned here:
//     - The optimistic edges are CLAMPED so optBuy ≤ quickBuy ≤ quickSell ≤ optSell ALWAYS holds —
//       the direct guard on the 2026-07-03 base-mixing incident (opt can never cross quick).
//     - `mom` is derived from the PRE-clamp live-vs-band comparison: instasell below the 2h floor →
//       'breakdown'; instabuy above the 2h top → 'breakup'; in-band → 'clean' (survives even when
//       the display clamp annihilates the opt price).
//     - A falling regime does NOT cap optSell (RL2).
//     - regimeLabel flips at ±5% drift (falling ≤ −5, rising ≥ +5, else flat; unknown when !ok).
//     - momCell renders a strong (double) arrow at/above MOM_STRONG_PCT past the band edge, a single
//       arrow below it; clean → a muted en-dash.
// ============================================================================================
console.log('\nTD3.1 computeQuote derivation + display:');

// a flat band of [lo, hi] over 24×5m windows (ts6h empty → regime unknown, falling=false)
const bandRow = (latest, lo, hi, opts = {}) => rowOf(latest, mk5m(() => ({ low: lo, high: hi, vol: 500 })), opts);

// 6h series whose recent-3d median vs prior-3-to-17d median sets the regime drift (falling/rising).
function mk6h(recentMid, priorMid, days = 18) {
  const pts = [], n = days * 4, tEnd = NOW_SEC - 6 * 3600, recentCut = tEnd - 3 * 86400;
  for (let k = n; k >= 1; k--) {
    const ts = NOW_SEC - k * 6 * 3600, m = ts >= recentCut ? recentMid : priorMid;
    pts.push({ timestamp: ts, avgLowPrice: m - 5, avgHighPrice: m + 5 });
  }
  return pts;
}

// --- TD3.1a. ordering clamp holds — both a normal wide band and a pathological inside-spread band
ok('ordering clamp: optBuy ≤ quickBuy ≤ quickSell ≤ optSell (base-mixing guard)', () => {
  const latest = { low: 1000, high: 1010, lowTime: FRESH, highTime: FRESH };
  const wide = bandRow(latest, 990, 1020);                 // band wider than the live spread
  assert.ok(wide.optBuy <= wide.quickBuy && wide.quickBuy <= wide.quickSell && wide.quickSell <= wide.optSell);
  assert.equal(quoteOrdered(wide), true);
  assert.equal(wide.optBuy, 990); assert.equal(wide.optSell, 1020);
  // pathological: the 2h band sits ENTIRELY inside the live spread — the clamp must stop opt crossing
  const inside = bandRow(latest, 1003, 1007);
  assert.equal(quoteOrdered(inside), true);
  assert.equal(inside.optBuy, 1000, 'optBuy clamped up to quickBuy, never above it');
  assert.equal(inside.optSell, 1010, 'optSell clamped down to quickSell, never below it');
});

// --- TD3.1b. mom derives from the PRE-clamp comparison (breakdown / breakup / clean)
ok('mom: pre-clamp live-vs-band → breakdown / breakup / clean (survives the clamp)', () => {
  // breakdown: instasell 980 below the 2h floor 990 — the opt display is annihilated (optBuy==quickBuy)
  const bd = bandRow({ low: 980, high: 1010, lowTime: FRESH, highTime: FRESH }, 990, 1020);
  assert.equal(bd.mom, 'breakdown');
  assert.equal(bd.optBuy, bd.quickBuy, 'clamp collapses optBuy onto quickBuy, yet mom is still breakdown');
  assert.ok(Math.abs(bd.momPct - (990 - 980) / 990) < 1e-9);
  // breakup: instabuy 1030 above the 2h top 1020
  const bu = bandRow({ low: 1000, high: 1030, lowTime: FRESH, highTime: FRESH }, 990, 1020);
  assert.equal(bu.mom, 'breakup');
  assert.equal(bu.optSell, bu.quickSell, 'clamp collapses optSell onto quickSell, yet mom is still breakup');
  // clean: both live prices inside the band
  const cl = bandRow({ low: 1000, high: 1010, lowTime: FRESH, highTime: FRESH }, 990, 1020);
  assert.equal(cl.mom, 'clean');
  assert.equal(cl.momPct, 0);
});

// --- TD3.1c. the falling label does not move the patient sell (RL2)
ok('a falling regime leaves optSell at the 2h top, the same as a flat one', () => {
  // MUTANT: restore `if(falling && quickSell!=null) optSell=quickSell` — red.
  const latest = { low: 1000, high: 1010, lowTime: FRESH, highTime: FRESH };
  const flat = bandRow(latest, 990, 1050);                                  // ts6h empty → not falling
  assert.equal(flat.falling, false);
  assert.equal(flat.optSell, 1050, 'without a falling regime, optSell reaches the 2h top');
  const falling = bandRow(latest, 990, 1050, { ts6h: mk6h(900, 1000) });    // recent 900 vs prior 1000 = −10%
  assert.equal(falling.regimeLabel, 'falling');
  assert.equal(falling.falling, true);
  assert.equal(falling.optSell, flat.optSell, 'the label is a description, not a price');
});

// --- TD3.1d. regimeLabel flips at ±5%
ok('regimeLabel: falling ≤ −5%, rising ≥ +5%, else flat; unknown when !ok', () => {
  assert.deepEqual(regimeLabel({ ok: true, driftPct: -5 }), { label: 'falling', falling: true, rising: false });
  assert.equal(regimeLabel({ ok: true, driftPct: -4.99 }).label, 'flat');
  assert.equal(regimeLabel({ ok: true, driftPct: 0 }).label, 'flat');
  assert.equal(regimeLabel({ ok: true, driftPct: 4.99 }).label, 'flat');
  assert.deepEqual(regimeLabel({ ok: true, driftPct: 5 }), { label: 'rising', falling: false, rising: true });
  assert.equal(regimeLabel({ ok: false }).label, 'unknown');
  assert.equal(regimeLabel(null).label, 'unknown');
});

// --- TD3.1d-R2. the classification-based regime read (PLAN-SIGNAL-RECENCY R2) — the Letvek anchor.
// build a 6h series from per-day MID levels (oldest→newest), one point/day (low=m−8/hi=m+8), newest 1 day
// ago so windowStats keeps it (today auto-excluded). This is what regimeDrift now buckets + classifies.
function mk6hFromDailyMids(mids) {
  return mids.map((m, i) => ({ timestamp: NOW_SEC - (mids.length - i) * 86400, avgLowPrice: m - 8, avgHighPrice: m + 8 }));
}
ok('R2 regime: a RECOVERING item (recent slope up, median still down) is rising, NOT falling (the Letvek anchor)', () => {
  // dropped hard from ~2800 then recovering the last 5 days — the recent floor+ceiling slope is UP even
  // though the recent-3 daily-mid median (1650) still sits well below the prior median (2400).
  const r = regimeDrift(mk6hFromDailyMids([2800, 2700, 2600, 2400, 1300, 1250, 1350, 1500, 1650, 1800]));
  assert.equal(r.ok, true);
  assert.equal(r.classification, 'healthy-trend', 'floor AND ceiling rising over the recent window');
  assert.ok(r.driftPct < 0, 'the lagging median-delta is STILL negative — the exact stale signal the old code read');
  const rl = regimeLabel(r);
  assert.equal(rl.falling, false, 'the recovering item is NOT excluded as falling (old regimeDrift mislabelled it Falling)');
  assert.equal(rl.rising, true, 'classification healthy-trend → rising');
});
ok('R2 regime: same recent level, different trajectory — a decelerating faller vs a turned-corner recovery split', () => {
  // both end near ~1500-1800, but one is a steady decline (cooling) and one turned up (healthy-trend).
  const cooling = regimeDrift(mk6hFromDailyMids([2400, 2300, 2200, 2100, 2000, 1900, 1800, 1700, 1600, 1500]));
  const recovering = regimeDrift(mk6hFromDailyMids([2800, 2700, 2600, 2400, 1300, 1250, 1350, 1500, 1650, 1800]));
  assert.equal(regimeLabel(cooling).falling, true, 'a steady decline → cooling → falling');
  assert.equal(regimeLabel(recovering).falling, false, 'a recovery off the floor → healthy-trend → NOT falling');
});
ok('R2 regime: the new fields are present + the min-days gate degrades to unknown', () => {
  const r = regimeDrift(mk6hFromDailyMids([1000, 1010, 1020, 1030, 1040, 1050, 1060]));
  assert.equal(typeof r.classification, 'string', 'classification is set on an ok read');
  assert.ok(['rising', 'flat', 'falling'].includes(r.floorDir) && ['rising', 'flat', 'falling'].includes(r.ceilingDir), 'floorDir/ceilingDir surface the per-track direction');
  assert.equal(regimeDrift(mk6hFromDailyMids([1000, 1010, 1020, 1030])).ok, false, '< REGIME_MIN_DAYS daily buckets ⇒ unknown (degrade, never a fake read)');
});

// --- TD3.1d-R2b. regimeCellText — the display (compact = label·classification; full adds range-position)
ok('R2 regimeCellText: compact is label·classification; full adds unsigned range-position; no signed contradiction', () => {
  const recovering = { regime: { ok: true, classification: 'healthy-trend', driftPct: -32 }, regimeLabel: 'rising' };
  assert.equal(regimeCellText(recovering), 'Rising · healthy-trend', 'compact: label + trajectory shape, NO signed %');
  assert.equal(regimeCellText(recovering, { full: true }), 'Rising · healthy-trend · 32% below 2wk', 'full: driftPct reframed as unsigned below-median (a discount), not "Rising -32%"');
  const frothy = { regime: { ok: true, classification: 'healthy-trend', driftPct: 18 }, regimeLabel: 'rising' };
  assert.equal(regimeCellText(frothy, { full: true }), 'Rising · healthy-trend · 18% above 2wk', 'above-median reads overextended');
  assert.equal(regimeCellText({ regime: { ok: false } }), '—', 'unknown regime ⇒ em-dash');
  assert.equal(regimeCellText({ regime: { ok: true, classification: 'cooling', driftPct: 0 }, regimeLabel: 'falling' }, { full: true }), 'Falling · cooling', 'a ~0% drift adds no range-position clause');
});

// --- TD3.1e. momCell strength arrows at MOM_STRONG_PCT
ok('momCell: strong (double) arrow at/above MOM_STRONG_PCT, single arrow below, muted when clean', () => {
  assert.deepEqual(momCell('breakdown', MOM_STRONG_PCT), { sym: '↓↓', cls: 'loss' });
  assert.deepEqual(momCell('breakdown', MOM_STRONG_PCT - 0.0001), { sym: '↓', cls: 'amber' });
  assert.deepEqual(momCell('breakdown', 0), { sym: '↓', cls: 'amber' });
  assert.deepEqual(momCell('breakup', MOM_STRONG_PCT), { sym: '↑↑', cls: 'gain' });
  assert.deepEqual(momCell('breakup', MOM_STRONG_PCT - 0.0001), { sym: '↑', cls: 'amber' });
  assert.deepEqual(momCell('clean', 0), { sym: '–', cls: 'mommuted' });
});

// ============================================================================================
// PHASE CLASSIFIER — trajectory SHAPE over the ~21d 6h series (spike → decay → basing). phase() is
// OBSERVATIONAL enrichment off the SAME ts6h computeQuote already fetches (zero new network); it is
// COMPLEMENTARY to regimeDrift/regimeLabel (which stays the flat/rising/falling gate driver — and is
// regression-guarded here to prove phase() did not disturb it). Thresholds are unvalidated placeholders.
//   BUSINESS REQUIREMENTS pinned here:
//     - a flat stable series → 'base' (no recent spike; the flat "peak" is oldest ⇒ not recent).
//     - a series elevated well above its early base with a recent peak → 'spike'.
//     - a series that peaked recently and whose recent daily-lows are STILL stepping down → 'decay'.
//     - a series that peaked, fell back near the early base, and whose last ~4 days' lows have
//       FLATTENED → 'basing' (the decayed-and-holding DWH anchor case the basing-rescue keys off).
//     - too-few-points → 'unknown'.
//     - regimeDrift/regimeLabel still label an existing-style fixture correctly (no accidental change).
// ============================================================================================
console.log('\nphase() classifier acceptance:');

// 21 days of oldest-first 6h points ending ~6h before NOW_SEC; fn(daysAgo)->{low,high}. daysAgo is a
// clean multiple of 0.25 (6h), so the fixtures can place a sharp single-point peak deterministically.
function mk6hDays(fn) {
  const pts = [];
  for (let k = 84; k >= 1; k--) {
    const ts = NOW_SEC - k * 6 * 3600, daysAgo = k * 0.25;
    const { low, high } = fn(daysAgo);
    pts.push({ timestamp: ts, avgLowPrice: low, avgHighPrice: high });
  }
  return pts;
}

ok('flat stable series → base', () => {
  const p = phase(mk6hDays(() => ({ low: 995, high: 1005 })));   // mid 1000 throughout
  assert.equal(p.phase, 'base');
});

ok('elevated above base with a recent peak → spike', () => {
  const p = phase(mk6hDays(d => { const mid = d <= 2 ? 1400 : 1000; return { low: mid - 10, high: mid + 10 }; }));
  assert.equal(p.phase, 'spike');
  assert.ok(p.curMid >= p.baseMid * 1.08, 'current level is elevated above the base');
});

ok('peaked recently, lows still stepping down → decay', () => {
  const p = phase(mk6hDays(d => {
    if (d === 5) return { low: 1490, high: 1510 };      // sharp recent peak (mid 1500)
    if (d > 5) return { low: 995, high: 1005 };          // pre-spike base (mid 1000)
    const low = 1000 + Math.round(d * 25);               // last <5d: lows stepping DOWN as time advances
    return { low, high: low + 40 };
  }));
  assert.equal(p.phase, 'decay');
  assert.ok(p.lowSlope < -0.02, 'recent daily-lows are still falling');
});

ok('peaked, fell back to base, recent lows flattened → basing (DWH anchor)', () => {
  const p = phase(mk6hDays(d => {
    if (d === 5) return { low: 1490, high: 1510 };      // sharp recent peak (mid 1500)
    if (d > 5) return { low: 995, high: 1005 };          // pre-spike base (mid 1000)
    return { low: 1000, high: 1040 };                    // decayed & FLAT (mid 1020, lows pinned at 1000)
  }));
  assert.equal(p.phase, 'basing');
  assert.ok(Math.abs(p.lowSlope) <= 0.02, 'recent daily-lows have flattened');
  assert.ok(p.curMid < p.baseMid * 1.08, 'no longer elevated — back near the base');
});

ok('too-few-points → unknown', () => {
  assert.equal(phase([{ timestamp: NOW_SEC, avgLowPrice: 1000, avgHighPrice: 1010 }]).phase, 'unknown');
  assert.equal(phase([]).phase, 'unknown');
  assert.equal(phase(null).phase, 'unknown');
});

// regression guard: phase()'s addition must not have disturbed regimeDrift/regimeLabel.
ok('regimeDrift/regimeLabel unchanged (falling fixture still labels falling)', () => {
  const falling6h = mk6h(900, 1000);                     // recent-3d 900 vs prior ~2wk 1000 = −10%
  const rl = regimeLabel(regimeDrift(falling6h));
  assert.equal(rl.label, 'falling');
  assert.equal(rl.falling, true);
  assert.equal(regimeLabel(regimeDrift(mk6h(1100, 1000))).label, 'rising');   // +10%
  assert.equal(regimeLabel(regimeDrift(mk6h(1000, 1000))).label, 'flat');     // 0%
});

// ============================================================================================
// PRESSURE — realized 24h buy/sell volume-imbalance ratio (row.pressure) + the ONE display
// formatter (pressureText). Display-only enrichment off the vol24 fetch computeQuote already
// receives (zero new network); NOT a gate/verdict/rating input — pinned here by re-asserting a
// verdict fixture is untouched. Shortcomings documented at the derivation (flow proxy, not an
// order book; trailing window lags intraday; flip-heavy items trend to 1.0×).
// ============================================================================================
console.log('\npressure (24h flow imbalance) acceptance:');

ok('two-sided vol24 → ratio hpv/lpv on the row; volDay still the limiting side', () => {
  const ts5m = mk5m(() => ({ low: 990, high: 1010, vol: 500 }));
  const latest = { low: 990, high: 1010, lowTime: FRESH, highTime: FRESH };
  const row = rowOf(latest, ts5m, { vol24: { highPriceVolume: 3200, lowPriceVolume: 2300 } });
  assert.equal(row.pressure.hpv, 3200);
  assert.equal(row.pressure.lpv, 2300);
  assert.ok(Math.abs(row.pressure.ratio - 3200 / 2300) < 1e-12);
  assert.equal(row.volDay, 2300);                       // limiting side unchanged
});

ok('one-sided or missing vol24 → ratio null (no meaningful imbalance)', () => {
  const ts5m = mk5m(() => ({ low: 990, high: 1010, vol: 500 }));
  const latest = { low: 990, high: 1010, lowTime: FRESH, highTime: FRESH };
  assert.equal(rowOf(latest, ts5m, { vol24: { highPriceVolume: 3200, lowPriceVolume: 0 } }).pressure.ratio, null);
  assert.equal(rowOf(latest, ts5m).pressure.ratio, null);   // vol24:null
});

ok('pressureText — dominant side + magnitude, full and compact forms, null passthrough', () => {
  assert.equal(pressureText({ hpv: 3200, lpv: 2300, ratio: 3200 / 2300 }, { compact: true }), 'buy 1.4×');
  assert.equal(pressureText({ hpv: 3200, lpv: 2300, ratio: 3200 / 2300 }), 'buy 1.4× (hpv 3.2k / lpv 2.3k)');
  // sell-dominant: ratio < 1 reads as the INVERSE on the sell side
  assert.equal(pressureText({ hpv: 1000, lpv: 1300, ratio: 1000 / 1300 }, { compact: true }), 'sell 1.3×');
  assert.equal(pressureText({ hpv: 1000, lpv: 0, ratio: null }), null);
  assert.equal(pressureText(null), null);
});

ok('pressure is display-only — a verdict fixture with vol24 attached is unchanged', () => {
  // the bludgeon-style breakdown CUT must be byte-identical with/without a pressure-bearing vol24
  const ts5m = mk5m(ha => ha < 0.5 ? { low: 900, high: 920, vol: 500 } : { low: 990, high: 1010, vol: 500 });
  const latest = { low: 900, high: 920, lowTime: FRESH, highTime: FRESH };
  const be = breakEven(1000);
  const a = momVerdict(rowOf(latest, ts5m), be, 5000, ts5m, NOW_MS);
  const b = momVerdict(rowOf(latest, ts5m, { vol24: { highPriceVolume: 9000, lowPriceVolume: 100 } }), be, 5000, ts5m, NOW_MS);
  assert.deepEqual(a, b);
});

// --- Bar E Scope B: robust Optimistic edge vs raw momentum tell (the split) ---------------
ok('Bar E Scope B — a high-side flier trims optSell but leaves rawBandHi/momentum on the raw max', () => {
  // dense high side clustered at 60k with ONE 100k flier in the last-24 band; live instabuy in-band.
  const ts5m = mk5m((ha, idx) => ({ low: 58_000, high: idx === 3 ? 100_000 : 60_000, vol: 500 }));
  const latest = { low: 59_000, high: 61_000, lowTime: FRESH, highTime: FRESH };
  const row = rowOf(latest, ts5m);
  assert.equal(row.rawBandHi, 100_000, 'the TRUE band max is preserved (momentum + audit)');
  assert.ok(row.band.hi < 100_000, `the robust Optimistic edge trims the flier (got ${row.band.hi})`);
  assert.ok(row.optSell < 100_000, 'optSell is no longer inflated by the lone flier');
  assert.equal(row.optSell, 61_000, 'optSell clamps to the live instabuy (robust bandHi is below it)');
  // the momentum tell keys off the RAW max, unchanged by the robust clamp: a fresh 2h high (quickSell
  // above the raw flier) still fires 'breakup'; the in-band quote above is 'clean'.
  assert.equal(row.mom, 'clean');
  const breakup = rowOf({ low: 59_000, high: 120_000, lowTime: FRESH, highTime: FRESH }, ts5m);
  assert.equal(breakup.mom, 'breakup', 'momentum fires off the raw band max (120k > raw 100k), not the robust p90');
});

// --- COD-1: the quote-basis ordering invariant (prose → test) -----------------------------
// CLAUDE.md asserts it in prose: on a CONSISTENT basis (live /latest + the 2h 5m-band from the SAME
// fetch) the four prices nest — optBuy ≤ quickBuy ≤ quickSell ≤ optSell — and a break is a
// base-mixing BUG (fix the script). computeQuote never mixes bases, so quoteOrdered(row) MUST hold
// for every reliable two-sided reading. This pins that guarantee across a spread of realistic
// consistent-basis shapes so a future edit that reintroduces mixing (e.g. sourcing opt from a
// different series than quick) fails loudly here. Each case: an in-basis latest (low ≤ high) + a 5m
// band, asserting row.ordered AND each pairwise inequality.
ok('COD-1 — quoteOrdered holds across consistent-basis fixtures (optBuy ≤ quickBuy ≤ quickSell ≤ optSell)', () => {
  const cases = [
    // [name, latest.low, latest.high, bandLow, bandHigh]
    ['normal ranging (live inside a wider band)',      990,      1010,      985,      1015],
    ['tight band, live == edges',                      1000,     1010,      1000,     1010],
    ['wide band, live near the middle',                4800,     5200,      4600,     5400],
    ['big-ticket, live inside band',                   3_300_000, 3_360_000, 3_280_000, 3_380_000],
    ['breakup — live instabuy ABOVE the 2h top',       59_000,   72_000,    58_000,   60_000],   // optSell=max(quickSell,bandHi)=quickSell
    ['breakdown — live instasell BELOW the 2h floor',  47_000,   61_000,    58_000,   62_000],   // optBuy=min(quickBuy,bandLo)=quickBuy
    ['low-priced dense item',                          140,      152,       138,      155],
  ];
  for (const [name, lo, hi, bl, bh] of cases) {
    // A dense band bracketed by [bl, bh] with the live quote [lo, hi] on the SAME basis. Alternate the
    // 5m prints between the band edges so both sides are dense (robustBand ⇒ real p10/p90 ~ edges).
    const ts5m = mk5m((ha, idx) => ({ low: idx % 2 ? bl : Math.round((bl + bh) / 2),
                                      high: idx % 2 ? bh : Math.round((bl + bh) / 2), vol: 500 }));
    const row = rowOf({ low: lo, high: hi, lowTime: FRESH, highTime: FRESH }, ts5m);
    assert.equal(row.reliable, true, `${name}: reading is a reliable two-sided quote`);
    assert.equal(row.ordered, true, `${name}: row.ordered (quoteOrdered) must hold on a consistent basis`);
    assert.ok(row.optBuy <= row.quickBuy, `${name}: optBuy ≤ quickBuy`);
    assert.ok(row.quickBuy <= row.quickSell, `${name}: quickBuy ≤ quickSell`);
    assert.ok(row.quickSell <= row.optSell, `${name}: quickSell ≤ optSell`);
  }
});

// --- Bar E ask-headroom signal (PLAN Bar-E-signal) — inform-only, never changes a quoted number ------
// Pins the CORRECTED mechanism from the plan: Class 1 (the robust p90 shaved a TRADED in-band top) fires
// a trusted signal WITHOUT moving optSell; the thin-flier path is provably still protected (untrusted);
// a sparse side is structurally silent; and a BREAKUP (the actual incident) has NO Class-1 gap — its
// upside is the existing Momentum 'breakup' tell, not a new number.
ok('Bar E ask-headroom — Class 1: robust p90 shaved a TRADED top ⇒ trusted headroom, optSell UNCHANGED', () => {
  // dense high side: 23 prints at 390 + one TRADED 397 (vol 500) → robust p90 ≈ 390, raw max 397.
  const ts5m = mk5m((ha, idx) => ({ low: 380, high: idx === 3 ? 397 : 390, vol: 500 }));
  const row = rowOf({ low: 382, high: 391, lowTime: FRESH, highTime: FRESH }, ts5m);
  assert.equal(row.rawBandHi, 397, 'the true band max is preserved');
  assert.ok(row.band.hi < 397, `robust bandHi trims the top (got ${row.band.hi})`);
  assert.equal(row.optSell, 391, 'optSell is the robust/clamped number — the signal does NOT move it');
  assert.equal(row.mom, 'clean', 'not a breakup — live print sits inside the raw band (the gap Momentum cannot show)');
  assert.ok(row.askHeadroom && row.askHeadroom.trusted === true, 'Class-1 headroom fires trusted');
  assert.equal(row.askHeadroom.gap, 397 - row.optSell, 'gap = raw top − quoted ask');
  assert.equal(row.askHeadroom.rawTop, 397);
  assert.ok(askHeadroomText(row) && /raw top 397/.test(askHeadroomText(row)), 'the note surfaces the raw top');
});
ok('Bar E ask-headroom — untrusted: a tiny raw-top bucket is logged but NOT surfaced (flier still protected)', () => {
  // same shape but the 397 bucket traded only 10 u (< RAWTOP_TRUST_BUCKET_VOL) and no volDay fallback.
  const ts5m = mk5m((ha, idx) => ({ low: 380, high: idx === 3 ? 397 : 390, vol: idx === 3 ? 10 : 500 }));
  const row = rowOf({ low: 382, high: 391, lowTime: FRESH, highTime: FRESH }, ts5m);
  assert.ok(row.askHeadroom, 'the gap is still computed (logged for the F1 audit)');
  assert.equal(row.askHeadroom.trusted, false, 'a thin-flier top is NOT trusted');
  assert.equal(askHeadroomText(row), null, 'an untrusted gap is never surfaced as a recommendation');
  assert.equal(row.optSell, 391, 'optSell unchanged regardless');
});
ok('Bar E ask-headroom — sparse high side is structurally silent (robust == raw ⇒ no Class-1 gap)', () => {
  // fewer than BAND_EDGE_MIN_SAMPLE high prints ⇒ robustBand keeps the raw extremum ⇒ bandHi == rawBandHi.
  const ts5m = mk5m((ha, idx) => ({ low: 380, high: idx < 5 ? (idx === 0 ? 397 : 390) : 0, vol: 500 }));
  const row = rowOf({ low: 382, high: 391, lowTime: FRESH, highTime: FRESH }, ts5m);
  assert.equal(row.band.hi, row.rawBandHi, 'sparse ⇒ robust edge equals the raw max');
  assert.equal(row.askHeadroom, null, 'no shave gap on a sparse side (the thin big-ticket class)');
});
ok('Bar E ask-headroom — breakup (the incident): Class-1 gap is null; the Momentum tell carries the upside', () => {
  // dense band raw max 397, but the live instabuy broke ABOVE it (420) → optSell == quickSell, mom breakup.
  const ts5m = mk5m((ha, idx) => ({ low: 380, high: idx === 3 ? 397 : 390, vol: 500 }));
  const row = rowOf({ low: 382, high: 420, lowTime: FRESH, highTime: FRESH }, ts5m);
  assert.equal(row.mom, 'breakup', 'live instabuy above the raw band max fires breakup (the existing tell)');
  assert.equal(row.optSell, row.quickSell, 'optSell == quickSell (live print is the top; no in-band evidence above)');
  assert.equal(row.askHeadroom, null, 'no Class-1 number in a breakup — ladder guidance rides the momentum verdict');
});

// --- PLAN-SALE-LOG-TAX: grossFromNet — the exact sell-side net inverse -----------------------
console.log('\ngrossFromNet (PLAN-SALE-LOG-TAX) acceptance:');
ok('round-trip g → g−tax(g) → smallest preimage, across all tax regions incl. the 5m-cap boundary', () => {
  // tax's per-item floor makes ~every-50th pair of consecutive g share one net, so the exact
  // invariant is NET preservation with the preimage in {g−1, g} — never an exact g everywhere.
  const gs = [49, 50, 51, 137, 5_000, 343_567, 9_999_999, 22_944_000, 37_099_995,
    244_999_999, 249_999_998, 249_999_999, 250_000_000, 250_000_001,
    407_999_999, 408_000_000, 408_000_001];
  for (const g of gs) {
    const net = g - tax(g);
    const g2 = grossFromNet(net);
    assert.equal(g2 - tax(g2), net, `net not preserved for g=${g} (got ${g2})`);
    assert.ok(g2 <= g && g - g2 <= 1, `not the smallest preimage for g=${g} (got ${g2})`);
  }
});
ok('hand-checked inverses: real §4 rows, the exact-2% collision, sub-50 exemption, cap saturation', () => {
  assert.equal(grossFromNet(36_357_996), 37_099_995);          // Armadyl crossbow (tax 741,999) — exact
  assert.equal(grossFromNet(403_000_000), 408_000_000);        // cap region: g − 5m is injective → exact
  assert.equal(grossFromNet(48), 48);                          // sub-50gp sells are tax-exempt
  // The collision class: an ask at an exact-2% point (g a multiple of 50) shares its net with g−1,
  // and the smallest-preimage convention picks g−1 — a ≤1gp/item DISPLAY understatement (realised
  // never goes through this inverse). The real 9244 row sold at 350 (tax 7/ea) but recovers as 349:
  assert.equal(grossFromNet(343), 349);                        // 349 − floor(6.98) = 343 too
  assert.equal(grossFromNet(22_485_120), 22_943_999);          // Magus ring: true ask 22,944,000 (exact 2%)
});
ok('fractional net (multi-price cumulative partial) inverts the rounded value — display-only ≤1gp', () => {
  assert.equal(grossFromNet(343.4), grossFromNet(343));
  assert.equal(grossFromNet(342.6), grossFromNet(343));
  assert.equal(grossFromNet(NaN), null);
});

// ── ARCHITECTURE E8: tax / break-even math has ONE home ──────────────────────────────────────────
// Structural, source-level: no non-test file under js/ or pipeline/ other than the two homes may DEFINE
// a tax function, or carry the plain "/ 0.98" inverse in code (wrong in breakEven's two flat regions).
// Limit: it sees a definition by NAME and that one literal; a formula spelled another way is invisible.
{
  const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const HOMES = new Set(['js/money-math.js', 'js/quotecore.js']);
  const NAMES = ['tax', 'netMargin', 'netMarginQty', 'breakEven', 'maxBuyForExit', 'grossFromNet'];
  const DEF = new RegExp('(?:function\\s+|(?:const|let|var)\\s+)(' + NAMES.join('|') + ')\\b\\s*[=(]');
  const PLAIN_INVERSE = /\/\s*0\.98\b/;
  const walk = (dir, out = []) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name === 'node_modules' || e.name.startsWith('.') || e.name === 'test') continue;
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p, out);
      else if (/\.(js|mjs)$/.test(e.name) && !/\.test\.mjs$/.test(e.name)) out.push(p);
    }
    return out;
  };
  // Comments are dropped so a comment that EXPLAINS the rule is not read as breaking it.
  const code = src => src.replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, '')).split('\n').map(l => l.replace(/\/\/.*$/, ''));
  const rel = p => path.relative(ROOT, p).split(path.sep).join('/');
  const files = [...walk(path.join(ROOT, 'js')), ...walk(path.join(ROOT, 'pipeline'))];

  ok('E8: the scan reads a non-empty file set and can see every guarded name defined in a home', () => {
    assert.ok(files.length > 0, 'no source files found');
    const seen = new Set();
    for (const f of files) if (HOMES.has(rel(f))) for (const l of code(fs.readFileSync(f, 'utf8'))) { const m = DEF.exec(l); if (m) seen.add(m[1]); }
    assert.deepEqual([...seen].sort(), [...NAMES].sort());
  });
  ok('E8: no tax function is defined, and no plain /0.98 inverse appears, outside the two homes', () => {
    const bad = [];
    for (const f of files) {
      if (HOMES.has(rel(f))) continue;
      code(fs.readFileSync(f, 'utf8')).forEach((l, i) => {
        const m = DEF.exec(l);
        if (m) bad.push(rel(f) + ':' + (i + 1) + ' defines ' + m[1]);
        if (PLAIN_INVERSE.test(l)) bad.push(rel(f) + ':' + (i + 1) + ' plain /0.98 inverse');
      });
    }
    assert.deepEqual(bad, [], 'import from js/money-math.js / js/quotecore.js instead');
  });
  // SEP9a: a big-ticket test goes through isBigTicketUnit / isBigTicketLot, so unit and lot never blur.
  const BARE_BIG = /(?:[<>]=?\s*BIG_TICKET_GP\b|\bBIG_TICKET_GP\s*[<>]=?)/;
  ok('no bare BIG_TICKET_GP comparison outside js/quotecore.js', () => {
    const bad = [];
    for (const f of files) {
      if (rel(f) === 'js/quotecore.js') continue;
      code(fs.readFileSync(f, 'utf8')).forEach((l, i) => { if (BARE_BIG.test(l)) bad.push(rel(f) + ':' + (i + 1)); });
    }
    assert.deepEqual(bad, [], 'use isBigTicketUnit(price) or isBigTicketLot(value)');
    assert.ok(BARE_BIG.test('if (x >= BIG_TICKET_GP) {') && BARE_BIG.test('BIG_TICKET_GP <= x') && !BARE_BIG.test('valueFloor = BIG_TICKET_GP'));
    assert.equal(isBigTicketUnit(BIG_TICKET_GP), true);
    assert.equal(isBigTicketLot(BIG_TICKET_GP - 1), false);
    assert.equal(isBigTicketUnit(null), false);
    assert.equal(isBigTicketLot(undefined), false);
  });
  ok('E8: the patterns catch a planted violation and ignore a call or a comment', () => {
    assert.ok(DEF.test('const breakEven = b => Math.ceil(b / 0.98);'));
    assert.ok(DEF.test('export function tax(p) {'));
    assert.ok(PLAIN_INVERSE.test('const be = Math.ceil(buy/0.98);'));
    assert.ok(!DEF.test('const taxAmt = tax(p);'));
    assert.equal(code('x; // ceil(buy/0.98)\n/* a / 0.98 */ y').some(l => PLAIN_INVERSE.test(l)), false);
  });
}

console.log(`\nAll ${pass} acceptance checks passed.`);
