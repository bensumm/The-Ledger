#!/usr/bin/env node
/**
 * derive-cash-tiers.test.mjs — acceptance fixtures for the DERIVED idle-cash model (lib/derive-cash-tiers.mjs,
 * PLAN-CASH-TRACKING). Cash is conserved; deriveCash reconstructs it from the fills-log flow + a
 * live-offers escrow + an anchor, so Ben never re-states a number the log already implies.
 *
 * Pins: the realized-flow math (sell net after tax − buy spent, gated to AFTER the anchor), the
 * escrow-from-LIVE-offers rule (a stale phantom open bid in fills.json must NOT count), the
 * partial-fill no-double-count guard, banked/withdraw carrying no cash, the INJECTION DETECTOR
 * (reserved bids > tracked balance → inferred capital add, availableCash floored at 0), and the
 * THREE-TIER capital model (availableCash ≤ deployablePool ≤ liquidCapital): the deep-vs-committed
 * bid classifier, deep escrow landing in deployablePool, and the CONSERVATIVE default (a missing
 * marketRef classifies a bid COMMITTED so deployablePool never over-counts deployable capital).
 *
 * Synthetic events/offers; the LS4 live-anchor loader checks use temp dirs only, no live ledger (rule 4).
 * Run: `node pipeline/test/derive-cash-tiers.test.mjs`  (exits non-zero on any failure).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { deriveCash, restingBuyEscrow, classifyBid, DEEP_BID_PCT, liveAnchor, chooseAnchor, loadDerivedCash, LIVE_DROP_TOLERANCE_GP, STATED_HOLD_HOURS } from '../lib/capital/derive-cash-tiers.mjs';
import { readCash } from '../lib/capital/cash-anchor.mjs';
import { EXPORT_DIR } from '../lib/live/runelite-state.mjs';
import { GE_TAX } from '../lib/reconstruct/reconstruct.mjs';

let pass = 0;
const ok = (name, fn) => { fn(); pass++; console.log('  ✓ ' + name); };

const T0 = 1_700_000_000;                 // an arbitrary epoch-second base
const ANCHOR_TS = T0;                      // anchor stated at T0
const anchor = { cashGp: 100_000_000, statedAt: new Date(ANCHOR_TS * 1000).toISOString() };
// a completed offer collapses from a single terminal event; ts is epoch SECONDS
const ev = (ts, slot, type, state, price, qty, filled, spent) =>
  ({ ts, slot, itemId: 1000 + slot, type, state, price, qty, filled, spent });
const buyOffer = (price, qty, filled) => ({ side: 'buy', price, qty, filled });

console.log('cashderive — derived idle-cash model:');

/* --- 1. normal derive: anchor + sell(net, after tax) − buy(spent), only AFTER the anchor ------------- */
ok('realized flow nets sells after tax and subtracts buys', () => {
  const each = 1_000_000;
  const sellSpent = each * 100;                                  // gross proceeds
  const sellNet = sellSpent - GE_TAX(each) * 100;                // after 2% tax
  const events = [
    ev(T0 + 60, 0, 'sell', 'complete', each, 100, 100, sellSpent),
    ev(T0 + 90, 1, 'buy', 'complete', 500_000, 20, 20, 10_000_000),
  ];
  const r = deriveCash(events, anchor, []);
  assert.equal(r.known, true);
  assert.equal(r.sellIn, sellNet);
  assert.equal(r.buyOut, 10_000_000);
  assert.equal(r.netFlow, sellNet - 10_000_000);
  assert.equal(r.liquidCapital, 100_000_000 + sellNet - 10_000_000);
  assert.equal(r.availableCash, r.liquidCapital);               // nothing resting → equal
  assert.equal(r.inferredInjection, 0);
});

