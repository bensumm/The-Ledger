/**
 * item-context.mjs — the Pipeline-v2 ITEM CONTEXT CHAIN + the ONE shared held-verdict renderer (chunk P0).
 *
 * WHY THIS EXISTS. Before P0 the two single-item surfaces disagreed by construction: `quote-items.mjs
 * --positions` and `watch-positions.mjs` each re-derived a held lot's verdict inline, from DIFFERENT inputs.
 * quote-items.mjs never read the live offer book or the watch loop's cross-pass memory, so it could not
 * print the `HOLD — ask filling` (V3 Gate-D) softening or any conviction-timer state — watch-positions.mjs
 * could. Same lot, two answers. This module is the single home that ends the fork: one staged
 * enricher chain builds an `ItemContext`, and one parameterized renderer turns it into either
 * surface's verdict string. Both surfaces call the SAME functions here, so the matrix cannot drift.
 *
 * THE CHAIN (staged, PURE enrichers — the momVerdict optional-degradation precedent: a missing
 * stage input degrades downstream, it never throws):
 *
 *   identity → market → history → intraday → position → (validate / paths: LATER chunks)
 *
 *   identity  { id, name }
 *   market    { row }                     Tier-0 computeQuote row (js/quotecore.js) — the live read
 *   history   { phase, termStructure }    multi-day trajectory; termStructure is a P3 extension point
 *   intraday  { ts5m, ts6h, ts1h, reach } Tier-2 per-item series (+ P2 reach candidate for validate)
 *   position  { held, qty, avgCost, be, lotValue, ask, bid, askFilling, lotCtx, mv,
 *               deltas, gate, newStateEntry, thesis }
 *
 * PURITY / IO BOUNDARY. NOTHING here fetches or touches fs. The CALLER loads the data (loadSnapshot /
 * fetchItemInputs for market+intraday, offers.json via lib/offers.mjs for the book, the watch-state
 * entry via lib/watchstate.mjs, the hold-thesis entry via lib/holdthesis.mjs, and the descriptive
 * support level from the already-fetched ts1h) and feeds it in. That keeps every stage
 * node-importable + fixture-tested with no network. The position stage's conviction math is the pure
 * computeDeltas / advanceState / convictionGate from watchstate.mjs — quote-items.mjs gains the same
 * arm-then-confirm read watch-positions.mjs has, off the SAME shared state file.
 *
 * THE POSITION STAGE loads (via its caller) offers.json + watch-state for ALL consumers — that is
 * precisely what gives `quote-items.mjs --positions` the askFilling softening + conviction timers it
 * previously lacked. `ask`/`bid` are NORMALIZED offers `{ price, filled, total }` so a caller can
 * source them from offers.json (quote) OR the live exchange log (watch) without this module caring.
 *
 * THE RENDERER is shared and PARAMETERIZED, not forked: `renderHeldVerdict(ctx, { mode })` emits
 * `compact` (the quote-items.mjs table Verdict cell) or `verbose` (the watch-positions.mjs heldAction line) off the
 * SAME `heldMomVerdict(ctx)` decision. Both strings are reproduced VERBATIM from the pre-P0 inline
 * functions so existing output stays byte-identical; only the shared source of `mv` changed.
 */
import { computeQuote, momVerdict, breakEven, phase, askIsFilling, BIG_TICKET_GP, FRESH_HOURS } from '../../../js/quotecore.js';
import { fmtP } from '../../../js/money-format.js';
import { realityClause, diurnalTimedLap } from '../../../js/windowread.mjs';   // PLAN-DIURNAL-RECENCY-GUARD 2c — the ONE reality-flag renderer; '' on a clean/absent read, so a clean row stays byte-identical
import { computeDeltas, advanceState, convictionGate, pathPersistence,
  verdictPersistence, VERDICT_PERSIST_MS } from '../thesis/watchstate.mjs';
import { parseHorizonDate, thesisExpired } from '../thesis/holdthesis.mjs';   // TF3 — the ONE shape test for a date-valued horizon
import { firstAsk } from './levelvol.mjs';
import { ownFillRow, ownOfferPrint } from '../thesis/ownfill.mjs';   // BT18; BT22
import { enumeratePaths, weighPaths } from '../../../js/held-item-strategy.mjs';

// ---------------------------------------------------------------------------
// STAGE ENRICHERS — each (ctx, input) → ctx, mutating exactly one namespace and returning ctx so
// they chain. A fresh ctx is `{}`. Nulls in / missing prior namespaces degrade gracefully.
// ---------------------------------------------------------------------------

/* identity — the item's id + display name (the only always-present namespace). */
export function identityStage(ctx, { id, name } = {}) {
  ctx.identity = { id: id ?? null, name: name ?? (id != null ? '#' + id : null) };
  return ctx;
}

/* market — the Tier-0 live read. `inp` is fetchItemInputs()'s output (latest/ts5m/ts6h/vol24[/ts1h]);
   held/asked/limit/guide match computeQuote's existing call sites. Row is null only if computeQuote
   is handed nothing usable (it tolerates missing feeds itself). */
export function marketStage(ctx, { inp = {}, guide = null, limit = null, held = false, asked = true } = {}) {
  ctx.market = { row: computeQuote({ ...inp, guide, limit, held, asked }) };
  return ctx;
}

/* history — multi-day trajectory. phase() over the 6h series (spike/decay/basing); termStructure is
   the P3 read (js/termstructure.mjs — 1/3/7/14/28d + durable floor + typical fluctuation), passed in by
   the caller when it has a daily-mid series. Left null when absent so downstream `?? null`-degrades; the
   BUY-side floorValidator reads it (a HELD lot on this chain is a sell decision → floorValidator degrades
   regardless, so quote-items.mjs --positions deliberately leaves it null). */
export function historyStage(ctx, { ts6h = null, termStructure = null } = {}) {
  ctx.history = { phase: ts6h ? phase(ts6h) : null, termStructure };
  return ctx;
}

