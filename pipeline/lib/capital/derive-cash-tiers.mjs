/* derive-cash-tiers.mjs — DERIVE idle cash from the log + an anchor, instead of asking Ben to re-state it.
 *
 * PLAN-CASH-TRACKING: cash is conserved (zero-sum) — it only moves when a buy fills (out), a sell
 * fills (in, after the 2% tax), or Ben injects/withdraws. The fills log records the first two with
 * the full offer lifecycle, so idle cash is a DERIVED balance off a starting anchor, not a figure to
 * poll a human for.
 *
 * The THREE-TIER accounting model (relative to anchor {cashGp0, statedAt}) — Ben's insight: not all
 * resting bids are equally reclaimable, so "how much can I deploy?" has three honest answers, and they
 * always order availableCash ≤ deployablePool ≤ liquidCapital:
 *   liquidCapital  = cashGp0 + Σ sellNet(settled after statedAt) − Σ buySpent(settled after statedAt)
 *                    ── every coin you'd have if ALL resting bids were cancelled (the loosest "everything
 *                       is cancellable in principle" pool). Too loose to size a fresh commitment against:
 *                       it treats a near-live flip bid you EXPECT to fill as freely reclaimable.
 *   deployablePool = availableCash + Σ escrow of DEEP/reclaimable resting bids only
 *                    ── coins free now PLUS the escrow of bids priced so far below the market they're
 *                       designed to mostly-not-fill (an asym/flush optionality bid ~10% under live) —
 *                       genuinely cancellable without abandoning an imminent fill. THE deploy denominator:
 *                       the scan-gate (loop-tick) and the value niche's --capital default use this.
 *   availableCash  = liquidCapital − Σ restingBuyEscrow(ALL active unfilled bids)
 *                    ── coins free to commit right now without cancelling anything (the literal in-game
 *                       stack; what the idle-cash footer's stack figure shows).
 *
 * The DEEP-vs-COMMITTED classifier (classifyBid): a resting BUY is DEEP (reclaimable) when its price
 * sits at least DEEP_BID_PCT below a MARKET REFERENCE (the item's live instasell or its 2h band low);
 * otherwise COMMITTED (semi-committed — at/near the band low, expected to fill imminently, so counting
 * its escrow as free deployable would over-count). PURITY: cashderive does NOT fetch the market — the
 * reference is SUPPLIED BY THE CALLER as `{ marketRef }` (a Map/object of itemId → {live, bandLow}, or a
 * classifier callback). CONSERVATIVE DEFAULT (honest): when NO reference is available for a bid (caller
 * passed none, or the item is missing from the ref), the bid is classified COMMITTED — so a missing ref
 * can only shrink deployablePool toward availableCash, NEVER inflate the deployable figure. DEEP_BID_PCT
 * is a PLACEHOLDER (n≈0) pending calibration (process rule 4).
 *
 * Escrow / double-count guard: a partially-filled buy has its FILLED leg in buySpent (spent) and its
 * UNFILLED remainder ((qty−filled)×price) in escrow — summed once each, never the whole qty×price twice.
 * banked (pre-owned stock declared at a basis) and withdraw (inventory taken for personal use) carry
 * NO cash flow — excluded from both legs.
 *
 * The INJECTION DETECTOR (Ben's "auto-detect added capital"): the model self-heals in ONE direction.
 * If availableCash < 0 (equivalently restingEscrow > liquidCapital) the books are contradictory — Ben
 * committed more gp than the anchor knew he had, only possible if he INJECTED capital the anchor missed.
 * Resting escrow is therefore a HARD LOWER BOUND on the true balance: raise the anchor to fit and report
 * the inferred injection. It cannot self-heal the other way — an off-ledger WITHDRAWAL or a MISSED LOG
 * leaves the derived cash too HIGH. Ben's rule collapses that whole class to one rare
 * manual DOWN signal ("I'm short") = a re-anchor via derive-cash.mjs. HONEST LIMIT: exactly as correct as
 * the log is complete.
 *
 * STATED anchors are a coin stack, and two gaps stay unmodelled (they would move every figure Ben sizes
 * against; fix with a fixture and his sign-off): a bid placed before the anchor and filling after counts as
 * a whole post-anchor outflow, and a bid still resting at the anchor has its escrow subtracted twice (anchor
 * 100m + a resting 50m bid reads available 50m, truth 100m).
 *
 * LIVE anchor (PLAN-LIVE-STATE LS4): loadDerivedCash takes RuneLite's bank+inventory coins when those exports
 * are newer than the stored anchor; only the coins, D and the bank write persist. Exports rewrite on change,
 * so the sum holds from the NEWER write, D. The anchor is LIQUID: coins + unspent gp of each buy open at D that
 * offers.json still holds or that closed after D, recomputed from the current log on every read (a late sync
 * corrects it). Flow after D is each offer's growth, so neither stated-anchor gap applies once the log reaches
 * D. Under-counts that heal at the next export write: an uncollected slot, part-sale proceeds of a sell open
 * at D, a deposit box. A mobile session is invisible. A manual re-anchor newer than D wins until the next write.
 * HOLDS (chooseAnchor): a drop over LIVE_DROP_TOLERANCE_GP with no bank save since waits for a bank (a deposit box).
 * Another account's bank (bankOwner) is never an anchor. When the owner is unknown, a stated anchor stands against a larger
 * drop for STATED_HOLD_HOURS. Rises are taken.
 * The first live anchor over a stated or unreadable one waits for the bank export to be the newer file.
 *
 * PURE (deriveCash, liveAnchor) + a thin fs loader (loadDerivedCash). Output-only, never a verdict/alert input. */