/* --- 1b. SLT (PLAN-SALE-LOG-TAX): a net-flagged sell's spent IS the proceeds — no second tax ---------- */
ok('a worthNet sell (json-era log) adds its spent as-is to sellIn (no double tax)', () => {
  const each = 1_000_000, netEach = each - GE_TAX(each);         // 980,000
  const events = [{ ...ev(T0 + 60, 0, 'sell', 'complete', each, 10, 10, netEach * 10), worthNet: true }];
  const r = deriveCash(events, anchor, []);
  assert.equal(r.sellIn, netEach * 10, 'spent is already net — subtracting tax again understates cash');
  assert.equal(r.liquidCapital, 100_000_000 + netEach * 10);
});

/* --- 2. flow BEFORE the anchor is excluded ----------------------------------------------------------- */
ok('a fill settled before the anchor does not move the balance', () => {
  const events = [ev(T0 - 300, 0, 'sell', 'complete', 1_000_000, 10, 10, 10_000_000)];
  const r = deriveCash(events, anchor, []);
  assert.equal(r.netFlow, 0);
  assert.equal(r.liquidCapital, 100_000_000);
});

/* --- 3. escrow comes from LIVE offers, never from a stale phantom open bid in fills.json -------------- */
ok('a phantom open bid in the fill log does NOT count as escrow (live offers are authoritative)', () => {
  // an old placement whose cancel/expire terminal was never logged → collapseOffers sees it open, filled 0
  const events = [ev(T0 + 60, 3, 'buy', 'placed', 5_000_000, 1, 0, 0)];
  const r = deriveCash(events, anchor, []);                     // live book: nothing resting
  assert.equal(r.reserved, 0);
  assert.equal(r.restingN, 0);
  assert.equal(r.availableCash, 100_000_000);
});

/* --- 4. partial-fill no-double-count: filled leg = spend, unfilled leg = escrow, never both ---------- */
ok('a partially-filled resting buy books its filled spend once and reserves only the remainder', () => {
  const events = [ev(T0 + 60, 2, 'buy', 'partial', 1_000_000, 100, 40, 40_000_000)]; // 40/100 filled
  const live = [buyOffer(1_000_000, 100, 40)];                  // same offer, 60 remaining
  const r = deriveCash(events, anchor, live);
  assert.equal(r.buyOut, 40_000_000);                           // filled leg only
  assert.equal(r.reserved, 60_000_000);                         // unfilled remainder only
  assert.equal(r.liquidCapital, 100_000_000 - 40_000_000);      // cancel returns the reserve
  assert.equal(r.availableCash, r.liquidCapital - 60_000_000);  // coin stack excludes the reserve
});

/* --- 5. banked (pre-owned) and withdraw (personal use) carry NO cash flow ----------------------------- */
ok('banked and withdraw are not cash movements', () => {
  const events = [
    ev(T0 + 60, 0, 'banked', 'complete', 1_000_000, 50, 50, 50_000_000),
    ev(T0 + 90, 1, 'withdraw', 'complete', 1_000_000, 10, 10, 10_000_000),
  ];
  const r = deriveCash(events, anchor, []);
  assert.equal(r.buyN, 0);
  assert.equal(r.sellN, 0);
  assert.equal(r.netFlow, 0);
  assert.equal(r.liquidCapital, 100_000_000);
});

/* --- 6. INJECTION DETECTOR: resting bids exceed the tracked balance → inferred capital add ------------ */
ok('reserved > liquidCapital infers an injection and floors availableCash at 0', () => {
  const small = { cashGp: 10_000_000, statedAt: anchor.statedAt };
  const live = [buyOffer(15_000_000, 1, 0)];                    // a 15m bid against a 10m tracked balance
  const r = deriveCash([], small, live);
  assert.equal(r.reserved, 15_000_000);
  assert.equal(r.inferredInjection, 5_000_000);                 // raise the anchor to fit
  assert.equal(r.liquidCapital, 15_000_000);
  assert.equal(r.availableCash, 0);
});

