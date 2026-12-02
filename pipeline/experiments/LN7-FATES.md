# LN7 fates: README `## Files` 364 KB to one line per file (PLAN-LEAN LN7)

Old text: `git show 281586d:README.md` (`## Files`, lines 97-3313). New text: the same section now.

Method, stated honestly. I did not re-verify every sentence. I (1) read the old entries for the js/, data-artifact, command and ci groups in full or in long excerpts and skimmed the lib, daemon and test groups; (2) read the module header or source for each file I shortened and wrote the new line from it; (3) ran an identifier scan: every backticked token in the old `## Files` text (2,591 distinct) was searched for in every other tracked file, and the 163 not found anywhere else were triaged below (most are literal formats, flag spellings or prose quotes, not facts). Tokens found elsewhere are DUPLICATE of code, a header or a doc by construction, though the scan cannot tell whether the host file states the same claim.

Fate key: DUP(home) = stated in that home; HIST = dated narrative or superseded approach, in git/CHANGELOG; KEPT = a short clause stays in the README line; NEEDS-HOME = live fact whose only home is README and which I did not keep in full (owner to decide); DERIVED = a number or count that rule 12 says never goes in prose.

## js/ (one line each now)

| Entry | Removed | Fate |
| --- | --- | --- |
| state, money-math, money-format, charts-*, marketfetch, market, trends, trendcore, quotecore | per-function API lists, rename history (R2, TC1, TD2), `fmtHourRange` DST detail, `vol24Of` rationale (kept one clause), `grossFromNet` ±2-scan derivation, "`net + TAXCAP`" | DUP(module header / function jsdoc; `grossFromNet`, `vol24Of`, `fmtHourRange` all in source); the `grossFromNet` algorithm text was README-only prose of code that exists in `quotecore.js` |
| forward-reach | primitive list, move history, "shared by three joiners only" warning | list DUP(header); warning KEPT; history HIST |
| reach-surface, exit-ev | four/six load-bearing properties each with "killed mutant" claims, measured violations (22,500 pairs, 155, 12.1pp), askStar plateau note | DUP(`reach-surface.test.mjs`, `exit-ev.test.mjs`, headers, `join-exit-ev.mjs`); measured counts HIST/DERIVED; "askStar lost" KEPT |
| windowread | ~25 sub-feature paragraphs (windowReliability, reachMargin, HF2 trigger, avgBound, multi-peak, reality guard, DT1-DT4, softBuy, asymPair, demandPressure, trajectoryRead, floorCeilingTrack, EC2 forming contradiction, PB1/Extension B removal) | DUP(function headers in `js/windowread.mjs`; identifiers verified present); the 71.2% vs 70.5% in-window touch figure, 21,013 item-days, 88.5% vs 53.1% = HIST/DERIVED; removed-feature notes (Extension B, `demandRegime`) = HIST |
| forecast | PF1 model, oscillation chunks 1/2/5/6, OSC_MIN_LEGS window-length warning (59.5% -> 99.9%) | DUP(`forecast.mjs` header and function header, `RANGE-PERSISTENCE-FINDINGS.md`) |
| validate, termstructure, valuescreen, desk-cadence, reverseflip, held-item-strategy, flip-niches, estimators, rating | per-validator list, gate vocab, RF1/RF4/RF6 chunk notes, bond opt-in (H2) detail, F-C holdDays, `admitMinNet` null semantics and "drop site covered by nothing" | DUP(headers; `admitMinNet`/`holdDays`/`isThinBigTicket`/`basePosition` verified in source, not in header); "drop site is covered by nothing" = HIST (test status, will drift) |
| quote, fillslog, github, table, ui, ledger, ledgercore, watch, watchcore, backup, main | already one-liners | KEPT |

## Data artifacts and root

