# BACKLOG — every open item that has no plan, one line each

`PLAN.md`'s open items were folded here (old text: `git show a3e08de:PLAN.md`). Bug numbers are stable ids. "verified" = code read when written; "reported" = an agent's claim: re-check before building. Finish or delete a line; do not grow it into prose.

## Bugs

10. reported — `collapseOffers` merges two offers when a terminal row is lost and the slot relists: wrong unit cost. Read FILLS-PIPELINE §5.1. M
14. verified — `quote-items --positions` logs no estimator fields (ledger only). S
15. reported — mobile-cancel phantom deflates deployable capital; `add-manual-fill` has no cancel mode. M
16. verified — `market.js` labels a short series with no p7/p30 as reversion (app only); `askFromSnapshot`/`bidFromSnapshot` take the first match when an item has two offers on one side (decide how `positionStage` treats two asks). S each
17. verified — `dedupeSnapshots` drops an identical repeat manual entry (worked round by bumping the slot); exempting manual slots double-counts existing repeats until tombstoned. S
20. reported — `logblind.mjs` header misses the false-EMPTY restart snapshot; `restartBlindSuspects` already flags the slots. Re-check after 16g's wall-clock walk, then delete. S
24. verified — `verify-pick --scan` side-by-side prints the band pair's verdict beside the trail24 gp, so a deep-bid row reads as a verified trail pair (Masori body, Magus ring 12-04). Verify the trail pair, or label the tag "band verdict". S
25. reported — the Exchange Logger stopped writing at 22:38 on 12-10 while the client stayed logged in; a set sale and 100 Vials sold surfaced only through the holdings mismatch and the `log may be blind` alert. The slot file showed the progress (100/5,000): ruled 12-11: a slot-file-vs-book gap prints the manual line. Rewriting a manual line in place re-ids it and keeps the old event until a REMOVE tombstone. M
23. reported — low ask reach is penalised twice: the Proposal-A rank discount and the `REACH_GRADE_CAP` letter ceiling (`js/rating.mjs:206`). Decide whether both should apply. S

## Decisions waiting on the owner

- F1 calibration: sample gate is met; refresh outcomes first. Candidates: thin-class buy percentile, `TTF_INTRADAY_PRIOR_SEC`. Then reconcile the four clearability constants (0.5%/1% display against 10% gating); no falling buy cell or thin cell yet.
- AF6: promote `--archive-regime` (archive depth gate met). Then AF7/AF8 retire the fetch reserves; AF3/AF3b (owner: keep, conditional on an archive pool) and AF9 wait on it.
- Do not merge `renderValueMode`/`renderMode` or `valueScore`/`estimateRank` until the value lane survives its trial. The trial has no `provisional.json` entry: pick its decide-by date.
- reachFold exit retirement (`join-exit-ev`, 2026-12-04): nominated against asym at 80 items (both era halves); at 20 it falls under the resolution floor, so re-run first. The bid side survives. Decide: retire reachFold from exit pricing, or keep it as the fallback where asym has no read.
- 2026-12-04 session report (local, outside the repo: `../coffer-reports/2026-12-04-session-report.md`, §5): pick among the pulling-away split by liquidity (or fold into SCP2), a ceiling-slope verify warning, and a STALE-uptrend outcome study before rewording its cue.
- 2026-12-06 session report (local, outside the repo: `../coffer-reports/2026-12-06-session-report.md`): greenlist an ignored item's sell by lot, not ±6h (A1); a bid-depth-vs-size check in `verify-pick` (B1); a big-ticket sell-early hard fail (D1); an hour-normalised cooling read to split diurnal lulls from real cooling (C1/C3); `add-manual-fill` refuses a line that would dedupe (C4, bug 17).
- 2026-12-10 session report (local, outside the repo: `../coffer-reports/2026-12-10-session-report.md`): flag a print at an own offer price while logged out (B); a dip-rebound read (D).
- N1 alert delivery mechanism (MONITORING); `pnl.mjs` realised/open P&L by item and period; alert basis (mid or instant side); whether held-lot tables carry Est. columns plus the asym note.

## Chores

