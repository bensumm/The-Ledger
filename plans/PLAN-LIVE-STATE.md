# PLAN-LIVE-STATE — RuneLite's state files augment the log with present state

Status: **draft v2 (2026-12-07): augment, not replace (Ben ruled).** Nothing is built. Chunk prefix `LS`.

**Decision it changes:** what a session trusts for "which offers are open", "how many slots are free", "how
much cash is idle" and "do I really hold this lot". Today all four are reconstructed from the Exchange Logger
or stated by Ben. **If the answer is "no better than the log":** delete the reader (LS1) and this plan; nothing
else will have shipped on top of it, because LS2 gates the slot chunks.

**The split, in one line:** the Exchange Logger stays the record of what happened and when (fills, partials,
placements, cancels, tax). The RuneLite files answer what is true now (slots, coins, item counts).

## Context / diagnosis

Ben, 2026-12-07: "getting live state might be easier this way", with a brief naming two sources RuneLite
writes while the client runs. Then, on what it buys: "We can check cash for free and the number doesn't get
stale, and we can verify item quantities and fill in gaps if we desync from a mobile session." Both sources
were opened and checked on this machine the same day:

- **`~/.runelite/profiles2/$rsprofile--1.properties`**, a Java properties file (`\:` escapes).
  - `geoffer.rsprofile.<id>.<slot>`: one JSON value per occupied slot with `itemId`, `quantitySold`,
    `totalQuantity`, `price`, `spent`, `state`. A missing key is an empty slot. It carries **no timestamp**.
  - `grandexchange.rsprofile.<id>.tradeHistory`: a capped rolling list of trades (`b` buy flag, `i` item,
    `q` qty, `p` price, `t` epoch ms). One list per account.
  - `grandexchange.rsprofile.<id>.buylimit.<itemId>`: an ISO instant per item. Not in the brief; found in the file.
- **`~/.runelite/Data Exports/container_{bank,inventory,equipment}.json`**: one `{id, quantity, name}` object
  per line, written by the Data Export hub plugin. The bank file refreshes only when the bank is opened.

Anchor incident, the same read: the properties file showed **two finished, uncollected slots** (a bought
big-ticket and a sold stack) beside the three resting offers. `offers.json`, generated five minutes earlier,
showed only the three.

Confirmed in code:

- `activeOffers` keeps BUYING/SELLING only, so a finished, uncollected slot reads as free.
  `pipeline/lib/capital/book-model.mjs` documents this as an accepted simplification and ships a caveat string
  that calls the free-slot count an upper bound.
- The Exchange Logger emits only on a slot state change. After a client restart the log shows every untouched
  slot as EMPTY. Three pieces of code exist only to guess around that: `pipeline/lib/reconstruct/logblind.mjs`,
  and `restartBlindSuspects` / `suspectBidEscrow` in `pipeline/lib/reconstruct/offers.mjs`. `watch-positions.mjs`
  prints "ask possibly still @ X ⚠ … verify in-game" from them. BACKLOG item 20 is an open defect in the same guess.
- Idle cash is an anchor Ben states (`derive-cash.mjs <amount>`, stored by `pipeline/lib/capital/cash-anchor.mjs`)
  run forward through fills by `derive-cash-tiers.mjs`. Its header names the one thing it cannot see: an
  off-ledger outflow or a missed log. The bank export's first line is the coin stack.
- Nothing compares the book's open lots against what the account holds. A phantom lot, a personal-use
  withdrawal or a missed phone trade is found only when Ben notices (`/positions` §2, the REMOVE-tombstone rule).
- BACKLOG records "restart-blind fills are unrecoverable from the exchange log". `tradeHistory` is a second
  record of trades that the log does not feed.

Why the files cannot replace the log (checked 2026-12-07, one read):

- `geoffer` has no timestamps, so placement time, resting age, reprices and cancels exist only in the log.
- `tradeHistory` skipped the partial fills on an open offer. One Black chinchompa ask logged six partials in
  sixteen minutes and none appear in it, and that item's buy entries sum to whole lots. It looks like one entry
  per finished offer. One item, so a lead, not a rule.
- An offer that rested and was cancelled unfilled leaves no trace in either file. The deep-bid fill result and
  the price card (EPL4) are built from those failures.
- `tradeHistory` held 1,024 entries, which looks like a cap; the newest 200 covered about four days.
- The frozen studies awaiting runs read the archive built from the log; changing their source would break
  their registrations.

Not confirmed, and each is a chunk's first job, not an assumption:

- **How soon the properties file is written after an offer changes.** First evidence (LS1, 2026-12-07 evening):
  the file is saved on a timer, on the zero second, not on each offer change. It showed offers the log had already
  cancelled; the log was ahead each time. While logged out the slots freeze with no bound on the lag, and any
  plugin re-saves the file, so its age is not the slots' age. LS2 measures the gap; FILLS-PIPELINE §10 is
  corrected.
- **Whether `tradeHistory` holds fills that happened while logged out**, and what time it stamps them with (LS6).
- **What the `buylimit` instant means.** One value sat about four hours after a buy, so it looks like the
  reset time. Unverified.

## Rulings

Decided (Ben, 2026-12-07):

1. **Augment, not replace.** The log stays the only source of fills and times; the files supply present state.
2. **Cash comes from the account, not from Ben.** "We can check cash for free and the number doesn't get
   stale." The containers re-anchor cash whenever the bank file is newer than the stored anchor, and the
   figure prints its source and age. A stated `derive-cash.mjs <amount>` stands against a larger drop for a day: the
   exports name no account.
3. **Item counts are checked against the account, and a mobile desync is filled in.** LS5 and LS6.

Proposed defaults, each open to veto:

4. **Per slot, the newer source wins, and the output says which.** A log row for a slot stamped after the
   properties file's save time wins for that slot. The properties file wins only where the log has nothing newer,
   which is the restart-blind case. (Revised 2026-12-07 after LS1: a whole-file comparison would let a stale
   save resurrect a cancelled offer.)
5. **A holdings mismatch never edits the book.** The tool prints the ready `add-manual-fill.mjs` line; Ben or
   the session runs it. The source logs stay the only thing a correction writes to.
6. **Read-only, and no account id in the repo.** The reader never writes under `~/.runelite`. The active
   `<id>` is picked at run time (the one with offer keys, newest trade as tie-break) and is never printed,
   logged to a tracked file, or put in a fixture.
7. **The deployed app is out of scope.** It cannot read local files; `offers.json` keeps its shape (additive
   fields only), because the app and frozen studies read it.

## Existing scaffolding

- `pipeline/lib/reconstruct/offers.mjs`: `activeOffers`, `offersSnapshot`, `episodePlacedTs`. LS3 feeds
  these a corrected slot state; it does not replace them.
- `pipeline/lib/capital/book-model.mjs` (`buildBook`, the slots view) and `read-book.mjs`.
- `cash-anchor.mjs` / `derive-cash-tiers.mjs`: the anchor store, the forward derivation, the injection detector.
- `pipeline/lib/capital/ownedledger.mjs` and `declare-owned.mjs`: owned qty folded from fills.
- `loadMapping` (`pipeline/lib/market/marketfetch.mjs`): id to name, cached.
- `watch-log.mjs`: the local daemon that already regenerates on a log change.

## Target architecture

One new module, `pipeline/lib/live/runelite-state.mjs`, is the only code that knows the two paths and the
properties escaping. It exposes pure parsers plus one fs seam that takes the directories as arguments (the
faked-home rule: tests pass fixture dirs, never a faked `USERPROFILE`). Every value it returns carries the
source file's modified time. Consumers ask it for `slots`, `tradeHistory` and `containers`; none of them
parse a file. The log stays the source of fills and times.

## Staged chunks

