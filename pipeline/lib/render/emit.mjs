/**
 * emit.mjs — the watch-positions.mjs per-HELD-item EMIT CONTRACT (chunk V5). PURE, console-only.
 *
 * V1–V4 grew watch-positions.mjs's per-held note block organically (a verdict note, then a Δ line, a
 * support line, armed-conviction notes). V5 makes it ONE stable, predictable,
 * consistently-ordered block so a reader (human or LLM) always gets the same fields in the same
 * order. The fields, in contract order:
 *
 *   1. verdict          — the momVerdict action's first sentence (already computed by heldAction),
 *                         + window context + optional compact buy/sell pressure on the same line
 *   2. conviction-state — the V4 arm-then-confirm note, when armed (confirmed escalations live in
 *                         the HEADLINE, not here — this block surfaces the ARMED state)
 *   3. Δ-since-last     — the V1 cross-pass delta line, when a signal is informative
 *   4. support          — the V2 `support X` description line, when computable
 *   4a. recovery-read   — the V6 ADVISORY recover-vs-drop lean, when the trigger surfaces it (a
 *                         non-clean position); distinct from the verdict — decision SUPPORT, not a
 *                         verdict/alert input
 *   5. sell/list-at (+ break-even) + fill-progress — ALWAYS on a held lot
 *
 * Field 5 is the load-bearing guarantee: EVERY held lot surfaces its list-at sell price + break-even
 * unconditionally. Standing user rule (Ben, 2026-07-06): "always state the sell price for every item
 * we summarize, because I may have logged a fill you didn't see; it saves me re-asking." The other
 * fields are optional (omitted when not applicable / not informative); the sell line is not.
 *
 * PURE: this consumes already-computed pieces (the caller ran momVerdict / computeDeltas /
 * structuralSupport / convictionGate) and decides NOTHING — it just orders + formats them. It
 * changes no verdict, no alert, no row selection (V5 is output-format-only).
 */
import { fmtP, fmt, fmtHour, fmtHourRange } from '../../../js/money-format.js';
import { archiveSeries } from '../market/archive-series.mjs';
import { askFrontierRead, BLOCKS } from '../market/levelvol.mjs';
import { fmtHoldHorizon, realityClause, trajectoryRead, floorCeilingTrack, formatFloorCeiling } from '../../../js/windowread.mjs';   // PLAN-DIURNAL-TIMING DT2 — formatTimedLap's hold-horizon renderer; PLAN-DIURNAL-RECENCY-GUARD — realityClause: the spike-top/stale clause appended to the ASK/BID bits

// (depthReachClause — DE3's two-lens depth-floor/pressure clause — is DELETED: its only
// render path was gated on the retired --pressure-exit trial. Git-revivable.)

/**
 * The canonical list-at sell price for a held lot. Prefers the shared momVerdict's `listAt` (the
 * one price the gate tree already chose); falls back — for the verdicts that carry none (NO_READ,
 * HOLD_WATCH, or no verdict at all) — to the SAME band-top-floored-at-break-even rule heldAction
 * uses, so the guaranteed sell field never drifts from the action prose. Always returns a number
 * when the lot is priceable; degrades to break-even (never null) so the field is unconditional.
 */
export function heldListAt(row, be, mv) {
  if (mv && mv.listAt != null) return mv.listAt;
  const instabuy = row ? row.quickSell : null;
  if (row && row.optSell != null && row.optSell >= be) return row.optSell;
  if (instabuy != null) return Math.max(instabuy, be);
  return be;
}

/* frameListAt — the list price of a lot the thesis frame governs: its declared (or diurnal) exit, never under
   break-even, else the no-verdict hold price. Never the machinery's cut price (BT1). Shared by plan.mjs + watch. */
export function frameListAt(exit, be, holdListAt) {
  return exit != null ? Math.max(exit, be ?? exit) : holdListAt;
}

/**
 * Build the ordered note-block lines for one held lot. Returns string[] (the caller pushes them
 * onto its notes list). The header line is `- <name>: …`; every other field is a nested (4-space)
 * sub-line. Optional fields are dropped when null/empty; the sell line is ALWAYS emitted last.
 */
const localKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export function floorCeilingNote(days, { forming = null, liveRef = null, label = '', todayKey = localKey() } = {}) {
  const tr = trajectoryRead(days, { liveRef });
  if (!tr) return null;
  const fc = floorCeilingTrack(days, { todayKey, forming });
  return { tr, fc, text: formatFloorCeiling(fc, fmtP, { label, live: { ref: tr.liveRef, pos: tr.livePos, floor: tr.floor, ceiling: tr.ceiling } }) };
}

