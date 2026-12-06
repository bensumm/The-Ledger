# PLAN-WIKI-V2 — move every Wiki prices call from API v1 to v2 without moving a number

Status: **OPEN 2026-12-06** (Ben: "let's do the wiki changes"; slot freed by the CONVERSIONS and EXIT-PACE folds).
Chunk prefix `WV`. Replaces the BACKLOG line "Wiki API v1 → v2" (deleted in WV4).

## Decision it changes

None by design: the pipeline keeps feeding every guard and estimator the series it sees today. What changes is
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

  `6m` and `1y` return daily points: no v2 lookback gives 6h buckets past 30 days.
- **Why depth matters:** `phase()` (`js/quotecore.js`, `PHASE_BASE_LOOKBACK_DAYS` = 14) and reach are depth-dependent
  (the `archive-series.mjs` 6h contract block measured 4/165 phase flips on a depth change); window reads count
  nights off the 1h series, and forecast confidence needs `FC_CONF_HIGH_NIGHTS` of them.
- No frozen study names `marketfetch.mjs` (grep of every FROZEN-AT command, 2026-12-06), so WV2 moves no frozen
  closure. The archive writer stores the same integers after rounding, so EPL2e/EPL2b see an unchanged archive.

## Rulings (proposed defaults, flagged for veto)

- R-WV-1: **parity, not improvement.** The pipeline's `fetchTs(id, step)` returns the v1 shape: the last 365 buckets
  at the v1 step, averages rounded. More depth is a separate, measured change, never a side effect.
- R-WV-2: **depth comes from the local archive.** Archive rows (`archiveSeries`, `aggregate1hTo6h`) older than the
  live window, live v2 rows inside it (live fills the archive's tail lag and holes), capped at 365 buckets. The live
  window covers the recent end, so a lagging archive costs nothing; only buckets older than the live window come
  from it.
- R-WV-3: **fail loud on a step change.** v2's response carries `timestep`; a value other than the mapped step throws
  `wiki v2 timestep changed` (never a silent `[]`: a catch must not report it as missing data).
- R-WV-4: **short archive degrades visibly.** With no archive or missing older buckets, the series is the live part
  only, and the existing scan stats / `sync ·` line counts the items read short. No new gate.
- R-WV-5: **per-item 24h volume moves to the archive-backed trailing 24h** (`loadAll24hRolling`, already the screen's
  corrected source) instead of bulk `/24h`, which is a day staler than the v1 per-item read. `vol24FromInputs` stays
  primary. This moves the fallback number; WV1 prints by how much.
- R-WV-6: **the app moves too, shallower.** The browser has no archive, so it gets v2's depths (6h: 30 days); `phase()`
  base days shrink from 14–91 to 14–30 and app verdicts can shift. Accepted: the app is unused (standing lean
  ruling), and staying on v1 risks a dead app instead of a shallower one.

## Existing scaffolding

`archiveSeries`, `history1h` (description-only stitch, the model for WV2's), `aggregate1hTo6h`, `archive6h` with
`LIVE_TS6H_BUCKETS` = 365 and `sixHourReader` (`pipeline/lib/market/archive-series.mjs`); `loadAll24hRolling`,
`vol24FromInputs`, `cachedJget`, `fetchTsCached*` (`marketfetch.mjs`); the chores' 5m hole-fill and
`ARCHIVE_RETAIN_DAYS` = 365 (`archive.mjs`); the smoke test's wiki stub (`pipeline/ci/smoke-test.mjs`).

## Target architecture

One home per side. Pipeline: `marketfetch.mjs` owns the URL, the rounding (`roundAvg`, applied to every row of every
endpoint before any cache write) and `fetchTs`; the stitch is a pure function in `archive-series.mjs`
(`seriesV1(handle, id, step, live)`), fixture-tested, so `fetchTs` stays a thin caller. App: `js/state.js` `API`
and `js/marketfetch.js` own the same mapping without the archive. No consumer changes its call.

## Staged chunks

- **WV1 the parity harness (first, while v1 still answers).** `pipeline/experiments/wiki-v2-parity.mjs`: for a
  fixed sample (the last saved scan's rows, held items, and big tickets ≥10m; size fixed in the header), fetch v1
  `timeseries` at 5m/1h/6h and build `seriesV1` from v2 + archive; diff timestamps and values. Also prints the
  per-item 24h volume under v1 per-item, bulk and `loadAll24hRolling`. Pass: identical rows except buckets the
  archive lacks, counted per step; the fixture snapshot it writes feeds WV2's tests. Spaced like `fetchItemInputs`.
- **WV2 the pipeline adapter.** `API` → v2; `roundAvg`; `fetchTs` → lookback + R-WV-3 assert + `seriesV1`;
  `fetch24hOne` → R-WV-5; the depth-short count on the stats line. Files: `marketfetch.mjs`, `archive-series.mjs`,
  `pipeline/test/` (a v2 fixture test and the step-change throw), README entries. Proof: WV1 re-run shows zero
  diffs outside counted archive holes; `last-report` JSON identical on a saved snapshot.
- **WV3 the app.** `js/state.js` `API`, `js/marketfetch.js` (lookback mapping, rounding, the assert), `js/market.js`
  probe → bulk `/24h`, `js/quote.js` / `js/watch.js` through the shared fetch; smoke-test stub to v2 shapes. Run
  the app (`serve.cmd` + browser); `APP_VERSION` bump.
- **WV4 docs and cleanup.** The `/24h` one-home block (v2 rejects `?id=`), `LIVE_TS6H_BUCKETS`' comment (a parity
  constant, no longer the wiki's cap), every `timestep` mention in docs, README, the BACKLOG line deleted, CHANGELOG.

## Encoding boundary

Encoded: the URL, rounding, step mapping, the step assert, the stitch and its cap. Judgment: none new.

## Bookkeeping

Per chunk: README entry at file creation (WV1's experiment, any new test); `check-imports`, `check-dead-exports`,
`lint-comments` green; PLAN.md "Used ids" at registration; `APP_VERSION` only in WV3 (shared modules untouched in
WV1–WV2: `quotecore.js` sees the same integers).

## Honesty

The parity claim is measured on two bulk endpoints at one moment; WV1 measures the per-item series. The 365-bucket
cap is v1's observed behaviour (verified 2026-08-07 and again 2026-12-06), not a documented contract. The wiki can
change v2's step without notice; R-WV-3 makes that loud, not harmless. The app's shallower 6h read is a known
regression accepted on the lean ruling, not measured for verdict impact.

## Verification

- WV1: the verdict line and sample size are fixed before the first run; output saved under `coffer-reports/`.
- WV2: fixtures pin rounding (x.5 up), the 365 cap, live-over-archive precedence, the step-change throw and the
  short-archive count; WV1 re-run clean; full `run-tests.mjs`.
- WV3: smoke test green on v2 stubs; the app loads and quotes one item in a real browser.
- WV4: `lint-docs` and `lint-plan-refs` green; grep finds no `timestep=` URL outside tests and the parity harness.
