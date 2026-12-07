# PLAN-ENTRY-PLACEMENT — should a pick's bid sit lower in the daily-low range?

Status: **v3 (2026-11-30): one shared placement harness (EPL2a) with lane cells
(EPL2 entry, EPL2b exit, EPL2c reverse-flip mirror); the spec was adversarially reviewed before any build.** EPL1 is
information only (Ben 2026-11-25). **EPL2 ran 2026-12-02: null on all three registrations (result under EPL2); EPL3
is closed and EPL1's placement line is dropped; EPL1b goes too (Ben 2026-12-02; EPL2 did not test it, but p25 filled 21% against
the band bid's 69%).** EPL2c is frozen and deferred (Ben 2026-12-02: parked with PLAN-BIG-TICKET's weekly and rapid
arms, ruling 10; it runs from its worktree when resumed); EPL2d won; EF1 is built and EPL2b is
frozen (first run at an archive end ≥ 2026-12-30 09h UTC). **2026-12-04 (Ben): EPL1 revived as EPL1-R (the bid's
premium over a rolling low, as a WARN) and EPL2e registered (a shallow bid at a rolling low, conditioned on the dip
still ahead); the window length is itself the experiment.** **2026-12-05: EPL4, the price card (measured fill rates by placement zone; feeds SZF6b2).** Chunk prefix `EPL`.

**Decision it changes:** which bid `/scan` quotes, and whether a pick with a high bid is pitched at all.
**Answer (EPL2): no effect.** The quoted bid stays the band bid until EPL2e reports; EPL4 (2026-12-05) prints a measured fill rate per placement zone and feeds the ranking re-test, never moving the bid on its own. EPL2's script moves to `pipeline/experiments/`, and
its `@ask` is reworded to point at the result, only after EPL2b's verdict: EPL2b imports it.

## Context / diagnosis

Ben, 2026-11-24: "we bought in and then the price dropped under us -- shouldn't we be only buying items at
their typical lows?" Anchor incidents, all that day: the **Blood essence** bid at 69,367 and the **Dragon bolts
(unf)** bid at 2,470.

Confirmed in code:

- `verify-pick.mjs` has no rule on bid placement. The trio already computes it (`read-window-range.mjs`,
  `result.bid.placement`) and the rule set never reads it. Nothing objects to a bid that sits above most daily lows.
- The EC3 dip note (`js/estimators/cells.mjs`, "buy +P above (≥ the whole net)") prints only on the quote and
  screen cells. `verify-pick.mjs` does not carry it, so a PASS line can omit it. On the bolts it printed, and the
  pitch left it out.
- Screen bids come off the 2h band edge or the live print, not the 14-day daily-low distribution.

**Ben, 2026-12-04:** "If the item passes validation but the last 2 hours just so happen to be higher than the
others, we may enter into an item way above our potential floor. Items are also being graded on this entry, but
really we should be looking at a bigger window." Anchor: Ancestral robe top, screen bid 86.90m at 09:45 (2h band
low) while that morning's 01:00 hourly low was 86.48m, a gap of about half the pick's net; the night before, the
same rule had priced 86.34m in the evening dip. The EC3 dip note did not fire: its `dipRef` is a 7-day dip-window
level, and a recent spike had lifted it far above live. Bid, grade, rank and the verify pair all inherit the 2h
band (`BAND_HOURS`, `screen-flip-niches.mjs`; built from the last 24 5m windows, where EPL2's harness proxied it
with the last two 1h buckets). **Correction, Ben:** the "12h low" above was read off a calendar-day hourly table,
which is flawed the same way (its window depends on the time of day you look). The low must come from a rolling
window (trailing 12h or 24h), and which window works is part of the experiment, not assumed.

Not a cause, as far as measured: a market-wide drop. Of 573 liquid items, 273 were down and 300 up against a
day earlier (archive through 14:00 local).

## Evidence so far (scratch, post-hoc; NOT a result)

Two throwaway scripts over the 1h archive: one decision hour (13:00 local), instasell-side volume ≥20k/d, 315
items, 164 days; bid rests 24h, exit within 48h of the touch, else sold at the last instasell print. Deep bids
are the 25th percentile of the prior 14 daily lows. Outcomes clipped at ±10%.

- **After a fill, price prints another 0.5% lower within 6h in roughly two of three live-price fills**, and in
  about half or more of deep-bid fills. Being underwater just after a fill is the normal case.
- **Item above its typical low, bid deep:** best per fill in both exit specs.
- **Item already at the bottom quarter of its lows:** negative per fill in both specs. This is the same
  direction as `FLOOR-STRATEGY-FINDINGS.md` (an N-day low is not a trade) and is not a new claim.
- **Per setup** the deep-versus-live gap is small and spec-dependent: with a fixed +3.5% exit the day-cluster
  interval excludes zero over the full span and includes zero since October; with a 25th-percentile-of-highs exit
  it includes zero in both.

What this cannot say: touched is not filled; the universe was chosen by *recent* volume (survivorship); one
decision hour; two exit specs were tried and both are reported; adjacent days overlap (48h holds).

Logged-pick check (2026-11-25, scratch, adversarially reviewed): 3,670 band and churn picks, 33 days
(2026-08-11 to 10-19; earlier rows carry no `volDay`), margin under 10%. Net per pick by placement: 0–25% +0.06,
25–50 +0.16, 50–75 +0.15, 75–90 +0.26, 90+ +0.01; below every recent low +1.10 (n=76). No cutoff separates in the
pooled run. Within-day: p50 −0.20 [−0.46, 0.01], p75 −0.17 [−0.39, 0.02], p90 −0.24 [−0.40, −0.05], the p90 null in
the second half and uncorrected for three cutoffs. A weak p90 penalty at most. Post-09-30 is five days: no evidence.

Lookback is **not** a follow-up: a first run had 3-day levels beating 14-day ones, but it filled stale bids above the
market at the bid. With bids resting below the market the paired gap is about zero in all but the last of six periods.

## Prior art — do not rebuild

- `pipeline/experiments/FLOOR-STRATEGY-FINDINGS.md` (and the closed DL-0..3 line): "at an N-day low" is closed as
  a buy signal. **This plan does not reopen it.** The question is where to rest a bid relative to a normally
  trading item, not whether a low is a signal.
