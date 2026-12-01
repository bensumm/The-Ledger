// watchstate.mjs — PURE cross-pass TEMPORAL MEMORY for the console watch-positions.mjs loop (chunk V1).
//
// watch-positions.mjs is stateless per pass: it re-quotes every position from scratch and never remembers
// what the LAST pass looked like. That stateless purity is correct for the DECISION layer —
// momVerdict() (js/quotecore.js) stays a pure function of the current quote and is NOT touched
// here. What this module adds is the layer momVerdict deliberately cannot have: memory of how a
// position moved BETWEEN consecutive passes (Δ instabuy, a momentum transition, how many passes
// running it has been underwater, whether the 2h band top is drifting). That memory lives OUTSIDE
// momVerdict, owned by the watch loop, and in V1 it is OUTPUT-ONLY — it emits context lines and
// changes NO verdict, NO alert, NO row selection.
//
// SPLIT (deliberate, mirrors ledgercore/watchcore): the pure delta/counter logic (computeDeltas /
// advanceState / classifyBandTop) is DOM-free, network-free, fs-free and is what the fixtures
// exercise. The thin IO wrappers (loadState / saveState) are the ONLY things that touch fs and are
// never in the tested path — a state-file failure must never break a watch pass, so watch-positions.mjs
// guards every call and loadState degrades to {} rather than throw.
//
// State entry shape (one per position key, e.g. "held:27652" / "bid:27652:18000000"):
//   { ts, identity, instabuy, mom, bandTop, breakEven, support,
//     underwater, passesUnderwater, belowSupport, passesBelowSupport,
//     underwaterSince, belowSupportSince, breakdownSince, bandTopHist:[] }
// The `*Since` fields are the WALL-CLOCK start of each currently-true condition streak (underwater /
// below-support / 2h-momentum breakdown); they persist across passes so the next pass can measure
// how long the condition has HELD — that elapsed time (not a pass count) is what convictionGate uses
// to escalate an alert, making sensitivity independent of the loop cadence (V7).
// `identity` is a caller-chosen stable string for the position lot/offer (held: qty+avgCost; bid:
// offer price+max). A changed identity, or a gap since the last pass exceeding STALE_GAP_MS, RESETS
// the counters — so `passesUnderwater` (and `passesBelowSupport`) only ever reflect CONSECUTIVE,
// RECENT passes of the SAME position, never a stale count carried across a re-buy or an hours-long
// loop pause. `passesBelowSupport` (V4) mirrors `passesUnderwater` but counts consecutive passes
// whose live instabuy printed below the V2 structural support level — it feeds the arm-then-confirm
// structural-break escalation (convictionGate below).

import fs from 'node:fs';
import { dirname } from 'node:path';
import { thesisExpired } from './holdthesis.mjs';
import { BIG_TICKET_GP } from '../../../js/quotecore.js';   // BT1 — the ONE expiry test (Gate-2 CUT cover)

// --- named tunables (NOT magic numbers) ----------------------------------------------------
// A position is considered a NEW episode (counters reset) when the gap since its last observed
// pass exceeds this. Real human loops run minutes apart → 15 min: two consecutive passes must be recent to count
// as consecutive. Keeps `passesUnderwater` honest across an overnight pause / a closed laptop.
export const STALE_GAP_MS = 15 * 60 * 1000;
// How many recent band-top observations to retain for the drift classification. A short window so
// the trend reflects the CURRENT few passes, not an hour-old level.
export const BANDTOP_HIST = 4;
// Fractional first→last change of the retained band tops below which the band top is "flat".
// Placeholder pending validation (same discipline as the rating.mjs / phase() cutoffs) — a display
// threshold only, it drives no verdict.
export const BANDTOP_FLAT_PCT = 0.003;   // ±0.3%
// How long an alertable condition (underwater, below-support, 2h-momentum breakdown) must PERSIST
// in WALL-CLOCK time before a held verdict escalates to a HEADLINE ⚠ alert (the arm-then-confirm
// window). TIME-based, NOT pass-based, ON PURPOSE: a pass-count threshold means "checking twice as
// often manufactures alerts twice as fast" — at a 1-min loop "2 consecutive passes" is 2 min of
// noise, at 5-min it was 10 min. Gating on elapsed time makes the alert sensitivity INDEPENDENT of
// the loop cadence, so a rapid choppy-market cadence stops producing flicker headlines. Placeholder
// (4 min) pending validation. The Gate-2 breakdown CUT is EXEMPT from this (see convictionGate #1).
export const ALERT_PERSIST_MS = 4 * 60 * 1000;

