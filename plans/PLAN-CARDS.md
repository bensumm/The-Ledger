# PLAN-CARDS — two cards (entry, exit), one plan record per position, playbooks as rung providers

Status: **v3 (2026-12-14), approved to start; CRD1 built 12-14 (plan-record.mjs, declared Swing exit via `declare-thesis.mjs plan`); CRD2 built 12-14 (exit card on rolling days, Swing exits from the plan record; the interim Swing notes deleted); CRD3 built 12-14 (entry card on watch and quote, without the Reverse playbook; the interim bid duties are its Swing rung notes); CRD4 built 12-14 (a sold keep's rebuy on the entry card, cycles and positions.json shorts; watch shows sold keeps; SM2 keeps only schedule); CRD5 next.** Absorbs `PLAN-LONG-HORIZON` (folded 2026-12-14: its Swing
research is summarised under "Swing evidence"; full text `git show edca67c:plans/PLAN-LONG-HORIZON.md`) and
the never-landed held-cards draft (its findings table is copied below). The interim Swing integration
(`59ccc71`, provisional `swing-lane`): CRD2 absorbed its lot notes and plan routing, CRD3 its bid duties. Chunk prefix `CRD`.

**Decision it changes:** for every position (a candidate, a resting bid, a held lot, a sold keep awaiting rebuy),
what price to put the offer at, which kind of trade it is, and who decides (a declared plan, or the last 24h).
**If the answer is "no effect":** each card's provisional entry expires and its card is deleted; the plan record
stays only if a card that reads it survives.

## Context

Ben, 2026-12-13: "I'd like to have a cohesive plan for the exit card and the pricing/entry card ... I like that exit
card could hold the declared plan ... small attended flips -> entry/exit cards, long horizon (need a new name) ->
also entry/exit cards? What's the best way to organize it in a way that makes logical sense." Approved the structure
below and the name **Swing** the same day.

Inputs: the held-cards draft (rolling 24h days, exit card, buy, rebuy and long-bid cards; Masori body bid and
Armadyl crossbow keep anchors) and the folded `PLAN-LONG-HORIZON` (the Swing playbook's research, forward log and
the interim surface integration).

Held-cards findings (12-13, still true; line numbers as of drafting):

| Finding | Evidence |
| --- | --- |
| The exit card's days are **calendar days**: "N/7d" = the last 7 local-midnight days; "(today ✓)" = hours since midnight | `held-exit.mjs` calls `windowStats(ts1h, { wStart: 0, wEnd: 0 })`; `dayKey` is the local date (`js/windowread.mjs`) |
| Calendar bucketing is the house default: scan, quote, verify, watch and the join scripts all call `windowStats(…, { wStart: 0, wEnd: 0 })` | `grep -n "windowStats(" pipeline js` |
| The **scan's buy card is already rolling** (8 blocks ending i×24h before now; bid over 4h blocks, ask over 24h blocks) | `levelvol.mjs` `rollingBlocks`, `cardSize`; `screen-flip-niches.mjs` `applyCard` |
| Only the scan has a buy card; quote shows the 2h band bid and a calendar "touched N/14d"; watch bids get a verdict, no ladder | `verify-pick.mjs`, `quote-items.mjs`, `watch-positions.mjs` |
| Any bid under the 2h band low reads **BID-BEHIND**, so a deliberate deep bid always looks wrong | `js/quotecore.js` `offerVerdict` |
| A declared bid (`bid-thesis.json`) stores `{ id, side, note, ts }`: no price, no abort, 14-day TTL | `pipeline/lib/thesis/bidthesis.mjs` |
| Reverse flips had no rebuy card, watch printed nothing for them, the `driftNote` slot was unfed (true at drafting; CRD4 built all three) | `quote-items.mjs`; `js/reverseflip.mjs` `reverseFlipCycleNotes` |
| Watch's exit card gets no `basePos`/`ret30` (quote's does), so the week line differs by surface | `watch-positions.mjs` vs `quote-items.mjs` |

## Rulings

- **2026-12-11, Ben:** one exit card per held lot (shipped `4198880`, provisional `held-exit-card`); "today" means
  the next 24 hours, not the calendar day.
- **2026-12-13, Ben:** one cohesive plan for the entry and exit cards; the exit card holds the declared plan; the
  ex-"long horizon" strategy is renamed **Swing**; present all exit options and follow the one Ben picks (no
  automatic switching between arms). **Value is not a playbook** (Ben: testing found it was not a consistent
  strategy): a deliberate deep bid is a *declared override*, below.