/* intraday — the Tier-2 per-item series the position/verdict stages read (ts5m drives momVerdict's
   Gates 1/2/D; ts1h feeds the window/support context). P2 wired the reach extension point: an
   optional `reach` candidate `{ side:'ask'|'bid', level, windowHours?, nights?, now? }` rides this
   namespace so js/validate.mjs's reachValidator can score a would-be bid/ask against the ts1h window
   read WITHOUT this module (or the validator) fetching anything — the caller sets both series + level.
   Bands are still a later extension point; `reach` defaults to null so existing callers are unchanged. */
export function intradayStage(ctx, { ts5m = null, ts6h = null, ts1h = null, reach = null } = {}) {
  ctx.intraday = { ts5m, ts6h, ts1h, reach };
  return ctx;
}

// ---------------------------------------------------------------------------
// VN-1 DISPLAYED-VERDICT layer — ONE home for the token + label so the table cell and the note
// can never disagree (RC4 of PLAN-VERDICT-NOISE dissolves by construction). The RAW verdict
// (momVerdict + the mv-null fallbacks) is UNTOUCHED and stays what the suggestions ledger logs;
// this layer only decides what the two surfaces RENDER, via watchstate.verdictPersistence.
// ---------------------------------------------------------------------------

/* rawHeldToken — the ONE raw display token for a held lot (byte-identical to the pre-VN-1
   watch-positions.mjs heldVerdict()): the momVerdict verdict string when one fired, else the
   UNDERWATER / HOLD / NO-QUOTE fallbacks. This is what the ledger logs (raw, honest)
   and what feeds the persistence gate as the candidate. */
export function rawHeldToken(row, be, mv) {
  if (mv) return mv.verdict;
  if (!row) return 'NO-QUOTE';
  if (row.quickSell != null && be != null && row.quickSell < be) return 'UNDERWATER';
  return row.quickSell != null ? 'HOLD' : 'NO-QUOTE';
}

// VN-3 (F2) — the PARKED-at-break-even dead-band. RC1: a lot whose break-even sits INSIDE the 5m
// noise band flips HOLD↔UNDERWATER on every print ("is live above BE?" is a coin-flip per pass —
// the Berserker shape: BE 3.15m, live 3.10–3.17m). Both tokens rank severity 0 (deliberately, so
// the mv-null set stayed byte-identical in VN-1), so persistence alone can't stop that flap. When
// live sits within a dead-band of BE on a CLEAN read, the display names the actual situation —
// `PARKED — at break-even (±X)` — instead of alternating, and watch-positions.mjs suppresses the ungated
// UNDERWATER headline inside the band. Display-only; the raw HOLD/UNDERWATER token still flips underneath (logged).
// ⚠ BOTH PLACEHOLDERS (rule 4, n=1 session): dead-band = HALF the current 2h raw band width
// (BE_DEADBAND_BAND_FRAC), floored at a fixed pct of BE (BE_DEADBAND_MIN_PCT) — shape, not
// calibration; F1-retro owns tuning.
export const BE_DEADBAND_BAND_FRAC = 0.5;    // fraction of the 2h raw band width
export const BE_DEADBAND_MIN_PCT = 0.005;    // floor: ±0.5% of break-even

// TF3 (PLAN-THESIS-FRAME) — thesis-as-frame helpers, ONE home so compact/verbose/watch agree.
const localMidnightMs = t => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };

/* thesisUntil — { until, expired, dayBit, untilBit, mmdd } for a date-valued horizon, else null.
   EOD-local: live THROUGH its date; day counts inclusive from declaration (day 1 = declared day). */
export function thesisUntil(thesis, nowMs = Date.now()) {
  const until = parseHorizonDate(thesis && thesis.horizon);
  if (!until) return null;
  const expired = thesisExpired(thesis, nowMs);
  let dayBit = '';
  if (thesis.ts != null) {
    const declared = localMidnightMs(thesis.ts * 1000);
    const k = Math.round((localMidnightMs(nowMs) - declared) / 86400000) + 1;
    const n = Math.round((until.getTime() - declared) / 86400000) + 1;
    if (k >= 1 && n >= k) dayBit = ` · day ${k}/${n}`;
  }
  const mmdd = `${String(until.getMonth() + 1).padStart(2, '0')}-${String(until.getDate()).padStart(2, '0')}`;
  const wd = until.toLocaleDateString(undefined, { weekday: 'short' });
  return { until, expired, dayBit, untilBit: ` · until ${wd} ${mmdd}`, mmdd };
}

// abortOf — a lot's declared abort level; pass it the UNPRUNED store's entry, since a lapsed plan's level still binds.
export const abortOf = thesis => (thesis && thesis.tripwire != null) ? thesis.tripwire : null;

/* heldCause — the ONE firing-gate token for a fired verdict (PLAN-BIG-TICKET BT1); null for the
   HOLD family. Callers with no mv name their own gate (underwater). */
export function heldCause(mv) {
  if (!mv) return null;
  return mv.action === 'NO_READ'       ? 'no-read'
       : mv.action === 'DIURNAL_WATCH' ? 'diurnal'
       : mv.action === 'SHOCK_WATCH'   ? 'shock'
       : mv.action === 'CUT'           ? (mv.gate === 'D' ? 'persistence' : '2h-break')
       : mv.action === 'CLEAR'         ? '2h-break'
       : null;
}

/* machineryShort — the frame's `(machinery: …)` clause; null on agreement (HOLD-family) AND on a
   bare mv-null UNDERWATER (underwater IS the plan); fired verdicts always show. */
export function machineryShort(row, be, mv) {
  const HOLD_FAMILY = new Set(['HOLD_STRONG', 'HOLD_WATCH', 'HOLD_FILLING', 'HOLD_FRESH', 'HOLD_WAIT']);
  if (mv) {
    if (HOLD_FAMILY.has(mv.action)) return null;
    const why = mv.action === 'NO_READ'       ? 'unreliable read'
              : mv.action === 'DIURNAL_WATCH' ? 'quiet-hour trough'
              : mv.action === 'SHOCK_WATCH'   ? 'volume shock'
              : mv.action === 'CUT'           ? (mv.gate === 'D' ? 'underwater through a liquid window' : '2h breakdown & underwater')
              : mv.action === 'CLEAR'         ? '2h breakdown'
              : null;
    return `${mv.verdict}${why ? ` — ${why}` : ''}`;
  }
  return null;
}

