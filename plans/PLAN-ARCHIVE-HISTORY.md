# PLAN-ARCHIVE-HISTORY — let the history reads use the archive's depth

Status: **v3 (2026-11-30). Ben approved HD0 + HD1 (built, see CHANGELOG); HD4 is open and veto-flagged (default
LEAVE IT).** Two adversarial rounds applied. v1's weekday read (HD2) and its test (HD3) were dropped; see "Dropped
from v1". Chunk prefix `HD`.

**Decision it changes:** whether an attended "how has X behaved historically / is now cheap" answer rests on the live
~15-day feed or on the archive's full history, and whether agents route that question to an archive read at once.
**If the answer is "no effect":** nothing is deleted; this is plumbing, a doc correction and routing. No provisional entry.

## Context / diagnosis

Ben, 2026-11-30: "Isn't the entire point of the archive to provide more data points? Why is it when I ask something
like 'Historically is it a good time to buy item X given previous trends from Sunday->Monday and now is Monday at
midnight', the agent fetches live data instead of using our archive." Anchor incident: **the Sunday→Monday read**, where
an agent answered from 2 weekly pairs and told Ben the archive "would give about 4". The archive held 26.

Measured 2026-11-30 on `pipeline/.market-archive.sqlite`: 1h runs 2026-05-29 → today with almost every day full; 5m
from 2026-07-09, patchy before August. Two short days fall inside live's 15-day reach (2026-11-14, 2026-11-19).

Confirmed in code:

- `read-window-range.mjs:170` takes its history from `fetchTs(r.id, '1h')` (live, ~365 points ≈ 15.2 days). It opens
  the archive (`:154`) only for the 5m reach read. `read-trajectory.mjs` re-execs it, so it inherits the limit.
- `read-exit-surface.mjs:416` already reads full-depth archive 1h on an attended surface. `quote-items.mjs:385,803`
  passes 120 days of archive to the WK4 ◇ dislocation read, but that read compares today's mid with a **15-day**
  trailing mean (`lib/signal/dislocation.mjs:28`, `TRAIL_DAYS`); the 120 days only assign its class. It is silent until
  today has ≥3 hourly rows (`TODAY_MIN_ROWS`, so before ~03:00 local: the anchor's "Monday at midnight"), for
  unclassified items, and inside its neutral band. Its cells were calibrated before the 2026-09-30 era. It is not a
  deep-history answer.
- Nothing prints the archive's real depth. Stale depth prose that agents quote: `archive-series.mjs` header ("~70 days
  at 1h and ~30 days at 5m"), `:155` ("~71d … SHALLOWER than live"), `:164`, `:166`, `fill-surface.mjs:302` ("30d
  deep"), `pipeline/test/archive-6h-pin.test.mjs:13`, and present-tense README lines (~`:1367`, `:1943`, `:2063`, and the
  archive-series entry ~`:2254`, "until the archive passes 91.25d").
- Root cause of the routing failure: no `@ask` sends "historically / longer history / is now cheap" to an archive read,
  so the agent picked the closest live command.

## Prior measurements: why there is no weekday read here

PLAN-WEEKLY-CYCLE (folded; `git show 6d0d970:plans/PLAN-WEEKLY-CYCLE.md`):

- **WK2:** no per-item weekly cycle at universe scale (0 FDR discoveries in 2,516 tested items). "Measured, too thin,
  don't build."
- **§1:** a class-level weekday tilt in a 5-item gear basket only. **§3:** the calendar rule is EV-negative, with an
  adversely selected bail. **WK1:** amplitude-lane completion flat by weekday.
- `docs/BACKLOG.md`: "The weekly window does not clear tax."
- **WK3/WK4:** dislocation vs a trailing reference does carry conditional yield. It shipped as the ◇ line.

So the honest answer to "is Monday midnight historically a good time to buy X" is the deep per-day table plus a deep
range line (where live sits between the archive-span floor and ceiling), with the weekday tilt named as
measured-not-tradeable, plus the ◇ line when it speaks. The plan routes there instead of building a new
per-item weekday statistic the record already says isn't demonstrable.

## Rulings (proposed defaults, each flagged for Ben's veto)

1. **Opt-in, default byte-identical.** A bare `read-window-range` run is unchanged. Depth is asked for with
   `--lookback N`.