- **Proposed defaults, flagged for veto:**
  1. **Organise by playbook × side.** A *playbook* is the kind of trade; a *side* is entry or exit. Two cards
     (entry, exit), one layout. A playbook contributes rungs to both cards; it never gets a card of its own.
  2. **One plan record per position** joins the two cards: playbook key + concrete numbers (entry price, exit
     price, cut date, abort level), created at entry (declared, or inferred from the offer price), alive from bid
     to sale. Replaces the split across hold-thesis, bid-thesis and reverse-flip state (old records keep loading).
  3. **Who decides:** "PLAN decides" when a plan is in date and its abort is unbroken (the exit card's
     `planInForce` rule); otherwise "TODAY decides" = the Flip playbook's default.
  4. **Rolling 24h days on every card**, labelled "rolling days" (held-cards default 1, 2).
  5. **Grain per playbook:** Flip rungs on the 1h series (what the surfaces already hold); **Swing rungs on 5m**
     (the 24h-low → p75 rule reads +0.76% a trade on 5m and −0.60% on 1h: 1h averages hide the touches that
     fill); big-ticket depth lines on 5m (`levelvol.levelDepth`, HX7).
  6. **Every rung carries its proof status** (live record / in-sample + forward log / unmeasured / pending test),
     so an unproven rung never reads like a validated one.
  7. **No card proposes going deep, and no card turns a red ladder green on its own** (held-cards default 5;
     re-confirmed: deeper Swing entries earned less, `LHZ12`).

## Playbooks

| Playbook | Picks items by | Entry rung(s) | Exit rung(s) | Horizon / abort | Size rule | Proof status |
| --- | --- | --- | --- | --- | --- | --- |
| **Flip** (attended) | Scan digest (net × P(fill) ÷ TTF, gates, verify) | Price-card bid, band low, buy now | Band top, typical high, step-down rungs | Hours; existing CUT gates | Price card, buy limit, capital | Ben's live record |
| **Swing** | Blend rank over the frozen 71 (`strategy-lane.mjs`) | 24h low (rolling, 5m) | B (default): 24h p85 · A: 24h p75 (raised to BE) | B: cut day 14 · A: cut day 7; update stand-aside | ≤ 6% of 14d thin-side volume, ≤ 150m | In-sample both eras, realistic fills; forward log from 12-13 (three arms) |
| **Reverse** (sell a keep, rebuy) | Ben (declared cycle) | Rebuy below BE-rebuy (declared `rebuyBidPrice` or rungs) | — (already sold) | Rebuy window | Lot sold | Pending `EPL2c` (powered from 2027-02-03) |

**Declared override (not a playbook).** Ben may declare a price, exit and date on any position (the Masori body bid
is the anchor). The plan record holds it, "PLAN decides" while it is in date and unaborted, and BID-BEHIND drops to a
line note for a declared bid. The cards offer **no rungs** for it and print its evidence line: "measured worse:
deep bids completed 31% vs 58% in the band; wider anchors (7d low, 21d hold) failed the null; deeper entries than
the 24h low earned less; the band rest-day pair lost to Swing 17 of 18; single-item stacks past ~150m unrepeatable"
(Swing evidence below; EPL2).

## Swing evidence (from the folded PLAN-LONG-HORIZON)

All in-sample on the 5m archive (complete from 2026-06-27); boom = 06-27 → 10-19, bust = 10-20 → now; the universe
(71 items, a volatility rule plus price × volume cells positive in both eras), the update calendar and every variant
below were chosen on this data. Portfolio results are paired over six seeded random 50-item subsets.
- **Rule:** bid the rolling 24h low, list the 24h p75 raised to BE, cut at market on day 7; no entries 8 days before
  to 7 after a game update. With the stand-aside, all six battery lines passed in both eras (one unit: boom +0.56%,
  bust +1.14% a trade). The calendar beat 2,000 of 2,000 random windows, but on three events only.
- **Grain:** the rule reads +0.76% a trade on 5m and −0.60% on 1h: Swing rungs must be computed on 5m.
- **Ranking and size:** blend rank (trailing 14d result + scan-style margin × revisit share) beats margin 6/6 under
  realistic fills (strict touches, forced sells capped by bucket volume). Lots ≤ 6% of 14d thin-side volume within
  150m; best size ~1.2b in 8 slots; forced-exit loss grows with lot size; a flat 75m cap loses under blend.
- **Checks:** at 1–3 checks a day the edge keeps 60–85% of hourly repricing; the loss is idle slots between a fill and
  its listing. Holding time is day-scale (lots: median 20h).