import fs from 'node:fs';
import path from 'node:path';
import { collapseOffers, dedupeSnapshots, sellNetEach } from '../reconstruct/reconstruct.mjs';
import { readCash, writeLiveAnchor } from './cash-anchor.mjs';
import { readOffersSnapshot } from '../reconstruct/offers.mjs';
import { REPO_DIR } from '../paths.mjs';   // chunk 6: was '../commands/sync-fills.mjs' (a lib importing a command inverted the layering + ran its top-level)
import { readContainers, RUNELITE_DIR } from '../live/runelite-state.mjs';

/* DEEP_BID_PCT — a resting BUY is DEEP (reclaimable) when its price is at least this fraction below the
 * market reference. PLACEHOLDER (start 5%, n≈0) pending calibration against realized fill data (process
 * rule 4): we have no evidence yet on where "designed to mostly-not-fill" actually starts. */
export const DEEP_BID_PCT = 0.05;

/* classifyBid(price, ref) -> 'deep' | 'committed'. PURE. `ref` is the supplied market reference for this
 * item: a number, or `{ live, bandLow }` (live instasell / robust 2h band low), or null. When both a live
 * and a band-low are present we take the LOWER as the reference (the most conservative anchor — a bid must
 * clear DEEP_BID_PCT below even the lower of the two to count as DEEP). No usable reference → 'committed'
 * (the conservative default: a missing ref must never inflate deployablePool). */
export function classifyBid(price, ref) {
  if (!(price > 0)) return 'committed';
  let refPrice = null;
  if (typeof ref === 'number') refPrice = ref > 0 ? ref : null;
  else if (ref && typeof ref === 'object') {
    const cands = [ref.live, ref.bandLow].filter(v => typeof v === 'number' && v > 0);
    refPrice = cands.length ? Math.min(...cands) : null;
  }
  if (refPrice == null) return 'committed';          // no reference → conservative
  return price <= refPrice * (1 - DEEP_BID_PCT) ? 'deep' : 'committed';
}

/* Resolve the reference for one offer from a marketRef (Map | object keyed by itemId | classifier
 * callback). A callback returns the class directly ('deep'/'committed'); a map/object yields the
 * {live,bandLow} record classifyBid consumes. Missing key / null marketRef → 'committed'. */
function classifyOfferBid(offer, marketRef) {
  if (typeof marketRef === 'function') return marketRef(offer) === 'deep' ? 'deep' : 'committed';
  let ref = null;
  if (marketRef instanceof Map) ref = marketRef.get(offer.itemId) ?? marketRef.get(String(offer.itemId)) ?? null;
  else if (marketRef && typeof marketRef === 'object') ref = marketRef[offer.itemId] ?? marketRef[String(offer.itemId)] ?? null;
  return classifyBid(offer.price, ref);
}

