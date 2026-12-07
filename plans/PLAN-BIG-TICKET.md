# PLAN-BIG-TICKET — stop the tool ordering panic cuts on big-ticket lots, then measure what to relax

Status: **DRAFT v2 (2026-12-01): Ben's rulings recorded, one adversarial review folded in. BT1 shipped e54c604; BT2 shipped 84ed0d0; BT3 shipped 6833dfb; BT7 shipped 6e84a20 + 9af350c; BT4 shipped 343d9d4; BT17 shipped dc6dc46; BT5 built 2026-12-01 (local 682db41); BT18 built 2026-12-01 (sha on landing); BT6 frozen c6dad7e and run 2026-12-01; results landed by BT6-R (BT2's cut-trigger deleted, BT3's token promoted, BT9a/BT9b CLOSED). v3 (2026-12-02):
sequenced with the exit-pace lane after a pressure test (rulings 10–15; "Sequence" below); the 2026-12-03 desk
investigation folded in (BT22, BT8 strata). 2026-12-06: PLAN-EXIT-PACE merged in as the "Exit pace" section (PX chunks).**
Chunk prefix `BT`. Plan slot: counts against the open-plan target (`lint-budget.mjs` `PLAN_TARGET`). The first
executor commit adds the README entry for this file (rule 8); the drafting session could create only the plan.

**Decision it changes:** what `/positions` and the watch loop tell Ben to do with a lot of ≥10m per unit in its first
hours, and whether a big-ticket pick reaches the scan at all.
**If the answer is "no effect":** the measurement chunks (BT6, BT8) put a null line in `docs/BACKLOG.md`, the hard
gates stay byte-identical, and only the text, skill and ruled changes of wave 0 remain. Those need no measurement:
they remove contradictions and misattributed causes.

## Finding letters (from the brief)

| Letter | Finding |
| --- | --- |
| A | `/positions` skill contradicts itself on overriding a CUT |
| B | the cut-trigger is an unvalidated placeholder the skill treats as an order |
| C | Gate-2 breakdown: no fresh softening, harsher on lots ≥10m |
| D | no multi-week context enters a verdict |
| E | nothing is declared at a big-ticket fill |
| F | alert text appends `through cut-trigger` to a CUT another gate fired |
| G | `staleReach` was demoted FAIL→WARN in `verify-pick.mjs` (LN5, 2026-11-24). Context only: LEAVE IT |
| H | big tickets compete for the thin fetch reserve |
| I | overnight posture drops thin rows; the skill says big tickets survive |
| J | placeholder entry gates and inconsistent big-ticket definitions |
| K | process: exit priced before the hourly/trajectory reads; the 45-day trajectory step skipped |

## Context / diagnosis

Ben: about 150m idle, slots exhausted on small churn flips, "our restrictions make us too cautious on big tickets".
Anchor incident: **the Primordial boots base buy** (3 units near the bottom of a 30-day base after a pump). Whether
that trade pays is irrelevant and is n=1; the findings are confirmed in code.

Confirmed (file:line read 2026-11-30):

- **A.** `.claude/skills/positions/SKILL.md` "Override discipline" + "Fresh entry" (execute on `through cut-trigger`,
  override only on `[flicker]`, a Gate-2 CUT under 1h "still stands") against "At the FLOOR and oscillating: price
  to the swing, do not cut". The strict lines win by position and wording.
- **B.** `pipeline/lib/signal/levels.mjs` (`SUPPORT_LOOKBACK_DAYS`, `CUT_TRIGGER_DELTA` "PLACEHOLDER"). After a pump
  the most recent higher-low is the pump's base; in the anchor the printed support sat about 4% above the live
  price. The script prints "(context — not a verdict)" (`watch-positions.mjs:299`); only the skill escalates it.
- **C.** `js/quotecore.js:425` (`mom='breakdown'` on any live instasell under the raw 2h low), matrix `:685-708`,
  `FRESH_HOURS` softening only on Gate D (`:731`). Lots ≥ `BIG_TICKET_GP` lose SHOCK-WATCH and HOLD-watch. Gate 2 is
  also exempt from `convictionGate` (`watchstate.mjs:248,269`; `watch-positions.mjs:407,433`).
- **The mechanism in the anchor (shape, n=1).** The CUT row's live instasell equals the price of Ben's own fill
  minutes earlier (ledger row for the item at the 23:03 pass; `positions.json` open lot). Gate 2 fired on his own
  fill print: a bid under the 2h low that fills *becomes* the latest low print, and the lot is under break-even by
  the tax. "A deep big-ticket fill draws CUT by construction" is that shape, seen once; its rate is unmeasured.
- **F.** `cutGapClause` (`watch-positions.mjs:422`) appends `through cut-trigger X` to Gate-2, Gate-D and structural
  alerts whenever the level is breached, whichever gate fired.
- **D.** `read-window-range.mjs --lookback` prints the deep range "description only". The entry side is not empty:
  `js/validate.mjs` has a floor validator (N5).
- **E.** `scan/SKILL.md` calls a deep bid "optionality, never the plan"; nothing prompts a declaration at the fill.
- **I.** `gatecandidates.mjs:569` drops every thin row overnight; `overnight/SKILL.md` step 5 says big tickets
  "survive the posture". On the cached market snapshot every admitted item ≥10m is thin.

### Newly found by the sweep (four read-only agents; code sites verified by the planner unless marked)

"Ledger" = `pipeline/suggestions-archive/*.jsonl` + `suggestions.jsonl`, 07-04 on.

- **N1 LIVE — `[flicker]` is 6 gp absolute** (`watch-positions.mjs:412`) and is the only override the skill names,
  so the skill gives no big-ticket override at all. Ruled: the tag stays; the override is a declared thesis (ruling 4).
- **N2 LIVE — the regime label misreads a retrace.** Agent replay, NOT re-run by the planner, post-hoc, one era:
  `floorCeilingTrack` (`js/windowread.mjs`, 5-day OLS + floor-break against the prior 13 lows, no minimum gap) read
  `falling` on 62 of 71 at-base-after-pump item-days against 685 of 3,870 quiet at-base days. This label drops
  rows, caps `optSell`, fires CANCEL-BID and the falling CUT. Sibling of BACKLOG bug 18.
- **N3 LIVE — FADE at entry.** Tonight's watch report: a FADE alert with a "price-to-sell-EARLY" price on a lot
  minutes old. The hours half (`hourly-lmh.mjs`) uses a ≤7-date median that a pump sets; the price clause prints
  even when the composite did not fire (`watch-positions.mjs:515`).
- **N4 LIVE — a hold verdict carries the cut rationale.** `item-context.mjs:486` tests `mv.gate==='D'` before the
  action, so `WATCH — fresh entry` prints "(underwater through a liquid window — persistence, not the clock)".
- **N5 LIVE — floor validator hard-rejects; its header says the tier is unmeasured** (`js/validate.mjs:237,280`).
  Tonight's `screen.json`: 6 of 6 rejects were this tier, 2 of them ≥10m. Agent-reported, unverified: the band/churn
  window is 17 days though labelled 28d (`screen-flip-niches.mjs:442` verified), which passes post-pump tops.
- **N6 LIVE — "liquid (busy-hour) window" is one 5m bucket at or above median activity** (`quotecore.js:584`).
  Agent count: Gate D on 714 of 914 clean-underwater held rows.
- **N7 LIVE — the Gate-2 reason says the break "leads the multi-day regime" unconditionally**; agent count: 21 of 36
  ≥10m CUT rows had a rising regime.
- **N8 measured — breakdown is about twice as frequent on ≥10m units** (agent: 90 of 905 held rows against 50 of
  1,022 under 100k); in tonight's ledger 2 of 2 Gate-2 CUTs read `clean` at the next logged pass (n=2, one
  session, quotes not fills).
- **N9 text — `BID-BEHIND` says "Nudge up"** (`watch-positions.mjs:362`) against the skill's never-chase rule.
- **N10 latent — falling + underwater is a third unsoftened CUT** (`plan.mjs`, `item-context.mjs:546`); agent: at
  most 55 ledger rows, 53 under 100k. N2 makes it reachable on big tickets.