// PB-COPILOT-1: cumulative margin-reduction budget (idea ported from FlipSmart's `ActiveOfferAdvisorService` —
// see the 2026-07-16 research note). A resting ask that gets stepped down pass after pass has no memory of
// how much it has ALREADY given back — so a chase can silently surrender its whole edge one small step at a
// time with no single step ever looking alarming. PLACEHOLDER thresholds (n≈0, no retro evidence yet): flag
// once the ask has given back ≥5% of its ORIGINAL (this-hold) price, OR after 3 consecutive passes of
// straight decreases (a fast chase, even if the total % is still small).
export const MARGIN_BUDGET_PCT = 0.05;
export const MARGIN_BUDGET_STREAK = 3;

// A position is underwater when its live instabuy (clear-now price) is below its break-even.
const isUnderwater = o => o != null && o.instabuy != null && o.breakEven != null && o.instabuy < o.breakEven;
// A position is below structural support (V4) when its live instabuy prints under the V2 support
// level. Independent of underwater — a lot can break support while still above its own break-even.
const isBelowSupport = o => o != null && o.instabuy != null && o.support != null && o.instabuy < o.support;
// A position is in a 2h-momentum breakdown when its `mom` reads 'breakdown' — the driver of the
// LIST-TO-CLEAR verdict. Tracked for the same time-based arm-then-confirm as underwater/below-support.
const isBreakdown = o => o != null && o.mom === 'breakdown';

// The wall-clock start of a currently-true condition streak: keep the prior streak's start if the
// condition held last pass (and this isn't a fresh episode), else it starts now; null when false.
const sinceOf = (on, priorSince, fresh, now) => on ? ((!fresh && priorSince != null) ? priorSince : now) : null;
// Elapsed ms of a streak whose start is `since` (0 when not started / unknown).
const elapsed = (since, now) => (since != null && now != null) ? Math.max(0, now - since) : 0;

// Reset policy: identity changed (different lot / re-priced offer) OR the gap since the last pass
// is too large to be a consecutive poll. A missing prior is NOT a reset (it's first-seen — handled
// separately so counters INITIALISE rather than reset). now = ms.
export function shouldReset(prior, cur, now) {
  if (!prior) return false;
  if (prior.identity !== (cur && cur.identity != null ? cur.identity : null)) return true;
  if (prior.ts != null && now != null && (now - prior.ts) > STALE_GAP_MS) return true;
  return false;
}

// Classify the band-top drift over a retained history (oldest→newest). <2 points → null (can't say).
// Returns { trend:'rising'|'flat'|'decaying', from, to } | null.
export function classifyBandTop(hist) {
  const h = (hist || []).filter(v => v != null);
  if (h.length < 2) return null;
  const from = h[0], to = h[h.length - 1];
  if (!from) return { trend: 'flat', from, to };
  const chg = (to - from) / from;
  const trend = chg > BANDTOP_FLAT_PCT ? 'rising' : chg < -BANDTOP_FLAT_PCT ? 'decaying' : 'flat';
  return { trend, from, to };
}

/* PURE. Compute the per-item deltas of `cur` (this pass's observation) against `prior` (the stored
   entry from last pass). Never mutates. `cur` = { identity, instabuy, mom, bandTop, breakEven }.
   Returns a flat deltas object:
     { firstSeen, reset, underwater, passesUnderwater, belowSupport, passesBelowSupport,
       instabuyDelta, instabuyDir, gapMs,
       momFrom, momTo, momTransition, momChanged,
       bandTopTrend, bandTopFrom, bandTopTo }
   On a first-sighting OR a reset the cross-pass deltas are null/absent (nothing consecutive to
   compare) — but `passesUnderwater`/`passesBelowSupport` still initialise to 1 when the fresh
   observation is already underwater / below support. */