/* expiredPlanWrap — hard lapse: past the failure date the machinery verdict returns to the front,
   EXPIRED-wrapped (null when n/a); self-limiting via the untouched ~14d TTL prune. */
export function expiredPlanWrap(thesis, machineryText, nowMs = Date.now()) {
  const tu = thesisUntil(thesis, nowMs);
  if (!tu || !tu.expired) return null;
  return `PLAN EXPIRED ${tu.mmdd}${thesis.path != null ? ` (${thesis.path})` : ''} — reassess · machinery: ${machineryText}`;
}

/* thesisDiurnalExit — the frame's fallback exit for a declared plan with a tripwire and no exitPrice: the 7-night
   diurnal ask off the in-hand 1h series, with its reality read (rendered only on this fallback). ONE home so watch
   and quote frame the same exit (BT1). ⚠ DT4b may refit the lap over a 14-day window on a gate-passing item. */
export function thesisDiurnalExit(thesis, ts1h, row) {
  const none = { diurnalAsk: null, peakReality: null };
  if (!thesis || thesis.tripwire == null || thesis.exitPrice != null || !ts1h || !row) return none;
  try {
    const lap = diurnalTimedLap(ts1h, { nights: 7, liveLo: row.quickBuy ?? null, liveHi: row.quickSell ?? null });
    const diurnalAsk = (!lap.degraded && lap.ask != null) ? lap.ask : null;
    return { diurnalAsk, peakReality: diurnalAsk != null ? (lap.peakReality ?? null) : null };
  } catch { return none; }
}

/* isParkedAtBE — PURE: a held lot counts as PARKED when no momVerdict fired (a clean read — any
   escalated/softened state keeps its own token) and |live − BE| sits
   inside the dead-band. Returns the dead-band gp (truthy) or null. */
export function parkedDeadband(row, be) {
  if (!row || be == null || row.quickSell == null) return null;
  const bandW = (row.rawBandHi != null && row.rawBandLo != null) ? (row.rawBandHi - row.rawBandLo) : 0;
  const dead = Math.max(BE_DEADBAND_BAND_FRAC * bandW, BE_DEADBAND_MIN_PCT * be);
  return Math.abs(row.quickSell - be) <= dead ? dead : null;
}

/* heldDisplay — compute the persistence-gated DISPLAY read for a held lot. PURE; the caller
   supplies the (possibly nulled-for-fresh) prior watch-state entry and the clock, exactly like
   pathsStage. Returns:
     { raw, token, label, arming, armedKey, armedMs, persistMs, confirmedThisPass,
       unreliableThisPass, mvDisplay, state:{displayVerdict, verdictArmedKey, verdictArmedSince} }
   - `token` is the persistence-gated verdict token; `label` is the FULL rendered string
     (token + an "(X arming ~Nm/Pm)" suffix while a challenger arms, + a
     "(read unreliable this pass — reason)" note on a NO-READ demotion).
   - `mvDisplay` is what renderHeldVerdict consumes: the RAW mv (possibly null) when nothing
     diverges — so rendering is byte-identical to pre-VN-1 — or a `{ synthetic:true, verdict:label,
     raw }` wrapper when the displayed label differs from the raw read.
   - `peakReality` (2c) is the computeReality read for the DERIVED `diurnalAsk` level (js/windowread.mjs —
     watch-positions.mjs takes it off the SAME `diurnalTimedLap` result the ask comes from). It is
     rendered ONLY on the diurnalAsk fallback, never on a declared `thesis.exitPrice`. PAIRING RULE:
     any caller that passes `diurnalAsk` must pass the `peakReality` from the same lap, or the exit
     renders bare again.
   - `state` rides the newStateEntry ADDITIVELY (only watch-positions.mjs persists it; quote reads-only —
     with no watch loop running the prior is stale/absent, so this degrades to the instantaneous
     verdict: an honest degrade, documented in MONITORING.md step 4). */