- **N11 definitional — the fade and asym studies stratify "big-ticket" on unit ≥10m, `momVerdict` on lot ≥10m.**
  Agent count: 44 of 210 closed ≥10m lots are bulk lots of sub-1m units.
- Triaged out: CANCEL-BID reason wording, "overrode cut" label scope, the diurnal gate never reaching big units
  (cause unmeasured), value-lane ceiling (lane on trial), dislocation mean, class cadence.

Corrections to the brief: `BIG_TICKET_UNIT_GP` (1m) steers cadence only. `MAX_PRICE: 45e6` is reached only by
`replay.mjs` and fixtures; the live ceiling is the deployable pool. Big tickets are not absent from the screen:
12 rows ≥10m rated at the default reserve in the measured run.

## Rulings

Ben, 2026-12-01:

1. **The cut gate reopens for BT9 only if BT6 passes.** `PLAN.md`'s out-of-scope line on `momVerdict` stands otherwise.
2. **Thin reserve: 6 now; 12 once BT1–BT3 have landed.** BT7's displacement line shows what each slot costs.
3. **Overnight: thin big tickets stay excluded for now**; BT4 makes the skill match the code. After BT3 exists, a
   thin big ticket is admitted overnight only when its price sits inside its multi-week base (BT16, own provisional
   entry).
4. **`[flicker]` stays at 6 gp.** The sanctioned big-ticket override is a declared hold thesis with an abort level
   (the existing hold-thesis machinery, as used for the sweets lot).
5. **Wave 1 may edit DEPS files after EPL2's 12-02 verdict.** Any EPL2 re-run uses a worktree at its FROZEN-AT,
   because EPL2's `frozenCheck` sees only its own file.
6. **The floor validator's reject tier becomes a caution now** (BT17), with a `floor-reject-tier` provisional entry
   that BT8 settles.
7. **A declared thesis covers a Gate-2 CUT while live is above its abort level** (in BT1, pipeline-only). It stays
   visible: the plan line prints `PLAN … (machinery: CUT 2h breakdown)` with no headline. Below the abort level the
   CUT headlines as now.
8. **BT18 ships before BT6, provisional and narrow:** only prints at the lot's own fill price inside the fresh
   window are ignored; any print below the fill still counts as a break.
9. **BT16's base bounds and BT6's MDE bar keep the placeholders.** Retune them when BT6's power check reports.

Ben, 2026-12-02:

10. **The weekly and rapid arms (W, R: WPC §7b) are parked, and EPL2c is deferred with them.** EPL2's big-ticket cell
    (a mechanical multi-day hold with a forced exit) lost in both eras, the weekly window does not clear tax, and the
    pace read ("Exit pace", PX) is the stronger lead. The 2–5 day hold stays a lower-priority lane built on the pace
    engine (R-PX-11). EPL2c stays frozen and runs from its worktree when the lane resumes; the `reverse-flip-gates`
    decide-by (2027-02-28) stays as a check-in (Ben 2026-12-03): on that date Ben moves it or deletes the mode.
11. **No gp-per-decision column.** Big-ticket lots take about the same few actions each, so it collapses to gp per
    lot. (From the pressure test, not a ruling: a big-ticket study scores raw gp with slot-days as a column and v*, the slot value
    at which its ranking flips, so no assumed slot value enters a score; the BACKLOG opportunity-cost rule.)
12. **BT19 is measured on the market archive, not on saved scans.** A saved scan holds only rows the screen admitted,
    so a big ticket dropped at fetch-slot competition never appears in one.
13. **Freshness scales per item, and the typical-gap formula is fixed** (BT20).
14. **The stale-quote and sparse-band gates are measured on big tickets before any change** (BT21).

Ben, 2026-12-03 ("go on all three"):

