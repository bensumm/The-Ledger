#!/usr/bin/env node
// @does Adaptive live monitor of positions and offers
// @ask "watch/monitor my positions", "run a flipping session", "keep an eye on X" => ["<item>" ...]
/**
 * watch-positions.mjs — ADAPTIVE, item-type-aware live-session monitor (chunk 7).
 *
 * The MARKET side of the loop, sibling to monitor-offers.mjs (the raw LOG-STATE snapshot: active offers /
 * recent fills / held count, no market fetch). This re-quotes every held/target item live via
 * js/quotecore.js, classifies it by item TYPE, and drives a human-executed polling session (/loop, ~1–3 min):
 *   - per-item CLASS  → recommended attention cadence + which playbook applies
 *   - live re-quoted buy-at / list-at prices (list-at break-even-floored, bar the honest sub-BE CUT)
 *   - DROP / CUT alerts via the SHARED momVerdict() gate tree
 *   - a compact per-item RISK read (spread · two-sided liquidity · regime · ticket/exposure) with an
 *     adverse-selection warning, and the scalp/market-make playbook gated to ranging-wide-spread items ONLY.
 * Log discovery + open-offer semantics are SHARED via offers.mjs (one owner, both import it).
 *
 * DEFAULT is quiet: ONE summary line + the last-report dump path. The report object is ALWAYS written to
 * pipeline/.cache/last-report/watch.json (gitignored, per-run) — read THAT, never the summary line (AO1).
 *
 * GUARDRAILS (hard):
 *   - HUMAN-EXECUTED DECISION SUPPORT ONLY. This tool NEVER places or cancels a GE offer —
 *     automating GE interaction is botting and bannable. It tells you WHEN to act; you click.
 *   - READ-ONLY w.r.t. the MARKET and POSITIONS: it never places/cancels a GE offer and never writes
 *     fills.json / positions.json / any market file. It DOES append each read to the analytics
 *     suggestions.jsonl ledger (O1) — a passive record of what was recommended, not a market action —
 *     and each resting held ask to pipeline/.cache/pace-ledger.jsonl (PX5, lib/timing/paceledger.mjs).
 *   - No reimplemented quote/tax/regime/momentum math — ALL of it is js/quotecore.js.
 *
 * POSITION = any committed capital (Ben's definition): held inventory PLUS every active GE offer — a
 * resting BUY is capital committed to buying, a resting SELL is held inventory being sold. A default run
 * therefore watches BOTH:
 *   - held basis = repo-root positions.json OPEN lots (the pipeline's WITHDRAWN/BANKED-aware FIFO from
 *     reconstruct.mjs, written by sync-fills.mjs — the booked view, ~20m sync lag, printed so a very
 *     recent trade's lag is visible);
 *   - active offers = the live exchange log via offers.mjs (~0 lag): asks annotate their held row (listed
 *     n/m @ X, or NOT LISTED as an exit-discipline nudge); bids get their own section + verdicts (BID-OK /
 *     BID-BEHIND / CROSSING / CANCEL-BID — lines only; CANCEL-BID marks a bid filling into a 2h breakdown
 *     market is adverse selection, cancel it; bidShown shows PLAN for a declared BID-BEHIND); bids, targets and sold keeps (CRD4, no lot or slot) carry the entry card.
 *   Noise guard: offers under NOISE_OFFER_GP total value collapse to one ignored line.
 *
 * Usage:
 *   node pipeline/commands/watch-positions.mjs                       # every position: held lots + active offers
 *   node pipeline/commands/watch-positions.mjs "Crystal seed" 23959  # also watch these target items (buy-side)
 *   node pipeline/commands/watch-positions.mjs --targets-only "Ranarr weed"   # skip held+offers, watch only these
 *   node pipeline/commands/watch-positions.mjs --cycle              # Chunk 4: adaptive per-item cycle-expectation notes (INFORM-ONLY; opt-in, additive)
 * Every run syncs fills first, unconditionally — local/zero-git, never blocks the pass on failure.
 * `--sync` still parses (harmless no-op) for any external caller that still passes it.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runLocalSync } from '../lib/reconstruct/sync-invoke.mjs';   // AR1 — the ONE shared "always sync first" (SY1) invocation
import { renderReport } from '../lib/render/render.mjs';   // VZ1 (PLAN-VIZ-LAYER) — the ONE render layer; this output pass builds a report object and prints renderReport(buildWatchReport(...))
import { writeLastReport } from '../lib/render/cli.mjs';   // AO1 — agent-readable last-report dump (pipeline/.cache/last-report/watch.json)
import { computeQuote, breakEven, momVerdict, offerVerdict, isBigTicketUnit, isBigTicketLot,
  diurnalRead, phase, underwaterHours, isOvernightNow, pressureText,
  quoteCells as canonicalQuoteCells, cellText, FRESH_HOURS } from '../../js/quotecore.js';   // VZ2b — the ONE canonical table-v2 cell format for the watch Quick/Optimistic cells
import { fmtP, fmt } from '../../js/money-format.js';
import { briefLine } from '../../js/watchcore.js';   // --brief compact book: format owned by the script
import { renderHeldVerdict, pathsStage, renderPathLine, rawHeldToken, heldDisplay, staleBookBanner, heldCause, abortOf, thesisDiurnalExit } from '../lib/market/item-context.mjs';   // P0 — the ONE shared held-verdict renderer (verbose mode = this surface); P4b — path stage + shared dominant-path line; VN-1 — persistence-gated display layer
import { loadIgnored } from '../lib/ignored.mjs';   // MERCH-book quarantine (farming/loot) for the live-offer view
import { loadWatchlistIds } from '../lib/config/watchlist.mjs';
import { loadMapping, loadGuide, fetchItemInputs, loadSnapshot, vol24FromInputs, loadDaily } from '../lib/market/marketfetch.mjs';   // vol24FromInputs (PLAN-VOL24) — corrected per-item rolling-24h volume off the in-hand ts1h
import { readOpenPositions } from '../lib/reconstruct/positions.mjs';
import { readExchangeLog, activeOffers, restartBlindSuspects, restingAge, readOwnBook, LOG_DIR } from '../lib/reconstruct/offers.mjs';
import { readLiveState } from '../lib/live/runelite-state.mjs';
import { mergeSlotOffers, slotViewLines, placedAcrossWipes } from '../lib/live/slotmerge.mjs';
import { logSuggestions, suggestionEntry, asymShadow, windowExitShadow } from '../lib/render/suggestlog.mjs';
import { windowStats, quantLow, quantHigh, touchedDays, reachedDays, recencySplit, RECENT_NIGHTS, hourProfile, deriveDiurnalRange, diurnalTimedLap, asymPair, askExitRead, askReachDecayNote, reachMarginTrigger } from '../../js/windowread.mjs';
import { estimatePair, asymEstimate, estConfLean, dayHighFrom5m, SELL_TOP_MODELS } from '../lib/signal/estimators.mjs';   // RC-S1 (PLAN-REACHABILITY-CONSOLIDATION): the reachRelief-family estSell + asym pair, co-logged for the head-to-head; PC3 — SELL_TOP_MODELS validates --est-sell
import { FLIP_NICHES } from '../../js/flip-niches.mjs';   // RC-S1: the neutral band thesis for the held-lot est/asym shadow (same convention as quote-items --positions)
import { blindWarningLine } from '../lib/reconstruct/logblind.mjs'; // LH2 restart-blindness header line
import { paceRows, appendPaceLedger } from '../lib/timing/paceledger.mjs';   // PX5 forward pace ledger (inputs only)
import { reachRelief, askReachFactor } from '../lib/signal/estimators.mjs'; // PLAN-LIQUIDITY-REACH: size/liquidity-conditioned ask-reach relief on a held lot
import { resolve, loadPipelineConfig } from '../lib/market/compose.mjs';   // PC1 — the flag>config>default precedence resolver (routes --est-sell here)
import { loadState, saveState, computeDeltas, advanceState, convictionGate, undeclaredPrompt, ALERT_PERSIST_MS, marginBudgetNote } from '../lib/thesis/watchstate.mjs'; // V1 cross-pass memory + V4/V7 conviction gating; PB-COPILOT-1 margin-reduction budget
import { cycleTick, cycleNoteLines } from '../lib/timing/cyclewatch.mjs'; // PLAN-OSCILLATION-CYCLE Chunk 4 — the opt-in (--cycle) adaptive cycle-expectation loop (INFORM-ONLY, ALERTS-never-places)
import { driftExitFrom } from '../../js/forecast.mjs'; // Chunk 1/2 — the forecast trough/peak prior the cycle loop tracks
import { structuralSupport, SUPPORT_LOOKBACK_DAYS } from '../lib/signal/levels.mjs';   // V2 support (description only)
import { contextBlock, formatContextBlock } from '../lib/signal/context-block.mjs';
import { open as openArchive } from '../lib/market/archive.mjs';
import { recent5m, usualBuyer, firstAsk, bidCeiling, LOWER_STEP } from '../lib/market/levelvol.mjs';
import { zoneAt } from './build-price-card.mjs';
import { readCard } from '../lib/market/pricecard-cache.mjs';
import { verifyBlock } from './verify-pick.mjs';
import { readIndex } from '../lib/market/classindex.mjs';
import { heldNoteBlock, heldListAt, frameListAt, formatReachMargin, floorCeilingNote } from '../lib/render/emit.mjs';
import { exitCard, formatExitCard, weekInputs, entryCardFor, formatEntryCard, entryNote, loadScanDigest, reverseTag } from '../lib/market/held-exit.mjs';
import { loadPlanRecords, reversePlans, loadBookLegs } from '../lib/thesis/plan-record.mjs';
import { daysPending } from '../../js/reverseflip.mjs';
import { lotPrice } from '../lib/render/plan.mjs';   // V5 standardized per-held emit contract
import { positionsLane, laneWarningLines, laneEntryFor } from '../lib/market/strategy-lane.mjs';
import { askReachDecay, hoursUnderProfile, fadeMinGp, FADE_MIN_HOURS } from '../lib/market/hourly-lmh.mjs';   // HF2 (PLAN-HOLD-FADE-ALERT) — the hours-under-profile half of the FADE read
import { recoveryRead, recoveryLine, recoveryTrigger } from '../lib/signal/recovery.mjs';   // V6 advisory recover-vs-drop forecast
import { freedCapital } from '../lib/capital/freed-capital.mjs';   // V6 companion — freed-capital redeploy prompt
import { bookUtilization, totalCapital } from '../lib/capital/capital-utilization.mjs';   // YV1 (#3) — working-vs-parked capital line
import { loadHoldings, holdingsLines } from '../lib/live/holdings.mjs';
import { printAtOffer, printAtOfferNote } from '../lib/live/printfill.mjs';
import { competition, competitionLine } from '../lib/market/competition.mjs';
import { buysByItem, limitWindow } from '../lib/capital/limits.mjs';
import { loadDerivedCash } from '../lib/capital/derive-cash-tiers.mjs';    // total-capital: DERIVED idle-cash denominator (derive-cash.mjs anchor + log flow)
import { loadThesis, pruneThesis, thesisLine } from '../lib/thesis/sessionthesis.mjs';   // YT1 (#4) — read-only session-thesis reminder
import { loadHoldThesis, pruneHoldThesis, thesisFor, episodeThesis } from '../lib/thesis/holdthesis.mjs';   // TG1 — read-only declared-hold-thesis store (gates the expected-underwater headline)
import { ownFillRow, ownFillNote, ownOfferPrint, ownPaceSkip, OWN_BID_BLIND } from '../lib/thesis/ownfill.mjs';   // BT18, BT22
import { loadBidThesis, pruneBidThesis } from '../lib/thesis/bidthesis.mjs';
import { staleBidNotes } from '../lib/signal/stalebid.mjs';
import { watchPaceBlock } from '../lib/loop/tick.mjs';
import { loadGuideHistory, guideUpdates, guideAnchorModel, guideAnchorLine } from '../lib/market/guideanchor.mjs';   // YP1 (#2) advisory guide re-anchor line

const HERE = path.dirname(fileURLToPath(import.meta.url));
const POSITIONS = path.join(HERE, '..', '..', 'positions.json');
const FILLS = path.join(HERE, '..', '..', 'fills.json');
const GUIDE_HISTORY = path.join(HERE, '..', '.guide-history.jsonl'); // TRACKED change-only guide log (accruing record; kept OUTSIDE .cache/)
const WATCH_STATE = path.join(HERE, '..', '.cache', 'watch-state.json'); // gitignored, V1 cross-pass state (.cache/ ignored)
const CYCLE_WATCH = path.join(HERE, '..', '..', 'cycle-watch.json'); // gitignored repo-root sibling, Chunk 4 per-item cycle-expectation state (--cycle)
const THESIS_PATH = path.join(HERE, '..', '.cache', 'session-thesis.json'); // gitignored, YT1 session thesis (read-only here; declare-thesis.mjs writes)
const HOLD_THESIS_PATH = path.join(HERE, '..', '..', 'hold-thesis.json'); // TRACKED at repo root, TG1 declared-hold-thesis store (agent-written; read-only here)
const BID_THESIS_PATH = path.join(HERE, '..', '..', 'bid-thesis.json');

/* Append one line per watched item whose GE guide price CHANGED since the last logged value
   (first sighting logs too). Each line is an observed guide-update event: pinning WHEN an
   item's ~daily guide refresh lands + its magnitude is the raw material for pricing around
   the guide-anchored buyer re-anchor. Local, best-effort, never throws. */
function logGuideChanges(items, guide) {
  try {
    const last = {};
    if (fs.existsSync(GUIDE_HISTORY)) {
      for (const line of fs.readFileSync(GUIDE_HISTORY, 'utf8').split('\n')) {
        if (!line.trim()) continue;
        try { const r = JSON.parse(line); last[r.id] = r.guide; } catch { /* skip bad line */ }
      }
    }
    const out = [];
    const seen = new Set();
    for (const it of items) {
      const g = guide[it.id];
      if (g == null || seen.has(it.id)) continue;
      seen.add(it.id);
      if (last[it.id] === g) continue;
      out.push(JSON.stringify({ ts: Math.floor(Date.now() / 1000), id: it.id, name: it.name, guide: g, prev: last[it.id] ?? null }));
    }
    if (out.length) fs.appendFileSync(GUIDE_HISTORY, out.join('\n') + '\n');
  } catch { /* observability only — never block a watch pass */ }
}