export function computeDeltas(prior, cur, now) {
  const firstSeen = !prior;
  const reset = shouldReset(prior, cur, now);
  const fresh = firstSeen || reset;
  const underwater = isUnderwater(cur);
  const passesUnderwater = underwater ? ((fresh ? 0 : (prior.passesUnderwater || 0)) + 1) : 0;
  const belowSupport = isBelowSupport(cur);
  const passesBelowSupport = belowSupport ? ((fresh ? 0 : (prior.passesBelowSupport || 0)) + 1) : 0;
  // Time-based streak durations (cadence-independent, for convictionGate). `*Since` carries forward
  // from the prior entry when the condition still holds; the elapsed ms is what the gate compares.
  const breakdown = isBreakdown(cur);
  const underwaterSince = sinceOf(underwater, prior && prior.underwaterSince, fresh, now);
  const belowSupportSince = sinceOf(belowSupport, prior && prior.belowSupportSince, fresh, now);
  const breakdownSince = sinceOf(breakdown, prior && prior.breakdownSince, fresh, now);
  const underwaterMs = elapsed(underwaterSince, now);
  const belowSupportMs = elapsed(belowSupportSince, now);
  const breakdownMs = elapsed(breakdownSince, now);

  let instabuyDelta = null, instabuyDir = null, gapMs = null;
  if (!fresh && prior.instabuy != null && cur && cur.instabuy != null) {
    instabuyDelta = cur.instabuy - prior.instabuy;
    instabuyDir = instabuyDelta > 0 ? '+' : instabuyDelta < 0 ? '-' : '0';
    gapMs = (prior.ts != null && now != null) ? now - prior.ts : null;
  }

  let momFrom = null, momTo = cur ? (cur.mom ?? null) : null, momTransition = null, momChanged = false;
  if (!fresh) {
    momFrom = prior.mom ?? null;
    momTransition = `${momFrom}→${momTo}`;
    momChanged = momFrom !== momTo;
  }

  let bandTopTrend = null, bandTopFrom = null, bandTopTo = null;
  if (!fresh) {
    const bt = classifyBandTop([...(prior.bandTopHist || []), cur ? cur.bandTop : null]);
    if (bt) { bandTopTrend = bt.trend; bandTopFrom = bt.from; bandTopTo = bt.to; }
  }

  return { firstSeen, reset, underwater, passesUnderwater, belowSupport, passesBelowSupport,
    underwaterMs, belowSupportMs, breakdownMs,
    instabuyDelta, instabuyDir, gapMs,
    momFrom, momTo, momTransition, momChanged,
    bandTopTrend, bandTopFrom, bandTopTo };
}

/* PURE. Produce the NEW stored entry for this pass (the value watch-positions.mjs persists for `cur`'s key).
   Advances the underwater counter and the band-top history under the same reset policy as
   computeDeltas, so the two never disagree. Never mutates its inputs. now = ms. */
export function advanceState(prior, cur, now) {
  const fresh = !prior || shouldReset(prior, cur, now);
  const underwater = isUnderwater(cur);
  const passesUnderwater = underwater ? ((fresh ? 0 : (prior.passesUnderwater || 0)) + 1) : 0;
  const belowSupport = isBelowSupport(cur);
  const passesBelowSupport = belowSupport ? ((fresh ? 0 : (prior.passesBelowSupport || 0)) + 1) : 0;
  // Persist the streak starts so the next pass can measure elapsed persistence (time-based gating).
  const breakdown = isBreakdown(cur);
  const underwaterSince = sinceOf(underwater, prior && prior.underwaterSince, fresh, now);
  const belowSupportSince = sinceOf(belowSupport, prior && prior.belowSupportSince, fresh, now);
  const breakdownSince = sinceOf(breakdown, prior && prior.breakdownSince, fresh, now);
  const priorHist = fresh ? [] : (prior.bandTopHist || []);
  const bandTopHist = (cur && cur.bandTop != null ? [...priorHist, cur.bandTop] : priorHist).slice(-BANDTOP_HIST);
  // PB-COPILOT-1: the ask given-back tracker. `initialAsk` pins the FIRST resting-ask price seen this
  // hold (a fresh episode resets it, same policy as everything else here); `cumulativeReductionPct`
  // is how much of that original price has been given back since (increases are ignored — laddering
  // UP never counts against the budget, only stepping down does); `consecutiveAskDecreases` counts a
  // streak of straight decreases regardless of size (a fast chase trips this even before the % does).
  const restingAsk = cur && cur.restingAsk != null ? cur.restingAsk : null;
  const priorAsk = fresh ? null : (prior.lastAsk ?? null);
  const initialAsk = restingAsk != null
    ? ((fresh || prior?.initialAsk == null) ? restingAsk : prior.initialAsk)
    : (fresh ? null : (prior?.initialAsk ?? null));
  const askDecreased = (restingAsk != null && priorAsk != null) ? restingAsk < priorAsk : false;
  const consecutiveAskDecreases = askDecreased ? ((fresh ? 0 : (prior?.consecutiveAskDecreases || 0)) + 1) : 0;
  const cumulativeReductionPct = (restingAsk != null && initialAsk != null && initialAsk > 0)
    ? Math.max(0, (initialAsk - restingAsk) / initialAsk)
    : (fresh ? 0 : (prior?.cumulativeReductionPct ?? 0));
  return {
    ts: now ?? null,
    identity: cur && cur.identity != null ? cur.identity : null,
    instabuy: cur ? (cur.instabuy ?? null) : null,
    mom: cur ? (cur.mom ?? null) : null,
    bandTop: cur ? (cur.bandTop ?? null) : null,
    breakEven: cur ? (cur.breakEven ?? null) : null,
    support: cur ? (cur.support ?? null) : null,
    underwater,
    passesUnderwater,
    belowSupport,
    passesBelowSupport,
    underwaterSince,
    belowSupportSince,
    breakdownSince,
    bandTopHist,
    initialAsk,
    lastAsk: restingAsk,
    consecutiveAskDecreases,
    cumulativeReductionPct,
  };
}

