# PLAN-WIKI-V2 — move every Wiki prices call from API v1 to v2 without moving a number

Status: **OPEN 2026-12-06** (Ben: "let's do the wiki changes"; slot freed by the CONVERSIONS and EXIT-PACE folds). WV1 ran
2026-12-06 (all PASS, `coffer-reports/2026-12-06-wiki-v2/`); WV2 built (8890c13); WV3 built (c029140); WV4 done with the review fixes; WV5 done 2026-12-06 (archive holes refilled).
Chunk prefix `WV`. Replaces the BACKLOG line "Wiki API v1 → v2" (deleted in WV4).

## Decision it changes

None by design, except for the thin items listed by WV1 as the accepted loss (R-WV-2): the pipeline keeps feeding every guard and estimator the series it sees today. What changes is
survival: the wiki says "The v1 API is still available but may be removed in the future". If v1 stays, the plan
costs a migration and loses nothing; if v1 goes first, every live read fails. **Deleted if no effect:** not
applicable; a WV1 parity failure stops the plan before WV2 lands.

## Context / diagnosis (probed live 2026-12-06 with the repo UA, v1 and v2 side by side)

- **Bulk `/1h`, `/6h`, `/24h`, `/5m`, `/latest`:** same shape and keys in v2; `avgHighPrice`/`avgLowPrice` carry up to
  two decimals. Rounding v2 reproduces v1 exactly: bulk `/1h` 3084/3084 items and bulk `/24h` 4231/4231, zero
  mismatched fields (v1 rounds half up: 668463.56 → 668464).
- **`/24h?id=`:** v2 answers 400 `invalid query parameter`. v1 served a day 24h fresher than bulk for it
  (`marketfetch.mjs` "/24h volume" block). Callers: `fetch24hOne` (`pipeline/lib/market/marketfetch.mjs:170`), the
  app's `fetch24h` (`js/marketfetch.js:29`) and the `/24h?id=2` probe (`js/market.js:55`).
- **`/timeseries`:** v2 takes `lookback` (`6h`,`24h`,`7d`,`30d`,`6m`,`1y`), never `timestep` (400), and the wiki says
  the step "is NOT guaranteed by this API and may change with no prior warning". Measured mapping and depth:

  | v1 timestep | v1 depth | nearest v2 lookback | v2 depth |
  | --- | --- | --- | --- |
  | 5m | 365 points (~30h) | `24h` | 288 points (24h) |
  | 1h | 365 points (~15d) | `7d` | 168 points (7d) |
  | 6h | 365 points (~91d) | `30d` | 120 points (30d) |

  `6m` and `1y` return daily points: no v2 lookback gives 6h buckets past 30 days. The depths hold for liquid items
  only: **v1 returns the last 365 NON-EMPTY points** (review 2026-12-06, re-measured: item 23336's 1h and 5m series
  each span ~1,190 days), and v2 also omits empty buckets inside its lookback (23336 `7d`: 18 points). Most items
  are gappy at every step, so v1's real reach is usually longer than the table.
