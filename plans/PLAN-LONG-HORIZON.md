# PLAN-LONG-HORIZON — big-ticket flip strategies past the day, validated across boom and bust

Status: **draft v1 (2026-12-12), for owner review.** Nothing is built. Chunk prefix `LHZ`.

**Decision it changes:** where Ben's ~1.2b of big-ticket capital goes: which items, at what bid and ask, held how
long, and when to stand aside. Today that is answered by one-off scripts in a session's tmp directory.
**If the answer is "no strategy survives":** each strategy's null goes to `docs/BACKLOG.md` as one measured line,
its registration stays in git history, and big-ticket flips stay discretionary. The engine (LHZ1) stays only if a
second strategy uses it; otherwise it is deleted with the last null.

## Context / diagnosis

Ben, 2026-12-12: "if a strategy is going to work it will probably work on pre and post fractured archive (boom and
bust economy) since we have the 5m grain." And: "After each backtest we have to slice and dice the data to try to
understand what is causing it to behave good and bad … where are the losses and where are the wins." And: "these
belong under a single plan and need to be validated and hardened."

Anchor: **the 12-12 ten-week sweep** (session tmp scripts, not in the repo; summary in auto-memory). Five day-scale
rules, one unit, 16 items, 10-05 → 12-11. Every rule lost over all ten weeks: the Fractured Archive update window
(10-12 → 10-26) wiped out the gains. Outside it, bid = trailing-24h low and ask = trailing-24h p75 high won (median
week +0.97%, 66% of weeks positive). The 50–170m tier carried it; 300m+ sets and 1b weapons did not. No weekly cycle
passed an out-of-sample test on any item. A pre-registered "lows not falling" filter failed narrowly.

What that sweep could not say, and this plan must: whether anything holds in BOTH eras; why winners win (entry
context, item, week, hold time); what a stuck unit costs if held instead of marked out; whether the edge is a few
trades or a broad base.

**Measured negatives this plan must not re-run under a new name** (`docs/BACKLOG.md`):
- The big-ticket patient pair (bid p50 of the 14 prior daily lows, ask p50 of the highs, 1h archive, items ≥1m)
  lost in both eras: EPL2, 2026-12-02. The no-bail amplitude lane was deleted on the same evidence.
- Crash entry on one-item dumps: no rule beats no buy (`join-crash-entry.mjs`).
- Entry depth follows amplitude, not trend direction.
Each LHZ strategy states how it differs from these (grain, entry anchor, universe, exit), or it does not run.

## Rulings (Ben, 2026-12-12)

1. **One plan** for every long-horizon strategy, each validated and hardened by the same battery.
2. **Validation is the boom/bust split.** A strategy must hold both before and after the Fractured Archive update
   (2026-10-20). Working in one era only is a finding about that era, not a strategy.
3. **Touch is a fill, volume-aware for big tickets.** A level fills when a 5m bucket's average reaches it (met or
   crossed) with at least one unit of volume on that side. The units filled are capped at that bucket's volume.
4. **No decide-by date.** Research chunks carry no `provisional.json` entry. If a validated strategy is later wired
   into a live surface (scan, verify, watch), that change is a separate commit, and process rule 13b applies to it.
5. **Too-volatile items are excluded by a rule, not a list.** Scythe of Vitur, Twisted bow, Masori, Necklace of
   rupture, Inquisitor's armour set and Inquisitor's mace are the calibration guide: "use the listed items as a guide
   for items that are too volatile, it's too hard to define a list." LHZ0 picks the measure and threshold that
   separate them, and prints every other item the rule catches.
6. **Slice and dice after every backtest:** where the wins and losses come from, with shared tests for every
   strategy and unique tests where a strategy needs them.
7. **Narrow the scope to a sweet spot of price and volume** (second message, same day): "for big ticket we should
   also narrow our scope — what's the gp cutoff and how many items are participating? I think the best items will
   be in a sweet spot of volume and price." LHZ0 measures the spot; the strategies run inside it.