**LS1 — the reader and a print command. Built 2026-12-07.** `runelite-state.mjs` and `read-live-state.mjs` (`@ask` "what's in
my slots right now?", "what does RuneLite say I hold?"). Prints slots with state, the three containers' ages,
and the coin total. No consumer changes.
*Files:* the two new files, a test, README entries. *Verify:* fixtures for escaping, an empty slot, two
accounts, a missing export directory; the command runs against the real files.

**LS2 — measure the write lag (gates LS3 to LS6).** A script under `pipeline/experiments/` that, on each
sync, records properties modified time, newest log line time and whether the two slot views agree, to a
gitignored file. *Pass test:* over one attended session with at least ten offer changes, the properties view
matches the log within two minutes every time. *Fail:* LS3 is dropped, the reader is kept only for LS4 and
LS5 if those still stand, and the brief's "saved shortly after" claim is corrected in FILLS-PIPELINE §10
either way. The two-minute bar is a placeholder; LS2's own data replaces it.

**LS3 — slots from both sources, per slot (ruling 4).** Where the log has no row for a slot newer than the
properties file's save, offer existence, state and filled qty come from `geoffer`. Times always come from the
log, joined on slot, item and price. The ignored-items quarantine applies to both views (bonds are
quarantined, so `offers.json` omits them while the properties file lists them). A finished, uncollected slot counts as occupied and
prints as `collect slot N`. `offers.json` gains nothing the app must read.
*Files:* `offers.mjs`, `book-model.mjs`, `read-book.mjs`, `watch-positions.mjs`, `monitor-offers.mjs`, tests.
*Verify:* a fixture where the log is restart-blind and the properties file is not; the book's slot count on
the anchor incident reads five occupied.

**LS3b — delete the restart-blind guesses.** Only after LS3 has run for a week of sessions with no
disagreement: delete `logblind.mjs`, `restartBlindSuspects`, `suspectBidEscrow`, their notes and tests, the
book's upper-bound caveat, and BACKLOG item 20. A mechanical deletion, separate from LS3's behaviour change.

**LS4 — cash from the containers (ruling 2). Built 2026-12-08.** Coins in bank plus inventory (plus platinum
tokens) become a LIQUID anchor (coins + unspent gp of bids open then), dated at the NEWER file: the export
rewrites on each change, and the older date double-counted a bid placed between the two writes. Flow after it
is each offer's growth, so a resting bid is not subtracted twice. A drop with no bank save since is held
(a deposit box, seen on the first read). Design and limits: the header of `derive-cash-tiers.mjs`.
*Honest limit:* coins sitting in an uncollected GE slot are in neither file; LS3's slot view supplies them.

**LS5 — holdings check (ruling 3). Built 2026-12-10** (`holdings.mjs`; a set counts for its pieces). For each open lot: book qty against bank + inventory + equipment + the unsold
remainder of its sell offer + an uncollected buy. One line per mismatch, only when the bank file is newer
than the lot's last fill. `declare-owned.mjs list` shows the container qty beside the folded one.
Ships with a `provisional.json` entry. *Pass test:* it flags a real mismatch Ben confirms, or a seeded one in
a fixture, without a false line on an ordinary session.

**LS6 — fill in a mobile desync.** Builds on LS5: when an item's account count disagrees with the book, look
for `tradeHistory` entries for that item with no matching fill in `fills.json`.
- A match gives qty, price and side: print a complete `add-manual-fill.mjs` line, with `--time` from the entry
  and marked as the offer's end time, not its fill time.
- No match gives the qty gap only: print the line with the price left for Ben to state.
First job is the measurement: after one real mobile trade, does it appear in `tradeHistory` at the next
login, and with what time? If it never appears, LS6 keeps only the qty-gap line. Never writes a fill.
*Files:* `runelite-state.mjs`, the LS5 surface, a test. *Verify:* a fixture with a phone buy absent from
the log; one real mobile trade checked by hand.

**Order:** LS1, then LS4 and LS5 (Ben's two asks, which need no lag measurement), then LS6, with LS2
running alongside and gating LS3 and LS3b.

**Considered, not built:** replacing the log with the files (rejected above: no times, no partials, no
unfilled offers, capped history); the `buylimit` keys (they see the same client-side buys the log does, so they add
no coverage to `read-buy-limits.mjs`); the questhelper bank list (a second copy of the bank export); any
write to RuneLite's files.

## Encoding boundary

Everything here is encoded. Skill prose changes are deletions: the "suspect logger lag before the book" step
in `/positions` §1 shrinks to reading the source line LS3 prints, and the capital question in §5 becomes
conditional on anchor age. Dispositions are recorded in `docs/SKILL-TRIAGE.md` in the chunk that makes them.

## Bookkeeping & compatibility

- README entry for each new file in the commit that creates it; the LS2 output file goes in `.gitignore`.
- `offers.json`: no field removed or renamed. The frozen studies that read it are not edited.
- `FILLS-PIPELINE.md` §8 and §10, `pipeline/MONITORING.md` and the `NOT LISTED` wording are reconciled in LS3.
- Pipeline-only; no `APP_VERSION` bump. `check-daemon-safety.mjs` is re-read before `watch-log.mjs` watches a
  second directory.
- Memory notes "NOT LISTED → logger lag" and "RuneLite open ≠ logged in" are revisited after LS3b.

## Honesty

- The lag bar in LS2 and the one-week wait in LS3b are placeholders with no data behind them.
- The bank file is only as fresh as the last time the bank was opened. Every figure from it prints its age;
  LS4 holds a coin drop with no bank save since its anchor, and LS5 stands down when it is older than the lot it checks.
- Fills made on the phone or while logged out reach the account files only at the next login and bank
  open. LS6 recovers the quantity; it recovers the price only if `tradeHistory` records the trade.
- A count can disagree for reasons that are not a desync (personal use, loot, a keep): LS5 prints the gap, it
  does not name the cause.

## Verification

Per chunk above. Across the plan: every changed line runs against the real files once, a separate agent
reviews each chunk, and the reader has no test that points at a faked home directory.