/* PURE. `state` = a persisted watch-state entry (the object advanceState returns / that's stored under
   newState[key]). Returns an inform-only note string when the margin-reduction budget is tripped, else
   null — never a verdict/alert input, purely a "you've already given back a lot chasing this" prompt.
   PLACEHOLDER thresholds (MARGIN_BUDGET_PCT/STREAK above), n≈0 — no retro evidence yet. */
export function marginBudgetNote(state) {
  if (!state) return null;
  const pct = state.cumulativeReductionPct || 0;
  const streak = state.consecutiveAskDecreases || 0;
  if (pct < MARGIN_BUDGET_PCT && streak < MARGIN_BUDGET_STREAK) return null;
  const pctTxt = (pct * 100).toFixed(1);
  const from = state.initialAsk, to = state.lastAsk;
  return `margin budget: given back ${pctTxt}% of the original ask (${from != null ? from : '?'} → ${to != null ? to : '?'}) across ${streak} straight step-down${streak === 1 ? '' : 's'} — consider stopping the chase (cut/hold) instead of another reprice. PLACEHOLDER threshold, n≈0.`;
}

// BT2: the per-unit big-ticket class (unit cost ≥ BIG_TICKET_GP); both convictionGate callers pass it.
export const isBigTicketUnit = avgCost => avgCost != null && avgCost >= BIG_TICKET_GP;

// undeclaredPrompt — BT3: once per holding episode; the caller persists promptedEp on the entry every pass.
export function undeclaredPrompt(prior, { bigUnit, declared, episodeTs }) {
  const ep = episodeTs ?? 'none', had = prior && prior.undeclaredPromptedEp != null ? prior.undeclaredPromptedEp : null;
  const prompt = !!(bigUnit && !declared && had !== ep);
  return { prompt, promptedEp: prompt ? ep : had };
}

/* PURE. The V4 arm-then-confirm ESCALATION decision — decides ONLY whether a held-lot verdict is
   allowed to become a HEADLINE ⚠ ALERT this pass. It does NOT change any verdict string (momVerdict
   is untouched) and NOT any pricing; watch-positions.mjs consumes { escalate, armed, reason } to route an
   escalation into the headline block (escalate) vs. a visible armed NOTE (armed) vs. nothing.

   Inputs (all from the current pass; the elapsed fields come from computeDeltas):
     verdict, gate          — momVerdict()'s verdict string + gate (e.g. 'CUT-CANDIDATE'/'D', 'CUT'/2)
     underwaterMs           — ELAPSED ms the lot has been underwater-liquid
     price                  — live instabuy (clear-now price)
     support, cutTrigger    — V2 structural support + the (support−δ) tripwire
     belowSupportMs         — ELAPSED ms price has been below support
     breakdownMs            — ELAPSED ms in a live 2h breakdown
     persistMs              — the confirm bar every elapsed field is compared against (ALERT_PERSIST_MS)

   THESIS (TG1) — `thesis = {exitPrice, tripwire, horizon}` (holdthesis.mjs, READ-ONLY) plus
   `underwater` and `nowMs` (holdthesis thesisExpired: past a date horizon; only the Gate-2 cover reads it). A patient hold is DEFINITIONALLY underwater from the moment its bid fills, so the
   headline cries wolf on a lot where being underwater IS the plan. Above the declared tripwire that
   signal is SILENCED to an armed note; below it, normal escalation. momVerdict is UNTOUCHED — the
   verdict still SAYS underwater; only the headline is gated.

   PRECEDENCE (highest first):
     1. Gate-2 breakdown CUT — escalates IMMEDIATELY, never time-gated, unless an unexpired declared
        thesis has live ABOVE its tripwire (PLAN-BIG-TICKET ruling 7): then #1b covers it.
     1b. THESIS silence (TG1; VN-2 widened; ruling 7) — a declared-thesis lot still ABOVE its tripwire
        → ARM, no headline, for underwater/CUT-CANDIDATE/LIST-TO-CLEAR and the Gate-2 CUT.
        Below the tripwire → fall through, a LIST-TO-CLEAR resuming its own #4.
     2. Structural break CONVINCINGLY broken — price ≥δ below support (below the cut-trigger) OR
        below support for at least persistMs → escalate. The override-discipline "require conviction
        (0.5% or persistence)"; fixes a tripwire that fired on a −0.9% graze that bounced at once.
     3. Gate-D clean-momentum CUT-CANDIDATE — arm-then-confirm: must survive persistMs of
        underwater-liquid time before escalating; before that it ARMS (visible note, not a headline).
     4. A non-convincing graze of support (below support, not through the trigger, under persistMs)
        → ARM the structural break (visible note), no headline.
     #2 and #4 never fire with `bigTicketUnit` (unit cost ≥ BIG_TICKET_GP; PLAN-BIG-TICKET BT2).
     5. LIST-TO-CLEAR (gate 2, verdict LIST-TO-CLEAR) is NOT the #1 exemption and IS gated here — #1b
        cross-references this rule, which was missing from the list.
   Anything else → neither escalate nor armed. */
