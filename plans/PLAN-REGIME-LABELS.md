# PLAN-REGIME-LABELS — do the regime labels predict what the tool uses them to decide?

Status: **DRAFT 2026-12-06, awaiting Ben's review** (Ben: "write the regime label test plan"). Chunk prefix `RL`.
Nothing is frozen or run until the rulings below are confirmed.

## Decision it changes

Whether `falling` (`crash-risk`, `cooling`) keeps excluding band and churn picks, cancelling a resting bid, capping
the patient sell and printing SELL / CUT on a held lot, and whether `rising` (`healthy-trend`) keeps its grade
haircut. Anchor: Ghrazi rapier 2026-12-06, labelled `Falling · cooling` off the 5-day slope that TP1 found calls the
next day's direction under half the time. **Deleted if no effect:** every gate that reads the label becomes
inform-only (RL2); the label stays as a description. A label that predicts keeps its gate and loses its
"provisional" standing.

## Context / diagnosis (confirmed in code 2026-12-06)

- **One slope, six labels.** `regimeDrift` (`js/quotecore.js:200`) builds completed local days from 6h buckets and
  calls `floorCeilingTrack`; `projectTrajectory` fits OLS over the last five days; a floor or ceiling is rising or
  falling past 0.5% of its level per day. `crash-risk` is a floor break below the prior 13 lows, `cooling` both
  falling, `mild-cooldown` flat floor with a falling ceiling, `healthy-trend` both rising, `compressing-up` a rising
  floor only, else `ranging` (`js/windowread.mjs:514`). `regimeLabel` folds them to falling / rising / flat
  (`js/quotecore.js:223`).
- **Where it decides.** Screen: `surviveMode` drops a falling row for band and churn
  (`pipeline/lib/signal/gatecandidates.mjs:559`, specs in `js/flip-niches.mjs`). Resting bid: a path-less
  `offerVerdict` returns CANCEL-BID (`js/quotecore.js:780`). Price: falling caps `optSell` at the instabuy
  (`js/quotecore.js:437`). Held lot: the FALLING token, SELL / CUT text and the CUT-FALLING push
  (`pipeline/lib/market/item-context.mjs`, `trigger-alerts.mjs`). Grade: `regimeFactor` haircuts rising
  (`js/rating.mjs:49`). Soft-buy cue: `caution` / `favorable` (`js/windowread.mjs:1283`).
- **What is already measured, and what it leaves open.**
  - The WPC label study (`pipeline/experiments/wpc-label-study.mjs`): on era 1, at the 1h grain, the falling label
    moved the 4-day mid-to-mid return by nothing measurable. It produced the `◇ measured cell` line and the
    positions rule "falling is not a veto". It did not score a trade, the 6h gate grain, or era 2.
  - `falling-exclusion-study.mjs`: inconclusive before 2026-09-30 and underpowered after; its provisional entry
    `falling-skip-log` decides by 2027-01-25.
  - BT8 (PLAN-BIG-TICKET, unrun): `falling` on retraced-to-base days against quiet base days, with two strata.
  - BT6: hold against cut is about zero on lots of 10m and over, era 1. `momVerdict` stays out of scope.
  - TP1 and the two post-hoc reads of 2026-12-06 (`coffer-reports/2026-12-06-tp1/`): the slope loses to "same as
    today"; a filled bid after three falling nightly lows earns no less than on an ordinary night for big tickets.
  - **Open:** the label itself, at the grain the gates read, in era 2, scored as a trade.

## Rulings (proposed defaults, flagged for veto)

- R-RL-1: **the label is the production one, recomputed point in time.** `regimeLabel(regimeDrift(aggregate1hTo6h(rows
  before local midnight)))`, the `regimeAt` pattern of `join-entry-placement.mjs:123`. No reimplementation.
- R-RL-2: **retrospective on era 2** (origins from 2026-09-30 to an archive end fixed in the header). The label's
  era-2 trade outcome has not been read; the prior looks above are listed in the header. Alternative for veto: a
  prospective month like TP3, cleaner and a month slower.
- R-RL-3: **the entry outcome is a trade, not a level.** At each origin day D0: bid D0's low, resting through D1;
  filled when D1's low reaches it (an upper bound on fills); sold at the median hourly high of D2, after tax.
  Descriptive beside it: the typical and best high over D2–D4, the fill rate, the net per attempt.
- R-RL-4: **the held-lot outcome is hold against sell now.** For every origin: the after-tax sale at D1's median
  hourly high against the same at D4's. A label that should trigger a sale shows a worse hold.
- R-RL-5: **three contrasts, each with its own verdict line per price class** (churn under 100k, mid, big from 10m;
  thresholds pinned in the file): `entry falling − flat`, `entry rising − flat`, `hold falling − flat`.
  Item-clustered bootstrap, 95%.