- Owner-ruled, unbuilt (PIPELINE-SEPARATION): SEP16d watchlist roles.
- SM2 surface `awaitingRebuy` on positions and schedule (the book has it); SM5 docs sweep.
- Owner-ruled 12-07, unbuilt: `add-manual-fill --type convert --to "<item>"` for an off-GE conversion (Bastion → Divine bastion potion(4)). The source lot closes as a tagged `converted → <item>` row; the new lot carries the source basis and a `converted from` tag on its lot and closed row. Read FILLS-PIPELINE §5.1 first. Interim: withdraw the source, bank the product at market (instasell) basis, which drops the conversion's value from realised P/L. Also many-to-one: a set pack (12-10 Inquisitor: three pieces → one set, basis their sum) took withdraw ×3, a set buy at the summed cost and the sell, all by hand.
- SC5 delete `--admission legacy` (unified is the default).
- Capital-conditioned fetch reserves (fixed slot counts bypass the capital-aware rank).
- Guards derive scope from a registry, refuse a zero-length read, and report their own count.

## Ideas (each needs a decision it would change before it becomes a plan)

- AB7 `--fill-rate` on window reads · EF0 fold-versus-raw report (also gates Ring-3 and AC4) · `join-patha-outcomes` (LANE-ADMISSION F) · serve survivor 1h series from the archive (now indexed) · peak/dip window-divergence guard · recovering-item `stalePessimistic` flag · suppress a drilled-and-rejected pick for the session · stale-anchor 24h refusal · DS6 exit-pool share instead of `deploy` · offer-keyed fill curves · relief=0 counterfactual co-log · bid depth against live, shown beside guide (BD2) · first-ask/reprice study · wiki game-context note · per-item price-adjustment button on Trends · sampled validator pass-logging (1 in N, full evidence on a pass) · AL4 fill poll (only if `loop-ticks.jsonl` shows a `DEEP` fill seen late) · E9 app-import manifest test · AB7 `fill-surface` `possible` on the series' real grain, once a consumer exists (AB4 flow check and AB5 spike guard first).
- Attention axis: gp per decision, since a band/amp trip spends both daily windows and churn one · tight-band mid-tier edge (Berserker helm, Dragon scimitar, Rune platebody fail the 1.5% MIN_ROI; needs a new edge treatment, never a looser MIN_ROI/CHURN_MIN_VOL, and a `--gate` flag first) · diurnal read on gate-excluded rows · post-update gear-dump event study · multi-week period detector (autocorrelation of daily mids, 18+ days) · N-day HIGH proximity, forward out of sample · buy 3% under mid and exit +0.5% against 1% under and +2%, gp/day · score P(deep bid touched in 24h) by floor slope · counterfactual join for vetoed rows · annotated chart.
- PX5 rolling window (Ben 12-04): score the pace ledger on the trailing-24h high and low at the row's time, not `todayHigh` since local midnight. A midnight window is hour-biased: at 01:00 it holds one hour, at 23:00 a whole day. A trailing window always spans one full daily cycle. It can be built offline from the 1h archive, and its decision is BT20's `fresh-gap-scaled` read.
- Falling-liquid appendix predicate: two-sided liquid, `BIG_TICKET_GP`, dropped ONLY on trend or knife.
- One-sided staleness: read WHICH side is quiet. Stale instabuy on a live instasell = no buyers, maybe a below-market buy; stale instasell = no sellers, a bid will not fill. Decides whether a thin item with a quiet buy side is pitched instead of dropped.
- Deep validation read (Ben 12-04, built as `validate-item.mjs`): bid/ask rungs with units traded at each level, net, pace and a verify per exact pair; size frontier (5k/10k or 1/2/3 units, price for size and share of 24h volume, no fill time since 12-05; big-ticket concentration line); failing rule in words; next-day projection; own probes at gross. Own lookbacks are rolling 24h; reused verify reads stay local-day. Next: run it on `--scan` survivors and retire the scan skill's warning-to-pitch lines (SCP3). Spec: `../coffer-reports/2026-12-04-validate-deep/SPEC.md`.
- Size from the volume frontier: PLAN-SIZE-FRONTIER folded 2026-12-05 (CHANGELOG; rulings: `levelvol.mjs` header).
- One-off dump blurb (Ben 12-04, experimental): flag a trail low when its cheapest hour holds ≥80% of the 24h volume within 2% of it, it was reached on ≤1 of the 14 prior days, and it sits ≥3 robust sigma and ≥2% under the 14-day median daily low. Fires on 3.2% of item-days (1.5% liquid big tickets); flagged lows came back within 72h 33% vs 62% for equal-depth unconcentrated lows (N 5,187 / 6,036, item-days cluster). Market-wide days tag as update shock. Ships provisional; thresholds frozen. Study: `../coffer-reports/2026-12-04-trail24-handoff/archive-check/`.
- Rebuild a rebid read once the engine is tuned (the /positions Rebid advisory printed "oscillates, rebid viable" with no prices; deleted).
- LEAN, unmeasured: `node -e` < 10% of shell calls, `/scan` ≤ 18k and `/positions` ≤ 14k tokens.
- TP4 (waits on TP3, `provisional.json` `anchor-projection`, scoreable 2027-01-05): a price class whose verdict line passes gets the anchored next-day low/high band on the window reads; FLAT deletes the study. Old plan: `git show 19b8c36:plans/PLAN-TREND-PROJECTION.md`.
- RL3 cyclical patterns (undesigned): is an item classed oscillating or based more predictable the next day, and does a range projection beat "same as today" on those items only? Old plan: `git show 19b8c36:plans/PLAN-REGIME-LABELS.md`. Owner-ruled 12-07: the `rising` grade haircut stays (RL1: a rising hold was worse in every class, a big-ticket rising entry worse).