export function heldNoteBlock({
  name, verdict, window: win, reliableReason, pressure, staleLive,
  conviction, delta, tripwire, recovery, path, marginBudget, reachRead, context, floorCeiling = null,
  listAt, breakEven, fillProgress, exitCard = null,
}) {
  const lines = [];
  // 1. VERDICT — action first sentence, + window context + buy/sell pressure (the compact
  //    pressureText string, OPTIONAL — trailing-24h flow imbalance, display-only context; see
  //    the SHORTCOMINGS comment in js/quotecore.js computeQuote) + a reliability flag when soft
  //    + a stale-live-print flag (QUICK_FRESH_MIN): the displayed live instabuy/instasell is an old
  //    /latest print, not a live tick (below the 90-min reliableReason floor — the 64-min godsword).
  lines.push(`- ${name}: ${verdict}`
    + (win ? ` · window ${win}` : '')
    + (pressure ? ` · pressure ${pressure}` : '')
    + (reliableReason ? ` · ⚠ ${reliableReason}` : '')
    + (staleLive ? ` · ⚠ ${staleLive}` : ''));
  // 2. CONVICTION-STATE (V4) — the armed note, when applicable.
  if (conviction) lines.push(`    ${conviction}`);
  // 3. Δ-SINCE-LAST (V1) — when a cross-pass signal is informative.
  if (delta) lines.push(`    ${delta}`);
  // 4. SUPPORT (V2) — description only, when computable.
  if (tripwire) lines.push(`    ${tripwire}`);
  // 4a. RECOVERY-READ (V6) — the ADVISORY recover-vs-drop lean, when the trigger surfaces it.
  if (recovery) lines.push(`    ${recovery}`);
  // 4b. DOMINANT PATH (V2-P4b) — the persistence-gated path read (renderPathLine, lib/item-context.mjs).
  //     Decision SUPPORT alongside the verdict — never an alert input; omitted when no path read.
  if (path) lines.push(`    ${path}`);
  // 4c. MARGIN-REDUCTION BUDGET (PB-COPILOT-1) — how much of the original ask has been given back
  //     across reprices this hold (watchstate.mjs marginBudgetNote). ADVISORY only — never an alert
  //     input; surfaced so a chase doesn't silently surrender its whole edge one small step at a time.
  if (marginBudget) lines.push(`    ${marginBudget}`);
  if (reachRead) lines.push(`    ${reachRead}`);
  if (context) lines.push(`    ${context}`);
  if (floorCeiling) lines.push(`    ⇅ ${floorCeiling}`);
  // 5. SELL/LIST-AT (+ break-even) + fill-progress — GUARANTEED; the held-exit card replaces the bare line.
  if (exitCard && exitCard.length) { lines.push(...exitCard.map(l => `    ${l}`)); return lines; }
  const sellBits = [`sell: list @ ${fmtP(listAt)}`, `break-even ${fmtP(breakEven)}`];
  if (fillProgress) sellBits.push(fillProgress);
  lines.push(`    ${sellBits.join(' · ')}`);
  return lines;
}

// EC5: the held-lot "typical exit" rungs with break-even joined on. A rung under BE is marked with its
// shortfall, never floored — the loss stays visible (the 2026-09-08 hilt every-day rung, 30.12m vs BE 30.52m).
export function formatExitRungs(as, be, fmtFn = fmt) {
  const mark = x => (be != null && x != null && x < be) ? ` ⚠ under BE by ${fmtFn(be - x)}` : '';
  const r = (label, x) => `${label} ${fmtFn(x)}${mark(x)}`;
  let t = `typical exit ${r('~50%', as.q50)} / ${r('~75%', as.q75)} / ${r('every-day', as.everyDay)}`;
  if (as.recent50 != null) t += ` · ${r('recent-3 ~50%', as.recent50)}`;
  if (be != null) t += ` · BE ${fmtFn(be)}`;
  return t;
}

export function formatReachMargin(rm, { fmt: fmtFn = fmt } = {}) {
  if (!rm || !rm.trend) return null;
  const sg = v => v == null ? '—' : (v >= 0 ? '+' : '') + fmtFn(v);
  let c = `margin ${sg(rm.cushionNow)} today`;
  c += ` · cushion ${rm.trend === 'fading' ? '⚠ ' : ''}${rm.trend} ${sg(rm.cushionFrom)}→${sg(rm.cushionTo)} (${rm.nRecent}d)`;
  return c;
}