| Entry | Removed | Fate |
| --- | --- | --- |
| fills/mobile-fills/positions/offers | PM/SM1/H1 wording | DUP(`FILLS-PIPELINE.md` 5.1a, 14.2); bucket list KEPT |
| .capital-state, heartbeat, cycle-watch | three-tier model prose, 90s staleness | DUP(`derive-cash-tiers.mjs` header); 90s KEPT |
| watchlist, watchlist-meta, `lib/config/watchlist.mjs` | loader counts (6 consumers / 10 sites / 2 double-readers with line numbers), MALFORMED-ENTRY walkthrough | counts DERIVED (deleted); behaviour DUP(`watchlist.mjs` header, `tolerant` verified in header); `buildMapping.resolve` String(token) mechanism HIST |
| hold-thesis, bid-thesis, own-picks, reverse-flip-state | write paths, TTLs, ruling refs | DUP(store module headers); TTLs KEPT |
| owned-items | skip-worktree procedure | NEEDS-HOME (only README and a memory note state it; KEPT in README line) |
| ignored-items | app Ignore-tab editor path, greenlist matching | DUP(`ignored.mjs`, `js/github.js`); KEPT in brief |
| suggestions.jsonl | ~60 lean-field paragraphs (guide, dwell, volSrc, askHeadroom, reachable, asym/admitSkip caveat, expGpDay pair, winClear, windowExit, capEff/weakDeploy, timedLap + bidBasis caveat, pathA, via/preRank/prePool/askPlacement, admission aggregate) | DUP(`suggestlog.mjs` header: verified present for bidBasis, volSrc, askHeadroom, windowExit, capEff, pathA, preRank, dwell, winClear, expGpDayLegacy, admitSkip); "guide not reconstructable" and 52-of-428 figure HIST/DERIVED |
| suggestions-archive, screen.json, set-scan-analysis, report-archive-gate | PB4 retirement history, VIZ-LAYER dates | KEPT briefly / HIST |
| docs/, plans/, .gitattributes | long doc blurbs | DUP(each doc's own first lines, `docs/PLANNING.md`); entries now one line each |
| `.cache` family, `.guide-history`, `.market-archive` | watch-state key schema, last-report shape, fill-surface cell schema and the 18.4pp vs 8.5pp figure | schemas DUP(`watchstate.mjs`, `cli.mjs`, `build-fill-surface.mjs` headers verified); `ci` vs `windowSpread` warning KEPT; figures DERIVED |

## pipeline/commands (47)

| Entry | Removed | Fate |
| --- | --- | --- |
| sync-fills, watch-log, dev-server, ensure-server, add-manual-fill, monitor-offers, run-loop, derive-cash, declare-*, reconcile, read-* | flag lists, env overrides, chunk-by-chunk history, render details | DUP(each header; `@ask`/`@does` tags feed `## Commands`) |
| screen-flip-niches | FD1/FD7 winners-vs-full semantics, `--archive-regime` (AF5b) full contract, SEP16 history | KEPT as clause (winners/full, refuse `--publish`, `archiveRegime:true`); detail DUP(header `archive-regime` verified; `dropAccounting` verified in source, not header) |
| watch-positions | V1-V6, HF2/HF3, FD4 stale-bid dedupe, RC-S1 co-log | DUP(header + `MONITORING.md`); `stalebid:<id>:<offer>` dedupe key KEPT on the stalebid line |
| read-window-range | AC4a placement, AC8 fold, `--lookback`, `--hourly`, `liveAgeTag` rationale incl. "`/latest` is uncached" and the list of unconverted age sites | flags DUP(header/source); `liveAgeTag` rationale NEEDS-HOME or RETIRED candidate (see below) |
| join-outcomes | schema v2/v3 notes, COD-3 weekly stamp, Ring-3 accrual | DUP(header); `--weekly-due` KEPT |
| join-asym-outcomes | 17.8 / 24.2 / 4.3 / 6.4 / 1.5 / 9.0 / 10.8 percent figures, rejected random-offset null (-36pp) | figures DERIVED (output prints them, `ASYM_MEASURED_*` in `emit.mjs`); rejected estimator DUP(header); direction KEPT |
| join-reach-outcomes | ragged-coverage, "cannot rank" derivation, H=6/24/96 sign flip, gap vs headroom | KEPT (short); full text NEEDS-HOME (header points at README) |
| join-reach-basis | M(1)=+2.3pp CI, never 2950 / recent 3493 / full 3668 / gate-all 4542, 5.3% excluded, r* map (1.29 / 1.76 / 2.05), vacuous-test story | r* map partly KEPT; counts DERIVED; mutation story HIST; NEEDS-HOME (`digest.mjs` header points at README) |
| join-exit-ev | null-branch narrative, acceptance check, EXECUTED_RETIREMENTS | KEPT (verdict + noise rule); rest DUP(header, `docs/BACKLOG.md` measured list) |
| join-fade-outcomes | decisive run numbers (400 items, 114,070 origins, base 26.1%, k=4 M +1.56pp CI, r* 2.6-3.0, big-ticket 7.3-8.1, secondaries 3.88 / 8.87) | verdict + `FADE_MIN_HOURS` = 4 KEPT; figures NEEDS-HOME (header says README is the ONE home) |
| read-exit-surface | delay-cost crossover, bailDrivenDrift, refusal levels, `MIN_COVERED_DAYS` reading | KEPT short; DUP(header + `read-exit-surface.test.mjs`); header's "Limits + what the gate measured: README's entry" now thin |
| read-watchlist, read-schedule, read-book, read-buy-limits | row-builder byte-diff caveat, `--json` vs dump shape, FETCH_CONCURRENCY=5, RF4 rows | divergences KEPT; rest DUP(headers); `--posture` removal HIST |

## pipeline/lib, ci, daemons, probes

| Entry | Removed | Fate |
| --- | --- | --- |
| lib/* (about 70 files) | design prose per module, SEP16b "known moved defect" (absent-`v24` ghost-spread note), MT2/PP-R reserve notes, FD4 stale-bid, EF/EPL notes | DUP(headers); SEP16b defect note NEEDS-HOME (item 7) |
| lib/signal/digest, lib/render/reachability | why-it-exists-as-module, circularity argument | DUP(headers; `reachability.mjs` header states the reasoning) |
| ci/lint-plan-refs | full design | KEPT as clause (header calls README the ONE home: owner may move text into the header) |
| ci/* others | per-guard design and honest limits | DUP(each guard's header: the CLAUDE.md CI section already says so) |
| daemons, probes | Phase/Chunk history | DUP(headers) |
| experiments | 10 KB narrative of each study and its result | DUP(`pipeline/experiments/README.md` + `*-FINDINGS.md`); null results KEPT as one clause each |
| tests | per-suite prose | DUP(each suite's header); 100 self-named suites grouped on one line |

## Needs a home (README-only live facts, for the owner)

1. `join-fade-outcomes.mjs` decisive-run figures (header: "RESULT + full caveats: README's entry, the ONE home"). Kept: verdict, k=4, r* range. Lost: sample sizes, per-class r*, secondary r* values. Suggest: move into the header or `docs/BACKLOG.md` measured list.
2. `join-reach-basis.mjs` and `join-reach-outcomes.mjs` result paragraphs (headers of `digest.mjs`, `reachability.mjs` point at README). Kept: direction and the r* window.
3. `lint-plan-refs.mjs` full design (its header claims README as ONE home). Kept: gate semantics and flags; lost only the 2-of-33 line-wrap anecdote.
4. `read-exit-surface.mjs` limits (its header and `docs/MARKET-ANALYSIS.md` line 779 point at README's entry). Kept: no-price-on-refusal, description-only, placeholders.
5. `read-watchlist.mjs` header says "Full note: README". Kept: two divergences, (thin) rows, no ledger write.
6. `pace.mjs`, `stalebid.mjs`, `hourly-lmh.mjs` headers also say "README entry"; each entry now holds only its one-line contract.
7. SEP16b known moved defect in `watchlist-report.mjs`: an item absent from `v24` renders as a one-sided ghost spread (line 47) because `d?.highPriceVolume || 0` cannot tell missing from empty. The behaviour is in code; the explanation of why it is a defect was README-only and is gone. Owner: add a one-line comment there or accept.

## RETIRED candidates (not retired by me; owner decides)

- `liveAgeTag` rationale and the "deliberately not converted" site list (`staleLive`, `staleLiveNote`, `read-book` SIZER mark, `book-model` `liveTxt`): historical audit text, unverifiable now.
- Remaining "was ... until <date>" corrections inside old entries (askHeadroom, `expGpDay` x6 to x2 sweep note, "three console surfaces" note): HIST, deleted with the entries.

## Doc-pointer and constants fallout

- `pipeline/test/lint-docs.test.mjs`: the matcher-not-collapsed floor was 40 compared glossed sites; deleting README's constant glosses (all in removed prose) leaves 29 live, so the floor is now 25. Check 3 still compares real sites.
- No other doc or skill pointed at a removed README section by name; "Root data artifacts" and "Map of the repo" (`## Map of the repo`, untouched) remain.
