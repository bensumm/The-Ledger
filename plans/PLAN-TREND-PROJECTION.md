# PLAN-TREND-PROJECTION — which forward trend term should the daily floor/ceiling reads extrapolate?

Status: **OPEN 2026-12-06** (Ben: "Sounds good, scope the work … then pf8"). Chunk prefix `TP`. This is the trend half
of the forecast backtest the folded PLAN-FORECAST called PF8 (`git show 8ab30e2^:plans/PLAN-FORECAST.md`); PF8 is a
used id, so the chunks are TP1–TP2. The diurnal half of PF8 (trough/peak eta calibration) stays unrun and out of scope.

## Decision it changes

How far ahead of today's level the tool projects a falling or rising item's floor and ceiling, and therefore where
the drift-adjusted exit, the next-day band and the forecast's trend extension sit. Anchor: Ghrazi rapier 2026-12-06,
floor lows 17.79m → 17.03m over five days with the drops shrinking (−35k, −428k, −239k, −59k); the 5-day line says
−219k/d and projects 16.81m; a damped trend projects 16.94m; "tomorrow = today" 17.03m. **Deleted if no effect:** if
no candidate beats "tomorrow = today", the forward extrapolation is removed (below), not kept as decoration.

## Context / diagnosis (confirmed in code 2026-12-06)

- `projectTrajectory` (`js/windowread.mjs:393`) fits unweighted OLS over the last `FC_RECENT_N` = 5 completed days and
  projects `latest + slope × PT_PROJECT_N`. Its `run` field is raw-sign, so a slowing fall still reads "falling 4".
- The slope serves two different jobs: **classification** (`dir` rising/flat/falling → regime, floor validator,
  `quotecore.js:206`, `termstructure.mjs:167`, reach margin `windowread.mjs:774`) and **forward extrapolation**
  (`.projected` read by `read-window-range.mjs:407` and `validate-item.mjs:184`; `driftExitFrom` in `js/forecast.mjs`
  multiplies the floor/ceiling slope by the hold horizon, feeding the drift-adjusted exit note and `flip-niches.mjs`'s
  churn caution). This plan touches only the second job.
- Nothing has ever scored the extrapolation. Prior art: the per-hour drift slope was measured a non-signal and deleted
  (DT3, MARKET-ANALYSIS); PF1's header calls its trend term "dumbly extrapolated" pending PF8.

## Rulings (proposed defaults, flagged for veto)

- R-TP-1: **candidates are fixed before the run:** flat (latest), OLS-5 (the incumbent), Theil–Sen over the same 5
  days, and a damped trend (Holt with damping φ) on log price. Nothing else; a curve fit through five points was
  rejected on sight (Rapier's ceiling: a quadratic projects 18.45m, above every one of the last three days).
- R-TP-2: **the damped trend's α, β, φ are fitted on era 1 only** (before 2026-09-30) on a coarse grid fixed in the
  header, then frozen and scored on era 2. Era 1 scores are printed and labelled in-sample.
- R-TP-3: **the outcome is the next completed day's low (floor track) and high (ceiling track)** at horizons 1 and 2
  days, built by `windowStats` over archive 1h rows (the production day shape, local days).
- R-TP-4: **primary loss: mean |log(actual / projected)|**, both tracks pooled, era 2, horizon 1; item-clustered
  bootstrap 95% interval on each candidate minus flat. Descriptive beside it: horizon 2, each track alone, the
  pinball loss at τ = 0.25 and 0.75 (a too-deep projected floor costs a fill; a too-high one costs margin), and the
  strata below.
- R-TP-5: **verdict rule.** The winner is the candidate with the lowest era-2 primary loss among those whose interval
  against flat sits wholly below −0.1 percentage point of log loss (a minimum effect, added at review: thousands of
  items would clear a negligible edge); ties within the interval of the best go to the simpler (flat < OLS < Theil–Sen
  < damped). No candidate clears flat → flat wins.
- R-TP-6: **strata (descriptive, never deciding):** class (churn < 100k, mid, large ≥ `BIG_TICKET_GP`), the incumbent's
  `dir`, and a "slowing" cell fixed now: the last daily step has the slope's sign and under half its size (the
  Rapier shape), with its mirror "speeding up".
- R-TP-7: **classification stays.** `slope`, `dir`, `run` and `break` keep OLS-5 whatever wins; changing them moves
  gates and needs its own test.

## Existing scaffolding