// ---------------------------------------------------------------------------
// CLASSIFICATION taxonomy — tunable named constants, NOT magic numbers.
// Boundaries are justified in pipeline/MONITORING.md ("Item-type classes"); the
// short version:
//   LIQUID_FLOOR_PER_DAY — two-sided daily volume below which a book is "thin"; steers poll CADENCE.
//     Same quantity/units/basis as the screen's FLOOR (volDay is vol24FromInputs-corrected at :447).
//     3,500, not the pre-vol24-correction 100: at that scale the thin branch was dead — 99.68% of
//     watch rows read liquid, so a thin big-ticket lot got the 15m glance instead of
//     THIN_BIG_TICKET_VOLATILE's 3m manage. Item-weighted p25 is 431/d.
//     Value is INSENSITIVE (population is bimodal, p25 431 → p50 73,877; anything in [1k, 40k]
//     partitions identically) — 3,500 just single-sources with FLOOR. Risk is ONE-WAY: it only polls
//     faster, so it cannot cause a missed action. n=26 items, distribution match, not calibrated.
//     Do NOT re-cite "100/d is codified in CLAUDE.md" — it is not. Different PURPOSE from the gate's
//     admission --floor justifies a different value, not a different SCALE.
//   BIG_TICKET_UNIT_GP — per-UNIT price at/above which a single unit is large capital, so a
//     drop is expensive per fill (bludgeon/lightbearer territory). Distinct from the chunk-6
//     BIG_TICKET_GP, which is a whole-LOT (qty×cost) capital-at-risk threshold — momVerdict
//     still uses that one; this one only steers cadence/class.
//   WIDE_SPREAD_PCT — (instabuy−instasell)/instasell at/above which the intraday band is wide
//     enough to be the edge (ladder the band). Tax is 2% on the sell, and CLAUDE.md wants
//     meaningfully >~0.5% AFTER tax → ~3% gross spread is the smallest band worth scalping.
// ---------------------------------------------------------------------------
const LIQUID_FLOOR_PER_DAY = 3500;
const BIG_TICKET_UNIT_GP   = 1_000_000;
const WIDE_SPREAD_PCT      = 3;
// Offers/HELD LOTS below this TOTAL value (max × price, or qty × avgCost) are noise, not
// positions — collapsed to one ignored line so a stray 2k-gp supply order or a ×1 rune-drop
// loot lot never earns a verdict (the /positions skill's incidental-inventory rule, code-enforced
// for held lots rather than left as prose: three loot drops kept re-earning CUT-CANDIDATE/
// UNDERWATER headlines every pass). Applied to offers AND held lots;
// a WATCHLISTED item is NEVER filtered by value alone (it's deliberately tracked regardless of
// size — same exemption precedent as screen-flip-niches.mjs's held/watchlist rows).
const NOISE_OFFER_GP       = 100_000;

// Attention cadence (minutes) the /loop should re-check an item at. The loop runs at ONE
// interval; we recommend the TIGHTEST cadence across everything monitored so the most urgent
// item is polled often enough. 3/5/15, not the hair-trigger 1/2/3: a GE fill takes minutes→hours,
// not seconds, so tight is for actively MANAGING a live situation (a real breakdown/cut candidate
// you're watching resolve), not just "something's held."
const CADENCE_TIGHT = 3;   // actively managing: a live breakdown, or thin big-ticket volatile
const CADENCE_MED   = 5;   // active watch: ranging scalp, thin, or unconfirmed regime
const CADENCE_LOOSE = 15;  // glance: stable liquid narrow-band

// class -> {cadence, scalp(is market-making the playbook?), label}
const CLASSES = {
  FALLING:                    { cadence: CADENCE_TIGHT, scalp: false, label: 'FALLING' },
  THIN_BIG_TICKET_VOLATILE:   { cadence: CADENCE_TIGHT, scalp: false, label: 'THIN_BIG_TICKET_VOLATILE' },
  LIQUID_RANGING_WIDE:        { cadence: CADENCE_MED,   scalp: true,  label: 'LIQUID_RANGING_WIDE' },
  STABLE_LIQUID:              { cadence: CADENCE_LOOSE, scalp: false, label: 'STABLE_LIQUID' },
  THIN_OTHER:                 { cadence: CADENCE_MED,   scalp: false, label: 'THIN_OTHER' },
  UNKNOWN:                    { cadence: CADENCE_MED,   scalp: false, label: 'UNKNOWN' },
};

/* Assign an item TYPE from its quotecore row. Priority order matters: the hazard classes
   (live breakdown, thin-big-ticket) win first, and the scalp class is only reachable on a liquid,
   wide-band item with a readable, non-rising regime (a falling label does not exclude it). All inputs come from quotecore (regime/rising/falling/volDay/mom); no local math. */
function classify(row) {
  const unit = row.mid ?? row.quickBuy ?? row.quickSell ?? null;
  const liquid = row.volDay != null && row.volDay >= LIQUID_FLOOR_PER_DAY;
  const spreadPct = (row.quickBuy && row.quickSell != null)
    ? (row.quickSell - row.quickBuy) / row.quickBuy * 100 : null;
  // hazard first: a live 2h breakdown on a reliable quote. The multi-day falling label does not route here
  // (PLAN-REGIME-LABELS RL1: it predicts no worse entry or hold).
  if (row.mom === 'breakdown' && row.reliable) return 'FALLING';
  if (!liquid && unit != null && unit >= BIG_TICKET_UNIT_GP) return 'THIN_BIG_TICKET_VOLATILE';
  // scalp only on a liquid, wide-band item whose regime reads and is not rising
  if (liquid && row.regime && row.regime.ok && !row.rising && spreadPct != null && spreadPct >= WIDE_SPREAD_PCT)
    return 'LIQUID_RANGING_WIDE';
  if (liquid && row.regime && row.regime.ok) return 'STABLE_LIQUID';
  if (!liquid) return 'THIN_OTHER';
  return 'UNKNOWN'; // liquid but regime unconfirmed, or volume unknown
}


// --- WINDOW CONTEXT line (the ring lesson): the stateless 2h verdicts fire on a bid whose real
// question is time-of-day ("does this window print my level, and what does tomorrow recover to?")
// — evidence that would otherwise need a manual read-window-range.mjs call.
// This prints the same quantiles inline, scored over the COMING 8
// machine-local hours across the last 7 days. Same honesty bound as read-window-range.mjs:
// touched/reached ≠ filled, ~7 days is a small sample — context, never a verdict input.
const WINDOW_HOURS = 8;
const WINDOW_DAYS = 7;
function windowLine(ts1h, { bid = null, ask = null, compact = false, heldQty = null, volDay = null } = {}) {
  if (!ts1h || !ts1h.length) return null;
  const h = new Date().getHours();
  const wStart = h, wEnd = (h + WINDOW_HOURS) % 24;
  const stats = windowStats(ts1h, { nights: WINDOW_DAYS, wStart, wEnd });
  if (!stats) return null;
  const { lows, his } = stats;
  // (The DE3 depth-floor/pressure-reachable clause is gone — it was gated on the
  // retired --pressure-exit trial and died with it.)
  // recency-split guard: a ⚠ marker when the full touched/reached count is concentrated in an
  // older price regime (recent nights don't dip to the bid / reach the ask) — see windowread.mjs
  const stale = (side, level) => recencySplit(stats.days, side, level, RECENT_NIGHTS).staleOptimistic ? ' ⚠stale' : '';
  // PLAN-LIQUIDITY-REACH: the raw N/Md ask-reach count measures how OFTEN the band top prints, NOT whether
  // YOUR size clears there — on a deep book a lot that is a small fraction of daily flow realistically fills
  // a higher percentile than the flat count implies. reachRelief (js/estimators.mjs) softens the discount when
  // BOTH the book is liquid AND the lot is small vs flow (intendedUnits = the REAL held qty here, not a proxy).
  // Surface it only when it has an EFFECT (relief > 0 AND the raw reach is a discount) — lean discipline; a thin
  // book / large lot / absent inputs ⇒ relief 0 ⇒ the bare count stands (the mirage guard is untouched).
  const reliefSuffix = (askLevel) => {
    if (heldQty == null || volDay == null || !his.length) return '';
    const rel = reachRelief({ intendedUnits: heldQty, volDay });
    if (!(rel > 0)) return '';
    // RB-3 (PLAN-RECENCY-BASIS): score the relief note on the RECENT-3 basis, off the SAME recencySplit the
    // `⚠stale` marker two lines up already computes (zero new fetch). WHY: `⚠stale` and this note print
    // INCHES APART on one held-lot line — `⚠stale` says "recent nights don't reach the ask" while a
    // full-window `size-relieved fill ~N%` asserted a fill probability off the older regime. Two contradicting
    // recency reads on one line is exactly the defect this chunk removes. CONSEQUENCE, and it is correct:
    // on a RECOVERING item whose recent reach is already 3/3 the base factor is 1.0, relief has nothing left
    // to relieve, and the clause DISAPPEARS — there is no discount left to soften, so there is nothing to say.
    const rcAsk = recencySplit(stats.days, 'ask', askLevel, RECENT_NIGHTS);
    const aR = { reachedDays: reachedDays(his, askLevel), nDays: his.length, recentHit: rcAsk.recentHit, recentDays: rcAsk.recentDays };
    const base = askReachFactor(aR, 0, { prefer: 'recent' }), relieved = askReachFactor(aR, rel, { prefer: 'recent' });
    if (!(relieved > base)) return '';
    const pct = heldQty / volDay * 100;
    return ` · size-relieved fill ~${Math.round(relieved * 100)}% (${fmt(heldQty)}≈${pct < 0.1 ? '<0.1' : pct.toFixed(1)}% of ${fmt(volDay)}/d — deep book)`;
  };
  if (compact) { // one short clause for the notes list (same numbers, no label/caveat prose)
    if (bid != null && lows.length) return `bid ${fmtP(bid)} touched ${touchedDays(lows, bid)}/${lows.length}d${stale('bid', bid)}`;
    if (ask != null && his.length) return `ask ${fmtP(ask)} reached ${reachedDays(his, ask)}/${his.length}d${stale('ask', ask)}${reliefSuffix(ask)}`;
    if (his.length) return `${WINDOW_HOURS}h highs ~75% ${fmtP(quantHigh(his, 0.75))} / ~50% ${fmtP(quantHigh(his, 0.5))}`;
    return null;
  }
  const label = `next ${WINDOW_HOURS}h window (${String(wStart).padStart(2, '0')}–${String(wEnd).padStart(2, '0')}h × last ${stats.days.length}d)`;
  const bits = [];
  if (bid != null && lows.length)
    bits.push(`bid ${fmtP(bid)} touched ${touchedDays(lows, bid)}/${lows.length}d${stale('bid', bid)} · lows ~50% ${fmtP(quantLow(lows, 0.5))} / ~75% ${fmtP(quantLow(lows, 0.75))}`);
  if (ask != null && his.length)
    bits.push(`ask ${fmtP(ask)} reached ${reachedDays(his, ask)}/${his.length}d${stale('ask', ask)}${reliefSuffix(ask)}`);
  if (his.length)
    bits.push(`highs reached ~75% ${fmtP(quantHigh(his, 0.75))} / ~50% ${fmtP(quantHigh(his, 0.5))}`);
  if (!bits.length) return null;
  return `${label}: ${bits.join(' · ')}  (touched ≠ filled; small sample)`;
}

// --- V1 CROSS-PASS DELTA line (OUTPUT-ONLY temporal memory) ---------------------------------
// Renders the deltas from watchstate.computeDeltas() into one nested context line, e.g.
//   Δ instabuy -220k (5m) · mom clean→clean · 3rd pass underwater · band-top decaying 18.9m→18.8m
// Emitted ONLY when at least one signal is informative (a real Δ, a mom transition, ≥2 consecutive
// underwater passes, or a non-flat band-top drift) — a first-seen/reset pass or an all-quiet pass
// prints nothing. This changes NO verdict and raises NO alert; it is pure observability.
const ordinal = n => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
function deltaLine(d) {
  if (!d || d.firstSeen) return null;
  const informative = (d.instabuyDelta != null && d.instabuyDelta !== 0)
    || d.momChanged || d.passesUnderwater >= 2
    || (d.bandTopTrend && d.bandTopTrend !== 'flat');
  if (!informative) return null;
  const bits = [];
  if (d.instabuyDelta != null && d.instabuyDelta !== 0) {
    const g = d.gapMs != null ? ` (${Math.max(1, Math.round(d.gapMs / 60000))}m)` : '';
    bits.push(`Δ instabuy ${d.instabuyDelta > 0 ? '+' : ''}${fmtP(d.instabuyDelta)}${g}`);
  }
  if (d.momTransition) bits.push(`mom ${d.momTransition}`);
  if (d.passesUnderwater >= 2) bits.push(`${ordinal(d.passesUnderwater)} pass underwater`);
  if (d.bandTopTrend && d.bandTopTrend !== 'flat' && d.bandTopFrom != null)
    bits.push(`band-top ${d.bandTopTrend} ${fmtP(d.bandTopFrom)}→${fmtP(d.bandTopTo)}`);
  return bits.length ? bits.join(' · ') : null;
}

// --- V2 STRUCTURAL-SUPPORT line (OUTPUT-ONLY context) ---------------------------------------
// Recent daily lows → structural support, off the SAME 1h series the window line already uses
// (windowStats with a full-day window; no new fetch). Context on held rows; it drives NO verdict
// and raises NO alert.
function dayLowsFrom(ts1h) {
  if (!ts1h || !ts1h.length) return [];
  const stats = windowStats(ts1h, { nights: SUPPORT_LOOKBACK_DAYS, wStart: 0, wEnd: 0 }); // wStart==wEnd ⇒ full day
  if (!stats) return [];
  return stats.days.map(([, n]) => n.low).filter(v => v != null); // oldest→newest complete-day lows
}
export function supportLine(ts1h, live = null) {
  const support = structuralSupport(dayLowsFrom(ts1h));
  if (support == null) return null;
  return `support ${fmtP(support)}${live != null && live < support ? ' · live below it' : ''} (context — not a verdict)`;
}

