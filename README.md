# The Coffer — OSRS Grand Exchange flipping tool

**Live: https://bensumm.github.io/The-Ledger/**

A self-contained web app for finding and managing OSRS Grand Exchange flips. Vanilla
JS, no build step, no framework, no bundler — plain static files served by GitHub
Pages. Installable as a PWA (works on desktop and iOS home screen), but primary
development is now on desktop.

Every price/margin in the app is **after the 2% GE sell tax** (floored per item,
capped at 5m, none under 50gp). Price convention follows flipper usage: **Buy** =
the instasell price (where you place buy offers), **Sell** = the instabuy price.

## What it does

- **Finder** — ranks flippable items by a budget-aware **rating** (profit/hr × a
  quality dampener blending ROI, liquidity, stability, and turnaround; hover the Risk
  grade for the per-factor breakdown). Stability here is a cheap live-price-vs-guide
  proxy — the full regime-drift check lives on the Trends page. Sortable by rating,
  profit/hr, margin, ROI, or volume. Typing a **search** query reveals *every* mapped
  match — including cheap items (soul rune ~300gp) the browse-mode price floor normally
  hides; those search-only rows show `—` for the rating columns and lean on the quote
  button + star.
- **Trends** — deep per-item analysis. A live "Suggested plan" (instant buy/sell +
  **patient pricing** that sizes a wider-margin offer off the recent 2h range),
  a **regime-shift guard** that warns when a recent price-level jump makes the
  hourly-timing stats unreliable, a plain-language guide-divergence readout
  ("Why this trend?"), 3-month price history, and a collapsible **timing &
  seasonality** section gated on a walk-forward backtest (hourly charts only appear
  when the timing edge is actually proven out-of-sample).
