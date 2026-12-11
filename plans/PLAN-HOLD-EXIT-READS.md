# PLAN-HOLD-EXIT-READS — sound reads for "I'm holding; do I wait, and at what price?"

Status: **draft v1 (2026-12-10), for owner review.** Nothing is built. Chunk prefix `HX`.

**Decision it changes:** for a held position, whether to wait for a later window (a weekday, a bounce, a
set catching its pieces) or exit now, at what ask, and whether to keep adding at a floor. Today each of those
is answered by a one-off script in a session's tmp directory and read by hand. **If the answer is "no read
changes a decision":** each chunk's `provisional.json` entry expires and the chunk's read is deleted; the
shared helper (HX0) goes with the last one.

## Context / diagnosis

Ben, 2026-12-10: "Let's try to understand and codify this type of analysis — what questions are we
answering, and what makes our method sound?", then "Write it up as a plan."

Anchor incident: the **Inquisitor set and Vial weekend holds of 12-10**. Five questions were answered with
throwaway scripts against the archive and `read-trajectory` output. Each gave a real answer, and each
nearly gave a wrong one:

| Question | Throwaway answer | The near-miss the method had to catch |
| --- | --- | --- |
| Calendar: is Fri/Sat higher than Thu? | Set Sat−Thu +0.38% mean, 12/23 weeks up; Vials flat within ±0.4% | A weekday-vs-own-week-mean tilt (+0.5–0.9%) was first quoted as the Sat−Thu effect (~2× too big) |
| Lead/lag: does the set lag its pieces? | Same-day correlation 0.98; ±1-day 0.23/0.29, symmetric | An asymmetric reading would have called momentum a lag |
| Capacity: can 19k clear at 7,789 over a weekend? | 50–100k/day at ≥7,789 on the last two weekends | The 24h frontier cannot see a 48–72h window (`BLOCKS = 8`, `pipeline/lib/market/levelvol.mjs:12`) |
| Floor integrity: is 7,414 holding? | 3,883 units sold under 7,300 at 18:15–18:25 | Hourly averages showed a 7,424 low; the owner's own bid was most of the ≤7,414 volume |
| Analog: what followed past dips under 7,414? | 11-14 and 11-24 bounced to ~7,950–8,150 | The 11-12 slide week (another −7%) is the counter-example; n = 2 |

**Root causes, confirmed in code:**
- No read pairs days within a week. `read-window-range --trajectory` (`pipeline/commands/read-window-range.mjs:5`,
  `:38`) prints per-day lows/highs from the 1h series; a weekday comparison is done by eye.
- The 5m archive is reachable (`seriesFor`, `pipeline/lib/market/archive.mjs:155`), but no command prints
  per-day 5m extremes, units at ≥ P per day, or sub-floor runs. The 5m reach count on `--ask` is a k/N, not a
  per-day table.
- Own-fill netting exists for the size frontier (`pipeline/lib/market/levelvol.mjs:143`, used by
  `pipeline/commands/validate-item.mjs:100`) but nothing else reads the 5m series net of own fills.

## Rulings

- **2026-12-10, Ben:** codify the analysis as scripts; plan requested. Later the same day: add the fine-grain tape to exit
  validation "while still being good api users" (HX0 recent-edge rule, HX6).
