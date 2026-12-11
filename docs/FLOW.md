# FLOW.md — how data & control move through The Coffer

The connective tissue the other docs don't cover. This is the **end-to-end flow**: how a
price, a trade, a suggestion, and a verdict move through the system. It POINTS to the
authoritative homes rather than restating them:

- **What each file is + who writes/reads it** → `README.md` ("Root data artifacts", "Map of
  the repo", "Shared logic modules"). This doc names entities but never re-tabulates that inventory.
- **The load-bearing invariants** (🔒 guarded vs ⚖️ judgment) → `docs/ARCHITECTURE.md`.
- **Plain-English term / codename lookup** → `docs/GLOSSARY.md`.
- **Per-mechanism spec** → the header of the module/test that governs it.
- **Why it evolved this way** → `docs/LORE.md`.

---

## 0. Two runtimes, one shared core

```
        ┌─────────────────────────────┐        ┌──────────────────────────────┐
        │  BROWSER APP (GitHub Pages) │        │  NODE PIPELINE (local)       │
        │  index.html + styles.css    │        │  pipeline/commands/  (run)   │
        │  js/ (entry js/main.js)     │        │  pipeline/ci/        (guards)│
        │  Finder · Trends · Watch ·  │        │  pipeline/lib/       (import)│
        │  Ledger · Scan tabs         │        │  pipeline/test/              │
        └──────────────┬──────────────┘        └───────────────┬──────────────┘
                       │        both import the SHARED CORE      │
                       └───────────────►  js/  ◄─────────────────┘
   js/quotecore.js (the ONE quote model) · money-math · money-format · windowread ·
   validate · termstructure · flip-niches · held-item-strategy · estimators · forecast
```

The single most important fact in the whole system: **`js/quotecore.js` is the ONE quote
model, imported by BOTH runtimes** (the app renders from it; ~13 pipeline files import it).
That is *why* the app's tables and the CLI tables are byte-identical — there is no second
implementation to drift. A change to a shared-core module ripples into the pipeline AND the
app; the `js/` shared-module map in `README.md` is the ripple list, and editing one is why
`APP_VERSION` (in `js/state.js`) exists. Node-only modules (`pipeline/lib/*`, the CLIs) never
bump it; app-imported shared modules do.

Everything below is a flow THROUGH this core.

---

## Flow A — the market read (the spine every surface sits on)

```
wiki API                    marketfetch                 quotecore                 SURFACES
/latest  ─┐                                                                    ┌─ app Finder/Trends
/1h      ─┼─►  loadAll* + rolling-24h  ──►  computeQuote(row)  ──►  row model ─┼─ quote-items.mjs
/24h     ─┘    (PLAN-VOL24 correction)      (the ONE model)                    ├─ screen-flip-niches.mjs
                                                                               └─ watch-positions.mjs
```

- The wiki's `/24h` endpoint is **unusable** as a trailing-24h source (as of 2026-08-10 a complete
  UTC-day aggregate whose newest data is ~24–48h old); the
  true rolling-24h is composed from the healthy `/1h` grain at the fetch layer
  (`pipeline/lib/market/marketfetch.mjs` `loadAll24hRolling`, `js/quotecore.js` consumers). Every
  volume-denominated gate/floor is calibrated to that corrected scale. Full story: the
  `loadAll24hRolling` header (the ONE home); history + the count-matched floor table in
  `a3e08de:PLAN.md` (VOL24).
- `computeQuote` turns raw prices + the 2h band + the 24h stats into the **row model** — Guide,
  Quick/Optimistic (robust `robustBand` edges), momentum tell, pressure, break-even, regime.
  Every surface renders that row; none re-derives prices. The canonical rendered shape is the
  **table v2** column set (`CLAUDE.md` "Market analysis workflow").

---

## Flow B — the opportunity screen (`screen-flip-niches.mjs`)