8. **Guard against outlier traps:** "there's a few traps where the random items may hit outliers." Structural
   outliers are excluded by rule (below); every result is also shown trimmed and per item, so one item cannot carry
   or sink a verdict.
9. **Every backtest explains why it passed or failed:** "for each backtest we need to understand why it is passing
   or failing." The diagnosis section below is mandatory output, not an optional read.
10. **All new raid items are excluded.** Exclusion (a) below does it: an item without 5m history before the boom era
    cannot be tested in both eras.
11. **One test at a time, iterating on the process:** "test one at a time and we'll iterate on the process." Each
    chunk first runs as a prototype whose output Ben reviews; the process changes it prompts go into this plan; only
    then is the chunk encoded in the repo with its fixtures.

### Proposed defaults, flagged for veto

- **Candidate pool:** every item with a mean 5m avgLow ≥ 10m since 2026-06-27 and ≥ 25 units a day on its thinner
  side, minus the volatility rule (ruling 5) and the structural exclusions below. Picked by rule, never by name.
- **Structural exclusions (outlier traps, by rule):** (a) items without 5m history before the boom era starts, so
  every item trades in both eras (removes launch collapses such as the Fractured Archive releases); (b) Old school
  bond (tax-free plus a retrade fee the engine does not model; `conversion.mjs` refuses bond legs for the same
  reason); (c) any item whose single worst or best item-week exceeds ±50% is printed by name for review, never
  silently kept or dropped.