// The /positions `↗ window-clear` line body; hoursOk === false (unreliable profile hours) keeps the peak level, names no window.
export function formatWindowExit({ aer, be = null, live = null, liveTag = '', rmText = null,
  peakWindow = null, peakLevel = null, exitRC = '', hoursOk = true, fmt: f = fmtP }) {
  const pct = x => 'p' + Math.round(x * 100);
  const parts = [];
  if (aer.ask) {
    const rc = aer.ask.recency || {};
    parts.push(`list ${f(aer.ask.level)} reached ${aer.ask.reachedDays}/${aer.ask.nDays}d (recent ${rc.recentHit ?? '—'}/${rc.recentDays ?? '—'}) · placement ${pct(aer.ask.placement)} of the ${aer.ask.nDays}-day daily-HIGH distribution`);
  }
  parts.push(formatExitRungs(aer.askSide, be, f));
  if (live != null) parts.push(`live instabuy ${f(live)}${liveTag}`);
  if (aer.grain5m) parts.push(`5m-grain reached ${aer.grain5m.reachedDays}/${aer.grain5m.nDays} · ${pct(aer.grain5m.placement)}`);
  if (rmText) parts.push(rmText);
  const lvl = peakLevel != null ? ` · peak level ${f(peakLevel)}${exitRC ? ' ' + exitRC : ''}` : '';
  const peakTxt = !peakWindow ? ''
    : hoursOk ? ` · peak window ${fmtHourRange(peakWindow.startH, peakWindow.endH)}${lvl}`
      : (lvl ? `${lvl} (hourly profile UNRELIABLE: no peak window)` : '');
  return `window-clear — ${parts.join(' · ')}${peakTxt}  (touched ≠ filled, ~${aer.nDays}d — a guide)`;
}

export function formatDiurnalLine(prof, { hoursOk = true, fmt: f = fmtP, dipRC = '', peakRC = '' } = {}) {
  const tr = prof.trendPerDay;
  const amp = `amp ${prof.amplitudePct != null ? (prof.amplitudePct * 100).toFixed(1) + '%' : '—'} · trend ${tr == null ? '—' : (tr >= 0 ? '+' : '') + f(Math.round(tr)) + '/day'}`;
  const leg = (name, w, rc) => `${name} ${hoursOk ? fmtHourRange(w.startH, w.endH) + ' ' : 'level '}${f(w.level)}${rc ? ' ' + rc : ''}`;
  return `diurnal: ${leg('dip', prof.dip, dipRC)} · ${leg('peak', prof.peak, peakRC)}${hoursOk ? '' : ' (hourly profile UNRELIABLE: no window named)'} · ${amp}`;
}

/**
 * formatTimedLap(lap, { fmt }) — PLAN-DIURNAL-TIMING DT2, the ONE shared renderer for a
 * js/windowread.mjs `diurnalTimedLap` result. This SUPERSEDES the three call sites' own hand-rolled
 * diurnal text (screen's inline block, quote-items' `kind:'diurnal'` push, watch-positions' shadow
 * lines) — same `diurnal` NOTE_KIND/sigil, richer text, ONE call site so the numbers can never drift
 * apart (the plan's §0 "two-homes" warning). Returns a plain TEXT string, or null when there is
 * nothing worth flagging (a `degraded` lap, or one with no priceable bid/ask) — the §7 SOFTENED
 * render guarantee: every row is COMPUTED (the CI-enforced data guarantee lives at the call site /
 * DT4's shadow-log), but only a row with something to say PRINTS a line, so a cold/thin/new item
 * doesn't flood the screen with a content-free "n/a".
 *
 * `lap` is the `diurnalTimedLap` return value, optionally carrying two extra fields the pure fn
 * itself doesn't return (it only takes them as INPUTS): `volDay` (for the liquidity segment) and
 * `buyLimit` (the "caller-relevant size" the §4 tranche-ceiling caveat checks against). Callers
 * that want those segments merge them onto the lap object before calling — e.g.
 * `{ ...diurnalTimedLap(series, { buyLimit, volDay, ... }), volDay, buyLimit }`.
 *
 * LEVELS ALWAYS RENDER; the HOURS are gated (DT4, PLAN-DIURNAL-TRIAGE, 2026-08-10 — Ben's option B).
 * Every row prints BID/ASK levels, timed net/roi, same-hour instant net (both ALWAYS shown — the
 * blowpipe divergence is the point, never averaged away), the ask−bid range, bid/ask level-reach and
 * the base floor trend. What varies is the HOURS, off `lap.reliable` (js/windowread.mjs
 * windowReliability — split-half r ≥ 0.6 on the de-trended 24h shape):
 *   reliable===true  → the dip/peak window spans, the hold horizon, any secondary window, and a
 *                      closing "hours repeat most days".
 *   reliable===false → no hour spans, closing "levels only — no reliable hours".
 *   reliable==null   → could not be measured (needs ~14 days); "levels only — hours unverified".
 *                      Deliberately distinct from `false`: not-checked is not the same claim as
 *                      checked-and-failed, and collapsing them would assert one of them falsely.
 *
 * DON'T REBUILD a `lap.clean`/`hourConcentration` gate here: `clean` was measured against held-out
 * days and does not discriminate (it withheld levels from ~97% of items while selecting nothing —
 * the split-half gate above is the one that separates). `clean` is still computed and shadow-logged
 * (suggestlog) for calibration, but it decides what NO surface shows. Full measurement + the
 * Trends-badge re-verdict story: DT4-WINDOW-GATE-FINDINGS.md.
 * A second liquidity/sizing segment (vol/d, dip/peak pool depth, tranche comfort/ceiling) appends
 * when the caller supplied `volDay`; the §4 caveat appends when `buyLimit` exceeds `trancheCeiling`.
 */