/* restingBuyEscrow(liveOffers, marketRef) -> gp reserved by currently-resting BUY offers = Σ (qty−filled)×
 * price on the buy side, SPLIT into DEEP (reclaimable) vs COMMITTED via classifyOfferBid + the supplied
 * marketRef. Sourced from the LIVE offers.json snapshot, NOT from the fills-log collapse: fills.json is the
 * historical FILL record and goes stale on current offer-open state (an old placement whose cancel/expire
 * terminal was never logged reads as a phantom open bid). offers.json is the live book (written by
 * sync/watch-log from the exchange log), so it is the authoritative escrow source. Omitted marketRef →
 * every resting bid classifies COMMITTED (reservedDeep 0) — the conservative default. */
export function restingBuyEscrow(liveOffers, marketRef = null) {
  let reserved = 0, reservedDeep = 0, reservedCommitted = 0, restingN = 0, restingDeepN = 0;
  for (const o of liveOffers || []) {
    if (!o || o.side !== 'buy') continue;
    const rem = Math.max(0, (o.qty || 0) - (o.filled || 0)) * (o.price || 0);
    if (rem <= 0) continue;
    reserved += rem; restingN++;
    if (classifyOfferBid(o, marketRef) === 'deep') { reservedDeep += rem; restingDeepN++; }
    else reservedCommitted += rem;
  }
  return { reserved, reservedDeep, reservedCommitted, restingN, restingDeepN };
}

/* deriveCash(events, anchor, liveOffers, { marketRef }) -> the derived-cash record. PURE.
 *   events     — the fills.json event stream (each { ts:epochSec, type, state, price, qty, filled, spent, ... });
 *                source of the REALIZED cash flow (completed + open-partial fills).
 *   anchor     — {cashGp, statedAt}|null; null → known:false (liquid/available/deployable null; flow + escrow still reported).
 *   liveOffers — the live offers.json array ([{ side, price, qty, filled, itemId, ... }]); source of resting-bid ESCROW.
 *                Omitted/[] → escrow 0 (availableCash == deployablePool == liquidCapital; correct when nothing is resting).
 *   marketRef  — SUPPLIED market reference (Map | object itemId→{live,bandLow} | classifier callback) used to split
 *                resting-bid escrow into DEEP (reclaimable) vs COMMITTED. Absent / a bid's item missing → that bid is
 *                COMMITTED (conservative: deployablePool falls toward availableCash, never over-counts). NO fetch here. */
/* Offer identity across a prefix and a full collapse (manual-log offers share a slot and second). */
const offerKey = o => `${o.slot}:${o.tsOpen}:${o.itemId}:${o.type}:${o.price}:${o.qty}`;
const sellNet = o => (o.filled > 0 ? sellNetEach(o) * o.filled : 0);
const collapseUpTo = (events, cutSec) => collapseOffers(dedupeSnapshots((events || []).filter(e => e.ts <= cutSec)));

export const LIVE_ANCHOR_SLACK_SEC = 2;   // log events stamp whole seconds; a placement rewrites the inventory then

/* liveAnchor(events, liveOffers, readContainers().coins) -> the LIVE anchor (header), or null. PURE. */
export function liveAnchor(events, liveOffers, coins) {
  if (!coins || !(coins.gp >= 0) || !(coins.newestMs > 0)) return null;
  const cutSec = Math.floor(coins.newestMs / 1000) + LIVE_ANCHOR_SLACK_SEC;
  const finalByKey = new Map(collapseOffers(dedupeSnapshots(events || [])).map(o => [offerKey(o), o]));
  const resting = new Set((liveOffers || []).filter(o => o && o.side === 'buy' && o.placedTs)
    .map(o => offerKey({ ...o, type: 'buy', tsOpen: Math.floor(o.placedTs / 1000) })));
  let escrowGp = 0;
  for (const a of collapseUpTo(events, cutSec)) {
    if (a.type !== 'buy' || a.done) continue;
    const f = finalByKey.get(offerKey(a));
    if (!resting.has(offerKey(a)) && !(f && f.done && f.tsClose > cutSec)) continue;
    escrowGp += Math.max(0, (a.qty || 0) * (a.price || 0) - (a.spent || 0));
  }
  return { cashGp: coins.gp + escrowGp, statedAt: new Date(coins.newestMs).toISOString(), source: 'runelite',
    coinsGp: coins.gp, escrowGp, cutSec };
}