- **Exit:** stop-losses at −2/−3/−5% lose heavily (0/6 each); a 14-day hold cuts forced exits 8 → 2.5 a run; ask p50/
  p60 worse, p85 better, p90 too greedy. Hold 14d + ask p85 (exit B): 110m vs 58m (4 slots, 600m, 2 checks/day, 169d;
  6/6 in both eras), chosen after seeing the data, so forward-logged as its own arm.
- **Head-to-head (12-14):** the scan's band rest-day pair (p25 of 14 daily lows → p80 of highs) under the same exit
  and checks: +1m at Swing's sizing (600m) vs Swing +110m (6/6); sized to the buy limit at 1.2b, −18m (blend rank) or
  +45m (margin rank) vs Swing +119m (6/6, 5/6). Half the trades and 2–4× the forced cuts: "net if both legs fill" is
  not a yield.
- **Measured nulls:** the "Swing variants" line in `docs/BACKLOG.md` (do not rebuild).
- **Forward log** (`log-strategy-picks.mjs`, daily chore): three arms from 12-13 (trailing rank one unit; blend +
  6% cap; the same with exit B); `--score` reads them. Update calendar entries are added by hand (sources: official
  news RSS and the wiki `Update:` pages; lead time 13–32 days, one update had none).

So a Swing lot's exit card never shows step-down or early-cut rungs as the plan.

## Target architecture

- **Card module:** `pipeline/lib/market/held-exit.mjs` grows into the card module (rename only if the reviewer
  insists; a provisional entry cites the name). Shared `rollingDays(ts1h, nowMs, n = 7)` on
  `levelvol.rollingBlocks`; two pure card functions, `entryCard` and `exitCard`, and one formatter.
- **Rung providers, one per playbook:** Flip (existing `cardSize` / band / window reads), Swing
  (`pipeline/lib/market/strategy-lane.mjs`, already built for the interim integration), Reverse (reads the plan
  record). A declared override supplies the plan, never rungs. A provider returns rungs `{ label, price, reach N/7, net, proof, grain }`; the card orders, merges
  (rungs within 0.1%) and flags (⚠ wrong side of BE).
- **Plan record:** `pipeline/lib/thesis/plan-record.mjs` (new, or `holdthesis.mjs` extended): `{ id, playbook,
  entry, exit, cutTs, abort, declaredTs, source: declared|inferred }`. Inference (as the interim
  integration does it in memory): a Swing lot follows exit B unless its resting sell sits at A's level and the two
  lists are > 0.5% apart (usually they are not, so a declaration is the real switch); Reverse and overrides only by
  declaration. CRD1 persists it.
- **Entry card shows the paired exit** (the round trip before buying); **exit card shows the plan it came from**
  (cost, BE, cut date, playbook).
- **Commands only gather inputs and print:** `quote-items.mjs`, `watch-positions.mjs` (both cards);
  `screen-flip-niches.mjs` (the entry card's market-wide list view: a Flip section = the digest, a Swing section =
  the interim Swing block); `verify-pick.mjs` (label fix only).
- **Verdicts:** untouched except the `CRD3` demotion (BID-BEHIND becomes a line note under a declared
  override) and plan-line routing for a Swing lot (the plan decides, not the step-down machinery).
- **API budget:** zero new requests on watch and quote, except one quote row per open reverse flip held only as a
  short (held-cards `CRD3`).

## Staged chunks