`projectTrajectory` / `floorCeilingTrack` / `windowStats` (`js/windowread.mjs`), `driftExitFrom` (`js/forecast.mjs`),
`archiveSeries` (`pipeline/lib/market/archive-series.mjs`), the frozen-study pattern (`pipeline/lib/signal/frozen.mjs`,
`join-reserve-policy.mjs` as the latest example), item-clustered bootstrap helpers in the existing `join-*` studies.

## Target architecture

TP1 is one frozen `join-*` command; it imports the production day builder and reimplements nothing but the three
challengers. TP2, if a challenger wins, adds a pure `projectForward(series, h)` beside `projectTrajectory` in
`js/windowread.mjs` (one home), returned as a new `forward` field; `.projected` and `driftExitFrom`'s drift read it.

## Staged chunks

- **TP1 the frozen replay.** `pipeline/commands/join-trend-projection.mjs` (`@ask` "which trend projection is right?",
  "run the trend backtest"): archive 2026-06-29 → a fixed end, items with at least 20 completed days, an origin every
  completed day with 5 prior completed days. Freeze commit, then pin commit; the test asserts the pin and never runs
  the real study. Prints the verdict line, the primary table, then the descriptive tables. README entry, registry row.
- **TP1 RAN (d53a3ea, 2026-12-06): FLAT wins.** Era 2, h = 1, 2,552 items, 156,303 origins: FLAT 16.96%, DAMPED
  17.29% (+0.33 [0.29, 0.38]), THEIL 25.39%, OLS 30.88% (+13.9 [13.0, 14.9]). Flat leads in every stratum (big-ticket
  2.43 vs OLS 3.43; SLOWING 11.9 vs 29.7) except SPEEDING, where DAMPED edges it (21.45 vs 22.24, descriptive).
  Output: `coffer-reports/2026-12-06-tp1/`. TP2 takes the flat branch.
- **TP2 SHIPPED (flat branch, 2026-12-06).** `driftExitFrom` applies no slope shift; the drift clause, the
  `ℹ drift-exit` notes, the Trends page line and the projected next-day band are gone. `projectTrajectory`'s
  `.projected` field stays in `js/windowread.mjs` unread (a frozen dependency of the studies). Untested and left:
  `diurnalForecast`'s own intraday trend term (PF8's diurnal half).
- **TP3 the anchor test (prospective).** `join-anchor-projection.mjs`, frozen: tomorrow's low/high = today's ×
  exp(a + b × ln(late price / today)), plus 7-day reversion below the big-ticket line, coefficients fixed from days
  before 2026-12-06, scored on outcome days 2026-12-06 → 2027-01-04 against flat. Powered from 2027-01-05; the
  post-hoc screens that proposed it are in `coffer-reports/2026-12-06-tp1/`. Pass → TP4 surfaces the anchored band.
- **TP2 act on the verdict.** A challenger wins: `projectForward` + `forward` field; `.projected` and `driftExitFrom`
  read it; fixtures pin Rapier's series to the frozen parameters; run the app (shared module); `APP_VERSION` bump if
  its output moves; provisional entry `trend-projection` with the TP1 re-run as its pass test. Flat wins: delete
  `.projected` and the next-day band line in `read-window-range` / `validate-item`, and drop the drift term from
  `driftExitFrom` (the exit sits at today's level); a CHANGELOG tombstone and a BACKLOG "do not rebuild" line.

## Encoding boundary

Encoded: the projection. Judgment: reading a projected level against a known update or event (the forecast's
exogenous-shock caveat, unchanged).

## Bookkeeping

TP1: README entry, `@ask` tag + `build-registry.mjs --write` (CLAUDE.md table: ask Ben for the cap), PLAN.md "Used
ids". TP2: `check-imports`, `check-dead-exports`, the app run, MARKET-ANALYSIS's trajectory paragraph reconciled.

## Honesty

Five days is a tiny fit window for every candidate, which is the point: the question is which one fails least on
this window, not which is right. The archive's era 1 is RuneLite-only data (the 2026-09-30 source change), so era 1
fits the damped parameters on a different price source than the one scored. Strata are descriptive; the slowing
cell is small. A daily-low outcome is a level reached, not a fill.

## Verification

- TP1: FROZEN-AT pinned before the first run; frozenCheck refuses a dirty closure; a fixture series pins each
  candidate's projection (Rapier: OLS 16,810,695; flat 17,029,705) and the bootstrap's item clustering.
- TP2: fixtures for the chosen branch; `last-report` diff on a saved snapshot shows only the projected and drift
  fields moving; full `run-tests.mjs`; the app run.