```
fetch liquid universe (/latest + /1h + rolling-24h)
      │
      ▼
gateCandidates ──► per flip-niche SPEC (js/flip-niches.mjs: gate·edge·rank·falling·validators)
      │            band / churn / value  — declarative, driven by mode lookup (P4c)
      ▼
two-sided liquidity + --min-gpd attention floor + per-spec falling doctrine   (S1)
      │
      ▼
validators (js/validate.mjs: reach · floor · trajectory · limit · dip-posture)  ── gate|inform per spec
      │
      ▼
rank + grade (js/estimators.mjs P(fill)/TTF  ·  js/rating.mjs letter)   ── subFloorFallback if empty (P6c)
      │
      ├──►  STDOUT table  (Est. buy/sell reconciliation pair by default; --raw = Quick/Optimistic)
      ├──►  screen.json   (written by DEFAULT every run → app Scan tab; --no-publish opts out.
      │                    "publish" = a LOCAL FILE WRITE, never a git commit; also dev-server POST /api/scan)
      └──►  suggestions.jsonl  (every surfaced row logged with shadow fields — see Flow E)
```

The flip-niche is a **data spec**, not a code branch: adding a niche registers a
`{key,pool,edge,rank,confirm,falling,gate,validators,defaultPath}` object. The `--mode` flag
selects which specs run (`all` = band+churn; value is explicit-only via `--mode value`/`--mode invest`). Doctrine home: `js/flip-niches.mjs` header
+ the `/scan` skill.

**Verify.** A digest scan checks each digest row at its card pair (`verifyRows` in `verify-pick.mjs`) before
printing; a row with no result prints no pick. Every other read that prints a buy price calls `verifyBlock`.

---

## Flow C — held-position judgment (`quote-items.mjs --positions`, `watch-positions.mjs`)

```
positions.json OPEN lots ─┐
offers.json book          ├─►  buildItemContext (pipeline/lib/market/item-context.mjs)
hold-thesis.json          │        │
.cache/watch-state.json ──┘        ▼
                            momVerdict gate tree (js/quotecore.js)  ── NO-READ · DIURNAL/SHOCK-WATCH ·
                                   │                                    CUT · LIST-TO-CLEAR · HOLD · …
                                   ▼
                            verdictPersistence (arm-then-confirm; Gate-2 CUT immediate)   (VN-1)
                                   │
                                   ▼
                            renderHeldVerdict → ONE label on BOTH surfaces (table cell + note)
```

- `momVerdict` is a **stateless gate tree** — it reads the market and emits a verdict. The
  RENDERED label is persistence-gated so a per-print flicker can't whiplash it. Vocabulary +
  gate order live in `pipeline/MONITORING.md` step 4 (the ONE home); the `/positions` skill
  interprets each verdict into an action.
- `watch-positions.mjs` is the **only writer** of `.cache/watch-state.json` (cross-pass memory:
  conviction, path weights, armed escalations). `quote-items.mjs` reads it READ-ONLY so the two
  surfaces can't disagree. A declared thesis (`declare-thesis.mjs` → `hold-thesis.json`)
  reframes the verdict as "exit / abort per plan" instead of band-flip churn (VN-2).
- Every held lot and resting bid carries the `◎ context` line (`pipeline/lib/signal/context-block.mjs`), which
  describes and changes no verdict.

---

## Flow D — the fill loop (the closed loop between suggestion and reality)

```
RuneLite Exchange Logger  ~/.runelite/exchange-logger/* ─────┐
coffer-manual.log (add-manual-fill.mjs inject/tombstone)     ├─►  sync-fills.mjs
mobile-fills.log (phone, contents API)                       ┘        │
                                                                      ▼
                          readLog → parseJsonLine → buildEvents → reconstruct
                                                                      │  collapseOffers + matchTrades (FIFO)
                                                                      ▼
                          fills.json          positions.json            offers.json
                          (event log)         closed=realised P/L        (live GE slots, LW1)
                                              open=inventory@avg cost
                                                    │
              DEFAULT: written to the working tree, ZERO git ──► localhost desk + every node surface read fresh
                                                    │
              --publish (on request only): fetch/ff (fold phone) + commit + push to main ──► deployed app fetches same-origin
```