/* --- 7. no anchor → known:false, balances null (flow + escrow still reported) ------------------------- */
ok('a null anchor yields known:false with null balances', () => {
  const r = deriveCash([], null, [buyOffer(2_000_000, 1, 0)]);
  assert.equal(r.known, false);
  assert.equal(r.liquidCapital, null);
  assert.equal(r.availableCash, null);
  assert.equal(r.reserved, 2_000_000);                          // context still computed
});

/* --- 8. restingBuyEscrow ignores sells and zero-remainder buys --------------------------------------- */
ok('restingBuyEscrow sums only unfilled buy-side remainders', () => {
  const { reserved, restingN } = restingBuyEscrow([
    buyOffer(1_000_000, 10, 3),                                 // 7 remaining → 7m
    { side: 'sell', price: 9_000_000, qty: 1, filled: 0 },      // a resting ASK reserves no cash
    buyOffer(2_000_000, 5, 5),                                  // fully filled → 0
  ]);
  assert.equal(reserved, 7_000_000);
  assert.equal(restingN, 1);
});

/* --- 9. classifyBid: deep vs committed vs no-reference ------------------------------------------------ */
ok('classifyBid marks a bid DEEP only when it clears DEEP_BID_PCT below the (lower) reference', () => {
  const ref = { live: 1_000_000, bandLow: 990_000 };            // reference := min(live, bandLow) = 990k
  assert.equal(classifyBid(900_000, ref), 'deep');              // 10% under live, well below 990k×0.95
  assert.equal(classifyBid(995_000, ref), 'committed');         // near-live flip bid → committed
  assert.equal(classifyBid(990_000 * (1 - DEEP_BID_PCT), ref), 'deep');   // exactly at the threshold
  assert.equal(classifyBid(950_000, null), 'committed');        // NO reference → conservative committed
  assert.equal(classifyBid(900_000, { live: 1_000_000 }), 'deep');   // live-only reference works
});

/* --- 10. three-tier ordering + deep-bid escrow lands in deployablePool -------------------------------- */
const buyOfferId = (itemId, price, qty, filled) => ({ side: 'buy', itemId, price, qty, filled });
ok('deployablePool counts DEEP escrow but not COMMITTED, and availableCash ≤ deployablePool ≤ liquidCapital', () => {
  const marketRef = {
    2000: { live: 1_000_000, bandLow: 990_000 },
    2001: { live: 1_000_000, bandLow: 990_000 },
  };
  const live = [
    buyOfferId(2000, 900_000, 10, 0),                            // DEEP (10% under) → escrow 9m reclaimable
    buyOfferId(2001, 995_000, 10, 0),                            // near-live → COMMITTED → escrow 9.95m
  ];
  const r = deriveCash([], anchor, live, { marketRef });
  assert.equal(r.reserved, 18_950_000);
  assert.equal(r.reservedDeep, 9_000_000);
  assert.equal(r.reservedCommitted, 9_950_000);
  assert.equal(r.restingDeepN, 1);
  assert.equal(r.availableCash, 100_000_000 - 18_950_000);      // free stack excludes ALL escrow
  assert.equal(r.deployablePool, r.availableCash + 9_000_000);  // + the reclaimable deep escrow
  assert.equal(r.liquidCapital, 100_000_000);                   // all escrow reclaimable in principle
  assert.ok(r.availableCash <= r.deployablePool && r.deployablePool <= r.liquidCapital);
});

/* --- 11. a MISSING marketRef classifies every bid COMMITTED (deployablePool == availableCash) --------- */
ok('no marketRef → deployablePool degrades to availableCash (never over-counts deployable)', () => {
  const live = [buyOfferId(2000, 900_000, 10, 0), buyOfferId(2001, 995_000, 10, 0)];
  const r = deriveCash([], anchor, live);                       // no { marketRef }
  assert.equal(r.reservedDeep, 0);
  assert.equal(r.restingDeepN, 0);
  assert.equal(r.deployablePool, r.availableCash);
  assert.ok(r.availableCash <= r.deployablePool && r.deployablePool <= r.liquidCapital);
});

