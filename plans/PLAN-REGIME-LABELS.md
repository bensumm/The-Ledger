# PLAN-REGIME-LABELS — do the regime labels predict what the tool uses them to decide?

Status: **OPEN 2026-12-06; RL2's falling part SHIPPED 2026-12-06, rising untouched, RL3
pending.** RL1 ran the same day as an open measurement (Ben: "I want an answer now … we should be
calculating the threshold and then deciding if it's good enough"): not frozen, no pass/fail line. Chunk prefix `RL`.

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
  - `falling-exclusion-study.mjs`: inconclusive before 2026-09-30 and underpowered after; deleted in RL2 with its
    provisional entry `falling-skip-log`.
  - BT8 (PLAN-BIG-TICKET, unrun): `falling` on retraced-to-base days against quiet base days, with two strata.
  - BT6: hold against cut is about zero on lots of 10m and over, era 1. `momVerdict` stays out of scope.
  - TP1 and the two post-hoc reads of 2026-12-06 (`coffer-reports/2026-12-06-tp1/`): the slope loses to "same as
    today"; a filled bid after three falling nightly lows earns no less than on an ordinary night for big tickets.
  - **Open:** the label itself, at the grain the gates read, in era 2, scored as a trade.

## Rulings (proposed defaults, flagged for veto)

- R-RL-1: **the label is the production one, recomputed point in time.** `regimeLabel(regimeDrift(aggregate1hTo6h(rows
  before local midnight)))`, the `regimeAt` pattern of `join-entry-placement.mjs:123`. No reimplementation.
- R-RL-2: **retrospective, both eras, not frozen** (Ben, 2026-12-06). The scoring rule was written here before the
  run; the script and its output sit together in `coffer-reports/2026-12-06-regime-labels/`.
- R-RL-3: **the entry outcome is a trade, not a level.** At each origin day D0: bid D0's low, resting through D1;
  filled when D1's low reaches it (an upper bound on fills); sold at the median hourly high of D2, after tax.
  Descriptive beside it: the typical and best high over D2–D4, the fill rate, the net per attempt.
- R-RL-4: **the held-lot outcome is hold against sell now.** For every origin: the after-tax sale at D1's median
  hourly high against the same at D4's. A label that should trigger a sale shows a worse hold.
- R-RL-5: **three contrasts per price class** (churn under 100k, mid, big from 10m): `entry falling − flat`, `entry
  rising − flat`, `hold falling − flat` (and rising). Item-clustered bootstrap, 95%.
- R-RL-6: **no threshold.** The run reports each size with its interval; Ben judges whether it is large enough.
- R-RL-7: **descriptive, never deciding:** the six-way label, `crash-risk` alone, the `oscillating` qualifier, the
  label at the 1h grain and how often it disagrees with 6h, era 1.
- R-RL-8: **no overlap with open registrations.** RL1 prints no retraced-to-base stratum (BT8 keeps it) (`falling-skip-log` was deleted in RL2).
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

- **RL1 RAN (2026-12-06, 2,552 items, 255,204 origins).** Differences against flat, era 2 (era 1 agrees in sign):
  - `falling` entry: no worse in any class. Filled-entry net: big −0.16 points [−0.51, +0.21], mid +0.64 [−0.64,
    +1.89], churn far better. Per attempt: big −0.09 [−0.27, +0.11], mid −0.11 [−0.83, +0.59].
  - `falling` hold (three more days against selling now): never worse. Big +0.21 [−0.24, +0.64], mid +0.80 [+0.45,
    +1.16], churn +2.35 [+1.85, +2.84].
  - `rising`: holding is worse in every class (big −0.71 [−1.17, −0.26], mid −1.36 [−1.72, −0.99], churn −1.45
    [−1.94, −0.96]); a big-ticket entry is worse (−0.56 [−0.92, −0.19]).
  - `crash-risk` is the one label that predicts the next low for big tickets (lower 57% of days against 50%), and a
    filled bid on it still earns about what a flat one does.
  - Reading: the labels are, if anything, contrarian. Nothing supports a falling gate; the rising haircut is supported.
- **RL1b RAN (2026-12-06, Ben's variation; `low-entry-hold.txt` beside RL1's output).** Exit moved to the 70th
  percentile of the exit day's hourly highs, results also net of a per-class market index, bid at the 1/3/7/14/28-day
  low, hold 0 to 14 days. The label result stands (falling no different from flat for big tickets, rising worse
  held one or two days). Era 2 deflation was large (the big-ticket index fell about 18%), so raw big-ticket holds
  peak near three days at the 14- and 28-day lows and lose past a week; era 1's best hold was longer (7 to 10
  days), so the best duration is not stable. Mid and churn levels mostly measure the spread, not the hold.
- **RL2 act on the result. Falling part SHIPPED 2026-12-06** (Ben: "I agree we should stop gating on falling";
  CHANGELOG same date). **Rising: awaiting Ben's call.** The rules it was built to:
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
