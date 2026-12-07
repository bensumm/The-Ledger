# PLAN-SURFACE-CONTEXT — every pick and every held row is verified and carries one context block

Status: **OPEN 2026-12-07, approved by Ben the same day; SVX1–SVX10 SHIPPED 2026-12-07, SVX11 pending.** Chunk prefix
`SVX`. Reviewed twice (nine and six findings, folded in). Ben, 2026-12-07: "a plan for
surface consolidation on scan and positions that would automatically verify and warn suggested picks without
depending on prose."

## Decision it changes

A row the scan prints as a pick, and every held or resting row of the positions read, carries a verify result and
one context block computed in code. Today both depend on an agent following skill steps. Anchors: Sanfew serum
2026-12-06 (pitched as a PASS with the live price above the hour's usual, on a two-day run-up; the every-day exit
was break-even) and Black chinchompa 2026-12-07 (a held lot whose ask stopped being reached once the price ran
under its usual level). **Scope (Ben, 2026-12-07): every surface that suggests a buy goes through verify**, the ad-hoc pair and the
positions add or rebid included (SVX9, SVX10). What stays judgment is only what to do with the result.
**Deleted if no effect:** each line of the block is inform-only with a `provisional.json` entry; a line that fails
its pass test is deleted from the block. The structural part (scan verifies its own rows) has no measurement to
fail: it replaces prose with code and stays.

## Context / diagnosis (confirmed in code 2026-12-07)

- **Scan does not verify.** `screen-flip-niches.mjs` renders and logs rows (`renderMode`, `logSuggestions('screen', …)`,
  `writeLastReport('screen', …)` with `laneRows` / `digestRows`) and never imports `verify-pick.mjs`. The check is
  the scan skill's Procedure steps 2 and 4 and §2 B ("Only a PASS at the quoted pair is pitched"), all prose.
- **`--scan` is a second process over a dump.** `runScan` reads `pipeline/.cache/last-report/screen.json`, picks
  rows with `scanCandidates` (digest rows, every churn row, band rows by net × units), and for each calls
  `checkPick`: live print (one bulk `/latest`), `fetchTs` 1h and 5m, and `runTrio`, which spawns
  `read-window-range.mjs` as a child process per pick, four at a time (`SCAN_CONCURRENCY`).
