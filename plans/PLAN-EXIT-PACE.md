# PLAN-EXIT-PACE — tell Ben when a held ask is off pace, and what a missed ask means overnight

Drafted 2026-12-02. Chunk prefix `PX*` (checked free with `lint-plan-refs.mjs --collisions`).
**Status: ACTIVE** — reviewed with Ben 2026-12-02 (R-PX-7 ruled in). Next: PX1 (EPL2's verdict landed 2026-12-02). Evidence: `pipeline/experiments/EXIT-PACE-FINDINGS.md`
(numbers live there, never here).

## 1. Context / diagnosis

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

## 2. Rulings (proposed defaults, flagged for veto)

- R-PX-1: inform-only. It never reprices; Ben places every offer.
- R-PX-2: not built on `js/reach-surface.mjs` (provisional `reach-surface-asks`, decide-by 2026-12-31).
- R-PX-3: trailing 60-day fit, k = q40; bands fixed in k units; the cut points are placeholders.
- R-PX-4: the step target is `askExitRead().askSide.everyDay` (`js/windowread.mjs:712`, the min daily high
  over the window; `q75` as the softer rung), never below BE; a sub-BE exit stays with the CUT machinery.
- R-PX-5: an item failing coverage prints "insufficient hourly data", never a verdict (orb class).
- R-PX-6: nothing builds until EPL2's verdict has landed in a commit (landed 2026-12-02: null on all three
  registrations, PLAN-ENTRY-PLACEMENT). PX1 is pre-registered and labelled post-hoc relative to EPL2b.
- R-PX-7 (**RULED IN, Ben 2026-12-02: "Let's accept the doctrine"**): a pre-declared
  intraday step-down is still "anchor at the tail and step down later" (`/positions` SKILL), differs from the
  ruled sell-velocity ladder, and applies certain-clear beyond falling/cooling big-ticket. The nearest
  prior attempt, LADDERED-STEPDOWN (`c33dd66`), was dropped. Ruled: both the intraday off-pace line and the
  overnight far carry may recommend a step, declared when the ask is listed. Ben's rationale, the PX1
  hypothesis: a higher clear rate lowers the stranded-miss rate and so raises expected gp.
- R-PX-8: PX3 coexists with FADE until PX1 scores both; the loser is deleted, never left as a third read.

## 3. Existing scaffolding

`archive-series.mjs` (read-only history), `hourly-lmh.mjs` (per-hour profile), `windowread.mjs`
`reachMargin` / `askExitRead` (`everyDay`, `q75`), `forecast.mjs` `whenSellable`, `watch-positions.mjs` line
rendering and FADE, the `exit-pace-study.mjs` prototype. Ancestors: Option D in the folded reach-surface plan
(`git show bdea911:plans/PLAN-REACH-SURFACE.md`, chunk 9, dropped untested) and LADDERED-STEPDOWN
(`c33dd66`, dropped). This plan keys the hazard on the held ask, adds the live-mid band and the carry, and
leaves the surface alone.

## 4. Target architecture

One new module (PX2), `pipeline/lib/market/exit-pace.mjs`: `paceRead(series1h, ask, now)` →
`{ status: reached|on|off|insufficient, base, band, lines: {near, far}, carry }`. It imports DEPS modules
and edits none. Consumers: `watch-positions.mjs` and `quote-items.mjs --positions` render one line each.

## 5. Staged chunks

The scorer runs FIRST: the only gp evidence so far (the noon step-down one-off) reads as clear-rate, not gp.

- **PX1 the scorer.** `join-exit-pace.mjs`, pre-registered and frozen before it runs: replay hold vs
  carry-step vs pace-step on the archive, scored in gp/day with miss carry, against our own closed lots where
  they exist, and FADE's trigger on the same origins. A miss is scored as its carry (later sale or deep
  miss), never as zero. Also tests the bands at asks away from k (they were
  measured with the target at exactly k). A null closes the plan.
- **PX2 pace primitive** (only if PX1 passes). The module plus fixture tests: trailing k fit, hour base rate,
  bands rescaled or restricted per PX1, carry band, insufficient-data path. `p` is defined here (hour base vs
  band rate). Files: the new module, `pipeline/test/exit-pace.test.mjs`.
- **PX3 the position line.** Intraday `ON/OFF PACE` and evening `CARRY near|mid|far`, each with the step
  target per R-PX-4.
  Provisional entry in the same commit. Files: `watch-positions.mjs`, `quote-items.mjs`, `provisional.json`.
- **PX4 clear capacity.** For a lot with qty > 1: volume in 5m buckets whose avgHigh ≥ ask over the horizon
  vs qty, similar-start conditioned. Inform-only.

## 6. Encoding boundary

Encoded: k, bands, base rates, carry verdict, gp lines. Judgment (`/positions`): whether a rising item's
off-pace read is a delay, not a breakdown; the fallback size versus slot value.

## 7. Bookkeeping checklist (per chunk)

README entry at file creation; `check-imports`, `lint-comments`, `check-dead-exports` green; PLAN.md
"Used ids" at registration; no `APP_VERSION` bump (pipeline-only); MONITORING.md and the `/positions`
skill reconciled in PX3.

## 8. Honesty

Reach is a one-unit upper bound on a fill. Band cut points were read off an in-sample pooled run. The
cross-item universe is chosen by today's price (mild survivorship) and excludes thin items. Every PX3 line
ships `(inform)`; PX1 is the only promotion path.

## 9. Verification

- PX1: the verdict line is written before the first run (FROZEN-AT).
- PX2: fixtures pin trailing-only fit (a scored day never enters its own k), band edges, insufficient path.
- PX3: a held lot renders exactly one line; a forced far-carry fixture renders the step target ≥ BE.
- PX4: Vial-like and orb-like fixtures.