/* --- 12. a bid whose item is ABSENT from the ref is COMMITTED (conservative), even alongside a deep one */
ok('a bid missing from the marketRef is COMMITTED while a referenced deep bid still counts', () => {
  const marketRef = { 2000: { live: 1_000_000, bandLow: 990_000 } };   // 2001 absent
  const live = [buyOfferId(2000, 900_000, 10, 0), buyOfferId(2001, 100_000, 10, 0)];
  const r = deriveCash([], anchor, live, { marketRef });
  assert.equal(r.reservedDeep, 9_000_000);                     // only the referenced deep bid
  assert.equal(r.reservedCommitted, 1_000_000);                // the unreferenced bid, however cheap
});

/* --- 13. injection path keeps deployablePool consistent (availableCash floored at 0) ------------------ */
ok('under an inferred injection deployablePool == reservedDeep and the ordering still holds', () => {
  const small = { cashGp: 10_000_000, statedAt: anchor.statedAt };
  const marketRef = { 3000: { live: 20_000_000, bandLow: 20_000_000 } };
  const live = [buyOfferId(3000, 15_000_000, 1, 0)];           // 15m DEEP bid vs a 10m tracked balance
  const r = deriveCash([], small, live, { marketRef });
  assert.equal(r.availableCash, 0);
  assert.equal(r.reservedDeep, 15_000_000);
  assert.equal(r.deployablePool, r.reservedDeep);              // 0 free + 15m reclaimable
  assert.ok(r.availableCash <= r.deployablePool && r.deployablePool <= r.liquidCapital);
});

// LS4 live anchor
const LT = 1_800_000_000;                       // epoch seconds
const lev = (ts, slot, type, state, price, qty, filled, spent) => ({ ts, slot, itemId: 500 + slot, type, state, price, qty, filled, spent });
const resting = (slot, price, qty, filled, ts) => ({ slot, side: 'buy', itemId: 500 + slot, price, qty, filled, placedTs: ts * 1000 });
const coinsAt = (gp, sec) => ({ gp, newestMs: sec * 1000 });


ok('liquid anchor = coins + unspent gp of a bid open at the export write', () => {
  const events = [lev(LT - 100, 1, 'buy', 'placed', 1000, 50_000, 0, 0)];
  const a = liveAnchor(events, [resting(1, 1000, 50_000, 0, LT - 100)], coinsAt(10_000_000, LT));
  assert.equal(a.coinsGp, 10_000_000);
  assert.equal(a.escrowGp, 50_000_000);
  assert.equal(a.cashGp, 60_000_000);
  const d = deriveCash(events, a, [resting(1, 1000, 50_000, 0, LT - 100)]);
  assert.equal(d.liquidCapital, 60_000_000);
  assert.equal(d.availableCash, 10_000_000, 'the resting bid is subtracted once, not twice');
});

ok('a bid part-filled before and after the anchor counts only its growth', () => {
  const events = [
    lev(LT - 100, 1, 'buy', 'placed', 1000, 50_000, 0, 0),
    lev(LT - 50, 1, 'buy', 'partial', 1000, 50_000, 10_000, 10_000_000),
    lev(LT + 100, 1, 'buy', 'partial', 1000, 50_000, 30_000, 30_000_000),
  ];
  const offers = [resting(1, 1000, 50_000, 30_000, LT - 100)];
  const a = liveAnchor(events, offers, coinsAt(10_000_000, LT));
  assert.equal(a.escrowGp, 40_000_000);
  const d = deriveCash(events, a, offers);
  assert.equal(d.buyOut, 20_000_000);
  assert.equal(d.liquidCapital, 30_000_000);
  assert.equal(d.availableCash, 10_000_000, 'fills out of escrow leave the free coins unchanged');
});