export function deriveCash(events, anchor, liveOffers = null, { marketRef = null } = {}) {
  const cashGp0 = anchor && typeof anchor.cashGp === 'number' ? anchor.cashGp : null;
  const anchorSec = anchor && anchor.statedAt ? Date.parse(anchor.statedAt) / 1000 : 0;
  const offers = collapseOffers(dedupeSnapshots(events || []));
  const live = anchor && anchor.source === 'runelite' && Number.isFinite(anchor.cutSec);
  const atCut = live ? new Map(collapseUpTo(events, anchor.cutSec).map(o => [offerKey(o), o])) : null;

  let buyOut = 0, sellIn = 0, buyN = 0, sellN = 0;
  for (const o of offers) {
    if (live) {   // growth since the live anchor (LIVE ANCHOR, header)
      const a = atCut.get(offerKey(o));
      const d = o.type === 'buy' ? o.spent - (a ? a.spent : 0) : o.type === 'sell' ? sellNet(o) - (a ? sellNet(a) : 0) : 0;
      if (d > 0 && o.type === 'buy') { buyOut += d; buyN++; }
      else if (d > 0 && o.type === 'sell') { sellIn += d; sellN++; }
      continue;
    }
    // settled = the fill closed after the anchor (cash moved since we last knew the balance). A currently-
    // resting partial buy still counts its FILLED spend here (those units are bought); its UNFILLED
    // remainder is the escrow leg below — summed once each, never the whole qty×price twice.
    if (o.filled > 0 && o.tsClose > anchorSec) {
      if (o.type === 'buy') { buyOut += o.spent; buyN++; }
      else if (o.type === 'sell') { sellIn += sellNetEach(o) * o.filled; sellN++; }   // the ONE worthNet-aware net formula (PLAN-SALE-LOG-TAX)
      // banked / withdraw → no cash flow (pre-owned stock / personal-use withdrawal)
    }
  }
  const { reserved, reservedDeep, reservedCommitted, restingN, restingDeepN } = restingBuyEscrow(liveOffers, marketRef);

  const netFlow = Math.round(sellIn - buyOut);
  const base = { netFlow, reserved: Math.round(reserved), reservedDeep: Math.round(reservedDeep),
    reservedCommitted: Math.round(reservedCommitted), buyOut: Math.round(buyOut),
    sellIn: Math.round(sellIn), buyN, sellN, restingN, restingDeepN, inferredInjection: 0,
    anchorSource: live ? 'runelite' : (cashGp0 == null ? null : 'stated'),
    coinsGp: live ? anchor.coinsGp : null, anchorEscrowGp: live ? anchor.escrowGp : null };
  if (cashGp0 == null) {
    return { known: false, cashGp0: null, statedAt: null, liquidCapital: null, deployablePool: null, availableCash: null, ...base };
  }

  let liquidCapital = cashGp0 + netFlow;
  let availableCash = liquidCapital - base.reserved;
  let inferredInjection = 0;
  // INJECTION DETECTOR: reserved bids exceed the tracked balance → capital was added the anchor missed.
  if (availableCash < 0) {
    inferredInjection = -availableCash;      // raise the anchor to make the books consistent
    liquidCapital += inferredInjection;
    availableCash = 0;
  }
  // deployablePool = free stack + the escrow of DEEP (reclaimable) bids only. Computed AFTER the injection
  // clamp so the ordering availableCash ≤ deployablePool ≤ liquidCapital always holds (reservedDeep ≤ reserved).
  const deployablePool = availableCash + base.reservedDeep;
  return { known: true, cashGp0, statedAt: anchor.statedAt,
    liquidCapital: Math.round(liquidCapital), deployablePool: Math.round(deployablePool),
    availableCash: Math.round(availableCash),
    ...base, inferredInjection: Math.round(inferredInjection) };
}

/* loadEvents(repoDir) -> the fills.json event array (handles a bare array or {events}/{fills} wrapper). */
export function loadEvents(repoDir = REPO_DIR) {
  try {
    const j = JSON.parse(fs.readFileSync(path.join(repoDir, 'fills.json'), 'utf8'));
    if (Array.isArray(j)) return j;
    return j.events || j.fills || [];
  } catch { return []; }
}

/* Off-ledger spending under this re-anchors down without a bank save; a stated anchor holds for STATED_HOLD_HOURS. PLACEHOLDERS (n≤1). */
export const LIVE_DROP_TOLERANCE_GP = 1_000_000;
export const STATED_HOLD_HOURS = 24;