// --- V6 RECOVERY-READ (ADVISORY, OUTPUT-ONLY — recover-vs-drop forecast) ---------------------
// COMPOSES signals momVerdict already computed (diurnal seasonal · regime/phase trend · underwater
// persistence · position vs the V2 support level) into a LEAN via the pure lib/recovery.mjs. It is
// NEVER a verdict/alert input — it surfaces a forecast line for the human/LLM; momVerdict's gates stay
// the mechanical backstop. No new fetch (reuses each item's already-fetched series).
// Support prefers the item's already-computed it._support (held rows); else derived from ts1h.
function recoveryReadFor(it) {
  const { row, be, ts5m, ts6h } = it;
  const regime = { label: row.regimeLabel, rising: row.rising, falling: row.falling };
  const diurnal = ts5m ? diurnalRead(ts5m) : null;
  const ph = ts6h ? phase(ts6h) : null;
  const uw = (ts5m && be != null) ? underwaterHours(ts5m, be) : null;
  const support = (it._support != null) ? it._support : structuralSupport(dayLowsFrom(it.ts1h));
  return recoveryRead({ diurnal, regime, phase: ph, underwater: uw, price: row.quickSell, support: support ?? null });
}


// --- ACTION line for a HELD lot. Sell-side framing is HONEST (clear-vs-hold), never
// "out-run the drop". momVerdict() (chunk 6) runs FIRST so a
// 2h breakdown escalates before the lagging multi-day regime confirms.
// P0: the prose is now the SHARED renderer (renderHeldVerdict verbose) in pipeline/lib/item-context.mjs —
// the ONE home quote-items.mjs --positions renders from too, so the two surfaces can't disagree on a held
// verdict. Output is byte-identical to the pre-P0 inline heldAction() (same mv, same strings). The
// caller passes the ALREADY-computed mv (off lotCtxOf(it)) via a minimal ctx so nothing recomputes.
// VN-1: the caller also passes the persistence-gated display read (it._display) so the note's
// verdict line renders the SAME label as the table cell (RC4 — the two can never disagree).
function heldAction(row, be, lotValue, ts5m, mv, display = null, thesis = null, lotCtx = null) {
  return renderHeldVerdict({ market: { row }, intraday: { ts5m }, position: { be, lotValue, mv, display, thesis, lotCtx } }, { mode: 'verbose' });
}

// --- ACTION line for a WATCHED (not held) target. Buy-side, with the scalp entry gated.
function targetAction(row, cls, be) {
  if (cls === 'FALLING') return `SKIP — 2h breakdown; don't buy into a live drop.`;
  if (row.quickBuy == null) return `NO QUOTE — skip.`;
  if (cls === 'LIQUID_RANGING_WIDE') {
    const exit = row.optSell != null ? fmtP(row.optSell) : 'the band top';
    return `SCALP-BUY @ ${fmtP(row.optBuy)} (band low); set the EXIT AT ENTRY → sell @ ${exit}. Don't leave a stranded ask if the band shifts.`;
  }
  const lowBid = row.optBuy != null && row.optBuy < row.quickBuy;
  const asel = lowBid ? ` (adverse-selection: a fill at ${fmtP(row.optBuy)} likely means it dropped to you — confirm exit margin)` : '';
  return `BUY @ ${fmtP(row.quickBuy)} now / ${fmtP(row.optBuy)} patient${asel}. Set the exit ≥ break-even ${fmtP(be)} at entry.`;
}

// --- ACTION line for an ACTIVE BID (resting buy offer). The hazard case is a fill you no
// longer want: a bid filling into a 2h breakdown IS adverse selection — the market
// dropped to meet you. Everything else is placement feedback (behind the band / inside / crossing).
export function bidAction(row, off, pathCtx) {
  const filled = `${off.qty}/${fmt(off.max)} filled`;
  // decision via the SHARED offerVerdict (js/quotecore.js) so the console and the app Watch tab
  // can never disagree on a bid's state; the strings below are watch-positions.mjs's own (byte-identical).
  // P5: pathCtx (a declared scalp/value-hold thesis, or null) makes CANCEL-BID PATH-AWARE — a
  // deliberate thesis expects a soft tape, so it cancels on its own tripwire.
  switch (offerVerdict(row, off.offer, pathCtx)) {
    case 'CANCEL-BID':
      return `CANCEL-BID — ${pathCtx ? `${(typeof pathCtx==='object'?pathCtx.path:pathCtx)} tripwire hit (${row.mom==='breakdown'?'2h breakdown':'floor break'})` : '2h breakdown'}; a fill at ${fmtP(off.offer)} means the market dropped to meet you. Cancel unless you are deliberately pricing the fall.`;
    case 'NO-QUOTE':
      return `NO QUOTE — can't judge the bid; leave it and re-check at a liquid window.`;
    case 'CROSSING':
      return `CROSSING (${filled}) — bid ${fmtP(off.offer)} ≥ live instasell ${fmtP(row.quickBuy)}; expect fills about now. Have the exit priced before they land.`;
    case 'BID-BEHIND':
      return `BID-BEHIND (${filled}) — bid ${fmtP(off.offer)} is below the 2h band low ${fmtP(row.optBuy)}${row.mom === 'breakup' ? ', and mom ↑ is moving the market further away' : ''}; unlikely to fill soon. Never reprice up to chase it: name the next BUY-dip window (read-schedule.mjs -c).`;
    default:
      return `BID-OK (${filled}) — resting inside the band (${fmtP(row.optBuy)} band low · ${fmtP(row.quickBuy)} live)${row.mom === 'breakup' ? '; note mom ↑ — fills get less likely as it runs' : ''}. Patience is the plan.`;
  }
}

// CRD3: the bid's shown verdict and action. Under a declared override (the entry card's plan) BID-BEHIND is a line note,
// shown as PLAN; every other verdict, and every bid without one, is offerVerdict's own. raw is what the ledger logs.
export function bidShown(row, off, pathCtx, ec) {
  const raw = offerVerdict(row, off.offer, pathCtx);
  if (raw !== 'BID-BEHIND' || ec?.playbook !== 'override') return { raw, verdict: raw, action: bidAction(row, off, pathCtx) };
  return { raw, verdict: 'PLAN', action: `PLAN decides (declared override) — bid ${fmtP(off.offer)} is below the 2h band low ${fmtP(row.optBuy)} (a line note under the plan, not a verdict).` };
}

// The lower price for a 5-100m bid with nothing filled that no longer meets the scan's minimum, or null. Never a raise;
// a declared or Swing plan and a CANCEL-BID keep the bid's own line.
export function bidLower(row, off, pathCtx, ec, buyer) {
  if (off.qty > 0 || (ec && ec.playbook !== 'flip') || offerVerdict(row, off.offer, pathCtx) === 'CANCEL-BID') return null;
  const top = bidCeiling(off.offer, buyer);
  return top != null && off.offer - top >= LOWER_STEP * off.offer ? `lower to ${top.toLocaleString('en-US')} (buyers usually pay ${fmtP(buyer)}; above that the profit is under the scan minimum)` : null;
}

async function buildItem({ id, name, qty, avgCost, buyTs, fillTs = null, episodeTs, lots = null }, map, guide, ownBook = null) {
  const inp = await fetchItemInputs(id, { ts1h: true }); // ts1h feeds the window-context line
  // PLAN-VOL24: correct vol24 from the in-hand 1h series (rolling24, zero new fetch) — the /24h per-item
  // endpoint is unusable as a trailing-24h source (a complete UTC-day aggregate closing 0–24h before the
  // read; "~24–48h" is BULK's staleness, don't apply it here — see the marketfetch.mjs loadAll24hRolling
  // ONE HOME block); degrades to the warm bulk /24h file or null (fetchItemInputs).
  // Reassigned so Vol/d + pressure read the corrected value; computeQuote untouched.
  const _cv = vol24FromInputs(inp); inp.vol24 = _cv.vol24;
  const held = qty != null;
  const raw = computeQuote({ ...inp, guide: guide[id] ?? null, limit: map.byId[id]?.limit ?? null, held, asked: true });
  const own = ownOfferPrint(id, { low: raw.quickBuy, high: raw.quickSell }, ownBook);
  const filled = ownFillRow(raw, held ? lots : null);
  const row = own ? { ...filled, ownOffer: own } : filled;
  const cls = classify(row);
  const meta = CLASSES[cls];
  const be = held ? breakEven(avgCost) : (row.quickBuy != null ? breakEven(row.quickBuy) : null);
  const lotValue = held ? qty * avgCost : null;
  // V3 lot-context: buyTs (oldest lot's buy time, unix s) enables the entry-age softening;
  // askFilling is set later in main() once the live asks are known (needs both this row + asks).
  return { id, name, qty, avgCost, buyTs: buyTs ?? null, fillTs: fillTs ?? buyTs ?? null, episodeTs: episodeTs ?? null, held, row, own, cls, meta, be, lotValue, ts5m: inp.ts5m, ts6h: inp.ts6h, ts1h: inp.ts1h, latest: inp.latest ?? null, askFilling: false };
}

// V3 lot-context for momVerdict's Gate-D softening — { buyTs, askFilling } off a built held item.
// Pure read; every held momVerdict call routes through this so the app/console share one lotCtx.
const lotCtxOf = it => ({ buyTs: it.fillTs ?? it.buyTs, askFilling: it.askFilling, askPrice: it.askPrice ?? null, abort: it._abort ?? null, firstAsk: it.firstAsk ?? null });   // momVerdict's FRESH_HOURS reads the fill time

// A held item is an ALERT on a confirmed CLEAR, a NO-READ / DIURNAL / SHOCK verdict, or underwater
// (instabuy < break-even); CUT is a line verdict, never an alert. Reuses momVerdict. BT1: every alert ends `· cause: <gate>`, its one firing gate; the support level is the
// held note's own context line, never an alert suffix.

// BT3: the once-per-episode suffix on an undeclared big-ticket lot. The abort level is the agent's proposal, Ben's call.
export const undeclaredStem = name => ` · undeclared — node pipeline/commands/declare-thesis.mjs set "${name}" "<plan>" --path <key> --tripwire <abort gp> --exit <gp> --until <YYYY-MM-DD>`;

// A suffix rides the RENDERED line, never the verdict string briefDot and verdict matchers read.
export const withSuffix = (lines, suffix) => suffix ? [lines[0] + suffix, ...lines.slice(1)] : lines;
export const briefRowLines = rows => rows.map(r => briefLine(r) + (r.suffix || ''));

// The note/brief sell price before the exit card: the same lotPrice the plan line prints (one price per lot).
export function heldSellAt(it, mv) {
  return lotPrice({ display: it._display, verdictText: rawHeldToken(it.row, it.be, mv), be: it.be,
    listAt: heldListAt(it.row, it.be, mv), holdListAt: heldListAt(it.row, it.be, null), firstAsk: it.firstAsk ?? null });
}

/* The exit card for one held lot on this surface; quote-items.mjs positionExitCard is its twin (same card, same lot). */
export const watchExitCard = (it, { be, row, verdictListAt, daily, nowMs }) => exitCard({ avgCost: it.avgCost, be, row, verdictListAt,
  thesis: it._thesis, planInForce: !!(it._display && it._display.frame), swing: it._swing ?? null, ts1h: it.ts1h, ...weekInputs(daily), nowMs });

export function heldAlert(it) {
  const a = heldAlertCore(it);
  return a ? { level: a.level, cause: a.cause, msg: `${a.msg} · cause: ${a.cause}` } : null;
}

const ownNotes = it => ['bid', 'ask'].filter(s => it.own && it.own[s]).map(s => `    ⚠ ${it.own[s].text}${s === 'bid' ? ` · ${OWN_BID_BLIND}` : ''}`);

function heldAlertCore(it) {
  const { row, be, lotValue, ts5m, name, gate } = it;
  const instabuy = row.quickSell;
  const mv = momVerdict(row, be, lotValue, ts5m, undefined, lotCtxOf(it));
  const cause = heldCause(mv);
  if (mv) {
    // CUT and LIST-TO-CLEAR are verdicts on the lot's line, never headlines (unmeasured or null as alerts).
    if (mv.action === 'CUT' || mv.action === 'HOLD_WAIT') return null;
    {
      if (mv.action === 'NO_READ') {
        // VN-1 (RC3): a NO-READ against an established display incumbent is a feed artifact, not
        // news — demoted to the "(read unreliable this pass)" note on the label; no headline.
        if (it._display && it._display.unreliableThisPass) return null;
        return { level: 'NO-READ', cause, msg: `NO-READ ${name} (${row.reliableReason}) — can't price a decision off this quote. Keep any ask ≥ break-even ${fmtP(be)}; re-check at a liquid window.` };
      }
      if (mv.action === 'DIURNAL_WATCH')
        return { level: 'DIURNAL', cause, msg: `DIURNAL-WATCH ${name} — underwater at a quiet hour that recovered yesterday. Hold ≥ break-even ${fmtP(be)}; don't cut into the trough.` };
      if (mv.action === 'SHOCK_WATCH')
        return { level: 'SHOCK', cause, msg: `SHOCK-WATCH ${name} @ ${fmtP(mv.listAt)} — one-off shock, not a bleed; hold one more cycle.` };
    }
  }
  // TG1: a thesis-armed lot is expected-underwater above its declared tripwire: no UNDERWATER headline.
  if (gate && gate.armed && gate.reason === 'thesis-armed') return null;
  // VN-3 (F2): inside the break-even dead-band the HOLD↔UNDERWATER flip is noise — the display
  // reads PARKED and the ungated UNDERWATER headline is suppressed.
  if (it._display && it._display.parked) return null;
  const fillTs = it.fillTs ?? it.buyTs;
  if (fillTs != null && Date.now() - fillTs * 1000 < FRESH_HOURS * 3600_000) return null;   // a fresh fill is underwater by construction
  if (instabuy != null && be != null && instabuy < be && !(it.own && it.own.ask))
    return { level: 'UNDERWATER', cause: 'underwater', msg: `UNDERWATER ${name} — live sell ${fmtP(instabuy)} < break-even ${fmtP(be)}. List at break-even or better; cut on a confirmed break, not the regime label.` };
  return null;
}