- `join-asym-outcomes.mjs`: the patient pair rarely completes. Any "bid deeper" change must be read against it.
- `fadingBidAboveTodaysLow` warns on a deep bid under today's low when the cushion is fading (a FAIL until SCP0, 2026-12-05). That rule and a
  lower default bid pull in opposite directions; EPL3 must resolve it, not stack on top.
- `placement()` in `js/windowread.mjs`: reuse. Its own header says no calibrated "safe" cutoff landed, so no
  cutoff is assumed here.

## Rulings

Open. Proposed defaults, flagged for veto:

1. **Placement is printed, never a WARN.** *Ruled by Ben 2026-11-25.*
2. **No cutoff.** p50 and p75 were measured (above) and neither is supported. *Ruled by Ben 2026-11-25.*
3. **The EC3 dip note is copied to the PASS line only when it reads "≥ the whole net".** *Default: yes.*
4. **No default bid change until EPL2e clears its bar** (EPL2 was null). *Default: yes.*
6. **EPL1-R is ruling 3's premium family, not ruling 1's placement.** It measures the bid above a trailing low, not
   where the bid sits among 14 daily lows. *Default: yes; flagged for veto.*
5. **Plan slot.** Five plans are open (ceiling five).

## Staged chunks

### EPL1-R — the bid's premium over a rolling low, as a WARN (revived 2026-12-04, Ben; supersedes EPL1, never built)

EPL1 keyed the premium to `dipRef`, a 7-day dip-window level that a spike inflates (the robe anchor above). EPL1-R
keys it to a **trailing** low: the lowest 1h avgLow over the last W hours ending now, never a calendar day.
- Compute the trailing low once, in one shared helper beside `placement()` in `js/windowread.mjs` (one definition
  for the screen, the quote and verify-pick), and expose it on the trio as `trailLow` with its W. W candidates: 12h
  and 24h, plus the 7-day `dipRef` as the incumbent. The shipped W is the one EPL2e's descriptive table favours, or
  24h (a full diurnal cycle) if nothing separates; the choice is written here when made.