export function heldDisplay({ row = null, be = null, mv = null, prior = null,
  nowMs = Date.now(), persistMs = VERDICT_PERSIST_MS, thesis = null, diurnalAsk = null,
  peakReality = null } = {}) {
  const raw = rawHeldToken(row, be, mv);
  // VN-2 THESIS RENDER FRAME (RC7; label re-shaped by TF3, PLAN-THESIS-FRAME): a lot with a
  // DECLARED plan whose live price still holds ABOVE the declared tripwire RENDERS as the plan —
  // `PLAN <path> · day k/n · exit <declared> @ <window> · abort < <tripwire> · until <date>
  // (machinery: <disagreeing read>)` — the band-flip read demoted to the machinery parens
  // (machineryShort's suppression rule). The internal persistence token stays 'HOLD — per thesis'
  // so pre-TF3 watch-state entries keep matching (no re-arm on deploy). The exit is the
  // DECLARED exitPrice (falling back to the caller-supplied diurnal ASK off the in-hand 1h series —
  // never the 2h band top, which under-priced the diurnal exit: the 43.60m-band-top-vs-44.22m-peak
  // money leak). A Gate-2 breakdown CUT renders inside the frame's machinery parens (PLAN-BIG-TICKET
  // ruling 7, same rule as convictionGate #1); live at/below the tripwire or past the date → frame off,
  // the CUT is `immediate` again. Display-only: momVerdict + the raw ledger token are untouched.
  const live = row ? row.quickSell : null;
  // TF3: a date horizon bounds the frame — past it the EXPIRED wrap below leads instead (hard lapse).
  const tu = thesis ? thesisUntil(thesis, nowMs) : null;
  const frameActive = !!(thesis && thesis.tripwire != null && live != null && live > thesis.tripwire
    && !(tu && tu.expired));
  const immediate = !frameActive && !!(mv && mv.action === 'CUT' && mv.gate === 2);
  let frameLabel = null, frameExit = null;   // frameExit: the exit the frame rendered — the one sell price (BT1)
  if (frameActive) {
    // PLAN-DIURNAL-RECENCY-GUARD 2c: the exit price this frame prints is a HELD-LOT EXIT. When it comes
    // from the DERIVED diurnal peak (`diurnalAsk`), that level can be a spike-top/stale artifact — the
    // Green-dragon-leather shape, where the same run tagged the level two screens up and this line quoted
    // it bare. So the reality clause rides the fallback. It NEVER rides a DECLARED `thesis.exitPrice`:
    // that number is the operator's own, `peakReality` does not describe it, and tagging it would label
    // Ben's plan with a level's conditions (the same defect read-window-range's repriced-bid gate avoids).
    const declaredExit = thesis.exitPrice != null;
    const exit = thesis.exitPrice ?? diurnalAsk ?? null;
    const exitRC = (!declaredExit && exit != null)
      ? realityClause(peakReality, { side: 'ask', fmt: fmtP, style: 'exit' }) : '';
    frameExit = declaredExit ? exit : exitRC ? null : exit;   // a flagged diurnal level is not a list price (BT1)
    const exitBit = exit != null ? `exit ${fmtP(exit)}${exitRC ? ` ${exitRC}` : ''}` : 'exit per plan';
    const winBit = thesis.window != null ? ` @ ${thesis.window}h local` : '';
    // TF3: the frame leads with the PLAN; a disagreeing machinery read shows beside it, never hidden.
    const mach = machineryShort(row, be, mv);
    frameLabel = `PLAN${thesis.path != null ? ` ${thesis.path}` : ' — per thesis'}${tu ? tu.dayBit : ''}`
      + ` · ${exitBit}${winBit} · abort < ${fmtP(thesis.tripwire)}${tu ? tu.untilBit : ''}`
      + `${mach ? ` (machinery: ${mach})` : ''}`;
  }
  // VN-3 (F2): PARKED dead-band — only reachable on a clean mv-null read (never masks an
  // escalated/softened verdict) and only when no thesis frame governs.
  const quietWait = mv == null || (mv.action === 'HOLD_WAIT' && mv.gate === 'D' && (mv.phase === 'early' || mv.phase === 'break-even'));
  const deadband = (!frameActive && !immediate && quietWait) ? parkedDeadband(row, be) : null;
  const parkedActive = deadband != null;
  const candidate = frameActive ? 'HOLD — per thesis' : parkedActive ? 'PARKED' : raw;
  const vp = verdictPersistence(prior, { candidate, immediate, now: nowMs, persistMs });
  const min = ms => Math.max(0, Math.round((ms || 0) / 60000));
  const token = vp.displayVerdict ?? candidate;
  // the frame's/PARKED's full label replaces the bare token whenever it is what displays
  const parkedShown = parkedActive && token === 'PARKED';
  let label = (frameActive && token === 'HOLD — per thesis') ? frameLabel
    : parkedShown ? `PARKED — at break-even (±${fmtP(Math.round(deadband))})${be != null ? ` — list ≥ ${fmtP(be)}` : ''}`
    : token;
  if (vp.arming && vp.armedKey != null)
    label += ` (${vp.armedKey} arming ~${min(vp.armedMs)}m/${min(persistMs)}m)`;
  if (vp.unreliableThisPass)
    label += ` (read unreliable this pass${row && row.reliableReason ? ` — ${row.reliableReason}` : ''})`;
  // TF3 hard lapse: wraps here AND in the renderers (display-less call sites); forcing the synthetic
  // path below keeps the two from ever both applying to one rendered string.
  const expiredWrap = (tu && tu.expired) ? expiredPlanWrap(thesis, label, nowMs) : null;
  if (expiredWrap) label = expiredWrap;
  const frameShown = frameActive && token === 'HOLD — per thesis';
  const diverges = (vp.displayVerdict !== raw) || vp.arming || vp.unreliableThisPass || frameShown || parkedShown || expiredWrap != null;
  const mvDisplay = diverges
    ? { synthetic: true, kind: expiredWrap != null ? 'expired' : frameShown ? 'frame' : parkedShown ? 'parked' : 'persist', verdict: label, raw }
    : mv;
  return {
    raw, cause: heldCause(mv), frameExit: frameShown ? frameExit : null, token, label, frame: frameShown, parked: parkedShown, arming: vp.arming, armedKey: vp.armedKey,
    armedMs: vp.armedMs, persistMs, confirmedThisPass: vp.confirmedThisPass,
    unreliableThisPass: vp.unreliableThisPass, mvDisplay,
    state: { displayVerdict: vp.displayVerdict ?? candidate,
      verdictArmedKey: vp.arming ? vp.armedKey : null,
      verdictArmedSince: vp.arming ? vp.armedSince : null },
  };
}

/* position — THE load-bearing stage. Reads ctx.market.row + ctx.intraday.ts5m and folds in the lot,
   the live book (ask/bid), the watch-state prior + the declared
   hold thesis. Produces the ONE lotCtx + momVerdict `mv` both surfaces render, plus the conviction
   gate (arm-then-confirm) and the next-pass state entry (the caller persists it — watch does; quote
   reads-only). Every conviction input is optional: absent a watch-state prior / nowMs the
   gate degrades to no-escalation and the verdict is unchanged (the pre-P0 quote-items.mjs behavior).

   inputs:
     held, qty, avgCost, buyTs   the lot (buyTs = oldest lot's unix seconds; feeds the fresh-entry gate)
     ask, bid                    normalized live offers { price, filled, total } | null
     watchStatePrior             the prior `held:<id>` watch-state entry | null (→ first-seen)
     nowMs                       ms clock for the conviction streak durations
     thesisEntry                 the declared hold-thesis entry { exitPrice, tripwire, horizon } | null */