- **Watchlist** — star items to track their live margins each refresh; the same
  starred set is the repo-shared watchlist the pipeline scans. (The old **Signals**
  tab — live cheap-window buy signals — was removed in 0.57.0; Ben didn't use it.)
- **Ledger** — per-item grouped open/closed positions with after-tax realized/unrealized P/L,
  summarized in the "Coffer" header tiles. Item names link to Trends; multi-lot groups expand via a
  chevron; a "P&L by" Day/Week/Month control on the Closed-flips header drives a period strip whose
  buckets click to filter the table by sell date; the manual-entry form is a collapsible section and the
  closed columns are sortable.
- **Fill-data pipeline** — see `pipeline/` (below): captures real GE trades from
  RuneLite to `fills.json` so the tool can eventually calibrate its predictions
  against actual fills.

## Commands

Generated from the `@does` lines by `pipeline/ci/build-registry.mjs --write`.

<!-- registry:commands -->
- `add-manual-fill.mjs` — Injects a trade the logger missed, a personal-use withdraw, a banked basis or a revive
- `analyze-fill-placement.mjs` — Where fills landed in the day's distribution (reach-calibration study)
- `analyze-record.mjs` — Track-record audit, per-flip-niche retro and n-gated candidates (the /analyze engine)
- `backfill-archive.mjs` — Repairs missing archive buckets; --dry-run (first) also prints the archive's depth
- `backup-data.mjs` — Private off-repo backup of the trading record; runs itself when due
- `build-fill-surface.mjs` — Builds the offline fill-surface cache from the archive
- `declare-owned.mjs` — Maintains the owned-item registry (seed, classify, list)
- `declare-reverse-flip.mjs` — Records or advances a declared reverse-flip cycle
- `declare-thesis.mjs` — Records a hold thesis; with --path it gates the held verdict
- `derive-cash.mjs` — Derives idle cash, or re-anchors it to a stated amount
- `dev-server.mjs` — Local dev server for the app
- `ensure-server.mjs` — Checks and starts the local live desk
- `f1-calibrate.mjs` — F1 calibration proposals off outcomes.json; changes nothing
- `join-asym-outcomes.mjs` — Forward-scores the patient (asym) pair's two legs
- `join-crash-entry.mjs` — Replays the crash-entry rules on archived dump events
- `join-entry-placement.mjs` — Registered EPL2 test: does a bid deeper in the daily-low range beat the screen's band bid
- `join-exit-ev.mjs` — Realised-gp backtest of every exit estimator
- `join-exit-placement.mjs` — Registered EPL2b test: today's hard exit gate vs a replayed expected-net policy on archive-replayed pairs
- `join-fade-outcomes.mjs` — Pre-registered scorer behind the watch FADE alert
- `join-fill-model.mjs` — Registered EPL2d test: an hourly fill model vs the strict and touch rules on resting offers
- `join-outcomes.mjs` — Rebuilds outcomes.json: campaigns, fill times, bands
- `join-reach-basis.mjs` — Forward-scores the recent-3 and full-window reach bases
- `join-reach-outcomes.mjs` — Forward-scores the co-logged exit estimators per side, class and regime
- `join-reverse-placement.mjs` — Registered EPL2c test: relative reverse-flip timing vs the lane's rule, basket-adjusted
- `join-window-clears.mjs` — Joins logged window-clear ask rungs to fills
- `monitor-offers.mjs` — Open offers and recent fills straight from the live log
- `quote-items.mjs` — Market read for named items, or for held positions
- `read-book.mjs` — Capital dashboard and tranche sizer (the /book engine)
- `read-buy-limits.mjs` — 4h buy limit used, left and reset time; no args = everything bought in the last 4h
- `read-daemons.mjs` — Daemon health table
- `read-exit-surface.mjs` — Reach surface p(ask, H) as an ask band or a time to clear
- `read-rows.mjs` — Prints rows from the last saved screen/quote/watch report, no fetch
- `read-schedule.mjs` — Time-sorted buy/sell window agenda (the /schedule engine)
- `read-trajectory.mjs` — Per-day low/high table, floor/ceiling slope and a projected next-day band
- `read-watchlist.mjs` — The watchlist's own table
- `read-window-range.mjs` — Time-of-day range read: reach of a bid/ask in an hour window, exit pricing, hourly grid
- `reconcile-reverse-flip.mjs` — Prints (never runs) the banked-backfill command for a keep sold first
- `report-archive-gate.mjs` — Does the local archive reproduce the reach gate's verdicts?
- `report-retro.mjs` — Suggestion-to-fill retro-join report per flip-niche and path
- `run-loop.mjs` — Multiplexes the watch pass and the scan from one /loop; refreshes the book locally, never pushes
- `screen-flip-niches.mjs` — Opportunity screen: rated tables per flip-niche (the /scan engine)
- `set-scan-analysis.mjs` — Attaches a judgment blurb to the published screen.json
- `sync-fills.mjs` — Rebuilds fills/positions/offers from the RuneLite logs; local and zero-git
- `trigger-alerts.mjs` — Emits market alert events as JSON lines
- `verify-pick.mjs` — One verdict line per pick: fresh trio at your bid and ask, print age, break-even, buy limit
- `watch-log.mjs` — Local log-watcher daemon
- `watch-positions.mjs` — Adaptive live monitor of positions and offers
<!-- /registry:commands -->

## Files

One line per file; `git ls-files` is the truth, this is the purpose index. A module's header owns its design and caveats; history is in git and `CHANGELOG.md`.

- `index.html` — the app shell (markup only)
- `styles.css` — all styles
- `manifest.json`, `icon-180.png`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png` — PWA manifest and icons
- `js/state.js` — the one exported `STATE` object (all shared mutable state), constants, persistence, diagnostics, `APP_VERSION`
- `js/money-math.js` — the tax/margin/bond math: `tax()`, `netMargin`, `netMarginQty`, the one bond exception (`BOND_ID`/`isBond`/`bondFee`: tax-free, 10%-of-guide retrade fee), `clamp`, `now`; node and app import it
- `js/money-format.js` — gp/number display formatting (`fmt*`, `parseGp`, `grade`), plus `fmtHourRange`, which labels a window in both local and UK hours
- `js/charts-static.js` — fixed-size inline SVG `svgLine`/`svgBars` (Trends seasonality charts, quote sparkline)
- `js/charts-interactive.js` — `createChart(container, opts)`: the reusable pan/zoom/hover SVG chart; consumed by `trends.js` (recent movement, price history, diurnal timing, forecast cone)
- `js/marketfetch.js` — the browser fetch layer: one timeout-guarded `jget` and one cached series/24h store
- `js/market.js` — price/guide fetch and Finder scoring (bond-aware margin); `vol24Of(id)` is the ONE reader of `STATE.VOL24` (absent id in a present `/24h` map = traded zero; null = map unusable)
- `js/trends.js` — the Trends view: archive + seasonal analysis, regime/patient/backtest, diurnal timing, forecast cone
- `js/trendcore.js` — DOM-free Trends analytics (seasonal decomposition, `backtestPlan`, `patientTargets`, `bestWindow`/`median`)
- `js/quotecore.js` — DOM-free quote model and canonical market-table cells (`computeQuote`/`regimeDrift`/`quoteCells`), shared byte-for-byte with the node scripts; also `breakEven`, `recentDirection`, the one quantile/`median` home, `grossFromNet` (exact sell-side inverse of `tax()`; fallback gross recovery, bond-blind)
- `js/forward-reach.mjs` — forward-scoring primitives over the 1h archive (`touchedAt`, `reachedWithin`, `maxHighWithin`, `covers`, `readableCut`, end-of-window bails; unresolved windows are dropped, never misses); shared by `join-asym-outcomes`, `join-reach-outcomes`, `reach-surface` ONLY (`join-reach-basis.mjs` and `printed-at.mjs` walk on their own, so a fix here does not reach them); `pipeline/lib/market/forward-reach.mjs` is a re-export shim
- `js/reach-surface.mjs` — `buildReachSurface`/`surfaceProb`/`surfaceShape`: the empirical p(ask, H) surface for one item from its 1h archive; reach bounds fill from above as a working bound, never a theorem
- `js/exit-ev.mjs` — turns a reach surface into a price: `evCurve`, `askStar` (argmax over a plateau, shown as a band), `askForHorizon` (test-only), `horizonForAsk`; `askStar` LOST the realized-gp backtest (`join-exit-ev.mjs`), so never price an offer off it; consumed by `read-exit-surface.mjs`
- `js/windowread.mjs` — pure window-range/reach math shared by the CLIs and the app: `windowStats`, `hourProfile`/`deriveDiurnalRange`, `diurnalTimedLap`, `windowReliability`, `askExitRead`/`reachMargin`/`reachMarginTrigger`, `avgBoundRead`, `softBuyRead`, `floorCeilingTrack`, `trajectoryRead`, `computeReality`, `asymPair`, `demandPressure`/`reachableBand`; dependency-free leaf (callers inject formatters)
- `js/forecast.mjs` — the pure 12h/24h diurnal+trend forecast over an `hourProfile`, plus `driftAdjustedExit`, `driftExitFrom` and `oscillationVsKnife` (no production caller; its leg-count label depends on window length, see its header)
- `js/validate.mjs` — validator registry `(ctx) -> {status: pass|caution|reject}` (`reachValidator`, `floorValidator`/`durableFloorRead`, `trajectoryValidator`, `limitValidator`, `dipPostureValidator`, `runValidators` gate vs inform); app-imported via `trends.js`, so a change needs the smoke test and the `APP_VERSION` rule
- `js/termstructure.mjs` — pure multi-day term structure over a daily-mid series (`termStructure`, durable floor/ceiling, `classifyTrajectory`, `basePosition`); not app-imported
- `js/valuescreen.mjs` — gate/rank/tier math for the `--mode value` flip-niche (`valueRanges`/`valueScore`/`deployUnits`/`valueGate`/`valueTier`); imports only `tax`
- `js/desk-cadence.mjs` — the one home of `REFILL_WINDOWS_PER_DAY` (6) and `ACTIONABLE_WINDOWS_PER_DAY` (2); a zero-import leaf; moving the second invalidates `MIN_GPD`'s calibration
- `js/reverseflip.mjs` — gate/edge math for `--mode reverse` (`invertedRegimeGate`, `reverseFlipEdge`, `reverseFlipGate`, thin-big-ticket guards, cycle-state notes); no fetch/fs
- `js/held-item-strategy.mjs` — pure path engine for held items (`enumeratePaths`, `weighPaths`); decision support, never an alert input
- `js/flip-niches.mjs` — the declarative flip-niche registry (band/churn/scalp/value/reverse specs) that `gatecandidates.mjs` reads instead of branching on name; `validateNicheSpec` + `flip-niches.test.mjs` are the conformance suite; `admitMinNet`/`belowAdmitNet` is the per-flip-niche floor on the displayed net (`null` opts out)
- `js/estimators.mjs` — barrel re-exporting `js/estimators/` (the P(fill)/time-to-flip estimators, `estimatePair` reconciliation price, sell-model registry); `js/rating.mjs` — screen desirability rating and letter grade
- `js/estimators/families.mjs`, `pair.mjs`, `reach.mjs`, `cells.mjs`, `sell-models/index.mjs`, `sell-models/reach-fold.mjs` — the split estimator core: per-thesis estimators, `estimatePair`, reach-relief helpers, render/shadow cells, the swappable sell-top models
- `js/quote.js` — browser orchestrator for the standard quote table
- `js/fillslog.js` — File System Access API writer for `coffer-manual.log` and tombstones
- `js/github.js` — mobile GitHub-as-backend writes (fine-grained PAT in localStorage; `mobile-fills.log`, `watchlist.json`)
- `js/table.js` — reusable sortable-table helper (sort state persisted under `sort:<name>`); Finder and Watchlist use it
- `js/ui.js` — Finder/Watchlist/Coffer/Scan rendering and the `renderAll` coordinator; stamps the published pipeline version and scan time
- `js/ledger.js` — Ledger view and fills-write cluster (manual entries, positions.json auto-populate, freshness and GitHub-sync panels)
- `js/ledgercore.js` — pure `periodKey`/`groupTrades` bucketing, node-importable
- `js/watch.js` — the Watch tab (held positions, active offers, today's fills; verdicts from `momVerdict`/`offerVerdict`; notes persist under `watchnote:<id>`)
- `js/watchcore.js` — pure Watch-tab derivations (stripe family, alert count, `capitalSplit`, and the `--brief` book format `briefDot`/`briefLine`/`briefBook`, which is script-owned)
- `js/backup.js` — export/import
- `js/main.js` — entry point: event wiring and init, loaded as `<script type="module">`
- `fills.json` — raw real-trade event stream synced from RuneLite; `positions.json` is FIFO-reconstructed from it (the app fetches the derived file, not this one). Only `sync-fills.mjs` writes it
- `mobile-fills.log` — tracked append-only source log the app appends mobile GE trades to (slot 9) via the GitHub contents API; read by `sync-fills.mjs` (`FILLS-PIPELINE.md` §13)
- `positions.json` — derived from `fills.json`; buckets `closed`, `open`, `unmatched`, `awaitingRebuy` (a `keep` sold, not yet rebought; `beRebuy` is its break-even; `FILLS-PIPELINE.md` §5.1a), `settled` (aged-out short closed at breakeven, no `closed` row, deterministic `settledTs`); the app auto-populates its Ledger/Coffer from it
- `offers.json` — tracked flat snapshot of the live GE offer slots (`placedTs` is the nullable offer-episode start; `FILLS-PIPELINE.md` §14.2); written by `sync-fills.mjs`/`watch-log.mjs`, polled by the localhost Watch tab, read by `quote-items.mjs --positions` via `readOffersSnapshot`
- `.capital-state.json` — gitignored local cash anchor `{cashGp, statedAt}` written by `derive-cash.mjs`; `derive-cash-tiers.mjs` runs it forward into `availableCash <= deployablePool <= liquidCapital` (read by watch SUMMARY, `run-loop.mjs`'s scan gate, the value `--capital` default); never a verdict or alert input
- `heartbeat.json` — gitignored local liveness pulse `watch-log.mjs` writes every ~30s (zero git); the localhost app (`js/ledger.js` `fetchHeartbeat`) shows "watcher down?" when it is older than 90s, independent of fills
- `cycle-watch.json` — gitignored repo-root runtime state of `watch-positions.mjs --cycle` only (per-item drift-adjusted trough/peak prior, realized min/max, calibration triples); logic in `pipeline/lib/timing/cyclewatch.mjs`; inform-only
- `watchlist.json` — tracked array of item ids; the app unions it with local `STATE.watchlist` and rewrites the WHOLE file as bare ids on every star-click (`js/github.js`), so no metadata can live here; a permission and priority set that `screen-flip-niches.mjs` always scans
- `watchlist-meta.json` — tracked id-keyed role sidecar `{why: target|hold|universe|probe, note?, addedTs?, level?}`; read only by `pipeline/lib/config/watchlist.mjs`, never changes membership, bad or absent reads as `universe`; pipeline-only, not in the `--publish` add-list
- `alerts.json` — tracked named price alerts `{itemId, direction, price, note?}` read by `trigger-alerts.mjs`; ships empty
- `hold-thesis.json` — tracked agent-written declared hold plans `{id, exitPrice, tripwire, horizon, window, path, enteredUnder, ts, reverseFlip?}` (`declare-thesis.mjs set`; 14-day TTL); `convictionGate` silences UNDERWATER/CUT/LIST-TO-CLEAR while live is above the tripwire; ships `[]`
- `bid-thesis.json` — tracked agent-written declared deep resting-bid intent `{id, side, note, ts}` (`declare-thesis.mjs bid`/`bid-clear`; 14-day TTL); silences only the stale-bid flag; ships `[]`
- `own-picks.json` — tracked hand-edited `{picks:[{itemId, from, to, note}]}` (epoch s); `retroJoin` reports a buy first filled in a pick as `ownPick`, outside every flip-niche's numbers
- `owned-items.json` — tracked owned-item registry `{_doc, items, pendingClassification?}` (written by `declare-owned.mjs`; live qty is recomputed off `fills.json`, never stored); `classification: keep` is the reverse-flip pool; the COMMITTED copy ships empty and the populated local copy is held out of git with `git update-index --skip-worktree owned-items.json` (never commit it; to change the schema clear the flag, edit the empty shape, commit, re-set it)
- `reverse-flip-state.json` — tracked declared reverse-flip cycle store (`state` holding, awaiting-rebuy, rebuy-armed; `declare-reverse-flip.mjs`; 30-day TTL; ships `[]`); scheduling bookkeeping, not ownership truth
- `ignored-items.json` — tracked quarantine `{_doc, items, greenlisted}`: items dropped from derived merch views while their raw events stay in `fills.json`; a `greenlisted` entry (id, price +-3%, ts +-6h) surfaces one transaction as a real flip; read by `pipeline/lib/ignored.mjs`; the app's Ignore tab edits `items` via the GitHub API but never applies the filter
- `pipeline/pipeline-config.json` — OPTIONAL, absent by default: pipeline-wide defaults (`mode`, `volSource`, `sellModel`, `phaseRescue`) in the middle of `compose.mjs` `resolve()` (CLI flag > this file > fallback); do not commit one just to have it
- `suggestions.jsonl` — tracked append-only ledger of every emitted recommendation (`suggestlog.mjs`; the header there is the one home of the lean-field schema and data caveats; bounded to the current month, completed months roll out via `rotateLedger`); also holds per-niche admission-exclusion aggregate lines that carry no `itemId`
- `pipeline/suggestions-archive/` — gitignored completed-month `suggestions-YYYY-MM.jsonl` (read with the active file via `readSuggestionLines`, which every full-history reader must use); not committed or published (size), so rolled months exist on one disk only
- `screen.json` — the published opportunity screen the Scan tab renders (`screen-flip-niches.mjs`, published to the repo root by default; `--no-publish` opts out; file write only, never a commit): rows `{id, cells}`, a pre-rendered `html` per flip-niche, an optional `analysis` blurb set by `set-scan-analysis.mjs`
- `PLAN.md` — executor rules and the shipped-sha table rule 9 checks; `CHANGELOG.md` — shipped changes and why; `CLAUDE.md` — operating instructions; `LICENSE`
- `.gitattributes` — EOL normalization (text sources `eol=lf`, `*.cmd` `eol=crlf`, `*.png` binary); `.gitignore`
- `serve.cmd` — local dev server (ES modules need HTTP) that also starts the `watch-log.mjs` daemon; `watch-log.cmd` — the log watcher alone
- `.github/workflows/checks.yml` — CI: the offline `checks` job and the headless `smoke` job
- `.claude/settings.json` — project Claude Code settings (wires the pre-Bash hook); `.claude/hooks/warn-truncated-pipeline.mjs` — PreToolUse guard warning on blind `head`/`tail` of pipeline output
- `.claude/skills/{analyze,book,cleanup,morning,overnight,positions,scan,schedule,ship}/SKILL.md` — the nine project skills (`/ship` is this project's, not the built-in); `lint-skills.mjs` governs them, `docs/SKILL-TRIAGE.md` records which prose is encoded
- `plans/PLAN-ADAPTIVE-LOOP.md`, `PLAN-BIG-TICKET.md`, `PLAN-ENTRY-PLACEMENT.md`, `PLAN-EXIT-PACE.md`, `PLAN-LEAN.md` — the active plans; a plan is deleted (leftovers to `docs/BACKLOG.md`) when its last chunk ships (`docs/PLANNING.md`); `lint-plan-lifecycle.mjs` flags docs past fold-in
- `docs/PLANNING.md` — planning process; `docs/ARCHITECTURE.md` — system shape and invariants, each marked guard-enforced (named CI guard) or judgment, references guarded by `lint-arch.mjs` (E7)
- `docs/FLOW.md` — how a price, trade, suggestion or verdict moves through the two runtimes; `docs/MARKET-ANALYSIS.md` — market-read doctrine, each rule a pointer to the owning module header
- `docs/GLOSSARY.md` — the ONE home of term and codename definitions (file refs guarded by `lint-arch.mjs`); `docs/LORE.md` — history and superseded approaches, nothing load-bearing
- `docs/SKILL-TRIAGE.md` — ENCODE / KEEP-AS-JUDGMENT / RETIRE triage of skill prose, hand-maintained; `docs/BACKLOG.md` — open items with no plan, plus the measured "do not rebuild" list; `docs/SIGNAL-AUDIT.md` — read-only 2026-07-22 audit of every computed signal
- `pipeline/FILLS-PIPELINE.md` — fill-pipeline design and operations; `pipeline/MONITORING.md` — live-monitoring routine
- `pipeline/.guide-history.jsonl` — tracked change-only GE guide observations `{ts,id,name,guide,prev}` appended by `watch-positions.mjs` (kept outside `.cache/` so pruning never touches it; commit it periodically, `sync-fills.mjs` does not); consumed by `guideanchor.mjs` (premise dead, `docs/BACKLOG.md`)
- `pipeline/.market-archive.sqlite` (+ `-wal`/`-shm`) — gitignored machine-local append-forever SQLite archive of raw `/1h`+`/5m` observations (`pipeline/lib/market/archive.mjs`; outside `.cache/` on purpose, the only route to broad intraday history); never committed
- `pipeline/.cache/` — gitignored disposable scratch: market caches, `mapping.cache.json`, `.alerts-state.json`, `fetch/` URL cache, `outcomes-daily/`, `session-thesis.json` (`declare-thesis.mjs` writes, watch reads), `watch-state.json` (watch cross-pass memory), `daemon-state.json` (daemon manager; distinct from `heartbeat.json`), `guide-series/`, `fill-model.json`, `last-weekly-report`, `edge-map-panel.jsonl`
- `pipeline/.cache/last-report/<kind>.json` — compact-JSON last run of each market-read CLI (`{kind, generatedAt, reports}`; kinds screen, quote, watch, watchlist, exit-surface), written by `writeLastReport` (`pipeline/lib/render/cli.mjs`), read by agents and `read-rows.mjs`; the screen dump is the FULL set; not written on every run, so check `generatedAt`
- `pipeline/.cache/fill-surface.json` — gitignored derived `coffer-fill-surface/1` ask-fill lookup built by `build-fill-surface.mjs`, read by `fill-surface.mjs` `loadSurface`/`askAtFillRate`; quote `windowSpread`/`byWindow` beside `ci` (the item bootstrap alone understates uncertainty); absent means `askAtFillRate` refuses with `no-surface`
- `pipeline/test/fixtures/replay/snapshot.json`, `golden.json` — tracked synthetic market state and the per-flip-niche funnel `runReplay` must reproduce; regenerate with `node pipeline/test/replay.test.mjs --update` and hand-review the diff
- `pipeline/test/fixtures/reach-surface.json` — frozen 1h/5m archive slices behind `reach-surface.test.mjs` and `exit-ev.test.mjs` (they assert properties of this data too: read a failure as "check the fixture era" first; regenerate if the era stops being representative)
- `pipeline/test/fixtures/placement-item-day.json` — two frozen 1h days of one item (`placement.test.mjs`); `diurnal-recency-replay.json` — frozen diurnal-recency replay input
- `pipeline/` — RuneLite fill-data pipeline and node analysis scripts; not served by Pages. Top level holds only subdirectories: `commands/` (workflow CLIs you run), `ci/` (guards and test runner), `lib/` (imported-only libraries in concept subdirectories `render/ thesis/ reconstruct/ timing/ market/ signal/ capital/ config/ loop/`, plus root helpers), `daemons/`, `probes/`, `experiments/`, `test/` (all `*.test.mjs` plus `fixtures/`); scripts import `js/quotecore.js` so their tables match the app
- `pipeline/commands/sync-fills.mjs` — parses the RuneLite exchange logs into `fills.json`/`positions.json`/`offers.json` (exported `regenerate()`); the default run is LOCAL and zero-git, `--publish` is the on-request commit + push that also fetches phone trades
- `pipeline/commands/watch-log.mjs` — local daemon: `fs.watch` the exchange-logger dir and `regenerate()` on change (~10s debounce, zero git), writes `heartbeat.json` every ~30s; started by `watch-log.cmd`/`serve.cmd` (`FILLS-PIPELINE.md` §14)
- `pipeline/commands/dev-server.mjs` — local HTTP server launched by `serve.cmd`; serves the repo root and exposes one localhost-only `POST /api/scan` that runs `screen-flip-niches.mjs --mode all --publish` (single-flight, zero git)
- `pipeline/commands/ensure-server.mjs` — liveness check for the local desk (stale `heartbeat.json` or no `:8000` answer spawns `serve.cmd` detached); `/morning` runs it first; not a supervisor
- `pipeline/commands/add-manual-fill.mjs` — injects, tombstones (`--type withdraw`, `REMOVE`), banks or revives (`--revive`) a manual fill in `coffer-manual.log`; never edits RuneLite's log
- `pipeline/commands/quote-items.mjs` — the canonical per-item and `--positions` market table (shared `item-context` chain, so it agrees with `watch-positions`); the retired pressure-exit flag errors loudly in all three market CLIs (`pipeline/test/retired-flag.test.mjs`); appends the inform-only reverse-flip pending block
- `pipeline/commands/screen-flip-niches.mjs` — the opportunity screen, one rated table per flip-niche; `--verbose` is the winners view (positive displayed net; held and watchlist rows exempt), `--full` the debugging view with drop accounting; the `last-report/screen.json` dump is identical under all views; opt-in `--archive-regime` reads the 6h regime from the local archive, refuses `--publish`, and stamps `archiveRegime:true` in the ledger (exclude those rows from F1)
- `pipeline/commands/watch-positions.mjs` — adaptive live position/offer monitor (cross-pass memory in `watch-state.json`); owns the `FADE` alert (`reachMarginTrigger`, or `hoursUnderProfile >= FADE_MIN_HOURS`), the CUT magnitude clause (`cutGapClause`), the `.guide-history.jsonl` writer and the passive archive snapshot; output contract `pipeline/MONITORING.md`
- `pipeline/commands/monitor-offers.mjs` — read-only log-state snapshot (open offers, recent fills, held lots); applies `REMOVE` tombstones and the merch quarantine by default (`--all` shows the raw log)
- `pipeline/commands/run-loop.mjs` — multi-action `/loop` driver: watch pass and scan on independent cadences, scan gated on `deployablePool >= --min-idle`, a zero-git local sync rides with each watch pass (`--no-sync` opts out), prints a `next due:` footer then LAST the `# pace:` line (tier + next wake, or STOP + restart) from `lib/loop/tick.mjs`; `--status` is the auto-start check, `--mute`/`--unmute`; gitignored `.cache/loop-state.json` (stamps, recommendation, book snapshot, mute) and `.cache/loop-ticks.jsonl` (a row a tick); never pushes
- `pipeline/commands/declare-thesis.mjs` — sole writer of `.cache/session-thesis.json` and (with `--path`) of `hold-thesis.json`; `set` takes `--tripwire`/`--exit`/`--window`/`--until`, refuses a `--path` entry with no tripwire and no date unless `--no-tripwire`; `bid`/`bid-clear` write `bid-thesis.json`; `list`
- `pipeline/commands/declare-owned.mjs` — sole agent-writer of `owned-items.json` (`seed`, `classify`, `list`); `COFFER_OWNED_PATH`/`COFFER_FILLS_PATH` env overrides are for the round-trip test only
- `pipeline/commands/declare-reverse-flip.mjs` — sole agent-writer of `reverse-flip-state.json` (`set`, `advance`, `clear`, `list`; `beRebuy = soldEach - tax(soldEach)`); `COFFER_REVERSE_FLIP_PATH` is for tests only
- `pipeline/commands/reconcile-reverse-flip.mjs` — read-only advisory that PRINTS the `add-manual-fill.mjs --type banked` command (price = `seedBasis`, time = `seedTs`, the acquisition time, not the sell time) for a declared sold-first item
- `pipeline/commands/derive-cash.mjs` — bare derives idle cash from the anchor; `<amount>` overwrites the anchor
- `pipeline/commands/verify-pick.mjs` — named FAIL rules over `read-window-range.mjs --json` plus a full-day read, one verdict line per `item@bid:ask[@flip-niche]`; `--scan [N]` checks the last screen dump's digest and lane rows
- `pipeline/commands/read-window-range.mjs` — time-of-day range read: bid/ask reach and placement in an hour window, `--profile` diurnal dip/peak, `--trajectory`/`--lookback`, `--hourly [--days N]`, `--pressure`, `--json`; descriptive and inform-only; `fold:` line reuses `estimatePair`
- `pipeline/commands/read-trajectory.mjs` — one-word preset that re-execs `read-window-range.mjs --trajectory`
- `pipeline/commands/read-buy-limits.mjs` — buy-limit read (limit, bought this 4h window, remaining, when it frees) off `fills.json` and the mapping; no market fetch
- `pipeline/commands/read-book.mjs` — the `/book` dashboard (slots, capital split, per-lot P&L, `--size` tranche sizer, `--lots`); impure shell over `book-model.mjs`; free slots are a log-derived upper bound
- `pipeline/commands/read-schedule.mjs` — the buy/sell window agenda behind `/schedule`: up to 4 rows per item (primary and secondary dip and peak), Level routed through `deriveDiurnalRange`; modes `-c` (default), `-w`, `--audit`; unions `RF` rows from `reverse-flip-state.json`; `buildAgenda` is imported by `run-loop.mjs`
- `pipeline/commands/read-watchlist.mjs` — the watchlist's own table from the shared row builder; writes nothing to `suggestions.jsonl`; two known divergences from the scan: no `--archive-regime`, no `--vol-source` resolution; every row is `(thin)`; `--json` shape differs from the dump shape
- `pipeline/commands/read-rows.mjs` — prints rows from the last saved screen/quote/watch report (no fetch); `--drops`, `--digest`, `--list`, `--notes`
- `pipeline/commands/read-daemons.mjs` — fleet status table from `manager.status()`
- `pipeline/commands/read-exit-surface.mjs` — prints the reach surface as a price band, a delta-EV column, and the delay-cost crossover; refusals carry no price; inform-only, writes only `last-report/exit-surface.json`; `askStar` LOST its backtest (`join-exit-ev.mjs`), so this is description only
- `pipeline/commands/trigger-alerts.mjs` — push-notification trigger engine (N1): detects events from `alerts.json` and emits structured lines; delivery-agnostic; exports `positionSignal`/`quietSuppresses`
- `pipeline/commands/backup-data.mjs` — private off-repo copy of the trading record (`--dest`, `$COFFER_BACKUP_DIR`, else `<home>/The-Ledger-backup`), stamps `.cache/last-backup`, `--status`; zero git, zero network; run by `chores.mjs` when due
- `pipeline/commands/backfill-archive.mjs` — deliberate hole-repair job for the market archive (routine paths are capped)
- `pipeline/commands/build-fill-surface.mjs` — offline builder of `pipeline/.cache/fill-surface.json` (`pipeline/test/fill-surface.test.mjs`)
- `pipeline/commands/set-scan-analysis.mjs` — patches or `--clear`s the `analysis` field of repo-root `screen.json`; trusted input only, the app renders it as raw HTML
- `pipeline/commands/report-archive-gate.mjs` — read-only: runs `reachValidator` per item on the live 1h series and the same span from the archive; 1h is byte-identical archive-vs-live, so the powered test is the derived 6h grain
- `pipeline/commands/report-retro.mjs` — per-niche and per-path outcome accounting over the retro-join (`--json`)
- `pipeline/commands/analyze-record.mjs` — read-only whole-history audit, retro rollup and tuning candidates (`/analyze`)
- `pipeline/commands/analyze-fill-placement.mjs` — read-only AC1/AC2 calibration of reach and placement against fills (`--json`)
- `pipeline/commands/f1-calibrate.mjs` — F1 calibration query over `outcomes.json`; read-only
- `pipeline/commands/join-outcomes.mjs` — rebuilds the per-offer story (`outcomes.json`, gitignored, schema v3: point-in-time `liqClass`) from fills, suggestions and archive; `--report` prints the F1 gate progress and stamps `.cache/last-weekly-report`, `--weekly-due` prints `weekly-due: yes|no`; several minutes, networked
- `pipeline/commands/join-window-clears.mjs` — WC2 fill attribution for logged `windowExit` records against reconstructed sell campaigns
- `pipeline/commands/join-asym-outcomes.mjs` — forward-measures the asym pair (deep bid touched, then high ask reached): the displayed pair is far more optimistic than measured, worst on big-ticket; touched/reached is not filled, every rate bounds a real offer from above; gates nothing
- `pipeline/commands/join-reach-outcomes.mjs` — forward-scores the co-logged exit estimators against the ARCHIVE (the realized sell is circular); reach is monotone in the ask, so it DESCRIBES and cannot rank: read the matched tables, compare on the gap column, name the horizon (pressure's sign flips between H=6 and H=96); gates nothing
- `pipeline/commands/join-reach-basis.mjs` — settles the digest's recent-3 vs full-window ask-reach basis: the pre-registered don't-build branch fired (both bases lose to never-gate at equal costs; shipped basis optimal only for cost ratio r roughly 1.29 to 1.76); primary is r*, not accuracy; code unchanged; `joinreachbasis.test.mjs`
- `pipeline/commands/join-exit-ev.mjs` — decisive policy backtest of the reach surface: the pre-registered null branch fired (`askStar` does not beat the best incumbent; `asym` and `reachFold` tie), so the surface is description only; opens with an acceptance check of recomputed asks against logged ones, and nothing is nominated for retirement on a gap under that noise
- `pipeline/commands/join-fade-outcomes.mjs` — HF1 pre-registered measurement for the FADE alert's hours half: `hoursUnderProfile >= k` beats the 2h-momentum breakdown replay only where a missed fade costs about 3x a false alarm (r* about 2.6-3.0), loses at r <= 2, weakest on big-ticket; `FADE_MIN_HOURS` = 4 (largest CI-supported k); the `reachMarginTrigger` composite ships on doctrine, not this number; archive highs are smoothed, so day-level warning only; quote M(r)/r*, never a raw rate; `fade-outcomes.test.mjs`
- `pipeline/commands/join-crash-entry.mjs` — CRX2 scorer of crash-entry rules on dump events from the 1h archive; read its verdict line first (no rule beat never buying), every fill an upper bound
- `pipeline/commands/join-{entry,exit,reverse}-placement.mjs`, `join-fill-model.mjs` — EPL2/2b/2c/2d placement studies on the `placement.mjs` harness, each with a `FROZEN-AT` sha (a real-archive run refuses unless its files match) and a `--selftest` run in CI; `join-fill-model.mjs --write` stores `.cache/fill-model.json`
- `pipeline/lib/capital/book-model.mjs` — pure aggregation for `/book` (GE slots, working/parked/idle split, per-lot P&L, tranche sizer, `buildReverseFlipPending`); `read-book.mjs` is the impure shell
- `pipeline/lib/capital/capital-utilization.mjs` — idle-capital and slow-fill analytics (PLAN-YIELD #3)
- `pipeline/lib/capital/cash-anchor.mjs` — persists the cash anchor `{cashGp, statedAt}` to `.capital-state.json`
- `pipeline/lib/capital/derive-cash-tiers.mjs` — derives idle cash forward from the anchor and the log into `availableCash <= deployablePool <= liquidCapital` (`loadDerivedCash`); never fetches, the caller supplies the `marketRef` that classifies deep vs committed bids
- `pipeline/lib/capital/freed-capital.mjs` — pure freed-capital detector for the watch loop (surface-only)
- `pipeline/lib/capital/limits.mjs` — pure GE buy-limit window math (`read-buy-limits.mjs` is its CLI)
- `pipeline/lib/capital/ownedledger.mjs` — owned-item registry store and the pure owned-qty fold (`computeOwnedQty`, `keepIds`, `keepMisclassificationRisks`)
- `pipeline/lib/config/chores.mjs` — `dueChores`/`runChores`: recurring upkeep the tool tracks itself (runs `backup-data.mjs` when due, announces stale outcomes after a local sync); `COFFER_NO_CHORES` opts out
- `pipeline/lib/config/watchlist.mjs` — the ONE reader of `watchlist.json` + `watchlist-meta.json` (`loadWatchlistIds`/`Entries`/`Names`, options `{map, root, tolerant}`); a bad file degrades to empty, an object entry throws `WatchlistFormatError` unless `tolerant` (then one stdout banner per process)
- `pipeline/lib/ignored.mjs` — the merch-book quarantine reader/matcher for `ignored-items.json` (a view filter, never a deletion)
- `pipeline/lib/loop/pace.mjs` — the adaptive-loop pacing decision: pure `pace(bookState)` over the ACTIVE/GLANCE/DEEP/DRY/IDLE ladder and `loopPresumedDead`; recommends only, imports nothing, `startable` (real exposure) is the auto-start predicate; consumed by `run-loop.mjs` via `tick.mjs`
- `pipeline/lib/loop/tick.mjs` — run-loop's pace glue: `watchPaceBlock` (the `pace` block watch-positions writes into `last-report/watch.json`), `paceTick` (book + block + loop-state → recommendation, next state, `# pace:` line), `muteState`, `loopStatus`; recommends only
- `pipeline/lib/market/archive-series.mjs` — reads per-item series from the local archive in the shape the estimators consume (`sixHourReader`/`archive6h`, behind the opt-in `--archive-regime`)
- `pipeline/lib/market/archive.mjs` — the Tier-1 SQLite market archive wrapper (`node:sqlite`); the producer of `.market-archive.sqlite`
- `pipeline/lib/market/compose.mjs` — pipeline composition resolver (`resolve()`: CLI flag > `pipeline-config.json` > fallback)
- `pipeline/lib/market/crash-entry.mjs` — per-item dump events, entry rules and fill/exit simulators over 1h series (`join-crash-entry.mjs` scores them)
- `pipeline/lib/market/expectedfill.mjs` — the placement harness round trip with fills counted as probabilities (EF1)
- `pipeline/lib/market/fill-surface.mjs` — keying/feature layer and inversion (`loadSurface`, `askAtFillRate`, `itemFeaturesFromSeries`) of the measured ask-fill surface
- `pipeline/lib/market/fillmodel.mjs` — pure EPL2d fill model: chance real trades in an hour reached a level beyond that hour's average
- `pipeline/lib/market/forward-reach.mjs` — one-line re-export shim of `js/forward-reach.mjs`
- `pipeline/lib/market/guideanchor.mjs` — YP1 guide re-anchor model fed by `.guide-history.jsonl` (premise dead for new data: `docs/BACKLOG.md`)
- `pipeline/lib/market/hourly-lmh.mjs` — pure per-local-hour LOW/MID/HIGH grid and `askReachDecay` behind `read-window-range.mjs --hourly` (the hourly drift slope was deleted)
- `pipeline/lib/market/item-context.mjs` — the item context chain and the ONE shared held-verdict renderer (`renderHeldVerdict`, `pathsStage`), so `quote-items --positions` cannot disagree with `watch-positions`
- `pipeline/lib/market/marketfetch.mjs` — the ONE node-side fetch layer (timeout-guarded, disk-cached, `loadMapping`/`loadAllLatest`/`loadAll24hRolling`/`loadBands`/`loadDaily`)
- `pipeline/lib/market/placement.mjs` — shared placement harness (EPL2a) for the `join-*-placement` studies
- `pipeline/lib/market/printed-at.mjs` — AB1 atom of the ask-fill surface (`printedAt`, tristate); its own walk, separate from `js/forward-reach.mjs`
- `pipeline/lib/market/probes.mjs` — probe-module loader and stage-keyed runner (PM1)
- `pipeline/lib/market/warm-term-structure.mjs` — builds a warm multi-week term structure from a fresh 1h `/timeseries`
- `pipeline/lib/paths.mjs` — `REPO_DIR` (a worktree resolves to itself, so a bare sync never writes another checkout's book) and shared path constants
- `pipeline/lib/reconstruct/campaigns.mjs` — shared sell/buy campaign reconstruction (WC2), used by `join-outcomes.mjs` and `join-window-clears.mjs`
- `pipeline/lib/reconstruct/fill-placement.mjs` — pure calibration core of `analyze-fill-placement.mjs`
- `pipeline/lib/reconstruct/logblind.mjs` — restart-blindness detector for the monitor and watch headers (LH2)
- `pipeline/lib/reconstruct/offers.mjs` — shared exchange-log reader: raw lines, parsed rows, `activeOffers` (each slot's current state picked by wall-clock), `readOffersSnapshot`
- `pipeline/lib/reconstruct/positions.mjs` — the ONE reader of open lots from `positions.json`
- `pipeline/lib/reconstruct/reconstruct.mjs` — shared FIFO reconstruction extracted from `sync-fills.mjs` (`buildTombstonedEvents`, matching, awaitingRebuy/settled); read `FILLS-PIPELINE.md` §5.1 before editing
- `pipeline/lib/reconstruct/sync-invoke.mjs` — the ONE home of the "always sync first" invocation (`runLocalSync`) the market-read scripts call
- `pipeline/lib/render/analyze.mjs` — pure analysis core (dataset audit and tuning candidates) behind `analyze-record.mjs`
- `pipeline/lib/render/cli.mjs` — shared arg/format helpers and `writeLastReport` (the `last-report/<kind>.json` writer)
- `pipeline/lib/render/digest-extras.mjs` — numeric rows behind the scan digest (`buildDigestRows`, `buildLaneRows`) and the lines printed under it; state `pipeline/.cache/digest-prev.json` (gitignored; a partial scan never writes it)
- `pipeline/lib/render/emit.mjs` — the per-held-item emit contract (watch note block) and shared note formatters (`formatTimedLap`, `formatBasePosition`, asym and dwell lines); console-only
- `pipeline/lib/render/last-report-rows.mjs` — pure reader over a `last-report/<kind>.json` payload (`read-rows.mjs`, `verify-pick.mjs --scan`)
- `pipeline/lib/render/plan.mjs` — `planLines()`: the action-ordered one-line-per-lot plan `quote-items --positions` prints even when quiet
- `pipeline/lib/render/reachability.mjs` — scorer behind `join-reach-outcomes.mjs`; scores against the ARCHIVE (scoring against the realized sell is circular), and its reach metric cannot rank estimators (see `join-reach-outcomes.mjs`)
- `pipeline/lib/render/render.mjs` — the ONE render layer between pipeline data and the reader (markdown, `renderHtmlTable` for `screen.json`)
- `pipeline/lib/render/replay.mjs` — snapshot-replay acceptance engine (`buildSnapshot`, `runReplay`)
- `pipeline/lib/render/retrojoin.mjs` — pure suggestion-to-fill retro-join core (`ownPick` exclusion); `report-retro.mjs` is its CLI
- `pipeline/lib/render/suggestlog.mjs` — the append-only suggestions ledger and the SCHEMA CONTRACT for `suggestions.jsonl`, incl. its DATA CAVEATS block; `rotateLedger`, `readSuggestionLines`, the `*Shadow` reshapers
- `pipeline/lib/signal/admission.mjs` — unified fetch-pool admission scorer (`pickFetchPool`, stamps `preRank`/`prePool`)
- `pipeline/lib/signal/cluster-ci.mjs` — paired cluster-bootstrap interval and Holm step shared by the joiners (seeded, pure)
- `pipeline/lib/signal/digest.mjs` — the digest's ask-reach read: basis (`digestReachFrac`), stale-live guard (`digestReachAndPlacement`), `MIRAGE_REACH_FRAC`; importable so `join-reach-basis.mjs` scores the value the screen applies
- `pipeline/lib/signal/dislocation.mjs` — WK4 inform-only dislocation/yield read (plan folded: `git show 6d0d970:plans/PLAN-WEEKLY-CYCLE.md`)
- `pipeline/lib/signal/estimators.mjs`, `pipeline/lib/signal/rating.mjs` — one-line re-export shims of `js/estimators.mjs` and `js/rating.mjs`
- `pipeline/lib/signal/frozen.mjs` — the FROZEN-AT guard: a pre-registered study and its dependencies must match the commit its header names
- `pipeline/lib/signal/gatecandidates.mjs` — the screen's pure candidate selection and survival doctrine (reads `FLIP_NICHES`; `expUnits`, `gateReverseFlipCandidates`, `subFloorFallback`); stdout-only sub-floor fallback is labelled and grade-capped
- `pipeline/lib/signal/levels.mjs` — pure structural-support level for the watch loop (description only)
- `pipeline/lib/signal/patha.mjs` — Path-A intraday-flip gp/day calculator and console ranking comparator (`pathAGpDay`, `comparePathARows`, `assignRankInLane`); `captureFrac` is a placeholder
- `pipeline/lib/signal/range-position.mjs` — reconstructs market state as of a past timestamp (YF1), used by `join-outcomes.mjs`
- `pipeline/lib/signal/recovery.mjs` — pure recover-vs-drop forecast composer for the watch loop (advisory)
- `pipeline/lib/signal/stalebid.mjs` — `staleBidNotes`: inform-only flag for an UNDECLARED resting bid (age past `STALE_BID_HOURS` or its buy window passed); rendered on the pass it fires and deduped via `stalebid:<id>:<offer>` state keys; silenced by `bid-thesis.json`
- `pipeline/lib/signal/structural-admission.mjs` — structural fetch-pool admission gate (PLAN-LANE-ADMISSION chunk B)
- `pipeline/lib/signal/watchlist-report.mjs` — the ONE watchlist row builder (`buildWatchlistReport`, `watchlistNote`); callers `read-watchlist.mjs` and the scan's `runWatchlist` own rendering and logging
- `pipeline/lib/thesis/`: `bidthesis.mjs`, `holdthesis.mjs`, `reverseflipstate.mjs`, `sessionthesis.mjs` — read/write logic of the declared-state stores (`bid-thesis.json`, `hold-thesis.json`, `reverse-flip-state.json`, `.cache/session-thesis.json`), TTLs in each header
- `pipeline/lib/thesis/ownfill.mjs` — BT18 provisional own-fill-not-break rule (a deep bid that fills becomes the latest instasell print)
- `pipeline/lib/thesis/watchstate.mjs` — pure cross-pass temporal memory for `watch-positions.mjs` (`loadState`/`saveState`, `convictionGate`, `pathPersistence`)
- `pipeline/lib/timing/cyclewatch.mjs` — cycle-expectation loop logic behind `watch-positions.mjs --cycle`
- `pipeline/lib/timing/staleexit.mjs` — stale declared-exit read for a held lot (inform-only)
- `pipeline/lib/timing/statetransition.mjs` — YP2 "WATCH CLOSELY" transition flag
- `pipeline/lib/timing/velocity.mjs` — velocity classification off measured round-trip hold time
- `pipeline/lib/timing/velocitytag.mjs` — per-item velocity tag over `outcomes.json` campaigns (scan tag)
- `pipeline/lib/version.mjs` — `PIPELINE_VERSION`, the pipeline half's version stamp shown beside `APP_VERSION`
- `pipeline/ci/run-tests.mjs` — auto-discovery runner: every `*.test.mjs` under `pipeline/` runs, CI runs it once; nothing needs registering
- `pipeline/ci/smoke-test.mjs` — headless-chromium DOM smoke of `index.html` with all network stubbed (the CI `smoke` job)
- `pipeline/ci/check-imports.mjs` — import-resolution guard: imported names resolve and SCREAMING_SNAKE constants are bound; cannot see other unimported names
- `pipeline/ci/check-dead-exports.mjs` — no export kept alive only by its own test (RC-A); `@test-only`/`@provisional-api` markers
- `pipeline/ci/check-daemon-safety.mjs` — zero-git guard for `pipeline/daemons/`
- `pipeline/ci/check-forecast-guards.mjs`, `check-verdict-guards.mjs` — structural denylist pins of the fail-open guards in `diurnalForecast` and `momVerdict`'s `lotCtx`
- `pipeline/ci/lint-arch.mjs` — every code-font file reference in `docs/ARCHITECTURE.md`/`GLOSSARY.md` must resolve on disk (invariant E7; bare basenames resolve recursively under `pipeline/lib/**`, future files sit in `PROPOSED`); existence only
- `pipeline/ci/lint-docs.mjs` — structural doc-drift linter: named-term denylist, CLAUDE.md/README duplicate passages, stale constant literals read from source
- `pipeline/ci/lint-skills.mjs` — heuristic linter over every `SKILL.md`
- `pipeline/ci/lint-comments.mjs`, `comment-budget.json` — the comment-doctrine ratchet (comment volume only falls)
- `pipeline/ci/lint-budget.mjs`, `doc-budget.json`, `provisional.json` — doc-size and plan-count ceilings that only come down (`--bless` after trimming) and expiry dates for inform-only features; gating
- `pipeline/ci/lint-guard-lists.mjs` — every `pipeline/ci/*.mjs` the `checks` job runs is named in each doc that enumerates that job
- `pipeline/ci/lint-plan-refs.mjs`, `plan-folded.json` — plan-reference gate: every `PLAN-<NAME>` token in scanned source/docs must resolve to `plans/` or the grandfathered baseline (a ratchet over deletions; skips `CHANGELOG.md`, `docs/LORE.md`, `pipeline/{test,experiments}`); `--refs X` BEFORE deleting a plan, `--unused`, `--bless` (refuses new names without `--force`), `--collisions` (non-gating chunk-id reuse); a bare family stem reads as a plan name and fails
- `pipeline/ci/build-registry.mjs` — generates the CLAUDE.md ask table and the `## Commands` list below from each command's `@does`/`@ask`/`@read` tags; fails when stale
- `pipeline/ci/lint-plan-lifecycle.mjs`, `report-branches.mjs` — NON-GATING reports the `/cleanup` skill reads (plans past fold-in; branch and worktree facts); never wired into `checks.yml`
- `pipeline/ci/move-lib-cluster.mjs` — dev tool for the `pipeline/lib/` cluster moves; not a CI gate
- `pipeline/daemons/`: `registry.mjs` (declarative roster), `manager.mjs` (fleet manager; throttle state in `.cache/daemon-state.json`), `health.mjs` (shared health checks), `cache-warm.mjs` (guard daemon keeping the archive `/1h` grain full), `run-cache-warm.cmd`, `install-cache-warm-task.cmd`, `uninstall-cache-warm-task.cmd` (launch and (un)schedule it); `read-daemons.mjs` prints status
- `pipeline/probes/`: `anchor.mjs`, `decant.mjs`, `dip.mjs`, `froth.mjs` — the shipped probe modules (PM1: experimental per-item theories whose firing is data to score, never an edge); loaded by `pipeline/lib/market/probes.mjs`
- `pipeline/experiments/` — deliberately removable standalone studies and probe logs; nothing outside reads them; `README.md` documents each, each study has a `*-FINDINGS.md` where one exists
- `pipeline/experiments/LN7-FATES.md` — fate table for the LN7 README diet (what each removed fact became)
- `pipeline/experiments/ladder-probe-2026-07-16.jsonl` — sell-ladder fill-time probe on two thin books (n=1); `bid-depth-baseline-20260809.json` — the live minus-5% bid experiment data (`BID-DEPTH-BASELINE-FINDINGS.md`)
- `pipeline/experiments/`: `flow-crossover-study.mjs`, `volume-vs-band-study.mjs`, `edge-map-study.mjs` (+ `edge-map-lib.mjs`), `floor-strategy-study.mjs`, `range-persistence-study.mjs`, `dt4-window-gate-study.mjs`, `exit-pace-study.mjs` — read-only archive studies, each with `FLOW-CROSSOVER-`/`VOLUME-VS-BAND-`/`EDGE-MAP-`/`FLOOR-STRATEGY-`/`RANGE-PERSISTENCE-`/`DT4-WINDOW-GATE-`/`EXIT-PACE-FINDINGS.md` beside it (flow crossover: clean null; "at its N-day low" is not a buy signal; read the RANGE-PERSISTENCE correction first); edge-map caches `.cache/edge-map-panel.jsonl`
- `pipeline/experiments/`: `avghigh-bias-study.mjs`, `break-size-study.mjs`, `falling-exclusion-study.mjs`, `hold-duration-lane-study.mjs`, `reverse-flip-window-study.mjs`, `reverse-gate-study.mjs`, `weekday-phase-confound-study.mjs`, `wpc-label-study.mjs`, `dl-flush-replay.mjs`, `wk1-weekday-split-study.mjs`, `wk2-period-phase-universe.mjs`, `wk3-class-cycle-study.mjs`, `amp-cycle-reproduction.mjs` — single-question studies, each header names its question (`wk1`/`amp` need `git checkout 09cbdbc`)
- `pipeline/experiments/frozen-market.mjs` — preload that records or replays every fetch and pins the clock (PLAN-LEAN LN0 snapshot tooling)
- `pipeline/test/*.test.mjs` — fixture-pinned suites auto-discovered by `run-tests.mjs`; each pins the module of the same name (add `.test.mjs`): `admission`, `analyze`, `archive-series`, `archive`, `backfill-archive`, `book-model`, `build-registry`, `cache-warm`, `campaigns`, `capital-utilization`, `check-dead-exports`, `cli`, `compose`, `crash-entry`, `cyclewatch`, `derive-cash-tiers`, `digest-extras`, `dislocation`, `emit`, `estimators`, `exit-ev`, `expectedfill`, `f1-calibrate`, `fill-placement`, `fill-surface`, `flip-niches`, `forecast`, `freed-capital`, `gatecandidates`, `guideanchor`, `held-item-strategy`, `holdthesis`, `hourly-lmh`, `ignored`, `item-context`, `join-crash-entry`, `join-entry-placement`, `join-exit-ev`, `join-exit-placement`, `join-fill-model`, `join-reverse-placement`, `joinreachbasis`, `joinwindowclears`, `ledgercore`, `levels`, `limits`, `lint-arch`, `lint-comments`, `lint-docs`, `lint-plan-lifecycle`, `lint-plan-refs`, `lint-skills`, `logblind`, `money-math`, `move-lib-cluster`, `offers`, `ownedledger`, `ownfill`, `pace`, `patha`, `placement`, `plan`, `printed-at`, `probes`, `quotecore`, `range-position`, `rating`, `reach-surface`, `reachability`, `read-exit-surface`, `read-rows`, `reconcile-reverse-flip`, `reconstruct`, `recovery`, `render`, `replay`, `report-branches`, `retrojoin`, `reverseflip`, `reverseflipstate`, `sessionthesis`, `stalebid`, `staleexit`, `statetransition`, `structural-admission`, `suggestlog`, `sync-fills`, `table`, `termstructure`, `trendcore`, `trigger-alerts`, `validate`, `valuescreen`, `velocity`, `velocitytag`, `verify-pick`, `watchcore`, `watchlist-report`, `watchstate`, `windowread`
- `pipeline/test/admit-min-net.test.mjs` — the per-niche displayed-net
- `pipeline/test/admit-skip-asym.test.mjs` — the `admitSkip` ledger row
- `pipeline/test/alert-cause.test.mjs` — one cause per held alert, the
- `pipeline/test/archive-6h-pin.test.mjs` — pins AF5b's 6h read
- `pipeline/test/askexitread.test.mjs` — pins askExitRead
- `pipeline/test/bandedge.test.mjs` — pins the Bar E ROBUST BAND
- `pipeline/test/bigticket-base.test.mjs` — verify-pick's base token
- `pipeline/test/cache-warm-hook.test.mjs` — the opportunistic cache-warm
- `pipeline/test/capeff-digest.test.mjs` — business requirements pinned
- `pipeline/test/check-imports-scanner.test.mjs` — pins the UNBOUND-CONSTANT
- `pipeline/test/daemon-safety.test.mjs` — fail-path proofs for
- `pipeline/test/daemons.test.mjs` — the daemon subsystem
- `pipeline/test/dipposture.test.mjs` — pins DP1 (dip DIRECTION, not
- `pipeline/test/diurnal-recency-replay.test.mjs` — Layer B (retrospective replay)
- `pipeline/test/drop-accounting.test.mjs` — : the drop-accounting
- `pipeline/test/dt4-timedlap-coverage.test.mjs` — DT4, the §7 DATA-guarantee CI
- `pipeline/test/dwell.test.mjs` — pins formatDwell (emit.mjs)
- `pipeline/test/estimator-orientation.test.mjs` — the LIVE-PAIR ORIENTATION
- `pipeline/test/expunitsovernight.test.mjs` — pins expUnitsOvernight
- `pipeline/test/fade-alert.test.mjs` — pins watch-positions.mjs's
- `pipeline/test/fade-outcomes.test.mjs` — pins join-fade-outcomes.mjs's
- `pipeline/test/fetchcache.test.mjs` — pins FC1, the opt-in
- `pipeline/test/guard-lists.test.mjs` — acceptance tests for
- `pipeline/test/lint-skills-scope.test.mjs` — fail-path proofs for
- `pipeline/test/loadbands.test.mjs` — PERF-1 (2026-07-19)
- `pipeline/test/lookback-guard.test.mjs` — read-window-range.mjs
- `pipeline/test/monitor.test.mjs` — pins the ARCH-1 tombstone
- `pipeline/test/oscillation-cycle.test.mjs` — pins Chunk 1: the
- `pipeline/test/oscillation-render.test.mjs` — pins Chunk 5: the
- `pipeline/test/oscillation-thesis.test.mjs` — pins Chunk 6: the per-thesis
- `pipeline/test/pathpersist.test.mjs` — the V2-P4b path-dominance
- `pipeline/test/patient-cell.test.mjs` — PP2 : the PATIENT alternative
- `pipeline/test/process-guards.test.mjs` — the self-checking chores, the
- `pipeline/test/projecttrajectory.test.mjs` — pins the shared
- `pipeline/test/reality-render-coverage.test.mjs` — Chunk 2b coverage guard
- `pipeline/test/rebid.test.mjs` — pins the COD-3 cut-and-rebid
- `pipeline/test/retired-flag.test.mjs` — the retired `the retired
- `pipeline/test/reverse-flip-cli.test.mjs` — round-trip the two declare-*
- `pipeline/test/reverseflip-surfacing.test.mjs` — pins RF4 : the reverse-flip
- `pipeline/test/run-tests-silence.test.mjs` — the runner must not pass a
- `pipeline/test/schedule.test.mjs` — pins read-schedule.mjs
- `pipeline/test/sf3-volsrc.test.mjs` — pins SF-3 (the
- `pipeline/test/subfloor.test.mjs` — pins the P6c EMPTY-RESULT
- `pipeline/test/survivemode.test.mjs` — pins surviveMode (P1).
- `pipeline/test/symmetric-matching.test.mjs` — : matchTrades pairs sell->buy
- `pipeline/test/thesisframe.test.mjs` — acceptance fixtures (TF1
- `pipeline/test/validateslots.test.mjs` — pins LH1's slot-state
- `pipeline/test/verdictpersist.test.mjs` — : the persistence-gated
- `pipeline/test/vol24.test.mjs` — pins the rolling-24h volume
- `pipeline/test/watch-reserve.test.mjs` — the BAND stack's watchlist
- `pipeline/test/watchlist-permission.test.mjs` — the standing pin on

## Map of the repo

Two things bite when you move or edit a file here, so they get their own map: the root
**data artifacts** (some are load-bearing at fixed paths; some are free to move) and the
two **shared logic modules** that are served to the browser *and* imported by node.

### Root data artifacts

**ROOT-LOCKED** — the app fetches these same-origin and/or the deployed phone writes them at
hardcoded contents-API paths, so moving any one is a coordinated app + pipeline +
deployed-phone change (not a rename):

| File | What locks it to the root |
| --- | --- |
| `positions.json` | app fetches same-origin (`js/ledger.js` `syncFills`) |
| `offers.json` | app fetches same-origin on localhost (`js/ledger.js` `fetchOffers`, LW2) — live GE offer snapshot written by `sync-fills.mjs`/`watch-log.mjs` |
| `screen.json` | app fetches same-origin (`js/ui.js` Scan tab) |
| `watchlist.json` | app fetches same-origin (`js/ui.js`) **and** the phone writes it back via the contents API (`js/github.js` `WATCHLIST_PATH`) |
| `mobile-fills.log` | the phone appends slot-9 lines via the contents API (`js/github.js` `MOBILE_LOG_PATH`); `sync-fills.mjs` reads it |
| `fills.json` | the pipeline source `positions.json` is FIFO-reconstructed from; `sync-fills.mjs --publish` commits it at the root on request (a bare run rebuilds it locally, zero-git; not app-fetched directly, but coupled to the same convention) |

**Pipeline-only / movable** — no app fetch and no hardcoded remote path; a single path
constant governs each, so these can move without touching the deployed app or phone:

| File | Producer / consumer | Tracked? |
| --- | --- | --- |
| `alerts.json` | read by `pipeline/commands/trigger-alerts.mjs` (N1) | tracked (ships empty) |
| `watchlist-meta.json` | role sidecar for `watchlist.json`; read only by `pipeline/lib/config/watchlist.mjs` (never by the app, never by a grant) | tracked (ships `{}`) |
| `suggestions.jsonl` | appended by `pipeline/lib/render/suggestlog.mjs` (O1 fields + YS2 forward `posture?`/… + SF-3 `volSrc?`); SR1-bounded to the current month | tracked, append-only |
| `pipeline/suggestions-archive/suggestions-YYYY-MM.jsonl` | completed months rolled out of the active ledger by `rotateLedger` (SR1); read with the active file via `readSuggestionLines` | **gitignored, local-only** (2026-08-07) — rolled-out months live on ONE disk, no repo backup |
| `outcomes.json` | derived by `pipeline/commands/join-outcomes.mjs` (F1 join reads active+archives) | gitignored |

### Shared logic modules

`js/quotecore.js`, `js/money-math.js` and `js/money-format.js` are served to the browser **and** imported by node —
an edit ripples into the pipeline scripts and CI, not just the app. After editing either,
run `pipeline/test/quotecore.test.mjs` + `pipeline/test/reconstruct.test.mjs`.

| Module | Also imported by (pipeline) |
| --- | --- |
| `js/quotecore.js` | a widely-shared leaf — treat any edit as broad-blast-radius. Includes: `quote-items.mjs`, `screen-flip-niches.mjs`, `watch-positions.mjs`, `monitor-offers.mjs`, `trigger-alerts.mjs`, `lib/cli.mjs`, `lib/reconstruct.mjs`, `lib/retrojoin.mjs` (P6a — `tax` for suggested-net; SF-1 — `quantileOf` for the p25/p75 latency spread), `add-manual-fill.mjs`, `quotecore.test.mjs`, `watchcore.test.mjs` (`offerVerdict`, shared with the app Watch tab), `dipposture.test.mjs` (DP1 — `recentDirection`); plus the js/ side-imports `js/termstructure.mjs` (SF-1 — re-exports `quantileSorted` as `quantile`) + `js/validate.mjs` (DP1 — `recentDirection` for `dipPostureValidator`) |
| `js/money-math.js` | the tax/margin/bond MATH (split from `format.js`, R2): `quote-items.mjs`/`screen-flip-niches.mjs` (`tax`) + js-side node imports `js/flip-niches.mjs` (`tax`), `js/estimators.mjs` (`netMargin`/`clamp`), `js/validate.mjs`/`js/trendcore.js` (`tax`/`netMargin`), `js/valuescreen.mjs`/`js/market.js`. Edit ⇒ re-run `quotecore.test`+`reconstruct.test` (byte-identical tax). |
| `js/money-format.js` | gp/number DISPLAY (split from `format.js`, R2): `quote-items.mjs`, `screen-flip-niches.mjs`, `watch-positions.mjs`, `trigger-alerts.mjs`, `join-outcomes.mjs`, `retrojoin.mjs`, `derive-cash.mjs` + `lib/analyze.mjs`/`item-context.mjs`/`emit.mjs` (`fmt`/`fmtP`/`fmtTurn` for the reports) |
| `js/windowread.mjs` | **A widely-shared leaf — treat any edit as broad-blast-radius.** Commands: `read-window-range.mjs`, `quote-items.mjs`, `watch-positions.mjs`, `read-book.mjs` (`liveAgeTag` on P&L marks), `read-schedule.mjs`, `join-window-clears.mjs`, `join-depth-outcomes.mjs`, `screen-flip-niches.mjs` (diurnal profile). js/: `js/quotecore.js` (`windowStats`/`floorCeilingTrack` — the edge that makes windowread a PURE LEAF: it can never import quotecore back, so a shared constant is passed as a PARAMETER, not imported), `js/validate.mjs`, `js/forecast.mjs` (PF1 — `hourProfile`), `js/termstructure.mjs`, `js/estimators/cells.mjs`, `js/estimators/pair.mjs`. pipeline/lib: `render/emit.mjs`, `timing/staleexit.mjs`, `reconstruct/fill-placement.mjs`, `market/warm-term-structure.mjs`, `market/item-context.mjs` (`realityClause` on the thesis-frame exit — PLAN-DIURNAL-RECENCY-GUARD Chunk 2c, 2026-08-12; a NEW `pipeline/lib/market` → `js/windowread.mjs` edge), `market/hourly-lmh.mjs` (HF4 `fadeEntryRead` — `windowStats`/`hourProfile`/`reachMargin`/`reachMarginTrigger`; the scan/quote soft-buy cues ride windowread through it). Experiments: `pipeline/experiments/dt4-window-gate-study.mjs`. _(No importer COUNT is stated here on purpose: a hand-maintained tally in this cell was wrong in four consecutive review rounds, and was wrong again the round after it was re-derived. Enumerate with a grep when you need the set; do not write the number down.)_ Tests: `windowread.test.mjs` (P2 — moved from `pipeline/lib/`), `askexitread.test.mjs`, `projecttrajectory.test.mjs`, `forecast.test.mjs`, `diurnal-recency-replay.test.mjs`, `dt4-timedlap-coverage.test.mjs` (DT4 — the §7 data-guarantee structural pin, direct `diurnalTimedLap` import), `reality-render-coverage.test.mjs` (PLAN-DIURNAL-RECENCY-GUARD **Chunks 2b + 2c**, 2026-08-12 — the render-COVERAGE guard: a source-level scan over **five** NAMED files (`js/windowread.mjs`, `read-window-range.mjs`, `read-schedule.mjs`, `emit.mjs`, `suggestlog.mjs`) asserting the known diurnal-level call sites still render `realityClause`, plus behavioural pins built from the real Green-dragon-leather daily highs (they reproduce the shipped `3/14 · p86 · typical ~1,828` exactly). **It is a fixed regex set, not an enumeration** — it cannot discover a new surface. Chunk 2c added `js/windowread.mjs`, `emit.mjs` (the `also ASK`/`also BID` clause, no longer bare) and `suggestlog.mjs` to its scan. **Two Chunk-2c sites are NOT source-scanned here** and rest on behavioural tests alone: `item-context.mjs`'s thesis-frame exit (`verdictpersist.test.mjs` fixtures 3f–3i) and `quote-items.mjs`'s `windowExit` peak-level bit — a deletion at either would not trip this guard. _(A draft of this cell said "six NAMED files"; it is five. A hand-maintained count in this exact cell has now been wrong in four consecutive review rounds — the durable fix is to stop stating one, not to re-derive it again.)_ `js/trends.js` remains uncovered and still bare, logged in the plan's §10 — which now records it as FOUR app sites, not one, two of them (the ★ badge gate and the `diurnalForecast` projections) being design questions rather than clause-appends. Exists because Chunk 2 enumerated three surfaces and missed two — `read-window-range.mjs`'s own `→ BID/ASK` recommendation line and `/schedule`'s Level column — and a missed CALL SITE is invisible to every behavioural test of the function itself. Also pins the two load-bearing gates that must not be "simplified": the `bidBasis !== 'live'` guard (a repriced bid must not inherit the dip level's reality) and the side-branch on the `⚠⚠` cushion composite. Non-vacuity is scoped, not blanket: every §A assertion that targets a NEW call site fails against `git show HEAD:` copies of the four files §A scans; exactly three §A assertions are before/after invariants guarding a FUTURE deletion, named rather than counted (the `→ BID/ASK` line existing at all, the ASK-leg ⚠⚠ wording surviving the BID-leg fix, and Chunk 2's own `formatTimedLap` clauses); §B pins `computeReality`, which the diff does not touch. **No assertion count is stated** — a hand-maintained count here was wrong in three consecutive review rounds), and the `oscillation-*.test.mjs` set. **APP-IMPORTED by `js/trends.js`** (TV — the Trends Diurnal timing section, same `hourProfile`/`deriveDiurnalRange` the console prints; since 0.73.0 it also imports `windowReliability` + `fitWindowMismatchNote` + `WINDOW_RELIABLE_NIGHTS` — the ★ badge is gated on the SAME split-half reliability verdict the console gates hour-display on, and the lookback toggle defaults to the gate's own window. _It imported `hourConcentration` for the ★ from DT5 (0.68.0) until 0.73.0, when that predicate was dropped here as a measured non-discriminator._) |
| `js/forecast.mjs` | `pipeline/test/forecast.test.mjs`, `pipeline/commands/read-window-range.mjs` + `pipeline/commands/quote-items.mjs` (`driftExitFrom` Chunk 5), and **`js/estimators/pair.mjs`** (PLAN-ESTIMATOR-HONEST-SELL E1 — `driftExitFrom` for the `estSellForward` "list at X" forward projection); **APP-IMPORTED by `js/trends.js`** (TV, 0.60.0 — the Trends "Forward forecast" section: `diurnalForecast`/`fmtEta`, provisional PF n≈0). Console-side consumers still pending — PF7 validate. An app-behavior change to it bumps APP_VERSION. |
| `js/validate.mjs` | `pipeline/commands/screen-flip-niches.mjs`, `pipeline/commands/quote-items.mjs`, `pipeline/test/validate.test.mjs`, `pipeline/test/termstructure.test.mjs`, `pipeline/test/dipposture.test.mjs` (DP1 — `dipPostureValidator`) (P2/P3 — the validator registry: reach + floor + dip-posture); imports `js/quotecore.js` (DP1 — `recentDirection`); **APP-IMPORTED by `js/trends.js`** (TV — `reachValidator` beside the Diurnal timing chart; `floorValidator`+`trajectoryValidator` beside the 0.60.0 term-structure overlay — all inform-only) |
| `js/termstructure.mjs` | `js/validate.mjs`, `pipeline/commands/screen-flip-niches.mjs`, `pipeline/commands/quote-items.mjs`, `pipeline/test/termstructure.test.mjs` (P3 — term structure / durable floor); **APP-IMPORTED by `js/trends.js`** (TV, 0.60.0 — the Price-history floor/ceiling overlay). Imports `js/quotecore.js` for the shared `quantileSorted` (SF-1) and re-exports it as `quantile`. |
| `js/held-item-strategy.mjs` | `pipeline/lib/market/item-context.mjs` (`pathsStage`, P4b — so `watch-positions.mjs` + `quote-items.mjs --positions` at runtime), `js/flip-niches.mjs` (P4c — `PATH_KEYS` vocabulary), `pipeline/commands/screen-flip-niches.mjs` (P4c — per-row entry-path annotation), `pipeline/test/held-item-strategy.test.mjs`, `pipeline/test/pathpersist.test.mjs` (not yet app-imported) |
| `js/flip-niches.mjs` | `pipeline/lib/signal/gatecandidates.mjs` (spec-driven gate edge/pool/rank; RF2 — `gate:'reverse'` routes to `gateReverseFlipCandidates`), `pipeline/commands/screen-flip-niches.mjs` (mode-name lists + `defaultPath`; P6b — the per-spec `estimator` family + `priceBasis`; RF2 — the `reverse` mode / `runReverseMode` branch), `js/estimators.mjs` (P6b — `estimatorFor(spec)`/`quotedPair(spec,row)` read those two fields; moved from pipeline/lib 2026-07-10), `pipeline/test/flip-niches.test.mjs` (P4c/P6b/RF2 — the declarative flip-niche registry; not yet app-imported) |
| `pipeline/lib/signal/admission.mjs` | `pipeline/commands/screen-flip-niches.mjs` (`pickFetchPool`/`buildTrackIndex` — the DEFAULT fetch-pool admission path), `pipeline/test/admission.test.mjs`. Replaces `gatecandidates.mjs`'s `rankAndSlice` thin-lane rank (raw gp-flow → after-tax `expGpDay`) + adds a bounded rotating exploration reserve (starvation-proofing), a boost-only track-record prior, an exclusion report and `thinDisplaced` (BT7 TR2). `gatecandidates.mjs`'s `rankAndSlice` keeps these lane fixes out of the legacy path, still golden-pinned, and stays selectable via `--admission legacy` for rollback — but it is NOT frozen: a fix that must hold on both paths lands in both (the `VALUE_RESERVE`, and PP-R's watch reserve, which changed its signature and return value). AR2 (PLAN-ARCHITECTURE-COHERENCE): a survivor admitted by the `Date.now()`-bucketed exploration reserve (rather than ranked in) is tagged `via:'explore'`; `screen-flip-niches.mjs` surfaces that as a small 🎲 token on the Item cell so a rotating-lottery slot reads honestly as such. The rotation logic itself is intentionally left non-deterministic (marker, not determinism fix); inform-only, no gate/rank/grade/`screen.json`-number impact. PLAN-FETCH-POOL-SCALING (2026-07-24): `pickFetchPool`'s value branch gained the SAME `VALUE_RESERVE` carve-out as legacy `rankAndSlice` (both admission paths must implement it — the double-maintenance shape this file's header documents), and `clampUnionFetch(…, TOTAL_FETCH_MAX)` — the cross-flip-niche fetch-budget ceiling that clamps the deduped survivor union under `--mode all --scale-pool`, protecting held/watched/`via`-tagged reserve rows and reporting every trimmed row (reason `total-fetch-max`, never a silent drop). PLAN-MID-TIER-ADMISSION MT2/MT3 (2026-07-27): **`GEAR_RESERVE`** (`--gear-reserve`, default 4) — the last unreserved lane. Mid-price gear (Helm of neitiznot class) is too liquid for `THIN_RESERVE` and too low-margin to outrank churn on the velocity lane's absolute-`expGpDay` sort, so it was never fetched at any bankroll; the reserve gives `gear`-lane (`classifyVolLane`, `volDay < CHURN_VOL_CUT`) candidates from the velocity remainder guaranteed slots, ranked among their own lane, tagged `via:'reserve'`, additive (`0` = byte-identical to pre-MT2). Reads the lane off `volDay` (hpv+lpv, newly carried on the candidate by `gatecandidates.mjs`) and NEVER `limitVol` (min(hpv,lpv)); FAIL-CLOSED — a candidate with no `volDay` gets no slot rather than defaulting to gear. Plus `rotationPeriodMs` (MT3), which reports the exploration reserve's true per-row wait on the `crowded out:` line (a --full-only render since FD7; every pass it rides the dump's `drops.crowdedOut`). PLAN-MID-TIER-V2 (2026-07-27): a re-validation showed `GEAR_RESERVE` alone does NOT reach the GE-restricted mid-price class it targets — `gear` is a VOLUME lane, so its own 4 slots go to high-buy-limit consumables (teleport scrolls, ship parts) that outrank restricted items on raw `expGpDay`, leaving Helm of neitiznot at rank 10/15. Widening it 4→10 was rejected (6 more fetches to reach a WORSE-scoring row, and it contradicts this module's own "fix the ranking dimension, not the reserve size" ruling). Added **`MID_TIER_RESERVE`** (`--mid-tier-reserve`, default 2) + **`--mid-tier-offset`**: a sibling reserve sequenced after `GEAR_RESERVE` over its leftovers, additionally filtered to `limit <= MID_TIER_LIMIT_CUT` (200) so restricted items rank against each other, with the offset paging to the next N picks. `safeSlot` guards the `.slice()` NaN/negative footgun that paging introduces — inside `pickFetchPool`, so direct callers are covered too. A null-limit candidate is excluded but REPORTED as `mid-tier-limit-unknown` (never a silent drop), since `structural-admission.mjs` deliberately does not exclude on null. All PLACEHOLDER n≈0. PP-R: `pickFetchPool` calls `gatecandidates.mjs`'s shared `watchReserved` on the band/churn/scalp path, so a watchlist item excluded from the ranked pool still gets a bounded, additive fetch slot — and a watchlist row that loses even that bound is reported `watch-reserve-full` rather than folded into `thin-reserve-full`/`top-n-full`. Each reserve-admitted id costs its survivor-only `/1h` leg. |
| `pipeline/lib/signal/structural-admission.mjs` | `pipeline/lib/signal/gatecandidates.mjs` (`eachStructuralCandidate`/`DEFAULT_STRUCTURAL` — routed via `t.GATE === 'structural'`), `pipeline/test/structural-admission.test.mjs`. **PLAN-LANE-ADMISSION Chunk B** (2026-07-25) — the NEW edge-blind STRUCTURAL fetch-pool admission gate: one universal gate (`value ≥ 100gp` ∧ `thin = min(hpv,lpv) ≥ max(limit,25)`, null-limit → 25 fallback ∧ `notional = value × volDay ≥ 25m/day`) + a volume lane classifier (`volLane: volDay ≥ 20k → 'churn' else 'gear'` — ORTHOGONAL to the `churn` flip-niche MODE in `js/flip-niches.mjs`, a documented naming-collision risk). Exports `structuralGate(item,t?)` (pure predicate → `{pass,reason,thinDepth,notional,volLane}`), `classifyVolLane`, and `eachStructuralCandidate(ctx,t?,fn)` — an alternate iterator with the SAME callback shape as `gatecandidates.mjs`'s `eachLiquidCandidate` (gear survivors carry `thin:true` as the big-ticket/attention-floor-exempt analogue). Selectable via `GATE` (library-level only — `t.GATE` in gatecandidates.mjs; there is NO `--gate` CLI flag, nothing parses one), INDEPENDENT of `--admission` (a 2×2 with it — `--admission` is pool ORDERING, `--gate` is pool MEMBERSHIP). Purely additive behind the flag: `--gate legacy`/omitted is byte-identical (no golden/fixture change); the per-mode `spec.edge` still runs post-admission in this library-only chunk (edge-blind end-to-end is a later chunk). Thresholds (25m notional, thin-floor 25, 20k vol-cut) are NAMED PLACEHOLDERS (rule 4) — snapshot+own-book calibrated, NOT outcome-validated. |

### Test-location convention

Tests are `*.test.mjs` files that all live in **`pipeline/test/`** (R3 — one test home; e.g.
`pipeline/test/quotecore.test.mjs` pins `js/quotecore.js`, `pipeline/test/rating.test.mjs` pins
`pipeline/lib/signal/rating.mjs`). Test fixtures live beside them under `pipeline/test/fixtures/`. Each
test is plain `node <file>.test.mjs` (no framework — copy the shape of an existing one). They are
**auto-discovered**: `pipeline/ci/run-tests.mjs` recursively finds every `pipeline/**/*.test.mjs` (so
a suite placed anywhere under `pipeline/` still runs), runs each in its own child process, and
exits non-zero if any suite fails **or** if zero suites are found. CI (`.github/workflows/checks.yml`) and `/ship` call the
runner once, so **adding a test file is the whole job** — nothing else wires it in. Follow the
same rule for `js/` and `pipeline/lib/` subjects: put the test beside the file (tests for `js/`
subjects live under `pipeline/`, which is where the runner globs — the `quotecore.test.mjs`/
`format.test.mjs` precedent).
**The runner fails a suite that produced NO OUTPUT** (captured and re-emitted verbatim; pinned by
`pipeline/test/run-tests-silence.test.mjs`). It is a FLOOR, not a ceiling: it proves a suite SPOKE, never that
what it asserted was meaningful. **Rule: a library module must never mutate global `console` at import
scope** — a quiet-mode override belongs inside the entrypoint guard (the silent-suite history: CHANGELOG).

## Local development

ES module scripts can't load over `file://` (browsers block it for CORS reasons),
so double-clicking `index.html` won't work. Run **`serve.cmd`** (launches the node
**`pipeline/commands/dev-server.mjs`**, falling back to the `py` launcher's `http.server`,
`python3`, then `npx serve` if node is unavailable) and open `http://localhost:8000/`.
GitHub Pages is unaffected — it always serves over HTTP.

`dev-server.mjs` (LW4) serves the repo-root static files exactly like the old Python
server (ES modules, correct MIME) AND exposes **one localhost-only endpoint**, `POST
/api/scan`, bound to `127.0.0.1`. It runs `node pipeline/commands/screen-flip-niches.mjs --mode all --publish`
(which rewrites the repo-root `screen.json` with **ZERO git**) and responds `{ ok,
generatedAt }`. That is what makes the Scan tab's **Refresh scan** button run a REAL scan
on the local desk: on localhost the app POSTs the endpoint, waits (~10–30s, showing a
"Scanning…" state), then re-reads the freshly-written `screen.json`. A single-flight guard
returns `{ ok:false, busy:true }` (HTTP 409) if a scan is already running. It does NO git
operations (mirroring `watch-log.mjs`'s zero-git rule) and is never reachable off-localhost
(it runs a shell command). On deployed GitHub Pages there is no endpoint, so Refresh
degrades to re-fetching the committed `screen.json` (and surfaces an honest "run the
pipeline" hint if that snapshot isn't newer) — the deployed behavior is unchanged.

**`POST /api/local-file?path=<watchlist.json|ignored-items.json>`** (LOCAL-FILE1, 2026-07-19 —
Ben: "the local server IS the app," GitHub Pages was the early proof of concept) — writes the
POST body (a JSON array/object) straight to that repo-root file, ZERO git, allowlisted by
basename. This is the localhost counterpart to `js/github.js`'s `putJsonFile`: toggling the
Watchlist/Ignore list in the app (`pushWatchlist`/`pushIgnored`, `js/ui.js`) now persists
immediately on localhost without needing a GitHub token configured — previously that write-back
only fired on the token-configured (mobile/Pages) path, so a localhost browser session's
watchlist additions lived only in `localStorage` and were invisible to the pipeline/console
screen until someone noticed the mismatch. Silent/best-effort like the GitHub path it complements;
falls through to that path automatically off-localhost.

`serve.cmd` is also the **live desk experience** (LW2): it now `start /b`s the
`watch-log.mjs` daemon in the same console (one Ctrl+C stops both, commit `74e437a`), so no
separate `watch-log.cmd` step is needed. On localhost the app polls `positions.json` +
`offers.json` + `heartbeat.json` every ~30s, so with RuneLite running every fill / cancel /
reprice shows up in the local app within ~40s — no keystrokes, **zero git commits**. The
**Watch tab** (0.49.0) is the desk surface over this data: verdict-first held cards, active
offers, today's fills, with a two-part freshness stamp instead of the deployed
Refresh-positions banner — **`watcher live hh:mm`** (from `heartbeat.json`, the real daemon
liveness signal — warns "watcher down?" if >90s stale) **·** `book synced hh:mm` (from
`positions.json`, informational, no age warning since a frozen book is normal when trading is
quiet). This split (LW3) fixed a false "is the watcher running?" alarm the old
positions-only stamp raised during no-fill stretches. On `bensumm.github.io` the poll is off
and the M1 banner + button are unchanged.

Data sources are the OSRS Wiki real-time prices API, the in-game GE guide price
(wiki module + weirdgloop history), all fetched client-side.

## Deploy

`git push` to `main` auto-deploys via GitHub Pages (Settings → Pages → deploy from
`main` / root). There is **no service worker**, so there's no cache to invalidate —
the next launch serves the new files. Deploy typically lands within ~1 minute.

## Persistence

State lives in **IndexedDB** (ledger, watchlist, settings, the growing hourly price
archives, cached snapshots), with a `localStorage`/in-memory fallback. Use the in-app
**Export** button periodically as a backstop — browsers can evict site storage under
pressure, even for installed PWAs. Export/Import round-trips the full state as JSON.

## Notes for future work

- A service worker (network-first for the HTML) would add an offline shell, but the
  app needs the live wiki API to be useful, so it was intentionally omitted.
- For an edge-to-edge iOS look: switch `apple-mobile-web-app-status-bar-style` to
  `black-translucent`, add `viewport-fit=cover` to the viewport meta, pad the header
  with `env(safe-area-inset-top)`.