export function formatTimedLap(lap, { fmt: fmtFn = fmt } = {}) {
  if (!lap || lap.degraded) return null;              // §7 — a degrade carries nothing to flag by default
  if (lap.bid == null || lap.ask == null) return null; // no priceable pair — nothing to say
  const win = w => (w && w.startH != null && w.endH != null) ? fmtHourRange(w.startH, w.endH) : '?';
  const netTxt = n => (n == null ? 'n/a' : `${n >= 0 ? '+' : ''}${fmtFn(n)}/u`);
  const roiTxt = r => (r == null ? '' : ` (${r.toFixed(1)}%)`);
  const trendTxt = t => (t == null || !Number.isFinite(t)) ? '—' : `${t >= 0 ? '↑' : '↓'}${fmtFn(Math.round(Math.abs(t)))}/d`;
  const reachTxt = r => (r && r.fullN) ? `${r.fullHit}/${r.fullN}` : '–';
  const range = fmtFn(lap.ask - lap.bid);

  const bits = [];
  // DT4 (PLAN-DIURNAL-TRIAGE, 2026-08-10) — the HOURS are gated, the LEVELS are not. `hoursOk` is the
  // windowReliability tri-state; everything derived from a dip/peak HOUR (the two window spans, the
  // hold horizon, the secondary-window clauses) renders only when it's true, and every LEVEL-derived
  // figure renders unconditionally.
  const reliable = lap.reliable ?? null;
  const hoursOk = reliable === true;
  // PLAN-DIURNAL-RECENCY-GUARD — append the compact spike-top/stale clause (empty string ⇒
  // byte-identical) so a recent-spike-inflated peak/dip level shows its typical alongside.
  // Chunk 2c — reaches transport (2026-08-12) — the BID clause is GATED on `bidBasis`, the ASK clause is
  // not. The BID bit below prints `lap.bid`, which `deriveDiurnalRange` REPRICES to the live instasell
  // when the dip is not below live — while `lap.dipReality` describes `profile.dip.level`. On a repriced
  // row the ungated form labelled the LIVE price with the DIP level's reach/typical, i.e. one number
  // wearing another's conditions: the exact defect this guard exists to prevent, shipped by the guard
  // itself. Rendered against HEAD it printed `BID 1.9k (live, …) ⚠ spike-top ~2.9k` — a "typical" 53%
  // ABOVE the bid it qualified. Chunk 2b fixed this shape on read-window-range's `→ BID` line and on
  // /schedule's Level column (`!r.repriced`) but not here, because this site was believed already covered.
  // The ask needs no gate: `ask` passes through deriveDiurnalRange verbatim.
  // Same conservative-boundary caveat as the producer's (js/windowread.mjs, the askReaches/bidReaches
  // block): the reprice test is inclusive, so the rare row where live sits exactly ON the dip level also
  // loses a clause that would have been correct. Read that comment before "fixing" it here alone.
  const bidRC = lap.bidBasis === 'live' ? ''
    : realityClause(lap.dipReality, { side: 'bid', fmt: fmtFn, style: 'short' });
  const askRC = realityClause(lap.peakReality, { side: 'ask', fmt: fmtFn, style: 'short' });
  bits.push(`BID ${fmtFn(lap.bid)} (${lap.bidBasis}${hoursOk ? `, dip ${win(lap.dipWindow)}` : ''})${bidRC ? ' ' + bidRC : ''}`);
  bits.push(`ASK ${fmtFn(lap.ask)}${hoursOk ? ` (peak ${win(lap.peakWindow)})` : ''}${askRC ? ' ' + askRC : ''}`);
  bits.push(`timed ${netTxt(lap.net)}${roiTxt(lap.roi)}`);
  bits.push(`same-hour ${netTxt(lap.instantNet)}`);
  bits.push(`range ${range}`);
  bits.push(`reach bid ${reachTxt(lap.bidReach)}·ask ${reachTxt(lap.askReach)}`);
  // hold horizon = peak.atHour − dip.atHour, i.e. an HOURS claim — it goes with the windows.
  if (hoursOk) bits.push(`hold ~${fmtHoldHorizon((lap.holdHrs ?? 0) / 24)}`);
  bits.push(`base ${trendTxt(lap.lowTrend)}`);

  // PLAN-MULTI-PEAK-WINDOWS — a SECOND genuinely-prominent window per side (askReaches[1]/bidReaches[1],
  // present only when it cleared the prominence gate) rides as a trailing clause on the SAME joined line —
  // NEVER a second note line (the one-line-per-item house rule). 0/1/2 clauses: bits.join doesn't care how
  // many, so this is just "push one bit per side present." INFORM-only, n≈0 — extends the diurnal note, no
  // new NOTE_KIND / render tier.
  // DT4: a SECOND window is a pure hours claim — if the primary window didn't earn its hours, a
  // secondary one certainly hasn't, so these ride the same gate rather than sneaking hours back in.
  const ar2 = hoursOk && lap.askReaches && lap.askReaches[1];
  const br2 = hoursOk && lap.bidReaches && lap.bidReaches[1];
  // PLAN-DIURNAL-RECENCY-GUARD Chunk 2c — reaches transport (2026-08-12) — the secondary levels carry their reality clause
  // too. These two lines were the last diurnal-LEVEL renders in this file with no clause, and the reason
  // was upstream: `diurnalTimedLap` built the reaches entries with a fixed four-key shape that dropped
  // `reality`, so there was nothing here to render (logged as "still bare" while that was true). The
  // producer now ships it per entry (js/windowread.mjs, `diurnalTimedLap`'s askReaches/bidReaches block —
  // ALL FOUR entries, both primaries and both secondaries), gated on the bid side so a repriced
  // level never wears another level's conditions — read that invariant before touching either end. No
  // gate is needed HERE: a secondary dip is never repriced, and `realityClause` self-suppresses to ''
  // (absent OR clean reality), so a lap without the field renders byte-identically to before.
  const ar2RC = ar2 ? realityClause(ar2.reality, { side: 'ask', fmt: fmtFn, style: 'short' }) : '';
  const br2RC = br2 ? realityClause(br2.reality, { side: 'bid', fmt: fmtFn, style: 'short' }) : '';
  if (ar2) bits.push(`also ASK ${fmtFn(ar2.level)} (peak ${win(ar2.window)}, reach ${reachTxt(ar2.reach)})${ar2RC ? ' ' + ar2RC : ''} — second elevated window (n≈0, inform)`);
  if (br2) bits.push(`also BID ${fmtFn(br2.level)} (dip ${win(br2.window)}, reach ${reachTxt(br2.reach)})${br2RC ? ' ' + br2RC : ''} — second depressed window (n≈0, inform)`);

  // liquidity/sizing segment — only when the caller merged volDay onto the lap (see doc comment).
  if (lap.volDay != null) {
    const sizeBits = [`${fmtFn(lap.volDay)}/d`];
    if (lap.dipPool != null) sizeBits.push(`dip-pool ~${fmtFn(lap.dipPool)}`);
    if (lap.peakPool != null) sizeBits.push(`peak-pool ~${fmtFn(lap.peakPool)}`);
    if (lap.trancheComfort != null) sizeBits.push(`tranche ~${fmtFn(lap.trancheComfort)} clean`);
    if (lap.trancheCeiling != null) sizeBits.push(`~${fmtFn(lap.trancheCeiling)} price-knee`);
    bits.push(sizeBits.join(' · '));
  }
  // THE TWO THINGS THIS SEGMENT IS NOT, both of which have been misread off it:
  //   (1) It is a PRICE-QUALITY knee, not a CLEARING CAP. The borrowed n≈6 study measured how far the
  //       realized price degrades with lot size; it never measured whether the quantity fills at all.
  //       Sizing past the knee predicts a worse net, NOT a stuck offer.
  //   (2) It is a ROUND-TRIP bound. `volDay` is min(hpv, lpv), so the tighter LEG governs both numbers.
  //       A one-leg sell of stock already held is bounded by the sell side alone (`peakPool`), which on a
  //       lopsided book is several times larger — so the round-trip number understates it, by design.
  // Ground truth, n=2 items / one operation: two one-leg sapling sells cleared 146 and 200 units at
  // 4.0% and 4.5% of min-side volDay — 8x the `clean` number and 4x the knee — with no failure to fill.
  // Price quality at that size was NOT measured, so this refutes (1)'s clearing reading, not the knee.
  if (lap.buyLimit != null && lap.trancheCeiling != null && lap.buyLimit > lap.trancheCeiling) {
    const oneLeg = lap.peakPool != null ? `; one-leg sells are bounded by peak-pool ~${fmtFn(lap.peakPool)} instead` : '';
    bits.push(`⚠ buy limit ${fmtFn(lap.buyLimit)} exceeds the round-trip price-knee — expect a worse realized NET at this size, not a failure to clear${oneLeg} (n≈6 borrowed price study, not validated for diurnal)`);
  }
  // DT4 — the verdict on the hours, LAST so it qualifies the whole timing read rather than reading as
  // one more datum. Three states because "measured unreliable" and "not measurable" are different
  // claims (windowReliability): a 14-day history is needed to judge, and ~22% of items can't supply it.
  // "MAY repeat" (Ben, 2026-08-10): the gate correlates SHAPE VECTORS, never the hours themselves — the
  // two parity halves agree on the dip hour only 25.8% of the time. State what was established and let
  // the reader investigate; do not vouch for hours nothing checked. Same wording as softBuyHoursClause.
  bits.push(hoursOk ? 'hours MAY repeat most days'
    : reliable === false ? 'levels only — no reliable hours'
    : 'levels only — hours unverified');

  return bits.join(' · ');
}