ok('a sell filling after the anchor adds only its post-anchor net', () => {
  const events = [
    lev(LT - 100, 2, 'sell', 'placed', 10_000, 100, 0, 0),
    lev(LT - 10, 2, 'sell', 'partial', 10_000, 100, 40, 400_000),
    lev(LT + 100, 2, 'sell', 'complete', 10_000, 100, 100, 1_000_000),
  ].map(e => ({ ...e, worthNet: true }));
  const a = liveAnchor(events, [], coinsAt(5_000_000, LT));
  assert.equal(a.cashGp, 5_000_000);
  assert.equal(deriveCash(events, a, []).sellIn, 600_000);
});

ok('a phantom open bid in fills.json adds nothing; a bid closed after the anchor counts', () => {
  const events = [
    lev(LT - 500, 3, 'buy', 'placed', 2000, 1000, 0, 0),           // phantom: never closed, not resting
    lev(LT - 100, 4, 'buy', 'placed', 3000, 1000, 0, 0),
    lev(LT + 60, 4, 'buy', 'cancelled', 3000, 1000, 0, 0),         // real: closed after the anchor
  ];
  const a = liveAnchor(events, [], coinsAt(1_000_000, LT));
  assert.equal(a.escrowGp, 3_000_000);
});

ok('two manual-slot offers in the same second keep separate identities', () => {
  const events = [
    { ts: LT - 900, slot: 8, itemId: 1, type: 'buy', state: 'complete', price: 9_500_000, qty: 1, filled: 1, spent: 9_500_000 },
    { ts: LT - 900, slot: 8, itemId: 2, type: 'buy', state: 'complete', price: 16_760_000, qty: 1, filled: 1, spent: 16_760_000 },
  ];
  const a = liveAnchor(events, [], coinsAt(1_000_000, LT));
  assert.equal(deriveCash(events, a, []).buyOut, 0, 'pre-anchor fills never re-count as post-anchor flow');
});

ok('chooseAnchor: drop with no bank save is held; a bank save takes it; a rise is taken', () => {
  const stored = { cashGp: 100e6, statedAt: new Date(LT * 1000).toISOString(), source: 'runelite', bankMs: LT * 1000 };
  const candidate = { cashGp: 0, statedAt: new Date((LT + 60) * 1000).toISOString(), source: 'runelite' };
  const base = { stored, candidate, invMs: (LT + 60) * 1000, storedLiquid: 100e6 };
  const held = chooseAnchor({ ...base, bankMs: LT * 1000, candidateLiquid: 0 });
  assert.equal(held.accepted, false);
  assert.match(held.held, /no bank save/);
  assert.equal(chooseAnchor({ ...base, bankMs: (LT + 30) * 1000, candidateLiquid: 0 }).accepted, true);
  assert.equal(chooseAnchor({ ...base, bankMs: LT * 1000, candidateLiquid: 130e6 }).accepted, true);
  assert.equal(chooseAnchor({ ...base, bankMs: LT * 1000, candidateLiquid: 100e6 - LIVE_DROP_TOLERANCE_GP }).accepted, true);
});

ok('chooseAnchor: the first live anchor over a stated one waits for the bank export to be newer', () => {
  const stored = { cashGp: 50e6, statedAt: new Date((LT - 86400) * 1000).toISOString() };
  const candidate = { cashGp: 60e6, statedAt: new Date(LT * 1000).toISOString(), source: 'runelite' };
  const args = { stored, candidate, storedLiquid: 50e6, candidateLiquid: 60e6 };
  assert.equal(chooseAnchor({ ...args, bankMs: (LT - 300) * 1000, invMs: LT * 1000 }).accepted, false);
  assert.equal(chooseAnchor({ ...args, bankMs: LT * 1000, invMs: (LT - 300) * 1000 }).accepted, true);
  const newerStated = { ...stored, statedAt: new Date((LT + 5) * 1000).toISOString() };
  assert.equal(chooseAnchor({ ...args, stored: newerStated, bankMs: LT * 1000, invMs: LT * 1000 }).accepted, false);
});