| Chunk | What | Was (held-cards draft) | Verification |
| --- | --- | --- | --- |
| **CRD1** | **Plan record.** One record per position with a playbook key; loaders for hold-thesis, bid-thesis and reverse-flip state map into it unchanged; Swing inference from the resting sell; `logDeclaration` writes a `plan` line to `.thesis-history.jsonl` | new | Old files load byte-identical; a Swing lot infers B by default and A only from a declaration or an ask at A's level with the lists apart; a mutation that drops the playbook key fails a test |
| **CRD2** | **Exit card on rolling days, any playbook.** `exitCard` reads `rollingDays`; Flip rungs as today; Swing A/B rungs (5m) with cut dates; a declared override's exit as the plan (no rungs); head "PLAN decides" from the plan record. Absorbs the interim Swing A/B lines and the strategy-lot plan routing | CRD1 | 09:00 fixture (calendar "today ✗", rolling "last 24h ✓"); watch and quote print the same card for the same lot; a Swing lot shows both exits and follows the plan record; the interim lines are deleted, not left beside the card |
| **CRD3** | **Entry card, any playbook.** `entryCard` on quote and watch bids and candidates: Flip rungs (card bid = the scan's `cardSize`, band low, typical low, buy now), Swing rung (24h low, 5m); a declared override shows its price as the plan with the depth line on a big ticket, the EPL4 zone rate and the evidence line, no rungs; paired exit per rung. Absorbs the interim bid check duties (re-set to the 24h low, past 24h life, stand-aside cancel) as Swing rung notes | CRD2 + CRD4 | Quote's Flip card bid equals the scan's `cardSize` bid (saved scan diffed); Masori body declared at 53.50m prints PLAN decides with no BID-BEHIND headline, undeclared prints BID-BEHIND as today; watch bid verdicts byte-identical |
| **CRD4** | **Reverse as an entry-card plan.** A sold keep awaiting rebuy is a Reverse plan; the entry card prices the rebuy (gp kept per unit = BE-rebuy − rung, ⚠ over BE-rebuy); fills `reverseFlipCycleNotes`' `driftNote` slot; watch shows sold keeps (backlog SM2) | CRD3 | The Armadyl crossbow cycle prints a card on watch and quote with a live price; deleted with the reverse lane if `EPL2c` says so |
| **CRD5** | **Scan as the entry card's list view.** The digest (Flip) and the Swing section share the card's row layout and proof labels; no ranking or gate changes | new | Digest numbers byte-identical before/after; the Swing section matches `log-strategy-picks.mjs --dry` |
| **CRD6** | **Verify label fix** (backlog bug 24): a trail pair gets its own verdict or "band pair verified; trail not checked" | CRD5 | The 12-04 Masori body / Magus ring rows no longer read as a verified trail pair |

**Order:** CRD1 → CRD2 → CRD3 → CRD4 → CRD5; CRD6 any time.

## Encoding boundary

- **Scripts print:** both cards, their basis ("rolling days"), every rung's reach, net, grain and proof status, the
  paired exit, the plan and who decides, ⚠ flags, Ben's zone completion rate.
- **Judgment stays:** which playbook to run a position under (declaring, or listing at a plan's price), whether a
  week-level read justifies waiting, how many slots go to Swing (Ben decides in the moment), game-update knowledge.
- **Skills:** `/positions` and `/morning` name the two cards and the plan; `/scan` relays the Swing section as its
  own playbook (never mixed with Flip picks or price-card pairs). One pointer line each, replacing the interim
  Swing lines (reconciliation, not append). `pipeline/MONITORING.md` field 5 likewise. New asks via `@ask`: "price my
  rebuy", "is my long bid priced right?", "what's the plan on X?".

## Bookkeeping

- Provisional: `held-exit-card` amended in CRD2 (basis + playbooks); `entry-card` (CRD3), `rebuy-card` (CRD4),
  decide-by **2027-03-31** (PLACEHOLDER, matches `held-exit-card`); the interim `swing-lane` entry is
  re-pointed at the card files in CRD2/CRD3 and keeps its own date (2027-02-28) and pass test (the forward log's
  Swing arm).
- `bid-thesis.json`, `hold-thesis.json`, `reverse-flip-state.json`: additive only until CRD1's loaders are proven;
  README entries updated per chunk; the plan record's file (if new) gets a registry entry at creation.
- APP_VERSION: pipeline-only chunks say so in the commit message; any `js/` touch (the CRD3 verdict demotion if done
  in `js/quotecore.js`) runs the app and bumps.
- Docs: `docs/GLOSSARY.md` gains Playbook, Plan record, Swing, Flip, Reverse, Declared override; the reverse-flip scan table's existing "Swing" column (`REVERSE_HEADERS` in `screen-flip-niches.mjs`, a price swing) is renamed so the word means one thing; `docs/FLOW.md` gets one flow
  (candidate → entry card → plan → exit card → close); `docs/MARKET-ANALYSIS.md` held-exit paragraph says "rolling
  days" and points at the playbooks table.
- `node pipeline/ci/lint-plan-refs.mjs --collisions` before any chunk id is cited in a commit.

## Honesty

- **Reach N/7 describes the last week, not a fill probability.** EPL4 zone rates are Ben's own completions,
  era-bound.
- **Swing is validated in-sample only** (both eras, realistic fills, check-time repricing); its blend rank, volume
  cap and the B exit were chosen on the same data. The forward log (three arms) is the test; the cards label Swing
  rungs "in-sample · forward log pending" until it reports.
- **1h averages under-read big tickets;** Swing rungs and depth lines are the only 5m reads, and say so.
- **Pass tests (placeholders, scored at the decide-by):** `entry-card`: bids placed at a card rung complete within
  24h no worse, and net per unit no worse, than bids placed elsewhere since CRD3; `rebuy-card`: superseded by
  `EPL2c` if it reports first, else used or overridden with a recorded reason on at least one cycle;
  `held-exit-card`: as already registered. Swing: the forward-log pass test in `swing-lane`.