export function positionStage(ctx, {
  held = false, qty = null, avgCost = null, buyTs = null,
  ask = null, bid = null,
  watchStatePrior = null, nowMs = Date.now(), thesisEntry = null, abort = null, diurnalAsk = null,
  peakReality = null, ownLots = null, ownBook = null, buyerOf = null,
} = {}) {
  // BT18: the lot's own fill print is not a 2h break (one home: ownFillRow; watch applies it at build).
  const raw = ctx.market ? ctx.market.row : null;
  const ownPrint = raw && ownBook ? ownOfferPrint(ctx.identity ? ctx.identity.id : null, { low: raw.quickBuy, high: raw.quickSell }, ownBook, nowMs) : null;
  const filled = held && raw ? ownFillRow(raw, ownLots, nowMs) : raw;
  const row = ctx.market ? (ctx.market.row = filled && ownPrint ? { ...filled, ownOffer: ownPrint } : filled) : filled;
  const ts5m = ctx.intraday ? ctx.intraday.ts5m : null;
  const be = held
    ? (avgCost != null ? breakEven(avgCost) : null)
    : (row && row.quickBuy != null ? breakEven(row.quickBuy) : null);
  const lotValue = (held && qty != null && avgCost != null) ? qty * avgCost : null;
  const askFilling = askIsFilling(row, ask);
  const lotCtx = { buyTs: buyTs ?? null, askFilling, askPrice: ask ? ask.price ?? null : null, abort: abort ?? abortOf(thesisEntry),
    firstAsk: held && buyerOf ? firstAsk({ row, unitCost: avgCost, be, buyer: buyerOf(row), ownAsk: ask ? ask.price ?? null : null, ageDays: buyTs != null ? (nowMs / 1000 - buyTs) / 86400 : null }) : null };
  // The ONE momVerdict both surfaces render — computed once, off the full lotCtx (the fork's cure).
  const mv = held ? momVerdict(row, be, lotValue, ts5m, undefined, lotCtx) : null;

  // Conviction (arm-then-confirm) — the timers quote-items.mjs previously lacked. Pure watchstate math over
  // the shared state file. Guarded shape: any missing input degrades to a no-escalation gate.
  let deltas = null, gate = { escalate: false, armed: false, reason: null }, newStateEntry = null;
  if (held && row) {
    const cur = {
      identity: `hld:${qty}:${avgCost != null ? Math.round(avgCost) : ''}`,
      instabuy: row.quickSell, mom: row.mom, bandTop: row.rawBandHi, breakEven: be,
    };
    deltas = computeDeltas(watchStatePrior, cur, nowMs);
    newStateEntry = advanceState(watchStatePrior, cur, nowMs);
    gate = convictionGate({
      verdict: mv && mv.verdict, gate: mv && mv.gate,
      price: row.quickSell,
      underwaterMs: deltas.underwaterMs, breakdownMs: deltas.breakdownMs,
      thesis: thesisEntry, underwater: deltas.underwater, nowMs,
    });
  }

  // VN-1: the persistence-gated DISPLAY read (one home; both surfaces render from it via
  // renderHeldVerdict). A fresh episode (first-seen / reset) drops the prior so a re-bought lot
  // re-establishes its label, mirroring the conviction counters. Fields ride newStateEntry
  // ADDITIVELY (only watch-positions.mjs persists; quote is read-only per the P0 contract).
  let display = null;
  if (held && row) {
    const freshD = deltas ? (deltas.firstSeen || deltas.reset) : true;
    const de = diurnalAsk != null ? { diurnalAsk, peakReality }
      : thesisDiurnalExit(thesisEntry, ctx.intraday ? ctx.intraday.ts1h : null, row);
    display = heldDisplay({ row, be, mv, prior: freshD ? null : watchStatePrior, nowMs,
      thesis: thesisEntry, diurnalAsk: de.diurnalAsk, peakReality: de.peakReality });   // VN-2 frame; the diurnal fallback exit travels with its reality read (2c)
    if (newStateEntry) {
      newStateEntry.displayVerdict = display.state.displayVerdict;
      newStateEntry.verdictArmedKey = display.state.verdictArmedKey;
      newStateEntry.verdictArmedSince = display.state.verdictArmedSince;
    }
  }

  ctx.position = {
    ownPrint,
    held, qty, avgCost, buyTs: buyTs ?? null, be, lotValue,
    ask, bid, askFilling, lotCtx, mv, display,
    deltas, gate, newStateEntry, thesis: thesisEntry ?? null,
  };
  return ctx;
}

/* --- paths stage (V2-P4b) — the path-engine slice of the chain ------------------------------------
   Derives the js/held-item-strategy.mjs scoring context from the already-built namespaces (market row + history
   phase + position lot), enumerates + weighs the candidate paths, and runs the P4b PERSISTENCE GATE
   (pathPersistence, lib/watchstate.mjs — arm-then-confirm + hysteresis) against the prior watch-state
   entry so a flapping weight can never whiplash the headline path. PURE — no fetch, no fs; the caller
   supplies the prior state entry + clock, exactly like positionStage's conviction inputs.

   enteredUnder source (P4b contract): the tracked hold-thesis entry's `enteredUnder` (declared via
   `declare-thesis.mjs set --path`), read off ctx.position.thesis; null when undeclared — NEVER fabricated.
   The declared `path` field additionally SEEDS the incumbent when the watch-state entry carries no
   persisted currentPath yet (a declared plan shouldn't be displaced without arm-then-confirm just
   because the state file is fresh).

   Persistence fields ride the position stage's `newStateEntry` ADDITIVELY (`currentPath` /
   `pathArmedKey` / `pathArmedSince` / `enteredUnder`) so the ONE writer (watch-positions.mjs) persists them
   with the entry it already saves; quote-items.mjs builds the same ctx but never persists (P0 read-only
   contract). `fresh` (first-seen / reset, from position deltas) drops the prior so a re-bought lot
   re-establishes its path from scratch, mirroring the conviction counters. */
