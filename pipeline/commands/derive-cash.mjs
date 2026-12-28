#!/usr/bin/env node
// @does Derives idle cash, or re-anchors it to a stated amount
// @ask "what's my idle cash?" =>
// @ask "re-anchor my cash to X" => 16m
// @read an amount overwrites the anchor; a session budget goes to --capital instead
/* derive-cash.mjs — DERIVE / re-anchor the idle-cash balance the total-capital footer uses (watch-positions.mjs).
 *
 *   node pipeline/commands/derive-cash.mjs          DERIVE cash now = anchor + Σ(sells after tax) − Σ(buys) − resting escrow;
 *                                   the anchor is RuneLite's bank+inventory coins when those files are newer (LS4)
 *   node pipeline/commands/derive-cash.mjs 16m      RE-ANCHOR to 16,000,000 (accepts k/m/b + commas) — the manual reset:
 *                                   your first anchor, or the one DOWN correction when you're short / spent
 *                                   gp off-ledger (the only case the log can't see — PLAN-CASH-TRACKING)
 *   node pipeline/commands/derive-cash.mjs clear    forget the anchor (the current RuneLite export, if any, becomes it on the next read)
 *
 * Cash is conserved (zero-sum): it only moves when a buy fills (out), a sell fills (in, after the 2% tax),
 * or you inject/withdraw. The fills log records the first two, so idle cash is DERIVED from a stored anchor
 * (lib/derive-cash-tiers.mjs), not a figure to re-state every pass. The INJECTION DETECTOR auto-raises the anchor when resting bids
 * exceed the tracked balance (you clearly added capital); the ONE thing it can't see is an off-ledger
 * outflow / missed log, corrected by a re-anchor. NEVER a verdict/alert input. */
import { parseGp, fmtP } from '../../js/money-format.js';
import { writeCash, clearCash } from '../lib/capital/cash-anchor.mjs';
import { loadDerivedCash, STATED_HOLD_HOURS } from '../lib/capital/derive-cash-tiers.mjs';
import { readLiveState } from '../lib/live/runelite-state.mjs';

const arg = process.argv[2];

function accountNote() {
  let s = null;
  try { s = readLiveState(); } catch { /* no profile → no note */ }
  return s && s.owner == null && s.profile.accounts > 1 ? ` · could not tell which of ${s.profile.accounts} accounts the bank file is from` : '';
}

function ageStr(statedAt) {
  if (!statedAt) return '';
  const min = Math.round((Date.now() - new Date(statedAt).getTime()) / 60000);
  if (min < 60) return `${min}m ago`;
  const h = Math.floor(min / 60);
  return `${h}h${min % 60 ? ' ' + (min % 60) + 'm' : ''} ago`;
}

if (arg == null) {
  const d = loadDerivedCash();
  if (!d.known) {
    if (d.liveAnchorHeld) console.log(`RuneLite anchor held: ${d.liveAnchorHeld}`);
    console.log('no cash anchor set — set one with:  node pipeline/commands/derive-cash.mjs <amount>  (e.g. 16m)');
    process.exit(0);
  }
  // headline: available now (coin stack) + liquid (incl. cancellable bids) when they differ
  const head = d.availableCash === d.liquidCapital
    ? `idle cash ${fmtP(d.availableCash)}`
    : `idle cash ${fmtP(d.availableCash)} available · ${fmtP(d.liquidCapital)} liquid (incl. ${fmtP(d.reserved)} in ${d.restingN} resting bid${d.restingN === 1 ? '' : 's'})`;
  // provenance: how the derivation got here from the anchor
  const flow = d.netFlow === 0 ? 'no fills since'
    : `${d.netFlow > 0 ? '+' : ''}${fmtP(d.netFlow)} since (${d.sellN} sell${d.sellN === 1 ? '' : 's'} / ${d.buyN} buy${d.buyN === 1 ? '' : 's'})`;
  const src = d.anchorSource === 'runelite'
    ? `anchored from RuneLite bank+inventory ${ageStr(d.statedAt)} (${fmtP(d.coinsGp)} coins + ${fmtP(d.anchorEscrowGp)} in GE bids)` + accountNote()
    : `derived from anchor ${fmtP(d.cashGp0)} stated ${ageStr(d.statedAt)}`;
  console.log(`${head}\n  ${src} · ${flow}`);
  if (d.liveAnchorHeld) console.log(`  RuneLite anchor held: ${d.liveAnchorHeld}`);
  if (d.inferredInjection > 0) {
    console.log(`  ⤴ inferred +${fmtP(d.inferredInjection)} capital added — resting bids exceeded the tracked balance; re-anchor to confirm.`);
  }
  process.exit(0);
}

if (arg.toLowerCase() === 'clear') {
  console.log(clearCash() ? 'cash anchor cleared.' : 'no cash anchor to clear.');
  process.exit(0);
}

const gp = parseGp(arg);
if (!Number.isFinite(gp) || gp < 0) {
  console.error(`could not parse "${arg}" as a gp amount (try 16m, 500k, 2.5b, or a plain number).`);
  process.exit(1);
}
const rec = writeCash(gp);
console.log(`cash anchor set to ${fmtP(rec.cashGp)} · stated just now. Cash is now DERIVED forward from here (buys/sells/escrow); re-anchor only when you're short or spent gp off-ledger. A newer bank save by the trading account replaces it (if the account cannot be told: a rise at once, a drop after ${STATED_HOLD_HOURS}h); \`derive-cash.mjs clear\` takes the export now.`);
