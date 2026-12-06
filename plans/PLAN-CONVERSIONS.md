# PLAN-CONVERSIONS — price the legs of a conversion trade Ben chooses (item sets first)

Status: **OPEN 2026-12-05** (Ben: "start conversions"; the slot freed by the SIZE-FRONTIER and SCAN-PRECISION folds).
Chunk prefix `CNV` (`CV` is taken in PLAN.md's sha list). CNV1 shipped (0fb0908); CNV2 built; CNV3 and CNV4 stay gated. Reshaped 2026-12-05 after review: a pricing tool, not a screen.

## Decision it changes

How to price each leg of a conversion Ben chooses to do (sell the set, rebid the pieces, or the reverse), and the
ceiling the unfilled legs must stay under. It is a pricing tool for a trade Ben picks, not a screen that finds them
(review 2026-12-05: no cap-edge set ever showed an instant edge). **If it doesn't pay:** a conversion placed after
CNV2 lands, every leg filled, realised net > 0 after tax, by 2027-01-31; scored by a recipe + time-window join over
fills.json (the set sale and the piece buys are both there with timestamps; no book linking needed). Otherwise the
command and `conversion.mjs` are deleted.

## Context / diagnosis

- **Anchor incident: the Torva reverse flip, 2026-12-05.**
  - Sold the Torva armour set @ 414.999m. Tax was capped at 5m, so the net was 409.999m.
  - Rebid the three pieces: helm filled 170.251m and platebody 142.042m; legs bid 93.515m. Total 405.808m if the
    legs fill at the bid: a net of +4.191m (the plan at sale time was +4.44m, before the helm cost more).
  - Selling the three pieces separately at those prices would pay 8,116,160 in tax (`tax()` per piece); the set
    paid the 5m cap, so the cap saved 3,116,160 (a counterfactual, never part of the net).
  - Pricing it took about 12 hand runs (validate ×4, window range, hourly read, quotes, verify, pace)
    plus hand arithmetic for the "rebuy under 410m" ceiling. The book also can't link the set sale to
    the piece buys: the sale went to `unmatched`, and the pieces will open as flip lots that need
    manual withdraws.
- **How the tax works (confirmed in code):**
  - `tax(p)` in `js/money-math.js:9` is `min(floor(2% × p), TAXCAP)`, with `TAXCAP = 5_000_000` at
    `js/money-math.js:6`. Sells under 50gp are exempt, and so are bonds.
  - The cap applies **per unit sold**, so it only matters when one unit's price is ≥ 250m. It does not
    help decants or enchants: those items are cheap, so their edge is the price spread, not tax.
    Capital helps there through scale, up to each buy limit.
- **History:**
  - Decanting was a probe module (PM1, 6aba80b). It was deleted on 2026-12-04 (892a038) as "a small
    chronic edge on 41 items that was never traded".
  - BACKLOG Ideas has "set-to-component ownership (pieces to Ancestral set ≈ +1.95m once)".
  - Ben reverses the decant decision on 2026-12-05: "this changes my mind now because we have enough
    capital to abuse the tax cap".
- **Measured nulls this plan must respect (do not rebuild):** the certain-pair screen; the big-ticket patient
  pair (`join-asym-outcomes.mjs`: the pair rarely completes, worst on big-ticket); the both-leg argmax grid search
  (3.80% in sample, 0.48% out). A multi-leg patient trade compounds all three, so the instant basis always prints as the downside.
- **Measured 2026-12-05 (review, post-hoc, hourly averages):** only two sets price at or above the 250m cap point
  (Torva ~415m, Inquisitor's ~333m; Oathplate ~220m). Torva's instant net (inputs at instabuy, outputs at
  instasell) was positive in 0 of 247 hours, Inquisitor's in 1 of 252 (+0.79m). The Torva trade earned as a
  patient pair (set sold near the high, pieces rebid near the low) plus the cap: the shape the nulls above say
  rarely completes. At review time the helm and legs bids were still unfilled (the helm filled later).
- **Root cause of the hand work:** no command prices a trade that spans several items. `validate-item.mjs`
  and `verify-pick.mjs` each judge one item as a buy→sell flip. That judgment is also wrong for a
  conversion leg: on 12-05 verify said NOT NOW to the body and legs rebuys because it scored them as
  standalone flips.

## Rulings (proposed defaults, flagged for veto)

1. **Scope** (Ben 12-05): item sets (pack/unpack), decanting and enchanting. Later, the same recipe
   shape covers unf potions, ornament kits and combines. Enchants wait on ruling 5 (and on Ben's Magic
   level).
2. **Leg order and stalled legs.** *Default:* reverse (own the output form): sell the single expensive leg first,
   then rebid the inputs under the printed ceiling. Forward: fill every input leg before listing the output; never
   sell a form you don't own. The tool prints each open leg's age and the ceiling left; stepping a stalled leg or
   abandoning the trade is Ben's call (the tool holds state, Ben drives timing). Size ≤ the smallest leg's 4h limit
   (a null limit is not unlimited).
3. **No pitch bar.** The tool prices a trade Ben chose. It prints three bases (defined per leg side below) and
   never ranks or pitches. "Tax saved" is a counterfactual against selling the pieces, never part of the net.
4. **Pace.** *Default:* not shown. SZF6b measured pace at entry NO (2026-12-05); a per-leg pace read waits on
   PLAN-EXIT-PACE's PX1 rather than becoming a third ungated pace surface.
5. **Sets before decants.** Decants (and enchants) enter only after CNV2 passes on sets. The 12-04 decant deletion
   stands as evidence; its revival test is behavioural (a priced decant traded within the window), and the tax cap
   does not help it.
6. **Recipe data.** *Default:* the two cap-edge sets (Torva, Inquisitor's) inline in `conversion.mjs` until a
   screen is justified; names resolve through the mapping or fail loudly. Free, instant pack/unpack at the GE clerk
   is a game fact the repo cannot confirm: stated, not assumed silently.

## Existing scaffolding (build on, don't rebuild)

- **Item data:** `loadMapping` (`pipeline/lib/market/marketfetch.mjs:103`) gives id, name and limit.
  `fetchLatest` and `fetchTs` give live prices and series.
- **Per-leg levels:** rolling blocks, frontier and units-at-price in `pipeline/lib/market/levelvol.mjs`
  (`rollingBlocks:11`, `unitsAt:20`, `frontier:61`, `askFrontierRead:75`). The rung table is
  `rungLevels` (`pipeline/commands/validate-item.mjs:29`).
- **Tax and BE:** `tax`, `netMargin` and `isBond` (`js/money-math.js`); `breakEven` (`js/quotecore.js`).
- **Book:** `awaitingRebuy` / `beRebuy` match by itemId, so a set sale never closes a piece buy: not scaffolding
  here. Today's path is `add-manual-fill.mjs --type withdraw` for re-acquired gear. Never build on
  `js/reverseflip.mjs`: provisional `reverse-flip-gates` deletes it 2027-02-28 unless EPL2c wins.
- **Leg fill odds:** the EPC1 table (`join-zone-fills.mjs` `priceCard`), deep mode only; set legs sit in the
  pooled large class, and the table is itself provisional (`price-card`).
- **Rungs:** `rungLevels` is already exported from validate-item (a few lines over levelvol's `kOfN`); import it.

## Target architecture (one home per concern)

| Concern | Home |
| --- | --- |
| Recipes + math (pure) | `pipeline/lib/market/conversion.mjs`: inline recipes, `legNet(recipe, prices, {direction, basis})`, `taxSaved`, `remainingCeiling(recipe, filledLegs)` |
| Command | `pipeline/commands/read-conversion.mjs "<recipe or item>"`: one recipe, deep mode |
| Book linking | Later (CNV4); until then, withdraws |

Bases, per leg side: **instant** = buy legs at instabuy, sell legs at instasell (the certain downside); **live edge**
= buy legs at instasell, sell legs at instabuy; **frontier** = buy legs at the frontier bid, sell legs at the
frontier ask (k = 6/8).

## Staged chunks

- **CNV1: `conversion.mjs` math + fixtures.** Torva 12-05 golden from fills.json events: set sale 414,999,000 →
  net 409,999,000; platebody 142,042,000 and helm 170,251,000 filled; legs at the 93,515,000 bid → +4,191,000
  (PLANNED until the legs fill; re-pin from the real fill). Tax saved on the pieces is a counterfactual, never in
  the net. Plus: a set under the 250m cap point (tax saved 0); a bond leg (exempt).
- **CNV2: `read-conversion.mjs` deep mode.** For one recipe: the three bases, the remaining-leg ceiling given the
  legs already filled (from fills.json events: completed buys of each input leg after the sale, within the trade
  window, minus legs resold in it; a set sale opens pack, a piece sale opens unpack once a set buy follows or with
  `--direction unpack`; positions.json cannot hold withdrawn pieces), each open leg's age, and each leg's `rungLevels` ladder with its EPC1
  completion rate. `@ask`: "price the conversion for X", "rebid the pieces", "how's my set trade?". On demand only: never part of
  `/scan`, `/positions` or the loop (Ben 2026-12-05). Provisional
  `conversions` (decide-by 2027-01-31, the pass test above).
- **CNV3: recipe table + screen, only if earned.** Opens only if a spread-only set (no cap edge) shows a positive
  instant net in the archive; otherwise never built.
- **CNV4: book linking (after a CNV2 pass).** A `convert` manual line that consumes input lots at cost and opens
  the output lot at their summed cost. Read FILLS-PIPELINE §5.1 and §10 first; its own adversarial review.

## Encoding boundary

- **Encoded:** the recipe, tax per leg (via `tax()`), the three bases, the remaining-leg ceiling, leg ages.
- **Judgment (Ben):** whether to do a conversion at all, leg order when ambiguous, stepping or abandoning a stalled leg.

## Bookkeeping per chunk

- README registry entry at file creation (`conversion.mjs`, the command).
- `build-registry.mjs --write` after the `@ask` tags.
- CHANGELOG entry for each landing.
- MARKET-ANALYSIS: a short "conversions" section, reconciled with the probes tombstone (decants wait on ruling 5).
- The BACKLOG idea "set-to-component ownership (pieces to Ancestral set ≈ +1.95m once)" moved here 2026-12-05; spread-only (no cap edge), so it waits on CNV3.
- GLOSSARY: "conversion", "remaining-leg ceiling".
- `provisional.json` entry `conversions` in CNV2.
- No APP_VERSION change: pipeline only.

## Honesty

- **Single anchor:** n = 1 conversion ever (Torva, the legs still filling at drafting time). The pass test passes on
  one trade and cannot tell "unused" from "unprofitable": an absence by 01-31 deletes the tool either way.
- **Reach is not fill:** every leg's rung is a reach measure, not a fill rate. A multi-leg trade
  multiplies the fill risk, and a stalled input leg leaves you holding unmatched pieces. The deep mode
  prints the instant basis so the downside is always visible.
- **Leg odds are class rates:** EPC1 pools items; a leg's own item may differ, and P(all legs) assumes the legs
  are independent.
- **The 12-04 decant deletion still holds as evidence.** CNV2's pass test is whether conversions are
  traded, not just whether an edge exists.

## Verification

- **CNV1:** the golden Torva numbers match to the gp.
- **CNV2:** re-running deep mode on the Torva set at the 12-05 prices reproduces today's hand table and
  the 409.999m ceiling.
- **Every chunk:** passes the `checks` CI, plus an adversarial review per CLAUDE.md rule 10.