- The logger's sources are `exchange_*.log` **and, since the 2026-08-26 plugin format switch,
  `exchange_*.json` + the live `exchange.json`** — and the extension carries money semantics: a
  `.json` sell terminal's `worth` is **NET of GE tax** (flagged `worthNet` at ingest, interpreted
  net-primary in `matchTrades`), while `.log`/`.txt` sources — `coffer-manual.log` and
  `mobile-fills.log` included — stay GROSS. The per-source convention table is
  `pipeline/FILLS-PIPELINE.md` §5.1 (SLT).
- `sync-fills.mjs` is **on-demand only** (the scheduler was eliminated — `pipeline/FILLS-PIPELINE.md`
  §12), and the **DEFAULT is LOCAL / zero-git** (Ben 2026-07-15): a bare run rebuilds the artifacts in
  the working tree with no fetch/commit/push — the cheap in-session read run at the top of every
  `/scan`/`/positions` (the `run-loop.mjs` watch pass does it every tick). **Publishing to the deployed
  app is on request only, via `sync-fills.mjs --publish`** — the only path that fetches/ff-pulls
  (folding phone trades) + commits + pushes. The desk reads fresh all day.
- `positions.json` is the FIFO-reconstructed truth: `closed` = after-tax realised P/L, `open` =
  inventory at real average cost, `unmatched` = pre-log sells, **`awaitingRebuy`** = a `keep` sold and
  not yet rebought (SM1), **`settled`** = a short that aged out undeclared past `SHORT_MAX_AGE_DAYS`
  and closed at breakeven, realised 0 (H1 — a rebuy now closes a short only inside the time/price gate
  or under a `hold-thesis` `reverseFlip:true` / REVIVE exemption), plus a **`pipeline`** metadata block. (The last two were missing from this list
  until 2026-08-09 despite having live rows — a consumer written from an incomplete key list silently
  reads "no change".) Reconstruction runs over `quarantineEvents(...)`, so `ignored-items.json` members
  are dropped BEFORE it — a missing item may be quarantined, not a bug. The reconstruction is shared so
  `monitor-offers.mjs` and `sync-fills.mjs` agree. Read `pipeline/FILLS-PIPELINE.md` §5.1 before
  touching it. `fills.json`/`positions.json`/`offers.json` are **ROOT-LOCKED** (app fetches them
  same-origin — README "Root data artifacts").

---

## Flow E — the learning loop (suggestion → outcome → retro → calibration)

```
every surfaced rec ──► suggestions.jsonl        (suggestlog.mjs; shadow fields: est*, asym,
   (screen / quote / watch)   │                  reachRelief, volDayRolling, path, validators, …)
                              ▼
                    join-outcomes.mjs  ── joins each suggestion to the fill that realised it
                              │           → outcomes.json (fill-time × band-percentile × liquidity)
                              ▼
                    analyze-record.mjs  ── read-only retro: per-flip-niche rollup + n-gated
                              │             tuning CANDIDATES (never retunes a constant itself)
                              ▼
                    F1 calibration  ── GATED on O1 sample thresholds (n≥30/cell, ≥5 cells);
                                        the many PLACEHOLDER constants graduate here, not before
```

This loop is *why* so many thresholds are labelled PLACEHOLDER: the system records what it
recommended (`suggestions.jsonl`, append-only, month-rotated) and what actually happened
(`fills.json`), and `analyze-record.mjs` surfaces the gap — but calibration (F1) stays gated
until the sample is large enough to be honest (process rule 4). The `/analyze` skill drives
this. Homes: `pipeline/lib/render/suggestlog.mjs`, the `/analyze` skill, `pipeline/FILLS-PIPELINE.md`.