2. **`--lookback` deepens description only.** It lengthens the `--trajectory` printed rows and adds one labelled deep
   range line. Everything else stays on the live 14-night `tdays`, **including the numbers inside the trajectory block**:
   `trajectoryRead`'s floor/ceiling/`livePos`, `floorCeilingTrack`'s classification and projected next-day band, and
   `driftExitFrom`'s drift-adjusted exit. Also reach counts, quantiles, `hourProfile` and the 5m read, unless `--nights`
   is given explicitly. Reason: a 120-day "touched x/N" or floor across regimes reads as a fill probability. `--hourly`
   is out of scope (its `--days` breakout is already covered by live, and `askReachDecay` shares its series).
3. **Guards keep live depth.** `phase()` and everything passed into `guardCtx` are computed on the last 365h, never the
   deepened series. Measured by the reviewer: 82 of the top 300 items flip `phase` between 365h and 180d of history, 75 of
   them spike/decay → base, which switches OFF the diurnalForecast post-shock refusal (the Snape grass class).
4. **Quoted prices stay live** (archive-series header; PLAN-ARCHIVE-FIRST-FUNNEL risk #3).
5. **A weekday condition, if Ben still wants it tested, goes into PLAN-ENTRY-PLACEMENT's EPL2** as one registered
   secondary cell on its honest panel (day-cluster interval, Holm), not into a second harness here.

## Existing scaffolding

`archiveSeries` (the ts→timestamp adapter), `archive.seriesFor`; `fetchTs`; `windowStats`; `phase()`
(`js/quotecore.js`); `backfill-archive.mjs --dry-run` (already prints present/missing counts and the hole list with
zero fetch, `:103-115`); the ◇ dislocation read; `read-exit-surface.mjs`; `js/forward-reach.mjs` (for any EPL2 cell).

## Target architecture

- **One seam:** `history1h(handle, id, { days, live })` in `archive-series.mjs`, beside `archiveSeries`. It returns
  archive rows for `[now − days, now]`, filling **any** bucket the archive lacks within live's span from the live series
  (byte-exact there per the header), plus `basis { archiveFrom, archiveTo, liveFilled, gaps }`. It degrades to the live
  series when the archive is missing or locked.
- `read-window-range` keeps two series: `series` (live, unchanged; feeds every estimator and guard) and `deep` (from
  `history1h`, only under `--lookback`; feeds the descriptive tables). The "two series" split is the guard.

## Staged chunks

### HD0 — say how deep the archive is
- `backfill-archive.mjs --dry-run` prints the oldest and newest bucket per grain (span) beside its existing hole list;
  `--days all` checks the whole span. Open the DB read-only in dry-run mode (it opens read-write at `:96` today).
  No `@ask` (built 2026-11-30): CLAUDE.md is at its byte ceiling, and the anchor agent's "30 days" came from this
  very dry-run, which now prints the full span on every run.
- Delete every stale depth figure listed above (rule 12). Point the header at `--dry-run` instead.
- Files: `backfill-archive.mjs`, `archive-series.mjs` (comments), `fill-surface.mjs` (comment),
  `archive-6h-pin.test.mjs` (comment), README (the stale lines above + the flag's entry).
- Verify: a fixture DB with a known span and gap → printed exactly; run on the real archive.

### HD1 — `--lookback N` on read-window-range (and so read-trajectory)
- Add `history1h`. Under `--lookback L` (implies `--trajectory`), compute a second `deepDays = windowStats(deep,
  { nights: L })` (the table is capped by `nights`, `read-window-range.mjs:345`, not by series depth). `deepDays` feeds
  ONLY the printed rows (each gaining a 3-letter local weekday) and `result.trajectory.days`, plus one labelled line:
  `deep range (L d): floor X (date) · ceiling Y (date) · live at Z%`, with the 2026-09-30 era boundary marked in the
  rows. The live `tdays` keeps feeding tr, fc, the projection and `driftExitFrom`. One basis line
  (`1h basis: archive <from>→<to> · live-filled <n>h · gaps <n>h`), **only under `--lookback`**.
- Promote `archive-series.mjs`: remove its `@provisional-api` marker and the `archive-series-adapter` entry in
  `pipeline/ci/provisional.json`. Its pass test ("consumed on a live surface") is already met by quote-items and the scan.
- Routing (the root-cause fix): one `@ask` on **`read-window-range.mjs`** (build-registry rejects an `@ask` flag the
  file's own code never reads, so it cannot live on the read-trajectory wrapper; measured in round 2): "historically /
  longer history / how has X done over months / is X cheap vs history / Sunday→Monday for X" → `"<item>" --trajectory
  --lookback 120`. read-trajectory's usage text gains `--lookback` as documentation. Regenerate the ask table with
  `build-registry.mjs --write`.
- Files: `archive-series.mjs`, `read-window-range.mjs`, `read-trajectory.mjs` (usage text), `provisional.json`,
  `pipeline/test/` (new seam test), README.
- Verify:
  - (a) Seam fixture: overlap identical; an interior hole inside live's span filled from live; a missing DB → the
    live series.
  - (b) Guard pin (built as the structural `pipeline/test/lookback-guard.test.mjs`, mutation-checked): `phase` and `guardCtx` are equal with and without `--lookback` on a fixture whose 180-day history
    flips `phase` (mutation-check: feeding `deep` to `phase` must fail the test).
  - (c) Estimator pin: the `--json` reach/quantile fields AND `trajectory.classification/floor/ceiling/projected` and
    the fc note text are identical with and without `--lookback` (no `--nights`).
  - (d) Default path: with `COFFER_FETCH_CACHE=1` (`marketfetch.mjs:72-101`, sha1-keyed; `/latest` TTL 60s, or a
    hand-written far-future-`ts` cache file for a durable fixture), the old and new code give identical `--json` minus
    the volatile age fields. No stub harness exists; this is the recipe.
  - (e) A real `read-trajectory.mjs "<liquid item>" --lookback 120` shows ~120 local days.
- No `js/` change, no APP_VERSION bump (pipeline-only).

### HD4 — (optional, veto-flagged) scan weekdayProfile at archive depth
- `screen-flip-niches.mjs:2406` passes the `wfSeries` already in hand (archive 1h, `:2335`) to `weekdayProfile`,
  falling back to `ts1h`, so cells go from n=2–3 to 4. No new seam. It is a lean with no measured value (WK1/WK2), so the
  default is **LEAVE IT**.

## Dropped from v1 (adversarial review, 2026-11-30)

- **HD2 (a `--weekday from:to` shift read)** and **HD3 (a predictive test deciding HD2):** WK2 already measured no
  per-item weekly cycle. HD2 compared Monday with the already-gone Sunday, where the decision needs a forward outcome. Its
  quantities were undefined (`windowStats` days have no mid). HD3's within-item permutation ignores cross-item same-week
  shocks (anti-conservative), had 8 post-era weeks to work with, scored sign rather than after-tax magnitude, and reused a
  universe EPL had flagged as survivorship-biased. Any weekday test belongs in EPL2 (ruling 5).

## Encoding boundary

Encoded: archive depth (`--dry-run` span), the basis line, the guard/estimator pins (tests), the `@ask` routing. Judgment:
whether a historical lean justifies a buy stays with Ben and the trio; `verify-pick` is unchanged. Prose retired: the
stale depth figures. No skill prose added.

## Bookkeeping per chunk

README entries (HD0 flag change, HD1 seam + flag); `build-registry.mjs --write`; the `provisional.json` removal in HD1;
`check-imports`/`check-dead-exports`; the plans ceiling (4 open, under the target of 5; don't `lint-budget --bless` before
this file is committed); CHANGELOG per chunk; no APP_VERSION bump.

## Honesty

- Longer history is not more independent evidence: the archive spans two eras (the 2026-09-30 guide change) and
  several regimes. The deep table is description; it prints era boundaries rather than pooling silently.
- Archive 1h equals live only inside the 15-day window. Older buckets are what bulk-1h served at the time; which source
  is "truer" back there is unknown (archive-series header).
- 1h averages are touch proxies; every reach figure is an upper bound.

## Risks

- **Archive staleness:** if `cache-warm` stopped, live fills the last 15 days and the basis line shows the gap.
- **A future consumer feeding `deep` into an estimator or guard:** `lookback-guard.test.mjs` (structural); (c)/(d)
  were measured once at build, not encoded.
- **A large DB on a read path:** opened read-only and best-effort (the `:154` pattern); a locked DB degrades to live.