- R-RL-6: **verdict rule, per line.** SUPPORTED when the interval lies wholly on the label's side beyond a minimum
  effect of 0.25 percentage point of net (falling worse; rising worse, since rising is haircut); REVERSED when wholly
  beyond it on the other side; otherwise NULL. A class line decides that class; the pooled line decides nothing a
  class line contradicts. Fewer than 15 items in a cell: NULL.
- R-RL-7: **descriptive, never deciding:** the six-way label, `crash-risk` alone, the `oscillating` qualifier, the
  label at the 1h grain and how often it disagrees with 6h, era 1.
- R-RL-8: **no overlap with open registrations.** RL1 prints no retraced-to-base stratum (BT8 keeps it) and leaves
  `falling-skip-log` to its own pass test. Open question for Ben: let RL1 settle that entry instead.
- R-RL-9: **the cyclical question waits** (Ben, 2026-12-06: "only after we do the initial regime label test"). RL3
  is registered as a question, not designed.

## Existing scaffolding

`regimeDrift`, `regimeLabel`, `REGIME_FALLING` (`js/quotecore.js`); `aggregate1hTo6h`, `archiveSeries`
(`pipeline/lib/market/archive-series.mjs`); `pairedClusterCI` (`pipeline/lib/signal/cluster-ci.mjs`); `frozenCheck` /
`refuseRun` (`pipeline/lib/signal/frozen.mjs`); `join-anchor-projection.mjs` as the shape to copy (per-class verdict
lines, coverage line, pinned thresholds).

## Target architecture

RL1 is one frozen `pipeline/commands/join-regime-outcomes.mjs` that imports the production label and scores it; it
adds no production code. RL2 edits the gates in their own homes; no new module.

## Staged chunks

- **RL1 the frozen replay.** `join-regime-outcomes.mjs` + `pipeline/test/join-regime-outcomes.test.mjs` (fixtures for
  the label call, the fill and sale arithmetic, each verdict branch, DEPS equal to the import closure). Freeze
  commit, pin commit, then one run. Prints the nine verdict lines, then the descriptive tables. README entries, an
  `@ask` tag only with Ben's leave for the CLAUDE.md cap.
- **RL2 act on the verdict, line by line.**
  - `entry falling` NULL or REVERSED in a class: band and churn stop dropping falling rows in that class (the row
    shows, labelled), CANCEL-BID on the label alone goes, the `optSell` cap goes. SUPPORTED: unchanged.
  - `hold falling` NULL or REVERSED: the SELL / CUT wording and the CUT-FALLING push stop reading the label; the
    2h-break and tripwire machinery is untouched. SUPPORTED: unchanged.
  - `entry rising` NULL or REVERSED: `regimeFactor`'s rising haircut goes. SUPPORTED: unchanged.
  - The gates live in files several pending frozen studies depend on (`js/quotecore.js`, `js/flip-niches.mjs`,
    `gatecandidates.mjs`). RL2 lands after EPL2e and EPL2b have scored, or their official runs go from a worktree at
    their frozen commit. Golden replay on a saved snapshot before and after, every changed row explained; the app
    run; `APP_VERSION` bump; provisional entry for anything left inform-only.
- **RL3 cyclical patterns (after RL1, design then).** Does an item classed as cyclical (`fc.oscillating`,
  `oscillationVsKnife`, `classifyTrajectory`'s oscillating / based, the diurnal `windowReliability`) have a more
  predictable next low and high than one that is not, and does a range-based projection beat "same as today" on
  those items only. Its own plan section and rulings once RL1 has reported.

## Encoding boundary

Encoded: the gates, as the verdict leaves them. Judgment: reading a label against a known update or event, and the
positions skill's use of the `⇅ floor/ceiling` line. Skill lines that tell the agent to act on a falling or rising
label (`positions`, `scan`, `overnight`) are re-triaged in RL2 against the verdict.

## Bookkeeping

RL1: README entry at file creation, `build-registry.mjs --write`, `check-imports`, `check-dead-exports`,
`lint-comments`; PLAN.md "Used ids" gains RL1–RL3 (needs a cap allowance). RL2: MARKET-ANALYSIS regime section,
`docs/SKILL-TRIAGE.md`, CHANGELOG, BACKLOG line for each NULL.

## Honesty

A touched bid is not a fill and a median hourly high is not a sale: both sides of every contrast carry the same
bias, so the differences are the result and the levels are not. The label is scored on days, while CANCEL-BID and
the alerts act within the day. Era 2 is about ten weeks. The 0.25-point minimum effect is a placeholder chosen
against the 2% tax, not a measured cost. Prior looks at neighbouring questions exist and are listed; none read
this outcome by this label.

## Verification

- RL1: FROZEN-AT pinned before the run; `frozenCheck` refuses a dirty closure; the fixture label matches
  `regimeAt` on the same rows; a synthetic archive drives each verdict branch.
- RL2: per-gate fixtures; `last-report` diff on a saved snapshot shows only the rows the verdict names; full
  `run-tests.mjs`; the app run.