export function convictionGate({ verdict, gate,
  price = null, support = null, cutTrigger = null,
  underwaterMs = 0, belowSupportMs = 0, breakdownMs = 0, persistMs = ALERT_PERSIST_MS,
  thesis = null, underwater = false, nowMs = Date.now(), bigTicketUnit = false } = {}) {
  const aboveTripwire = !!(thesis && thesis.tripwire != null && price != null && price > thesis.tripwire);
  const isGate2Cut = verdict === 'CUT' && gate === 2;
  // 1. Gate-2 breakdown CUT — immediate. LIST-TO-CLEAR also carries gate:2 but is gated at #4.
  //    Only an unexpired thesis above its tripwire covers it (ruling 7).
  if (isGate2Cut && !(aboveTripwire && !thesisExpired(thesis, nowMs)))
    return { escalate: true, armed: false, reason: 'breakdown' };

  // 1b. THESIS silence (TG1; VN-2 widened) — an expected signal is not news. A declared thesis with
  //     a numeric tripwire silences the UNDERWATER/CUT-CANDIDATE headline AND (VN-2) the
  //     LIST-TO-CLEAR headline (ruling 7: and the Gate-2 CUT) while live holds ABOVE the tripwire → ARM, no headline (the
  //     pre-peak trough's band-top "clear" is the dip the declared abort level supersedes — RC7).
  //     Below the tripwire, fall through to the normal escalation so the real risk headlines.
  //     No thesis / no numeric tripwire / no price → skip (byte-identical).
  if (aboveTripwire && (underwater || isGate2Cut || verdict === 'CUT-CANDIDATE' || verdict === 'LIST-TO-CLEAR'))
    return { escalate: false, armed: true, reason: 'thesis-armed', thesis };

  // BT2: on a lot ≥ BIG_TICKET_GP per unit the support level is context only (provisional cut-trigger-level).
  const belowSupport = !bigTicketUnit && price != null && support != null && price < support;
  const throughTrigger = belowSupport && cutTrigger != null && price < cutTrigger;

  // 2. Structural break: CONVINCINGLY through the trigger (immediate) OR below support PERSISTED for
  //    ≥ persistMs (time-based; was "2 consecutive passes"). Codifies require-conviction.
  if (throughTrigger || (belowSupport && belowSupportMs >= persistMs))
    return { escalate: true, armed: false, reason: 'structural' };

  // 3. Gate-D clean-momentum CUT-CANDIDATE — arm-then-confirm on TIME: escalate once underwater has
  //    persisted ≥ persistMs; before that it ARMS (visible note, not a headline).
  if (verdict === 'CUT-CANDIDATE' && gate === 'D') {
    if (underwaterMs >= persistMs) return { escalate: true, armed: false, reason: 'cut-candidate' };
    return { escalate: false, armed: true, reason: 'cut-candidate-armed' };
  }

  // 4. LIST-TO-CLEAR (a 2h-momentum breakdown that is NOT the gate-2 underwater CUT) — arm-then-confirm
  //    on TIME: escalate to a headline only once the breakdown has persisted ≥ persistMs; a single
  //    flicker only ARMS. This is the cadence-independent fix for the fast-loop flicker headlines
  //    (a momentum reading that flips clean↔breakdown each minute never reaches a headline).
  if (verdict === 'LIST-TO-CLEAR') {
    if (breakdownMs >= persistMs) return { escalate: true, armed: false, reason: 'clear' };
    return { escalate: false, armed: true, reason: 'clear-armed' };
  }

  // 5. A single non-convincing graze of support → arm (visible note), no headline.
  if (belowSupport) return { escalate: false, armed: true, reason: 'structural-armed' };

  return { escalate: false, armed: false, reason: null };
}