/**
 * formatBasePosition(bp) → "base pXX of the <N>d range · <label>" or null — PLAN-DIURNAL-TIMING DT6.
 * PURE formatter over an already-computed `basePosition()` result (js/termstructure.mjs). Mirrors
 * formatTimedLap's split: the caller computes once (off the SAME `termStructure(...)` already in
 * hand for floorValidator), this only renders text — never recomputed, never a second structure read.
 * `bp == null` (degraded/thin/unknown-shape) → null, so a cold/new item prints nothing (never a fake
 * percentile) — same §7 "compute always, print only when there's something to say" contract DT1-DT5
 * use for the diurnal note.
 */
export function formatBasePosition(bp) {
  if (!bp) return null;
  return `base p${bp.pct} of the ${bp.days}d range · ${bp.label}`;
}

/**
 * formatAsymFill(ae, ap, { fmt }) → { bidTxt, askTxt } | null — the shared clause pair for the
 * ◆ asym fill inform line (quote-items + screen-flip-niches), so the wording lives in ONE home.
 *
 * No hit-count tally: at a quantile level the count is the quantile read back, not evidence. When an
 * ordering guard binds (asymEstimate: bid = min(quickBuy, deepBid), ask = max(quickSell, highReachAsk))
 * the quoted price sits OFF the quantile level, so name the price and the level SEPARATELY. No
 * execution verb ("clears now" was removed: quickBuy/quickSell are measured-reversed against true fill
 * order, quotecore.js header). fmtP (full gp), never fmt: a guard binding by less than fmt's bucket
 * would render both prices identically. Null when there is no pair.
 */
