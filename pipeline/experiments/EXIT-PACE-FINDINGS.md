# EXIT-PACE — is a held ask on pace, and does a miss carry? (2026-12-02)

Script: `exit-pace-study.mjs` (`--cross`, or `--item <id> --ask <gp> [--qty N] [--cost gp]`). Draft plan:
`plans/PLAN-EXIT-PACE.md`. POST-HOC relative to EPL2b (PLAN-ENTRY-PLACEMENT): nothing here was pre-registered.
Dated capture: numbers are from the 2026-12-02 archive and are not re-derived on later runs.

**Answer.** For a resting ask, the clock plus where the live mid sits against the ask is a strong, cheap
predictor of whether it prints today. A fixed ask that misses a day mostly keeps missing, and the
evening gap sorts how badly. The hourly path *shape* added nothing on the orb (one-off, below). None of it
is a fill rate.

## The question (Ben, 2026-12-01/02)

"If we need the orb to reach a certain price tomorrow, are there distinct patterns it needs to match,
and can we detect deviation?" Then: apply it to every item cheaply so a positions check can say "not on
pace, recommend dropping", and "does a price miss on one day predict a miss on the next?"

## Basis

- Day D is scored against `ref` = mean 1h mid over D−1 20:00–24:00 local (Pacific on this machine).
- Reach = an hourly `avgHigh` ≥ the level: the instabuy side an ask sells into. One-unit upper bound on
  a fill (queue priority and quantity unmeasured); the reach-vs-fill gap is EPL2d's territory.
- Hour index h = bucket h:00–(h+1):00; "by 10:00" means hours 0–9 are done.
- Per-item scale **k** = q40 of daily-max-over-ref on the 60 days strictly before the scored day (the
  level the high reaches on ~60% of days). Bands are fixed in k units, never per-item terciles.

## Cross-item (260 items ≥200k gp, ≥90 scorable days, trailing fit)

Universe chosen by today's price (mild survivorship). Bands measured with the target at exactly k; rates
for asks away from k (stretch asks) are unvalidated.

| Not reached by | near (gap ≤1.0k) | mid (≤1.5k) | far (>1.5k) |
| --- | --- | --- | --- |
| 10:00 | 50% (n=4153) | 29% (n=6384) | 16% (n=5543) |
| 13:00 | 43% (n=3165) | 24% (n=5285) | 11% (n=6060) |

- Holds in both eras (10:00: pre 47/27/13, post 55/33/18). Far < near on 244 of 248 items.
- **Relative target** (moves with each day's ref): P(reach | prev reached) 66% vs | prev missed 56%. Mild.
- **Fixed ask** (a held listing) missed on day 1, n=11111: day 2 26% · days 2–4 48% · deep miss 20%
  (the next 3 days' high stays ≥1k under the ask). Pre/post deep miss 16% / 25%.

| Evening mid gap to the ask | Day 2 | Days 2–4 | Deep miss |
| --- | --- | --- | --- |
| near ≤1.37k | 41% | 63% | 1% |
| mid ≤2.03k | 25% | 50% | 12% |
| far >2.03k | 13% | 35% | 44% |

## What did not work (one-off reads, not reproduced by the study)

- **Path shape.** Full-path kNN, gap+4h-slope and running-high gap: paired LOO Brier vs the hour's base
  rate ±0.01, sign flips with K (orb, 181 days). Agrees with the DT3 drift-slope deletion (`hourly-lmh.mjs`).
- **Running high vs target** is non-monotone: a near-miss that fell back is a failed test, not progress.
- **Linear ceiling projection** (`read-trajectory` next-day high = last high + 5d slope): after a rising
  run it was reached 1 of 17 analog days (orb; ~8 independent runs); all-day median error −0.3%.
- **Per-item band cells** (n≈20/cell) are non-monotone noise: take only k and the hour base rate per item.

## Other reads (one-off unless marked)

- **Step-down at noon** (orb, 181d, reach basis): the +0.76% fallback mostly prints 00:00–02:00, so a
  noon step-down sells on 77% of days vs 94% flat; per-day EV ≈ holding the high ask. It buys clear-rate,
  not gp.
- **Entry mirror** (orb bids vs avgLow): touches at −1%/−2% run 90%/70% of days, several times EPL's
  measured fills. A bid-side reach matrix overstates fills; EPL governs entry.
- **Clear capacity** (reproduced by `--item 22446 --ask 7889 --qty 2505`; Vial of blood, 5m,
  00:00–12:00): printed on 7 of 8 similar-start mornings (prior-evening ref ±1%); volume in buckets whose
  avgHigh ≥ ask was ≥3× qty on 6 of 8. One-off: the clear curve is flat below the knee (mornings trade up
  in size or not at all).

## Corrections made during the session

- Hour labels were one early ("half by 05:00" → by 06:00).
- The +2.25% orb target is mostly spread (avgHigh − mid ≈ 0.9% of ref): valid for "an ask prints", not a
  2.25% rise.
- A pooled pre-era table under-called post-era mornings (h3: 40% fit vs 59% observed); the study fits trailing.
- The first cross-item run fitted k and terciles in-sample; re-run trailing with fixed bands (above).
  The band cut points (1.0/1.5k, 1.37/2.03k) were read off that in-sample pooled run: placeholders.
- Vial "7/7" similar-start became 7 of 8 on the 1h ref and 60-day window.

## Tool behaviour noticed (unverified as defects)

- `read-window-range --window peak` picked a single hour (03:00–04:00, ~2 u) for the orb, so its 1/10
  reach contradicted the full-day table.
- Vial's "peak window 17:00–21:00" is by price level; by volume ≥ ask the 00:00–12:00 block carried more.
- `read-exit-surface` references the median of the last 3 daily highs, so a 2-day spike inflates it.
- The fold "honest net" is margin over the estimator's buy, not the held lot's cost (`read-window-range.mjs:767`).

## Limits

Reach is not fill. 1h average highs; thin hours (0–3) carry much of the early reach. Items that fail the
coverage filter (the orb at the cross-item threshold) need a sparse-data treatment. Overlapping days in
the carry counts. Two eras, one of 2 months.