- **Proposed defaults, flagged for veto:**
  - **Grain:** 5m for anything about fills, extremes or capacity; 1h stays the "typical level" read.
  - **"Typical high":** the day's p90 of 5m `avgHighPrice` (robust to a single spike). PLACEHOLDER; the max
    is printed beside it.
  - **Pairing:** calendar effects are always within-week paired (Sat vs that week's Thu), never against a
    pooled or own-week mean.
  - **Units:** every effect is printed in gp at the caller's size, beside its standard error, sample size and
    the typical single-instance swing.
  - **Own fills counted and marked** in every units and volume figure: each had a real counterparty (Ben, 12-11).
    Net them out only where Ben's own offer set the level being judged (a floor read where sellers hit his bid) or
    he crossed the spread himself; the size frontier's netting (`levelvol.mjs:143`) stays. Anchor: the 12-10 Vial
    dump read 78k sell units with his fills netted, 108k with them counted.
  - **Era:** a `--since` start; the default lookback prints a warning when it spans a known era break
    (`docs/LORE.md`, the Fractured Archive release).

## Existing scaffolding (not greenfield)

- **Measured nulls this plan must not contradict:** WK1 (no completion difference by entry weekday) and WK2
  (zero FDR discoveries of weekly cycles across 2,516 items), `pipeline/experiments/README.md`; the weekday-pair
  read (former HX2) was dropped 12-11 on them.
- **`join-crash-entry.mjs`:** "no rule beat never buying" (its `@read` line). HX5 is descriptive only and
  prints that standing result beside any dip table.
- **`svx-runup-giveback.mjs`:** the run-up give-back line already in verify's context; HX5 reuses it rather
  than re-deriving give-back.
- **Committed `43c2efb`:** `read-conversion.mjs` prints a per-leg trend line and market volume (`trendLine`,
  `legVolume`), answering session-report findings F and G. HX4 builds on it.
- **Committed `8605222`:** a stated cash anchor holds against a RuneLite drop for a day (finding H).

## Target architecture

- **One new lib module, `pipeline/lib/market/daygrain.mjs`** (HX0): pure functions over 5m rows, local-day
  bucketing per the display convention, own fills tagged (counted by default; the floor-read netting is opt-in). Exports per-day extremes
  (max, p90 high, min, p10 low), units at ≥ P per day or per window, sub-floor runs, and within-week pairs.
  Every reader below imports it; none re-buckets 5m rows itself.
- **Recent edge from the caller's own fetch, never a refetch.** Every exit check already pulls the item's 24h of 5m
  (`fetchTs(id, '5m')`: `validate-item.mjs:95`, `verify-pick.mjs:336`; one `/timeseries` request per item, 60s TTL,
  `marketfetch.mjs:96`). HX0 merges that series over the archive the way `itemBlocks({ arch5m, live5m })` already
  does, so a read is never stale between hole-fills (anchor: 12-10, the archive stopped at 18:35 while the dumps ran
  at 19:25–19:35). History stays bulk: whole-market `/5m?timestamp=` via the 6-hourly hole-fill chore
  (`chores.mjs:27–29`). Per-item rows are never written to the archive (its invariant 1; a per-item append would
  make `hasBucket` report a whole-market window complete).
- **API budget:** zero new requests on an exit check; history costs one bulk request per missing window, already
  scheduled. No per-item 5m across a screen, no polling loop.
- **Reads live on the commands that already own the question:** calendar, floor and dips on
  `read-window-range` (it owns "historically, how has X done" and "X Sunday vs Monday"); capacity on
  `validate-item` (it owns the frontier); lead/lag on `read-conversion` (it owns set vs pieces).
- Inform-only throughout: nothing here gates, sizes or prices a verdict.

## Staged chunks

| Chunk | What | Primary files | Verification |
| --- | --- | --- | --- |
| **HX0** | `daygrain.mjs`: 5m local-day extremes, units ≥ P (own fills counted and tagged), sub-floor runs, within-week pairs | `pipeline/lib/market/daygrain.mjs`, its test | Fixtures: a planted Saturday lift is found; a planted own fill is counted in units and tagged, and netted only under the opt-in floor-read flag; a day crossing DST buckets locally |
| **HX1** | Floor integrity: `read-window-range "<item>" --floor <gp>` prints each sub-floor run (time, depth, units, whether the buy side stayed), today's 5m low against the floor, and **how unusual today is**: dump units (5m buckets ≥2% under the prior-24h median low), deepest depth and total sell units, each as a percentile of the lookback, own fills counted and shown as a separate column, plus the biggest past dump days and their 72h forward low/high | `read-window-range.mjs`, `windowread` render only if needed | Reproduces the 12-10 Vial run (18:15–18:25, 3,883 units under 7,300, buys still at ~7,663) from the archive |
| **HX3** | Week-scale capacity (session-report item I): `validate-item --horizon 48h\|72h` prints units at ≥ each ask rung summed over the window, per past window, bad weeks shown separately | `validate-item.mjs`, `levelvol.mjs` (new export only; `BLOCKS` unchanged) | The 24h output is byte-identical without `--horizon`; reproduces the 12-04/05 ≥7,789 volumes as an upper bound, labelled as one |
| **HX4** | Set exit choice: for a held set or pieces, `read-conversion "<recipe>"` prints sell as held vs convert and sell at each leg's recent 5m buy prints, with tax both ways, slots needed, and the leg most likely to strand (12-10: set 326.49m net +1.13m vs unpack ≈ +2.5m across three thin legs). No lead/lag read: same-day correlation 0.98, symmetric ±1 day on the Inquisitor set (dropped 12-11) | `read-conversion.mjs`, `conversion.mjs` | Reproduces the 12-10 Inquisitor set-vs-unpack figures from the in-hand series; a fixture where one leg has no buyer marks it the strand |
| **HX6** | Fine-grain tape on exit checks (`validate-item`, `verify-pick`, `watch-positions`): the last N 5m buckets (instasell avg/units, instabuy avg/units, own fills marked) and flags: a print at an own offer's price while logged out (session-report finding B), a sub-floor dump, a blown-open spread (instabuy holding while instasell collapses), an outsized buy | the three commands' render paths, `daygrain.mjs` | Zero added requests (request count asserted in a test with a stubbed fetch); reproduces the 12-10 19:05 10,200-unit buy and the 19:25 6,993 run from the in-hand series |
| **HX7** | Level depth for thin items: on a big ticket (a 5m bucket holds 1–3 trades, so its average is close to a trade price) the reach read prints, per day, the units traded at or past each rung (bid: sold at or under; ask: bought at or over) and the day's extreme, beside the existing "reached N/14" count, plus a day × local-hour grid of those units (when it fills, not only whether). On a big ticket the units count replaces the hourly-average peak-window warning (12-11: the hourly peak put Masori body at 55.62m while 5m showed 43–178 buyers a day at ≥55.9m on 7 of 10 days). A churn item keeps the averages: its buckets blend thousands of trades and a threshold on an average blurs | `windowread`/`verify-pick` render, `daygrain.mjs` | Reproduces the 12-11 Elder maul read: "ask 79.59m reached 14/14" beside units bought ≥79.59m of 198 → 193 → 198 → 90 → 92 → 84 → 55 (12-04→12-10), max buy 82.19m → 79.99m |
| **HX8** | Offer competition, both sides: reads each live offer (RuneLite slot file) against the exact 5m prices since it was placed. Ask: sales that went to a cheaper seller, the gap in gp, and whether that seller is stepping down. Bid: where competing bids sit (sells-into-bids by price band, latest time per band), whether the top bid is stepping up, the empty band above it, and the cheapest first-in-line price | `read-live-state.mjs` slot reader, `daygrain.mjs`, the HX6 tape render | Reproduces 12-10/11: set ask 326,489,000 with six sales at 326,483,324–326,483,325 then 326,477,477 going elsewhere; Masori bids stacked 53.25m → 53.50m with 53.6–53.8m empty since 12-09 |
| **HX5** | Past dips (session-report item D): `read-window-range --dips <gp>` lists every past day whose 5m low went under the level, with 24h/72h/7d forward high and low, counter-examples included, and the `join-crash-entry` verdict line | `read-window-range.mjs` | Lists 11-12/14 (slide, then bounce) and 11-24 for Vials at 7,414; never prints a rate under its sample floor |

Order: HX0 → HX1 (live pain: the 7,300 abort was being read off hourly averages) → HX6 → HX8 → HX7 → HX3 → HX5 → HX4.

## Encoding boundary

- **Scripts print:** effect, its uncertainty, sample size, the single-instance swing, the gp at size, era and
  own-fill caveats, and the counter-examples. Soundness rules 1–9 below become output, not prose.
- **Judgment stays (skills):** whether an effect the size of its noise is worth a day of exposure (owner risk
  preference), and game-update knowledge that overrides any history.
- **Skill triage:** no skill prose is added. Each new flag gets an `@ask` tag (`build-registry.mjs --write`
  regenerates the CLAUDE.md table): "is the floor holding?", "is Saturday better than Thursday for X?",
  "can N clear at P over the weekend?", "does the set lag its pieces?", "what happened after past dips
  under P?".

**The soundness rules each read enforces:**
1. Compare like with like: within-week pairs, same item, same grain.
2. Use the grain the decision lives at: a resting order fills on a 5m print.
3. Report the effect against its noise, in gp.
4. Test the reverse direction and print counter-examples.
5. Split by era; print a warning when a lookback spans a break.
6. Separate own trades from the market.
7. Label upper bounds and stale inputs as such.
8. State the decision and the refuting result in the output's verdict line.
9. Never price from a lagging reference (findings F and G).

## Bookkeeping & compatibility (per chunk)

- README "Files" entry for `daygrain.mjs` in HX0; each flag's contract in its command's header.
- `pipeline/ci/provisional.json` entry per chunk: decide-by **2027-02-15** (PLACEHOLDER), pass test "the read
  changed at least one recorded hold/exit decision", else delete.
- Pipeline-only: no `APP_VERSION` bump. No published-artifact shape changes.
- `docs/MARKET-ANALYSIS.md` gets one pointer line to this plan's reads only if its doc budget allows;
  otherwise ask before any `--raise`.
- `node pipeline/ci/lint-plan-refs.mjs --refs PLAN-HOLD-EXIT-READS` before this file is deleted.

## Honesty

- Sample sizes are small: about 23 within-week pairs per item in the archive, n = 2 bounce analogs for Vials.
  Every read prints its n, and none is a forecast.
- p90 as "typical high", 5m bucket averages as a capacity proxy (an upper bound: a bucket averaging ≥ P can
  contain units under P), and the 2027-02-15 decide-by are placeholders.
- The data that would validate these reads is the owner's own later outcomes on holds they informed. This
  plan does not build an outcome join for them; that is the decide-by test, scored by hand.

## Verification (plan level)

Each chunk ships with its fixtures green in `run-tests.mjs`, the 12-10 reproduction numbers above matched from
the archive, `check-imports.mjs` and `lint-docs.mjs` clean, and an adversarial review briefed to break the
statistics (pairing, noise bands, own-fill exclusion, era handling), not to confirm them.