15. **The desk investigation of 2026-12-03 (`pipeline/.cache/investigation-2026-12-03.md`, gitignored) is folded:**
    its self-print items 1–3 → BT22; the lagging regime label and its baseline (items 5–6) → BT8 strata; the pace
    read after the ask printed (item 12) → PX1/PX5; the verify-pick contract, pass inflation and
    contradictory reads (items 4, 8–11, 15) → PLAN-SCAN-PRECISION; the Vial CUT churn (item 7) LEAVE IT
    (break-size-study and BT6 measured it; its 12:00 print was not Ben's). Items 13, 14, 16 and the prototype half
    of item 12 shipped as direct fixes.

Standing, from the draft (unchallenged): text and cause fixes ship before any relaxation; no breakdown size cutoff
(BACKLOG "2h-breakdown size does not predict a further drop"); rating placeholders stay LEAVE IT under `PLAN.md`.

Ben, 2026-07-23, applied here: multi-week position is a caution at extremes, never a "bought well" credit. So the
BT3 base token is description only, and no abort level defaults to the base floor.

## Existing scaffolding (not greenfield)

- `hold-thesis.json`, `pipeline/lib/thesis/holdthesis.mjs`, `declare-thesis.mjs`, `watchstate.mjs` `convictionGate`,
  `plan.mjs`. Since BT1 a declared thesis covers a Gate-2 CUT above its tripwire (ruling 7).
- `watchstate.mjs` already tracks `breakdownSince` and first-seen state per lot.
- `archive-series.mjs` `history1h` + `deepRange`: the multi-week range, one local read.
- `pipeline/experiments/break-size-study.mjs` (registered, null) and `frozen-market.mjs` (replay snapshot).
- `placement.mjs`, `cluster-ci.mjs`, `fillmodel.mjs`, `expectedfill.mjs` (the EPL2d fill model and EF1): import, never edit.
- BACKLOG lines this plan absorbs: `isBigTicketUnit`/`Lot` split, TR2, bug 18, and the idea "counterfactual join
  for vetoed and cut rows" (BT6 closed its cut half; BT6-R deleted that half of the line).

## Sequencing against the frozen studies

- **EPL2 ran 2026-12-02 from a worktree at cb957b6 (the commit writing its FROZEN-AT); the null verdict is recorded in
  PLAN-ENTRY-PLACEMENT.** Wave 1 may edit its closure: EPL2b/EPL2c/EPL2d run from worktrees (the "After 12-02" bullet below), so
  wave-1 edits cannot change them. Only `join-entry-placement.mjs` stays untouched (next bullet).
- `join-entry-placement.mjs` is itself inside EPL2b's closure: it is not edited or moved before EPL2b's verdict.
- **After 12-02** (ruling 5) EPL2c, EPL2b and EPL2d check DEPS and refuse from a changed main checkout. They run from
  `git worktree add <tmp> <the commit writing FROZEN-AT>` with `--db`/`--model` pointing at the main checkout, so wave 1 neither blocks
  nor alters them. **Any EPL2 re-run after wave 1 also runs from a worktree at the commit writing its FROZEN-AT**
  (written into PLAN-ENTRY-PLACEMENT's build rules 2026-12-02; EPL2 has no dependency check to refuse).
- New study scripts import DEPS modules; they never edit or add exports to them.
- `js/validate.mjs` is in no frozen closure, so BT17 is wave 0.

## Staged chunks

Order = decision impact over cost. Each chunk carries its own docs pass and a separate adversarial review.

### Wave 0 — no file in a frozen closure

Pipeline and skills only, except BT17 (`js/`, so APP_VERSION and an app run).

**BT1 — one cause per alert; the override is a declared thesis (A, F, N4, rulings 4, 7). FIX + ENCODE. SHIPPED e54c604.**
- Every held-verdict alert (`heldAlert`; FADE and bid alerts keep their own text) names its firing gate once (`cause: 2h-break | persistence | support | falling`, plus the code's other gates). The support
  level prints on its own context note, never as a suffix on another gate's alert. `item-context.mjs` tags by
  action before gate. `[flicker]` is untouched.
- Skill: DELETE "`through cut-trigger` … execute, do not re-argue"; one precedence sentence keyed on the printed
  `cause:` token; "the big-ticket override is a declared thesis with an abort level" replaces the flicker-only
  sentence for lots ≥10m. Net skill bytes go down (budgets are at ceiling).
- Ruling 7 settled the open point: a declared thesis above its tripwire covers a Gate-2 CUT (built with BT1).
- Files: `pipeline/commands/watch-positions.mjs`, `pipeline/lib/market/item-context.mjs`, `pipeline/lib/render/plan.mjs`,
  `.claude/skills/positions/SKILL.md`, `pipeline/MONITORING.md`, tests beside `fade-alert.test.mjs`.
- Test: table test, one tag per action; mutation: swap the fixture's gate and the cause token must change; a breach
  with a Gate-2 cause prints no cut-trigger suffix.

**BT2 — cut-trigger is context until it earns more (B). DELETE the order. SHIPPED 84ed0d0; the level itself DELETED by BT6-R (cell 3 NULL).**
- Remove the structural-support escalation from headline alerts for lots ≥10m per unit; keep the note.
- `provisional.json` `cut-trigger-level` (decide-by 2027-03-30), with a test of *this* level: BT6 cell 3 (below).
  Null or not run by the decide-by → DELETE `cutTrigger`, keep support as description. INSUFFICIENT → extend the decide-by and re-run;
  never DELETE on INSUFFICIENT (ruling 4).
- Files: `watch-positions.mjs`, `provisional.json`, `positions/SKILL.md`, `MONITORING.md`. Test: a pump-then-retrace
  daily-low fixture asserts no headline; mutation: restoring the escalation fails it.

**BT3 — the multi-week read and the declaration prompt come from the script (E, K). ENCODE. SHIPPED 6833dfb; the token PROMOTED by BT6-R (a weak caution, tercile cuts).**
- `verify-pick.mjs` appends one token to its existing line when the bid is ≥10m:
  `base <N>d p<pos> <floor>–<ceiling>` from `history1h`/`deepRange` (archive only). **Description only**: it moves no
  status, and the skill line says a low position is not a credit.
- Watch: the first pass that sees an undeclared lot ≥10m per unit adds `· undeclared` and the `declare-thesis.mjs`
  command stem to that lot's existing plan line, once (first-seen in `watchstate`), never again. The abort level is
  NOT pre-filled: the agent proposes one and Ben confirms.
- Skill: "optionality, never the plan" and the "`read-trajectory --lookback 45` for a big-ticket entry" step become
  pointers to those outputs. Adverse selection gets one judgment line.
- `provisional.json` `bigticket-base-token`, tested on itself: BT6's pre-registered base-position stratum (top
  against bottom tercile of position at the fill, arm-b outcome, interval excluding zero). Otherwise DELETE the token.
- Files: `verify-pick.mjs`, `watch-positions.mjs`, `watchstate.mjs`, `scan/SKILL.md`, `positions/SKILL.md`, README.
- Test: verify-pick fixture with and without archive rows (no archive → token absent, line otherwise identical);
  watch fixture: pass 1 carries the stem, pass 2 does not; mutation on the first-seen check.

**BT7 — what a thin slot displaces, then reserve 12 (H, ruling 2). ENCODE, then the ruled default. SHIPPED 6e84a20 (TR2), 9af350c (default 12).**
- TR2: `--verbose` prints the rows a reserve slot displaced; each scan logs rows ≥10m rated and rows displaced.
- After BT1–BT3 have landed: `THIN_RESERVE` default 6 → 12 in its own commit, CHANGELOG line, BACKLOG "widening the
  thin reserve loses at present capital" amended in place with the ruling.
- Files: `screen-flip-niches.mjs`, `gatecandidates.mjs`. Test: the displaced list equals the set difference of two
  fixture pools; mutation on the default.

**BT4 — docs say what the code does (I, N9, ruling 3). FIX text. SHIPPED 343d9d4.**
- `overnight/SKILL.md`: delete "big tickets survive the posture"; the posture drops thin rows, which is every big
  ticket today. `BID-BEHIND` names `read-schedule.mjs -c` instead of "Nudge up". `scan/SKILL.md` "`--max-price` only
  narrows". MONITORING "hair-trigger". SKILL-TRIAGE: the overnight chase-offer sweep is judgment, not encoded.
- Files: the three skills, `watch-positions.mjs` (one string), `pipeline/MONITORING.md`, `docs/SKILL-TRIAGE.md`.
- Test: `lint-skills.mjs`, `lint-docs.mjs`, `lint-budget.mjs --bless` (ceilings come down).

**BT17 — floor validator reject → caution (N5, ruling 6). FIX. SHIPPED dc6dc46.**
- `js/validate.mjs`: the over-2.0-swings tier returns `caution`. First read what the screen does with a caution
  (`screen-flip-niches.mjs:1174`; the stats line counts "validator-caution" among discards), so the commit states
  whether rows now surface or only change bucket. Docs: `validate.mjs` header, MARKET-ANALYSIS.
- `provisional.json` `floor-reject-tier`, settled by BT8 (reject tier restored, kept as caution, or deleted).
- Files: `js/validate.mjs`, its test, `js/state.js` (APP_VERSION), `docs/MARKET-ANALYSIS.md`. Browser pass required.
- Test: fixture at 2.5 swings returns caution; mutation back to reject fails; screen replay diff on the snapshot.

**BT5 — FADE prints no sell price at entry (N3). ENCODE. BUILT 2026-12-01.**
- The price clause prints only when the composite fired. Threshold untouched (`join-fade-outcomes` measured it).
  The planned pre-buy note was dropped on review: unmeasured, and it could not lapse within a day.
- Files: `watch-positions.mjs`, `fade-alert.test.mjs`. Test: lot bought mid-run → note, not alert; mutation on the
  buy-time comparison.

**BT18 — the lot's own fill is not a breakdown print (anchor mechanism). FIX, flagged for veto. BUILT 2026-12-01.**
- Assessed pipeline-only: every pipeline `momVerdict` call takes `row` (`watch-positions.mjs`, `item-context.mjs`,
  `trigger-alerts.mjs`). One helper returns the row with `mom: 'clean'` when the live instasell equals the
  `buyEach` of an open lot (`positions.json`) whose FILL time (`fills.json`; a lot's buyTs is when the bid was placed) is
  under `FRESH_HOURS` old. A lower print breaks as before. Trade-off ruling 8 accepts: an independent seller printing at
  exactly our price inside the window is ignored too. The line says `own fill print — not a break`.
- It suppresses a hard-gate CUT, so it sits under ruling 1 unless Ben says otherwise (decision 2). The argument for
  shipping before BT6: BT6 cannot see this event (below), so waiting for BT6 never resolves it.
- `provisional.json` `own-fill-not-break`: pass test = on logged rows after it ships, how often it fired and whether the
  next market print was lower; n will be small and is reported as such. App `js/watch.js` keeps the old read.
- Files: a new helper in `pipeline/lib/thesis/`, the three callers, tests, MONITORING. Test: fixture where the
  latest low equals the own fill → clean; one tick lower → CUT; mutation on the equality and on the age check.

**BT6 — the measurement that gates any Gate-2 change (C, N8). New registered study. RUN (frozen c6dad7e); results landed by BT6-R, script deleted.**
- **Result.** Cell 1 UNDERPOWERED in the post era; the pre-era expected-fill contrasts are positive only through the fill
  model's one-sided reach credit to arm b, and touch-as-fill hold−cut is about 0 in the pre era. Pre rows are fixed, so a
  re-run can only print INCONCLUSIVE: BT9 closed now. Cell 3 NULL (the printed effect is a control-matching artifact;
  fair versions show no continued fall). Base stratum PASS (a weak caution). Cell 2 and own-fill: anecdote, decide nothing.
- New `pipeline/commands/join-cut-outcomes.mjs`, built and frozen like the EPL studies (FROZEN-AT header, DEPS
  list, selftest on a synthetic market, spec reviewed before the first real run).
- **What break-size-study already says:** over 133 dates and 14,483 breaks, loss after a 2h break does not rise with
  break size and shows no excess over near-floor controls on any scale. That was every break, all price classes,
  4h primary, with no position. **BT6 adds:** conditioning on a fresh fill at the break (adverse selection), units
  ≥10m, a policy comparison after tax, and 24–72h horizons.
- **Cell 1 (decides).** Origins on EPL2's grid. Universe by price *at the origin* (trailing 14-day median mid ≥10m),
  never today's price. A bid at or under the trailing 2h low fills by the `placement.mjs` rule. Where the production
  `momVerdict` reads Gate-2 CUT within 1h of the fill, compare:
  (a) sell at the instabuy then (a market sell, treated as filled);
  (b) hold to a base-floor tripwire and a resting ask at the every-day rung; an ask that never fills is **marked to
  market at the horizon** (instabuy side, after tax), a tripwire breach exits at the next instabuy;
  (c) persistence: cut only if the break still stands N minutes later;
  (d) the FRESH softening.
  All inputs are trailing at the fill: the base-floor window and the every-day-rung window end at the origin.
- **Touch ≠ fill is asymmetric here** (arm a is a market sell, arm b a resting ask), which favours (b). Primary
  scoring weights arm b's ask leg by the EPL2d fill model through `expectedfill.mjs`; touch-as-fill is a labelled
  sensitivity. The model's sha is frozen in the header as EPL2b does.
- **Pass bar (written before the run):** any of (b), (c), (d) − (a) clearing every condition (three tries; the passing
  arm is named and only it reopens BT9), mean after-tax return per fill, interval lower bound above zero in the pre
  era AND the post-09-30 era, wider of date and item cluster, 72h primary, 24h and 48h as sign checks. NULL: every contrast's 72h interval inside ±MDE and spanning zero in both eras (pre-era MDE under the bar) → BT9 closed, BACKLOG line.
- **Power.** A `--power` mode runs first and sees no arm difference: from the arm-blind variance of per-fill returns
  and the count of independent 72h blocks (about 60 post-era days gives about 20), it prints the minimum
  detectable effect. If the post-era MDE exceeds 1% of the bid, the post era prints UNDERPOWERED, the re-run date
  is registered, and BT9 stays closed without a null. The 1% is a placeholder set against the 2% tax.
- **Blind spot, stated in the header.** The 5m archive holds averaged prints, so "the lot's own fill is the breaking
  print" is invisible in cell 1. Proxy stratum: fills whose breaking 5m bucket has low-side volume no larger than
  the bid's quantity. Cell 2 scores the real thing. A cell-1 null does not close BT18.
- **Cell 2 (descriptive).** Ben's own lots: 133 closed at ≥10m per unit across 36 items, 84 with 5m archive at the
  buy, 7 since 09-30. Includes the stratum "ledger CUT row whose instasell equals the lot's own fill price".
- **Cell 3 (tests BT2's level).** After a breach of the production cut-trigger on a ≥10m item, forward 24–72h return
  against matched unbreached origins; same clustering. Decides `cut-trigger-level` only.
- **Stratum for BT3's token:** base position at the fill, terciles, pre-registered as above.
- **Ben's rulings, 2026-12-01 (before the freeze):** arms a, c and d decide on the read at their time and execute at
  the next 5m avgHigh (else the next 1h avgHigh); fills with the bid at or under the 45-day base floor leave cell 1's
  primary, pass bar and power check for a descriptive stratum; a PASS also needs the arm's touch-as-fill 72h point above
  zero in both eras; cell 3 decides on its 72h interval alone (24h/48h are context) and prints INSUFFICIENT, never
  DELETE, without one.
- Also: `suggestlog` rows gain `momPct`, `bandPop`, break-even and lot value.
- Files: the new command and test, `pipeline/lib/render/suggestlog.mjs`, README, `provisional.json`
  (`join-cut-outcomes`). Read-only against the archive.

**BT9a — Gate-2 persistence (C). CLOSED (ruling 1): BT6 cell 1 did not pass (post era underpowered; pre-era touch-as-fill ≈ 0). Not built.**
- Remove Gate 2's exemption from `convictionGate` for lots under the passed age, using the existing
  `breakdownSince`: the CUT arms on pass 1 and headlines once the break has stood N minutes. `momVerdict` untouched.
- Files: `watchstate.mjs`, `watch-positions.mjs`, `item-context.mjs`, tests, `positions/SKILL.md`, MONITORING.
- Test: pass 1 armed note, pass at N+ headline; mutation on the elapsed comparison. Null → not built.

**BT16 — overnight admits a thin big ticket inside its base (ruling 3). After BT3.**
- `surviveMode` keeps a thin row ≥10m under the overnight posture when its bid sits inside its multi-week base
  (bounds are placeholders Ben sets; extremes at either end stay excluded). Admission only: grade and caps unchanged.
- `provisional.json` `overnight-base-admit`: pass test = logged overnight-admitted rows fill and exit after tax no
  worse than the non-thin overnight rows of the same nights; decide-by 60 days after it ships; else delete.
- Files: `gatecandidates.mjs`, `screen-flip-niches.mjs`, `overnight/SKILL.md`. Test: fixture rows inside, above and
  below the base; mutation on each bound.

### Wave 1 — after EPL2's 12-02 verdict is recorded; DEPS files, app run, APP_VERSION

**BT8 — regime and floor read on a retrace (D, N2, N5). MEASURE, then FIX.**
- Re-run the agent's replay as a registered script in `pipeline/experiments/` (base, pump and control defined
  beforehand, both eras, outcome = after-tax return of a base bid). Pass: `falling` on retraced-to-base days has no
  worse forward outcome than quiet base days. If passed: condition `cooling`/`crash-risk` on level against a longer
  floor, give floor-break a minimum gap (closes bug 18), settle 17 against 28 days and the `floor-reject-tier` entry.
- Files: `js/windowread.mjs`, `js/quotecore.js`, `js/validate.mjs`, `screen-flip-niches.mjs`, tests, docs. Null → BACKLOG line, no change.
- Widest blast radius in the plan: golden replay on the frozen snapshot before and after, every changed row explained.
- Timing: the registered replay runs early, as measurement only (Sequence step 3; a power check first); the code
  change lands after it passes and after EPL2b has run.
- Two strata from the 2026-12-03 brief (ruling 15), descriptive unless registered as cells before the run: (a) the
  5-day fit reads `rising` while the last two completed daily highs step down (the brief's own base rate on one
  item showed no edge); (b) the regime % baseline spans a detected crash: does excluding the pre-break days change
  the label's forward outcome.

**BT9b — Gate-2 inside `momVerdict` (C). CLOSED (ruling 1), same reason as BT9a. Not built.**
- Only the arm BT6 passes: FRESH softening above a declared abort, or SHOCK/HOLD-watch restored to big lots.
- Files: `js/quotecore.js`, tests (the "byte-identical breakdown" fixtures change by design and are listed in the
  commit), skills, MONITORING. Mutation: each softened branch fails when its age or level comparison is inverted.

**BT10 — quotecore wording (N6, N7, the rebid knife phrase). FIX text.**
- "liquid (busy-hour) window" → what the test checks; the Gate-2 reason becomes regime-conditional; delete the
  causal "it keeps falling" phrase that `flip-niches.mjs` measured the other way.
- Test: a new string test over `momVerdict` fixtures (rising and flat regime, one-bucket underwater) asserting the
  `why` text. `check-verdict-guards.mjs` pins only the sixth argument and proves nothing here.
- The app's `js/watch.js` keeps its own older verdict text; the app is unused, LEAVE IT.

**BT19 — the big-ticket fetch reserve: do the ≥10m items it excludes pay? (Ben, 2026-12-05). MEASURE.**
- Why: churn never competes with big tickets for fetch slots. Thin candidates (nearly all ≥10m) rank only against
  each other for `thinReserve` slots (`admission.mjs`, the THIN lane); the shown rank and the digest already favour
  big tickets. The loss is big-vs-big inside the reserve: the excluded rows are `thin-reserve-full` in
  `suggestions.jsonl`. The 12-01 "rank favours churn" premise and its capital-aware rank (BT19-M) were deleted
  2026-12-05 as unsound (premise review; CHANGELOG).
- Measured 2026-12-05 from the 81 logged passes (`thinIds`): the reserve rotates one pool; an excluded item waits a
  median of several scans for a slot, and a set of 30m-class items (low volume, so low expGpDay) almost never gets
  one. Being in the scan early is the edge (Ben); the ranking admits an item once its spread has already opened.
- Measure (BT19-R, ruling 12): replay thin admission on the market archive under each policy (today's top-12 by
  expGpDay; a starvation-first exploration slot; every candidate fetched) and compare, per item, when each policy
  first fetches it and the forward net of entering then (price-card completion rate, never touch-as-fill). Same item,
  same market, only the entry time differs. Decision: a policy that fetches earlier and earns more replaces today's
  (Ben's call against `thin-reserve-12`); no difference → LEAVE IT. Pre-registered and frozen before its one run.
  BUILT as `join-reserve-policy.mjs` (unfrozen: it refuses a scoring run until the freeze commit).
- **Result 2026-12-06 (05189c5, run once): every statistic FAILS, the wrong way.** Fetching earlier earned less per
  unit: starvation-first and fetch-all both lost to today's top-12 on timing in both eras, and the episodes today's
  policy never fetches are net losers. The delay works as a filter (it admits an item once its spread has opened).
  The price card does not charge a deep bid for filling less, which leans toward A. LEAVE IT: no reserve change.
  Output: `coffer-reports/2026-12-06-bt19r/run1.txt`.
- BACKLOG #12 (capital in three layers) is carried here, not worked: no rank change rides on BT19.
  Files: a new `join-*` study, tests.

**BT20 — freshness scales per item; the typical-gap formula is fixed (ruling 13). FIX + provisional.**
- Defect: `typicalGapMin` (`js/quotecore.js:394`) divides the 5m series length by its populated points, but
  `/timeseries` omits no-trade windows (stated for the 1h series at `marketfetch.mjs:332`; every cached 5m series
  shows the same), so the ratio is always 1 and the gap always 5 min: the thin-item stale scaling has never fired, and
  every item gets the flat 90-min bar. Pace had blanked on prints past `QUICK_FRESH_MIN` (15 min); since 2026-12-04 it
  uses a flat interim `PACE_FRESH_MIN` (60 min, `js/windowread.mjs`, provisional `pace-fresh-60`), which this scaled bar replaces.
- Fix: the gap per side = the series' time span ÷ that side's prints (instabuy prints for the sell side, instasell
  prints for the buy side), capped as now. Stale bar = max(90, 3 × side gap); quick-fresh bar = max(15, 3 × side gap).
  The quick-fresh bar rises for most big tickets, not only thin ones (a godsword-class gap is well above 5 min): that
  is the real relaxation. The stale bar moves only where a side's gap exceeds 30 min, rare on big tickets, so its
  scaling is a bug fix that seldom fires. `computeQuote` returns each side's gap and bars on the row (PX5 logs the gap) and every caller uses
  them, so an age tag never contradicts `quickStale` on the same line (`js/windowread.mjs:654-657`).
  `verify-pick.mjs` and `read-window-range.mjs` hold no 5m series: a new read-only, never-fetch reader in
  `marketfetch.mjs` (modelled on `readWarmAll24h`) returns the item's `pipeline/.cache/ts/<id>-5m.json` if present
  and under 7 days old (written by the screen and watchlist; only a screen run prunes it), with its age in the label;
  otherwise the flat bars stay, labelled. A gap is a stable per-item trait, so an older file is tolerable.
  `fetchTsCachedAged` is not used there: it fetches on a miss, which the latency budget forbids.
- Files: `js/quotecore.js`, `pipeline/lib/market/marketfetch.mjs` (the reader), the mirror `LIVE_FRESH_MIN_FALLBACK` (`js/windowread.mjs:643`); the callers that apply
  the flat 15 themselves: `verify-pick.mjs` (its "stale live print" FAIL), `quote-items.mjs`, `read-book.mjs`,
  `read-window-range.mjs`; tests, `js/state.js` (APP_VERSION), `docs/MARKET-ANALYSIS.md`. Browser pass. EPL2b's and
  EPL2c's FROZEN-AT lines re-checked from their worktrees (both DEPS lists hold `quotecore.js`).
- Proof: replay on the frozen snapshot; every changed `reliable` or `quickStale` flag listed in the commit.
- `provisional.json` `fresh-gap-scaled`, decide-by 60 days after it ships: pace reads on prints aged between 15 min
  and the scaled quick bar call the outcome no worse than reads under 15 min, on PX5's rows (PX1's if PX5 is not
  built); with no rows by the decide-by, back to the flat 15. BT21 prints how many rows the stale-bar fix changes.
- Tests: a gapped fixture gives a gap above 5 min per side (mutation back to length ÷ populated fails it); the
  godsword anchor (a 64-min-old instabuy that drove a false "lagging pace" read, 2026-07-21) still reads stale.

**BT21 — are the stale-quote and sparse-band gates costing big tickets? (ruling 14). MEASURE, then maybe FIX.**
- A post-hoc archive replay (2026-12-02, outside the repo) suggested dense ≥10m items are rarely gated, the stale bar
  bites the mid-thin items, and the thinnest class fails the scan's thin 2h band (`MIN_TRADED_THIN`, two-sided) most
  hours. It assumed BT20's scaling worked and the 5m archive has market-wide gaps, so it is shape only: re-measure as
  a script in `pipeline/experiments/`, scoring only origins whose prior window is fully archived, under both the
  current and BT20's formula (so the baseline exists before BT20 lands; ruling 14).
- If confirmed: widen the band window for thin ≥10m items (the width fixed before the run) rather than lower the
  print counts, so a price still comes from real two-sided prints. It changes pricing: inform-only, own provisional
  entry, own review. Files then: `js/quotecore.js`, `screen-flip-niches.mjs`.

**BT22 — an own offer's print is not market behaviour (ruling 15; extends BT18). FIX (encoded; the provisional was dropped 2026-12-04 because the bias is mechanical for resting offers; fill-only flags deleted). BUILT 2026-12-04 (sha on landing).**
- Defect: Ben's resting bid is often the top bid and his resting ask the lowest ask, so the live instasell or
  instabuy prints at his own price whenever his offer trades. BT18 guards only the watch Gate-2 verdict, and only a
  filled bid at an open lot's buy price. Unguarded on 2026-12-03: verify-pick's `fadingBidAboveTodaysLow` (NOT NOW on
  Ben's own 7,505 fill), the `read-window-range` pace line (live = his own ask, "lagging"), and ask-side watch reads.
- Measured post-hoc (2026-12-03; logged watch/quote/screen rows joined to `fills.json` offer episodes rebuilt by GE
  slot): on items with an own offer resting, a recurring minority of logged live prints equal that offer's price,
  most with the offer filling in the 15 minutes before, and some with no own fill (a competitor at the same price,
  or logger lag). The chunk's script (`own-offer-print-join.mjs`) re-runs it; no count goes in prose. `offers.json`
  is built from the local RuneLite log only, so a phone offer never reaches it; `read-window-range` does not sync,
  so a just-cancelled offer can still flag there (inform-only).
- Fix: `ownfill.mjs` grows one helper: a side whose live print equals a RESTING own offer (`offers.json`) is flagged,
  noting whether an own fill backs it. verify-pick holds only `/latest`, so
  its reach rules skip with "own offer at live, not scored" (no earlier non-own print exists to read); the pace line skips on both sides. Regime and
  daily-low/high fits only flag "own offer at the low/high": 5m averages cannot separate own volume.
- **Direction (review 2026-12-04, as built):** a trade fills at the RESTING offer's price, so an own bid can only hold
  the instasell UP and an own ask only hold the instabuy DOWN. A bid flag skips only reads an inflated bid could
  falsely trigger (bid reach/touch, pulling-away) and never clears a breakdown, Gate-2 CUT or CANCEL-BID; watch
  shows it as a note. An ask flag skips UNDERWATER, the Gate-D headline and FADE's cushion-and-pace half. Only an
  ADVERSE raw read is skipped; a benign one stands. BT18's `ownFill` logs as before beside BT22's `ownOffer`. Why no
  provisional: matching fills at the resting price, so a resting own ask caps the instabuy and a resting own bid floors
  the instasell, whoever trades; the skip prints n/a. Residual risk: a stale "resting" offer from logger lag. Exception: a
  fill-backed own bid is usually a fresh lot, so BT18 still clears its CUT for FRESH_HOURS; `own-fill-not-break` decides it.
- No ordering hold on PX5 or SCP1: both log the raw resting own offer (side, price, filled) and their joins compute
  the flag. Files: `pipeline/lib/thesis/ownfill.mjs`,
  `verify-pick.mjs`, `read-window-range.mjs`, `watch-positions.mjs`, `item-context.mjs`, tests, MONITORING,
  `provisional.json`. Test: live instabuy = own resting ask → flagged; one tick away → not; mutation on the equality.

## Exit pace (PX; merged from PLAN-EXIT-PACE 2026-12-06)

Tell Ben when a held ask is off pace, and what a missed ask means overnight. Drafted 2026-12-02, reviewed with Ben
2026-12-02 (R-PX-7, R-PX-9, R-PX-11 ruled in; PX5 approved 2026-12-03). PX5 shipped 2026-12-04 (4e4d274, rows
accruing). Order: "Sequence" below. Evidence: `pipeline/experiments/EXIT-PACE-FINDINGS.md` (numbers live there,
never here). A null in both PX1 deciding cells deletes this section, not the plan.

### PX context / diagnosis

**Owner's words.** "Understand the item's general trends over time and compare the current trajectory to
react and avoid taking a big loss on a drop … apply this strategy to every item cheaply … so when I check
my positions I can get alerts — orb not on pace to match, recommend dropping." Anchor incidents: the
Eldritch orb 75.5m stretch ask and the Vial of blood 2,505 @ 7,889 clear-in-12h question (2026-12-01/02).

**The gap, confirmed in code.**
- `reachMargin().pace` (`js/windowread.mjs:755`) compares the live price at this hour to days that
  reached the level: a level, not a probability, and it does not carry overnight.
- FADE (`watch-positions.mjs:505`) fires on EITHER of two halves: `hoursUnderProfile` (`:731`, every held
  lot, ask-blind: today's highs under the 7-day profile) or `reachMarginTrigger` over `askExitRead` on the
  HELD ask (`:761-777`, big-ticket or watchlisted lots only). So an ask-keyed pace read ships only for those
  lots, as a level comparison with no probability, no k scaling and no overnight read. Its score
  (`join-fade-outcomes`) wins only at miss-cost ratio 3.
- Nothing answers "this ask missed today; what now?" The study's carry table does.

**Decision it changes.** At a positions check: hold a resting ask, or step it to the certain-clear level
(overnight on a far carry, or intraday off pace). **Deleted if no effect:** the
PX2 module, its watch line and the provisional entry.

### PX rulings (proposed defaults, flagged for veto)

- R-PX-1: inform-only. It never reprices; Ben places every offer.
- R-PX-2: not built on the reach surface (askStar; deleted 2026-12-04 after losing `join-exit-ev`).
- R-PX-3: trailing 60-day fit, k = q40; bands fixed in k units; the cut points are placeholders. **Ruled (Ben
  2026-12-02): one k definition for every item, from daily highs and lows** (no fallback by data coverage: it would
  jump k when an item crosses the threshold). Proposed spec, flagged for veto: from the 1h archive series, a day's high
  and low are its highest avgHigh and lowest avgLow; its reach is the high above the prior day's (high + low) / 2,
  over the 60 days strictly before the scored day (60 days of history, as the prototype). No range scale: bands and
  carry are ratios in k units, so a window-constant scale cancels. The prototype's placeholder bands were measured on
  the evening mid, so PX1 re-reads them on this ref before freezing the cut points. A day needs at least one high and one low print; the exact
  minimum is fixed at the freeze. PX1 prints, descriptively, how far this k sits from the
  evening-mid k on dense items.
- R-PX-4: the step target is `askExitRead().askSide.everyDay` (`js/windowread.mjs:712`, the min daily high
  over the window; `q75` as the softer rung), never below BE; a sub-BE exit stays with the CUT machinery.
- R-PX-5: an item failing the hourly coverage rule (the orb class) is read through PX1's sparse cell; it prints
  "insufficient data", never a verdict, only when the sparse rule fails too or that cell is null.
- R-PX-6: nothing builds until EPL2's verdict has landed in a commit (landed 2026-12-02: null on all three
  registrations, PLAN-ENTRY-PLACEMENT). PX1 is pre-registered and labelled post-hoc relative to EPL2b.
- R-PX-7 (**RULED IN, Ben 2026-12-02: "Let's accept the doctrine"**): a pre-declared
  intraday step-down is still "anchor at the tail and step down later" (`/positions` SKILL), differs from the
  ruled sell-velocity ladder, and applies certain-clear beyond falling/cooling big-ticket. The nearest
  prior attempt, LADDERED-STEPDOWN (`c33dd66`), was dropped. Ruled: both the intraday off-pace line and the
  overnight far carry may recommend a step, declared when the ask is listed. Ben's rationale, the PX1
  hypothesis: a higher clear rate lowers the stranded-miss rate and so raises expected gp.
- R-PX-8: PX3 coexists with FADE until PX1 scores both; the loser is deleted, never left as a third read (per class
  when the two cells split: each class keeps only its winner).
- R-PX-9 (**RULED, Ben 2026-12-02: "Inform"**): on a lot with a declared thesis, PX3 prints one `(inform)` line with
  no headline. Nearly every big lot carries a thesis, so silence would leave FADE as the only read there.
- R-PX-10 (from the pressure test, not a ruling): PX1 reads `pipeline/.cache/fill-model.json` and never writes it (`join-fill-model.mjs --write` would break
  EPL2b's frozen model sha). The model's validation pools buys and sells, so every resting leg uses one fill rule,
  every arm is marked at the same horizon, and a pass needs the sign to agree under touch and expected fill, both eras.
- R-PX-11 (**RULED, Ben 2026-12-02**): the 2–5 day hold is a later, lower-priority lane on this engine (the carry read
  extended to day N), registered only after PX1 passes. The weekly and rapid arms and EPL2c are parked
  (ruling 10 above).

### PX existing scaffolding

`archive-series.mjs` (read-only history), `hourly-lmh.mjs` (per-hour profile), `windowread.mjs`
`reachMargin` / `askExitRead` (`everyDay`, `q75`), `forecast.mjs` `whenSellable`, `watch-positions.mjs` line
rendering and FADE, the `exit-pace-study.mjs` prototype. Ancestors: Option D in the folded reach-surface plan
(`git show bdea911:plans/PLAN-REACH-SURFACE.md`, chunk 9, dropped untested) and LADDERED-STEPDOWN
(`c33dd66`, dropped). PX keys the hazard on the held ask, adds the live-mid band and the carry, and
leaves the surface alone.

### PX target architecture

One new module (PX2), `pipeline/lib/market/exit-pace.mjs`: `paceRead(series1h, ask, now, lastPrintAge)` →
`{ status: reached|on|off|insufficient, base, band, lines: {near, far}, carry }`. It imports DEPS modules
and edits none. Consumers: `watch-positions.mjs` and `quote-items.mjs --positions` render one line each.

### PX staged chunks

The scorer runs FIRST: the only gp evidence so far (the noon step-down one-off) reads as clear-rate, not gp.

- **PX1 the scorer.** `join-exit-pace.mjs`, pre-registered and frozen before it runs: replay hold vs
  carry-step vs pace-step on the archive, scored in gp/day with miss carry, against our own closed lots where
  they exist, and FADE's trigger on the same origins. A miss is scored as its carry (later sale or deep
  miss), never as zero. Also tests the bands at asks away from k (they were
  measured with the target at exactly k). Proposed, flagged for veto: the deciding cells are cross-item and sparse; a null
  in both closes the PX lane, a pass in one builds PX2–PX3 for that class only, and UNDERPOWERED counts as null once the
  single re-run date printed at the freeze has passed. Cells, each with its own verdict:
  - **cross-item** (the liquid universe; powered now);
  - **sparse** (≥10m items failing the hourly coverage rule): k per item (R-PX-3), the pace read on "has a print at
    or above the ask happened yet, and how far was the last one" with time since the last print as an input, and
    bands pooled across the class. The class is counted first; below a size fixed at the freeze it prints
    UNDERPOWERED. A null here does not sink the cross-item cell, nor a cross-item pass vouch for this one;
  - **big-ticket / declared-thesis** stratum: descriptive only (BT6's ≥10m post era was already underpowered).
  - **after the touch** (desk investigation 2026-12-03, item 12): once today's high has printed at or above the ask the
    reach odds are spent, and the prototype went blank there and was misread. PX1 scores that state on clearance of
    the quantity (computed in PX1 itself on PX4's definition, since PX4 runs only after PX1), never as a reach forecast; the prototype now prints a `TODAY` line.
  Frozen after BT20 (it changes the freshness the reads use); run after EPL2b's verdict at its
  printed power date. Its verdict is the candidate pass test for `fade-alert` (2027-02-28): the entry is amended
  when PX1 freezes, and a power date after 02-28 is an owner call on that date.
- **PX2 pace primitive** (only if PX1 passes). The module plus fixture tests: trailing k fit, hour base rate,
  bands rescaled or restricted per PX1, carry band, insufficient-data path. `p` is defined here (hour base vs
  band rate). Files: the new module, `pipeline/test/exit-pace.test.mjs`.
- **PX3 the position line.** Intraday `ON/OFF PACE` and evening `CARRY near|mid|far`, each with the step
  target per R-PX-4.
  Provisional entry in the same commit. Files: `watch-positions.mjs`, `quote-items.mjs`, `provisional.json`.
- **PX5 the forward pace ledger** (SHIPPED 2026-12-04: `lib/timing/paceledger.mjs` + `experiments/pace-ledger-join.mjs`; APPROVED, Ben 2026-12-03; proposed 2026-12-02 in answer to his ask for a process
  that gathers orb-class evidence before February). Built beside BT20, before PX1 runs; it stays until BT20's
  `fresh-gap-scaled` entry decides, even if a PX1 null closes the PX lane. At each positions check it appends, for every held ask, inputs only: the ask, the
  live ref, last-print age, side gap, hour, whether the ask already printed today, and any resting own offer
  (side, price, filled; BT22's join computes the flag from it; no archive read in the flow). k, bands and the read are computed
  offline in the join, which also adds the outcome from fills (sold when, at what price, or still resting). Each read is logged before its outcome exists, so it is a forward test by construction. It covers Ben's
  real stretch asks, which the archive cannot (its bands were measured at ask = k), and thin items. No line is
  printed. The hook is an append in `watch-positions.mjs`, which already holds each held item's 5m series and quote
  row (a chore would hold neither and need a fetch). Files: a
  `pipeline/experiments/` script, a gitignored jsonl, README.
- **PX4 clear capacity.** For a lot with qty > 1: volume in 5m buckets whose avgHigh ≥ ask over the horizon
  vs qty, similar-start conditioned. Inform-only.

### PX encoding boundary

Encoded: k, bands, base rates, carry verdict, gp lines. Judgment (`/positions`): whether a rising item's
off-pace read is a delay, not a breakdown; the fallback size versus slot value.

### PX bookkeeping (per chunk)

README entry at file creation; `check-imports`, `lint-comments`, `check-dead-exports` green; PLAN.md
"Used ids" at registration; no `APP_VERSION` bump (pipeline-only); MONITORING.md and the `/positions`
skill reconciled in PX3.

### PX honesty

Reach is a one-unit upper bound on a fill. Band cut points were read off an in-sample pooled run. The
cross-item universe is chosen by today's price (mild survivorship) and excludes thin items; the sparse cell's pooled
bands assume the thin class shares one shape. Every PX3 line
ships `(inform)`; PX1 is the only promotion path.

### PX verification

- PX1: the verdict line is written before the first run (FROZEN-AT).
- PX2: fixtures pin trailing-only fit (a scored day never enters its own k), band edges, insufficient path.
- PX3: a held lot renders exactly one line; a forced far-carry fixture renders the step target ≥ BE.
- PX4: Vial-like and orb-like fixtures.
- PX5: a fixture positions check appends one row per held ask, and a later fill joins to it; no stdout change.

## Sequence (BT and PX; pressure-tested 2026-12-02)

1. **BT10**, then prove from worktrees that EPL2b's and EPL2c's FROZEN-AT lines still read "matches". Separately, a
   pass/delete decision on the three provisionals due 2026-12-31: all three deleted 2026-12-04 (`reach-surface-asks`,
   `pressure-band`, `probes`; CHANGELOG).
2. **BT22** (own-offer prints), **BT21's measurement** (both formulas), then **BT20**. **PX5** (the forward pace
   ledger) and PLAN-SCAN-PRECISION's SCP1 shipped 2026-12-04, ahead of them: rows accrue only from the build date.
3. **BT19-R** (the reserve policy replay), with **BT8's replay** and its two strata (`falling-skip-log` was deleted with the
   falling gate, PLAN-REGIME-LABELS RL2).
4. **PX1 frozen** (after BT20, which changes the freshness its reads use).
5. **EPL2b runs** at an archive end ≥ 2026-12-30 09h UTC, from its worktree.
6. **PX1 runs** after EPL2b's verdict, at its printed power date. Its verdict is the candidate pass test for
   `fade-alert` (2027-02-28; the entry is amended when PX1 freezes).
7. ~~Reserve change~~: BT19-R failed 2026-12-06, no change.
8. **BT16**, after step 7 if that ships (both edit `screen-flip-niches.mjs`), else after step 3.
9. **BT8's code change** (after its replay passes and EPL2b has run); **BT21's fix** if its measurement holds.
10. **PX2–PX4** only if PX1 passes; a null in both deciding cells deletes the "Exit pace" section (proposed, PX1).

PLAN-SCAN-PRECISION folded 2026-12-05; what stays live is the `join-verify-outcomes` and `verify-pick` provisionals
(2027-02-28).

Parked (ruling 10): the W and R arms, EPL2c, and the 2–5 day hold lane on the pace engine.

## Simplification (ranked by payoff over cost; none sits ahead of the fix it serves)

| Id | What | Remedy | Files | Proof of no change | When |
| --- | --- | --- | --- | --- | --- |
| BT15 | `verify-pick --scan` is the slowest step; it spawns the trio per pick | PROFILE, then CONSOLIDATE in-process if the spawn is the cost | `verify-pick.mjs`, `read-window-range.mjs` | verdict lines identical on the snapshot; timing before/after | any time |
| — | `gatecandidates.mjs` `MAX_PRICE: 45e6` fallback and its false comment | DELETE the literal | `gatecandidates.mjs`, `replay.mjs` | replay fixtures | with BT7 |
| BT14 | Override prose in the positions skill | DELETE what BT1's token replaces | `positions/SKILL.md`, SKILL-TRIAGE | five-ask replay; budget blessed down | inside BT1 |
| BT11 | Verdict → text in one table keyed by action | LEAVE IT until BT1 has landed; then CONSOLIDATE only if BT1 had to edit the same string in more than two files, else DELETE this row | `watch-positions.mjs`, `item-context.mjs`, `plan.mjs`, `trigger-alerts.mjs` | `last-report` JSON identical on the snapshot | after BT1 |
| BT12 | Exit levels in one function | LEAVE IT unless BT2/BT3 touch more than one call site each | `levels.mjs`, `watch-positions.mjs`, `item-context.mjs`, `emit.mjs` | snapshot diff | only if needed |
| BT13 | Size classes named once (unit ≥10m, lot ≥10m, fast-poll ≥1m) | LEAVE IT unless BT3/BT16 would add another inline `>= 10m` | new pipeline module, `watch-positions.mjs`, `screen-flip-niches.mjs` | snapshot diff; `check-imports.mjs` | only if needed |

LEAVE IT outright: unifying the 6h and 1h regime bases (documented deliberate; archive-against-live flips measured
rare); the two thesis stores (owner decision, ARCH-2); `dislocation.mjs`'s own big-ticket class (WK3 measured on
it); any rank or reserve rebuild (BACKLOG: TOP, max-price and gear reserve only reshuffle — BT7 prints displacement
and applies a ruled default, it rebuilds nothing).

## Scan-flow impact and latency budget

Baseline: one machine, 2026-11-30 late evening, **single runs**. The first executor re-takes each as the median of
three (cold runs spaced past the 30-minute series TTL) and replaces this table; budgets below bind on those medians.

| Step | Wall time | Notes |
| --- | --- | --- |
| `screen-flip-niches.mjs` cold series cache | 9.5 s | includes the local sync; 105 items fetched |
| same, 5m series expired only | 6.6 s | |
| same, warm | about 2 s | |
| `verify-pick.mjs --scan` | 11.7 s | 19 output lines |
| `quote-items.mjs` one item / `--positions` | 1.2 s / 2.1 s | |
| `watch-positions.mjs` | 2.3 s | 3 rows |
| `read-trajectory.mjs --lookback 45`, 1 item / 3 items | 0.3 s / 0.5 s | 55 output lines per item |
| archive read, per item | about 8 ms (45 d), 20 ms (120 d) | open 1 ms |

| Chunk | Network fetches | Archive reads | Wall time | Output lines |
| --- | --- | --- | --- | --- |
| BT1, BT2, BT4, BT5, BT10, BT18, BT9a | 0 | 0 | 0 | 0 or fewer |
| BT3 | 0 | one 45 d read per pick ≥10m; one per undeclared big lot, once | under 0.1 s per run | 0 new lines (token and stem ride existing lines) |
| BT7 | 0 | 0 | 0 | 1 line in `--verbose` only |
| BT17 | 0 | 0 | 0 | rows may move from rejected to caution; stated in its commit |
| BT16 | 0 (admitted rows take existing pool slots) | one 45 d read per thin candidate ≥10m, overnight posture only | measure in the chunk | 0 |
| BT6, BT8 study | 0 | offline | none in the flow | none |
| BT8 fix | 0 | a 28-day floor adds whole-market daily reads (agent estimate, unmeasured) | measure; reject if cold screen exceeds budget | 0 |
| BT15 | fewer or equal | 0 | target: lower | 0 |
| BT20 | 0 (cached 5m series only) | 0 | measure in the chunk | 0 (age tags change wording only) |
| BT21 study, PX5 | 0 | offline; PX5 appends inputs only (no archive read) | none in the flow | none |
| BT22 | 0 (`offers.json`, `fills.json` are local) | 0 | measure in the chunk | 0 (a flag rides existing lines) |

**Thin reserve, measured (same market, minutes apart, one run each):**

| `--thin-reserve` | Items fetched | Rows rated | Rows ≥10m | Never fetched |
| --- | --- | --- | --- | --- |
| 6 | 105 | 73 | 12 | 106 |
| 12 (ruled, after BT1–BT3) | 104 | 71 | 15 | 107 |
| 24 | 102 | 71 | 21 | 109 |
| 40 | 101 | 73 | 31 | 110 |

Raising the reserve costs no fetches and no time: thin slots displace velocity slots inside a fixed pool.

**Budget (median of three; a chunk that breaks it does not land):** cold screen ≤ 10.5 s, warm ≤ 2.5 s;
`verify-pick --scan` no slower than baseline; watch pass ≤ 2.6 s; zero added network fetches anywhere in the plan;
output stays winners-only, one line per item; no new always-on line.

## Encoding boundary

| Prose today | Disposition |
| --- | --- |
| "`through cut-trigger` … execute" | RETIRE (BT1/BT2); the level is context |
| "Override only on `[flicker]`" | KEEP for small lots; for ≥10m the override is a declared thesis (ruling 4) |
| "Gate-2 CUT under 1h … still stands" | KEEP with the measured reason (BT6: touch-as-fill ≈ 0; BT9 closed) |
| "At the FLOOR and oscillating: do not cut" | KEEP-AS-JUDGMENT, subordinate to the `cause:` token |
| "deep bid … optionality, never the plan" | RETIRE → verify-pick token + one adverse-selection judgment line |
| "`read-trajectory --lookback 45` for a big-ticket entry" | ENCODE (BT3) |
| "big tickets survive the posture" | RETIRE (false); BT16 later makes a narrower version true |
| overnight chase-offer sweep listed as ENCODED | relabel KEEP-AS-JUDGMENT (no code behind it) |

## Bookkeeping

- README entries at creation: this plan, `join-cut-outcomes.mjs`, the BT18 helper, the BT8 experiment, the BT3 token.
- `provisional.json`, each in the commit that ships its feature, each testing that feature: `cut-trigger-level`
  (BT6 cell 3), `bigticket-base-token` (BT6 stratum), `floor-reject-tier` (BT8), `own-fill-not-break` (BT6 stratum or a CUT-row replay),
  `overnight-base-admit` (logged rows), `join-cut-outcomes` (its verdict line), `fresh-gap-scaled` (BT20; PX5 or PX1
  rows), a reserve change (BT19-R's verdict). BT22 has none (encoded). A null deletes the feature.
- Wave 0 except BT17: skill `version:` bumps, no APP_VERSION. BT17 and wave 1: APP_VERSION and a browser pass.
- Skill and doc budgets only come down: every skill edit is net-negative in bytes, then `lint-budget.mjs --bless`.
- `build-registry.mjs --write` after adding the `@ask` for `join-cut-outcomes.mjs`.
- Chunk ids `BT1`–`BT22` are unused in `PLAN.md`'s list (`lint-plan-refs.mjs --collisions` shows none).

## Honesty

- The incident is n=1: evidence of the defects' shape, not of their cost. The own-fill mechanism is seen once.
- Counts marked "agent" came from read-only subagents' scratch scripts; the planner verified code sites, not counts.
  N2 is a post-hoc single-era replay and decides nothing until BT8 re-runs it as registered.
- "Reverted at the next pass" (N8) is two alerts in one session, read off logged quotes.
- BT6: touch is not fill even with the fill model; the post-09-30 era is about 60 days; cell 1 cannot see an own-fill
  break; Ben's own lots are too few to decide.
- Timings are single runs until re-taken.
- Placeholders left in place and named (`CUT_TRIGGER_DELTA` deleted by BT6-R): `SUPPORT_LOOKBACK_DAYS`, `FRESH_HOURS`,
  `ALERT_PERSIST_MS`, `FLICKER_GP`, `FC_RECENT_N`, `FC_BREAK_LOOKBACK`, `MARGIN_FADE_FRAC`, `THIN_RESERVE_MAX`, the
  rating caps, BT6's 1% MDE bar, BT16's base bounds, BT21's band width. BT6 accrues data for the first four; BT8 for the regime pair;
  nothing here validates the rest.
- Sweep gaps: `read-schedule.mjs`, `js/trends.js`, `js/watch.js`, `js/estimators/**` and the morning, schedule and
  book skills were skimmed, not read. v2 had one review round; the v3 sequence had four (2026-12-02), the last finding only low-impact items.

## Verification

- Wave 0: `node --check`, `run-tests.mjs`, all CI guards; watch, quote and verify-pick replayed on the frozen
  market snapshot with every changed line explained by a chunk; each new branch forced to run (an undeclared ≥10m
  lot, a lot bought mid-FADE-run, a breach with a Gate-2 cause, a latest low equal to the own fill).
- BT6/BT8: selftest on a synthetic market where the right answer is known in both directions, including a case
  where arm (b) never exits; spec reviewed and frozen before real data; the verdict line is the result.
- Wave 1: the same replay plus the browser smoke test; FROZEN-AT lines of EPL2c/EPL2b checked from a worktree after
  the first DEPS edit, to prove the worktree rule holds.
- Each chunk: a separate reviewer briefed to attack the previous round's fixes first, one pass scoped away from the
  edited region, stop at an empty round, five at most.

## Open decisions for Ben

1. **BT16's admit bounds** (placeholders under ruling 9). Proposed: the bottom third of the 45-day base. In EPL2's big-ticket cell (post-hoc,
   descriptive) the bottom third was the least-bad stratum in both eras, still negative under a forced 96h exit.
   BT16 tests the real practice (live band bid, declared thesis) behind its provisional entry.

Settled 2026-12-03: the `reverse-flip-gates` date is a check-in (ruling 10); PX5 is approved ("the experimental
pace has been very useful").