// --- HF2 (PLAN-HOLD-FADE-ALERT) FADE alert: the fade read PROMOTED from notes into `alerts` (the
// section the loop relay reads — R-HF-7), ADDITIVE beside heldAlert (an item can carry CUT and FADE
// the same pass). Fires on EITHER half (R-HF-3): hoursUnderProfile ≥ FADE_MIN_HOURS (measured —
// README's join-fade-outcomes.mjs entry; weakest on big-ticket, where the composite carries) OR
// reachMarginTrigger (the ⚠⚠ doctrine, computed where the big-ticket/watchlist reach read runs).
// Inform-level: never changes momVerdict, never gates/places; unfired halves are omitted, never "ok".
export function fadeAlert(it) {
  const f = it._fade;
  if (!f) return null;
  const hoursFired = f.hours != null && f.hours >= FADE_MIN_HOURS;
  if (!hoursFired) return null;   // the composite half measured null: it describes, never fires
  const sg = v => (v >= 0 ? '+' : '−') + fmt(Math.abs(Math.round(v)));
  const parts = [];
  if (f.maxDeficit != null)
    parts.push(`today's highs under the 7d profile ${f.hours}h (−${fmt(Math.round(f.maxDeficit))} gp)`);
  const rm = (f.trigger === true && f.rm) || {};   // clauses only off a FIRING composite — never narrate a quiet one as lagging

  if (rm.trend === 'fading' && rm.cushionFrom != null && rm.cushionTo != null)
    parts.push(`cushion ${sg(rm.cushionFrom)}→${sg(rm.cushionTo)} fading`);
  else if (rm.cushionNow != null && rm.cushionNow < 0)
    parts.push(`cushion ${sg(rm.cushionNow)} NEGATIVE`);
  if (rm.pace && rm.pace.onPace === false && rm.pace.gap != null) parts.push(`pace ${sg(rm.pace.gap)} lagging`);
  return { level: 'FADE', msg: `FADE ${it.name} — ${parts.join(' · ')}` };
}

// VZ1 (PLAN-VIZ-LAYER) — assemble the watch output pass into ONE plain report object (R4), rendered by
// render.mjs's renderReport. PURE: it takes ALREADY-computed, already-formatted pieces (the facts are
// in hand in main(); the capital/derived-cash math + fs stays there) and only decides section ORDER +
// the blank-line contract, so it is testable off fixtures with no live fetch. Byte-identical to the
// pre-VZ1 console.log sequence (pinned by pipeline/test/render.test.mjs). The alert items keep the
// pre-VZ1 {level, msg} shape here (VZ2a restructures them to render the verdict word from the shared
// display state); the table goes through mdTable via render.mjs (was a hand-built string at :1018);
// the local quoteCells cell format is UNCHANGED (VZ2b adopts the canonical composite cells).
export const quietLine = (headline, rel, alerts = [], post = []) => [`${headline} → ${rel}`, ...alerts.map(a => `  ⚠ ${a.msg}`), ...post.filter(Boolean)].join('\n');

export function buildWatchReport({
  generatedAt, headline, alerts = [],
  freedLine = null, blindLine = null,
  brief = false, briefLines = [],
  tableHeaders = null, tableRows = [], notes = [],
  summaryLines = [],
} = {}) {
  const sections = [{ type: 'headline', text: headline }];
  const pre = [];
  const post = [];
  if (freedLine) post.push(freedLine);
  if (blindLine) post.push(blindLine);
  sections.push({ type: 'alerts', pre, items: alerts, post });
  if (brief) {
    sections.push({ type: 'lines', lines: briefLines, blank: true });
    if (tableHeaders) sections.push({ type: 'table', headers: tableHeaders, rows: tableRows, print: false });
    if (notes.length) sections.push({ type: 'notes', items: notes, print: false });
  } else {
    sections.push({ type: 'table', headers: tableHeaders, rows: tableRows });
    if (notes.length) sections.push({ type: 'notes', items: notes });
  }
  sections.push({ type: 'lines', lines: summaryLines, blank: true });
  return { kind: 'watch', generatedAt, sections };
}