---

## Entities in flow order (pointer — full inventory in README)

The **writer → reader** relationships, ordered by the flows above. Each file's authoritative
"what locks it / tracked?" row is in `README.md` ("Root data artifacts" + "Map of the repo");
this table is the flow view, not a second inventory.

| Entity | Written by | Read by | Flow |
| --- | --- | --- | --- |
| `latest/all24h/all24h-rolling/guide/mapping.cache.json` | `marketfetch` (pipeline `.cache`-style) | every read surface | A |
| `screen.json` | `screen-flip-niches.mjs` (writes by DEFAULT; `--no-publish` opts out) / dev-server `/api/scan` | app Scan tab | B |
| `positions.json` · `fills.json` · `offers.json` | `sync-fills.mjs` (ROOT-LOCKED) | app + all node surfaces | D |
| `hold-thesis.json` | `declare-thesis.mjs` | quote/watch verdict frame | C |
| `.cache/watch-state.json` | `watch-positions.mjs` (ONLY writer) | quote-items (read-only) | C |
| `.guide-history.jsonl` | `watch-positions.mjs` | quote-items (advisory) | C |
| `ignored-items.json` | app / manual | monitor/positions quarantine | C/D |
| `watchlist.json` | app + phone (contents API) | app (`js/ui.js`) + SIX node commands through the ONE reader `pipeline/lib/config/watchlist.mjs` — `screen-flip-niches.mjs` (watchlist section + the gate/reserve/render grants), `read-watchlist.mjs` (the dedicated surface, SEP16b), `quote-items.mjs`, `watch-positions.mjs`, `read-schedule.mjs`, `report-archive-gate.mjs` | B |
| `watchlist-meta.json` | hand-edited / agent-written (no automated writer) | `pipeline/lib/config/watchlist.mjs` role sidecar — read only for DISPLAY roles, never for membership | B |
| `suggestions.jsonl` | `lib/suggestlog.mjs` (every surface) | `join-outcomes` / `analyze-record` | E |
| `outcomes.json` | `join-outcomes.mjs` | `analyze-record.mjs` | E |
| `alerts.json` | **hand-edited (no writer)** | `trigger-alerts.mjs` — the trigger engine (N1) | — |
| `.market-archive.sqlite` | bulk /5m, /1h appends | per-item 5m/1h series, replay / retro | D/E |

---

## Control surfaces — who invokes what

- **Ben's plain-language asks route to ONE command** via skill triggers, else the generated `CLAUDE.md` table,
  most wrapped in a **skill** (`/scan`, `/positions`, `/overnight`, `/morning`, `/analyze`) that
  adds the judgment layer the script can't encode.
- **`run-loop.mjs`** is the loop tick: `watch-positions.mjs` + `screen-flip-niches.mjs --mode all`,
  scan gated on deployable capital, a sync per watch pass. A no-interval `/loop` drives
  it: `# pace:` sets the next wake or STOP.
- **`dev-server.mjs`** (LW4, localhost) serves the static app AND exposes `POST /api/scan`, so the
  app's Scan-tab "Refresh scan" runs a REAL local `screen-flip-niches.mjs --publish` (zero git).
- **CI** (`.github/workflows/checks.yml`) runs the `pipeline/ci/` guards on every push/PR: the
  cheap `checks` job (syntax, `run-tests`, `check-imports`, `check-dead-exports`, `check-daemon-safety`,
  `check-forecast-guards`, `check-verdict-guards`, `lint-arch`, `lint-docs`, `lint-skills`, `lint-comments`,
  `lint-plan-refs`, `lint-budget`, `build-registry`, `lint-guard-lists`, `check-warn-cap`, fills/positions parse) + the `smoke` job (headless-chromium app load).
  `lint-guard-lists.mjs` fails if this list drifts from `checks.yml`.