/* chooseAnchor(...) -> { anchor, accepted, held: reason|null }. PURE; *Liquid = each anchor's liquidCapital now. */
export function chooseAnchor({ stored, candidate, bankMs, invMs, storedLiquid, candidateLiquid, owner = null }) {
  if (!candidate) return { anchor: stored, accepted: false, held: null };
  const storedMs = stored && stored.statedAt ? Date.parse(stored.statedAt) : NaN;
  if (storedMs >= Date.parse(candidate.statedAt)) return { anchor: stored, accepted: false, held: null };
  if (owner === 'other') return { anchor: stored, accepted: false, held: "the newest RuneLite bank file is another account's; open the trading account's bank to re-anchor" };
  if (!stored) return { anchor: candidate, accepted: true, held: null };
  const fromLive = stored.source === 'runelite' && !stored.corrupt;
  if (!fromLive && !(bankMs >= invMs)) {
    return { anchor: stored, accepted: false, held: 'first RuneLite anchor waits for a bank save (bank export older than inventory)' };
  }
  const drop = storedLiquid - candidateLiquid;
  if (owner !== 'trading' && !fromLive && !stored.corrupt && drop > LIVE_DROP_TOLERANCE_GP && Date.parse(candidate.statedAt) - storedMs < STATED_HOLD_HOURS * 3600e3) {
    return { anchor: stored, accepted: false, held: `RuneLite coins read ${(drop / 1e6).toFixed(2)}m under your stated anchor; could not tell which account wrote them, so the stated amount stands for ${STATED_HOLD_HOURS}h (derive-cash.mjs clear takes the export)` };
  }
  const refBankMs = fromLive ? stored.bankMs : storedMs;
  if (drop > LIVE_DROP_TOLERANCE_GP && !(bankMs > refBankMs)) {
    return { anchor: stored, accepted: false, held: `RuneLite coins read ${(drop / 1e6).toFixed(2)}m under the derivation with no bank save since (deposit box?); open a bank to re-anchor` };
  }
  return { anchor: candidate, accepted: true, held: null };
}

/* loadDerivedCash(repoDir, { marketRef, runeliteDir }) -> deriveCash over the committed fills.json (flow) + the live
 * offers.json (escrow) + the stored or live anchor. runeliteDir defaults to ~/.runelite for the real repo only. The impure seam the consumers (derive-cash.mjs, watch-positions.mjs footer,
 * loop-tick scan-gate, screen-flip-niches.mjs --capital) call. `marketRef` is threaded through unchanged so a caller
 * that has live prices in hand can classify deep-vs-committed bids; absent it, deployablePool == availableCash. */
export function loadDerivedCash(repoDir = REPO_DIR, { marketRef = null, runeliteDir } = {}) {
  const liveOffers = readOffersSnapshot(path.join(repoDir, 'offers.json'));
  const events = loadEvents(repoDir);
  let anchor = readCash(repoDir), held = null;
  if (anchor && anchor.source === 'runelite') {   // rehydrate: escrow from the current log, never a stored figure
    anchor = { ...liveAnchor(events, liveOffers, { gp: anchor.coinsGp, newestMs: Date.parse(anchor.statedAt) }), bankMs: anchor.bankMs };
  }
  const dir = runeliteDir !== undefined ? runeliteDir : (path.resolve(repoDir) === path.resolve(REPO_DIR) ? RUNELITE_DIR : null);
  if (dir) {
    try {
      const { containers, coins, owner } = readContainers(dir);
      const candidate = liveAnchor(events, liveOffers, coins);
      if (candidate) {
        candidate.bankMs = containers.bank.mtimeMs;
        const liq = a => (a ? deriveCash(events, a, liveOffers).liquidCapital : null);
        const pick = chooseAnchor({ stored: anchor, candidate, bankMs: containers.bank.mtimeMs,
          invMs: containers.inventory.mtimeMs, storedLiquid: liq(anchor), candidateLiquid: liq(candidate), owner });
        if (pick.accepted) writeLiveAnchor(candidate, repoDir);
        anchor = pick.anchor; held = pick.held;
      }
    } catch { /* unreadable exports → stored anchor */ }
  }
  return { ...deriveCash(events, anchor, liveOffers, { marketRef }), liveAnchorHeld: held };
}