export function pathsStage(ctx, { watchStatePrior = null, nowMs = Date.now(), fresh = null } = {}) {
  const row = ctx.market ? ctx.market.row : null;
  const ph = ctx.history ? ctx.history.phase : null;
  const p = ctx.position || {};
  // fresh (first-seen / reset ⇒ drop the prior) defaults off the position stage's own deltas,
  // so buildItemContext callers don't have to pre-compute what the chain already knows.
  const isFresh = fresh != null ? !!fresh : !!(p.deltas && (p.deltas.firstSeen || p.deltas.reset));
  const thesis = p.thesis || null;
  const enteredUnder = thesis && thesis.enteredUnder != null ? thesis.enteredUnder : null;
  const declaredPath = thesis && thesis.path != null ? thesis.path : null;
  const ts = ctx.history ? ctx.history.termStructure : null;
  const floor = (ts && ts.hasData && ts.floor != null) ? ts.floor : null;
  const live = row ? (row.quickSell ?? row.mid ?? null) : null;
  // the DERIVED scoring context js/held-item-strategy.mjs speaks (all fields optional; absence degrades there)
  const derived = {
    held: !!p.held,
    regime: row ? (row.falling ? 'falling' : row.rising ? 'rising' : (row.regime && row.regime.ok ? 'flat' : null)) : null,
    phase: ph ? (ph.phase ?? null) : null,
    mom: row ? (row.mom ?? null) : null,
    underwater: (p.be != null && row && row.quickSell != null) ? row.quickSell < p.be : undefined,
    aboveFloor: (floor != null && live != null) ? live >= floor : undefined,
    breakEven: p.be ?? null,
    quickBuy: row ? row.quickBuy : null, quickSell: row ? row.quickSell : null,
    optBuy: row ? row.optBuy : null, optSell: row ? row.optSell : null,
    floor,
    reliable: row ? row.reliable : undefined,
    bandWidthPct: (row && row.optBuy > 0 && row.optSell != null) ? (row.optSell - row.optBuy) / row.optBuy : null,
    enteredUnder,
    waitBand: !!(p.mv && p.mv.action === 'HOLD_WAIT' && p.mv.phase !== 'sell-option'),
  };
  const weighedRes = weighPaths(enumeratePaths(derived), derived);   // {dominant, weighed, enteredUnder, migration(RAW)}
  // Persistence: seed the incumbent from the DECLARED path when no persisted currentPath exists yet.
  const prior0 = isFresh ? null : watchStatePrior;
  const prior = (prior0 && prior0.currentPath != null) ? prior0
    : (declaredPath != null ? { ...(prior0 || {}), currentPath: declaredPath } : prior0);
  const incumbentKey = prior && prior.currentPath != null ? prior.currentPath : null;
  const incumbent = incumbentKey != null ? weighedRes.weighed.find(w => w.key === incumbentKey) : null;
  const persisted = pathPersistence(prior, {
    dominantKey: weighedRes.dominant ? weighedRes.dominant.key : null,
    dominantViability: weighedRes.dominant ? weighedRes.dominant.viability : null,
    incumbentViability: incumbent ? incumbent.viability : null,
    enteredUnder, now: nowMs,
  });
  ctx.paths = { ...weighedRes, persisted, declaredPath };
  // fold the persistence fields into the next-pass state entry (ADDITIVE; only watch-positions.mjs saves it)
  if (ctx.position && ctx.position.newStateEntry) {
    ctx.position.newStateEntry.currentPath = persisted.currentPath ?? null;
    ctx.position.newStateEntry.pathArmedKey = persisted.armedKey ?? null;
    ctx.position.newStateEntry.pathArmedSince = persisted.armedSince ?? null;
    ctx.position.newStateEntry.enteredUnder = enteredUnder ?? null;
  }
  return ctx;
}

/* buildItemContext — compose the whole chain from per-stage inputs. Any stage's input may be omitted
   (that namespace still initialises, degrading downstream). Returns the ctx object. `paths` (P4b)
   runs the path stage after position; pass `{ watchStatePrior, nowMs, fresh }` (or `true` for
   defaults) to weigh + persistence-gate the lot's thesis-paths. */
export function buildItemContext({ identity = {}, market = {}, history = {}, intraday = {}, position = null, paths = null } = {}) {
  const ctx = {};
  identityStage(ctx, identity);
  marketStage(ctx, market);
  historyStage(ctx, history);
  intradayStage(ctx, intraday);
  if (position) positionStage(ctx, position);
  if (paths) pathsStage(ctx, paths === true ? {} : paths);
  return ctx;
}

// ---------------------------------------------------------------------------
// SHARED HELD-VERDICT RENDERER — one home, two parameterized outputs. Both read ctx.position.mv
// (the single momVerdict decision) so the two surfaces can never disagree on the verdict.
// ---------------------------------------------------------------------------

/* The ONE held-verdict decision. Returns the position stage's momVerdict (or null when not held /
   not escalated). Both render modes and both surfaces consume this. */
export function heldMomVerdict(ctx) {
  return ctx && ctx.position ? ctx.position.mv : null;
}

/* COMPACT — the quote-items.mjs `--positions` table Verdict cell. Body reproduced VERBATIM from the pre-P0
   quote-items.mjs verdict() so booked-lots output stays byte-identical; the only change is that `mv` now
   carries the askFilling softening (the HOLD — ask filling case quote could not previously reach). Tags key
   on the ACTION before the gate (BT1): a Gate-D hold never carries the Gate-D cut rationale. */
