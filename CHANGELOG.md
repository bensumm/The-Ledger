# CHANGELOG — The Coffer / The-Ledger

Deep per-version writeups (rationale, superseded approaches, the "why" behind each shipped
change) live here. `CLAUDE.md` keeps only a one-line load-bearing pointer per entry where one is still needed (its
"Done (recent)" section has since been removed — this file plus `git log` is the record) — the "do not rebuild this" signal — and points here for the full story.
Moved out of `CLAUDE.md` by PLAN.md chunk K3 (2026-07-04). Newest entries at the top of the
recent block; the ordering below preserves the original CLAUDE.md sequence.

For anything older or not captured here, the commit history + `git show <sha>` is canonical.


## 2026-12-28 — Verify warns on 5m+ picks around a major game update (pipeline-only)
A 5m+ bid from 8 days before to 7 days after an update in `strategy-forward.json` now carries an `entry:` warning naming it, on the scan digest, `--scan`
and hand checks (`nearGameUpdate`; never a gate, bonds skipped). Replayed on 5-120m items trading 10+ a day (Masori body and Venator ring left out),
June to December 2026: buys near four updates earned about half a point of the price less per slot-day than buys in quiet weeks (a quarter point without
the October raid). The days before are the firm half; the days after lost clearly only in June and October, and the warning says so. Masori body and
Venator ring did about the same near updates as away from them. Four updates, two overlapping, so it is on trial (`near-game-update`), each side scored
apart. The calendar is kept by hand; the scan's Swing block already says when it holds no future update. A bulk size cap was tested in the same study
and not built: the owner's own large lots did not lose.

## v0.79.0 — 2026-12-28 — Cutting is no longer the default under break-even, at any price up to 100m
An underwater lot of a bulk or cheap item now reads **HOLD — wait** where it read CUT or CUT-CANDIDATE: keep the ask at or over break-even, break-even
from day 7, and from day 14 selling is a fair option. This was the rule for 5-100m items since v0.77.0. Fourteen-month replay on liquid bulk items, lots
at the price card's size, k gp per slot-day (slow / fast sales): 100k-5m waiting 52/60 against cutting 29/51 in calm weeks. Under 100k cutting was a
little ahead in calm weeks (29/44 against 23/29) and behind around updates (-8/4 against 21/27), neither clear, so waiting there is a trial
(`cheap-wait`). The 100k-5m lead is clear only on slow sales, and around updates the two are level (-10/-4 against -23/2). Items under 5m trading less than
50m gp a day were not in the replay and wait too. These lots no longer raise an UNDERWATER headline. The cost is time: the average hold went from about 17 hours to 3 days at 100k-5m. The first ask, the bid ceiling and the cooling step stay 5-100m only.
Still cut by the old rules: over 100m, bonds, under 10 trades a day on the thinner side, and a lot at or under its declared abort. LIST-TO-CLEAR in profit is
unchanged. The replay's cut rule approximates the tool's.

## 2026-12-28 — Cash reading ignores another account's bank (pipeline-only)
RuneLite's coin exports name no account, so a second account opening its bank overwrote the cash figure (200m read as 390k). The profile file keeps each
account's last-seen bank; `bankOwner` matches the bank export's item ids against those (owner 0.93, next account 0.18 when measured). Another account's file
is never taken as cash, on a rise or after the 24h hold, and the holdings check skips it. The trading account's own save is now taken at once, drops
included. No clear match keeps the old rule. Limit: the inventory file cannot be attributed, so another account's carried coins can still count
until the trading account's next save, when that account logs in without opening its bank.

## v0.78.0 — 2026-12-28 — 5–100m: first ask at what buyers usually pay, and a lower-the-bid line (on trial)
An unlisted 5–100m lot under a week old lists at the usual buyer price (lower of the 24h median and the last 5 buyer readings, own fills out), never
under break-even; it was the band top. A declared plan, a Swing plan, a cut or an own ask outranks it. A wholly unfilled 5–100m bid that no longer meets
the scan's 5m+ minimum prints `lower to X`; never a raise. Fourteen-month replay of this exact rule set, every bid counted, k gp per slot-day, slow to fast sales,
old → new with the new minimum: calm weeks 38/71 → 73/154 (clear of zero), around major updates 14/44 → 34/109 (clear on fast sales only). March–June
ran from a loss to a gain (-30/-4 → -23/50). Average hold 2.8 → 1.1 days. A 215m, 8-slot account at 5–100m, orders in random order: 0.24/0.50m → 0.39/0.76m a day
(clear); ordered by estimated profit rate 0.27/0.47m → 0.40/0.68m (clear on fast sales only). Fill rule (Ben): a trade past the offer's price means it filled, so
a 5m bar averaging past the price gives at least one unit. Counting sales with only half of the odd units still leaves calm weeks clear (30/59 → 58/132).
Left out, judged on stricter fill counts: a two-hourly ask-lowering rule on every lot, a 12-hour step in place of the cooling step, an adaptive ask under 5m.
Part of that set: a 2h breakup keeps its list-high price and an ask never goes under the live instasell (each a small gain), and a bid moves only in
steps of 0.25% or more (a small cost at most, a little over half the nudges gone).
The app only takes the number when given one, so its reads do not change. Trial `big-ticket-first-ask`.

## 2026-12-28 — Expected-profit minimum by price (pipeline-only)
`EXPECT_BANDS`: 2% under 100k, 1% from 100k to 5m, 0.5% and 200k per item from 5m (was 0.5% everywhere and 100k from 5m). Replay, calm weeks, k gp per
slot-day, slow to fast sales, old → new: 100k–5m 43/51 → 52/60 (clear, also around updates); under 100k 8/14 → 23/29 (best estimate, borderline); 5–100m
38/71 → 51/93 (borderline). On their own the new bars do not clearly beat the old ones in a 215m, 8-slot account. A higher percentage at 5–100m earned
less, and a bar on estimated profit per slot-day did no better in the account.

## 2026-12-28 — The scan's expected profit reads at the price buyers usually pay (pipeline-only)
The scan took a pick's profit at the price card's ask, a level near the top of the day's range. Over 14 months that sat 2.5–2.7% from what buyers paid
over the next 24h, and 4.7% above it after a fall. `buyerPrice` is the lower of the last 24h's median instabuy and the median of the last 5
readings (5m rows with buyer trades), so it falls at the item's own pace and a spike cannot raise it. Price-card picks, calm weeks, k gp per slot-day after
tax, slow to fast sale rule:

| Item price | No minimum | 0.5% at the 24h median | 0.5% at `buyerPrice` |
| --- | --- | --- | --- |
| 5–100m | 21–66 | 42–91 | 54–100 |
| 100k–5m | −8–7 | 7–25 | 33–52 |
| under 100k | −24 to −9 | −21 to −1 | 1–25 |

- **Minimum (provisional `expected-profit-minimum`).** 0.5% of the bid, plus 100k per item at 5m and up. Rows under it are not picks. Eighteen price
  definitions on already-searched months, so expect less. The table is the 0.5% part alone; with the 100k part 5–100m reads 63–113 on fewer picks.
  Around major updates picks past the minimum did not beat the rest at 100k–5m (−95 to −84 against −74 to −65, inside the noise). Churn rows under 1.5%
  at the ask and items over 100m were not in the replay. A gp-per-order minimum made bulk worse. Not built.
- The digest prices every rated row before choosing its rows, so a failed row no longer uses a slot. `verify-pick --scan` applies the minimum at each row's own
  screen pair, so the two can differ, and a hand pair gets a warning. `read-rows screen --drops --item` says why a rated row is not in the digest. Expected profit never exceeds what the pair's own ask pays. Rank order is unchanged (net × P(fill) ÷ TTF).
- `pipeline/.expect-log.jsonl` keeps both profits for the rows with a price card, passed or not, from one full (`--mode all`) scan per 4h, for the forward check.

## 2026-12-27 — v0.77.0: an underwater 5–100m item is waited out for two weeks, not cut
`momVerdict` told a held lot to sell on a 2h breakdown (CUT) and after an hour under break-even through a busy window (CUT-CANDIDATE).
Replayed on 5m data, 2025-11 to 2026-12, 5–100m items, gp per slot-day after tax against "break-even ask from day 7, then wait". Every sale is an
ask at the instabuy, stepped down hourly, as the tool lists it. (A first run sold at the instasell and overstated the loss from cutting; review caught it.)

| Rule, calm weeks | Halfway bids | Scan-card bids |
| --- | --- | --- |
| 2h break → sell | −13k (−25 to −2) | −67k (−83 to −52) |
| Persistence → sell | −47k (−62 to −32) | −422k (−456 to −390) |
| Sell on day 14 if still under | +5k (1 to 9) | +9k (2 to 16) |
| Cooling ask cut while under | +4k (−2 to 10) | −2k (−7 to 3) |
| Cooling ask cut and day-14 sale | +10k (4 to 17) | +8k (1 to 15) |

Around major updates the cuts lost too (the breakdown cut on halfway bids within noise) and the day-14 sale showed no gain. Seventeen rules on the same
months, so the small gains are leads.
- **`waitRead` (js/quotecore.js) → `HOLD — wait`.** Unit cost 5–100m, at least 10 trades in the last day on the thinner side (the replay needed 25 a day over 14 days), not a bond, under break-even. Keep the
  listed ask in week one, break-even from day 7, then `WATCH — sell or hold` from day 14. A declared abort level puts the cut matrix back, also after the plan lapses.
  Lots outside the band and breakdowns in profit are unchanged: not measured.
- **Cooling (provisional `cooling-ask`).** Last 12h mid more than 1% under the prior 48h: lower the ask to the 24h instabuy 85th percentile, never under break-even, never
  raised. Slot-days per filled bid (unfilled bid days included, so not a hold time) 9.0 → 6.6 and 6.1 → 3.8. The control that lowers it whenever the lot is under break-even did about as well (+3k, −4k; 6.4 and 3.5 days),
  so the gain may be the lower ask and not the cooling signal; the pass test compares them. A quiet trigger (12h buyer volume under half of normal) fired on
  1–2% of checks and moved nothing. Not built.
- The app does not read declared plans, so its cards cannot apply the abort level. A declared Swing plan keeps its own day-7 or day-14 exit.

## 2026-12-26 — Own-bid stop note, buyers-under-break-even warning, phone fills in the book (pipeline-only, no APP_VERSION bump)
A resting own bid floors the instasell, so a stop set on a lower instasell never triggers until the whole bid has filled. That stop was
suggested twice (Vial of blood, Hydra bones) with the BT22 note already on screen. The bid side of the note
(`OWN_BID_BLIND`, `lib/thesis/ownfill.mjs`) now says so on verify-pick `--why`, read-window-range, quote and watch. No verdict
changes: declared abort levels on held lots already compare against the instabuy.
- **`buyersUnderBreakEven` (verify-pick, a warning, provisional `buyers-under-be`).** Warns when a bulk item (4h limit of 1,000 or more) had a
  last-hour median instabuy under the bid's break-even. Replay: 11 bulk items, 58 days, each trade against its own item's mean: about −0.6% under
  break-even, +0.7% at or over it (day-block CI of the gap about −1.6 to −0.9pp; reruns move it by 0.1 to 0.2pp), the same sign in both halves. In-sample, so it never gates. It fired on half the replayed
  entries: a verify-outcomes read that uses clean passes as its reference group splits at 2026-12-26.
- **`read-book` prints the `likely filled` note under a slot** (`printfill.mjs`, finding B), as watch does: a phone fill was missed on the book
  read alone. Same limit as on watch: once any slot logs again, a slot whose own row is older stays unflagged.

## 2026-12-24 — Market archive keeps two years (pipeline-only, no APP_VERSION bump)
`ARCHIVE_RETAIN_DAYS` 365 → 730 (owner ruling). Older `/5m` history back to 2025-11-01 is being fetched for research,
and the daily prune would have deleted its first weeks. The bulk `/5m?timestamp=` endpoint answered single-date probes back to
2021-04, so accrual is not the only route to old windows; the archive header and README said it was.

## 2026-12-14 — CRD4: a sold keep's rebuy on the entry card (pipeline-only, no APP_VERSION bump)
PLAN-CARDS chunk CRD4 (Reverse as an entry-card plan). A keep sold and not yet rebought is now a Reverse plan, and the
entry card prices its rebuy on watch and quote:
- **Which sold keeps.** `plan-record.mjs reversePlans`: every declared cycle in `reverse-flip-state.json`
  (awaiting-rebuy or rebuy-armed), then any other item's short in `positions.json` `awaitingRebuy` (one plan per item,
  its oldest short leading, qty summed). A short a hold thesis marks `reverseFlip` is declared; any other short is
  inferred and prints the date it settles at break-even (the sync's `SHORT_MAX_AGE_DAYS` rule), never a past date (a
  REVIVEd or not-yet-synced short reads "past the settle"). A short sold after a declared cycle's sale leads and names
  the stale cycle instead of being absorbed by it. A short matching the cycle's own sale (price within 0.1%, within a day,
  either order) stays the cycle's.
- **Mis-declared cycle flag.** A declared cycle whose sale is the sell leg of a closed flip in `positions.json` (same
  item, price within 0.1%, filled within a day of that offer opening; not a keep round trip) prints `⚠ sale already
  realised as a flip <date>: check the cycle` on the card and its note, and the card withholds its kept figures. The 12-14 Armadyl crossbow cycle trips it (its 09-10
  sale closed a flip); the data is unchanged, Ben decides.
- **The card.** `rebuy: PLAN decides (Reverse, declared)` or `TODAY decides (undeclared sold keep)`, the sale and
  BE-rebuy, the declared rebuy bid if any, your resting bid if any; then `Reverse rungs` (band low, typical low, buy now
  on 1h, touch reach over rolling days), each with gp kept per unit = BE-rebuy − rung and `⚠ over BE-rebuy` when it is
  negative (at BE-rebuy: `+0`, no flag). Proof: pending EPL2c. Facts only: no rebuy price is proposed and nothing prompts timing. A sold
  keep's card replaces the Flip, Swing or override card on a bid or candidate for the same item.
- **Watch (backlog SM2, closed).** Sold keeps show with no lot or slot: the headline counts them, a `sold keep` line
  and the card print under the targets (or under the item's resting bid), and a one-line `▣ <item> sold keep: …` note
  (facts only: sale, BE-rebuy, days pending, the flag; no rung or kept figure, since it prints every loop pass) reaches
  `--brief` and the quiet run once per item. A keep not otherwise read costs one quote
  row. Books with no sold keep print byte-identical output (scratch-worktree A/B, `--brief` and verbose).
- **Quote.** A named sold keep (`quote "<item>"`) prints the card instead of the Flip card. `quote --positions`: the
  RF4 `Reverse-flip pending` block now lists every sold keep, each with its card in `reverseFlipCycleNotes`' `driftNote`
  slot (unfed since DT3); with the card present the head line folds to the tag and days pending. A keep not held this
  pass costs one quote row, so the live price now always shows. An undeclared short gets no `REBUY_STALE_DAYS` line.
- Provisional: `rebuy-card` (decide-by 2027-03-31, a placeholder): EPL2c's verdict is the gate; unreported by the date,
  realised kept at card-rung rebuys must be no worse than elsewhere; too few rebuys: Ben decides.


## 2026-12-14 — CRD3: the entry card, any playbook (pipeline-only, no APP_VERSION bump)
PLAN-CARDS chunk CRD3 (the entry card). `held-exit.mjs` (the card module) now also builds the one buy card, for every
resting bid and every candidate, the same way on watch (bids, bids on held or watched items, watched targets) and quote
(named items: each resting bid in `offers.json`, else the item as a candidate):
- **Who decides.** A declared override in force (`plan-record.mjs entryOverride`: a `declare-thesis.mjs bid`
  declaration, or a hold plan on an item not held; in date, abort unbroken) prints its price as the plan with no rungs,
  the 5m depth line on a big ticket, the price-card zone rate and the evidence line (deep bids measured worse). A Swing
  bid follows the Swing rule (`PLAN decides (Swing bid)`: the 24h low, exit B). Otherwise `TODAY decides` at the first
  Flip rung.
- **Rungs.** Flip: the card, band low, typical low (median rolling-day low), buy now; each with its paired exit, net per unit there, touch reach
  over 7 rolling days and `⚠ no margin` when the exit does not clear its BE. Swing (universe items): the 24h low on 5m
  with both exits listed from it. The card is the saved scan's own card row verbatim (`the scan's card (Nm ago)`)
  while the report is at most 30m old (read-rows' STALE rule); otherwise a `limit-sized card`: `levelvol.priceCardFor`
  (now the one computation behind the scan's card too) sized to the bid's unfilled units or the buy limit left, at the
  band ROI bar unless the saved scan rated the item churn. Never sized by price class or labelled the scan's when
  recomputed. A resting bid's own touch count stays on the window line, not repeated on the card.
- **BID-BEHIND under a declared override** shows `PLAN` on the watch table and `--brief`, its band-low fact kept as a
  line note; the ledger still logs the raw verdict. Every other bid verdict is unchanged.
- **Deleted, not kept beside the card:** the `▣` Swing bid duties (`checkDuties`). Re-set to the 24h low, past 24h
  life and stand-aside cancel are now the Swing rung's note on the bid's entry card; `--brief`, the quiet run and
  `quote --positions` print that note as the same one-line `▣` text, taken from the card.
- Not in this chunk: the Reverse playbook (a sold keep's rebuy card) is CRD4.
- Provisional: `entry-card` (decide-by 2027-03-31, a placeholder matching `held-exit-card`); `swing-lane` names the
  entry card's Swing rung in place of the check duties.


## 2026-12-14 — CRD2: the exit card on rolling days, any playbook (pipeline-only, no APP_VERSION bump)
PLAN-CARDS chunk CRD2 (the exit card). `held-exit.mjs` now builds the one sell card for a held lot from the lot's plan
record (`plan-record.mjs`), the same way on watch and `quote --positions`:
- **Who decides.** A declared hold plan the frame is applying, still in date, decides (head `PLAN decides (declared
  override)`). Otherwise a Swing lot decides by its record: exit B by default, exit A when declared or inferred from
  the resting ask (head `PLAN decides (Swing exit B, default)`, with the cut date; past the cut date it says sell at
  market at the live price). Otherwise `TODAY decides`, as before. A holding only partly bought as Swing stays on today.
- **Rolling days.** Reach `N/7d` now counts seven 24h blocks ending now (`rollingDays`, on `levelvol.rollingBlocks`),
  not calendar days, and `(last 24h ✓)` replaces `(today ✓)`: at 09:00 a peak at 20:00 yesterday counts (Ben
  2026-12-11: "today" means the last 24 hours). The typical high and the week line's 7d range use the same days.
- **Rungs by playbook.** A Swing lot prints `Swing rungs` with both exits on the 5m archive (reach, net, cut date, the
  plan marked) labelled "in-sample · forward log pending"; the Flip rungs (1h, "live record") follow as today's
  context. A declared override adds no rungs of its own.
- **Deleted, not kept beside the card:** the `▣` Swing lot notes and the `laneView` plan routing. The quote plan line
  for a Swing lot (`SWING` / `CUT (day-N)`) now reads its price from the card. The Swing bid duties stay (CRD3).
- Watch's card now carries the 14d base and 30d change, as quote's did, so both print the same card for the same lot
  (`watchExitCard` / `positionExitCard`; a test pins that both pass the same inputs through alike). A quiet watch
  run prints a due Swing cut as a `▣` line.
- Provisional: `held-exit-card` names the rolling basis and which playbooks it scores; `swing-lane` also lists
  `held-exit.mjs`. Exit-card reach before 2026-12-14 is calendar days: split the era there.

## 2026-12-14 — CRD1: the plan record; a declared Swing exit (pipeline-only, no APP_VERSION bump)
PLAN-CARDS chunk CRD1 (the plan record). `pipeline/lib/thesis/plan-record.mjs` gives every position one record,
`{ id, playbook, entry, exit, cutTs, abort, declaredTs, source, exitPlan? }`, with playbook flip, swing, reverse or
override. `loadPlanRecords` maps `hold-thesis.json` (an override; reverse when it carries the reverseFlip marker),
`bid-thesis.json` (an override) and `reverse-flip-state.json` (reverse: the rebuy bid is the entry, BE-rebuy the abort)
into records read-only, so those files stay exactly as they are and keep their own writers.
- Price inference cannot tell a Swing lot's exit A from exit B when the two lists sit under 0.5% apart. So the exit
  can now be declared:
  `declare-thesis.mjs plan "<item>" --playbook swing --exit-plan A|B` (`plan-clear` undoes it). The declaration goes
  to a new plan store, `pipeline/.plan-record.json` (gitignored, backed up), not to `hold-thesis.json`, because a
  hold-thesis entry turns on watch's thesis frame, which replaces the Swing plan line. Each declare or clear also
  appends a `kind: "plan"` line to `pipeline/.thesis-history.jsonl`.
- `strategy-lane.mjs`: `lanePlan` follows a declared exit ahead of the default (B) and ahead of the resting-ask
  inference. `positionsLane` reads the records and applies a declaration to a matched Swing lot bought before it or
  within 24h after it (a Swing bid lives 24h), so an earlier holding's declaration does not carry over. The note
  reads "following exit A (declared)". `positionsLane` also returns each Swing lot's record, which nothing prints
  yet (the CRD2 exit card will). Its `io` option points the lane files, the archive and the stores at fixtures.
- Inform-only like the Swing lane it steers, so it gets no new provisional entry: `swing-lane` already covers it,
  and the plan record is deleted along with the cards if they fail (PLAN-CARDS "Decision it changes").

## 2026-12-14 — PLAN-CARDS opens; PLAN-LONG-HORIZON folds into it (docs-only)
`plans/PLAN-CARDS.md` (two cards, entry and exit; one plan record per position; playbooks Flip, Swing, Reverse;
a deliberate deep bid is a declared override, not a playbook) opens with CRD1 next. PLAN-LONG-HORIZON's Swing
research is summarised in its "Swing evidence" section, with a 12-14 head-to-head: the band rest-day pair lost to
Swing in 17 of 18 paired runs. Its measured nulls are one BACKLOG line; the live Swing lane keeps `swing-lane`.

## 2026-12-13 — Swing on the scan and positions surfaces (pipeline-only, no APP_VERSION bump)
The forward log's shadow arm (PLAN-LONG-HORIZON: bid the 24h low, list the 24h p75 raised to break-even, cut at market
on day 7, stand aside 8 days before to 7 days after a game update; blend rank, lots capped at 6% of thin-side volume
within 150m) is day-scale despite the plan's name (holds of a day to two weeks), so it is shown as "Swing". Inform-only and
unproven: provisional `swing-lane`, decided by the forward record by 2027-02-28. The backtest put most of
the gap to hourly checking in slots idle between a fill and its listing, so every scan and positions run acts as a check.
One entry list, two exit plans: exit A is the rule above; exit B lists at the 24h p85 and cuts on day 14 (4 slots, 600m,
checks 2×/day, realistic fills, in-sample: 110m / 169d vs 58m, 6/6 subsets in both eras, chosen after seeing the data).
- `log-strategy-picks.mjs` logs a third version, `lhz-blend-vol6-h14-p85-2026-12-13` (`arm: 'h14p85'`): the shadow
  arm's picks and sizes, scored by `--score` with exit B's rule and a 15-day wait. The two existing arms are unchanged.
- `pipeline/lib/market/strategy-lane.mjs`: `computeLane` is now the one pick computation (`log-strategy-picks.mjs`
  uses it, output unchanged). Trailing scores are cached in `pipeline/.cache/strategy-lane.json`, keyed on the
  archive's newest-bucket hour and the config; levels are read live and the ranking may lag up to an hour.
- `screen-flip-niches.mjs --digest` prints a block after the digest: the top `lane.slots` (4) blend picks with the
  24h-low bid, both exits' asks, size, lot gp, buy limit, and a tag when the frozen trailing rank also picks the item or
  Ben holds it or has an offer resting; the stand-aside line instead of picks; a warning
  when the calendar holds no future update; one line when the archive is missing or stale. Console-only: never in the
  digest, gates, verify or the last-report dump.
- The scan block and re-set duties record the bids they show (`pipeline/.cache/swing-shown.jsonl`, 3 days); a re-set or
  re-place is offered only while a scan or log pick of the item is under 24h old, else "drop". Cuts count from the fill.
- `quote-items.mjs --positions` and `watch-positions.mjs`: an open lot of the same item bought within 24h after a
  shown or lane-arm logged bid, at a cost within 0.5% of it, is a Swing lot. Its `SWING` plan line and `▣` note follow
  exit B (list @ max(24h p85, BE), cut day 14) by default, with exit A (max(24h p75, BE), cut day 7) beside it; a
  resting ask picks A only when the two lists are more than 0.5% apart and the ask sits under B's (they usually are
  not); an ask under both is flagged, and the line never prints below Ben's ask. A due cut prints `CUT (day-N)`. The machinery word stays beside it; a declared thesis frame still wins; a holding that mixes Swing and other lots keeps
  the machinery plan line and gets only the `▣` note. Swing bids (within 0.5% of a shown or logged bid, placed within 24h after it) get check duties: re-set to the 24h low when more than 0.5% off, drop or
  re-place after 24h, cancel under stand-aside. Watch drops its `undeclared` prompt on a strategy lot.

## 2026-12-13 — Forward log shadow arm: blend rank, volume-capped size (pipeline-only, no APP_VERSION bump)
The blend rank (summed positions on the trailing score and a scan score: margin × how often the 24h low filled) and a
lot cap of 6% of the item's thin-side daily volume within a 150m slot were chosen on the backtest data
(PLAN-LONG-HORIZON, realistic fills). `log-strategy-picks.mjs` now logs them as a second version beside the frozen
trailing rank, each pick with its size, and `--score` reads each version separately (the shadow arm also as gp at
the logged size), so the forward record decides between them.

## 2026-12-13 — Forward log for the long-horizon strategy (pipeline-only, no APP_VERSION bump)
The long-horizon day rule (PLAN-LONG-HORIZON: bid the 24h low, ask the 24h p75, 7-day forced exit, stand aside around
game updates, rank by the last 14 days' one-unit results) passed its backtest in-sample only. This starts the
out-of-sample record.
- `pipeline/lib/market/strategy-sim.mjs`: the rule as pure functions. Over the frozen 71 items from 06-27 it reproduces
  the prototype's one-unit run trade for trade.
- `log-strategy-picks.mjs` logs the day's top 8 to `pipeline/.strategy-forward.jsonl` (gitignored, backed up) once a
  local day, run by a daily chore; `--score` simulates each pick once 8 days of archive follow it and prints the
  backtest reference beside the result. Frozen inputs: `pipeline/lib/config/strategy-forward.json`; upcoming game
  updates are added there by hand, and the command warns when none is listed.

## 2026-12-11 — Conversion recipes: Oathplate, Ancestral, Masori (f) (pipeline-only, no APP_VERSION bump)
`RECIPES` in `pipeline/lib/market/conversion.mjs` adds three sub-cap sets beside Torva and Inquisitor's, so
`read-conversion.mjs oathplate|ancestral|masori` prices the pack and `holdings.mjs` counts a held set as its pieces.
These sets trade under the 5m tax cap, so their `tax saved` is 0 and any pack edge is the price gap alone.

## 2026-12-11 — One exit card per held lot; declared holds logged for scoring (pipeline-only, no APP_VERSION bump)

- `held-exit.mjs` builds the one sell card watch and `quote --positions` print: who decides (a declared, unexpired
  hold plan, else today), one list price (the same price the plan line prints, `lotPrice`), rungs with 7-day reach and
  net per unit, and a week line (7d range position, 14d base, 30d change) marked context, not a forecast.
- Deleted: watch's bare `sell: list @` line (the card replaces it), FADE's own `price-to-sell-EARLY: list @`, and the
  frontier note's "list @" clause (the frontier reports the gap; it sizes, it does not price). Morning skill v1.27.
- Every declared hold appends to `pipeline/.thesis-history.jsonl` (gitignored, backed up). Provisional
  `held-exit-card` (2027-03-31): declared holds must beat the band-top rung at declaration, or the plan head goes back
  to context and the week line is deleted.

## 2026-12-11 — LIST-TO-CLEAR and CANCEL-BID off the headline; no UNDERWATER right after a fill (APP_VERSION 0.76.18)

- LIST-TO-CLEAR and CANCEL-BID are line verdicts, never headline alerts: neither has a logged outcome, and their
  thresholds are placeholders (Fable, 12-11 cleanup plan, table 1.4). A CANCEL-BID no longer tightens the loop's pace.
- Watch's ledger rows now carry each bid's price, so a CANCEL-BID can be scored later against what the bid did next.
- No UNDERWATER headline within `FRESH_HOURS` of a fill: a fresh buy is underwater by construction, and the PARKED
  dead-band (kept) misses it on a tight-band item. Positions skill v2.14.

## 2026-12-11 — Archive-first 5m and 1h series: a scan drops from about 560 requests to about 200 (pipeline-only, no APP_VERSION bump)

Chunk 4(b) and 4(c) of the cleanup plan. Ben asked whether bulk data could fill the archive for just the window
a read needs, so that only what is missing gets asked for.
- `fetchTs` now builds the 5m and 1h series from the SQLite archive when every bulk bucket in the window the
  per-item request would have served is stored (24h of 5m, 7 days of 1h); older rows came from the archive
  already. `ensureTail` (the bucket-gap loop lifted out of `loadBands`, now shared with `loadAll24hRolling`)
  bulk-fills missing buckets first when `tailPlan` finds that cheaper than the per-item requests it saves and
  the gap is under `TAIL_GAP_CAP`; otherwise that step falls back to the per-item request. The scan tells it
  to expect many items (`archiveFirstFor`); `COFFER_ARCHIVE_FIRST=0` turns it off. The `.cache/ts` copy is
  skipped for a step the archive serves.
- Side by side over one full scan (`pipeline/experiments/archive-series-parity.mjs`, pass rules fixed before
  the run): every 5m and 1h series equal row for row, from the scan's cache and again re-fetched back to back
  through the production path. 6h failed: inside the per-item 30-day window the archive-built windows differ
  by exactly 1gp on a price side in many rows (volumes equal), because the archive stores the hourly averages
  rounded; that moved three regime labels in the run, one of them falling to flat. 6h stays a per-item
  request; `--archive-regime` is unchanged.
- Measured with a fetch-counting preload, archive current: scan 566 → 201 requests (per-item 553 → 195, the
  rest of them 6h); one-item quote 10 → 4; `quote --positions` with one held item 14 → 9; one watch tick
  9 → 6. A scan, quotes and a watch tick printed the same output with it on and off apart from timings and
  the disk-cache age label.
- `COFFER_ARCHIVE_FIRST=0` is not a parity switch for a thin item's vol24: archive-on rolls the trailing 24h from the
  1h series, archive-off falls back to the bulk day file. An archive read that throws falls back to the per-item request.

## 2026-12-11 — No per-item /24h request; verify reuses the scan's series; the per-URL fetch cache is gone (0.76.17)

Chunk 4(a) of the cleanup plan (archive-first fetch), measured with a fetch-counting preload:
- `fetchItemInputs` no longer downloads the whole-market `/24h?timestamp=` day to read one row. It always reads the
  item's 1h series and rolls vol24 up from it (`vol24FromInputs`, the corrected trailing 24h quote and watch already
  applied; read-book now gets it for every id, not only the sizer). Where the archive served the 1h series, a
  missing newest hour counts as no trades; otherwise an item the check rejects (too new, or no trade in the last
  complete hour) falls back to the warm bulk `/24h` file, else null. `fetch24hOne` is deleted.
- Verify run inside the scan reads the 1h and 5m series the scan just cached (`fetchTsCached`, 5-minute TTL)
  instead of fetching each again.
- Deleted the opt-in per-URL fetch cache (FC1: `COFFER_FETCH_CACHE`, `cachedJget`, `.cache/fetch/`) and its suite;
  nothing enabled it. APP_VERSION bump (to 0.76.17 on landing) is for a stale comment in `js/windowread.mjs` that named it.

## 2026-12-11 — Sell-side reads never block a buy; verify warnings pruned; scalp lane retired; CUT off the headline (APP_VERSION 0.76.16)

- Only three gates set a verify status: no instasell print, no margin (no profit after tax, or the bid above the most
  the ask pays for; `bidAboveMaxBuy` merged in), buy limit spent. Every rule declares a side in `RULE_META`, and a
  test asserts no exit rule gates. A missing instabuy is now a `data:` note.
- `askNeverReached` is an exit note, silent when a 5m print reached the ask in the last 24h: its finished-day count
  leaves out today, so it failed asks priced off today's market, and the failed picks' asks printed as often as passing
  ones (Fable, 12-11 output consolidation).
- Deleted on Fable's per-rule outcome test (no difference in what happened next): `sellEarlyTrigger`,
  `bidPullingAway`, `fadingBidAboveTodaysLow`, `askAbovePeakLevel`, `staleReach`; `askRarelyReached` (its count
  stays on the line); never-fired `peakWindowMissing` and `bondFee`. validate-item drops its peak-level re-verify.
  The registered SCP2 test reads these rules only on rows logged before today (Ben accepted the early end).
- Scan skill v4.25: the warning list follows; watchlist rows are read on ask (`read-watchlist.mjs`), not always relayed.
- Also deleted: `nicheUnfolded` (only reachable from the retired scalp lane). New `data:` note `reachUnscored` when a
  pick has too little hourly history to score reach; `foldUnderBreakEven` reads UNKNOWN again when no fold exists.
- Scalp scan lane retired (one buy in four weeks, also listed by band): spec, edge, `nicheRow`, the `confirm`/`askAt`
  spec fields, the replay scenario and `--niche scalp` are gone; `--mode scalp` is refused; the held-lot scalp path
  label stays. `js/flip-niches.mjs` is app-imported, hence the version bump.
- CUT and CUT-CANDIDATE are line verdicts, never headline alerts (hold vs cut measured about even); the CUT
  magnitude clause and its `[flicker]` tag are deleted with them. Positions skill v2.13, morning v1.26.
- New CI guard `check-warn-cap.mjs`: a verify warning on over a quarter of passing picks (last 7 days of the log)
  fails unless a `provisional.json` entry lists it in `warnRules`. Cleanup skill v1.10.
- The loop paces on new alerts: watch keys each alert (`level|item`), and an alert tightens the pace only on
  the tick it first fires; one still standing is relayed every tick but no longer holds the loop at ACTIVE.
  Alert memory survives a loop ticking slower than its wake (6h), and a standing CANCEL-BID no longer re-paces.
- `check-warn-cap.mjs` enforces on the local log (`/cleanup`): the committed `suggestions.jsonl` has no verify rows.

## 2026-12-11 — Warnings name their side; spike give-back caution; watch shows the floor/ceiling line (pipeline-only, no APP_VERSION bump)

- Every verify/validate warning now opens with `entry:`, `exit:`, `margin:` or `data:` (`WARN_SIDE`); `margin:` is
  the realistic sell under break-even and does bear on the buy. The scan skill
  (v4.24) says an `exit:` warning never vetoes a buy: a fading ask prices the sell, and a falling item at its
  floor can still be the buy.
- New `entry:` warning `spikeGivingBack`: the low peaked 5%+ over its 4–14-day base and is giving it back with
  lows still falling (Purple sweets, 12-11). Fable's 5m-grain study (section 10) found churn picks of that shape
  sat deeper under water, held longer and lost more often for about the same mean, so it is worded as risk, not a veto. Uses the 1h
  series verify already fetches. Provisional `spike-giveback`.
- The watch's held-lot notes carry the quote's floor/ceiling line (crash-risk, floor break, live position), from
  one builder (`floorCeilingNote`, `emit.mjs`) both commands now call. Inform-only; no verdict reads it. Under the loop's `--brief` the notes and the table are saved, not printed
  (`read-rows.mjs watch --notes` / `--item`).
- HX0 (the planned `daygrain.mjs`) dropped from PLAN-HOLD-EXIT-READS: `levelvol.mjs` carries those reads.

## 2026-12-11 — The loop sees every alert; --brief keeps its notes (pipeline-only, no APP_VERSION bump)

A quiet watch run (how run-loop runs it) printed one line with a row count, so an alert reached the loop only if
an agent opened `watch.json`. The quiet line is now the headline plus every alert line, the freed-capital prompt and the restart-blind warning. `--brief` dropped the
per-item notes from the saved report as well as from stdout; they are now saved (a `print:false` section the
renderer skips). run-loop now runs the watch `--brief --verbose`, the block MONITORING says to relay. A render test pins both. Two summary lines that never changed were deleted: the fixed `/loop`
cadence (run-loop's `# pace:` line sets the pace) and the READ-ONLY reminder. Found by the 12-11 output audit.

## 2026-12-11 — Fading-ask warning beside a near-certain reach count (pipeline-only, no APP_VERSION bump)

"Reach 14/14" read as a certain clear while buyers at that price were drying up (Elder maul 12-11: units bought at
or above 79.59m fell from about 220 to about 50 a day). Fable's 5m-grain study measured it: among asks reached on 13+ of
14 days, a units fade cut 72h reach by about 21–29pp in every class (big, mid, churn) at either grain. verify-pick and validate-item
now warn `askReachFading` (units at the ask per day; the logged cushion-slope `fading` is a different, unmeasured read and does not fire it); the held
context line on watch and `quote --positions` adds "but fading (units … per day)" from the same archive+live 5m series verify reads (`recent5m`). Provisional `ask-reach-fading`.

## 2026-12-11 — Slot count includes quarantined items and finished slots (pipeline-only, no APP_VERSION bump)

The book read "3/8 occupied · 5 free" while all 8 slots were taken: five sold bonds awaiting collection (bonds are
quarantined, and the LS3 merge dropped quarantined finished slots). `offers.json` now records every taken slot
(`taken`, exact when the slot file was read) and every finished slot (`collect`, all items); `read-book` counts
them and prints the upper-bound caveat only without the slot file. The watch footer lists finished slots for every
item. Found by the 12-11 output audit.

## 2026-12-11 — HX8: who is ahead of each resting offer (pipeline-only, no APP_VERSION bump)

The watch summary prints one line per resting offer: how many 5m windows since it was placed (capped at 24h)
averaged past your price (asks: sold under you; bids: sold into a higher bid), and the latest and extreme price.
Units print, as "up to N", only when every such window held at most 3 trades (bonds trade 25 a window, so a
price test was wrong). On a busy item the average blends trades: the line says the level, not who. Facts only, no price to move to and no alert (Ben,
12-11). Placement walks back over relog EMPTY sweeps. Reads the 5m series watch already fetches: no new requests.
Provisional `offer-competition`. The deeper standalone read in the plan (bands, the empty band, days back via the
archive) is not built.

## 2026-12-11 — LS3: open offers read from RuneLite's slot file where it is newer than the log (pipeline-only, no APP_VERSION bump)

A relog makes the Exchange Logger write EMPTY for every slot while the offers still rest. The offers then vanished
from `offers.json`, so the cash math stopped subtracting a resting bid's escrow and showed a false "inferred
injection" (12-10: +9.94m behind a 10.9m Vial bid). `slotmerge.mjs` now takes each slot from the newer of the log's
last row and the RuneLite properties file's save (a second's margin: log rows are whole seconds); the filled count
and times still come from the log, so cash and the book stay built from logged fills. `sync-fills` (so `offers.json`, cash, book, loop), `watch-positions`, `monitor-offers` and
`verify-pick` use it. The watch footer names what the file decided: an offer the log lost, a finished slot to
collect, a log offer the file no longer has, and a fill the log missed with its `add-manual-fill.mjs` line (bug 25,
ruled 12-11; the logged count is the current placement's, manual fills logged since count once, and on a slot still open it says to relog first, since a relog
re-emits the count). A relog-lost offer the newer file shows gone is named (filled offline, collected after?).
The restart warning no longer repeats escrow the merge already counts. With a readable slot file the restart-blind guesses no longer show (the file settles every slot); they remain as
the fallback when it is unreadable, and LS3b deletes them. LS2, the lag measurement that gated this, was dropped
(Ben, 12-11). Provisional `slot-merge`, decide by 2027-01-31. Replayed on the real files: a simulated wipe leaves
the log with 0 offers; the merge recovers all 3, the Masori bid's 321m escrow included.

## 2026-12-11 — Likely-filled note on a resting offer the log can't see (pipeline-only, no APP_VERSION bump)

Session-report finding B: on 12-10 all 7 Masori asks sold overnight while the loop reported no fills. The GE fills
the better-priced offer first, so an instabuy above your ask (an instasell under your bid) with no fill logged
since means the offer was likely taken out of the log's sight: logged out, a stalled logger (bug 25) or a
restart-blind slot. `watch-positions` now prints `likely filled` (or `likely filling (some or all)` on a
multi-unit offer) with the print and its time, in the summary (so `--brief` keeps it). On an offer the log still
confirms, a print counts only when the whole log has been silent since it; on a slot the log lost (restart-blind,
or read from the slot file) it counts regardless, since a relog's EMPTY sweep moves the log on while the slot stays
blind. A bid at its 4h buy limit is skipped (it rests but cannot fill: Blood rune 25,000/50,000). Prints under 10
minutes old are skipped. In the review backtests most notes on log-confirmed offers were followed by a fill; on lost
slots, with no silence rule, the note is weaker. Inform-only, provisional `print-fill` (decide by 2027-01-31). Reads the 5m series and /latest
already fetched: no new requests. HX8 (offer competition) can reuse `printAtOffer`.

## 2026-12-10 — LS5: open lots checked against the account (pipeline-only, no APP_VERSION bump)

`holdings.mjs` compares each open lot's book qty with what RuneLite shows: bank, inventory and worn exports (by
name, so a noted stack counts), the unsold part of an active GE sell, and a set held for its pieces (the 12-10
Inquisitor pieces sat packed in a listed set). A buy slot's fills and a cancelled sell's remainder only excuse a
shortfall: a slot keeps its counts until both boxes are collected. A gap prints in the watch footer with the ready
`add-manual-fill` lines, a shortfall first telling Ben to open the bank; it never edits the book. It stands down while
the bank or inventory export predates the item's last fill. The file times cannot show stale contents: the 12-10 bank
export lacked gear Ben owns, so a gap is a prompt to open the bank, not a verdict. `declare-owned list` prints the
account count and the bank save's age.
Provisional to 2027-01-31. Finding C: the logger and RuneLite's GE history both record the 12-09 11:57 Ultor buy
filling; Ben holds one ring and no open lot, so the REMOVE stands.

## 2026-12-10 — The 45d base token adds the leg to live (pipeline-only, no APP_VERSION bump)

`base 45d … ↗ <older> → <newer>` ordered the two extremes by date, so a riser that had given much of it back still read
↗: on 12-10 every Torva leg printed ↗ (lows 11-14 to 11-18, highs 11-27 to 11-29) beside a cooling or floor-broke
track. When live sits a third of the range or more off the later extreme, the token now ends `↘ live X` (or `↗ live X`
after a faller's bounce). A faller still at its low reads as before.

## 2026-12-10 — Conversion legs show their trend and market volume (pipeline-only, no APP_VERSION bump)

`read-conversion.mjs` printed each leg's live price against its frontier bid and nothing else, so on 12-10 the great helm
(instabuy 87.45m under a 89.2m frontier) read as cheap; it was a 45-day faller and printed a new low hours later. Each
leg now gets the single-item trend line: the floor/ceiling track (`cooling`, `⚠ floor BROKE`) and verify-pick's
45d base token (`↘` for a faller). The leg table adds market units per 24h with the 8-day median, and the ladder's
last column is renamed "Own offers filled ≤24h (EPC1)": its `n 1, thin` was relayed as the set being thin when the set
traded over a hundred times a day.

## 2026-12-10 — A stated cash anchor stands against a RuneLite drop for a day (pipeline-only, no APP_VERSION bump)

On 12-10 the live anchor read 598k from a fresh inventory export while Ben held 78m; his stated `derive-cash.mjs 78m`
would have been replaced at the next bank save. The exports carry no account and the RuneLite profile holds two. From 12:07 to 12:27 the log shows repeated all-EMPTY sweeps with the main's resting sell never
re-emitted, consistent with the other account logged in, but a main relog sweeps the same way, so which account wrote
the file is not provable from disk. `chooseAnchor` now keeps a stated anchor against a drop over
`LIVE_DROP_TOLERANCE_GP` for `STATED_HOLD_HOURS`; a rise is taken (it heals the stated anchor's known gaps), and so is
a later drop after a bank save. `derive-cash.mjs clear` takes the export. The live line prints that the exports name no
account when the profile holds more than one. This guards a stated anchor only: once a live anchor is in place, a
newer export from the other account still replaces it, unguarded. A live anchor still misses the escrow of a bid the log has gone
restart-blind on (seen the same evening: a resting 10.9m Vial bid after a relog); that is LS3's slot view.

## 2026-12-10 — Size-frontier prices read against the last 4h (pipeline-only, no APP_VERSION bump)

The size frontier is built from 8 days of volume, so on a moving item it lags. The Inquisitor's great helm's frontier
bid was 89.23m while it traded 87.0–87.67m in the last 4h; it was bought at 87.25m and printed 85.0m within three
hours. The plateskirt's was 112.14m while it traded 114.6–117.5m; it took 116.10m after seven reprices.

`liveRead` in `levelvol.mjs` reads each frontier price against the last 4h of prints on its side. Past the whole range
on the side that fills at once (a bid above it, an ask below it), the default is the last print (the confident rung),
shown beside the last 24h's level beyond it (the optimistic rung) and the frontier number. Three nets or more on the
far side, the frontier stays and warns; a conversion buy leg takes the last print. Under 3 prints, unchanged. It
applies to the scan card, verify's trail and overpay warning, validate-item, read-conversion's legs and the held-lot
frontier ask. On a 1-unit held lot the sell side reads `your ask X is under the confident ask: list @ C (+D/u)`; over
1 unit the ask keeps the frontier and shows the line (the last instabuy covered a larger size far less often). The scan
card lifts its ask only when it can hold 1 unit at most; otherwise its 1-unit point would win cards the market could
not size (round-2 review: 231 of 1,263 replayed cards existed only through that point).

Owner ruling, not provisional: no pace input (pace agreed with the state in 96–100% of reads) and no price-class split.
Evidence and the re-check recipe: `../coffer-reports/2026-12-10-card-replay/HARDENED-PLAN.md`. The other past-days
prices (Est. sell, rung ladders, asym and diurnal lines, the watch loop) are unmeasured and unchanged.

## 2026-12-10 — Two price-card fixes (pipeline-only, no APP_VERSION bump)

A card pick no longer trips `bidAboveFrontier` against itself: the card's 4h bid sits above the 24h size frontier by
construction, so 4 of the 6 digest picks in the 12-10 11:02 scan warned against their own bid. A hand bid still warns.

A capital-bound digest row (0u) now takes its card pair, sized at the buy limit left, and the size line prints it
(`0u capital (card N @ pair)`). Before, the row skipped the card and was verified at its screen pair under a
"price-card pair" heading.

Built and dropped the same day, measured: a forward-looking card window, the card as the default pair on quotes and
positions adds, and a falling/rising card label (BACKLOG "Measured: do not rebuild"; study
`../coffer-reports/2026-12-10-card-replay/`).

## 2026-12-08 — The scan prices and sizes picks from the price card; the price cap reads liquid capital (pipeline-only, no APP_VERSION bump)

The digest's size line came from the buy limit and capital alone, so it kept suggesting sizes the market never printed
(Diamond bracelet: 10k suggested, 60 filled in 1.5h). Each digest row now takes its pair and size from the price card
(`cardSize` in `levelvol.mjs`, `applyCard` in the scan): the bid the market's own volume covered in the last 4h and the
same 4h on 6 of 8 days, the ask it covered over 24h, at the size making the most gp per flip that still clears the band ROI gate (churn 0.5%), inside
the limit and capital. Verify runs at that pair; a row with no such size leaves the digest as `no card`. A 24h bid window was tried
first and rejected: it still sized Diamond bracelet at the full 10k. Provisional `digest-price-card`.

verify-pick warns `bidAboveFrontier` when a bid sits above the size frontier bid: the size already traded there, so paying
up buys no certainty (Frost dragon bones, 12-08: 6,400 pitched over a 6,365 frontier, ~140k).

The scan's discovery cap (`MAX_PRICE`) now reads liquid capital (coins plus every resting bid's escrow), not the
deployable pool, so a big ticket no longer vanishes while cash sits in near-live bids (Ultor, 12-08). Sizing still reads
the deployable pool.

## 2026-12-08 — LS4: cash anchors on RuneLite's coins (pipeline-only, no APP_VERSION bump)

`loadDerivedCash` now anchors idle cash on coins in the bank and inventory exports whenever those files are
newer than the stored anchor, so the cash figure no longer goes stale. Coins exclude gp sitting in GE slots,
so this anchor is liquid: coins plus the unspent gp of every bid open at the export write. The flow after it
counts each offer's growth since then. Only the coins and their time persist; the escrow is recomputed from the log on every read, so a late sync corrects it. That keeps a bid resting at the anchor from being subtracted twice,
the gap a stated coin-stack anchor still has. One guard came from the first live read: at Motherlode, coins
went into a deposit box, the inventory showed 0 and the bank export did not rewrite. A drop with no bank save
since the current anchor is therefore held until a bank opens. `derive-cash.mjs` and the watch SUMMARY say
`anchored from RuneLite bank+inventory`; `/positions` and `/overnight` stop asking for capital when it does.

## 2026-12-07 — LS1: read RuneLite's own state files (pipeline-only, no APP_VERSION bump)

`pipeline/lib/live/runelite-state.mjs` is the one reader of the client's profile properties file (GE offer
slots, trade history) and the Data Export containers (bank, inventory, equipment). `read-live-state.mjs` prints
what they show: every occupied slot, including finished and cancelled ones waiting to be collected, the file
ages, and coins in bank plus inventory. Nothing consumes it yet; the Exchange Logger remains the record of
fills and times (PLAN-LIVE-STATE ruling 1).

First finding, run against the real files the same evening: the properties file is saved on a timer, not on each
offer change, and showed offers the log had already cancelled. The plan's slot rule changed from
"freshest file wins" to "per slot, the newer source wins", and `pipeline/FILLS-PIPELINE.md` §10 no longer says
profile files save only on client close.

## 2026-12-07 — Fold PLAN-TREND-PROJECTION and PLAN-REGIME-LABELS (docs-only)

Both plans had shipped everything buildable. Trend projection: TP1 ran (flat won), TP2 deleted the slope shift; the
one open item, the frozen TP3 anchor test, now has a `provisional.json` entry (`anchor-projection`) and its
follow-on is BACKLOG's TP4 line. Regime labels: RL1 and RL1b ran, RL2 removed every gate on the `falling` label;
Ben ruled the `rising` grade haircut stays as RL1 supported it, and the undesigned RL3 question is a BACKLOG line.
Plan text: `git show 19b8c36:plans/<NAME>.md`.

## 2026-12-07 — Fold PLAN-SURFACE-CONTEXT (SVX1–SVX11 shipped)

Every chunk has an outcome. What stays open is the five `context-*` and `price-card` entries in
`pipeline/ci/provisional.json` (each names its pass test) and the do-not-rebuild line in `docs/BACKLOG.md`.
SVX11 moved the measurement scripts to `pipeline/experiments/svx-*.mjs` with a `--since` flag and gave
`verifyBlock` a 45-second deadline. Plan text: `git show 96b26a4:plans/PLAN-SURFACE-CONTEXT.md`.

## 2026-12-07 — SVX9 + SVX10: every surface that prints a buy price verifies it (pipeline-only, no APP_VERSION bump)

One entry, `verifyBlock` in `verify-pick.mjs`, now runs behind each read that suggests a buy. It prints the same
status line and context line as a typed `verify-pick.mjs` pair, and `? UNKNOWN <item>: not checked` when the check
could not run. One row whose check throws no longer takes the rest with it, and a block that has not answered in
45 seconds prints its rows as not checked, so a hung price API cannot hold a positions read.

- `quote-items.mjs "<item>"`: the Est. buy / Est. sell pair of each quoted item (logged as a verify row, marked
  `from: quote`).
- `read-watchlist.mjs`: each row's pair. Not logged, as that read never logs. It adds several seconds on a long
  watchlist (one child process per row, four at a time).
- `read-schedule.mjs`: each item's primary dip level against its primary peak level, when both rows exist.
  Secondary windows and reverse-flip rebuy rows are not checked. Not logged.
- `quote-items.mjs --positions`: an add at each soft-buy floor (or the live price when lower) against your
  resting ask, else the list price.
- `watch-positions.mjs`: each resting bid against its if-filled list price.
- `pipeline/test/verify-coverage.test.mjs` fails any command that renders a buy suggestion without calling the
  check, unless it is exempted with a reason.
- Not built as planned: the check stays in `verify-pick.mjs` instead of moving to a library, and
  `read-conversion.mjs` stays out (its legs exit through the set, not a pair).
- /scan 4.20 and /positions 2.10: re-verify only a pair the read did not print.

## 2026-12-07 — SVX8: /scan 4.19 drops the steps the scan now does itself (skills-only)

The mandatory sweep step is gone from the /scan procedure: the scan verifies its digest and prints the status on
each row. `verify-pick.mjs --scan` is now run when the digest has no pass, or to look outside it, and "nothing
clears today" still needs it. Re-verifying the exact pair before quoting stays. The `market pulling away` warning
bullet is deleted; the warning still prints on the verify line.

## 2026-12-07 — SVX6 + SVX7: the weekday part, new status marks, and the context line on every verified pick (pipeline-only, no APP_VERSION bump)

- **Marks** (Ben: a warning glyph beside PASS read as "skip"). `verify-pick.mjs` lines and the scan's verify
  column now open with `✅` (checks passed, no word), `❌ FAIL` or `? UNKNOWN`. `⚠ NOT NOW` is gone. The logged
  `status` is still PASS / FAIL / UNKNOWN, so nothing that reads the log changes.
- **The context line prints under every verify line**: typed pairs, `--scan`, and the scan's digest block. For a
  pick it reads the bid (pace, zone, run-up, weekday) and the ask (reach count and forward rate).
- **Usual exit under break-even.** For a pick under 10m, when the level six of the last seven days reached is at
  or under the pick's break-even, the line says so. It is a description, not a rule.
- **Weekday.** For items from 10m, on Wednesdays (under their week's level) and Saturdays (above it), with the
  count of dates since 9-30 it held on. Clustered by date, no other weekday or class is clear of zero: most of
  the raw weekday gaps came from the 10-17 to 10-22 release week.
- Verify rows log the block as `ctx` (pace gap, mark, zone, reach count and state, run-up, every-day flag,
  weekday side).
- /scan 4.18 and /positions name the marks. New provisional entry `context-weekday`.

## 2026-12-07 — SVX5: a run-up line net of the market, and reach rates under 100k (pipeline-only, no APP_VERSION bump)

The `◎ context` line gains its fourth part and the under-100k class.

- **Run-up.** When yesterday's level sits above the level two days earlier by more than the class line (3% from
  10m, 8% below), net of how the class as a whole moved, the line says so and that since 9-30 such moves gave back
  about a tenth to a sixth over the next three days (the big-ticket line has no support before that date). It prints on held lots and resting bids.
- **Class index.** `pipeline/lib/market/classindex.mjs`: per price class, the median daily change in level over
  the archive's items. Cached in `pipeline/.cache/class-index.json` by `build-price-card.mjs`, which the sync now
  starts on the first read of a local day (the index needs yesterday). With no fresh index the change is raw and
  the line says `raw: no class index`.
- **The reach state now reads the net change**, as the measurement did. Chunk 1 read the raw change.
- **Under 100k.** The forward-reach measurement was re-run for that class
  (`coffer-reports/2026-12-07-svx5/reach-churn.txt`): both eras agree, so those rows now carry a forward rate.
  The existing run-up table already had the class: it gives back from 8%.
- New provisional entry `context-run-up`; `context-forward-reach` now covers three classes.
- Run for real on one big-ticket resting bid. The held-side run-up line and the raw fallback have run in tests only.

## 2026-12-07 — SVX3 + SVX4: the scan verifies its own digest, and prints no unverified pick (pipeline-only, no APP_VERSION bump)

Until now a digest row was verified only if an agent ran `verify-pick.mjs --scan` afterwards. The scan now checks
each digest row at its screen pair before printing, with the same rules and the same log row as the sweep.

- The verify lines print under the digest table, one per row, with the added wall time.
- **Fail-closed.** A row whose check came back UNKNOWN, was not checked, or whose check threw is removed from the
  digest table and the size line and named on one counted `unverified` line. If the check cannot run at all, no
  digest row prints as a pick.
- The saved dump's digest rows, and the lane rows that are in the digest, carry `verify` and `verifyNote`, so `read-rows.mjs screen --digest` shows
  them.
- `verify-pick.mjs --scan` stays: it is the only check of rows outside the digest, and "nothing clears" still
  needs it. Its body is now the shared `verifyRows`.
- The table gains a `verify` column, so a failed row says NOT NOW on its own row.
- Verify rows are now logged on every digest scan (marked `params.inScan`), which changes the population the
  pending SCP2 study reads (landed 2026-12-07, local afternoon). The timed loop scans without the digest, so it adds
  no check and no row.
- /scan 4.17 notes the new lines; the prose steps come out in SVX8.

## 2026-12-07 — SVX2: the price-card zone on held lots and resting bids (pipeline-only, no APP_VERSION bump)

The `◎ context` line gains its second part. For the ask on a held lot and for each resting bid it prints the
placement zone (through the live price, between live and the 2h band edge, or beyond the band) and how often Ben's
own first offers placed in that zone completed within 24h, with the rate one zone closer to live beside it. The
rate describes offers at placement; a failure is as often Ben cancelling as the market not arriving.

- Rates come from `pipeline/.cache/price-card.json`, rebuilt once a day by a detached chore
  (`build-price-card.mjs`, about twenty seconds over `fills.json` and the 5m archive). A read never rebuilds it; a
  missing or three-day-old cache prints the zone with "card unavailable".
- A cell pools price classes, because the held-out check found class adds nothing. Offers placed since the
  2026-12-05 patience change are their own group, shown in brackets when there are enough of them.
- The zone and the reach count now read **the owner's listed ask** when one is resting (`your ask 893`), and the
  tool's list price only when nothing is listed (`list @ 872`). Chunk 1 printed the tool's price on a lot whose
  real ask was elsewhere.
- `join-zone-fills.mjs` is not edited (a frozen study depends on it); the units, zones and thinness rule are its
  exports. Covered by the existing `price-card` provisional entry.

## 2026-12-07 — SVX1: one context line on every held lot and resting bid (pipeline-only, no APP_VERSION bump)

First chunk of PLAN-SURFACE-CONTEXT. `pipeline/lib/signal/context-block.mjs` is the one home for the context a
row carries; `quote-items.mjs --positions` and `watch-positions.mjs` print it as a `◎ context:` line on every held
lot (not only big tickets) and, in watch, under each resting bid.

- **Pace** is the live instabuy against the median 1h instabuy for this local hour over the prior week, as a
  percentage. A held lot two to twelve hours after its buy with the price more than 1% under usual prints `⚠ pace`.
  On Ben's closed positions, read two and six hours after the buy, such lots returned less than on-pace ones; the
  mark changes no verdict and tells him nothing to do. A resting bid under 100k placed with the price well above usual prints
  both halves of what was measured (the pitched ask reached less often, the picks earning more) and no mark; above
  100k one half or the other was null, so only the gap prints.
- **Reach** prints how many of the last seven complete days reached the list price and, for a big or mid ticket in a
  measured state (quiet, after a run-up, after a fall), how often a level reached that often was reached over the
  next three days: a floor for the list price.
  Under 100k and in between states it prints the count alone.
- The `pace … ⚠ lagging` clause left the `↗ window-clear` and `reach:` lines; the context line owns printed pace.
  The reach-margin pace inside `js/windowread.mjs` is unchanged and still drives the FADE alert and its wording.
- A print that is the owner's own offer, older than 60 minutes, or on an unreliable quote (a feed inversion) prints
  `pace n/a`.

Both are provisional (`context-pace-gap`, `context-forward-reach`, decide by 2027-03-31). The state uses the raw
two-day change until the class index lands (SVX5). `/positions` 2.8 names the new mark.

## 2026-12-06 — RL2: the falling label stops gating (APP_VERSION 0.76.15)

RL1 and RL1b (`plans/PLAN-REGIME-LABELS.md`) scored the production `falling` label as a trade in both guide eras:
a filled entry and a three-day hold on a falling-labelled item did no worse than on a flat one in any price class.
Ben: "I agree we should stop gating on falling". The label is still computed and shown (Regime cell, `⇅` line,
`◇ measured cell`); it no longer decides anything on its own.

- **Screen.** Band and churn carry the new doctrine `falling: 'inform'` (`js/flip-niches.mjs`): `surviveMode` keeps
  the row, the header reads `fallers shown, labelled`. Overnight posture keeps any readable regime; `unknown` still
  drops. Scalp still requires a faller and is dropped whole under the overnight posture (the old flat-or-rising
  line did that implicitly); value still knife-guards; reverse keeps the instabuy as its sell reference on a falling row. A falling watch
  target that is liquid with a wide spread now reads as a band-low to band-top entry like a flat one.
- **Price.** `computeQuote` no longer caps the patient sell at the instabuy on a falling row. Scalp pricing is
  unchanged: its spec carries `askAt: 'instabuy'` and `nicheRow` (`js/flip-niches.mjs`) hands the screen a row
  whose ask, net and ROI sit at the instabuy.
- **Path weights.** `js/held-item-strategy.mjs` no longer moves a path on the label (the falling hold penalty,
  exit bonus, break-even-unreachable penalty and scalp penalty are deleted); decay, breakdown, floor and rising
  weights stand.
- **Resting bid.** A path-less `offerVerdict` cancels on a reliable 2h breakdown only. watch-positions' `FALLING`
  class (tight cadence, target `SKIP`) is reached by that breakdown alone.
- **Held lot.** The `FALLING` token, the `SELL @` / `CUT @ … (falling …)` wording, the `FALLING` headline, the
  `CUT-FALLING` push, the falling drop-vote in `recoveryRead` and the falling half of the stale-by-morning list are
  gone. A falling lot reads HOLD, UNDERWATER or PARKED like any other; `momVerdict` and every tripwire are unchanged.
- **App.** Watch tab: no FALLING verdict or "Sell / Cut — falling regime" action. Trends tab: the position trend and
  the search view's "Price to clear" block no longer read the regime label (the guide-trend and 30-day-move triggers
  stay). Quote flag tooltip reworded.
- **Deleted.** The falling-skip logging (`admitSkip:'falling'`; `readSuggestionLines` still filters the old rows),
  its provisional entry `falling-skip-log`, `pipeline/experiments/falling-exclusion-study.mjs`, the watchlist Note
  "falling — price to clear".
- **Deleted with it.** `--phase-rescue`, the held-item falling override, the `'exclude'` doctrine and
  `readSuggestionLines`' `includeFallingSkips` had nothing left to act on. The `rising` haircut and RL3 are untouched.
- **Tests.** Replay golden regenerated: items 2004 and 2005 move from dropped `falling` to kept in the band, churn
  and overnight-band scenarios; nothing else moved.

## 2026-12-06 — PLAN-WIKI-V2 folded

All five chunks shipped: WV1 + WV2 8890c13, WV3 c029140, WV4 f1ec8e8, WV5 1127e3a. The plan's rulings (parity, not
improvement; depth from the local archive; fail loud on a step change) and its accepted losses (thin items whose
365th point predates the archive; the app's 6h read stops at 30 days) are in `git show fc98eac:plans/PLAN-WIKI-V2.md`.
Nothing is left open.

## 2026-12-06 — /overnight 1.36: the nightly-low step is no longer extended (skills-only)

The "decay-trend trough projection" rule (extend the nightly-low step one night and bid there) is deleted, and the
"nightly-low trend check" no longer skips an item for falling lows alone. Two post-hoc archive reads, deciding
nothing on their own: a bid a full step under last night's low is touched about half as often as one at that low,
and a filled bid after three down nights earns no less than on an ordinary night for big tickets; mid-priced items
earn less after a run of lows in either direction. What the rule keeps is its real point: touch counts that predate
a reprice or a spike are stale. Outputs: `coffer-reports/2026-12-06-tp1/posthoc-overnight-decay-rule.txt` and
`posthoc-skip-rule-filled-bid.txt`.

## 2026-12-06 — WV5: archive holes refilled; empty payloads no longer stored early (pipeline-only, no bump)

DATA NOTE: the market archive gained buckets on this date. A live read that asked the wiki for a bucket seconds
after it closed got `{}`, stored it as a 0-row bucket, and every later check read that bucket as archived. The 1h
grain had no hole-fill at all. `storable` (`marketfetch.mjs`) now stores an empty payload only once the bucket has
been closed for the settle margin, `backfill-archive.mjs` treats a 0-row bucket stored inside that margin as a hole
(and corrects its `buckets` row), and the hole-fill chore covers 1h after 5m. One full-archive run refilled the
absent 1h buckets and the early-empty 5m and 1h ones; the buckets still empty are the ones the wiki serves empty
(game downtime). Refilled rows carry a `storedAt` on or after this date. Studies frozen and run earlier (TP1, BT19-R,
EPL2, SZF5, SZF6b, the fill model), and EPL2e's lookback, read the archive without them: a re-run can differ by those buckets.

## 2026-12-06 — TP2: the multi-day slope shift is deleted; TP3 frozen (APP_VERSION 0.76.14)

TP1's verdict acted on. `driftExitFrom` returns the diurnal forecast's next trough/peak with no slope shift, and
every surface that printed the shifted number is gone: the `drift-adj exit` clause on quote / positions /
read-window-range trajectory notes, the `ℹ drift-exit` scan footer and value note, the Trends page "Drift-adjusted
exit" line, and the "projected next-day" band in read-trajectory and validate-item. The forward "list at X" and
the `--cycle` prior now read the unshifted diurnal level, at the same confidence step as before; the
"list at X" cell drops its `~Nd hold` label (the horizon no longer moves the number). `diurnalForecast`'s own
intraday trend term is untouched and untested. Post-hoc checks (2-/3-day lines, quadratics, log fits,
direction by move size) all agree; a screen found one signal that beats flat, the late-evening price, frozen as the
prospective TP3 test (`join-anchor-projection.mjs`, powered 2027-01-05).

## 2026-12-06 — TP1: the trend-projection backtest, frozen

`join-trend-projection.mjs` scores flat, OLS-5, Theil-Sen and a damped Holt (fitted on era 1) on tomorrow's daily
low/high over the archive, item-clustered against flat. Pre-freeze review: a projection at or below 0 was dropped
rather than scored (favouring the extrapolators in crashes), now scored as 1 gp; R-TP-5 gained a 0.1-point minimum
effect. Freeze commit, then pin. Run: FLAT wins (era-2 loss 16.96% vs OLS-5 30.88%, the incumbent; damped 17.29%),
in every stratum but SPEEDING; TP2 takes the deletion branch.

## 2026-12-06 — WV2 review fixes: v2's newest hour, archive warning, aligned window

Review measured v2's per-item 1h trailing v1 by one bucket for part of the hour (07:00 vs 08:00 at 09:48–09:58 UTC;
both current at 10:04), which fails `vol24FromInputs`' end-of-window guard and drops quote/watch/book volume to the
UTC-day fallback. `seriesV1` now appends archive rows newer than v2's last row (1h and 5m), WV1 gained a TAIL line
(0 behind v1 on run 3) and the cut no longer files beyond-archive items as failures. `fetchTs` warns once when the
archive cannot open, and `fetchTsLive` also throws on a window start off the step grid. Run 3 (16 items, mostly thin
3rd Age gear): 6h and 24h PASS; 5m and 1h FAIL on 3 and 2 items, every miss an archive gap (PLAN-WIKI-V2 WV5).

## 2026-12-06 — WV3: the app reads Wiki API v2 (APP_VERSION 0.76.13)

`js/state.js` `API` is v2. `js/marketfetch.js` rounds averages half up in `jget`, maps `fetchTs` steps to v2
lookbacks (5m → 24h, 1h → 7d, 6h → 30d) and throws on a changed step, and reads the per-item and market-wide 24h maps
as bulk `/24h?timestamp=` yesterday (`jget24h`; the day before until it publishes). The browser has no archive, so
its series are v2's depth, shallower than v1's 365 points: `phase()`'s base reads 14–30 days instead of 14–91, and
app verdicts can shift on that (accepted, R-WV-6: the app is unused). Smoke test passed; a live headless load made
only v2 calls, rendered 220 finder rows and a 4219-item 24h map.

## 2026-12-06 — WV1 + WV2: the pipeline reads Wiki API v2 at v1 parity

v2 drops `timestep` (lookback only, step not guaranteed), rejects `/24h?id=` and returns two-decimal averages. The
pipeline now calls v2 and still hands every reader v1's series: `jget` rounds averages half up before any cache or
archive write, `fetchTs` fetches v2's lookback window (`fetchTsLive`, which logs and throws on a changed step) and
`series-v1.mjs` fills the rest of v1's last 365 non-empty points from the local archive (6h beyond v2's 30 days is
aggregated from archive 1h). `fetch24hOne` reads v1's per-item day as bulk `/24h?timestamp=`. `report-archive-gate`
compares against `fetchTsLive` so it never compares the archive with itself. The scan's `--stats` line counts series
that fall short of 365 points. WV1 (`wiki-v2-parity.mjs`, 60 items) passed all four checks on run 2, after aligning
both series on their common newest bucket (v1 and v2 publish it at different moments; run 1 kept). Accepted loss:
thin items whose v1 reach predates the archive (2026-06-02 for 1h) get the archive's depth instead. Untouched on
purpose: `archive-series.mjs` and `archive.mjs` (frozen DEPS), so their v1-era comments stand. Pipeline only; the
app moves in WV3.

## 2026-12-06 — Fold PLAN-CONVERSIONS; merge PLAN-EXIT-PACE into PLAN-BIG-TICKET

CNV1 (0fb0908) and CNV2 (2e8f0d2) shipped. CNV3 and CNV4 are conditions, not work: they moved into the `conversions`
provisional entry (decide-by 2027-01-31), whose pass test opens CNV4 and whose fail deletes both files. Plan text:
`git show 0b48c36:plans/PLAN-CONVERSIONS.md`. PLAN-EXIT-PACE's order already lived in PLAN-BIG-TICKET's "Sequence";
its text moved there unchanged as the "Exit pace" section (PX5 shipped 4e4d274; PX1–PX4 open). Frees two plan slots
for Wiki API v2 and PF8. Docs only.

## 2026-12-06 — BT19-R: fetching big tickets earlier does not pay (no reserve change)

BT19's 12-01 premise (the rank favours churn over big tickets) was unsound: the thin lane ranks only against itself,
so the BT19-M capital-aware rank was deleted unrun. BT19 now asks whether a thin-reserve policy that fetches big
tickets earlier earns more. `join-reserve-policy.mjs` (frozen 05189c5) replays admission on the archive every 30
min under today's top-12 (A), a starvation-first explore slot (B) and fetch-all (C). One run, all four
pre-registered statistics FAIL, with earlier entry earning LESS per unit in both eras; the episodes A never fetches
are net losers. The reserve stays as it is. Pipeline-only.

## 2026-12-05 — scan: churn's band partition checks that band rated the row

Under `--mode all`, churn dropped every row clearing `MIN_ROI` as "shown in band" without checking band. Band rates
only its own fetched rows, so Onyx bolts and others landed in neither table. Churn now drops such a row only when band
rated it this pass (band's full table; band renders first, whatever the config order). A kept row enters the digest
and suggestions.jsonl. `--stats`: `band-lane partition N (kept K not shown in band)`. Helper `partitionDrop`
(`capeff-digest.test.mjs`). Pipeline-only: no APP_VERSION.

## 2026-12-05 — cleanup: unmeasured and duplicate reads removed or demoted

Owner-approved package; each item removes or demotes output, none adds a claim.
- `/positions` `⇄ dwell (sell)` drops its FILL-NOW half (it equalled the table's Quick sell on every lot); REST-DAY stays.
  The quote's both-sides dwell line is unchanged.
- Scan and watchlist Rank cells drop `ttf~Xh`: an unmeasured time, pinned at the 3h prior on most rows. The TTF term
  stays in the rank; `fmtTtf` is deleted.
- `/positions` loses the `Paths` block (placeholder weights, never tested) and the `Rebid advisory` (`rebidAdvice` /
  `rebidBar`, "oscillates, rebid viable" with no prices); the app never imported either. BACKLOG holds the rebuild line.
- An UNRELIABLE hourly profile (`windowReliability`) names no peak or dip window: the `↗ window-clear` line keeps the
  peak level only; read-window-range markdown prints levels, skips the in-window lines, and `--window peak|dip` scores
  all-day. `--json` is unchanged, since verify-pick parses it and its frozen study splits on reliability itself.
- The window-clear line and the /positions trajectory print exact gp under 100k (`fmtP`), so 7,812 and 7,843 no longer
  both read "7.8k".
- The pace-driven sell-early trigger (`sellEarlyTrigger`, cushion fading + pace lagging) joins verify-pick's
  `WARN_RULES`: it prints and never changes the verdict, in verify-pick and validate-item alike (Vial of blood
  7,600→7,891 went NOT NOW → PASS (warn)). validate-item and the read-window-range markdown also print the held-lot
  volume frontier ask, via one helper `askFrontierNote` (`emit.mjs`) shared with quote-items.
- Withdrawn from the package: the scan `--mode all` churn/band partition change (the ranking is being redesigned). The
  rank rule (Vial: churn S+ hidden behind band C) waits on SZF6b2, since band ranks per unit and churn per lap
  (measured 2026-12-05: 44 of 46 rows would flip).
Dead-code deletions in `js/` (`rebidAdvice`, `rebidBar`, `fmtTtf`) change no app behaviour: no APP_VERSION bump.
Smoke test passed. The quotecore edit moves SZF5's frozen deps: run it from a worktree at its frozen commit or `--post-hoc`.

## 2026-12-05 — CNV2: read-conversion.mjs (PLAN-CONVERSIONS)

`pipeline/commands/read-conversion.mjs "<recipe or item>"` prices one set conversion on demand: the three bases per
direction at live prices (frontier at size 1 over the 8-day 5m blocks), the tax-cap saving on its own counterfactual
line, the trade in progress rebuilt from `fills.json` events (positions.json drops withdrawn pieces), and each leg's
rung ladder with its EPC1 class × side × zone rate. Never wired into a scan, positions or the loop (Ben). The 5m series
assembly validate-item used is now `itemBlocks` in `levelvol.mjs`, shared. Provisional `conversions` (decide-by
2027-01-31). Pipeline-only: no APP_VERSION.

## 2026-12-05 — CNV1: conversion leg math (PLAN-CONVERSIONS)

`pipeline/lib/market/conversion.mjs` prices a set conversion Ben chooses: net per direction (pack/unpack) on the
instant, live-edge and frontier bases, the remaining-leg ceiling, and the tax-cap saving as a counterfactual that
never enters the net. Recipes: the two cap-edge sets (Torva, Inquisitor's), by name. Pinned to the 12-05 Torva fills:
sale net 409,999,000, legs ceiling 97,706,000, +4,191,000 if the legs fill at their bid (planned), cap saving
3,116,160. A bond leg throws (retrade fee not modelled). No consumer until CNV2's on-demand command. Pipeline-only.

## 2026-12-05 — Fold PLAN-SCAN-PRECISION

SCP0 (the fail list, d471e11) and SCP1 (every verdict logged, 4e4d274) shipped; SCP4 was already true (both quote lines
have named the live price since aa02d36 / c11b385); SCP2 is frozen (2c8f032) and SCP3 acts on its result. What stays live
moved into `provisional.json`: `join-verify-outcomes` carries the run, the e6a55e2 ledger cut and SCP3's actions;
`verify-pick` carries the 20+-pick test against the fail list and the no-gate-without-gain rule; `ask-reach-decay`
keeps its cell. Plan text: `git show d471e11:plans/PLAN-SCAN-PRECISION.md`.

## 2026-12-05 — SCP0: the owner's fail list; two verify-pick gates become warnings

verify-pick blocks a pick only on five conditions, now written in its header and pinned by a test: the ask misses
break-even after tax, the bid is above the exit's max profitable buy, the 4h limit is spent, the ask printed on at most
one day of ten or more (FAIL), or there is no live price (UNKNOWN). `fadingBidAboveTodaysLow` (sole remaining cause of
204 of 711 logged FAILs) and `foldUnderBreakEven` (39; 253 FAILs flip with both) now warn: Ben ruled a warning is already the reading agent's
soft fail. Their unknowns no longer block either (as for every warning): 169 of 218 logged UNKNOWNs would now PASS.
Post-hoc on Ben's buys since 12-04: neither rule fired on any filled buy; the boots loss passed both. Each warning
text now carries its pitch guidance (no skill change).

## 2026-12-05 — Fold PLAN-SIZE-FRONTIER

Every chunk has an outcome: SZF1–SZF3b shipped (levelvol.mjs is the one home for volume at a level; the trail column
and validate-item read the k = 6 of 8 frontier with today covering); SZF4's fills cell was deleted when SZF5 FAILED
(C 0.62 vs the knee's 0.70; the `% of 24h vol` cell stays, provisional size-day-share); SZF6a reused campaigns.mjs; SZF6b ran with no winner and the current scan rank stays.
The ranking re-test moves to PLAN-ENTRY-PLACEMENT as SZF6b2 (EPC3). Rulings now live in levelvol.mjs's header; the
median-low follow-up is a BACKLOG line; leftovers keep their provisional decide-by dates. Plan text:
`git show e07f895:plans/PLAN-SIZE-FRONTIER.md`.

## 2026-12-05 — EPC1: first-offer completion rates by placement zone (the price card table)

`join-zone-fills.mjs` (PLAN-ENTRY-PLACEMENT EPL4) measures, from Ben's real offers, how often a campaign's first offer
completes within 24h by class × side × zone (through-live, live-to-band, beyond-band at placement). A pull counts as a
failure; a same-price cancel-and-re-place (a resize or relist) stays one unit. Both eras pooled, each era printed, the
ordering checked per era; offers from 2026-12-05 08:00 UTC (Ben now rests bids longer) are a separate group. Run 2:
ordering holds in both eras; beyond-band buys complete about 1 in 5 in every class. Feeds SZF6b2 (EPC3). Kaplan–Meier
was built and deleted: its risk set fell under 10 in every cell. Pipeline-only: no APP_VERSION bump.

## 2026-12-05 — SZF6b ran: no ranking beat net × size; the current scan rank stays

The frozen ranking test (`join-rank-outcomes.mjs`, f80aad0) scored 511 buy positions on realised gp per slot-hour: no
candidate passed its bootstrap/Holm bar, PACE at entry NO, FAST-FILL NO. A post-hoc pressure test showed net × size
itself near zero by cancellation: net measured at the bid against the 24h median ask ranks deep, never-filling bids
high; the scan's logged rank led on four days of rows; the fast-fill gap vanished once matched on bid depth. Owner
decision: keep the current scan rank (frozen default overridden, reason recorded) and build a price card first
(PLAN-ENTRY-PLACEMENT), then re-test the ranking on its expected net. Run output and scripts: `../coffer-reports/2026-12-05-exit-pricing-miss/`.

## 2026-12-05 — The frontier answers price for size only: validate-item drops its fill times

Owner, 2026-12-05: each signal has one job. The frontier says what price a size trades at; speed is a separate signal,
still unmeasured on whole positions (SZF6b). validate-item's rung tables lose their fill-time columns, the size table
loses fill hours, P(both) and gp/h for a share-of-24h-volume column, and the SPEED vs margin table is deleted. levelvol
keeps `timeToFill` for SZF5's frozen replay. The pending exit-timing fix for the round trip goes with it.

## 2026-12-05 — /positions shows the volume frontier ask; pace alone no longer steps an ask down

Each held lot gets a `⧉` line: the highest ask its quantity traded at or above in the last 24h and on ≥6 of 8 days,
own fills out (`askFrontierRead` in levelvol), and whether the live ask sits at or under it; when it does, the line says
a lagging pace alone is no reason to step the ask down, unless the last 6h run more than 1% under the last 24h (then the
frontier still holds the older peak and the line says so). Script output, not skill prose. Trigger: the Purple sweets exit, priced down to 4,100 off
hourly averages while the frontier read about 4,249; the owner's 4,149 filled in 7 minutes on one 10,000-unit buyer.
Post-hoc on SZF5's sell offers (decides nothing): matched on distance from the last hour's instabuy, asks at or under the
frontier completed within 2h 59% vs 48% above it (stratified weight 192); at or under it, 54% of 70 when the last 6h ran
>1% under the last 24h, 69% of 384 when steady. Scripts: `../coffer-reports/2026-12-05-exit-pricing-miss/scripts/`. Provisional `held-ask-frontier`. Pipeline-only: no APP_VERSION bump.

## 2026-12-05 — 5m archive holes refill themselves

`chores.mjs` runs `backfill-archive.mjs --grain 5m --days 2 --limit 400` detached every 6h from the read-time sync
(BACKLOG item, Ben 12-05). Routine reads fetch only the 5m leading edge, so about 6% of recent buckets went missing on
every item; one held the 6,040-unit Vial dump behind a 3-minute fill, invisible to every volume read. One wiki request
per missing bucket. Pipeline-only: no APP_VERSION bump.

## 2026-12-05 — the frontier's cushion gets a tripwire

Post-hoc re-score of SZF5's offers with the frontier built at 2× and 3× the offer size (decides nothing): within-2h
completion 67% of 604 covered at 3×, 13% of 15 covered at 2× but not 3×, 46% of 35 covered at 1× but not 2×, 45% of 381
uncovered. The 1×-only group (26 items) fills like uncovered, a lean toward a cushion on too few offers to act on.
Provisional `frontier-cushion` re-scores it on offers placed after 2026-12-05. Pipeline-only: no APP_VERSION bump.

## 2026-12-05 — review fixes after SZF5

validate-item's ASK rungs never print "instant": they are a round trip's exit leg, so they replay (an ask under a fresh
live low read instant, against the table's own footer). The `% of 24h vol` cell gets a provisional entry
(`size-day-share`): its C 0.70 was picked after SZF5's result on the same offers, so it is re-scored on later offers.
Stale plan and provisional text from before the FAIL fixed. Pipeline-only: no APP_VERSION bump.

## 2026-12-05 — the scan's size line shows units as a % of 24h volume

Each digest row ends with `N% of 24h vol`: the shown units ÷ both sides' 5m units over the last 24h, the ordering that
beat the frontier in SZF5 (Harrell's C 0.70 vs 0.62 over 2,109 real offers; lower fills faster). An ordering, not a
fill time. Ben 2026-12-05. scan skill 4.15. Pipeline-only: no APP_VERSION bump.

## 2026-12-05 — SZF5 FAIL: the scan's fills cell is deleted

The frozen SZF5 test (71b9b07) ran once on 2,513 logged offers over 240 items. CALIB passed (54% fill by the predicted
median, Kaplan–Meier, item-weighted), SHARE passed (65% vs 45% within 2h), RANK failed: Harrell's C 0.62 for the
frontier against 0.70 for the retired `~N clear` knee's qty / 24h volume ordering, in buys, sells and both halves. Per
the pre-registered rule the scan's `fills` cell and levelvol `sizeAtBid` are deleted, provisional `size-frontier`
with them; the no-cushion default reopens. validate-item and the verify-pick trail keep the frontier (not what SZF5
decided). scan skill 4.14. Pipeline-only: no APP_VERSION bump.

## 2026-12-05 — SZF5: the size frontier's registered test against real offers

`join-frontier-outcomes.mjs` scores levelvol as of each logged offer's placement (archive 5m, own earlier fills out)
against the offer's realised fill time: CALIB (Kaplan–Meier on realised ÷ predicted, item-weighted, cancels censored: 35–65%
fill by the predicted median), RANK (Harrell's C ≥ 0.55 and beats the retired `~N clear`
knee), SHARE (covered offers complete within 2h ≥15 points more often). The plan's ±50%-on-60% placeholder was replaced
before the freeze (Ben): a correct median scores about 0.27 on it. Rule frozen before any frontier prediction met an
outcome; the Vial anchor that chose the replay is excluded. Pipeline-only: no APP_VERSION bump.

## 2026-12-05 — SZF4: the scan's size line reads the frontier, not ~N clear

Each digest row's size cell drops `~N clear` (0.5% of day volume, unvalidated) for `fills all|½|¼ ~Xh`: the largest
share of the units the line shows that the market sold at or under the bid today and on 6 of 8 days (levelvol
`sizeAtBid`, 8 days of archive + the scan's live 5m, own fills out), with the median hours to fill from now's time of
day. Shown, never binding; provisional `size-frontier`, decided by SZF5. `digestRows[].clear` is now `.frontier`.
scan skill 4.13. Pipeline-only: no APP_VERSION bump.

## 2026-12-05 — SZF3b: time to fill from the same time of day; the frontier needs today too

levelvol's `timeToFill` replays as if the offer were placed at the current time of day on each of the 8 prior days
(was: from every whole hour). Still slow on the Vial anchor (median 14.7h vs 16.3h every-hour vs 1.0h actual on the
timed ask); SZF5 measures it. validate-item scores an entry at or through a live print ≤15m old as `instant`; a round
trip's exit leg always replays (it is placed after the entry fills). `frontier` itself now requires today's 24h block to cover the
size (bid: at or under; ask: at or above), so validate-item's chosen bid and size table stop letting cheaper old days
vouch for a rising item (Gourmet impling jar: chose 5,067 under a 5,725 day low; now 5,560 with no edge at size).
verify-pick's trail reads the same `frontier`. Pipeline-only: no APP_VERSION bump.

## 2026-12-05 — SZF3: the trail column sizes on the frontier; validate-item touches read raw prints

verify-pick's trail bid is now lift-only to the level where the units traded at or under it today and on 6 of the 8
rolling days (`trailFrontier`, levelvol's `frontier` at k = 6, 8 days of archive + live 5m), never under trail24, capped
at the band bid. It replaces the 24h rule (3× the units net of the heaviest hour; `trailSized` and `TRAIL_COVER_K`
deleted). Today must cover too, so older cheaper days cannot vouch alone on a rising item. On one saved scan (65 rows),
29 trail bids moved, mostly down toward trail24; `thin` now names the failed test, short history reads apart.
validate-item's touch counts and rung levels read the raw series (an own fill proves the price got there); units, fill
times and the frontier stay net of own fills. Pipeline-only: no APP_VERSION bump.

## 2026-12-05 — SZF2: one own-fill exclusion for the levelvol reads (validate-item, verify-pick trail)

`mergeM5` (archive 5m + live tail) and the own-fill deltas move to `levelvol.mjs`; new `subtractOwn` takes own buys off
the instasell volume and own sells off the instabuy volume, spilling a logged-out fill back to its slot's previous log
line for any item, by time only (a bucket's average price cannot say where a fill printed: a price filter rejected the
right bucket 30-40% of the time and was dropped). A fill that beat its own price crossed the spread and comes off the
other side (an at-touch cross stays invisible). Manual lines are one trade each. verify-pick's trail column subtracts
both sides (output identical on five live items, frozen data, re-measured after the review fixes); validate-item now excludes own fills on
both legs, so an item you traded reads slightly thinner (Vial: dip floor covered 2/8 blocks, was 3/8).

## 2026-12-04 — SZF1: volume-at-level helpers move to levelvol.mjs (no behaviour change)

`rollingBlocks`, `unitsAt`, `kOfN`, `sizeLevel`, `frontier`, `timeToFill` and their constants move from `validate-item.mjs`
to `pipeline/lib/market/levelvol.mjs`, the one home PLAN-SIZE-FRONTIER builds on. validate-item stdout diffed identical
before/after on two live items.

## 2026-12-04 — validate-item deep read, pace freshness 60m, verify labels (APP_VERSION 0.76.12)
- **`validate-item.mjs`** (provisional `validate-item`): the questions Ben asked by hand on every pick, in one
  read. Bid and ask rungs over 8 rolling 24h blocks (units at each level, time to fill from every hourly start),
  a full verify of the pair plus an automatic re-verify at the peak-window level, the size frontier (P(both legs
  ≤24h), and size with time shown with its doubled hours), a speed-vs-margin grid, the failing rule in words, the
  next-day projection, and own 1-unit probes at gross. verify-pick now exports `runTrio`, `readLog`,
  `readPrintBook` and `SHOWN` so it reuses them instead of copying them.
- **`PACE_FRESH_MIN = 60`** (`js/windowread.mjs`, provisional `pace-fresh-60`): pace judges the print's
  age against 60m. Before this, the 15m live-edge bar blanked thin big tickets to UNKNOWN (BACKLOG bug 21,
  removed). It also moves verify-pick's gating sell-early trigger and the held-lot fade trigger. The fade-entry
  read and the stale-print tag keep 15m on purpose. BT20's per-item scaled bar supersedes it.
- **verify-pick labels**: ✅ PASS / ⚠ NOT NOW / ❓ UNKNOWN. A warned PASS keeps ✅ and its `warn:` clause.
  Nothing parses the label text; rows store `status`.

## 2026-12-04 — trail24 bid sized to real volume (no APP_VERSION bump: pipeline-only)

Bug fix to the trail24 display and the `--scan` side-by-side: the cheapest hour's average often carried a sliver of
the order (churn) or one seller's dump (Armadyl crossbow: 22 of 23 units in one hour), so the trail column promised gp
the market would not give. The trail bid is now lifted (never deepened, capped at the band bid) to the lowest 5m level
where 24h volume at or under it, after dropping the heaviest hour, covers 3× the order (scan units, or limit left on a
single verify). Own buy fills (from the exchange log or fills.json) are subtracted from the cover; a fill logged at login spills back to
the buckets since its slot's previous log line, where it really filled. Lines read
`lifted X`, `lifted to the band bid`, `above the band bid` or `thin: 24h covers A of B`; the verify row logs `trailBid`. trail24 itself (EPL2e's arm) is unchanged.

## 2026-12-04 — verify-pick prints the trailing-24h bid beside the band bid (no APP_VERSION bump: pipeline-only)

Every verify line now carries `trail24 X→Y ±net`: the min avgLow of the 24 completed hours before now (EPL2e's trail24
arm) and the net at that bid. The verify row logs it as `trail24`. `--scan` ends with a side-by-side top-8 by gp per window
(net/u × the scan's units) at each bid, so the items each bid brings to the top are visible; the official order is
unchanged. Inform-only (Ben 2026-12-04: "just print both bids");
provisional `bid-trail-premium`, decided by EPL2e.

## 2026-12-04 — EPL2e scorer `join-trail-bid.mjs`, frozen blind (no APP_VERSION bump: pipeline-only)

The registered test of a bid at the trailing-24h low against EPL2's band bid, on items under 1m (Ben's ruling; the
dip-ahead variant and big tickets print beside it). EPL2's frame (levels, shared ask, bail, falling exclusion) with its own universe (adds ≥1m items
with ≥100m gp/day of flow), scored under EPL2f reach with strict and EF1 bounds, in two halves. Built and self-tested
on synthetic data only; it runs once 20 origin days are covered (provisional `join-trail-bid`).

## 2026-12-04 — `reachfill.mjs`: the EPL2f reach model (no APP_VERSION bump: pipeline-only)

An hour's chance of reaching a level comes from the item's own trailing-72h 5m excursions, shrunk to the EPL2d cell
with weight 12; a rest's chance is the max over its hours. It was confirmed on 150 never-traded items before it was
built; the module's per-hour reach equals that test's formula on every row of a re-drawn sample. No conversion step: on Ben's offers
resting 1h or more, reach used as the fill probability had the lowest Brier in each split (clearing max-hour in one of
three; worse on band buys); on sub-hour rests it over-predicts (about 40% vs 27%). EPL2e (24h rests) is its first consumer (provisional `reachfill`).

## 2026-12-04 — SCP2 scorer `join-verify-outcomes.mjs`, frozen blind (no APP_VERSION bump: pipeline-only)

The registered test for PLAN-SCAN-PRECISION: it scores verify-pick's logged verdicts against what each pick then did
on the 1h archive, at 2/6/24/72h. Max-hour fill is primary, with strict and EF1 as bounds (R-SCP-1 amended pre-data:
EF1 over-filled Ben's real offers). The cells, the verdicts and a decision table for SCP3 are fixed in its header.
Built and self-tested on synthetic data only; it runs from a worktree at its `FROZEN-AT` once the rows have their 72h
tail (provisional `join-verify-outcomes`, decide by 2027-02-28).

## 2026-12-04 — `backfill-archive.mjs` backs off the wiki on failed requests (no APP_VERSION bump: pipeline-only)

The wiki publishes no rate limit but asks for reasonable use. A failed request used to be counted and the next one
sent at full pace, so an outage would have kept getting hit about once a second. Consecutive failures now wait 2s, 4s,
8s, 16s and 32s (`failureBackoff`), and the sixth stops the run with a re-run note. A success or a genuinely empty slot
resets the count. Ran on a simulated outage (a preloaded rejecting `fetch`): the waits and the stop matched.
`backfill-archive.test.mjs` pins the schedule. A daily 5m hole-fill chore and the v1 → v2 API move went to BACKLOG.

## 2026-12-04 — BT22: an own offer's print is not market behaviour (encoded, no provisional) (no APP_VERSION bump: pipeline-only)

Ben's resting bid is often the top bid and his resting ask the lowest ask, so the live instasell or instabuy prints
at his own price whenever his offer trades. BT18 guarded only the watch Gate-2 verdict, and only an open lot's fill.
`ownOfferPrint` (`pipeline/lib/thesis/ownfill.mjs`) flags a side whose live print EQUALS a RESTING own offer
(`offers.json` via the new `readOwnBook`, or the live log where the surface already reads it); the note says whether
an own fill landed there inside `FRESH_HOURS`. GE matching fills at the resting offer's price, so while his ask rests
at P no instabuy prints above P, and his resting bid floors the instasell at P, whoever trades: the bias is mechanical,
and the skip prints n/a, never a reversed call. So no provisional (the scorer and the fill-only flags built earlier the
same day were deleted); the residual risk is a stale "resting" offer from logger lag. A bid flag never clears a
breakdown, Gate-2 CUT or CANCEL-BID (watch shows it as a note); an ask flag skips UNDERWATER, the Gate-D CUT-CANDIDATE
headline and FADE's cushion-and-pace half (the hours half still fires) in watch. Only an ADVERSE read is skipped; a
benign one stands. The shared `ownPaceSkip` drops a lagging pace in watch, read-window-range and `quote-items
--positions` (via `item-context.mjs` `ownBook`). verify-pick's reach rules (`sellEarlyTrigger`, `bidPullingAway`,
`fadingBidAboveTodaysLow`, `bidNotTouched`) return UNKNOWN `own offer at live, not scored` on a raw fail.
read-window-range does not sync, so a just-cancelled offer can still flag there; offers.json is local-log only, so a
phone offer never lands. Regime and daily-fit lines only append `own offer at the low|high`. Exception: a fill-backed
own bid is usually a fresh lot, so BT18 still clears its CUT for FRESH_HOURS; `own-fill-not-break` decides it. Rows log
`ownOffer` (watch/quote) or `ownPrint` (verify) beside BT18's unchanged `ownFill`.
`pipeline/experiments/own-offer-print-join.mjs` counts resting-offer prints across every ledger month. Tests:
`ownfill.test.mjs` (equality, benign-stands and both pace sides mutation-checked).

## 0.76.11 2026-12-04 — pressure band and probes deleted (provisionals `pressure-band`, `probes`)

Owner decision. **Pressure band:** `demandPressure`, `reachableBand` and the `PRESSURE_*` constants are gone from
`js/windowread.mjs`, along with every consumer: the `reachable` shadow field on quote/screen/watch co-log rows,
`read-window-range --pressure` (it now errors), and `join-exit-ev`'s `pressure` contender. The reverse-flip thin
big-ticket Sold-ref/Peak band now spans the recent-3 median daily high (`recentQuant(days,'ask',0.5)`, what the
band's base already was) to the sell-ref. The pressure top it dropped moved that cell by a median of 0.05%. The
forward scorers admitted rows only when they carried `reachable`, so they would have stopped accruing without
saying so. Admission is now `isCoLogRow` (`suggestlog.mjs`): `reachable` before 2026-12-04, so the historical pool
is unchanged, and `estConfidence` from then.
`join-reach-outcomes` adds two matched sets without pressure that keep accruing; the pressure sets stay as the
frozen record. **Probes:** the probe framework (`pipeline/lib/market/probes.mjs`, `pipeline/probes/` with dip,
froth, decant and anchor, and their logs) is deleted, along with the Probes column on quote and screen.
The screen's `⚠N×floor` durable-floor tag moves to a `Floor` column. The ⚓ round-number nudge on Est. buy/sell
is gone (`estimatePair` lost its `nudge` option), since Ben places walls by hand. The don't-rebuild evidence is
in `docs/MARKET-ANALYSIS.md` (probes) and the `js/windowread.mjs` tombstone (pressure). APP_VERSION bumped because
`js/windowread.mjs` and the `estimatePair` the app's barrel loads changed, although no app output changes.

## 2026-12-04 — askStar and the reach surface deleted (provisional `reach-surface-asks`) (no APP_VERSION bump: pipeline-only)

Re-run before its 12-31 decide-by, `join-exit-ev` again found askStar behind the best incumbent at 24h: −4.8%
[−9.2%, −1.9%] versus asym over 77 items, the same sign at 6h, 24h and 48h and in both era halves, and behind the
live instabuy too. Its median ask sat at its own reference (the median of the last 3 daily highs), so in practice
it was a fixed historical anchor that ignored where the live price sat. Ben ruled delete: `js/reach-surface.mjs`,
`js/exit-ev.mjs`, `read-exit-surface.mjs`, their tests and the fixture are gone. `join-exit-ev` survives as the
incumbent head-to-head and retirement instrument; its reference price and dispersion are now derived locally, giving
identical incumbent numbers on the same archive and running in seconds instead of minutes. "How long to clear at
price P?" routes to `read-window-range --ask P --window peak`. The same run nominates reachFold for exit retirement;
that is a BACKLOG decision, not part of this change. Code: `git show d03f82e:js/reach-surface.mjs`.

## 2026-12-04 — verify verdicts logged (SCP1) and the forward pace ledger (PX5) (no APP_VERSION bump: pipeline-only)

Both loggers collect evidence only from the day they ship, and both feed tests due 2027-02-28, so they went in
ahead of the BT sequence. `verify-pick` now appends one `verify` row per pick to `suggestions.jsonl`: the status,
every rule's result (a failed warning rule records `warn`), the numeric inputs behind them, the ask-reach decay and
fade reads at the ask, and every resting own offer on the item from the live RuneLite log. Stdout is unchanged.
These rows are verdicts, not suggestions, so `readSuggestionLines` skips them unless asked; no existing joiner can
attribute a fill to one. The `ask-reach-decay` note gets its provisional entry, decided by SCP2's decay cell.
`watch-positions` appends one input row per resting held ask per pass to `pipeline/.cache/pace-ledger.jsonl`
(`lib/timing/paceledger.mjs`): the ask, the live trio and print ages, the gap, the hour, whether the ask printed
today, and the resting own offers. It prints nothing. `experiments/pace-ledger-join.mjs` folds the rows into ask
episodes and joins each to its fills outcome; k, the bands and the read itself stay with PX1/PX2.

## 2026-12-03 — desk-session fixes: value lane in the digest, --nights shortfall said, anchor hint, pace prototype TODAY line (no APP_VERSION bump: pipeline-only)

From the 2026-12-03 investigation brief (items 12–14 and 16). `--digest` printed "no candidates" while value rows
existed: `renderValueMode` never fed the digest. Value picks now close the digest as an unranked lane (BUY-NOW
rows listed, WATCH counted), since they carry none of the flip inputs the block ranks on. `read-window-range
--nights N` scored ~15 days silently when asked for more; it now says the live 1h feed holds ~15 days and points
at `--trajectory --lookback` (the brief's "volume history starts 11-18" was this endpoint cap). The positions
footer adds a re-anchor hint once the cash anchor is over 7 days old; derivation carries an old anchor forward
correctly, so only off-ledger gp needs it, and a chore could not run it (it needs Ben's amount). The
`exit-pace-study.mjs --item` prototype prints whether today's ask already printed and labels near-empty
checkpoints `n/a` instead of a base on n=0.

## 2026-12-02 — the ⚓ anchor nudge sees the bigger round-number walls and spends a spread budget (no APP_VERSION bump: the app never injects the nudge)

`anchorNudge` read only the finest grid for a price's magnitude, so near 5,000 it saw walls at 4,980/4,990 and
never 5,000: the screen pitched a Lava dragon bones bid at 4,981, 19 gp behind the 5,000 queue. It now reads the
fine grid plus ×10 and ×100, coarsest first, so the most significant wall within 0.5% wins (4,981 → 5,001,
5,018 → 4,999). A price already leading a queue stays: one tick past any wall (7,651, 7,929, 4,999), or within 0.5%
past a coarse one (5,005); it moves only to escape the dead zone of a MAJOR, leading-digit wall (4,981 → 5,001,
30,010,000 → 29,999,999). A bid exactly on a wall goes one tick over it (5,000 → 5,001, was 5,011); 1,982 is no longer
nudged to 1,991, just behind 2,000; the 1gp grid is never a wall; and the 0.5% cap covers the whole give-up. Both
legs are now chosen together (`anchorPair`): the combined give-up stays within `ANCHOR_SPREAD_FRAC` of the pair's
spread (owner ruling: a 50k spread spends at most ~7.5k anchoring), the after-tax net stays above 0, and a finer
wall is the fallback when the bigger one is over budget (74,650 → 74,701, not 75,001). Legs are chosen inside the
live bounds, so a clamp never parks a nudged price ON the wall (Goading 43,001 → clamped 43,000). The header no longer claims the nudge
feeds no gate: the shown net is computed after it, so a pair the nudge erases fails the net-admit check.

## 0.76.10 2026-12-02 — backlog rulings: reach reason names its hours, inert Finder strategy selector deleted

Owner rulings on the chores queue. The reach validator's reason now ends with the local hour window it scored
(`ask 210 reached 3/7d 14–22h`). The Finder's Conservative/Balanced/Aggressive selector is gone: nothing read
its damp since `RATE_W` went, and backups stop carrying `strategy`. The value spec drops its `floor`/`limit`
gate entries, which `renderValueMode` never ran. `reconcile-reverse-flip.mjs` is deleted: since symmetric
matching a sold keep never lands in `unmatched` (a declared non-keep sold first still can: `add-manual-fill
--type banked` by hand); "I sold a keep first" maps to a sync. The Trends reach note keeps scored passes via
`reachNote` (its `/d$/` filter missed the new hour suffix); a 24h window reads `full day`. The cache-warm installer registers the 105-minute tick the live task already runs, so a reinstall no
longer regresses 5m capture. BACKLOG: drops and moves to Ideas as ruled.

## 0.76.9 2026-12-02 — backlog chores: cached 1h series with its age shown, /5m warm term, tax one-home pin

Small owner-ruled chores from BACKLOG, no change to any verdict, gate or rank.
- SP2: `read-window-range` and `read-schedule` read the 1h series through the screen's TTL cache
  (`fetchTsCachedAged`, one `TS_TTL_1H` in `marketfetch.mjs`). A cache hit prints
  `1h series cached Nm ago` in the header; a live fetch prints nothing new. `/latest` stays live.
- SP5: the cache-warm health check also reads the newest `/5m` bucket (`WARM_THRESHOLD_5M_HOURS`). The
  `/1h` term alone let a tick skip, and the bands walk only reaches two hours back, so skipped 5m buckets
  were lost on the routine path. The threshold is a judgment number tied to the task interval.
- E8: `quotecore.test.mjs` fails if a tax function is defined, or the plain `/0.98` inverse appears,
  outside `js/money-math.js` and `js/quotecore.js`. It matches names and that one literal only.
- SEP9a/d: `isBigTicketUnit` / `isBigTicketLot` sit beside `BIG_TICKET_GP` and every comparison goes
  through them (pinned by the same test); the screen's laps/day ceiling imports `REFILL_WINDOWS_PER_DAY`.
  `join-asym-outcomes` output is byte-identical before and after.
- The app's User-Agent derives from `APP_VERSION`; the pipeline's carries no version. SM4's header
  says what SM1 changed. BACKLOG drops the moot first-ask re-derive line.
- SM3 checked by replay: the two BANKED lines do not double-count; retiring them leaves realised unchanged.
- Not run on live data: the held-lot lines in `watch-positions` and `quote-items --positions` that now
  call the predicates (the book had no open lot).

## plans 2026-12-02 — EPL2 recorded: null on all three registrations (no APP_VERSION bump)

EPL2 ran as frozen from a worktree at cb957b6. A deeper default bid (p25 of the prior 14 daily lows) did not beat
the band bid in either era, so EPL3 is closed and the quoted bid stays the band bid. EPL1's placement line (never built) is
dropped, and EPL1b with it (Ben 2026-12-02); EPL1's dip-premium WARN, which EPL2 did not test, stays open. The big-ticket patient pair
lost in both eras, and the below-guide caution held in one half only. Full result, intervals and disclosures:
`plans/PLAN-ENTRY-PLACEMENT.md` under EPL2. Wave 1 of PLAN-BIG-TICKET and PX1 of PLAN-EXIT-PACE are unblocked.
`join-entry-placement.mjs` stays untouched until EPL2b's verdict (EPL2b imports it).

## pipeline 2026-12-02 — W3-1 live-crossability demotion deleted (no APP_VERSION bump)

The digest no longer sinks a row whose live spread is uncrossable (`quickRoi <= 0`), and `spread closed now`
no longer pre-empts `fill-now`. Replayed from the ledger against the 1h archive, real offers and closed lots:
at equal logged pair margin uncrossable rows completed and earned as well as crossable ones, the state
usually flipped back within the day, and the planned Phase 2 drop would have removed a large share of band,
watchlist and churn rows. Result recorded in BACKLOG "Measured: do not rebuild"; the ghost-band Decisions line
is gone. Also: lint-budget `--raise` (owner allowances), twelve-month archive retention pruned daily by a
chore, and the ledger stops logging `trancheComfort`/`trancheCeiling`.

## docs 2026-12-02 — PLAN-LEAN LN7, folded: README Files to one line per file (no APP_VERSION bump)

README's `## Files` section is one line per file, the history and measured results left
to git, module headers and test headers. Every removed claim's fate (DUPLICATE with its home, HISTORY, ENCODED)
is in `pipeline/experiments/LN7-FATES.md`. Headers that named README as the home of a command's limits now name
their own header. A review caught carried-over wrong one-liners (`termstructure.mjs` is app-imported) and fixed
them. LEAN is folded: LN1–LN8 shipped; its unmeasured success check is one BACKLOG Ideas line.

## pipeline 2026-12-02 — PLAN-ADAPTIVE-LOOP AL2/AL3/AL5, folded: the loop paces itself and stops (no APP_VERSION bump)

The monitoring loop was a fixed-interval cron: it fired every 15 minutes into an empty book, and into a book of
deep bids that touch their level a few days in fourteen. The cost was the agent turn per tick, not the script.
AL1 (f2b81ec) built the pure `pace()` tier engine; this lands its consumer, the driver doctrine and the fold.

- **AL2, `run-loop.mjs`.** Every tick ends with `# pace: <TIER> → next wake ~Nm (why)`, or
  `# pace: IDLE → STOP the loop … Restart: /loop node …` once the book has been empty two ticks. The wake is the
  tier's, never sooner than the next due action, so `--watch`/`--scan` are the fastest the loop goes. The
  recommendation is stored as `loop-state.json` `recommend`; the script schedules nothing. New glue
  `pipeline/lib/loop/tick.mjs`; `watch-positions.mjs` writes a `pace` block into `last-report/watch.json`
  (its own post-filter lot and alert counts, the tightest class cadence, each offer's verdict and
  deep|committed placement), which the tick reads when it postdates the loop's last watch pass. `--status`
  answers "should the loop start"; `--mute` holds auto-start off until an offer outside its snapshot appears.
  One row per tick goes to `.cache/loop-ticks.jsonl`.
- **AL3, doctrine.** `pipeline/MONITORING.md` §Cadence: run the loop under `/loop` with no interval and
  schedule each wake off the pace line. It holds the tier table and the auto-start trigger table.
- **AL5, skills.** `/scan`, `/positions` and `/morning` close on `run-loop.mjs --status`; `/overnight`
  states that it never starts the loop.

Where the build departs from the plan as written:
- The plan had run-loop cache each bid's deep|committed class in `loop-state.json`. `watch.json` had no
  machine-readable verdicts to join it to, so the watch pass now emits the whole block and no second cache exists.
- `DRY` does not switch the watch pass off: that pass is the sync, and the sync is how a new offer is seen.
- A loop presumed dead diffs nothing against its old snapshot, so a restart on a deep-bid book reads `DEEP`,
  not `ACTIVE` for one tick.
- When the tier is slower than `--watch`/`--scan` the `# next due:` line gains a `paced TIER: next wake`
  suffix. Every other pre-existing line is byte-identical.

Honest limits: every cadence in `pace.mjs` is a placeholder that prices attention, not P(fill), and nothing has
scored them. On a book holding a thin big-ticket lot the class cadence is 3m, so the tier is `ACTIVE` and the loop
runs at its caps: it slows only for books that are quiet by the watch pass's own classes. The auto-start doctrine
was not exercised in a live agent session. AL4 (a cheap fill poll between ticks) was not built: BACKLOG, Ideas.
Plan text: `git show f1b8926:plans/PLAN-ADAPTIVE-LOOP.md`.

## 0.76.8 — 2026-12-02: backlog sweep, small fixes, dead code out

An audit checked every `docs/BACKLOG.md` line against the code. Fixed:
- **Bug 22:** `retrojoin` keyed realised round trips on buy time alone, so two items opened in the same second
  shared one. Now keyed `itemId:buyTs`; a test pins it.
- **Bug 19:** the `--mode reverse` header names each rejected item's gate reasons.
- **Bug 21:** `bondFee` with no guide returns null, and the bond branches of `netMargin`, `breakEven` and
  `maxBuyForExit` refuse instead of pricing the bond fee-free.
- **16f:** the value lane never admits the bond (its ranges cost the 2% tax, not the retrade fee).
- **Finder bond margin:** items are priced before the guide loads, so every fresh page load showed the bond with a
  fee-free margin until a manual Refresh. The bond is re-priced when the guide lands; a null margin now shows a null ROI.
- **16g:** `restartBlindSuspects` walks each slot in `supersedes()`' wall-clock order, so a newer cancel read from an
  older file no longer leaves a phantom restart suspect.
- **16a:** a validator window outside 1..24 hours fails the niche spec check (`validate.mjs` wraps it mod 24).
- **Dead code:** the Finder's old `RATE_W`/`ratingParts` risk score (written, never read since AP4) and the unused
  `tranche` option of `isThinBigTicket` are gone. The Finder's strategy selector is now inert (BACKLOG line).
- **Docs:** GLOSSARY gains `reverse`; FILLS-PIPELINE's schema blocks list `withdraw`/`banked`, manual slots 8+ and the
  closed-row flags, and §5.1 states the FIFO placement-time clock; the daemon registry names the commands that sync.
  Test hygiene: `MIRAGE_PLACEMENT` imported instead of a bare 0.85; stale `pipeline/modules/` comments now say `probes`.
BACKLOG lost the fixed lines plus the moot ones (SEP14, TR1, GN-1, RC-S3 text, backup UTC, 500k, bug 18 → BT8,
the pressure ask → its provisional entry, 16b, 16d, 16h, and bug 11: still in `js/watch.js`, dropped because the app is
unused). GLOSSARY drops its amplitude-niche history pointer (LORE keeps it).

## pipeline 2026-12-01 — BT6-R: BT6's pre-registered results land (no APP_VERSION bump)

BT6 ran on the real archive, frozen at c6dad7e. Each provisional entry acted as its pass test said.
- **Cell 3, `cut-trigger-level`: NULL → deleted.** `cutTrigger`/`CUT_TRIGGER_DELTA` (`levels.mjs`), the support
  escalation and its armed graze (`convictionGate` #2/#5, the `cause: support` alert, the `approaching cut-trigger` note),
  the below-support streak in `watchstate.mjs` and the gate's `bigTicketUnit` input are gone. Support stays as a
  description line (`support X [· live below it]`) and a `recovery-read` driver. The printed +7.6% is an artifact of
  control matching: most controls were the origin one 72h step earlier, so the control window is the fall into the
  breach. Fair versions are about +0.5 to +1%: no sign that price keeps falling after a breach. The evidence covers ≥10m
  items only; the delete also reaches sub-10m lots, as pre-registered.
- **`bigticket-base-token`: PASS → promoted.** The verify-pick base token stays. It is a weak caution: a higher base
  position did slightly worse, measured with tercile cuts at about p20/p41, not at the p90 extreme. The scan skill
  calls it a caution, never a credit, with no calibrated level.
- **Cell 1 (the BT9 gate): UNDERPOWERED in the post era.** The pre-era expected-fill contrasts are positive only
  through the fill model's one-sided reach credit to arm b; touch-as-fill hold−cut is about 0 in the pre era. Pre rows are
  fixed, so a June re-run could only print INCONCLUSIVE: BT9 (BT9a, BT9b) is closed now (ruling 1). `PLAN.md`'s
  `momVerdict` out-of-scope line carries the measured reason; BACKLOG gains the do-not-rebuild line.
- **Cell 2 (Ben's own lots) and own-fill:** anecdote, small n; they decide nothing. `own-fill-not-break` stays open and
  keeps the logged raw `momPct`.
Deleted: `join-cut-outcomes.mjs` + its test (every cell answered), the `bandPop`/`breakEven`/`lotValue` ledger fields
and `bandPopOf` (no reader left), `cut-trigger-context.test.mjs`. Tests changed by design: `alert-cause` (no support
cause; below support raises no headline at any size), `watchstate` (the structural cases replaced by a no-escalation pin),
`levels`, `suggestlog`, `fade-alert`, `emit`. The BACKLOG "counterfactual join" idea keeps only its vetoed-rows half.

## pipeline 2026-12-01 — PLAN-BIG-TICKET BT6: the registered cut study, built, not run (no APP_VERSION bump)

`pipeline/commands/join-cut-outcomes.mjs` is the measurement BT9 waits on (ruling 1). On EPL2's grid, a ≥10m item (priced
at the origin) whose band-proxy bid fills and draws a production Gate-2 CUT within the hour scores four arms after tax:
cut at the instabuy, hold to the 45-day base floor with an ask at the every-day rung (marked to market at the horizon),
cut only if the Gate-2 CUT persists 30 minutes, or only if any CUT reads at `FRESH_HOURS` (Gate D included). The ask leg is weighted by the EPL2d
fill model (sha pinned); touch-as-fill is a sensitivity. `--power` prints the arm-blind MDE first. It also prints the
`cut-trigger-level`, `bigticket-base-token` and `own-fill-not-break` lines their provisional entries name, and cell 2
(Ben's own ≥10m lots). FROZEN-AT is the placeholder, so a real-archive run refuses; nothing has been run on real data.
`suggestions.jsonl` held rows gain `momPct` (raw, kept through BT18's suppression), `bandPop`, `breakEven` and
`lotValue`. Tests: `join-cut-outcomes.test.mjs`, `suggestlog.test.mjs`.
Ben's pre-freeze rulings: arms execute at the next 5m print; fills at or under the base floor are their own stratum;
the tripwire reads the instabuy at or under the floor, as production does; a pass is any arm clearing every condition in
both eras, touch-as-fill sign included. The plan gains BT19 (a rank that does not favour churn and scales with capital),
which absorbs BACKLOG #12.

## pipeline 2026-12-01 — PLAN-BIG-TICKET BT18: the lot's own fill is not a breakdown print (no APP_VERSION bump)

Ruling 8, provisional. On 11-30 the boots CUT fired on Ben's own fill: a deep bid that fills becomes the latest instasell,
under the 2h low. `ownFillRow` (`pipeline/lib/thesis/ownfill.mjs`) sets `mom` to clean when the live instasell equals the
`buyEach` of an open lot whose FILL time is within `FRESH_HOURS` (exact equality: GE prices and logged fills are whole gp;
any of several fills counts). A lot's `buyTs` is when its bid was placed, so `readOpenPositions(…, { fillsPath })` adds
each lot's latest real fill at its price from `fills.json` (`buyFillTimes`: only events where `filled` rose, so a late
cancel or re-emission is not a fill) and, as the group's Gate-D `fillTs`, its earliest real fill since the oldest
placement (a same-price top-up does not refresh it). Bug fix on
the same root: Gate D's fresh-entry softening read the placed time too, so a rested deep bid that just filled got no
"fresh entry" protection; every pipeline caller now passes the fill time (momVerdict untouched). A lower print, an older lot or no own lot change nothing. Watch applies it when it builds the row, quote
through `positionStage` (`ownLots`), trigger-alerts before its push; `readOpenPositions` groups now carry `lots`. The lot
note says `own fill print — not a break`; the ledger keeps the raw `mom` and adds `ownFill: true`. The app (`js/`) keeps the old read. A falling regime still cuts an underwater lot
separately (N10). `provisional.json` `own-fill-not-break`. Tests: `ownfill.test.mjs`.

## pipeline 2026-12-01 — PLAN-BIG-TICKET BT5: FADE prints no sell price at entry (no APP_VERSION bump)

Watch's `FADE` alert printed a price-to-sell-EARLY on a lot minutes old, off the hours-under-profile half alone. The
price clause now prints only when the reach-margin composite fired; that price was never measured. The alert itself
(which halves fire, `FADE_MIN_HOURS`, `join-fade-outcomes`) is unchanged, so an hours-only alert still fires, without a
price. Tests: `fade-alert.test.mjs`.

## 0.76.7 — PLAN-BIG-TICKET BT17: the floor validator's over-2.0-swings tier is a caution

Ruling 6. `floorValidator` (`js/validate.mjs`) no longer rejects a buy more than `FLOOR_REJECT_RANGES` (2.0) typical swings
above its durable floor: that tier is a caution with the same reason text. The screen keeps caution rows (only a reject
is `continue`d; `validator-caution` in `--stats` counts flagged rows, not drops), so these rows now show with the
`⚠ caution` footer line and reach the ledger. The tier's reject was unmeasured because it dropped the row before
logging. The one reject left is the recent-trend knife: caution plus a falling trend, at any elevation. On one real
`--mode all` pass, band rejects went 11 → 1 and survivors 68 → 76 (Sanguinesti staff at 2.14× among them); churn rejects
5 → 1 with survivors unchanged (later gates took them). The app's Trends note colours the tier gold, not red.
`provisional.json` `floor-reject-tier` is settled by BT8. Tests: `termstructure.test.mjs`.

## pipeline 2026-12-01 — PLAN-BIG-TICKET BT4: docs say what the code does (no APP_VERSION bump)

`/overnight` 1.34 no longer says big tickets survive the posture: it drops every thin row (so every thin big ticket)
until BT16, with the thin reserve at 6 overnight. Watch's `BID-BEHIND` line names the next dip window
(`read-schedule.mjs -c`) instead of "nudge up", matching the never-chase rule. `/scan` 4.6: `--max-price` overrides
the derived cap rather than "only narrows". MONITORING drops "hair-trigger" for thin big tickets and "nudge" for
`BID-BEHIND`; SKILL-TRIAGE marks the overnight chase sweep as judgment (no code runs it). The floor validator's reject
wording waits for BT17, which changes that tier. Tests: `alert-cause.test.mjs` (the `BID-BEHIND` string).

## pipeline 2026-12-01 — PLAN-BIG-TICKET BT7b: thin reserve default 6 → 12 (no APP_VERSION bump)

Ben's ruling 2 (deployable ~150m): `THIN_RESERVE_DEFAULT` (`gatecandidates.mjs`, read through `thinReserveFor`) is 12.
Under `--posture overnight` it stays 6: surviveMode drops thin rows after the fetch there, so extra slots would only
displace velocity rows (until BT16, ruling 3).
The slots come out of a fixed pool, so fetches and wall time do not grow; the warm-run measurement is in the commit.
The BACKLOG "widening loses" line is amended in place. `provisional.json` `thin-reserve-12` (decide by 2027-03-30,
counted in scan passes) reverts it unless slots 7–12's ≥10m rows beat the displaced rows on reach-qualified net.

## pipeline 2026-12-01 — PLAN-BIG-TICKET BT7a (TR2): what a thin-reserve slot displaces (no APP_VERSION bump)

`thinDisplaced` (`admission.mjs`) is the non-thin survivors at a baseline reserve minus the survivors at the live one,
both pools on one rotation clock. The screen's existing per-niche admission aggregate row in `suggestions.jsonl` now
carries `thinReserve`, `thinIds` (the thin lane in rank order, so the slots past the baseline are identifiable),
`displacedVs` (`THIN_RESERVE_BASELINE`, 6) with the `displaced` ids, and `big10m` (fetched survivors, held lots included, at
admission mid ≥10m); none of them under `--admission legacy`. `--verbose` prints one `thin reserve N displaced k vs 6: …`
line per niche. Default output is unchanged. Tests: `admission.test.mjs`.

## pipeline 2026-12-01 — PLAN-BIG-TICKET BT3: the multi-week base and the declaration prompt come from the scripts (no APP_VERSION bump)

`verify-pick.mjs` appends `base <N>d live p<pos> ↗|↘ <older extreme> (MM-DD) → <newer> (MM-DD)` to the line of a bid
≥10m per unit; `p` is the live instasell's position and the arrow says whether the range rose or fell, so a downtrend
is never read as a base (`isBigTicketUnit`): the
45-day deep range from the local archive, the same `history1h` + `deepRange` read as `read-window-range --trajectory
--lookback 45`. No archive rows, no token; no fetch; no rule reads it, so the status never moves. It costs one archive
read per big pick. Watch appends `· undeclared — node pipeline/commands/declare-thesis.mjs set …` AFTER rendering the note and `--brief` line
(so the dot and verdict matchers never see it) of
an undeclared ≥10m-unit holding on the first pass of each holding episode (`undeclaredPrompt`, `watchstate.mjs`), with
no abort level filled in. Quote does not print it: it never writes watch state. declare-thesis now refuses a placeholder or non-numeric
`--tripwire`/`--exit` (and a placeholder `--path`) instead of keeping the old value. `/scan` 4.5 adds an adverse-selection
line on the token and drops big-ticket entries from the 45-day trajectory step only for the base range (the ask-vs-highs
check still uses `read-trajectory --lookback 45`); `/positions` 2.2 acts on `· undeclared`.
`provisional.json` `bigticket-base-token` is settled by BT6's base-position stratum. Tests: `bigticket-base.test.mjs`.

## pipeline 2026-12-01 — PLAN-BIG-TICKET BT2: the cut-trigger is context on big-ticket units (no APP_VERSION bump)

`convictionGate` takes `bigTicketUnit` (unit cost ≥ `BIG_TICKET_GP`, the per-unit reading `screen-flip-niches.mjs`
`isBigTicket` and the fade/asym studies already use); when set, the structural escalation (through the cut-trigger, or
below support persisted) and its armed graze never fire. The `support … · cut-trigger … · live through it` note still
prints. This does not quiet a big lot: the structural step ran ahead of Gate-D and LIST-TO-CLEAR's clear and masked them,
so a Gate-D CUT-CANDIDATE or CLEAR headline now shows after its own persistence instead. The relief on such a lot is a
declared thesis (BT1 thesis-armed); whether Gate-D itself is too strict is BT6/BT9's question. `isBigTicketUnit`
(`watchstate.mjs`) is the one test both callers use.
Units under 10m are unchanged. `provisional.json` `cut-trigger-level` is settled by BT6 cell 3; a null deletes
`cutTrigger` and keeps support as description. Tests: `cut-trigger-context.test.mjs`.

## pipeline 2026-12-01 — PLAN-BIG-TICKET BT1: one cause per alert; a declared thesis covers a Gate-2 CUT (no APP_VERSION bump)

Every held-verdict alert in `watch-positions.mjs` (`heldAlert`: CUT, CUT-CANDIDATE, LIST-TO-CLEAR, NO-READ, DIURNAL,
SHOCK, structural, UNDERWATER, FALLING; not FADE or the bid alerts) now ends `· cause: <gate>` (`heldCause`, `item-context.mjs`), naming
the one gate that fired. `cutGapClause` no longer appends `through cut-trigger`: on the anchor lot it was attached
to a Gate-2 CUT and to a structural alert alike, so the skill's "execute, do not re-argue" read a placeholder level as
the cause. The breach now marks the held note's own support line (`live through it`). The compact verdict tags key on
the action before the gate, so `WATCH — fresh entry` and `HOLD — ask filling` no longer print the Gate-D cut rationale.

Ruling 7: an unexpired declared thesis with live above its tripwire covers a Gate-2 breakdown CUT. `convictionGate`
arms instead of escalating, `heldAlert` raises no headline, and `heldDisplay` keeps the plan frame with the CUT in its
machinery parens; the plan line reads `HOLD (overrode cut) … (machinery: CUT 2h-break)`. At or below the tripwire,
or past its date, the CUT headlines as before; with no thesis nothing changes. This retires the TG1/VN-4 invariant
that a thesis can never silence a breakdown CUT, and deletes `breakdownThesisAnnotation`, which no caller with a
display could reach any more. `[flicker]` is unchanged. `/positions` 2.1: the `through cut-trigger` order is gone, a
`cause:` precedence line is added, and on lots ≥10m the override is a declared thesis with an abort level.
`trigger-alerts.mjs` still pushes on the raw verdict and never read a thesis; unchanged.

Review fixes. A thesis now binds only its own lot: `episodeThesis` (`holdthesis.mjs`) drops an entry declared before the
holding's episode start (`episodeStartTs`, `positions.mjs`: the first buy since the item's open quantity was last
zero, so a FIFO roll mid-holding does not move it) minus `THESIS_EPISODE_SLACK_S`, so a plan from an earlier holding of
the same item cannot silence the next one. This also closes the older leak where such a stale entry silenced UNDERWATER, CUT-CANDIDATE and LIST-TO-CLEAR.
`reverseFlip:true` and ts-less entries keep the old lookup. On a lot the frame governs, the watch note, `--brief`
row and plan line all list `display.frameExit`, the one exit the frame rendered (declared, else the diurnal ask from
`thesisDiurnalExit`, which quote now computes too, unless that ask carries a spike-top/stale flag: then the hold price), floored at break-even by `frameListAt`; never the cut price.
`convictionGate` takes `nowMs` and reads expiry through `thesisExpired`, the one test the frame also uses. Tests:
`alert-cause.test.mjs`.

## pipeline 2026-11-30 — PLAN-ENTRY-PLACEMENT EF1 and the EPL2b script (no APP_VERSION bump)

`pipeline/lib/market/expectedfill.mjs` scores `placement.mjs`'s round trip with fills as probabilities from EPL2d's
model. It is a separate module because the harness is a dependency of frozen tests. With a strict model it returns
the harness's numbers exactly; `expectedfill.test.mjs` checks that differentially. `pipeline/commands/join-exit-placement.mjs`
builds EPL2b as specified, on EPL2's frozen helpers, with expected fill as the registered secondary. The
`ask-never-reached` provisional entry carries its run. Frozen tests run from a worktree at their FROZEN-AT, so later
edits to shared modules cannot block them.

## pipeline 2026-11-30 — PLAN-ENTRY-PLACEMENT EPL2b v2 spec and EPL2d fill model (no APP_VERSION bump)

EPL2b now replays the band pair for every liquid item instead of scoring the scan's logged picks, which only see what
today's gates pass. It compares the hard `askNeverReached` gate with a replayed expected-net policy, and adds a
gate-validity line. The spec was reviewed three times and is not built yet.

EPL2d: replays treat an hour's average as its extreme. On Ben's trade log, resting offers often filled when the
average never reached the price. `pipeline/lib/market/fillmodel.mjs` estimates the chance that real trades went past
the average, from hours with full 5m data. `pipeline/commands/join-fill-model.mjs` is its pre-registered validation
against the strict and touch rules on Ben's resting offers. Frozen at 406e681 and run once: the verdict is WIN on every
pre-registered condition; `join-fill-model.mjs` prints the numbers. A post-hoc check found resting duration alone
does not predict fills, so logger lag does not explain the result.

## pipeline 2026-11-30 — PLAN-ENTRY-PLACEMENT EPL2c: the reverse-flip test built (no APP_VERSION bump)

`pipeline/commands/join-reverse-placement.mjs` implements EPL2c on the EPL2a harness. At each origin it pairs the
reverse lane's own rule (CUR, rebuilt from the production quote, shape and gates over the 5m archive, as
`reverse-gate-study.mjs` did) against a relative rule (REL: sell when the median of the last 3 hourly mids is at least
1.05 × the 7-day median mid, rebuy 7% under that median). Each cycle is scored as its return against holding plus
the leave-one-out return of the ≥1m gear basket, so a broad slide earns nothing. `--selftest` runs a synthetic
market with hand-computed expectations, and `main()` was exercised on a synthetic `--db` archive. It has not run on
the real archive. Its FROZEN-AT check, `pipeline/lib/signal/frozen.mjs`, also names any imported module that
changed since the frozen commit.

Pre-data amendments (flagged to Ben). CUR needs the 5m archive, so the pre-09-30 era spans 5 independent 14-day
blocks at most, and the plan's "8 blocks in both eras" would have deleted the lane by construction: the count now
applies to the post era only, and both intervals must still exclude zero. A win also needs REL to beat holding, not
just CUR. No post-era number is printed while the post era is underpowered. The process runs at a fixed UTC−8 clock,
so CUR's production day cuts fall on the study's days on any machine. The real archive is refused unless the script and its
dependencies match the frozen commit (`--post-hoc` overrides and says so). The `reverse-flip-gates` provisional pass
test is amended to this verdict, as the plan specified.

## pipeline 2026-11-30 — PLAN-ENTRY-PLACEMENT EPL2a + EPL2: one placement harness, and the registered entry test built (no APP_VERSION bump)

EPL2a. The fill/exit/bail core that `crash-entry.mjs` held privately is now `pipeline/lib/market/placement.mjs`.
It provides a resting order (strict or `≤`, at least one unit on the side), the end-of-window bail (last print, or
`median24`, which ignores a junk bucket), the after-tax round trip (sell-first is a reverse flip), and
`scoreRoundTrip`/`scorePaired`, whose arms share one exit and one bail so they cannot drift apart. A level carries the
ts of the newest bucket it read, and the harness refuses one that was not readable at t. `crash-entry.mjs` fills,
exits and bails through it. `join-crash-entry.mjs` stdout and `--json` are byte-identical before and after: the old
and new code ran side by side on the same archive state, and that state did not change during the runs. `holm`
moved to `cluster-ci.mjs` (a shared helper).

EPL2. `pipeline/commands/join-entry-placement.mjs` implements the plan's pre-registered rule, which is copied into
its header along with every reading the plan leaves open. It covers the primary, the p50 secondary, the
descriptive rows, and the big-ticket and below-guide registrations; below-guide is skipped when
`pipeline/.cache/guide-series/` is absent. `--selftest` runs a synthetic market whose expected values were worked
out by hand. It has NOT been run on the real archive: the script and selftest are reviewed and frozen first, and
the commit sha then goes into the header's FROZEN-AT line. Until then the script refuses the real archive, and its
output says whether the file still matches the frozen commit.

Pre-data amendments from the pre-run review (flagged to Ben for veto). Every depth arm is capped at the control bid,
because a GE bid above market fills at market; uncapped, the p25 arm sat above control on a measurable share of
setups, which built a mechanical bias into the contrast. With the cap, the bottom-quarter cohort is a zero contrast,
so it is now descriptive and p50 is the lone, uncorrected secondary. A horizon is scored only when the archive
covers its whole window; otherwise early exits would be kept while late bails were dropped. A registration with
fewer than 4 clusters says INSUFFICIENT DATA instead of null. The below-guide WARN is proposed only when under-guide
items underperform. The per-item read names the `obs_item` index; synthetic output is identical with or without it.

## 0.76.6 — 2026-11-30 — log falling-excluded rows; drop the reverse gate's false rationale

`falling-exclusion-study.mjs` was INCONCLUSIVE in the pre-09-30 era on its merits and UNDERPOWERED after it (too
few days). Falling-excluded band/churn rows were never logged, so post-era evidence could only come from watchlist
proxies. They are now logged (active posture only), at their quote pair, as
`admitSkip:'falling'` (never surfaced; provisional `falling-skip-log`). No behaviour change: `readSuggestionLines`
skips them unless asked (`includeFallingSkips`), so `/analyze` and the joins read the same ledger as before. The reverse-flip
gate's "rising continues, so the rebuy comes higher" comment is removed: `reverse-gate-study.mjs` measured rising
items reverting most. The gate itself is unchanged pending its decide-by. APP_VERSION bump for the comment in a
served module.

## 0.76.5 — 2026-11-30 — the DL2/DL4 dip/flush loop is deleted (scan skill 4.4)

Ben approved deleting the reactive flush dip-buy loop after a pre-registered experiment and an adversarial
review both returned FAIL. The loop never fired in use: no `dipLoop`, `FLUSH` or `FLUSH-SIGNAL` row exists in
`suggestions.jsonl` or any monthly archive since DL2 shipped on 2026-07-10, and `--dip` ran only as a single
pass. `pipeline/experiments/dl-flush-replay.mjs` replayed the production rule over the 5m archive and failed
its gp test: sized by fill volume, gp/day sits under the 250k floor on the pre-registered DL4 universe; only the
whole liquid universe clears it, by taking every trigger with no slot or capital limit. A per-trade % edge over
a distance-matched control appears on the wider universes, not the live pool. The numbers live in the script's output, not here.

Deleted: `flushSignal`, `nominateDip`, `pruneDipPool`, `reconcileDipPool` and the `DIP_LOOP_*`/`DL4_*`
constants from `js/quotecore.js` (no app module imported them; the bump is for the shared-module edit);
`watch-positions.mjs --dip` (now exits with a pointer to the experiment), its FLUSH alert, the dip-pool fold and
the `dipLoop` ledger field; the scan's DL4 nomination pass and its `Dips` coverage slot (and `coverageLine`'s
now-unused `note`); `dip-watchlist.json` and its place in the `--publish` add-list; `dipLoopAudit` and
analyze-record's dip-loop section (ask-headroom is now §4); `pace()`'s `dipArmed` input; `diploop.test.mjs` and
`dl4nominate.test.mjs`. Kept, because they are different concepts: `recentDirection` and `dipPostureValidator`
(DP1), the ⬇DIP probe, windowread's `dipPool`/`dipWindow`, `DIURNAL_DIP_MARGIN`, `limits.mjs`, and
`read-window-range --window dip`. BACKLOG's DL3 idea becomes a do-not-rebuild line. The experiment keeps a
frozen copy of the deleted functions so it still runs. `falling-exclusion-study.mjs` and
`reverse-gate-study.mjs` are registered beside it in `pipeline/experiments/README.md`.

## 0.76.4 — 2026-11-30 — the amplitude lane is deleted; PLAN-ARCHIVE-HISTORY folded (scan skill 4.3, overnight 1.33)

Ben approved deleting the multi-day **amplitude** flip-niche (`--mode amplitude`, part of `--mode all` since
2026-07-19). It never made money as a strategy. 25 closed lots coincide with amplitude picks (+9.33m), but none was
run as the 4-day cycle: 19 sold within half a day, 19 were also band or watchlist rows, and 1 of 25 sold at or above
the amplitude ask. Every forward measurement is negative: DT1 measured −813k per entered cycle; PLAN-WEEKLY-CYCLE
§3 found p50/p50, amplitude's own pair, the worst cell (−1.8%); a scratch replay with a bail read −2.4% per entry in
both eras (ungated, unreviewed). `verify-pick --scan` already excluded amplitude rows and the scan skill said "never a pick", and
the lane had no `provisional.json` entry. Its absolute 14-night median levels share the flaw that misread Masori
body's 45–59m oscillation. The question it asked moves to PLAN-ENTRY-PLACEMENT EPL2 as the big-ticket multi-day cell.

Deleted: `js/amplitudescreen.mjs`, the `amplitude` estimator family, the spec and its `VALID_*` entries,
`gateAmplitudeCandidates` and the amplitude branches of `rankAndSlice`/`pickFetchPool`, `renderAmplitudeMode` with
`--hold-days`/`--amp-ask-q`/`--amp-bid-q`, `reachPhaseNote`, `weekdayProfile` (`WEEKDAY_LABELS` stays for
`read-window-range --lookback`), `OSC_DETECTOR_NIGHTS`, `amplitudeShadow`, `amplitudeRetro` and analyze-record §2b,
`join-amplitude-outcomes.mjs`, verify-pick's amplitude exclusion count, and the `amplitude-retired-estimators` doclint
rule. `--mode all` is now band + churn. The `reverse` spec's dormant `estimator` moves from `amplitude` to `value`.
Historical `mode:'amplitude'` rows in `suggestions.jsonl` still read: `HORIZON_BY_MODE` keeps their 2-day claim window
and analyze keeps the mode tunable, as it does for the deleted spread and rising niches. `oscillationVsKnife` stays
(experiment-only consumer now). The two DT1b/WK1 experiments are reproducers that need `git checkout 09cbdbc`.
Two ripples. The amplitude gate was what made `--mode all` re-derive the deployable pool with live market refs, so
`--mode all` now re-derives explicitly; without that, band/churn's `THROUGHPUT_CAP_GP` and `MAX_PRICE` would have
fallen back to the conservative figure. And the band watch reserve no longer shares fetches with amplitude's reserve,
so each reserve-admitted watchlist id costs its own survivor-only `/1h` request. Measured once (not a test), old and new
code side by side in temp copies, `--mode all --top 20`: band (26 of 235 gated) and churn (5 of 124) tables
byte-identical, 86 → 54 unique items fetched, and the digest loses the amplitude row. APP_VERSION bumps because
`js/flip-niches.mjs` and `js/estimators/families.mjs` are app-imported; nothing the app renders changes.

PLAN-ARCHIVE-HISTORY is folded: HD0/HD1 landed in 09cbdbc, and its only open chunk (HD4, `weekdayProfile` at archive
depth) is moot. Full text: `git show 09cbdbc:plans/PLAN-ARCHIVE-HISTORY.md`.

## pipeline 2026-11-30 — verify-pick: two placeholder gates become warnings (no APP_VERSION bump; scan skill 4.2)

Masori body 52,700,001→54,805,601 was NOT NOW on two rules that rest on placeholder thresholds: `askRarelyReached`
(`EXIT_REACH_MIN = 0.5`, n≈0, an absolute 14-day count that read a trough-start window of a 45–59m oscillation as a
climb) and `staleLivePrint` (`QUICK_FRESH_MIN = 15`m for every item, however thinly it trades). Ben
ruled both WARN. A missing live print still gates, as the new `noLivePrint` (UNKNOWN); an old print still leaves the
pace triggers unevaluable, so Masori now reads UNKNOWN rather than NOT NOW, and the UNKNOWN names the print's age. The exit check is two-tier: the
new `askNeverReached` still blocks an ask that printed on at most 1 day at any hour over ≥10 days (Piscatoris
teleport, 1/14), and `askRarelyReached` warns above that. The real exit test is
PLAN-ENTRY-PLACEMENT EPL2b (relative, conditional on the entry, scored forward with a bail cost).

## pipeline 2026-11-30 — PLAN-ARCHIVE-HISTORY HD0 + HD1: the history reads can see the archive (no APP_VERSION bump)

Ben asked why "historically, is Monday midnight a good time to buy X" was answered from the live ~15-day feed (2
Sunday→Monday pairs) while the archive held 26. Two causes: no command read archive depth for a history question,
and nothing printed the archive's real depth, so stale prose ("~70 days") got quoted.

**HD0.** `backfill-archive.mjs --dry-run` prints each grain's span (`oldestBucket`, new in `archive.mjs`), opens the
DB read-only, and accepts `--days all`. The stale depth prose in `archive-series.mjs`, `fill-surface.mjs`, the
6h-pin test and README is now dated past tense.

**HD1.** `read-window-range.mjs --lookback N` (so also `read-trajectory.mjs`) prints the per-day table N days deep,
weekday-labelled with the 2026-09-30 guide era marked, plus a `deep range` line (floor/ceiling and where live sits).
It deepens description ONLY: the classification, projection, drift exit, `phase()` guard and reach keep the live
14 days. An adversarial review measured why: `phase()` on 180 days of history flips 82 of the top 300 items, 75 of
them to `base`, which would switch off the post-shock forecast refusal. `pipeline/test/lookback-guard.test.mjs`
fails if any guard or estimator call receives the deep series. Measured once (not a test): the default path's
stdout and `--json` are byte-identical to before (fetch cache, two items), and with `--lookback` every field except
the deep rows is identical. `--lookback` needs ≥15 days; the table shows that many complete days. New seam `history1h` + `deepRange` in `archive-series.mjs`, whose provisional entry is removed
(its pass test, a live consumer, was already met). A new `@ask` routes "historically / vs its history / Sundays vs
Mondays" to it. Weekday-shift reads were NOT built: PLAN-WEEKLY-CYCLE's WK2 found no per-item weekly cycle.

## pipeline 1.9.1 — 2026-11-24 — PLAN-LEAN LN2 bug fixes (no APP_VERSION bump)

- Held-lot "typical exit" rungs (`quote-items.mjs`, `formatExitRungs` in `emit.mjs`) mark each rung under break-even and end with `BE <price>`. Never floored.
- When the drift projection degrades (`driftExitFrom` null, or `floorSlope` null/non-finite) an oscillating row printed "trough phase — floor holding". It now prints "oscillating — floor slope unavailable". Display only; no gate or rank change; no APP_VERSION bump.
- `REPO_DIR` is the checkout the code lives in; a worktree sync no longer writes the live book.
- One manual-slot rule (slot 8 and up); the book is unchanged.
- Scan digest (LN5): `digestRows` in the screen dump; under the block, a per-4h-window size line, a `Δ vs` line against the last complete same-scope scan (`pipeline/.cache/digest-prev.json`), one counts line per flip-niche, and a coverage line. No change to rows, order, grade, rank or the ledger.
- `own-picks.json`: buys the owner picked are reported as `ownPick`, outside every niche. `deriveCandidates` proposes real niches only.
- `verify-pick.mjs --scan [N]` checks the last scan's digest, churn and top N band rows at their screen prices, off the new `laneRows` in the screen dump. Judgement rules, printed scan, `screen.json` and the ledger unchanged.
- PLAN-LEAN LN5: `verify-pick.mjs`, `read-rows.mjs`, `read-book.mjs --lots`, a plan line per held lot, and digest size / Δ / crowded-out / coverage lines. Inform-only.

## pipeline 1.9.0 — 2026-11-23 — the circular asym probabilities and `--asym` retired (APP_VERSION 0.76.3)

- **`pAsk`/`pBid` are gone** (`asymPair`, `asymEstimate`, the `asym` shadow, and every "printed/touched k/Nd" tally
  built on them: `◆ asym fill`, the `⇄ dwell` REST-DAY half, the accumulation table's Day-low bid). Each level was
  scored against the array it was drawn from, so the tally was the quantile read back. The prices survive and the ask
  is still a live exit estimator. The asym rank and `screen-flip-niches.mjs --asym` (now a one-line "retired" error)
  went with them; `tallyCounts` is deleted. Logged history keeps the old fields; `join-asym-outcomes.mjs` tolerates
  rows without them.
- **Process guards.** `lint-budget.mjs` (size ceilings, plan cap, provisional expiry), `chores.mjs` +
  `backup-data.mjs` (self-run private backup, announced outcomes staleness), and tests pinning the archive query
  plan and `analyze-record` output size. Nightly publish is now on request only.

## pipeline 1.8.0 — 2026-11-23 — indexed archive reads, the depth model retired, a readable analyze-record (no APP_VERSION bump)

- **`seriesFor` pins `INDEXED BY obs_item`.** With no planner statistics SQLite chose the primary key and
  scanned the whole grain per item; row-identical results, roughly 20x faster.
- **The depth model is gone** (`clearableAsk`, the `depthExit` shadow, the `read-window-range` depth flag, its
  outcome scorer, and the `depth` contender in both exit scorers). It did not beat its null — the window's
  median hourly high. Logged history keeps its `depthExit` fields; nothing reads them. The pressure band
  (`reachableBand`) is a separate read and survives. The depth-exit plan is deleted.
- **`analyze-record` lists only taken ask-headroom flags**, in text and `--json`; the rest are counted.

## pipeline 1.7.0 — 2026-09-22 — the FADE promotion: a fading day must ALERT, not annotate (no APP_VERSION bump — console/pipeline + skills)

PLAN-HOLD-FADE-ALERT HF1–HF5, born of the Diamond dragon bolts 09-21 miss: today's HIGH sat 30–50 gp
under its 7d-profile HIGH for twelve consecutive hours before the sell side broke, the fade was in
every watch pass's NOTES (`cushion fading · pace lagging · ask-reach decay`), the loop relay reads
only `alerts` + `table`, and three CUT alerts were relayed as "the 1–6 gp flicker class" while the
quick-sell was 40–80 gp through cost — through a named 2,624 tripwire.

- **HF1 — `join-fade-outcomes.mjs`, the pre-registered measurement.** hoursUnderProfile ≥ k vs a
  stated replay of the shipped 2h-momentum breakdown, paired cost (r = cost(miss)/cost(falseAlarm)),
  item-clustered CIs, null branch named before the run. Decisive run (400 seeded items, 114,070
  origins): **R-HF-2 stood** — k ∈ {2,3,4} beat the baseline at r=3 with CIs excluding 0, and lose
  decisively at every r ≤ 2; both signals lose to never-alert below r ≈ 2.5; the big-ticket stratum
  is where the hours trigger is weakest (r\* ≈ 7–8). `FADE_MIN_HOURS` = 4, the LARGEST CI-supported
  k. The `reachMarginTrigger` composite scored r\* 8.87 as a 4h-drop predictor — it ships on
  doctrine (the already-shipped ⚠⚠ promoted), not on that number. An exploratory 40-item smoke run
  showed the null branch firing; the decisive spec reversed it — the pre-registration governs, and
  mid-wave code/docs written under the smoke assumption were reconciled before landing.
- **HF2 — the `FADE` alert + one shared trigger.** The ⚠⚠ price-to-sell-EARLY composite moved out of
  `read-window-range.mjs`'s renderer into `js/windowread.mjs` `reachMarginTrigger` (equivalence
  pinned by an exhaustive shape matrix — live fetches make a golden stdout diff unreproducible);
  `watch-positions.mjs` promotes the fade into `alerts[]` (level `FADE`, additive beside CUT,
  either half fires, magnitude-first text with the BE-floored fold list-at). The app never reads
  `watch.json` (grep-verified), so the new level is console-only.
- **HF3 — CUT magnitude + `[flicker]`.** `cutGapClause`: CUT/CUT-CANDIDATE text carries the signed
  quick-sell gap vs cost and BE, `[flicker]` at |gap to BE| ≤ `FLICKER_GP` (6 — a description of
  the band actually overridden, not a measurement), and `through cut-trigger <t>` when breached.
  The `/positions` override rule amended in place (1.72): override ONLY on a `[flicker]` tag; a
  tripwire printing through ends the override that pass.
- **HF4 — the `fading-day` entry cue.** `softBuyRead` downgrades an @floor `buy now`/`favorable` to
  `▽ caution — exit side fading today` when the caller's `fadeEntryRead` (hourly-lmh.mjs) fires
  either half at the row's candidate exit ask; both entry surfaces wired (screen digest cell,
  quote-items note — the note carries the `highs under 7d profile Nh (−X gp)` magnitude). Verified
  live: the bolts themselves printed the new caution on a real quote the day the cue shipped.

Fixtures: `fade-outcomes.test.mjs` (scorer core incl. the bolts 12h shape end-to-end),
`fade-alert.test.mjs` (FADE + cutGapClause), new blocks in `hourly-lmh.test.mjs` /
`windowread.test.mjs` (incl. the trigger-equivalence matrix). Full result + caveats: README's
`join-fade-outcomes.mjs` entry. Execution shas: PLAN.md Discovered fold entry.

## pipeline 1.6.0 — 2026-09-10 — dwell-aware pricing: the ⇄ dwell line (no APP_VERSION bump — console/pipeline + skills)

Born of a live miss the same day: two legs meant to REST ALL DAY were recommended at the live
fill-now edges (the bludgeon buy at the live instasell 17,835,594; the Marlin ask at the live
instabuy 3,885). Root causes, per the plan's exploration: the posture doctrine was BINARY
(active vs overnight — "daytime, away ~8h" fell into active), BID-side only (no rule anywhere
priced a resting ASK off the day distribution), and the output contract accepted "fills on
current prints" as a timing target, so a fill-now price passed every check undeclared. The fix
is a printed COMPARISON, never a silent swap (gate-on-error-cost):

- **`formatDwell` + `tallyCounts` (`pipeline/lib/render/emit.mjs`)** — the one renderer for the
  new core-tier `⇄ dwell` note: FILL-NOW pair (live edges, pays per-TIME) vs REST-DAY pair (the
  full-day `asymPair` quantile levels — the RAW levels, not `asymEstimate`'s live-clamped guards —
  with in-sample touch tallies, reality clauses, volume pools; pays per-FLIP), nets at each pair.
  `tallyCounts` extracts the nAsk/nBid tally arithmetic `formatAsymFill` used, one home. On
  `quote-items.mjs` runItems (both legs) and runPositions (sell leg, ALL lots; a declared thesis
  exit is labelled and never silently replaced or claused; nets vs the lot's cost via
  `netMargin(avgCost, level)` — not the pair's own deep-bid net, the reverted held-asym confusion).
  Pinned by `pipeline/test/dwell.test.mjs`.
- **`quote-items.mjs --dwell=attended|away|overnight`** — the stated dwell horizon, logged as the
  lean `dwell` ledger field (suggestions.jsonl; absent = not stated; DISTINCT from `posture`, a
  clock heuristic) so a retro can score fill-now vs rest-day recommendations against realized fills.
- **Overnight accumulation table gains a `Day-low bid` column** (`screen-flip-niches.mjs`) — the
  rest-day deep level + tally beside the 2h-band `Bid`. ANNOTATE-ONLY by owner decision: the
  Capital/Cum math still keys `Bid`; the swap is retro-gated on /analyze data.
- **Doctrine** (skills scan 3.12 / positions 1.71 / overnight 1.31 + `docs/MARKET-ANALYSIS.md`
  "Two objectives, two prices"): the posture rule generalizes to "Entry AND exit aggression follow
  the DWELL HORIZON" (attended / away-hours / overnight, BOTH legs); every relayed price carries a
  basis token (`(fill-now)` / `(rest-day, touched k/Nd)`) beside its timing target; the positions
  step-down ladder is explicitly an attended play; /overnight's chase sweep is two-sided (asks at
  the live instabuy raised to their rest-day rung before walking away).

## pipeline 1.5.0 — 2026-09-09 — the declared plan becomes the frame (PLAN-THESIS-FRAME TF1–TF3; no APP_VERSION bump — console/pipeline + skills)

The interpretation layer stops leading with CUT on lots Ben is deliberately flipping over several
days (WPC §9 — the crossbow rendered `CUT … free capital` one day into its registered five-day
hold). Three chunks, all presentation/interpretation, nothing gates:

- **TF1 — `declare-thesis` refuses a non-gating path declaration.** The trap that motivated the
  plan: `set … --path` with no numeric tripwire printed "declared plan" while the convictionGate
  thesis branch no-ops without one — declared-but-inert, invisible to the declarer. Now it REFUSES
  (exit 1, `pathDeclGate`) unless the entry carries a numeric `--tripwire`, a dated `--until`, or
  the explicit `--no-tripwire` frame-only override (which prints "CUT headline stays live").
- **TF3 — thesis-as-frame verdict rendering** (`item-context.mjs`, the ONE shared renderer; mock
  owner-signed 2026-09-09). A declared lot above its tripwire renders
  `PLAN <path> · day k/n · exit X @ window · abort < Y · until <date>`, the machinery read in
  parens WHENEVER it disagrees (show-both; the one suppressed state is a bare mv-null UNDERWATER —
  being underwater IS the plan), and past the `--until` date the frame HARD-LAPSES to
  `PLAN EXPIRED <date> — reassess · machinery: <full verdict>` — the moment the CUT frame should
  come back loudly. `declare-thesis --until <YYYY-MM-DD>` writes the date into the previously
  display-only `horizon` field (`parseHorizonDate` in holdthesis.mjs is the ONE shape test; legacy
  free text renders as before). The 14d TTL prune is UNTOUCHED (owner-decided: cycles run ≤2wk, so
  the date lapses loudly before the TTL can silently prune) — a beyond-TTL date warns at write
  time instead. Render-only limits, stated: the alert-layer thesis silence and the ledger's raw
  token are byte-unchanged, an expired-but-unpruned entry still silences headlines above its
  tripwire until TTL/clear, and the internal persistence token stays `HOLD — per thesis` so
  pre-TF3 watch-state never re-arms. The VN-4 breakdown annotation survives unexpired and is
  DROPPED on a lapsed plan (a dead plan vouches for nothing).
- **TF2 — the measured cell beside the falling warning** (WPC §6 branch (iv)'s ship — reorder,
  don't rewrite). On a `{crash-risk, cooling}` row with a quotable WK4 dislocation cell,
  `quote-items.mjs` (quote + positions) prints the existing `formatDislocation` line DIRECTLY
  under the regime warning, which gains only `→ measured cell:`; mild-cooldown (unmeasured) is
  untouched and non-falling rows keep their original note order. The digest — THE decision surface
  (owner: "I just see the digest"), which carries no falling warning at all — instead gets its
  context-together fix: the decay `↕` + dislocation `◇` lines now render in ONE `per-item notes`
  section grouped by item, not per-kind sections that split one item's context across blocks.

Skills: `/positions` 1.70 (the frame is the verdict cell — report in the plan's terms; falling
label ≠ standalone veto) and `/scan` 3.11 (relay digest notes with their row). Fixtures:
`thesisframe.test.mjs` (20 groups — the three mock lines, EOD expiry semantics, the display-less
renderer path, the VN-4 kill, digest grouping) + the re-pinned `verdictpersist.test.mjs`. Bump
rationale: the DISPLAYED verdict vocabulary changed (`PLAN …` / `PLAN EXPIRED …`); the raw ledger
vocabulary did not.

Review round 1 (same release, follow-on commit): watch-positions now threads the declared thesis
into the shared verbose renderer (pre-existing gap — the VN-4 annotation never reached watch's
action line, so the two surfaces could disagree on an annotated Gate-2 CUT); TF1's refusal moved
BEFORE the session-thesis write (a refusal no longer prints partial success or keeps the display
text); `--until` without `--path` warns instead of dropping silently. Round 2: the `;` in
`— reassess; machinery:` and inside the VN-4 annotation read as a sentence end to watch's
`firstSentence`, truncating the note line's machinery/deferral clause — both separators are now
` · ` (render-only; masked in practice by the untruncated table cell).

## pipeline 2026-09-08 — the WK4 dislocation/yield surface (PLAN-WEEKLY-CYCLE WK4; no APP_VERSION bump — console/pipeline only)

The inform-only surface the WK3 measurement earned, in the two owner-aligned homes: the scan's
**decision digest** (a `dislocation (WK4 …)` block under the table, rendered rows only — the
enrichDigestAskDecay pattern) and **`quote-items.mjs`** (bare + held-lot views, note kind
`dislocation` ◇). One new PURE module owns everything measured:
`pipeline/lib/signal/dislocation.mjs` — the WK3 taxonomy extracted verbatim (the experiment now
re-imports it; `--audit` verified byte-identical across the move, killing the drift surface), the
measured class×depth cells as provenance-stamped constants (deep buy cells ONLY for
trailing-split-robust beyond-lane classes; potion-dose/bulk-commodity/rune deliberately absent;
bigticket `lane:'owned'` → the no-double-count line; elevated ≥+4% wait/sell cells descriptive),
the strictly-trailing 15d deviation read (≥12/15 prior days, ≥3 rows today, ≤6h fresh — silence
otherwise), and the `waitSavesGp` after-tax inversion behind the owner's "wait ~4d to save X gp/u"
quote line (always "~4d" — the registered horizon; never a false-precision "2 days"). Honesty
constraints shipped in the line itself: lag-entry magnitude (not the same-day upper bound), the
at-volume figure beside it (the deep edge is volume-fragile — executability binds), class
attribution on every number, silence over hedging. Fixtures: `pipeline/test/dislocation.test.mjs`
(12 assertions — taxonomy order, day-t exclusion, valid-day floors, absent-cell silence, savings
arithmetic). INFORM-ONLY: gates, sizes, re-ranks, prices — none.

## 0.76.2 — 2026-09-08 — ampWalkForward gains an opt-in per-entry detail collector (PLAN-WEEKLY-CYCLE WK1)

`js/amplitudescreen.mjs` `ampWalkForward({ collect: true })` now returns `entriesDetail`
(`[{ entryTs, bid, ask, outcome }]`) alongside its aggregates — which are byte-identical whether or
not the flag is passed (suite 31/31; independently verified old-vs-new, 0 mismatches over 65 archive
items in review). No app surface passes the flag; the bump is rule-5 policy (`js/` is the deployed
app graph via `js/estimators/families.mjs`), not a behavior change. First consumer:
`pipeline/experiments/wk1-weekday-split-study.mjs`, whose pre-registered NULL branch fired — the
lane's entries show no detectable weekday structure (plan §0 "WK1 result" is the one home for the
numbers; a first-commit prose baseline of 59.2% was corrected to the per-item 64.4% in review,
CLAUDE.md rule 12's derived-numbers-in-prose failure mode, now encoded as script output).

## pipeline 1.4.0 — 2026-09-08 — the buy line learns what it already knew (PLAN-ENTRY-CONFIDENCE EC1–EC4; console/cue surfaces only, no APP_VERSION bump — `js/` modules changed but no app-rendered behavior did: the app consumes `windowStats().days` (unchanged) and never renders `formatFloorCeiling`/`estPairCells`)

From the Avernic defender hilt post-mortem (bought 0.061% off the suggested price, CUT-CANDIDATE
2h16m later — the *execution* was faithful; the *confidence* the tool attached was wrong). The plan
was a problem statement; the executor's mechanism landed as:

- **EC1 — the failure is SYSTEMATIC, measured first as the plan demanded.** Over deduped
  `suggestions.jsonl` screen rows (759 item×days): **60.6%** of shipped buys sat above their own
  `dipReality.typicalLevel`; **median premium ≈ 0.95× the entire expected net** (p75 2.08×); 27.8%
  exceeded the whole net. Archive backtest (369 items × ~70d, 21,013 item-day cells @21:00 local):
  **44.1%** of `rising` floor labels had the forming day *already* under the last completed low, and
  that contradiction means "cheaper entry likely" — the next 3 days print below the current floor
  **88.5%** vs 53.1% — while forward floor *slope* is unpredicted either way (the rising label itself
  carries ~no 3-day direction information: 48.0% vs 45.7% base). Monotone certainty verified
  8,463/8,463. Full record: PLAN.md's fold entry (the plan file is folded + deleted per lifecycle).
- **EC2 — the monotone-certainty forming read** resolves the plan's guard tension WITHOUT an
  elapsed-fraction estimator: a forming day's low only FALLS, so `forming.low < a completed-days
  statistic` is decided at any hour. `windowStats` now RETURNS the partial-day aggregates it always
  computed and discarded (`forming`; `days` unchanged — and this discard is why `fc.forming` was
  structurally null in production and the "provisional" clause NEVER rendered: Defect 3's answer).
  `floorCeilingTrack({ forming })` emits `formingContradiction` (`under-trough` = break certain at
  day end / `under-last-low` = label stale); `formatFloorCeiling` stale-marks or withholds a
  rising-flavored label; `softBuyFloorCue` gains `stale-uptrend` (rising + under-last-low) and routes
  under-trough to `caution`. Threaded at quote/positions trajectory, read-window-range (trajectory +
  scored), and both scan soft-buy sites; the regime GATE (`regimeDrift`), `driftExitFrom` slopes and
  `join-exit-ev` replay deliberately stay completed-days-only (documented at each site). The pinned
  false-break test's SPIRIT is amended with an argued reason (its "not a real daily low" premise is
  wrong for the low side — the break it suppressed is certain, 8,463/8,463); its LETTER stands
  (slope/`floorBreak` statistics stay completed-days-only). New tests are mutation-verified (3
  mutants, each breaks the suite).
- **EC3 — the dip level reaches the buy line.** `estPairCells` renders ` · dip ~L prints r/nd — buy
  +P above` (⚠ `… (≥ the whole net)`) off a caller-attached `est.dipRef` when the buy sits above a
  ≥half-of-days dip level; both the scan and quote attach it. Arithmetic over fields already computed
  AND already logged — nothing new logs, `screen.json` untouched. This is the check that would have
  caught the hilt (paid 2.7× the trade's whole net over a 6/7d level).
- **EC4 — Defect 5 dissolved as methodology, not data.** `read-window-range.mjs` bare defaults to
  `--window 0-8`; the plan's "full-day" table was the 00:00–08:00 window (its 09-06 "full-day low"
  is exactly the 07:00 bucket), so window-low-below-"full-day"-low compared two OVERLAPPING windows.
  Live `/timeseries` verified bucket-identical to the archive on the hilt — no source divergence.
- **Hilt corrections against the plan's draft:** on true full-day buckets the entry-time cue was
  `healthy-trend +171,745/d, run falling ×1` (not `rising ×5`), the forming low sat 26k ABOVE the
  last completed low (so EC2's triggers would NOT have fired for the hilt — EC3 is the hilt's own
  save), and the plan's Defect-2 "unguarded sites fold the partial day back in" is behavioral
  fiction — `windowStats` strips today everywhere, so all sites already agreed; the real defect was
  uniform time-of-day blindness plus the discarded forming read. The relayed `+235,079/d / rising
  ×5` stays untraced (consistent with a 0-8-window basis).

## pipeline console — 2026-09-08 — drop accounting goes behind `--full`: the winners view stops narrating losers (PLAN-FLOW-DIET FD7; pipeline/skills/docs only — render + cache-dump change, so no APP_VERSION or PIPELINE_VERSION bump per the version.mjs discipline)

FD1 stopped the scan from *rendering* losing rows but kept four footer lines whose whole subject
was those rows — `rejected:`, `skipped N unprofitable…`, the winners-filter `Skipped:` line, and
`crowded out:` — so every winners-only niche still ended in a roll-call of losers. Ben's ruling
(2026-09-08): behind `--full`.

- **`dropAccounting()`** (exported, pure, `screen-flip-niches.mjs`) is now the ONE home for all
  four families: wording, the diet gate (`--verbose` emits nothing; `--full` emits the exact
  pre-FD7 lines), and a structured **`drops`** summary `{reject+rejectReasons, skippedUnprofitable,
  winnersFiltered (name+net), crowdedOut (count/best/reason)}` attached to every niche report in
  `pipeline/.cache/last-report/screen.json` on EVERY run, identically across views.
- **The "filter you cannot see" doctrine moved rather than died**: the check is no longer a stdout
  relay but (a) `drops` in the dump — directly addressable, not serialized prose; (b) the diet
  pointer line now ends `· drop accounting` when a pass dropped anything (where it lives, never
  what it was); (c) `/scan` v3.9 carries the suspicious-removal recipe (read `drops` / re-run
  `--full`) instead of the relay mandate; (d) `pipeline/test/drop-accounting.test.mjs` pins
  presence AND absence off the same builder (4 named mutants confirmed red), so a renamed family
  or flipped gate both fail.
- **`rejected:` was ruled INTO the cut deliberately, not lumped**: it is validator output (the
  falling-knife guard), a different failure mode from loser noise — but under winners-only the
  reader doesn't audit absent candidates from stdout; the "why didn't X appear" question is what
  the `drops` recipe + pointer exist for, and the line still prints under `--full`.
- **The FD1 stdout `Skipped:` line was DELETED** (unreachable by construction on band/churn/scalp
  since FD1 shipped; line-of-record → `drops.winnersFiltered`). The reverse-flip header's own
  `(N rejected: …)` is OUT of the ruling — it names Ben's OWN items that failed the harvest gate
  (per-item actionable inventory info, tiny pool), not scan losers. `--digest`, the watchlist
  surface, and app `screen.json` carry none of the four families (verified).
- Honesty (rule 4, as the plan demanded): measured on a live band pass the three printed families
  were **722 chars of a 68k-char `--verbose` output (~1%)** — the case for this chunk was Ben's
  thrice-stated preference and surface coherence, not a token saving, and it isn't sold as one.

Skills: scan 3.8→3.9, overnight 1.29→1.30. Doc homes reconciled in place: README
`screen-flip-niches.mjs` entry, `docs/MARKET-ANALYSIS.md` MT3 note.

## pipeline 1.6.0 — 2026-09-03 — bid declaration + the stale-bid flag: a declared deep bid is silent, an undeclared stale one gets ONE line (PLAN-FLOW-DIET FD4; pipeline/skills only, no APP_VERSION bump)

The gap (FD4 diagnosis): no declared-deep mechanism existed for a bid — `hold-thesis.json`
silences held-lot nags only — and `/morning`'s "re-verdict stale bids" ran on pure judgment.
FD3's `placedTs` made age readable; this chunk makes it actionable, inform-only.

- **`bid-thesis.json`** (tracked repo root) + `pipeline/lib/thesis/bidthesis.mjs` — the declared
  deep/long-bid store, the exact holdthesis load/prune/declare shape keyed **item+side** ("one
  declaration store pattern, not two"), `BID_THESIS_TTL_DAYS` = 14 so a forgotten declaration
  re-arms the flag. Written via `declare-thesis.mjs bid "<item>" ["<note>"] [--side]` /
  `bid-clear`; `list` shows both stores. A declaration silences the stale-bid flag and nothing
  else — never a verdict/alert input.
- **`pipeline/lib/signal/stalebid.mjs`** — the staleness read on an UNDECLARED resting bid.
  Either trigger fires: episode age ≥ **`STALE_BID_HOURS` (24h — a named placeholder, n≈0:**
  one full daily diurnal lap, so the bid has outlived every buy window on its item's daily
  clock, and six 4h buy-limit resets); or **the buy-dip window passed** — a FULL occurrence of
  the item's `hourProfile` dip window elapsed while the bid rested unfilled (a bid placed
  mid-window gets its next full window; window + guarded level come off the same
  `diurnalTimedLap` the held path uses, zero new fetch). A null `placedTs` can never fire.
- **The ONE line** (`watch-positions.mjs`, nested under the item's note — via the shared
  `staleBidNotes` composition on ALL THREE row kinds: standalone bids, HELD rows'
  accumulate-while-holding bids (bidSpecs skips held/target ids, so those needed their own call
  sites — review finding F1), and CLI-target rows' bids): unfilled
  remainder, resting time, reclaimable escrow gp (the suspectBidEscrow `max(0,max−qty)×offer`
  formula), and the two options — reprice into the NAMED buy window at its level (never a
  reprice-up-to-chase pitch: a dip level `deriveDiurnalRange` repriced to LIVE (`bidBasis
  'live'` — a common case, not a tail) is SUPPRESSED and the re-read fallback prints instead — the
  windowread repriced-bid gate's fourth consumer, review finding F2), or cancel & redeploy,
  explicitly "your call" (patience-on-cancel stands). **Deduped cross-pass** on the V1 state
  file (`stalebid:<id>:<offer>` — a repriced bid is a new key): prints on the pass it fires
  (QUIET passes carry it only in `last-report/watch.json` notes — run-loop's overnight watch
  passes are quiet, so the first firing is often consumed there; F3), re-surfaces only on
  further fill, a new whole-day age bucket (≤ once/day), or a trigger-reason change.
- `/morning` v1.22 reconciled in place: the "no record of what bids were placed" honest-gap
  paragraph is narrowed (placedTs + declarations now exist; the PLAN behind an undeclared bid
  is still Ben's recollection), and §2's re-verdict step now starts from the resting-age +
  stale-bid data — reading watch.json for fired `⏳` lines rather than expecting a fresh
  verbose pass to re-print a deduped flag.
- `declare-thesis.mjs bid --side sell` STORES (the item+side contract) but says honestly that
  no consumer reads sell-side yet — nothing claims silencing it can't deliver (F4). And
  `bid-thesis.json` joined the `/overnight` `--publish` add-list (now NINE files — §13.3 is
  the one home; the identical agent-written-declaration rationale as hold-thesis; F5).
- 26 fixtures in `pipeline/test/stalebid.test.mjs`, with the load-bearing predicates
  mutation-verified (10 mutations — window predicate, age threshold, both dedupe directions,
  TTL prune, side keying, escrow formula, the live-basis level suppression, the held-site
  wiring, part-fill coverage — each run and shown to fail the suite). Verified live against a
  fixture exchange log via the faked-home trick: a 47h-old part-filled bid on a HELD item and
  a standalone bid both rendered the line, deduped silent on the next pass, went silent under
  a declaration. Inform-only everywhere; nothing gates.

## pipeline 1.5.0 — 2026-09-03 — `placedTs` on offers: bid age becomes a first-class field (PLAN-FLOW-DIET FD3; pipeline-only, no APP_VERSION bump)

The gap (FD3 diagnosis): `offersSnapshot` emitted only `lastUpdateTs`, which a partial fill
resets — so "how long has this bid rested" was unrecoverable, `/morning`'s "re-verdict stale
bids" ran on pure judgment, and the FD4 stale-bid flag had no data to fire on.

- `activeOffers` (`pipeline/lib/reconstruct/offers.mjs`) now derives per-offer **`placedTs`** =
  the slot's current offer **episode** start: a contiguous same-(state·item·price·max) run of
  the slot's stamped rows in wall-clock order. A partial-fill re-log (qty moves, identity fields
  don't) CONTINUES the episode; a price/item change, terminal row, or EMPTY→offer transition
  starts a new one — so a restart-blind wipe resets the clock and the age is a floor, never an
  overstatement. Unstamped (REMOVE-shaped) rows can't be ordered → `null`, degrade not throw.
- `offers.json` gains the field beside `lastUpdateTs` — **additive + nullable** (older
  snapshots lack it; readers must tolerate absence). Schema home: `FILLS-PIPELINE.md` §14.2.
- Shared **`restingAge()`** formatter (one owner, so monitor/watch/FD4 can't drift on wording):
  `47m` / `26h` / `3.2d`, `''` on null so every surface degrades to its pre-FD3 render.
  Rendered on `monitor-offers.mjs` active-offer lines (`· resting 26h`) and `watch-positions.mjs`
  bid notes. Verified live against a fixture log via a faked home dir (a 26h-old bid part-filled
  3h ago renders `last update 180m ago · resting 26h` on both surfaces).
- Six new fixtures pin the episode semantics in `pipeline/test/offers.test.mjs`. Inform-only —
  nothing gates on age until FD4 (and that ships inform-only too).

## pipeline 1.4.0 — 2026-09-03 — the scan goes on a diet: winners-only stdout, the full read moves to the cache (PLAN-FLOW-DIET FD1+FD2; pipeline/skills/docs only, no APP_VERSION bump)

Ben: "I don't care about losers and why they are losers, just tell me about the winners" +
"don't implement a grade based filter; grade is notoriously inaccurate… positive net seems
safe" + "we need to be able to reference the full set of data for debugging/analysis purposes
but on the common run we should read cache json." The measured problem: `/scan` mandated
`--verbose` (~155k chars/run), ~2/3 of it per-row prose stanzas, then told the agent to trim
in-head after everything had entered context.

- **FD1 (`d3bc21c`).** Under `--verbose` the stanza families (Diurnal timing, Base position,
  Entry paths, velocity, accumulation) leave stdout entirely — one pointer line per flip-niche
  names `pipeline/.cache/last-report/screen.json` and `--full`; compact one-line `⚠`/`ℹ` notes
  print for surviving rows only; amplitude's doctrine preamble collapses to a pointer while its
  two honesty banners print as briefs. New `--full` restores the complete render (proven 0-diff
  vs the pre-change output). The cache dump is identical across quiet/`--verbose`/`--full` —
  the diet is render-only. Roughly a **50% stdout cut**, all of it the stanza diet: the
  positive-net row filter (NO grade term, by ruling) ships with the held/watchlist exemption
  mirrored from `admitMinNet` and is thereby **unreachable by construction on
  band/churn/scalp** — kept as defensive depth (README's entry has the full analysis).
  `render.mjs`'s tier-registry header lost its superseded R10 relay-half assertions.
- **FD2 (`e41db14`).** `/scan` 3.8 · `/positions` 1.68 · `/overnight` 1.28 · `/morning` 1.20:
  paste the winners-only table as printed, judgment reads the cache JSON (a missing stanza
  read means "in the cache", never "no data"), WINDOW-CLEAR pricing reads the cached `⏲`
  token, actionable-first replaces R10's relay-everything on every surface, and the doctrine
  homes (MARKET-ANALYSIS tier paragraph, README tier line) carry the same exemption caveat
  verbatim. Disposition table in `plans/PLAN-FLOW-DIET.md`.
- **Process note.** Three adversarial review rounds; among the catches: the cross-branch drift
  the review was aimed at (skill describing the pre-amendment render), a re-drop of the
  load-bearing held/watchlist exemption, two amplitude risk banners silently gone, and the
  doctrine-home over-claim recurring one file over from its fix. FD3–FD6 (bid `placedTs`,
  declared-deep bids + stale-bid flag, bids on the positions surface, shown reclaimable
  capital) remain staged in the plan.

## pipeline 1.3.0 — 2026-09-03 — the book heals itself: an aged half-leg stops eating today's flips (PLAN-BOOK-SELF-HEAL H1 + H4; pipeline-only, no APP_VERSION bump)

Ben: "the sell log should self heal so that an inconsistency days ago shouldn't affect a clean book
today… My ledger shows last 3 days as red even though it's been positive." The mechanism was
`matchTrades`' intent-blind short consumption (SM1): ANY buy for an item with an open short closed
the keep round trip, so a weeks-old half-leg ate the rebuy that was meant to open a fresh flip lot,
and the flip's later sell then found no lot. The profit vanished into a mis-paired round trip and the
day read red.

- **The gate (Q1).** A buy now closes an open short only if it lands within `SHORT_MAX_AGE_DAYS`
  (14, ⚖ — one constant beside the short queue, covering the measured ~6–8d multi-week-oscillator
  class) of the sale AND at or below the short's `beRebuy` (exactly, no tolerance). Refused on price,
  the buy opens an ordinary flip lot and the short stays open.
- **The closeout (Q2).** An UNDECLARED short past that age SETTLES at breakeven into a new
  positions.json `settled` bucket — realised impact 0 **by construction** (no `closed` row is
  written at all, so lifetime realised cannot move) — and stops consuming rebuys. The row keeps `sellEach`/`tax`/`beRebuy`/`sellTs`
  plus `settledTs`/`reason` so revival loses nothing. Recorded tradeoff, told to Ben before encoding:
  the settled round trip's real economics leave lifetime realised for good.
- **The exemptions.** A `hold-thesis.json` `reverseFlip:true` declaration means no deadline and no
  gate (tool holds state, Ben drives). Case-by-case revival is
  `add-manual-fill.mjs --revive <item|id> [--sell-ts]`, which appends
  `{"state":"REVIVE","item":…,"target":<sellTs|null>}` to `coffer-manual.log` — an exemption MARKER
  like REMOVE (no ts/slot, never an event, never hashed), so it is a pure function of the log and
  survives every full-history rebuild.
- **Purity kept.** `matchTrades` gained `declared`/`revives`/`now` as PARAMETERS, exactly like
  `keeps`: `sync-fills.mjs` does the IO. Every caller passing nothing is byte-identical on a book
  whose shorts are inside the gate (`campaigns.mjs`, `join-outcomes.mjs`, `retrojoin.mjs`,
  `monitor-offers.mjs`).
- **Visibility.** Each settle and each refused close prints its own sync-summary line naming the item
  and the reason — a silent gate would be the same invisible book change this plan exists to end.
- **H4 (docs/skills):** "personal use" is per-TRADE — tombstone THAT trade with `--type withdraw`,
  never add the item to `ignored-items.json` unless Ben asks for the ignore list by name
  (`/positions` §2, FILLS-PIPELINE §10).

**Real-book acceptance (worktree, `--repo-dir` inside it — Ben's live artifacts untouched), measured
against the pre-change reconstruction over the SAME event set:** four shorts settled (21012, 29580,
11832 by the end-of-run sweep, plus an unlisted fifth — 11785, settled mid-match when its 36-days-late
"rebuy" arrived); 11834 was 12.9d old and correctly stayed open. `unmatched` came through identical.
Lifetime realised did NOT hold identical — it moved −944,020, and every gp of that is item 11785,
where the old rule had ALREADY booked a fabricated +674,019 round trip against a 36-day-old sale and
then mis-paired three real flips one lot off (each sell against the buy AFTER it). That is the bug
being fixed, not a regression: the plan's "lifetime realised unchanged" holds for shorts still open,
which is why the settle books 0. Two of the last three day-buckets are byte-identical; 2026-09-01
moves by −270,001 for the same 11785 re-pairing.

**H3 (offers wall-clock) shipped first, with the 0.76.1 entry below** — same wave, hand-serialized landing; its pipeline-side note lives there.

## 0.76.1 — 2026-09-02 — the bond is costed as a bond on every screen lane (PLAN-BOOK-SELF-HEAL H2)

**The bug.** `js/money-math.js` has owned the correct Old School Bond model since 2026-07-09: a bond is
EXEMPT from the 2% GE sell tax, but a GP-bought bond is untradeable and costs 10% of its GUIDE value to
make re-tradeable. It is an OPT-IN model — `netMargin` cannot see an itemId, so every caller passes
`{bond:true, guide}` itself, exactly as `computeQuote` does off `row.bond`. The screen lanes never opted
in. `js/amplitudescreen.mjs` carried a private `afterTax = p − tax(p)` and `js/flip-niches.mjs`'s edge
functions carried a private `(high − tax(high)) − low`, so a bond row was costed as a taxed ordinary item
and its retrade fee — on an 11.4m guide, ~1.14m, five times the 2% tax — was skipped entirely.

**What it printed.** On the 2026-09-02 board the amplitude lane surfaced Old school bond at
`11.11m → 11.81m`, **+457.8k/cycle (4.1%), grade A-, 4 units** — a ~1.76m trap if taken. Under the bond
model the same trough/peak is `11.81m − 11.11m − 10%×11.41m = −441,000 per unit`. The row now fails the
`amp-below-floor` gate and does not surface at all.

**The fix.** Both lanes cost through `netMargin` and take `{bond, guide}` from the caller.
`screen-flip-niches.mjs` derives it once from `isBond(id)` plus the already-loaded guide map and threads it
into `amplitudeRanges` + `amplitudeDriftMargin`; the guide map now also rides the gate `ctx`, so
`gatecandidates.mjs` can fill `bond`/`guide` on the edge input for band/churn/scalp/value/amplitude/reverse.
A bond with NO known guide is REFUSED (null net → the row drops), never costed fee-free — fee-free would
read `+700k`, i.e. MORE profitable than the bug being fixed. Every non-bond caller is byte-identical
(`isBond` false ⇒ the opts are inert), so the P1 replay goldens are untouched.

**Sweep.** Every private after-tax site under `js/*.mjs` + `pipeline/lib/**` was classified. Fixed: the two
screen lanes above. Left alone with reasons: `driftInformNote` (inform-only, no id in its signature),
`js/exit-ev.mjs` / `js/windowread.mjs` / `pipeline/lib/signal/patha.mjs` (per-item inform surfaces with no id
in the money path), the retro/analyze joins (they score LOGGED history, where re-costing would rewrite the
record), and the book/ledger surfaces — the bond is in `ignored-items.json` and `quarantineEvents` drops it
BEFORE reconstruction, so `js/ui.js` `realised()` stays the documented LATENT gap it already was.
**NOT bond-covered, on the record (PLAN.md Discovered):** the **value/Invest lane's actual money path** —
`js/valuescreen.mjs` `afterTaxAmpPct` and `js/validate.mjs` `valueAmplitudeValidator` (a GATE) take no id,
and `gateValueCandidates` returns before `spec.edge` runs, so the `ctx.guide` thread above never reaches
them; a bond can still be admitted there on tax-model economics (mitigated: `value` is out of `--mode all`,
explicit-only). Likewise `pipeline/lib/signal/watchlist-report.mjs` (bond not watchlisted; latent) and
`js/reverseflip.mjs` `beRebuy` (ownership-gated; conservative direction for a hypothetical bond keep).
The line above naming value/amplitude/reverse edges describes what `gatecandidates.mjs` CAN fill, not
production coverage — those edges never run in the value gate branch.

**Also in this commit (pipeline-side, PLAN-BOOK-SELF-HEAL H3):** `activeOffers`
(`pipeline/lib/reconstruct/offers.mjs`) now picks each slot's current state by WALL-CLOCK
(`Date.parse(date+'T'+time)`) instead of read order. `readOfferRows` concatenates the log files in
FILE-MTIME order, so read order says which FILE was appended to last, not when a line happened — a manual
`CANCELLED_BUY` in `coffer-manual.log` beat the live log's stale `BUYING` row only until RuneLite appended
anything, then the mtime flipped and the cancelled slot resurrected as a phantom offer (diagnosed live on
the slot-2 crossbow bid: the cancel was injected twice and the phantom returned twice). Ties and rows with
no parseable timestamp fall back to read order (later wins), so re-emits and REMOVE-shaped lines still
resolve; an unstamped row never displaces a stamped one. The pipeline version bump for H1+H3 belongs to the
H1 lane.

## pipeline 1.2.0 — 2026-09-02 — the recorded tax field: gross becomes a read, not an inversion (SLT C5; pipeline-only, no APP_VERSION bump)

The plan's own §3a amendment (written by a parallel session after §9–§12, so 1.1.0's executor —
branched from the committed plan — never saw it) measured that the `.json` format didn't only
change `worth`'s meaning: it **records the tax explicitly** — a cumulative, per-item-floored `tax`
field running in lockstep with `worth`. Re-verified at build time over every `.json`-era sell row:
`tax = floor(offer×0.02)×qty` and `worth + tax = offer×qty` on all of them (multi-unit partial
sequences included), and no `.log`/manual/mobile row carries the key.

So C5 makes the recorded value primary and the 1.1.0 inversion the fallback:

- **`parseJsonLine` carries the field as `taxAmt`** on any sell row that logs a `tax` key — either
  convention, so the audit can read it on gross-assigned files too. Outside the `eventId` hash
  (same §9b contract as `worthNet`): the fills.json merge auto-migrates it id-for-id on the first
  bare sync. `collapseOffers` folds it cumulative → final, like `spent`.
- **Gross is now a READ**: on a flagged sell with `taxAmt`, `grossEach = (spent + taxAmt)/filled` —
  exact everywhere, including the exact-2% collision points where `grossFromNet`'s smallest
  preimage sits 1gp low (the Magus `sellEach` 22,943,999 → 22,944,000 class from the 1.1.0 honest
  record). `grossFromNet` stays as the fallback for flagged events persisted without the field.
  `realised` never routed through the inverse and is unchanged everywhere. The raw-row display
  sites (`monitor-offers`, `trigger-alerts`) prefer `worth + tax` the same way.
- **`auditWorthConvention` reads the field too**: presence on a GROSS-assigned file warns
  (json-format content under a non-.json name — this also closes the all-ambiguous blind spot for
  files that carry it), and on a NET-assigned file `worth + taxAmt` short of
  proceeds-at-the-executed-price warns (one-sided: above-ask fills — the 2026-07-01 arrowtips
  evidence — only exceed it). Still warn-only, never abort, never auto-flip.

Tests: +6 (failing-first — the taxAmt carry, cumulative fold + id stability, the exact collision
recovery on both the flip and unmatched paths, the keep-short path, the two new guard directions).
The §3a census itself: `pipeline/FILLS-PIPELINE.md` §5.1.

## pipeline 1.1.0 — 2026-09-01 — the sale log went net-of-tax and the book was double-taxing every new sell (PLAN-SALE-LOG-TAX C1–C4; pipeline-only, no APP_VERSION bump)

RuneLite's Exchange Logger switched output formats between 2026-08-21 and 2026-08-26
(`exchange_*.log` → `exchange_*.json`), and in the new format a sell terminal's `worth` is **NET of
the 2% tax**. The reconstruction — whose gross reading was verified empirically on 2026-07-01 and
was right for the whole `.log` era — kept applying `GE_TAX` to the already-net value, so every
post-switch sale was taxed twice: three consecutive profitable big-ticket sales booked as losses,
five closed rows + one unmatched sell were wrong, and lifetime realised was understated by
3,580,466 (36,883,575 → 40,464,041, verified on the real book as
`baseline + Σ per-row tax corrections == fixed`, exact). Every §4 row now books its true value
(+84,120 ×2, +206,996, +634,220, +209,994), all 419 pre-switch sell-leg closed rows are
byte-identical, and the 2026-09-02T03:55 manual Toxic blowpipe row still reads +244,800 (the trap-1
guard: manual rows are gross and live in the same date range).

- **The bit (C1):** `isNetWorthSource(filename)` in `reconstruct.mjs` — `.json` sources are NET,
  everything else GROSS; SOURCE-derived, never timestamp-derived, so `coffer-manual.log` /
  `mobile-fills.log` stay untouched. Stamped as `worthNet: true` on SELL events only, via
  `parseJsonLine`'s per-file option (`regenerate()`) or a raw-row stamp (`readOfferRows`, riding the
  `readExchangeLog` stringify round-trip); `collapseOffers` propagates it to the offer. The flag is
  NOT part of the `eventId` hash, so the fills.json merge auto-migrated all 59 surviving post-switch
  sell events id-for-id on the first bare sync — no migration script (ingest normalisation was
  rejected in the plan precisely because rewriting `spent` changes every id).
- **The money (C2):** net is primary, gross is display. `matchTrades` computes
  `netEach`/`grossEach`/`taxEach` once per sell and threads all four paths (ordinary flip close,
  keep-short open — so the round-trip close and `beRebuy` formulas needed no change — `unmatched`,
  and `deriveCash` via the new shared `sellNetEach()`, which was double-taxing sellIn the same way).
  `grossFromNet(net)` ships in `js/quotecore.js` beside `tax()`/`breakEven()` (the ONE tax home):
  the smallest integer `g` with `g − tax(g) === round(net)`. Display sites off raw rows
  (`monitor-offers`/`trigger-alerts` px) and `retrojoin.fillEach` (latent — buys only today) recover
  gross the same way. **Known ≤1gp display class:** an ask at an exact-2% point (a multiple of 50)
  shares its net with `g−1`, so the smallest preimage reads 1gp low (Magus ring 22,943,999 vs true
  22,944,000) — realised never routes through the inverse and is exact everywhere. Consequence: the
  post-switch unmatched sell's `tax` lands at 18,276 again by a different derivation (349−343 ×3,046;
  true ask 350/tax 21,322) — the field that actually changed is `sellEach`, 343 (net in disguise) → 349.
- **The guard (C3):** `auditWorthConvention` cross-checks every source file's sell terminals against
  BOTH formulas on every sync — ≥1 exact opposite-convention match with 0 assigned ⇒ loud warning +
  a summary count. Warn-only, never abort, never auto-flip. Blind spot (accepted): a file whose rows
  are all ambiguous (sub-50gp / above-ask).
- Mutation-verified: the ordinary-flip, keep-short, and deriveCash fixtures were written first and
  failed on unfixed code with exactly the §4 wrong numbers (−365,582; net-in-disguise 36,357,996;
  9,604,000). `add-manual-fill.mjs --net` finding: its `breakEven`-based conversion is +1gp above
  `grossFromNet` at collision points and can book a gross whose net is 1gp above what was received —
  recorded, not changed. Docs reconciled: FILLS-PIPELINE §5/§5.1 (per-source table + guard limit) /
  §9 / §10 (the format switch), reconstruct ADAPTER header, README entries. `PIPELINE_VERSION` 1.1.0.

## 0.76.0 — 2026-08-30 — the pressure exit ask is retired (PLAN-REACH-SURFACE chunk 8, executed)

`join-exit-ev.mjs`'s pre-registered retirement criterion was run FRESH and nominated exactly one
estimator: **`pressure` (the ASK leg)** — deficit vs `asym` −6.8% of reference with an item-clustered
95% CI clear of zero, the same sign in all three sensitivity horizons and both era halves.
`reachFold` also qualified on sign agreement but its deficit is smaller than the report's own
reconstruction resolution floor, so it stays BLOCKED ("nothing may be retired on a gap narrower than
the noise in the instrument that measured it"); `depth` stays BLOCKED as an unbounded reconstruction.
A nomination is the only license to retire, and this one was executed:

- **The pressure sell model is gone.** `js/estimators/sell-models/pressure.mjs` deleted
  (git-revivable), its registry entry removed, `PRESSURE_EXIT_REL_FULL` and the `pressureExit`
  legacy sugar/confidence plumbing removed from `estimatePair` — a retired/unknown `sellModel` name
  still degrades to reach-fold rather than throwing, so any straggler call is safe.
- **The trial flags error loudly.** `--pressure-exit` / `--est-sell=pressure` on
  `quote-items.mjs` / `screen-flip-niches.mjs` / `watch-positions.mjs` now exit with a message naming
  the retirement instead of silently running the neutral model; the pressure banners, the held-lot
  pressure-exit note blocks, the console rerank, and watch's pressure list-at branch are removed.
- **The app's "Pressure (trial)" Scan column is retired** (js/ui.js + its render.mjs twin + the
  styles.css rules), and `screen-flip-niches.mjs --publish` no longer attaches the per-row
  `reachable` band to screen.json rows. An old screen.json still renders — the column is simply
  absent (and its pre-rendered `scan.html` strings lose their styling until the next nightly publish).
- **The `reachable.ask` co-log stopped.** `reachableShadow` logs the bid/band record only;
  `REACH_ESTIMATORS.pressure` (reachability.mjs) stays as a HISTORICAL READER — verified by
  re-running `join-reach-outcomes.mjs` over the full ledger (~32.6k historical rows still parse and
  score). Scoring/join commands keep recomputing pressure — they are the record, not a pricing path.
- **BID-side and band uses survive untouched**: `reachableBand`/`demandPressure` themselves,
  `read-window-range.mjs --pressure` (the PB2 inspector), and reverse-flip's `reverseListBand`
  Sold-ref/Peak band.
- Collateral: `emit.mjs`'s `depthReachClause` (DE3's two-lens clause) is deleted — its only render
  path was gated on the retired trial flag; the `depthExit` co-log and `clearableAsk` are untouched.
- `plans/PLAN-REACH-SURFACE.md` folded into PLAN.md's scoreboard and deleted; two lint-docs denylist
  entries keep the retired flag/column from re-entering the operating docs as live.
- Adversarial-review round (same day): the `=value` spellings (`--pressure-exit=1`/`=true`, and
  screen's space form) bypassed the first-shipped guards SILENT-NEUTRAL on all three CLIs — fixed,
  and the loud-error contract is now pinned by `pipeline/test/retired-flag.test.mjs`
  (mutation-verified: narrowing a guard back to the bare token reddens it). `join-exit-ev.mjs`
  re-runs annotate the pressure row "already EXECUTED 2026-08-30" (`EXECUTED_RETIREMENTS`) instead
  of a bare NOMINATED; `join-reach-outcomes.mjs` corrects its "pressure cannot print below 100%"
  coverage claim (true only through the retirement) and prints each matched pool's data range —
  every matched set requires the retired ask, so those pools froze at the retirement; the lint-docs
  selector denylist also catches the double-quoted JSON `"sellModel": "pressure"` form; and the
  §6.1 "p bounds P(fill) from above" RETRACTION (a working bound, not a theorem) is restored at
  both sites the fold had orphaned.

## 2026-08-30 — the forward-record honesty wave (the four Discovered items the review rounds left)

Four fixes, each executing a PLAN.md Discovered entry recorded by the 2026-08-29 review rounds; every
one mutation-pinned by a test, none changes the app (`js/` edits are shared-module, pipeline-consumed).

**Validator abstentions now serialize distinctly from passes.** `degrade()` and the thin-sample branch
mark their pass-shaped non-answers `abstain: true`, and `leanValidators` logs them the way it already
logged `validatorError` — an all-abstained row no longer serializes identically to an all-clean one,
which had been inflating every measured gate's hit-rate denominator (one-directionally: abstentions
could never read as rejects). `analyze.mjs` counts only `status === 'reject'`, so the new entries are
back-compatible; rows logged before this commit still carry the old shape.

**Watch's reach-margin clause gained its pace half.** `diurnalTimedLap` now exposes the `hourProfile`
it always computed (`.profile` — not serialized by `timedLapShadow`), and `watch-positions.mjs`
threads it plus a stale-guarded live (same shape `quote-items.mjs` builds, so the 64-min-godsword
refusal fires identically) into `askExitRead`. Executed on real archive data: the pace clause renders
on the watch composition, including the `⚠ lagging` branch, and a stale ask-side print degrades to
`pace n/a`. Forward-record note: watch's `windowExit` rows carry `pace` from this commit on.

**`groupCampaigns` is multi-chain.** Each parallel ladder is its own chain; an offer joins the chain
it genuinely succeeds — same slot wins outright (a just-freed slot reused cannot be parallel), then
closest-closing within [−`REPLACE_OVERLAP_TOL`, `REPRICE_GAP`]; completion still terminates. Scored
PAIRWISE on the real book per the Discovered entry's own rule: false stitches (predecessor live past
the tolerance, merged anyway) went to zero; definite same-slot successions recovered rose; and every
place-then-cancel candidate that did not merge decomposed cleanly into a completion split or a closer
same-slot predecessor — no unexplained case. One prior claim withdrawn as measured-wrong: multi-chain
keying does NOT make the overlap tolerance moot (without it, place-then-cancel splits), so
`REPLACE_OVERLAP_TOL` ships. `join-outcomes`/`join-window-clears` rebuilt clean; campaign-derived
baselines from before this commit (`PLAN-FIRST-ASK` §1.1/§1.2 flagged in place) must be re-derived, not
carried. New `pipeline/test/campaigns.test.mjs`; the load-bearing cases name their mutant.

**`estN` means the observation-backed sample count.** New `estSampleN` in `families.mjs` (the file
that defines `n:0` = pure prior): min over legs WITH observations, prior legs excluded rather than
annihilating through `Math.min`, all-priors → 0 — which is the honest record on the rising lane and
exactly what the DT1b amplitude convention already did. Value rows now log their real
`coverageDays` — and (corrected by review: the first draft claimed band rows were unchanged) the
dominant band-table population, a reach-based pFill leg against a velocity-prior ttf, flips estN
0→its reach n too; only rows with both legs priors, or both observed, are unchanged. F1 can
threshold `estN ≥ k` without silently dropping the value lane.

Three review-round fixes ride along. `windowExitShadow` serializes a stale-refusal pace as a refusal
(`{stale, ageMin}`) instead of fabricating `gap: null` — closing the surviving half of the pace
Discovered entry, which this wave's watch threading would otherwise have doubled the producers of.
`join-outcomes.mjs` keys its realised/hold lookups by item + placement second instead of the bare
second, which had been leaking one campaign's realised P/L into every other item's campaign placed in
the same second (one live instance on the book; pre-existing — the multi-chain change would have added
a same-item class). And `groupCampaigns` gains a same-second determinism pin (secondary slot sort key)
plus a test pinning the same-slot join rule, which a slot-blind mutant previously survived.

Pipeline/shared-module only; no APP_VERSION bump.

## Recent

### The reprice trigger that could not compute, and the two reads that already existed (pipeline/docs only)

A plan to build a movement-conditioned reprice trigger was written, adversarially reviewed twice, and
**killed by both reviews from opposite directions**. Kept here because the reasoning is the deliverable
and the plan itself was never committed — this entry is its only record.

**The novel part was arithmetically constant.** The proposed trigger was `p(ask,H)` as-of-listing minus
`p(ask,H)` today — same price, same horizon, so the difference was meant to isolate pure level shift.
But `p` depends on the ask only through `z = (ask − refHigh)/disp`, and `referenceAt`
(`js/reach-surface.mjs`) derives both from the median/IQR of COMPLETE DAILY highs strictly before the
origin, keyed by LOCAL calendar date. Both are step functions of the day boundary: two instants in the
same local day see a bit-identical reference, so the term is exactly zero all day and steps at midnight.
Measured: zero same-day changes, under every construction tried including maximally-separated instants.
The reference steps at midnight — usually, not always. The residual intraday drift was not market
movement but the origin set growing by one. A trigger scoped to
2–24h was built on an instrument that moves once a day — and both of its motivating anchors (a
25-minute floor crack; an intraday knife) are events it structurally cannot see.

**Two movement reads already shipped, on the exact gate the plan proposed.** `askReachDecay`
(`pipeline/lib/market/hourly-lmh.mjs`) predicts next-day ask reach at 12.2% vs 30.8% out-of-sample,
holding under stratification — though, as its existing homes say, that is measured on a fill
PROXY over one 20-day window at a synthetic ask level, and is inform-only. It, plus `reachMargin`,
already rendered on held lots in `quote-items.mjs` under `cost ≥ BIG_TICKET_GP || watchlist`.
`watch-positions.mjs` imported neither. So the measured gap was between two of our own surfaces, not a
gap in the tool. And `plans/PLAN-FIRST-ASK.md` had already tested the alerting premise and found "no
meaningful missed cohort and no alerting deliverable here" — measured under the current campaign
grouping, which the finding below inflates, so the direction survives but the split does not.

**What shipped instead.** `watch-positions.mjs` now renders both reads as a new `heldNoteBlock` field
(`reachRead`, after the margin-budget line), off the `askExitRead` it already computed for the shadow log and the `ts1h` already in
hand — no new fetch. The compact cushion clause moved to `emit.mjs formatReachMargin`, one home for
both surfaces, verified output-identical by exhaustive differential test against the old inline block. `read-window-range.mjs` keeps
the verbose per-day form. **The two surfaces are NOT at parity and the wording cannot make them so:**
`reachMargin`'s pace read needs `profile` + `live`, which `quote-items.mjs` passes and watch does not,
so watch shows the cushion trend without the "is today tracking?" half. Closing that needs an
`hourProfile` watch does not currently hold — logged under PLAN.md Discovered rather than bolted on.

Nothing prescriptive was added: the plan's headline option, "step to today's reachable level at the p
originally accepted", is the `pTarget`-as-price rule `PLAN-REACH-SURFACE` §1c already settled as
forbidden, via a function whose own header reads `do not wire one`.

**A display property, and the WRONG explanation for it — corrected here because it was written down.**
`reachMargin` can print `cushion ⚠ fading +49→+275`, a falling label beside a rising pair. The
observation is real; its RATE is not a stable quantity — it moves several-fold with how the ask level is
constructed, so no denominator is quoted. The first explanation given for it — "a robust
least-squares fit resisting a volatile end-day" — was FALSE. `slopePerStep` is unweighted OLS, whose
leverage is ∝ (i − x̄), so the endpoints carry MAXIMUM weight; a volatile last day swings the fit more
than a coarse average, not less. `plans/PLAN-SIGNAL-RECENCY.md` retracted exactly this wording in
2026-07 with "Do NOT cite single-end-day robustness anywhere". It had survived in `js/windowread.mjs` at
BOTH the `reachMargin` call site AND the `projectTrajectory` primitive that performs the fit — where it
additionally described itself as "recency-WEIGHTED", the same error in the other direction and the actual
source of the wrong sentence above — and a later review round found it STILL live in README's
`floorCeilingTrack` registry entry and `docs/SIGNAL-AUDIT.md` after the windowread purge had been
declared complete. The fit is recency-SCOPED: unweighted OLS over a recent window. All found sites are
fixed, the property is PINNED BY A TEST instead of asserted in a comment, and the live-form wording is
now DENYLISTED in `lint-docs.mjs` (`ols-slope-called-robust`), since it regressed in prose repeatedly — one END outlier inverts the slope's sign, while the identical
outlier at the centre leaves it unchanged (the test pins this to within float noise, deliberately
not bit-equality — a summation reorder is not a regression). The claim the fit IS entitled to, and which measures true,
is pinned beside it: a short trailing wiggle cannot flip a windowed trend (the maul). The
honest reading: `trend` is the OLS FITTED total change over all N recent days, while
`cushionFrom→cushionTo` are the RAW first and last of those same N — two different statistics of one
series, which can disagree.

**Found and NOT fixed: `groupCampaigns` stitches parallel listings into false reprices.** A campaign is
CLOSED by `prev.state === 'complete' || (o.tsOpen - prev.tsClose) > REPRICE_GAP`. An offer opening while
the previous is still live on a DIFFERENT slot yields a NEGATIVE gap, which FAILS the gap arm — so unless the overlapped offer
ended `complete` (the disjunction's other arm, which still closes correctly), the campaign is not
closed and the concurrent listing is appended as a reprice. The false stitch is scoped to overlapped
offers ending cancelled or open. It affects a
material minority of reprice steps on both sides; every count here moves with the book, so re-derive it
rather than carrying one forward.

A fix WAS written and then **reverted**, which is the part worth recording. Splitting on any overlap
also split the common case where a reprice is executed PLACE-THEN-CANCEL (replacement onto a free slot,
original cancelled seconds later — verified in the raw log for item 13263). Adding a 60s tolerance
narrowed that, and scored PAIRWISE against a multi-chain reference the tolerant fix is strictly better
than HEAD — it removes a large block of wrong merges and introduces no new ones. It was reverted anyway,
because it is PARTIAL: it cannot reach the successions that are MISSED, which is the second defect.
**The root cause is the grouping KEY, not the boundary test** — `current` is keyed `itemId:type` and
holds one chain, so two genuine parallel ladders interleave and a real succession is dropped. The
existing false stitches were accidentally masking that undercount. Landing half the fix would churn
every campaign-derived baseline and still leave the keying wrong, so it waits for the whole fix. Logged
under PLAN.md Discovered.

(It was first scored on a net campaign-COUNT delta, which is the wrong instrument and is recorded here
so it is not reached for again: `campaigns + steps` is invariant, so over- and under-merging CANCEL
inside it and a grouping can look accurate by making both errors at once.)

Pipeline, shared-render and one `js/` COMMENT only; no app behaviour changed, so no `APP_VERSION` bump.

### 0.75.0 — three controls that reported doing something they did not do

The away-scoped review pass required by rule 10 found a family, not a list: a flag, a dropdown and a
card that each ran, returned cleanly, and did not do what they said. None errored, none was visible to
`node --check`, the import guards, the 131 suites or the smoke job.

**`--est-sell=pressure` silently ran the default model.** `parseArgs` split on space only, so
`--est-sell=pressure` bound the key `est-sell=pressure`; every resolver read `est-sell` as undefined
and fell back to `reach-fold`. The value guard passes, because it checks the RESOLVED value and never
whether the flag was understood — so the output is indistinguishable from a bare scan. The break is in
the KEY, so every `--est-sell` value inherits it, and `quote-items.mjs` accepts only the `=` form while
the screen accepted only the space form. Fixed in `parseArgs` — both forms now bind everywhere — with a
mutation-verified test. An unrecognised KEY is still discarded silently; that class is still open.

**"Sort: Volume" in the Finder was a dead control.** `finderSort` had no `volume` column and
`setSort` early-returns on an unknown key, so selecting it left the previous sort in place with no
error — and made the `volume` member of `syncSortSel`'s whitelist unreachable. One column added, and
the smoke test now walks EVERY `#sortSel` option and asserts the stored sort key became the selected
value: reverting the column reddens it by name.

**The Trends forecast card fitted 7 nights while the chart above it fitted 14, and its own header
claimed parity.** It now follows DT4b (`displayFitNights`) like the four pipeline surfaces already do,
and the comment says what is true. A mismatch disclosure was built, measured on 400 real items, and
REMOVED: it rendered on 389 of them, which is a permanent banner rather than a signal — and
`displayFitNights` closes the gap rather than disclosing it, which is the whole difference between the
two halves of that rule.

**Beyond the three:** `read-window-range.mjs`'s trajectory gate named `--profile` as an admitting term
that could never admit a row (a profile-only run hits an earlier `continue`) — verified by running all
four flag combinations, dead term deleted, README corrected. `docs/ARCHITECTURE.md`'s 🔒 table named 5
of the 12 CI guards, so seven ENFORCED invariants read there as ⚖️ judgment; the seven are added and the
table is now governed by `lint-guard-lists.mjs`, which had listed it as its own blind spot. Its test
was importing a hardcoded copy of the governed set — now the real one.

**Deleted rather than corrected**, per the derived-numbers rule: a retired `⌁ read:` note README claimed
twice still renders (plus its registry entry, which nothing pushed); a BE-floor premise
`PLAN-ESTIMATOR-HONEST-SELL` reverted and the code comment contradicts; recent-3 called "the fold
basis" when both call sites pass `prefer:'full'` — the third file to carry that exact error; a
`+9.8pp/n=6,016` result quoted as settled in three places while README calls it unreproducible thirteen
hundred lines earlier; `clearableAsk` called a conservative floor after being measured at the median;
two held-lot lenses described as default when both are `--pressure-exit`-gated; a `demand` note family
that does not exist; and the asym pool digits, which had drifted in six places including a comment
sitting thirteen lines above the constant that contradicted it.

### Reach surface chunk 4: the decisive backtest, and the null branch fired

`pipeline/commands/join-exit-ev.mjs` scores a POLICY rather than a prediction: at each archive origin,
list at each contender's ask for H hours; if the 1h archive reaches it, credit `net(ask)`; else bail at
the window's last instasell, less the cost of having waited. That metric is not monotone in the ask —
raising it raises the payoff and lowers the odds of collecting it — which is precisely what
`join-reach-outcomes.mjs` could not do, and it prices every contender at every origin, so the pool is
matched by construction instead of by whatever the deployed surfaces happened to co-log.

**The pre-registered null branch fired, on both arms.** `askStar`'s deficit against the best incumbent
has an item-clustered CI clear of zero at the decisive spec, the same sign in all three sensitivity
horizons, and the same sign in both era halves — no flip to invalidate it, no ambiguity to argue over.
So the reach surface ships as a DESCRIPTION layer, chunk 5's default `sellModel` swap is CANCELLED, and
PLAN-REACH-SURFACE's §0 headline claim is downgraded in place. The top of the table is two INCUMBENTS
and they are TIED — `asym` leads it on both arms, in both era halves, under both bail conventions, on
independent windows and at every horizon on the deployable arm, but its margin over `reachFold`
straddles zero, so nothing separates them. The finding is not that one incumbent won: it is that the
surface lost, with `askStar+fold` landing below both of them and NO BETTER than `quickSell*`, the live
instabuy — a per-item sign test makes that pair a coin flip, so "no better than the trivial null" is the
claim, not "worse than it". No figures here on purpose: the archive is live, and successive runs of this
same command moved every headline number while leaving every conclusion intact.

**The acceptance check inverted the answer once, which is the whole reason the plan demanded it.**
Contenders are RECOMPUTED from the series truncated at each origin, so this scores reconstructions
rather than the deployed estimators, and nothing else in the plan bounds that swap. The check measures
each recomputed ask against the ask that estimator actually logged — and caught `asym` being rebuilt as
the RAW quantile while the deployed estimator logs the ORDERING-GUARDED level `max(quickSell, quantile)`.
Correcting it moved `asym` from LAST place to FIRST. Two prior explanations for that divergence were
tested and refuted before the real one was found: the reconstructed day COUNT matches the logged one on
300 of 300 rows, and the archive is 24-of-24-bucket complete on 90 of 93 days, so neither a missing day
nor a coverage gap was doing it. The check also sets the report's resolution — even `quickSell*`, a
single archive field, reconstructs a fraction of a percent off its logged value, so any narrower gap is
not real — and `askStar` has no row in it and cannot, having never been deployed.

**Three earlier readings did not survive contact with outcomes.** Chunk 3's delay-cost story does not
carry, and the sweep meant to test it turned out to be an identity: a miss scores an edge of exactly
zero, so a fixed-ask contender's mean edge is `edge(0) + cost × reach`, which is the reach column
again. The crossover is now solved in closed form rather than swept past. Pricing the wait reorders the
incumbents at a large enough cost and does not rescue the surface at any cost in range. The bail convention settles chunk 1's open owner question sideways — switching from
the aggressive `avgLow` bail to the passive `avgHigh` one turns EVERY contender's edge negative while
leaving the WINNER unchanged — the order below first place does move, since a bail shifts only the
reached rows and contenders reach at different rates. And
`askStar` declines to price where the returns are highest — most incumbents earn MORE on the origins it
refused — so the estimator arm is measured on the lower-return half of the market, which is why the
unconditioned deployable arm is reported beside it rather than instead of it.

**Two additions were made before the first full run and disclosed rather than tidied away**: a second
arm (`askStar+fold`, the fallback policy chunk 5 would have shipped, scored over every origin, because
bare `askStar` gates its own pool by refusing a large minority of them) and the bail sensitivity. Both
arms must clear before a swap is licensed — a stricter bar than the plan set, never a looser one. The
pre-registered retirement criterion is applied as a computed table rather than argued: it NOMINATES,
chunk 8 executes, reference lines are excluded because a ruler is not an estimator, and a contender the
acceptance check cannot bound at all is BLOCKED however large its deficit. `depth` is currently that
contender — zero overlapping rows and a size convention invented here, since no archive origin has a
held lot — so its last place is not evidence about the deployed depth read.

**The criterion tried to nominate the shipped default, and that is a finding about the criterion.**
As pre-registered, `reachFold` qualified on sign agreement across horizons — while its deficit sits
BELOW the report's own reconstruction resolution, which makes it not a measurement. So the criterion
gained the term it was missing: a nomination under the resolution floor is BLOCKED in code, because
nothing may be retired on a gap narrower than the noise in the instrument that measured it. A second
guard blocks a contender whose reconstruction the acceptance check cannot bound over a minimum row
count — one matched row is not a bound, and treating `n > 0` as one had let a single-row contender
through. Chunk 8 inherits the guards rather than a prose hedge.

**A measurement artifact was found afterwards, and it favours the loser.** A fixed-z sweep makes the
empirical edge curve look like it falls off a cliff just above the reference; it does not. `reached` is
`top >= ask` and `refHigh` is a median of PRINTED daily highs, so an ask exactly at the reference
collects exact-equality matches — over 12pp of the z=0 reach rate, gone a half-basis-point higher. It
inflates whatever prices at z≈0, and that is exactly where `askStar+fold`'s median z sits, so the null
branch is understated rather than overstated. The tie at the top was separately checked and is real: a
per-item sign test splits `asym` and `reachFold` 30/29, and they are literally the same number on a
third of origins while genuinely differing on the rest.

**What this opens**: the one-step ladder lifts every contender, most the ones that ask highest, so a
single-shot score is a FLOOR on a relist policy and Option E is the live lead, not the surface.

**Self-review found a one-hour look-ahead under the green suite.** Archive buckets are stamped with the
START of their period, so the bucket AT an origin is future data, and an inclusive
read cut handed it to every contender that touches the live pair: `quickSell*`, the band proxy feeding
`reachFold`, and `asym`'s ordering guard, which is three of the top four including the winner. The
no-look-ahead test could not see it: its fixture perturbed rows strictly PAST the origin while the leak
was the bucket AT it. Both fixed, with a mutant that reverts the cut, and the read cut now FLOORS its
timestamp to the hour so a wall-clock co-log entry cannot see the bucket straddling it either. Chunk 1
was checked for the same class and is clean. **The first evidence offered for the stamping convention
was circular** and is recorded as wrong: a store-lag over an hour follows from the fetcher only ever
asking for the last COMPLETE hour, so it reads the same under either convention. Comparing a 1h
bucket's volume against the twelve 5m buckets on each side is what settles it.

Three of the suite's mutants exist only because a FIXTURE was too narrow — the ordering guard did not bind on a smooth sinusoid, and no reference line topped its
table — which is recorded in the suite header: an assertion over data that never reaches the branch is
not coverage. `endLowWithin` moved from `js/reach-surface.mjs` to `js/forward-reach.mjs` beside a new
`endHighWithin`, both off one `lastPrintWithin`, because the two bails are different policies and a
consumer must say which it charges. Full result: README's `join-exit-ev.mjs` entry.

### The away-scoped pass again beat the in-region one: a banner that cried wolf all day

CLAUDE.md rule 10 requires one review pass scoped AWAY from the region just worked. Its yield this
round, over code the reach-surface wave never touched.

**A staleness banner measuring the wrong clock, and instructing a no-op.** `positions.json` is written
only when the reconstruction CHANGES — `positionsSig` deliberately excludes `generatedAt` so a fresh
timestamp alone never triggers a write. But `readOpenPositions` derives its age from `generatedAt` and
`staleBookBanner` rendered that as staleness, so the ⚠ fired on the normal state (no position-affecting
trade in 25 minutes) and told the agent to run the sync that SY1 auto-runs at the top of both callers.
Reproduced directly at the write gate, and seen live on a watch pass whose banner read in the
thousands of minutes with the book perfectly current. That is a
permanent cry-wolf on the surface Ben uses most, and it trains the agent to discount the one signal that
would matter on a genuinely stale book. The banner now says what it measures — `last changed Nm ago`,
with `(no position-affecting trade since — not a staleness warning)` past the threshold — and the ⚠ and
the re-sync prompt are DELETED, with the test rewritten to assert their absence.

**The same banner's "ONE home" claim was false.** Its header said it exists so both positions surfaces
word the age identically; measured, only `quote-items.mjs` imported it. `watch-positions.mjs` still
hand-rolled the line with a hardcoded `posAge > 25` and a different wording, so the two demonstrably did
not match. It now imports the shared function, which also deletes the unguarded literal. The header's
claim that the age comes from positions.json's mtime was false too — it comes from `generatedAt`, which
is how the drift hid. Verified by running the changed line: the watch dump now carries the shared text.

**A verdict vocabulary that named a verdict the code cannot emit on the branch it described.**
`pipeline/MONITORING.md` — the declared ONE home — said a falling regime with no live break "lands
CUT-CANDIDATE (take the small loss)". `CUT-CANDIDATE` is reachable only from Gate D, which requires
clean momentum; the falling branch splits on break-even into `SELL @ X (falling — clear in profit)` and
`CUT @ X (falling & underwater)`. Both halves of the sentence were wrong, including calling a profitable
clear a small loss. Fixed from the code. The two COPIES of the verdict set — in `docs/GLOSSARY.md` and
the `/positions` skill, both of which cite MONITORING as the one home while enumerating it themselves —
are DELETED rather than corrected: a set copied into three files had drifted in all three.

**An escalation bar documented in PASS COUNTS while the code counts TIME.** `convictionGate`'s header
listed `passesUnderwater`/`passesBelowSupport` — neither is a parameter — and stated "2 consecutive
passes" for two rules the code gates on `ALERT_PERSIST_MS` of elapsed time. The same file explains at
length why the bar is time-based on purpose (a pass-count threshold means polling twice as often
manufactures alerts twice as fast), so the header contradicted its own module. The claim had propagated
to MONITORING, the `/positions` skill and two `watch-positions.mjs` comments, one of which sat three
lines above code reading a millisecond field. It is what the agent tells Ben when timing a cut, and it
was wrong in both directions: at `--watch 30` "two passes" reads as 60 minutes against a 4-minute bar;
on a 1-minute dip loop it reads as 2. Header fixed from the signature, pass-count phrasing deleted
downstream, and the precedence list gained the LIST-TO-CLEAR rule its own cross-reference pointed at.

**Derived numbers in prose, wrong again.** README's `check-imports.mjs` entry — the declared one home —
stated three counts; all three had drifted, and the tool prints the true values on every run. Deleted
rather than re-derived, along with two more in the source header.

Findings deliberately NOT acted on, recorded so they are not re-chased: `momVerdict`'s consumer list in
`js/quotecore.js` is stale, but re-listing files in prose is what regresses — it wants a pointer to
`check-verdict-guards.mjs`, not a fresh list. `check-imports.mjs`'s `MODULE_ROOTS` omits
`pipeline/daemons/**` and `pipeline/probes/**`, but running the exported checker over them found ZERO
violations, so it is shape, not a live gap.

### Reach surface chunk 3: the inspector ships a price, and two forces fight over it

`pipeline/commands/read-exit-surface.mjs` is the first surface that turns the measured reach surface
into a number an operator can act on. Per item it prints the `p(z,H)` grid with levels in gp, `askStar`
at each `--horizon` **as a band over its plateau**, the horizon read when `--price` is given, and the
incumbent exit estimators placed on that same surface as `(ask, z, p@H)` rows — the point of the whole
plan, five conventions replaced by one ruler. Chunk 2's `pTarget` prohibition is honoured structurally:
the price and the horizon are separate fields off separate functions, and `askForHorizon` is now
`@test-only` with no production consumer by design.

**The finding was not in the plan.** On some items the EV argmax lands on a cell that reaches only a few
percent of the time, with the never-reached cells a rounding error behind it. That is the arithmetic
behaving exactly as specified and an operator being handed a price they would never fill at. No figures
appear here on purpose: the archive is live, and the headline argmax this was written from moved a full
grid step within half an hour of being measured. Two things ship in response, both VISIBLE rather
than corrective: an argmax under `P_STAR_FLOOR` is flagged rather than printed bare, and every priced
horizon reports its **delay-cost crossover** — the smallest cost-of-waiting at which its own answer
changes, what it changes to, and that cost as a share of the reference. It is solved rather than searched
(EV is linear in `delayCost` per cell, slope −(1−p)), so it costs nothing to print.

**The cause was written down wrong first, and self-review caught it — the same failure shape as chunk 2's
backwards bail reason, one chunk later.** The first draft asserted a single cause: with delayCost 0 the
wait is free, so the argmax drifts up. The discriminating test is to swap the per-cell miss payoff for the
unconditional one while HOLDING delayCost at 0 — if the argmax drops, the bail was doing the work, not the
free wait. It drops the argmax by more than a full grid step on the very item the claim was written from,
and does not move it at all on the next item tried. Two forces, dominating on different items, and neither
is "the" cause. The code now RUNS that swap per item and prints which one is doing the work,
rather than any document asserting it.

A second single-cause claim from this chunk is recorded as wrong so it is not re-derived: an initial sweep
at `--delay-cost` 0/1m/5m/20m showed the argmax not moving, which reads as "delayCost cannot discipline
this." The sweep was too small, not the mechanism — it stopped an order of magnitude short of the crossover
the closed form names, and bracketing that crossover holds the argmax below it and moves it to exactly the
predicted cell above. The claim was checked against the behaviour it predicts before it was believed, per
rule 11, and the check now lives in the suite rather than in this paragraph.

**Defects self-review caught before any reviewer saw it.** The depth incumbent was handed a
`ts`-keyed archive series while `windowread`'s whole family reads `timestamp`, so it silently produced
nothing. `fmt` collapsed every z cell of a sub-100k item onto `6k` AND two adjacent cells of a 1.4b item
onto `1.38b` — a price column that cannot distinguish two prices is not an inspector, so levels render as
exact gp with the locale pinned. And `foldAsk` guarded `stats.his` while `recencySplit` walks
`stats.days`, which is a crash rather than a refusal on a hand-built stats object. And an off-grid
`--horizon` degraded into a table of dashes under a header naming that horizon instead of being refused
at the argument.

**Adversarial review found four live defects the 22 green groups were blind to, and every one was a
place where the data disagreed with the render.** A REFUSED horizon still carried a full quote in
`--json` and the report dump: the render skipped it, the data did not, so a machine consumer read an
ask off every grid-top row — measured on all of them. `MIN_COVERED_DAYS` was a TAUTOLOGY, comparing
against a field pinned to `nights`: the thin-history branch fired zero times at the default and
refused every item at `--nights 10`, blaming the item for the operator's own flag; the floor now
reads real archive coverage, which makes the plan's acceptance criterion true rather than true by
accident. The ΔEV column rendered a header naming a horizon it had no data for whenever the placement
horizon was not priced — the exact defect the comment two lines above it claimed to have avoided. And
the band contradicted its own doctrine in both directions: mostly a single cell while the footer said
"quote the band, not the point", and on a dead curve wide enough to include a level that never
printed. It now names its endpoint reach and the footer says what it means. Two smaller ones: the
sign-inversion flag printed below the bold price with no magnitude, and its first real hit was worth
0.02% of the item; and `bailDrivenDrift`'s comparator is the top-cell bail, not the unconditional one.

**Every derived number this entry originally carried has been deleted.** Review reproduced the
headline argmax 25 minutes later and found it had moved a full grid step, and three samples of the
guard-firing rates disagreed by 2x — the archive is live, so a figure written into prose here is wrong
by the time anyone reads it. The mechanisms stay, the digits go to the command that prints them.

The series is read from the SQLite archive, not `/timeseries`: the API's ~15 days cannot fill a 14-night
reference window plus a replay. A `<14`-covered-day item refuses with a sentence and carries no ask field
at all, so a consumer cannot read a price off a refusal by accident. `--json` emits the report objects and
nothing else. INFORM-ONLY — it gates nothing and prices no offer; chunk 4's `join-exit-ev.mjs` is what
scores any of it against realized gp.

25 assertion groups, 15 mutants killed. One property is deliberately NOT mutation-verified and the suite
says so on its own line: `foldAsk`'s `: null` return fallback is unreachable behind its own preconditions,
so it is a total-function return rather than a behaviour. No `APP_VERSION` bump — nothing the browser
loads changed.

### Four things a review found by looking away from the work (pipeline/docs only)

CLAUDE.md rule 10 says to scope one review pass away from the region just worked. This is that pass's
yield, over a region nothing in the reach-surface wave touched.

**An honesty caveat that oversold its own sample.** The scan's weekday-amplitude note ended with a
hardcoded `— n≈3–4/cell, a lean not a law` while printing the real per-cell n in the same sentence.
Measured across all 208 cached 1h series: 1,456 cells, n=2 on 60%, n=3 on 40%, n=4 on 0.27%, median 2
— and on the last live scan, 3 of 3 emitted notes read n=2 or n=3. The cause is that the call asks
for 28 nights and the archive holds 15–25. The fragment is DELETED rather than re-derived; the real n
is already rendered beside it, and a re-derived range would drift again as the archive grows.

**A stale verdict set in the registry agents consult.** `docs/SIGNAL-AUDIT.md` listed the digest's
triage vocabulary including `sell unreliable`, deleted on 2026-08-25 for measuring worse than not
gating at all, and omitted both `spread closed now` (the priority-1 rule) and the `mirage top!`
escalation. `lint-docs` is green on it — the guard sees denylisted terms and stale constants, not a
verdict set that drifted. Corrected from the code, with the deletion recorded so it cannot be re-added
by someone who finds the name and no explanation.

**A plan advertising its own shipped deliverable as the primary open work.** PLAN-DIGEST-SIGNAL's DS2
was headed "do-first — now the PRIMARY Workstream-A deliverable"; SEP12 shipped it in August and went
further, replacing the reach glyph with `NN%` plus its basis mark. Worse, the whole workstream rests
on two premises that are gone: AF1 moved the comparator off `capEff × deployable`, and the
`sell unreliable` rule its founding anchor board is made of no longer exists. DS2 is marked SHIPPED
and the workstream carries a banner; DS0/DS1 are what remain open. This is rule 10's named class —
a closed plan read as live work costs a whole session.

**A header that would reinstate a bug this repo already reverted.** `watch-positions.mjs` said
"list-at is ALWAYS break-even-floored". It is not, by construction: gate D's block is guarded by
`if (underwater && ts5m)`, and `underwater` means `quickSell < breakEven`, so the CUT-CANDIDATE branch
guarantees a sub-BE list-at. That is deliberate — PLAN-ESTIMATOR-HONEST-SELL reverted the floor
precisely so a cut prints an honest cut price — and the header was a leftover from before the revert.
Rare (the CUT family is 38 of 28,409 ledger rows) but expensive: an editor trusting it re-adds the
floor and silently deletes the honest price. The genuinely-floored claims elsewhere
(`MONITORING.md`'s FLUSH alert, `item-context.mjs`'s literal) were checked and left alone.

One assigned finding was REFUTED and is recorded so it is not re-chased: `pipeline/MONITORING.md`'s
fenced blocks are command invocations, not stdout, except one explicitly headed "Historical layout",
and every inline output phrase in it matches the code. A second, `weekdayProfile` throwing on a null
series with zero test coverage, is real in SHAPE and unreachable in fact — its only call site sits
behind a `hasData` guard, measured 208 of 208 clean — so it is left alone rather than given a test
suite that costs more than the defect.


### Reach surface chunk 2: EV can price, and the probability target cannot (pipeline/plan only)

`js/exit-ev.mjs` inverts the reach surface into a price. `EV(ask,H) = p·net(ask) + (1−p)·(net(bail) −
delayCost)`, `askStar` its argmax, `horizonForAsk` the smallest horizon clearing `pTarget`. EV is not
monotone in the ask, which is the whole point — the co-log scorer this plan replaced could not rank
because its metric was.

Three design choices are load-bearing and each has a killed mutant. The miss payoff is PER-CELL,
because that is the conditional expectation the decomposition asks for — and adversarial review
caught the stated REASON backwards in four places before this landed. The measured direction is the
opposite of the intuition: at a low ask only a catastrophic window misses, so E[bail|miss] is WORST
there and rises toward the unconditional value as the ask climbs. Per-cell therefore prices at or
ABOVE the unconditional form, never below. `delayCost` is charged to the MISS branch only — on both branches it
is a constant at fixed H and cannot move the argmax at all, so the asymmetry is what makes waiting
cost anything on the price axis. And an optimum on the last SCORED level is a refusal rather than a
price; the edge is the scored one, not the declared grid, since a dropped cell would otherwise let an
optimum at the last scorable level pass as interior.

**The stop-or-go gate ran and it is GO.** §1b left ~9.9pp of held-out MAE on the pooled p, and the
open question was whether EV's optimum is flat enough to survive it. Perturbed per-cell at the
measured error, the ask wanders — p90 of 6.9% of price — while the EV cost of the wandering is small.
That is ambiguous alone, so the decision was made on a comparison instead: the share of the achievable
EV gain each pricing rule captures, truth being the item's own curve, pooled computed leave-one-out.
The pooled curve captures 88–93% of the oracle's gain using no item-specific shape at all, and beats
the strongest simple null (ask the recent-3 median daily high) by 4.0–6.8pp with an item-bootstrap CI
clear of zero and the same sign at H=6/24/48/96. The margin is modest and the null is strong: the
normalization carries most of the value, and the curve adds a few points on top, mostly at the bad
tail.

The same gate killed a default. The p ≥ 0.70 level is the WORST contender at short horizons — 17.7%
of the achievable gain at H=6 against 87.3% for the naive rule — because a fixed probability target
ignores what the ask is worth. `pTarget` answers "how long will this take at price P" and must never
answer "what should I ask"; chunk 3 presents the two separately.

Limits: truth is the item's own in-sample curve, so this measures the objective's sensitivity, not
realized profit — the ranking is fair, the absolute levels are optimistic, and the denominator
includes deliberately terrible prices. 183 items at the well-covered end, one 92-day era. Chunk 4
remains the decisive test.

No `APP_VERSION` bump: `js/exit-ev.mjs` is not app-imported and nothing the browser loads changed.
Full gate result: `plans/PLAN-REACH-SURFACE.md` §1c. Module contract: README's `exit-ev.mjs` entry.


### A sort basis that drifted in prose, and a flag that swallowed 20m (pipeline/docs only)

Three findings from a review pass scoped deliberately away from the reach-surface work.

**The digest sort basis.** AF1 moved `--digest` from ranking on `capEff × deployable capital` to
ranking on `rank` (net × P(fill) ÷ TTF), because on a fully-deployed book the old key collapses to 0
for every row and the order falls through to scale-free `capEff` — reproducing the dust-sweep it
existed to prevent. The old basis then survived in seven live sites describing it as the CURRENT
ordering: an import comment, two `screen-flip-niches.mjs` module headers, a test section header,
`js/valuescreen.mjs`, README twice and `docs/MARKET-ANALYSIS.md` twice. All now say `rank`, or point
at the block's printed header rather than restating it.

The review reported this as a test gap too, "mutation-proven: restoring the old comparator passes all
suites". **That is false and was checked rather than inherited** — restoring the pre-AF1 comparator
turns `capeff-digest.test.mjs` RED on "higher rank should sort first on a rank-key tie". The code was
always covered; only the prose drifted. A denylist rule in `lint-docs.mjs` now bounds the recurrence,
verified reachable by reintroducing the phrase and watching it fail. `.claude/skills/scan/SKILL.md` is
deliberately outside its file list: it names the old basis in order to say it was replaced, which is
the honest form, and the dated record (CHANGELOG/PLAN.md/plans) is excluded for the same reason.

**`read-book --capital 20m` silently dropped the bound.** The flag parsed with bare `+`, so `+"20m"`
was `NaN`, accepted, and the capital bound vanished from the tranche sizer with no error — while
`derive-cash.mjs`, `add-manual-fill.mjs` and `declare-reverse-flip.mjs` all take `20m`/`500k`/`2.5b`
through the shared `parseGp`. `read-book` now uses it and refuses an unparseable value loudly. Both
paths were run, not just type-checked: `--capital 20m` now bounds at 3,340 units of Ranarr, and
`--capital twenty` exits 1 with the same message `derive-cash` gives.

**One inverted word.** README called the free-slot count a log-derived LOWER bound; the code, its own
runtime caveat string, CLAUDE.md and the `/book` skill all say UPPER. A completed-but-uncollected slot
reads as free, so the only safe reading is "at most N free" — the inverted word invited sizing new
offers against slots that are not there.

No APP_VERSION bump: the only `js/` change is a comment.

### 0.74.12 — the reach surface: chunks 0-1 of PLAN-REACH-SURFACE, and what re-deriving the curves cost the plan

`join-reach-outcomes.mjs` could not rank the five exit estimators because its columns come from one
per-row comparison that is monotone in the ask price. The successor plan's answer is to stop ranking
estimators and build the surface they are five points on: `p(ask, H)`, the probability an ask is
reached within H, replayed from the item's own 1h archive. Chunk 0 moved
`pipeline/lib/market/forward-reach.mjs` to `js/forward-reach.mjs` (old path a re-export shim, the
`pipeline/lib/signal/estimators.mjs` pattern) so a `js/` surface builder can reach it — `js/` never
imports `pipeline/`. Verified byte-identical: `join-reach-outcomes.mjs --horizon 24` produced an
identical 165-line report across the move.

Chunk 1 is `js/reach-surface.mjs`. Levels are z-normalized (`(ask - refHigh)/disp`) rather than
%-above-median, because a raw % grid inverts the trend split; `refHigh` and `disp` are RE-DERIVED at
every origin from complete days strictly before it, so no level is ever scored against data the
market had not yet revealed. Unresolved windows are dropped rather than counted as misses, and so are
origins whose window held no printing bucket — the archive cannot tell a quiet hour from an unfetched
one — with the second drop COUNTED, since it biases p up. Refusal is a width bound, not a count: a
cell is thin by its Wilson half-width (Wald reads 0 at p=0 and would price an empty cell as certain)
over origins thinned to non-overlapping windows.

**Re-deriving §1.5's curves on the fixed instrument cost the plan its founding taxonomy claim.** §1.5
read Ranarr as a cliff and Ancestral as a fat shallow tail, with Soul between, and called that
difference the volatility taxonomy. In z units the order is the reverse — Soul 1.00, Ranarr 0.80,
Ancestral 0.59 — and all three sit inside one narrow band. The contrast was mostly `disp`, which z
already carries as one number. A variance decomposition over 364 items then put a size on what is
left: true between-item shape is 8.1pp of sd at z=0 and only 2.1-3.3pp at every z >= 0.5, against a
sampling sd of 2.3-5.7pp. Per-item curves earn their keep near the reference and barely separate from
pooled-plus-noise exactly where a patient ask lives, which makes the pooled fallback a much stronger
default than the plan assumed. The obvious test for this — comparing an item against its own other
half — was run first and DISCARDED: halving the origins doubles the noise, so the 2.1x ratio it
returned is precisely what a pure-noise null predicts, and it cannot separate the hypotheses.

Two pieces of the plan turned out to be dead code and one turned out to be load-bearing. The
specified isotonic cleanup on the z axis can never fire: every z cell in a row is scored over the
same origins against `top >= refHigh_o + z*disp_o`, so raising z can only turn a hit into a miss.
Measured 0 violations in 22,500 adjacent pairs over 250 items; deleted rather than shipped inert. The
H axis genuinely inverts, because its origin set shrinks with H — 155 violations over 250 items, up
to 12.1pp — so the running max stays and a real violator became a fixture. The miss payoff moved from
gp to z after Ancestral's pooled gp bail landed 19% above its own current `refHigh`, the item having
fallen across the window. And the horizon-level refusal was rewritten to read the decision cell
(nearest p=0.5) after "every cell thin" proved unable to fire at all: a p=0 cell is narrow at any n,
so a dead tail always keeps one non-thin cell.

Also measured, and deliberately NOT applied: `disp` as the IQR of daily highs conflates trend with
volatility, and the pooled curve cliffs from 54% to 33% between z=0 and z=0.1 as a result. A
detrended basis decays smoothly instead and carries more between-item signal in the patient region,
at the cost of refusing 22% more items. The seam is built and both bases run on the shipped path, but
`level` remains the default: which basis produces better PRICES is chunk 4's question, and swapping
it moves every price.

Ten mutants killed, each named in the suite header. The first draft of that suite let two of them
live — the isotonic and drop-window groups both asserted properties of the data rather than of the
code — and one survivor exposed real duplication, `ciHalf` being stamped twice with the second write
masking the first. Every export carries `@provisional-api` citing chunk 3, which is the honest state:
`check-dead-exports` refuses a library with no production consumer, so the plan's claim that every
chunk lands independently CI-green is false for chunk 1 as written.

Full findings: `plans/PLAN-REACH-SURFACE.md` §1b. Module contract: README's `reach-surface.mjs` entry.


### The correction that was itself wrong — round two of the RC review (pipeline/docs only)

Two adversarial passes over the 0.74.11 doc-correction wave, one briefed to attack that wave's own
fixes. Both came back non-empty, and three of the four load-bearing findings were IN the corrections.

**The headline claim was refutable from the command's own output.** 0.74.11 said the two reported
columns are "one statistic printed twice" and that `quickSell*` "beats every contender on both
columns". The per-row identity (`reached ⟺ gap ≥ 0`) is real, but the two REPORTED columns are
different functionals of it — a rate and a median — and they rank differently: `depth` sits above
`quickSell*` on gap in the depth-matched pool at every horizon tested. Re-measured across all 12
tables at H=24, `quickSell*` is also beaten on the reach column twice and tied twice, so
"beats every contender" fails in both directions. What survives is narrower and still sufficient:
the reach ordering is a price-level ordering, which is why no ranking may be read off this surface.
Corrected at all five sites — README, CLAUDE.md, `/morning`, the `reachability.mjs` comment that
asserted the columns "cannot disagree", and the shipped console footer that said it to the operator
on every run.

**The regression pin for the two-lens gate was vacuous at one of its two sites.** `emit.test.mjs`
anchored on `lastIndexOf('\n  rows.push')`, which is `-1` for every call site in
`quote-items.mjs` — nothing there is indented two spaces — so the assertion degenerated to "the
string appears somewhere earlier in the file". Ungating the second call site left the suite green.
Replaced with a 1:1 interleave assertion (gate *k* between call *k−1* and call *k*) and
mutation-tested: ungating either site now fails, and ungating site 2 — the mutation that survived —
fails by name.

**Pressure's 100% co-log coverage was an inclusion criterion printed as a measurement.** The scorer
admits a row only when `reachable` is present, and that field IS the pressure band, so pressure
cannot print below 100% and every comparison is conditioned on its read succeeding. Labelled in the
table and stated in the module header rather than left for a reader to derive.

Also: README described a `--report` accrual this wave had deleted, and contradicted itself one
paragraph later on whether the co-log is ragged; `MARKET-ANALYSIS.md` still documented the
`--est-sell` space form as silently failing after it was changed to exit with an error; two
`SIGNAL-AUDIT.md` lines still named the retired Gate B.

Per the triage rule, derived numbers were DELETED rather than re-derived — the wave's own "38%"
was wrong (37%), its pool size had already drifted in a day, and the console footer hardcoded three
figures nothing would ever recompute. Each is now a qualitative claim plus the command to run.

### The reachability head-to-head, and the metric that could not rank (RC, 0.74.11)

2026-08-27/28. PLAN-REACHABILITY-CONSOLIDATION set out to retire three of five overlapping exit
estimators (reach-fold · reachRelief · asym · depth · pressure) by scoring them head-to-head. The
scorer shipped (`join-reach-outcomes.mjs` + `lib/render/reachability.mjs` + the shared
`lib/market/forward-reach.mjs` primitives). **Nothing retired, and the reason is the finding.**

Two design decisions survived and are load-bearing. The plan specified scoring against the realized
sell; that is CIRCULAR here, because a GE sell executes AT the ask you typed and the operator types
the tool's suggestion — so the target is the 1h archive, the one thing the tool does not influence.
The same circularity was found already shipped in `analyze-record.mjs`'s `rawTopReached`, which asked
whether the operator had typed above our own number and printed the answer as calibration evidence;
that field is deleted.

The scorer then failed to rank, and the failure is more useful than a ranking would have been.
`reached` and `headroomPct` are the SAME comparison (`reached ⟺ gap ≥ 0`), so the two reported
columns are one statistic printed twice rather than two corroborating facts — and both are monotone
in the ask price, so any ordering they produce is a price-level ordering. `quickSell*`, the declared
null, therefore beats every contender on both columns at every horizon tested: read literally the
metric says "always instasell". A miss costs a re-list, not the trade, and nothing in the surface
prices that. The sibling `join-reach-basis.mjs` already carries the missing half (`mcnemarCost`, a
cost ratio, a four-regime map); until it is ported, this command describes and does not rank.

The headline is also HORIZON-CONDITIONAL, and the default horizon was the adversarial one for the
estimator being judged: pressure's gap is negative at H=6, still negative at H=24, and turns slightly
positive at H=96 — closest to zero of all five at 96h. H=24 is the premise DT1 measured and retired for
big-ticket, which is pressure's own class. Docs now state the horizon with every claim.

The lesson, which redirects the program: "which estimator is best" is the wrong question. There is no
best ask independent of how long you will wait and what a miss costs — the five are points on a
(price × fill-probability × time) frontier, not competing hypotheses about one truth. The successor
work is one parameterized function over a measured reach curve, not a winner among five.

Also in this wave, from adversarial review: the two-lens depth/pressure clause was rendering
UNGATED on the default `watch-positions.mjs` pass while both `quote-items.mjs` sites were flag-gated
— the pressure ask sits above the row's own quoted sell on essentially every co-logged row, by
construction of the no-peak-cap doctrine. Gating only the pressure half would have left the depth floor rendering alone, which
`emit.mjs` forbids as a size-honest floor that under-reads on a liquid book; both lenses are now
gated together and a mutation-tested static pin in `emit.test.mjs` holds all three call sites
uniform. `--est-sell` now rejects the space form that was silently swallowed as an item target.
Gate B in `join-outcomes.mjs` — which told `/morning` daily to "build the scorer" for a scorer that
exists, gating on closed round-trips the scorer never needed — is deleted rather than reworded.

### The watchlist is a permission set, and now it has one reader and a tripwire (SEP16a)

2026-08-25, pipeline-only. `watchlist.json` was parsed by five node commands, each with its own
copy of the same loop, and membership in it is not decoration: it grants gate exemption, the bounded
band-stack fetch reserve, the unbounded amplitude reserve, the amplitude proxy-floor bypass,
`subFloorFallback`, the sub-break-even render exemption, the `NOISE_OFFER_GP` incidental-lot
exemption in two commands, and two big-ticket force-includes. Eight grants, one input, five parsers.

They now share `pipeline/lib/config/watchlist.mjs`. The move is provably mechanical rather than
carefully reviewed: the sorted id set was dumped from every call site by executing the real
pre-change loaders, dumped again from the shared reader, and diffed to empty — 60 ids, identical at
all six sites, plus the raw name array `read-schedule`'s audit joins on.

The failure mode this closes is not a crash. `buildMapping.resolve` stringifies its token, so an
object entry in `watchlist.json` becomes `"[object Object]"`, misses the name index, and returns
`null` **without throwing** — every loader `continue`d past it, so the set quietly lost that ONE
member. (The first cut of this entry, the module header and the commit message all said the set
EMPTIED and all eight grants switched off together. That was wrong, and the review that caught it ran
the verbatim pre-change loader to prove it: clean file → 60 members, one stray object entry → 60, one
member rewritten as an object → 59, whole file rewritten as objects → 0. Only the whole-file case
empties, and `js/ui.js` `pushWatchlist` cannot produce it — it writes bare numeric ids.)

The reader throws `WatchlistFormatError` by default, which is the right contract for an importer and
the wrong one for a desk read: the first cut had a single malformed entry exit 1 with no usable stdout
at all from `/scan`, `/positions`, the watch pass and `--audit`. So the five commands pass
`tolerant: true` — the bad entries are dropped, every well-formed member still grants, and ONE banner
is written straight to `process.stdout` (deduped per process; `console.log` is stubbed under quiet
mode and reassigned by the screen's report capture, so it is not a channel a warning can trust).
Absent, unreadable and non-array files still degrade to an empty set silently, because five call sites
depend on that.

Two more defects the same review found. `read-schedule --audit` joined its "already watchlisted"
check on lowercased NAMES while the app writes the file as bare numeric ids — it worked only because
the file happens to hold names today, and would have proposed re-adding every already-watched item the
next time the app rewrote it; the join is now id-keyed off `loadWatchlistEntries`. And the loaders'
arities disagreed (`loadWatchlistNames(root)` vs `loadWatchlistIds(map, root)`), so
`loadWatchlistNames(map)` returned `[]` in silence — the exact silent-empty class this chunk exists to
close. All three now take one `{ map, root, tolerant }` bag.

Role metadata gets a separate id-keyed file, `watchlist-meta.json`, precisely because the app
rewrites `watchlist.json` wholesale as bare numeric ids on every star-click — one click on localhost
would destroy any annotation stored inline. The sidecar can never move the id set: absent, empty,
garbled, or carrying an unknown role, every entry reads `universe`. That property, the loud-fail
tripwire and the degrade contract are pinned by `pipeline/test/watchlist-permission.test.mjs`, each
case confirmed RED against a named mutant. The roles are schema and degrade path today; the surfaces
that read them are later chunks.

### The digest stops printing a word that was measured worthless (SEP12)

Owner ruling, 2026-08-25. `join-reach-basis.mjs` forward-scored the `sell unreliable` tag and found it
loses to **not gating at all** below a false-green-to-false-gate cost ratio of ~1.29 — and that result
landed as a code COMMENT while the verdict rule one screen up kept firing the word at **priority 1**,
ahead of every other rule. Four candidate rows were dismissed on it without inspection. The gap it
exposes is structural: nothing in the repo forces a measurement that scores a surface to CHANGE that
surface, so "measured losing" became a caveat instead of a deletion.

The rule is gone. The `reach` column now prints **the fraction and the window it was read on** —
`67% r3` (recent-3), `43% 14d` (the full window recent-3 degrades to when recent counts are absent),
`0% sg` (the stale-live-guarded recompute off the daily-HIGH distribution) — instead of a ✓/✗ that hid
both how close the number sat to the cut and which basis produced it. Those bases disagree on exactly
the rows where it matters, and `reachFraction` silently falls back between two of them, so the basis
could not be inferred from the call site; `reachBasis()` now reports it from the same guards.

The grade-side `REACH_GRADE_CAP` in `rating.mjs` is a separate mechanism and is deliberately untouched.

Live on the next scan, three bases appeared in one block and one row read `0% sg` — a stale-guarded
recompute that the old rendering showed as a bare ✗ and verdicted `sell unreliable`. It now reads
`mirage top` beside a visible 0%, which is a claim the reader can check.

**Caught by running it, not by a checker.** The basis reached the render as `?` on the first live pass:
the row assembly carried four of the five digest fields and silently dropped the new one. A missing
property reads `undefined`, not an error — no syntax check, import check or test saw it.

The ratchet also earned its keep here: the new lines put two files over their comment ceiling, and
paying for them meant deleting a stale rule-numbering sequence, a stale field list, and a header
claiming the digest is "never a screen.json/last-report field" — which this same session had made false.

Pipeline-only; no `APP_VERSION` bump. All 12 gates green.

### Two adversarial review passes, and most of what they found was mine

Two reviewers ran against the previous commit — one briefed to attack it directly, one scoped
deliberately AWAY from it, per the rule that a pass re-auditing the region just worked converges on
its own tail. The away-scoped pass found the more dangerous defect; the direct pass found that the
guard shipped an hour earlier was wrong in the same direction it was built to catch.

**The read path — a held lot could vanish from the one table that was thinnest.**
`subFloorFallback` called `gateCandidates` with three arguments against a five-argument signature, so
`heldIds`/`watchedIds` fell back to empty sets and every candidate on that branch read
`held:false, watched:false`. Downstream that silently disabled three protections at once: the held
lot's unconditional first slot, the watchlist reserve, and `clampUnionFetch`'s protected-row check.
It fires exactly when a niche gates to ZERO candidates and the pool is capped at five — so the
"a held item can't silently vanish" exception was off precisely when the table was thinnest. The same
bug is documented as already-fixed once on the amplitude path; it came back on the fallback branch,
which is why this one lands with a mutation-verified test rather than just a patch.

**The quiet default deleted four decision surfaces from every output channel.** Quiet is the default
and `/scan` tells agents to read the JSON dump — but AMPLITUDE, INVEST, WATCHLIST, WATCH CLOSELY and
the Dip pool render as raw `console.log` streams, and `main()` stubs `console.log`. They reached
neither stdout nor the dump. `--mode value` was the worst case: the summary line advertised 30
candidates while the dump it named was `reports: []`. Fixed by capturing the stream rather than
restructuring five renderers, so stdout stays byte-identical; the dump now carries all of them, plus
the digest (which still stays out of `screen.json` — that scope lock is about the app, not the dump).
Two degradation warnings were being swallowed by the same stub, one of them three lines under a
comment promising "never a silent drop"; both now use `realLog`.

**The digest rendered one item twice.** Band and amplitude are not partitioned against each other, and
a watchlisted item holds a reserved fetch slot in every niche pool, so an item surviving both renders
was collected twice — burning two of eight triage slots, evicting a real candidate, and printing two
rows that disagreed with no column saying which niche produced which. Deduped by id at the pool.

**And the guard from the previous commit was measuring the wrong thing.** Its volume axis tested each
line's leading token, so a `/* … */` body written without a leading `*` matched nothing and scored as
CODE. Because the allowance is a multiple of code, **writing prose raised the file's own budget** —
two lines of essay bought one line of comment. 3,424 lines across 80 of 154 files, including the
entirety of `js/quotecore.js`'s canonical header. Corrected, the repo measures **0.90 comment:code,
median 0.85** — not the 0.60/0.5 that got written into the last entry and into README.

Three more holes in the same guard, all confirmed by execution: a trailing comment counted toward
neither axis, so migrating prose from leading to trailing position *improved* every volume reading at
once and an expanded copy of a REFUSED file passed pinned at zero; a baseline entry with the
`comments` key deleted escaped both branches AND blessed without `--force`, making one JSON deletion a
cheaper red-build reflex than the flag; and a rename reset the ratchet silently, landing a 1 → 91
ceiling increase green. All four now fail closed, and a rename is named at bless.

**The real fix is that it now has a test.** It was the only guard in `checks.yml` with none, and
structurally could not have one — `ROOT` and `BASELINE` were hard-coded, so the only way to exercise
it was mutating the live repo, which is exactly how it shipped broken. `--root`/`--baseline` plus
`pipeline/test/lint-comments.test.mjs`: 11 cases, every one mutation-verified red against the
behaviour it pins.

**Corrections to the previous entry, which reviewers falsified.** "The worst of the 137 files carrying
more than a handful of code lines" — 137 is reachable at exactly one cutoff and it is the only cutoff
that makes the claim true; the superlative is withdrawn rather than re-cut. "Executable lines
byte-identical" — the tokens were identical, one line differed in its trailing comment, which is the
very mechanism of the finding above. "Invisible to all three axes at once" — the dated axis catches
`desk-cadence.mjs` on its three dated refs; it was never invisible to all three.

The re-bless is a METRIC migration, not a cleanup: 134 ceilings rose because the counter changed, and
every one is listed in the forced bless. The guard's own file now sits at 0.70, over the cap it applies
to new code — grandfathered, and disclosed in README rather than quietly excepted.

Pipeline-only; no `APP_VERSION` bump. All 12 gates green.

### The comment ratchet could not see the thing it was built to stop (pipeline-only)

The comment-doctrine guard measured two axes — dated references and longest contiguous block — and
was structurally blind to the one that matters most: how much comment there is at all. The proof
arrived by accident. `pipeline/lib/signal/digest.mjs`, extracted one commit earlier, shipped with 75
comment lines over 32 code lines — a **2.34 ratio** — and `lint-comments` passed it GREEN, because a compact, undated 19-line header violates neither existing axis. A guard
reporting clean on the exact regression it exists to prevent is worth more as evidence than as a gate.

Owner ruling behind the fix: **behavior belongs in CODE.** A comment captures intent only if
absolutely necessary, and then briefly; otherwise none at all. Agent-traceable, not human prose.
History goes to CHANGELOG via a short pointer.

**A third axis, VOLUME**, with an asymmetry that took a second pass to get right. Existing files
ratchet on the ABSOLUTE comment count, not the ratio — a ratio ceiling goes red when you DELETE
code, which is not a regression. New files, having no baseline to count down from, answer to an
ALLOWANCE of `max(0.5 x code, 20 lines)`. The first draft used a bare ratio behind a `code >= 40`
minimum, and that cutoff was measured to exempt an essay standing over two constants
(`js/desk-cadence.mjs`). The allowance form does not have that particular hole — it had others, found
by review the same day and repaired in the follow-up entry above.

`--bless` also stopped grandfathering NEW over-doctrine files silently — the hole that let volume in,
since "new code meets the doctrine" only holds if admitting it to the baseline is itself deliberate.

**Every branch was RUN, not reasoned about.** The new-file axis was pointed at the original 75-line
`digest.mjs` and failed it (ratio 2.34, allowance 20); the ratchet was fed one added comment line on
a baselined file and failed it; `--bless` was asked to launder both and refused, leaving the baseline
byte-unchanged; and a synthetic 21-comment/2-code module drove the new-file refusal branch. That
last case is the one a `code >= 40` guard would have waved through.

**The doctrine applied to the code shipping it.** `digest.mjs` went 75 comment lines → 14 (ratio 2.34
→ 0.44) with no executable token changed (one line differs, in its trailing comment) — what came out was the extraction rationale already
recorded verbatim in this file, the restated study numbers that live in README's `join-reach-basis.mjs`
entry, and plan-code archaeology naming chunks rather than behavior. `lint-guard-lists.mjs` lost eight
header lines, including a stale "ELEVEN script steps" claim against a job that now runs twelve — a
number deleted rather than corrected, since the code already computes it. `lint-comments.mjs`'s own
header came down two lines while gaining a whole axis.

Pipeline-only; no `APP_VERSION` bump. All 12 gates green.

### The scorer can finally import the threshold it scores (pipeline-only)

Second ship-first item from the pipeline-separation audit. The digest's ask-reach interpretation —
the basis its reach column reads, the stale-live-print guard, and the `MIRAGE_REACH_FRAC` threshold —
lived inside `screen-flip-niches.mjs`, a 3,000-line command, so nothing could import it. The concrete
cost was already recorded in the tree: `join-reach-basis.mjs`, the script written to SCORE that
threshold, kept a **hand-copied duplicate** under a comment admitting the copy would not track the
source. That comment cited a line number which had itself gone stale.

Now `pipeline/lib/signal/digest.mjs`, and the scorer imports it. Proved rather than asserted: changing
the value at the source and re-importing the scorer showed it follow (0.70 → 0.99 → restored).

**A byte-identical move.** Two back-to-back screen runs across the change produced **zero** structural
stdout diff. Worth recording how that nearly went wrong: a later comparison against a twenty-minute-old
capture showed 472 diff lines, which looks like a regression and is not — the same code twenty minutes
apart reproduces the identical 472, and the row count is 138 in every run. Establish the drift baseline
before reading a diff as a defect.

**Two guards earned their keep on the way.** The first attempt used `export { X } from '…'`, a
re-export that creates **no local binding** — and this module uses the name twice. That is a runtime
`ReferenceError`, and `check-imports`' unbound-constant direction caught it before it could ship. It is
the direction added after a shipped `ReferenceError`, catching the same class again. Then `run-tests`
caught the moved export's old importer in the test suite, which now points at the new home rather than
being re-exported from the old one — one home, not two.

**Scoped deliberately.** `digestVerdict` and `capEfficiency` did NOT move: both reach into command-local
helpers (`weakDeploy` → `isBigTicket`, `gradeAtLeast`, `holdDays`), so moving them now would drag those
along or create an import cycle — and `isBigTicket` is slated for replacement by two explicitly-named
predicates, so moving it first would be churn against the byte-identical guarantee. The rendering half
(`buildDigestBlock`, `digestCells`, `collectDigestRow`) stayed too: it is rendering, and moving it into
a signal module would violate the separation this chunk exists to establish.

Pipeline-only; no `APP_VERSION` bump. All 12 gates green.

### The test runner can now see a silent suite — and its own body was running at import scope (pipeline-only)

First of the ship-first items out of the pipeline-separation audit. `run-tests.mjs` graded 122 suites
on exit code alone with `stdio: 'inherit'`, so it never held the bytes and could not tell a suite that
ran its assertions from one that ran none. That is not a hypothetical: `render.test.mjs` (31
assertions) emitted **zero bytes** and collected a green tick for an unknown period, because a module
it imports stubbed global `console.log` at import scope.

The runner now CAPTURES each child's output, re-emits it verbatim (the documented pass-through
contract is unchanged), and fails any suite whose combined stdout+stderr is empty or whitespace-only.
Verified against a deliberately silent canary: `✗ test/zz-silent-canary.test.mjs — SILENT: exited 0
but produced no output, so nothing here shows an assertion ran`, runner exit 1; canary removed,
`✓ All 123 suite(s) passed.` **This is a floor, not a ceiling** — it proves a suite SPOKE. A
regression check that never calls the function it guards still passes, and the audit says so.

**Building it surfaced the same defect inside the guard.** The runner's entire body ran at IMPORT
scope, so importing `isSilent` from the new test spawned all 122 suites — one of which is that test,
which imports the runner again. Unbounded recursion, discovered by running it. The body now sits
behind the entrypoint guard every command in `pipeline/commands/` already uses, with the predicate
exported at module scope. That makes two modules in two commits doing work merely because they were
imported; the audit's rule — a library module must never act at import scope — is now evidenced twice.

`pipeline/test/run-tests-silence.test.mjs` (5 cases) pins the predicate, the whitespace rule, the
either-stream rule, an end-to-end spawn of a real silent child, and a source scan that the runner
still captures rather than inherits. A source scan rather than an invocation because the runner is a
CLI that spawns 123 children; asserting this by running it would be circular.

Rejected on the way: a shared test harness that would have made the check count counter-produced
across all 122 suites. Ten suites already emit TAP from Node's built-in runner, so a house format
would have needed a hand-maintained exemption list — the exact rot the audit exists to remove. The
~20-line runner change takes most of the value; reading TAP is the follow-on.

Pipeline-only; no `APP_VERSION` bump. All 12 gates green.

### A test suite printed zero bytes and still passed, and a measured capital claim was wrong (pipeline-only)

**`pipeline/test/render.test.mjs` emitted 0 bytes, exited 0, and collected a `✓` from `run-tests.mjs`.**
`quote-items.mjs` no-op'd global `console.log` at IMPORT scope, so any test importing `buildQuoteReport`
inherited the blackout — `render.test.mjs` (31 checks) and `reverseflip-surfacing.test.mjs` (13) both ran
their assertions unobserved. The suites did gate via exit code (a mutation test at the old code confirms
it: flipping the `◆` sigil still exited 1 with 6,482 bytes on stderr) — but an empty file would have
looked identical, and nothing in CI could tell them apart.

The no-op now installs INSIDE the entrypoint guard that already keeps a live market read from firing on
import. A CLI run is byte-identical — the mutation still covers this module and every library it calls,
which is what quiet-by-default (AO1) needs — and an importer gets an unmodified `console`. Verified by
running all six paths (bare quote, `--positions`, and `--verbose` for each, plus the early-return) at
both revisions and diffing: identical stdout, empty stderr. A repo-wide sweep for import-scope mutation
of `console.*` / `globalThis` / `process.env` / prototypes found this was the ONLY offender; the two
sibling commands that stub `console.log` already do it inside `main()`. **The rule it leaves behind: a
library module must never mutate global `console` at import scope.**

**Separately, a capital claim shipped in 0.74.9 was wrong and is corrected.** The `/positions` skill said
the 1.5% big-ticket round-trip figure is "where nearly all held CAPITAL sits". Measured over
`positions.json`'s 438 closed lots and 5.19b gp deployed, capital in lots whose UNIT price clears
`BIG_TICKET_GP` — which is the definition `join-asym-outcomes.mjs` actually strata on — is **60.1%**, not
"nearly all". By whole-lot value it is 82.1%, and those are two different thresholds that the sentence
silently equated. On the current open book it is **0.0%**, so the applicable column today is the pooled
4.3%. The claim was asserted from plausibility and never measured.

**A held-lot `◆ asym fill` note was built alongside this and REVERTED before landing.** It rendered
correctly and cost no extra fetch, but on a surface that prints a Break-even column it showed
`ask 108.72m · net 1.56m/u (1.5%)` against a break-even of 112.55m — a positive net at a price 3.83m
BELOW break-even, because `asymEstimate` computes its net against the asym deep bid, not the lot's
basis. The sibling `pressureExit` note on the same surface annotates exactly this case
(`below BE X — cut/damage-control price, not a profit`); the asym note had no such branch, and the
items-path equivalent gets it from `estPairCells`' `beFloored` branch, which `--positions` never
reaches. A second defect rode with it: the one-time class-rate footer is appended at the tail of the
whole note array, so on a 4-lot book it landed 63 lines below the first asym note, under a different
item, carrying no item name. Both are recorded as open work rather than shipped.

### The patient pair's probabilities, measured for the first time — and they are ~4% (PLAN-PATIENT-PAIR §7, 2026-08-24)

`pipeline/commands/join-asym-outcomes.mjs` forward-scores the asym pair's two legs off the 1h archive:
was the deep bid actually TOUCHED, and if so was the high ask REACHED within H hours? Every level comes
from a logged row, scored forward only. This is the piece PLAN-PATIENT-PAIR called the only work in it
that produces evidence rather than visibility.

Over 39,110 rows and 766 items at the locked decisive spec (entry ≤24h, exit ≤24h from the touch):
entry **17.8%** against a logged `pBid` of 31.1%; exit-given-entry **24.2%** against a logged `pAsk` of
**86.8%**; **round trip 4.3%**. The logged column is the `ASYM_P_LO`/`ASYM_P_HI` quantile constants read
back out — PLAN §2b established that `asymPair` scores each level against the same array it was drawn
from — so this measures THE SIZE OF A FICTION, not an estimator's error. Reporting it as "the model was
62pp optimistic" would be wrong in a way that flatters the model.

**The open question §7 was written to settle is answered, against us.** DT1 (2026-08-09) put completion
within 24h given entry at 4.8% and that sank the amplitude lane's daily premise; the Webweaver anchor
was an overnight big-ticket move, so either DT1 did not reach that class or the anchor was a good
outcome from a bad-odds setup. It is the second. Big-ticket rows enter MORE often (23.1% vs 16.8%) and
convert far less — **6.4%** exit-given-entry and a **1.5%** round trip against sub-big-ticket's
28.6%/4.8%. Horizon does not rescue it: 6.3% at 48h, 9.0% at 96h, 10.8% at 7d.

**The rejected estimator is the most transferable part, and it is recorded in the header.** The first
design scored a MATCHED NULL — the same item and level over a horizon-length window at random offsets —
and reported −36.0pp, CI [−42.7, −29.1] over 369 items. That reads as overwhelming adverse selection
and is an artifact of the STARTING PRICE: the conditional arm always begins where the market just
traded down to the deep bid, the null arm begins wherever. Measured directly, the null arm starts at
**99.8%** of the row's ask level and the conditional arm at **93.8%** — the null was largely scoring
windows that began at or above the ask, where "reached" is free. It was caught by naming the refuting
test before writing the number down, which cost one script. The shipped contrast is time-matched: round
trip versus ask-reached-anywhere-in-the-same-window, where `hit ⊆ askOnly` holds by construction, so it
is a decomposition rather than a horse race.

Honesty limits, all in the header: touched/reached ≠ filled — no queue position, no partial fills, no
competition at the level, so every absolute rate bounds a real offer from ABOVE; one era, one update
cycle, band-dominated; CIs resample ITEMS, not rows. It GATES NOTHING — threshold work belongs to F1.

### The live pair was fed to the estimator upside-down at two sites (0.74.9, 2026-08-24)

`js/quotecore.js` defines `quickBuy = latest.low` (the instasell — where your BUY fills) and
`quickSell = latest.high` (the instabuy — where your SELL fills), and `estimatePair`'s ordering clamps
are written for exactly that. `js/estimators/pair.mjs` had the two labels REVERSED in its own prose, in
three places. Prose is not usually load-bearing — here it was, because two pieces of code were written
against it.

**Site 1 — `read-window-range.mjs`'s synthetic row.** That command does not build a `computeQuote` row;
it hand-assembles one from `latest`, and it assembled `quickBuy: latest.high, quickSell: latest.low`.
The mechanism is the opposite of "a clamp pushed the price up" — `clamp(x,a,b)` is `max(a, min(b,x))`,
so `qb` is a CEILING and the swap RAISED it from the instasell to the instabuy, *un-capping* a buy
reach-fold had already proposed at `optBuy`. Break-even rose with the uncapped buy, so the fold line
reported `beFloored` — "nothing to price above break-even" — on rows the screen prices as profitable.

**The damage is conditional, and an earlier draft of this entry quoted its maximum as if it were
typical.** `estBuy` goes from `min(optBuy, instasell)` to `min(optBuy, instabuy)`, so it is exactly
zero whenever `optBuy` sits at or below the instasell — the common case, since `optBuy` is normally the
window's median low. It grows to the full spread only as `optBuy` reaches the instabuy. On the fixture
spread (19,236,849 / 19,300,000) that is **0 → 64,440**, and the top of that range is
`breakEven(high) − breakEven(low)` — an arithmetic identity of the spread, not an independent
measurement. The swap also moved `estSell` (−15,035 on the same fixture) via `qs` as the fold floor,
which the first write-up missed entirely by treating this as buy-side only.

The failure was silent in every way that matters: no crash, no null, all twelve CI gates green.

**Site 2 — the shell's forward ctx, found while correcting site 1's comment.** `pair.mjs` built
`{ liveLo: qs, liveHi: qb }` where every other call site in the repo passes
`{ liveLo: row.quickBuy, liveHi: row.quickSell }` — fifteen-plus of them, and `js/forecast.mjs`'s own
`@param` reads "live instasell/instabuy". It bites only on forecast's TREND-ONLY branches, which anchor
the trough to `liveLo` and the peak to `liveHi`. Those two branches are MUTUALLY EXCLUSIVE
(`trendPerHour > 0` vs `< 0`), so exactly one side moves per item, by one spread, in the adverse
direction: a faller's exit peak reads one spread LOW, a riser's entry trough one spread HIGH. Measured
on a 63,151-wide spread: −63,151 and +63,151 respectively. An earlier draft said "each" and "both
directions", which describes an item that cannot exist. Scope note the first draft also missed:
`forwardTrough` is never rendered — only `estConfLean` shadow-logs it — so the trough half corrupted
the F1 corpus and was never a bid anyone saw. Only `forwardPeak` (the "list at X") reached an operator.

**Why no test caught site 2.** `pipeline/test/estimators.test.mjs`'s `shellFwdCtx` helper — the
delegation pin that replays "the exact ctx the SHELL builds" — mirrored the swap, and its `FWD_ROW`
fixture was itself crossed (`quickBuy: 1010, quickSell: 1000`), so the two inversions cancelled and the
assertion passed. Both are corrected; all 67 estimator checks still pass.

`pipeline/test/estimator-orientation.test.mjs` (new, 8 cases) pins the contract. It reads the definition
out of `computeQuote` by CALLING it rather than restating it, asserts the direction of the damage rather
than a bare number, and pins each of the two call sites separately — the synthetic row by source scan
(its block does live fetches and is not unit-callable), the shell by delegation against a
correctly-oriented `driftExitFrom`.

**Its non-vacuity claim was itself false and is corrected here.** The first version of this entry said
every case was verified against the mutant it names; two were. Applying each named mutant shows cases
1, 5, 6 and 8 go red and cases 2, 3, 4 and 7 do not — and deleting BOTH ordering clamps outright leaves
seven of the eight green, so only case 5 holds them. Case 4 cannot be repaired: reach-fold's top
reference is `max(optSell, quickSell)`, so its proposal is already ≥ `qs` and the sell floor never
binds under this model. Each case now states its own status, and the redundancy is recorded as the
fact it is.

Same class, same pass: the reversed labels also live in `js/estimators/sell-models/reach-fold.mjs`
(three sites) and `pressure.mjs` (one) — and reach-fold owns the SELL-MODEL CONTRACT header a new
model author works from, so blaming pair.mjs's prose alone was incomplete. `js/quotecore.js`'s own
header still asserted the ordering invariant this change declared false, four lines above the
definition the new test reads as the authority; `quote-items.mjs` and `js/estimators/reach.mjs`
restated it too. All corrected. And `pipeline/test/item-context.test.mjs`'s `heldRow` fixture was
CROSSED (`quickBuy: 92, quickSell: 90`) while declaring `ordered: true` — cancelling `momVerdict`'s
Gate-0 for the nine tests built on it, which is the FWD_ROW failure mode again, in a file this
commit's sweep never reached.

`docs/MARKET-ANALYSIS.md`'s "ordering invariant" is corrected in the same pass: `optBuy ≤ quickBuy` and
`quickSell ≤ optSell` are real, but the middle `quickBuy ≤ quickSell` is not — a crossed feed is a
condition `quotecore` detects and labels `feed-inversion`, and it is ~16% of a live snapshot, not a bug
to fix in the script.

### The BE-floored cell said "no trade" while the same row's footer said +427k/u (PP2, 0.74.8, 2026-08-22)

A screen/quote row rendered `Est. sell 15.30m (reach-fold floored to BE 15.42m — nothing to price above
break-even)` → net **−114.7k/u**, and two lines below, on the same row, the `◆ asym fill` note read
`deep-bid 14.57m → ask 15.30m · net 427k/u`. Both numbers were correct and both came out of the same
pass. A reader took the CELL as the verdict and dismissed a trade worth ~1.4m. Nothing was missing from
the output; the information was mis-placed — the number that contradicted the verdict sat below the fold
in a different section, keyed by item name rather than attached to the row it contradicted.

PP2 carries the patient alternative INTO the `beFloored` branch of `estPairCells`. A real run now reads
`… nothing to price above break-even, 3/3) · patient: deep-bid 14,395 (touched 4/14d — rest as
optionality) → ask 15,066 (printed 12/14d) · net +370/u — resting levels, in-sample counts, not a fill
rate`. Because `estPairCells` is the ONE cell builder, this reaches the screen and the per-item quote
from a single edit.

**CORRECTED 2026-08-24 — it does NOT reach the held-lot `--positions` review, and that sentence
originally said it did.** The one-builder argument is sound about the RENDER and says nothing about
the DATA. The reason is simpler and more final than the first correction claimed: **`--positions`
renders no `Est.` columns at all** — its headers are `[...QUOTE_HEADERS, 'Held@', 'Break-even',
'Verdict']` and `estPairCells` runs only inside `runItems()` — and the patient clause lives inside
the estSell cell, so there is no cell for it to attach to. The first correction said the cause was
the positions `estimatePair` not being passed `asymEst`/`asymFill`; that is true but is not the
binding constraint, and acting on it alone would have changed nothing visible. Verified against a
real dumped positions report rather than by reading the code twice. Carried as open item 1 of
PLAN.md's folded PLAN-PATIENT-PAIR section, now split into the two independent pieces it actually is.

**Three measured facts govern the wording, and they are why the clause is not phrased as an
opportunity.** `pAsk` is 0.86 on 89.9% of 8,300 logged rows and `pBid` is 0.29 on 86.5% — those are the
`ASYM_P_LO`/`ASYM_P_HI` quantile constants read back out, since `asymPair` scores each level against the
same array it was drawn from, so the counts are in-sample rank positions, not fill rates. The ask
ordering guard binds on 69.7% of rows, so the quoted price is frequently NOT the level the count was
measured at. And the deep bid is touched roughly 4 days in 14 — resting optionality, not a fill. The
clause therefore reuses `formatAsymFill`'s existing wording verbatim (already the one home for the
price-vs-measured-level split) and appends `resting levels, in-sample counts, not a fill rate`. No
execution verb: `quotecore.js` already measured `quickBuy`/`quickSell` as not being click-prices.

**Why the text is passed in rather than rendered locally.** `formatAsymFill` lives in
`pipeline/lib/render/emit.mjs`, and there are zero `js/` → `pipeline/` imports in the repo: `js/` is what
the browser loads and `pipeline/` is not served, so such an import is a runtime 404 in the deployed app —
exactly what the `smoke` job exists to catch. Both callers already computed the clause for the `◆` note,
so it is hoisted a few lines and handed to `estimatePair` through the existing optional `extra` object
(`asymFill` + `asymEst`); `pair.mjs` surfaces it as a display-only `patient` field. Still ONE
`formatAsymFill` call per row.

**This does not overturn rev3.** `pair.mjs` forbids folding the deep bid into `estBuy` because a deep
flush bid is rest-and-see optionality and never belongs inside an expected-price number. A render-only
field is not an expected-price number; `estBuy`/`estSell`/`estNet`/`pFill`/`confidence` come out
identical with and without the new inputs, and a test pins that by mutating `estBuy` to the deep bid and
going red.

Scope discipline: only the `beFloored` branch changed, and that was proved rather than asserted — 86,400
rendered rows across 22 branch combinations (pressure, declared-exit, fold-exempt, fade, forward and
their combinations) diffed against the pre-change builder, with zero differences outside
`beFloored`-with-a-positive-patient rows. A positive net is required for the clause to print at all: a
patient pair that also loses is not an alternative, only noise on a row that is already crowded.

### A watchlisted item could not reach a band table at all — the reserve that was supposed to guarantee it only existed on one branch (PP-R, 2026-08-21)

`screen-flip-niches.mjs` states that held and watchlist rows "always surface here" because
`gateCandidates` gives them a reserved slot and a falling-bypass. That was true of held rows and true of
watchlist rows on the amplitude flip-niche. On the band stack — band, churn and scalp, every
`gate:'band'` spec — it was false twice over: `rankAndSlice`'s `watchReserve` lives inside the
`gate === 'amplitude'` branch, which returns early, and the band path below it never stamped `watched`
onto a candidate in the first place. So a watchlisted-but-unheld item that ranked below the
`expGpDay × softFactor` cutoff left the fetch pool, and the only trace was an `excluded` ledger line
reading `thin-reserve-full`.

**What that did and did not cost, stated precisely, because the first draft of this entry got it wrong.**
It did NOT mean the item went unpriced: `runWatchlist` quotes, grades and publishes every watchlist id on
every scan, pre-fetching any the flip-niche pools missed, so the row was always visible in its own
section. What it lost is the LANE — the churn/band partition, the Path-A sort, the per-flip-niche
validator stack, the digest, and its per-flip-niche `screen.json` row. "Never priced" was an overclaim
refuted by this repo's own ledger, and the fix is worth having on the narrower, true statement.

The anchor case needs the same discipline. `Webweaver bow (u)` (27652) logged ZERO band rows on all four
days a scan ran between 2026-08-15 and 2026-08-20 while its watchlist row logged on all four — but of the
~14 band passes in that window it appears in the band `excluded` ledger on exactly TWO (08-15T01:11 and
08-20T22:55, both `thin-reserve-full`). On the rest it is absent from `excluded` entirely, meaning it
never entered the gated pool at all: it failed band's Stage-1 edge gate, upstream of any reserve, which
is also why the default `--min-roi` cannot reproduce it today. So this reserve is the demonstrated cause
of 2 of those ~14 misses, not all of them. The rest is an edge-gate question and belongs to a different
chunk.

Fixed with a reserve in the shape of every other reserve in that file — rank the remainder by its own
key, take a bounded slice, PREPEND it, never reshuffle the ranked pool — plus the missing `watched` stamp
on the band candidate, and the same call wired into `admission.mjs`'s `pickFetchPool`, which is the
DEFAULT admission path: fixing only `rankAndSlice` would have shipped a reserve that runs solely under
`--admission legacy`. Two knock-ons worth naming. Stamping `watched` also makes every watchlisted band
survivor `isProtected` in `clampUnionFetch`, so under `--scale-pool` (the only path that runs it) they are
now immune to `total-fetch-max` trimming — harmless while the protected set stays far below the 150 cap,
but it is a change to the trim set, not only to the reserve. And `subFloorFallback` re-gates without
`watchedIds`, so the reserve is a no-op on the empty-flip-niche fallback branch.

The bound is measured, not assumed. The amplitude reserve is unbounded on the stated grounds that
"watchlist.json is a small, user-curated set, never a flood risk"; the file now holds 60 entries, and an
unbounded prepend on a lane that already carries four other reserves has no limit but that file's length.
The cost is not 60 either — the reserve can only re-admit candidates already past Stage 1. On ONE basis,
the 88 band passes between the `--top 90` change and this chunk, the per-pass count of watchlist
candidates that cleared the gate and were still excluded ran mean 7.2, p50 8, p90 12, max 15; across the
full logged history, which includes the earlier top-40 pool, max 24. `WATCH_RESERVE_DEFAULT` is that
all-history max — a ceiling with headroom that **has never once bound on any logged pass**, which is a
deliberate choice and not a measured operating point. Full coverage over a tighter bound for one reason:
FPS measured that the pre-fetch ranker is not predictive of what an item scores once fetched, so ranking
watchlist items against each other and truncating repeats the failure the reserve exists to prevent. If
it ever binds, the losing row is reported `watch-reserve-full` rather than folded into the generic lane
bucket.

Headroom is cheap because the marginal cost is not a whole fetch. Every reserve-admitted row is a
watchlist item `runWatchlist` would have quoted anyway (5m + 6h legs); admitting it to the flip-niche pool
moves those calls earlier and adds only the survivor-only /1h leg. Verified by running the path — a paired
live `--mode all` run over an identical 156-candidate gated pool: band fetch pool 94 → 102, band table
58 → 63 rated rows, ZERO rows displaced, the five new rows being Masori body, Basilisk jaw, Avernic
defender hilt, Dragon claws and Sanguinesti staff (uncharged). The DEDUPED cross-flip-niche survivor
union — the thing that actually costs requests — grew by 0–2 ids across three live snapshots (174 → 175,
162 → 162, 175 → 177), because amplitude's own watchlist reserve is already fetching most of those ids.
On a `--min-roi 0.2` pair that admits 27652 to the gated pool, it goes from absent to a rated band row
carrying its `◆ asym fill` note (deep-bid 14.57m → ask 15.30m, net 427k/u), which is the row
PLAN-PATIENT-PAIR was written about.

Eleven cases in `pipeline/test/watch-reserve.test.mjs`: ten name the mutant they kill and one is an
explicit scope pin that names none. All ten mutants were applied to the fixed code and confirmed red,
including "copy amplitude's unbounded reserve" and "fix only the legacy path". Two cases initially
survived their own mutant — one was being rescued by the explore/gear/mid-tier reserves, the other used a
one-element array where `.slice(0,-1)` is accidentally correct — and were rewritten until the mutant
killed them. Pipeline-only; nothing under `js/`, `index.html` or `styles.css` changed, so no
`APP_VERSION` bump.

### The gate's own calibration sample was missing the field it exists to settle (PP0, 2026-08-21)

`spec.admitMinNet` drops a screen row that loses money at the pair we print, and deliberately writes each
drop to `suggestions.jsonl` under an `admitSkip` marker — the comment above that site says these rows are
kept because they are "exactly the sample" the forward gate needs. They weren't. All 44 dropped rows on
disk carried `asym: null`, because the skip entry threaded `estBuy`/`estSell`/`estConfidence` and nothing
else, while every SURFACED row logged `asymShadow(r.asymEr)`.

The question that sample exists to answer is reach-fold-vs-asym: those two estimates price the same item
at two different entry aggressions and disagree hardest exactly on the rows the gate deletes. Without the
asym leg a dropped row cannot answer it. One field, threaded through the push that was already retaining
the row. Same rows dropped, same footer, same behaviour.

Verified by running it, not by reading it: of the 11 skip rows logged since, the 7 `band` rows all carry a
populated pair and the 4 `churn` rows all correctly omit it (churn is `fillShape:'symmetric'`, so no asym
pair is ever computed). One of the seven logged `ask 2683` against `pAskAt 2606` — a guarded row, which is
precisely the case `pAskAt`/`pBidAt` exist to keep recoverable, and it is now recoverable on dropped rows.

The on-disk discontinuity is recorded in `suggestlog.mjs`'s DATA CAVEATS block, the one home for that
class: absence means "not threaded yet" before this, or "churn" at any date — never "no asym read".

### The sizer's net line: a relabel written, reviewed, and PULLED (2026-08-20)

`read-book.mjs`'s tranche sizer prints `net if cycled once (sell …)`, and an agent — this one — read it as
a verdict on the flip itself and rejected six real candidates on it, cutting a deploy recommendation to
about an eighth of what the scan table supported. A relabel was written to name the figure's basis beside
its sign. Three independent review passes then found the rationale false, and it was reverted rather than
landed. The findings are worth more than the change would have been:

- **The stated invariant does not exist.** The rationale rested on `quickBuy <= quickSell` being pinned by
  `js/quotecore.js`. It is not — quotecore only DETECTS the violation (`inverted` → `feed-inversion`), and
  16% of the live snapshot (~9-10% at the liquidity gate) has `low > high`. `read-book.mjs` never consults
  `row.reliable`, so those rows size and print normally. The refuting test was one grep and it was skipped.
- **The label would have asserted a false tax regime on bonds**, which are exempt from the 2% tax and pay a
  10%-of-guide retrade fee. The arithmetic error pre-existed; printing "2% tax" beside it would have been new.
- **The two percentages have different denominators** — spread over the buy, tax over the sell — so the true
  crossover is ~2.041%, and a whole band of rows would have printed "spread 2% < 2% tax".
- **Two supporting facts were also wrong**: "a 900% spread tops the gated set" (the gated maximum is 500%;
  the 900%+ rows sit at ~zero volume, i.e. a different population), and a statistic labelled as being at
  "the scan's own liquidity gate" that used one branch of a two-branch disjunction.

What was KEPT: `netPerUnit`/`spreadPct`/`taxPct`/`spreadVsTax` in the pure model, unrendered, and the six
mutant-verified tests that pin the one property which survived review — `spreadVsTax` is derived from the
NET SIGN, never from comparing the two percentages, so the comparator can never contradict the number it
sits beside. `book-model.mjs`'s header records all three defects so the next attempt doesn't repeat them.

The process note is the durable part: every one of these passed all twelve CI gates. Green is not evidence
that a claim in a comment is true.

### The scan printed losing trades as top candidates — a per-flip-niche floor on the pair we actually show (2026-08-18)

The screen has always dropped a row that cannot make money. It was reading the wrong price to decide.

`er.net` is the after-tax net at the thesis's POSTED pair — the raw basis the rank is built on, and
PLAN-ESTIMATOR-HONEST-SELL's declared-correct one. `estimatePair`'s `estNet` is the honest net at the
pair the table PRINTS. They diverge whenever the sell model moves the exit, and nothing downstream
re-read the printed pair — so a churn row ranked on a raw +41/u rendered a sell netting **-6/u** and
graded **S+**, top score in the scan. Two more beside it: -48 (S+) and -23 (S-). Grade follows rank,
so the grade inherited the raw number and never saw the shown one.

That reached the desk. The `/scan` trim keeps rows >= B- and its own wording says "D-grade/BE-floored
tail" — it ASSUMES floored implies low grade. These rows break the assumption and get pasted.

**Fix: `spec.admitMinNet`, a per-flip-niche floor on the displayed net,** checked beside the existing
posted-pair gate. Per-flip-niche because the lanes differ — band is per-unit and already gates on
MIN_ROI, churn is the deliberate sub-MIN_ROI volume lane, so its floor belongs at zero rather than at a
margin. `null` opts a lane out: value, amplitude and reverse each render on their own branch and never
reach the gate, so a floor there would be dormant metadata claiming a protection that does not run.

**It exempts held and watchlist rows.** `gateCandidates` reserves them a slot and carries a falling
bypass specifically so they always surface here, and a held row is MORE likely to read sub-BE — it
survives via that bypass, which is exactly where the sell fold collapses the exit. Dropping one would
silently undo the reserve.

**It names what it removes, and logs it.** `skipped N unprofitable at the shown pair: Item (net -9/u
shown) · …`, plus `below-shown-net N` in the `--stats` decomposition. Each dropped row is still written
to `suggestions.jsonl` under an `admitSkip` marker (the `subFloor` precedent): these are the rows where
the two estimators disagree most, which is precisely the sample Ring-3's "does forward beat the fold"
gate needs, and censoring them would quietly starve the evidence meant to settle the question.

This ships on n<=0 evidence, and the reason that is safe is not that we measured it — it is that a
wrong drop is visible the moment it happens. An invisible filter cannot be checked.

**Scale, honestly.** A controlled A/B on one warm cache moved 128 rows to 123 with nothing added, but
that is one anecdote. Replayed over the ledger with the repo's own `netMargin`, the gate would have
dropped **857 of 9,109 rows (9.4%) — band 8.1%, churn 15.2%**, including 107 S+ rows. It also churns:
188 of 208 affected items flip `estNet` sign between passes, so a drop is often transient and
self-heals next pass. That cuts both ways — it is why the error cost is low, and why roughly one table
row in eleven now changes membership pass to pass.

**Two caveats the A/B does not cover.** The table cannot gain rows (the slice happens at admit,
pre-render), but the digest pool is collected post-drop, so a drop CAN promote row 9 into the top 8.
And a flip-niche emptied entirely by this gate prints an empty table without triggering
`subFloorFallback`, which fires on an empty gate pool upstream.

**What this deliberately does NOT do.** It does not touch `rank`, `grade`, or `screen.json` ordering,
and it bumps no `APP_VERSION` — `js/flip-niches.mjs` lives in `js/` but no app module imports it, so
nothing deployed changed. Re-pricing the rank off the honest exit is Ring-3 in
PLAN-ESTIMATOR-HONEST-SELL — DEFERRED and gated on Gate-C forward-beats-fold evidence plus a rank knife
guard that does not exist. An earlier draft of this work proposed exactly that, and would also have
broken a deliberate test pin (`'churn rank untouched by ask-reach'`). The row-level contradiction is
fixed at the surface that shows it; the ranking question stays where it was already scoped.

Prior art worth knowing: PLAN-DIGEST-SIGNAL-AND-SCAN-PERF (2026-08-07) diagnosed the neighbouring
problem correctly and shipped almost none of it — every decision chunk was gated behind a measurement
chunk (DS0, "log the digest's computed fields"), DS0 never shipped, and DS4 (the filter) was shelved
when its gate did not clear. Confirmed at scale: zero ledger rows carry `digest` / `reachFrac` /
`crossable` / `marginTrend`. Gating action on measurement that never arrives is how nothing moved for
five months; the standing rule (`gate-on-error-cost-not-n`) says gate on whether the error is VISIBLE
when you act, which is what the named footer and the `admitSkip` log buy.

### The guard-list drift gate — and the 41k tokens that were never in context (2026-08-17)

Started as "our outputs are too long, we miss things in the middle" and ended somewhere else entirely,
because the premise did not survive a measurement.

**The headline number was wrong by ~80×.** `run-tests.mjs` emits 164,611 chars of raw TAP on a green run
(`stdio: 'inherit'`, 116 suites, ~2,573 lines of `duration_ms:`), and that was priced as ~41k tokens of
context per verification sweep. It is not. The harness persists any output over ~30KB to a file and
injects only the FIRST 2KB — measured from both sides: 29,000 bytes arrives whole with its tail sentinel
visible; 160,700 and 195,300 do not. Real cost of a bare run is ~500 tokens.

**The consequence inverts the diagnosis.** The plan had argued that the terminal aggregate
(`✓ All 116 suite(s) passed`) protects against a lone failure vanishing in a wall of passes. That line is
precisely the one never delivered — the preview is the head, so a bare run shows "Discovered 116 test
suite(s)" plus the first ~28 subtests of suite #1 and stops. Green is knowable only by exit code; on RED
the failing suite's assertion sits mid-file behind a second grep. The protected path was already free and
the degraded path was the one nobody had priced. Also unremarked in every green run: 5 stderr lines,
including a deliberate `⚠ suspected re-emit dropped` warning from `reconstruct.mjs` that is expected
fixture output but says so nowhere.

**What shipped instead is `lint-guard-lists.mjs`,** because chasing WHERE to apply the fix found a
structural problem worth more than the token one. The repo documents its own CI in several places and
those copies had drifted: `docs/FLOW.md` was missing `check-verdict-guards`, `lint-comments` and
`lint-plan-refs` — the same three that had previously drifted out of `/cleanup` — and `CLAUDE.md` was
missing `check-verdict-guards` outright. Both fixed here. The guard now treats `checks.yml` as the
registry and fails if a governed doc stops naming a script that job runs.

Two things it deliberately does NOT do, both learned by getting them wrong first. It is **job-scoped** to
`checks` (confirmed via the ruleset API as the only required status check), because a job-blind read
demands `smoke-test.mjs` of docs that correctly conditionalize it. And it matches a script name **with or
without** the `.mjs` suffix: the first version required it and failed `docs/FLOW.md`, which names every
guard bare and is correct as written — a false RED on a clean file, which is worse than a missed omission.
Its own output says "pipeline/ci scripts within the `checks` job", never "the gating set", since it reads
that job's script steps and not its two inline ones.

**The original five-homes diagnosis was wrong in both directions** and only the review caught it: `/ship`
and `/analyze` carry deliberately partial lists (a job description; a two-item pre-done checklist), so the
guard as first specced would have failed two files that were fine — while `CLAUDE.md`, a genuine sixth
home that was actually drifted, had been missed entirely. `GOVERNED_DOCS` is hand-kept, cannot be derived,
and a new complete-list home is the guard's own blind spot; the header and README entry both say so.

Every case in `guard-lists.test.mjs` drives the CLI and is **mutation-verified** — confirmed RED against a
deliberately broken copy, including the job-blind and suffix-strict mutants. The first mutation harness
reported "MUTANT SURVIVED" while its `sed` had silently failed to match, which is the third instance this
session of a check reporting a result while examining nothing. That class is now the standing rule: a
guard must refuse to report success on a zero-length read, and when counting something a guard also
counts, take the guard's number.

### The away-scoped review pass: a forked tax inverse, an invisible validator crash, and a skill teaching a deprecated sort (2026-08-14, 0.74.7)

Rule 10 says scope one review AWAY from the region just worked, because the passes aimed at that region
converge on their own tail. This wave's away pass was pointed at the app, the FIFO reconstruction and the
skills — none of which the wave had touched — and it returned more than the two on-scope passes combined.

**The Ledger's post-tax sell entry forked `breakEven()` and used the formula quotecore documents as
wrong.** `js/ledger.js` turned a net-received price into a pre-tax listing with `Math.round(sell/0.98)`.
That plain inverse is only correct in tax()'s linear middle; it is wrong in both FLAT regions. Below the
50gp exemption it invents a gp (40 → 41). Above the per-unit cap it runs away: a 1.6b sell stored
1,632,653,061 instead of 1,605,000,000, and since `reconstruct.mjs` re-applies the tax to the stored
gross, **~27.7m gp of profit that never existed flowed into `closed[].realised`** — silently and
permanently. The CLI twin never had the bug: `add-manual-fill.mjs --net` already calls the shared
`breakEven`. CLAUDE.md names that function as the ONE definition of break-even, so this was a fork of a
stated invariant rather than a novel bug. The app now calls the same function.

**A crashing validator degraded to `pass` and reached no consumer anywhere.** The fail-open policy is
deliberate — a crash must never start REJECTING rows — but the result was also invisible: `flags()` keeps
non-pass, `informFlags()` needs `gatedStatus`, `leanValidators()` needs either, so a gate-mode validator
could throw on every row, stop gating forever, and leave nothing in any surface or in the ledger. It is
still fail-open, now with a `console.error` and a ledger entry. **Its regression test could not have caught
this**: it imported `runValidators` and then asserted against a hand-rolled copy of the try/catch, so
deleting the guard outright left it green. It now drives the real function through a throwing Proxy and is
verified red against a mutant.

**`/scan` taught a sort basis the code had already replaced.** The skill said the digest ranks by
"deployable throughput (`capEff × deployable capital`)". It ranks by `rank` (net × P(fill) ÷ TTF); the old
key survives only as a tie-break, and the block's own printed header says so. The replacement was measured,
not stylistic — on a fully deployed book `rankKey` collapses to 0, the order fell through to scale-free
`capEff`, and all eight rows came back C/D dust (Black knife at 9907%/d) with the only A− `fill-now` row
buried in the appendix. An agent reading position as a capital signal had it backwards: the ordering is
wallet-free and does not move with cash.

Also corrected, each verified by running it rather than reading it: `--amp-ask-q`'s direction comment was
backwards (`quantHigh(…, 0.75)` → 210 vs `0.25` → 230, so a HIGHER quantile is the MORE reachable, lower
ask — the skill was right and the code comment was wrong); `phase()`'s header claimed the deployed app
renders nothing off it and therefore needs no `APP_VERSION` bump, while `js/trends.js` imports and renders
it, so the comment was instructing a process-rule-5 violation; `/cleanup` claimed to run "the same steps
`checks.yml` runs" while omitting three gating guards (`check-verdict-guards`, `lint-comments`,
`lint-plan-refs`), so it could report green immediately before a red push; `/scan` quoted a unit-liquidity
floor at 50 that the VOL24 recalibration had moved to 3,500, a 70× stale literal in the same file that
states the corrected value further down; and `money-format.js` carried a dead `grade()` export whose A–D
scale ran OPPOSITE to the live S+…D desirability grade its neighbour colours. `check-dead-exports` could
never have flagged that one and is right not to — its header states that name collisions bias toward LIVE,
which is the correct trade for a guard whose false positives would get it switched off.

### The cleanup wave: plan REDUCE, the comment ratchet, and eight guards that were reading less than they claimed (2026-08-14, 0.74.6)

A hygiene wave with one theme that only became visible by counting: **every defect found in it was a
guard, check, or count that under-reported — and reported a clean result while doing so.** Nine
instances are now tallied in `PLAN.md`'s `Discovered` under "the guard-scope class"; that entry, not
this one, is the durable home for the rule. What follows is what shipped.

**Plans REDUCED 52 → 41.** Eleven plans whose last chunk had shipped were folded into `PLAN.md`'s Status
table and deleted, per the fold-out discipline in `docs/PLANNING.md`. The eleventh was found by the
lifecycle report rather than by the pass itself — `PLAN-OUTPUT-TABLE.md` said "SHIPPED … Nothing open
here" and the REDUCE sweep still walked past it, which is the same under-count as everything else in
this entry, applied to my own work. `lint-plan-lifecycle.mjs` now flags zero plans for review. The fold is not a summary — each
row carries the finding, the honesty bounds, and the retractions, because for the closed-negative plans
(DAY-LOW, VOL24, MWO, BLINDSPOT, RVA) the *reason a thing was not built* is the entire asset, and it is
the thing a future agent would otherwise rebuild. Five plans that had no parseable `Status:` line at all
now have one, written from CODE rather than from the plan's own headings — which mattered: the headings
of `PLAN-PIPELINE-COMPOSITION` marked only PC1 and PC3 as done while PC2 had in fact shipped
(`js/estimators.mjs` is a barrel over `js/estimators/`), and `PLAN-SCREEN-ARCHITECTURE` carried its
state under the heading "STATUS UPDATE", which the lifecycle report's `Status:` regex cannot see.

**The comment-doctrine ratchet: 547 → 274 dated references.** Comments describe code as it is now;
dated narrative belongs here. The two lanes were verified by stripping comments and diffing the
executable lines — `js/windowread.mjs` came out 916 = 916, byte-identical. That verification was itself
the wave's most instructive failure: its first version "passed" by comparing two empty files, because a
heredoc had mangled a backslash and the stripper died before producing output. A harness that reports
success on a zero-length read is the same defect as a guard that reports success on an empty scope, and
the rewritten stripper now hard-refuses at 0 lines.

**`check-daemon-safety.mjs` was reading a quarter of the daemon fleet.** Its scope was a `readdirSync`
of `pipeline/daemons/`, but **3 of the 4 registered daemons are implemented in `pipeline/commands/`** —
including `watch-log.mjs`, a `local:true` resident that statically imports the git-writer module. It had
been green for months. Scope is now REGISTRY-derived and an unresolvable registered name FAILS rather
than silently dropping out. The import turns out to be safe, for reasons nobody had checked and the
guard now pins rather than assumes: `sync-fills.mjs` exports only `regenerate`/`REPO_DIR`, and its
invocation guard stops `main()` running on import — load-bearing, because `PUBLISH` is read from
`process.argv` at module top level, so without it `node watch-log.mjs --publish` would fetch, commit and
push. Widening scope immediately exposed a second defect: rule 2 treated a bare `--publish` as a git
signal, but `screen-flip-niches.mjs --publish` only writes a local file and `dev-server.mjs` spawns
exactly that. The flag was never the signal; the NAME `sync-fills` is. The guard shipped with no test;
`pipeline/test/daemon-safety.test.mjs` now drives all four rules to red against fixtures.

**`lint-skills.mjs` trusted a hand-kept list guarded by a report that is not in CI.** `SKILL_FILES` is a
nine-entry array whose own comment named `lint-plan-lifecycle.mjs`'s skillDrift as its backstop — and
that file is not in `checks.yml`, so nothing gating had ever compared the list to disk. A new skill could
be added and never linted, under a green "every rule-block is tagged". `scopeDrift()` now fails the run
on a mismatch in EITHER direction (unlisted skill; stale entry), before linting, since a wrong scope makes
every count after it meaningless. `pipeline/test/lint-skills-scope.test.mjs` covers both directions plus
the non-skill-subdirectory case.

**The sync that was made non-skippable was failing silently.** SY1 moved "sync before every read" from
prose into code precisely because the prose kept being skipped — but all three read surfaces stub
`console.log` five lines before calling `runLocalSync`, and the helper reported both success AND failure
through it. On the quiet default a crashing sync left the read quoting a frozen `positions.json` with no
sign at all; measured at 0 bytes reaching stdout across a full run. Failure now goes to stderr, which no
caller stubs, and the child's stderr is captured for the cause. The success line stays suppressible —
that was always deliberate.

**`/book`'s free-slot caveat stated its bound backwards, in three places.** A completed-but-uncollected
offer drops out of the active-offer array and is never counted as an occupant, so reported `free` can
only be too HIGH — an UPPER bound. The skill said "'N free' means 'at least N free'", which is the
sizing-relevant direction and it was inverted. The test pinned the error in place by phrase-matching the
wrong wording, so it was replaced with a behavioural assertion that fills a slot and watches reported
`free` rise — a test that fails against the old implementation.

Also: the tranche-ceiling relabel in `pipeline/lib/render/emit.mjs`; `MARGIN_MIN_DAYS`' comment no longer
describes a mean-of-halves split that `projectTrajectory` replaced; `askExitRead`'s `@returns` lists
`reachMargin`; and `docs/MARKET-ANALYSIS.md`'s cycle-period frame no longer calls amplitude a 24h lane
after DT1 re-horizoned it (the 24h premise measured 4.8% completion given entry).

### The plan-reference gate, and four plans folded off the back of it (2026-08-14)

`plans/` was the one doc tree with no existence guard. `lint-arch.mjs` governs only ARCHITECTURE.md and
GLOSSARY.md, and line 65 explicitly SKIPS every `PLAN-*.md` token as a transient working doc — so a plan
could be deleted while live source still pointed at it and every check stayed green. Deleting a shipped plan
is the routine end of its lifecycle (docs/PLANNING.md), which is exactly why the dangling pointer was easy to
leave behind.

**`pipeline/ci/lint-plan-refs.mjs` + `plan-folded.json`** closes it. Every plan token in scanned source/docs
must resolve to a file in `plans/`, or appear in the folded baseline. It is a RATCHET over deletions, not a
verdict on past ones: the 31 names already dangling when the baseline was seeded are grandfathered — those
plans shipped and folded, and their names survive in code as commit-searchable provenance tags — and what it
stops is the next one. `--refs <NAME>` is the check to run BEFORE deleting a plan; `--bless` refuses to add a
name without `--force`, since the reflex fix for a red build is otherwise how a bad deletion gets laundered
green.

**It changed the deletion list on first run.** All four plans queued for deletion turned out to be referenced
from live source — 5, 6, 6 and 7 files each. Reading those references showed they are provenance tags rather
than "see the plan for the spec" pointers, so the deletes held; but that was a conclusion nobody had earned
before. It also surfaced a false-positive class the first draft would have shipped: a comment header breaking
a long plan name mid-token across two lines reads as two separate plans (2 of the first 33 hits), so names are
rejoined before matching.

Four plans folded, each audited against the code rather than its own header — and the headers were stale in
BOTH directions:

- **PLAN-DRIFT-VS-CRASH** — 100% shipped in the same commit that wrote it, and never given a Status line or a
  scoreboard row. Spec verbatim in the `js/windowread.mjs` header; its four motivating cases survive as prose
  AND as executable fixtures. Folded as FC1.
- **PLAN-CASH-TRACKING** — header still read "do NOT implement from this doc" for work that shipped a month
  earlier, and every file path in it was stale from the lib-subdirs reorg. Folded as CT1; the motivating
  incident (a stated balance the resting escrow proved impossible) re-homed to `docs/LORE.md`.
- **PLAN-POSITIONS-WINDOW-READ** — no Status line, future-tense prose over month-old code. Folded as WX1. One
  re-homing: the big-ticket bar is an OUTPUT-NOISE bar, not a cost bar (the read is zero extra fetch), which
  existed nowhere and invited an "optimization" in either direction off a false premise.
- **PLAN-ARCHITECTURE-COHERENCE** — blocked its own deletion on chunks "preserved UNCOMMITTED" on a worktree
  that no longer exists; both had since resolved. Folded as AR1–AR4. **AR2 was never built** — a sunset
  condition for the `--admission legacy` `rankAndSlice` path — and is re-homed to `docs/ARCHITECTURE.md` as an
  evidence-based trigger rather than dropped. Note that commit `4c8973a` is titled "AR2" but implements this
  plan's AR3, and the in-tree comments inherit the wrong id; folding the plan removes the contradiction.

Also in this pass: **`offers.mjs`'s `readExchangeLog` stops spreading an unbounded array into `Math.max`**.
`rows` spans the whole retained log history, so the spread would crash past V8's argument ceiling on a
long-enough log. Commit `ceb538b` fixed this exact pattern in `read-buy-limits.mjs` and left this site; it now
uses the same `reduce`, with the `-Infinity` result guarding the empty case the old `.length` test did.

Both new guards caught errors in the very edits that introduced them — `lint-plan-refs` rejected placeholder
names in its own README prose, and `lint-docs` fired `DUP` on doctrine copied into CLAUDE.md and README
instead of pointed at. Pipeline/CI/doc-only; `js/windowread.mjs` changed by one comment, so no APP_VERSION
bump.

### 0.74.5 — the consumer sweep: the clause reaches the surfaces that quote the price (PLAN-DIURNAL-RECENCY-GUARD Chunk 2c, 2026-08-12)

Chunk 2b fixed five sites in the file where the Green-dragon-leather miss happened. This chunk asked the
question 2b did not: **where else does a diurnal level get quoted as a price?** The plan's own list said
four sites. An independent enumeration found twelve, and §10 of the plan had already logged eight of them —
the narrower list was written by scoping to the region the previous review named, which is the failure mode
that list was supposed to catch.

Four lanes, one chunk (three of them independently labelled their work "Chunk 2c"; they are not three
chunks, and the plan resolves the label rather than renumbering):

**The held-lot exit price.** `HOLD — per thesis: exit X` renders on `/positions`, `/morning` and every
watch tick. When the thesis declares no `exitPrice` it falls back to the derived diurnal peak — and quoted
it bare. `watch-positions.mjs` had `lap.peakReality` in hand at the call site and discarded it. The clause
now rides the fallback and **never** a declared `exitPrice`: that number is the operator's own, `reality`
does not describe it, and tagging it would label Ben's plan with a level's conditions.

**The non-`--profile` `diurnal:` summary.** Missed by Chunks 2 AND 2b because their fixes live in
`A.profile !== undefined` and this line renders only when `A.profile === undefined` — mutually exclusive
branches. "The surface is covered" was true of a branch nobody checked was the same branch. Deliberately
NOT `bidBasis`-gated: this line prints `profMargin.dip.level` verbatim, the exact level the reality was
computed against, so gating would have suppressed a CORRECT clause. The brief said to gate it; the lane
checked the code and declined, which was right.

**The reaches transport.** `diurnalTimedLap` built its `askReaches`/`bidReaches` entries with a fixed
four-key shape that dropped `reality`, which is why the `also ASK`/`also BID` secondary clause was bare.
Earlier drafts filed that render site as the problem; it was the symptom. All four entries now carry it.

**A defect the guard itself shipped.** `emit.mjs`'s PRIMARY bid clause was ungated, so on a repriced row it
printed `BID 1.9k (live, …) ⚠ spike-top ~2.9k` — a "typical" 53% ABOVE the bid it qualified. One number
wearing another's conditions: precisely the defect this guard exists to prevent, shipped by the guard, two
lines from the site under repair. Found only because a lane treated the bid-side rule as a general
invariant rather than as an instruction about one line.

**The write side — `suggestions.jsonl` only.** `timedLapShadow` genuinely dropped the reality objects, so
the retro log recorded the recommended level stripped of its condition while copying every sibling
qualifier. It now carries `peakReality`/`dipReality` **and `bidBasis`**, without which `dipReality` is
uninterpretable: `bid` is repriced on a `'live'` row, so a join without that split silently mixes two
populations. The rule: **the render gates, the record preserves** — a console clause sits textually
against a number so it must be gated; a structured record names its field for the window and carries the
discriminator, so a consumer keeps both facts instead of collapsing them.

_A draft of this entry, and a code comment, also claimed `verify.json` was stripped and that "nobody can
ever measure whether this guard is worth anything." **Review refuted it by running the writer:**
`result.profile.peak.reality` was already serialised, one field above `diurnalRange`, at HEAD. The extra
keys the draft added to `diurnalRange` were a literal duplicate of the same object in the same payload —
the two-homes bug class this repo names repeatedly — and have been removed. The overreach is instructive:
the chunk's whole thesis is "a level must travel with its condition," which made "the record was stripped"
feel true everywhere without being checked anywhere._

**The relay layer.** `grep realityClause .claude/skills/` returned zero while five skills instruct relaying
a diurnal level — so a correctly-marked console level still reached Ben unmarked. Five SKILL.md files now
carry the rule; `/schedule`'s legend documents the `*`/`?*` marks its renderer already emitted. _(Those
five blocks first asserted the clause "always ends in `typical ~X`". It does not: the compact `short`
style the console bits use prints `⚠ spike-top ~1,828`, and only `exit`/`full` spell the word out — so an
agent grepping relayed output for "typical" would conclude the flag never fired. Corrected. A draft also
added `fetch-depth: 0` to CI; it was reverted, because nothing in the repo consumes it and a full-history
clone on every job is a real cost for a speculative capability. Land it with its guard, not before.)_

**`APP_VERSION` 0.74.4 → 0.74.5 — conservative, and the honest reasoning is narrower than the first draft
claimed.** That draft said "an app-imported deployed module gained a returned field" and dismissed the
counter-test as the invented one repudiated at 0.74.4. Two different tests were being conflated. The
repudiated test was *"did the app's RENDER change"*; the live precedent is the `liveAgeTag` entry, which
declined a bump on the ground that *the browser does not consume the changed symbol at all* — and that
applies here: only `diurnalTimedLap` changed, and no `js/**` module imports it (`js/trends.js` takes
`hourProfile`/`deriveDiurnalRange`/`windowStats`/`windowReliability`/`fitWindowMismatchNote`). So the
precedent points at NO bump. It is bumped anyway because the bytes of a deployed module changed and there
is no build step, which is the conservative reading of rule 5 — but the precedent deserved answering
rather than waving through.

**Verification.** Beyond 112 suites and 8 guards: the watch-loop lines were forced to execute via a
temporary null-`exitPrice` thesis on a held lot, rendering `exit 15,447` — bare, and confirmed CORRECT
rather than a dead clause by checking that level is `spikeTop:false` **and `staleOptimistic:false`**
(either flag alone triggers the clause, so the first check was necessary but not sufficient — review
caught the gap in the reasoning, not in the conclusion).

_A differential-render figure quoted here in draft — "641 diffs = 192 repriced-primary + 427 secondary-ask
+ 22 secondary-bid, so nothing outside the three intended categories moved" — is **withdrawn**. Both
secondary clauses are gated on `reliable === true`, which passes for ~0.8–0.9% of items, so 427/6,976
(6.1%) is 6.5× the entire eligible population and cannot describe the shipped renderer. An independent
sweep measured 2 secondary-ask and 0 secondary-bid clauses over 3,671 laps. The primary-bid figure
replicates and stands. The harness was never committed, so the number was unauditable — which is the
actual lesson: a verification number that cannot be re-run is not verification, and it was repeated into
this entry on trust._

**Accepted, not fixed:** the reprice test is inclusive (`bid >= liveLo`), so a row where live sits exactly
ON the dip level loses a clause that would have been correct (~1.4% of laps). The precise predicate is
`dr.bid !== profile.dip.level`, unused because this gate, R1's `→ BID` and R2's `!r.repriced` must mean one
thing — tighten all three or none. It fails safe, and a test says so.

**Not reachable by this method, and logged as such:** `reach-fold.mjs` AVERAGES the diurnal level into
`Est. buy`/`Est. sell`, the console default columns. There is no number left to qualify. The `bandTop`
clamp bounds the distortion, but no render-site sweep reaches it — that is the honest argument for a
`QualifiedPrice` value type later, not something to paper over with a clause it cannot carry.

### 0.74.4 — a price never travels without its conditions (PLAN-DIURNAL-RECENCY-GUARD Chunk 2b, 2026-08-12)

**PLAN-DIURNAL-RECENCY-GUARD Chunk 2b.** Chunk 2 (2026-07-24) shipped `realityClause` and named three
surfaces to render it on. That enumeration was incomplete, and the gap was invisible to every test
because the defect is a MISSED CALL SITE, not wrong logic: on the screen surface Chunk 2 tagged the
*recommendation* (`formatTimedLap`'s ASK/BID bits), while on `read-window-range --profile` it tagged
the *window header*. Two lines a reader actually quotes from were left bare —
`read-window-range.mjs`'s own `→ BID … · ASK …` line, and `/schedule`'s **Level** column, the one
`d37e818` defines as "a price you place an offer at" and which Chunk 2 never listed at all.

**The live cost.** On 2026-08-12 a Green dragon leather exit of **1,904** was quoted off those bare
lines while the profile block two screens up already read `1,904 ⚠ spike-top (reached 3/14d · p86 ·
typical ~1,828)`. The ask never printed, the lot went underwater, and the exit was repriced to 1,869.
The same session produced two sibling misses on the same mechanism — a `cushion ⚠ FADING` relayed as
"buy at live" on Halibut, and an ask-reach claim quoted past a contradicting adjacent line.

**Shipped.** `→ BID/ASK` and `/schedule`'s Level now carry the clause; the `BID side —`/`ASK side —`
menus tag the recent-N level. The other three menu levels are deliberately NOT tagged: `~50% of days`
/ `~75%` / `every day` *are* quantiles of the distribution they would be scored against (`quantHigh`
header, `js/windowread.mjs:31-32`), so a reach/placement annotation would restate the label — the
first draft of this change would have printed six tautologies plus one level-INDEPENDENT `pace` value
repeated verbatim on every line.

**Two gates that must not be "simplified".** The BID clause is gated on `bidBasis !== 'live'`, because
`deriveDiurnalRange` reprices the bid to the live instasell when the dip is not below live
(`js/windowread.mjs `deriveDiurnalRange`'s `bid >= liveLo` reprice branch`) while the ask passes through verbatim (`deriveDiurnalRange`'s `const ask = profile.peak.level` passthrough) — tagging a repriced
bid with `profile.dip.reality` would label one price with another's conditions, i.e. commit the exact
defect the guard prevents. `/schedule`'s `*` mark skips repriced dips for the same reason.

**A live bug found on the way.** The `⚠⚠ cushion + pace` composite runs on both legs but its text was
hardcoded to the ask reading, and `reachMargin`'s cushion is side-flipped (`:756`) — so it was
shipping a *price-to-sell-EARLY* instruction under a `--bid`. Now side-aware. **Wording only: the AND
threshold is unchanged.** Widening it to fire on either signal alone measured 56% (cushion-only) /
44% (fading-only) / **60% union** across 25 scored legs against 16% today — wallpaper by the standard
`b499608` set — so it was rejected. Honesty: 25 legs from one session is enough to reject a 60%
trigger, not to calibrate one.

**A second blocker, found by review after the first cut.** `hourProfile` attached `reality` only to
the PRIMARY peak/dip, so every `·2` secondary row was structurally unflaggable. That was invisible
until a consumer started marking flagged levels — `/schedule` then printed `SELL peak·2 1,916` bare
beside `SELL peak 1,904 *`, under a legend teaching that flagged levels are named, while 1,916 is
ALSO a spike-top (3/14 · p79 · typical ~1,879). **A partial mark is worse than no mark: it converts
"unknown" into "checked and fine."** `read-schedule.mjs:128-131` had already warned about this exact
split for the Ghrazi guard. Secondary windows now carry their own `reality`.

**Guard.** `pipeline/test/reality-render-coverage.test.mjs` — a source-level call-site scan (the
`check-daemon-safety.mjs` philosophy) plus behavioural pins built from the REAL 14 daily highs of the
miss (they reproduce the shipped `reached 3/14 · p86 · typical ~1,828` exactly; an earlier cut used a
synthetic ramp that flagged for a similar reason rather than the real one). Non-vacuity, stated
precisely: **every §A assertion targeting a new call site** fails against `git show HEAD:`
copies of the pre-fix files. Three further §A assertions are invariants that hold before and after by
design, and §B exercises `computeReality`, which this diff does not modify. The guard is a fixed set
of regexes over four named files — it cannot enumerate surfaces and does not prove full coverage.

**Still bare, logged not dropped.** `emit.mjs:112`'s `sell: list @ X · break-even Y` — the
most-repeated price line in the tool, mandated on every item by `state-sell-price-in-loop`. It is a
held-lot exit rather than a diurnal level, so `reality` does not apply **on the default path**; under
the opt-in `--pressure-exit` it resolves through `estimatePair`'s `diurnal:{bid,ask}` and does trace
back to `profile.peak.level`. It needs `askExitRead` data and is a separate chunk. Likewise
`watch-positions.mjs`'s `HOLD — per thesis: exit X` / `LIST-TO-CLEAR … @`, `quote-items.mjs:826`'s
pressure-exit pair, and `emit.mjs:203-204`'s `also ASK`/`also BID` secondary clause.

**And the deployed app.** `js/trends.js:317-325` plots `deriveDiurnalRange`'s bid/ask as reference
lines with no reality clause, so the Trends tab still shows an unqualified 1,904. Its readout comment
claimed parity with the console's Diurnal block; that claim was true before this change and false
after, so it has been corrected in place (rule 8) rather than left standing.

**`APP_VERSION` bumped 0.74.3 → 0.74.4.** `js/windowread.mjs` is an APP-IMPORTED deployed module
(`js/trends.js` imports `hourProfile`/`deriveDiurnalRange`), `hourProfile` now returns an additional
field and runs two extra `computeReality` calls per call, and `js/trends.js` itself is edited — with
no build step those bytes ship. This is the same test 0.74.3 applied one entry below, to the same
file, on the same day: *"are deployed modules … pure passthrough — no existing number changes."*

_Two drafts of this paragraph said "no bump". The first was correct — Chunk 2b was `pipeline/`-only.
The second was written after review forced the secondary-window fix into `js/`, and it kept the old
conclusion by asserting a new rule ("the bump keys on whether the app's RENDER changed"), which
CLAUDE.md rule 5 does not say. Redefining a rule to preserve a conclusion is the exact failure class
this entry is about; recording it here rather than quietly correcting it._


### 0.74.3 — the `◆ asym fill` line stops attaching a reach count to a price it never measured (2026-08-12)

`APP_VERSION` bumped: `js/windowread.mjs` (`asymPair` now returns `nAsk`/`nBid`) and
`js/estimators/reach.mjs` (`asymEstimate` now returns `pAskAt`/`pBidAt`) are deployed modules. Both
additions are pure passthrough — no existing number changes.

**The display was wrong; the estimator was left alone on purpose.** The note printed
`ask 871 (prints ~12/14d)` where the 12/14 had been measured at 846: `asymEstimate`'s ordering guards set
`ask = max(quickSell, highReachAsk)`, so when the guard binds the quoted price moves off the quantile level
`pAsk` was counted at. The sentence asserted a reach for 871 that nothing had measured.

**Whether `pAsk` is a floor or an overstatement at the guarded price is left UNRESOLVED, and the header now
says so.** The pre-existing rationale was that a bound guard means a transact-now exit, so `pAsk` understates.
That is not established: `quotecore.js`'s own header records five real 1-unit round trips in which the
model's quick legs came out reversed against the true fill order (3–5× worse than quoted), so `latest.high`
is a passive ask rather than a click price. And on a bound row the adjacent `⊙ reach/placement` note already
prints reach at the guarded price on the same 1h daily-high basis, coming in *below* `pAsk` (Dragon boots:
`pAsk` 12/14 at 218.5k, reach 11/14 at the quoted 220.2k). Recomputing `pAsk` at the guarded price was
considered and rejected — it would swap a documented ambiguity for a number whose own basis is contested,
and F1 owns that calibration.

**What shipped.** `formatAsymFill` (`pipeline/lib/render/emit.mjs`) is now the ONE home for the clause pair
`quote-items.mjs` and `screen-flip-niches.mjs` both emit (the wording had been written twice). When a guard
binds it names the quoted price and the measured level separately and makes **no execution claim** —
`ask 220,200 (= live instabuy, above the 218,500 level that printed 12/14d)`. Three things the first draft
got wrong and review caught: it said "clears now" (an execution verb the n=4 evidence contradicts, with no
staleness input to gate it); it rendered with `fmt`, whose 0.1k buckets collapsed a sub-bucket guard gap
into `ask 5.2k … 5.2k printed 12/14d` — now `fmtP`, the same resolution fix as `d37e818`; and it tallied
`pAsk × nDays` when `pAsk`'s denominator is `his.length`, which drops days with no print, so 10/12 rendered
as "12/14d" — hence `nAsk`/`nBid`. Counts are past tense and exact (Ben's call).

**`asymShadow` now logs `pAskAt`/`pBidAt`.** This is independent of the floor question: the F1 log stored
`(ask, pAsk)` drawn from two different levels with no way to recover which rows were guarded, so the two
cases could never be scored apart. Measured live, 2 of 7 asym lines bind the ask guard — not a rare corner.

Pinned by seven checks in `emit.test.mjs`, including asserts that the guarded price is never printed
against the count, that no execution verb returns, and that a sub-bucket gap renders as two distinct prices.

**Anchor for the class (rule 11).** The original report claimed a 3× overstatement (871 reaching 4/14 vs a
claimed 12/14). That number came from counting a *live tick* against *1h-averaged* daily highs — two price
bases — and at 5m grain the gap narrows but does not close (Ruby 4/14 → 7/14 at 871, vs 12/14 at 846), so
grain explains part of it and the price level explains the rest. Both the original claim and the first
rebuttal to it were argued from the wrong comparison; the honest number was sitting in the adjacent note the
whole time. Check whether the number you are citing shares a basis with the number you are attacking, and
look for an existing surface that already answers the question before constructing one.

### pipeline — the F1 retro stops bucketing history by today's liquidity (2026-08-11)

No `APP_VERSION` bump: `pipeline/`-only, the deployed app is untouched.

**Closes the bug recorded-but-not-fixed in the 0.74.0 entry below** ("every F1 cell segments campaigns by
an item's liquidity today rather than when the suggestion was made"). `join-outcomes.mjs` recomputed each
campaign's liquidity class from a live `/24h` map at report time, so a fill from days ago was filed under
the item's liquidity *now*. An item that was thin when the bid was placed and is liquid today landed in the
`liquid` column — and its slow fill was then read as evidence that liquid items fill slowly.

`liqClass` is now resolved by `liquidityAtPlacement` (`suggestlog.mjs`, next to the `liqClassOf` vocabulary
it defends), preferring: the logged `volDay` scalar → the logged `class` → a present-day recompute. The
basis rides each campaign as `liqBasis`, with `liqClassCurrent`/`volDayAtPlacement` alongside, so the
choice is auditable and F1 can segment on it or exclude the fallback. `outcomes.json` goes to schema v3.
`f1-calibrate.mjs`'s `ttfByVolume` — the study that would anchor `TTF_REF_VOL` — prefers the placement
volume the same way and reports a per-bucket `volAtPlacement` count.

**The trap, which is why this wasn't the one-token fix it looked like.** `class` in `suggestions.jsonl` is
not one vocabulary: `watch-positions.mjs` deliberately logs its richer `classify()` taxonomy
(`STABLE_LIQUID`, `FALLING`, `THIN_BIG_TICKET_VOLATILE`, …) into the same field, because for that script
that genuinely is "the label as computed then". Joining on `class` naively would have emitted classes no
table has a column for — **102 of 459 joinable filled campaigns, 22% of the sample, silently dropped from
the report with no error**. The vocabulary gate (`LIQ_CLASSES`) is the load-bearing part; the pin asserts
each foreign label falls back rather than being trusted, and both mutants (drop the gate; ignore the logged
scalar) were confirmed to turn the suite red.

**Measured effect** (913 campaigns, 775 filled, same cached fetch before and after): 67 campaigns changed
column — 43 `liquid`→`mid`, 22 `mid`→`thin`, 2 `liquid`→`thin`. The `thin` column went from **2 filled
campaigns to 26**, i.e. it had been all but invisible. In `f1-calibrate`, thin's fill rate at the 0.20 buy
bucket went from `0% (n=1)` to `41% (n=27)` — the standing "thin under-fills, propose shallower"
recommendation had been resting on a **single campaign**, and survives on real (if still directional)
evidence. A new thin sell cell appears at ~151m median time-to-first-fill against ~25m for liquid.

**Be honest about what this does NOT do.** Cells clearing the F1 floor went **7 → 6** — correcting the
buckets *shrinks* the apparent evidence base, because previously-pooled incomparable rows were inflating
it. That is the right direction, not a regression. Coverage of the exact basis is currently **zero**: only
153 of 17,041 ledger rows carry a `volDay` (all written today), and none fall inside a joinable placement
window yet, so every row today resolves via the coarse logged class or the present-day fallback — 357
logged-class, 418 fallback. The fallback share shrinks on its own as the log fills; archived rows can never
be repaired. And `f1-calibrate`'s verdict that `TTF_REF_VOL` is "not reliably fittable — the sqrt scaling
is too steep regardless of the anchor" is **unchanged by this work**; it was already true beforehand
(verified by re-running the study against the pre-change artifact), and it bears on the still-open plan to
re-anchor that constant.

### 0.74.2 — a measured zero stops reading as "no information" (2026-08-11)

**`APP_VERSION` 0.74.1 → 0.74.2.**

0.74.0 stopped a zero-volume item from *grading* S+. It did not stop one from *ranking* #1, and the
Finder's default sort is the rank (`js/ui.js` `defaultKey:'score'` → `desir.rank`), so the fix was
half-delivered. Three escapes, all the same bug — **a measured zero was falling through the guards
written for missing data**:

1. **`ttfIntraday` (`js/estimators/families.mjs`).** `if (volDay != null && volDay > 0)` sent zero down
   the `factor = 1` path, i.e. the unscaled 12h prior — the latency of an item trading at
   `TTF_REF_VOL` (1,000/day). An item trading **3 units** hit `TTF_VEL_MAX` and got 48h. So a
   **no-trade item was modelled as flipping 4× faster than a barely-traded one**. That inversion, not
   the magnitude, is the bug.
2. **`churnLapUnits` (same file).** `volDay > 0 ? volDay : Infinity` gave a zero-volume item unbounded
   feasible depth, so its lap size became its **entire buy limit**. `estimateRank` multiplies
   `lapUnits` straight into the rank — a rank multiplier, not a rounding error.
3. **`desirabilityOf` (`js/market.js`) read absence as null.** An item missing from the `/24h` map was
   treated as unknown liquidity and given the same wide prior. It is not unknown — it did not trade.

**The third one was found by measuring, not by reading.** The refuting test: if absence meant
"untracked", absent items' last-trade times would resemble present items'. They don't — of 178 items
absent from a full 4,152-item map, **0.0% traded during the day that map covers** (median last trade
66h old, p25 37h) against a present-item median of 0h. Absence is a measurement of zero.

The distinction that had to survive is *measured-zero vs unknown*, and it now has exactly one home:
`vol24Of(id)` in `js/market.js`. A missing **map** (fetch failed / `VOL24_MIN_ITEMS` rejected / past
`VOL24_STALE_MAX`) still returns null and still keeps the wide prior — fabricating a worst case there
would punish the whole board on a degrade, which is the mirror of the bug being fixed. A missing
**entry in a present map** returns 0. `liqFactor` already floors both at 0.5, so no grade moves on
that account; what moves is the rank.

**Measured on one live snapshot, before vs after (2,770-item browse pool, same cached fetch):**

| | before | after |
| --- | --- | --- |
| no-trade items in the top 20 | 10 | 6 |
| no-trade items in the top 50 | 29 | 10 |
| no-trade items in the top 100 | 47 | 24 |
| real traded items in the top 20 | 10 | 14 |
| `maxRank` (the rating-bar denominator) | 69,333,271 | 41,632,649 |

**Be honest about what this does NOT fix:** six untraded items remain in the top 20. Rank is
`net × pFill ÷ TTF`, and a 100M+ item with a wide nominal spread outranks a real flip even after a 4×
TTF penalty. This change removes the inversion and demotes the class; it does not clear it. The
`net`-dominance of the rank is a separate, unmeasured lever — see the deferred `TTF_REF_VOL`
re-anchoring, which needs `GRADE_CUTOFFS` moved with it.

**`js/trends.js` was still rendering the extrapolation 0.74.0 rejected.** The item header printed
`~fmt(it.volume*24)+'/day'` off the `/1h` figure while real daily volume sat unused in `STATE.VOL24`.
It now shows the measured daily **limiting side** via `vol24Of`. Two bugs died with the `×24`: the
extrapolation itself (hourly-min×24 is a median 0.10 of true daily with 44% zeros over 1.25M
item-hours), and the fact that `it.volume` is the **sum** of both sides — so a one-sided book rendered
as liquid. Verified in a real browser against a stubbed market: a one-sided book that would have
printed `~24k/day` now prints `0/day limiting side`, and an item absent from the map prints `0/day`
rather than a guess. An unusable map drops the clause instead of inventing one.

**Pinned, and the pin was proven able to fail.** `pipeline/test/estimators.test.mjs` asserts the
*direction* (zero is not faster than 3 units) rather than a magic constant, plus that null keeps the
prior and that a zero-volume lap is 1 unit rather than the whole limit. Both halves were
mutation-tested: reverting either escape turns the suite red with the real numbers in the assertion
message (`zero 43200s vs barely 172800s`). 110 suites, all 8 CI guards, and the browser smoke pass.

### 0.74.1 — the Watch tab stops painting CUT on fresh fills; a dropped-argument guard (2026-08-10)

**`APP_VERSION` 0.74.0 → 0.74.1.**

`momVerdict`'s 6th argument `lotCtx` carries Gate D's two V3 softenings: a lot bought under
`FRESH_HOURS` ago reads `WATCH — fresh entry`, and an own ask filling above the clear price reads
`HOLD — ask filling`. Both are **fail-open** — `lotCtx && lotCtx.askFilling` is just false when the
caller passes no lotCtx — so a blind call returns `CUT-CANDIDATE` with no error and nothing to see.

**Two production callers were blind.** `js/watch.js` (the app's Watch tab) and
`pipeline/commands/trigger-alerts.mjs` (push alerts) both called it with 4 args. In each, the lot's
`buyTs` was already computed and sitting unread — `heldGroups()` derives it, `readOpenPositions()`
derives it. So the app painted a red CUT badge on a minutes-old fill, and the alerts path could push
a spurious CUT on one.

Verified by running it, not by reading it. Same quote row and real 5m series, 4-arg vs 6-arg:
`CUT-CANDIDATE` → `WATCH — fresh entry`. Then end-to-end in headless chromium against the real
render path: a 10-minute-old underwater lot renders `WATCH — fresh entry`, an ask filling above the
clear renders `HOLD — ask filling`, and a **40-hour-old lot still renders `CUT-CANDIDATE`** — the fix
threads context, it does not soften the gate.

`askIsFilling` moved from `pipeline/lib/market/item-context.mjs` into `js/quotecore.js` (exported)
so the app and the pipeline share one definition instead of forking it — the encoding-boundary rule.
`trigger-alerts.mjs` gets `buyTs` only; `askFilling` stays false there because that loop reads
`positions.json` and never the live offer book, which is unchanged behavior, not a regression.

`js/trends.js` was already passing `{buyTs}` and documents its own `askFilling` omission — left as is.

**New CI guard `pipeline/ci/check-verdict-guards.mjs`** fails the build on any production
`momVerdict(` call with fewer than 6 args, or a 6th arg literally `undefined`/`null`. **Its own v1 was
fail-open in a third way**: the comment/string scrubber had no regex-literal case, so
`js/watch.js`'s `.replace(/"/g, '&quot;')` opened a phantom string that blanked the rest of the file —
the guard saw zero call sites there and reported ✓ over the exact bug it was written for. Fixed, and
backstopped by `lostSites()` so the next scrubber bug fails loudly instead of passing green.

**Also corrected: the bond docblock in `js/money-math.js` was false three ways** — it claimed
`state.js` re-exports `BOND_ID` (it imports only `now`), that the app "excludes the bond from its
catalog entirely" (contradicted by `js/market.js:14`, "Bonds ARE kept in the catalog now"), and that
"no surface has to special-case it" (every surface opts in via `row.bond`). The last one is the
dangerous claim: `js/ui.js`'s `realised()` does **not** opt in, so a closed bond row would render
over-taxed. That gap is **latent, not live** — the bond is in `ignored-items.json` and
`quarantineEvents` drops it before reconstruction, so its 42 filled events in `fills.json` produce
**zero** `positions.json` rows (verified). Recorded next to the twin gap already noted in
`reconstruct.mjs` rather than fixed: both need a guide price at the P/L surface and would move
historical realised P/L, and there is no bond data to verify a fix against.

### 0.74.0 — the Finder grades off DAILY two-sided volume, and the S+ tier stops being a bug (2026-08-10)

Three defects in one expression, fixed together because fixing any one alone leaves the others and
because measuring them apart gives wrong answers. **`APP_VERSION` 0.73.0 → 0.74.0.**

**The one that matters: every S+ grade the app produced was a zero-volume item.** `thin = volDay > 0 &&
volDay < 50` — that `> 0` is an escape hatch, so an item that traded *nothing* was not "thin" and
`THIN_GRADE_CAP` switched **off**. Measured **100% of S+ rows**, on 26 of 26 hourly samples and on an
independent re-derivation (89/89 at one read); their median true daily two-sided volume is **1–2 units**.
The COUNT drifts 66–95 with the hour — treat it as a ratio, not a point. **Scope, which the first draft
of this entry got wrong:** every one of those rows FAILS the browse liquidity gate, so they surface only
via explicit search, never on the default Finder board.

**The unit.** `STATE.VOL` is `/1h`, so `volDay` was ONE HOUR against daily-anchored consumers
(`TTF_REF_VOL`, `liqFactor`). ×24 is **not** an acceptable substitute: over 1.25M item-hours, hourly-MIN
×24 lands at **median 0.10** of a true daily figure with 44% zeros — and diurnal shape alone accounts for
only 0.68 of that, so most of the damage is taking `min()` of a sparse hour. The fix uses `/24h?id=2`:
the `?id=` is ignored and it returns the whole market **one UTC day fresher than bulk** for a single
381 KB request. New `STATE.VOL24` + `VOL24_TTL` (3600s — the aggregate only rolls at 00:00Z) +
`snap_vol24` routed to IndexedDB via `isBulk`.

⚠ **Two justifications in the first draft of this entry were withdrawn under review.** "median 0.97 of
truth, 69% within 2×" is **circular** — `/24h` is bit-exact the `/1h` sum over the day it labels
(4,152/4,152 items), so any ratio against a `/1h`-composed truth measures WINDOW OFFSET, not endpoint
error; the endpoint has none by construction. The honest argument is narrower and still sufficient:
`/24h` **is** a true daily two-sided figure for a day 0–24h back, and ×24 is a bad estimator of any day.
And "swings 0.31→1.17 by hour of day" does not reproduce — the true range is **0.000→0.309**.

**One-sided books.** `Math.min(hpv,lpv) || it.volume` fell through to `it.volume` (= `hpv+lpv`) when the
limiting side was 0 — substituting the MAX for the MIN. (The first draft illustrated this with Arrow
shaft at 4,566,512/0; that item is 1 gp, below `MIN_PRICE`, so the Finder never scores it — a real
pathology, the wrong example.) The console basis it claimed to mirror excludes one-sided items as its
first non-negotiable gate. **The identical bug was found unfixed on the CONSOLE watchlist** and is fixed
in the same commit (`screen-flip-niches.mjs`) — there `d ? (limitVol > 0 && …) : false` let a one-sided
book, a zero-volume item, AND an item absent from the volume map all escape the cap.

**A hole found while verifying, not before.** The first cut used `volDay != null` for `thin`. If the
`/24h` fetch fails, *every* volDay is null and a `!= null` test leaves the **whole board uncapped** —
re-opening the same hole on the degrade path. It now reads `volDay == null || volDay < THIN_VOL_DAY`:
unknown liquidity must not headline. Failing closed costs a letter; failing open costs the fix.

**`THIN_VOL_DAY` stays 50 — deliberately NOT the console's 3,500.** On a daily basis 3,500 would cap 64%
of the pool and 74 of the visible top 80, re-creating the flat wall of `A-` this fix removes. The
console's 3,500 is an *admission* floor paired with a gp-flow escape hatch; the Finder has no admission
gate. Fixing the unit is what makes 50 correct for the first time — it was always written as a daily number.

**Blast radius — and every figure here is hour-dependent, so it carries its population and its range.**
The visible board barely reorders: **75–76 of 80** and **19 of 20** retained. What changes is the Grade
column, because the hourly figure was reading as sub-50 "thin" and clamping a large share of the board
to `A-`. The measured improvement is in DISCRIMINATION: across 26 hourly samples the visible top-80 went
from a median of **5 distinct letters with a 42-row single-letter clump** to **7 letters with a 22-row
clump** — before the fix, more than half the board typically carried one letter.

It is **not** grade inflation. On the scored pool (1,541 rows, invariant), grades strictly above `A-` go
**241 → 125** and the `S+` share falls **5.2% → 0.5%**. The "270 rows grade upward" figure from the first
draft is a browse-pool artifact of releasing an artificial cap. ⚠ Also withdrawn: "204 of 394 capped"
mislabelled the quantity and cited a pool size (394) above the observed maximum (263–388, median 346);
and "S+ goes 78 → 45" is wrong — three independent re-derivations give 8, 27 and 45, so the post-fix
count is unstable and a point estimate should never have been published. What IS stable is the direction
and the ratio.

**Calibration is untouched and is not claimed.** `GRADE_CUTOFFS` remain un-tuned placeholders, so `S+`
still means only "rank ≥ 150,000". This change restores a correct INPUT; it does not calibrate the scale.

**Pinned, and the first version of the pin was worthless.** `smoke-test.mjs` stubs `/1h` and `/24h` with
different volumes and carries a PAIR of fixtures — one zero on a daily side (must be capped) and one
healthy (must NOT be). The pair is required: a missing map caps *everything* by design, so the capped
case alone cannot distinguish "correctly capped" from "no data". ⚠ The original single-fixture pin was
inert — `VOL24_MIN_ITEMS` rejected the 3-item fixture map, so `STATE.VOL24` was null for the whole run
and the assertion exercised the unknown-volume branch while claiming to test the zero-volume one. Under
it, `THIN_VOL_DAY → 0`, reading the wrong map, and deleting `loadVol24()` entirely all passed green.
Now mutation-proven against seven mutations, all caught: revert to `/1h`, revert `thin` to `volDay > 0`,
reintroduce `|| it.volume`, `THIN_VOL_DAY → 0`, wrong map, no `loadVol24()`, guard rejects the real map.

### Four subagent investigations: three of the four "obvious fixes" should not ship (2026-08-11)

Investigated the open items from the vol24 wave with four parallel read-only agents. The useful result
is negative: the architecture, not the constants, decides which levers can move a grade. `rateItem`
combines four risk factors as a **geometric mean**, so any factor lands as `f^0.25` against
`GRADE_CUTOFFS` that sit 2× apart — a factor at its floor cuts the score **15.9%**, a quarter of one
letter. That single fact disposes of two of the four proposals.

**Shipped here (no `APP_VERSION` bump — `js/` changes are comments only):**

**1. `LIQUID_FLOOR_PER_DAY` 100 → 3,500.** Missed by PLAN-VOL24 §2's sweep, so it sat on the
pre-correction scale and its `thin` branch was dead: 99.68% of watch rows read liquid, meaning a
genuinely thin big-ticket lot got `STABLE_LIQUID`'s 15m glance instead of `THIN_BIG_TICKET_VOLATILE`'s
3m manage cadence. Item-weighted p25 of watched items is 431/d. The value is **insensitive** — the
watched population is bimodal with an empty gap (p25 431 → p50 73,877), so anything in [1k, 40k]
partitions it identically; 3,500 single-sources with `FLOOR`. Risk is one-way: it only polls faster, so
it cannot cause a missed action. Verified by executing the real `classify()` against straddling values —
the boundary flips at exactly 3,500, and 431/d and 800/d move from glance to manage. n=26 items, a
distribution match, not calibrated. `MONITORING.md`'s self-contradicting bullet (which called the
figure "retired" and then defended it as a separate floor) is resolved: different purpose justifies a
different value, not a different scale.

**2. Forward-only `volDay` logging.** `class` has been logged since the start; the volume behind it
never was — **0 of 99,587 rows**. So no historical `class` is reconstructible, and when quote and
screen began deriving it from different sources on 2026-07-13 nothing in the record could show it.
Now logged as a lean field (YS2 absent-field pattern — old rows byte-identical) and wired through all
six emit sites, with `classAndSource` returning the scalar it used. Verified end-to-end: 153/153 item
rows on a live `--mode all` run carry it. This is also the point-in-time volume `join-outcomes.mjs`
should join on — it currently recomputes from a live map and stores the result as `liqClass`, which is
what F1's calibration cell key buckets on, so **every F1 cell segments campaigns by an item's liquidity
today rather than when the suggestion was made**. That bug is recorded, not yet fixed.

**Investigated and deliberately NOT changed:**

**`regimeFactor`'s missing falling branch.** A confirmed faller scores full marks (1.000) against 0.850
unconfirmed and 0.753 rising — a real inversion, and the fix is still wrong. `row.falling` never reaches
the rank at all: `ctx.regime`'s only consumer is `pFillRising`, which tests `'rising'`, and no shipped
spec declares `estimator:'rising'`. The lever is also too weak to matter — the S+ faller that motivated
it needs `f < 0.16` to demote. Every population reaching the factor with `falling` is already handled
upstream, so a global penalty stacks on all of them (the O6 "one home" mistake by another route). And
`flip-niches.mjs`'s 71-day forward study measured knife **+4.08%** / rising **−7.28%**, so a mirrored
penalty prices the wrong sign. Two figures in the original report were also wrong: the "8 S+ fallers"
are one item (Old school bond) in the console-only amplitude lane, and the 8 `band` rows are one item
Ben holds (Bastion potion(4)) — the documented held-item exception firing by design.

**`liqFactor` F0/F1.** Derived replacements are F0 3,500 and F1 ~150,000 (F1 is judgment: the fit
extrapolates 2.5× past its top anchor, where leave-one-out error is 84%). Unchanged because the
geometric-mean bound means no choice of F0/F1 can move a grade letter — measured **0 of 73** board rows.

**`TTF_REF_VOL` 1,000 → 40,000 — held.** This one *does* have authority, because it rescales the rank
basis rather than multiplying a damped risk term (median board multiplier 0.274 ≈ 2 letters), so it
needs `GRADE_CUTOFFS` re-anchored in the same change. More importantly, re-anchoring it together with
`liqFactor` compounds **V-shaped**, with a verified trough (continuous scan, not a sampled grid) at
`TTF_REF/TTF_VEL_MAX²`: the joint multiplier is **0.168 at 3.5k–16k/d** and **exactly 1.000 above
640k/d**. It punishes mid-liquidity hardest and deep items not at all — and mid-liquidity is precisely
the lane PLAN-VOL24 step 2 was built to surface. Actionable rows would go 11 → 4, all seven lost being
mid-tier commodities. Applying the obvious fix would partially undo the thing it completes.

**Two more of my published numbers were wrong.** "`ttfIntraday` sits on its floor for 56.7%" reproduces
on no population (16.5% all two-sided / 65.0% FLOOR-admitted / 48.6% ≥1,000) — a bare percentage with no
population attached, the same defect as the earlier offset-scan and rank-peak figures. And the
`js/market.js` unit-bug comment cited `ui.js` rendering "≈ N/day" as evidence; that string is the
**rank**, not volume. The bug stands on two legs, not three.

### Review round 3: the premise the whole vol24 wave reasoned from was measured inside the one UTC hour where it is true (2026-08-11)

Third adversarial pass. Round 1 broke four claims, round 2 broke six more. Round 3 broke the
**premise** — which means parts of both previous rounds were reasoning correctly from a false
starting point. Every correction below was re-derived on my own scripts before being written.
No `APP_VERSION` bump: all `js/` changes are comment text.

**1. `/24h?id=` is NOT the true trailing-24h. Neither endpoint is.** The 2026-08-10 wave concluded
"bulk is broken, per-item is CORRECT, so `vol24FromInputs` is a no-op." Both halves are false. BOTH
endpoints serve a complete, bit-exact **UTC-DAY aggregate**; they differ only in which day. Per-item's
`timestamp` is a day boundary exactly **24h ahead of bulk's** — so its day closed 0–24h before the read
(1.5h when measured) against bulk's 24–48h. Measured by summing each item's own `/1h` series two ways,
n=30: **30/30** exact against the UTC day its timestamp labels, **4/30** against the true trailing 24h.

**How the wrong conclusion survived two review rounds, which is the part worth keeping.**
`lastCompleteHour()` makes the composed trailing window coincide with the per-item served day *only
during 00:00–01:00 UTC*. Commit `d8f63e2` is stamped 01:03 UTC. That is 17:00–18:00 PDT — the hour
these sessions habitually run in, so it will recur. Re-running the identical script one hour later
returns **4/24** where it had returned 19/24. A measurement that is only true for one hour a day, taken
in that hour, twice, by two different people.

**Consequences, all corrected at their own sites:** `vol24FromInputs` does real work ~23 hours a day,
not "insurance"; `read-book.mjs`'s "no number here is currently wrong" is void, and its reorder fixes a
real figure rather than an ordering smell; the "no live number moves" cost note added in `d8f63e2`
itself is void (falling back measured up to −10.2%); "every disagreement is the COMPOSED side falling
short" is false — the composed value **exceeds** the endpoint about as often, by up to +56%, because
they measure different windows. Also: the **`?id=` parameter is ignored** — `/24h?id=2` and
`/24h?id=13190` both return the same 4,152-item map, so `fetch24hOne` downloads the whole market for
one row.

**2. The rank curve's two landmarks were sampled points described as landmarks — wrong for the third
time.** The ratios themselves are robust (verified invariant across spread 1%→60%, price 5 gp→30m, and
`limit ∈ {1, 5000, null}`, because `net` cancels in the ratio). But both summary sentences were wrong,
and both landmarks have closed forms: the peak is **4.54× at volDay 1,500** = `24·TTF_REF_VOL/TTF_VEL_MAX²`
(the table steps over it between its 1200 and 2400 samples), and unity begins at **384,000/day** =
`24·TTF_REF_VOL/TTF_VEL_MIN²`, not the "~600k" I published — off by 56%.

**3. The floor framing reported a deliberate design choice as a discovery.** "+2–7% above target, the
direction INVERTS, `FLOOR` over-admits" — but Step 2 records `FLOOR` as "rounded 3,652→3,500, leaning
looser per Ben's intent" and `DIP_LOOP` as "rounded from 42,425". At its own solved value `DIP_LOOP`
admits **exactly 438 = the July target**, zero drift; the whole overage is the documented round. Real
drift is only `FLOOR` (+5.7%) and `CHURN` (+3.0%). Three further specifics corrected: the method was
described as "the `eachLiquidCandidate` predicate" but `FLOOR` is that function's `thin` classifier and
`CHURN`/`DIP_LOOP` are not in it at all; the population is **4,148**, not the 4,152 I cited (that is the
`/24h?id=` map size); and `GP_FLOOR` is **91**, with the "88–91" I published being two different
questions presented as measurement uncertainty.

**4. My DL4 argument proved too much.** I claimed the constant "cannot be re-count-matched" because its
target came from a vanished July distribution — but the same July targets (884/361/438) are used as
valid checks two bullets earlier in the same commit. A count-match target is a COUNT, and counts survive
a change of basis. The real obstacle is duller: Step 2's table records DL4's basis with **no target
count at all**, the only row lacking one. A bookkeeping gap, not an epistemic impossibility.

**5. I swept the retracted PHRASE and not the retracted FIGURES.** Round 2's own finding #3 was "the
retracted claim survived in three places" — and the retracted *numbers* then survived in seven more,
including two files that commit edited. Fixed in `README.md` (×2), `PLAN-VOL24.md` (×3), `CHANGELOG.md`,
and `read-book.mjs`. Also corrected: an older entry glossed 4-of-24 as "roughly 1 item in 8"; 4/24 is 1
in **6**, wrong when written.

**6. Away-scope, all documented-not-fixed (each changes visible grades or cadence).** `regimeFactor`
(`js/rating.mjs`) never reads `row.falling`, so a confirmed **falling** item scores **1.000 — full
marks**, better than an unconfirmed regime (0.850) and better than any riser (0.753); measured over
8,000 ledger rows, 1,119 falling screen rows, **411 graded B- or better**, 8 of them S+. Its header's
justification named two deleted niches and mis-described a third. `js/market.js` has a **second**
unit bug in the line whose comment this wave twice rewrote: `Math.min(hpv,lpv) || it.volume` substitutes
`hpv+lpv` when the limiting side is 0, so a one-sided book is scored on its non-zero side — the exact
opposite of the console basis it claims to mirror, which excludes one-sided items as a non-negotiable
gate. `liqFactor`'s `F0=50/F1=5000` and `TTF_REF_VOL=1000` were missed by Step 2's sweep: liqFactor is
exactly 1.000 on **90.9%** of the admitted pool, and `ttfIntraday` sits on its floor for **56.7%** —
two factors documented as discriminating that are nearly constant. `LIQUID_FLOOR_PER_DAY = 100` cited a
CLAUDE.md floor that **does not exist there** and that MONITORING.md marks retired; its `thin` branch
fires on 0.34% of rows. And a quote row's `class` comes from the bulk map while its `volDay` comes from
the rolling one — different sources on one row, disagreeing on **10.9%** of items.

### Review round 2 on the vol24 batch: six of my own numbers were wrong, and two real bugs sat outside the region I was working (2026-08-11)

A second adversarial pass over `bf71035`, briefed to attack round 1's fixes and to scope at least one
pass AWAY from the region under work (CLAUDE.md rule 10). It landed eleven findings; **every number
below was re-derived independently before being written here**, on scripts written from the production
predicate rather than taken from the reviewer's output — which is precisely the failure this batch
corrects. No `APP_VERSION` bump: both `js/` files changed COMMENT text only (`DL4_MIN_GP_FLOW` keeps
`9_000_000`). `/scan`'s SKILL.md bumps `version:` 2.5 → 2.6. One executable change (`volSrc`, below).

**1. The floor admission counts I published were a review agent's arithmetic, propagated unverified —
and were wrong in magnitude AND direction.** PLAN-VOL24 recorded `FLOOR` 3500 admitting 820 against a
July target of 884, `CHURN_MIN_VOL` 364 vs 361, `DIP_LOOP_LIQUID_FLOOR` 428 vs 438. Re-derived from
`eachLiquidCandidate`'s own predicate over `loadAll24hRolling` (4,152 items): **943 / 378 / 450**, plus
`GP_FLOOR` 4.5b at **88–91** vs 89. All four sit **2–7% ABOVE** their targets — so `FLOOR` over-admits;
the published text said it under-admitted. The conclusion ("nothing is mis-gating") survives, and in
fact survives better. I had flagged these numbers as laundered when I shipped them; flagging is not a
substitute for re-deriving.

**2. Two published sample figures contradicted each other on their face.** The `/24h` ONE HOME block
said the per-item endpoint was "22/24 bit-identical" and, four lines later, that "4 of 24 had incomplete
coverage and 3 of those were under-reported by >1%". Three under-reports means at least three differ, so
at most 21 can be identical — they were two different probes, both of size 24, written as one sample.
Re-measured on **one** stratified sample, n=24: **19/24** bit-exact; **10/24** had a 1h series stopping
short of the anchor, of which **5 were still bit-exact** (the missing hour simply had no trades) and
**2** under-reported the limiting side by >1%. The shortfall rate is not a constant — it tracks how
fresh the in-hand 1h series is, which is the argument for a guard over a fixed expectation.

**3. The retracted "2–3 days stale" survived the sweep in three places**, including one bullet of
`/scan`'s SKILL.md that said "2–3-day-STALE" and then "merely 24–48h stale" seven lines later, and a
PLAN-VOL24 paragraph that contradicted the 47.3h/24.9h figures printed directly beneath it. Also
corrected: the 08-11 lag is **48.9h** (day closed 24.9h before the read), not 48.2h.

**4. The offset-scan evidence was population-specific.** "0/247 at every other offset" held only on a
coverage-filtered sample. Re-run over the **full two-sided market** (3,767 items, `T` re-read after the
scan to confirm it had not advanced): **3767/3767 at offset 0**, but **414** at −1h and **383** at +1h —
thin items whose boundary hours are empty. Discrimination is overwhelming; it is not literally zero.

**5. `C3(b)` — my own suspected remaining hole — is REFUTED, and acting on it would have made things
worse.** I suspected the both-ends coverage guard still admitted series with INTERIOR gaps that would
sum a partial window. `/timeseries?timestep=1h` **omits no-trade hours entirely**, so a missing interior
bucket carries zero volume and the sum is still complete. Across 120 sampled items, every series the new
guard accepted with fewer than 24 in-window buckets was bit-identical to the per-item endpoint, down to
a single-bucket series. **A `buckets === 24` requirement would be strictly worse** — it would reject
correct sparse thin-item series wholesale. Pinned as a DO-NOT in the guard's own comment.

**6. The `js/market.js` Finder unit bug is real, but I described it wrong in both size and
population.** The permanent comment said the rank is "understated roughly 4× on liquid items". Because
`rankScore` saturates, the understatement is a curve, measured by calling the real `estimateRank` twice
per row: **4.10×** at 1.2k/day, peaking **4.45×** near 2.4k, **3.25×** at the comment's own 24k example,
**1.59×** at 120k, and **exactly 1.00× above ~600k/day**. It bites LOW/MID liquidity — "on liquid items"
named the region where the bug does the LEAST. Still documented-not-fixed pending Ben's call.

**7. `DL4_MIN_GP_FLOW`'s provenance correction over-corrected.** Saying it has "NO empirical anchor"
because the ~18× "came from the retracted ratio" is wrong on both halves: the ~18× is the **output** of
`GP_FLOOR`'s count-match, not an input from the ratio, and it still checks out (4.5b admits 91 vs a
target of 89). The accurate, narrower claim: it was **transferred** from `GP_FLOOR`'s count-match and
never count-matched on its own distribution. ⚠ And a discriminating check worth recording — **it cannot
be re-count-matched today at all.** That method draws its target item-count from the *July legacy*
distribution, and today's legacy ≈ true volume, so any count-match computed now (~424k–482k depending
on the run) inherits exactly the invalid basis PLAN-VOL24 warns against. That figure is an artifact; do
not ship it. Honest statement: the shipped 9m admits **1,214** items on the rolling basis.

**8. AWAY-SCOPE, a real data-integrity bug: every screen row logged a provenance label contradicting
its own run params.** `screen-flip-niches.mjs` hardcoded `volSrc: 'bulk'` with the note "screen's volDay
is bulk /24h" — untrue since 2026-07-13, when `VOL_SOURCE`'s fallback became `'rolling'` and `v24`
became `loadAll24hRolling()`. Roughly **1,940 of the last 2,000 ledger rows** carry `volSrc:'bulk'`
beside `params.volSource:'rolling'`, so F1 would bucket rolling-sourced rows as bulk. It now follows
`VOL_SOURCE`. Rows written before this date are mislabelled at rest — treat a pre-2026-08-11
`volSrc:'bulk'` as UNKNOWN. This is the same stale-default class fixed in the marketfetch header one
call site over, which is exactly why rule 10 says to scope a pass away from the region under work.

**9. AWAY-SCOPE: the `volDayRolling` shadow has nothing to shadow.** `suggestionEntry` has never
written a `volDay` field — **0 of 7,290 rows** carry one; only the coarse `class` bucket is stored. Three
comments said otherwise, one of them calling the absent field "the active **legacy** volDay" six lines
above the comment this batch had just rewritten to retract that very word. A fourth claim — that
`join-outcomes.mjs` "joins on stored volDay" — is also false: it RECOMPUTES from a live map and names
the result `volDayCurrent`, a present-day read, not point-in-time. All four corrected in place.

**10. `buckets` and `volSrc` are dead as return values.** The header said `buckets` was returned "so
callers can judge coverage"; no production caller reads either field, and the new test is the only thing
keeping them alive. Relabelled DIAGNOSTIC rather than quietly deleted (they earn their keep when probing
a degraded read by hand), with the gap named: `check-dead-exports.mjs` sees exports, not returned fields.

**11. The test file's own mutation proof was overstated.** `vol24.test.mjs` claimed "every assertion
below fails under that mutation". Built as a shim and run: **3 of 13 groups fail**, 10 pass. The suite
fails, which is what a pin must do — but ten assertions that hold under a broken implementation carry no
weight alone, and the header now says so.

### PLAN-DAY-LOW-SURFACING CLOSED as a measured negative + the `/24h` doctrine reconciled (2026-08-10)

Three findings, each correcting something the repo previously asserted. The only executable change is
a statement-ordering fix in `read-book.mjs` (point 3) that alters no output; everything else is comment
and doc reconciliation. **No `APP_VERSION` bump** — the one deployed-app file touched (`js/flip-niches.mjs`)
changed a COMMENT only, with no behaviour change. `/scan`'s SKILL.md bumps its own `version:` 2.4 → 2.5.

**1. The day-low lane separates but does not pay — closed after four measurement passes.** Ben asked for
a surfacing lane over items resting on their 1/3/7/30-day lows. The blocking Chunk 0 measured it instead
of building it, and the result is unusually clean in both directions. The signal is REAL: bucketing each
origin by a 4-bit `[1d][3d][7d][28d]` at-the-low vector gives a forward return that is monotone in
depth-of-low and survives de-marketing, per-item equal weighting, a 1,000gp floor, and a one-day entry
lag (~40% attenuation). The plan's OWN central hypothesis — that "at every low at once" is a falling
knife that must never rank first — was refuted by its own measurement and is retained in the file rather
than deleted, because a well-supported prior losing IS the finding.

It still is not a trade. Both execution bounds were run: **0c** (cross the spread twice — the worst case)
loses in every bucket; **0d** (both legs fill patiently, restricted to the liquid gate-surviving
population) tops out at **+0.26% median over a 7-day hold**. That is the CEILING, not an estimate — real
fills sit between the two. And it fails on magnitude independently: even adding back a full ~1.2% of
assumed market drag, ~1.4%/7d on a 40m position is ~80k gp/day against the scan's 250k gp/d attention
floor. Honest bounds recorded with it — 42 items generate origins (not the 112 that passed the gate), and
7-day windows on daily origins overlap ~6/7, so the best bucket's n=139 is ~20 independent windows.

**The mechanism hunt is the transferable part.** Two plausible causes for the −1.32% baseline were stated
and killed before the right one was accepted: "liquid spreads are narrower than the tax" (measured 2.80%
median across the 112 gate-passers — ABOVE tax, apparently refuted) and "the window was a downtrend"
(median 7d mid→mid move 0.00% — the market was flat, refuted). The per-origin decomposition then showed
the first hypothesis was RIGHT and had been mis-tested: the 42 items that actually generate origins carry
a 1.82% entry spread, BELOW the 2% tax, because the 70 items that never generate origins are the
wide-spread ones. **A refuting test run against a different population than the claim is not a refuting
test** — the sharpest form of CLAUDE.md rule 11 found so far.

**2. The `/24h` endpoint doctrine no longer describes the endpoint.** Sixteen tracked sites —
`marketfetch.mjs`'s header, `PLAN-VOL24.md`, `README.md`, `MARKET-ANALYSIS.md`, `FLOW.md`,
`GLOSSARY.md`, `/scan`'s SKILL.md, `flip-niches.mjs`, `gatecandidates.mjs`, `screen-flip-niches.mjs`,
`quote-items.mjs`, `watch-positions.mjs`, and two more plans — assert `/24h` under-reports true volume
by **10–27×** because it serves the first 1–3 hours of a UTC day. (`CLAUDE.md` was named in the first
pass and does NOT carry the claim; the real set is ~4× larger than first reported.)

Measured three ways. A live recompose over 314 cached 1h series: **1.05×**. A cross-check against the
local SQLite 1h archive, 299 items: **1.06×**. Then the discriminating test for *which* 24h window the
`timestamp` T labels: the endpoint serves a **complete, bit-exact UTC-day aggregate** and T is that
day's START. Established by **exact integer equality on both hpv and lpv**, plus `T % 86400 == 0`.
Re-run over the FULL two-sided market (3,767 items, T re-read after to confirm it had not advanced):
**offset 0 → 3767/3767**, −1h → 414, +1h → 383. (The originally-published "247/247 at offset 0 and
**0/247** at every other offset" came from a coverage-filtered 247-item sample and does not generalize
— a thin item with empty boundary hours matches at ±1h too. The discrimination is still overwhelming.)

Two pieces of evidence from the first pass were **retracted under adversarial review**. The ±10% band
(`374/374`) barely discriminates: offset −1h also scores 244/247 within ±10%. And the "control" —
that the archive's own FWD/BACK ratio is the identical 1.102/39% — is a **tautology**, since
`endpoint == FWD` exactly makes `endpoint/BACK ≡ FWD/BACK` by construction. Right conclusion, wrong
evidence; the offset scan is what actually shows it. (CLAUDE.md rule 11, applied to my own pass.)

What is broken is **staleness, not magnitude**, and the first pass got the number wrong twice. It is
not "frozen on a UTC day boundary" (the anchor advances once per UTC day), and it is not "2–3 days
stale" — that conflated the age of T with the age of the *data*. Since the served day CLOSES at T+24h,
a T lag of 71.3h (08-10) and 48.9h (08-11) means the day closed **47.3h and 24.9h** before those
reads. Freshness sawtooths: **the newest data is ~24–48h old**, and the aggregate spans 24–72h back.
The wrong figure had already propagated to ~12 files and a memory before review caught it — and a
second review pass found it had SURVIVED the sweep in three more places, one of them contradicting
itself seven lines later in the same bullet.

**Why the endpoint changed is UNKNOWN**, and the first pass's reconciliation story ("it used to serve a
partial, still-accumulating day and now waits for the day to close") is **retracted**: PLAN-VOL24's own
July evidence is 14 days of *historical* buckets each truncated to their first 1–3h — closed days,
truncated, not accumulating — and a 26h-old START describes a day that closed 2h before the read. The
retracted story was also *less* hedged than the text it replaced, which is an epistemic regression, not
a fix.

**And the bigger correction, found while fixing something else:** `/24h` **bulk** and `/24h?id=`
**per-item** are no longer the same endpoint. PLAN-VOL24 recorded them as identical; measured now,
per-item matched the true rolling-24h **7/9** while bulk matched **0/9**, and bulk equalled per-item
**0/9**. On the exact production path (`fetch24hOne` + `vol24FromInputs`) over a stratified
thick/mid/thin sample the per-item endpoint is **19/24 bit-identical** to the composed value, and every
disagreement is the COMPOSED side falling short, never endpoint error. (This entry first said 22/24 and,
two paragraphs on, "4 of 24 incomplete, 3 under-reported >1%" — two different probes of size 24 written
as one sample, and arithmetically incompatible. Re-measured on ONE sample: 19/24 exact; 10/24 stopped
short of the anchor, of which 5 were still exact because the missing hour had no trades, and 2
under-reported >1%.) **Consequence: the BULK correction (`loadAll24hRolling`, the screen) is
load-bearing; the PER-ITEM correction's *arithmetic* (`vol24FromInputs` — quote-items,
watch-positions, read-book) is a no-op.** But its *coverage guard* is not — see point 4, which is what
the two non-identical items in that sample turned out to be.

The correction (`rolling24FromTs1h`) stays justified — a daily total whose newest data is a day or two
old cannot gate today's liquidity — but its RATIONALE is staleness, not truncation. Every count-matched
floor is **unaffected**, though ⚠ NOT for the reason first given here: "they were calibrated against the
composed rolling source, never against `/24h`" is **false** — they were *solved on* rolling but
*anchored to* a raw-`/24h` item count. They survive on direct check of the design targets instead, and
those counts were themselves wrong when first published (see the next entry). Also
established: `vol24FromInputs` does not feed `FLOOR`/`GP_FLOOR`/`CHURN_MIN_VOL`/`MIN_GPD` (the screen
takes volume from `loadAll24hRolling`), so the screen's gates are unaffected; and **the entire
correction can be reverted with all 109 suites green** — mutation-proven, the strongest available
statement of the test gap.

**3. `read-book.mjs` volume-parity reorder — and an honest downgrade of what it was.** The command
computed its `computeQuote` row (`:105`) off the raw `inp.vol24`, then computed the sizer's
clearability (`:136`) off the *corrected* value — one `inp`, two different volume answers, and the
row's `volDay` feeds the reverse-flip "thin read" via `rfInfoById`. `vol24FromInputs` now runs BEFORE
`computeQuote`, matching the reassign-then-quote convention in `quote-items.mjs` and
`watch-positions.mjs`.

It was reported (by me) as a live display defect. It is not, and finding 2 is why: the per-item
`/24h?id=` endpoint is already the true trailing-24h, so both numbers were already right. **Verified
by running it** — `read-book --size` output before and after is byte-identical apart from a clock tick
in an age tag, and a direct probe of the sizer item showed raw and corrected `vol24` identical on both
sides (16640/7228). The change buys internal consistency and removes a trap, nothing more. Two limits
stated in the code rather than papered over: only the sizer fetches a 1h series (`wantTs1h`, Risk 3),
so this is a no-op for every other id; correcting those would cost a 1h fetch each, which is a budget
decision and not a bug fix.

**4. `vol24FromInputs` had an END-OF-WINDOW hole (F4) that was silently under-reporting — fixed, and it
is the one live-correctness change in this batch.** The 24h coverage guard checked only that the 1h
series reached the window START (`earliest <= from`). A series that reached back far enough but stopped
hours SHORT of the anchor passed the guard and summed a partial window — while still reporting
`volSrc: 'rolling'`, so it looked corrected. The guard now requires coverage at BOTH ends
(`latest >= anchor`), and the returned object carries a `buckets` count (F5). ⚠ That count was described
here as being there "so callers can see how much data backed the answer" — no caller reads it, or
`volSrc` either; both are DIAGNOSTIC, kept alive only by the test, and are now labelled as such.

**Measured, not assumed.** Across 24 sampled items, **4 have incomplete coverage and 3 of those were
being under-reported by >1%**. ⚠ Three corrections to that sentence, all made later: it was gloss-read
as "roughly 1 item in 8" — 4/24 is 1 in **6**, wrong when written; the figure itself is superseded (see
the 2026-08-11 entries); and its conclusion, that this bug is "the resolution of the two non-identical
items in point 2", assumed the endpoint was correct and the composed side truncated. The composed value
in fact **exceeds** the endpoint about as often as it falls short, because the two measure different
windows. Keep the F4 fix — the coverage hole was real — but not this explanation of it.

**New `pipeline/test/vol24.test.mjs`** — 13 assertion groups, offline and deterministic (fixed clock, no
fetch), covering the window arithmetic, VWAP weighting, the degradation contract, F4's both-ends
coverage, F5's bucket count, and F7 (a string-timestamped series degrades safely — the two functions
genuinely disagree on coercion, and the test pins that it fails in the SAFE direction so a future
"cleanup" has to be deliberate). **Mutation-proven, twice**: disabling the correction entirely fails the
guard test, and restoring the old start-only guard fails the F4 test. Suite count 109 → 110.

### `check-imports` coverage extended to `js/**` + `pipeline/lib/**` — closing a latent gap for free (2026-08-10, Ben-directed)

The guard scanned `pipeline/commands/*.mjs` ONLY. The other 93 source files — including every module the
deployed page actually runs — were unscanned, and both `CLAUDE.md` and `README.md` recorded that honestly
as "the gap is latent, not live". **That latency is precisely how the 2026-08-09 `ReferenceError` shipped
CI-green**: a name USED but never imported, which `node --check` (syntax-only) cannot see, which the import
half of this guard cannot see (it checks the opposite direction), and which no test executed. `js/**` is
the worst possible place to keep that blind spot, because CI's browser smoke only switches tabs — it never
opens a Trends item, so a bad name there reaches users.

**Coverage is now the ENTRYPOINTS ⋃ `js/**` ⋃ `pipeline/lib/**`**: 33 → 126 files, 685 → 1,141 imports,
292 → 808 constant references. Runtime ~0.3s, so it stays inside the cheap `checks` job's budget.

**It cost nothing, and that was established before wiring it**: running the existing scanner over the 93
newly-covered files reported **0 unbound names**, so this is pure lock-in of an already-clean state rather
than a cleanup. Both halves were then **mutation-proved in the new scope**, because a guard that has never
failed proves nothing: an unbound constant injected into `js/windowread.mjs` (which `node --check` happily
accepts) and a bad import name in `js/trends.js` each fail it, and both restores were hash-verified.

**One implementation note.** The resolution half learns a module's exports by importing it, and the app's
browser modules touch `document`/`location` at module scope — under bare node that throws and would have
reported 25 phantom "unresolved import" failures. A deliberately dumb `document`/`window` Proxy shim is
installed **CLI-only** (never when a test imports the module). It cannot mask a real missing export: that
fails at LINK time, which no shim affects — verified by mutation above.

### DT4b follow-up — the fit-window rule gets a second mechanism, and the app stops disagreeing with the console (`APP_VERSION` 0.73.0, 2026-08-10)

Closes the two findings an adversarial review raised against DT4b but which DT4b did not fix.

**1. Routing was a convention, not an invariant.** `displayFitNights` was documented as the one home for
"which window does a displayed diurnal window get fitted over", but two surfaces rendered gated hours
without going through it — `read-schedule.mjs` (`PROFILE_NIGHTS = 14`) and `read-window-range.mjs`
(`NIGHTS = 14`) — agreeing with the gate only because both literals happened to equal
`WINDOW_RELIABLE_NIGHTS`. Nothing pinned that coincidence and no test referenced either constant, so
moving the gate window would have silently reopened the gap. They are fixed by the two *different*
mechanisms the situation calls for, and the distinction is the point:

- `read-schedule.mjs` **routes**. `PROFILE_NIGHTS` is now the imported constant and the fetch worker calls
  `displayFitNights`, so a row that passes the gate is fitted over the days the gate judged. Output is
  byte-identical today (both branches pick 14); the change is that it *stays* correct. It also collapses
  two `windowReliability` calls into one and removes a now-write-only `series` map — its only readers
  were those two calls, and the reverse-flip drift note it was retained for was deleted by DT3.
- `read-window-range.mjs` **discloses**. Its window is `--nights`, the caller's explicit question;
  silently refitting it would make the flag a lie. Its default is now pinned to the gate's window, and an
  explicit `--nights` that moves the fit off it prints `⚠ window mismatch …` — naming both windows and
  the measured cross-fit agreement (dip hour 34.4%, span 18.8%) rather than letting a 14d-measured
  verdict read as if it described 7d-fitted hours.

The rule is now one home, two renderings — refit when you can, disclose when you can't — via the new pure
`fitWindowMismatchNote` (`js/windowread.mjs`), which is tested and mutation-checked rather than living as
CLI-inline prose. It is still **not machine-enforced**: nothing stops a *new* surface from fitting its own
window silently.

**2. The app and the console disagreed about what makes an hour-of-day read trustworthy.** The console
gates hour *display* on `windowReliability` (the split-half reproducibility test). The Trends tab's `★`
gated on `hourConcentration.clean` — which the **same DT4 study measured as a non-discriminator**:
`clean=true` ran dip +5.0pp / peak +4.4pp (n=60) against `clean=false`'s +3.6pp / +4.7pp (n=1919) — no
gap, and backwards on the peak side. Inside `clean=true`, reliability was doing all the work (+20.7pp /
+21.5pp for its 8 passers vs +2.6pp / +1.8pp for the other 52). So:

- `★` is now gated on `windowReliability` + the existing after-tax ROI floor. `hourConcentration` was
  **removed** from `js/trends.js` rather than kept as flavour text — printing it would assert a property
  measured not to predict anything. It remains canonical for what it *is* elsewhere.
- Every run now prints a plain-language **`Timing check:`** line carrying the gate's tri-state (repeated /
  did-not-repeat / no-shape-to-time / not-enough-history). It renders **always**, not only on failure,
  because the chart and the BID/ASK line state these hours as fact.
- **A third surface turned up while fixing the first two**: the lookback toggle offered only 7d and 28d,
  so the app's displayed fit *never* matched the gate's 14d window — every `★` it had ever shown carried a
  verdict measured on days it wasn't displaying. 14d was added and made the default; 7d/28d now disclose.

**Honest limits (rule 4) — read these before trusting the badge.**

⚠ **The first version of this section compared the wrong thing** (corrected 2026-08-10 after review). It
measured the old predicate *at the new 14d lookback* against the new gate — holding constant the very
thing this change moved, since the default lookback also went 7 → 14 here and **the old badge shipped at
7d**. The honest before/after, measured over the FULL local archive (3,800 items):

| gate | rate |
|---|---:|
| the badge **as it actually shipped** (`clean` && pays, @7d) | **5.66%** (215) |
| the old predicate re-measured @14d (the misleading figure) | 2.29% (87) |
| **this badge** (`reliable` && pays, @14d) | **0.68%** (26) |

So the reduction is **~8×, not the ~4×** the held-constant comparison implied. (A 1/3 stratified sample first gave ~13×; the full-archive figure above supersedes it — quoted because the difference is sampling variance, not a changed conclusion.) AND-ing concentration back
onto the new gate would leave ~0.1% — 29 of 33 reliable items fail concentration, so keeping it would
discard most of them on a predicate measured not to predict anything.

Three limits, and they bound this hard:
1. Reliability's own lift evidence is **n=8**, and it was measured on a study panel requiring ≥21 days of
   history and enough held-out days to score — a better-behaved subset that passed at ~2–4.5%. The live
   board passes at **0.9%**. So the +20.7pp figure is **not claimable** for the items that actually star.
2. The badge is **rare by construction**. That is a fact about the market (only ~1 item in 110 has a
   reproducible daily clock), not a threshold choice — loosening it re-admits the population measured at
   +2.6pp, i.e. nothing.
3. DT2 measured the diurnal window to carry **~zero information for a RESTING offer** (71.2% touch-inside
   vs 70.5% for a random window of the same width). This read only pays for ATTENDED buy-now-vs-wait.

Consequently **the badge is not the valuable half of this change** — the always-rendered `Timing check:`
line is, because it tells you on ~99% of items that the hours are noise and to use the levels instead.
Flagged to Ben; dropping the `★` entirely and keeping only the line is a defensible two-line follow-up.

**Verification.** `js/*.js` is outside `check-imports`' coverage and CI's smoke test clicks the Trends tab
but never opens an item, so `renderDiurnal` never executes there — exactly the blind spot that shipped a
`ReferenceError` on 2026-08-09. This change was therefore driven in a real headless browser against
fixtures engineered to pass and to fail the gate, confirming both `★` branches, both `Timing check`
wordings, the 14d default, and the mismatch note appearing only after switching lookback. The failure
fixture is the whole argument in one row: at 7d it reads `+45,310/u (+2.3%)` with a dip window of
01:00–12:00, at 14d `-23,572/u` with a dip of 16:00–17:00 — same data, different answer, and under the old
gate the 7d view could have earned a `★`.

### /schedule printed an unguarded price — a buy-high/sell-low agenda on 7.3% of items (2026-08-10)

`read-schedule.mjs`'s Level column read `w.level` straight off `hourProfile` — the ONLY consumer in the
repo that did not route through `deriveDiurnalRange`, whose own header calls itself *"the ONE home for the
Ghrazi lesson"* and which carries two guards this table never received: the dip-not-below-live reprice and
the `ask <= bid` degenerate check.

**The live failure.** Bastion potion(4) rendered `BUY dip 15,191` above BOTH its SELL rows (15,027 and
15,005), with live instasell at 14,723 — a plan to buy high and sell low. **Mechanism** (measured, not
assumed): the dip HOUR is chosen by de-trended `devLow` while the LEVEL printed is that hour's ABSOLUTE
price. Those are different axes and can point opposite ways — Bastion's hour 12 held the minimum `devLow`
and simultaneously the MAXIMUM absolute low of all 24 hours. Over 600 archive items: **7.3% render dip
level > peak level**, and 86% have a dip hour that is not the cheapest hour by level.

**What made it worse than a wrong number:** the DT4 footnote — mine — reassured the reader that on a
`~`-marked row *"the LEVEL still stands, the TIME is not a commitment."* Every Bastion row was marked, so
the tool actively vouched for the one number that was unguarded. Both the legend and the `/schedule` skill
row are corrected; the window mark and the level mark are now independent and neither vouches for the other.

**The fix.** Every window — including the SECONDARY `·2` rows, which a naive fix would have left behind and
which would have recreated the same split one level down — is scored through `deriveDiurnalRange`. That
needed a live leg the command never fetched: without `liveLo` the guard is structurally inert, so routing
alone would have changed nothing but the addition of a note. **This was checked before building it** —
`deriveDiurnalRange(profile, {})` returns the same 15,191. A per-item `fetchLatest` now rides the existing
concurrent fetch loop, failure-isolated: a failed `/latest` degrades that row to the old behavior and marks
it `?` rather than dropping it. Marks: `↧` repriced to live, `⚠` degenerate pair, `?` unguarded.

Verified live: the same command now prints both Bastion BUY rows at 14,505 `↧`, below both SELL rows. Four
tests on a fixture pinned to the exact inverted shape, mutation-verified (reverting to the raw level fails
on the named guard). One of them exists because the first draft looped over every BUY row and demanded all
of them reprice — the secondary dip at 14,699 is genuinely below live and must NOT move; a guard that fired
there would be a new bug.

### DT4 — the diurnal HOURS are gated on measured reliability; the LEVELS always render (0.72.0, 2026-08-10)

PLAN-DIURNAL-TRIAGE **DT4**, shipped as Ben's **option B**: keep the levels, suppress the hours on items
whose daily shape doesn't reproduce, and MARK the ones that pass. New `windowReliability()`
(`js/windowread.mjs`) splits an item's days by parity, runs `hourProfile` on each half and Pearson-
correlates the two de-trended 24h shape vectors; the gate is `min(rLow, rHi) ≥ 0.6`. Display-only — it
never moves a grade, rank, verdict or `screen.json` field. (**Amended 2026-08-10:** this line originally
read "never moves a **level**". DT4b below made that false — on a gate-PASSING row the levels are now
read off the gate's own 14-day fit, because hours and levels come from one fit. Measured on 31 passers:
the soft-buy floor moves on 23, median 0.18% but up to 55%. Corrected here rather than left standing
beside a section that says the opposite.)

**The plan's implementation spec was wrong, and the correction is the load-bearing part.** DT4's row said
to compute r "on the in-hand series (~4ms, 2 extra `hourProfile` calls)". The surfaces that render hours
profile at `nights=7`, and a 7-day window splits into parity halves of 4 and 3 — a 3-day half is below
`HOURPROFILE_MIN_DAYS`, so `hourProfile` returns null. Measured over the local 1h archive: **at a 7-day
window the gate is uncomputable for 4,156 of 4,156 items.** Following the spec would have shipped a gate
that passes nothing and silently suppresses every window on the board. `windowReliability` therefore pins
its OWN 14-day window off the raw series regardless of the caller's `nights`. **Two** regression tests pin
this, and the second was added only after review showed the first was insufficient: one pins the helper's
default constant, the other pins the CALL SITE (`diurnalTimedLap` fitted at `nights: 7` must still report
`reliable: true` on a gate-passing series). The original claim that "a regression test fails if that is
ever simplified back" was FALSE as written — forwarding the caller's `nights` into the gate, which is
exactly what the plan's spec said to do, passed the entire suite green.

**Known gap, flagged rather than papered over — now CLOSED by DT4b below:** the gate judges a 14-day
shape and the lift was measured on a ~30-day fit, but the two highest-traffic surfaces rendered a
**7-day-fitted** window. Measured over the archive (gate-passers, n=32) the 7d and 14d fits agree on the
dip hour 34.4% of the time and on the dip window SPAN 18.8% (median |Δ| 1h). Usually adjacent, so the
marker isn't fabricated — but it is a looser warrant than "these exact hours were verified", and it is
the same transfer problem that justified re-measuring the gate, left unapplied to the fit.

### DT4b — the rendered diurnal window is now the window the gate verified (2026-08-10)

Closes DT4's flagged fit-window transfer gap. New `displayFitNights()` (`js/windowread.mjs`) is the ONE
home for "which window does a DISPLAYED diurnal window get fitted over": when the split-half gate passes,
`diurnalTimedLap` refits the **whole lap** over the gate's own 14-day window; when it doesn't, the
caller's `nights` is untouched. Scoped precisely: `reliable === true` is the only branch in which hours
are printed at all, so the ~99% that render "levels only" are byte-identical to before — pinned by its
own test. Console/pipeline-only (the deployed app imports `hourProfile`/`deriveDiurnalRange`/
`windowStats`/`hourConcentration`, none of the gated surfaces), so **no `APP_VERSION` bump**.

**Why the fit moved rather than the wording.** The alternative — print the gate's 14d hours beside the
caller's 7d levels — is not implementable coherently: `deriveDiurnalRange` reads the LEVEL off the
dip/peak window, so hours and levels are one fit and splitting them names a price that is not the price
at that hour. That constraint, not a preference, picked the fix.

**Two basis-mismatch holes closed structurally, not by convention.** `pushSoftBuy`'s `prof` parameter and
`digestSoftBuy`'s were both *deleted*: each took a caller-supplied `nights=7` profile built for other
consumers, which is exactly the mismatch this chunk exists to prevent. Both now fit their own profile at
the resolved basis and take the already-built lap to do it at zero recompute — the mismatch is
unrepresentable rather than merely unlikely. The screen's `phase` column deliberately KEEPS the 7-day
`prof`: it is a cycle-position word, not a printed hour span, so it is not gated.

**Verification.** Four new tests, built on a two-dip fixture where the 7d and 14d fits genuinely
disagree — a fixture where they agree cannot detect the bug, and one test asserts the fixture's own
validity. The first fixture attempted (a single dip moving 03:00 → 09:00 mid-window) **did not work**:
the opposing cosines partially cancel inside each parity half, dropping r to ~0.31 so the gate failed and
the branch was never exercised. That was caught by the validity assertion, not by assuming. Mutation-
verified: reverting `displayFitNights` to the caller's `nights` fails the suite on the named guard.
Then RUN on the live path (rule 10 — a green suite is not evidence a line executed): the full board
produced **no** gate-passer, so four real passers were located in the 1h archive and quoted directly —
ids 1603, 449, 1607, 6034 each rendered their 14d window and not their 7d one (1603: `20:00–02:00`
vs a 7d `01:00–04:00`).

**What this does NOT claim (rule 4):** 14d-fitted levels are not measured to beat 7d-fitted ones. The
lift numbers behind DT4 are an hour-RANKING result and say nothing about level quality. What DT4b buys
is coherence between the warrant and the display, on the ~0.8% of rows that carry the marker.

**The 14-day gate is a different selection from the study's 30-day one** (only 25% of 30d-passers also
pass at 14d), so the study's +14.8pp could not be inherited and was re-measured directly — study TEST arm
unchanged, gate window varied, 1,979 items scored by both: PASS n=40 dip **+17.3pp** / peak **+17.4pp**
versus FAIL +3.3 / +4.4, gap +14.0pp ± 2.9 (t≈4.9), monotone across all five r buckets — with the
caveat that the decisive top 14d bucket is **n=4**, so that end of the monotonicity is anecdote (rule 4).

**It displaced a gate that measures nothing.** Until now `formatTimedLap` decided whether to print hours
from `hourConcentration`'s `clean` flag, and `clean===false` dropped the **BID/ASK levels** along with
them — on ~97% of items. Scored against held-out days, `clean` does not discriminate: clean=true (n=60)
dip +5.0pp / peak +4.4pp versus clean=false (n=1919) dip +3.6pp / peak **+4.7pp** — no gap, and marginally
backwards on the peak side. The split-half gate separates inside both strata (clean=true items that fail
it run +2.6pp dip; ones that pass run +20.7pp). So the levels were being withheld from nearly the whole
board on the strength of a statistic that selects nothing. `clean` is still computed and shadow-logged;
it no longer decides what the line shows. It **still gates the app's Trends ★ badge** (`js/trends.js`)
and was deliberately NOT re-verdicted there — flagged, not silently changed.

**Tri-state, not a boolean.** `true` → hours + "hours repeat most days"; `false` → "levels only — no
reliable hours"; `null` → "levels only — hours unverified" (needs ~14 days to judge). Not-measured and
measured-and-failed are different claims and collapsing them would assert one of them falsely. A
zero-variance "flat" shape is classified `false` rather than `null` — that branch is **judgment, not
measurement** (the study excluded flat items from its panel, so no lift number covers them) and is
labelled as such in the source.

**Live effect:** 0.8% of the board shows hours (34 of 4,454 items), 77.0% reads "no reliable hours",
22.2% "unverified". Roughly 1 item in 125 keeps a diurnal clock. Verified end-to-end on real items —
Mahogany logs (r 0.83) renders hours + hold horizon + its secondary window; Death rune (r 0.37) keeps
`BID 189 · ASK 195` and drops the timing.

Surfaces: `formatTimedLap` (the `↳ diurnal:` note), `softBuyRead`/`formatSoftBuy` + the `/scan` digest
soft-buy cell, `read-schedule.mjs` (unreliable rows keep their window but are marked `~` with a legend),
and `read-window-range --profile` (prints the raw r's — the diagnostic surface for why something was
suppressed). Full measurement record: `pipeline/experiments/DT4-WINDOW-GATE-FINDINGS.md` addendum.
INFORM-ONLY, n≈0 for any gp claim: what is measured is within-day HOUR RANKING, not that a resting bid
fills more often — the triage measured that directly and found ~nothing, so hours stay ATTENDED-taking
context (DT2).


### pipeline — round-12 review backlog: two real capital-math fixes, three doc corrections, one deliberate non-fix (2026-08-10, no APP_VERSION bump: pipeline-only)

**1. `watch-positions.mjs` double-counted the filled leg of a partially-filled bid.** `committed` summed
`o.max × o.offer`, but `qty` is the amount FILLED SO FAR (`reconstruct/offers.mjs:114`) and a filled unit
has already left escrow to become inventory — where it is counted again in `exposure`. Now
`Math.max(0, max−qty) × offer`. This is not a judgment call: `derive-cash-tiers.mjs`, the authoritative
escrow source, states the rule in its own header ("the UNFILLED remainder … summed once each, **never the
whole qty×price twice**") and `reconstruct/offers.mjs`'s `suspectBidEscrow` already computed it that way,
so `watch-positions` was the lone outlier of three. Feeds the `bid capital` line, `bookUtilization`'s
working/parked split, and `totalCapital`. Inform-only; no live diff today (zero resting offers), so the
fix is proved by arithmetic instead: three bids (0/40/100 of 100 filled @1000) read 300,000 before and
160,000 after — the 140,000 removed is exactly the filled units already in held exposure.

**2. `capital-utilization.mjs`'s velocity mix padded `n/a` with legs that can never carry a class.**
`velocityDist` counted ALL campaigns, but `velocityClass` derives from `holdTimeSec` (buy-fill→sell-fill),
which exists only on a SELL campaign. Measured: **438 of 438 buy campaigns were `n/a`, 0 classed** — so the
printed mix read `n/a 595` of 908 when the honest figure is `n/a 157` of 470 sells (the 157 being genuine
unmatched sells). Classed share goes 313/908 → 313/470; same numerator, correct denominator. Side-scoping
matches how `bids` in the same function was already computed. The old TEST FIXTURE was the reason this
survived: it put `fast-cycler`/`mid` on BUY campaigns, a shape production never emits.

**3–5. Doc corrections, no behaviour change.** `screen-flip-niches.mjs`'s grade-cap comment claimed the
reach cap keys off the RECENT ask-reach fraction; it uses `reachedDays/nDays`, which `js/estimators/reach.mjs`
documents as the FULL-window default (`prefer:'full'`) — RECENT is the separate `recentHit/recentDays` path.
`freed-capital.mjs` documented a `sellPrice` field on `curHeld` as "the price used to value the units that
left the book", but nothing read it and the doc contradicted the Returns note three lines below (units are
valued at the PRIOR pass's instabuy, else avg cost); the dead param is removed from the doc and the caller.

**6. `pruneHoldThesis`'s `ts`-less immortality — reviewed and DELIBERATELY LEFT.** A `ts`-less entry is never
pruned, which does contradict the function's own "a forgotten plan can't silence forever" line, and a hold
thesis SILENCES a CUT. It was changed to expire, then **reverted after checking the call graph**: the prune
is read-only in `quote-items.mjs`, but `declare-thesis.mjs` (86/117) SAVES the pruned store back, so expiring
`ts`-less entries would permanently delete a HAND-WRITTEN thesis the next time any thesis was declared.
Deleting declared intent is worse than a stale silence, and the behaviour was already an explicit pin in
`holdthesis.test.mjs`. Currently unreachable anyway — `setThesis` always stamps `ts` and all 7 live entries
carry one. The header now states the gap honestly instead of claiming a guarantee it does not provide.

Also reviewed and **not** a defect: `ownedledger.mjs`'s unwired `foldPendingBuys` carries an explicit
`@provisional-api` annotation (RF2 wiring, pending `sync-fills.mjs`) and has tests — intentionally dormant.

### pipeline — drop the dead predicted `velocityClass` (2026-08-10, no APP_VERSION bump: pipeline-only)

Found by a ctx-shape sweep generalising `check-forecast-guards`' `dead-phase-value` rule from the
one `phase` key to every property read. `suggestionEntry()` accepted a `velocityClass` prediction and
lean-wrote it, but **no caller anywhere supplied it** — so across all 15,660 logged suggestions the
field was never present, and `join-outcomes.mjs`'s `predicted.velocityClassPredicted` was `null` on
every campaign. The predicted-vs-realized fill-velocity comparison that the `predicted` block exists
to enable has never had data in it. Same family as the `row.phase` defect (0.71.8): a field read from
a producer that never supplies it, failing silently instead of loudly.

Removed rather than wired up, for two reasons. It is **redundant** — the "prediction" would just be the
item's dominant class from `buildVelocityIndex(outcomes.json)`, which the join already reads and can
recompute at join time as-of the suggestion's timestamp, needing no logging at all. And logging it at
suggestion time is **mostly noise**: 15,458 of 15,660 rows are `screen` rows (market-wide scan
candidates that overwhelmingly never became a bid), so a per-suggestion prediction buys ~15k rows of
padding for a handful of real trades. (Ben's call, 2026-08-10 — "logging at suggestion time seems
noisy, should probably only be logged for placed bids"; there is no placed-bid flag in
`suggestions.jsonl` today, and the `watch` surface that sees resting offers logs 11 rows total.)

The **MEASURED** side is untouched and still live: `velocity.mjs`'s `velocityClass(holdTimeSec)` off a
real round-trip, `velocitytag.mjs`'s per-item scan footnote, and `capital-utilization.mjs`'s mix tally.

Honesty note recorded while measuring it: `slow-hold` (≥48h) has **never fired once** in 719 campaigns
(n/a 63%, fast-cycler 28%, mid 9%), and that empty bucket is likely a **censoring artifact** rather
than a fact about the trading — a class needs a CLOSED round trip, and the lots most likely to exceed
48h are exactly the ones most likely to still be open, landing in the `n/a` pile instead. So the mix
describes closed trades, not trades; don't read it as a capital-velocity summary. Only 14 items clear
`minN=5` to be tagged at all.

### 0.71.8 — the fail-open guard was itself fail-open (2026-08-10)

**The guard shipped two commits earlier to close a fail-open hole had the same hole.** `check-forecast-guards.mjs`
(0.71.1, the Snape grass miss) exists because `js/forecast.mjs`'s refusals are false-by-absence: `ctx.phase === 'spike'`
is simply false when the caller never passes `phase`, so a blind call yields an unguarded projection that renders
byte-identically to a guarded one. The guard enforced this by asking whether the WORD `phase` appeared in the call's
argument region. Seven call sites passed `phase: row.phase` — and **`computeQuote` returns no `phase` field** (32 keys,
none of them that). The text matched, the value was `undefined`, the refusal was dead, and CI printed
`✓ … every ctx passes phase` over all seven.

**One of the seven was a real gate, not an inform-only note.** `screen-flip-niches.mjs`'s amplitude lane fed the
projection into `amplitudeGate({driftMargin})`. The other six: `quote-items.mjs` ×3, `screen-flip-niches.mjs`'s
`renderMode` drift note, `js/estimators/pair.mjs`'s forward "list at X" exit level, and **`js/trends.js` — in the
deployed app**, whose forecast caption already carried a "mid-spike/decay" explanation string for an outcome its own
ctx made unreachable. Proof the fix has teeth, on a synthetic profile: `phase: undefined` projects a peak at
confidence `med`; `phase: 'spike'` and `'decay'` return REFUSED.

**Measured board impact today: none.** Two back-to-back `--mode amplitude` runs, before and after, produced identical
output — 71 rows, identical drop counts including the single `margin-below-floor`. That means no amplitude candidate
is currently in a shock shape, not that the change is cosmetic. Note the DIRECTION when it does bite: `amplitudeGate`
is degrade-OPEN on a null `driftMargin`, so a firing refusal REMOVES a drop that was computed from a projection the
doctrine says must be refused — it does not add drops.

**The guard now checks the VALUE.** New `dead-phase-value` rule: find any `phase:` whose value reads `X.phase`, then
duck-type `X` by the other properties the file reads off it against `computeQuote`'s real key set — obtained by
CALLING computeQuote, never parsed or hardcoded, so the rule retires itself if a `phase` field is ever legitimately
added. If that probe throws, the guard exits nonzero rather than skipping the rule.

**Two false greens during the rewrite, both worth recording**, because they are the same class as the bug: the first
draft anchored the read immediately after `phase:` and so missed `js/trends.js`'s TERNARY (`phase: qrow ? qrow.phase : null`);
the second followed a ctx built away from the call but used a first-match lookup, which resolved `ctx` to an unrelated
decoy object at `trends.js:374` instead of the real one at `:411`. Both were caught by MUTATION-testing the guard
(reintroduce the bug in six shapes, confirm each fails) rather than by running it and seeing green — the verification
that had certified the original guard. A name is not unique in a file, and a value is not a shape.

**Also corrected: the guard's own header asserted "the other four call sites … had always passed the fields."** That
was false, and a verification claim in a comment is the most dangerous kind of stale doc — a future reader trusts it
instead of re-checking. It is now replaced with the true account.

### 0.71.7 — the /latest print age is always shown (2026-08-09)

**A wrong diagnosis is what motivated this, and the fix is aimed at the ambiguity that caused it.** Two
`read-window-range` reads minutes apart returned byte-identical live prices, and I reported that as a
caching bug. It was not — and the first correction got the REASON wrong too, which review caught. The
truth: `/latest` on this path is **uncached**. `cachedJget` is a straight passthrough unless
`COFFER_FETCH_CACHE=1`, which nothing in the repo sets, so `FETCH_TTL.latest` is declared but **inert**;
both reads were live GETs and no new trade had printed on either side, which is ordinary on a 449/day
book. So a plausible mechanism was asserted twice — once as the bug, once as the explanation for why
there was no bug — and only the second was caught before it reached a permanent comment unchallenged.

**What was actually wrong is smaller and real.** `_liveTag` returned an EMPTY string for any age at or
under `QUICK_FRESH_MIN`, so a fresh print and a 14-minute-old one rendered identically — and two
identical consecutive reads were indistinguishable between "nothing traded in between" and "we served a
stale tick". That is precisely the ambiguity that produced the misdiagnosis. `liveAgeTag`
(`js/windowread.mjs`) now renders the age **unconditionally**: `(<1m ago)` / `(Nm ago)` when fresh,
escalating to the **unchanged** `⚠ Nm old` past the bar, so the existing stale-print doctrine reads
exactly as before. Verified live: `68,848,377 (3m ago) · 70,465,000 (<1m ago)` — both sides fresh, and
both different from the earlier read, demonstrating the point directly.

**Pure leaf, one home.** The freshness threshold is a PARAMETER, not an import, so the helper adds no
module edge (`js/windowread.mjs` still imports only `money-math`); every call site passes
`QUICK_FRESH_MIN`. `read-window-range.mjs` carried TWO byte-identical age helpers (`_liveAge` for the
render line, `_ageOf` for the pace/stale threading) — consolidated to one.

**Not built, deliberately:** folding a live-price fetch into the sync path. `sync-fills` is the trade-log
rebuild; prices are a separate concern with an uncached-by-default `/latest` read (`FETCH_TTL.latest` is
declared but inert — `cachedJget` passes through unless `COFFER_FETCH_CACHE=1`, which nothing sets) whose
per-side `lowTime`/`highTime` are TRADE timestamps, plus an escalating staleness flag, and
there is no consumer that a sync-time price read would serve. Building it would have been churn plus a
false record that a bug existed.

**Two review rounds followed, and both found the shipped state wrong — recorded here because the
corrections are the substance of this entry, not footnotes to it.**

Round one: the "one home / every call site" claim above was true of exactly ONE call site. `quote-items.mjs`
and `read-book.mjs` kept their own hand-rolled constructs, so all three now route through the helper.
Negative ages rendered as `(<1m ago)` — the silent-fresh failure the helper exists to prevent, in the
helper itself; an unknown age (null, non-finite, or negative) now renders `(age n/a)`. And the tag compared
the RAW age against the bar while printing a ROUNDED minute, so 14.6 read `(15m ago)` and 15.4 read
`⚠ 15m old` — the same displayed number carrying opposite verdicts.

That last one took two attempts, and the first attempt was worse than the bug. Moving the COMPARISON onto
the rounded value made the displayed number self-consistent but desynced it from the gate: `staleLo`/
`staleHi` are computed as `rawAge > QUICK_FRESH_MIN` and drive `askExitRead`'s pace refusal, so a raw 15.4m
print rendered ` (15m ago)` while the pace line on the SAME read said `live print 15m stale`. Trading a
cross-read ambiguity for a within-read contradiction is a bad trade, and it was caught by review, not by
the suite. The shipped form compares the RAW age (so the word always matches the gate) and CEILINGS the
stale branch: 14.6 → `(15m ago)`, 15.0 → `(15m ago)`, 15.4 → `⚠ 16m old`. "15m" is now only ever fresh,
every ⚠ number is at least `freshMin`+1, and the gate never moved. The ceiling overstates by under a
minute, which is the right direction to err on a staleness warning. A test sweeps 0–40m at 0.1m steps and
asserts no displayed minute ever appears on both sides of the bar.
`LIVE_FRESH_MIN_FALLBACK` is exported with a test pinning it equal to `QUICK_FRESH_MIN`; it cannot simply
import the constant, because `js/quotecore.js` imports `windowread`, and closing that cycle is what keeps
windowread a pure leaf.

Round two found a **runtime `ReferenceError`**: `quote-items.mjs` used `QUICK_FRESH_MIN` without importing
it. Every CI guard was green — `node --check` is syntax-only, `check-imports` verifies that imported names
RESOLVE and is blind to a name used but never imported, and no test executes `runPositions`. Worse, the
block's own `catch` swallowed the throw and rendered it as `window read unavailable (QUICK_FRESH_MIN is not
defined)`, destroying the entire big-ticket ask-exit read — typical-exit quantiles, 5m-grain reach, the WC1
forward record, and the reach-margin FADE clause that carries the price-to-sell-EARLY trigger — while
presenting it as missing data. It fires on any held lot that is big-ticket **or watchlisted**. The commit
had claimed this line was "covered by tests + import resolution, not a live run", which names precisely the
two mechanisms blind to it. Fixed, then verified by RUNNING the path (temporarily watchlisting the held lot
to force the gate): `live instabuy 15.1k ⚠ 22m old`, full note intact.

`pipeline/ci/check-imports.mjs` gained a second part to close the class: an **unbound-constant check** that
fails on any SCREAMING_SNAKE identifier an entrypoint uses without importing or declaring it. Narrow by
design — that casing is the repo's constant convention, and requiring the underscore keeps verdict/prose
tokens (`NOT LISTED`, `CUT`) out. It is a character scanner rather than a regex sweep for a reason its own
first drafts proved: version one reported six false positives, every one a multi-declarator `const A = 1,
B = 2;` list whose later names it never read; version two passed the real defect because `${…}` interiors
NEST braces, and a `[^{}]*` match silently dropped `${liveAgeTag(x, { freshMin: QUICK_FRESH_MIN })}` — the
exact expression that crashed. Both are fixed and both are pinned in the file's header, since a guard that
cannot see its own motivating bug is worse than no guard. Confirmed by reintroducing the defect (fails,
exit 1) and reverting (passes, 673 imports + 291 constant references across 33 entrypoints).

**No `APP_VERSION` bump, deliberately.** `js/windowread.mjs` is app-imported and this change is
behavioural, not comment-only — but `liveAgeTag` has NO browser consumer (`js/trends.js` imports
`hourProfile`/`deriveDiurnalRange`/`hourConcentration`), so the deployed app is functionally unchanged.
Stating the exemption is the requirement; rule 5's bar is a change to the deployed app's behaviour.

Seven format pins in `windowread.test.mjs`: the tag is NEVER empty, an unknown age states itself rather
than rendering as fresh, negative ages are unknown, the displayed minute never contradicts the fresh/stale
word it carries, and `LIVE_FRESH_MIN_FALLBACK` cannot drift from `QUICK_FRESH_MIN`.

### 0.71.6 — DT1b: the amplitude lane gets a measured P(fill) (2026-08-09)

**The third estimator in this slot, and the first that isn't refuted.** DT1 deleted `pFill2leg` (a
product of marginals whose independence assumption measured false) and then rejected its own
replacement `cycleCompletion` (ordered, but circular — its levels were the median low/high of the very
days it scored, saturating to ~94% at a 4-day horizon). That left `pFillAmplitude` returning a bare 0.5
prior at n=0: honest, but it meant every amplitude grade rested on zero round-trip observations.

**`ampWalkForward` (`js/amplitudescreen.mjs`) is the fix, and it is the DT1 study's own design.** For
each origin day T the trough/peak levels are fitted STRICTLY PRE-T over the preceding 20 days; entry is
the first hour of T whose 1h avgLow touches the bid; completion is any LATER hour, within the horizon,
whose avgHigh reaches the ask. Unresolved end-of-series entries are PENDING and excluded from the
denominator. The pre-origin fit IS the correctness property — the acceptance fixture uses a steady
downtrend where in-sample fitting would read far above zero and pre-origin fitting reads exactly zero,
so a regression fails loudly rather than quietly re-saturating.

**Feasibility was verified before building, not assumed.** 227 of 228 archived items ≥5m carry ≥35 days
of 1h history (73-day era ⇒ ~58 origin days, 30–50 judged entries/item); the walk-forward costs ~20ms
per item and ~0.3s for a whole board, so there is no cache and no staleness to manage. The live
`/timeseries` fetch the amplitude branch already holds is ~15 days — too short — so this reads the local
archive through `archiveSeries` on a lazily-opened READONLY handle (a band-only scan never opens it).

**What it did to the board, which is the whole point:** Saturated heart **A- → D on a measured 0 of 37**
round trips within 4 days, on a row that had been advertising +5.88m/cycle. Fury 16/33 = 48% held A-.
Ancestral hat 26%, Enhanced crystal weapon seed 21%, Virtus 16%. The in-sample figure had rated all five
near 100%. The `ask-reprints` cell is withdrawn from the table — printing ~95% beside ~6% for the same
item invites reading the flattering one; `cycleCompletion` survives in the shadow log only.

**Two live inaccuracies this closed.** The amplitude spec's `fillShape: 'symmetric'` exemption (skip the
ask-reach discount because "the family pFill IS the two-leg product") had been unsound since `pFill2leg`
was deleted — the prior contains no ask leg. It is sound again. And `pFillAmplitude`'s header still
opened by describing `cycleCompletion` as "the FIRST-CLASS rank input" three paragraphs above the block
rejecting it; the whole header is rewritten around why each of the three estimators lived and died.

**Honesty limits, unchanged and load-bearing.** Touch proxies are 1h avgLow/avgHigh AGGREGATES, not
executed fills — no queue position, no partials, no competition at the same level — so every rate is an
UPPER BOUND on a real round trip. Origin days share overlapping fit windows, so effective n is below
`judged`. One 73-day era, one update cycle. The footer now names how many rows were measured versus fell
back and why, so a prior-basis row is never silently indistinguishable from a measured one. Realized
fills remain the only ground truth.

### DT1 — the amplitude lane's 24h premise was refuted; re-horizoned 1d → 4d, and its P(fill) is now an honest prior (0.71.5, 2026-08-09)

**The refutation.** Running the production `amplitudeRanges`/`amplitudeGate` over 92 items ≥5m and 4,881
item-days: entry (the trough bid gets touched) fires 56.9% of the time, but **completion within 24h GIVEN
entry is 4.8%** — ≤48h 11.4%, ≤96h 22.6%, ≤7d 34.6%, median completion ~69h ≈ 3 days. **EV per entered
cycle: −813k** (48h mark-to-mid, untaxed), with a +48h strand mark of −643k across 2,114 strandings. The
lane shipped on "buy the daily trough, sell the daily peak, hold ~a day, cycle" and that clock is wrong.

**Re-horizoned, not deleted.** Completion climbs 4.8% → 22.6% → 34.6% across 24h → 96h → 7d, and the
survivors are exactly the repeatable multi-DAY oscillator class the standing `multi-week-oscillator-class`
note describes: Masori chaps completes 12.9% at 24h but **71% at 7d**; the fang's period is ~6–8d.
Saturated heart is the counter-case — 0% at 96h, 5% at 7d, while its row advertised +5.88m/cycle.
`AMP_HOLD_DAYS_DEFAULT` 1 → 4 (4 rather than 7 so `AMP_NIGHTS = 14` still leaves ~9–10 judgeable entry
days per row instead of ~6); `--hold-days 7` remains available. Deploy units scale with the horizon, so
sizes rose ~4× — stated in the footer rather than left to be discovered.

**`pFill2leg` deleted — and its intended replacement rejected the same day.** The old estimator was
`bidFrac × askFrac`, a PRODUCT OF MARGINALS whose independence assumption is measured FALSE: trough-touch
entry is adverse selection (unconditional ask-reach ≤48h 43.1% vs 11.4% conditional on entry), so rows it
predicted at ≥0.25 realized ~5%. The plan called for replacing it with `cycleCompletion`, an ORDERED
day-grain completion rate. That was built, then **measured on the live board and rejected as a rank
input**: it is CIRCULAR by construction. `ampBid`/`ampAsk` are the medians OF THE VERY DAYS then scored,
so ~50% of those days clear the ask *by definition*, and a 4-day horizon compounds that to ≈ 1−0.5⁴ ≈ 94%.
The board read **18 of 19** — including Saturated heart at 5/5, the very item the study measured at 0%
within 96h. Ranking on it would have pushed every amplitude row's P(fill) toward 1.0 — the opposite of
what the evidence supports.

**Correction, same day.** My first diagnosis blamed sub-day grain and implied the study might be
unreproducible. That was wrong, and the record matters more than the ego: re-running the study's actual
design against the archive — levels fitted strictly before each origin day (`p.timestamp < midnight(T)`),
hour-grain entry and completion — **reproduces its published numbers exactly**: Saturated heart 0.0% @96h
(n=41), Masori chaps 12.9% @24h (n=31). The study is sound, the refutation holds, and the re-horizon is
well-founded. The defect was mine alone, and it was circularity, not grain.

**So `pFillAmplitude` returns the bare 0.5 PRIOR at n=0.** That is deliberate and is the honest state:
we deleted a number we proved wrong and declined to replace it with one that only looks measured. Rows now
carry the `(thin)` confidence marker, which is correct — the round-trip call rests on zero observations.
The fix is a WALK-FORWARD per-item measurement off the 1h archive (fit pre-T, score entry→completion at
hour grain) — the design just validated, which discriminates strongly across live rows (0% / 24% / 42% /
48% @96h on Saturated heart / Virtus / Masori chaps / Fury) at n≈31–41 origin days each. Tracked as DT1b.
PLAN-BOTH-LEG-ENTRY's recorded `pFill2leg` defect is closed by deletion.

**`cycleCompletion` survives as a DISPLAY-ONLY, ASYMMETRIC diagnostic**, printed as `ask-reprints X/Y ≤4d`
(deliberately NOT called "completion"). A high value is near-uninformative; a `0/N` is genuinely damning —
this ask has not printed after an entry even once in-window. The asymmetry is labelled inline and in the
footer so it travels with the number.

**Honesty limits.** One 74-day era, one update cycle; completion measured from hourly `avgLow`/`avgHigh`
aggregates, NOT executed fills, so every rate is an UPPER BOUND on a real round trip; item-day clustering
⇒ effective n well below nominal; per-row n is ~9–10 judged entries.

**Guards.** `amplitudescreen.test.mjs` pins the saturation itself and pins that `pFillAmplitude` returns
basis `'prior'` at n=0 and is NOT the completion figure, so nobody re-wires it on a casual reading. `/scan`
→ 1.98. Reconciles with PLAN-BOTH-LEG-ENTRY's "approximately calibrated" reading of the product: that
measured the UNORDERED hold-≤1d joint, this the ORDERED entry-conditional one — both true, and the product
overstates only the ordered case.

### DT2 — the dip window does not time a resting offer (0.71.4, 2026-08-09)

**What changed.** The soft-buy cue's above-floor branch used to render the bare word `wait`, meaning "wait
for the dip window to come round" before placing. It now reads *rest the bid at the floor now — windows
don't time fills*, the render is LEVEL-FIRST (`soft-buy: floor ~X · live
+2.7% · <cue> (attended dip hours 21:00–00:00)`), and the window moved into a trailing parenthetical
explicitly labelled **attended**. The cue KEY stays `'wait'` — callers and tests key on it; only the
meaning and wording changed.

**Why.** The old advice was measured harmful for a resting offer. At the production dip level, P(touch
inside the predicted window | touched at all) is **71.2% versus 70.5% for a random window of the same
width** — the window carries essentially nothing about WHEN a resting offer fills. A red team reached the
same conclusion by an independent route: first-touch timing of a resting bid shows no window concentration
(14.6% vs 15.9%). So waiting forfeits **~29% of bid fill-days at an identical price**. The window predicts
WHERE the daily extremes land, not WHEN an offer fills — which is exactly why it remains legitimate for
ATTENDED market-taking, and that is the only scope it now carries.

**What did NOT change.** `softBuyRead`'s computation is untouched — same floor, same
`SOFT_BUY_AT_FLOOR_PCT` boundary, same `@floor`/`+X%` marker, same floor-aware
`buy now`/`favorable`/`caution`/`unproven-base` cue tree. This is a wording and framing change over an
unchanged read. The `buy-soft-while-holding-for-peak` doctrine also stands: holding to sell into a later
peak is still not a reason to sit idle on the buy side. That rule governs *whether* to add; this one
governs *how* — as a resting bid at the level, not a timed wait.

**Honesty limits.** One 74-day era, one update cycle; touch measured from hourly `avgLow`/`avgHigh`
aggregates rather than executed fills, so it bounds a real offer from above; item-day clustering ⇒
effective n well below nominal.

**Guards.** `windowread.test.mjs` now pins that the above-floor render leads with the level, contains no
"wait for the" phrasing, and scopes the window as attended. A new `lint-docs` denylist entry
(`softbuy-wait-for-window`) fails if the superseded advice returns to the docs or skills. `/positions`
→ 1.56, `/scan` → 1.97.

### DT3 — delete the per-hour drift slope; extract the ask-reach decay read (2026-08-09, pipeline/console-only, no APP_VERSION bump)

**What went.** `hourlyDrift` (the per-hour day-over-day least-squares slope over the last N local
dates), its `dominant` direction/uniformity/split synthesis, `HOURLY_DRIFT_FLAT_FRAC`,
`HOURLY_DRIFT_UNIFORM_FRAC`, the `hourlyDriftNote` renderer, `read-window-range --hourly`'s `Δ/d`
column, `js/reverseflip.mjs`'s `THIN_DRIFT_DAYS = 7`, `read-schedule.mjs`'s `driftByItem` plumbing,
and — the only behaviour-adjacent piece — the digest's strategy-aware relabel that flipped a
`fill-now` band/churn verdict to `⚠ falling — verify (~X/d)`. The digest verdict is now always the
computed verdict.

**Why.** It was measured and it carried no information. Scoring the production code out-of-sample
(leakage-clean: the fit window ends at the origin, the target is the strictly-later next day) at its
shipped `days=3` config gave a median per-item MAE of **276.7bp against 197.8bp for simply predicting
no change**, beating that baseline on **6 of 380 items**, with direction at **49.7%** — a coin flip.
An earlier read of "43–46%, worse than chance" was a *design artifact*, not an anti-signal: with three
equally-spaced points the fitted slope shares its most recent term with the next-day target, forcing
corr = −0.5 under pure noise (Monte Carlo on noise reproduced 38.7%). The honest verdict is zero
information. No window length rescues it (days=4/7/14 all lose to no-change; the apparent
"improvement" at 7/14 is convergence to the baseline), an hours-anchored window is a cleaner
measurement of the same non-signal, and a dynamic window's selected length changes day-over-day for
the median item on 43% of days. This also explains why `THIN_DRIFT_DAYS = 7` never worked: the "thin
book whipsaw" it patched was the n=2 fit itself, not the window. Since the digest relabel was keyed on
the direction call, it was firing a visible warning off noise — a visible swap is only honest when the
thing driving it carries signal.

**What survived.** The ask-reachability-decay sub-signal buried inside the deleted read, extracted as
its own export `askReachDecay(series1h,{days,ask})` + renderer `askReachDecayNote`. It predicts
next-day ask reach at **12.2% vs 30.8%** and survives stratifying on yesterday's reach (at prev
70–100%: 18.6% vs 68.3%; n=5,096 signals / 293 items). It renders only when it fires. This is the read
the whole family existed for — the Ghrazi rapier anchor (graded A- fill-now on "ask reached 14/14d"
while the ask had stopped clearing intraday) is a decay catch, not a slope catch. `/schedule` lost its
note outright: that surface never passed an ask, so the surviving read has nothing to score there.

**Honesty limits.** One 74-day era, one update cycle. Touch is measured from hourly `avgLow`/`avgHigh`
aggregates, **not executed fills**, so every reach figure is an upper bound on what a real offer gets.
Item-day clustering means effective n is well below nominal. This is a strong null, not a proof of
impossibility.

**Guards.** A stays-deleted pin in `pipeline/test/hourly-lmh.test.mjs` (and one for the renderer in
`windowread.test.mjs`) fails if the slope comes back; a new `lint-docs` denylist entry
(`hourly-drift-slope-live`) fails if the docs start describing it as live again. The don't-rebuild
record with the full numbers lives in `pipeline/lib/market/hourly-lmh.mjs`'s header, where the next
person to consider building a per-hour trend read will be standing.

### suggestions ledger: log the GE `guide` price per row (BD-LOG, 2026-08-09, pipeline-only)

No `APP_VERSION` bump — nothing the browser loads changed; the edit is one derived line in
`pipeline/lib/render/suggestlog.mjs`.

**What was missing.** 13,401 logged suggestion rows, and not one carried the GE guide price. That made a
whole class of question permanently unanswerable, because guide is **not reconstructable after the fact**:
the market archive schema (`observations`/`daily_seed`) has no guide column, `pipeline/.cache/guide.json` is
a 10-minute-TTL snapshot overwritten in place, and `pipeline/.guide-history.jsonl` records only re-anchor
*changes* (26 real events across 17 items in 34 days — one item clears the n≥3 honesty gate). So "how far
under guide was this bid?" could not be computed for any row ever written, including the ~6,790 fills.

**Why one field is the whole fix.** `quickBuy` IS the live instasell and `quickSell` IS the live instabuy
(`js/quotecore.js:342-343`) — the live side was already logged. Adding `guide` makes **both** depth-vs-guide
and depth-vs-live computable from a single row. That distinction is the point, not a nicety: measured over
428 offers, guide sits above live ~72% of the time, 46% of offers diverge by more than 2%, and the two
anchors disagree on whether an offer is "past −5%" for 52 of them. Either number alone is uninterpretable.

**Cost.** `row.guide` is already set by `computeQuote`, so this is zero call-site changes and ~17 B/row
(~0.8 MB/month). Lean-included per the YS2 pattern — a row with no guide in hand logs a byte-identical shape.

**Provenance.** Ben-approved 2026-08-09 off the `PLAN-BID-DEPTH-5PCT` investigation, which found the −5%
queue-wall hypothesis **not supported** and — the durable result — that bid depth measured against **live**
predicts fills while depth against **guide** is near-useless. Open and NOT addressed here: `suggestions.jsonl`
is ~13.4 MB tracked and growing ~2 MB/day in the deploy root of a public Pages repo; the weight is in
`timedLap`/`windowExit`/`pathA`, not this field.

### desk cadence: the 6→2 attention haircut reaches the two lanes it had missed (2026-08-09, pipeline-only)

No `APP_VERSION` bump — nothing the browser loads changed (`index.html` and `js/*.js` do not import the
value or amplitude screens; only node-side `.mjs` modules do).

**What was wrong.** The 2026-08-08 haircut replaced the GE's physical six 4h buy-limit refills with a
realistic desk cadence, on the correct argument that six refills/day encodes re-buying around the clock
including asleep, and that the bias is one-directional (a cheap liquid item is refill-bound and collects
the full multiplier; a big ticket is volume-bound long before the refill cap binds, so it never sees it).
That change moved `expUnits` — and **only** `expUnits`. `VALUE_WINDOWS_PER_DAY` and `AMP_WINDOWS_PER_DAY`
stayed at a bare `6`, each under a comment asserting it "mirrors expUnits". For a day, two lanes sized
off 3× more accumulation than the desk actually places, and every comment in the tree said they agreed.
This is the failure mode CLAUDE.md rule 8 names: the new thing landed, the contradicting old thing stayed.

**Ben's ruling (2026-08-09):** *"assume 2 windows of attention — enough for 1 band/amp flip or 2 churn
flips."* Note the sentence carries two things: the day's budget (two windows) **and** an exchange rate
between lanes (a band/amp round-trip costs both; a churn round-trip costs one). Only the first is
implemented here. The second is the attention axis and remains unbuilt — see PLAN.md's Discovered entry.

**What shipped.**
- New leaf `js/desk-cadence.mjs` — the ONE home for `REFILL_WINDOWS_PER_DAY` (6, a game rule) and
  `ACTIONABLE_WINDOWS_PER_DAY` (2, a PLACEHOLDER, n≈0). It has to be a *leaf* with zero imports:
  `gatecandidates.mjs` imports FROM `valuescreen.mjs`/`amplitudescreen.mjs`, so hosting the constant in
  gatecandidates and importing it downward would be a cycle. gatecandidates now imports and re-exports
  both names, so every existing importer is untouched.
- `VALUE_WINDOWS_PER_DAY` and `AMP_WINDOWS_PER_DAY` now read that constant instead of a private literal.
  Measured effect on the pinned amplitude fixture: deployable units 500 → 200 (the buy-limit leg now
  binds where the vol-share leg used to).
- `expUnitsOvernight` still passes the PHYSICAL 6, deliberately and unchanged — an 8h unattended span
  collects its two refills with no re-buying, so the attention argument does not apply there.
- Doc reconciliation, not append: `patha.mjs`'s header documented `cyclesDay = min(6, …)` and "reuses the
  ×6" for a day after the haircut; it is now written in terms of W with a pointer to the constant, so it
  cannot go stale again. ~12 stale "500k attention floor" assertions across `gatecandidates.mjs`,
  `structural-admission.mjs` and `screen-flip-niches.mjs` now name `MIN_GPD` rather than restating a
  number (`MIN_GPD` has been 250k since 2026-08-08). The genuine 500k→250k *change notes* are kept.
- `pipeline/test/amplitudescreen.test.mjs`: the deploy-units case hardcoded `100×6×1 = 600`, a literal it
  did not own — the same bare-pin class flagged on `capeff-digest.test.mjs`. It now expresses the bound
  via the constant, exercises BOTH the buy-limit and vol-share legs so the three-way `min()` still has to
  choose, and pins the wiring (`AMP_WINDOWS_PER_DAY === ACTIONABLE_WINDOWS_PER_DAY`) plus the value
  loudly, so a future cadence change is a deliberate visible edit rather than a silent drift.

**Honesty (rule 4).** `ACTIONABLE_WINDOWS_PER_DAY` is a PLACEHOLDER set from Ben's judgment, n≈0 — not a
measured cadence. And a carried warning now pinned in the module header: `MIN_GPD` moved 500k→250k as a
**rescale**, not a re-derivation. The haircut is up to 3× while the floor moved 2×, so the attention floor
currently sits ~1.5× tighter in effective terms than it did pre-haircut. Whether that over-binds is
measurable and unmeasured; if the cadence moves again, re-derive the floor rather than scaling it.


### 0.71.3 — the reach basis flips back to full-window, and the stale bump is capped at caution (2026-08-09)

Two reach changes off the same forward-scoring pass (n=6,016 ask-reach rows replayed against a real 8h
outcome from the 5m archive; base rate P(reached) = 40.3%).

**1 — the fold basis: recent-3 → FULL WINDOW.** RB-3 (2026-08-04) put the fold PRICE and the `pFill`
printed beside it both on recent-3, to stop a row contradicting itself. That finding stands and is why
these are a *pair* — but the basis it picked was the wrong one. **Recent-3 is four-valued**: at n=3 the
fraction can only be 0, ⅓, ⅔ or 1, so a single night's print swings the fold by a third of its range.
Forward-scoring says the longer window is what carries information — within-item (composition cancelled)
a higher full-window reach fraction printed **9.8pp** more often, 78 items vs 36, **p=0.0001**.

Both call sites in `js/estimators/pair.mjs` move together (`reachRead`'s `frac` and the `pFill` beside it);
moving one alone would recreate RB-3's bug mirrored, and a new test pins them together. **This retires a
standing caveat**: display and rank were deliberately different numbers under RB-3 and now agree, so the
`P(ask)~`-vs-`P~` explanation is gone rather than reworded. Freshness is **shown, not discarded** — the
`0/3 · 12/14` token is unchanged and `read-window-range`'s `fold:` line still prints both, with the
primary/parenthetical order inverted (full window leads, recent-3 in parentheses on divergence). The
label `recency-fold` is renamed **`reach-fold`** everywhere it reached stdout — as shipped it would have
been a lie.

⚠ **Two display surfaces did NOT flip**: the `--digest` reach ✓/✗ column (`digestReachFrac`) and
`watch-positions`' size-relief note. They are now the only recent-preferring sites and they disagree with
both the fold and the rank. Left alone **deliberately and flagged**, not swept along — the digest column
drives a triage verdict (`sell unreliable`) on its own and deserves its own measurement. The `DO NOT FIX
THIS BACK` comment at the digest is updated to say so; its old claim that "every DISPLAY surface is
recent-preferring" was true when written and is not any more.

**2 — the RC1 stale-optimistic bump is capped at caution** (was pass→caution *and* caution→reject).
Measured both halves separately:

| | finding |
| --- | --- |
| does `staleOptimistic` carry signal at matched reach fraction? | **yes, weakly** — stale rows print −4.0pp less often (frac-weighted; −6.6pp and −8.8pp in the 0.2–0.3 and 0.3–0.4 bands, but 0.4–0.5 reverses +9.1pp). Flag KEPT. |
| did the reject arm earn it? | **no** — the rows this bump pushed caution→reject (n=676 scored) still printed their level **43.3%** of the time within 8h, *above* the 40.3% base rate. |

"Never reachable" is the wrong label for a level that prints on nearly half of scored windows, and a ~4pp
effect cannot carry a tier that declares a level out of range. Keeping pass→caution matters separately,
for **visibility**: the screen renders a reach reason only via `flags()` (non-pass) or `informFlags()`
(gatedStatus set), so a stale row demoted all the way to `pass` would warn *nowhere*. The bump is what
surfaces it. `staleTail` now rides on both reason branches as a belt-and-braces guard.

**`REACH_CAUTION_FRAC` was NOT retuned — and that is the finding.** The plan was 0.5 → 0.2. The threshold
curve says no cut point earns much: base miss rate 60.0%; moving to 0.2 buys precision 60.0% → 64.6%
while recall falls to 62.7%; 0.1 and 0.15 are no better (~5pp is the ceiling anywhere in the range). The
underlying signal is real but **continuous** (the +9.8pp within-item result above), and a continuous weak
signal belongs in the rank as a continuous term — which is exactly where it already is, `askReachFactor`
scaling P(fill) smoothly. The honest read is that the caution *tier* is decoration and the rank *term* is
where reach does its work. That is now written into `reachValidator`'s header so the constant does not get
"tuned" later in expectation of a win.

**Honesty (rule 4).** `reached ≠ filled` — no fills-to-basis join exists, so every number here is scored
against PRINTS and is an upper bound on filling; the bias is identical across arms, so the comparisons
hold and the absolute rates do not. The basis flip is a resolution + discrimination argument, not proof
that full-window predicts a FILL better. Bid-side reach is still never logged (0 of 95,243 rows), so all
6,016 scored rows are ask-side. `APP_VERSION` 0.71.2 → **0.71.3** (`js/validate.mjs`, `js/estimators/*`
are app-imported). `/scan` → 1.96, `/morning` → 1.17. Reconciled: `docs/MARKET-ANALYSIS.md`,
`docs/SIGNAL-AUDIT.md`, `docs/GLOSSARY.md`, `README.md`, both skills, and the RB-5 digest comment.
108 suites + 5 CI guards green.

### The value knife-GATE becomes a WATCH demotion — the premise measured backwards (2026-08-08)

`trajectory` had `mode:'gate'` in the `value` flip-niche since 2026-07-09, on the thesis *"buy the base,
never the knife"* plus an asymmetry argument: a multi-week hold makes buying a knife cost more than
missing one. Forward-scoring it over 71 days of 1h archive says the sign is wrong.

| 28d horizon | excess return | p |
| --- | --- | --- |
| `knife` | **+4.08%** | 0.001 |
| `rising` (passed freely) | **−7.28%** | 0.001 |

`declPct` — the classifier's own knob — is dose-response monotone the *wrong* way (−3.11% → +4.25%).
The asymmetry premise fails specifically: it needs the left tail to grow faster than the right, and it
does not — extra downside **−0.78pp** against **+2.68pp** of extra upside (P(ret ≤ −10%) 25.6% vs 21.0%;
P(ret ≥ +10%) 22.5% vs 14.6%). Among the 200 value-board items it reverses outright (knife median
+0.29% vs rest −3.53%).

**The classifier is not broken.** It separates forward outcomes cleanly; what it predicts at a multi-week
horizon is short-horizon **reversal**, and the gate was rejecting the favourable end of it. Knives *are*
more volatile — that part was never wrong — but priced this way that is a **sizing** fact, not an
**exclusion** one.

**The change.** `{ key: 'trajectory', mode: 'inform' }` in the value spec, and `renderValueMode` now
tier-demotes a would-reject knife **BUY-NOW → WATCH**, mirroring the `value-amplitude` demotion beside
it. Only `reject` demotes — `elevated` is a would-caution timing flag that already prints via
`informFlags`, and demoting on it too would quietly re-tighten the board the measurement just loosened.
The §F footer says `demoted N trajectory-knife to WATCH: …` (was `dropped …`), so the audit trail
survives. Live verification on the value board: **6 knife rows surfaced, 2 demoted** (Bolt of canvas,
Lead bar); under the old gate all 6 would have vanished and `shown` would have been 25 instead of 31.

**Why demote rather than keep the gate.** It was the only validator in the stack that dropped rows, and
a gate that drops rows destroys the evidence that would judge it — the same censoring that invalidated
two floor claims this week. Demoting is what *makes the question answerable*. Closing that loop needed
one more fix: value rows never carried a `validators` field, so the value niche was the one surface
whose validator findings left no ledger trace. `validators: leanValidators(vres)` is now written, and
`leanValidators` keeps inform findings that would have gated — so demoted knives accrue exactly the
track record the gate was destroying. Verified: 6 knife rows now land as `VALUE-WATCH` with their
finding attached.

**Honesty (rule 4).** 71 days is **one regime** — if momentum replaces reversal these signs flip, and a
demotion is the cheapest version of this change to be wrong about. The case that actually costs money is
untested: post-update **gear** dumps (fang/hydra/virtus) are a handful of events invisible at n=1,780
knife cells and need an event study, not a shape gate. The ≥100k tier is the one place the old premise
nearly holds (P(ret ≤ −20%) 16.4% vs 10.1% at 28d) — the natural place to look if this is revisited.
`reached ≠ filled` applies throughout. Also note what the demotion leaves behind: **`floor` R3 is now
the only path by which any validator drops a row**, and it is itself unmeasurable for the same reason.

**No `APP_VERSION` bump** — no app module imports `js/flip-niches.mjs` (the value niche is console-only,
no app tab), and the screen change is pipeline stdout. `/scan` skill → `version: 1.95`. Reconciled:
`docs/MARKET-ANALYSIS.md` (validator table + rollout line), `docs/LORE.md`, `.claude/skills/scan/SKILL.md`,
and the regression guard in `pipeline/test/flip-niches.test.mjs` — which now pins trajectory as inform
everywhere and separately asserts the demotion must not *silence* it. 108 suites pass.

### floorValidator retuned — the F1/P6 study its own header asked for, finally run (2026-08-08, pipeline-only — NO APP_VERSION)

`floorValidator`'s header had carried a standing request since P3:

> *VALIDATE (F1/P6): the walk-forward loss rate of buying at N typical-swings above the durable floor vs
> the base rate — the point at which "elevated above support" actually predicts a bleed.*

Run at last. 4,121 band/churn firings forward-scored against the 5m archive, drawdown measured below the
buy over 48h and expressed in each item's OWN typical-swing units (recoverable per row as
`(level − floor) / ranges`, since the reason string carries all three):

| `ranges` | n | med drawdown | med drawdown (swings) | P(DD ≥ 1 swing) | P(hit named floor) | med 7d return |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1.00–1.25 | 1,734 | 2.65% | 0.34 | 9.6% | 7.4% | +0.26% |
| 1.25–1.50 | 1,075 | 2.80% | 0.37 | 16.2% | 6.3% | +1.35% |
| 1.50–2.00 | 1,227 | 4.38% | 0.58 | 30.5% | 8.5% | −0.27% |

**`ranges` carries real information** — monotonic, Spearman ρ 0.151 over n=4,121, and it survives item
composition (each item split at its OWN median `ranges`: +7.0pp in the validator's direction, 28 items vs
15, p=0.066). This is the opposite finding to dip-posture below, and worth stating plainly: an earlier
pass of mine tested whether the proposed *round trip* completed and concluded "no discrimination, p=0.77".
That was the wrong instrument — floor makes a claim about downside, not about round trips.

**Effect size corrected (2026-08-08 re-measure) — the table above overstates it ~2×.** The swing-unit
outcome shares terms with the `ranges` bucketing (both divide by the same `typicalSwing` off the same
level), so part of the 9.6→30.5 spread is mechanical. Re-scored with the threshold **fixed in percent**
(8% depth, so `ranges` cannot enter the outcome) and outlier-resistant depth statistics (n=4,079 windows,
median 221 5m buckets each): P(depth ≥ 8%) rises 12.9%→15.3%→23.9% on the raw minimum and
10.2%→11.7%→18.6% on the 3rd-lowest bucket — an honest dose-response of **~8–11pp**, not ~21pp. Still
monotonic on every statistic, and 0.0% of windows show the junk-print signature (min < 0.5× the q02 depth
level), so it is not archive noise. The 1.5 line survives the re-measure: P(depth ≥ 8%) 10.8% below it vs
18.6% at/above (3rd-lowest statistic).

**But it predicts DRAWDOWN, not LOSS.** Median 7-day return is flat across every bucket (+0.26% / +1.35%
/ −0.27%). Buying elevated means you will probably see red before green; it does not mean you lose. The
header now says so explicitly so nobody restates it as a bleed prediction.

**Three changes:**

- **`FLOOR_CAUTION_RANGES` 1.0 → 1.5.** The separation concentrates at ~1.5: the 1.0–1.5 band carries
  P(DD ≥ 1 swing) of 12.0% against 29.8% above it (10.8% vs 18.6% on the fixed-8% robust statistic).
  Moving the line is a **precision/recall trade, not a free win** (corrected 2026-08-08 — this entry
  originally said it "keeps essentially all the signal", which is false): it silences **69.6% of all
  firings** (2,867 of 4,121) and with them **48.0% of the real DD ≥ 1-swing events** — recall kept 52.0%,
  precision improved 17.4% → 29.8%. Accepted deliberately: floor is caution-only in the ledger, and a
  flag firing on 2/3 of the board was wallpaper. This changes what is *flagged*, not what is *admitted*.
- **The reason no longer claims "not near durable support".** The floor it names prints only 6–8.5% of the
  time within 48h, non-monotonically — the DISTANCE carries the information, the DESTINATION does not. It
  now states the measured consequence, scaled per item: `elevated entry: expect a dip below it first
  (median 0.6× swing ≈ 69 gp)`. The 0.6 multiplier is a labelled population median; the gp figure comes
  from that item's own `typicalSwing`, so it is never a flat percentage laundered into a per-item forecast.
- **`FLOOR_REJECT_RANGES` left at 2.0 — and (corrected 2026-08-08) it is UNMEASURED there, not "inert".**
  This entry originally said "nothing in 35 days of band/churn exceeded 2.0, so the tier never fired" —
  that was circular: floor runs `mode:'gate'` in band/churn and a reject row is `continue`d out of
  `screen-flip-niches.mjs` *before* it reaches the suggestions ledger, so the ledger cannot contain a
  band/churn row above 2.0 **by construction** (the distribution shows the wall: a dense 1.95–2.00
  shoulder, then a hard zero). The 14 ledgered floor rejects all came from surfaces that don't drop
  (13 via quote-items, 1 via scalp-inform; 3 of the 14 are R3 escalations at ranges 1.13–1.33). Items do
  exceed 2.0 in the wild — the screen's own `rejected:` footer names them. The tier has no outcome
  evidence either way; lowering it would drop more rows on an unmeasured tier.

**R3 trend escalation: UNMEASURABLE from the ledger — its own escalation censors its arm** (corrected
2026-08-08; originally labelled "unsupported, pointing the opposite way", which was a composition
artifact). falling + already-caution ⇒ reject ⇒ dropped before logging, so the ledgered falling-note arm
is only the borderline pass→caution band — `ranges` [0.75, 1.00], median 0.87 — while the plain-caution
comparison group sits at 1.00+, median 1.30; ranges-matched there are **zero** overlapping rows. The old
8.3%-vs-17.6% comparison was lower-elevation rows vs higher-elevation rows. The rule stands unmeasured
(neither supported nor falsified); it is still the only path by which floor drops rows, and a real
measurement needs a replay with the escalation disabled, not the ledger.

Tests: the R3 fixtures were pinned to absolute `ranges` values (1150/1080 = 1.5/0.8) and silently changed
tier when the constant moved — they now DERIVE their levels from `FLOOR_CAUTION_RANGES`, with a comment
saying why, plus a new case pinning that the silenced 1.0–1.5 band passes. Ripple (2026-08-08 hardening
pass): the caution-footer `NEAR_REJECT` midpoint in `screen-flip-niches.mjs` derives from the two
constants and silently moved 1.5 → 1.75 with the retune (fewer cautions get their own footer line, more
collapse into the marginal tail) — accepted, now documented at the derivation site; the "1.0×–2.0× band
by construction" comment there was reconciled to 1.5×–2.0×. Reconciled `docs/MARKET-ANALYSIS.md`,
`docs/SIGNAL-AUDIT.md` (its "validated?" column for floor goes ❌ → ⚠️-with-the-study), `PLAN.md` Discovered.

**Honesty.** `avgLowPrice` is a 5m average, so intra-bucket wicks are smoothed and these drawdowns are if
anything UNDERSTATED — bias identical across buckets, so the curve holds. The within-item test is p=0.066,
marginal. 7-day returns use a shorter effective sample (the horizon must close). `FLOOR_REJECT_RANGES`,
`FLOOR_TREND_BORDERLINE_FRAC` and every `termstructure.mjs` constant remain uncalibrated placeholders.

### DP1 reframed — dip-posture's "the bid likely misses" claim was falsified and removed (2026-08-08, pipeline-only — NO APP_VERSION)

**The first validator in this repo to be forward-scored against outcomes, and it failed.**
`dipPostureValidator` fired **7,886** times in 35 days telling us a reverting dip's resting bid
*"likely misses — cross @ X or pass"*. Measured against the 5m archive, that is backwards.

**Method.** Every band/churn suggestion was replayed through `recentDirection` at its own timestamp
(the ledger only logs the caution — a genuine `falling`/`flat` pass is never written, so "didn't fire"
conflated *falling dip* with *not a dip* and there was no usable control until the replay). The replay
is faithful: **84.9%** of real firings reconstruct as `reverting`, vs 19.8% of non-firings. A resting
bid at the level the validator itself quotes was then scored for whether it was reached. Dip rows, n=5,535:

| direction | n | 1h | 8h | 24h |
| --- | ---: | ---: | ---: | ---: |
| `falling` — *"fills as it drops"* | 2,232 | 64.1% | **82.6%** | 89.3% |
| `flat` — *"viable"* | 360 | 68.6% | 86.7% | 93.6% |
| `reverting` — *"likely misses"* | 2,943 | 67.9% | **85.7%** | 92.2% |

The arm it warned about is reached **more** often than the *falling* arm it blessed, at every horizon —
but (corrected 2026-08-08) only against falling: `flat` is *also* blessed, and flat beats reverting at
every horizon (86.7% vs 85.7% @8h). The honest claim is "reverting ≈ the blessed arms", not "beats them".
The within-item paired test (+4.9pp, 38 items vs 22, p=0.052) used a ±2pp dead band that discarded 9
near-tied items; the strict sign test is 39 vs 26, **p=0.136** — suggestive, not significant.

**The bug.** The level it names is `quickBuy` — the **live instasell**, which rises with the bounce.
In **92.4%** of firings the quoted bid sat *above* the low it was warning about (median **+1.24%**). It
was warning that price ran away from a level it wasn't recommending you bid at; the bid is at the
market, not stranded at the pre-bounce low. This also explains why `falling` scores worst — there
`quickBuy` really is pinned at a fresh 3h low, so a fill needs price to revisit it.

**What it cost.** Crossing paid a median **2.83%** spread (p25–p75 1.81–4.21%), and **61.4%** of firings
fell through to *"cross unprofitable — pass"* — skip a bid that was in fact reached ~86% of the time
within 8h. Both branches were wrong in the same direction: pay up, or walk away.

**The change.** The reverting branch now reports **entry quality** — `past the bottom — bounced +X% off
the 3h low L ~Nmin ago; the bid @ B is Y% above/below that low — still Z% under the 24h avg. Entry
quality, NOT a fill risk`. No fill-probability claim, no cross-or-pass recommendation. `crossNet` stays
in `evidence` as data but is never surfaced. The `falling` branch lost its "fills as it drops" promise
for the same reason. Sign-aware wording covers the ~3.6% below-the-low tail — the one case where the
original rest-a-bid mechanic would apply. (Corrected 2026-08-08: an earlier draft of this entry called
that mechanic "level-matched confirmed" off a 74.9%-vs-44.2% @8h split scored at each row's own 3h low.
It does not survive a control — at a *fixed* offset below live the sign REVERSES (falling 46.1/35.3/21.5%
vs reverting 60.7/48.1/31.4% at 0.5/1/2% under), because `recentDirection` is **defined** by where live
sits relative to the low, so direction and level are the same variable and the question has no
unconfounded form. The mechanic is **UNRESOLVED**; what was falsified is the claim at `quickBuy`, the
level actually quoted. See the `GEOMETRY TRAP` note in `js/quotecore.js`.)

Status stays `caution` and the never-reject invariant is untouched, so nothing changes about what is
admitted — this validator gated nothing before and gates nothing now. Doctrine home rewritten with the
full measurement: the `MEASURED` block in `recentDirection`'s header (`js/quotecore.js`). Reconciled:
`js/validate.mjs`, `js/flip-niches.mjs`, `docs/MARKET-ANALYSIS.md`, `docs/SIGNAL-AUDIT.md`. A regression
guard in `pipeline/test/dipposture.test.mjs` fails if `misses`/`cross`/`— pass` return to the reason.

**No `APP_VERSION` bump** — same rationale as the original DP1 entry: `js/validate.mjs` ships to the
browser (`js/trends.js` imports `reachValidator`/`floorValidator`/`trajectoryValidator` from it) but the
app never calls `dipPostureValidator`, and the `js/quotecore.js` + `js/flip-niches.mjs` edits are
comment-only. No deployed-app behaviour changed.

**Honesty.** Reached ≠ filled: `avgLow ≤ bid` means trades *printed* at or below the level, not that the
bid cleared, so absolute rates are an upper bound — the bias is identical across arms, so the comparison
holds but the levels don't. `avgLow24` is reconstructed from the 5m archive, not the live 24h endpoint.
The paired test is p=0.052 only under a ±2pp dead band (strict sign test p=0.136 — not significant).
The direction thresholds themselves (`DIR_REVERT_PCT` et al) are still uncalibrated placeholders — this
falsified the *policy at the quoted level*; the *read* itself is neither confirmed nor refuted, and the
geometry note above explains why no clean test of it exists.

### Correction — `5019f4e` misdescribed its own diff, and quietly landed the July ledger rotation (2026-08-08)

`5019f4e` ("AF5b/D4 follow-up: the archive-regime banner was suppressed by the quiet default — and
backfill the pre-marker ledger rows") is wrong about itself in two ways. Both verified against the
committed tree, not the working copy:

- **Marked rows: 761, not 644.** The commit message's count was taken *before* the verification run
  that followed it, which added a further 117 rows (07:49–07:50Z). Counted on the commit as landed:
  `params.archiveRegime === true` on **761** of 10,661 rows.
- **It landed the SR1 monthly rotation on `main`, unmentioned.** The message says "line count preserved
  (10,422 → 10,422)", which described the local working tree. Tracked `suggestions.jsonl` actually went
  **82,498 → 10,661 lines** in that commit — this is where the rotation first reached `main`, bundled
  into a banner fix.

**No data was lost and no policy was breached.** All 82,498 pre-rotation lines survive byte-identical
across `pipeline/suggestions-archive/suggestions-2026-07.jsonl` ∪ the new active file (0 missing), every
committed line parses, and the 406 backfilled rows match the three claimed run timestamps exactly.
Rotation-to-local-only is Ben's documented 2026-08-07 ruling. The defect is the commit of record being
inaccurate about a 72k-line deletion — and that the removed rows now live on one disk only.

Found by the second adversarial pass on the night's shipped code.

### amplitudeProxy served a STALE "recent-5" for two-thirds of every month (pipeline-only, 2026-08-08)

**The bug.** `amplitudeProxy` bucketed the 6h archive by an UNPADDED local day key —
`${y}-${m+1}-${d}` — then took `keys.sort().slice(-recentDays)`, with an inline comment asserting
that "YYYY-M-D lexical is monotone within a year". It is not. `"2026-8-14" < "2026-8-4"` because
`"1" < "4"`, so once a month reaches day 10 the sort puts the SINGLE-DIGIT days at the tail and
`slice(-5)` returns days 5–9 while days 10–14 are the actual newest. At the month boundary it is
worse and total: `"2026-10-11" < "2026-9-30"`, so **no October day can enter the tail while any
September day remains**.

**Why it mattered.** The proxy's only consumer is `gateAmplitudeCandidates`
(`pipeline/lib/signal/gatecandidates.mjs:355`) — Stage-1 fetch-pool selection, gated on
`AMP_STAGE1_MIN_PCT`. A stale recent-5 means an item that only *just* started oscillating is admitted
late or missed entirely, and one that has gone quiet lingers in the pool. Silent in both directions:
the proxy still returns a plausible number, just computed on days up to a week old.

**Dormancy is why it survived.** The defect is invisible for the first nine days of any month, when
every key is single-digit and lexical order happens to equal chronological order. It was found on
2026-08-08 — two days before it would have re-activated.

**The fix.** Zero-pad the key (`pad2`), matching what `windowStats`' `dayKey`
(`js/windowread.mjs:17-21`) already did correctly; the proxy had rolled its own. The false
monotonicity comment is replaced with the counterexamples. Regression test in
`pipeline/test/amplitudescreen.test.mjs` pins both the day-of-month and the cross-month case, and
was verified to FAIL against the unpadded key (0.01 where 0.08 is correct) rather than pass
tautologically.

**Found by** the adversarial pass commissioned on PLAN-BOTH-LEG-ENTRY — which had claimed three
defects in this same file and missed the one unambiguous bug in it. No `APP_VERSION` bump: no
deployed-app module imports `js/amplitudescreen.mjs`.

### AB1–AB3 — an ask price that comes from a MEASURED fill rate, not a median (PLAN-ASK-BACKTEST, pipeline-only, 2026-08-08)

**The problem.** Every "where do I list this?" read the tooling offers is a LEVEL, not a fill
probability. `windowread`'s headline — *"ASK side — reached on ~50% of days: X"* — is the median of the
14 daily highs, so its 50% is true by construction: a median cannot carry information about its own
quantile. The depth read documents itself as a conservative floor. The amplitude board's reach column is
pinned at the same median quantile and prints `7/14` on every row. None of them answer the question Ben
actually asked, which is *"what price fills on x% of days?"*

**What shipped — three pieces, none of them wired to a live surface.**

**AB1, `pipeline/lib/market/printed-at.mjs`** — the pure atom. `printedAt(series, {mid, premium,
horizon, from})` → did any bucket in the horizon print `avgHighPrice ≥ mid × (1+premium)`, plus the
observed max. No fetch, no archive handle, no clock. Three decisions are load-bearing:

- **`mid` is an INPUT and is never derived inside.** Measured cost of getting the base wrong, same
  items at +2%/3d: pinned base 80.5% · VWAP 80.1% · instasell-side **93.4%** · 72h window 78.0% ·
  last-print 73.3%. Volume-weighting is a no-op; base SIDE and WINDOW are worth 5–15pp. A module that
  picked its own mid would hand every consumer a silent ±10pp bias, so the pinned definition is enforced
  at the CALL SITE and visible in every caller's diff.
- **`printed` is TRISTATE.** `null` (not `false`) when no bucket is archived in the window. An
  unarchived bucket can never print, so scoring missing coverage as a miss mechanically depresses every
  level the surface reports; the builder drops those observations instead.
- **a `ts`-shaped archive row THROWS.** The archive stores `ts`, every consumer keys on `timestamp` —
  fed raw, the rows are silently filtered out and the answer is a confident "never printed". That is the
  exact failure `archive-series.mjs` exists to prevent, and here it is a programming error, so it is loud.

**AB2, `pipeline/commands/build-fill-surface.mjs` + `pipeline/lib/market/fill-surface.mjs`** — the
offline builder and its keying layer. Sweeps items × reference windows × a premium grid against the
Tier-1 archive (`open(undefined,{readonly:true})` only) and emits the versioned
`pipeline/.cache/fill-surface.json`, keyed **premium × price tier × volatility band × horizon**. Why
each key: premium over MID because premium over our own BID conflates ask greed with entry quality
(the same order reads +5.84% over Ben's Masori buy and +1.59% over market mid); PRICE TIER because
omitting it overstates big-ticket fill by ~30pp; VOLATILITY (not trade frequency) because conditioning
on volatility collapses the frequency effect from 25.6pp to 2.8–8.5pp while volatility alone spans
19.1%→77.6%. The premium is set on a GRID rather than read back off our own quotes — reading back our
own asks is what made the earlier 91.5% study self-fulfilling. CIs are an **item-cluster bootstrap**,
because outcomes are item-dominated (within-item variance share 0.648) and an i.i.d. interval would be
several times too narrow.

**AB3, `askAtFillRate(item, {targetP, horizon})`** — the inversion, and the lever pointed the right way
round: you name the confidence, the surface names the price. **It refuses rather than extrapolates** —
nine paths, all fixture-pinned: no surface, no pinned mid, no volatility, no density, a sparse ITEM (the
surface describes dense items only), a sparse CELL, an unbuilt horizon, a bad target, and a target the
measured grid cannot reach. A hit at the top of the grid returns `capped: true` rather than a fabricated
higher premium.

**The measured run.** 1h grain, 6 windows across the archive's 71 days, 4,034 candidates → **13,721
observations over 2,528 dense items**. Pooled 3-day: +0.5% **88.7%** · +1% 84.8% · +2% **77.4%** · +3%
70.4% · +5% 60.2% · +8% **49.7%**, against the 5m-based reference 91.1/87.5/79.9/73.4/61.0/49.6 — within
3pp everywhere and converging to zero at +8%, exactly the shape 1h smoothing predicts. The ~30pp
price-tier claim reproduces at **32.2pp** (pooled 77.4% vs `≥10m` 45.2% at +2%). A rebuild 7 hours later,
with all six windows shifted, moved every level ≤0.4pp.

**Four things the build corrected in the plan** (recorded as §11 of `plans/PLAN-ASK-BACKTEST.md`):
the plan's `pct = 0.9` "near-certain and cheap" lever value **barely exists** on the measured grid — only
5 of 144 cells clear 90% and all five are `<100k` mid/high-volatility cells, while `≥10m × lowVol` tops
out at **74.7%** even at +0.5%, so 90% is correctly refused for every big-ticket item (usable range there
is ~0.3–0.75); the "item axis separates nothing below 1%" constraint was imported
from the FREQUENCY axis and is false for volatility (82.4% vs 92.3% at +0.5%) though still not usable
there, because `relStd` measuring "does it move 0.5%" makes the split definitional rather than
predictive; and the `≥10m` tier is unbounded above, so a 1.4b item is scored on the same cell as a 27m
one — out of calibrated range above ~100m until the archive supports another tier.

**Honest limits, unchanged and not softened.** This is the PRINT proxy: `avgHighPrice ≥ P` proves buyers
paid ≥P, not that *your* ask was taken. For a 1-unit lot it is a conservative lower bound; it says
nothing safe about size, and the flow check (AB4) does not exist yet. No spike guard (AB5) yet either.
One market period, one grain, one mid definition. 144 cells means every dense sub-100k low-volatility
item gets the same answer — that is the resolution of the data, not a placeholder for per-item
calibration. **Nothing live reads any of this**; AB7 is the console-only INFORM surfacing chunk and
AB8/AB9 gate any promotion to a default ask basis.

**One finding the build produced that the plan did not anticipate.** §10/m1 published a ±2–3pp level
uncertainty; that is the POOLED figure and it does not transfer to a keyed cell. Across the 144 cells the
**median window spread is 18.4pp against a median bootstrap CI width of 8.5pp** — the uncertainty an
item-cluster bootstrap cannot see is usually the LARGER one, and it is what binds. `≥10m × lowVol × +2%`
(n=576 over 115 items, clearing every density floor) reads 44.6% with a ±4pp CI and a per-window range of
**29.8% → 60.4%**. So `askAtFillRate` returns `windowSpread` and, whenever it beats the CI, leads with it:
*"this cell's level moved 26pp across the 6 reference windows — WIDER than the ±4pp bootstrap CI."*
Nothing downstream may quote the CI alone. Two independent full builds 7 hours apart still agreed to
≤0.4pp, so this is about a single cell's sensitivity to WHICH windows were sampled, not instability in the
surface as a whole.

**Perf note.** The obvious per-item read took 22 minutes; `observations` is `WITHOUT ROWID` on
`(grain, ts, itemId)`, so a per-item query does one random PK seek per row (~7M seeks into a multi-GB
B-tree). One bulk `ts BETWEEN` range scan per reference window is contiguous and takes **6 seconds** for
identical numbers.

### The durable-floor caution stops being wallpaper — a COMPOSITION, not a fourth implementation (0.71.2, 2026-08-06)
**The failure.** Snape grass was bought 13,000 @ 1,051 four days into a spike. `floorValidator` cautioned
it on **three consecutive passes** with a rising multiple — "buy 1052 is **1.68×** typical swing above the
28d floor 960 — not near durable support", then 1.70×, then 1.76× — alongside grade **D** and a 2/14 sell
leg. It was correct. Three other surfaces simultaneously endorsed the buy: `fcTrack` ("floor rising +29/d ·
healthy-trend · live at the FLOOR"), the soft-buy cue (`@floor · ▲ favorable — dip in uptrend`), and the
WATCH-CLOSELY label ("spike on RISING lows — healthy reprice, **more holdable than froth**"). All three
measure a **5-day** window that sat *entirely inside the spike* — the floor "rose" precisely BECAUSE the
item spiked. Break-even (1,073) ended up above the pre-spike daily-HIGH range (976–1,038), so a full
round-trip left no profitable exit at all.

**The audit that shaped the fix.** Ben's constraint was explicit: *don't run the same check in several
places and interpret it disjointedly.* Auditing the producers showed **no duplication** — LEVEL (`floorValidator`
28d, `basePosition` 14d) and SHAPE (`floorCeilingTrack` 5d, `phase()`, `trajectoryValidator`,
`oscillationVsKnife`) are already cleanly separated, and `js/validate.mjs` says so in its own header. The
defect was a **consumer reading only one side**: `softBuyFloorCue` took `fc` (shape) and nothing else.

**A — compose, don't re-derive.** New `durableFloorRead(vres)` in `js/validate.mjs` extracts
`floorValidator`'s verdict in one canonical shape; `softBuyRead`/`softBuyFloorCue` take it as `durable` and
emit a new cue, `▽ caution — dip into an UNPROVEN base, not near durable support (N× swing over the 28d
floor)`, when the 5d floor is rising but the 28d check cautions/rejects. **No threshold, lookback or swing
math is re-derived** — the whole policy (`FLOOR_CAUTION_RANGES`, `FLOOR_REJECT_RANGES`, the recent-trend
tightening) stays in its one home. The dependency direction forces this shape anyway: `validate.mjs` imports
`windowread.mjs`, so the caller hands the verdict down. Absent `durable` ⇒ byte-identical old behaviour.

**B — the caution rides the ROW.** A `⚠1.7×floor` Probes token now sits in the same cell as `⬇DIP`/`📈froth`/`⚓`,
so it travels with the row a reader is actually looking at instead of into a footer.

**C — bucket, don't sort.** Ben's question was "severe at the top or the bottom?", and the honest answer is
that ordering fourteen identically-formatted lines only picks which you read first. Every floor caution lives
in the 1.0×–2.0× band by construction (above `FLOOR_REJECT_RANGES` the row is already a hard `rejected:`), so
the split is NEAR-REJECT vs marginal, at the **midpoint of the existing band** — derived from the two
constants that own the policy, not a new placeholder. Live effect: **14 flat lines → 2 named + 1 collapsed
line naming 7**. Nothing dropped; every name still prints.

**D — the spike label stops endorsing.** "More holdable than froth" was unearned: rising lows in a spike's
first days is near-tautological, because the spike is what lifted them. It now reads "better than froth, but
the base is UNPROVEN: check the level against durable support (the ⚠N×floor probe)" — saying what the
classifier knows and deferring to the check that owns the rest, rather than becoming a fifth place that
re-derives it.

**Honesty (rule 4).** No threshold was tuned and no new constant introduced; this is a wiring + salience
change over checks that already existed and were already right. It does not make the floor read more
accurate — it stops three shape-only signals talking over it. Verified live: two digest rows that previously
read `▲ favorable` now correctly read the unproven-base cue. Note the positions surface still shows
`▲ favorable` for Snape grass **and that is correct** — the held-lot validator scores *adding* at 985, which
genuinely is near the 960 floor; the error was the entry at 1,051, which is the level the cue now catches.

### The forecast's refusals were FAIL-OPEN, and the verification trio was the one surface calling them blind (0.71.1, 2026-08-06)
**The failure.** Snape grass was held 13,000 @ 1,051 (BE 1,073) through a textbook post-spike decay.
Across a full day the `read-window-range.mjs` trio — the surface the market-read doctrine makes
MANDATORY before quoting any price — printed a drift-adjusted exit projection that marched
`peak ~1,090 → ~1,062 → ~1,033 → ~1,024`, and it was quoted as decision evidence on a 13.66m position.
It should never have printed at all.

**Why.** `diurnalForecast` (`js/forecast.mjs`) opens with three refusals: `unreliable-quote`
(`ctx.reliable === false`), `post-shock-shape` (`ctx.phase` 'spike'|'decay' — its own comment reads
*"a post-SHOCK shape is not the recurring shape — refuse to project it"*), and `band-violation-live`
(`ctx.mom` 'breakdown'|'breakup'). Every one is **fail-open by construction**: `ctx.phase === 'spike'`
is simply `false` when the caller never passed `phase`. An audit of all six call sites found
`screen-flip-niches.mjs` (×2) and `quote-items.mjs` (×2) passing `phase`/`mom`/`reliable`, and
`read-window-range.mjs` (×2) passing only `liveLo`/`liveHi` — so on the trio all three refusals were
dead. Snape grass is classified `spike`; the guard existed, matched the case exactly, and could not fire.
The defect was invisible precisely because the surfaces agreed in FORMAT while disagreeing in RIGOUR.

**The fix, three parts.**
- **P2 — the call sites.** `read-window-range.mjs` now computes `phase(series)` once off the 1h series
  already in hand (`js/quotecore.js`, zero new fetch) and threads it into both `driftExitFrom` ctx
  objects. Verified live: Snape grass's drift clause is now correctly ABSENT (refused as
  `post-shock-shape`) while Soul rune's still prints — no regression on a normal-shape item.
- **P1 — fail-closed VISIBILITY, not fail-closed behaviour.** `diurnalForecast` now returns
  `guardsUnchecked` naming which guard inputs the caller omitted, `driftAdjustedExit` passes it
  through, and `formatFloorCeiling` renders `⚠ guards unchecked: reliable/mom` inline on the drift
  clause. Deliberately NOT a refusal — refusing on a missing field would break every honest degrade
  path; the point is that a blind projection can never again read identically to a checked one.
  `phase: 'unknown'` counts as CHECKED (the classifier ran and couldn't tell — a different, honest
  statement from "nobody asked").
- **P3 — the CI pin.** New `pipeline/ci/check-forecast-guards.mjs` fails the build if any
  `diurnalForecast(`/`driftExitFrom(` call region lacks `phase`. Wired into `checks.yml`. It
  immediately earned its keep: beyond the two known sites it flagged `js/estimators/pair.mjs` and
  `js/trends.js`, both of which turned out to pass a prepared ctx — which is why the checker resolves
  one level (a `...spread` or a bare `ctx` param built as `ctx: { … phase … }`) and strips comment
  bodies offset-preservingly. A negative test (blanking `guardCtx`) confirms it is not vacuous.

**What is NOT broken.** The projection MODEL is sound and was not touched: it computes
`baselineNow = liveMid − devMidCur`, backing today's implied day-level out of live via the current
hour's own typical deviation, then re-projects each future hour with that hour's deviation. Its one
real modelling assumption is **zero mean-reversion** — today's gap propagates fully to the projected
peak — which is defensible but **unmeasured**: nothing scores these projections against outcomes, so
`conf med, n≈0` is a placeholder, not a measured confidence. A replay scorer (project as of hour H,
compare to that day's realised extremum, report error and bias by hour and phase) is the open
follow-up and the only thing that will actually answer "is it accurate".

**Honesty (rule 4).** This fixes a KNOWN-INVALID projection rendering. It does not make the valid
ones more accurate — that needs the scorer above. Four new acceptance fixtures in
`pipeline/test/forecast.test.mjs` pin the `guardsUnchecked` contract (blind / fully-guarded /
supplied-but-unknown / partial).

### The deep-book reach misread is now answered in CODE, not prose — the `⊙ avg-bound read` clause (pipeline-only, 2026-08-05)
**The failure.** Verifying scan candidates with the `read-window-range.mjs` trio, an agent read
`--bid 2,888 → touched on 0/14 day(s) · recent 0/3 · placement p0` on **Ruby dragon bolts (e) at
655k units/day** and concluded the bid was dead — skipping an S+ churn row. It made the same call on
Seeking dragon arrow (749.6k/d) and Seeking amethyst arrow (349.5k/d). Ben caught it: *"Just because
a bid touched 0/14 doesn't mean it's unreachable does it? especially on a high volume item."*

**Why the number lies, and lies MORE the deeper the book.** `windowStats` buckets the wiki 1h series
into per-day extrema of `avgLowPrice`/`avgHighPrice` — two layers of smoothing (mean within the hour,
then a per-day extremum over those means). A 1h bucket on a 655k/day book averages tens of thousands
of prints, so its mean sits structurally above the intra-hour minimum, and the gap **grows with
liquidity** (more prints ⇒ tighter mean ⇒ further from the tail). The count is therefore
biased-strict in proportion to depth: near-harmless on a ~180/day big ticket, badly wrong on a
commodity, where a routine patient bid lives exactly below every daily min-of-means.

**Why prose didn't stop it.** The rule already existed in TWO places — `/scan`'s "Above-average is not
a warning sign" bullet (Finding 3, 2026-07-17) and `docs/MARKET-ANALYSIS.md` §4, both carrying the
Soul-rune anchor (397–399 filled on ~20+ real lots against a "reached 1/14, recent 0/3" read). Five
partial code guards each had a hole: RC1's recency split guards a DIFFERENT failure and stayed silent
(both counts were 0, so `recent 0/3` actively *reinforced* the error); `placement`'s "a LOW bid
placement is a deep entry" gloss lived only in a **code header comment**, never in the rendered line;
the 5m-grain sub-line is coverage-gated, typographically subordinate, and itself an average (AC2
measured the 5m-vs-1h gap at a median 0.36–0.56% and documented it as a LOWER BOUND); `reachRelief`
and the AC5/AC6 churn exemption live in the estimator/rank path, not on the validation surface; and
`reachValidator` shares the same substrate with `REACH_REJECT_FRAC = 0`. Same failure shape as the
sync-enforcement (SY1) and incidental-lot gaps — both fixed by moving prose into code.

**The fix.** `avgBoundRead`/`formatAvgBound` in `js/windowread.mjs`, rendered by
`read-window-range.mjs` on every scored `--bid`/`--ask`/`--exit` and — the load-bearing half —
mirrored into the `--json`/`--out` dump as `avgBound`, since the trio's canonical invocation writes
`verify.json` and agents branch on typed fields far more reliably than on prose. The clause names the
averaged basis, the signed gap to the most extreme daily average (to be read against AC2's measured
band), the in-window competing pool, and the bid-side placement gloss.

**ASYMMETRIC BY CONSTRUCTION.** It fires only when the limiting-side `volDay` clears
`REACH_RELIEF_MIN_VOL` (100k — the SAME documented deep/thin boundary `reachRelief` already uses,
whose own header reads *"thin book → the FULL existing discount stands"*; reused, never forked, and
passed in as an opt so `windowread.mjs` stays a leaf) **and** the hit fraction is low. Thin-book
output is byte-identical, so the guard that correctly killed the Osmumten's fang and Masori chaps asks
in the very same session is untouched. That asymmetry is pinned by test in
`pipeline/test/windowread.test.mjs` — it is what stops this fix causing the opposite error.

**Honesty (rule 4).** INFORM-ONLY, n≈0 — gates nothing, prices nothing, moves no rank/grade/verdict.
`gapFrac` is a DESCRIPTIVE distance; there is deliberately no "fills if within X%" threshold, because
AC1's attempt to calibrate achievability against our own fills FAILED its gate
(`PLAN-REACH-CALIBRATION.md` AC1 "GATE RESULT: NOT MET"). It is documentation — but computed
per-item and placed on the number being misread, in both the human and machine paths. **Deferred:**
downgrading `reachValidator`'s deep-book `reject` → `caution` was proposed and NOT taken —
`PLAN-REACH-VALIDATOR-AUDIT.md` §4 says there's no urgency (`reach` gates nothing live; 99.5% of its
rejects are shadow-logged inform) and §3 prescribes building the committed forward-hit join FIRST,
"not flip the mode first and observe". Docs: `docs/MARKET-ANALYSIS.md` §4 reconciled in place, the
`/scan` (1.90) and `/positions` (1.53) bullets shrunk to pointers, `placement()`'s superseded
"lives in the human/skill layer" header sentence updated, README `windowread.mjs` entry extended.
No `APP_VERSION` bump — pure-additive new exports, no app surface renders them yet.

### RB-3 + RB-5 — the displayed `P(fill)` now shares a recency basis with the price beside it, and the recent-preferred rule has one home (pipeline-only, 2026-08-04)
PLAN-RECENCY-BASIS chunks RB-3 (display) and RB-5 (de-duplication). The defect: on one row the
reach-FOLD price (`Est. sell`) was computed on the **recent-3** window while the `P(fill)` printed
beside it was computed on the **full ~14-day** window. On an item whose regime had just turned, those
two numbers contradicted each other by construction — the price said "recent nights don't reach this"
and the probability said "it reached 12/14 days". Same evidence, two answers.

**RB-3 — the display half.** `js/estimators/reach.mjs` gains `reachFraction(askReach, { prefer })`,
the ONE recency-basis rule (`'full'` = `reachedDays/nDays`, the default; `'recent'` =
`recentHit/recentDays`, degrading to full when no recent counts exist — the absent→degrade precedent).
`askReachFactor` now takes that basis as an explicit third-argument OPT-IN defaulting to `'full'`, so
**every pre-existing call is byte-identical by construction** and the opt-in sites are grep-able. Three
DISPLAY sites opted in: `estimatePair`'s `pFill` (`js/estimators/pair.mjs`), `read-window-range`'s
`fold:` line, and `watch-positions`' held-lot size-relief note — that last one because it prints inches
from the `⚠stale` marker on the same line, so a full-window fill probability there was the same
contradiction in miniature. Following the `⚠ exemption dropped — … rank X (was Y)` precedent the fold
line now prints **both** numbers (`P(fill)~42% (full-window 71%)`) whenever the bases differ, and the
single value when they agree — a basis that moves a displayed number is visible, never silently
swapped. `reachRead` in `pair.mjs` was collapsed onto the shared helper too (proven byte-identical).

**What deliberately did NOT change: the RANK.** `js/estimators/families.mjs`'s `askReachFactor` call —
the one whose blast radius is `screen.json`'s ordering, the grade letter and the digest `rankKey` — is
untouched and stays full-window. A measurement pass (2026-08-03/04) put the rank-basis swap at **>33%
rank movement on ~23% of item-days**: a four-valued n=3 probability *multiplier* is not the same risk as
a continuous, band-bounded price, so that half is gated on a realized-fill study rather than shipped on
symmetry. The consequence, stated plainly everywhere it shows: on a recency-divergent row the Est-cell
`P(ask)~` and the Rank-cell `P~` legitimately differ and are not meant to match.

**RB-5 — the third copy.** `digestReachFrac` in `screen-flip-niches.mjs` was a third independent
implementation of the recent-preferred rule; it now delegates to `reachFraction`, with a defensive
comment recording that the digest is recent-based ON PURPOSE (since PLAN-CAPITAL-EFFICIENCY-AND-DIGEST)
and that its disagreement with the full-window `screen.json` rank is decided, not drift — so nobody
"fixes" it back into a divergence. Pure de-duplication: `capeff-digest.test.mjs` passes unchanged, which
was the acceptance criterion.

**Test hygiene, and the actual finding of the chunk.** `estimators.test.mjs`'s don't-fork pin asserted
`pFill === askReachFactor(ar)` under the name "the SAME value the rank carries" — but its fixture
carried no recent fields, so under a recent-preferring display basis it degraded to the full window and
**the test kept passing while the invariant its name claimed had become conditional**. A green test that
no longer tests what it says is worse than a red build, so it was rewritten as two cases: the degrade
path (no recent counts ⇒ byte-identical, pinned AS a degrade) and the real invariant (with recent counts,
`pFill` equals the recent-basis `askReachFactor` call and differs from the default one — still the same
function on the basis the caller declared, never a reimplementation). The stale comment in
`js/estimators/cells.mjs` claiming the Net cell's P is "the SAME probability the rank carries" was
corrected in the same change.

**Honesty (rule 4).** Whether recent-3 predicts an ask fill better than the full window is **UNMEASURED
— n=0**; no fills-to-basis join exists. This is a *consistency* fix (the price and the probability
printed beside each other now answer the same question), and that is the only claim made for it. It does
NOT unify the *window* basis across surfaces — the screen scores a coming-8h window and the quote scores
the full day (EF1(d)) — so "the surfaces now agree" remains false. `RECENT_NIGHTS = 3` is an inherited
PLACEHOLDER; no new magnitude was introduced. **No APP_VERSION bump:** `js/estimators.mjs` is app-imported
via `js/market.js:4`, but the app calls only `estimateRank(FINDER_SPEC, row)` with no `extra` ⇒ no
`askReach` ⇒ `askReachFactor` returns 1 on either basis, `families.mjs` is untouched, and `estimatePair`
is never called by the app. No app-rendered output changes.

### EF1 — rank-leg honesty: the dead bid gets a repriced alternative, the churn exemption gets a placement bound, and one row stops printing two P's (pipeline-only, 2026-08-01)
PLAN-ESTIMATOR-FIDELITY chunk EF1, motivated by two same-session captures of the tool being fooled by
its own numbers: **the buried great trade** (Helm of neitiznot at `Rank 0 · P~0.00 · row 79/83` while
its verified sell reached 14/14 days — the pair-P was zeroed ENTIRELY by a quoted band-low bid that
never prints, when the correct response to a dead bid is to reprice the entry to a live-crossable
level) and **the promoted mirage** (Sapphire dragon bolts (e) ranked churn #1 at `P~1.00 · S+` while
its own inform note read "ask reached 1/14d" — the AC5/AC6 symmetric exemption fired with the ask at
p100 of the daily-high distribution, where its tight-lap premise no longer holds).

Shipped, all additive-first per the `gate-on-error-cost-not-n` 3-Q rule: **(a)** a `↻ repriced entry`
console line + lean `repriced` shadow whenever a REAL-reach entry P collapses below `DEADBID_PFILL_FLOOR`
(0.10, n≈0) with a scored sell leg — the alternative carries the sell leg's reach evidence inline (the
DHCB guard) and the headline rank/sorts are untouched until EF0(c) rules; **(b)** the symmetric (churn)
ask-reach exemption is now bounded by `MIRAGE_PLACEMENT` (0.85 — moved to `js/estimators/families.mjs`
and single-sourced with the digest's mirage rule) at EVERY exemption site (rank, price fold, grade cap,
overnight weight, digest), a genuine visible swap — affected rows print `⚠ exemption dropped — rank X
(was Y)` and log `exemptionBounded`/`rankPre`; live capture: Sapphire `S+ 10.05m P~1.00` → `B 3.05m
P~0.30`, while the tight-lap canary (Ancient essence) kept its numbers byte-identically (integer-tick
laps read p100 by construction, but their genuine reach makes the discount a no-op — noted in the plan
as the bound's real limit); **(c)** the Net cell's ask-leg-only probability is labeled `P(ask)~` and a
collapsed rank-P names its leg (`P~0.00 (bid leg)`, console-only copy — published cells untouched);
**(d)** the screen-vs-quote bid-reach divergence (0/3 vs 2/3 minutes apart) is DIAGNOSED, not unified:
the screen scores `reachValidator`'s clock-anchored coming-8h window, the quote scores the full day —
different questions, both kept, documented in both homes (unifying would re-score every board's P;
EF0-gated follow-up if ever). `screen.json` keeps its shape and never sees the est pair; the only
app-visible effect is data-level — de-exempted churn rows' grade/rank cell content and score order,
the sanctioned (b) swap. No APP_VERSION bump (no app-behavior change; the app Finder passes no
placement read).

### The cache-warm guard couldn't keep pace — threshold 23h→3h, plus `backfill-archive.mjs` to repair the holes (pipeline-only, 2026-07-27)
A double-check of whether the daemon was actually keeping the /1h archive in sync with the wiki. It
was not, and the reason was in the spec rather than the machinery.

**The daemon was healthy and lying.** `TheCofferCacheWarm` was registered, ticking every 4h, exiting
0 — but `daemon-state.json` was `{}`: it had *never once warmed*, only checked-and-skipped. The
archive's newest /1h bucket was **12.6h old**, trailing-24h coverage **13/24 (54%)**, and
`healthCheck()` reported `✓ up — fresh`, because the warm only fired above `WARM_THRESHOLD_HOURS = 23`.

**23h could not work against a 4h tick.** `loadAll24hRolling`'s backfill walk is capped at the trailing
24 windows, so 23h left ~1h of margin. A check landing at 22.9h skips; the next is 4h later at 26.9h —
by then the hours between 24h and 26.9h are outside the walk and no routine path fetches them again.
The threshold has to sit BELOW the tick interval for the lag to be bounded at all. Now **3h**, which
holds worst-case lag near tick+threshold ≈ 7h. The two numbers are coupled — retune together.

**The premise the guard was built on was false.** Its header claimed *"the wiki only serves ~30h/item
live, so a bucket that ages out of the rolling-24h window can never be back-filled."* Measured against
the live API: bulk `/1h?timestamp=` returns real, distinct whole-market buckets at least **365 days**
back (2025-07-28: id 560 hi=144, hpv 2.11m), and per-item `/timeseries?timestep=1h` returns 365 points
≈ 364h. Neither is ~30h. Nothing had been lost — it simply was never re-requested. Comment corrected in
place rather than left to mislead the next reader.

**Why holes persisted anyway.** Every routine writer is capped: `loadAll24hRolling` at 24 windows,
`loadDaily` at a 6-HOURLY grid (`stepHours=6`) — which is exactly the 1-bucket-in-6 sawtooth the archive
showed older than a day. The archive held **428/1441 buckets (30%)** with 50 holes beyond 24h. So
repair needed its own job: **`pipeline/commands/backfill-archive.mjs`** (`--days`/`--grain`/`--dry-run`/
`--limit`/`--pace`) walks past the 24-window cap, reports holes as contiguous runs, and fetches
oldest-first — the leading edge refills itself, old holes do not. Zero-git, interrupt-safe, resumable.

**Honest severity:** a scan already self-healed the last 24h (`loadAll24hRolling` runs at
`screen-flip-niches.mjs:2244`, before the zero-fetch `loadDailyRangeBulk` read at :2551). The real
exposure was the read-side deflation in the gaps — a surface composing trailing-24h volume off a
54%-covered archive understates volume roughly in proportion, compounding the known `/24h` deflation.

### `GEAR_RESERVE` reached the wrong population — `MID_TIER_RESERVE` re-cuts the peer group (MT-V2, pipeline-only, 2026-07-27)
A follow-up to MT1–MT3 shipped hours earlier, and a correction to it.

Validating `GEAR_RESERVE` against the live universe showed the mechanism was sound — purely additive,
0 rows displaced, confirmed independently by a live `--gear-reserve 0` A/B — but that it **did not
admit the class it was built for.** `gear` is a VOLUME lane (`volDay < CHURN_VOL_CUT`), not a price or
equipment class: it spans Old school bond at 11.88m mid down to Mithril keel parts at 4.5k. Ranking
that peer group by absolute `expGpDay` handed the slots to cheap high-buy-limit consumables — teleport
scrolls, notes, ship parts — and left Helm of neitiznot, the motivating item, at rank 10/15. MT1's
"biggest number wins" bias had simply recurred one level down, inside the reserve's own peer group.

**Widening `GEAR_RESERVE` 4→10 was rejected.** It spends 6 more fetch slots per pass to reach an item
that scores *worse* post-fetch (Path-A 420.7k/d, below the attention floor) than the three the reserve
already delivers (528k–758k/d, all grade B) — and it is the same move `admission.mjs`'s own header
already rules against from the bludgeon/Sanguinesti incident: *"raising the floor is just papering over
the problem — the fix is the ranking dimension, not a bigger reserve."*

So the fix is the ranking dimension. **`MID_TIER_RESERVE`** (default 2, `--mid-tier-reserve`) is a
sibling sequenced strictly after `GEAR_RESERVE`, drawing from what it leaves behind, additionally
filtered to a low GE buy limit (`MID_TIER_LIMIT_CUT` 200 — an existing per-candidate field, not a new
metric). Genuinely GE-restricted items now rank against each other instead of against mass-tradeable
commodities at limit 10,000+. A price-band cut was tested first and was *worse* (it buried Neitiznot
under churn-lane seed items in the same price range); buy limit is the sharper axis.

**`--mid-tier-offset N`** pages to the next N picks, so a deliberately small default costs nothing in
reachability. Honest limit: ranks are recomputed from live data each pass, so it is "next N by CURRENT
rank", not a durable cursor — deliberate, since the alternative is a persisted state file the
exploration reserve also declines to keep.

Two hazards closed. **`safeSlot`** guards the `.slice()` footgun that paging newly introduces — a
negative start selects from the array's END, and a negative reserve can silently admit MORE rows than
asked. No existing reserve validates its CLI input, so there was no precedent to mirror; the guard
lives inside `pickFetchPool` rather than at the CLI so direct callers (the whole test suite) are
covered. And **null limits are fail-closed but never silent**: such a candidate is reported as
`mid-tier-limit-unknown` rather than folded into `top-n-full`, because `structural-admission.mjs`
deliberately does *not* exclude on null (~89 newer gear items carry `limit=null`) — and since escaping
`thin` is the defining trait of this very class, that exception will eventually drop a real target
item. It will do so loudly.

Verified on real data: Neitiznot is admitted at the shipped default, additive, no duplicates, and the
new exclusion reason fires correctly on two teleport scrolls. 6 of the 9 new tests fail against
un-patched code (the other 3 are shape-pins, labelled as such rather than counted as regressions).

Also corrected: MARKET-ANALYSIS/README's claim that MT2 "closes the last unreserved lane" (false on
both counts), and PLAN.md's Class B entry — which asked whether the `FLOOR` recalibration overshot.
It didn't. Running the structural admission path shows Berserker helm, Dragon scimitar **and Rune
platebody** all clear `structuralGate` comfortably (84m–4,251m/day notional) and are excluded by
`bandEdge`'s 1.5% ROI floor instead. Three symptoms, one gap. Still unscheduled — the honest fix is a
new edge treatment for tight-band gear, not loosening a threshold on n=0 outcomes.

### Mid-price gear was structurally unfetchable — `GEAR_RESERVE` (MT1–MT3, pipeline-only, 2026-07-27)
Ben flagged that no mid-tier item had ever entered a scan — "not big gear, not churn — stuff like
neitiznot helm". It was real, and the first diagnosis was wrong in a way worth recording.

**The correction.** `MIN_GPD` looked like the culprit and isn't. It is a HARD pre-fetch gate
(`gatecandidates.mjs:284` returns `null`, despite the screen header calling it a "P6b demotion" for
months), and mid-tier gear **passes** it: Helm of neitiznot's Stage-1 `expGpDay` is
`min(70×6, 10%×6.2k) × 1,648 ≈ 692k`, clear of the 500k floor. The evidence was already in hand and
misread — 177 candidates gated at BOTH `--top` settings, and `MIN_GPD` runs before the fetch cap, so it
cannot be what changed.

What caused the misreading is a genuine hazard now documented at the render site: the `⚠<floor` marker on
the table is **Path-A gp/day** (post-fetch, display-only) while the gate uses **Stage-1 `expGpDay`**
(pre-fetch, a drop). Two different numbers compared against the same 500k constant, in the same output.
**MT1** reconciles the three inconsistent in-tree descriptions.

**The real cause is ordering.** At 6.2k/d the item isn't `thin` (≥ `FLOOR` 3,500), so no thin reserve
covers it; on the velocity lane it's sorted on absolute `expGpDay` into ~30 slots against churn reaching
4.21m/d. It is the one class with neither a reserve nor a winning rank — invisible at any bankroll, every
pass, deterministically. The exploration reserve doesn't save it either: one velocity slot rotating over
~140 excluded candidates every 30 min is a **~70-hour wait per row**. "Starvation-proof by construction"
is true and, unqualified, misleading — **MT3** now prints the real period.

**MT2 — `GEAR_RESERVE`** (`--gear-reserve`, default 4, PLACEHOLDER): guaranteed fetch slots for `gear`-lane
candidates from the velocity remainder, ranked among their OWN lane on the same `expGpDay × trackBoost`
axis, tagged `via:'reserve'` (which also makes them `isProtected` in `clampUnionFetch` for free). Additive
in the shape of every other reserve here — the ranked top-N is untouched and `0` is byte-identical to
before.

Deliberately a reserve, not a re-rank, for two independent reasons: the pre-fetch orderer *cannot* rank on
capital efficiency (`capEfficiency` takes the estimator result, which only exists after the fetch), and
reforming the GRADE to be capital-relative is precisely what `5fea8bd` walked back when it deleted
`capitalFactor`. Nothing in MT1–MT3 reaches `rating.mjs`, and `screen.json` is unchanged.

Two traps closed in code and pinned by tests: the lane is read off `volDay` (hpv+lpv, newly carried on the
candidate) and **never** `limitVol` (`min(hpv,lpv)` — the thin-side depth), since substituting it would
classify churn as gear and fill the reserve with the exact population it exists to exclude; and it is
**fail-closed** — `Number.isFinite(volDay)` rather than `volDay ?? 0`, because 0 is below `CHURN_VOL_CUT`
and would have silently made every volDay-less candidate "gear".

Honesty (rule 4): **n = 0.** No mid-tier flip has ever been logged, because none was ever surfaced. This
buys the class visibility, nothing more — success is "mid-tier rows appear and can be judged", not
"mid-tier makes money". Class B (Berserker helm 780/d, failing both liquidity paths) is untouched and moved
to PLAN.md's Open list: it needs a distribution study, not a threshold tweak.

### `writeLastReport` wrote to the wrong directory after the lib reorg — agent reads went stale (pipeline-only, 2026-07-27)
The eighth self-relative path the `PLAN-LIB-SUBDIRS` reorg silently relocated, and the worst of them,
because it broke a surface no guard watches: the agent-readable report dump.

`cli.mjs` moved into `pipeline/lib/render/`, but its `LAST_REPORT_DIR` kept a single `..`. So it began
**writing** to `pipeline/lib/.cache/last-report/` while still **returning**
`pipeline/.cache/last-report/<kind>.json` as the path to read. The `/positions`, `/scan` and `/morning`
skills read that returned path — and got the last pre-move file. Measured on discovery: the dump those
skills read was **~4 hours stale** (07-26 19:58) while live runs were landing at 07-27 00:00 somewhere
else entirely. The failure is silent by construction — the write sits inside a `catch {}` whose comment
says "a dump-write failure must not break the read", and here the write *succeeded*, just in the wrong
place. Nothing threw, no test failed, and all seven CI guards stayed green: `check-imports` sees module
specifiers, not runtime `path.join` arithmetic.

This is precisely the class `PLAN-LIB-SUBDIRS` recorded as its main cost ("a pure move + import rewrite
= no behavior change" was FALSE) — the sweep just missed one, because `cli.mjs` builds its path inline
from `import.meta.url` with no intermediate `HERE` variable, which is the shape the mover's detector
keys on.

Fix: `'..'` → `'..', '..'`, plus the regression test that would have caught it —
`cli.test.mjs` §4 asserts the returned repo-relative path is where the file **actually lands**, verified
to fail against the old path. A comment at the constant now ties the two halves together explicitly.
Swept every other `import.meta.url` path under `pipeline/lib/*/`: all correct. Stale
`pipeline/lib/cli.mjs` references in `render.mjs` + the test header reconciled; the orphaned
`pipeline/lib/.cache/` tree removed.

### Window verification: `--window peak|dip`, in-window scoring, and the ALL-DAY label (pipeline-only, 2026-07-26)
Fixes a real losing trade. A Divine super combat exit was verified with
`read-window-range.mjs … --window 0-23 --ask 18643 --profile` and pitched as a 20:00–23:00 peak-window
clear. **`--window 0-23` is a legal 24-hour window, not a "no scoping" sentinel** — so every
window-scoped figure returned (reach, placement, reach-margin cushion, and the competing volume pool)
described the whole day. All-day it read `14/14 days · recent 3/3 · placement p0`; in the peak window it
actually read `recent 0/3 ⚠ stale`, cushion −185. The same error made the size look safe: the quoted
`median window instabuy volume: 210,763 u` was all-day, while the target window holds 7,061 — a 2,000-unit
lot was 28% of the real pool, not the ~1–2% claimed (≈30× off). Root cause is structural, not a missing
rule: `--profile` derives the peak/dip windows via `hourProfile` **completely independently** of whatever
`--window`/`--ask` the same invocation scores, and nothing cross-checked them, so two unrelated
computations rendered into one stdout stream and read as one coherent verified window.

Shipped (all in `pipeline/commands/read-window-range.mjs`; `js/windowread.mjs` unchanged, read-only reuse):
- **`--window peak` / `--window dip`** literals, resolved PER ITEM off that item's own `hourProfile` —
  removes the hand-transcription step (read `20:00–23:00` off the profile, retype it as `--window 20-23`)
  that was the mechanical origin. Degrades loudly to the fixed default when the profile is too thin.
  Explicit `H-H` is unchanged.
- **In-window scoring on the `--profile` DIP/PEAK lines** (`↳ in-window:`): each derived window's own
  level reach + the pool competing *in those hours*, and — when `--ask`/`--bid` was passed — that level's
  in-window reach plus its **signed gap to the window's own level**. The incident was an ask quoted
  +156 above the peak's own printed level; that gap is now a printed number. Same
  `windowStats`+`recencySplit` pattern `diurnalTimedLap` §2 already uses.
- **`ALL-DAY` label** on any window spanning every hour, and a **divergence warning** when an explicit
  `--window` disagrees with `--profile`'s peak/dip.
- **Volume-pool lines restate their window** (`median instabuy volume IN <window>`) instead of relying on
  a header printed dozens of lines earlier.
- **Combined fade+pace headline**: `cushion FADING`/negative *and* `pace lagging` now print one
  price-to-sell-EARLY line above the detail. Both fired in the incident and were argued past
  individually. Inform-only — nothing gates, the named-tripwire override is unchanged.

One `hourProfile` per item is now hoisted and shared (was computed twice). Honesty: n=1 — the tool-output
changes are justified by making a real misread impossible to repeat; no threshold or gate was added, and
the larger collapsed-flag redesign was investigated and declined as unjustified at this sample size.

### Floor-aware soft-buy cue — @floor consults floorCeilingTrack, not a re-derived slope (0.71.0, salvage lane, 2026-07-25)
Salvaged the `soft-buy-cue` worktree (branch `e310530`, ~4 days bitrotted). Re-implemented onto
current `main` rather than force-merging: the branch was based on the pre-R6 `pushTrajectory`, which
`main` has since reworked so it ALREADY computes the `floorCeilingTrack` `fc` the cue wants — so the
threading is now natural. The problem it fixes (memory `update-cycle-timing`, the fang under-read):
`softBuyRead`'s bare `@floor · buy now` misread a post-update DUMP — an item sitting at its diurnal
floor EVERY day because it's falling — as a discount. The fang dumped ~32m while the old label stayed
bullish. Now the `@floor` cue is FLOOR-AWARE: `softBuyRead` takes an optional `fc` (the `floorCeilingTrack`
result the caller already computed one line away — NO re-derived slope, discrete `floorBreak`/`classification`
only) and resolves `▽ caution — floor breaking ↓` (broke/crash-risk = a dump artifact, not a discount),
`▲ favorable — dip in uptrend (price-trend only)` (rising floor — carries its update-blindness caveat, a
prompt not a green-light), else `buy now` (unchanged); `+X%` stays `wait`. `SOFT_BUY_CUE_TEXT` maps
cue→wording so both surfaces phrase it identically. `quote-items.mjs` threads the `fc` `pushTrajectory`
now returns (runItems moved below pushTrajectory; runPositions passes `fcHeld`); `screen-flip-niches.mjs`'s
duplicate `digestSoftBuy` now DELEGATES to the shared `softBuyRead` (ONE implementation) with `fc` off the
in-hand `rbStats`/amplitude `windowStats` days. Proven live: `Blighted ancient ice sack` rendered
`@floor · ▲ favorable — dip in uptrend` on the band digest; Primordial boots stayed `@floor · buy now`
(ranging, correctly no false-alarm). 6 new floor-aware unit cases. `APP_VERSION 0.70.0 → 0.71.0`
(js/windowread.mjs is loaded by the app via trends.js/quotecore.js). HEURISTIC n≈0, INFORM-ONLY —
never a gate/verdict.

### PLAN-DAEMON-SUBSYSTEM Phase 2 — migrate the fleet to real health checks + a status surface (pipeline, 2026-07-25)
Phase 1 built the daemon home/registry/manager + the `cache-warm` guard but left the three pre-existing
daemons (`sync-fills`, `watch-log`, `dev-server`) as `{ok:null}` stubs. Phase 2 wires their REAL health and
adds the operator surface, folding `PLAN-DAEMON-SUBSYSTEM.md` into `PLAN.md` (deleted).
- **Shared health primitives (`pipeline/daemons/health.mjs`, Chunk 7):** `heartbeatHealth({path,now,staleMs})`
  (heartbeat.json age → `{ok,detail,lastRan}`) + `httpProbeHealth({url,timeoutMs,fetchFn})` (HTTP probe →
  `{ok,detail}`), both injectable + never-throw. GENERALIZED from the two hand-rolled probes that already
  lived in `ensure-server.mjs` (`checkDaemon`/`checkServer`) — the plan's explicit "generalize, don't rewrite"
  directive — so the registry's resident entries and `ensure-server.mjs` now share ONE implementation that
  can't drift.
- **Registry migration (Chunk 7):** `sync-fills` registered as a guard (health = `positions.json` mtime
  freshness — a plain stat, never imports/spawns sync-fills, so `check-daemon-safety` stays green);
  `watch-log` → `heartbeatHealth` off the LW3 root heartbeat; `dev-server` → `httpProbeHealth` on :8000. All
  three are `autoRun:false`.
- **The `autoRun` field:** `local` says "git-safe to run at all"; `autoRun` says "should `ensure()` actually
  START it". Only `cache-warm` is auto-run (field omitted → default true). The other three are VISIBLE in
  `status()` but never auto-started — `sync-fills` already rides every read via `runLocalSync`, and residents
  are started attended via `serve.cmd`, so `ensure()` must not surprise-spawn an HTTP server on a routine
  scan/quote pass. Encoded as a second `if (d.autoRun === false) continue` in `ensure()`, right after the
  git-writer safety branch.
- **Status surface (`pipeline/commands/read-daemons.mjs`, Chunk 8):** `node pipeline/commands/read-daemons.mjs
  [--json]` prints `manager.status()`'s one-row-per-daemon table (Daemon · Kind · Git · Auto · Health · Last
  ran · Detail). READ-ONLY — calls `status()`, never `ensure()`; it live-probes each entry (that's the point)
  but starts nothing.
- **`ensure-server.mjs` dedup (Chunk 10):** its `checkDaemon`/`checkServer` now delegate to `health.mjs`,
  keeping the identical `{running,detail}` shape + the `/morning` spawn-serve.cmd behavior — a working,
  `/morning`-wired script kept (not deleted) but made a thin adapter over the shared source (Ben's-call
  resolved toward "keep + dedupe").
- Chunk 9 (dev-server cold-start `ensure()` hook) was already satisfied by Phase-1 Chunk 5. Fixture-tested by
  the extended `pipeline/test/daemons.test.mjs` (new: the three Phase-2 entries' shape, the `autoRun` skip, and
  `health.mjs` fresh/stale/missing + up/refused/timeout). No APP_VERSION bump (pipeline-only).

### PLAN-REVERSE-FLIP RF4 — cycle-state surfacing into /schedule · /book · /positions (pipeline, inform-only, 2026-07-25)
A declared reverse-flip is a two-leg cycle on an OWNED item — sell into the peak, then rebuy at the dip.
BETWEEN the legs it owns no open FIFO lot and no GE slot (it's capital-free until a rebuy bid rests), so
the cycle would silently vanish from every read surface. RF4 folds the declared store
(`reverse-flip-state.json` `awaiting-rebuy`/`rebuy-armed` entries, RF0) into the three existing reads —
ADDITIVE, INFORM-ONLY (nothing gates/sizes/moves a number, n≈0), and ZERO-RIPPLE (byte-identical output
when the store is `[]`, empirically verified per surface via a before/after diff off the warm cache).
- **Shared pure core (`js/reverseflip.mjs`, app-safe, no fs/fetch):** `REBUY_STALE_DAYS` (a placeholder
  stale-nudge floor, softer/shorter than the store's 30-day TTL) + `daysPending`/`rebuyStaleNote`;
  `reverseFlipPendingEntries` (the awaiting/armed entries folded with any IN-HAND live mark + quote row —
  `holding` excluded); `reverseFlipCycleNotes` (the shared note lines — the RF6 thin rebuy-strand caution +
  the caller's pre-rendered `hourlyDriftNote` (the HT4 fold — a RISING hourly drift is the reverse-flip's OWN
  bad signal, since you'd rebuy into strength) + the stale nudge). REUSES RF6's `isThinBigTicket`/
  `rebuyStrandNote` and the shared `hourlyDriftNote` — nothing re-derived.
- **/schedule** (`read-schedule.mjs` `reverseFlipRows`): `RF`-tagged rows unioned into the agenda
  (`SELL peak`/`REBUY dip`/`REBUY armed`), windowed on the ALREADY-fetched `hourProfile` (a null-window row
  sorts last), with a "Reverse-flip cycles" note block under the table.
- **/book** (`book-model.mjs` `buildReverseFlipPending`, a PURE fixture-tested render block →
  `read-book.mjs` "REVERSE-FLIP PENDING" section): each cycle's sold price · BE-rebuy · live · days-pending
  + notes. A between-legs cycle appears nowhere else on the book.
- **/positions** (`quote-items.mjs --positions` `reverseFlipPositionLines`): an additive block after the
  held-lots table, reading the store directly and reusing `fmt`/`fmtP`.
- **No new fetch** — every surface reuses what it already fetched; an item with no in-hand data degrades to
  the store-only fields (a rebuy-armed cycle is an open offer → already in the fetch set → gets its
  window/drift; an awaiting-rebuy cycle with no bid degrades cleanly).
- **APP_VERSION:** unchanged — `js/reverseflip.mjs` is NOT app-imported (only comment references from
  `js/flip-niches.mjs`; the app entrypoint `js/main.js` never reaches it) and the `js/windowread.mjs` edit
  is comment-only; the rest are pipeline command/lib surfaces. Fixture-pinned + TZ-hermetic:
  `pipeline/test/reverseflip-surfacing.test.mjs` (all suites green under both default TZ and `TZ=UTC`).
  Skills-behavior notes: `/schedule`·`/book`·`/positions` SKILL.md `version:` bumps (never APP_VERSION).

### PLAN-REVERSE-FLIP RF3 — BANKED-backfill reconciliation advisory (pipeline, read-only, 2026-07-25)
`pipeline/commands/reconcile-reverse-flip.mjs` closes the cosmetic gap a SOLD-FIRST Case-B reverse-flip
leaves: selling a pre-log owned item (the Ancestral-hat shape — no BUY ever logged) lands the sell in
`positions.json.unmatched`, so its realised gain never shows as a `closed` row. This script is READ-ONLY
and ADVISORY — it touches NO file, PRINTS the fix, and never runs it. It reads the declared cycles
(`reverse-flip-state.json`), the owned registry (`owned-items.json`), and `positions.json.unmatched[]`, and
when a declared reverse-flip item has a matching unmatched sell it prints the exact
`add-manual-fill.mjs --type banked --price <basis> --time <iso>` command to inject the acquisition basis
BEFORE the sell in time-order, so the next sync FIFO-matches it into a real `closed` row (fix-at-the-source
doctrine, the same BANKED mechanism boss drops already use — `reconstruct.mjs` is untouched, Q2's whole point).
- **Timestamp discipline (Gaps §5):** `--time` is the ACQUISITION time = `owned-items.json`'s `seedTs` for
  the item, NOT the unmatched row's `sellTs` (that is the SALE time — a BANKED lot stamped at the sale time
  would sort AFTER the sell and never pair). Formatted via `toISOString()` (TZ-HERMETIC — always UTC).
- **Basis, not sell price:** `--price` = the owned-item's `seedBasis` (acquisition cost each), never the
  sell price. If the owned seed carries no basis/`seedTs`, it prints an honest "declare the seed first" note
  rather than a fabricated command.
- **No false positives:** no declaration, or a declaration whose item has no matching unmatched sell, prints
  "nothing to reconcile" and never a suggestion.
- No `APP_VERSION` bump (pipeline-only, node-only, read-only). Fixture-pinned + TZ-hermetic acceptance:
  `pipeline/test/reconcile-reverse-flip.test.mjs`.

### PLAN-REVERSE-FLIP RF6 — thin big-ticket read handling (pipeline, console-only, 2026-07-25)
Makes the thin big-ticket case honest. The reverse-flip population IS mostly thin owned gear (the Ancestral
hat: guide ~55m, ~135–178/d, tranche ~1), and Ruling §6 records why the standard reads mislead on it — a
lone standing ask reached 2/14d looks like "the price", the 3-day hourly slope whipsaws, and a point list
recommendation is false precision on an item that wobbles 54–58m intraday. RF6 is a shared predicate + four
INFORM-ONLY, THIN-ITEM-ONLY display guards. Nothing gates, drops, or moves a quoted number. **No `APP_VERSION`
bump:** the only `js/` module touched, `js/reverseflip.mjs`, is pipeline-only-consumed (verified — its real
importers are `pipeline/lib/gatecandidates.mjs`, `pipeline/commands/screen-flip-niches.mjs`, and its test;
NOT in `index.html`'s module graph).
- **`js/reverseflip.mjs`** — the ONE thin predicate `isThinBigTicket(row)` (big-ticket `guide ≥ BIG_TICKET_GP`
  (10m) AND liquidity-thin — clearable tranche ≤ `THIN_TRANCHE_UNITS` (2), OR min-side `vol/d < THIN_VOL_FLOOR`
  (500)), plus the guard helpers `reverseListBand`/`reverseListBandCell` (RANGE-not-a-point off the reachable
  band), `askSpreadFlag`/`askSpreadNote` (traded-mid vs a lone rarely-reached standing ask), `rebuyStrandNote`
  (the reverse-flip-specific rebuy-may-strand caution), and `THIN_DRIFT_DAYS=7`. All thresholds NAMED
  PLACEHOLDERS (n≈0). Now imports `BIG_TICKET_GP` from `js/quotecore.js`.
- **`pipeline/commands/screen-flip-niches.mjs` `runReverseMode`** — wires the guards into the `--mode reverse`
  table: a THIN row's Sold-ref/Peak cell becomes a band `~X–Y`, and a thin-item "Thin big-ticket reads" note
  block (7-day `hourlyDriftNote`, the ask-spread flag when it fires, the rebuy-strand caution) prints under the
  table. All reads reuse the already-fetched 1h series (`hourlyDrift`/`windowStats`/`reachableBand`/`reachedDays`)
  — **no new fetch**. Every branch is gated on `isThinBigTicket`, computed thin-only, so a liquid (non-thin) row
  and an all-liquid pool render BYTE-IDENTICALLY to pre-RF6 — verified empirically by diffing the liquid
  Primordial-boots row against the stashed pre-RF6 binary (identical) while the thin hat/Armadyl rows gained the
  band + notes.
- **`pipeline/test/reverseflip.test.mjs`** — RF6 fixtures: `isThinBigTicket` (thin big-ticket→true; liquid
  big-ticket→false; thin cheap→false; the tranche override; null-safe), the byte-identical `reverseListBandCell`
  degrade (no band ⇒ the exact single-number render), the range form, `askSpreadFlag`/`askSpreadNote` fire/skip,
  and `rebuyStrandNote`. TZ-hermetic; green under both local and `TZ=UTC`.

### PLAN-REVERSE-FLIP RF2 — `--mode reverse`, the console surface (pipeline, console-only, 2026-07-25)
Wires RF0's owned-item stores + RF1's gate into a runnable console screen. `--mode reverse` HARVESTS an
item you already OWN — sell into the diurnal/multi-day PEAK, rebuy at the DIP, capital-free. It is an
ownership-gated SEPARATE branch that never touches the standard scan / `screen.json` — provable zero-ripple
(the replay goldens are untouched). No `APP_VERSION` bump: `js/flip-niches.mjs` is pipeline-only-consumed
(verified — no app module imports `FLIP_NICHES`/`validateNicheSpec`/`MODE_KEYS`), so registering the niche
is console-only.
- **`js/flip-niches.mjs`** — registers `FLIP_NICHES.reverse` (`inAll:false`, explicit-only like scalp;
  `gate:'reverse'`; `validators:[]` — reverseFlipGate does its own gating; `falling:'accept'`;
  `estimator:'amplitude'`/`priceBasis:'daily'`/`defaultPath:'value-hold'`, all dormant since reverse doesn't
  rank through the standard spine). Adds `'reverse'` to the conformance `VALID_GATE` set (§5 hygiene — REQUIRED
  or `validateNicheSpec`'s test fails the moment the spec registers). The `edge` is a conformance-only
  deterministic placeholder (the niche selects via `reverseFlipGate`, not this edge, like value/amplitude).
- **`pipeline/lib/gatecandidates.mjs`** — `gateCandidates` routes `gate:'reverse'` → new pure `gateReverseFlipCandidates(pool, ctxById, t)`,
  which reads the caller-assembled OWNED-item pool (`owned-items.json` `classification:'keep'` ∪
  `hold-thesis.json` `reverseFlip:true` — Ruling §8) and applies RF1's `reverseFlipGate` per candidate,
  returning EVERY entry annotated with its gate (renderer splits surfaced-from-rejected). Empty pool → `[]`,
  never a throw.
- **`pipeline/commands/screen-flip-niches.mjs`** — `runReverseMode` is a new branch that short-circuits the
  whole band/churn/amplitude/value pipeline (after the local sync, before the daemon warm / heavy setup none
  of which reverse needs). It fetches each owned id DIRECTLY (small, ownership-pre-selected → no two-stage
  proxy fetch pool), builds each candidate's market context (trajectory off the warm 1h series, sellRef =
  the patient band top, rebuyRef = the band floor, per-leg vols off v24's high/low-price volume), routes
  through the gate, and renders its OWN table — `Item · Live · Regime (inverted read) · Sold-ref/Peak ·
  BE-rebuy · Swing · Gate` — with the INVERTED regime read (rising/elevated = BAD; knife/oscillating =
  wanted). Console-only: never writes `screen.json`, excluded from `--publish` by construction. All output
  via `realLog` so it prints on the quiet default. Empty `owned-items.json` prints a clean "no reverse-flip
  candidates (no keep items / no clean oscillators)" and exits 0.
- **Acceptance:** `pipeline/test/flip-niches.test.mjs` conformance passes with `reverse` registered (MODE_KEYS
  now includes it; a dedicated reverse block pins its shape); a new `gateReverseFlipCandidates` unit block in
  `pipeline/test/gatecandidates.test.mjs` (a keep oscillator passes, a keep knife passes, a rising keep
  rejects, empty pool → empty, missing-trajectory → caution — all synthetic, TZ-hermetic). Replay goldens,
  `check-imports`, `check-dead-exports`, `check-daemon-safety`, `lint-docs` all green (both TZ default and
  `TZ=UTC`). INFORM-ONLY n≈0 — Ben places every offer.

### PLAN-REVERSE-FLIP RF1 — `js/reverseflip.mjs`, the pure gate/edge module (js/, node-only, 2026-07-25)
The reverse-flip strategy's gate/edge MATH — sell an item you already OWN into the peak, rebuy at the dip,
capital-free. A PURE, DOM-free/fetch-free/fs-free ESM mirroring `js/valuescreen.mjs`/`js/amplitudescreen.mjs`;
importable by node (RF2 wires it into `screen-flip-niches.mjs`/`gatecandidates.mjs`) and later the app. NO
app import yet at ship, so per the RF1 bookkeeping NO `APP_VERSION` bump. Three exports:
- **`invertedRegimeGate(trajectory)`** — re-maps `js/termstructure.mjs` `classifyTrajectory`'s shape with
  the read INVERTED (this is a re-mapping of the existing shape, not a new trajectory computation): `rising`
  → reject (sell now, rebuy at a HIGHER floor tomorrow = loses by construction), `elevated` → reject (top of
  range, same buy-back-higher risk), `knife`/`oscillating`/`based`/`flat` → pass, `unknown`/missing/
  unrecognized → caution (degrade, never throws). **The load-bearing fix (Ruling §7): `knife` IS the
  "falling" case the strategy wants** — `classifyTrajectory` emits `knife|oscillating|based|rising|elevated|
  flat|unknown` and NEVER `falling`/`cooling`, so the plan's original `case 'falling'` would have matched
  nothing and silently never passed on a real decline. There is deliberately NO `falling`/`cooling` branch;
  the test pins `knife → pass` as the anti-regression.
- **`reverseFlipEdge(ctx)`** — `beRebuy = sellRef − tax(sellRef)` via the canonical `js/money-math.js`
  `tax()` (floored, 5m-capped — Ruling §1, NOT a "×0.98" approximation: 57m sell → 1.14m tax → 55.86m
  beRebuy), plus the peak→dip swing measure + a `REVERSE_MIN_SWING_PCT` (=0.03, PLACEHOLDER n≈0)
  amplitude-floor flag. Direction-agnostic; degrades to `{hasData:false}` on a missing/invalid sellRef.
- **`reverseFlipGate(ctx)`** — composes the regime gate + the swing floor + a REBUY-LEG-WEIGHTED liquidity
  check into one `{decision, reasons, regime, edge}` (severity only downgrades pass→caution→reject; never
  throws). The liquidity asymmetry is the strategy's core honesty (2026-07-24 Ancestral-hat Anchor
  incident): a thin SELL leg is **caution-not-reject** (a wanted item's sell clears on live demand), a thin
  REBUY leg is the **binding risk → reject** (a deep rebuy bid can strand while you're out of the position).
  `REVERSE_MIN_LEG_VOL` (=50/d) is a PLACEHOLDER (n≈0).
- **Acceptance:** `pipeline/test/reverseflip.test.mjs` (21 assertions, TZ-hermetic) — the full regime
  mapping incl. the `knife→pass` anti-regression pin, the `tax()`-based beRebuy (+ the 5m cap), and the
  sell-leg-caution vs rebuy-leg-reject liquidity asymmetry. `reverseFlipGate` is marked `@provisional-api`
  (RF2 is its consumer) so the dead-export guard passes while it's node-only.

### PLAN-REVERSE-FLIP RF0 — owned-item + cycle-state substrate (pipeline/root-data, 2026-07-25)
The FOUNDATION chunk of the reverse-flip strategy (harvest an item you already OWN: sell into the peak,
rebuy at the dip, capital-free). Pure data substrate + CLIs — NO screen/gate logic (that's RF1/RF2), NO
deployed-app change, NO `APP_VERSION` bump (all pipeline/root-data). Fully additive.
- **Two new tracked root stores.** `owned-items.json` — the OWNED-ITEM REGISTRY (`{_doc, items:[]}`,
  mirrors `ignored-items.json`); ships EMPTY (the Ancestral hat is deliberately NOT seeded — its 2026-07-24
  cycle completed and its keep-vs-flip status is ambiguous; Ben seeds real items via the CLI). `reverse-flip-state.json`
  — the declared reverse-flip CYCLE store (ships `[]`, mirrors `hold-thesis.json`). Per Ruling 8 there is
  NO per-item `reverseFlipEligible` opt-in flag — `classification:'keep'` IS the reverse-flip candidate
  pool; RF1's oscillator filter + Ben's per-run table selection pick the actual candidates.
- **`pipeline/lib/ownedledger.mjs`.** `computeOwnedQty(item, fillsEvents)` — the pure fold that tracks an
  owned item's qty over RAW `fills.json` events (`seedQty + Σbuy − Σsell` for `ts ≥ seedTs`, via the shared
  `collapseOffers` normalization). The load-bearing property: **ZERO reverse-flip-specific logic in the
  fold** — a reverse-flip sell is an ordinary `sell` offer (drives qty to 0) and the rebuy an ordinary
  `buy` (brings it back). Fixture pins the full seed → buy → sell → reverse-flip-shaped sell→rebuy
  sequence proving qty tracks to 0 and back, plus pre-seedTs / other-item exclusion. `foldPendingBuys`
  (`@provisional-api`, consumed by sync-fills at RF2) is the `BIG_TICKET_GP` + qty-ceiling capture-on-buy
  filter. qty is NEVER stored — recomputed each read (same never-patch-a-derived-number rule `positions.json` uses).
- **`pipeline/lib/reverseflipstate.mjs`.** load/save/lookup/upsert/clear/prune for the cycle store,
  mirroring `holdthesis.mjs` verbatim; state machine `holding → awaiting-rebuy → rebuy-armed`; upsert
  PRESERVES unset fields so `advance` changes only state+bid; 30-day TTL.
- **Two new CLIs.** `declare-owned.mjs` (`seed`/`classify`/`list`) and `declare-reverse-flip.mjs`
  (`set`/`advance`/`clear`/`list`, mirrors `declare-thesis.mjs`) — the sole agent-writers of the two stores.
  `beRebuy = soldEach − tax(soldEach)` via the canonical `js/money-math.js` `tax()` (E8 one-home; NOT a flat
  ×0.98). Env-path overrides let the round-trip test hit a TEMP store, never the real root files.
- **`holdthesis.mjs` extension.** `upsertThesis` accepts + preserves an optional additive `reverseFlip:true`
  Case-A marker (presence-of-true; written only when set, so a bare upsert is byte-identical to the pre-RF0
  shape and every legacy entry / existing fixture stays valid).
- **Validation.** All 95 test suites green under both default TZ and `TZ=UTC`; `check-imports`,
  `check-dead-exports`, `check-daemon-safety`, `lint-docs` all pass.

### PLAN-LANE-ADMISSION Chunks D+E — Path-A becomes the console PRIMARY sort, grade the A/B backup (pipeline-console, 2026-07-25)
Wires the Chunk-C Path-A intraday-flip gp/day scorer (`pipeline/lib/patha.mjs` `pathAGpDay`) into the
`screen-flip-niches.mjs` band/churn console + last-report tables as the **PRIMARY sort key**, with
`rateItem`'s grade retained as a shown **BACKUP + live A/B comparison column** computed every run (owner
decision H4). Console-only — **no `APP_VERSION` bump**.
- **Chunk D — console primary sort.** Per surviving row, `pathAGpDay` is computed off Chunk A's
  `loadDailyRangeBulk` daily ranges (READ-ONLY, zero-fetch off the /1h archive, loaded ONCE over the fetched
  id union), the Chunk-B `classifyVolLane(volDay)` lane, and the same `VALUE_CAPITAL` the digest uses. Rows
  sort by Path-A gp/day desc via the new pure `comparePathARows(a,b,MIN_GPD)`; the existing 500k `MIN_GPD`
  attention floor is a post-rank **SURFACING partition, NOT a new gate** — sub-floor and `no-pathA` (no
  intraday range) rows sink beneath the qualified ones keeping their grade order, never dropped, never crash.
  A new `Path-A gp/d*` column (the `*` flags the captureFrac PLACEHOLDER, n≈0) sits beside the Grade column
  in both the `--raw` and Est. views + a legend footer. `assignRankInLane(rows)` stamps each row's in-lane
  rank. Reverting to grade-primary is a one-line comparator swap.
- **SCOPE LOCK — screen.json unchanged.** The `--publish` return is frozen on the pre-Path-A (score/grade)
  order (`publishRows = rows.slice()` captured before the Path-A re-sort) and the Path-A column is NEVER added
  to `r.cells`, so the published `screen.json` cells + order stay byte-identical (proven with a hermetic
  before/after harness: publish payload identical, console reorders). A later post-validation chunk promotes
  Path-A to the app.
- **Chunk E — `pathA` forward field.** `pipeline/lib/suggestlog.mjs` `suggestionEntry` gains an optional
  lean-included `pathA` (`{gpDay,marginU,captureFrac,cyclesDay,units,price,intradayRange,lane,rankInLane}`),
  emitted from the screen band/churn suggestions log — the ACCRUAL half of the H2/H4 forward validator
  (captureFrac stays an unproven placeholder). Absent on null-Path-A / non-screen rows (byte-identical shape).
- New fixtures in `pipeline/test/patha.test.mjs` (the two-tier ordering pin, sub-floor surfacing, null-pathA
  graceful degrade, in-lane ranking) + `pipeline/test/suggestlog.test.mjs` (pathA round-trip + absent-when-unset).
  All 92 suites green under both default and `TZ=UTC`.

### PLAN-GRADE-REWORK (approved subset: G1, capitalFactor-delete, G4, G5, G6) — dimensionally-honester grade (0.70.0, 2026-07-25)
The owner-approved subset of the grade rework, re-implemented fresh against current `main` (the six chunks
of a prior far-behind branch were READ as a reference implementation and PORTED, not cherry-picked — the
tangled G2 deployable-fold and G3 per-mode-reference work were deliberately LEFT OUT). All five changes are
STRUCTURAL (fix a dimensional/compounding/plumbing defect), not calibration — every constant introduced is
a NAMED PLACEHOLDER with `n≈0`. `js/rating.mjs` + `js/estimators/families.mjs` are app-imported, so these
change the deployed Finder/Watchlist grades too (owner-approved visible change).
- **G1 — the four grade caps centralized inside `rateItem`.** `applyGradeCaps` applies thin → phase-basing
  → sub-floor → reach in ONE fixed order (harshest last wins) and returns the R7 `cappedBy` binder. The
  screen render site used to stack three of the four caps OUTSIDE `rateItem` (a returned grade was
  provisional, Flaw 7); it now passes the cap VALUES/flags in. PURE RELOCATION — proven byte-identical
  across all 240 cap-combination rows before/after.
- **`capitalFactor` DELETED (G2/O3).** The old per-unit-price haircut (1m→1.0 … ~46m→0.6) is removed
  outright — at current capital a big-ticket lane must not be penalized for costing more per unit. NOTE
  the deployable-capital rank fold that O3 pairs with the deletion is the DEFERRED half (out of this
  subset), so the rank stays per-unit for now; this just removes the haircut, it adds no replacement term.
- **G4 — geometric-mean `riskMult` + kill the momentum double-count.** `score = round(rank ×
  geomean(regime·mom·liq·confidence))` — the geometric mean (O6) replaces the raw product so four sub-1
  haircuts no longer compound into an over-harsh discount. The `mom==='breakdown'` penalty fired BOTH in
  `momFactor` (×0.45) AND in the rank's `pFillIntraday` (`PFILL_BREAKDOWN_PENALTY`); G4 drops `momFactor`'s
  breakdown branch (keeps only breakup chase-risk), so a breakdown is penalized exactly once end-to-end.
- **G5 — saturating TTF.** `rankScore`'s fill-speed term is `1/(days + TTF_SAT_DAYS)` instead of a raw
  `1/days` floored at a minimum — monotone-decreasing in TTF but BOUNDED as TTF→0, so the most-leveraged /
  least-measured input can't unboundedly inflate the rank. The retired `TTF_FLOOR_DAYS` const was deleted.
- **G6 — a `(thin)` confidence MARKER (O5): mark, don't shrink.** When a row's fill call rests on a thin
  reach sample (`pFill.n < CONF_THIN_N_FLOOR`) the render appends `(thin)` to the letter — score/grade/
  ordering UNCHANGED. Investigation finding (required by O5): the trigger is the pFill reach `n` only —
  `placement` is a price POSITION (count(≤x)/n), and IQR is band WIDTH; both are orthogonal to the
  proportion's sample-size uncertainty (binomial SE ~√(p(1−p)/n)). ttf `n` is excluded (always the prior
  in production → would mark everything). The app Finder threads no `n`, so it is never marked. This is a
  THIRD "thin" (gp-flow CAP vs liqClass bucket vs this confidence marker) — one label, tooltip-disambiguated.

### PLAN-MULTI-PEAK-WINDOWS chunks 1–3 — surface a SECOND prominent diurnal window per side (pipeline/pure-fn only, NO APP_VERSION bump, 2026-07-24)
Every diurnal read collapsed a day's hour-of-day shape to ONE dip cluster + ONE peak cluster, losing the
real second window several items carry (Primordial boots: a reliable-reach overnight peak AND a
higher-ceiling afternoon peak; black dragon leather the same). Chunks 1–3 surface the second window,
inform-only:
- **Chunk 1 (`js/windowread.mjs` `hourProfile`)** — a new pure `rankExtrema` helper finds ALL local
  extrema on the circular per-hour deviation series and ranks them by **topographic prominence**
  (valley-depth to the nearest more-extreme point ÷ that side's own `hiSpread`/`lowSpread`). This ONE
  statistic is both the gate and the noise guard — it subsumes the original draft's separate
  hour-gap + trough-depth constants (only `SECOND_PROMINENCE_FRAC = 0.3`, a labelled PLACEHOLDER n≈0,
  remains). ADDITIVE `peaks`/`dips` arrays (length 1–2, prominence-ranked); `peaks[0]`/`dips[0]` are
  the SAME objects as the unchanged `peak`/`dip` (deep-equal — the circular global extremum always
  scores `prominenceFrac === 1.0`, so nothing outranks the existing primary), `peaks[1]`/`dips[1]` the
  only new info. Peak+dip detection ship together (symmetric algorithm). The plan's original separate
  "elevation floor ≥ 0" gate is deliberately DROPPED — folded into prominence (a below-baseline point
  can still have real prominence; a least-bad-of-a-flat-plateau point fails the prominence gate anyway).
  A perfectly flat profile yields ZERO candidates by construction (spread 0) — no manufactured window.
- **Chunk 2 (`diurnalTimedLap`)** — index-aligned `askReaches`/`bidReaches` arrays; index 0 REUSES the
  existing scalar `askReach`/`bidReach` (byte-identical, incl. the stale-to-live bid guard), index 1
  scores the secondary window's own level via the SAME `recencySplit`/`windowStats` pattern, one window
  over. The scalar `bidReach`/`askReach` fields are untouched.
- **Chunk 3 (`pipeline/lib/emit.mjs` `formatTimedLap`)** — appends a trailing `also ASK …/also BID … —
  second elevated/depressed window (n≈0, inform)` clause per side present, on the SAME joined line
  (one-line-per-item house rule), no new NOTE_KIND / render tier. Zero changes at the three consumers
  (`quote-items`/`screen-flip-niches`/`watch-positions`) — they already push `formatTimedLap`'s return.
This is ADDITIVE + zero-ripple: the existing `peak`/`dip` fields and all 8+ consumers are untouched in
behavior (pinned by a deep-equal fixture). Inform-only, n≈0 — never gates/prices/ranks (per the
`f1-gates-decisions-not-description` memory, it ships without an F1 gate BECAUSE it moves no decision).
**No `APP_VERSION` bump**: `js/windowread.mjs` is app-imported (via `js/trends.js`) but chunks 1–3 add
fields nothing in the app reads yet — the deferred chunk 4 (Trends chart marker) would be the only
app-visible surface. Chunks 4 (chart marker) + 5 (declare-thesis echo) are DEFERRED to the backlog.
Fixtures: `windowread.test.mjs` (flat-no-spurious, genuine-two-peak, shallow-shoulder-rejected,
dip-side mirror, thin-history, rank-1-equals-primary deep-equal), `dt4-timedlap-coverage.test.mjs`
(index-0 parity + secondary reach), `render.test.mjs` (0/1/2 trailing clauses, one line).

### DT5 — Trends tab's `★` diurnal badge swapped onto `hourConcentration` (`js/trends.js`, APP_VERSION 0.68.0, 2026-07-23)
The last chunk of PLAN-DIURNAL-TIMING: `js/trends.js`'s diurnal chart readout computed its OWN ad hoc
`clean` predicate (`net>0 && !prof.trendDominates && concentrated && roi>=DIURNAL_MIN_ROI`, where
`concentrated` just checked the aggregate dip/peak window boundaries weren't degenerate) to decide
whether to show the `★` "clean diurnal candidate" badge — a second, independently-computed answer to
the same "is this a real diurnal cycle?" question DT1's `hourConcentration` (`js/windowread.mjs`) now
answers canonically via circular mean-resultant-length R over each day's own trough/peak hour. Left in
place, this was the two-competing-definitions failure CLAUDE.md's process rule §8 warns about, just at
the metric level rather than the note-text level. Fix: `renderDiurnal` now calls
`hourConcentration(profSeries, {nights})` and gates the badge on `.clean`. **Judgment call**: kept the
after-tax ROI floor (`DIURNAL_MIN_ROI`) as a SEPARATE, still-live AND-ed gate — cycle cleanliness and
lap profitability are different questions; a clean but unprofitable cycle still isn't a tradeable ★.
Dropped the old `trendDominates`/`concentrated` shape entirely rather than keeping it as a parallel
check. The degrade path (`hourConcentration` throwing or returning falsy on thin history) falls through
to `clean=false` — no broken badge, matching the existing "not enough history" framing elsewhere in the
same function. Thresholds (`HOURCONC_MIN_DAYS`/`HOURCONC_MIN_R`/`DIURNAL_MIN_ROI`) remain PLACEHOLDER,
n≈0 (rule 4). This is the one point in the whole DT1–DT5 program that touches deployed-app rendering,
so it's the one that bumps `APP_VERSION` (0.67.0 → 0.68.0); DT1–DT4 were pipeline/pure-fn-only.

### STALE-LIVE-PRINT guard — `QUICK_FRESH_MIN` freshness bar, distinct from the reliability floor (pipeline stdout, no APP_VERSION, 2026-07-21)
The failure: a positions read reported "live instabuy 39.75m" on Ancient godsword and drove a `pace … ⚠
lagging` read off it — but that `/latest` instabuy was **64 minutes old**. The wiki serves the last actual
instabuy/instasell TRADE, and on a thin big-ticket item a side can sit an hour stale while the price moves
(the true live instabuy had fallen ~500k to 39.25m). Nothing surfaced the age because GATE 0's only staleness
consumer is the **90-min `STALE_QUOTE_MIN` reliability floor** ("is this even a price?" → NO-READ) — anything
under 90m rendered as a live tick. Fix: a SECOND, much shorter **`QUICK_FRESH_MIN` (~15m) DISPLAY/PACE
freshness bar** in `js/quotecore.js`. `computeQuote` now exposes `quickStale:{buy,sell}` on the row (a side
past the fresh bar but under the reliability floor — so the quote stays *reliable*, it just isn't a live
tick). Consumers: (1) `js/windowread.mjs` `reachMargin`'s `pace()` returns a `{stale, ageMin}` marker instead
of a false lagging/on-pace comparison when the driving side is stale; (2) `quote-items.mjs` renders the age on
the windowExit "live instabuy" clause, prints `pace n/a (live Nm stale)`, and emits a per-item `⚠ stale live
print` note (core tier, `render.mjs` NOTE_KINDS) on ANY lot — naming the stale side + age and pointing at the
fresher side as the truer current level; (3) `watch-positions.mjs`'s held-note block carries the same flag via
`emit.mjs heldNoteBlock`'s new `staleLive` field; (4) `read-window-range.mjs` tags "live now" lines and the
reach-margin pace line. Tests: `quotecore.test.mjs` (a 64-min print is display-stale yet reliable),
`windowread.test.mjs` (stale side → `{stale}` marker, ask/bid symmetric, fresh side → real pace). This is the
in-code enforcement of the fresh-read rule for a class the reliability gate structurally couldn't catch —
`docs/MARKET-ANALYSIS.md` (`quote-items.mjs` facts) + `/positions` SKILL (v1.44) carry the doctrine.

### The REACH-MARGIN FADE check — `reachMargin`, folded into `askExitRead` (pipeline stdout, no APP_VERSION, 2026-07-20)
The reach COUNT + placement percentile say "does this level print" but not whether the CUSHION over (ask) /
under (bid) the level is FADING — the signal that a "recent 3/3 reached" ask is quietly settling ONTO a cooling
peak. The godsword taught it live: 40.60m reached 3/3 recent while the cushion over it collapsed +1.3m→+0.1m,
and "rising +6.5% vs the 2-week base" masked the fade; the mask was the counterexample (20.59m at p7, ~+450k
cushion, correctly conservative). Now computed, not hand-read: **`reachMargin(days, side, level, …)` in
`js/windowread.mjs`**, folded INTO the shared `askExitRead` so it rides BOTH surfaces automatically (zero new
fetch — reuses the per-day `windowStats` buckets + the in-hand `hourProfile`). Three reads: (1) `trend`
`fading|stable|extending` — sign of the newer-vs-older-half mean-cushion delta over the recent `MARGIN_NIGHTS`
(7) days at `MARGIN_FADE_FRAC` (0.3%, placeholder); (2) `cushionNow`; (3) `pace` — today's live vs the
reaching-day median at THIS hour-of-day, emitted whenever there's data (sparse still informs a low-liquidity
item, strong on a liquid one — Ben's call), null at an unsampled hour. **Symmetric** ask/bid (a bid running too
deep to fill is the mirror). Renders as the full `reach-margin:` block on `read-window-range.mjs --ask/--bid`
and a compact clause on the `/positions` `↗ windowExit` note; a lean summary rides `suggestions.jsonl` via
`windowExitShadow` for F1. **Inform-only** (tier `context`) — never moves the verdict/price/gate; thresholds are
placeholders (rule 4). `/positions` v1.43 documents the read; `js/windowread.mjs` owns the constants. No
`APP_VERSION` bump (the browser doesn't call it yet).

### Diurnal windows labelled in BOTH local + UK zones — `fmtHourRange` (pipeline stdout, no APP_VERSION, 2026-07-20)
Every diurnal window the tools emit (the `↗ windowExit` peak-window note on `quote-items.mjs --positions`, the
DIP/PEAK headers in `read-window-range.mjs`'s hour-of-day profile) is an hour-of-day computed with LOCAL getters —
so it reads in the runner's zone (Pacific for Ben) while OSRS demand is UK-driven. Stating a window in one basis
and reasoning in the other was a **recurring narration error** (Ben, 2026-07-20: a buy-limit note read off a stale
cached dump got blamed on GMT/Pacific — the limit math was fine, but the underlying window-basis confusion is real).
Fix: `fmtHourRange(startH,endH)` in `js/money-format.js` renders both — e.g. `01:00–03:00 PDT / 09:00–11:00 UK`. The
local⇄UK offset is Intl-derived per instant (`ukHourOffset`), so it's DST-correct for **both** zones (≈+8h most of the
year, ±1h during the ~2-week transition mismatch) rather than a hardcoded +8; `localTzAbbrev` names the local side.
Wired into `quote-items.mjs` (windowExit note) and `read-window-range.mjs` (DIP/PEAK headers); the compact `→ BID/ASK`
recommendation line stays local-only to avoid bloat. No app-behavior change (the browser doesn't call the new
export yet) → no `APP_VERSION` bump. **Immediately surfaced a live mislabel:** the `godsword-uk-day-peak` thesis
resolves to a 17:00–21:00 PDT peak = **01:00–05:00 UK** (UK small hours, not UK day) — the name's basis is wrong,
flagged for re-derivation.

### PLAN-AMPLITUDE-SCAN — the `amplitude` 24h-cycle discovery lane + THE SWAP (console-only, no APP_VERSION, 2026-07-19)
A new `--mode amplitude` flip-niche: buy the daily TROUGH, sell the daily PEAK, hold ~a day, cycle — the
big-ticket-that-oscillates-daily class (Masori-body class) the band screen is structurally blind to (band
prices the 2h band so a ~day-long ~4% swing reads ~0% at the 2h grain, and its `net×P÷TTF` rank buries a
day-long fill at P~0.06/ttf~26h). Built as a 4th DECLARATIVE spec over the existing machinery, NOT a
`cycle=t` engine (§6 verdict): **A1** a pure `js/amplitudescreen.mjs` — two-stage gate (Stage-1 attenuated
daily-range proxy off the 6h archive picks the fetch pool → Stage-2 exact `amplitudeGate` off one full-day
`windowStats(series1h)`: after-tax daily-amplitude floor, both-leg recent-3 daily reach + full-window
fallback (staleOptimistic-guarded), trend/knife guard) + the deployable-units min; fixture-tested, no
fetch. **A2** the `amplitude` spec in `FLIP_NICHES` (`gate:'amplitude'`→`gateAmplitudeCandidates`,
`estimator:'amplitude'` = the two-leg daily-reach family so the STANDARD `net×P÷TTF` rank/grade/suggestions
carry it, `priceBasis:'daily'`) + `renderAmplitudeMode`'s daily-cycle console table. **A3** a `--hold-days`
parameter (1 / the 1.5-day day-crossing experiment) + `weekdayProfile` (js/windowread.mjs — the genuinely-new
day-of-week seasonality read; no day-of-week tooling existed). **A4 / THE SWAP** value→**Invest** label
rename + `--mode invest` alias (the `value` KEY stays — a key rename forks the suggestions ledger/goldens);
**`amplitude.inAll=true` and `value.inAll=false`** so `--mode all` runs band+churn+amplitude (value stays
runnable via `--mode value`/`--mode invest`). **A5** the make-or-break measurement — the `amplitude` shadow
block on `suggestions.jsonl` + `join-amplitude-outcomes.mjs` (replays each pick against the next `holdDays`
of the 1h archive for a would-have-fill UPPER BOUND) + the retro-join lane rollup into `/analyze`. **A6** the
one real dedup — `eachLiquidCandidate` extracts the shared candidate-loop boilerplate all three gate stacks
(band/value/amplitude) repeated; replay goldens pin band/churn/value byte-identity. Launch is console-only +
inform-first (excluded from `screen.json`, no app tab); every threshold is a PLACEHOLDER (n≈0) — the lane is
a hypothesis until the shadow replay + realized retro-join earn it. Live trial: amplitude surfaces the class
(Inquisitor's mace / Arcane sigil / Torva / Nightmare staff / Bellator ring) and `--mode all` runs amplitude
not value. No `APP_VERSION` bump (console-only pipeline; the registry addition is app-safe — verified the app
module graph evaluates and estimateRank on the amplitude spec returns a harmless null 'daily' pair).

### PERF-1 + LOCAL-FILE1 — `loadBands` off flat files onto the SQLite archive; local watchlist/ignore write-back (0.65.5, 2026-07-19)
Two independent fixes from the same session. **PERF-1**: `loadBands` (`pipeline/lib/marketfetch.mjs`)
was reading EVERY retained day-file under `.cache/bands/` (90-day retention, grown to 359MB/17 files)
on every single `/scan` pass just to pull the ~24 needed 5-minute windows — measured at 45-70% of
total wall time. Migrated onto the Tier-1 SQLite archive (`marketAt('5m', w)`, mirroring
`loadAll24hRolling`'s check-before-fetch pattern) — cut a warm `--mode all` pass from ~3-5s to
~1.9s, and removes the unbounded future growth (the flat-file cache was on track to get 5x worse
over the next couple months). `loadHistBands` (the outcome-join's own reduced per-item cache) is
untouched — separate function, separate cache. The dead `.cache/bands/` directory was deleted;
`BANDS_RETENTION_DAYS`/`BANDS_DIR` are gone (the archive is append-forever by policy, no retention
pruning needed). New coverage: `pipeline/test/loadbands.test.mjs`.

**LOCAL-FILE1**: Ben's watchlist toggles in the browser (`pushWatchlist`/`pushIgnored`, `js/ui.js`)
only wrote back to the tracked `watchlist.json`/`ignored-items.json` when a GitHub token was
configured (the mobile/Pages path) — on localhost, with no token, additions lived only in
`localStorage` and were invisible to the pipeline/console screen, causing a silent 1-vs-23-item
mismatch Ben caught by comparing the app's Watchlist tab to the console output. Since "the local
server IS the app" (Pages was the early proof of concept), `dev-server.mjs` now exposes `POST
/api/local-file?path=<allowlisted file>` — a zero-git local write, same discipline as the existing
`/api/scan` — and the two push functions try it first on localhost, falling through to the GitHub
path unchanged everywhere else. `watchlist.json` backfilled to the 23 items already in Ben's
browser state as a one-time manual sync.

### AC4a — percentile-placement + grain-aware reach rendering on `read-window-range.mjs` + `--json` (pipeline-only, 2026-07-17)
`PLAN-REACH-CALIBRATION` AC4a (+ AO2). A scored `--bid`/`--ask`/`--exit` on `read-window-range.mjs` now
reports its PERCENTILE PLACEMENT in the trailing daily-low/high distribution BESIDE the existing reach
count — e.g. `--ask 398 → would have been reached on 1/14 day(s) · recent 0/3 · placement p93 of the
14-day daily-HIGH distribution`. This is the descriptive reframe of Finding 3: "reached k/N" only asks
whether the 1h-bucket AVERAGE crossed a level, so a low count on a liquid book read as a false mirage
warning (Soul rune's ~20+ real 397–399 fills vs "reached 1/14"); the placement says WHERE the level sits
historically, with n stated (process rule 4). The price→percentile primitive is a new pure
`placement(sortedAsc, x)` in **`js/windowread.mjs`** — the shared js/ home beside `quantLow`/`quantHigh`
(the inverse direction), chosen over reaching into `pipeline/lib/fill-placement.mjs`'s `cdf` (calibration
code built for AC1's study, a different module layer); `cdf` now DELEGATES to `placement` so there is ONE
implementation. Where the Tier-1 archive (`lib/archive.mjs`, read-only + best-effort) has ≥3 covered
window-days, a less-smoothed **5m-grain** reach/placement rides ALONGSIDE the 1h figure (labeled, a LOWER
BOUND on the true gap per AC2), degrading cleanly to 1h-only otherwise — in testing it fired for liquid
items over a broad window (Soul rune 398 → 5m reached 3/7 · p57, materially less alarming than the 1h
1/14 · p93) and cleanly went 1h-only on a narrow/off-peak window. AO2's `--json` folded in on the same
touch: it dumps the assembled per-item result objects to stdout (the `analyze-record`/`analyze-fill-placement`
non-render `--json`→stdout convention, NOT `writeLastReport` — this command builds no render.mjs sections);
default markdown stdout is byte-identical when `--json` is absent (the console→`log` gate, same pattern
`analyze-fill-placement.mjs` uses). **NOT built, explicitly out of scope:** any "safe ≈ pXX" threshold or
recommendation — the placement is PURELY DESCRIPTIVE. AC3's calibrated liquidity-scaled safe quantile did
not proceed: AC1's evidence gate FAILED (the Finding-2 size-share knee is unobservable on our own fills,
"GATE RESULT: NOT MET"), so there is no calibrated basis for a "safe" annotation; the trust judgment (distrust
near the historical extreme on a thin book, trust deeper into the tail on a deep book) stays in the
human/skill + `docs/MARKET-ANALYSIS.md` layer. New tests in `pipeline/test/windowread.test.mjs` pin
`placement`. No `APP_VERSION` bump: `js/windowread.mjs` gained a new pure export no app code calls yet, so
no browser-visible behavior change. `docs/MARKET-ANALYSIS.md` Finding-3 guard reconciled in place (the
reach-count-only framing is superseded by placement, not appended-to); `README.md` inventory + PLAN updated.

### AC1/AC2 fill-placement calibration study — the knee does NOT replicate on our own fills (INVESTIGATION only, pipeline-only, 2026-07-17)
PLAN-REACH-CALIBRATION's evidence gate. New READ-ONLY command `pipeline/commands/analyze-fill-placement.mjs`
(pure core `pipeline/lib/fill-placement.mjs`, tested by `pipeline/test/fill-placement.test.mjs`) joins every
closed sell lot to same-day 1h bucket data and measures WHERE realized `sellEach`/`buyEach` cleared in the
trailing daily-high/low distribution (the `quantHigh`/`quantLow` percentile machinery) as a function of
volDay (→ `qEvidence`) and `sizeShare` = qty ÷ the CORRECTED composed rolling-24h volume (`rolling24FromTs1h`,
NEVER the broken `/24h`). AC2 rides along — the 1h `avgHighPrice` vs same-hour archive-5m max smoothing bias.
A NEW file, not an `analyze-record.mjs` mode: that command's contract is "no fetch, no writes, never a
commit/sync path", and this study fetches live `/timeseries?1h` + reads the archive. Builds NONE of
`safeQuantile`/`qEvidence`/`impactFold` (AC3) and touches NO live pricing/gating surface.

**Honest finding (rule 4 — the whole point of this chunk): the Finding-2 size-share knee does NOT replicate,
and CANNOT be tested on our own fills.** (1) Finding 2's shares were computed on the broken `/24h` denominator
and are inflated ~6–16×; on the corrected rolling-24h volume every placeable lot sits **below ~0.74% share**
(Soul rune 25k = 0.07%, Raw anglerfish 10k = 0.41%, not the 0.56%/6.6% Finding 2 reported). We have ZERO fills
in the ≥1% "impact" regime the knee describes — the only >1%-share lots are qty-1–5 lots of thin items, not
large tranches. (2) Within the observed 0–0.74% band there is no monotone degradation: pooled
Spearman ρ(share, placement) = +0.02 (≈0, wrong sign for a knee); the p80 bump in one share bucket is just the
one liquid item (Soul rune) we sold aggressively — a liquidity effect, not a share effect. The per-item
cross-item ρ = −0.30 (n=28) is weak, small-n, and confounded with liquidity. **AC2:** the 5m-max-vs-1h-avg
smoothing bias is tiny and flat (median 0.36–0.56% across all volume buckets, ρ=+0.09), and is only a LOWER
BOUND (the 5m value is itself an average). **Gate result: NOT MET** — the knee is unobservable on our ground
truth. The plan should stop at AC1 + AC4a's descriptive percentile rendering; AC3's calibrated SAFE threshold
should not proceed on this evidence (a coordinator + Ben ruling owns the go/no-go). Coverage caveats: only
102/227 sells placeable (the early period 07-02→07-07 exceeds the live 1h's ~15d reach), and the sample is
heavily clustered (top items 25/25/23/19/12 lots). No `APP_VERSION` bump (pipeline-only, no deployed-app
change). Docs: README "Map of the repo" (command + lib), PLAN-REACH-CALIBRATION AC1/AC2 marked DONE with the
finding.

### F1 calibration study — the gate cleared, the evidence is thin (INVESTIGATION only, no constant graduated; pipeline-only, 2026-07-17)
F1's documented sample gate (n≥30 per side×pctl×class×regime cell, ≥5 cells) cleared for the first time
(`join-outcomes.mjs --report`: "5 cell(s) clear n≥30. F1 MAY open" — PLAN.md's "currently 1" was stale).
Ben asked for an F1 investigation kicked off now. Delivered `pipeline/commands/f1-calibrate.mjs` — a
**read-only, PROPOSAL-ONLY** calibration study over the derived `outcomes.json` that touches NO live
pricing/gating code (`trendcore.js` and `js/estimators/families.mjs` are unchanged). It (1) re-audits the
gate, (2) prints P(fill)/median-TTF curves by side × class × band-percentile, and (3) proposes
class-conditional `patientTargets` percentiles + fitted `PFILL_*` / `TTF_*` magnitudes, each with
supporting n + a confidence label. Test: `pipeline/test/f1-calibrate.test.mjs` (9 checks, incl. a
drift-guard tying `MIN_N_F1`/`MIN_CELLS_F1` to `join-outcomes.mjs`).

**Honest findings (rule 4 — this chunk is entirely about this).** The gate IS computed correctly against
its own spec: the F1-gate line keys on regime, and all 5 cleared cells are 100% reconstructed
`stateAtFill.regime`, ZERO from the `'noreg'` fallback — regime is genuinely controlled, not just labeled.
(The `--report` 2D table's regime-COLLAPSED "cells clearing" side-totals differ from the 4D gate count —
display-only; the verdict line is right.) BUT the 5 cells are lopsided: **4 flat + 1 rising + 0 falling**,
and the lone rising cell (`buy|0-20|mid`, n=31) is **68% one item (Abyssal bludgeon)** — not broad. So
the confound is controlled only within `flat`. Directional proposals are trustworthy — thin buys under-fill
at the 0.20 percentile (P≈41% vs mid/liquid ≈72–75%, so thin needs a shallower percentile), sell 0.80 is
well-placed (P≈94–100%), and `TTF_INTRADAY_PRIOR_SEC` (12h) is ~10–100× too slow (realized intraday
first-fill 7–27m, round-trip hold median 0.9h). Magnitudes are NOT trustworthy: `TTF_MULTIDAY_PRIOR_SEC` is
UNTESTABLE (no multi-day lots, max hold 23.5h), `TTF_REF_VOL` unfittable (bimodal volume), and per-class
percentiles/`PFILL_*` rest on weak or proxy-based n. **CALIBRATION (the actual constant changes) remains a
separate, ungraduated decision pending Ben** — no live constant moved; no `APP_VERSION` bump (pipeline-only,
no deployed-app change). Docs: README "Map of the repo", PLAN.md F1 (stale count corrected, findings recorded,
F1 explicitly NOT marked done).

### The `estimatePair` sell-top proposal became a named model registry (0.65.3 → 0.65.4, PLAN-PIPELINE-COMPOSITION PC3, 2026-07-17)
The one DESIGN chunk of the composition wave (PC1 = the resolver, PC2 = the mechanical file split; this
lands on top). The sell-top proposal step of `estimatePair` — previously the neutral fold as inline math
plus the PB4 pressure trial as a `{pressureExit:true}` boolean that overrode both legs mid-function — is
now a named, registered MODEL under `js/estimators/sell-models/`: `reach-fold.mjs` (the neutral fold,
verbatim; DEFAULT + always-on shadow) and `pressure.mjs` (the PB4 trial, verbatim), keyed in
`SELL_TOP_MODELS` (index.mjs). `estimatePair` is now the SHELL/spine only — it preps shared inputs,
delegates the buy+sell proposal to the active model, then applies the non-skippable floors a model CANNOT
bypass (declared-exit anchor → anchor nudge → ordering clamps [buy ≤ live, sell ≥ live] → BE floor last).
A model chooses only its outer clamp bound (a pressure deep bid below the band low, a fully-reliable
pressure ask above the 24h high); the live floor + BE floor are the shell's. **Byte-identical**: the full
suite stays green (`estimators.test.mjs` unchanged assertions pass under `reach-fold` active; new PC3
assertions pin `{sellModel:'reach-fold'} ≡ default` and `{sellModel:'pressure'} ≡ {pressureExit:true}`),
and the barrel re-exports the `EST_*`/`PRESSURE_EXIT_REL_FULL` constants + `SELL_TOP_MODELS` so every
import path resolves unchanged (check-imports: 353 imports). Selection is wired through PC1's resolver:
**`--est-sell reach-fold|pressure`** (new), **`--pressure-exit` = legacy sugar** for `--est-sell pressure`
at all three call sites (an explicit `--est-sell` wins). **Active-plus-shadow, generalized**: `resolve()`
gained an optional `shadowPool` (→ `shadow` = pool minus active) + `compose.shadowModelsOf(registry)` pools
the `defaultShadow:true` models; when `pressure` is active the neutral `reach-fold` rides `SELL_MODEL.shadow`
and still logs the unbiased retro co-log to `suggestions.jsonl` — the mechanism that lets `safe-quantile`
(PLAN-REACH-CALIBRATION AC3) ship later as ONE registry line + a shadow model, no shell change. Also folded
the PC1 pickup: `--mode all`'s flip-niche set is now config-overridable via `pipeline-config.json`
`"modes":[…]` (an ARRAY resolved through the same precedence resolver; absent ⇒ `ALL_MODE_KEYS`,
byte-identical). `APP_VERSION` bumped because the browser-fetched `js/estimators/` module graph changed
(new files in the `export *` graph the app's `js/market.js` pulls), even though app-visible behavior is
unchanged — same convention as PC2. Docs: README "Map of the repo" (compose + the sell-models directory),
`docs/ARCHITECTURE.md` (the composition invariant — register a variant, don't thread a boolean),
`docs/MARKET-ANALYSIS.md` (the named-model framing, reconciled in place).

### `js/estimators.mjs` split into a directory behind a barrel (0.65.1 → 0.65.2, PLAN-PIPELINE-COMPOSITION PC2, 2026-07-17)
A PURE MECHANICAL file split — zero behavior change, proven by the full suite (all 66 test suites incl.
`estimators.test.mjs` + the acceptance/replay goldens that pin exact estimator output) staying green, a
byte-identical live `quote-items` A/B (HEAD monolith vs the split), and the headless smoke. The 659-line
`js/estimators.mjs` god-module (the N6 note in PLAN-ARCH-DOCS-AUDIT) held three distinct sub-concepts;
it is now the BARREL (`export *`) over four one-concept files under `js/estimators/`:
`families.mjs` (the P(fill)/TTF family estimators + the `ESTIMATORS` registry, `estimateRank`/`rankScore`/
`quotedPair`/`fmtTtf` + the founding header), `reach.mjs` (the reach-conditioning helpers `reachRelief`/
`dayHighFrom5m`/`askReachFactor`/`asymEstimate` + their constants), `pair.mjs` (the reconciliation price
estimator `estimatePair` + `entryDoctrine` + its `EST_*` constants), and `cells.mjs` (`EST_HEADERS`/
`estPairCells`/`estConfLean`). **Every existing import path is unchanged** — the app's `js/market.js`
(`import { estimateRank }`) and the pipeline shim `pipeline/lib/estimators.mjs` (`export * from
'../../js/estimators.mjs'`) both resolve exactly as before (check-imports: 348 imports across 10
entrypoints resolve). families↔reach is a runtime function-reference cycle (asymEstimate needs
estimatorFor/rankScore; estimateRank needs askReachFactor) — ESM-safe since both uses are at call time.
`APP_VERSION` bumped because the deployed `js/` file set changed (browser-fetched ES modules, no build),
even though behavior is byte-identical. This is the mechanical relocation PC2 promised; PC3 (the named
sell-model registry that replaces the `pressureExit` boolean) lands the one design change on top of this
structure. README "Map of the repo" carries the barrel + four-file entries.

### Agent-readable market-read dump (quiet-by-default, `--verbose` opt-in) + the Finding-3 reach-count docs guard (2026-07-17, `pipeline/lib/cli.mjs`+the three market-read CLIs+`docs/MARKET-ANALYSIS.md`+`/scan`+`/positions` skills — NO APP_VERSION, PLAN-REACH-CALIBRATION AO1+AC-0)
Two small, independent fixes riding the first two steps of the reach-calibration roadmap
(`PLAN-REACH-CALIBRATION.md`). **AO1:** `screen-flip-niches.mjs`/`quote-items.mjs`/`watch-positions.mjs`
now always write their render.mjs report object to a gitignored `pipeline/.cache/last-report/<kind>.json`
(`writeLastReport`, `pipeline/lib/cli.mjs`) — the exact structured data the markdown table is rendered
from, so an agent reading the pipeline no longer has to re-parse a ~480-line stdout dump. Shipped with
`--quiet` as the opt-in flag, then revised same-day after review: a flag an agent can forget to pass
doesn't force the habit of actually reading the dump, so the default is flipped — quiet-and-dump-only is
now what a bare run does, and `--verbose` opts INTO the markdown table (the "paste this to Ben" case,
which `/scan` §1 and `/positions` §1's canonical invocations now pass explicitly). **AC-0:** Finding 3
(from the same session's live pricing work) had no written home — "reached N/14" off
`read-window-range.mjs --ask/--bid` counts days where the hourly bucket AVERAGE crossed a level, which is
stricter than what a resting order needs; Soul rune's own ~20+ closed lots fill routinely at 397-399
despite a "reached 1/14, recent 0/3" read. A guard paragraph in `docs/MARKET-ANALYSIS.md` §4 (judge by
liquidity — distrust only near the historical extreme on a deep book, stay near center on a thin one —
never by the raw count alone) plus a pointer from `/scan`'s RC1 bullet stop the next session re-rejecting
a normal above-average ask. Placeholder until AC4a's percentile-placement read replaces it.

### Two pricing-optimism findings encoded from real fills (2026-07-17, `js/quotecore.js`+`js/estimators.mjs`+`docs/MARKET-ANALYSIS.md`+`/scan` skill — NO APP_VERSION)
Two facts kept getting re-derived session after session because nothing durable recorded them.
(1) **Quick can be the wrong way round vs a true instant cross.** `quickBuy`/`quickSell` (`js/quotecore.js`
`computeQuote`) are built from the wiki `/latest` endpoint's recent AVERAGED low/high, not the literal
top-of-book price at the moment of a click. Ben ran five real 1-unit instant buy→sell round trips
(RuneLite, logged in fills.json/positions.json) and compared them against `Quick`'s own quoted net;
four of five were clean comparisons (blood rune was mid-move) and all four showed the model's legs
reversed relative to the real fill order, with the true round-trip loss running 3–5× worse than
Quick's quoted net (n=4, same-day — not a calibrated multiplier). Full writeup: the header comment
above `computeQuote` in `js/quotecore.js`; one-line pointer in `docs/MARKET-ANALYSIS.md` §1.
(2) **The reach-relief "small clip clears at a better price" premium collapses as tranche size grows
relative to daily volume.** Cross-referencing real closed lots (positions.json vs fills.json) across
Soul rune, Blood rune, Prayer potion(4), Super restore(4), Ruby dragon bolts (e), and Raw anglerfish
found a rough knee: clean fills below ~0.5% of daily volume, visible degradation by ~0.7–1%
(Prayer potion(4), Super restore(4)), and the premium fully gone by ~5–7% (Raw anglerfish's
9,890-unit tranche sold at a net loss after tax despite nominally selling above the buy price — its
own 15,000-unit buy limit is ~10.4% of its daily volume, structurally oversized for its own liquidity
depth). This is the real-data explanation for why `--pressure-exit` (`js/estimators.mjs`
`estimatePair`) was found too optimistic this session (Water orb) and stays opt-in/`--publish`-refused.
Full writeup + numbers: the `/scan` SKILL.md "Asymmetric ask-reach read" bullet (v1.63); one-line
pointer in `js/estimators.mjs`'s `reachRelief` header. Both findings are prose-only, small-n
(n=4 / n≈6), explicitly not folded into any threshold or gate — evidence to score against, not a
calibration.

### watch-positions.mjs cadence tiers re-scaled 1/2/3 → 3/5/15 (2026-07-16, `pipeline/commands/watch-positions.mjs`+`pipeline/MONITORING.md`+`/positions` skill — NO APP_VERSION)
Ben's call: the old TIGHT/MED/LOOSE tiers (1m/2m/3m) were all "hair-trigger" by GE fill-time
standards — even the loosest tier matched what should be the tight one. Re-scaled so `CADENCE_TIGHT`
(actively managing a live situation — falling/thin-big-ticket-volatile) = 3m, `CADENCE_MED` (ranging
scalp / thin / unconfirmed regime) = 5m, `CADENCE_LOOSE` (stable liquid, narrow band — the ordinary
glance case) = 15m. Reconciled the matching table + example command in `pipeline/MONITORING.md` and
the two "not the old hair-trigger cadence" cross-references (`MONITORING.md`, `/positions` skill).


### Incidental-inventory filter is code-enforced, both surfaces (2026-07-16, `pipeline/commands/watch-positions.mjs`+`pipeline/commands/quote-items.mjs`+`/positions` skill — NO APP_VERSION)
Same failure shape as the sync-enforcement and held-item-exception fixes earlier this session: the
`/positions` skill's incidental-inventory rule ("a stray loot lot never earns a verdict") was prose
an agent had to apply manually every pass, and it wasn't — three ×1 rune-drop loot lots (Steam
rune, Sunfire rune, Aether rune) kept re-earning full CUT-CANDIDATE/UNDERWATER headline alerts every
single watch pass because nothing in the pipeline actually checked lot value. Fixed: both
`watch-positions.mjs` and `quote-items.mjs --positions` now filter any lot whose total value
(`qty × avgCost`) is under `NOISE_OFFER_GP` (100,000 gp — the same constant already governing tiny
offer noise) unless the item is on the watchlist, BEFORE it reaches the table/verdict loop at all —
no row, no alert. Collapsed into one `incidental inventory, ignored: X, Y` line instead. Watchlist
membership remains the exemption regardless of value.

### Tabs are real URL paths; scan analysis survives a re-publish (0.65.3, `js/main.js`+`pipeline/commands/screen-flip-niches.mjs`)
Two fixes from live use of the same-day Scan-tab work. (1) **Tab routing**: `switchTab` now writes
`#<tab>` to the URL hash on every genuine navigation (a tab click, or a programmatic jump like
"buy" → Ledger or an item name → Trends), and the app restores the tab from the hash on load/
`hashchange`. Ben's ask: "Refresh scan → should take us back to the Scan tab with the new info, not
the Finder tab" — before this, "Refresh scan"'s `location.reload()` always landed back on Finder
(the HTML-default panel), since nothing recorded which tab you'd been on. (2) **Analysis
persistence**: `screen-flip-niches.mjs --publish` was building its payload as a fresh object literal
every run, silently WIPING any `analysis` blurb set via `set-scan-analysis.mjs` on the very next
scan (including the recurring `/scan` loop's routine re-publishes, seconds later) — now reads the
existing `screen.json`'s `analysis` field first and carries it forward unless a fresh one overwrites
it. Caught because Ben set an analysis, then a routine `/scan` loop pass republished and erased it
before he'd even seen it on the page.


### Scan tab: PLAN-VIZ-LAYER's Stage-2 HTML seam built, collapsed niches, analysis blurb, real refresh, blurb moved to bottom (0.65.3, `pipeline/lib/render.mjs`+`pipeline/commands/screen-flip-niches.mjs`+`index.html`+`js/ui.js`+`styles.css`+`pipeline/commands/set-scan-analysis.mjs` new)
Several Scan-tab requests in one pass, the biggest being the Stage-2 seam PLAN-VIZ-LAYER explicitly
deferred (R6/the honesty note "nothing Stage-2 is built") — now built: **`render.mjs` gained
`renderHtmlTable(headers, rows)`**, a pipeline-side twin of `js/ui.js`'s client-side `scanTableHtml`/
`scanPressureCell` (same T1 cell shape, same markup, imports `gradeCls`/`fmtP` from
`js/money-format.js` for byte-parity). `screen-flip-niches.mjs --publish` now writes a `html` field
into `screen.json` (one pre-rendered string per niche + watchlist) as an ADDITIVE sibling to the
existing `cells` data (never a replacement — an older app build ignoring `html` still works).
`js/ui.js`'s `renderScan` now prefers `scan.html[niche]` when present, falling back to client-side
`scanTableHtml` for a screen.json published before this field existed — the fallback must stay
visually identical to the pipeline path, not a second design. An earlier same-session console
box-drawing table prototype (`pipeline/lib/cli.mjs` `consoleTable`/`consoleCards`) was explicitly
ruled OUT as a dead end for this — the app is the only target surface, never a bare terminal; those
two prototype exports remain in cli.mjs, unused, pending a decision on whether to remove them.

Also: (1) the explanatory `.scanintro` blurb moved from the top of the panel to the bottom. (2) Each
niche (Band/Churn) now renders inside a `<details>`/`<summary>` and starts COLLAPSED — the page opens
compact, click a niche's header to expand just that table (Watchlist stays a plain always-open
section — the small always-shown exception, not a collapsible niche). (3) "Refresh scan" now does a
full `location.reload()` once the local dev-server's `/api/scan` run succeeds, instead of only
re-rendering the scan panel's DOM in place. (4) A new `#scanAnalysis` mount point at the TOP of the
panel renders an optional `screen.json.analysis` HTML string — a short judgment blurb separate from
the raw tables, hidden when absent. Populated via a new small command,
`pipeline/commands/set-scan-analysis.mjs "<html>"` (or `--clear`) — a zero-refetch patch of just that
one field, since the analysis is the judgment PASS OVER an already-published scan (the `/scan`
skill's §2), not part of the scan's own deterministic output; written manually by the session doing
the read, never auto-generated.

### screen-flip-niches.mjs publishes by default now — was opt-in behind --publish (2026-07-16, `pipeline/commands/screen-flip-niches.mjs`+`/scan` skill — NO APP_VERSION)
Ben noticed his local Scan tab was 2 days stale and asked why, given this session had been running
`/scan` repeatedly — root cause: `--publish` (the flag that writes repo-root `screen.json`, what the
app actually reads) was opt-in, and every `/scan` read this whole session correctly ran WITHOUT it
per the then-current skill doctrine, so nothing had refreshed the file since the last manual publish.
Fixed by flipping the default: `screen-flip-niches.mjs` now writes `screen.json` on every run unless
`--no-publish` is passed. **Publishing here is the local file write only — it is NOT a git commit**;
committing/pushing `screen.json` to `main` remains a separate, deliberate step (the once-a-day
`/overnight` `sync-fills.mjs --publish` is the only thing that does that, and is unrelated to this
flag). The `--asym`/`--pressure-exit` F1-gates (screen.json must stay on the neutral estimator) now
degrade gracefully under the new default — running either just silently skips the write that pass
instead of erroring; an EXPLICIT `--publish --asym`/`--publish --pressure-exit` combo still hard-
refuses, since that's a real conflict, not an accidental default.

### PLAN-VIZ-LAYER VZ3-VZ6 landed — quote-items.mjs + screen-flip-niches.mjs onto the render layer, skill relay rules, docs sweep (2026-07-16, `pipeline/lib/render.mjs`+`pipeline/commands/quote-items.mjs`+`pipeline/commands/screen-flip-niches.mjs`+4 skills — NO APP_VERSION)
Completes the visualization-layer initiative's Stage-1 scope (`PLAN-VIZ-LAYER.md`). **VZ3**:
`quote-items.mjs` (both per-item and `--positions` modes) now builds one report object printed via
`renderReport`; the flat prose `lines[]` became typed note items, with the per-kind sigil moved into
render.mjs's `NOTE_KINDS` registry. **VZ4a/VZ4b**: `screen-flip-niches.mjs`'s per-niche tables,
footer notes, AND the loose info sections (diurnal timing, overnight-accumulation, entry-paths, etc.)
now render through one `renderReport` call per niche instead of ad-hoc console.log calls scattered
across the function; the `--publish` `screen.json` payload (schema 2) is untouched. **VZ5**: the
render layer's tier registry (core/context/shadow, R10) is documented in `render.mjs`'s header as the
ONE source; all four skills (`/scan`, `/positions`, `/overnight`, `/morning`) gained the two relay
rules — never fence a script's table, and relay both `core` and `context` tiers by default (no
speculative trimming). **VZ6**: docs reconciliation sweep (README inventory, MARKET-ANALYSIS.md
pointer, superseded-phrase grep). All chunks byte-identity-verified against golden fixtures
(`pipeline/test/render.test.mjs`, now 18 checks) plus live smoke runs; no gate/verdict/break-even/
grade number changed anywhere (R5 held). Screen's footer notes (caution/trajectory/headroom/etc.)
stayed pre-formatted strings rather than fully typed kinds — several carry mid-string variables so
the sigil isn't a pure prefix; flagged as a possible follow-up, not done here.

### PLAN-VIZ-LAYER VZ1+VZ2b landed, VZ2a's headline/table mismatch fixed (2026-07-16, `pipeline/lib/render.mjs` new, `watch-positions.mjs`+`pipeline/lib/cli.mjs` — NO APP_VERSION)
First landed chunk of the visualization-layer initiative (see `PLAN-VIZ-LAYER.md`). **VZ1**: a new
`pipeline/lib/render.mjs` peer render layer — `watch-positions.mjs`'s entire output pass now builds
one plain report object (`buildWatchReport`) and prints it once via `renderReport`, delegating to the
existing formatters (`mdTable` etc.) rather than hand-building console output inline; byte-identical
to the prior output (fixture-pinned in new `pipeline/test/render.test.mjs`). **VZ2b**: the watch
table's Quick/Optimistic cells adopt the canonical `js/quotecore.js` `quoteCells` composite
(buy → sell · net (roi)) — a deliberate visible change (owner-approved: visual format may adapt).
**VZ2a (the actual anchor bug)**: `heldAlert()`'s structural-break headline used to hardcode its
verdict word to `CUT` regardless of what the table's persistence-gated verdict said — this is
exactly the mismatch watched live and repeatedly this session (Water orb: headline "CUT — structural
break", table "PARKED"/"HOLD"). Root cause (confirmed via a live fixture): `convictionGate` (raw price
vs. support/cut-trigger, in `watchstate.mjs`) and `heldDisplay`/`momVerdict` (the full persistence-
gated judgment) are two INDEPENDENT state machines that can legitimately disagree — not one signal
rendered two ways. Ben's ruling (2026-07-16): `heldDisplay` stays authoritative for the verdict word;
a structural support break still surfaces, but as an appended warning clause ("⚠ also broke
structural support...; verdict unchanged, watch closely"), never as a contradicting verdict override.
Landed directly (small, well-scoped fix, not deferred to a follow-up plan chunk). VZ3 (quote-items),
VZ4a/b (screen-flip-niches), VZ5 (surfacing-tier registry + skill relay rules), VZ6 (docs sweep)
remain queued in `PLAN-VIZ-LAYER.md`.

### Sync-before-every-read is code-enforced, not just doctrine (2026-07-16, `watch-positions.mjs`+`quote-items.mjs`+`screen-flip-niches.mjs` — NO APP_VERSION)
Same failure shape as the held-item exception below: "run sync-fills.mjs before every positions/scan
read" was prose doctrine (CLAUDE.md, both skills, a Claude memory entry) that an agent — this one —
kept skipping anyway, because nothing made it happen. Anchor incident: a real Raw anglerfish position
(bought 2026-07-15 22:46, sold 2026-07-16 12:09, closed at a -98,900 loss) was declared "just a
reconstruction bug, not a real position" mid-session because the book hadn't been re-synced before
that call was made — the position was real, the book was stale, and the doctrine alone didn't catch
it. Fixed by making the sync unconditional in code: `watch-positions.mjs`'s sync (previously gated
behind an opt-in `--sync` flag, with a now-stale comment claiming it pushes to `main` on every
filled pass — false since the 2026-07-15 local/zero-git default) now always runs; `quote-items.mjs
--positions` and `screen-flip-niches.mjs` gained the same unconditional sync-first call, matching
the pattern (local/zero-git `execFileSync` of `sync-fills.mjs`, never blocks the read on failure,
quiet one-line summary). All three verified live post-change.

### Held-item exception is code-enforced, both halves (2026-07-16, `pipeline/lib/gatecandidates.mjs`+`screen-flip-niches.mjs` — NO APP_VERSION)
A `/scan` judgment-filter validation pass found the skill's own prose rule — "items Ben holds ...
always show, with price-to-clear" — had zero code behind it, confirmed by grep twice: neither the
falling-exclusion nor the 500k gp/day attention floor actually exempted a held item, they just
happened to still pass today because neither held item's regime/liquidity had crossed the line yet.
Fixed both: `surviveMode()` gains a `held` opt that bypasses ONLY the falling-exclusion drop
(scoped to the stated exception, not `notFalling`/posture), flagging `heldFallingOverride` so the
screen prints an explicit note rather than a silent appearance; `gateCandidates()` gains a
`heldIds` param exempting a held item from `MIN_GPD` the same way the thin-gp-flow path already
does, paired with an unbounded held reserve in `rankAndSlice()` (mirrors the existing thin/rising
reserves) so a held item can't still vanish at the top-N fetch cutoff. Caught a real bug live-testing
this — a module-scoping mistake (`heldIds` local to `main()`, unreachable from `renderMode()`) —
fixed before shipping. `gatecandidates.test.mjs` 22→29 fixtures; `survivemode.test.mjs`'s 16
exact-shape assertions updated for the new `heldFallingOverride` field. Full detail:
`PLAN-COPILOT-IDEAS.md` chunk 3.

### Margin-reduction budget on held-lot reprices — PB-COPILOT-1 (2026-07-16, `pipeline/lib/watchstate.mjs`+`emit.mjs`+`watch-positions.mjs` — NO APP_VERSION)
Ported from a research read of Flipping Copilot / FlipSmart's open-source RuneLite plugin code
(both are thin clients over proprietary backends, so their ranking/pricing algorithms aren't
inspectable — but their client-side offer machinery is). FlipSmart's `ActiveOfferAdvisorService`
tracks a cumulative give-back budget across a resting offer's repricings so a chase can't silently
surrender its whole edge one small step at a time with no single step looking alarming. `advanceState()`
now persists `initialAsk`/`lastAsk`/`consecutiveAskDecreases`/`cumulativeReductionPct` per held lot
(reset on the same identity-change/stale-gap policy as the rest of the module; an ask INCREASE never
counts against the budget); `marginBudgetNote()` fires an inform-only line once the give-back crosses
5% (placeholder) or 3 straight step-downs (placeholder), rendered via a new optional `heldNoteBlock`
field. Anchor: the same session's anglerfish position got stepped 2,579→2,489 over ~25 minutes chasing
a live breakdown with no memory of the cumulative give-back. Restart-blindness FILL recovery (the
plugins' other technique) was scoped down to a documented hard limitation rather than half-built —
see `PLAN-COPILOT-IDEAS.md`. Honesty: both thresholds are placeholders (n≈0), ported from FlipSmart's
own hardcoded constants, not derived from our retro data.

### Pressure band width is recency-gated — PB5 (2026-07-15, `js/windowread.mjs` — APP_VERSION 0.65.1)
The first live default-on trial of the pressure model (four deliberate pressure-floor bids left to ride)
surfaced Ben's theory: the model's proposed floors don't map to items that **changed regime inside the
measurement window**. Root cause — `reachableBand` anchored its band *center* to the recent nights
(`recentQuant`) but sized the band *width* (day-low/high IQR) over the **full** window, so a dip-and-recover
(Ranarr: 5,555 was a one-off dip, not a cycled level) or a reprice-up (anglerfish, rising +10%, its floor
anchored to pre-spike lows it had climbed away from) still widened the IQR and pushed the deep bid below
where the item currently trades. The `⚠stale` flag was already warning about exactly this — the model just
wasn't feeding recency into the *width*. **Fix:** the width now measures over the recent `PRESSURE_BAND_RECENT_N`
(=7) nights — wider than the 3-night center because a median is stable at n=3 but an IQR is not (a 3-night IQR
collapses to ~0 on flat recent nights and would kill the sell-heavy deep-bid, so recent-3 was rejected);
falls back to the full window when the recent slice is too thin. Live-verified: anglerfish's deep bid moved
2,251→2,432 (up to the recent floor), Ranarr 5,555→5,609, Soul rune (genuinely stable) unchanged — the
regime-changed floors pull back toward the live cycle while the stable churner is untouched. Still
inform-only/trial (the retro co-log keeps accruing the NEUTRAL estimate); n≈0 on fills. Full design +
per-chunk detail: `PLAN-DEPTH-EXIT.md` PB5.

### `docs/ARCHITECTURE.md` + the `archlint` doc-reference guard (2026-07-14, docs+pipeline — NO APP_VERSION)
The audit's core finding was that fragmentation persists because no single home states what the system IS
or why. `docs/ARCHITECTURE.md` is that home — the general-rules layer, deliberately split into **🔒 ENFORCED**
invariants (E1–E9, each naming the CI guard that fails on violation) vs **⚖️ JUDGMENT** principles (labelled
not-machine-enforced). The enforced/judgment split is the answer to "how does the doc stay in sync": a
mechanical claim is either guarded or marked *(proposed)*. The immediate dogfood: **`pipeline/archlint.mjs`**
(E7) — every code-font FILE token the doc names must resolve on disk (path from root or bare basename against
the source dirs; `PLAN-*.md` exempt, future files in a `PROPOSED` set), so a rename/delete can't silently
orphan a reference — most valuable through the coming directory rename. Wired into `checks.yml`; pinned by
`archlint.test.mjs`. Content is principle-level (one-home rule, the app-imported blast-radius model / N3,
ROOT-LOCKED artifacts, RC-A/B/C anti-patterns + their guards); the pipeline-order flow walkthrough is a
deferred companion (`docs/FLOW.md`, after the rename settles names).

### Vestigial-code cleanup + the RC-A dead-export guard (2026-07-14, APP_VERSION 0.64.1)
The architecture re-audit (`PLAN-ARCH-DOCS-AUDIT.md` Parts 4–5) found the repo's recurring drift is
vestigial "kept-for-future / until-torn-out" code, so the fix is a GUARD for the whole class, not a
symptom-by-symptom patch (Ben's steer). Shipped:
- **`pipeline/dead-export-check.mjs` (RC-A guard)** — the inverse of import-check: fails CI if any `js/`/
  `pipeline/` export has no non-test consumer. Fable validated the dispositions (`PLAN-CLEANUP-VALIDATION.md`);
  it immediately caught `maxBuyForExit` shipped unwired last session. Legit test-only / provisional exports
  declare intent inline (`// @test-only:` / `// @provisional-api:`). Its own occurrence-counter had a
  false-positive bug (a naive comment-stripper dropped `STAGES` from a `${…}` template) — fixed with a
  character-scanner (strings/templates/regexes preserved) and pinned by `dead-export-check.test.mjs`. Wired
  into `checks.yml`.
- **Removed 6 confirmed remnants:** `selectNominations` (its manual↔auto name-dedup was PORTED into the live
  `reconcileDipPool`, closing a latent duplicate gap), `briefBook`, `supportLevels`, `buysForItem`, the dead
  `STATUS` enum, and `DL4_MAX_NOMINATIONS_PER_SCAN` (pre-reconcile append-model leftovers).
- **N1 — deleted the vestigial rising/spread scaffolding** (`pool.risingFloor` on every spec + its
  validation, `risingPoolFloor`, `RISE_MID_FLOOR`/`RISE_LIQUID_VOL`, the dead `mode==='rising'` branch).
- **N2 — `surviveMode` now reads `spec.confirm`** instead of hardcoding `mode==='scalp'` (the declarative
  intent P4c claimed; the dead `rising` branch was kept alive ONLY by its test — the RC-A pattern exactly).
- **`alertCount` wired into `js/watch.js`** (it duplicated the expression inline against its own header's
  "the ONE count — never diverge" rule → the APP_VERSION bump). `maxBuyForExit` marked `@provisional-api`
  with its proper back-solve consumer (a `windowrange --exit` CLI) tracked as a fast-follow.
All 62 test suites + import-check + dead-export + doclint green; behavior byte-identical (replay goldens hold).

### WINDOW-CLEAR: days-reach ≠ within-window clear (2026-07-14, PLAN-WINDOW-CLEAR A+B, pipeline/skills-only — NO APP_VERSION)
A churn/scalp lap is a WITHIN-WINDOW round trip, but every reach number we surface answers "did this
level print on N of M DAYS" — not "does it print WHEN I'm selling (in the target window), and does the
window absorb my size". A level can reach 12/14 days yet only print in a 2h spike that's already behind
you today (the Hydra trap). **Part A (skills):** graduated the `peak-timing-default-for-pricing` memory
into a canonical WINDOW-CLEAR PRICING step in `/scan` (name the exit window → quote the reachable-IN-WINDOW
ask → BACK-SOLVE the buy so BE+margin ≤ that exit → project whether today's window is ahead/printed);
`/positions` sell-velocity points at it; the diurnal/asym-reach sections retag as its inputs; memory
retired to a pointer (fold-not-copy, doclint-clean). **Part B (code):** `js/windowread.mjs`
`windowClear`/`windowClearDiverges` — the within-window reach + absorption pool + `clearRatio` off the
SAME in-hand 1h series (zero new fetch); `js/quotecore.js` `maxBuyForExit` — the tax-EXACT inverse of
`breakEven` (largest buy with `breakEven(buy)+margin ≤ sell`, piecewise+bond, brute-verified). `screen.mjs`
(churn/scalp) + `quote.mjs` fire an inform-only `ℹ window-clear` note when the ask reaches on DAYS but
rarely IN its peak window (live: Anglerfish 6/14-in-window vs 9/14 all-day) — never a gate/drop/grade/
`screen.json`/verdict input; a lean `winClear` rides `suggestions.jsonl` for F1. The note is gated to the
window-REACH leg; the `sizeShort`/`clearRatio` size leg is shadow-only (a narrow peak window mis-reads
size on a continuously-clearing churn lap — deferred to F1). New pure exports, node-only consumers,
`screen.json` byte-identical → NO APP_VERSION. Pinned by windowread.test/quotecore.test fixtures.

### Capital-aware expGpDay — the band/churn attention floor + fetch-rank now respect your bankroll (2026-07-14, PLAN-CAPITAL-THROUGHPUT, pipeline-only — NO APP_VERSION)
**Ben's ask:** "there's no way I'm cycling 90k anglerfish — for this price, how many can I realistically
capture over the next day × profit." The discovery throughput `expGpDay` (the `MIN_GPD` attention floor +
the fetch-pool order) was **capital-blind** — `expUnits = min(limit×6, 0.10×volDay)` measures MARKET
capacity, so a cheap-but-your-full-limit-position-exceeds-your-bankroll lane over-reported throughput.
Now `expUnits(limit, volDay, capPerWindow)` caps the PER-WINDOW buy by what the derived `deployablePool`
(`lib/cashderive.mjs`) affords one tranche of: `min(limit, pool/mid) × 6`. The cap enters INSIDE the ×6
(per-window) NOT as a whole-day cap, because churn RECYCLES intra-day — the binding question is "can I
afford ONE buy-limit tranche?" (a whole-day `turns=1` cap wrongly hid fast churn — anglerfish/sanfew — in
the first cut; per-window fixes it). **SELF-TARGETING:** byte-identical when one tranche is affordable
(cheap/liquid churn — anglerfish, soul rune, chins — never hidden), binds ONLY where even one tranche >
the pool (expensive/big positions; the thin big-tickets it bites are floor-EXEMPT, so it makes their rank
NUMBER honest without gating them). `screen.mjs --throughput capital|legacy` (default capital); a null/≤0
pool degrades to legacy. `expGpDay`/`expGpDayLegacy` log as a shadow pair on `suggestions.jsonl` for the
F1 old-vs-new diff. **At a 77m pool it is a NO-OP on surfacing** (nothing crossed the 500k floor — only
Osmumten's fang's rank number moved), so `MIN_GPD` stays 500k; it's a correct latent guard that activates
at smaller capital / larger positions. Node-only (the app Finder passes no capital; `screen.json` publishes
only `{id, cells}`) → replay goldens + `screen.json` byte-identical → **no APP_VERSION**. Pure gate stays
fixture-drivable (null cap = legacy branch); pinned by the `gatecandidates.test.mjs` SLACK/BIND/legacy
fixture. Architecture-reviewed PASS. The ÷slots variant was dropped (concurrency is owned by the
positions-side opportunity-cost read, PLAN-CAPITAL-OPCOST).

### VN-3 — PARKED-at-break-even dead-band + coarse path weights (2026-07-11, PLAN-VERDICT-NOISE F2+F4, pipeline-only — NO APP_VERSION)
**RC1 (the remaining flap after VN-1).** HOLD and UNDERWATER both deliberately rank severity 0 in the
VN-1 persistence layer (so the mv-null token set stayed byte-identical), which left the BE-parked
coin-flip — "is live above break-even?" re-answered per print on a lot whose BE sits INSIDE the 5m
noise band (Berserker BE 3.15m, live 3.10–3.17m) — flipping the label every pass. **F2:** on a clean
(mv-null, non-falling) read with live inside a dead-band of BE — HALF the current 2h raw band width,
floored at ±0.5% of BE (`BE_DEADBAND_BAND_FRAC`/`BE_DEADBAND_MIN_PCT`, both PLACEHOLDERS, n=1) — the
display names the situation: `PARKED — at break-even (±X) — list ≥ <BE>`, one stable state instead of
the alternation, and watch.mjs suppresses the ungated UNDERWATER headline inside the band (the
falling-regime alert is unchanged — PARKED requires a non-falling row; an escalated verdict or an
out-of-band print exits the state). Display-only: the raw HOLD/UNDERWATER token still flips
underneath and stays what the ledger logs. **F4 (RC5):** `renderPathLine` viabilities render at ONE
decimal — the placeholder weights step in ±0.12 quanta, and two decimals rendered that as false
precision that read as instability (0.30↔0.42). Pinned by the verdictpersist.test.mjs FIXTURE-1
Berserker sequence (one rendered state across 12 passes, raw flipping underneath).

### VN-2 — thesis-aware exit frame (2026-07-11, PLAN-VERDICT-NOISE F3, pipeline-only — NO APP_VERSION)
**RC7, the frame mismatch (Ben's key point).** The churn session's positions were entered on the
DIURNAL thesis (buy the dip window, sell the peak window), but `momVerdict` judges every hold with a
band-flip frame — so the expected pre-peak trough kept flagging LIST-TO-CLEAR/CUT, and the band-top
"clear" (43.60m Masori) sat BELOW the peak target the lot was entered to capture (44.22m): the noise
frame was actively losing money vs the plan. **What shipped:** (1) `hold-thesis.json` grows an
additive `window` field ("h-h" local exit window) and `thesis.mjs set … --path` now writes the FULL
declared plan — numeric `--tripwire` (parseGp), new `--exit <gp>`, `--window` — preserving existing
values when omitted. (2) `convictionGate` 1b (TG1) now ALSO thesis-silences **LIST-TO-CLEAR** above
the declared tripwire (supersedes the original exclusion — on a declared hold the band-top clear IS
the expected dip; below the tripwire the V7 escalation resumes; the Gate-2 CUT exemption untouched,
checked first). (3) The shared display layer renders a declared lot above its tripwire as
`HOLD — per thesis (<path>): exit <declared exitPrice | diurnal ASK (watch.mjs, off the in-hand 1h
series, zero extra fetch) | "exit per plan"> @ <window>h local · abort < <tripwire>`, with the raw
band-flip read demoted to the note — fixing the band-top-below-peak exit mis-pricing. Undeclared
lots are byte-identical (VN-1 stays the floor). `momVerdict`/`js/quotecore.js`/`js/paths.mjs`
untouched. Pinned by the verdictpersist.test.mjs thesis-frame fixtures + the amended
watchstate.test.mjs TG1 cases.

### VN-1 — persistence-gated DISPLAYED verdict (2026-07-11, PLAN-VERDICT-NOISE F1, pipeline-only — NO APP_VERSION)
**The incident (n=1 session).** A Berserker ring lot parked ON break-even, re-read every 3 min, swung
`HOLD → UNDERWATER → NO-READ → CUT → CUT-CANDIDATE → HOLD → LIST-TO-CLEAR → …` (~12 label flips in 30
min on a ~2% band), and one render could print `⚠ LIST-TO-CLEAR` in the table while the note below
called the same read "a flicker at this cadence" (RC4: the alert layer was debounced since V4/V7, the
LABEL never was). **What shipped:** `verdictPersistence()` (`lib/watchstate.mjs`, mirrors
`pathPersistence`) + the shared `heldDisplay`/`rawHeldToken` display layer (`lib/context.mjs`) — the
RENDERED label on watch.mjs + `quote.mjs --positions` is now severity-ranked arm-then-confirm
(CUT=3, CUT-CANDIDATE/LIST-TO-CLEAR=2 escalations must hold `VERDICT_PERSIST_MS`, a PLACEHOLDER =
`ALERT_PERSIST_MS`; calmer-or-equal adopts immediately so de-escalation never lingers). The **Gate-2
breakdown CUT bypasses the timer at both layers** (the bludgeon invariant, structurally preserved);
a **NO-READ against an established incumbent** demotes to a `(read unreliable this pass)` note (RC3)
and no longer headlines. The raw `momVerdict` is UNTOUCHED — it stays what `suggestions.jsonl` logs
(the replay/calibration basis); HOLD/UNDERWATER/FALLING rank severity 0 so the mv-null token set
renders byte-identically (the HOLD↔UNDERWATER flip is VN-3's PARKED dead-band, deliberately
separate). App surfaces keep the instantaneous verdict; quote degrades honestly when no watch loop
has been writing state. Pinned by `pipeline/verdictpersist.test.mjs`.

### Ask-headroom signal — surface the profit above the quoted ask (2026-07-11, PLAN Bar-E-signal, pipeline-only — NO APP_VERSION)
**The incident (n=1).** A held Soul rune lot (25k, break-even 389) was verdicted `HOLD — list high @ 393
(2h breakup — patient on the sell)` and then SOLD at 397 — only because the GE better-price rule fills a
393 list against higher standing bids. At 4gp of net/u on an 8gp true edge, the suggested NUMBER pointed at
HALF the profit (~100k vs ~200k). The tool had no way to say "real demand prints above the number I quoted
— ladder up." A Fable subagent designed the fix and **corrected the diagnosis**: under a breakup
`quickSell > rawBandHi`, so `optSell = max(quickSell, bandHi) = quickSell` — the 393 was the **live
instabuy**, not a p90-shaved edge; the 397 was standing-bid depth `/latest` structurally can't show. So
there are TWO upside classes, and both are covered.

**What shipped (Option C — signal now, clamp-widen deferred to F1).** `computeQuote` emits an additive,
inform-only `row.askHeadroom = {gap, gapPct, rawTop, topBucketVol, netLever, trusted} | null`:
- **Class 1 (shave gap):** fires when `rawBandHi > optSell` (structurally a DENSE side, not a breakup) —
  the robust p90 discarded a TRADED in-band top. This is the gap Momentum **cannot** show (`mom` is 'clean'
  because the live print sits inside the raw band). It is the first live consumer of the `rawBandLo/rawBandHi`
  "retained for audit" fields.
- **Class 2 (breakup — the actual incident):** `optSell == quickSell`, no in-band evidence above — the
  upside IS the existing `mom='breakup'` tell, re-voiced as ladder guidance at the render layer, no new number.

**Inform-only, everywhere.** It NEVER moves a quoted number, gates, drops, reprices, or grades — the robust
band still sets every price, so Bar E's thin-flier protection and the value-niche q15/q85 twin
(`valueAmplitudeValidator`) are UNCHANGED. Trust = the raw-top 5m BUCKET's own `highPriceVolume` (direct
evidence the top price traded size — sharper than counting buckets or item `volDay`), fallback item `volDay`;
an untrusted gap is logged for audit but not surfaced. Rendered as `⤴ ask headroom` on `quote.mjs` (read +
`--positions` held sibling line, following the `renderPathLine` pattern so `momVerdict`/`renderHeldVerdict`
stay byte-identical) and `screen.mjs` (sibling of the `ℹ trajectory/reach` note, stdout-only, NOT in
`screen.json`). A lean `askHeadroom` field rides `suggestions.jsonl`; **`analyze.mjs` §5** (`askHeadroomAudit`)
joins it to `fills.json` and surfaces the n-gated Option-B graduation candidate to F1.

**Honesty (rule 4).** n=1 — the market claim ("dense-churn raw tops are reachable demand") is a HYPOTHESIS.
All three constants (`ASK_HEADROOM_MIN_PCT` 0.5%, `RAWTOP_TRUST_BUCKET_VOL` 50, `ASK_HEADROOM_VOL_FLOOR`
2000) are PLACEHOLDERS pending F1 retro calibration; the p97/raw clamp-widen is a pre-registered F1
graduation (which WOULD bump `APP_VERSION` + regen the replay goldens), not shipped. `robustBand`/`mom`/
`optSell`/`momVerdict` byte-identical; no app code reads the new field → no `APP_VERSION` bump (the
`flushSignal`/`nominateDip` node-only-consumer precedent). Pinned by four new `quotecore.test.mjs` fixtures
(trusted / untrusted-flier-still-protected / sparse-silent / breakup-is-Class-2) + an `analyze.test.mjs`
audit fixture; all 59 suites + doclint green.

### screen.mjs survivor fetch — bounded worker pool (2026-07-11, pipeline-only — NO APP_VERSION)
The cold-scan cost was one sequential loop: ~50+ survivors × 3 serialized timeseries round-trips
(5m/6h/1h) each followed by a `sleep(30)`. Replaced with a bounded worker pool (`FETCH_CONCURRENCY = 5`
items at once; each item's three independent endpoints fetched via `Promise.all`) — the pool bound is
now the API-politeness throttle, so the per-fetch sleeps in that loop are gone. Byte-identical results
(same fetches, same id-keyed Map writes, same `computeQuote` inputs; replay goldens pin it) — only the
fetch scheduling changed. `fetchTsCached`'s per-(id,step) disk cache is untouched, so warm re-runs stay
fast; structurally a cold `--mode all` scan drops from ~160 serialized round-trips + ~5s of sleeps to
~⌈53/5⌉ pool waves of parallel triples.

### Chart axis/tooltip resolution — fmtSig 4-sig-fig labels (0.62.0)
The Trends charts rendered y-axis labels and hover tooltips with the app's `fmt()`, which collapses the
k-range to a single decimal (`7834 → "7.8k"`). On a narrow-band item like snapdragon (~7.8k↔8.0k) that
maps consecutive, visibly-different prints onto the SAME label — a rising or falling series looks flat, and
the resolution the chart exists to show is hidden. Fix: a new **`fmtSig(n, sig=4)`** in `js/format.js` shows
a FIXED number of significant figures (default 4, Ben's ask) with a compact k/m/b suffix but the decimals
**retained, not stripped** — so `7834/7850/8000` render `7.834k / 7.850k / 8.000k`, distinct. `chartlib.js`
now defaults its y label/tooltip formatter to `fmtSig` (was `fmt`), and all four Trends charts (recent,
diurnal bars, forecast, price history) drop their explicit `yFmt:fmt` to inherit it — one change covers the
whole Trends page. `fmt()` is unchanged everywhere else (tables, cells). Alternative considered: step-based
precision (only as many digits as the tick spacing needs); 4 sig figs is simpler and honors the stated ask.

### DL4 — the scan auto-nominates dip candidates ("B feeds A", 2026-07-11, pipeline-only — NO APP_VERSION)
A flush is EXOGENOUS — you can't know in advance WHICH liquid item will gap down — so DL2's hand-curated
`dip-watchlist.json` has a coverage gap: an item nobody added can never fire the 5m FLUSH loop. DL4 closes
it by letting the on-demand SCAN feed the reactive loop. `pipeline/screen.mjs --mode all` already fetches
the whole liquid universe's 24h stats + 2h bands (the gate tier) plus the survivors' 5m series; DL4 adds a
zero-fetch **nomination pass** over exactly that in-hand data — NO new fetches (the hard constraint). Pure
**`nominateDip(v24Entry, bandEntry)`** (`js/quotecore.js`) reads flush-SUITABILITY: a two-sided book (the
non-negotiable ghost-spread guard — `sawLow && sawHigh`, else `hpv>0 && lpv>0`) with wide-enough amplitude
(2h band ≥ `DL4_WIDE_BAND_PCT`, else 24h range ≥ `DL4_WIDE_DAY_PCT`), split into a **liquid** track
(`limitVol ≥ DIP_LOOP_LIQUID_FLOOR` — an active FLUSH candidate) or an **illiquid** track (a DL3 standing-
bid candidate); a one-sided or narrow book returns null. A nominee that is also a survivor gets a
zero-fetch **flush-now bonus** (`flushSignal` on its already-fetched 5m series) so a live flush wins the
per-scan cap. Pure **`selectNominations(existing, candidates, cap)`** dedups by id (polymorphic over legacy
plain-string/number entries) and caps at `DL4_MAX_NOMINATIONS_PER_SCAN`. New picks are APPENDED as
`{ id, name, source:'auto', track, addedTs }` objects; the scan prints a `Dip nominations` line for Ben to
curate. The `dip-watchlist.json` schema evolved to these objects and **`watch.mjs`'s `--dip` reader is now
polymorphic** (legacy plain name/id entries still resolve; a mixed array works). SUITABILITY, NOT a live
catch — a nomination is a **PROPOSAL TO WATCH, not a validated pick, not "trade this"**; n=2, every `DL4_*`
constant is a NAMED PLACEHOLDER, F1 owns calibration. Node-only: `screen.mjs` writes, `watch.mjs` reads;
no `js/` app module imports the nomination logic (verified by grep) → NO APP_VERSION bump. Tests:
`pipeline/dl4nominate.test.mjs`. This partly de-risks DL3's discovery half (still n-gated on the log
accruing).

### DL2 — the reactive liquid-flush loop: bid-into-the-fall on a dumping liquid book (2026-07-11, pipeline-only — NO APP_VERSION)
Some dips are off-schedule EXOGENOUS flushes: a holder dumps units into a LIQUID book faster than buyers
absorb them, so price gaps down and stays fillable for a short window before it reverts. These are not the
multi-day faller the regime column tracks (the knife thesis LAGS them) and not diurnal (the forecast is
silent — they're unscheduled), so the `FALLING → SKIP` default misses them. The retro anchor (n=2): today
we MISSED a Searing-page flush — it dumped 4,732 instasell units in ONE 5m bucket and stayed fillable ~45
min, but our ~15-min-stale scan missed the front-loaded volume. The illiquid twin (Abyssal bludgeon,
~83/day, ~16m/unit) was UN-fillable — only 2 units crossed all episode. The lesson: `price×limit` is
DEPLOYABILITY (can you park capital?); FILLABILITY is UNIT-FLOW (`volDay` — will a seller cross down to your
bid?).

DL2 adds a ~5m REACTIVE dip loop for LIQUID lanes only. **`flushSignal(row, ts5m, avgLow24)`** (pure, in
`js/quotecore.js`) fires `flush:true` when ALL hold: (i) liquid (`volDay ≥ DIP_LOOP_LIQUID_FLOOR`, 1000/d),
(ii) deep (live instasell ≥`DIP_LOOP_FLUSH_PCT`=3% below the 24h avg low), (iii) still `falling` (reuses
DP1's `recentDirection` — reverting/flat/null don't fire), (iv) the exit clears (reliable quote, after-tax
net at the bid >0, `optSell` above break-even). It REUSES `recentDirection`/`breakEven`/`netMargin` — no
re-derived direction or tax math. A soft `dipScore = log10(volDay) × deployableGp × afterTaxMargin` ranks
which firing surfaces first (null-limit guarded via a `DIP_LOOP_DEPLOY_VOL_FRAC` volume proxy — Searing had
a null limit). Current-bucket volume is INFORMATIONAL (alert text only), never a firing gate (Ben's
refinement — the front-loaded flush already happened by the time a scan sees it).

`pipeline/watch.mjs --dip` folds the tracked repo-root **`dip-watchlist.json`** pool (item names/ids) into
the buy-side target set and emits a headline `FLUSH — <item> dumping (<depth%> below 24h floor, <N> units
this bucket) · bid-into-the-fall @ <buy> now · list @ <sell> (BE <be>) · window closing — reverts fast.`
(list-at break-even-floored; buy-limit-aware via the shared `limitWindow` — an exhausted 4h window replaces
the bid clause with "buy limit exhausted — frees ~HH:MM"; multiple firings sort by `dipScore` desc). It's a
deliberate carve-out from `FALLING → SKIP` — NOT routed through `classify()`/`targetAction`, which correctly
SKIP a multi-day faller. It ALERTS, never places (the watch.mjs read-only guardrail is untouched).

LOGGING IS DECOUPLED FROM ALERTING (Ben's amendment). The ALERT stays liquid-only, but the flush SIGNAL
(deep + falling; gates ii+iii, minus the liquidity floor i and the liquid-fill-economics exit gate iv) is
logged for EVERY watched item — liquid AND illiquid. An illiquid item never alerts (you can't poll-fill it),
but its flush depth/frequency history is the evidence basis for WHERE to rest a standing bid on it — the
other half of the liquid/illiquid split, and DL3's input. `flushSignal` now returns a `signal` flag beside
`flush`; each firing logs a `dipLoop` record with `alerted` (true = headline FLUSH · false = SIGNAL-ONLY,
logged silently) + `gatedReason` (`liquid-floor` / `exit-not-clear` / null), verdict `FLUSH` vs `FLUSH-SIGNAL`.

HONESTY (rule 4): thresholds are NAMED PLACEHOLDERS, n=2, 5m cadence floor / ~5m latency, reactive-not-a-
predictor. Full `dipLoop` schema: `{ volDay, price, limit, depthPct, bucketVol, quickBuy, optSell,
afterTaxMargin, dipScore, alerted, gatedReason }` (joinable against `fills.json` by itemId+ts). ONE ledger,
ONE writer: it's a lean field on the existing `suggestlog.mjs → suggestions.jsonl`, NOT a separate silo log,
so AZ1's dataset audit auto-covers its health. **`pipeline/analyze.mjs` §4** (`dipLoopAudit`) joins signals
against fills, segments alerted (fillable-vs-not separation) from signal-only (the illiquid distribution,
DL3's input), and SURFACES an n-gated re-fit CANDIDATE that POINTS AT F1 — read-only, evidence-with-n, never
mutates a `DIP_LOOP_*` constant (F1 owns calibration, the PLAN-ANALYZE encoding boundary). NO APP_VERSION:
`flushSignal` is consumed only by the node CLI monitor; no `js/` app module imports it (verified by grep).
Tests: `pipeline/diploop.test.mjs`. Follow-on **DL3** (flush-distribution → candidate discovery feeding the
thesis layer / `strategies.mjs` + auto-fed `dip-watchlist.json`) is specced in PLAN.md, OPEN/n-gated.

### DP1 — dip DIRECTION, not just depth: the dip-posture entry classifier (2026-07-10, pipeline-only — NO APP_VERSION)
A resting bid only fills while price is still coming DOWN to it — a seller has to cross the spread down.
Once a dip REVERTS (bounces off its low and runs away up) no seller crosses down, so the bid just sits
there missing. Two n=2 incidents motivated this: a Searing-page bid @16,014 on a dip that had ALREADY
reverted (bounced to 16,249+ and ran away), and an Abyssal-bludgeon bid @16.15m on a ~83/day item that
never filled. The existing ⬇DIP probe (`pipeline/modules/dip.mjs`) captured DEPTH (live under the 24h avg
low); DP1 adds DIRECTION.

- **`recentDirection(ts5m, opts)` — new pure export in `js/quotecore.js`** (its natural home beside the
  other 5m intraday-shape reads `bandCore`/`diurnalRead`/`overnightStaleRisk`; the 1h series is too coarse
  at 2–4 points over the ~3h lookback). Reads the `avgLowPrice` side (the instasell side, where a resting
  bid fills) over an already-fetched 5m series → `null` (thin/absent) or `{ dir, minLow, minAgeMin,
  recentLevel, bouncePct, n }`, `dir ∈ falling|reverting|flat`. `recentLevel` is the ROBUST **median** of
  the last 3 lows (Bar-E discipline — a lone flier print can't fake a bounce; reuses the SF-1 shared
  `median`). `falling` = fresh low OR still at the low; `reverting` = bounced ≥ `DIR_REVERT_PCT` off an
  un-fresh low. All five constants (`DIR_LOOKBACK_H/MIN_POINTS/FRESH_MIN/AT_LOW_PCT/REVERT_PCT`) are named
  PLACEHOLDERS (n=2); validation = retro-joining firings against fills (did 'reverting' correlate with a
  miss, 'falling' with a fill).
- **`dipPostureValidator(ctx)` — new validator in `js/validate.mjs`** (`'dip-posture'`, BUY-side,
  **INFORM-only, NEVER-REJECT** by construction — it can never drop a row or re-price a bid). Speaks only
  on a dip row (`DIPPOST_MIN_PCT`, a twin of dip.mjs's `DIP_MIN_PCT` — `js/` can't import `pipeline/`, so
  it's redefined with a cross-pointer both places). falling/flat → pass ("a resting bid fills as it
  drops"); reverting → caution ("cross @ instabuy … or pass", with the after-tax cross net, bond-aware via
  `netMargin`; an unprofitable cross says so). Degrades to pass on held/no-quote/no-24h-avg/no-5m/no-dip/
  thin-series.
- **Wiring:** inform on the band + churn specs only (`js/strategies.mjs`) — NOT scalp (accepts fallers by
  thesis) or value (a buy-hold, not a bid-fill play). `screen.mjs` hoists the existing 24h lookup and feeds
  `intraday.ts5m`/`avgLow24`; `quote.mjs`'s per-item read feeds the same (so the note fires on the
  explicit-ask surface too). The `--positions` path is untouched (held lots degrade anyway).
- **NO APP_VERSION:** `js/trends.js` imports only `reachValidator`/`floorValidator`/`trajectoryValidator`
  from `validate.mjs`, and `js/strategies.mjs` is not imported by any app module — the new
  `recentDirection`/`dipPostureValidator` exports are unused by the deployed app, so this is not an
  app-behavior change. Fixture-pinned in `pipeline/dipposture.test.mjs`; the full suite (incl. the P1
  replay goldens) stays green — the change is render-stage/inform-only.

### 0.61.0 — Finder Desirability grade (AP4 partial) · forecast cone · searched-item charts (2026-07-10)
Three Ben-requested items, all `js/` (+ `index.html`/`styles.css`); no pipeline change.

- **Finder grade: A–F Risk → Desirability (S+…D).** The Finder's Grade column + Rating bar + default
  sort now come from the SAME shared modules the console uses — `js/estimators.mjs` rank
  (`net × P(fill) ÷ TTF`) + `js/rating.mjs` letter grade — replacing the old profit/hr `RATE_W` Risk
  model. **Honest coarse basis:** the Finder has no per-item 2h band/momentum (it can't fetch a series
  per universe item without hammering the rate limit), so it ranks the LIVE QUICK pair
  (`priceBasis:'quick'`), labeled coarse in the tooltip — the *quote* button remains the band-precise
  read. `volDay` = limiting side (min hpv/lpv, the console basis); the console's thin-grade cap (A-)
  is mirrored so an illiquid big-ticket can't headline S+. Provisional — cutoffs uncalibrated (n≈0).
  New `gradeCls()` (js/format.js) buckets S+…D to a color tier (`.rS/.rA/.rB/.rC/.rD`), also applied to
  the **Scan** tab's grades (they were previously uncolored — `r'S+'` can't match a CSS selector). The
  Watchlist tab's Risk column becomes Grade too. Profit/hr stays as an informational column; the old
  `RATE_W`/`riskIndex`/`score` are now vestigial (full teardown is a follow-up).
- **Forecast cone.** The Trends Forward-forecast chart now draws BOTH projected paths — the projected
  **low** (gold) and **high** (cool) over the next 24h with the uncertainty band shaded between + the
  trough/peak marked — instead of a single low line. Via a small additive `overlay`+`fillBetween`
  option on `js/chartlib.js` (absent config ⇒ byte-identical to every existing single-series chart).
- **Searched items now get the full charts.** Opening Trends for a search-surfaced catalog item (a
  sub-browse-floor / non-universe id) previously showed the plan card only — the `!it.offscreen` gate
  hid Recent/History/Diurnal/Forecast/Why for no data reason (the 5m/1h/6h series fetch fine for any
  id, and each section self-guards). Now a searched item renders the SAME charts as an in-universe one.

### 0.60.0 — Trends item page: Forward forecast + term-structure floor overlay (TV, app-parity) (2026-07-10)
Two of the four Q3 item-page visualizations, both **strategy (C)** off shared `js/` modules the
console already uses — the numbers are the SAME reads, not an app fork. `js/trends.js` +
`index.html` + `styles.css`; the shared modules (`forecast.mjs`, `termstructure.mjs`,
`validate.mjs`) are **now app-imported** (this falsifies their old "not app-imported → no
APP_VERSION" notes — reconciled in README/CLAUDE).

- **Term-structure floor overlay** (on the Price history chart). `termStructure(hseries)` — the
  durable multi-week **floor / ceiling** (robust q15/q85) drawn as teal reference lines + a shaded
  support band, over the existing 6h history. Beside it, the **floor + trajectory validator notes**
  (`floorValidator`/`trajectoryValidator`, inform-only) render the SAME verbatim text the console
  prints — the "buy the base, not the knife" read (trajectory shape: based / oscillating / knife /
  elevated; floor proximity in typical-swings). This is Ben's **validator-note split** — the note
  lives WITH the picture it qualifies, not in one flat block. Degrades quietly on a cold/thin archive
  (floor null → just the live-buy line + a "forms as history accrues" line).
- **Forward forecast** (new timing-tier section). `diurnalForecast(profile)` off the SAME
  `hourProfile` the Diurnal timing chart reads — projects the next 24h: **next trough (bid) + next
  peak (ask)** with eta / window / uncertainty band + confidence, the "not buyable at a good price
  now — buyable ~X in ~4h" answer. A projected-low curve charts the "when does it get cheap" line
  with the trough marked. **Degrades loudly** (post-shock spike/decay, live 2h-band violation,
  thin/flat series → an explicit "withheld — <why>" line, never a guessed number). Provisional
  (PF, n≈0) — the forecast caveat is the note beneath, per the split.
- The two remaining Q3 viz (diurnal is already in since 0.58.0; the fourth is the reach note, also
  in) — the item page now carries all four decision-support reads. Finder rank/grade rebase (AP4),
  Watch verdict consistency (AP3), and buy-limit context (AP5) remain before the 1.0.0 milestone.

### 0.59.0 — Trends charts on `chartlib`: labels, tooltips, timespan windows, neutral diurnal (2026-07-10)
First visual-review pass on the item-page charts (Ben, on localhost). All in `js/trends.js` +
`js/chartlib.js` + `styles.css` + `index.html`; no shared-module or pipeline change.

- **Recent movement + Price history retrofit to `chartlib`.** Both were static `svgLine`. Now
  interactive: y-axis **price labels** and a **hover tooltip** (crosshair + nearest-point readout) on
  both; Price history additionally gets **selectable 1d / 7d / 30d / 90d / All** windows off the 6h
  series (drag-to-pan / wheel-zoom too). The hourly seasonality charts + quote sparkline stay on
  `charts.js` (unchanged).
- **Max-zoom floor (`chartlib`).** The old min-span allowed `fullSpan/500`, which on a 90d/6h series
  let you zoom into a window with zero points. Replaced with a density floor (`medGap*4`, ~4 points),
  so wheel/pinch can't zoom into empty space; explicit span buttons bypass the floor to land on their
  exact duration (a "1d" button still shows exactly one day).
- **Diurnal timing — neutral colors + lookback toggle.** Dropped the green/red dip/peak (they implied
  good/bad, but dip and peak are both deliberately targeted) for a neutral **cool = cheap-hours /
  warm = pricey-hours** pair with a legend. Added an **avg over 7d / 28d** lookback toggle (7d
  reactive, 28d steadier) — hour-of-day either way, via the same shared `windowread` math. (A
  day-of-week view was considered and set aside — day labels weren't useful enough.)
- Further chart polish is deferred to a later pass (Ben: "we'll take another pass later").

### 0.58.0 — app↔console parity: interactive chart library (CL) + Trends Diurnal timing (TV) (2026-07-10)
The CL + first TV sub-chunk of `PLAN-APP-PARITY.md`. Two additive pieces, one bump.

- **CL — `js/chartlib.js`, a reusable interactive SVG chart.** `charts.js` (`svgLine`/`svgBars`) is a
  static 480×150 snapshot — no pan, no zoom, no rescale. `chartlib.js` is the interactive successor the
  whole app can adopt over time. `createChart(container, {series, refs, bands, markers, kind:'line'|'bars',
  yFmt, xFmt, spans, span})` returns a `{setSpan, destroy}` handle. **Pan/zoom model** (decided — SVG with
  viewBox semantics, JS-recomputed; NOT canvas, NOT a CSS transform): the SVG viewBox is fixed (crisp at
  any device zoom) and what moves is the DATA WINDOW `[vLo,vHi]` — a slice of `[tMin,tMax]`. Every pan
  (pointer-drag, shift the window) and zoom (wheel / trackpad ctrl-wheel / two-pointer touch pinch, about
  the cursor) mutates the window and RE-RENDERS the SVG innerHTML from that slice, which is what lets the
  **y-axis auto-rescale to the visible x-window** (zoom into a flat region and detail still shows) while
  keeping stroke widths crisp. Listeners live on the persistent `<svg>` so re-rendering doesn't drop them.
  A **span selector** (2h/1d/1w/3mo/All) snaps the window; spans with no more data than they'd show are
  disabled. Hover shows a floating tooltip + crosshair (t + value via `xFmt`/`yFmt`). Clamps so you can't
  pan/zoom outside the data. NEVER throws on a missing container or empty series — degrades to a "Not
  enough data yet." note + a no-op handle. Theme-aware off the existing chart CSS classes + a few new
  chartlib-only ones (`.ichart`/`.chartspans`/`.chartspan`/`.charttip`/`.cgrid`/`.cxhair`/`.cxdot`).
  ADDITIVE — `charts.js` is untouched (Trends recent/history/hourly + the quote sparkline still use it).
- **TV — Diurnal timing on the Trends item page.** A new **Diurnal timing** section (timing tier, below
  Price history — per the `trends.js` header comment's decision-priority ordering; a timing tool, NOT above
  the plan card). Off the ALREADY-fetched 1h series (no new request), it runs the shared
  `js/windowread.mjs` `hourProfile`/`deriveDiurnalRange` — the SAME computation the console's `screen.mjs`
  + `quote.mjs` print (parity, not a fork) — and renders a 24-bar hour-of-day chart (dip hours green, peak
  hours red) via `chartlib.js` with the derived stale-guarded BID/ASK overlaid as reference lines, plus a
  one-line BID→ASK readout with the after-tax swing and the ★ clean-candidate flag (same formula as the
  console). Degrades to a "not enough hourly history yet" line when `hourProfile` returns null (never a
  broken chart). **Validator split (Ben's instruction):** the `reach` validator note — which scores whether
  those diurnal levels are actually touched/reached — is rendered beside this chart, inform-only, via
  `js/validate.mjs`'s `reachValidator` off the in-hand 1h series (floor/trajectory belong with the future
  term-structure viz, not here). Honest: the diurnal thresholds are placeholders (n≈0); the section is
  labeled guidance, matching the console framing. `js/windowread.mjs` + `js/validate.mjs` are now
  APP-IMPORTED (first app consumers).

### 0.57.0 — app↔console parity, app shell: stale-copy fix · Signals removed · pipeline-version display (2026-07-10)
Lane B of the app↔console parity program (`PLAN-APP-PARITY.md`). Three cohesive app-shell changes, one bump:

- **AP1 — deployed surface stale-copy fix.** The Scan tab still advertised "one table per niche (Band /
  Spread / Rising / Churn)" and "Falling items are excluded" — both stale: the `spread` + `rising` niches
  were DELETED (Steps 3+4, 2026-07-09), the default niches are now **Band · Churn**, and falling handling
  is **per-strategy** (band/churn skip fallers EXCEPT items you hold, ask about, or watchlist, which show
  with price-to-clear guidance). Rewrote the Scan intro accordingly; pruned `NICHE_META`/`NICHE_ORDER` in
  `js/ui.js` to the shipped niches (the unknown-key fallback is kept AND hardened — a published
  `screen.json` niche absent from `NICHE_ORDER` now still renders, labeled by its raw key, appended after
  the known ones); relabeled the Scan params line's "≥N windows" → "≥N traded windows" (the console's
  `--min-traded` / Bar D naming; `screen.json` still publishes the key as `minActive` for back-compat, so
  the app reads the same key and only the display label changed). Also dropped the stale "Signals" mention
  from the footer copy.
- **SIG-DEL — Signals tab removed** (Ben: "I don't use it"). Deleted the nav button + `sigBadge`, the
  `#panel-signals` section, `renderSignals` (`js/ui.js`), `computeSignals` (`js/trends.js`) and its two
  callers in `js/market.js`'s loadAll path, `STATE.signalCache`, and — since nothing else imported it —
  the `planSignal` export from `js/trendcore.js` plus its two `pipeline/trendcore.test.mjs` cases. The
  other trendcore exports (analyseHourly/analyseBroad/buildPlan/patientTargets/backtestPlan) stay. The
  browser smoke's tab list (`pipeline/smoke.mjs`) dropped `signals` (8 → 7 panes).
- **PV render — pipeline version in-app.** The header now shows `app v0.57.0 · pipeline vX.Y.Z (scan HH:MM)`
  next to the app version (new `#pipeVer` span). The pipeline version + scan time are read from the
  published `screen.json` (`payload.pipeline` + `payload.generatedAt`, rendered as LOCAL time) when
  `renderScan` loads it; an older artifact without the `pipeline` field degrades to `pipeline v?` and
  never crashes. This is the LAST-PUBLISHED artifact's version, not a live import — a static page can't do
  better (the label is honest about it). Lane A (separate) stamps the field into `screen.json`/
  `positions.json` at publish; the currently-committed `screen.json` has no field yet, so `v?` is the
  expected default until the next scan.

Not the 1.0.0 parity milestone — that lands at the end of the program. Docs reconciled: `README.md` (tab
inventory, `ui.js` role), `CLAUDE.md`, and `pipeline/doclint.mjs` (the two AP1 xfails were retired now that
index.html is fixed; the denylist rules stay live and now actively guard index.html).

### value-default — value niche runs in `--mode all` (2026-07-10, pipeline-only, no APP_VERSION)
Ben's ruling: the `value` niche graduates from explicit-`--mode value`-only to running in the default
`--mode all` scan alongside band + churn. Mechanism: `inAll: false → true` on the value spec in
`js/strategies.mjs`, so `ALL_MODE_KEYS` now resolves to `['band','churn','value']`. **`scalp` stays
off-by-default** (explicit `--mode scalp` only). Value remains **console-only** (excluded from
`screen.json`, no app tab) so there is no APP_VERSION bump, and it stays **provisional** (n≈0, PLACEHOLDER
thresholds) — a bare `--mode all` runs it on placeholder `--capital`/`--slots` (pass `--capital <gp>` for a
real deployable-capital rank). Docs reconciled in place (CLAUDE.md, `/scan` SKILL v1.44, `screen.mjs`
header/comments). Known open follow-up surfaced by the first default run: the BUY-NOW tier vs the
value-amplitude validator can disagree on a soft-floor item — they measure proximity off different
series/windows (tier: robust q15/q85 over the 28d loadDaily archive; validator: raw min/max over the 7d
1h-derived series). Root-caused this session; fix is queued (demote buy-now→watch on an amplitude caution
+ robustify the validator's 7d edges with quantiles, Bar E's low-side twin).

### 0.55.0 — BAR-E Scope B: robust band edges in the app Optimistic column (2026-07-10)
The Scope B follow-through on Bar E (below): the same flier-trimming now lands in the **app-facing**
`computeQuote` Optimistic column (`optBuy`/`optSell`) at source, not just the pipeline surfacing path.
Previously the app took `bandLo = min(avgLow)` / `bandHi = max(avgHigh)` raw over the last 24×5m points, so
a lone flier inflated the surfaced Optimistic ROI — the exact "band-top artifact" Scope A killed on the
pipeline side. Now `computeQuote` clamps the Optimistic edges against the **robust** band (p10 low / p90
high on a dense side ≥ 8 prints, raw extremum on a sparse side).

**The split.** `bandLo`/`bandHi` in `computeQuote` did two jobs: (1) the MOMENTUM tell (`mom` =
breakdown/breakup fired off `quickBuy < rawBandHi` etc.) and (2) the Optimistic clamp. Scope B SPLITS the
variable so only the clamp changes: `rawBandLo`/`rawBandHi` keep the TRUE `min`/`max` and still drive `mom`
and the `row.rawBandLo/rawBandHi` audit fields (a "fresh 2h high" must fire off the real band max, not the
robust p90 — so the Momentum column is byte-identical); the robust edges feed ONLY the Optimistic clamp
(and `row.band.lo/hi`). Net behavioral effect: Momentum unchanged; Optimistic loses the flier artifact on
dense bands; sparse bands (<8 prints) unchanged because robust==raw there.

**Shared-home move.** `robustBand` + `quantileSorted` + `BAND_EDGE_MIN_SAMPLE`/`_HI_Q`/`_LO_Q` (all
NAMED PLACEHOLDERS, unchanged values) MOVED from `pipeline/lib/marketfetch.mjs` into `js/quotecore.js` —
the app+node shared, DOM-free module every pipeline script already imports — so both paths robustify off
the ONE implementation (quotecore must never import `marketfetch`, which drags `fs` into the browser).
`marketfetch.mjs` now imports them from quotecore and re-exports, so `pipeline/bandedge.test.mjs` (imports
from `./lib/marketfetch.mjs`) is untouched. `loadHistBands` stays RAW on purpose (honest O1 backtest
reconstruction). Tests: full suite 49 suites green; `pipeline/bandedge.test.mjs` (8) unchanged; a new
`quotecore.test.mjs` Scope-B assertion proves the split (dense high-side flier → `optSell` below the raw
max while `rawBandHi`/`mom` still reflect the raw max) — quotecore 41→42. **Replay golden byte-UNCHANGED**
(the fixture bands are near-flat, so robust==raw for every fixture row). Browser smoke passed. The three
thresholds remain unvalidated placeholders (process rule 4) — Scope B changes WHERE the edge is drawn, not
whether the magnitude is right.

### BAR-E — robust band edges: a lone flier can't set bandHi (2026-07-10, pipeline-only — NO APP_VERSION)
The Bar-D sequel. Bar D fixed WHETHER a band gates (density vs two-sidedness); Bar E fixes WHERE its
edges sit. The band edge was the raw `min(avgLow)` / `max(avgHigh)` over the 2h of 5m prints, so ONE
flier — a lone 100k print against a 59k mid — set `bandHi` and inflated the surfaced ROI (the "band-top
artifact" the reach validator and a manual `/scan` rule had to catch after the fact). `robustBand`
(`pipeline/lib/marketfetch.mjs`) now takes the **p90 high / p10 low** on a DENSE side (≥
`BAND_EDGE_MIN_SAMPLE` = 8 prints) and keeps the raw extremum on a SPARSE side — because a quantile over
a handful of points either equals the max or wrongly *discards the one real high*, exactly the thin
big-ticket class Bar D just admitted (the reach validator backstops that residue).

**Scope decision (Ben, "let's do scope A first… even if we surface outliers the validation layer should
catch it").** Bar E robustifies the **LIVE surfacing path only** — `loadBands` → `bandCore`'s edge/Rank.
Two paths stay RAW on purpose: (1) `loadHistBands`, because the O1 backtest-join reconstructs the *actual*
band a historical trade sat in (flier and all) for fill-model calibration, not a surfacing decision; and
(2) `computeQuote`'s app-facing Optimistic column (Scope B — **DONE in 0.55.0, see the entry above**;
`robustBand` has since MOVED to `js/quotecore.js` and this file re-exports it). Because the robustification lives
upstream in the aggregation, `bandCore` and the replay golden are **byte-unchanged**; Bar E gets its own
focused unit test (`pipeline/bandedge.test.mjs`, 8 checks) on the pure `robustBand` helper instead of a
golden change. Live `--mode band` confirmed clean (big tickets still surface; edges no longer flier-set).
The three thresholds are NAMED PLACEHOLDERS pending a validation pass (process rule 4); `rawBandLo`/
`rawBandHi` are retained on the band record for audit / a future §F "edge trimmed X→Y" note.

### BAR-D — traded-band gate: decouple density from two-sidedness (2026-07-09, pipeline-only)
Ben: "This seems to bite us a bunch, how can we improve on this?" — the "residual" from the spread/rising
deletion (an item with ZERO traded 5m windows in the 2h is deliberately excluded) was culling nearly every
genuinely-liquid BIG TICKET. Root cause: the traded-band gate counted only 5m windows that were two-sided
*within the same 5 minutes* (`active5m`). A big ticket prints a handful of times an hour (a low at :05, a
high at :35) and almost never has both sides inside one 5m bucket, so `active5m ≈ 0` and even the relaxed
thin bar (`MIN_ACTIVE_THIN:1`) dropped it — a coincidence bar masquerading as a liquidity bar.

The one count was doing two unrelated jobs: (1) "is this liquid" — already the two-sided 24h gate's job,
better; (2) "is this band real or one spike" — an artifact question. Bar D SPLITS them: DENSITY = `tradedWin`
(windows with ANY trade, one-sided OK — a lone spike is `tradedWin 1`, still rejected; `MIN_TRADED` 6 dense /
`MIN_TRADED_THIN` 2 thin) + TWO-SIDEDNESS = `sawLow && sawHigh` asked ONCE across the whole window (an
all-buys-no-sells ghost fails). Liquidity proper stays the 24h gate. We compared four candidate bars
(status-quo / 1h-bucket / wider-lookback / decouple) and picked D as the one that separates the jobs using
data already computed; Bar E (robustify the band EDGES with p10/p90 so a lone print can't set `bandHi`) was
deferred — the reach validators backstop that residual.

RIPPLE: `marketfetch.mjs` emits `tradedWin`/`sawLow`/`sawHigh` on BOTH band paths (`loadBands` + the
outcomes `loadHistBands`); `bandCore` (js/strategies.mjs — no app module imports it, so no APP_VERSION) gates
on them with a legacy `active5m` fallback; `activeWin`→`rating.mjs` confidence now reports `tradedWin` so a
big ticket is no longer grade-penalised for low `active5m`; `active5m` survives as a display/quality signal.
`--min-active` → `--min-traded` (old flag kept as an alias). Replay archetype 2003 became the regression
guard — `active5m 0` (would have failed the old gate) surviving on `tradedWin 8`; golden.json byte-UNCHANGED
(every gate decision identical). Live smoke: `--mode band` now surfaces Avernic hilt / Masori body / Ghrazi
rapier / Virtus robe top / Armadyl godsword — the class that was invisible. `/scan` 1.40→1.41.

### BOND1 — bond tax exception + searchable in the app (2026-07-09, APP_VERSION 0.54.0)
Ben: "encode the bond mechanic … as an exception in the tax calculation. i.e. buy price + 10% guide just
for bonds to compare against the sell." The Old School Bond is EXEMPT from the 2% GE tax, but a GP-bought
bond is untradeable and costs 10% of its guide value to make re-tradeable — so a bond flip's net =
`sell − (buy + 10%×guide)`, tax-free. Encoded as the ONE exception in the tax math: `netMargin(low,high,
{bond,guide})` and `breakEven(buy,{bond,guide})` in `js/format.js`/`js/quotecore.js` (opts absent ⇒
byte-identical normal path — every existing caller unchanged). `computeQuote` applies it when passed the
item `id` (sets `row.bond`/`row.retradeFee`); `estimateRank` reads those so a ~0-spread bond can't grade
off a phantom tax-only spread. Result: `quote.mjs "Old School Bond"` now reads Quick −1.22m (−10%) /
Optimistic −444k (−3.7%) with a `bond: TAX-EXEMPT, but +1.22m retrade fee` note — where it previously
showed a false tax-only profit.

APP: the bond used to be filtered out of the catalog entirely (unsearchable); it is now KEPT (searchable)
with a bond-aware Finder margin (`market.js` `bondMarginOpts`), so it shows an honest loss instead of
being hidden. `BOND_ID` moved to its canonical home in `format.js` (state.js's copy removed).

SCOPE (deliberately minimal — Ben flagged overengineering mid-build): the exception lives in the tax
primitives + the ONE quote builder (`computeQuote`) + the rank net (`estimateRank`); the pre-fetch band
GATE (`strategies.mjs`/`gatecandidates.mjs`) was NOT made bond-aware (it would have threaded a fee through
5 edge functions + risked the replay goldens) — unnecessary, because the DISPLAYED net/grade already come
from the bond-aware `computeQuote`/`estimateRank`, so a surfaced bond reads honestly unprofitable. Held-lot
break-even plumbing (watch/alerts/positions) was left on the normal path (a held bond is out of scope).
Tests: `format.test.mjs`/`quotecore.test.mjs` bond fixtures (netMargin/breakEven/computeQuote); all
pipeline suites green; replay goldens untouched.

### TV1 — per-thesis validators + trajectory (knife/oscillating) + in-script windowrange (2026-07-09, pipeline-only — NO APP_VERSION)
Ben's design session: (1) "does it always make sense to run every validator for every thesis?" and
(2) "any suggested item should have the windowrange analysis done in script." The resolution separates
a validator's COMPUTATION (thesis-agnostic — the swing/local-min/knife/reach analysis helps every buy)
from its ACTION (thesis-specific). `spec.validators` (`js/strategies.mjs`) becomes an authoritative
per-thesis plan of `{key,mode,window}` — `gate` (verdict stands) vs `inform` (computed + annotated,
never drops, would-have verdict logged for the track record) — and `screen.mjs` drives
`runValidators(ctx,{specs})` off it (was: the whole registry on every surface). This is the noise
reconciliation: only a thesis that GATES on a key lets it hide a row, so `scalp` INFORMS on trajectory
(it accepts a falling wide band by thesis) while band could gate.

Two new validators + the classifier: `js/termstructure.mjs` `classifyTrajectory` labels the multi-week
SHAPE — **knife** (spike + monotone-down lows → the Nightmare-staff catch), **oscillating** (repeating
local minima around a flat/declining mean → a falling-BUT-buyable rhythm, the Hydra-leather case, checked
BEFORE knife so it isn't mislabeled), **based** (flat value-low), **elevated** (bought high). `js/validate.mjs`
gains `trajectoryValidator` (the buy-side SHAPE policy, distinct from floor's LEVEL check) and
`valueAmplitudeValidator` (value's recent-week amplitude + proximity-to-low). `screen.mjs` **Leg B**
fetches the 1h series for surfaced SURVIVORS only (`TS_TTL_1H`, ~one fetch per surfaced row) so
`reachValidator` FIRES on the screen (was dormant — degraded to no-data), and derives the trajectory off
that same 1h series (`trajectoryFrom1h`) so it fires NOW while the `loadDaily` archive is still cold.
`valueAmplitudeValidator` reads the recent-WEEK amplitude off that same warm 1h-derived term structure
(`richFrom1h`, `current` set to the live price) so it, too, fires now instead of degrading on the cold
`loadDaily` 7d slice (`valueRanges`/`valueGate`/floor keep the `loadDaily` proxy). All
surfaced rows carry `ℹ trajectory/reach` inform notes. ROLLOUT (rule 4, n≈0): reach/trajectory/value-amplitude
start **inform everywhere**; only the already-live floor+limit gate — flipping a cell to gate is a one-word
change once the notes prove out. Tests: `validate.test.mjs` (+9: the two validators, gate/inform clamp,
informFlags, ledger track-record logging, reach-window injection), `termstructure.test.mjs` (+4: the
classifier's knife/oscillating/based/degrade shapes), registry-key assertions updated; replay goldens
UNTOUCHED (the validator surface runs after the pinned gate funnel). No app module imports the changed
modules → no APP_VERSION.

### LM1 — buy-limit awareness on every suggesting flow (2026-07-09, pipeline-only — NO APP_VERSION)
Ben's ruling: "limits.mjs ... should be a part of every flow that suggests items ie we can flag as
profitable but disqualify on limits and state when the limit should reset." New pure
`pipeline/lib/limits.mjs` (`limitWindow` — the community-documented rolling-4h model: each bought unit
counts against the limit for 4h; returns bought-in-window / remaining / nextFreeAt / fullResetAt;
`buysByItem` extracts BUY fills via the SAME `collapseOffers(dedupeSnapshots(...))` chain the
reconstruction uses) + CLI `pipeline/limits.mjs "<item>"`. Wired into every suggesting surface via a
new `limitValidator` in the js/validate.mjs registry (BUY-side: remaining 0 → reject with "buy limit
exhausted (bought N/N this 4h window) — next frees ~HH:MM"; remaining < 25% (`LIMIT_CAUTION_FRAC`,
placeholder) → caution; absent stage / null limit → degrade to pass — null limit = UNKNOWN, never
unlimited). screen.mjs builds the per-item window map once per run from fills.json (local file, no
fetch) — an exhausted-limit candidate is dropped into the counted `rejected:` footer WITH its reset
time (profitable-but-disqualified stays visible); held/asked/watchlist rows are never hidden (flag =
NOTE). quote.mjs extends the regime line: `buy limit 25,000/4h (bought 8,400 this window — 16,600
left, next frees ~14:20)`, gated on in-window buys so zero-usage output is byte-identical. HONESTY
(documented in the lib header + CLI footer): fills.json sees only logged fills, so bought-in-window is
a LOWER bound and remaining an UPPER bound (a mobile/unlogged buy is invisible); units attribute to
the offer's close time (conservative skew). Known gap: the provisional `--mode value` niche renders
via `valueGate`, not `runValidators`, so it lacks the limit stage (PLAN.md Discovered). 48 suites.
No APP_VERSION: `js/validate.mjs` is node-only today (no app module imports it, verified) and the
validator degrades without the pipeline-supplied stage.

### Buy/sell pressure ratio on quote + watch (2026-07-09, pipeline stdout only — NO APP_VERSION)
Ben's ask: surface the buy/sell pressure ratio in the live fetch output, with its shortcomings
documented. `computeQuote` (js/quotecore.js) now derives `row.pressure = {hpv, lpv, ratio}` from the
/24h endpoint it ALREADY receives (zero extra fetch): `highPriceVolume` = units transacted at the
instabuy side (buyers crossing the spread), `lowPriceVolume` = the instasell side (sellers crossing);
ratio = hpv/lpv. The ONE display formatter `pressureText` renders it as the dominant side
(`buy 1.4× (hpv 3.05m / lpv 2.3m)`, compact `buy 1.4×`; null when either side is zero/absent).
Surfaced on: the `quote.mjs` per-item regime line, and the `watch.mjs` held note-block header
(new optional `pressure` field in the V5 emit contract, `lib/emit.mjs` — omitted-when-null pinned
byte-identical), plus the bid and target note lines. **Documented shortcomings (at the derivation):**
it is REALIZED flow, not an order book (Jagex exposes no resting bid/ask depth — "N buyers waiting"
is genuinely unavailable); side attribution is the wiki's price-side heuristic; it's a TRAILING 24h
window that lags intraday shifts (the Momentum column stays the live directional tell); flip-heavy
items trend toward 1.0× by construction, so a strong skew on a liquid item means more than balance
does. Display-only — deliberately NOT a gate, verdict, or rating input (pinned: a verdict fixture
with a lopsided vol24 is byte-identical). No APP_VERSION: the app renders via quoteCells, which is
untouched (the P5 data-only-quotecore-field precedent). Once the D0 archive holds weeks of 5m
snapshots, a rolling imbalance-vs-forward-move calibration is the natural follow-on.

### V2-P6c — empty-result sub-floor fallback (2026-07-09, pipeline-only — NO APP_VERSION)
Ben's 2026-07-09 ruling: when a niche's floors leave ZERO candidates, the screen must not print an
empty table and stop — it re-runs the gate BENEATH the floor and shows the best sub-floor rows
HONESTLY LABELED, never silently lowering the bar. New `subFloorFallback(mode, ctx, thresholds)` in
`pipeline/lib/gatecandidates.mjs`: fires ONLY when `gateCandidates` came back empty at the configured
floors (a niche with ≥1 candidate is untouched — verified byte-identical stdout on a live cached-data
before/after diff, and the P1 replay goldens are unchanged), then walks a two-step relaxation ladder
through the SAME `gateCandidates` (no forked gate logic) to identify WHICH floor emptied it:
(1) `min-gpd` — relax only the 500k attention floor; (2) `liquidity` — also relax the gp-flow floor,
admitting sub-unit-floor two-sided items via the existing `thin` path. The two-sided liquidity gate
and the per-niche THESIS EDGE (min-roi / churn volume / scalp margin) are NEVER relaxed — a market
they emptied returns null and the normal `_none_` output stands unchanged.

**Honesty contract.** The table banner replaces the niche header: `SUB-FLOOR FALLBACK — 0 candidates
cleared the configured floors` + the label `sub-floor — shown because nothing cleared <floor + its
configured value>; relaxed (<which>) for this table only`. Every row ALSO carries it: grades are
capped at `SUBFLOOR_GRADE_CAP` ('C' — a sub-floor row can never print a grade a qualified row could)
and render as `C (sub-floor)`. Cap = best `SUBFLOOR_TOP` (5) by the existing `rankAndSlice` ordering.
Both constants are NAMED PLACEHOLDERS.

**Scope discipline.** Stdout-only: a sub-floor niche publishes `[]` to `screen.json` — byte-identical
to what a pre-P6c empty niche published (no APP_VERSION bump). Suggestions-ledger rows ARE logged
(a surfaced row Ben acts on must stay joinable for F1 calibration) but carry a lean
`subFloor: 'min-gpd'|'liquidity'` marker (YS2 absent-field pattern — normal rows byte-identical,
pinned by test) so calibration can segment them. Validators still run on fallback rows (reject still
DROPS — verified live), per-spec falling doctrine + posture unchanged, watchlist/held exemptions
untouched. The VALUE niche is scoped out (its floors are its own term-structure amplitude gate + §F
flood control with an admitted-vs-shown footer, and it's provisional/off-by-default n≈0). Tests: new
`subfloor.test.mjs` (11 checks); 46 suites green.

### V2-P6b — per-thesis TTF estimators + rank replaces gp/d (2026-07-09, pipeline-only — NO APP_VERSION)
Ben's 2026-07-09 ruling: "I despise gp/d as a metric; it makes so many assumptions about fill speed and
fill price… let's get something that's more accurate per thesis and less hand wavey." `expGpDay`
(min(limit×6, 10%×volDay) × modeNet — three compounding unmeasured throughput assumptions) is
**DEMOTED**: it survives ONLY as the cheap pre-fetch pool orderer inside `rankAndSlice` and as the 500k
`--min-gpd` attention pre-filter — never again the displayed "best" number or the grade basis. The
replacement, per thesis: **rank = net after tax × P(fill at the quoted prices) ÷ TTF**.

**The price-basis principle (coordinator-ruled, Ben-vetoable).** Every suggestion commits to ONE price
pair — the bid/ask the thesis itself would post — and net, P(fill) and TTF are ALL evaluated at that
same pair (declared per spec as `priceBasis`): spread = live quick pair; band/churn/scalp = 2h band
edges; rising = near-current entry → forecast target; value = durable floor → term-structure recovery
level (NOT the raw ceiling). The net is always the ONE shared `netMargin`/`tax` — no new tax logic.

**The estimator seam.** New PURE `pipeline/lib/estimators.mjs`: three estimator families (registry keyed
by a spec's new `estimator` field — `intraday` / `value` / `rising`), each a `pFill(ctx)` + `ttf(ctx)`
returning `{value, n, basis}` so the honesty (what data, how many observations) travels WITH the number.
intraday P(fill) = band-depth (or a real windowread reach read when a surface fetches the 1h series —
degrades honestly on screen/quote, which don't, exactly like reachValidator), TTF = volume-velocity
around the intraday prior; value P(fill) = floor-proximity (the P5 valueScore component), TTF =
trough→recovery prior; rising = regime/forecast horizon. `rankScore` = net × P(fill) ÷ TTF(days),
PER-UNIT (not per-slot — volume/slot-count is exactly the throughput assumption Ben rejected), with a
1h TTF floor. `estimateRank(spec,row,extra)` bundles pair/net/pFill/ttf/rank.

**Wiring.** `screen.mjs`'s last column is now `Rank net·P/ttf` (risk-adjusted rank + honest components
`net · P~ · ttf~`) instead of `Score gp/d`; `rating.mjs`'s grade reward moved from expGpDay to the rank
(cutoffs re-scaled, still NAMED PLACEHOLDERS); niche/watchlist/value all rank on the same basis. The
suggestions ledger gains lean fields `bid/ask/pFill/ttfSec/rank/estBasis/estN` (YS2 lean pattern — absent
on older rows, byte-identical) so the retro-join can later calibrate estimate-vs-realized.

**HONESTY (rule 4).** n≈0 on EVERYTHING estimator-shaped today — every constant is a named placeholder
encoding SHAPE, not magnitude; the archive began accruing 2026-07-08 and `retrojoin.mjs` is the
calibrator that will replace the guesses. The intraday/multiday TTF priors mirror retrojoin's horizons
in magnitude but are declared apart (a JOIN CLAIM WINDOW vs an EXPECTED-LATENCY prior — distinct concepts).

**App-safe / goldens.** No app module imports `strategies.mjs`/`estimators.mjs`, and the app renders
screen.json headers generically (only 'Grade' is special-cased) with headers travelling in the payload —
so renaming the column is safe with NO APP_VERSION bump. The P1 replay goldens are UNCHANGED (verified
via `--update`: zero diff) — the funnel golden captures gated/ranked/kept/dropped, and `rankAndSlice`'s
pre-fetch ordering deliberately still uses expGpDay (the demotion ruling); the displayed rank is a
renderMode concern the funnel golden doesn't capture. Tests: new `estimators.test.mjs` (14 checks:
conformance no-throw/degrade/determinism over the replay archetypes + per-family math + rankScore/
quotedPair/estimateRank), `strategies.test.mjs` + `rating.test.mjs` extended; 45 suites green.

### V2-P6a — the retro-join calibrator (2026-07-09, pipeline-only — NO APP_VERSION)
The FOUNDATION slice of P6 (evidence-based viability + TTF). A new **suggestion→fill retro-join**:
for every suggestion row the tool ever logged (active `suggestions.jsonl` + the monthly archives,
via the ONE shared `readSuggestionLines`), join FORWARD to `fills.json` BUY events for the same
item AFTER the suggestion and classify the outcome — `filled` (a buy fill at ≤ the suggested buy
within a per-mode horizon), `filled-worse` (bought that item in the window but above the suggested
price), or `not-taken` (no buy fill in the window — the DOMINANT class; most suggestions are never
acted on, and the report says so honestly). Where a closed FIFO round-trip exists it adds the
buy→sell hold time + realized after-tax net. This is the ground-truth TTF calibrator the P6 ruling
(Ben 2026-07-09) demands — realized suggestion→fill latency from OUR OWN FILLS, never touch-proxies
(touched ≠ filled: queue position is invisible) — and its per-niche "realized profit per unit of
attention" read is the input that will later decide the spread/band/churn consolidation question.

**Extend vs sibling — a SIBLING.** `outcomes.mjs` already exists but is CAMPAIGN-keyed and joins
BACKWARD (each offer-campaign → its nearest PRIOR suggestion) to validate the campaign schema +
band-percentile fill-time cells. The retro-join is SUGGESTION-keyed and joins FORWARD (each
suggestion → the fills it plausibly caused); the primary key, join direction, and output all
differ, so folding it into outcomes.mjs would blur two concerns. It REUSES rather than duplicates:
the same FIFO helpers (`collapseOffers`/`matchTrades`/`dedupeSnapshots`) and the ONE shared
suggestions reader — no second reader was created.

- `pipeline/lib/retrojoin.mjs` — the PURE, node-importable, fs/fetch-free join core (`retroJoin` +
  `aggregateOutcomes`), synthetic-fixture-tested in `pipeline/retrojoin.test.mjs` (10 assertions:
  filled/filled-worse/not-taken, exact latency, the nearest-prior one-fill-one-suggestion dedup, a
  path-less row aggregating under mode, a round-trip's realized net, partial fills, determinism).
- `pipeline/retrojoin.mjs` — the read-only REPORT (`node pipeline/retrojoin.mjs`): per-niche +
  per-path accounting with **n on every aggregate and deliberately NO grades/verdicts** (process
  rule 4 — the archive began accruing 2026-07-08, so a weeks-cold, mostly-not-taken sample is
  EXPECTED). `--json` dumps the raw joined rows.
- **NAMED PLACEHOLDERS:** the per-mode fill horizons — `HORIZON_INTRADAY_SEC` (12h; scalp/band/
  spread/churn), `HORIZON_MULTIDAY_SEC` (7d; rising/value), `HORIZON_DEFAULT_SEC` (24h; mode-less
  quote/positions rows). The whole point of the retro-join is that it MEASURES the real latency so
  a later chunk (P6b/c) can replace these guesses with data. Nothing here is calibrated.

First real run: 11,356 suggestion rows × 115 buy offers → 18 filled · 55 filled-worse · 11,283
not-taken (99% not-taken — honest and expected this early). TTF estimators, per-thesis ranking,
`weighPaths` viability feeding, and the sub-floor fallback are LATER chunks; this is the calibrator
they feed.

### V2-P5 — scalp/value niches + path-aware bids + per-strategy falling doctrine (2026-07-09, pipeline-only + inert quotecore/paths/termstructure widening — NO APP_VERSION)
The DOCTRINE chunk of the Pipeline-v2 wave: Ben's 2026-07-08 amendment — "a falling item is not
necessarily a poor purchase; we cannot judge falling without its history and typical fluctuations" —
turns the global falling-exclusion into a PER-STRATEGY rule, and adds two provisional off-by-default
niches that exploit it. **Every scalp/value threshold + weight is a NAMED PLACEHOLDER (n≈0);** the
suggestions ledger (mode `scalp`/`value`) is the accrual that would tune them — nothing here is validated.
- **Per-spec falling doctrine.** Each strategy spec now declares `falling` (`js/strategies.mjs`):
  `exclude` (band/spread/rising/churn — unchanged; the replay goldens pin byte-identity), `accept`
  (scalp EXPECTS a falling wide band), `knife-guard` (value — reject a decay/downtrend, accept a
  flat/basing value-low). `surviveMode` reads `spec.falling` instead of a hardcoded exclusion. The
  replay golden re-pin (`--update`, hand-reviewed) adds ONLY a new `scalp` scenario where the fallers
  2004/2005 SURVIVE — the existing four-niche scenarios are byte-identical.
- **`scalp` niche** (`--mode scalp`, off-by-default): a deliberate intraday flip on a falling market —
  a wide fresh band clearing tax + a scalp margin (`SCALP_MIN_ROI`=2.0%, placeholder, > band's 1.5%),
  reach-validated on today's high (the P2 reachValidator, which degrades to pass on the screen — no 1h
  fetch, same as every surface). Flip-only/no-hold with a hard intraday stop: the path engine
  (`js/paths.mjs` `SCALP_NO_HOLD_PENALTY`) sinks BOTH hold-family theses when `enteredUnder==='scalp'`,
  so an unsold scalp lap migrates to `cut`, NEVER `hold-recovery` (pinned in paths.test.mjs).
- **`value` niche** (`--mode value`, off-by-default, console-only — PLAN-VALUE): buy near a multi-week
  low and HOLD for the cycle; the edge is ONE tax-paid sell of a big move, not fast churn. Its own gate
  (`js/valuescreen.mjs` + `js/termstructure.mjs`): two-sided liquidity KEPT, the 500k gp/day THROUGHPUT
  floor REPLACED by an after-tax cycle-amplitude floor (`VALUE_MIN_CYCLE_PCT`=6%), liquidity floor
  LOWERED (`VALUE_LIQ_FLOOR`=20 — hold for days/weeks needs eventual exitability, not churn), and a
  decay/downtrend KNIFE guard (recent-3d median below the 14d median). Amplitude is computed off the
  ROBUST floor→ceiling quantiles (new `termStructure.ceiling` = q85, symmetric to the q15 floor) so a
  lone spike can't inflate a range, with a noise cap (`VALUE_MAX_CYCLE_PCT`=150%), a capital-deployment
  min price (`VALUE_MIN_PRICE`=1000), and a MULTI-WEEK coverage guard (a cold archive surfaces nothing —
  the honest degrade). Ranked by `valueScore` (amplitude × proximity-to-low × floor-stability — §F), a
  HARD top-N (`VALUE_TOP_DEFAULT`=25), buy-now/watch tiers by proximity, its own §D table with the hold
  horizon stated + a provisional banner + an admitted-vs-shown footer. Value picks are ISOLATED (§E) —
  they never feed the fast-flip verdicts and are excluded from `screen.json` (no app tab yet).
- **Path-aware bids — CANCEL-BID emergent.** `offerVerdict(row, price, pathCtx?)` gains an OPTIONAL
  third arg (a declared scalp/value-hold thesis key or `{path,tripwire}`). A bid under a deliberate
  thesis no longer CANCEL-BIDs off the falling REGIME alone — only its own tripwire (scalp: a live
  reliable 2h breakdown; value-hold: a floor break). **App-inertness proof:** absent the third arg the
  verdict is BYTE-IDENTICAL to pre-P5 across the full state×price matrix (pinned in watchcore.test.mjs),
  and the deployed app Watch tab calls `offerVerdict(row, price)` with no path arg → app behavior
  unchanged → NO APP_VERSION bump (the P4a "inert quotecore widening" precedent). `watch.mjs` threads
  the declared path (from the hold-thesis store) into its bid rows/alerts.
- **Docs + tests.** Six-spec conformance suite green; new `pipeline/valuescreen.test.mjs`; value gate +
  §F flood-control regression in `gatecandidates.test.mjs`; scalp accept in `survivemode.test.mjs`;
  path-aware + app-inertness in `watchcore.test.mjs`; scalp-lap in `paths.test.mjs`. CLAUDE.md's falling
  rule + niche list, README inventory, and MONITORING.md's bid-verdict matrix reconciled in place.

### V2-P4c — Declarative strategy specs + surfacing-side paths (2026-07-08, pipeline-only — NO APP_VERSION)
Before P4c the screen's four niches lived as imperative `if (mode === 'spread') … else …` branches
inside `pipeline/lib/gatecandidates.mjs` — the niche name was a magic string threaded through the gate
stack, the fetch-pool ranker, and the survival doctrine. P4c re-expresses each niche as a DATA-SHAPED
SPEC so P5 can add the scalp/value specs (and the amended per-spec falling gates) by REGISTERING a spec,
not by editing gatecandidates.mjs / screen.mjs again.
- **New `js/strategies.mjs`** — a pure, DOM-free registry (imports only `tax` from format.js + `PATH_KEYS`
  from paths.mjs; app- and node-importable like quotecore/paths). Each niche is a spec `{key, label, inAll,
  pool:{risingFloor}, edge, rank, confirm, validators, defaultPath}`. The `edge` functions are a MECHANICAL
  re-expression of the exact inline blocks gatecandidates.mjs used to run (same `tax` math, same gate
  order, a `continue` is now a `return null`). `gateCandidates`/`rankAndSlice` look up `STRATEGIES[mode]`
  and drive off `spec.edge` / `spec.pool.risingFloor` / `spec.rank`; `screen.mjs` derives its MODES/
  ALL_MODES from the registry (the niche names live in ONE place now). NY2.1 rising-pool floor + NY2.2
  churn-off-by-default preserved.
- **BYTE-IDENTITY (the refactor-proof).** The P1 replay goldens (`pipeline/fixtures/replay/golden.json`)
  pass UNCHANGED (no `--update`); `gatecandidates.test.mjs` + `survivemode.test.mjs` stay green + unedited.
  A LIVE `screen.mjs --mode band` diff — same on-disk fetch cache, pre-refactor vs post-refactor with the
  new annotation block stripped — was **byte-identical** (zero diff). The survival doctrine (falling-
  exclusion / rising-confirm / posture) is UNTOUCHED in `surviveMode` (still keyed on mode) — the amended
  per-spec falling doctrine is P5, and the registry is the seam it slots into.
- **Screen shows the weighed path set per candidate** — each surfaced row gains a compact stdout
  annotation (`  ↳ Cake — scalp* 0.60 · value-hold 0.30 · avoid 0.30`): the surfacing spec's inferred
  default entry path (marked `*`) + the weighed js/paths.mjs alternatives (unheld enumeration: scalp/
  value-hold/avoid) off the already-derived row+phase (no new fetch). Decision SUPPORT, display-only — it
  never hides/reorders a row and is deliberately NOT in the published `screen.json` cells (the app
  contract stays byte-identical). Viabilities are the P4a PLACEHOLDER heuristics (shape, not calibration).
- **Inferred default entry path via the suggestions ledger** — `suggestionEntry` gains a lean `path`
  field (the spec's `defaultPath`), lean-included exactly like the YS2 fields: a caller that supplies no
  path (quote.mjs, watchlist rows) logs a byte-identical shape. It lets a later fill attribute a position
  to a thesis when no explicit `thesis.mjs set --path` was declared (the P4b fallback: explicit hold-
  thesis > inferred > null; P4c only WRITES the field).
- **HONESTY (rule 4).** The DEFAULT ENTRY PATH per niche (band/spread/churn → `scalp`, rising →
  `value-hold`) is a JUDGMENT proposal, **Ben-vetoable** — it encodes how `/scan` describes each niche's
  intent (band/spread/churn are flip-first "buy the low, sell the top" plays → intraday `scalp`; rising
  is a "size-small, mid-reprice move" you hold through the froth → `value-hold`). Not a gate; changing it
  is a one-line registry edit.
- **Conformance suite (`pipeline/strategies.test.mjs`)** — iterates the registry asserting every spec's
  structural contract (`validateStrategySpec`: required fields, edge callable, `defaultPath` an ENTRY
  path key in paths.mjs's vocabulary, gates well-formed), proves the checker BITES on a deliberately-
  malformed spec, and runs each edge over the shared replay archetypes for no-throw + determinism — so P5
  registering scalp/value gets conformance-checked for free. 42 suites green (was 41).

### V2-P4b — Path persistence + migration + held wiring (2026-07-08, pipeline-only — NO APP_VERSION)
P4a's `weighPaths` re-weighs a held lot's thesis-paths every pass, so its `dominant`/`migration` are
INSTANTANEOUS — two near-tied paths can trade the top spot tick-to-tick, and surfacing that as a fresh
"migrated" headline each pass is exactly the whiplash the alert layer already learned to gate (V4/V7).
P4b applies the SAME arm-then-confirm discipline to path dominance and wires the path read into both
held surfaces.
- **New `pathPersistence()` (`pipeline/lib/watchstate.mjs`)** — the pure cross-pass dominance gate,
  colocated with `convictionGate` because it is the same kind of stateful watch-state memory (it takes
  already-derived path KEYS and never imports js/paths.mjs, so watchstate stays paths-agnostic). A
  dominance flip must (a) beat the incumbent's viability by `PATH_HYSTERESIS_MARGIN` to even ARM and
  (b) hold dominant for `PATH_PERSIST_MS` of wall-clock time to CONFIRM into the persisted
  `currentPath`; a flip back while arming DISARMS; a different challenger restarts the clock; no prior
  `currentPath` (first sighting / reset episode) adopts the dominant immediately. **HONESTY (rule 4):
  `PATH_PERSIST_MS` (8 min — deliberately 2× `ALERT_PERSIST_MS`: a path change is a bigger structural
  claim than an alert) and `PATH_HYSTERESIS_MARGIN` (0.05 viability) are NAMED PLACEHOLDERS** — they
  encode the shape of the whiplash guard, not calibrated magnitudes; P6's walk-forward per-item×path
  evidence (and F1's realized-outcome joins) is what would validate them.
- **`pathsStage()` + `renderPathLine()` (`pipeline/lib/context.mjs`)** — the chain's `paths` slice
  (PLAN.md: … position → validate → **paths** → render) and the renderer-family home. `pathsStage`
  derives the js/paths.mjs scoring ctx from the built namespaces (market row → regime/mom, history →
  phase + term-structure floor when present, position → underwater/BE/thesis), weighs the paths, runs
  the persistence gate off the shared `held:<id>` watch-state entry, and folds
  `currentPath`/`pathArmedKey`/`pathArmedSince`/`enteredUnder` ADDITIVELY into the position stage's
  `newStateEntry`. `enteredUnder` comes ONLY from the tracked hold-thesis entry (`thesis.mjs set
  --path`) — null when undeclared, never fabricated; the declared `path` seeds the INCUMBENT when the
  state file has no persisted path yet, so a declared plan can't be displaced without arm-then-confirm.
  `renderPathLine(ctx)` is the ONE shared dominant-path line: `path <cur> 0.62 · entered under <k> ·
  menu: …`; an arming challenger shows `<key> challenging (arming ~Nm/Pm)`; a CONFIRMED migration
  headlines as `path MIGRATED <enteredUnder> → <current>`. **Deviation from the spec's "P0's renderer
  becomes the dominant-path renderer", reported honestly:** `renderHeldVerdict`'s output strings are
  deliberately UNTOUCHED (the P0 byte-identity + P4a momVerdict pins stand); the path renderer ships
  as a SIBLING export in the same renderer module both surfaces consume — one home, no fork, verdicts
  stable.
- **Wiring** — `watch.mjs`: the held conviction loop runs `pathsStage` per lot (fresh on first-seen/
  reset, guarded like all state math) and the V5 note block gains field **4b (dominant path)** between
  recovery-read and the guaranteed sell line (emit contract order otherwise unchanged; sell line still
  ALWAYS last — `emit.test.mjs` extended). watch.mjs stays the ONE writer of the state file.
  `quote.mjs --positions`: builds the same stage read-only (P0 contract — it renders armed/current
  path state but never persists) and prints a `Paths (persistence-gated dominant per held lot)` block
  under the Conviction block. NO path-driven alert class exists (migration prominence is prose in the
  note/verdict area only; path-aware CANCEL-BID is P5). momVerdict/verdict strings byte-identical;
  fetch semantics unchanged on both surfaces.
- **Back-compat + fixtures** — watch-state schema change is additive: legacy `.cache/watch-state.json`
  entries (no path fields) load unchanged (`computeDeltas`/`advanceState` pinned byte-identical with/
  without the new fields) and establish their path on first pass. New `pipeline/pathpersist.test.mjs`
  (13 checks) pins the PLAN.md acceptance: flapping dominance never flips the persisted
  `currentPath`/headline inside `persistMs` (simulated tick sequences, both pure-gate and end-to-end
  through `pathsStage`+`renderPathLine`), a real migration arms → confirms → `MIGRATED` prose, the
  entered-under-`hold-recovery` decay-knife migrates toward the exit family (be-escape/cut) through
  the gate, hysteresis (a near-tie never arms), and the legacy back-compat. All 41 suites green;
  live smoke of both surfaces verified (path line renders identically on watch + quote off the same
  state; the P4a byte-identity and Gate-2-CUT-exempt fixtures untouched).
- **What would validate the placeholders:** enough migration events with realized outcomes to compare
  confirm-window/hysteresis settings against whipsaw-vs-lag cost — the P6 walk-forward replay over the
  Tier-1 archive + the suggestions×fills retro-join. Until then, treat the printed viabilities and the
  8-min/0.05 gate as shape, not signal.

### V2-P4a — Path engine core, pure (2026-07-08, pipeline-only — NO APP_VERSION)
The v2 verdict model stops being "item → one label" and becomes "item × THESIS → an action under that
thesis". A held lot can be, at once, a value-hold above its multi-week floor, a be-escape if you just
want your capital back, and a cut if the floor is eroding — each is a PATH, and the desk should show the
dominant one as the headline with the rest as a weighed MENU. This chunk builds the PURE core only
(persistence/migration wiring is P4b; declarative strategy specs are P4c).
- **New `js/paths.mjs`** — dependency-free, DOM-free, app-importable like `quotecore.js`.
  `enumeratePaths(ctx) → Path[]` returns the sensible candidate thesis-paths (held lots →
  hold-recovery/value-hold/be-escape/list-to-clear/cut; unheld candidates → scalp/value-hold/avoid —
  the union of the momVerdict verdict vocabulary + PLAN.md's path mentions, cast as first-class
  non-mutually-exclusive theses). `weighPaths(paths, ctx) → {dominant, weighed, enteredUnder, migration}`
  scores each by viability off the ALREADY-DERIVED context (regime/phase/underwater/aboveFloor/
  band-width) and sorts. Path shape = `{key, thesis, action∈BUY/HOLD/LIST/CUT/AVOID, levels, tripwire,
  horizon, economics, viability, evidence}`; alternatives are decision SUPPORT, never alert inputs.
  `migration` is the raw dominant≠enteredUnder flag (the arm-then-confirm persistence gate + hysteresis
  is P4b). **HONESTY (rule 4):** every viability weight is a NAMED PLACEHOLDER heuristic encoding only
  the SHAPE of the judgment (a falling decay-knife's hold-family MUST rank below its exit-family), NOT a
  calibrated magnitude — P6 replaces them with evidence-based, sample-sized viability. Pure + degrade-
  not-throw: an unprovable path floors to a LOW (never-zero) viability with a `no-data` evidence note;
  missing ctx never throws.
- **`holdthesis.mjs` generalized** — entries grow the additive optional `path` + `enteredUnder`
  (defaulting null); LEGACY entries written before P4a stay fully valid (load/lookup/prune never read
  them). A back-compat fixture pins that a legacy-shape entry round-trips byte-for-byte.
- **`thesis.mjs set … --path <key> [--entered-under <key>]`** declares the path-engine entry path into
  the TRACKED root `hold-thesis.json` (the path-carrying store js/paths.mjs reads `enteredUnder` off —
  NOT the gitignored session-thesis file, which stays free-text intent), preserving any existing plan
  fields; enteredUnder defaults to the path on first declaration and is preserved when the path later
  migrates.
- **`lotCtx` widened with an optional `path`** in `momVerdict` (`js/quotecore.js`) — PLUMBED THROUGH
  ONLY: no gate reads it, so a lotCtx carrying a path yields a BYTE-IDENTICAL verdict to one omitting it
  (pinned by a new "P4a INVARIANT" fixture mirroring the V3 invariant; the Gate-2-CUT-exempt contract is
  preserved verbatim). Wiring a verdict to the dominant path is deliberately P4b/P5.
- **Acceptance:** a decay-knife held lot (falling regime, decay phase, underwater, above the multi-week
  floor) ranks value-hold/hold-recovery LOWEST and the exit-family (cut > list-to-clear > be-escape)
  higher, with cut dominant; a genuine-dip counter-fixture (rising/basing) ranks a hold above the cut
  (proving the weights aren't trivially always-exit). New `pipeline/paths.test.mjs` (9 checks) +
  extended `holdthesis.test.mjs`/`quotecore.test.mjs`; all suites green via `run-tests.mjs`.

### V2-P3 — floorValidator + term structure off the Tier-1 archive (2026-07-08, pipeline-only — NO APP_VERSION)
The falling-exclusion amendment ("we cannot judge falling without an item's history and typical
fluctuations") gets its first concrete evidence read: a PURE multi-day **term structure** + a
BUY-side **`floorValidator`** on every buy surface.
- **New `js/termstructure.mjs`** (lives in `js/`, NOT `pipeline/lib/`, because `js/validate.mjs`'s
  floorValidator imports it and a `js/` module may not import `pipeline/lib/` — same home rule as
  `quotecore.js`/`windowread.mjs`). Pure DOM-free math over a daily-mid `[{ts,mid}]` series (the
  `loadDaily` regime proxy / the Tier-1 archive): the **1/3/7/14/28-day structure** (median/low/high +
  where the current level sits in each lookback's range), a **durable floor** (a low quantile —
  `FLOOR_QUANTILE` 0.15 — of the longest multi-week lookback with ≥ `FLOOR_MIN_POINTS`), and a
  **typical fluctuation** = the inter-quartile range of that lookback (IQR, so a single recent
  spike/decay doesn't inflate "normal"). A short/empty series degrades to `hasData:false` (never throws).
- **`floorValidator`** (registered in `js/validate.mjs`, BUY-side ONLY): rejects/cautions a buy that is
  NOT near the durable floor — it measures the buy level's distance above the floor in units of the
  typical swing (`> FLOOR_REJECT_RANGES` 2.0 → reject, `> FLOOR_CAUTION_RANGES` 1.0 → caution). The
  decay-knife shape (bid parked well above where the 14/28d structure says support prints) rejects; a
  genuine dip (bid at/below the durable floor) passes. A **HELD lot is a SELL decision → degrades to
  pass**, so it never touches a positions review; explicit asks / held / watchlist are never hidden.
- **Wired on both buy surfaces off data ALREADY at gate time — no fetch-semantics change.** `screen.mjs`
  feeds `floorValidator` the `daily[id]` regime-proxy series it already loads at gate time (reject DROPS
  the row + `--stats` + footer, caution flags it). `quote.mjs`'s per-item read (a buy-interest read)
  feeds it the **read-only** daily mids from whatever the archive already holds (new `loadDaily(…​,
  {noFetch:true})` — zero network; a flagged buy is a NOTE, the row is never hidden). `quote.mjs
  --positions` leaves it null by construction (held = sell side).
- **HONEST LIMIT (rule 4):** every threshold is a named PLACEHOLDER (the F1/P6 walk-forward study would
  tune them); the archive only began accruing 2026-07-08, so an item with little/no daily history
  DEGRADES to pass — a real reject needs a warm multi-week series. Verified live: it drew a `caution` on
  Masori body (buy 1.02× typical swing above the 28d floor) on `screen --mode band` and the same NOTE on
  a per-item `quote`, both exit 0. New `pipeline/termstructure.test.mjs` pins the math + the acceptance
  (decay-knife reject / genuine-dip pass / no-data + held-lot degrade, both surface ctx shapes);
  `pipeline/validate.test.mjs` re-pinned to the two-validator registry. The P1 replay goldens are
  UNCHANGED — `replay.mjs` drives the gate funnel (gateCandidates→surviveMode), not the validator DROP,
  so floorValidator does not touch its output.

### V2-P2 — Validate stage + reachValidator, every surface (2026-07-08, pipeline-only — NO APP_VERSION)
The Pipeline-v2 wave's per-surface gate differences (the quote-vs-watch verdict fork's third root) get
their shared home: a registry of PURE validators in **`js/validate.mjs`** — `(ctx) → {status:
pass|caution|reject, reason, evidence}` — run on EVERY surface so a screen, a per-item quote and a
positions review can't disagree on the same gate. Validators are PURE (no fetch/fs; pure math over a
caller-fed series is fine), NEVER throw, and DEGRADE to `pass` with a `no-data` note on missing input —
they only downgrade on affirmative evidence, never on the absence of data (the momVerdict precedent).
- **`reachValidator`** wraps `windowread`'s reach/touch scoring + the RC1 recency split: a candidate
  bid/ask the last ~14 same-window nights say is rarely reached → `caution`, never reached → `reject`
  (definitional out-of-range), and the RC1 stale-optimistic flag (full reach concentrated in an OLDER
  price regime the recent nights don't confirm) bumps severity one step — reusing `recencySplit`'s
  existing semantics, no new thresholds beyond named PLACEHOLDERS (`REACH_CAUTION_FRAC` 0.5, etc.).
- **`windowread.mjs` MOVED `pipeline/lib/` → `js/`** (byte-identical — proven by a same-sha `git mv`;
  the test suite re-pointed and green is the behavior proof) so it's node- AND app-importable like
  `quotecore.js`; imports updated in `windowrange.mjs`/`watch.mjs`/`lib/context.mjs` + the moved test
  (`pipeline/windowread.test.mjs`, now beside `quotecore.test.mjs`).
- **Wired into `screen.mjs` + `quote.mjs`** via the P0 context chain's intraday-stage reach extension
  point. Reject semantics (Ben-vetoable default): screens DROP `reject` (folded into `--stats` + a new
  `rejected: N (top-3 reasons)` footer, printed only when N>0) and FLAG `caution`; explicit asks / held
  / watchlist rows are NEVER hidden (a fired flag is a NOTE + a lean `validators` field on the
  suggestions ledger). **HONEST LIMIT:** `screen.mjs`/`quote.mjs` don't fetch the 1h series (no
  fetch-semantics change was allowed), so `reachValidator` DEGRADES to `pass`/no-data on both today —
  default output is byte-identical; the framework carried P3's whole-market `floorValidator` (shipped —
  it scores the patient BUY against the durable multi-week floor off the daily proxy already at gate time).
- `suggestionEntry` widened with a lean-included `validators` field (YS2 pattern — present only when a
  flag fired, so clean rows log byte-identically). New `pipeline/validate.test.mjs` pins registry
  semantics + the reachValidator fixtures (rarely-reached, never-reached, RC1 stale→reject, degrade).

### RC1 — recency split, the reach-contamination guard (2026-07-08, pipeline-only — NO APP_VERSION)
`windowrange.mjs`/`watch.mjs`'s flat full-window touched/reached COUNT lies on an item that changed price
REGIME inside the window — the count is dominated by stale, older-priced days. Two-sided, one bug (in both,
the stale days are the older higher-priced ones): an **ask** on a fallen/crashed item reads "reached 4/14"
where all four reaches are pre-crash (the blood-rune case: pre-crash highs 313–315, recovery tops 299–310,
so 313 is a fresh re-touch not an established sell); a **bid** on a repriced-up item reads "touched 14/14"
off old cheap days the floor has since left. Ben caught it live ("14/14 could also be because it's dropping,
like the nests") and again reading the runes. Fix: the pure `recencySplit()`/`recentQuant()` in
`pipeline/lib/windowread.mjs` print the **recent-3-night** hit rate + a `recent-3 ~50%` quantile beside the
full-window ones, and append **`⚠ stale`** when the full count is rosier than recent — a big fraction gap OR
the definitive case, recent hits it ZERO times while the full window shows a ≥20% rate (which catches a
partial-rate crash like blood rune's 4/14→0/3, a 0.29 gap under the fraction threshold). **Not a threshold
loosening** — the DHCB band-top-artifact SKIP is intact; this stops the *count* misdescribing a regime-change
item. Surfaces in `windowrange.mjs` (`--bid`/`--ask` lines + summary) and `watch.mjs`'s window line (compact
`⚠stale`). A stable item never flags (super-restore's real 14/14 ask, recent 3/3, stays silent — verified
live). Fixtures: `pipeline/lib/windowread.test.mjs` (both sides + stable-no-flag + thin-history-no-flag).

### GA1 — `.gitattributes` EOL normalization (repo-config only — NO APP_VERSION)
Makes line endings explicit (text sources `eol=lf`, the Windows `*.cmd` launchers `eol=crlf`, `*.png`
`binary`) so `core.autocrlf` no longer guesses and the recurring Windows "LF will be replaced by CRLF"
commit warnings stop. **Don't-rebuild:** the index already stored LF for every text file (working tree
was CRLF via autocrlf), so `git add --renormalize` was a no-op — `.gitattributes` only pins that behavior
deterministically; don't add a blanket `* text=auto` that could reclassify the single-line machine-JSON
outputs (`fills.json`/`positions.json`/`offers.json` have zero line-ending bytes and are left untouched).
Inventory entry: README's file registry.

### SR1 — `suggestions.jsonl` rotation/compaction (pipeline-only — NO APP_VERSION)
The O1 ledger grew unbounded in the DEPLOY ROOT (~3k rows/day). `pipeline/lib/suggestlog.mjs` now bounds
the active root file to the CURRENT calendar month: on every append `logSuggestions` calls `rotateLedger()`
(cheap first-line-month guard) which rolls each COMPLETED month out to
`pipeline/suggestions-archive/suggestions-YYYY-MM.jsonl`. **Don't-rebuild / the load-bearing rules:**
(1) rows are F1's calibration data — ARCHIVE, never delete; rotation writes each archive fully (dedup,
tmp+rename) BEFORE truncating the active file, so it's crash-safe + idempotent + zero-row-loss; (2) any
FULL-HISTORY reader (`outcomes.mjs`'s F1 join) MUST read active + archives via the shared
`readSuggestionLines` — reading the active file alone silently halves the calibration set after the first
rotation; (3) the active-ledger path stays REPO-ROOT, pinned by `pipeline/lib/suggestlog.test.mjs` (SL1) —
only history relocates; don't re-relativize `LEDGER`. `sync-fills.mjs` commits the archive dir alongside
`suggestions.jsonl`. Note: as of landing, 100% of rows are the current month, so the first rotation is a
no-op — the first real archive fires at the next month boundary. Fixtures:
`pipeline/lib/suggestlog.test.mjs`. Full story: `FILLS-PIPELINE.md` §11.1.

### TG1 — Thesis-gated hold alerts, silence expected-underwater (2026-07-07, pipeline-only — NO APP_VERSION)
A patient/accumulation hold is DEFINITIONALLY underwater on the instant-clear from the moment its bid fills,
so the `UNDERWATER`/`CUT-CANDIDATE` headline cried wolf every pass (Ben: "tired of being told I'm underwater
when that's the plan"). The fix lives in the ALERT gate, NOT the verdict core. **Don't-rebuild / the
load-bearing rules:** (1) `momVerdict()` (`js/quotecore.js`) is UNTOUCHED — the verdict still SAYS underwater
(honest); only the *headline* is gated. (2) The thesis branch lives in `convictionGate()`
(`pipeline/lib/watchstate.mjs`) — a declared thesis with a numeric tripwire, live ABOVE the tripwire → ARMED
note (`per thesis: silent above X…`), no headline; live at/below the tripwire → falls through to the normal
V4/V7 escalation (real risk headlines). (3) The **Gate-2 breakdown `CUT` stays EXEMPT** — checked BEFORE the
thesis branch, a real breakdown is NEVER silenced (`LIST-TO-CLEAR` is also excluded from the silence). (4) The
store is AGENT-WRITTEN like the greenlist — TRACKED root `hold-thesis.json` (`{id,exitPrice,tripwire,horizon,
ts}`, 14-day TTL), read via `pipeline/lib/holdthesis.mjs`, watch READ-ONLY; when Ben declares a hold plan the
agent appends/upserts an entry (`upsertThesis`). No thesis / empty store → byte-identical to today (opt-in,
safe-degrade). Fixtures: `pipeline/lib/holdthesis.test.mjs` + the TG1 block in `pipeline/watchstate.test.mjs`.
Full story: `MONITORING.md` "What each tick surfaces" item 1 (the THESIS-silence bullet) + the `holdthesis.mjs`
header.

### PM2 — Probe firing logs wired (2026-07-07, pipeline-only — NO APP_VERSION)
PM1 defined the per-probe `pipeline/modules/<name>.log` firing-log convention but left it UNWIRED; PM2 wires
the writes so the validate-before-promote data accrues. `logFirings(fired, meta)` (`pipeline/lib/modules.mjs`)
appends ONE compact JSONL line per fired annotation —
`{ts,module,version,stage,surface,id,name,tag,price(price-stage only),quickBuy,quickSell,guide,regimeLabel,phase}`
— enough to SCORE the firing later without re-fetching; `version` is the probe's DECLARED version (looked up
from the loaded set). Called EXPLICITLY by `screen.mjs` renderMode + `quote.mjs` runItems right after their
`runProbes` calls. **Don't-rebuild / the load-bearing rules:** (1) `runProbes` stays PURE — logging is a
separate explicit call, never folded into the runner; (2) **failure-safe** — every write is try/caught +
swallowed, a broken log can NEVER break a render; (3) **byte-identical stdout** — logging adds NO output change
(the Probes column is untouched); (4) no firing ⇒ no write ⇒ no file. SCORING (hit/miss) is deliberately a
LATER chunk — PM2 only accrues. Fixtures: the FIRING LOG block in `pipeline/modules.test.mjs`. Full story: the
`pipeline/lib/modules.mjs` header (FIRING LOG) + README's probe-modules inventory entry.

### PM1 — Probe-module system, theory-testing plug-ins (2026-07-07, pipeline-only — NO APP_VERSION)
A pluggable way to trial a per-item market THEORY, see it in a dedicated stdout `Probes` column, and DELETE it
in one `rm`. `pipeline/lib/modules.mjs` is the LOADER + stage-keyed runner: it auto-discovers
`pipeline/modules/*.mjs` (presence = enabled), groups probes BY STAGE (`observe` → `{tag,note}`; `price` →
`{price,reason}`; `gate` future), and `runProbes(row,surface,ctx)` returns the fired annotations. screen.mjs +
quote.mjs append a `Probes` column ONLY when a probe fires. **Don't-rebuild / the load-bearing invariants:**
(1) the **empty-passthrough guarantee** — no module present OR none fire ⇒ `[]` ⇒ nothing appends ⇒
**byte-identical** output — that IS the removability contract, never break it; (2) **NO probe of any stage feeds
a verdict/gate/rating/reconstruction** — observe probes touch NO number, price probes touch ONLY the advisory
recommendation; (3) the `Probes` column is **stdout-only**, deliberately NOT in the published
`screen.json`/app (an app Probes column bumps APP_VERSION — a separate later step). Four seed probes: **dip**
(the migrated ex-`screen.mjs` `⬇DIP` prototype — same gates), **froth** (spike/rising knife-vs-healthy
classifier off `phase().lowSlope`), **anchor** (the `price`-stage round-number nudge, proving both output
shapes), **decant** (MULTI-ITEM — reads dose siblings off the whole-market 24h map `ctx.v24all` and declares
them via `needs(row,ctx)`; screen-only). Watch surface + owned dip-inversion (average-down) are the deliberate
follow-on. A firing is DATA to score, never a validated edge (rule 4). Fixtures: `pipeline/modules.test.mjs`.
Full story: the `pipeline/lib/modules.mjs` header + README's probe-modules inventory entry.

### MERCH-book quarantine — `ignored-items.json` + greenlist (2026-07-07, pipeline-only — NO APP_VERSION)
Items Ben transacts but doesn't flip (farming inputs, loot, personal-use) are quarantined from the DERIVED
merch views. **Don't-rebuild / the load-bearing rule:** `pipeline/lib/ignored.mjs` `quarantineEvents` filters
the `reconstruct()` INPUT only — `fills.json` stays the FULL merged audit (never delete an ignored item's
events; it's a VIEW filter). Intent isn't in the log, so an ignored item is quarantined BY DEFAULT and a
specific transaction is surfaced as a real flip ONLY via a `greenlisted` entry matched on id+price(±3%)+ts(±6h).
**The greenlist is agent-written:** when you recommend a flip of an ignored item and Ben confirms qty+price,
APPEND `{id,qty,price,ts,consumed:false}` to `ignored-items.json`'s `greenlisted` array (Ben only flips these
on a rec, so that gate catches every legit flip). Wired in `sync-fills.mjs` (positions/offers) + `lib/offers.mjs
activeOffers` (watch); real-log validated snapdragon 6→0 entries with realised P/L byte-identical. Fixtures:
`pipeline/ignored.test.mjs`. Full story: the `pipeline/lib/ignored.mjs` header + README's `ignored-items.json`
inventory entry.

### V5 — watch.mjs per-held EMIT CONTRACT (pipeline+docs only — NO APP_VERSION)
The pure `heldNoteBlock()` in `pipeline/lib/emit.mjs` (fixture-pinned `pipeline/emit.test.mjs`) makes each held
lot's note block ONE stable, consistently-ordered shape: `verdict · conviction-state (V4 armed) · Δ-since-last
(V1) · structural tripwire (V2) · sell/list-at (+ break-even) · fill-progress`. **Don't-rebuild / the
load-bearing rule:** the **sell/list-at + break-even line is ALWAYS emitted on a held lot** (`sell: list @ X ·
break-even Y · ask n/m`), guaranteed even if the optional context fields fail to compute — Ben's standing rule
(2026-07-06): always state the sell price for every held item, since a fill you didn't see may have happened.
`heldListAt` prefers the shared momVerdict `listAt`, else the band-top-floored-at-BE fallback — never re-fork
that. OUTPUT-FORMAT-ONLY (no verdict/alert/row-selection change). Full state: PLAN.md V5 row, `MONITORING.md`
"What each tick surfaces" (the emit-contract block).

### V7 — Cadence-independent alert gating, TIME-based arm-then-confirm (pipeline-only — NO APP_VERSION)
`convictionGate()` (`pipeline/lib/watchstate.mjs`) now escalates on **elapsed WALL-CLOCK time a condition has
persisted** (`ALERT_PERSIST_MS`, 4-min placeholder), NOT a pass count. **Why:** a pass-count threshold made a
faster /loop manufacture faster alerts — at 1-min cadence "2 consecutive passes" was 2 min of noise; a choppy
market checked every minute produced flicker headlines. Time-gating makes sensitivity independent of cadence.
**New:** `LIST-TO-CLEAR` (a 2h-momentum breakdown, previously UNGATED — it headlined every ↓ pass) is now
arm-then-confirmed too: a single-pass flicker only ARMS; it headlines only once the breakdown HOLDS ≥
`ALERT_PERSIST_MS`. Persistence is measured from `underwaterSince`/`belowSupportSince`/`breakdownSince`
timestamps in the watch-state. **Don't-rebuild / invariant preserved:** the **Gate-2 breakdown `CUT` stays
EXEMPT — immediate, never time-gated** (pinned by an "immediate regardless of elapsed time" fixture); note
`LIST-TO-CLEAR` also carries `gate:2` but its verdict is `LIST-TO-CLEAR` not `CUT`, so it is gated, not exempt.
`watchstate.test.mjs` pins the time-based gate + a cadence-independence fixture. Full state:
`pipeline/MONITORING.md` "What each tick surfaces" item 1.

### V4 — Conviction gating, arm-then-confirm alerts (pipeline-only — NO APP_VERSION)
(The pass-count thresholds here were SUPERSEDED by V7's time-based gating above — read that first.) The pure
`convictionGate()` in `pipeline/lib/watchstate.mjs` gates whether a held verdict escalates to a headline ⚠ ALERT
in `watch.mjs` (verdict strings UNCHANGED; `js/quotecore.js` untouched). A Gate-D `CUT-CANDIDATE` needs the
underwater condition to persist (V7: ≥ `ALERT_PERSIST_MS`; was 2 passes) to alert; a structural break needs the
V2 tripwire convincingly broken (`< cut-trigger`) OR below support persisted. First observation → ARMED (a
visible note, not a headline). **Don't-rebuild / invariant:** the **Gate-2 breakdown `CUT` is EXEMPT — it alerts
immediately, byte-identically** (pinned by an "immediate regardless of conviction" fixture); never gate it. Full
state: `pipeline/MONITORING.md` "What each tick surfaces" item 1.

### V6 — Verdict self-sufficiency, recovery-read forecast + capital companion (pipeline-only — NO APP_VERSION)
The last chunk of the V1–V6 verdict-layer series (`PLAN-VERDICT.md` folded into `PLAN.md` + deleted) — two
ADVISORY, OUTPUT-ONLY surfaces in `watch.mjs`, neither a verdict/alert input (`momVerdict`/`offerVerdict`/
`convictionGate` untouched — the breakdown-cut invariant holds trivially). (1) The pure
`pipeline/lib/recovery.mjs` COMPOSES momVerdict's existing signals (`diurnalRead` seasonal · `regimeLabel`/
`phase` trend · `underwaterHours` persistence · position vs the V2 support) into a recover-vs-drop LEAN
(`likely-recovers`/`likely-drops`/`uncertain` + drivers), surfaced as `recovery-read: …` ONLY on a non-clean
position (underwater / thin-margin / unfilled ask / `BID-BEHIND` bid / lean-conflicts-verdict) and silent on a
cleanly-good one. **Don't-rebuild / honesty:** it's a LEAN not a probability, and `phase==='spike'` CAPS it to
`uncertain` (blind to a repricing) — never wire it into a verdict/alert. (2) The pure `pipeline/lib/capital.mjs`
detects capital freed by a booked SELL between passes (a held lot's qty dropped, off V1's prior-pass state) and,
≥ `FREED_CAPITAL_SCAN_GP` (5m placeholder), surfaces a `⋯ freed ~X — consider a scan to redeploy` prompt —
surface-only, never auto-places/runs the scan; a fresh/stale-gap prior yields no misfire. Fixtures:
`pipeline/recovery.test.mjs` + `pipeline/capital.test.mjs` (22 suites).

### YA1 (0.53.0) — in-app capital-utilization line (Watch tab; the yield program's #5)
The one honest, self-contained app surface from the PLAN-YIELD program's #5 (app surfacing). The
Watch tab summary gains a **Utilization** cell — working (held inventory, able to profit) vs parked
(capital tied up in resting UNFILLED buy bids) — computed client-side from data the tab already has
(`positions.json` exposure + `offers.json` buy bids). The pure `capitalSplit()` lives in
`js/watchcore.js` (fixture-pinned in `watchcore.test.mjs`), mirroring pipeline `lib/capitalutil.mjs`
`bookUtilization` (a tiny parallel so the browser needs no node-only import). Shown ONLY when capital
is actually parked (a clean book is trivially 100% working → noise); a low % renders amber (idle
capital is a yield leak). Display-only, never a verdict input. The `.wsummary` grid moved to
`auto-fit` so 4 or 5 cells both lay out cleanly.

**Deliberately NOT built (validation-gate honesty):** the two headline #5 features — in-app
fill-probability and the Trends "recommend price adjustment" button — stay DEFERRED. Both depend on
**F1 calibration (still GATED)** and on a **published outcomes artifact the app doesn't fetch**;
surfacing a fill-probability the model hasn't earned would violate the program's entire honesty
discipline. Console-first stays the intentional design. Full program story: `PLAN-YIELD.md`.

### Trajectory phase() classifier + opt-in basing-rescue (pipeline-only — NO APP_VERSION)
`computeQuote` already fetches a ~21-day 6h series (`ts6h`) per candidate and runs `regimeDrift` over
it, so the multi-week price history is ALREADY in hand — this adds a richer *trajectory-shape*
classifier over the SAME data with ZERO new network fetches. `regimeDrift`/`regimeLabel`
(flat/rising/falling) stays the untouched gate driver; `phase()` is complementary observational
enrichment.

- **Part A — `phase(points)` in `js/quotecore.js`** (next to `regimeDrift`/`regimeLabel`, reusing the
  same `mid(p)` idiom + the private `med()` helper). Returns `{ phase, curMid, baseMid, peakMid,
  lowSlope }` with `phase ∈ 'base'|'spike'|'decay'|'basing'|'unknown'`. Derived quantities mirror
  `regimeDrift`'s timestamp-window style off `tEnd = last timestamp`: `curMid` = median mid over the
  last `PHASE_CUR_DAYS` (2); `baseMid` = median mid over the OLDEST portion (`ts ≤ tEnd −
  PHASE_BASE_LOOKBACK_DAYS·86400`, 14d) = the pre-spike base; `peakMid` = max mid over ALL points +
  `peakRecent` (peak within `PHASE_PEAK_RECENT_DAYS`=6); `lowSlope` = fractional first-day→last-day
  change of the per-LOCAL-day min `avgLowPrice` over the last `PHASE_RECENT_LOW_DAYS` (4). Ordered
  classification: elevated (`cur ≥ base×(1+PHASE_SPIKE_PCT`=0.08`)`) + recent peak → `spike`; else
  pulled back off a recent peak (`cur ≤ peak×(1−PHASE_DECAY_FROM_PEAK_PCT`=0.08`)`) with lows still
  falling (`lowSlope < −PHASE_LOW_FLAT_PCT`=0.02) → `decay`, or lows flattened
  (`|lowSlope| ≤ PHASE_LOW_FLAT_PCT`) → `basing`; else `base`; `<2` points / no cur-or-base level →
  `unknown`. **All thresholds are NAMED PLACEHOLDERS pending validation** (same discipline as the
  `rating.mjs` grade cutoffs) — do not cite them as calibrated. `regimeDrift`/`regimeLabel` are
  untouched and regression-guarded in the test.
- **Part A display (`pipeline/screen.mjs`)** — `renderMode` calls `phase()` on the SAME `ts6h` each
  row was quoted from (a new `series6h` map alongside the existing `series5m`) and FOLDS an
  informative phase into the existing Regime cell (`Rising +77% · spike`, `Flat -8% · basing`). NO new
  column — the canonical width/contract is intact; `base`/`unknown` add nothing. This is display-only
  and does NOT change which rows are gated in/out. It mutates only the per-call `stdCells` copy, never
  the shared `row` model.
- **Part B — `--phase-rescue` (OFF by default; default output byte-identical)** — when set, an item
  the falling-exclusion would normally DROP but whose `phase()==='basing'` is instead SURFACED, its
  Regime cell noted `· basing after decay — provisional`, its grade CAPPED at `PHASE_BASING_GRADE_CAP`
  (`B`) by reusing `rating.mjs`'s already-exported `capGrade` (NO `rating.mjs` change), and a
  provisional tooltip on the Grade cell. `--stats` reports a `basing-rescued N` count. Deliberately
  minimal/conservative — a gated trial, not a default behavior change.
- **Tests (`pipeline/quotecore.test.mjs`)** — a `phase()` block (synthetic 6h fixtures only) pins
  `base`/`spike`/`decay`/`basing`(the DWH anchor)/`unknown`, plus a regression assertion that
  `regimeDrift`/`regimeLabel` still label an existing-style fixture. All 17 suites stay green (27
  checks in this file).
- **NO APP_VERSION bump:** `phase()` lives in the shared `quotecore.js` but is consumed ONLY by the
  pipeline `screen.mjs`; the deployed app imports nothing new (`grep phase js/` finds only the
  definition) and renders byte-identically — allowed to ship without a bump per process rule 5.
- **Docs handled separately (to avoid a same-file edit race):** the `CLAUDE.md` "Regime" doctrine line
  and the `/scan` SKILL.md phase documentation are being reconciled by a concurrent skills edit + a
  human follow-up, NOT in this change's four-file set.

### Daemon liveness heartbeat — split "watcher live" from "book synced" (0.51.0, LW3)
The localhost freshness stamp conflated two different facts and produced a false "is the watcher
running?" alarm during quiet trading. The stamp was derived entirely from `positions.json`'s
`generatedAt` (`STATE.fillsTs`) — but the `watch-log.mjs` daemon only rewrites `positions.json`
when the BOOKED positions change (a fill). During a no-fill stretch `positions.generatedAt`
legitimately freezes, so the stamp looked dead (and warned "no update in 10+ min; is the watcher
running?") even though the daemon was alive and watching. The daemon is purely event-driven
(`fs.watch`, no polling fallback), so there was NO signal that measured daemon liveness independent
of book changes.

The fix adds a real heartbeat and separates liveness from book-change:
- **Daemon (`pipeline/watch-log.mjs`):** a `setInterval` (`HEARTBEAT_MS`, 30s) — plus one write at
  startup — writes a tiny root `heartbeat.json` (`{app:'the-coffer-heartbeat', generatedAt:<ISO>}`)
  via `fs.writeFileSync` in a try/catch (a heartbeat failure never crashes the daemon). It does
  **ZERO git and ZERO log re-read** — pure liveness, regenerating nothing; explicitly NOT the
  "polling fallback" the plan avoided. It lands at the repo ROOT (new: `watch-log.mjs` imports the
  now-exported `REPO_DIR` from `sync-fills.mjs`, honoring the same `--repo-dir` override the
  `regenerate()` call uses) so the same-origin serve can fetch it. `heartbeat.json` is gitignored
  (never committed/pushed), so the FILLS-PIPELINE §12 "no unattended writer to `main`" invariant is
  preserved.
- **App (`js/ledger.js`, localhost-only):** `pollLocal` now also fetches `heartbeat.json` (new
  `fetchHeartbeat`, seeded in `startLocalPoll` alongside `fetchOffers`) into `STATE.heartbeatTs`
  (new on the STATE object, `js/state.js`). `renderLocalStamp` now shows TWO facts: **`watcher live
  hh:mm`** from the heartbeat (older than `HEARTBEAT_STALE_MS` = 90s → red "watcher down? — restart
  node pipeline/watch-log.mjs", `.warn` class) — THIS line carries the liveness warning; and
  **`book synced hh:mm · N open offers`** from `STATE.fillsTs`, which NO LONGER warns on age (a
  frozen book is normal when trading is quiet). The old 10-min book-age warning (`LOCAL_STALE_MS`)
  is removed. The deployed origin (`bensumm.github.io`, `IS_LOCALHOST` false) path — the M1 re-fetch
  banner + Refresh-positions button — is byte-identical; all heartbeat logic lives inside the
  localhost-only branch.

### Suggestlog path regression fix (SL1, pipeline-only — no APP_VERSION bump)
OR2 moved `suggestlog.mjs` from `pipeline/` into `pipeline/lib/` but left its ledger path as
`HERE/'..'/suggestions.jsonl` — correct from the old location, but from `lib/` it resolves to
`pipeline/suggestions.jsonl`. Every market read from OR2 onward (2026-07-05 10:21→15:39, 351
rows) appended the O1 suggestions ledger — the accrual dataset the F1 algorithm-feedback gate
is waiting on — to that untracked fork while the tracked repo-root file sat frozen. Found when
Ben questioned a cleanup recommendation to delete the "orphan" (the first-pass review had
misread `HERE/..` as repo root); the near-miss is the lesson — **verify a file is dead by
proving what writes it, not by checking what reads it.** Fix: path now two levels up (exported
as `LEDGER`), the 351 stranded rows folded back into the tracked ledger in ts order, and new
`pipeline/lib/suggestlog.test.mjs` pins the resolved path to the repo root (plus the
never-fabricate-numbers entry contract and the liqClassOf thresholds). 17 suites. One
follow-through at merge time: rows the desk writes to the forked path before it pulls this fix
get folded the same way, then the stray file is deleted.

### Trends analytics extraction + gate-stack extraction (0.50.0 TC1; GC1 pipeline-only, no bump)
Two Wave-7 testability extractions, both pure MOVES with behavior held byte-identical (the TD2
precedent: make a decision-bearing function node-importable so its real rules get a committed fixture,
without changing them).

**TC1 — `js/trendcore.js` (0.50.0).** The pure, DOM-free analytics behind the Trends view — everything
from `bestWindow` / `analyseHourly` / `analyseBroad` / the `seasonalFactors`→`hourFactors`→`factorStats`
decomposition through `buildPlan`, `patientTargets`, the walk-forward `dayGroups`/`backtestPlan` gate,
and `planSignal` (plus `median` and the `sideVal`/`localDayKey`/`hourOf` helpers) — was living
DOM-pinned in `js/trends.js` (which imports charts.js/ui.js/main.js at load), so the money-affecting
`backtestPlan` gate and `patientTargets` sizing had NO test. Moved wholesale into node-importable
`js/trendcore.js` (its only imports are node-safe `format.js` tax/netMargin and `quotecore.js`
regimeDrift); `trends.js` re-imports the six it renders (`analyseHourly`, `analyseBroad`, `buildPlan`,
`patientTargets`, `backtestPlan`, `planSignal`). The Trends tier-structure doctrine header stays in
`trends.js` where its editors look. New `pipeline/trendcore.test.mjs` (19 checks) pins: the walk-forward
gate (insufficient-days path + a clean 10-day diurnal cycle where buying the cheap window / selling the
rich one beats naive spread-flip every out-of-sample day, `edge === stratRoi − spreadRoi`), patient vs
falling offer sizing (20th/80th vs 10th/clear-at-instabuy percentiles), the seasonal detrend (a 2× price
day yields identical hour factors), volume weighting, corrupt-print trimming, and `median`/`bestWindow`
edges. No behavior change — a straight move; `APP_VERSION` → 0.50.0 because it touches deployed files.

**GC1 — `gateCandidates` thresholds-as-argument (pipeline-only, no bump).** `screen.mjs`'s pre-fetch
candidate gate stack was a module-scoped function closing over the CLI-derived constants (FLOOR,
MIN_ROI, GP_FLOOR, MIN_GPD, the rising-pool floor, …), so it couldn't be fixtured. GC1 exports it as
`gateCandidates(mode, ctx, thresholds = THRESHOLDS)` — every constant it used is now a named field of
the `thresholds` object; `main()` passes a `THRESHOLDS` object built from the same CLI values, so stdout
is byte-identical for every mode/flag. New `pipeline/gatecandidates.test.mjs` (8 checks) drives the whole
stack with synthetic 24h/band data: two-sided liquidity, gp-flow big-ticket `thin` admission, the 500k
attention floor + the thin exemption, the rising-pool noise floor (big-ticket OR liquid, rising-mode
only), a traded-band requirement, and the price window. **Boundary honestly documented:** falling-
EXCLUSION and rising-CONFIRM are NOT in `gateCandidates` — they run post-fetch in `renderMode` off the
real `computeQuote` row — and held/asked/watchlist exemptions bypass the gate stack entirely (the S3
watchlist path), so they're out of this function's scope and not fixtured here. Runner now discovers
16 suites; no `checks.yml` edit (auto-discovery).

### Exchange-log hardening — impossible-transition validation + restart-blindness warning (LH1/LH2, pipeline-only, no APP_VERSION bump)
**Origin (Ben, 2026-07-05):** "we've had a ton of problems with the log discrepancies… missing bids,
phantom bids." A live-session catalogue found four failure classes; two were already fixed (the
EMPTY-burst phantom-cancel inference was deleted 2026-07-05; the stale-positions basis is solved by
LW1's `watch-log.mjs`). This is the remaining two. **Pipeline + docs only — no deployed-app change,
so no `APP_VERSION` bump.**

**LH1 — slot-state validation in reconstruction.** A GE slot is a state machine: a terminal event
(BOUGHT/SOLD/CANCELLED_*) closes it, so a SECOND terminal on the same slot with NO placement/progress
line between is IMPOSSIBLE unless the plugin re-emitted a stale slot state after a relog (the burst of
simultaneous EMPTY lines on the OTHER slots is the tell). On 2026-07-05, 13:25:53 and 13:29:01 both
logged `BOUGHT` item 13263 qty 1 @17,401,000 on slot 7 — only one buy was real.
- New exported pure `validateSlotTransitions(events)` in `pipeline/lib/reconstruct.mjs`, run at
  INGEST (next to `buildEvents()`, BEFORE the `fills.json` merge) in `sync-fills.mjs` `regenerate()`
  and in `monitor.mjs`. Walking each GE slot's event subsequence in ts order, when a terminal follows
  a terminal on the same slot with nothing re-opening it between: if STRICTLY identical to the prior
  terminal (`sameTerminal`: item+type+qty+price+filled+spent) it is a provable re-emit → **DROPPED
  LOUDLY** (a `console.warn` per drop with item/qty/price/slot + the prior terminal's ts, plus a
  dropped-count in the sync summary line) and, because it runs pre-merge, it **never enters
  `fills.json`**. Conservative: any differing field → warn but KEEP (fail toward preserving data);
  manual slots 8/9 (no GE state machine) are exempt entirely. This does NOT resurrect the deleted
  cancel-to-EMPTY inference — EMPTY lines are consumed by `buildEvents()` and never reach here, so
  absence is still never evidence; only two REAL terminals trigger it.
- The loud warnings are gated (`warn:false`) in the frequently-re-run callers — the `watch-log.mjs`
  daemon, `sync-fills.mjs --local`, and `monitor.mjs` — which re-read the whole log every run and
  would otherwise re-print months-old historical re-emits every tick; the attended sync stays loud.
- `dedupeSnapshots()` (P1) remains the SILENT DERIVATION-LAYER BACKSTOP inside `reconstruct()`, using
  the same discriminator, so a phantom ALREADY persisted in an older (pre-LH1) `fills.json` — which the
  ingest validator never re-reads — is still dropped from the derived `positions.json`. Don't merge the
  two layers: ingest (loud, keeps the archive clean going forward) vs derivation (silent, cleans history).
- **Real-log acceptance:** re-running the reconstruction over the live logs into a temp dir dropped
  **17** identical same-slot re-emits (incl. the known 13:29 bludgeon), each warned, and produced a
  `positions.json` byte-identical (modulo `generatedAt`) to the committed one — confirming the drops
  were already what the silent backstop did; LH1 only makes them visible and keeps them out of the
  archive. Fixtures in `pipeline/validateslots.test.mjs` (the verbatim 13:29 case, the real-repeat
  case with a placement between, a near-duplicate differing price → kept, manual slots exempt, P/L
  parity, and a REMOVE tombstone still purging a surviving event).

**LH2 — restart-blindness warning line.** After a client restart the Exchange Logger (emit-on-change)
re-emits nothing until each slot next changes, so `monitor.mjs`/`watch.mjs` read resting offers as
missing (NOT LISTED / no active bids) for minutes-to-hours — root cause is the plugin, not fixable in
reconstruction, but detectable.
- New pure `blindWarningLine()` + `BLIND_STALE_MIN` in `pipeline/lib/logblind.mjs`, wired into both
  `monitor.mjs` and `watch.mjs` headers. **Chosen heuristic (self-contained, documented in the file
  header):** fire when the newest exchange-log line is stale (≥20m) AND the log shows ZERO active
  offers AND you hold open inventory (>0 lots) — the exact post-restart blind state, and very unlikely
  otherwise (an idle desk fails the inventory gate; a live log fails staleness; a log showing your
  offers fails the zero-offers gate). Deliberately avoids fragile RuneLite `launcher.log`/`client.log`
  mtime parsing (client.log is rewritten continuously while running). Honest limitation, documented: it
  can't see a blind state where you hold no inventory but only resting bids. No behavioral change — the
  header line is the whole deliverable; verdicts/annotations are untouched. Fixtures in
  `pipeline/logblind.test.mjs` (pure line assembly only, not the filesystem probe).

**Docs (LH3):** `FILLS-PIPELINE.md` §5.1 + §10 name both artifact classes and the two-layer validator
and reconcile the "append-only truth" phrasing (the log is an archive of REAL events, not unfiltered
truth); `MONITORING.md` documents the blindness header line; the `reconstruct.mjs` P1 comment is
reconciled to "silent backstop." Test suite: 14 suites green via `node pipeline/run-tests.mjs` (adds
`validateslots.test.mjs` + `logblind.test.mjs`).

### Watch tab — the at-a-glance flipping desk (0.49.0)
**Origin (Ben, 2026-07-05):** an approved HTML mockup (`WATCH-TAB-MOCKUP.html`, since deleted — recover via git history) — a verdict-first desk surface that
turns the data LW1/LW2 made live at the desk (held book + offers) into a single glance: *what do I
hold, what wants action, what's resting, what filled today.* Built exactly to the mockup, with the
tweaks Ben pre-approved.

**What shipped:**
- **A new `Watch` tab** rendered by `js/watch.js`, top-to-bottom: (1) three freshness stamps (prices
  live / held book synced / offers as-of-sync — staleness is always stamped, never hidden); (2) a
  4-cell summary strip (Exposure = deployed capital · Day P/L = today's realised · Free capital =
  bankroll − deployed · Alerts); (3) **held positions** as one verdict-first card per flip lot —
  severity stripe (green HOLD / amber WATCH / red CUT) + a `momVerdict()` pill + momentum glyph +
  a right-aligned P/L-at-action figure + a 4-col data grid (Held @ / Break-even / Quick sell or
  Target ask / Regime) + a dashed action line + a **session-context note**; incidental inventory
  (sub-100k lots) collapses to one muted line; (4) **active offers** from `STATE.offers`, each a flat
  verdict-tagged row (BID-OK / BID-BEHIND / CROSSING / CANCEL-BID for bids, LISTED for asks) with a
  fill-progress bar, behind an amber staleness banner (the browser can't read the exchange log —
  offers are as-of-last-sync; held quotes above are live); (5) today's fills feed from `fills.json`.
- **Shared verdicts, not reimplemented.** Held cards call the shared `momVerdict()`; the bid decision
  was extracted from `pipeline/watch.mjs`'s inline `bidVerdict` into a new pure `offerVerdict(row,
  offerPrice)` in `js/quotecore.js`, and `watch.mjs` now routes its `bidVerdict`/`bidAlert`/`bidAction`
  through it — **byte-identical console output**, and a bid now reads identically in the terminal and
  the browser (the `momVerdict` precedent). Break-even is the shared `breakEven()`; the momentum glyph
  is `momCell()`. No tax/quote/verdict math is duplicated.
- **The tweaks (Ben-approved):** (A) session-context notes are **editable in place** (✎ → inline input;
  empty → "+ add context…"), persisted per item under `watchnote:<id>` via the app's `sSet`/`sGet`;
  their contents are **never logged** (L1). (B) the bid logic is **shared, not forked** (above). (C)
  pure derivations live in node-importable `js/watchcore.js` (verdict→stripe family, alert count,
  flip/incidental split, today's-fills feed + after-tax net, summary aggregates) and are fixture-tested
  in `pipeline/watchcore.test.mjs` (12 checks incl. `offerVerdict`'s gate order). (D) **Alerts =
  CUT-family held verdicts (CUT / CUT-CANDIDATE / LIST-TO-CLEAR) + CANCEL-BID offers** — the tab badge
  (red when >0) and the summary cell share the one count. (E) data sources reuse what the app already
  has: held book from `positions.json` via `syncFills`, offers from `STATE.offers` (LW2), today's fills
  from same-origin `fills.json` filtered to the LOCAL day, and Day P/L's after-tax net comes from the
  matched `positions.json` close (fills.json alone has no profit) — an unmatched sell honestly shows a
  blank net.
- **Naming:** the pre-existing **Watchlist** tab used the id `watch`; it was renamed to id `watchlist`
  (routing + panel id only; `watchTable`/`watchBadge`/`renderWatch` unchanged) so the new tab could
  take `watch` (matching the pipeline's `watch.mjs` concept, and the smoke test's existing `watch`
  entry). `pipeline/smoke.mjs` now enumerates 8 panes (`watchlist` + `watch`) and asserts both render
  non-empty under stubs.
- **Refresh model:** the market re-quote loop runs **only while the tab is visible** (started in
  `switchTab`), reusing marketfetch's cached `ts`/`24h` store — a light refresh, not a new data poller.
  One background pass fires at init so the alert badge is live before the tab is first opened.

Verified with a headless Playwright pass against the real committed `positions.json`/`offers.json`/
`fills.json`: two flip cards (Basilisk jaw → HOLD green, Serpentine helm → CUT red), the Soul-rune
incidental collapsed, offers rendered with a BID-BEHIND bid, today's fills fed, badge = 1, and the note
round-tripping through localStorage — no console errors. APP_VERSION → 0.49.0.

### Local log-watcher — desk-side freshness without an unattended writer (0.48.0, LW1/LW2)
**Origin (Ben, 2026-07-05):** "Can we have some process watch the log file and automatically sync?"
The obvious build — a daemon that auto-commits/pushes on every change — would reintroduce exactly the
**unattended writer to `main`** that §12 (schedule elimination, G1) deleted to unblock the PR + `checks`
protection. So we took **option 1**: regenerate locally on every log change, **never** commit or push.
The daemon does **zero git**; publishing to Pages (and the phone) stays attended and on-demand, so the
§12 invariant is preserved intact — the phrasing was tightened everywhere to "no unattended writer *to
`main`*", which a local-file-only daemon does not breach.

**LW1 (pipeline-only, no APP_VERSION bump):**
- The reconstruction core is extracted from `sync-fills.mjs`'s `main()` into an exported, git-free
  `regenerate({ write, logDir, repoDir })` — reads exchange-logger + `coffer-manual.log` +
  `mobile-fills.log`, merges with `fills.json`, reconstructs, writes `fills.json`/`positions.json`/
  `offers.json` (each only on a real content change). `main()` sits behind the standard
  `import.meta.url === pathToFileURL(argv[1])` invocation guard, so importing `regenerate()` triggers
  no sync and **no git**. New `sync-fills.mjs --local` runs it with zero git; the attended no-flag path
  is byte-identical to before plus `offers.json` in its commit set. `--local` deliberately does **not**
  fold un-pulled phone writes — that needs the attended sync's fetch/ff (acceptable: local mode serves
  the person at the PC).
- New **tracked root `offers.json`** — a dumb flat snapshot of the live GE offer slots (`{slot, side,
  itemId, item, price, qty, filled, lastUpdateTs}`), sourced from `pipeline/lib/offers.mjs`
  (`readOfferRows` → `offersSnapshot`, names resolved offline/best-effort from the mapping cache).
  EMPTY/terminal/cancelled slots excluded. It closes the gap `positions.json` (booked fills only) can't
  see: committed capital sitting in open offers.
- **`pipeline/watch-log.mjs` + `watch-log.cmd`** — the daemon: `fs.watch` on the exchange-logger
  **directory** (catches rotation; `coffer-manual.log` is a sibling there, so manual edits fire the
  same watcher — no second watch), ~10s debounce to absorb Windows' rename/duplicate bursts, then
  `regenerate()` **in-process** (same core as `--local` — no second pipeline copy to drift). Manual
  start, dies with the terminal, **no Task Scheduler** — that's the point.
- Tests (auto-discovered): `sync-fills.test.mjs` guards that `regenerate()` does zero git; `offersSnapshot`
  cases added to `pipeline/lib/offers.test.mjs`. 11 suites green.

**LW2 (deployed-app change, APP_VERSION 0.47.0 → 0.48.0):** on localhost (`IS_LOCALHOST` in
`js/state.js`) the app polls `positions.json` + `offers.json` every ~30s, compares `generatedAt`, and
on a change re-runs the **existing M1 `syncFills()` merge** (no second merge path) and stashes offers on
`STATE.offers`/`STATE.offersTs` (data home for the future Watch tab). It renders a compact "book synced
hh:mm · N open offers" stamp (local time, stale-colored past ~10 min) **instead of** the M1 banner +
Refresh button — never double-banner. On `bensumm.github.io` `IS_LOCALHOST` is false and behavior is
byte-identical to 0.47.0. With the daemon running, a fill/cancel/reprice reflects in the desk app within
~40s (debounce + poll), no keystrokes, zero new git commits. Full design: `FILLS-PIPELINE.md` §14.

### Finder full-catalog search + Signals badge count (0.46.0, PLAN chunk FX1)
Two verified UI bugs. (1) **"Soul rune" was unsearchable** — `buildItems()` excludes anything
with `l.high < MIN_PRICE` (1000gp) from `STATE.ITEMS` to keep browse-mode noise out, but Finder
search only filtered `STATE.ITEMS`, so sub-1000gp items could never be found even though search
deliberately bypasses the browse gates. Fixed at the search layer (NOT by dropping `MIN_PRICE`):
when a query is active, `currentFinderRows` unions in catalog matches via the existing off-screen
`rawItem` path for ids not in `STATE.ITEMS` (needs a live price to quote). Those rows carry
`offscreen:true` and lack `rate`/`score`/`fill`/`turn`; the renderer prints `—` for the grade and
rating-bar cells (fmt/fmtP/fmtTurn already null-safe) with a "below the browse price floor" title.
The quote button and star both work on them (they key off id; `resolveId`/`toggleWatch` already
handle catalog items). Browse view (no query) is byte-identical — verified in chromium. (2) The
**Signals badge read 0 with rows present**: `#sigBadge` showed only `firing` (rows whose BUY
signal fires now), which misreads as "tab is empty". It now shows `firing/total` (e.g. `0/6`),
plain `0` when there are no signal rows at all.

### Push-notification trigger engine (PLAN chunk N1 — pipeline + docs only, no APP_VERSION bump)
Design-first: the delivery mechanism decision ships as a committed doc section
(`pipeline/MONITORING.md` "Push notifications on market events") and the trigger ENGINE ships
as `pipeline/alerts.mjs` — **delivery-agnostic**, it only DETECTS and EMITS. Three trigger
classes: (1) POSITION — a held item's `momVerdict()` escalates to CUT/CUT-CANDIDATE or Momentum
`↓↓`, verdict from the shared gate tree (never re-derived); (2) FILL — a resting offer
completed, from the exchange log via `offers.mjs` (same source as `monitor.mjs`); (3) PRICE — a
live mid crosses a named alert in the tracked repo-root `alerts.json`. **Transition-only**:
fires on a state CHANGE vs the last run (a small gitignored `pipeline/.alerts-state.json`),
never on a level — first run seeds, an unchanged second run emits nothing, a persistent breach
doesn't re-buzz. Named constants `ALERT_COOLDOWN_MIN=60` (anti-flap, position/price only),
`FILL_WINDOW_MIN=60`, `FILL_DEDUPE_TTL_MIN=720`. **Quiet hours** (S2's `isOvernightNow()`,
22:00–06:00 local) suppress position/price alerts and preserve the transition so it re-fires
after 06:00 — **fills are exempt** (a completed trade always buzzes). Structured JSON + human
line on stdout, diagnostics on stderr (empty stdout = nothing fired). Delivery is **decided
after a live trial of option (a)** — a scheduled Claude Code session using the harness
`PushNotification` tool (zero new infra); (b) ntfy.sh from Task Scheduler and (c) Actions+email
are the fallbacks. No app changes; no new scheduled task/Action/topic created in this chunk.

### Mobile parity — GitHub-as-backend writes (0.39.0, PLAN chunk M1)
A phone trade now lands in the same pipeline as a PC trade, and fix-at-the-source stays intact
— the phone writes a *source log line*, never `fills.json`/`positions.json`. Four pieces:

**Pipeline multi-writer path (`sync-fills.mjs`).** Finishes B1: `syncMainToRemote()` is now
rebase-or-abort. Two writers touch `origin/main` — this PC sync (fills/positions/screen/
suggestions) and the phone (`mobile-fills.log`, via the GitHub contents API) — with **disjoint**
file sets, so a phone push only ever moves `origin/main` *ahead*. The guard fast-forwards local
main onto the moved remote BEFORE reading logs (so the phone's line is read this run) and lands a
**fresh commit** on top (never amend/force over the phone's commit; the scheduler-era `--auto`
amend path was later excised in chunk X2, §12). A genuine **divergence** now **aborts loudly (exit 1)** instead of
warn-and-continue — under the single-writer contract it's a structural bug to reconcile by hand,
not to force through. `main()` reads repo-root `mobile-fills.log` as an extra source (it is NOT in
`LOG_DIR`); slot 9 keeps mobile provenance distinct from desktop/CLI slot-8 manuals; the PC only
READS it (stays out of the PC's commit set). Validated with a bare-repo fixture (ff-then-fresh-
commit reads the mobile line into positions.json with the phone commit preserved; divergence aborts).

**New tracked `mobile-fills.log`** (repo root, comment-header only) — same line vocabulary as
`coffer-manual.log` (BOUGHT/SOLD/WITHDRAWN/BANKED + `{"state":"REMOVE","target":…}` tombstones).

**App write path + quick-add (`js/github.js` new, `js/ui.js`, `js/fillslog.js`).** Settings gains a
**GitHub sync** panel storing a fine-grained PAT in localStorage — never rendered back, never
exported (`backup.js` doesn't touch it), never logged (`logEvent 'action'` says "PAT updated"
only). owner/repo derive from the Pages origin (no account name hardcoded; localStorage overrides
for custom hosts/testing). The existing Ledger quick-add now routes its write: desktop File System
Access (slot 8) when the log is linked, else the mobile GitHub path (slot 9) when a token is saved
— GET sha → PUT append; on 409/422 re-GET and retry. Backdated entries still carry the true trade
time (the phantom-5-bludgeons rule); WITHDRAWN is a form mode and REMOVE is exposed via pending-row
delete (mobile edit/delete = append tombstone(+new line), routed by an `origin:'gh'` tag). A dedupe
guard warns on an identical item+side+price+qty just staged. Narrow-screen CSS enlarges tap targets
(16px inputs to avoid iOS zoom).

**Freshness UX (`js/ui.js`).** Since G1 there's no scheduled PC writer, so the phone's PRIMARY
freshness mechanism is here: a `generatedAt` staleness banner on the Ledger (with age + a
**Refresh-positions** button — a same-origin re-fetch; it can't regenerate positions.json, which
needs the PC's RuneLite log) and a staleness chip on the Coffer. Mobile-entered lines still render
immediately as `pending` rows, absorbed on the next `positions.json`. Folds in the S3 **watchlist
write-back**: add/remove now persists to repo `watchlist.json` through the same contents-API path
when a token is set (best-effort; the in-memory union still applies without one).

Validation: `node --check` all touched modules; a Playwright (Edge channel) smoke over http drove
the PAT-save UI, the real quick-add form submit → intercepted GitHub GET→PUT (slot-9 BOUGHT line,
correct branch/sha/base64 body) → optimistic pending row, the watchlist-write shape, and the
Refresh-positions re-fetch + banner. The GitHub write path can't be fully exercised without a real
PAT, so the network call was intercepted with a fake token and the request shape asserted.

### Action logging pass (0.38.0, PLAN chunk L1)
Instrument, don't rebuild: the `logEvent(level, scope, msg)` ring + persisted `logring` + Logs
view already existed (`js/state.js`), but every caller was a *system* fetch path (market/guide/
storage/fills). L1 adds a new `'action'` scope and logs the user's own actions, one line each,
each including the object of the action and no PII (item names/ids/prices only). Instrumented at
the **event handler**, never inside shared functions (`switchTab`/`loadAll` also run on
init/programmatic paths we don't log), so a passive re-render never emits a log: tab-bar clicks,
manual price refresh + Finder retry, scan refresh, watchlist add/remove, quote-expander opens,
trade log/hide/delete + pending-row and manual-log edit/delete, Trends open (item + source:
`link` for a deep-link, `manual` for a typed lookup — logged once at the single `runTrends`
funnel), position review (with a verdict tally — `renderPositionCard` now returns `{html,
verdict}` so the one caller can count them), backup export/import, and the bankroll/slots/strategy
settings. `LOG_MAX` 50→200 to hold the extra volume. The Logs view gains a minimal **All /
Actions / System** scope filter (`STATE.logFilter`, `logRowsHtml(withDate, filter)`,
`setLogFilter`); the status-banner dropdown always shows All. Settings note: no secret is ever
logged (the PAT M1 will add would log "PAT updated" only — value never).

### Screening economics + posture + watchlist-always-scanned (0.37.0, PLAN chunks S1/S2/S3)
S1: the liquidity gate gains a **gp-flow alternative path** — an item passes on `limitVol ≥
--floor` (50/d, unchanged) OR `limitVol × mid ≥ --gp-floor` (250m default), so an Avernic-class
big ticket (single-digit units/day, hundreds of millions of real two-sided gp flow) finally
surfaces, marked `thin: true` with a grade cap at A- and a "size in units, expect slow fills"
tooltip. Thin qualifiers are held OUT of the main ranking in a bounded `--thin-reserve` (6/niche,
ranked by real gp-flow) because their thinly-traded wide bands inflate `expGpDay`. ROI gate gets
an absolute-gp alternative for thin items (`--min-net-gp`, 100k/u); the band-activity gate
relaxes to 1 traded window for them. The **500k gp/day attention floor** moved from a `/scan`
post-filter to the structural `--min-gpd` flag, applied pre-rating (thin + held/asked exempt) —
it visibly tightens every niche (churn ~2 rated, spread ~4). S1.3 (dropping the spread niche)
deferred pending a few days of `--mode all` publishes. S2: `--posture overnight|active|auto`
(auto = local clock, 22:00–06:00 named constants); overnight = flat/rising confident-band only,
patient band-edge pricing, net-edge-weighted ranking, plus an `overnightStaleRisk` exclusion
built on the shipped `diurnalRead` basis (yesterday's overnight window printing below the
current bid); 4 posture fixtures in `quotecore.test.mjs`; published `screen.json` records the
posture in `params` and the app Scan banner shows it. S3: tracked repo-root **`watchlist.json`**;
the app unions it into `STATE.watchlist` (in-memory; write-back is M1); every screen appends a
gate-exempt **Watchlist** section with exclusion reasons as notes — falling watchlist items ARE
shown with the falling warning (extends the held/asked exception). Version note: the S-lane
authored this as 0.36.0 in parallel with Q1; renumbered to 0.37.0 at merge.

### Gate-0 feed-inversion reliability fix (0.36.0, PLAN chunk Q1)
A feed-inverted row — a crossed live feed, where the instasell (`latest.low`) prints *above*
the instabuy (`latest.high`) — used to reach `momVerdict()` with `reliable:true`/`ordered:false`
(the band was dense/fresh/two-sided, so nothing in the reliability chain caught it) and print a
decisive verdict off a non-price. Live case (2026-07-04): a row footnoted "⚠ feed inversion —
quote basis unreliable" still printed **CUT-CANDIDATE**. Fix folds inversion into the SINGLE
reliability source: `computeQuote` now sets `reliableReason='feed-inversion'` (→ `reliable:false`)
when `quickBuy>quickSell`, so every consumer that checks `row.reliable` (momVerdict's Gate 0,
`watch.mjs`'s `mom==='breakdown' && reliable`, `quote.mjs`'s classify) treats it as unreliable —
not just one path. `momVerdict()`'s Gate 0 also re-checks `row.ordered===false` at the decision
point as belt-and-suspenders. Result: an inverted feed prints **NO-READ** (Gate 0), never a
decisive verdict. New acceptance fixture in `pipeline/quotecore.test.mjs`; the 8 pre-existing
verdicts (incl. the bludgeon-cut regression guard) stay byte-identical. The `/positions` skill's
interim NO-READ-equivalent override is removed (the script now emits NO-READ itself), and the
CLAUDE.md Q1 followup + MONITORING.md Gate 0 reason list are reconciled.

### Self-improving skills (2026-07-04, PLAN-5 K1, no `APP_VERSION` bump)
Each workflow skill (`/positions` `/scan` `/overnight` `/morning`) gained a closing
**"Encode learnings"** section: capture what a run taught, but only AFTER the actionable
output is delivered and Ben's offers are placed/adjusted (his explicit rule — never
interleave doc edits with live market work). At that point ask one short question
("anything from this run worth encoding?"), route each fact to ONE canonical home
(move-never-copy: judgment-layer lessons → the owning SKILL.md + `version:` bump;
table/app contracts → CLAUDE.md; user preferences → Claude memory; monitoring doctrine →
`MONITORING.md`), and spawn a background subagent to make the edits + commit so the main
conversation keeps flowing. Honesty guard (process rule 4): process learnings encode
freely; a *market* claim (a new threshold, a pattern) still needs the usual evidence
standard — one session is one sample.

### `/overnight` v1.1 — fill-realism check (2026-07-04)
The first real overnight run filled 0/50,000 units — band-floor bids are extreme prints
nobody crosses down to during quiet hours, and the accumulation formula is an upper bound
that assumes fills at your price. The skill now requires a fill-realism read (price between
band floor and instasell for must-fill bids; count recent 5m windows at/below the bid) and
"up to" framing. (v1.2 made this measured, not guessed, via `nightlows.mjs`.)

### Project skills + CLAUDE.md slimming (2026-07-04, PLAN-5, no `APP_VERSION` bump)
Four committed skills — `/positions` (gate-tree verdict interpretation,
incidental-inventory filter, feed-inversion reliability override, action plan + interactive
tail), `/scan` (judgment pass over `screen.mjs` incl. the 500k gp/d floor), `/overnight`
(two-phase composer: `/positions` → pause for capital → `/scan` + 8h accumulation sizing
`min(limit×2, 8/24×0.10×volDay)`), `/morning` (overnight reconstruction, re-verdict stale
bids) — at `.claude/skills/*/SKILL.md`. `quote.mjs` regime lines now print the buy limit
(chunk 3a). Per-workflow doctrine *moved* out of CLAUDE.md into the skills.
**Skill-versioning convention:** skills-only changes bump the SKILL.md `version:`
frontmatter and get a one-line pointer in CLAUDE.md — they NEVER bump `APP_VERSION` (that
marks the deployed app, which skills never touch).

### Underwater-at-tick triage — the five-way read + gated decision tree (0.33.0, PLAN-3)
`momVerdict()` in `js/quotecore.js` is now the whole underwater gate tree, not just the Mom
cut-trigger. `computeQuote` exposes `reliable`/`reliableReason`/`quoteAgeMin` (Gate 0 — a
stale/one-sided/sparse quote is unreliable; the old `instabuy==null → CUT` bug is fixed to
**NO-READ**). New pure, fixture-tested helpers: `diurnalRead` (Gate 1 — quiet-hour trough
that dipped+recovered ~24h ago → **DIURNAL-WATCH**, spent statelessly once the window turns
liquid), `moveShape` (Gate 2 — small-lot volume-spike **shock** that stabilized →
**SHOCK-WATCH**, vs a **bleed** → cut), `underwaterHours` (D-escalation — underwater
*through a liquid window* → **CUT-CANDIDATE**, ending the flat-regime WATCH-forever case).
Every gate defers only on positive evidence, so the bludgeon-style real breakdown cuts
byte-identically (regression-guarded). Wired into all three consumers (`watch.mjs`,
`quote.mjs --positions`, `reviewPositions`) + the `classify()` breakdown route
reliability-gated. Acceptance fixtures: `pipeline/quotecore.test.mjs`
(`node pipeline/quotecore.test.mjs`). Docs: `MONITORING.md` step 4 is the tree; the
24h-cycle guard is unchanged but reframed as **input** (Gate 0/1: is this a price?) vs
**decision** (the guard: is there a proven daily rhythm?).

### Last-2h momentum tell — `Mom` column + cut-trigger (0.30.0)
The chunk-2 standard quote table (0.28.0) CLAMPS the optimistic prices against the live
quote (`optBuy=min(quickBuy, bandLo)`, `optSell=max(quickSell, bandHi)`) — correct for
*pricing*, but that clamp alone was **incomplete**: it ANNIHILATED the momentum signal (a
live-outside-its-own-2h-band break can never appear once clamped). Fix: `computeQuote` now
derives `mom ∈ {clean,breakdown,breakup}` from the **pre-clamp** raw band comparison
(`quickBuy<rawBandLo` ↓ / `quickSell>rawBandHi` ↑) and exposes it; the price clamp is
unchanged. `Mom` (clean / ↓ / ↑) renders in the dig-in views only (Trends card, Finder
**expander**, position review, `quote.mjs`/`screen.mjs`) — NOT the Finder bulk list
(deliberate; `market.js` untouched). Held-position cut-trigger: shared `momVerdict()` in
`js/quotecore.js` (used by both `reviewPositions` and `quote.mjs --positions`) —
↓+underwater → CUT; ↓+in-profit+flat/falling → LIST-TO-CLEAR; ↓+in-profit+rising →
size-conditional on `BIG_TICKET_GP` (10m total lot value: ≥ → clear, < → HOLD-watch); ↑ →
HOLD/list at 2h top. The base-mixing bug is guarded separately by `quoteOrdered()`, not the
clamp. **(0.33.0: this ↓/↑ matrix is now the Gate-2 leaf of the PLAN-3 underwater gate tree
— `momVerdict` additionally returns NO-READ / DIURNAL-WATCH / SHOCK-WATCH / CUT-CANDIDATE
ahead of it; see the 0.33.0 entry above.)**

### Live position monitor + deterioration-watch routine (2026-07-02)
`pipeline/monitor.mjs` (read-only — live offers/fills from the exchange log + held
positions with break-even from `positions.json`, *not* a log re-sum) drives a polling
routine documented in `pipeline/MONITORING.md`: a verdict per held position, break-even =
`ceil(buy/0.98)`, with an **evidence-gated 24h-cycle guard** (daily cycles are usually
noise → default to cutting a genuinely falling position; only a *proven* backtested
hour-of-day pattern defers a cut). The underwater verdict became the **PLAN-3 gate tree**
(0.33.0 — `MONITORING.md` step 4; the 24h-cycle guard is unchanged, now framed as
input-vs-decision). Session/agent-run for now; the durable app-native home is the
Refresh-positions + Ledger break-even/regime followups.

### Falling items → price to clear (0.20.0)
Ben's rule — for a falling item the suggested prices must reflect the fall: buy low
aggressively, price to sell quickly. This **superseded** the 0.19.0 "HOLD — cut if slow /
list high above market" nuance, which misfired: in a decline the recent highs are *always*
above the current price, so the old `patientUpside` guard was ~always true and told you to
list above a dropping market (the Dragon nails case, found live). Now `renderPositionCard`
collapses the falling branches → always list at the instabuy (in profit → SELL to clear;
underwater → CUT), never above it. `patientTargets` is trend-aware (see the Trends tab
header comment in `js/trends.js`) and the plan card's pricing copy branches on `PT.falling`.

### Position review workflow (0.19.0)
"Review pricing" on the Ledger → `reviewPositions()` in `js/trends.js` renders a HOLD /
ADJUST / CUT verdict + "list at X" price per open lot.

### Ledger auto-populate from fills (0.18.0)
`syncFills()` in `js/ui.js` fetches `positions.json` and merges pipeline-reconstructed real
trades into the Ledger/Coffer (`src:'fills'`, idempotent rebuild, tombstoned via
`STATE.fillsHidden`).

### Finder rating rework (0.17.0)
`computeScores()` in `js/market.js` blends four 0..1 sub-scores (ROI, liquidity, stability,
turnaround) into a `quality` dampener on profit/hr; per-factor tooltip on the Risk grade +
Rating bar.