- **Sweet spot:** LHZ0 reports the candidate pool as a price-band × volume-band grid (counts per cell, and the LHZ2
  baseline's mean weekly result per cell in each era). The universe for LHZ3 onward is the cells positive in BOTH
  eras, chosen once from LHZ2's grid and frozen before any later strategy runs. Proposed bands: price 10–20m,
  20–50m, 50–100m, 100–250m, ≥250m; thinner-side volume 25–50, 50–100, 100–200, 200–500, ≥500 a day.
- **Eras:** boom = 2026-06-27 → 10-19 (all 5m history before the Fractured Archive update, three other gear releases
  inside it); bust = 10-20 → now. Bust is also reported in two halves (10-20 → 11-15 dump, 11-16 → now recovery),
  descriptive only. Draft v1 started boom at 10-02 on a wrong belief about the archive's start; the LHZ0/LHZ2
  prototype reads below used that two-week boom and are re-run on the full era before anything is frozen.
- **Unit size:** one unit per item per strategy. Size is LHZ8's question, not the engine's.
- **Own fills count** as market prints (Ben 2026-12-11), each tagged in the trade log, so a slice can show how much
  of a strategy's fills sat on Ben's own trades.

## Existing scaffolding (not greenfield)

- `pipeline/lib/market/archive.mjs`: the 5m whole-market archive (`seriesFor(id,'5m',{from,to})`), complete since
  2026-06-27; `backfill-archive.mjs --grain 5m` tops it up.
- `pipeline/lib/market/placement.mjs`: `restingFill` (strict or touch, `minVol`), `roundTripNet`, `scoreRoundTrip`.
  LHZ1 extends these to multi-day holds, rather than writing a parallel fill function.
- `pipeline/lib/market/expectedfill.mjs`: the EPL2d hourly fill model; it becomes LHZ1's fill sensitivity, not the
  primary (ruling 3).
- `pipeline/lib/signal/cluster-ci.mjs`: seeded item-cluster bootstrap intervals and the Holm step.
- The `join-*.mjs` registration pattern: a frozen header (`FROZEN-AT` sha), the rule copied from the plan, POST-HOC
  labels on anything added after the freeze, verdict lines first.
- `js/money-math.js` `tax()`: the only tax function (2%, 5m cap).

## Target architecture

- `pipeline/lib/market/strategy-sim.mjs` (new, PURE): one engine. In: a 5m series, a strategy object
  `{ entry(ctx) → bid|null, exit(ctx, lot) → ask, maxHoldH, filter? }`, a fill rule. Out: a trade log, one row per
  round trip: item, era, entry/exit time and price, units, hold hours, net after tax, how it ended (sold / held at
  the window end, marked at the seller price), and the entry context the slices need.
- `pipeline/lib/market/strategies.mjs` (new): each strategy as a registered object, one per LHZ chunk.
- `pipeline/lib/render/strategy-slices.mjs` (new, PURE): the shared slice report and the validation battery, over
  a trade log.
- `pipeline/commands/join-strategy.mjs` (new): `--strategy <key> [--json path]`. Runs the universe, prints the
  battery's verdict lines first, then the slices. One command for every strategy (one home), with each strategy's
  pre-registration copied into `strategies.mjs` beside its object and frozen by sha before its first real run.

## The validation battery (shared, run on every strategy)

Pre-registered once, here. A strategy is **validated** only if all of 1–6 pass; 7–9 are printed, never gating.

1. **Both eras positive:** mean net % per trade > 0 with its item-cluster 95% interval above zero, separately in boom
   and bust.
2. **Beats a random-entry null in both eras:** the same number of entries per item and era at random 5m times (seeded),
   with the strategy's own exit rule. Matched within each item and era, so a random draw never lands on another
   item's outlier; the paired difference's interval excludes zero, and also with the top and bottom 5% trimmed.
3. **Not a few trades:** dropping the top 5% of trades by net leaves the mean positive in both eras.
4. **Not one item:** leave-one-item-out never flips the sign of either era's mean.
5. **Robust to its parameters:** each tunable one step either side (listed per strategy) keeps the sign in both
   eras.
6. **Robust to the fill rule:** under strict trade-through fills, the mean stays positive in both eras.
7. Descriptive: EPL2d expected-fill result; result with own fills removed.
8. Descriptive: gp per slot-day, not just % per trade (a 7-day hold ties up a slot).
9. Descriptive: the update window alone (10-12 → 10-26).

## The slice report (shared, printed after every run)

Each slice shows trades, win rate, mean and sum of net, and share of total P/L:
- era (boom / bust, plus bust halves), week, weekday and hour of entry;
- tier and item, ranked, with a concentration line (top 3 items' share of P/L);
- entry context: position in the 7-day and 30-day range, 14-day floor slope (rising/flat/falling), entry-bucket sell
  volume vs that item's median, distance from the trailing-24h low, and own-fill share;
- outcome: hold-time buckets, sold vs marked at the window end, and for each held unit its recovery path (did it
  reach break-even within 3, 7, 14 days after the window end, where data allows);
- the ten best and ten worst trades with their full context.
A slice that suggests a fix is a candidate for a NEW registration, labelled POST-HOC in this run. It is never
patched into the strategy being tested.

## Diagnosis (mandatory, after every run)

Every result ends with a written answer, backed by the slices, to:
1. **Why did it pass or fail?** Name the battery line that decided it, and the slices that explain it.
2. **Where are the wins?** Which items, eras, entry contexts and hold times produce the profit, and how concentrated
   it is.
3. **Where are the losses?** The same, plus whether losses are many small marks or a few stuck units.
4. **Is it an outlier?** Results trimmed (top and bottom 5% of item-weeks) and the per-item ranking beside the
   headline; any item-week beyond ±50% named.
5. **What would refute the explanation?** The test that would show the stated cause is wrong, run when it costs
   under a minute (process rule 11), otherwise listed as a candidate registration.

## Staged chunks

**LHZ0: candidate pool, eras, data audit.** Pure function + test. Applies the pool rule and exclusions, prints
each item's price band, volume band, history start and any launch or gap artifact, and the counts per cell and per
price cutoff (how many items participate at 10m, 20m, 30m, 50m, 100m, 250m). Verification: fixture series with a
launch item, a bond and an excluded name; the printed pool is stable on re-run.

**LHZ1: engine, fill rule, battery, slices.** `strategy-sim.mjs`, `strategy-slices.mjs`, `join-strategy.mjs`.
`strategy-sim.mjs` exists (12-13) with the frozen day rule only; the slices, battery and join script do not.
Verification: synthetic series with known fills and known P/L (touch vs strict, volume cap, multi-day hold, mark
at the window end); the random-entry null is seeded and reproducible; the battery's pass/fail fixtures.

**LHZ2: the day-rule baseline.** Bid trailing-24h low, ask trailing-24h p75 high, 7-day max hold. Registers the 12-12
sweep's winner properly (whole candidate pool, both eras, the battery), and its price × volume grid fixes the
sweet-spot universe for every later chunk. Tunables: ask quantile p50/p75/p90; hold 3/7/14d.
Unique test: same-day vs carried-over fills (does it only work intraday?). Differs from EPL2: 5m grain, a 24h
extreme for the entry instead of a 14-day median.
Prototype read (full era, 12-12): passes battery lines 1, 2, 4, 5, 6; FAILS line 3 (boom −0.01% with the top 5% of
trades dropped). The top trades are spread across every month, so the boom edge is thin rather than outlier-driven;
the update windows' forced exits eat it (outside them line 3 holds: +0.35% boom, +0.82% bust). Frozen universe
(volatility rule C fixed at a 5.53m daily gp range): cells positive in both eras, 71 of 88 items. Dropped: 20–50m at
500+/day, 50–100m under 100/day, 100–250m at 25–50 and 100–200/day. Several kept cells hold one or two items, so
the cell rule is noisy at the 100m+ edge.

**LHZ3: wider entry anchor (cycle low).** Bid the trailing 2-, 3- or 7-day low; ask the same window's p75 high.
Tunables: the window. Unique test: fills vs depth, so a cheaper entry that rarely fills is visible.
Prototype read (12-12, stand-aside on, frozen 71 items): NOT a replacement. Per trade a wider anchor earns more
(sold +1.3% at 1d → +3.7% at 7d) but fills far less often (9.9 → 1.8 trades per item-month), so total gp falls
(1.00b → 0.28b, one unit each) and gp per slot-day falls (274k → 112k). 2d and 3d pass the battery; 7d fails the
random-entry line in boom (+0.13%). Long holds: trades held ≥ 24h lose on average (−0.60%) except from a 7d anchor
(+0.71%; on a flat or falling floor +1.1%), and a 7d anchor with a 21-day hold reads +1.72% boom / +3.01% bust a trade
with 137k per slot-day. That is the one capital-parking candidate (LHZ3b, POST-HOC): register and test it on its
own, never as a substitute for the 1d rule.
LHZ3b read (12-12): FAILS line 2 narrowly (boom vs random entry +0.91% [−0.03, +1.78]); passes 1, 3–6 (boom +1.67%,
bust +3.12%; every half of both eras positive). The floor gate adds nothing (gate off: same means, 137k vs 145k per
slot-day), so the edge is the 7d anchor plus a wide, patient ask, and random entries with that exit earn +0.3% /
+0.7%. Units that sell inside 7 days earn; those held 14–21d average −11.9%. Not in LHZ10.

**LHZ4: patience on stuck units.** LHZ2's entries, but unsold units are held up to 3/7/14/21 days instead of being
marked out. Unique tests: the recovery curve by entry context; the slot-days a stuck unit costs.

**LHZ5: multi-week trend gate, buy the falling floor.** LHZ2, entered only when the 14-day floor slope is below
−0.3%/day (falling). Secondary arm: skip only rising floors (> +0.3%/day). Registered the opposite way round from
draft v1 (Ben, 2026-12-12) because LHZ2's prototype slices had falling-floor entries best (+0.81% a trade vs +0.08%
rising); that slice is the hypothesis, so this run is its out-of-sample test only on the battery's both-eras line.
Tunables: slope window 10/14/21d, threshold. Unique test: what the gate skips (the skipped trades' P/L, by era).

**LHZ6: capitulation floors.** LHZ2, entered only when the 24h low printed on sell volume ≥ k× the item's median
5m volume. Tunables: k = 2/3/5. Unique test: flushes vs thin lows; overlap with the BACKLOG one-off-dump flag.

**LHZ7: 30-day reversal.** Each week, rank the universe by 30-day return; bid the bottom third at the trailing-24h
low, hold up to 14 days. The 30-day lookback leaves only part of boom; if boom has under three weekly origins, the
verdict prints UNDERPOWERED and nothing is claimed. Unique test: reversal strength by tier.

**LHZ8: laddered size.** Two units: one at the 24h low, one at the 3-day low, vs two at the 24h low. Unique test: fill
share of the second unit; queue risk (volume cap) at 2 units.

**LHZ9: rotation by range.** Each week, fund the items whose prior-week range as % of price is widest. Unique test:
does range persist week to week (rank correlation)?

**LHZ2b: fewer forced exits (POST-HOC, from LHZ2's slices).** LHZ2 identical, plus the one variant the forced-exit
study left standing: no entry while the trailing 6h market breadth (share of the universe at its 24h low, ending
the previous hour) is ≥ 0.20. Tunables 0.15/0.20/0.25. A price stop is not registered: the prototype's 5/8/12%
stops all lost money in both eras, because most stuck units later sold. Unique tests: forced-exit rate and gp per
slot-day against LHZ2; what the gate skips, by era. Prototype read (two-week boom, superseded by the era fix): forced exits 153 → 141; re-run on the full era.

**LHZ11: update stand-aside (event-aware).** LHZ2, no new entries from 8 days before an announced game update to 7
days after; units already held follow LHZ2's exit. The update calendar is an input fixed before the run. Calendar (OSRS
wiki, fixed 2026-12-12): Blood Moon Rises 06-30, Summer Sweep-Up gear & PvM 07-22, Wyrmscraig 07-29, Fractured
Archive 10-20 (the 07-22/07-29 windows merge, so three independent windows). Runs on the 5m archive only: the 1h
archive cannot model a touch fill (the same rule on the same post-update weeks read +0.76% on 5m, −0.60% on 1h). The
verdict prints UNDERPOWERED under five independent events. Unique tests: the entries it skips vs what LHZ2 earned
on them, per event; a random-window null (the same window lengths placed at random, seeded); window widths ±4–14d.
Prototype read (12-12, POST-HOC on the era fix): stand-aside +0.54% [+0.43, +0.63] before the update, +1.01%
[+0.83, +1.18] after; LHZ2 on the same history +0.16% / +0.76%; the calendar beat 2,000 of 2,000 random windows.
UNDERPOWERED at three events, so it is evidence, not a validated strategy; LHZ10's forward log is the next test.
Combined run (LHZ2 + stand-aside on the frozen 71-item universe, 12-12): all six battery lines PASS (boom +0.56%
[+0.45, +0.66], bust +1.14% [+0.96, +1.32]; vs random entry +0.74% / +0.85%; top 5% dropped +0.39% / +0.92%;
strict fills +0.47% / +0.97%). In-sample on three counts: the universe was frozen from LHZ2's grid on the same
data, the calendar is hindsight, and the window width was set after seeing Fractured Archive. It is the LHZ10
candidate, and only a forward record can validate it. The 160 remaining forced exits are spread across months
(item-specific drops: weapon scrolls, Volatile orb, Armadyl crossbow), not clustered on one event.

**LHZ10: combine survivors, forward record.** Only strategies that passed the battery. Combined portfolio under the
8-slot and capital limits; then a forward log of the live picks from the date it starts, read later against the
backtest. Opens only if at least one strategy validates. Forward log live from 12-13: `log-strategy-picks.mjs`
(daily chore; `--score` reads it), frozen inputs in `pipeline/lib/config/strategy-forward.json`. Shadow arm from
12-13: blend rank, lots ≤ 6% of 14d thin-side volume within 150m, logged as its own version beside the trailing rank.
Live from 12-13 as "Swing" (inform-only, provisional `swing-lane`, decide by 2027-02-28):
the scan `--digest` block (one entry list: top 4 blend picks), strategy-lot plan lines (exit B, p85, day 14, by default;
exit A, p75, day 7, beside it), and bid check duties on `quote --positions` and watch
(`pipeline/lib/market/strategy-lane.mjs`). Exit B is forward-logged as a third version from 12-14.
Prototype read (12-12, the 1d rule + stand-aside, 71 items, 8 slots, slot budget = capital/8, 4h buy limits,
fills capped at a share of each 5m bucket, bids repriced hourly and dropped after 24h, 7d forced exit): 1.2b ends at
1.26b over 168 days (+5.0%; realised 81m: 0.27m/day before Fractured Archive, 0.93m/day after). Capacity-bound, not
edge-bound: 600m earns 41m, 2.4b earns 77m; queue share 25%→100% moves it only 83m→110m. Slots are busy 74% of the
time but hold inventory only 36%: the rest is bids waiting for the exact 24h low to retest, and capital sits idle
~half the time. Clean round trips +2.1% each; 24 forced exits (−9.1%) cost 160m against 241m earned. The one-unit
LHZ2 runs hid this by trading all 71 items at once. Candidate registrations: rank free slots by expected gp per
slot-hour instead of margin %; a shallower anchor (6h/12h low) for fill rate; list filled units while the bid rests.
A single portfolio path is one draw: a few large forced exits move it several percent, and shifting the start date
converges onto the same path within days. Every portfolio comparison therefore runs paired on six seeded random
50-item subsets of the frozen universe and reports the per-seed differences.
LHZ10b read (12-12): free slots ranked by the item's summed return on the rule's one-unit trades closed in the prior
14 days (no look-ahead), else unchanged. Paired over six subsets at 1.2b: +7.3% → +9.1% mean over 168 days, 4 better,
1 tie, 1 worse (−6.1 points); about 360 round trips vs 300 every time. Inconclusive at n=6 and still capacity-bound.
Loser study (12-12, all 3,933 closed one-unit trades of LHZ2 + stand-aside, 160 forced): no warning sign avoids the
loss profitably. At entry the best separators are a 7d run-up, a high 7d-range position and a rising 14d floor (AUC
0.57–0.59, same sign both eras); every gate on them skips more profit than loss in at least one era. After the fill the
losers show by 6h (below cost, AUC 0.69–0.75), but every exit rule at 24h/48h loses (−61 to −1,283 summed points), and
dropping the ask to break-even rescues forced units only at 6–12h, at a larger cost in cut winners; the one positive
variant (BE+1% after 24h unsold, +52 points, both eras) rescues none of them. Portfolio forced rate rises with filled
position size (1.7% under 20m → 9.8% at 60–120m), but capping positions at 60m or 30m earns less (paired, six subsets:
7.6% → 5.1% / 6.8%) with the forced count unchanged, so size is largely an item-price confound. The 30m cap keeps
most of the gp on about a fifth of the capital, which frees capital for other lanes. The portfolio slot loop also
stopped on an unaffordable candidate instead of skipping it; fixed for these runs.
LHZ12 (deeper entry, Ben 12-12: "deep enough that no matter the fill you can exit at breakeven within 24h"): bid 1/2/3/5%
under the 24h low, or the p10 of the last 14 daily lows; otherwise LHZ2 + stand-aside. Break-even was reachable within
24h on ~98% of fills at every depth, the 24h low included, so the forced losers mostly touched BE early and then
fell while the ask waited at p75. One unit: deeper is more consistent per trade (2%: +1.95% / +2.59%, all battery
lines pass) but the forced share stays ~4–5% until 5% deep, and fills fall 9.9 → 1.7 per item-month at 2%. Portfolio
(paired, six subsets, 1.2b, 168d): 24h low +7.6% (range 5.0–11.7), 1% deep +5.7% (0.7–8.6), 2% deep +4.4% (3.3–5.6),
p10-of-14 +3.9% (2.7–5.2) with 0–1 forced exits a run but ~25 trades and 62% of capital escrowed in waiting bids.
Depth buys consistency, not gp: in 8 slots a waiting deep bid costs more than the losses it avoids.
LHZ13 (point-in-time ranking + hybrid, 12-12, paired six subsets, slot-loop fix in all arms): ranking free slots by the
item's summed one-unit result over the prior 14 days (+9.4%, 5 of 6 better) or by margin × the share of the last 14
days that revisited the prior day's low (a scan-style net × P(fill); +9.1%, 5 of 6 better) beats margin % (+7.6%).
The live scan's own logged ranks cover only 12-01 → 12-11 and its logic changed over time, so they are not replayed.
Hybrid on the trailing ranking: 2 deep slots (p10 of 14 daily lows, 7-day bid life) +7.7%, 4 deep slots +6.6%, vs +9.4%
all on the 24h low; forced exits fall slightly, but the run-to-run spread does not narrow. Best so far: all 8 slots on
the 24h-low rule, ranked by recent results. Still in-sample (frozen universe and calendar), so the forward log decides.
Robustness batch (12-13, paired six subsets, margin ranking as base +7.8%): ask p60 +2.7%, p50 +1.6%; bid life 12h +3.9%,
6h +3.1%; forced exits capped by bucket volume +7.1%; strict fills +4.0%, strict + capped +3.2%; all 88 items +7.0%.
Realistic fills roughly halve the return. A blended ranking (sum of the trailing-result and scan-style ranks) read +12.2%
vs +9.4% for the trailing ranking (5 of 6 better), one more variant on the same data. Volume study (130 items, ~20k
item-days): volume alone does not predict direction; a ≥1.25× volume day that fell >2% is followed by −1.7% to −2.0%
the next day and −2.8% over 7d in both eras. Candidate registration: skip entries after a heavy-volume down day.
LHZ14 (12-13, that gate): null. It removes 2–20 of ~3,960 one-unit trades, all winners (mean +2.6% to +4.0%), no forced
exit among them; a heavy selloff already drops the 24h-low bid. Not taken to the portfolio.
Realistic fills (strict + volume-capped forced exits, paired six subsets, 1.2b): blend +11.1%, trailing +5.8%, margin
+3.3%; blend beats trailing 5/6 and margin 6/6, about 0.66% a trade vs 0.31%. Blend was built on this data: forward-log it.
Scaling (realistic, trailing rank): gain peaks near 600m in 8 slots (150m +49m, 600m +81m, 1.2b +70m, 2.4b +2m, 4.8b
−16m). The ~20 forced exits keep their count and grow with lot size, and forced lots are bigger than average (a bid
that fills fast in size is the falling case); sold-lot margin shrinks 1.5% → 0.9% a gp. A 75m per-slot cap at 1.2b
earns +6.7% vs +5.8% uncapped (5/6), reversing the lenient-fill cap result above. 4 slots −0.5%; 16 slots +13.2% (not
possible on one account); volume share 0.25–1.0 moves little. Binding limits: GE slots and exit depth, not capital.
Fast-fill stop (12-13, stop buying once ≥ half, or a third, of the target fills within 1h or 4h of the first
fill): uncapped +0.2 to +1.4 points (4–5/6) by shrinking lots (forced count unchanged, forced loss 174m → 136–149m);
with the 75m cap −0.3 to −0.4 (2–3/6). Null as a signal: lot size is the lever and the cap already pulls it.
Scaled caps (12-13, blend rank, realistic, 1.2b): the flat 75m cap LOSES under blend (−3.6 points vs uncapped, 0/6),
so the 75m result above belongs to the trailing rank only. Caps from the prior 14d: 3% of thin-side daily volume
+1.7 (6/6; boom +37m, bust −17m), 6% +1.2 (boom +16m, bust −2m), 12% −0.4; exit depth (units at ≥ the day's p75)
0.25–1× within ±0.5. Blend capital sweep, uncapped / 6% cap gain: 300m 84/88m, 600m 91/100m, 1.2b 134/148m, 2.4b
96/128m, 4.8b 21/53m. Best size ~1.2b (150m a slot); the 6% cap wins at every size and narrows the spread. Kept as a
safety rail, not a proven lever (it does not win both eras vs uncapped). Single-item stacks past ~150m stay unrepeatable.
Check cadence (12-13, blend + 6% cap, realistic): bids, asks and entries change only at checks; a fill is listed at the
next check; the day-7 cut fires at a check. 8 slots / 1.2b gain: hourly 147m, 1×/day 105m, 2× 125m, 3× 117m. 4 slots /
600m: hourly 96m, 1× 61m, 2× 58m, 3× 67m. Every cadence positive in every subset and era, 0.6–0.9% a trade; the loss
is round trips (idle slots between a fill and its listing). Expect ~60–67m / 169d from the 4-slot lane. Holding time
is day-scale (one unit: median 9h, 80% within 24h; lots: median 20h): the "long horizon" name is historical.
Exit management (12-13, 4 slots / 600m, checks 2×/day, blend + 6% cap; base 58m): stop-losses at a check (sell when
net live ≤ cost −2/−3/−5%) −101/−72/−35m, 0/6 each (17–44 cuts a run vs 8 forced). Hold 10d +15m (5/6), 14d +23m
(6/6; forced 8 → 2.5 a run), 21d +11m. Ask p85 +23m (4/6, bust +1m), p90 +2m. Hold 14d + ask p85: 110m, +52m 6/6,
boom +42m 6/6, bust +9m 6/6. Chosen after seeing this data: forward-log it as a separate arm.
Indicator panel (point-in-time, 71 items): margin steadiness, 7d/30d volatility, 30d range position and time to sell
are independent of the two rank inputs (|r| ≤ 0.23; time to sell 0.41 with trailing). Pre-registered: select on boom
gp, confirm once on bust. Boom vs blend: all four +45m 6/6, the three without time to sell +34m 6/6, time to sell
+26m 5/6. Bust: −14m 0/6, −10m 3/6, −36m 0/6. All dropped (they cut forced exits 20 → 16 but cost bust winners).
Update calendar sources (research, 12-13): official news RSS + the wiki's Update: pages, cross-checked against the
wiki schedule table, proposing entries for confirmation. Lead time 32/17/13 days (Blood Moon, Fractured Archive,
Wyrmscraig); Summer Sweep-Up had none.

Order: LHZ0 → LHZ1 → LHZ2, then LHZ2b–LHZ9 and LHZ11 in any order (independent, one registration each), LHZ10 last. A
strategy's slices may propose a new registration; it gets its own id (LHZ2b, …) and is frozen before it runs.

## Encoding boundary

Encoded: the universe rule, fill rule, engine, battery and slices (scripts with tests). Judgment: what a slice
suggests (written as a proposed registration, never applied silently), and which validated strategy Ben trades. No
skill prose changes until a strategy validates; then `/scan` gets a pointer, not a copy.

## Bookkeeping

Per chunk: README entries for each new file at creation (`strategy-sim.mjs`, `strategies.mjs`,
`strategy-slices.mjs`, `join-strategy.mjs`) and the `@ask` tag on the command so the CLAUDE.md table regenerates
(`build-registry.mjs --write`); CHANGELOG line; pipeline-only, no APP_VERSION bump; `run-tests.mjs` picks up the new
tests. A strategy's result (pass or null) lands as one CHANGELOG entry and, for a null, one BACKLOG line.

## Honesty

- **Boom is short:** about 2.5 weeks of 5m data. A strategy can pass boom on few trades; the interval says so, and
  "positive in both eras" is the minimum bar, not proof.
- **Two regimes, one update.** Both eras together are one boom and one bust; the next update is the real
  out-of-sample test, and LHZ10's forward log is how the plan accrues it.
- **5m averages hide the extreme print,** so touch fills are under-counted, while the queue (others ahead at the same
  price) is ignored, which over-counts. The volume cap and the strict-fill check bound this from both sides.
- **Universe-by-rule** removes the sweep's hand selection, but the exclusion list itself was chosen after seeing
  results; the battery's per-item slice shows what each exclusion changed.
- All thresholds here (30m, 50 units a day, 21 days, k, slope cutoffs, the step sizes) are placeholders chosen
  before data; none is tuned.

## Verification

Each chunk ships with its fixtures passing in `run-tests.mjs`. Each strategy's run is reproducible from its frozen
sha and a seeded null, and its verdict lines match the battery's definitions above word for word. A "validated"
claim names the battery lines that passed; a null names the first line that failed.
