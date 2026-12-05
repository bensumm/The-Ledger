# PLAN-SIZE-FRONTIER — size from what the market trades at your price

Status: SZF1 shipped 7c1c6ee; SZF2 shipped 33d89db..989a190; SZF3 shipped f941803; SZF3b shipped a234c15/154aa93; SZF4 shipped dedbef4/80ee381; SZF5 FAIL (frozen 71b9b07, run 2026-12-05: CALIB 54% pass, Harrell's C 0.62 vs
the knee's 0.70 fail, SHARE pass): SZF4's `fills` cell deleted, the no-cushion veto reopens. SZF6 re-scoped 2026-12-05: SZF6a is the existing campaigns.mjs; SZF6b frozen f80aad0, run 2026-12-05: no candidate passed; Ben kept the current scan rank over the net × size default (post-hoc, net at the bid ranks never-filling deep bids high); the re-test moves to PLAN-ENTRY-PLACEMENT's price card (SZF6b2).

## Context / diagnosis

Ben, 2026-12-04: position size is decided by what the market trades at each price and how fast, not by the buy limit
or the capital pool. Today:

- The scan's size line is limit/capital-bound (`sizeDigestRow`, `pipeline/lib/render/digest-extras.mjs:32`) and prints
  a `~N clear` knee, `volDay × CLEARABILITY_FRAC` (0.5% of daily volume, `digest-extras.mjs:39`), labelled unvalidated
  in its own header. It never looks at volume AT the bid or ask being quoted.
- The verify-pick trail column sizes its bid with its own volume rule (`trailSized`, 24h of 5m, 3× the units net of the
  heaviest hour, shipped 49133ec/7cfd430). `validate-item.mjs` carries a second, different rule (`frontier`: per rolling
  24h block the level where volume first covers the size, the k-th best of 8 blocks). Two homes for one concern.
- Anchor incidents: Purple sweets (two 5k lots at 4,001 beat one 10k at 4,026: the frontier said so before the fill);
  Anglerfish (6,182 of 10k filled at the trail level, a level 13× covered: volume is not fill).

## Rulings

- Ben 2026-12-04: size comes from the market frontier; the limit and capital still CAP it (a buy never exceeds the 4h
  limit), the frontier informs it.
- Ben 2026-12-04: the shared coverage test is **days covered, k = 6** (`frontier`, k-th best of 8 rolling 24h blocks; today must cover too, Ben 2026-12-05).
  The trail column switches onto it, replacing the heaviest-hour rule.
- Ben 2026-12-04: this work gets its own plan file.
- **Proposed default, flagged for veto: no unit multiplier on top of k = 6.** `frontier` needs 1× the size per block on 6
  of 8 blocks; the trail rule it replaces needed 3×. 6-of-8 days is itself conservative, and SZF5 measures whether a
  queue cushion is needed. Veto → add a multiplier `m` to `frontier` (3 was the trail rule's).

## Existing scaffolding (not greenfield)

- `pipeline/lib/market/levelvol.mjs` (SZF1/SZF2): `rollingBlocks`, `unitsAt`, `kOfN`, `sizeLevel`, `frontier`, `timeToFill`,
  `mergeM5`, `ownFillDeltas`, `subtractOwn` (`BLOCKS = 8`, `FILL_K = 6`, `TTF_CAP_H = 24`). `validate-item.mjs` keeps
  `rungLevels`.
- `verify-pick.mjs`: `trailFrontier` (SZF3), `atBand`, `trailLow24` (EPL2e's frozen arm: never changes).
- 5m archive grain from 2026-06-27 (`pipeline/lib/market/archive.mjs`); live `fetchTs(id, '5m')` spans about 30h only,
  so 8 blocks need the archive.
- Prototypes: `../coffer-reports/2026-12-04-size-frontier/` (SPEC.md, sizegrid, ttf, ttf-any, lvlvol).

## Target architecture

One home: `pipeline/lib/market/levelvol.mjs` owns volume-at-level (blocks, units at or beyond a level, size level,
frontier, time to fill) and own-fill exclusion. `validate-item.mjs` and `verify-pick.mjs` import it; none keeps a
private copy.

## Staged chunks

- **SZF1 — mechanical move.** The `validate-item.mjs` helpers above move to `levelvol.mjs`; `validate-item` imports
  them. No behaviour change. Files: `levelvol.mjs` (new), `validate-item.mjs`, its test, new `levelvol.test.mjs`.
  Verify: `validate-item` stdout byte-identical on a fixture series before/after; dead-export and import guards green.
- **SZF2 — the data the frontier needs.** `levelvol.mjs` gains an 8-day 5m series per item: archive 5m plus the live
  5m tail, deduped by timestamp (`mergeM5`), with own fills subtracted (`ownFillDeltas` + `subtractOwn`: resting buys and
  crossed sells off the low side, resting sells and crossed buys off the high side, logged-out fills spilled back by time).
  Files: `levelvol.mjs`, `verify-pick.mjs` (import back), tests. Verify: fixture with an archive/live overlap counts each
  bucket once; own-fill tests move unchanged and pass; a live read on one liquid item and one big ticket.
- **SZF3 — trail column onto the frontier.** Trail bid = max(trail24, `frontier(blocks, size, 6).bid`, today's size level),
  capped at the band bid. Ben 2026-12-05: today must cover too (older, cheaper days vouched alone for a rising item:
  Gourmet impling jar, typical low 4,700 → 5,880 over the week). Ben 2026-12-05: the today rule lives in levelvol's `frontier`, so
  validate-item's chosen bid and size table follow it too (ask side: today must clear at or above it). Follow-up,
  unscheduled: score each day's level relative to its own median low. Delete `trailSized`, `TRAIL_COVER_K` and the heaviest-hour rule. `thin` now says which test failed (fewer than 6 of 8 days,
  or not today); under 6 days of 5m history reads as short history, never thin. Files: `verify-pick.mjs`, its test, `provisional.json` (`bid-trail-premium`
  passTest). Verify: on one saved scan dump, list every row whose trail bid moves, with direction; mutation on k fails a
  test. Behaviour change: report the diff to Ben before landing.
- **SZF3b — time to fill as Ben places offers.** `timeToFill` replays from the placement's time of day on each prior block
  (Ben 2026-12-05), replacing the every-hour starts; an offer priced at or through the live print is an instant
  fill, outside the replay. Anchor: Vial, 25 completed offers 11-30..12-04, actual inside the same-hour 7-day range on
  19, faster on 17, the every-hour median far too slow on timed asks (7,899 × 3,030: 1.0h actual, 16.3h every-hour,
  14.7h same-hour). Files: `levelvol.mjs`, `validate-item.mjs`, tests. Verify: fixture with a diurnal series where the
  two modes differ; instant-fill fixture; validate-item diff reported to Ben.
- **SZF4 — the scan's size line.** Replace `~N clear` with the frontier read: the largest of the row's sized units, ½, ¼
  (the units the line shows, capital- or limit-bound; was {limit, ½, ¼}) whose frontier bid is at or under the quoted bid, with its median time to fill. Shown, never binding, as `clear` is
  today. Files: `digest-extras.mjs`, `emit.mjs` if the line renders there, tests, scan skill (`version:` bump),
  `provisional.json` entry `size-frontier`. Verify: golden digest line on a fixture; live scan read.
- **SZF5 — measure it.** Join real buy and sell offers (fills.json episodes) to the frontier's predicted time to fill
  (SZF3b's same-hour replay, instant fills scored apart) at the offer's price and size, as of placement; cancelled
  offers are censored at their cancel time, never dropped. Pre-registered before looking (Ben 2026-12-05 replaced the ±50%-on-60% placeholder,
  which a correct median scores about 0.27 on): PASS if a Kaplan–Meier, item-weighted 35–65% fill by the predicted median
  (cancels censored) and Harrell's C ≥ 0.55 beats the `~N clear` knee's; the share word is decided by covered vs uncovered at 2h.
  PASS promotes SZF4 and settles the cushion; FAIL deletes SZF4's line and reopens the veto above. Files: a `join-*`
  command (`@ask` tag), test.

- **SZF6 — rank on what a position earns (Ben 2026-12-05; replaces "speed in the ranking").** The scan ranks
  `net·P/(ttf + 1h)` with ttf a volume prior clamped at 3h, so it cannot order liquid items by speed; band ranks one unit
  and churn the whole buy limit. Ben: size by the position, not the limit. Two 2026-12-05 reviews: SZF5 and the
  post-hoc ask analyses scored PLACEMENTS, and most cancels are re-placed within minutes (a reprice, a resize, or a
  partial relisted), so their timing numbers measure when Ben touched an offer, not when a position filled; and own
  capture of at-or-beyond volume varies too widely for the frontier's covered size to be an absorbable size.
  Ruling (Ben 2026-12-05): the frontier is a ceiling on size, never the size term.
  - **SZF6a — position chains: already built.** `groupCampaigns` / `campaignBase` in
    `pipeline/lib/reconstruct/campaigns.mjs` (WC2) stitch a re-place within `REPRICE_GAP` (20 min) into one campaign
    whatever the fill (reprice, resize, partial relist); parallel ladders stay separate chains; FIFO closed lots give the
    round trips. Reused as is: `campaignBase`'s `targetQty` (the last offer's qty) feeds join-fill-model, whose model
    SCP2 pins by hash.
  - **SZF6b — the ranking test, frozen before looking.** Unit: buy chains with a closed round trip. Inputs at chain
    start, archive only, own fills subtracted, size fixed at the first placement's qty. Candidates: net × qty with no
    time term; net ÷ (qty / 24h volume); net × qty × a hazard fill model fitted before a cutoff date; the scan's own rank
    where `suggestions.jsonl` logged the item shortly before chain start. Outcome: realised after-tax gp per slot-hour,
    first placement to last sell. Item-weighted, era-split; bars, sample floors and verdict lines set at the freeze.
    Selection bias stays: only items Ben chose to trade. A `join-*` command (`@ask` tag), test.
  - **SZF6c — after a pass only.** The winner enters the rank, first as a side-by-side on one saved scan; the frontier
    caps its size.

## Encoding boundary

Encoded: coverage, frontier level, own-fill exclusion. Time to fill stays in levelvol for SZF5's frozen replay only (Ben 2026-12-05: the frontier answers price for size; speed is its own signal, SZF6b). Judgment, stays Ben's: concentration (putting more
capital into the best-understood item), printed as information beside the frontier, never a cap. No skill prose rule is
retired by SZF1–SZF3; SZF4 replaced the scan skill's reading of `~N clear`; SZF5's FAIL swapped it for `% of 24h vol`.

## Bookkeeping

Per chunk: README entry at file creation (`levelvol.mjs`, its test, SZF5's command), CHANGELOG, registry rebuild for a new
`@ask`, provisional entries (`size-frontier` at SZF4; `bid-trail-premium` updated at SZF3). Pipeline-only: no
APP_VERSION bump unless a chunk touches `js/`. EPL2e is untouched: `trailLow24` and the frozen scorer never change.

## Honesty

Placeholders: `BLOCKS = 8`, `FILL_K = 6`, `TTF_CAP_H = 24`, the no-cushion default, SZF5's 35–65% / C 0.55 / 30 bar. The
frontier assumes front of queue at your price, so real fills run slower; one seller and many are indistinguishable;
avgLow buckets count the whole bucket at its average. SZF5 measured it on Ben's real offers (status line);
`BLOCKS`, `FILL_K` and the cushion stay unmeasured.

## Verification

Each chunk's line above. Before landing any chunk: `node --check`, the full suite, all guards, and a separate
adversarial review (CLAUDE.md rule 10).