ok('chooseAnchor: a young stated anchor stands against a drop; a rise, or a drop past the hold with a bank save, is taken', () => {
  const stored = { cashGp: 78e6, statedAt: new Date((LT - 60) * 1000).toISOString() };
  const cand = sec => ({ cashGp: 598_148, statedAt: new Date(sec * 1000).toISOString(), source: 'runelite' });
  const args = { stored, candidate: cand(LT), storedLiquid: 78e6, bankMs: LT * 1000, invMs: LT * 1000 };
  const under = chooseAnchor({ ...args, candidateLiquid: 598_148 });
  assert.deepEqual([under.accepted, under.anchor], [false, stored]);
  assert.match(under.held, /^RuneLite coins read 77\.40m under your stated anchor.*which account/);
  assert.equal(chooseAnchor({ ...args, candidateLiquid: 90e6 }).accepted, true, 'a rise heals the stated gaps');
  const late = LT + STATED_HOLD_HOURS * 3600;
  assert.equal(chooseAnchor({ ...args, candidate: cand(late), bankMs: late * 1000, invMs: late * 1000, candidateLiquid: 598_148 }).accepted, true);
  assert.match(chooseAnchor({ ...args, candidate: cand(late), bankMs: (LT - 120) * 1000, invMs: (LT - 120) * 1000, candidateLiquid: 598_148 }).held, /no bank save/);
});

ok('loader: fixture dirs only; accepts, persists, then holds a deposit-box drop', () => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'ls4-repo-'));
  const rl = fs.mkdtempSync(path.join(os.tmpdir(), 'ls4-rl-'));
  try {
    fs.mkdirSync(path.join(rl, EXPORT_DIR));
    const bank = path.join(rl, EXPORT_DIR, 'container_bank.json');
    const inv = path.join(rl, EXPORT_DIR, 'container_inventory.json');
    const put = (file, coins, sec) => {
      fs.writeFileSync(file, coins ? JSON.stringify({ id: 995, quantity: coins, name: 'Coins' }) + '\n' : '');
      fs.utimesSync(file, sec, sec);
    };
    fs.writeFileSync(path.join(repo, 'fills.json'), JSON.stringify({ events: [] }));
    fs.writeFileSync(path.join(repo, 'offers.json'), JSON.stringify({ offers: [] }));
    assert.equal(loadDerivedCash(repo).known, false, 'no runeliteDir → the real home is never read');
    put(inv, 40_000_000, LT - 10); put(bank, 2_000_000, LT);
    const d1 = loadDerivedCash(repo, { runeliteDir: rl });
    assert.equal(d1.anchorSource, 'runelite');
    assert.equal(d1.availableCash, 42_000_000);
    assert.equal(JSON.parse(fs.readFileSync(path.join(repo, '.capital-state.json'), 'utf8')).source, 'runelite');
    put(inv, 0, LT + 60);                                         // coins into a deposit box
    const d2 = loadDerivedCash(repo, { runeliteDir: rl });
    assert.equal(d2.availableCash, 42_000_000);
    assert.match(d2.liveAnchorHeld, /no bank save/);
    put(bank, 42_000_000, LT + 120);                              // bank opened
    assert.equal(loadDerivedCash(repo, { runeliteDir: rl }).availableCash, 42_000_000);
    assert.equal(loadDerivedCash(repo, { runeliteDir: rl }).liveAnchorHeld, null);
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(rl, { recursive: true, force: true });
  }
});

const readCashFrom = text => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ls4c-')); try { fs.writeFileSync(path.join(d, '.capital-state.json'), text); return readCash(d); } finally { fs.rmSync(d, { recursive: true, force: true }); } };