// --- V2-P4b PATH DOMINANCE PERSISTENCE (arm-then-confirm + hysteresis) -----------------------
// The path engine (js/held-item-strategy.mjs) re-weighs an item's candidate theses EVERY pass; its `dominant`
// is the INSTANTANEOUS top-ranked path and its `migration` flag is RAW (dominant ≠ enteredUnder,
// no memory). On a choppy read two near-tied paths can trade the top spot pass-to-pass — surfacing
// that as a fresh "migrated to X" headline every tick is exactly the whiplash the alert layer
// already learned to gate. So dominance gets the SAME arm-then-confirm discipline convictionGate
// gives alerts: a challenger path must (a) beat the confirmed path by a HYSTERESIS margin AND
// (b) hold the top spot for PATH_PERSIST_MS of WALL-CLOCK time before it becomes the persisted
// `currentPath` (the one the headline renders). A flip back to the confirmed path while a
// challenger is arming DISARMS it — so pure flapping never confirms. This lives HERE (not in the
// dependency-free js/held-item-strategy.mjs) because it is stateful cross-pass memory keyed on the watch-state
// entry, exactly like convictionGate; it takes already-derived path KEYS (never imports held-item-strategy.mjs),
// so watchstate.mjs stays paths-agnostic and this stays a pure function.
//
// ⚠ PLACEHOLDERS (honesty rule 4): PATH_PERSIST_MS and PATH_HYSTERESIS_MARGIN encode the SHAPE of
// the whiplash guard (a path change is a bigger structural claim than an alert, so it confirms
// SLOWER and stickier — PATH_PERSIST_MS > ALERT_PERSIST_MS), NOT a calibrated magnitude. P6's
// evidence-based viability (walk-forward per item×path) is what would validate these; until then
// they are unvalidated and cited nowhere as calibrated.
export const PATH_PERSIST_MS = 8 * 60 * 1000;   // a dominance FLIP must hold this long to confirm (2× ALERT_PERSIST_MS)
export const PATH_HYSTERESIS_MARGIN = 0.05;     // a challenger must beat the incumbent's viability by ≥ this to even ARM

// Migration = a CONFIRMED current path that differs from the path the lot was entered under.
const migrated = (cur, enteredUnder) => !!(cur != null && enteredUnder != null && cur !== enteredUnder);

/* PURE. The path-dominance arm-then-confirm gate. Given the PRIOR watch-state entry (for its
   persisted currentPath / pathArmedKey / pathArmedSince) and THIS pass's instantaneous dominant
   path key (+ its viability and the incumbent path's re-scored viability, for the hysteresis
   margin), decide the persisted currentPath after this pass, whether a challenger is arming, and
   whether a migration CONFIRMED this tick. now = ms. Never mutates; every input optional.

   Returns { currentPath, armedKey, armedSince, confirmedThisPass, arming, armedMs, migration,
             enteredUnder, persistMs }.

   Contract:
     - No prior currentPath (first pass / a fresh episode with prior nulled by the caller): adopt
       the current dominant IMMEDIATELY as currentPath (nothing established to whiplash).
     - Dominant == currentPath: re-affirmed → DISARM any pending challenger (the flap guard).
     - Dominant != currentPath (a FLIP):
         · Hysteresis: the challenger must beat the incumbent's viability by ≥ hysteresisMargin
           (a near-tie is noise) — else keep currentPath and disarm. When viabilities are absent
           the margin can't be applied, so it degrades to the time gate alone.
         · Time: an armed challenger of the SAME key confirms once it has been armed ≥ persistMs;
           before that it stays armed (currentPath unchanged). A different/first challenger arms
           afresh (armedSince = now). */