export function formatAsymFill(ae, ap, { fmt: fmtFn = fmtP } = {}) {
  if (!ae || !ap || ae.bid == null || ae.ask == null) return null;
  // A guard only gets NAMED when the two prices actually RENDER differently (fmtP falls back to fmt's
  // 0.1k buckets above 100k, so a few-gp guard on a big-ticket would otherwise read "above the <same> level").
  const px = (price, level, guarded) => {
    const p = fmtFn(price);
    return { p, named: guarded && level != null && fmtFn(level) !== p ? fmtFn(level) : null };
  };
  const b = px(ae.bid, ap.deepBid, ap.deepBid != null && ae.bid < ap.deepBid);
  const a = px(ae.ask, ap.highReachAsk, ap.highReachAsk != null && ae.ask > ap.highReachAsk);
  const bidTxt = b.named
    ? `deep-bid ${b.p} (= live instasell, below the ${b.named} flush level — rest as optionality)`
    : `deep-bid ${b.p} (rest as optionality)`;
  const askTxt = a.named
    ? `ask ${a.p} (= live instabuy, above the ${a.named} high-reach level)`
    : `ask ${a.p}`;
  return { bidTxt, askTxt };
}

export function formatAskFrontier(fa, { qty, ask, fmt }) {
  if (!fa) return null;
  if (fa.short) return `volume frontier ask: only ${fa.seen} of ${fa.n} days of 5m history`;
  if (fa.ask == null) return `volume frontier ask: none, ${fmt(qty)} ${fa.today ? `traded on only ${fa.days} of ${fa.n} days (need ${fa.k})` : 'not traded in the last 24h'}`;
  const sliding = fa.drift != null && fa.drift < -0.01;
  const slide = sliding ? ` · the last 6h run ${Math.round(-fa.drift * 100)}% under the last 24h: it still holds the older peak, a ceiling, and does not hold an ask up` : '';
  const lv = fa.live, up = lv?.state === 'through' && lv.use === 'confident';
  const mine = ask == null ? '' : up && ask < lv.price ? ` · your ask ${fmt(ask)} is ${fmt(lv.price - ask)}/u under the confident level ${fmt(lv.price)} (sizing read; the exit card prices the lot)`
    : ask > (up ? lv.price : fa.ask) ? ` · your ask ${fmt(ask)} is above it`
    : ` · your ask ${fmt(ask)} is at or under it${sliding ? '' : ': a lagging pace alone is no reason to step it down'}`;
  return `volume frontier ask ${fmt(fa.ask)}: ${fmt(qty)} traded at or above it in the last 24h and on ≥${fa.k} of ${fa.n} days (front of queue; no fill time)${lv?.token ? ` · ${lv.token}` : ''}${mine}${slide}`;
}