## Dropped (owner veto window)

Multi-user template · MCP bank server · APP-PARITY AP2/AP5/1.0.0 · ANALYZE AZ3 · ASK-BACKTEST AB6/8/9 · CAPITAL-OPCOST · CODE-REVIEW chunk 2 · DIURNAL-TRIAGE DT5/6 · ESTIMATOR-FIDELITY EF2/EF3 · FLOW-DIET FD5/6 · FORECAST PF6–8 · GRADE-REACH C · GRADE-REWORK G2/3/7 · GATE-NOISE GN-2 · LADDERED-STEPDOWN (c33dd66) · LANE-ADMISSION G–I · REACH-CALIBRATION AC3/AC4b · REACHABILITY RC1–3 · RECENCY-BASIS RB-0/4 · RECENCY-REACHABILITY 2/5/6 · PIPELINE-SEPARATION SEP1b/2/3/5–8/9b/9c/10/11b/13/15/16e (its cap is rule 10) · SM3 BANKED-line retirement (P/L-neutral) · `join-reach-outcomes` pre-E2 filter (under its noise) · THIN-RESERVE TR3–5 · V2-P8 desk · HOLD, DIGEST DS0/1 (moot after SEP12), DS3/4/5/7, DS8 (shipped as monthly rotation).
From PLAN.md: verdict V1–V6 Watch-tab lines · in-app re-scan and fill probability · `--niche` flag · mobile REMOVE editor · log-discovery dedup · SF-5 · reach-surface chunks 6/7/9 · PF1b peak floor (a floor off past highs lags a faller) · PP1 named patient section · P8 state writer.

## Standing ruling

Keep `--raw`: a placeholder-model Est. column must never be the only number available.
FIFO pairs by offer PLACEMENT time (FILLS-PIPELINE §5.1). A true fill clock was replayed 2026-12-02: about 2% of realised, one July item, nil in the last 30 days. Kept.

## Measured: do not rebuild

- 12-10 card replay (`../coffer-reports/2026-12-10-card-replay/`): no forward card window, card quote default, ratio-recentred bid, or direction label, pace gate or price split on the 4h read. Its optimistic rung is the 24h level: the 7-day-low ruling stands.
- Weekday context line for bulk (<100k) items, 12-11: no Wednesday trough. The class sits under its week on Sundays in both eras, but a short list carries it (clue pages, seeds, mole parts); bones, herbs and Vials show nothing.
- From PLAN-SURFACE-CONTEXT (2026-12-07, evidence named there): no exit card keyed on regime and range position (noise); no hard fail for an every-day exit at or under break-even; no dropping of run-up days from a reach count; no bid at the 7-day low on flagged falling days; no curved-fit slope as a falling signal; no buy-side pace gate (it marks winners on the own record).
- No band/churn/bid/held-lot falling gate: RL1 found no worse than flat
- No rank-based cap on the band table: 7 of 19 real buys sat at rank 16 or lower.
- No queue wall at −5% of guide (placebo); avgHigh bias tiny.
- 1h and 5m reach counts differ below the top (5m never lower); 5m is the "never reached" grain, not a better
  estimator (coffer-reports 12-11, A.4).