function heldVerdictCompact(row, be, mv, thesis = null, first = null) {
  const instabuy = row ? row.quickSell : null;
  // TF3 hard lapse (display-less call sites): full compact text, EXPIRED-wrapped.
  const wrap = s => (thesis && expiredPlanWrap(thesis, s)) || s;
  if (mv) {
    const at = mv.listAt != null ? ` @ ${fmtP(mv.listAt)}` : '';
    const tag = mv.action === 'NO_READ'       ? ` (unreliable: ${row.reliableReason} — no action, keep ask ≥ break-even)`
              : mv.action === 'DIURNAL_WATCH' ? ' (quiet-hour trough; dipped+recovered yesterday — hold ≥ break-even, re-check at a liquid hour)'
              : mv.action === 'SHOCK_WATCH'   ? ' (one-off shock not a bleed — hold one more cycle; cut on a fresh low)'
              : mv.action === 'HOLD_FRESH'    ? ` (under ${FRESH_HOURS}h old — hold the ask ≥ break-even)`
              : mv.action === 'HOLD_WAIT'     ? ` (${mv.tag})`
              : mv.action === 'HOLD_FILLING'  ? ' (own ask filling above the clear — let it fill)'
              : mv.action === 'CUT' && mv.gate === 'D' ? ' (underwater through a liquid window — persistence, not the clock)'
              : mv.action === 'CUT'           ? ' (2h breakdown & underwater — free capital)'
              : mv.action === 'CLEAR'         ? (row.rising ? ` (2h breakdown vs uptrend; big-ticket ≥ ${BIG_TICKET_GP / 1e6}m → clearing)` : ' (2h breakdown — bank it, don’t hold for the premium)')
              : mv.action === 'HOLD_WATCH'    ? ` (2h pullback vs uptrend on a sub-${BIG_TICKET_GP / 1e6}m lot — may reabsorb)`
              : ' (2h breakup — patient on the sell, don’t sell into strength)';
    return wrap(`${mv.verdict}${at}${tag}`);
  }
  if (instabuy == null) return wrap('NO QUOTE');
  if (first != null) return wrap(`HOLD — list @ ${fmtP(first)}`);
  const listAt = (row.optSell != null && row.optSell >= be) ? row.optSell
               : (instabuy >= be ? instabuy : be);
  if (listAt >= be && (row.optSell != null && row.optSell >= be)) return wrap(`HOLD — list @ ${fmtP(listAt)}`);
  if (instabuy >= be) return wrap(`HOLD — list @ ${fmtP(instabuy)}`);
  return wrap(`HOLD — underwater, list ≥ ${fmtP(be)} (break-even)`);
}

/* VERBOSE — the watch-positions.mjs per-held action line. Body reproduced VERBATIM from the pre-P0 watch-positions.mjs
   heldAction() (it now takes the shared `mv` rather than recomputing it — same inputs, same result). */
function heldActionVerbose(row, be, lotValue, ts5m, mv, thesis = null, first = null) {
  const instabuy = row ? row.quickSell : null;
  // TF3 hard lapse, verbose twin: EXPIRED wrap + the what-now sentence.
  const wrap = s => {
    const w = thesis && expiredPlanWrap(thesis, s);
    return w ? `${w}. The declared failure date has passed — re-declare (declare-thesis --until) to extend the plan, or act on the machinery verdict.` : s;
  };
  if (mv) {
    if (mv.action === 'NO_READ')
      return wrap(`NO-READ (${row.reliableReason}) — the quote isn't a reliable price right now (Gate 0). No price action; keep any ask ≥ break-even ${fmtP(be)} and re-check at the next liquid window.`);
    if (mv.action === 'DIURNAL_WATCH')
      return wrap(`DIURNAL-WATCH @ ${fmtP(mv.listAt)} — underwater at a quiet hour that dipped & recovered yesterday (Gate 1). Hold ≥ break-even; do NOT cut into the trough. If still underwater at a liquid hour, the defense is spent → re-assess.`);
    if (mv.action === 'SHOCK_WATCH')
      return wrap(`SHOCK-WATCH @ ${fmtP(mv.listAt)} — a one-off volume-spike shock that stabilized, not a bleed, on a small lot with an intact regime (Gate 2). Hold one more cycle; a fresh low next tick = bleed → cut.`);
    if (mv.action === 'HOLD_FILLING')
      return wrap(`HOLD — ask filling @ ${fmtP(mv.listAt)} — your own ask is filling above the clear price (Gate D, V3); an ask transacting above the clear beats repricing down. Hold it; let it keep filling.`);
    if (mv.action === 'HOLD_WAIT')
      return wrap(`${mv.verdict} @ ${fmtP(mv.listAt)} (${mv.tag}). ${mv.why}`);
    if (mv.action === 'HOLD_FRESH')
      return wrap(`WATCH — fresh entry @ ${fmtP(mv.listAt)} — a fresh (<${FRESH_HOURS}h) patient fill is definitionally underwater on the instant read (Gate D, V3). Hold the ask ≥ break-even and give the thesis its window; don't cut a brand-new lot.`);
    if (mv.action === 'CUT')
      return wrap(`${mv.verdict} @ ${fmtP(mv.listAt)} — ${mv.gate === 'D' ? 'underwater through a liquid window: persistence, not the clock' : 'controlled loss-taking: stop the bleed, free the capital'}. This is NOT out-running the drop; chasing the ask lower just sells cheaper.`);
    if (mv.action === 'CLEAR')
      return wrap(`LIST-TO-CLEAR @ ${fmtP(mv.listAt)} — bank it; a softening market won't pay the patient premium. Repricing down realizes the current price, it does not beat the market.`);
    if (mv.action === 'HOLD_STRONG')
      return wrap(`HOLD — list high @ ${fmtP(mv.listAt)} (2h top); don't sell into strength.`);
    if (mv.action === 'HOLD_WATCH')
      return wrap(`HOLD — watch; a lone 2h dip vs an uptrend on a small lot is usually noise.`);
  }
  if (instabuy == null) return wrap('NO QUOTE — cannot price; do not act blind.');
  if (first != null) return wrap(`HOLD — list @ ${fmtP(first)} (what buyers usually pay, never under break-even).`);
  const listAt = (row.optSell != null && row.optSell >= be) ? row.optSell : Math.max(instabuy, be);
  const banded = row.optSell != null && row.optSell > instabuy;
  return wrap(`HOLD — list @ ${fmtP(listAt)} (break-even-floored${banded ? ', band top' : ''}). ` +
    `Only in THIS ranging case does listing at the band top earn a premium; if it flips to breakdown, momVerdict switches to clear-vs-hold — don't defend the ask down.`);
}

/* renderHeldVerdict(ctx, { mode }) — the ONE entry point both surfaces call.
     mode 'compact'  → quote-items.mjs `--positions` Verdict cell (byte-identical to pre-P0 verdict()).
     mode 'verbose'  → watch-positions.mjs heldAction line (byte-identical to pre-P0 heldAction()).
   Both derive from ctx.position.mv, so the two surfaces render the SAME verdict for the SAME lot.
   VN-1: when the position stage computed a DISPLAY read (ctx.position.display), the renderer
   consumes display.mvDisplay instead — the persistence-gated label. When nothing diverges,
   mvDisplay IS the raw mv, so output is byte-identical to pre-VN-1 (and when the display context
   is absent entirely — the pre-VN-1 minimal-ctx call sites — behavior is unchanged). A synthetic
   (diverging) display renders the shared label so the table and the note can't disagree. */