export function pathPersistence(prior, {
  dominantKey = null, dominantViability = null, incumbentViability = null,
  enteredUnder = null, now = null, persistMs = PATH_PERSIST_MS, hysteresisMargin = PATH_HYSTERESIS_MARGIN,
} = {}) {
  const priorCurrent = (prior && prior.currentPath != null) ? prior.currentPath : null;
  const base = { armedKey: null, armedSince: null, confirmedThisPass: false, arming: false, armedMs: 0,
    enteredUnder, persistMs };
  const done = (currentPath, extra = {}) => ({
    ...base, currentPath, migration: migrated(currentPath, enteredUnder), ...extra });

  // Initial establishment — nothing to whiplash against; adopt the current dominant now.
  if (priorCurrent == null) return done(dominantKey ?? null);
  // Re-affirmed — the dominant is still the confirmed path → disarm any pending challenger.
  if (dominantKey == null || dominantKey === priorCurrent) return done(priorCurrent);

  // A FLIP. Hysteresis: require a decisive margin over the incumbent (a near-tie is flap noise).
  const haveVia = dominantViability != null && incumbentViability != null;
  const decisive = haveVia ? (dominantViability - incumbentViability) >= hysteresisMargin : true;
  if (!decisive) return done(priorCurrent);   // marginal flip → hold the confirmed path, disarm

  // Decisive flip → arm-then-confirm on TIME (cadence-independent, mirrors convictionGate).
  const armedKey = (prior && prior.pathArmedKey != null) ? prior.pathArmedKey : null;
  const armedSince = (prior && prior.pathArmedSince != null) ? prior.pathArmedSince : null;
  if (armedKey === dominantKey && armedSince != null) {
    const armedMs = elapsed(armedSince, now);
    if (now != null && armedMs >= persistMs)
      return done(dominantKey, { confirmedThisPass: true, armedMs });   // CONFIRM the migration
    return { ...base, currentPath: priorCurrent, migration: migrated(priorCurrent, enteredUnder),
      armedKey: dominantKey, armedSince, arming: true, armedMs };        // still arming
  }
  // Arm afresh (new/different challenger, or not previously armed).
  return { ...base, currentPath: priorCurrent, migration: migrated(priorCurrent, enteredUnder),
    armedKey: dominantKey, armedSince: now, arming: true, armedMs: 0 };
}

// --- VN-1 DISPLAYED-VERDICT PERSISTENCE (arm-then-confirm for the LABEL, not just the alert) --
// RC4 of PLAN-VERDICT-NOISE: the V4/V7 convictionGate debounces the HEADLINE, but the table's
// verdict LABEL still showed the instantaneous per-pass momVerdict — so one render could print
// `⚠ LIST-TO-CLEAR` in the table while the note called the same read "a flicker at this cadence".
// verdictPersistence extends the SAME arm-then-confirm discipline to the DISPLAYED label, keyed on
// the watch-state entry exactly like pathPersistence above. It is a DISPLAY layer: momVerdict is
// UNTOUCHED and stays the raw logged decision; only what the table/notes RENDER is gated.
//
// SEVERITY RANK drives the asymmetry: only an ESCALATION (a scarier candidate than the incumbent)
// must arm-then-confirm; a calmer-or-EQUAL candidate is adopted IMMEDIATELY — de-escalation never
// lingers on a scary label. HOLD / UNDERWATER / FALLING all rank 0, so the mv-null token set
// renders exactly as today (the HOLD↔UNDERWATER flip is F2's PARKED dead-band, deliberately not
// fixed here — clean chunk separation).
//
// INVARIANTS (structurally preserved):
//   - the Gate-2 breakdown CUT bypasses the timer via `immediate` (caller sets it from
//     mv.action==='CUT' && mv.gate===2, unless a declared thesis covers it — ruling 7) — the
//     same carve-out convictionGate #1 encodes for the alert layer.
//   - NO-READ demotion (RC3): a NO-READ candidate against a non-NO-READ incumbent keeps the
//     incumbent label and sets `unreliableThisPass` (rendered as a "(read unreliable this pass)"
//     note) — a feed artifact stops interleaving with real verdicts. NO-READ is the label only
//     on first sight (no incumbent).
//
// ⚠ PLACEHOLDER (honesty rule 4): VERDICT_PERSIST_MS defaults to ALERT_PERSIST_MS (4m) — the
// SHAPE of the guard, not a calibrated magnitude (n=1 replay session). F1-retro/analyze owns
// later calibration off the suggestions ledger.
export const VERDICT_PERSIST_MS = ALERT_PERSIST_MS;