export function askFrontierNote({ archive = null, live5m = null, events = [], itemId, qty, ask = null, nowMs = Date.now(), fmt = fmtP }) {
  const endSec = Math.floor(nowMs / 300000) * 300;
  const arch5m = archive ? archiveSeries(archive, itemId, '5m', { from: endSec - (BLOCKS + 1) * 86400, to: endSec }) : [];
  return formatAskFrontier(askFrontierRead({ arch5m, live5m, events, itemId, qty, endSec }), { qty, ask, fmt });
}

/* formatDwell({ fillNow, restDay, side }, { fmt }) → string | null — the ⇄ dwell line: FILL-NOW (live edges,
 * per-TIME) vs REST-DAY (full-day levels + reality clauses, per-FLIP). PURE; no execution verb; a DECLARED exit
 * is labelled, never claused; side 'ask' = held sell leg, REST-DAY only, net vs the LOT's cost. → CHANGELOG.md */
export function formatDwell({ fillNow = null, restDay, side = 'both' }, { fmt: fmtFn = fmtP } = {}) {
  if (!restDay || (side !== 'ask' && !fillNow)) return null;
  const netTxt = n => n == null ? 'net n/a' : `net ${n >= 0 ? '+' : '−'}${fmt(Math.abs(n))}/u`;   // nets via compact fmt = the ◆ asym note's resolution; prices stay fmtFn
  const rc = (r, level) => {
    if (r && r.typicalLevel != null && level != null && fmtFn(r.typicalLevel) === fmtFn(level)) return '';

    const c = realityClause(r, { fmt: fmtFn, style: 'short' }); return c ? ` ${c}` : '';
  };
  if (side === 'ask') {
    if (restDay.ask == null) return null;
    const tok = restDay.askN ? `${restDay.askLabel ? restDay.askLabel + ' — ' : ''}printed ${restDay.askHit}/${restDay.askN}d` : (restDay.askLabel || '');
    const tailAsk = (restDay.net != null && restDay.net < 0)
      ? ` — rest-day rung sits BELOW break-even; the BE floor governs (touched ≠ filled)`
      : (restDay.net == null)
        ? ` — no cost basis on this lot: verify vs break-even before resting (touched ≠ filled)`
        : ` — resting all day? price the REST-DAY rung (touched ≠ filled)`;
    return `dwell (sell): REST-DAY @${fmtFn(restDay.ask)}${tok ? ` (${tok})` : ''}${rc(restDay.askReality, restDay.ask)} ${netTxt(restDay.net)} vs cost`
      + tailAsk;
  }
  if (fillNow.buy == null || fillNow.sell == null || restDay.bid == null || restDay.ask == null) return null;
  const pools = (restDay.poolLo != null || restDay.poolHi != null)
    ? ` · pools ~${fmt(restDay.poolLo ?? 0)}/~${fmt(restDay.poolHi ?? 0)} u/d` : '';
  const tail = (restDay.net != null && restDay.net < 0)
    ? ` — rest-day pair nets NEGATIVE — no resting edge here`
    : ` — resting away-hours/overnight? price off REST-DAY`;
  return `dwell: FILL-NOW ${fmtFn(fillNow.buy)}${fillNow.buyTag || ''}→${fmtFn(fillNow.sell)}${fillNow.sellTag || ''} ${netTxt(fillNow.net)} (live edges — pays per-TIME)`
    + ` | REST-DAY bid ${fmtFn(restDay.bid)}${rc(restDay.bidReality, restDay.bid)}`
    + ` → ask ${fmtFn(restDay.ask)}${rc(restDay.askReality, restDay.ask)}`
    + ` ${netTxt(restDay.net)}${pools} (pays per-FLIP; quantile levels, not fill rates)`
    + tail;
}