ok('live: escrow is recomputed after a sync, never frozen in the stored anchor', () => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'ls4f-repo-'));
  const rl = fs.mkdtempSync(path.join(os.tmpdir(), 'ls4f-rl-'));
  try {
    fs.mkdirSync(path.join(rl, EXPORT_DIR));
    const put = (f, c, s) => { const p = path.join(rl, EXPORT_DIR, `container_${f}.json`); fs.writeFileSync(p, JSON.stringify({ id: 995, quantity: c, name: 'Coins' }) + '\n'); fs.utimesSync(p, s, s); };
    const e = (ts, state) => ({ ts, slot: 1, itemId: 501, type: 'buy', state, price: 1000, qty: 50000, filled: 0, spent: 0 });
    const w = (events, offers) => { fs.writeFileSync(path.join(repo, 'fills.json'), JSON.stringify({ events })); fs.writeFileSync(path.join(repo, 'offers.json'), JSON.stringify({ offers })); };
    put('bank', 10e6, LT - 600); put('inventory', 0, LT - 500);
    w([e(LT - 500, 'placed')], [resting(1, 1000, 50000, 0, LT - 500)]);
    assert.equal(loadDerivedCash(repo, { runeliteDir: rl }).liquidCapital, 60e6);
    put('inventory', 50e6, LT - 100);                             // cancelled and collected; log not yet synced
    loadDerivedCash(repo, { runeliteDir: rl });
    w([e(LT - 500, 'placed'), e(LT - 100, 'cancelled')], []);      // the sync lands
    assert.equal(loadDerivedCash(repo, { runeliteDir: rl }).liquidCapital, 60e6);
    put('inventory', 49.9e6, LT + 300);                           // a small shop spend is taken, not held
    const d = loadDerivedCash(repo, { runeliteDir: rl });
    assert.equal(d.liquidCapital, 59.9e6);
    assert.equal(d.liveAnchorHeld, null);
    assert.equal(JSON.parse(fs.readFileSync(path.join(repo, '.capital-state.json'), 'utf8')).cashGp, undefined, 'no escrow figure persists');
  } finally { fs.rmSync(repo, { recursive: true, force: true }); fs.rmSync(rl, { recursive: true, force: true }); }
});

ok('live: an unreadable anchor file is not "no anchor"; the bank-save wait still applies', () => {
  const stored = readCashFrom('{"cashGp": 12');
  assert.equal(stored.corrupt, true);
  const candidate = { cashGp: 5e6, statedAt: new Date(LT * 1000).toISOString(), source: 'runelite' };
  assert.equal(chooseAnchor({ stored, candidate, bankMs: (LT - 60) * 1000, invMs: LT * 1000, storedLiquid: null, candidateLiquid: 5e6 }).accepted, false);
  assert.equal(chooseAnchor({ stored, candidate, bankMs: LT * 1000, invMs: (LT - 60) * 1000, storedLiquid: null, candidateLiquid: 5e6 }).accepted, true);
});

ok("chooseAnchor: another account's bank is never the anchor; the trading account's drop is taken at once", () => {
  const stored = { cashGp: 200e6, statedAt: new Date((LT - 60) * 1000).toISOString() }, candidate = { cashGp: 390_135, statedAt: new Date(LT * 1000).toISOString(), source: 'runelite' };
  const args = { stored, candidate, storedLiquid: 200e6, candidateLiquid: 390_135, bankMs: LT * 1000, invMs: LT * 1000 };
  const other = chooseAnchor({ ...args, owner: 'other' });
  assert.deepEqual([other.accepted, other.anchor], [false, stored]); assert.match(other.held, /another account/);
  assert.equal(chooseAnchor({ ...args, owner: 'other', candidateLiquid: 900e6 }).accepted, false, 'nor on a rise');
  const late = new Date((LT + 9e5) * 1000).toISOString();
  assert.equal(chooseAnchor({ ...args, owner: 'other', candidate: { ...candidate, statedAt: late }, bankMs: (LT + 9e5) * 1000 }).accepted, false, 'nor after the 24h hold');
  assert.equal(chooseAnchor({ ...args, owner: 'other', stored: null }).anchor, null);
  assert.equal(chooseAnchor({ ...args, owner: 'trading' }).accepted, true);
});

console.log(`\ncashderive: ${pass} checks passed.`);