// Severity rank of a display token. CUT (any CUT-headlined verdict incl. the structural-break
// form) = 3; the escalated-but-softer CUT-CANDIDATE / LIST-TO-CLEAR = 2; everything else
// (HOLD / UNDERWATER / FALLING / NO-READ / DIURNAL-WATCH / SHOCK-WATCH / the HOLD—… family) = 0,
// so those adopt immediately and today's rendering is unchanged for them.
export function verdictSeverity(token) {
  if (token === 'CUT') return 3;
  if (token === 'CUT-CANDIDATE' || token === 'LIST-TO-CLEAR') return 2;
  return 0;
}

/* PURE. The displayed-verdict arm-then-confirm gate (mirrors pathPersistence). `prior` is the
   watch-state entry (fields displayVerdict / verdictArmedKey / verdictArmedSince — ADDITIVE, a
   legacy entry without them behaves as first sight). `candidate` is THIS pass's raw verdict token;
   `immediate` bypasses the timer (the Gate-2 breakdown CUT invariant). now = ms.

   Returns { displayVerdict, armedKey, armedSince, arming, armedMs, confirmedThisPass,
             unreliableThisPass, persistMs }.

   Contract:
     - immediate → adopt the candidate NOW (disarm anything pending).
     - no incumbent (first sight / fresh episode with prior nulled by the caller) → adopt.
     - candidate === incumbent → re-affirmed, disarm.
     - candidate 'NO-READ' with a non-NO-READ incumbent → keep the incumbent,
       unreliableThisPass:true (never arms anything).
     - severity(candidate) ≤ severity(incumbent) → adopt immediately (calm never waits).
     - ESCALATION → arm-then-confirm on TIME: the same candidate must hold ≥ persistMs before it
       becomes the displayed label; until then the incumbent renders with the challenger arming.
       A different challenger re-arms afresh (the clock does not transfer). */
export function verdictPersistence(prior, {
  candidate = null, immediate = false, now = null, persistMs = VERDICT_PERSIST_MS,
} = {}) {
  const incumbent = (prior && prior.displayVerdict != null) ? prior.displayVerdict : null;
  const base = { armedKey: null, armedSince: null, arming: false, armedMs: 0,
    confirmedThisPass: false, unreliableThisPass: false, persistMs };
  if (candidate == null) return { ...base, displayVerdict: incumbent };
  if (immediate) return { ...base, displayVerdict: candidate, confirmedThisPass: incumbent !== candidate };
  if (incumbent == null) return { ...base, displayVerdict: candidate };
  if (candidate === incumbent) return { ...base, displayVerdict: incumbent };
  if (candidate === 'NO-READ') return { ...base, displayVerdict: incumbent, unreliableThisPass: true };
  if (verdictSeverity(candidate) <= verdictSeverity(incumbent))
    return { ...base, displayVerdict: candidate };   // calmer-or-equal → adopt immediately
  // Escalation → arm-then-confirm on TIME (cadence-independent, mirrors convictionGate/pathPersistence).
  const armedKey = (prior && prior.verdictArmedKey != null) ? prior.verdictArmedKey : null;
  const armedSince = (prior && prior.verdictArmedSince != null) ? prior.verdictArmedSince : null;
  if (armedKey === candidate && armedSince != null) {
    const armedMs = elapsed(armedSince, now);
    if (now != null && armedMs >= persistMs)
      return { ...base, displayVerdict: candidate, confirmedThisPass: true, armedMs };
    return { ...base, displayVerdict: incumbent, armedKey: candidate, armedSince, arming: true, armedMs };
  }
  return { ...base, displayVerdict: incumbent, armedKey: candidate, armedSince: now, arming: true, armedMs: 0 };
}

// --- THIN IO (the only fs surface; never in the tested path) -------------------------------
// loadState degrades to {} on ANY failure (missing file, corrupt JSON) — a bad state file must
// never break a pass. saveState writes the whole keyed map compactly, creating .cache/ if needed.
export function loadState(statePath) {
  try {
    const raw = fs.readFileSync(statePath, 'utf8');
    const obj = JSON.parse(raw);
    return (obj && typeof obj === 'object') ? obj : {};
  } catch {
    return {};
  }
}
export function saveState(statePath, state) {
  fs.mkdirSync(dirname(statePath), { recursive: true });
  fs.writeFileSync(statePath, JSON.stringify(state ?? {}));
}