/* THE MEASURED CLASS RATE — join-asym-outcomes.mjs (PLAN-PATIENT-PAIR §7).
 * The pair's levels are in-sample quantiles. A reader still has to supply "…and so how often does
 * this actually complete?" from nowhere. These are that number, forward-measured off the 1h archive.
 *
 * It belongs in a FOOTER, emitted ONCE per surface, and not on the row — it is a CLASS rate over the
 * measured pool (`ASYM_MEASURED_ITEMS` below), not this item's. Attaching it per-row would read as a per-item fill probability, which
 * is the exact error the row wording already works to avoid.
 *
 * touched/reached ≠ filled (no queue position, no partials, no competition at the level), so these
 * bound a real offer from ABOVE. One era, one update cycle, band-dominated. Re-derive with
 * `node pipeline/commands/join-asym-outcomes.mjs` — do not hand-edit these to a remembered number. */
export const ASYM_RT_24H_PCT = 4.3;          // round trip: bid touched ≤24h, THEN ask reached ≤24h
export const ASYM_RT_24H_BIG_PCT = 1.5;      // the same, restricted to ask ≥ BIG_TICKET_GP
// The SAMPLE GROWS every scan — these were 39,110/766 when first measured and 39,176/768 a few hours
// later, so the note RENDERS them rounded (~39k / ~770). The rates are stable at this precision; an
// exact tally in rendered prose is stale by the next morning and nothing in CI can see it (lint-docs
// pins doc↔source, never source↔reality).
export const ASYM_MEASURED_ROWS = 39176;
export const ASYM_MEASURED_ITEMS = 768;

/* asymClassRateNote() → the one-time footer sentence. A function rather than a template literal so
 * the numbers cannot be restated at a call site; every surface that prints an asym note prints THIS. */
export function asymClassRateNote() {
  return `the levels above are in-sample quantiles, NOT fill rates — measured forward, this `
    + `shape completes a round trip ~${ASYM_RT_24H_PCT}% within 24h (~${ASYM_RT_24H_BIG_PCT}% on `
    + `big-ticket) over ~${Math.round(ASYM_MEASURED_ROWS / 1000)}k rows / ~${Math.round(ASYM_MEASURED_ITEMS / 10) * 10} items. `
    + `A CLASS rate, not this row's; touched/reached ≠ filled, so it bounds a real offer from above. `
    + `Re-derive: join-asym-outcomes.mjs`;
}

/* SELL-LEG footer for a dwell-only surface — a held lot's resting ask has no round trip to quote (the ~4% rate would overstate pessimism ~6x there). Same source and rules. */
const ASYM_ASK_24H_PCT = 24.2, ASYM_ASK_24H_BIG_PCT = 6.4;
export function dwellSellClassRateNote() {
  return `dwell (sell) — the REST-DAY rung is a quantile level, NOT `
    + `a fill rate. The nearest measured class rate is CONDITIONAL: given the paired deep bid touched `
    + `first, the ask leg is reached within 24h of that touch in ~${ASYM_ASK_24H_PCT}% of cases `
    + `(~${ASYM_ASK_24H_BIG_PCT}% on big-ticket). A CLASS rate under that conditioning, not this row's `
    + `odds; touched/reached ≠ filled, so it bounds a resting ask from above. Re-derive: join-asym-outcomes.mjs`;
}