- **`/24h?timestamp=T`** in v2, with T = the start of yesterday UTC, equals v1's `/24h?id=` day exactly: 4219/4219
  items, zero mismatched fields after rounding (re-measured 2026-12-06). `/1h?timestamp` and `/5m?timestamp` (the
  archive writers' calls) answer in v2; `/5m?timestamp` matched v1 1792/1792 (review).
- **Point-count consumers:** `computeQuote`'s 2h band is `ts5m.slice(-24)` (`js/quotecore.js:371`, `:602`) and
  `phase()`'s `peakMid` is the max over ALL points (`:279-281`), so both read v1's point-capped reach.
- **Why depth matters:** `phase()` (`js/quotecore.js`, `PHASE_BASE_LOOKBACK_DAYS` = 14) and reach are depth-dependent
  (the `archive-series.mjs` 6h contract block measured 4/165 phase flips on a depth change); window reads count
  nights off the 1h series, and forecast confidence needs `FC_CONF_HIGH_NIGHTS` of them.
- No frozen study names `marketfetch.mjs`, but six list `archive-series.mjs` (and `archive.mjs`) in DEPS
  (join-exit-placement, join-frontier-outcomes, join-rank-outcomes, join-reserve-policy, join-reverse-placement,
  join-trail-bid; review 2026-12-06), so the plan edits neither file, not even a comment. Rounding at `jget` keeps the
  archive integer-typed (its INTEGER columns would silently store a REAL), so EPL2e/EPL2b see an unchanged archive.

## Rulings (proposed defaults, flagged for veto)

- R-WV-1: **parity, not improvement.** The pipeline's `fetchTs(id, step)` returns the v1 shape: the last 365 NON-EMPTY
  points at the v1 step, averages rounded. More or less depth is a separate, measured change, never a side effect.
  (Proposed default after review, flagged for veto: the alternative, a time-window cap, moves thin items' 2h band
  and `phase()` peak, the 30m lane included.)
- R-WV-2: **depth comes from the local archive.** Archive rows older than the live window, live v2 rows inside it
  (live fills the archive's tail lag and holes), the newest 365 kept. An archive row is the same bucket the wiki
  served (`/5m?timestamp` and `/1h?timestamp` parity above), so a thin item's band reaching into it matches v1;
  the archive-series "no quoted price" rule is about tail lag, which live covers. Items whose 365th point predates
  the archive's first bucket get the archive's depth: WV1 lists them as the accepted loss.
- R-WV-3: **fail loud on a step change.** v2's response carries `timestep` in seconds; a value other than the mapped
  step writes one stderr line and throws `wiki v2 timestep changed` (five call sites catch to null, so the stderr
  line is what survives them).
- R-WV-4: **short archive degrades visibly.** With no archive or missing older buckets, the series is the live part
  only, and the existing scan stats / `sync ·` line counts the items read short. No new gate.
- R-WV-5: **per-item 24h volume reads `/24h?timestamp=` yesterday's start** (exact v1 parity, one bulk fetch as
  today: v1 ignored `?id=`). It is the primary Vol/d input for run-loop, trigger-alerts, read-book and a snapshot-less
  quote, so no source swap. WV1 prints whether the newest day is published just after 00:00 UTC.
- R-WV-7: **the 6h buckets 30–91 days old are derived** (`aggregate1hTo6h` over archive 1h; v2 serves no 6h there) and
  differ from v1's by up to ~0.5% on some buckets (review, two items). Parity there is the `phase()` label, with a
  flip ceiling fixed in WV1's header before the first run; failing it, the fallback is a bulk `/6h?timestamp`
  history in its own store (no edit to `archive.mjs`).
- R-WV-6: **the app moves too, shallower.** The browser has no archive, so it gets v2's depths (6h: 30 days); `phase()`
  base days shrink from 14–91 to 14–30 and app verdicts can shift. Accepted: the app is unused (standing lean
  ruling), and staying on v1 risks a dead app instead of a shallower one.

## Existing scaffolding

`archiveSeries`, `history1h` (description-only stitch, the model for WV2's), `aggregate1hTo6h`, `archive6h` with
`LIVE_TS6H_BUCKETS` = 365 and `sixHourReader` (`pipeline/lib/market/archive-series.mjs`); `loadAll24hRolling`,
`vol24FromInputs`, `cachedJget`, `fetchTsCached*` (`marketfetch.mjs`); the chores' hole-fill and
`ARCHIVE_RETAIN_DAYS` = 365 (`archive.mjs`); the smoke test's wiki stub (`pipeline/ci/smoke-test.mjs`).

## Target architecture

One home per side. Pipeline: `marketfetch.mjs` owns the URL, the rounding (inside `jget`, so every reader and every
archive writer, `backfill-archive.mjs` included, gets integers) and `fetchTs`; the stitch is a pure function in a NEW
module `pipeline/lib/market/series-v1.mjs` (`seriesV1(handle, id, step, live)`, importing `archiveSeries` and
`aggregate1hTo6h` without editing them), fixture-tested, so `fetchTs` stays a thin caller. App: `js/state.js` `API`
and `js/marketfetch.js` (rounding in its `jget`) own the same mapping without the archive. No consumer changes its
call. `report-archive-gate.mjs` compares the archive with live, so it gets a raw v2-only fetch, not `fetchTs`.

## Staged chunks

- **WV1 the parity harness (first, while v1 still answers).** `pipeline/experiments/wiki-v2-parity.mjs`: for a
  fixed sample (the last saved scan's rows, held items, and big tickets ≥10m; size fixed in the header), fetch v1
  `timeseries` at 5m/1h/6h and build `seriesV1` from v2 + archive; diff timestamps and values. Also prints the
  per-item 24h volume under v1 `?id=` and v2 `?timestamp=`. Pass, fixed before the first run: 5m and 1h rows
  identical for every item whose 365th v1 point is inside the archive, the rest listed by name as the accepted loss;
  6h identical inside v2's 30 days and within R-WV-7's flip ceiling beyond; 24h identical. The fixture snapshot it
  writes feeds WV2's tests. Spaced like `fetchItemInputs`.
- **WV2 the pipeline adapter.** `API` → v2; rounding in `jget`; `fetchTs` → lookback + R-WV-3 assert + `seriesV1`;
  `fetch24hOne` → R-WV-5; `report-archive-gate.mjs` → raw v2 fetch; the depth-short count on the stats line. Files:
  `marketfetch.mjs`, the new `series-v1.mjs`, `report-archive-gate.mjs`, `pipeline/test/` (a v2 fixture test, integer
  averages out of `jget`, the step-change throw), README entries. Proof: WV1 re-run passes; `last-report` JSON
  identical on a saved snapshot.
- **WV3 the app.** `js/state.js` `API`, `js/marketfetch.js` (lookback mapping, rounding, the assert), `js/market.js`
  probe → bulk `/24h`, `js/quote.js` / `js/watch.js` through the shared fetch; smoke-test stub to v2 shapes. Run
  the app (`serve.cmd` + browser); `APP_VERSION` bump.
- **WV5 archive holes (done 2026-12-06, owner-approved).** The live fetch stored an empty payload asked seconds after a
  bucket closed, and `hasBucket` then read it as archived; 1h had no hole-fill. Fix: `storable` (`marketfetch.mjs`)
  stores an empty payload only after a settle margin; `backfill-archive.mjs` re-fetches the 0-row buckets stored
  inside it and takes several grains; the chore runs 5m then 1h. Refilled once over the whole archive. What stays
  empty is what the wiki itself serves empty (downtime). Partial payloads are the wiki's own and are left. A study
  that ran before this date read the archive without these buckets (CHANGELOG).
- **WV4 docs and cleanup.** The `/24h` one-home block (v2 rejects `?id=`), the "365 points" notes in
  `vol24FromInputs`, `cache-warm.mjs:16`, `windowread.mjs:1528` and `quotecore.js:181`, every `timestep` mention in
  docs, README, the BACKLOG line deleted, CHANGELOG. `archive-series.mjs`'s `LIVE_TS6H_BUCKETS` comment stays as is
  (frozen DEPS); its staleness goes in the CHANGELOG entry instead.

## Encoding boundary

Encoded: the URL, rounding, step mapping, the step assert, the stitch and its cap. Judgment: none new.

## Bookkeeping

Per chunk: README entry at file creation (WV1's experiment, any new test); `check-imports`, `check-dead-exports`,
`lint-comments` green; PLAN.md "Used ids" at registration; `APP_VERSION` only in WV3 (shared modules untouched in
WV1–WV2: `quotecore.js` sees the same integers).

## Honesty

The parity claims are measured on bulk endpoints at one moment; WV1 measures the per-item series. The 365-point
cap is v1's observed behaviour (verified 2026-08-07 and again 2026-12-06), not a documented contract. Thin items whose
v1 reach predates the archive lose depth for good: no local source holds it. The wiki can
change v2's step without notice; R-WV-3 makes that loud, not harmless. The app's shallower 6h read is a known
regression accepted on the lean ruling, not measured for verdict impact.

## Verification

- WV1: the verdict line and sample size are fixed before the first run; output saved under `coffer-reports/`.
- WV2: fixtures pin rounding (x.5 up, 144/144 in v1's bulk `/24h`), the 365-point cap on a gappy series,
  live-over-archive precedence, the step-change throw with its stderr line and the short-archive count; WV1 re-run
  passes; full `run-tests.mjs`; `git diff` shows `archive-series.mjs` and `archive.mjs` untouched.
- WV3: smoke test green on v2 stubs; the app loads and quotes one item in a real browser.
- WV4: `lint-docs` and `lint-plan-refs` green; grep finds no `timestep=` URL outside tests and the parity harness.
