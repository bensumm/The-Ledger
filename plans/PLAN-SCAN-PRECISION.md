# PLAN-SCAN-PRECISION — does a verify-pick PASS mean what the pitch says?

Status: **DRAFT v1 (2026-12-03)**, opened by Ben ("go on all three") from the 2026-12-03 desk investigation
(`pipeline/.cache/investigation-2026-12-03.md`, gitignored; items 4, 8–11 and 15). Chunk prefix `SCP` (written
`**SCPn —` so `lint-plan-refs.mjs --collisions` sees them; none collide). Runs beside PLAN-BIG-TICKET's
sequence; its deadline is the `verify-pick` provisional entry (2027-02-28).

**Decision it changes:** which `/scan` rows are pitched (verify-pick's status, and which warnings demote a PASS),
and which inform notes print beside them.
**If the answer is "no effect":** the rules and notes that carry no information are deleted (the `verify-pick`
entry's own outcome: "cut the over-firing rules, or delete"); nothing new is gated.

## 1. Context / diagnosis

**Owner's session, 2026-12-03 (anchors).** A Vial of blood bid was NOT NOW at 7,455 and 7,501, then a 7,505 bid
filled 589 units from real sellers hours later. Frost dragon bones PASSed at 6,414→6,619 while its quote said "not
profitably buyable now". Diabolic worms PASSed at 2,341→2,499 while the quote showed `dwell FILL-NOW … net −1/u`.
One `--scan` sweep returned 28 PASSes, most carrying a ⚠⚠ or "ask reached only k/14" warning. Every one is n=1 or
one sweep: leads, not findings.

**Owner's session, 2026-12-04 (anchor: "even fading items can be profitable").** An Ancestral robe top bought
while its highs faded sold at the ask overnight. That day's big-ticket sweep, re-judged offline with
`sellEarlyTrigger` demoted, turned Masori body PASS ⚠ (recent peak highs well above its ask) and Masori mask (f)
PASS ⚠ (ask above the prior day's peak high). The trigger reads fading + lagging and ignores how much room is
left. One session, one sweep: a lead for SCP2's room cell, not a finding.

**Confirmed in code (2026-12-03):**
- `judge` (`verify-pick.mjs:157-162`): FAIL (shown NOT NOW) if any gating rule fails, else UNKNOWN on a gating
  unknown, else PASS. `WARN_RULES` (`:153`) never change status; a warned PASS prints `✅ PASS … warn:` (labels since 2026-12-04: ✅ PASS / ⚠ NOT NOW / ❓ UNKNOWN).
  The bid-side ⚠⚠ "market pulling away" (`:69`) is a warning; the ask-side ⚠⚠ `sellEarlyTrigger` gated until 2026-12-05 (owner: now a warning). From then a sell-early row is a PASS, so every SCP2 cell's population moves: the real run reads a `--ledger` copy of `suggestions.jsonl` cut at the demotion commit; later rows are post-hoc.
  `bidNotTouched` and `staleReach` are warnings. Of the Vial NOT NOWs, 7,501 was over its max buy (7,496,
  `bidAboveMaxBuy`); the gating rule behind 7,455 is not in the brief (it quotes only a `bidNotTouched` warning). A
  later 7,505 NOT NOW (`fadingBidAboveTodaysLow`) failed on the fading trend alone; whether Ben's own print drove
  it is PLAN-BIG-TICKET BT22's test, not a finding here.
- **The "contradictions" mostly evaluate different prices.** The quote's "not profitably buyable now" fires when
  the LIVE instasell exceeds the max buy for the exit (`quote-items.mjs:447-455`, `js/forecast.mjs` `whenBuyable`);
  `dwell FILL-NOW` is the live spread (`:491-509`). verify-pick scores the screen's patient bid. Both print with
  opposite tones and neither names its price. verify-pick imports none of those reads (`:11-22`).
- `askReachDecay` (`hourly-lmh.mjs:218-243`) is the share of each day's hours at or above the ask over 3 days;
  verify's reach counts days touched. It renders in the quote, digest, watch and window-range views and has no
  `provisional.json` entry (CLAUDE.md rule 13b).
- `fadeEntryRead` (the quote's `▽ exit side fading`) shares the unchecked pace below.
- `windowReliability` (`js/windowread.mjs:1692-1723`, `WINDOW_RELIABLE_R` 0.6, placeholder) marks a profile
  UNRELIABLE, but its peak/dip windows feed verify-pick unchecked: `askAbovePeakLevel`, `askRarelyReached`,
  `peakWindowMissing` via the `--window peak` trio (`:223`), and the pace behind `sellEarlyTrigger` and
  `bidPullingAway` via `hourProfile` (`:207`). `fadeEntryRead` (`hourly-lmh.mjs:114`) is unchecked too.
- The `verify-pick` entry's pass test cites "the owner's fail list", which is written nowhere (only
  `provisional.json` and a comment at `verify-pick.mjs:151`).
- verify-pick logged nothing to `suggestions.jsonl`, so no verdict could be scored against what followed (SCP1 fixes it).

**Already measured, not reopened:** EPL2 (2026-12-02): a bid at p25 of 14 daily lows filled 21% against the band
bid's 69%, with no edge. One deep fill does not overturn a rate (brief item 4).

## 2. Rulings (proposed defaults, flagged for veto)

- R-SCP-1 (horizons ruled by Ben 2026-12-03): a pitched pick is scored at 2h, 6h, 24h and 72h after the verdict:
  did the bid fill by each, then did the ask, and the pair's net after tax. Ben's offers rarely stay up past 6h,
  so the short horizons carry the bid read and 72h mostly serves big-ticket exits. The 72h tail sets the last
  scorable row.
  - **Fill rule, amended pre-data 2026-12-04 (accepted by Ben 2026-12-04).** Before: the EPL2d model through
    `expectedfill.mjs`. Now: max-hour on the EPL2d cell (the running max of each hour's fill chance) is the primary,
    with strict and EF1 as bounds.
  - Why: on 1,048 of Ben's real offers EF1 over-predicted fills, worse with exposure (78% vs 48% on 8–24h rests),
    while max-hour was close to calibrated (PLAN-ENTRY-PLACEMENT, EPL2e's fill-model note).
  - A separation whose sign flips under either bound is FILL-FRAGILE.
- R-SCP-2: the owner's fail list is SCP0 (written 2026-12-05).
- R-SCP-3: no new gate ships without a measured gain; a rule or note that separates nothing is deleted.
- R-SCP-4: BT22 (own-offer prints) lands first; rows it flags are excluded from SCP2's scoring.

## 3. Existing scaffolding

verify-pick `RULES` / `WARN_RULES` / `judge`; `suggestlog.mjs` `logSuggestions`; the 1h/5m archive and
`frozen-market.mjs`; `placement.mjs`, `expectedfill.mjs`, `cluster-ci.mjs`, `frozen.mjs` (import, never edit);
`windowReliability`; EPL2's result (PLAN-ENTRY-PLACEMENT); `join-reach-outcomes.mjs` and `join-asym-outcomes.mjs`
as precedent scorers.

## 4. Target architecture

No new live module. verify-pick logs its rows (SCP1); one registered scorer, `join-verify-outcomes.mjs`, reads
them and the archive (SCP2). Changes to rules stay in verify-pick's `RULES`; reliability checks go where the
profile is consumed; price labels go where the quote line is built.

## 5. Staged chunks

- **SCP0 — the fail list (Ben).** SHIPPED 2026-12-05: five conditions (ask under break-even after tax, bid above max
  buy, buy limit spent, no live price, ask printed on ≤ ASK_BLOCK_MAX_DAYS days) in verify-pick's header, pinned by a
  test; `fadingBidAboveTodaysLow` and `foldUnderBreakEven` became warnings (Ben: a warning is the reading agent's
  soft fail; their unknowns no longer block, 169 of 218 logged UNKNOWNs). PRIOR LOOK (post-hoc, decides nothing): of 37 real buys placed within 3h of a verdict on the same item,
  neither rule fired on any filled buy; the Primordial boots loss (-838k) passed both. SCP2's cut at the sell-early
  demotion precedes this change, so its scored population is unchanged.
- **SCP1 — log every verdict** (SHIPPED 2026-12-04; rows also carry `decay` and `fade` for SCP2's two note cells). verify-pick appends one row per pick (script `verify`): status, every rule's result
  including warnings and unknowns, the pair, the live trio, any resting own offer (side, price, filled; the join
  computes BT22's flag, so SCP1 need not wait for BT22). Same commit: a `provisional.json` entry
  `ask-reach-decay` (decide-by 2027-02-28, pass test = SCP2's decay cell; otherwise delete the note). Files:
  `verify-pick.mjs`, `suggestlog.mjs` (its header is the ledger schema: the new `verify` script), `provisional.json`,
  tests (a row per pick; a warning recorded without changing status).
- **SCP4 — the quote names its price.** "not profitably buyable now" and `dwell FILL-NOW` say they judge the
  live price (`at live 6.5k`), so a PASS at a patient bid no longer reads as contradicted. Text only: an encoded
  fix, no provisional. Files: `quote-items.mjs`, `emit.mjs`, their tests.
- **SCP2 — the scorer** (BUILT 2026-12-04: `join-verify-outcomes.mjs`, frozen at its `FROZEN-AT`; pre-registered and frozen blind on synthetic data, before it sees any real row). Forward
  on SCP1's rows: the pace rules (`sellEarlyTrigger`, `bidPullingAway`, `fadingBidAboveTodaysLow`) need `/latest`
  prints and cannot be replayed from the archive; the rest only if `frozen-market.mjs` reproduces the trio. Cluster
  unit item-day (`cluster-ci.mjs`); a 72h outcome tail means the last scorable row is ~3 days before the deadline.
  `provisional.json` `join-verify-outcomes` in the same commit (decided with the `verify-pick` entry). Cells: PASS vs PASS ⚠ (per warning) vs NOT NOW (per gating rule) on R-SCP-1's outcome; the reach
  rules on resting bids; whether the quote's live-price reads separate PASS outcomes; whether ask-reach decay adds
  anything beyond day-count reach; whether `▽ exit side fading` separates PASS outcomes; peak-window rules on UNRELIABLE vs reliable profiles;
  `sellEarlyTrigger` NOT NOWs split by room, the row's `peak.ask.cushionNow` ÷ ask, above vs below a cut frozen
  with the scorer (seed 0.5%, placeholder; SCP1 rows already carry both fields), scored against PASS rows the
  same way. Power printed; a cell under its bar is descriptive.
- **SCP3 — act.** Per rule or note: warning → gate, gate → warning, or DELETE; a reliability check where the
  UNRELIABLE cell shows harm; `sellEarlyTrigger` gating only under the room cut if the room cell separates. Decides the `verify-pick` entry by 2027-02-28. Each change carries its own test and,
  if unproven, its own entry. Files: `verify-pick.mjs`, `windowread.mjs` consumers, the scan skill.

Order: SCP0 and SCP1 now (rows accrue only from SCP1), SCP4 any time, SCP2 frozen blind beside SCP1, run before
2027-02-28, then SCP3.

**Underpowered default (proposed, flagged for veto).** Ben's scans run on a few days a month and their rows cluster
by sweep and item, so per-rule cells will likely stay descriptive. The `verify-pick` entry then decides on its own
20+-pick test against SCP0's list; no rule is promoted or deleted on a descriptive cell; extending the date is
Ben's call.

## 6. Encoding boundary

The scan skill's warning-to-pitch lines (`scan/SKILL.md:196-207`) stay judgment until SCP3; each line whose
warning is deleted goes with it. "Only a PASS is pitched" and "NOT NOW is dropped silently" stay.

## 7. Bookkeeping

`PLAN.md` used ids at registration (`SCP0`–`SCP4`); README entry for `join-verify-outcomes.mjs` at
creation and its `@ask`; `build-registry.mjs --write`; skill `version:` bump with SCP3; pipeline-only, no
APP_VERSION.

## 8. Honesty

The anchors are one session. "Most of 28 PASSes carried a warning" is one sweep. `WINDOW_RELIABLE_R`, the
horizons in R-SCP-1 and every verify threshold are placeholders. A touch is not a fill even under the model; the
forward rows are Ben's own scans, so the sample is what he looked at, not the market.

## 9. Verification

- SCP1: a fixture run writes one row per pick with every rule's result; status byte-identical to before.
- SCP4: the two quote lines name their price; nothing else in the quote output changes.
- SCP2: selftest on a synthetic market where the right answer is known both ways; frozen before real data; the
  verdict lines are the result.
- SCP3: each changed rule has a fixture flipping its status; mutation fails it.