- Grade and rank do not predict "ask printed within 3d": absence of validation, so never filter on grade.
- Archive-versus-live regime flips: 2 of 120. Floor breaks inside a few gp are below derived-6h noise.
- Suggestion-to-fill: a price key yields ~51 unique attributions of 437; no exact correlation scheme, no mobile capture.
- Widening the thin reserve lost at its measured capital (no default-on `--scale-pool`); ruled 6→12 at ~150m (Ben 12-01, `thin-reserve-12`). The weekly window does not clear tax.
- No opportunity-cost redeploy cut: "elsewhere earns more" is the least trustworthy output. Frame a stuck lot as least-cost exit.
- Restart-blind fills are unrecoverable from the exchange log. The wiki has no Cargo or SMW and no botting signal.
- Both-leg argmax grid search: 3.80% in sample, 0.48% out; ties the median pin (1.84% → 0.49%). The median is the estimator.
- Pre-fetch expGpDay does not predict post-fetch score (12.89m/d proxy fetched at +0.5%): never quote it as forgone profit. The displayed floor marker (Path-A) and the MIN_GPD gate (stage 1) are different numbers.
- Asym pair: no max(shownNet, asymNet) gate, no asym-amplitude gate (90.8% of items pass 3%), no random-offset null (starting-price artifact). "Deep bid is stale on risers" fails on risers.
- Certain-pair screen: negative on all 31 items ≥10m; both legs of a 50/50 pair available the same day 8.5%. No pairRead.
- Depth model ties the window's median hourly high (+0.81% against +0.83%); its competition multiplier cannot be calibrated.
- Entry depth follows amplitude, not trend direction (−2% hit in 4h: rising 51.5, falling 41.9, flat 21.3; the sign flips at 24h). No direction modifier. An exit at mid×(1+x) breaks even at a buy of mid×(1+x)×0.98.
- Big-ticket same-day round trip about 23% (41% entry in 24h, 55.8% exit in 3d) against about 58% under 100k.
- Exclusion is fetch-slot competition, not validators (about 14 rows against 2,184 `thin-reserve-full` in 35d). Never cite the 2.8:1 over-20m tier figure (n=20).
- `reach` is inform everywhere by design: a third to over half of rejects still printed in 8h (two samples; touches, not fills); 18.2% print by 48h but not 8h, so scoring needs a fill model. A validator pass is never logged: replay the pure function.
- TOP 40→90: band +37 rows, churn S+ 2→10, not the thin big-tickets once named. `--max-price 90m` added 10 rows and displaced 9; `--gear-reserve 10` was worse. Churn's 12% yield is mostly the band partition.
- N-day lows: best +0.26%/7d after tax. Range persistence adds nothing for commodities; big-ticket unmeasured. WK2's first-run 193 periods were an instrument artifact (rerun 0 of 2,516).
- 2h-breakdown size does not predict a further drop (133 dates, 14,483 breaks; pct, band and swing scales): no noise cutoff on `mom`. Unsupported, not impossible; `break-size-study.mjs` header.
- Hold vs cut on a fresh ≥10m Gate-2 CUT: touch-as-fill ≈ 0 (BT6, pre era); the expected-fill edge was the model's one-sided reach credit. Cut-trigger breach: no continued fall.
- Digest reach filter (DS4): a 0/3 recent-reach ask still printed within 24h more often than not; a tilt, never a gate.
- Guide steps since 2026-09-30: direction predictable, price barely moves.
- Crash entry (one-item dumps): no rule beats no buy.
- Big-ticket patient pair: the no-bail amplitude lane (absolute p50/p50) was deleted 2026-11-30, every forward EV negative (DT1, WEEKLY-CYCLE §3); EPL2's p50/p50 cell with a robust bail and a 96h exit lost in both eras (2026-12-02).
- Swing variants (folded PLAN-LONG-HORIZON, in-sample, paired six subsets; old plan `git show edca67c:plans/PLAN-LONG-HORIZON.md`): wider entry anchors (2/3/7d low; 7d + 21d hold failed the random-entry null), deeper entries (1–5% under the 24h low, p10 of 14 lows, deep hybrid slots: consistency, not gp), a heavy-volume-down gate (removes only winners; volume alone predicts no direction), the indicator panel (boom-selected, failed bust), price stops and loser exits at a check, the fast-fill stop, a flat 75m cap under blend. The band rest-day pair lost to Swing 17 of 18 (2026-12-14).
- Entry depth (EPL2, 2026-12-02): a bid at p25 of the prior 14 daily lows has no edge over the band bid; p10 did worse and p50 better (descriptive and secondary, non-binding). Below-guide (≥1m, >1% under guide) held in one half only.
- Live-crossability (W3-1) deleted 2026-12-02: at equal pair margin an uncrossable live spread completes and earns as well, and flips back within the day. No floor, no drop.
- DL2 flush dip-buy deleted 2026-11-30 (`dl-flush-replay.mjs`): under 250k gp/day except every-trigger market-wide. A dip rule needs a notional gp test, asks ≥ BE.
- Trend projection (TP1, 2026-12-06): a 2- to 5-day slope, quadratic or log fit of the next daily low/high loses to today's level 1-2d ahead in every price class; direction under 50%. No drift-adjusted exit or next-day band.