async function main() {
  const args = process.argv.slice(2);
  const TARGETS_ONLY = args.includes('--targets-only');
  const BRIEF = args.includes('--brief');   // compact one-line-per-item book (stable, script-owned format)
  if (args.includes('--dip')) { console.error('! --dip was DELETED 2026-11-30: the flush dip-buy loop failed its pre-registered gp test (pipeline/experiments/dl-flush-replay.mjs). Run without it.'); process.exit(1); }
  // PLAN-OSCILLATION-CYCLE Chunk 4 — the opt-in ADAPTIVE CYCLE loop. OFF by default and purely
  // ADDITIVE: when set, each held lot with a readable drift-adjusted prior gets a per-item cycle
  // expectation tracked across passes in cycle-watch.json (repo-root, gitignored) and a NESTED
  // `cycle — …` note is pushed AFTER the standard emit-contract block (never displaces a field, never
  // changes the table, verdict, alert, or any price). INFORM-ONLY; ALERTS-never-places. Without the
  // flag the output is byte-identical to today for every item (no cycle-watch load/save happens).
  const CYCLE = args.includes('--cycle');
  // PC3 — the SELL-TOP MODEL selection, routed through the shared flag>config>default resolver
  // (--est-sell=<name>, the `=value` form since targets are bare positionals). The PB4 pressure trial
  // (`--pressure-exit`, `--est-sell=pressure`) is RETIRED — join-exit-ev.mjs's
  // pre-registered criterion; a retired name fails registry validation below.
  if (args.some(a => a === '--pressure-exit' || a.startsWith('--pressure-exit='))) { console.error(`! --pressure-exit was RETIRED 2026-08-30 (join-exit-ev.mjs's pre-registered criterion: the pressure exit ask lost to the incumbents). The neutral reach-fold prices the sell leg.`); process.exit(1); }
  if (args.includes('--est-sell')) { console.error(`! --est-sell takes the =value form (--est-sell=reach-fold); a space-separated value is swallowed as an item target.`); process.exit(1); }
  const estSellArg = args.find(a => a.startsWith('--est-sell='));
  const SELL_MODEL = resolve('sellModel', {
    flag: estSellArg ? estSellArg.slice('--est-sell='.length).toLowerCase() : undefined,
    config: loadPipelineConfig().sellModel, fallback: 'reach-fold',
  }).active;
  if (!SELL_TOP_MODELS[SELL_MODEL]) { console.error(`! unknown --est-sell. Use one of: ${Object.keys(SELL_TOP_MODELS).join(', ')}. ('pressure' was retired from exit pricing 2026-08-30 — join-exit-ev.mjs.)`); process.exit(1); }
  // AO1 (default flipped post-review — see quote-items.mjs header for why): --verbose opts INTO the
  // markdown stdout; the report object is ALWAYS written to the last-report dump either way, and quiet
  // (the default) is what forces the JSON dump to be the actual read rather than an optional extra.
  const VERBOSE = args.includes('--verbose');
  const realLog = console.log;
  if (!VERBOSE) console.log = () => {};
  const tokens = args.filter(a => !a.startsWith('--'));

  // ALWAYS sync first, never opt-in: "run sync-fills before every read" as doctrine is a thing an
  // agent forgets, and a real position (anglerfish) closed unnoticed as a result — see the anchor
  // incident in CHANGELOG. Runs sync-fills.mjs as a child; NEVER blocks the watch pass on failure (a
  // network/git hiccup must not stop monitoring). The bare (no --publish) call is LOCAL/ZERO-GIT
  // (FILLS-PIPELINE §12) — no commit/push here, so there is nothing to gate behind a flag. Quiet: only
  // the sync's summary line is surfaced. `--sync` is a harmless no-op alias for any external caller.
  runLocalSync({ offBookNote: 'watching off the current book' });   // AR1: the ONE shared invocation

  const map = await loadMapping();
  const guide = await loadGuide();

  // P0: passive Tier-1 accrual — one loadSnapshot() per pass appends the current complete bulk /5m
  // and /1h buckets to the SQLite archive (check-before-fetch, so a fast loop re-entering the same 5m
  // window does zero extra network). watch-positions.mjs + quote-items.mjs are loadSnapshot's first consumers; the
  // running loop is how P6's broad intraday history accrues. budgetIds:[] → NO per-item fan-out: the
  // per-item reads below keep their exact live fetch semantics (fetchItemInputs). Guarded so an
  // archive/sqlite failure can never break a watch pass.
  try { const snap = await loadSnapshot({ budgetIds: [] }); snap.archive.close(); } catch { /* archive accrual is best-effort — never block a pass */ }

  // held items from positions.json (grouped at weighted-avg cost) unless --targets-only.
  // Incidental-inventory filter (code-enforced rather than left as /positions skill prose — as prose,
  // a tiny loot lot like a ×1 rune drop kept re-earning a CUT-CANDIDATE/UNDERWATER headline every
  // single pass): a lot worth < NOISE_OFFER_GP and NOT on the watchlist never
  // becomes a held item at all — no table row, no alert, no verdict. Collapsed into one summary
  // line instead (below, near the other footer notes).
  const heldSpecs = [];
  const incidentalNames = [];
  let posAge = null;
  if (!TARGETS_ONLY) {
    const { groups, ageMin, err } = readOpenPositions(POSITIONS, { fillsPath: FILLS });
    if (err) { console.error('cannot read positions.json: ' + err); }
    else {
      posAge = ageMin;
      const watchlistIds = loadWatchlistIds({ map, tolerant: true });
      for (const { itemId, qty, avgCost, buyTs, fillTs, episodeTs, lots } of groups) {
        const name = map.byId[itemId]?.name || ('#' + itemId);
        if (qty * avgCost < NOISE_OFFER_GP && !watchlistIds.has(itemId)) { incidentalNames.push(name); continue; }
        heldSpecs.push({ id: itemId, name, qty, avgCost, buyTs, fillTs, episodeTs, lots });
      }
    }
  }

  // active offers from the live exchange log (the other half of the position set).
  // Degrades gracefully: no log dir (other machine) → note it and watch held lots only.
  let asks = [], bids = [], noise = [], offersInfo = null;
  let suspectAsks = [], suspectBids = [];   // LH2.4: restart-blindness wipes — never merged into asks/bids
  let slotView = null, logRows = [];   // LS3: the RuneLite slot file where it is newer than the log
  if (!TARGETS_ONLY) {
    try {
      const { rows, staleMin, lastLog } = readExchangeLog();
      logRows = rows;
      offersInfo = { staleMin, lastLog };
      const ignoreCfgLocal = loadIgnored(path.join(HERE, '..', '..'));
      let profile = null;
      try { profile = readLiveState(path.dirname(LOG_DIR)).profile; } catch { /* no slot file → log only */ }
      slotView = mergeSlotOffers(activeOffers(rows, ignoreCfgLocal), rows, profile, { ignoredCfg: ignoreCfgLocal });
      for (const o of slotView.offers) {   // quarantine farm/loot offers (ignored-items.json)
        if (o.max * o.offer < NOISE_OFFER_GP) { noise.push(o); continue; }
        (o.state === 'BUYING' ? bids : asks).push(o);
      }
      // LH2.4: a held lot's ask/bid that vanished in a mass log reset (not a real cancel) reads as
      // "NOT LISTED" below otherwise — a false exit-discipline nudge to relist a lot that's still
      // resting in-game. Kept in SEPARATE arrays, never folded into asks/bids (those stay "confirmed").
      for (const o of restartBlindSuspects(rows, ignoreCfgLocal)) if (!slotView.decided.has(o.slot) && !slotView.offers.some(a => a.slot === o.slot)) (o.state === 'BUYING' ? suspectBids : suspectAsks).push(o);
    } catch (e) { offersInfo = { err: (e && e.message) || String(e) }; }
  }

  const paceBlock = (items, lots, alerts, cadence, alertKeys = []) => (TARGETS_ONLY ? {}
    : { pace: watchPaceBlock({ items, lots, alerts, alertKeys, cadence, bids, others: [...asks, ...suspectAsks, ...suspectBids] }) });

  // target items from CLI (buy-side watch)
  const targetSpecs = [];
  for (const t of tokens) {
    const hit = map.resolve(t);
    if (!hit) { console.error(`! no item named "${t}" — skipping`); continue; }
    if (heldSpecs.some(h => h.id === hit.id)) continue; // already covered as a held lot
    targetSpecs.push({ id: hit.id, name: hit.name });
  }
  // bid items get a market read of their own (skip ones already held/targeted — those rows cover it)
  const bidSpecs = [];
  for (const b of bids) {
    if (heldSpecs.some(h => h.id === b.item) || targetSpecs.some(t => t.id === b.item)) continue;
    if (bidSpecs.some(s => s.id === b.item)) { bidSpecs.find(s => s.id === b.item).offers.push(b); continue; }
    bidSpecs.push({ id: b.item, name: map.byId[b.item]?.name || ('#' + b.item), offers: [b] });
  }

  // CRD4 (backlog SM2): sold keeps awaiting rebuy (declared cycles and positions.json shorts) own no lot or slot; each gets the Reverse entry card.
  const legs = TARGETS_ONLY ? null : loadBookLegs(POSITIONS);
  const soldKeeps = TARGETS_ONLY ? [] : reversePlans(loadPlanRecords(), legs.shorts, { nameOf: id => map.byId[id]?.name || ('#' + id), closed: legs.closed });
  if (!heldSpecs.length && !targetSpecs.length && !bidSpecs.length && !asks.length && !soldKeeps.length) {
    // TERMINAL-STATE EMISSION, same contract as quote-items.mjs's finishEarly (its header has the full
    // reasoning): bare console.log is stubbed under the quiet default, so returning here printed ZERO
    // BYTES and left last-report/watch.json holding an OLDER pass an agent reads as current.
    let msg = 'Nothing to watch — no open positions, no active GE offers, and no target items passed.';
    if (noise.length) msg += `
(noise ignored: ${noise.length} offer(s) under ${fmtP(NOISE_OFFER_GP)} total)`;
    const report = buildWatchReport({
      generatedAt: new Date().toISOString(), headline: msg,
      alerts: [], tableHeaders: [], tableRows: [], notes: [], summaryLines: [],
    });
    console.log(renderReport(report));
    const rel = writeLastReport('watch', report, paceBlock([], 0, 0, null));
    if (!VERBOSE) realLog(`${msg} → ${rel}`);
    return;
  }

  const fileBook = readOwnBook(path.join(HERE, '..', '..'));
  const ownBook = offersInfo && !offersInfo.err ? { ...fileBook,
    offers: [...asks, ...bids, ...noise, ...suspectAsks, ...suspectBids].map(o => ({ side: o.state === 'BUYING' ? 'buy' : 'sell', itemId: o.item, price: o.offer })) } : fileBook;
  const held = [];
  for (const s of heldSpecs) held.push(await buildItem(s, map, guide, ownBook));
  // V3 askFilling: the held lot's own ask is actively transacting ABOVE the clear price. Simple,
  // honest heuristic (no cross-pass state) — an active SELLING offer on the item with filled units
  // (qty>0) priced above the live instabuy (row.quickSell). Feeds momVerdict's Gate-D fill-progress
  // softening: an ask filling above the clear beats repricing down.
  for (const it of held) {
    const ask = asks.find(a => a.item === it.id);
    it.askPrice = ask ? ask.offer : null;
    it.askFilling = !!(ask && ask.qty > 0 && it.row.quickSell != null && ask.offer > it.row.quickSell);
  }
  if (!TARGETS_ONLY) appendPaceLedger(paceRows({ held, offers: [...asks, ...bids, ...noise] }));   // PX5: inputs only, nothing printed

  // V1/V4 cross-pass memory + CONVICTION GATING — computed HERE (before the headline) so each held
  // item carries its arm-then-confirm decision (it.gate) into both the alert list and the notes.
  // Load the prior pass's state (loadState degrades to {} on any failure — a state read must never
  // break a pass), compute per-held deltas + the escalation decision, rebuild state fresh from THIS
  // pass (so vanished positions drop out), and save at pass end. now = ms; guarded per item.
  const nowMs = Date.now(), priceCard = readCard({ now: nowMs }), classIndex = readIndex({ now: nowMs }), bidPairs = [];
  let arch5m = null; try { arch5m = openArchive(undefined, { readonly: true }); } catch { arch5m = null; }   // level depth reads the archive's 5m; best-effort
  const priorState = loadState(WATCH_STATE);
  // Chunk 4 (--cycle): the per-item cycle-expectation prior map + the fresh map rebuilt this pass.
  // Loaded ONLY under --cycle so the default path does zero extra IO and stays byte-identical.
  const cyclePrior = CYCLE ? loadState(CYCLE_WATCH) : {};
  const newCycleState = {};
  const thesisStore = pruneThesis(loadThesis(THESIS_PATH));   // YT1 (#4) read-only: the agent's recorded intent per lane
  const allPlans = loadHoldThesis(HOLD_THESIS_PATH), holdThesisStore = pruneHoldThesis(allPlans);   // TG1 read-only: agent-declared hold plans (gate the expected-underwater headline)
  const bidThesisStore = pruneBidThesis(loadBidThesis(BID_THESIS_PATH));
  const guideHist = loadGuideHistory(GUIDE_HISTORY);          // YP1 (#2) advisory: guide re-anchor history (gated → silent until it accrues)
  const newState = {};
  const lane = positionsLane({ groups: heldSpecs.map(s => ({ itemId: s.id, name: s.name, lots: s.lots })),
    bids: bids.map(b => ({ itemId: b.item, name: map.byId[b.item]?.name || ('#' + b.item), price: b.offer, placedMs: b.placedTs ?? null })),
    asks: [...asks, ...suspectAsks].map(a => ({ itemId: a.item, price: a.offer })), candidates: [...bidSpecs, ...targetSpecs].map(s => s.id), nowMs });
  for (const it of held) it._swing = lane.swing.get(it.id) ?? null;
  // CRD3: the entry card per resting bid and watched target; a Swing bid's rule note also reaches --brief (the loop) and quiet.
  const planRecords = loadPlanRecords(undefined, Math.floor(nowMs / 1000)), entryNotes = [], scanDigest = loadScanDigest();
  let fillEvents = null;
  const events = () => (fillEvents ??= (() => { try { return JSON.parse(fs.readFileSync(FILLS, 'utf8')).events || []; } catch { return []; } })());
  const entryOf = (it, off) => {
    const lim = map.byId[it.id]?.limit ?? null;
    const x = entryCardFor({ archive: arch5m, events: events(), records: planRecords, nowMs, scan: scanDigest }, { itemId: it.id, row: it.row, ts1h: it.ts1h, ts5m: it.ts5m, held: !!it.held, reverse: soldKeeps.find(k => k.id === it.id) ?? null,
      bid: off ? { price: off.offer, remaining: Math.max(0, (off.max || 0) - (off.qty || 0)) } : null,
      limitLeft: off || lim == null ? null : limitWindow({ buys: buysByItem(events()).get(it.id) || [], limit: lim, now: nowMs }).remaining,
      swing: laneEntryFor(lane, it.id, off ? off.offer : null), zone: off ? zoneAt(priceCard, 'buy', off.offer, it.ts5m, nowMs) : null });
    const n = entryNote(it.name, x, fmtP);
    if (n && !entryNotes.includes(`  ▣ ${n}`)) entryNotes.push(`  ▣ ${n}`);   // a sold keep's note once, however many bids carry its card
    return x;
  };
  const buyerOf = it => usualBuyer({ archive: arch5m, live5m: it.ts5m, events: events(), itemId: it.id, row: it.row, nowMs });
  for (const it of held) { const from = it.fillTs ?? it.buyTs;
    it.firstAsk = firstAsk({ row: it.row, unitCost: it.avgCost, be: it.be, buyer: buyerOf(it), ownAsk: [...asks, ...suspectAsks].find(a => a.item === it.id)?.offer ?? null, ageDays: from != null ? (nowMs / 1000 - from) / 86400 : null }); }
  const lowerNote = (it, off, ec) => { const low = bidLower(it.row, off, it._bidPathCtx, ec, buyerOf(it)), n = `  ▣ ${it.name} bid @ ${fmtP(off.offer)}: ${low}`;
    if (low && !entryNotes.includes(n)) entryNotes.push(n);
    return low; };
  const entryLines = x => formatEntryCard(x, fmtP).map(l => `    ${l}`);
  let daily = {};
  if (held.length) try { ({ series: daily } = await loadDaily(35, 6, { db: arch5m ?? undefined, noFetch: true })); } catch { daily = {}; }
  const wlWindow = loadWatchlistIds({ map, tolerant: true });   // WC1: big-ticket force-include (mirrors the incidental filter's watchlist test) for the window-clear rung shadow
  for (const it of held) {
    it.gate = { escalate: false, armed: false, reason: null };
    it._deltas = null; it._support = null; it._thesis = null; it._pathCtx = null; it._display = null; it._undeclared = null;
    it._estShadow = null; it._asymShadow = null; it._windowExit = null; it._reachRead = null;
    it._fade = null;   // HF2 (PLAN-HOLD-FADE-ALERT) — the per-lot FADE read {hours, maxDeficit, minGp, trigger, rm}
    it._cycle = null;   // Chunk 4 (--cycle): the per-item cycle-expectation tick result (null unless --cycle)
    // RC-S1 (PLAN-REACHABILITY-CONSOLIDATION): off the ALREADY-fetched ts1h (zero new fetch), guarded
    // separately from the gating try, this block computes the two reachability
    // estimators — the reachRelief-family estSell (estimatePair) and the fixed-quantile asym pair —
    // so the competing exit estimators co-log on THIS row (the head-to-head accrual surface). The
    // shadow est deliberately passes declaredExit:null so the scored number is the MODEL's intrinsic
    // ask (reachRelief's prediction), not the operator's declared plan; the declared exit is logged
    // separately via the thesis. Zero new fetch (reuses ts1h/ts5m). Inform-only — nothing rendered.
    try {
      const dayStats = windowStats(it.ts1h, { nights: 14, wStart: 0, wEnd: 0 });
      // HF2: the hours-under-profile half of the FADE read — every held lot, off the in-hand ts1h.
      const fadeRef = it.row.quickSell ?? it.avgCost ?? null;
      const hup = hoursUnderProfile(it.ts1h, { minGp: fadeMinGp(fadeRef) });
      it._fade = hup ? { hours: hup.hours, maxDeficit: hup.maxDeficit, minGp: hup.minGp, trigger: null, rm: null } : null;
      if (dayStats) {
        const ap = asymPair(dayStats);
        const askRc = it.row.optSell != null ? recencySplit(dayStats.days, 'ask', it.row.optSell) : null;
        const bidRc = it.row.optBuy != null ? recencySplit(dayStats.days, 'bid', it.row.optBuy) : null;
        const askReach = (dayStats.his.length && it.row.optSell != null)
          ? { reachedDays: reachedDays(dayStats.his, it.row.optSell), nDays: dayStats.his.length, recentHit: askRc?.recentHit, recentDays: askRc?.recentDays } : null;
        const bidReach = (dayStats.lows.length && it.row.optBuy != null)
          ? { reachedDays: touchedDays(dayStats.lows, it.row.optBuy), nDays: dayStats.lows.length, recentHit: bidRc?.recentHit, recentDays: bidRc?.recentDays } : null;
        // DT3: one lap supplies dr.bid/dr.ask/dr.peakWindow (shadow log + windowExit record) and .profile.
        const lap = diurnalTimedLap(it.ts1h, { nights: 14, liveLo: it.row.quickBuy ?? null, liveHi: it.row.quickSell ?? null });
        const dr = lap.degraded ? null : lap;
        const estBase = {
          bidReach, askReach,
          diurnal: dr ? { bid: dr.bid, ask: dr.ask } : null,
          asym: ap, dayHigh: dayHighFrom5m(it.ts5m),
          intendedUnits: it.qty,
        };
        // NEUTRAL shadow (declaredExit:null → the model's intrinsic ask) — the retro co-log scores this.
        it._estShadow = estimatePair(FLIP_NICHES.band, it.row, { ...estBase, declaredExit: null });
        it._asymShadow = ap ? asymEstimate(FLIP_NICHES.band, it.row, ap) : null;
        // WC1 (PLAN-WINDOW-CLEAR-OUTCOMES): the window-clear ask-RUNG forward record for a BIG-TICKET held
        // lot (lotValue ≥ BIG_TICKET_GP or a watchlist member — the same force-include the incidental filter
        // uses). Records the surfaced rung (declared exit ?? optSell) + the diurnal peak window it targets +
        // both reach signals via the SHARED askExitRead (zero new fetch — reuses dayStats/dr). HONESTY (WC1
        // core item 5): the 5m grain is null here — watch keeps no 14-night 5m archive open this pass, so
        // fiveReach is honestly null, never faked; quote --positions carries the 5m grain. The shadow log
        // is inform-only; the reachRead line below renders on the held note block.
        if (it.lotValue != null && (isBigTicketLot(it.lotValue) || wlWindow.has(it.id))) {
          const list = (episodeThesis(holdThesisStore, it.id, it.episodeTs)?.exitPrice ?? null) ?? (it.row.optSell ?? null);
          // profile off the in-hand lap + stale-guarded live (quote-items' shape) so the pace read runs here too
          const aerLive = { lo: it.row.quickBuy ?? null, hi: it.row.quickSell ?? null,
            staleLo: !!it.row.quickStale?.buy, staleHi: !!it.row.quickStale?.sell,
            loAgeMin: it.row.quoteAgeMin?.buy ?? null, hiAgeMin: it.row.quoteAgeMin?.sell ?? null };
          const aer = askExitRead(dayStats, { ask: list, stats5m: null, profile: dr ? dr.profile : null, live: aerLive });
          it._windowExit = windowExitShadow(aer, {
            list, live: it.row.quickSell ?? null,
            peakWindow: (dr && dr.peakWindow) ? [dr.peakWindow.startH, dr.peakWindow.endH] : null,
          });
          const askRm = aer && aer.ask && aer.ask.reachMargin;
          const ownAsk = ownPaceSkip(it.own, askRm);
          const reachBits = [formatReachMargin(askRm),
            askReachDecayNote(askReachDecay(it.ts1h, { days: 3, ask: list }), { ask: list, fmt })].filter(Boolean);
          it._reachRead = reachBits.length ? `reach: ${reachBits.join(' · ')}` : null;
          // HF2: the composite half — the shared reachMarginTrigger, computed where aer exists.
          const fadeRm = aer && aer.ask ? aer.ask.reachMargin : null;
          const rawTrig = reachMarginTrigger(fadeRm), fadeTrig = ownAsk && rawTrig === true ? null : rawTrig;
          if (!it._fade) it._fade = { hours: null, maxDeficit: null, minGp: null, trigger: null, rm: null };
          it._fade.trigger = fadeTrig; it._fade.rm = fadeRm || null;
        }
      }
    } catch { /* inform-only — never block a pass */ }
    it._abort = abortOf(episodeThesis(allPlans, it.id, it.episodeTs));
    try {
      const key = 'held:' + it.id;
      const support = structuralSupport(dayLowsFrom(it.ts1h));
      // PB-COPILOT-1: the resting ask price feeds the margin-reduction-budget tracker (advanceState) —
      // a restart-blind suspect ask counts too (it's still the price you're chasing down from).
      const restingAsk = (asks.find(a => a.item === it.id) || suspectAsks.find(a => a.item === it.id) || {}).offer ?? null;
      const cur = { identity: `hld:${it.qty}:${Math.round(it.avgCost)}`,
        instabuy: it.row.quickSell, mom: it.row.mom, bandTop: it.row.rawBandHi, breakEven: it.be, restingAsk };
      const d = computeDeltas(priorState[key], cur, nowMs);
      newState[key] = advanceState(priorState[key], cur, nowMs);
      it._deltas = d; it._support = support;
      it._thesis = episodeThesis(holdThesisStore, it.id, it.episodeTs);   // TG1: this lot's declared hold plan (or null)
      const mv = momVerdict(it.row, it.be, it.lotValue, it.ts5m, undefined, lotCtxOf(it));
      it.gate = convictionGate({
        verdict: mv && mv.verdict, gate: mv && mv.gate,
        price: it.row.quickSell,
        // V7: TIME-based arm-then-confirm — elapsed persistence, not pass count (cadence-independent).
        underwaterMs: d.underwaterMs, breakdownMs: d.breakdownMs,
        // TG1: the declared-hold-thesis silence (expected-underwater not news above the tripwire).
        thesis: it._thesis, underwater: d.underwater, nowMs,
      });
      // VN-1: the persistence-gated DISPLAY read (shared heldDisplay, lib/item-context.mjs) — what the
      // table/brief/note render; the raw verdict stays what the ledger logs. Fields ride
      // newState[key] ADDITIVELY (this loop stays the ONE writer of the state file).
      // VN-2: the declared thesis activates the render frame; when the plan declares no exitPrice,
      // the diurnal ASK off the already-in-hand 1h series is the fallback exit (zero extra fetch).
      const { diurnalAsk, peakReality } = thesisDiurnalExit(it._thesis, it.ts1h, it.row);   // shared with quote (BT1)
      it._display = heldDisplay({ row: it.row, be: it.be, mv,
        prior: (d.firstSeen || d.reset) ? null : priorState[key], nowMs,
        thesis: it._thesis, diurnalAsk, peakReality });
      newState[key].displayVerdict = it._display.state.displayVerdict;
      newState[key].verdictArmedKey = it._display.state.verdictArmedKey;
      newState[key].verdictArmedSince = it._display.state.verdictArmedSince;
      const up = undeclaredPrompt(priorState[key], { bigUnit: isBigTicketUnit(it.avgCost), declared: !!it._thesis, episodeTs: it.episodeTs });
      newState[key].undeclaredPromptedEp = up.promptedEp;
      it._undeclared = up.prompt && !it._swing?.whole ? undeclaredStem(it.name) : null;
      // V2-P4b: weigh the lot's thesis-paths + persistence-gate dominance flips (arm-then-confirm +
      // hysteresis, pathPersistence via pathsStage) against the prior state entry. pathsStage folds
      // currentPath/pathArmedKey/pathArmedSince/enteredUnder ADDITIVELY into newState[key] — this
      // loop stays the ONE writer of the state file. Decision SUPPORT only: it renders a note line
      // (renderPathLine) and raises NO alert (path-aware CANCEL-BID semantics are P5, not here).
      it._pathCtx = pathsStage({
        market: { row: it.row },
        history: { phase: it.ts6h ? phase(it.ts6h) : null, termStructure: null },
        position: { held: true, be: it.be, mv, deltas: d, thesis: it._thesis, newStateEntry: newState[key] },
      }, { watchStatePrior: priorState[key], nowMs, fresh: d.firstSeen || d.reset });
    } catch { /* gating/state are observability-adjacent — degrade to no-escalation, never break a pass */ }
    // PLAN-OSCILLATION-CYCLE Chunk 4 — the adaptive cycle-expectation tick (opt-in, --cycle). Builds
    // the forecast trough/peak PRIOR via the SHARED driftExitFrom (js/forecast.mjs — Chunk 1/2,
    // REUSED not forked) off the in-hand hourProfile (no slope shift, no new fetch), then compares the live spread to the
    // stored expectation and stashes the revision notes on it._cycle. INFORM-ONLY; ALERTS-never-places.
    // Fully guarded + gated so the default (no --cycle) path is byte-identical and a failure can't break a pass.
    if (CYCLE) {
      try {
        const prof = hourProfile(it.ts1h, { nights: 14 });
        const days = (windowStats(it.ts1h, { nights: 14, wStart: 0, wEnd: 0 }) || {}).days || null;
        const dae = driftExitFrom(prof, days, {
          liveLo: it.row.quickBuy ?? null, liveHi: it.row.quickSell ?? null,
          phase: it.ts6h ? phase(it.ts6h)?.phase : undefined, mom: it.row.mom, reliable: it.row.reliable, now: new Date(),
        });
        const tick = cycleTick(cyclePrior[String(it.id)], {
          identity: `cyc:${it.id}`, troughActual: it.row.quickBuy ?? null, peakActual: it.row.quickSell ?? null,
          dae, now: nowMs,
        });
        it._cycle = tick;
        newCycleState[String(it.id)] = tick.state;
      } catch { /* inform-only — never block a pass */ }
    }
  }

  const targets = [];
  for (const s of targetSpecs) targets.push(await buildItem(s, map, guide, ownBook));
  const bidItems = [];
  for (const s of bidSpecs) {
    const it = await buildItem({ id: s.id, name: s.name }, map, guide, ownBook);
    it.bid = s.offers[0]; it.bids = s.offers; // primary + all (multi-slot same-item bids)
    // P5: the DECLARED thesis for this bid (declare-thesis.mjs set --path), read-only. When present, its path
    // key + floor tripwire make the shared offerVerdict PATH-AWARE — a scalp/value-hold bid no longer
    // CANCEL-BIDs off the falling regime alone. null when undeclared.
    const th = thesisFor(holdThesisStore, s.id);
    it._bidPathCtx = (th && th.path) ? { path: th.path, tripwire: th.tripwire ?? null } : null;
    bidItems.push(it);
  }

  // A sold keep with no bid or target card of its own gets its own read (the plan's one quote row per sold keep); a held one reuses its row.
  const keepItems = [];
  for (const k of soldKeeps) {
    if (bidItems.some(it => it.id === k.id) || targets.some(it => it.id === k.id) || (bids.some(b => b.item === k.id) && held.some(it => it.id === k.id))) continue;
    let it = held.find(h => h.id === k.id) ?? null;
    if (!it) { try { it = await buildItem({ id: k.id, name: k.name }, map, guide, ownBook); } catch { it = { id: k.id, name: k.name, row: {}, ts1h: null, ts5m: null }; } }   // a failed read prints the store facts, "no live read"
    keepItems.push({ keep: k, it });
  }
  const all = [...held, ...targets, ...bidItems];
  logGuideChanges(all, guide); // pin guide-update timing/magnitude for watched items
  const loopMin = all.length ? Math.min(...all.map(it => it.meta.cadence)) : null;

  // O1 suggestions ledger: log every held/target read at emit time, unconditionally. `class` is
  // watch's richer classify() taxonomy label; verdict is the concise action token for the read.
  const heldVerdict = it =>   // the RAW token (rawHeldToken, shared home — byte-identical to the old inline chain); the ledger logs this, the display layer gates what renders
    rawHeldToken(it.row, it.be, momVerdict(it.row, it.be, it.lotValue, it.ts5m, undefined, lotCtxOf(it)));
  const targetVerdict = it => it.cls === 'FALLING' ? 'SKIP'
    : it.row.quickBuy == null ? 'NO-QUOTE'
    : it.cls === 'LIQUID_RANGING_WIDE' ? 'SCALP-BUY' : 'BUY';
  const bidVerdict = it => offerVerdict(it.row, it.bid.offer, it._bidPathCtx);   // SHARED with the app Watch tab (js/quotecore.js); P5 path-aware
  const wPosture = isOvernightNow() ? 'overnight' : 'active';   // YS2: the posture this live read was made under
  // RC-S1 — the exit-estimator co-log lands on ONE held row via the SHARED reshapers
  // (lib/suggestlog.mjs — one home, no drift across watch/screen/quote):
  // estSell (reachRelief) · asym (fixed-quantile); reach rides estConfidence.
  logSuggestions('watch', { mode: null, params: { targetsOnly: TARGETS_ONLY } }, [
    ...held.map(it => suggestionEntry(it.row, { itemId: it.id, cls: it.cls, verdict: heldVerdict(it), posture: wPosture,
      estBuy: it._estShadow ? it._estShadow.estBuy : null,
      estSell: it._estShadow ? it._estShadow.estSell : null,
      estConfidence: estConfLean(it._estShadow),
      asym: asymShadow(it._asymShadow), windowExit: it._windowExit })),   // WC1: the window-clear ask-rung shadow rides big-ticket held rows
    ...targets.map(it => suggestionEntry(it.row, { itemId: it.id, cls: it.cls, verdict: targetVerdict(it), posture: wPosture })),
    ...bidItems.map(it => suggestionEntry(it.row, { itemId: it.id, cls: it.cls, verdict: bidVerdict(it), posture: wPosture, bid: it.bid.offer })),
  ]);

  // ---------------------------------------------------------------------------
  // OUTPUT: HEADLINE (state + alerts up front) → one verdict-first block PER ITEM →
  // SUMMARY footer (exposure/committed totals, provenance, loop, exit discipline).
  // ---------------------------------------------------------------------------
  // LOCAL wall-clock, per the CLAUDE.md time-display convention. NOT toISOString — a UTC stamp
  // mislabels a 22:09 local session as 05:09.
  const d = new Date(), p2 = n => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`;

  // ---- HEADLINE: the whole state in one line; alert details right under it ----
  // HF2: FADE rides BESIDE the held verdict alerts, never instead of them (additive — see fadeAlert).
  const keyed = (f, it) => { const a = f(it); return a && { ...a, key: `${a.level}|${it.id ?? it.name}` }; };
  const alerts = [...held.map(it => keyed(heldAlert, it)), ...held.map(it => keyed(fadeAlert, it))].filter(Boolean);
  const bidCount = bidItems.reduce((n, it) => n + it.bids.length, 0);
  const orphanAsks = asks.filter(a => !held.some(h => h.id === a.item));
  const counts = [];
  if (held.length) counts.push(`${held.length} held`);
  if (bidCount) counts.push(`${bidCount} bid${bidCount > 1 ? 's' : ''}`);
  if (orphanAsks.length) counts.push(`${orphanAsks.length} unbooked ask${orphanAsks.length > 1 ? 's' : ''}`);
  if (targets.length) counts.push(`${targets.length} target${targets.length > 1 ? 's' : ''}`);
  if (soldKeeps.length) counts.push(`${soldKeeps.length} sold keep${soldKeeps.length > 1 ? 's' : ''}`);
  // VZ1: the whole output pass is now collected into a report object (buildWatchReport) and printed
  // ONCE via renderReport at pass end — byte-identical to the prior console.log sequence. Each piece
  // below is COLLECTED into a local instead of printed inline; the report is assembled + rendered last.
  const headlineText = `# watch ${stamp} — ${alerts.length ? `⚠ ${alerts.length} ALERT${alerts.length > 1 ? 'S' : ''}` : 'all quiet'} · ${counts.join(' · ') || 'empty board'}`;
  let freedLine = null, blindLine = null;
  const swingDue = [];
  // V6 COMPANION — capital awareness: a SELL that FREED ≥ threshold since last pass (a held lot's
  // qty dropped, detected via V1's prior-pass state) surfaces a redeploy prompt. Surface-ONLY — it
  // never auto-places and never runs the scan (Ben places every offer; the LLM/Ben runs /scan).
  // Guarded like every other state use; a fresh/stale prior yields no event (no startup misfire).
  try {
    const freed = freedCapital(priorState, held.map(it => ({ id: it.id, qty: it.qty })), { now: nowMs });
    if (freed.prompt)
      freedLine = `  ⋯ freed ~${fmtP(freed.totalFreed)} this pass — consider a scan to redeploy (${freed.events.length} lot${freed.events.length > 1 ? 's' : ''} sold since last pass)`;
  } catch { /* companion is surface-only observability — never break a pass */ }
  // LH2: restart-blindness heads-up — a stale log with held inventory but no visible offers is the
  // post-restart blind state (the plugin re-emits nothing until a slot next changes). No behavioral
  // change; just names the failure so a session doesn't chase "vanished" offers.
  if (!TARGETS_ONLY && offersInfo && !offersInfo.err) {
    const blind = blindWarningLine({ staleMin: offersInfo.staleMin, activeOfferCount: asks.length + bids.length, openLotCount: heldSpecs.length });
    if (blind) blindLine = `  ${blind}`;
  }

  // ---- TABLE: numbers only (one row per item/offer), notes carry the words ----
  // Cell conventions match the canonical table v2 (CLAUDE.md): Quick/Optimistic are
  // self-contained buy → sell cells on one basis; Mom is the arrow display of row.mom.
  const momArrow = row => row.mom === 'breakup' ? '↑' : row.mom === 'breakdown' ? '↓' : '–';
  const regimeCell = row => (row.regime && row.regime.ok)
    ? `${row.regimeLabel} ${row.regime.driftPct >= 0 ? '+' : ''}${row.regime.driftPct.toFixed(0)}%` : '—';
  const volCell = row => row.volDay != null
    ? `${fmt(row.volDay)}/d${row.volDay < LIQUID_FLOOR_PER_DAY ? ' (thin)' : ''}` : '—';
  // VZ2b (PLAN-VIZ-LAYER, R8 — deliberate, confirmed VISIBLE change): the Quick/Optimistic cells now
  // adopt the CANONICAL composite cells from js/quotecore.js (`buy → sell · +net (roi)`) — the SAME
  // cells quote-items/screen ship via stdCells. This makes MONITORING.md's "canonical table-v2 basis"
  // claim literally true: ONE table-v2 cell format on every surface, net/roi included. canonicalQuoteCells
  // returns the full T1 cell array; index 2 = Quick composite, index 3 = Optimistic composite (cellText
  // → the plain markdown text, so stdout stays colorless while the app keeps the class).
  const quoteCells = row => { const c = canonicalQuoteCells('', row); return [cellText(c[2]), cellText(c[3])]; };
  const firstSentence = s => { const m = s.match(/^.*?[.;](?=\s|$)/); return m ? m[0] : s; };

  const tableRows = [];   // [verdict, item, position, quick, opt, vol, mom, regime, be]
  const briefRows = [];   // parallel {verdict,name,position,listAt,breakEven} for the --brief book (script-owned format)
  const notes = [];       // one compact line per item: action first-sentence + window read

  // V1/V4 cross-pass memory: priorState/newState/nowMs are computed above (held conviction loop),
  // so held rows only RENDER from it._deltas / it.gate here; bid deltas are still computed inline
  // (bids carry no conviction gating). newState is persisted once at pass end.

  for (const it of held) {
    const { row, be, qty, avgCost, lotValue, ts5m, name } = it;
    // pair with the live ask (exit-discipline visibility: an unlisted hold is a stranded lot)
    const ask = asks.find(a => a.item === it.id);
    // LH2.4: before reporting NOT LISTED, check for a suspected restart-blindness wipe of THIS item's
    // ask — a real cancel logs a terminal row first; a client restart skips straight to EMPTY, so the
    // pre-wipe ask is still probably resting in-game. Never presented as confirmed — always ⚠-flagged.
    const suspectAsk = !ask && suspectAsks.find(a => a.item === it.id);
    const listed = ask ? `ask ${ask.qty}/${fmt(ask.max)} @ ${fmtP(ask.offer)}`
      : suspectAsk ? `ask possibly still @ ${fmtP(suspectAsk.offer)} ⚠ vanished without a cancel in a mass log reset, verify in-game`
      : (offersInfo && !offersInfo.err ? 'NOT LISTED' : '');
    // a held item's still-open BUY must stay visible (a filled-then-booked lot once
    // swallowed its live bid row and the bid looked cancelled) — annotate it here instead
    const openBid = bids.find(b => b.item === it.id);
    const suspectBid = !openBid && suspectBids.find(b => b.item === it.id);
    const bidNote = openBid ? ` · bid ${openBid.qty}/${fmt(openBid.max)} @ ${fmtP(openBid.offer)}`
      : suspectBid ? ` · bid possibly still @ ${fmtP(suspectBid.offer)} ⚠ mass log reset, verify in-game` : '';
    // VN-1: the TABLE cell renders the persistence-gated display label (falls back to the raw
    // token when the display read is unavailable); the ledger above logged the raw token.
    const heldVer = it._display ? it._display.label : heldVerdict(it);
    const heldPos = `×${qty} @ ${fmtP(Math.round(avgCost))}${listed ? ' · ' + listed : ''}${bidNote}`;
    tableRows.push([heldVer, name, heldPos,
      ...quoteCells(row), volCell(row), momArrow(row), regimeCell(row), fmtP(be)]);
    // V5 EMIT CONTRACT: one standard, consistently-ordered per-held block — verdict · conviction ·
    // Δ-since-last · support · sell/list-at (+ break-even) · fill-progress. The
    // guaranteed pieces (verdict, list-at, break-even, fill-progress) are computed OUTSIDE the
    // try so a context-field failure never drops the load-bearing sell line; the optional context
    // fields (V1 delta / V2 support / V4 conviction) are computed inside, defaulting to null.
    const wl = windowLine(it.ts1h, { ask: ask ? ask.offer : null, compact: true, heldQty: it.qty, volDay: it.row.volDay });
    const mvHeld = momVerdict(row, be, lotValue, ts5m, undefined, lotCtxOf(it));
    const verdictText = firstSentence(heldAction(row, be, lotValue, ts5m, mvHeld, it._display, it._thesis, lotCtxOf(it)));
    let conviction = null, delta = null, tripwire = null, recovery = null;
    try {
      delta = it._deltas ? deltaLine(it._deltas) : null;
      tripwire = supportLine(it.ts1h, row.quickSell);
      // V6 recovery-read — computed on every held lot, SURFACED only when the naive action isn't
      // obviously right (underwater / thin-margin / ask not filling / lean conflicts with verdict).
      // ADVISORY: it changes no verdict and raises no alert.
      const read = recoveryReadFor(it);
      const askListedNotFilling = !!(ask && (ask.qty === 0 || ask.qty == null));
      const trig = recoveryTrigger({ kind: 'held', instabuy: row.quickSell, breakEven: be,
        lean: read.lean, verdict: heldVerdict(it), askListedNotFilling });
      if (trig.surface) recovery = recoveryLine(read);
      // V4 arm-then-confirm: an armed-but-unconfirmed escalation is VISIBLE here as the conviction
      // field (never a headline ⚠ alert — that only fires once convictionGate escalates, in the
      // headline block). Confirmed escalations live in the headline.
      const persistMin = Math.round(ALERT_PERSIST_MS / 60000);
      const heldMin = ms => Math.max(0, Math.round((ms || 0) / 60000));
      if (it.gate && it.gate.armed && it.gate.reason === 'thesis-armed') {
        // TG1: expected-underwater silenced per the declared hold plan while live holds above the tripwire.
        const th = it._thesis || {};
        const exitBit = th.exitPrice != null ? `, exit ${fmtP(th.exitPrice)}` : '';
        const horizonBit = th.horizon ? ` (${th.horizon})` : '';
        const what = (mvHeld && mvHeld.action === 'CUT' && mvHeld.gate === 2) ? 'CUT (2h-break) covered' : 'expected-underwater';
        conviction = `per thesis${horizonBit}: ${what} — silent above tripwire ${fmtP(th.tripwire)}${exitBit}; a break below shows on the line.`;
      }
      else if (it.gate && it.gate.armed && it.gate.reason === 'cut-candidate-armed')
        conviction = `CUT-CANDIDATE armed — underwater ~${heldMin(it._deltas && it._deltas.underwaterMs)}m through a liquid window; the CUT shows on the line, never as a headline.`;
      else if (it.gate && it.gate.armed && it.gate.reason === 'clear-armed')
        conviction = `LIST-TO-CLEAR armed — 2h breakdown ~${heldMin(it._deltas && it._deltas.breakdownMs)}m so far (a flicker at this cadence); the verdict confirms on the line if it HOLDS ~${persistMin}m.`;
    } catch { /* state/levels are observability only — never block a watch pass */ }
    // PLAN-ESTIMATOR-HONEST-SELL E1: estSell is no longer BE-clamped in the shell — it stays the HONEST,
    // possibly-sub-BE number, and we show it AS-IS here (no BE floor). A sub-BE list-at is NOT a bug: it's
    // the damage-control / cut price (the same doctrine momVerdict's own CUT/CUT-CANDIDATE uses — listAt =
    // instabuy, deliberately below break-even to free stuck capital; heldListAt passes it through
    // unfloored). The note block renders `list @ X · break-even Y` (line below), so a sub-BE X is
    // self-labeling — the operator sees the cut price beside its break-even, never a hidden loss.
    const card = watchExitCard(it, { be, row, verdictListAt: heldSellAt(it, mvHeld), daily: daily[it.id], nowMs });
    const heldLa = card.plan.price;
    if (card.plan.due) swingDue.push(`  ▣ ${name}: ${card.plan.detail} @ ${fmtP(heldLa)}`);
    // V2-P4b: the persistence-gated dominant-path line (shared renderPathLine) — decision support
    // rendered ALONGSIDE the verdict in the note block; a CONFIRMED migration surfaces prominently
    // here as `path MIGRATED <enteredUnder> → <current>` (never a new alert class).
    let pathLine = null;
    try { pathLine = it._pathCtx ? renderPathLine(it._pathCtx) : null; } catch { /* support-only */ }
    // PB-COPILOT-1: the margin-reduction-budget note (watchstate.mjs) — reads the SAME newState[key]
    // entry advanceState just persisted for this lot's conviction pass; never a fresh computation here.
    let marginBudget = null;
    try { marginBudget = marginBudgetNote(newState['held:' + it.id]); } catch { /* support-only */ }
    // stale-live flag (QUICK_FRESH_MIN): displayed instabuy/instasell is an old /latest print, not a
    // live tick (below the 90-min reliableReason floor — the 64-min godsword anchor).
    const qs = row.quickStale;
    const staleLive = (qs && (qs.buy || qs.sell))
      ? [qs.sell ? `instabuy ${Math.ceil(row.quoteAgeMin?.sell ?? 0)}m old` : null,
         qs.buy ? `instasell ${Math.ceil(row.quoteAgeMin?.buy ?? 0)}m old` : null].filter(Boolean).join(', ') + ' — not a live tick, re-quote'
      : null;
    const ownAskPx = (asks.find(a => a.item === it.id) || suspectAsks.find(a => a.item === it.id) || {}).offer ?? null;
    notes.push(...withSuffix(heldNoteBlock({
      name, verdict: verdictText, window: wl,
      pressure: pressureText(row.pressure, { compact: true }),
      reliableReason: row.reliable ? null : row.reliableReason,
      staleLive,
      conviction, delta, tripwire, recovery, path: pathLine, marginBudget, reachRead: it._reachRead,
      context: formatContextBlock(contextBlock({ side: 'held', level: ownAskPx ?? heldLa, own: ownAskPx != null, index: classIndex, zone: zoneAt(priceCard, 'sell', ownAskPx ?? heldLa, it.ts5m, nowMs), price: it.avgCost, series1h: it.ts1h, m5: recent5m(arch5m, it.id, it.ts5m, { nowMs }), live: row.quickSell ?? null,
        liveAgeMin: row.quoteAgeMin?.sell ?? null, heldSince: it.fillTs ?? it.buyTs ?? null, ownText: it.own?.ask?.text ?? null,
        noRead: row.reliable ? null : row.reliableReason || 'unreliable quote', now: new Date(nowMs) }), { fmt: fmtP }),
      floorCeiling: (() => { const st = it.ts1h ? windowStats(it.ts1h, { nights: 14, wStart: 0, wEnd: 0 }) : null;
        return st ? floorCeilingNote(st.days, { liveRef: row.quickBuy ?? row.quickSell, forming: st.forming })?.text ?? null : null; })(),
      listAt: heldLa, breakEven: be,
      fillProgress: listed || null,
      exitCard: formatExitCard(card, fmtP, listed || null),
    }), it._undeclared));
    { const of = ownFillNote(row); if (of) notes.push(`    ${of}`); }
    notes.push(...ownNotes(it));
    briefRows.push({ verdict: heldVer, name, position: heldPos, listAt: heldLa, breakEven: be, suffix: it._undeclared });
    // YT1 (#4): the recorded session thesis for this lane, as an ADDITIONAL nested reminder AFTER the
    // guaranteed emit-contract fields (never displaces the sell/list-at line; never a verdict input).
    const th = thesisLine(thesisStore[it.id]);
    if (th) notes.push(`    ${th}`);
    // YP1 (#2): advisory guide re-anchor line — gated (silent below GUIDE_MIN_UPDATES observed
    // updates), output-only, never a verdict input. Price asks against the POST-update guide.
    const ga = guideAnchorLine(guideAnchorModel(guideUpdates(guideHist, it.id)), guide[it.id] ?? null);
    if (ga) notes.push(`    ${ga}`);
    // Chunk 4 (--cycle): the adaptive cycle-expectation notes, pushed AFTER the guaranteed emit-contract
    // block (never displaces the sell/list-at line; INFORM-ONLY, never a verdict/alert input). Empty
    // (nothing pushed) on a first-seen / on-prior pass, so a quiet cycle adds no noise.
    if (CYCLE && it._cycle) for (const l of cycleNoteLines(name, it._cycle)) notes.push(l);
    // FD4: bidSpecs skips held/target ids, so a held item's own still-open bid (accumulate-while-holding) is stale-checked here
    for (const l of staleBidNotes(it, bids.filter(b => b.item === it.id), { store: bidThesisStore, priorState, newState, nowMs })) notes.push(`    ${l}`);
    for (const off of bids.filter(b => b.item === it.id)) { const ec = entryOf(it, off), low = lowerNote(it, off, ec);
      notes.push(...entryLines(ec), ...(low ? [`    bid @ ${fmtP(off.offer)}: ${low}`] : [])); }
  }

  // asks with no booked lot yet (fresh buy still inside the sync window) — honest gap, no fake basis
  for (const a of orphanAsks) {
    const nm = map.byId[a.item]?.name || ('#' + a.item);
    const orphanPos = `ask ${a.qty}/${fmt(a.max)} @ ${fmtP(a.offer)}`;
    tableRows.push(['UNBOOKED-ASK', nm, orphanPos, '—', '—', '—', '—', '—', '—']);
    briefRows.push({ verdict: 'UNBOOKED-ASK', name: nm, position: orphanPos, listAt: a.offer, breakEven: null });
    notes.push(`- ${nm}: not booked in positions.json yet (sync lag); break-even unknown — run sync-fills.mjs to book it.`);
  }

  for (const it of bidItems) {
    const { row, name } = it;
    for (const off of it.bids) {
      const ec = entryOf(it, off);
      const { raw: rawVer, verdict: bidVer, action } = bidShown(row, off, it._bidPathCtx, ec);   // P5 path-aware; the ledger logs raw
      const low = lowerNote(it, off, ec);
      const bidPos = `bid ${off.qty}/${fmt(off.max)} @ ${fmtP(off.offer)}`;
      const bidBe = row.quickBuy != null ? breakEven(off.offer) : null;
      // intended sell if the bid fills: the band top, floored at the fill's own break-even (state-sell-price-in-loop)
      const bidListAt = firstAsk({ unitCost: off.offer, be: bidBe, buyer: buyerOf(it) }) ?? ((bidBe != null && row.optSell != null) ? Math.max(row.optSell, bidBe) : null);
      tableRows.push([bidVer, name, bidPos,
        ...quoteCells(row), volCell(row), momArrow(row), regimeCell(row),
        bidBe != null ? fmtP(bidBe) : '—']);
      briefRows.push({ verdict: bidVer, name, position: bidPos, listAt: bidListAt, breakEven: bidBe });
      if (bidListAt > 0) bidPairs.push({ itemId: it.id, name, bid: off.offer, ask: Math.round(bidListAt), mode: 'band' });
      const wl = windowLine(it.ts1h, { bid: off.offer, compact: true });
      const bidPress = pressureText(row.pressure, { compact: true });
      const rest = restingAge(off.placedTs, nowMs);
      notes.push(`- ${name} bid @ ${fmtP(off.offer)}: ${firstSentence(action)}${low ? ` · ${low}` : ''}${rest ? ` · resting ${rest}` : ''}${wl ? ` · window ${wl}` : ''}${bidPress ? ` · pressure ${bidPress}` : ''}${row.reliable ? '' : ` · ⚠ ${row.reliableReason}`}`);
      { const cx = formatContextBlock(contextBlock({ side: 'buy', price: off.offer, index: classIndex, zone: zoneAt(priceCard, 'buy', off.offer, it.ts5m, nowMs), series1h: it.ts1h, live: row.quickSell ?? null, liveAgeMin: row.quoteAgeMin?.sell ?? null,
          noRead: row.reliable ? null : row.reliableReason || 'unreliable quote', now: new Date(nowMs) }), { fmt: fmtP });
        if (cx) notes.push(`    ${cx}`); }
      notes.push(...entryLines(ec));
      { const of = ownFillNote(row); if (of) notes.push(`    ${of}`); }
      notes.push(...ownNotes(it));
      // FD4: ONE inform-only stale-bid line on an UNDECLARED bid, V1-state-deduped; a declaration silences it
      for (const l of staleBidNotes(it, [off], { store: bidThesisStore, priorState, newState, nowMs })) notes.push(`    ${l}`);
      // V6 recovery-read on a resting bid — surfaced only when the fill hinges on direction
      // (BID-BEHIND: fills only if the price drops to it). ADVISORY context, no verdict input.
      try {
        const bidDirectional = rawVer === 'BID-BEHIND';
        if (recoveryTrigger({ kind: 'bid', bidDirectional }).surface) {
          const line = recoveryLine(recoveryReadFor(it));
          if (line) notes.push(`    ${line}`);
        }
      } catch { /* advisory only — never block a watch pass */ }
      // V1 cross-pass deltas for a resting bid: breakEven null (underwater is a held-lot concept),
      // identity carries the offer price → a re-priced bid resets its counters. Guarded.
      try {
        const key = `bid:${it.id}:${off.offer}`;
        const cur = { identity: `bid:${off.offer}:${off.max}`, instabuy: row.quickSell, mom: row.mom, bandTop: row.rawBandHi, breakEven: null };
        const dl = deltaLine(computeDeltas(priorState[key], cur, nowMs));
        newState[key] = advanceState(priorState[key], cur, nowMs);
        if (dl) notes.push(`    ${dl}`);
      } catch { /* observability only — never block a watch pass */ }
    }
  }
  for (const l of laneWarningLines(lane)) notes.push(`- ▣ ${l}`);
  const fillLines = [], compLines = [];   // finding B and HX8: in the summary, so --brief keeps them
  { const byId = new Map([...held, ...bidItems, ...targets].map(x => [x.id, x]));   // an offer on an item none of these hold is not read
    let bought = null;
    const limitLeft = (o) => {
      const lim = map.byId[o.item]?.limit ?? null;
      if (lim == null) return null;
      bought ??= (() => { try { return buysByItem(JSON.parse(fs.readFileSync(FILLS, 'utf8')).events || []); } catch { return new Map(); } })();
      return Math.min(lim - o.qty, limitWindow({ buys: bought.get(o.item) || [], limit: lim, now: nowMs }).remaining);
    };
    for (const o of [...asks, ...suspectAsks, ...bids, ...suspectBids]) {
      const x = byId.get(o.item), side = o.state === 'BUYING' ? 'buy' : 'sell';
      const pf = x && printAtOffer({ side, price: o.offer, sinceMs: o.ts }, x.ts5m, x.latest,
        { nowMs, logLastMs: (o.source || o.suspectRestartBlind) ? -Infinity : (offersInfo?.lastLog ?? Infinity), limitLeft: side === 'buy' ? limitLeft(o) : null });
      const cl = x && competitionLine(competition({ side, price: o.offer, sinceMs: (o.source ? o.placedTs : placedAcrossWipes(logRows, o)) ?? o.placedTs ?? o.ts }, x.ts5m, { nowMs }), fmtP);
      if (cl) compLines.push(`${x.name} ${side === 'sell' ? 'ask' : 'bid'} @ ${fmtP(o.offer)}: ${cl}`);
      if (pf) fillLines.push(`${x.name} ${printAtOfferNote(pf, { side, price: o.offer, filled: o.qty, max: o.max, blind: !!(o.source || o.suspectRestartBlind) }, fmtP)}`);
    } }

  for (const it of targets) {
    const { row, cls, be, name } = it;
    const tgtVer = targetVerdict(it);
    tableRows.push([tgtVer, name, 'watched',
      ...quoteCells(row), volCell(row), momArrow(row), regimeCell(row), be != null ? fmtP(be) : '—']);
    briefRows.push({ verdict: tgtVer, name, position: 'watched', listAt: row.optSell ?? null, breakEven: be ?? null });
    const tgtPress = pressureText(row.pressure, { compact: true });
    notes.push(`- ${name}: ${firstSentence(targetAction(row, cls, be))}${tgtPress ? ` · pressure ${tgtPress}` : ''}`);
    const own = bids.filter(b => b.item === it.id);   // a resting bid's card replaces the candidate card
    if (!own.length) notes.push(...entryLines(entryOf(it, null)));
    for (const off of own) { const x = entryOf(it, off), low = lowerNote(it, off, x); notes.push(...entryLines(x), ...(low ? [`    bid @ ${fmtP(off.offer)}: ${low}`] : [])); }
    for (const l of staleBidNotes(it, own, { store: bidThesisStore, priorState, newState, nowMs })) notes.push(`    ${l}`);
  }
  for (const { keep, it } of keepItems) {
    const d = daysPending(keep, nowMs);
    notes.push(`- ${it.name}: sold keep [${reverseTag(keep)}], no lot or slot${d != null ? ` · pending ${d.toFixed(1)}d` : ''}`);
    notes.push(...entryLines(entryOf(it, null)));
  }

  // --brief: the compact one-line-per-item book. Format is OWNED BY watchcore.briefLine (stable,
  // fixture-pinned) — the agent relays this verbatim and only ADDS judgment notes. Headline
  // (alerts) above and SUMMARY below still render; the verbose table + per-item notes are skipped.
  const briefLines = BRIEF ? [...briefRowLines(briefRows), ...swingDue, ...entryNotes, ...laneWarningLines(lane, '  ▣ ')] : [];   // the loop runs --brief: due Swing cuts and Swing bid notes must reach it

  // V1: persist THIS pass's state (rebuilt fresh from current items) for the next pass's deltas.
  // Guarded — a save failure is silent; it must never break the pass output. (VZ1: no output ordering
  // dependence — the whole report is rendered once below, after this side-effecting save.)
  try { saveState(WATCH_STATE, newState); } catch { /* observability only */ }
  // Chunk 4 (--cycle): persist the freshly-rebuilt cycle-expectation map (vanished items drop out).
  // Guarded + gated — a save failure is silent and the default path never touches the file.
  if (CYCLE) { try { saveState(CYCLE_WATCH, newCycleState); } catch { /* observability only */ } }

  // ---- SUMMARY: totals + provenance + loop + discipline ---- (collected into summaryLines; the
  // capital/derived-cash math + fs read stay HERE, in main's I/O; the report renders it as text)
  const exposure = held.reduce((n, it) => n + (it.lotValue || 0), 0);
  // ESCROW, not offer size: `qty` is the amount FILLED SO FAR (reconstruct/offers.mjs:114), and a
  // filled unit has already left escrow and become inventory — where it is counted again in
  // `exposure` above. `max × offer` therefore double-counts the filled leg of a partially-filled
  // bid. This matches the rule derive-cash-tiers.mjs states for the authoritative escrow source
  // ("the UNFILLED remainder … summed once each, never the whole qty×price twice") and the identical
  // Math.max(0, max−qty)×offer in reconstruct/offers.mjs's suspectBidEscrow.
  const committed = bidItems.reduce((n, it) =>
    n + it.bids.reduce((m, o) => m + Math.max(0, (o.max || 0) - (o.qty || 0)) * (o.offer || 0), 0), 0);
  const summaryLines = ['=== SUMMARY ==='];
  const sumBits = [];
  if (held.length) sumBits.push(`held exposure ${fmtP(exposure)} (${held.length} lot${held.length > 1 ? 's' : ''}${asks.length ? `, ${asks.length} listed` : ''})`);
  if (bidCount) sumBits.push(`bid capital ${fmtP(committed)} (${bidCount} offer${bidCount > 1 ? 's' : ''})`);
  // YV1 (#3): point-in-time capital utilization — working (held, able to profit) vs parked (resting
  // bids). Output-only context; never a verdict/alert input. Idle capital is a yield leak too.
  const util = bookUtilization({ workingGp: exposure, parkedGp: committed });
  if (util.utilizationPct != null) sumBits.push(`capital ${util.utilizationPct}% working / ${100 - util.utilizationPct}% parked`);
  sumBits.push(alerts.length ? `⚠ ${alerts.length} alert${alerts.length > 1 ? 's need' : ' needs'} action` : 'no alerts');
  { const v = await verifyBlock(bidPairs, { scan: false, from: 'watch' }, { log: false });
    if (v.length) notes.push('- resting bids against their if-filled list price (the Optimistic sell, floored at break-even):', ...v.map(l => `    ${l}`)); }
  summaryLines.push(`  ${sumBits.join(' · ')}`);
  // Total capital = committed (working+parked) + DERIVED idle cash (lib/derive-cash-tiers.mjs, PLAN-CASH-TRACKING).
  // Idle GP isn't in any log, so it's DERIVED FORWARD from a stored anchor (anchor + Σsells−Σbuys−escrow),
  // not a stated snapshot that ages the moment you trade. We feed `availableCash` (the FREE coin stack,
  // resting-bid ESCROW excluded) as the idle figure — the escrow is already counted in `committed` above,
  // so using liquidCapital here would double-count the parked bids. NEVER a verdict/alert input; purely the
  // idle-vs-working denominator. Absent an anchor we show the committed absolute and nudge how to set one.
  // Three-tier capital (lib/derive-cash-tiers.mjs): classify each resting bid DEEP (reclaimable) vs COMMITTED
  // using the rows we ALREADY computed this pass (row.quickBuy = live instasell, row.band.lo = robust 2h
  // band low) — ZERO extra fetch. A bid not in this map (none here — every bidItem has a row) would
  // classify COMMITTED. availableCash stays the literal free coin stack the idle-cash line shows.
  const bidMarketRef = {};
  for (const it of bidItems) if (it.row) bidMarketRef[it.id] = { live: it.row.quickBuy ?? null, bandLow: it.row.band?.lo ?? null };
  const dc = loadDerivedCash(undefined, { marketRef: bidMarketRef });
  const tc = totalCapital({ workingGp: exposure, parkedGp: committed, cashGp: dc.known ? dc.availableCash : null });
  if (tc.totalGp != null) {
    const min = dc.statedAt ? Math.round((Date.now() - new Date(dc.statedAt).getTime()) / 60000) : null;
    const ageTxt = min == null ? '' : (min < 60 ? `${min}m` : `${Math.floor(min / 60)}h${min % 60 ? ' ' + (min % 60) + 'm' : ''}`);
    const flowTxt = dc.netFlow ? ` ${dc.netFlow > 0 ? '+' : ''}${fmtP(dc.netFlow)} since` : '';
    // Derivation carries an old anchor forward correctly; only off-ledger gp (personal-use buys, gp moved
    // elsewhere) makes it drift, which the log cannot see. Past a week, say how to correct it.
    const live = dc.anchorSource === 'runelite';
    const oldHint = !live && min != null && min > 7 * 24 * 60 ? ' (gp moved off-ledger since? re-anchor: derive-cash.mjs <amount>)' : '';
    const heldTxt = dc.liveAnchorHeld ? ` (RuneLite anchor held: ${dc.liveAnchorHeld})` : '';
    const prov = min != null ? ` · idle ${live ? 'anchored from RuneLite bank+inventory' : 'derived from anchor'} ${ageTxt} ago${flowTxt}${oldHint}${heldTxt}` : '';
    const inj = dc.inferredInjection > 0 ? ` ⚠ +${fmtP(dc.inferredInjection)} inferred injection — re-anchor to confirm (derive-cash.mjs)` : '';
    summaryLines.push(`  total capital ~${fmtP(tc.totalGp)} · committed ${fmtP(tc.committedGp)} (${tc.committedPct}%) / idle cash ~${fmtP(tc.cashGp)} (${tc.idlePct}%)${prov}${inj}`);
    // Three-tier deployable capital — never a silent binary. Printed only when something is resting (else all
    // three tiers equal availableCash). deployablePool = free stack + reclaimable DEEP-bid escrow; liquid =
    // + every resting bid's escrow (the loosest "cancel everything" pool). NEVER a verdict/alert input.
    if (dc.reserved > 0) {
      const dn = dc.restingDeepN || 0;
      const reclaim = dn > 0 ? `+ reclaimable ${fmtP(dc.reservedDeep)} from ${dn} deep bid${dn > 1 ? 's' : ''}` : '· no reclaimable deep bids';
      summaryLines.push(`  deployable ${fmtP(dc.deployablePool)} (free ${fmtP(dc.availableCash)} ${reclaim}) · liquid ${fmtP(dc.liquidCapital)} (all ${fmtP(dc.reserved)} bid escrow reclaimable)`);
    }
  } else if (exposure > 0 || committed > 0) {
    summaryLines.push(`  committed capital ${fmtP(tc.committedGp)} · idle cash not derived — set an anchor: node pipeline/commands/derive-cash.mjs <amount>`);
  }
  for (const l of [...fillLines, ...compLines]) summaryLines.push('  ' + l);
  if (!TARGETS_ONLY) for (const l of slotViewLines(slotView, id => map.byId[id]?.name, fmtP)) summaryLines.push('  ' + l);
  if (!TARGETS_ONLY) for (const l of holdingsLines(loadHoldings(undefined, { nameFor: id => map.byId[id]?.name }) || [])) summaryLines.push('  ' + l);
  if (!TARGETS_ONLY) {
    summaryLines.push(posAge != null
      ? '  ' + staleBookBanner(posAge) +
        (offersInfo && !offersInfo.err
          ? ` · offer basis live log, newest line ${offersInfo.staleMin}m ago${noise.length ? ` · noise ignored: ${noise.length} offer(s) under ${fmtP(NOISE_OFFER_GP)} total` : ''}`
          : ` · offer basis unavailable (${offersInfo ? offersInfo.err : 'skipped'}) — active offers not covered this pass`)
      : '  ' + staleBookBanner(null));
    if (incidentalNames.length) summaryLines.push(`  incidental inventory, ignored: ${incidentalNames.join(', ')}`);
  }

  // VZ1: assemble the report object + render it ONCE — the ONE emission point (byte-identical to the
  // prior console.log sequence, pinned by pipeline/test/render.test.mjs).
  const report = buildWatchReport({
    generatedAt: stamp, headline: headlineText, alerts, freedLine, blindLine,
    brief: BRIEF, briefLines,
    tableHeaders: ['Verdict', 'Item', 'Position', 'Quick', 'Optimistic', 'Vol/d', 'Mom', 'Regime', 'Break-even'],
    tableRows, notes, summaryLines,
  });
  try { arch5m?.close(); } catch { /* best-effort */ }
  console.log(renderReport(report));   // no-op unless --verbose
  const rel = writeLastReport('watch', report, paceBlock(all, held.length, alerts.length, loopMin, alerts.map(a => a.key)));   // AO1: always dump the report object for an agent read
  if (!VERBOSE) realLog(quietLine(headlineText, rel, alerts, [freedLine, blindLine, ...swingDue, ...entryNotes, ...laneWarningLines(lane, '  ▣ ')]));
}

// Entrypoint guard (matches screen-flip-niches.mjs / quote-items.mjs): importing this module for a
// unit test (buildWatchReport off fixtures) must NOT fire a full watch pass / hit the API.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