export function renderHeldVerdict(ctx, { mode = 'compact' } = {}) {
  const row = ctx && ctx.market ? ctx.market.row : null;
  const p = (ctx && ctx.position) || {};
  const disp = p.display || null;
  const shown = disp ? disp.mvDisplay : heldMomVerdict(ctx), first = p.lotCtx?.firstAsk ?? null;
  const mv = first != null && shown?.listAt != null && !['CUT', 'CLEAR'].includes(shown.action) ? { ...shown, listAt: first }
    : shown?.action === 'HOLD_STRONG' && shown.listAt < p.be ? { ...shown, listAt: p.be } : shown;
  if (mv && mv.synthetic) {
    if (mv.kind === 'frame')
      return mode === 'verbose'
        ? `${mv.verdict} — the declared plan governs; the machinery's read shows beside it in parens whenever it disagrees (a bare expected-underwater is the one suppressed state — being underwater IS the plan). Below the tripwire normal escalation resumes, a Gate-2 breakdown CUT included.`
        : mv.verdict;
    if (mv.kind === 'expired')
      return mode === 'verbose'
        ? `${mv.verdict}. The declared failure date has passed — the frame no longer governs and normal escalation resumed. Re-declare (declare-thesis --until) to extend the plan, or act on the machinery verdict.`
        : mv.verdict;
    if (mv.kind === 'parked')
      return mode === 'verbose'
        ? `${mv.verdict} — live is inside the break-even dead-band (raw this pass: ${mv.raw}); the HOLD/UNDERWATER coin-flip on a BE-parked lot is noise, not a signal. An escalated verdict or a print outside the band exits this state.`
        : mv.verdict;
    return mode === 'verbose'
      ? `${mv.verdict} — displayed verdict is persistence-gated (raw read this pass: ${mv.raw}); a change confirms only once it holds, except a Gate-2 breakdown CUT which is always immediate.`
      : mv.verdict;
  }
  const ts5m = ctx && ctx.intraday ? ctx.intraday.ts5m : null;
  const thesis = p.thesis || null;   // TF3: the display-less EXPIRED wrap
  return mode === 'verbose'
    ? heldActionVerbose(row, p.be, p.lotValue, ts5m, mv, thesis, first)
    : heldVerdictCompact(row, p.be, mv, thesis, first);
}

/* renderPathLine(ctx) — the ONE shared dominant-path line (V2-P4b), rendered ALONGSIDE the verdict
   by both surfaces (watch-positions.mjs's held note block; quote-items.mjs --positions' per-item info lines). It is
   the renderer-family sibling of renderHeldVerdict — the verdict string itself is deliberately
   UNTOUCHED (momVerdict byte-identity, P4a-pinned); the path read is decision SUPPORT beside it,
   never an alert input. Shape (VN-3/F4: viabilities render at ONE decimal — coarse on purpose):
     path <current> 0.6 · entered under <key> · menu: <alt> 0.5 · <alt> 0.4 (support, not a verdict)
   A CONFIRMED migration (persisted currentPath ≠ enteredUnder — survived the arm-then-confirm gate)
   headlines the line as `path MIGRATED <enteredUnder> → <current>`; a challenger still inside the
   persistMs window shows as `<key> challenging (arming ~Nm/Pm)`. Returns null when no path read
   exists (not held / paths stage not run) so callers can drop the line cleanly.
   HONESTY: the printed viabilities are the P4a PLACEHOLDER heuristics — shape, not calibration. */
export function renderPathLine(ctx) {
  const pa = ctx && ctx.paths;
  if (!pa || !pa.dominant) return null;
  const P = pa.persisted || {};
  const cur = P.currentPath != null ? P.currentPath : pa.dominant.key;
  // VN-3 (F4, RC5): ONE decimal — the P4a weights are placeholder heuristics stepping in ±0.12
  // quanta; two decimals rendered that as false precision that READ as instability (0.30↔0.42).
  const viaOf = k => { const w = pa.weighed.find(x => x.key === k); return (w && w.viability != null) ? w.viability.toFixed(1) : '?'; };
  const min = ms => Math.max(0, Math.round((ms || 0) / 60000));
  const entered = P.enteredUnder != null ? P.enteredUnder : pa.enteredUnder;
  const head = P.migration
    ? `path MIGRATED ${entered} → ${cur} ${viaOf(cur)}${P.confirmedThisPass ? ' (confirmed this pass)' : ''}`
    : `path ${cur} ${viaOf(cur)}${entered != null ? ` · entered under ${entered}` : ''}`;
  const arming = P.arming && P.armedKey != null
    ? ` · ${P.armedKey} ${viaOf(P.armedKey)} challenging (arming ~${min(P.armedMs)}m/${min(P.persistMs)}m)`
    : '';
  const alts = pa.weighed.filter(w => w.key !== cur && w.key !== (P.arming ? P.armedKey : null))
    .slice(0, 3).map(w => `${w.key} ${viaOf(w.key)}`).join(' · ');
  return `${head}${arming}${alts ? ` · menu: ${alts}` : ''} (support, not a verdict — placeholder weights)`;
}

/* staleBookBanner(ageMin) — the SHARED positions.json-age banner (COD-4); ONE home, both surfaces.
   THE AGE IS CONTENT AGE, NOT SYNC LAG: `sync-fills.mjs` writes positions.json only when the
   reconstruction CHANGES, so the clock advances on a trade, not on a sync. It must not warn or
   prompt a re-sync — both callers auto-sync before reading (why: CHANGELOG). */
export const STALE_BOOK_MIN = 25;
export function staleBookBanner(ageMin) {
  if (ageMin == null) return 'held basis positions.json unavailable';
  return `held basis positions.json last changed ${ageMin}m ago` +
    (ageMin > STALE_BOOK_MIN ? ' (no position-affecting trade since — not a staleness warning)' : '');
}