- Print on the screen cell and the PASS line: `premium +P over trailing-Wh low L (k% of net)`. WARN in
  `verify-pick.mjs` (`WARN_RULES`, never a status change) when P ≥ half the net (placeholder; ruling 3's "whole
  net" would have stayed silent on the anchor). Grade and rank stay on the 2h bid until EPL2e reports.
- `/scan` §2 B warnings list gains one line (bump `version:`). SCP1 rows log `trailLow`, W and P, so
  SCP2's scorer (`join-verify-outcomes.mjs`) can read the warning like any other.
- **Verification:** fixture tests, mutation-checked (fires at P = half net, silent below; trailing window crosses
  midnight; a window with no readable bucket is UNKNOWN, never zero). `PASS` status unchanged on every fixture.
- Its own `provisional.json` entry (`bid-trail-premium`, decide-by with EPL2e; null there deletes the WARN).

### EPL2a — one placement harness (mechanical extraction; Ben 2026-11-30: EPL2 is the priority)

Every lane asks one question: where to rest an order relative to the item's own recent distribution, and what the
round trip nets after tax with a bail. Today's dip, falling, reverse and amplitude studies each built a replay, and
`pipeline/lib/market/crash-entry.mjs` already holds a pure fill/exit/bail core (`simulateFill` with volume,
`exitCertainClear` never below BE, `exitLadder`, bail low/high, censoring, `pairedRows`).

- Extract that core into `pipeline/lib/market/placement.mjs` (pipeline only, so no APP_VERSION) over the
  `js/forward-reach.mjs` primitives: `scoreRoundTrip(series, t, { legs, fill, bail, clampBE, nowSec })` →
  `{ status: nofill|exit|bail|censored, fillTs, fillPx, exitTs, exitPx, net, netFrac }`, and `scorePaired` sharing
  exit and bail settings so two arms cannot desync. Levels arrive pre-resolved from data before `t` (asserted).
  Reverse is `legs[0].side = 'sell'`.
- `join-crash-entry.mjs` moves onto it with stdout byte-identical. Every EPL cell and any later lane study calls it.
- Fixtures: strict vs `≤` fill at equality; zero-volume print never fills; no-fill; censored at archive end; second
  leg only after the fill; a junk last bucket that the robust bail ignores; tax at TAXCAP and under 50 gp; BE clamp
  exclude and raise; reverse with a robust forced rebuy; one hand-checked item-day.

### EPL2 — the registered test (adversarially reviewed as a spec 2026-11-30; frozen before the first run)

A read-only `pipeline/commands/join-entry-placement.mjs` on the EPL2a harness over the 1h archive.

- **Script and `--selftest` are committed and reviewed before the first real-data run;** the header carries that sha.
  Anything added after is labelled POST-HOC and decides nothing.
- **Setups:** origins at 13:00 local (fixed UTC−8 days) on a 72h grid; items with ≥20k/d low-side volume in the 14
  days BEFORE each 30-day block; origins the production `regimeLabel` reads falling are excluded (the scan never
  quotes them).
- **Arms:** control bid = the band proxy, the min avgLow of the last two readable 1h buckets (what the screen quotes);
  deep bid = p25 of the prior 14 daily lows. A setup is admitted only if the shared ask ≥ `breakEven(control bid)`;
  the excluded share is printed. Bids rest 24h. Fill = a later bucket with avgLow < bid strictly and lowPriceVolume ≥ 1.
- **Exit:** the shared ask (p25 of the prior 14 daily highs) reached strictly, with highPriceVolume ≥ 1, within 24h of
  the fill (Ben's holds: median ~2h, p90 ~23h); else bail at the median avgLow of the window's final 24h. 48h and 96h
  are sign checks. Printed per arm: fill, win and bail rates, mean win, mean bail, and mid drift on bail vs win.
- **Statistic:** mean net % of the arm's own bid per setup, after tax, unfilled = 0, no clip; paired deep − control.
  95% intervals, 4,000 draws, seed fixed in the header; decide on the wider of the day-cluster and item-cluster.
- **Win:** the paired interval excludes zero in both eras (pre/post 2026-09-30) and the sign agrees at 48h and 96h.
  **UNDERPOWERED:** fewer than 20 origin days post-era → no claim, EPL1 stays to its decide-by, one re-run.
  Otherwise "no detectable edge" → EPL3 does not open, EPL1's placement line is deleted, one BACKLOG line.
- **Secondary:** p50 depth alone, uncorrected. EPL3 uses p25 only, never a secondary's depth. *Amended pre-data
  2026-11-30 (flagged to Ben for veto):* every depth arm is capped at the control bid (a GE bid above market fills at
  market), which makes the bottom-quarter cohort a zero contrast, so it is now DESCRIPTIVE (p25's own net vs zero).
  Descriptive only: p10/p90, decision hours, class and volume splits, a deep bid under today's low on a fading
  cushion (the `fadingBidAboveTodaysLow` conflict EPL3 must resolve), and EV per slot-hour (an unfilled deep bid
  ties up a slot).
- **Below-guide caution (its own registration; Ben approved 2026-11-25):** items over 1m trading >1% under the
  guide vs within 1%, market-adjusted 24h return, non-overlapping origins, from 2026-09-30, the variant without
  10-17..10-31 decides. Win (interval excludes zero in both halves) → a WARN is proposed, never a gate; null → one
  BACKLOG line. **Data deadline:** save Weird Gloop's per-item 90-day guide series for the universe to
  `pipeline/.cache/` by 2026-12-20; the 09-30 start rolls off around 12-29.
- **Big-ticket multi-day (its own registration; replaces the deleted amplitude lane's question):** items ≥1m;
  origins every 5 days at 13:00; bid at p50 of the prior 14 daily lows, resting 24h; ask at p50 of the prior 14
  daily highs, admitted only if ≥ BE(bid); exit within 96h, robust bail. Win: EV per setup > 0 with the interval
  excluding zero in both eras → a plan to reopen a big-ticket lane; null → the amplitude BACKLOG line stands.

**Result (run 2026-12-02 from a worktree at cb957b6; archive end 13:00Z; review found the verdicts mechanical).**
- **Primary: no detectable edge.** p25 − control, 24h: pre +0.22% [−0.13, +0.64], post −0.21% [−1.00, +0.52]
  (post days 21, over the 20 floor). EPL3 does not open; EPL1's placement line is dropped (never built).
- **Big-ticket: printed "null", but both intervals lie below zero** (EV per setup pre −1.96% [−2.58, −1.40], post
  −3.87% [−7.37, −1.24]): the patient pair loses in both eras. The amplitude BACKLOG line stands, sharpened.
- **Below-guide: null** (half 1 −0.33% [−0.60, −0.08], half 2 +0.03% [−0.29, +0.35]). Guide cache: 380 items,
  fetched 2026-11-30 (gitignored, nothing re-fetches it).
- The p50 secondary (+0.64% pre p .002, +0.67% post p .08) decides nothing; a new registration would need archive
  data after 2026-12-02. Descriptive: p90 +1.16% / +0.72%, p10 −0.53% / −1.29%; the 96h post sign check has p25
  losing (−0.92% [−1.96, −0.05]). A shallow-deep bid, not p25, is the candidate for any new registration.
- Disclosed: an unregistered main-checkout run on 2026-12-01 22:33 PT gave identical intervals and verdicts; two
  stray `--help` invocations (not a flag) started real runs, output unseen; the first registered run lacked the guide
  cache in the worktree, so it was re-run with the cache copied in, every other line byte-identical. The 2026-12-02
  183-day prune left 1h data from 06-02 23:00Z; pre-era n matched the pre-prune run

### EPL2e — a shallow bid at a rolling low, conditioned on the dip ahead (Ben 2026-12-04; frozen before it runs)

**Status: BUILT 2026-12-04** as `pipeline/commands/join-trail-bid.mjs`, frozen at its `FROZEN-AT`. Its header holds
the rule as fixed at freeze:
- Primary amended by Ben (2026-12-04, before the freeze): trail24 − control with no dip condition, items under 1m.
  The plan's trail24-ahead primary held a reliable profile on 1.7% of setups (pre-window inputs), so it was moved to a
  secondary line. ≥1m items are their own cell and stay out of the primary.
- EPL2f confirmed, so reach is the primary fill model (Ben 2026-12-04).
- Decision hours 01/07/13/19 local, every day from 2026-12-03.
- The ≥1m universe floor is 100m gp/day of low-side flow.
- A setup is "ahead" when a dip hour is at or after the decision hour and the profile is reliable.
- A FILL-FRAGILE half blocks a win.

The "shallow-deep bid" EPL2's result names as the next candidate. Registered on the EPL2a harness (`scorePaired`),
archive data strictly after 2026-12-02 only (EPL2's data is spent), EPL2's exit, bail and statistic, with the
fill model below.
- **Arms** (every arm capped at the control bid, as in EPL2): control = the 2h band proxy; `trail12` and `trail24` =
  the trailing-12h / trailing-24h low (rolling, ending at the decision hour, never a calendar day); `trailW-ahead`
  = the trailing low only when the item's measured dip window has not yet passed today, else the control (Ben's
  "taking into account the pace"). The dip window comes from the hour profile with its reliability flag; an
  UNRELIABLE profile falls back to the control and the share is printed.
- **Decision hours:** several across the day (at least one before and one after a typical dip), because the
  question is the time of day the pick is made. Per-hour cells are descriptive; the primary pools them.
- **Primary:** `trail24-ahead` − control, mean net % per setup at 24h, day-clustered intervals, in two halves.
  Win = both halves exclude zero above. Secondary (descriptive): the window table (12h vs 24h vs 7-day `dipRef`),
  fill rates per arm, and ≥1m items as their own cell (EPL2's big-ticket pair lost in both eras: no pooled win
  carries to big tickets).
- **Fill model (amended pre-data 2026-12-04, flagged to Ben for veto): the primary is "max-hour" (the
  per-hour EF1 cell probability of the single likeliest hour in the rest window, i.e. hours fully dependent), in
  its own module (`expectedfill.mjs` stays byte-identical: frozen EPL2b imports it).
  - Strict (biased against depth) and EF1 as built (hours independent, biased toward depth) print the same
    primary statistic as lower and upper bounds.
  - A max-hour win whose point estimate flips sign under strict is reported FILL-FRAGILE. That is neither a win
    nor a null: EPL1-R's WARN stays to its decide-by.
  - The final rule is fixed at freeze, after the 2026-12-04 case studies. EPL2f's reach model replaces max-hour as
    the primary if its pre-registered confirmation passes.** Evidence,
  post-hoc on Ben's real offers (1,048 with ≥1 hour resting, each scored over its own resting span; script
  `C:\dev\coffer-reports\2026-12-04-fillcal\`):
  - Realised fill was 38%.
  - Strict 1h and 5m-touch under-count: about 10%. An own best-price offer keeps the bucket average from crossing,
    so these rules penalise depth most (deep buys: 4% predicted vs 31% realised).
  - EF1 over-counts, and the error grows with exposure: 51% overall, and 78% vs 48% on offers resting 8–24h.
  - Max-hour lands at 40%, and 29% vs 31% on deep buys. It is still generous at or below p25 (35% vs 25%), so
    agreement with strict is what makes the win conservative.
  - Touch→fill is symmetric: buys 86%, sells 89%.
  - The max-hour pick is post-hoc on those offers. Disclosed: the offer set includes 96 offers placed after
    2026-12-02 13:00Z, so archive bars in EPL2e's window were read for fill checks. No EPL2e arm outcome was
    computed.
- **EPL2 POST-HOC re-run (2026-12-04, decides nothing):**
  - The strict rule reproduced the post era exactly. The pre era no longer reproduces (+0.10% vs the registered
    +0.22%): the prune removed the volume window its first 30-day block needs.
  - Under EF1 p25 won by about +9%, entirely from p25's fill rate inflating from 22% to 80%. Unreadable, for the
    reason above.
  - The ≥1m cell was empty: EPL2's 20k/d volume floor admits no big ticket. **EPL2e's ≥1m cell needs its own
    universe floor (e.g. daily gp flow), fixed at freeze, or it repeats that gap.**
- **Brief post-hoc look (2026-12-04, scratch, not this test):** the 20 big tickets of that day's scan, hourly
  decisions over the 30 days before 2026-12-03 (pre-era, so this registration's data stays unseen). The 2h bid
  sat over the trailing-24h low most hours, often by more than a big ticket's net. Under the strict 1h rule, net
  per fill was flat across arms; Ben challenged it, and with fills on 5m lows instead, the trailing 12h/24h bids
  netted more per fill than the 2h bid, thin and liquid alike, with no larger fall after the fill. Net per setup
  came out about level (fewer, better fills), so the gain is real per fill and pays only where capital would
  otherwise sit idle. The primary therefore prints per fill, per setup and per capital-hour (a resting GE bid
  escrows its gp, unfilled or not), and a per-setup result is never read without the per-fill gap beside it.
  Script: `C:\dev\coffer-reports\2026-12-04-trailbid\` (local, outside the repo).
- **Not a band-hours sweep:** `--band-hours` widens both edges of the band and moves the ask too. Only the bid moves.
- **Power:** 20 origin days from 2026-12-03, each with its 13:00 window's 48h covered, put the earliest run at an
  archive end around 2026-12-25; the script prints
  its own power and refuses under the floor.
- **Win** → EPL3 reopens for the bid convention (with the `fadingBidAboveTodaysLow` conflict it already names).
  **Null** → EPL1-R's WARN is deleted with the result, and the 2h band bid stands.
- Frozen spec, reviewed adversarially before the first run; its own `provisional.json` entry (`join-trail-bid`).

### EPL2f — reach then conversion: the fill model EPL2e scores with (Ben 2026-12-04; before EPL2e's freeze)

A fill is two events: the market reaches the offer's price, then the offer fills. EPL2f models the first on market
data alone, then the second on Ben's offers. Scratch evidence (post-hoc, `C:\dev\coffer-reports\2026-12-04-fillcal\reach\`):
- **Per-hour reach.** Target: the hour's extreme 5m average reached a level beyond the hour's average. Data: Ben's
  184 items, 4.5M item-hour-levels, fitted before 2026-10-15 and scored after.
  - Item-local excursions (trailing 72h before placement, ≥ 12 hours, shrunk to the EPL2d cell with k = 12) score
    Brier .106 against the EPL2d cell's .127. The item-clustered interval is below zero, in every price class, side
    and depth.
  - A calibration step on top adds nothing material.
- **Hours combine as a max.** Realised reach persists from hour to hour. The max over hours beats both independence
  (EF1) and a persistence chain at every rest length measured, 1–12h.
- **Conversion is not yet measured cleanly.** 1h windows skip the placement hour and run past a cancel. It is
  re-measured on 5m data over each offer's exact resting span.
- **5m coverage.** About a third of 5m buckets were missing: routine reads fetch only the newest buckets. The API
  serves old /5m, and `backfill-archive.mjs --grain 5m` repairs the holes (run 2026-12-04).

**Pre-registered confirmation (fixed 2026-12-04, before the run).** It runs on items never in Ben's offers: a seeded
random 150 from EPL2d's universe. Their hours from 2026-10-15 on are scored with the settings above unchanged.
- Confirmed iff the per-hour Brier of the reach source minus the EPL2d cell's has an item-clustered 95% interval below
  zero (2,000 draws, seed 20261204).
- Reported beside it, deciding nothing: the max-vs-independence result on the same items.
- Confirmed → the reach part ships as specified. Not confirmed → EPL2e keeps max-hour on the EPL2d cell.

**Result (run once 2026-12-04, after the 5m backfill): CONFIRMED.** On 148 scored items (1.53M item-hours), the
reach source scored Brier .127 against the cell's .157. ΔBrier was −.029, interval [−.034, −.025]. Mean reach was
25.5% predicted, 24.6% real; the cell predicted 28.4%. Reported only: reach × max beat cell × max at every rest length
from 1h to 24h, and independence lost from 3h on. Output: `reach\confirm-result.txt` in the scratch folder.

**Built 2026-12-04.**
- `pipeline/lib/market/reachfill.mjs` (pure): item-local excursions, per-hour reach, exposure reach (the max).
  Its per-hour reach equals the confirmation's formula on every row of a re-drawn sample (the universe had grown by
  one item, so the sample differs; `reach\parity.txt` in the scratch folder).
- Conversion: none, chosen post-hoc on Ben's offers (refit on the backfilled 5m). On rests of 1h or more, reach used
  as the fill probability had the lowest Brier in each of three splits, near calibrated (39–44% predicted vs 33–42%
  real); its edge over max-hour cleared zero in one split, and it was worse on band buys in two. On sub-hour rests it
  over-predicts (39–42% vs 26–27%); a soft form with a conversion rate did better in two splits and is not built. EPL2e's 24h rests are in the 1h-plus regime; it keeps strict and EF1 as bounds.
- `expectedfill.mjs` and `fillmodel.mjs` stay byte-identical: frozen EPL2b imports them, and
  `pipeline/.cache/fill-model.json` is never rewritten (its sha256 is frozen into EPL2b).

### EPL2b — the exit side, relative and conditional (Ben 2026-11-30; runs whatever EPL2 finds)

**Reading note (2026-12-04, code frozen):** the secondary's `expectedRoundTrip` over-counts fills on rests of 8h or
more (EPL2e's fill-model evidence), so a "not fill-fragile" result there is optimistic. Read the strict primary
first.

Anchor: **Masori body 52,700,001→54,805,601** (2026-11-30). `verify-pick` said NOT NOW because the ask printed on 2 of
13 peak-window days. The 14-day window started at a trough of a ~45–59m oscillation that has run since 10-22. Both
the k/14 count and an absolute "bid touched → ask within H" count measure the window's phase, not the exit.

- **v2, archive-replayed (Ben 2026-11-30; replaces logged picks, which only see what today's gates pass and
  grew too slowly). Reviewed as a spec 2026-11-30; the primary is a decision test, not a rank correlation (a
  correlation of net against a predictor built from the same net rewards the pair's own margin).**
- **Decides:** `askNeverReached`, the hard all-day FAIL (k ≤ 1 of n ≥ 10). `askRarelyReached` (peak window, a WARN)
  is out of scope and stays as it is.
- **Pairs:** EPL2's universe and grid (≥20k/d low-side volume in the 14 days before each 30-day block; origins at
  01/07/13/19 fixed UTC−8 on a 72h grid anchored at 09-30; production-falling origins excluded). Bid = EPL2's band
  proxy (the min avgLow of the last two readable buckets); ask = its mirror (the max avgHigh of the same two);
  admitted only if ask ≥ breakEven(bid). The pre era starts at the first 30-day block whose 14-day volume window is
  inside the archive (07-02).
- **Policies, from data before the origin:** P0 = place every admitted pair. A = place iff k ≥ 2 or n < 10, with k/n
  from production (`recencySplit(windowStats(series, { wStart: 0, wEnd: 0, now }).days, 'ask', ask)` fullHit/fullN, on
  production's local daylight-time days: the script pins TZ America/Los_Angeles; the grid stays fixed UTC−8).
  B = place iff E[net] > 0: the pair's bid and ask as % offsets from the 7-day median of hourly mids (mid = (avgHigh +
  avgLow)/2 where both printed, else no mid), replayed at every prior day's h−1, h and h+1 within the trailing 60 days
  whose window ends by t, each replay re-reading its own 7-day median; unfilled = 0. Fewer than 10 distinct replay
  days with a fill → B takes A's decision (the pair stays, counted per k bin). E[net] is recomputed per horizon.
- **Outcome per pair:** net % of the bid after tax: unfilled = 0; filled (strict, volume ≥ 1, within 24h) → the ask
  reached (strict, volume ≥ 1) within H = 72h, else the median24 bail. 24h and 168h are sign checks on the pairs
  covered at all three horizons.
- **Primary:** B − A = mean over pairs of net × (1[B] − 1[A]), printed with its two cell contributions (rescue: A
  refuses, B places; veto: A places, B refuses), each with an interval. Interval = the wider of item-cluster and a
  moving-block bootstrap over grid steps with blocks of ⌈(24 + H)/72⌉ steps; 4,000 draws, seed 20261130; the 2.5–97.5
  percentile interval. **Win:** B − A > 0 and B − P0 > 0, both intervals above zero in both eras, the 24h/168h points
  of the same sign. A win carried by the veto cell ships B only as a WARN beside the old count (EPL3b), never as a
  FAIL wider than today's without Ben. Veto-carried = the rescue cell's interval includes zero in either era.
- **UNDERPOWERED:** fewer than 15 non-overlapping H = 72 blocks (2 grid steps) in an era, or fewer than 10 of them
  holding a disagreement pair. Pairs belong to the era of their origin. The pre era has exactly 15 and can never grow,
  so an underpowered pre era makes the primary null at the first run. The post era is powered from the archive end printed as POWERED_FROM (about
  2026-12-31); one re-run then, and if still underpowered the primary is null and the gate-validity line alone decides.
- **Gate validity (decides `askNeverReached` whatever B does):** the refused cohort's (k ≤ 1, n ≥ 10) mean net per pair,
  same interval and power rule (blocks holding a refused pair). Interval wholly below zero in both eras → the FAIL
  stays; wholly above zero in both → the FAIL is deleted; otherwise it stays as it is (Ben's two-tier rule, 2026-11-30).
  **Population check:** if the proxy's k ≤ 1 share of admitted pairs is under half the production share, the
  gate-validity line is descriptive and decides nothing. Production share = the screen band/churn rows in
  `suggestions.jsonl` and `pipeline/suggestions-archive/*.jsonl` (one row per item-day, estSell < 1m) whose `estSell`
  has k ≤ 1 of n ≥ 10 by the same call on the 1h archive at the row's ts; computed and printed at the freeze.
- **Descriptive:** P0's own EV; the refused cohort vs the passed cohort; the k histograms (proxy vs production); the
  fallback share per k bin; a price-band split (<1k, 1k–100k, 100k–1m) and an item-equal-weight primary; EV per
  slot-hour; the share of E[net] replays from the other era; a big-ticket cell (bid ≥ 1m, no volume floor, the Masori
  class), which decides nothing.
- Known sensitivity: EPL2's own exit (p25 of 14 daily highs) is an absolute count of the kind this chunk tests.

### EPL2d — a fill model for hourly replays (Ben 2026-11-30; before the EPL2b freeze)

Every replay treats an hour's average as its extreme, so a resting order fills only when the average crosses it.
Ben's resting offers filled on 19–33% of the occasions the average never reached his price (trade-log check
2026-11-30), so replays under-count fills. EPL2d estimates, per hour, the chance that real trades reached a level
beyond the hour's average.

- **Calibration (`pipeline/lib/market/fillmodel.mjs`, pure):** hours whose twelve 5m market-wide buckets are all
  archived with rows; per item-hour and side, the excursion x = (avgLow₁ₕ − min 5m avgLow) / avgLow₁ₕ for the low side,
  and the mirror for the high side (sides needing ≥ 1 unit). Cells: price class (<10k, 10k–1m, ≥1m) × the side's
  hourly volume quintile within the class × the hour's gap tercile ((avgHigh − avgLow)/mid); a cell under 200 hours
  falls back to class × volume, then class. P(fill at distance d past the average) = the cell's share of hours with
  x > d; a level the average crosses → 1. 5m minima are averages too, so the model is a lower bound.
- **Universe:** items with whole-archive low-side volume ≥ 280k or a ≥1m price (a superset of EPL2's), plus every
  item in Ben's offers.
- **Coverage check (descriptive):** per class, covered hours' median volume and gap beside all hours'.
- **Validation (pre-registered, frozen before the run; amended pre-data after code review):** Ben's resting closed
  offers (no fill within 5 minutes) with ≥ 1 resting 1h bucket (start ≥ placement, before the first fill or close).
  P(fill) = 1 − Π(1 − p_h); outcome = any fill before close. Comparators: strict (an average crossed), touch (met or
  crossed), and a distance-blind model (each hour's P(x > 0) wherever the average did not cross). **Win:** the model's
  Brier below strict's and touch's with paired intervals below zero; among offers no average reached, the AUC interval
  above 0.5 and the AUC(model) − AUC(blind) interval above zero; any of these failing → null; an interval missing
  with none failing → INSUFFICIENT DATA. Intervals: the wider of offer-day and item clusters, 4,000 draws, seed 20261130. Win → the
  harness gains an expected-fill mode and EPL2b registers it as a secondary before its freeze. Null → one BACKLOG
  line; the strict rule stays. Disclosed: the trade-log diagnostic already showed non-strict offers filling, so the
  Brier condition is close to assured; the two AUC conditions carry the test.
- **Not used by** EPL2 or EPL2c except as a labelled POST-HOC comparison.
- **Result (run 2026-11-30 at FROZEN-AT 406e681, verdict WIN):** run `join-fill-model.mjs` for the numbers. A
  POST-HOC check (decides nothing): resting duration alone does not predict fills, and the model ranks within one-hour
  offers as well as overall. Next: an expected-fill mode in a NEW module beside `placement.mjs` (editing the harness
  would break EPL2c's dependency freeze), then EPL2b registers it as a secondary before its freeze.

### Build plan: EF1 (expected-fill module) then EPL2b (Ben 2026-11-30; reviewed 2026-11-30)

**Where it sits.** Pipeline only: no `js/`, scan, verify-pick or app change, no APP_VERSION. Nothing live changes until
EPL3b, which needs EPL2b's verdict and Ben. Sequence: EF1 → EPL2b → review rounds → freeze → the run at POWERED_FROM
(about 2026-12-31). EPL2 ran 2026-12-02 (result above); EPL2c deferred (status line).
- **Files in EPL2b's, EPL2c's or EPL2d's DEPS** (`placement.mjs`, `frozen.mjs`, `fillmodel.mjs`, `cluster-ci.mjs`,
  `windowread.mjs`, `quotecore.js`, …) **may change on main after 12-02** (PLAN-BIG-TICKET ruling 5) only because
  those runs execute from a worktree (next bullet). `join-entry-placement.mjs` is not edited or deleted before EPL2b's
  verdict.
- **Frozen runs execute from a worktree:** `git worktree add <tmp> <the commit that writes the FROZEN-AT sha>` (the FROZEN-AT commit itself still holds the placeholder and refuses), then the script there with `--db
  <main checkout>/pipeline/.market-archive.sqlite` (EPL2b also `--model <main checkout>/pipeline/.cache/fill-model.json`),
  so later edits to shared modules cannot block or change a frozen test. The printed FROZEN-AT line is the proof and
  must read "matches" with no changed dependencies. Applies to EPL2c too, and to any EPL2 re-run (its `frozenCheck`
  sees only its own file, so nothing else would refuse). A refusal for changed dependencies prints
  this command.
- A provisional entry `ask-never-reached` (verify-pick.mjs, decide-by 2027-01-31) carries the run: pass test = EPL2b's
  verdict line (B win → EPL3b; gate validity keep/delete; still underpowered after its one re-run → gate validity
  alone). No chore: it is a one-off run.

**EF1 — `pipeline/lib/market/expectedfill.mjs` (pure).**
- `loadFillModel(path)` → { model, sha256, frozen } or null when missing.
- `fillCurve(model, series, from, level, { side, windowH })`: per 1h bucket in (from, from + windowH], the chance the
  order first fills there, P_k = p_k · Π_{j<k}(1 − p_j), p_k = `fillProb` (missing bucket → 0); and pNone.
- `expectedRoundTrip(model, series, t, { legs, bail, clampBE, cover, nowSec })`: `scoreRoundTrip`'s contract (asOf
  assertion, clampBE mirrored exactly). E[net] = Σ_k P_k · [Σ_m Q_{m|k} · net(exit at the ask) + Q_{none|k} ·
  net(median24 bail from k)], fills at the order's own price, unfilled → 0. Censored iff probability mass reaches a
  bucket past lastSeen(nowSec) in either leg, or a fill bucket with mass has no bail print; with cover, also when
  t + both windows is not seen. Returns { status, eNet, eNetFrac, pFill, pExitGivenFill }.
- **Equivalence (the correctness anchor):** with the real `fillProb` on { cuts: {}, cells: {} } (cross → 1, else 0),
  `expectedRoundTrip` equals `scoreRoundTrip` on every `placement.test.mjs` round-trip fixture with strict: true,
  minVol 1, in both cover modes, and on `fixtures/placement-item-day.json`. Touch-rule and minVol ≠ 1 fixtures are out
  of scope. Plus hand-computed two-bucket and censoring cases. `pipeline/test/expectedfill.test.mjs`.
- Hours are treated as independent (EPL2d validated that over hours, not 72–168h windows): disclosed, and the mean
  P(exit | fill) is printed beside the strict exit rate.

**EPL2b — `pipeline/commands/join-exit-placement.mjs` (the registered rule above, built as written).**
- Imports EPL2's frozen helpers (`dailyTable`, `blockVolume`, `regimeAt`, `levelsAt`, `dayIdx`, `dayStartTs`,
  `ERA_DAY`, `CFG`). A pair exists only where `levelsAt` is non-null and the two buckets' max avgHigh exists
  (else counted). Pre era from the 07-02 block. TZ America/Los_Angeles is set in `main` and the selftest (it also
  governs `regimeAt`, so the universe matches EPL2's as run on Ben's machine).
- A: `recencySplit(windowStats(the 365 1h rows before hour(t), with `timestamp`, { wStart: 0, wEnd: 0, now: new
  Date(t * 1000) }).days, 'ask', ask)` fullHit/fullN (verify-pick's call, 14 nights).
- B: a rolling 7-day median of hourly mids per item-hour (≥ 84 mids, else no reference); replays at h−1/h/h+1 on every
  prior fixed-UTC−8 day within 60 days, levels = each replay's own median × the pair's offsets, rounded to whole gp,
  scored strict by `scoreRoundTrip` with nowSec t and cover (censored replays dropped; H = 168 needs 192h before t);
  fewer than 10 fill days → A's call.
- **Secondary (EPL2d):** the policies are unchanged; only each pair's outcome becomes `expectedRoundTrip`'s eNetFrac.
  Fill-fragile = the expected-fill B − A point at H = 72 is ≤ 0 in either era. A missing model, or one whose sha256
  differs from the frozen value, prints SECONDARY NOT RUN and counts as fill-fragile. Fill-fragile never creates or
  removes a win; it makes EPL3b wait for Ben. Gate validity has no secondary (strict counting only makes a deletion
  harder). The model was calibrated on the outcome hours; it sets outcomes, never decisions.
- Statistics, power, gate validity, population check and descriptive lines as specified; intervals = the wider of
  item-cluster and a moving-block bootstrap over grid steps (block ⌈(24 + H)/72⌉), 4,000 draws, seed 20261130. While
  the post era is underpowered no post-era number is printed or saved.
- Frozen into the header before the freeze: the production share (a `--production-share` mode computes it from
  `suggestions.jsonl` + `pipeline/suggestions-archive/*.jsonl`) and the fill model's sha256.
- Freeze: DEPS = the static import closure, asserted equal by the selftest. Selftest: a synthetic market with every
  expectation hand-computed; a synthetic `--db` run before review.
- Docs: README entries (terse, with the bytes trimmed from named stale text in the same commit), CHANGELOG, this plan's
  status; no `@ask` (EPL2d precedent), the registry via `build-registry.mjs --write`.

### EPL2c — the reverse-flip mirror (Ben 2026-11-30; replaces a separate reverse study)

Ben: the never-rebought keep sells beating holding (2026-11-30) were "sheer luck": big-ticket gear slid broadly
from July. So the cell scores timing relative to the class, not the market.

- **Arms, paired by origin:** CUR = the lane's own rule (sell at the 2h band top, rebuy at the band floor, the 3%
  swing floor), reconstructed as in `reverse-gate-study.mjs`; REL = sell when the median of the last 3 readable
  hourly mids ≥ 1.05 × the trailing 7-day median mid (reference frozen at origin), list at that level, filled by a
  later avgHigh > S with volume ≥ 1 within 24h; rebuy bid 7% under the reference, within 14 days, else a forced
  rebuy at the median hourly mid of the final 24h. One primary cell; other k, j, H descriptive only.
- **Outcome:** r = (S − tax(S) − P_rebuy) / S, which already is the cycle against holding. r_adj = r + R_basket,
  where R_basket is the leave-one-out equal-weight return of the ≥1m low-limit gear basket's daily median mid from
  the sell fill to the rebuy (a broad slide then earns nothing). r_adj decides; r is shown beside it.
- **Universe:** ≥1m low-limit gear, `owned-items.json` keeps as a stratum; Ben's 10 real keep sells as a descriptive
  different-source check.
- **Win:** REL − CUR on r_adj > 0, interval (wider of day-cluster and 14-day moving-block) excluding zero in both
  eras. UNDERPOWERED (fewer than 8 independent 14-day blocks in an era) counts as null for the lane.
  Win → it sets the reverse lane's rule and rebuy depth (7%, never the best depth found after the fact).
  Null → the lane is deleted at its decide-by. The gate is retired only if REL on gate-rejected shapes ≥ REL on
  passed shapes in both eras. The `reverse-flip-gates` provisional pass test is amended to this in the same commit.
- **Amended pre-data (2026-11-30):** CUR needs the 5m archive (from 07-09), so the pre era spans 5 blocks at most;
  the 8-block count applies to the post era only (both intervals still exclude zero). A win also needs REL's own
  r_adj above zero (beats holding). No post-era number is shown while underpowered (powered from an archive end of 2027-02-03).
  Built as `pipeline/commands/join-reverse-placement.mjs`.

### EPL3b — act on the exit check (opens on EPL2b's result: a B win or a gate-validity verdict)

- A B win replaces the old count: as a FAIL, unless the win is veto-carried or gate validity deletes the FAIL, in
  which case B ships as a WARN beside it first. Without a B win, gate validity alone acts on `askNeverReached`
  (delete, or it stays). ≥1m items keep the old rule unless the big-ticket cell's matching point estimate (B − A; for a
  deletion, the refused-cohort mean) has the same sign in both eras.
- **Verification:** fixtures for an oscillation longer than the 7-day median (the Masori ~5-week cycle) and a
  trending series; the Masori pair hand-checked.

### EPL3 — change the quoted bid (CLOSED: EPL2 null, 2026-12-02)

- One bid convention for patient picks, derived in one place, used by the screen and the quote.
- Resolve the conflict with `fadingBidAboveTodaysLow` explicitly (a deep bid under today's low on a fading
  cushion). Ship as a shown comparison first: today's bid beside the deep bid, with both fill rates.
- Verification is written when EPL2's shape is known.

### EPL4 — the price card: measured fill rates by placement zone (Ben 2026-12-05; cut down after two reviews)

**Why.** SZF6b found no ranking beat net × size, and post-hoc the reason was the input: net/u is measured at Ben's bid
against the 24h median ask, so a deep bid scores high because it never fills (era 1 median net 853/u never-filled vs
86/u sold). The ranking needs a fill probability at the level actually quoted.

**What two reviews ruled out (2026-12-05).** A replay predictor: `levelvol.timeToFill` already is one and FAILED SZF5
(C 0.62 vs 0.70), and a replay-picked level scored by a replay wins by construction (EPL2's post-hoc p25 "win"). A
fitted per-depth model with a Brier gate: era 2 is too thin (no large cell reaches 15 units on 8 items) and calibration
shifts by era, so it would declare nearly every cell dead. Depth has not paid anyway (band 58% vs deep 31%; EPL2 p25
null), so the candidate levels collapse to live, band and frontier.

**EPC1 — the rate table (decides now; parameter-free; pinned before it runs).** A `join-*` command (`@ask` tag) over
`campaigns.mjs`. Unit: a campaign's FIRST offer (a deep bid repriced up and then filled is not a deep fill). Outcome:
complete within H = 24h, every class; a cancel or reprice before completion is a failure (what the gp records: Ben pulls
offers that are not filling, median about 0.5h), with the censored (pulled before 24h) share printed; t = median time to complete among offers that completed, floored at 5 min (the
archive grain). Zone as of
placement, from the 5m archive with own fills subtracted: a buy reads live = the last avgLow print within 1h and band =
the 2h avgLow minimum; a sell, avgHigh and the 2h maximum; zones through-live, live-to-band, beyond-band, a level in two
zones taking the shallower; no print within 1h → excluded, counted. Cells: class (churn <100k, mid, large ≥
`BIG_TICKET_GP`) × side × zone, both eras pooled, item-clustered interval, each era's rate printed beside it. A cell under
15 units on 8 items prints `thin` and takes the same side × zone pooled over classes, rate and t together; still thin → no rate, excluded and counted.
The ordering (shallower completes more) is checked per era; an era that reverses it is printed, never hidden. Era 2's
crude rates were seen by the 2026-12-05 review: PRIOR LOOK. A cancel then a re-place within REPRICE_GAP at the SAME
price, item and side is one unit (a relist, not a pull), completing if that chain completes within 24h of the first
placement; a different price still fails it; the stitched count is printed (definition set after run 1 was seen, from
Ben's 2026-12-05 relist ruling). Behaviour boundary: offers placed on or
after 2026-12-05 08:00 UTC (Ben began leaving bids resting longer) are a separate descriptive group, never pooled.

**EPC2 — surfacing.** validate-item prints the zone and its rate on its own labelled line, apart from the frontier table (speed is its own
signal, 84fa945): `completes before pulled ~X% (n)` for the default bid and ask: the rate is Ben's
realised one, not the market's 24h fill.
No default level changes on its own (EPL3 stays closed). `provisional.json` entry `price-card` (decide-by 2027-03-31):
EPC3 fail, or the ordering reversed in both eras, deletes this line and the table.

**EPC3 — SZF6b2 (frozen).** SZF6b's frame and units (merged positions). Each position's zones come from its earliest
campaign's first offer: the bid zone from its bid, the ask zone from SZF6b's askEst (median avgHigh of the prior 24h)
against the placement-time sell-side live and band. (e) = netMargin(bid, askEst) × P_bid × P_ask × size ÷ (t_bid + t_ask), a ranking score whose order is what Spearman
reads (it does not mirror SZF6b's hours term by term). Rates and t are pooled-era
as in EPC1, recomputed leave-one-item-out with the floor and fallback applied after the item is removed. Against the
current scan rank (d) and net × size: pass → a side-by-side on one saved scan, then the scan ranks on (e) and the
screen's reach-fraction P (`js/estimators/families.mjs`) retires from the pipeline rank (one P, not two); fail → the
scan rank stays. SZF6b's unit and row builders move to a lib first,
with their tests (SZF6b2 reuses them); then `join-rank-outcomes.mjs` is deleted at SZF6b2's freeze. **Per-signal check (Ben 2026-12-06; descriptive, the pass rule unchanged):** beside (e), SZF6b2 prints each factor's own Spearman (netMargin, P_bid, P_ask, 1/(t_bid + t_ask), size) and (e) with each factor dropped in turn, plus (e) with askEst swapped for the placement-time sell-side band; a factor whose drop does not lower the Spearman is named, and its removal is a separate owner call.

**Retires.** At EPC3 pass: the pipeline rank's reach-fraction P. EPL1-R's WARN goes if the beyond-band rate says the
same thing. If the ordering fails in both eras, the table and its line are deleted.

**Honesty.** A buy "through-live" blends bids at live (~41%) with bids >1% above it (~80%). Pooled rates hide an item's own soft day (the boots); only items and levels Ben chose; era-2 rates differ
from era 1 (churn through-live completions fell sharply), so the pooled number is a blend, printed with both parts.

**Held-out check (open measurement, 2026-12-07; `coffer-reports/2026-12-07-price-card/`).** Leave-one-item-out, the
card ranks completions and is calibrated against a flat side rate; class adds nothing over side × zone; a card built on
era 1 over-predicts era 2's middle zones, and on offers from the behaviour boundary its edge over the flat rate is not
clear while a 7-day touch count ranks better. Reading: the zone is an ordering, its level is era-bound, and market touch
is a second signal inside a zone. It does not replace EPC3.

## Encoding boundary

Encode: the trailing-low premium on the PASS line (EPL1-R; placement dropped by EPL2). Stays judgment: how many small bids to run, sizing, and
whether to skip a warned pick. Retire: nothing (EPL3 closed); EPL4 lists its own.

## Bookkeeping

Per chunk: README entry for the new command (EPL2, EPL2e), `@ask` tag, SKILL `version:` bump (EPL1-R). EPL1-R's
helper lives in `js/windowread.mjs`, a shared module: run the app before calling it done; `APP_VERSION` only if
the app's output changes (pipeline and skills otherwise), `lint-budget.mjs --bless` only after trimming.

## Honesty

p50 and p25 are placeholders, and so are EPL1-R's half-net threshold and every W. The robe anchor is one item on
one morning, and its "12h low" came off a calendar-day table (the flaw EPL1-R and EPL2e correct). n=5 flips on one afternoon prompted this and is no evidence about the rate. The
scratch numbers above were tried two ways and are a reason to register a test, nothing more.

## Verification of the whole

EPL1-R changes no PASS or FAIL. EPL2 produced the null; EPL3 is closed unless EPL2e wins. EPL4 decides on its pooled table now; its ranking test is SZF6b2. EPL2b likewise
produces its own line; Ben decides EPL3b from it. EPL2c decides the reverse lane at its decide-by.