- **An ad-hoc pick gets no check** unless the agent types the `verify-pick` command (positions skill §4 "Verify
  before you name a price").
- **Pace is a warning, so a pick reads PASS with pace off.** `sellEarlyTrigger` and `bidPullingAway` sit in
  `WARN_RULES`; `judge` returns `PASS` and `formatLine` prints `✅ PASS … warn: …`. Both fire only through
  `reachMarginTrigger` (`js/windowread.mjs`): cushion fading or negative AND pace lagging. A bid running above
  the hour's usual price with a healthy cushion fires nothing.
- **Validators share inputs.** Reach counts, the fold and the peak level all read the same trailing days, so
  agreement between them is not independent confirmation.
- **Trailing reach counts overstate forward reach**, worst after a fall (`fix1-leave-two-out.txt`).
- **The price card is used nowhere on these surfaces.** `priceCard` / `zoneOf` / `liveBand`
  (`pipeline/commands/join-zone-fills.mjs`) are read by `read-conversion.mjs` and the frozen `join-reserve-policy.mjs`, by no pick or position row. It passed a held-out check
  (`card-heldout.txt`): side × zone ranks completion, price class adds nothing, the level drifts by era.
- **Volume pace is unused**; price pace prints on held rows (`formatReachMargin`, `pipeline/lib/render/emit.mjs`)
  and is logged silently by `paceledger.mjs`, but never on a scan row.
- **The weekly cycle is unprinted** (weekend high, Tuesday to Thursday low for big tickets, `market-weekday.txt`).

## Evidence (open measurements, 2026-12-07, not frozen; files under `C:\dev\coffer-reports\`)

Each is a retrospective market replay; see Honesty. Numbers are the minimum the rulings need.

- `2026-12-07-b5/pace-gap-outcomes.txt`: the variable is the live instabuy against the median instabuy for that
  hour over the prior week, at the moment of a screen pick. More than about 4% above usual, the pitched ask was
  reached about 12 points less often than on an on-pace pick (both eras, big tickets, under 100k; 100k to 10m is
  too thin to say). **The same cell earned more at a typical next-day sale**, so it marks a pick whose stated ask
  is less reliable, not a losing pick. A gap of up to 4% under usual made no difference. Entry picks only: it
  holds no evidence about a held lot's ask.
- `2026-12-07-own-pace/own-pace.txt`, `own-pace-held.txt` (Ben's own closed positions, pace read from prints
  before the moment only): **the buy-side flag marked none of the fifteen worst positions and every position it
  marked was a winner**, with a higher return than the rest (era 1; era 2 holds one such position). **On the held
  side it separates, descriptively:** lots still held two hours after the buy with the price more than 1% under
  the hour's usual returned less on capital than on-pace lots; at six hours the order is monotonic and the group
  more than 3% under lost money, in era 1 (era 2 has two such lots, both winners). "Still held" uses the position's
  mean hold. Partly mechanical (the price had already fallen), not item-clustered, and no test shows that acting on
  the mark beats holding.
- `2026-12-07-b5/fix1-leave-two-out.txt`: a level the trailing count calls every-day was reached about two days in
  three on a quiet day and about half the time after a fall; a half-the-days level fell to about one in seven
  after a fall; after a run-up trailing levels were reached more often than counted.
- `2026-12-07-price-card/card-heldout.txt`: the card separates completed from uncompleted offers held out by item;
  class adds nothing over side × zone; an era-1 card over-predicts era 2; since 2026-12-05 the sample is too small
  to tell.
- `2026-12-07-spike/runup-giveback.txt`, `spike-criteria.txt`: net of the class index, a two-day run-up starts
  predicting a give-back at about 3% for big tickets and about 8% for mid; the give-back is roughly a tenth to a
  sixth of the move; sharper for mid on a new 5-day high.
- `2026-12-07-weekday/market-weekday.txt`, `own-weekday.txt`, `own-carry.txt`: big tickets sit above the week's
  level at the weekend and below it Tuesday to Thursday in era 2, weaker in era 1; own closed lots per buy day
  are too few to rank days.
- `2026-12-07-b5/fix2-killrate.txt`, `2026-12-06-regime-labels/exit-ladder.txt`, `bid-and-exit-tests.txt`,
  `label-pace-curve.txt`: the rejected ideas below.

## Rulings

Decided:
- R-SVX-1 (Ben, 2026-12-07): a pick with pace off stops reading as a clean PASS; the row stays visible.
  **Proposed for reversal on the buy side**, see R-SVX-4: the own-record check came after this ruling.
- R-SVX-12 (Ben, 2026-12-07): the green check means "checks passed"; no alert glyph ever sits beside the word
  PASS. Every surface that suggests a buy is verified.
- R-SVX-2 (Ben, 2026-12-07): pace is used by default wherever it applies.
- R-SVX-3: `momVerdict` is out of scope (PLAN.md standing decision). The block describes; it changes no verdict.

Proposed defaults, flagged for veto:
- R-SVX-4 **statuses are `✅` (checks passed), `❌ FAIL` and `? UNKNOWN`; no pace status.** The buy-side pace
  gap prints as a block line worded as what it measured ("ask reached less often on picks like this"), and does
  not change the mark: on Ben's own record it marks winners. `RULES`, `WARN_RULES`, the logged `status` and
  `warned` are untouched, so the frozen `join-verify-outcomes.mjs` reads what it always read.
- R-SVX-5 **the held side carries the pace mark.** A held row more than 1% under the hour's usual, two to twelve
  hours after the buy (the record was read at two and six), prints `⚠ pace` and that such lots returned less. No
  stronger mark: the six-hour loss rests on one lot. Descriptive wording, no instruction; it changes no verdict (R-SVX-3). Thresholds were read
  off the own-record tables after seeing them. **Two pace reads exist and both stay:** the context line is the
  printed one; the reach-margin pace in `js/windowread.mjs` (frozen dependency) keeps driving `reachMarginTrigger`,
  the FADE alert and the pace ledger, so a FADE can name a lagging pace on a row whose context line is on pace.
- R-SVX-6 **the weekday line is inform-only**, including any "carried over the weekend" wording. No rule blocks a
  Sunday buy.
- R-SVX-7 **every-day exit at or under break-even prints inside part 3 for a pick under 10m**, nothing from 10m
  up. A block line, never a rule (`foldUnderBreakEven` is not edited), not a fail or a rank input.
- R-SVX-8 **forward reach rates print beside the trailing count, never instead of it**, with the state named.
- R-SVX-9 **the card line prints the zone and the rate with its offer count and the dates it covers.** Units are
  filtered to era 2 before `priceCard` is called; `join-zone-fills.mjs` is a frozen dependency and is not
  edited, so its own class-to-pooled fallback is the fallback. The line says the rate predates 2026-12-05 until
  enough later offers exist; a thin cell prints the zone alone.
- R-SVX-10 **the scan prints no pick without a verify result.** `checkPick` turns a failed fetch into UNKNOWN, so
  UNKNOWN and a thrown check both move the row to a counted "unverified" line. `laneRows`, and so `screen.json`
  and `read-rows.mjs`, carry the mark.
- R-SVX-11 **superseded by SVX5**: parts 3 and 4 were to stay silent under 100k for want of a measurement. The
  class was then measured and both parts print there.

## Measured and rejected: do not build

- A context-keyed exit card (best rung per regime × range position): the best rung does not repeat across item
  halves or eras (`exit-ladder.txt`).
- The break-even reject as a hard fail: it rejects most big-ticket picks with no outcome gap (`fix2-killrate.txt`).
- Leaving the last two days out of the reach count after a run-up: worse in every cell (`fix1-leave-two-out.txt`).
- Bidding the 7-day low on flagged falling days: no gain for big tickets, far fewer fills for mid
  (`bid-and-exit-tests.txt`).
- A curved-fit slope as a falling signal: contrarian, no protection (`label-pace-curve.txt`).

Each becomes one line, without numbers, in `docs/BACKLOG.md` "Measured: do not rebuild" in SVX1 (needs a ceiling allowance: ask).

## Existing scaffolding

`judge`, `RULES`, `WARN_RULES`, `fieldsFrom`, `checkPick`, `scanCandidates`, `mapLimit`, `scanReport`,
`verifyEntry` (`verify-pick.mjs`); `reachMargin`, `hourProfile`, `windowStats`, `floorCeilingTrack`
(`js/windowread.mjs`); `formatReachMargin`, `heldNoteBlock` (`pipeline/lib/render/emit.mjs`); `buildUnits`,
`assignZones`, `priceCard`, `zoneOf`, `liveBand`, `MIN_N`, `MIN_ITEMS`, `ERA2_TS`, `BEHAVIOUR_TS`
(`join-zone-fills.mjs`); `rungLevels` (`validate-item.mjs`); `rollingBlocks`, `BLOCKS` (`pipeline/lib/market/levelvol.mjs`);
`runChores` (`pipeline/lib/config/chores.mjs`); the pace ledger (`pipeline/lib/timing/paceledger.mjs`), which
keeps logging unchanged.

## Target architecture

- **`pipeline/lib/signal/context-block.mjs`** (new, the ONE home): `contextBlock({ side, price, be, series1h,
  daily, live, card, classIndex, now })` returns data, `formatContextBlock(block)` returns lines.
  Pure, no fetch; a part with a missing input is
  absent, never guessed. Parts: (1) pace gap; (2) card zone and rate; (3) trailing reach count beside the forward
  rate for the state (quiet / after run-up / after fall), with R-SVX-7's line; (4) run-up past the class line and
  the give-back taken off the edge; (5) weekday position. Parts 3 and 4 can point opposite ways after a run-up
  (reached more often, yet gives back): the block prints both and says so.
- **`pipeline/lib/market/pricecard-cache.mjs`** (new): writes `pipeline/.cache/price-card.json` (gitignored) from
  a chore in `chores.mjs`. `runChores` is called by `runLocalSync` (`pipeline/lib/reconstruct/sync-invoke.mjs`),
  detached, and skips linked worktrees; a bare `sync-fills.mjs` does not run it.
- **`pipeline/lib/market/classindex.mjs`** (new, SVX5): the per-class daily index the run-up measurement built
  outside the repo, ported with a test.
- **`verify-pick.mjs`** keeps its rules and exports `verifyRows(rows, ctx)` for the scan.

## Staged chunks

Each chunk ships a consumer with its lib, so no export lands unimported.

- **SVX1 SHIPPED 2026-12-07. Block parts 1 and 3 on positions rows.** The state reads the raw two-day change until
  SVX5. Files: `context-block.mjs` and test, `quote-items.mjs`
  (`--positions` held and offer rows), `watch-positions.mjs`, `emit.mjs`, README, BACKLOG lines. The block
  replaces the separate pace text. Tests: a fixture per part and state, the two anchors as named fixtures; golden
  `last-report` diff shows only the block lines and the removed pace text. Real run: `quote-items.mjs
  --positions` and one `watch-positions.mjs` pass on the live book.
- **SVX2 SHIPPED 2026-12-07. Card cache and part 2.** As built: cells pool price classes (`stats` on the era-2
  units, not `priceCard`), offers since 2026-12-05 are a second group, `build-price-card.mjs` writes the cache and
  owns `zoneAt`, and a row with the owner's listed ask reads that ask, not the tool's list price. Files: `pricecard-cache.mjs`, `chores.mjs`, `.gitignore`, the SVX1 surfaces.
  Tests: cache cells equal `stats` on the same filtered units; a missing or stale cache prints "card
  unavailable", never a rate. Real run: a positions read from the main checkout, then the cache file's age.
- **SVX3 SHIPPED 2026-12-07 (with SVX4). The scan verifies its printed rows in-process.** As built: the digest rows
  (the rows the quiet default prints) are checked by `verifyRows`; lane-table rows outside the digest still need
  `--scan`. One child process per digest row per digest scan; the added wall time prints under the block. The timed
  loop scans without `--digest`, so it adds none. Files: `screen-flip-niches.mjs`, `verify-pick.mjs`.
  Verification moves ahead of rendering (`laneRows` are built after it today), covers the rows the scan prints,
  not every row `scanCandidates` takes, and prints the status on each. Cost: per row one 1h and one 5m fetch and
  one `read-window-range.mjs` child process, four at a time; print the added wall time. Verify rows are then
  logged on every scan, and the loop scans on a timer: measure the added child processes and rows per tick. Tests:
  a fixture scan prints a status per row. Real run: a digest scan. `--scan` stays, with its `@ask`: it is the only
  check of the rows the scan did not print, and "nothing clears" still needs it.
- **SVX4 SHIPPED 2026-12-07.** Fail-closed, R-SVX-10: an UNKNOWN row, an unchecked row and a check that threw all
  leave the digest table and the size line, and are counted. The dump rows carry `verify` and `verifyNote`. Test: a fixture with a failed fetch prints zero picks and the count. Real run: a
  scan with the fetch forced to fail.
- **SVX5 SHIPPED 2026-12-07. Run-up, part 4.** As built: the index is a cache (`class-index.json`) written by
  `build-price-card.mjs` on the first sync of a local day, not a `daily` argument; the under-100k re-run
  (`2026-12-07-svx5/reach-churn.txt`) agreed across both eras, so that class has forward rates and an 8% run-up
  line. The give-back share is an era-2 figure; big's 3% line has no era-1 support. The block prints on the two
  positions reads only; scan rows get it in SVX7. Run for real on a positions read (one big-ticket bid past its
  line); the held-side run-up line and the raw fallback have run in tests only.
- **SVX6 SHIPPED 2026-12-07. Weekday, part 5.** As built: from 10m only, Wednesday (under the week) and Saturday (above), with the count of era-2 dates.
  Clustered by date nothing else is clear of zero; the raw table's gaps were mostly one release week. No
  "carried over the weekend" wording was built: own closed lots per buy day are too few.
- **SVX7 SHIPPED 2026-12-07** (as built: `⚠ NOT NOW` is gone here, not in SVX11; the `ctx` schema is `ctxRow` in
  `verify-pick.mjs`, and `suggestlog.mjs` is not edited). **The marks and the block on `verify-pick.mjs`.** `formatLine` prints `✅` with no word, `❌ FAIL`, `?
  UNKNOWN`; the block prints under each verify line and each scan row; block parts are logged as `ctx`
  (`pipeline/lib/render/suggestlog.mjs` schema note). Tests: logged `status` stays in PASS / FAIL / UNKNOWN; the
  held-side `⚠ pace` fixture. Real run: a scan, one typed pair, one positions read.
- **SVX8 SHIPPED 2026-12-07 (/scan 4.19). Skill prose deletion.** `.claude/skills/scan/SKILL.md`: Procedure step 2 and the `market pulling away`
  bullet. Kept: "Nothing clears today only after `--scan`" (Ben, 2026-09-21), step 4 and "Only a PASS at the
  quoted pair is pitched" for a re-priced pair; positions §4's buy bullet. `docs/SKILL-TRIAGE.md` row "MANDATORY
  verify before quoting" re-triaged. Skill `version:` bumps.
- **SVX9 SHIPPED 2026-12-07, not as written.** No library move: commands may import commands, so `verifyRows` and
  `verifyBlock` stay exported from `verify-pick.mjs` and nothing under `pipeline/lib` needs them. `read-watchlist.mjs`
  does not inherit from `quote-items.mjs`; it verifies its own rows, unlogged. `read-schedule.mjs` verifies an item's
  dip level against its peak level in `main`, unlogged. The inventory is `pipeline/test/verify-coverage.test.mjs`.
  Original text: **verify as a library; ad-hoc buys.** `checkPick` and `runTrio` move to
  `pipeline/lib/signal/verify.mjs` behind one `verifyPairs(pairs, ctx)`; `verify-pick.mjs` becomes its CLI and
  `validate-item.mjs` (it imports `runTrio`) follows. The lib imports nothing from `pipeline/commands`: `readLog`
  moves with it or is passed in. The trio stays a child process. `quote-items.mjs` verifies the pair it prints for
  each quoted item (`Est. buy` / `Est. sell`) and `read-watchlist.mjs` inherits it; `read-schedule.mjs` verifies
  in its CLI wrapper only, because `run-loop.mjs` imports `buildAgenda`. `read-conversion.mjs` is out: its legs
  exit through the set, not a pair. No mark is rendered through `pipeline/lib/render/cli.mjs` (a frozen
  dependency of eight studies). First step: a grep inventory of every print site that names a buy price, recorded
  as a test that fails when a new one appears without a verify call. Real run: each command once.
- **SVX10 SHIPPED 2026-12-07.** As built: the soft-buy floor against the lot's list price
  (`quote-items.mjs --positions`) and each resting bid against its if-filled list price (`watch-positions.mjs`),
  both unlogged. The `Rebid advisory` block has no print site left in the pipeline, so nothing was added for it.
  The skill bullets are narrowed, not deleted: a pair the read did not print still needs its own check.
  Original text: **positions buy suggestions.** The soft-buy floor (`formatSoftBuy` prints a bid only: the pair's ask is
  the row's `list @`), the `Rebid advisory` block (name its function at dispatch) and each resting bid row of
  `quote-items.mjs --positions` and `watch-positions.mjs` carry a verify mark. Positions §4's buy bullet and scan step 4 are then deleted from the skills. Real run: a positions
  read with a resting bid and a rebid advisory on the book.
- **SVX11 close-out: bookkeeping and cleanup.** Rename verify-pick's `⚠ NOT NOW` wording if SVX7 left it beside
  the new marks; the measurement scripts that became provisional pass tests move to
  `pipeline/experiments/`, the rest stay outside the repo. Reconcile README, `docs/FLOW.md`,
  `docs/MARKET-ANALYSIS.md`, `docs/SKILL-TRIAGE.md`, CLAUDE.md's ask table, CHANGELOG, BACKLOG's do-not-rebuild
  lines, the session memory notes on verifying picks. `/cleanup` pass; a review scoped away from the last chunk;
  then this plan folds (`lint-plan-refs.mjs --refs` first) and SHIPPED.md gains the shas.

## What happens to the existing flows

- **`/scan`**: same command and table. Each printed pick gains a mark and the block; a row with no verify result
  moves to a counted line; the skill loses its sweep and re-verify steps. A scan takes longer by the printed time.
- **`/positions`**: same two calls and the same plan lines and verdicts. Each held and resting row gains the
  block; a buy the read suggests gains a mark; the separate pace text and the "verify before you name a price"
  buy step go. Sell-side `read-window-range` checks on a reprice stay as they are.
- **`verify-pick.mjs "<item>@<bid>:<ask>"`** stays for a pair no surface printed, with the same marks.
- **`/overnight`, `/morning`, the loop**: they call the same commands and inherit the change; no step of theirs
  is edited beyond deleted verify prose.

## Constraints

- **Frozen studies are not edited.** `join-verify-outcomes.mjs` (SCP2, FROZEN-AT `2c8f032`) lists
  `pipeline/lib/render/suggestlog.mjs` in `DEPS`: SVX7 touches it and SVX9 moves `logVerdicts`' caller, so SCP2 runs from a worktree at its frozen
  commit, as it already must since RL2. `join-reserve-policy.mjs` (FROZEN `05189c5`) lists `join-zone-fills.mjs`
  and `levelvol.mjs`: no chunk edits either. No chunk edits a file under `js/`.
- **SCP2 population changes at SVX3**: verify rows are then written on every scan, not only when an agent ran
  the sweep. The frozen script cannot split them. SVX3 landed 2026-12-07 (local afternoon); rows the scan wrote carry
  `params.inScan` in `suggestions.jsonl`. From SVX9 a quoted item's pair is logged too, as `params.from: quote`.
- EPL2e, EPL2b, EPL2c and TP3 read no file this plan edits beyond the DEPS above; re-check each `DEPS` list at
  dispatch.
- No `APP_VERSION` bump (nothing under `js/`, `index.html`, `styles.css`). Doc ceilings: ask before any raise.
- EPL2e stays blind: no chunk prints a trail-bid outcome.

## Encoding boundary

Encoded: that a scan pick was verified; the display status; the block parts; the cache refresh. Judgment: what to
do with a failed or pace-marked row, reading the block against a known update or event, whether to carry a lot overnight,
and typing a pair no surface printed.

## Bookkeeping

Per chunk: README entry at file creation; `.gitignore` for the cache; `build-registry.mjs --write` if an `@ask`
changes; `check-imports`, `check-dead-exports`, `lint-comments`; `pipeline/MONITORING.md` and
`docs/MARKET-ANALYSIS.md` (verify statuses, the block's lines) reconciled in SVX1, SVX3 and SVX7; CHANGELOG.
`provisional.json`: `context-pace-gap` and `context-forward-reach` (SVX1, in place), `price-card` gains the
cache at SVX2, `context-runup` and `context-weekday` at their chunks; each decide-by 2027-03-31. A pass test is a
re-run of its evidence script on positions or days since landing (the scripts recompute from the archive and the
book, so nothing new is logged), with a stated minimum sample; the scripts move to `pipeline/experiments/` in
SVX11. PLAN.md "Used ids" gains SVX1–SVX11 (PLAN.md is at its ceiling: needs an allowance).

## Honesty

The market evidence is retrospective replay in which a touched price counts as a fill, so levels are upper
bounds and only differences mean anything; the own-pace tables are realised P/L on few positions. Era 2 is about ten weeks. Ben's patience changed on 2026-12-05, and
the card's rates before then describe a different behaviour. The threshold in R-SVX-5 and the class lines were
chosen after seeing the data and have no held-out check; the provisional entries are that check. Own-lot weekday
samples are too small to rank days. The verify rows the block is scored on forward exist only since early
December.

## Verification

- SVX1: fixtures drive each part's every branch; golden diff explained row by row; both commands on the live book.
- SVX2: cache equals `priceCard` on the same units; missing cache prints no rate.
- SVX3–4: every printed pick carries a status; a forced fetch failure yields zero picks and a count.
- SVX5–6: fixture days on each side of each line; the real runs above.
- SVX7: logged rows keep `status` in PASS / FAIL / UNKNOWN; the chinchompa fixture shows `⚠ pace` on the held row.
- SVX9–10: the inventory test passes; each named command run once on live data.
- SVX11: every guard green; grep finds no verify step left in a skill.
- SVX8: `lint-skills.mjs`, `lint-docs.mjs`.
