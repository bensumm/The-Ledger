/* quotecore.js — DOM-free quote model + canonical market-table cells.
   Pure ESM: imports only money-math.js + money-format.js (also pure), references no window/document.
   Importable by BOTH the browser app (js/quote.js, trends.js, ui.js) AND node
   pipeline scripts (chunk 3 quote-items.mjs/screen-flip-niches.mjs, chunk 5 bank.mjs) — keep it that way.

   The canonical market table (CLAUDE.md "Market analysis workflow"):
     Item | Guide | Mid | Buy@ Quick / Opt | Sell@ Quick / Opt | Net/u Quick / Opt (ROI) | Vol/d | Regime
   - Quick = transact now: buy at live instasell (latest.low), sell at live instabuy (latest.high).
   - Optimistic = patient 2h-band edges over the last 24×5m points, ROBUSTIFIED (Bar E, robustBand): the
     p10 low / p90 high on a dense side (≥ BAND_EDGE_MIN_SAMPLE prints), the raw extremum on a sparse one,
     so a lone flier can't inflate the surfaced edge. The MOMENTUM tell keeps the true raw min/max.
   INVARIANT (guaranteed by construction below): optBuy ≤ quickBuy and quickSell ≤ optSell.
   The MIDDLE relation is NOT one: a crossed feed (quickBuy > quickSell) is a real market condition
   this file DETECTS at the reliability check and labels 'feed-inversion' — measured at ~17% of a
   live snapshot — and `ordered:false` is how it travels. Code downstream must stay total on it.
   The 2026-07-03 bug that inflated an edge 2.5× came from mixing bases (24h percentiles vs
   live quotes). Here the optimistic edges are CLAMPED against the SAME live quote, so the
   optimistic side can never be worse than the quick side — the mixing can't happen.

   ⚠ "Quick" is NOT "what I'll get if I click right now" (2026-07-17, Ben's 5-item live-fill
   check). quickBuy/quickSell are built from the wiki `/latest` endpoint's recent AVERAGED
   low/high, not the literal top-of-book price at the instant of a real click — so at execution
   time the two legs can sit on the WRONG SIDE of the live spread from what the label implies.
   Evidence: Ben ran five real 1-unit instant buy→sell round trips (RuneLite, logged in
   fills.json/positions.json `closed`) and compared them against `Quick`'s own net pulled via
   `quote-items.mjs --raw` moments later. Four of five were clean comparisons (the fifth, blood
   rune, was mid-move and not comparable) and all four showed the model's quickBuy/quickSell
   reversed relative to the real fill order, with the true round-trip loss (spread minus 2% tax)
   running 3–5× worse than Quick's own quoted net — e.g. Prayer potion(4) modeled net −80 vs
   actual −276; Super restore(4) modeled net 0 vs actual −417; Ruby dragon bolts (e) modeled −25
   vs actual −93; Raw anglerfish modeled −15 vs actual −81. HONESTY (process rule 4): this is
   n=4, same-day, one account — NOT a calibrated multiplier, just an observed "3–5× worse in a
   small sample." Practical takeaway: before treating Quick's net as an achievable immediacy
   baseline, do a literal instant-cross test (buy then immediately sell, 1 unit, check the real
   fill in fills.json) rather than trusting the averaged quote. Pointer: `docs/MARKET-ANALYSIS.md`
   §1 for the one-line cross-reference; this header is the full writeup — don't duplicate it. */

import { tax, netMargin, TAXCAP, isBond, bondFee } from './money-math.js';
import { fmtP, fmt } from './money-format.js';
import { windowStats, floorCeilingTrack } from './windowread.mjs';   // R2 (PLAN-SIGNAL-RECENCY): the shared slope-asymmetry primitive replaces regimeDrift's single 3d-vs-14d median delta (both are pure js/ modules — windowread imports nothing from quotecore, so no cycle)
export { tax, netMargin } from './money-math.js';   // re-export so node consumers (chunk 4.1) get the ONE tax impl
// Break-even list price: the smallest sell price `s` that still nets ≥ `buy` after the GE tax —
// i.e. the smallest integer s with s - tax(s) ≥ buy. The ONE definition shared by the app, the
// pipeline monitor, and the analysis scripts (chunk 4.1) so tax/break-even math can never drift.
// PIECEWISE, matching money-math.js tax() exactly (BE1) — the plain ceil(buy/0.98) is the *uncapped*
// inverse and is wrong in tax()'s two flat regions:
//   • buy < 50            → buy       (a sell under 50gp is tax-exempt: tax(s)=0, so s=buy clears)
//   • buy > 250m − TAXCAP → buy+TAXCAP (the 2% cap binds: floor(s·0.02) hits TAXCAP=5m at
//                                       s ≥ TAXCAP/0.02 = 250m, so tax is flat 5m and true BE is
//                                       buy+5m — ceil(buy/0.98) OVERSTATES it, e.g. a 1.633b bow
//                                       demanded 1.666b vs 1.638b true)
//   • otherwise           → ceil(buy/0.98)   (uncapped region — unchanged legacy formula)
// The crossover (buy > TAXCAP/0.02 − TAXCAP = 245m) and smallest-s correctness at every region
// boundary are brute-force-proven in pipeline/test/quotecore.test.mjs (BE1 fixtures).
// BOND exception (opts.bond, with opts.guide): bonds pay NO 2% sell tax, so the smallest sell that
// recovers the flip's cost is just buy + the 10%-of-guide retrade fee (shared bondFee). Non-bond callers
// pass no opts → the legacy tax-capped piecewise below (byte-identical).
export const breakEven = (buy, opts) => {
  if (opts && opts.bond) { const fee = bondFee(opts.guide); return fee == null ? null : buy + fee; }
  if (buy < 50) return buy;
  if (buy > TAXCAP/0.02 - TAXCAP) return buy + TAXCAP;
  return Math.ceil(buy/0.98);
};
// Inverse of breakEven for WINDOW-CLEAR PRICING (PLAN-WINDOW-CLEAR B3): the LARGEST integer buy whose
// break-even + `margin` still lands at/under a reachable exit `sell` — i.e. the max buy with
// breakEven(buy) + margin ≤ sell. This is the tax-EXACT form of the /scan WINDOW-CLEAR back-solve, so it
// MUST live beside breakEven (CLAUDE.md: breakEven is "the ONE definition" — an inverse implemented
// anywhere else is a second tax-math home that would drift). A plain (sell − margin)·0.98 is WRONG in the
// two flat regions breakEven is piecewise over, so this mirrors them exactly (target = the largest
// break-even the exit can carry = sell − margin):
//   • target < 50            → target        (sub-50 sells are tax-exempt: breakEven(buy)=buy, so buy=target)
//   • target > 250m          → target−TAXCAP (the cap binds: breakEven(buy)=buy+TAXCAP → buy=target−5m; a
//                                             ·0.98 here UNDER-shoots the true max buy)
//   • otherwise              → floor(target·0.98)   (inverse of ceil(buy/0.98); floor picks the max buy)
// Bond exception via the same opts (bonds pay no sell tax; breakEven=buy+bondFee → buy=target−bondFee).
// Returns null when no profitable buy exists (sell − margin below the smallest break-even). `margin`
// defaults to 0 (the break-even-neutral max buy). Round-trip against breakEven is brute-force-pinned in
// pipeline/test/quotecore.test.mjs.
// The tax-exact inverse of breakEven (PLAN-WINDOW-CLEAR B3). CONSUMED by quote-items.mjs's #6 forecast
// line (the profitable-buy target for whenBuyable). CAVEAT for callers: the exact back-solve wants the
// WITHIN-WINDOW-REACHABLE exit — optSell is the ask that doesn't clear in-window, so passing it OVER-states
// the entry ceiling (conservative for an inform read). The dedicated exact surface is `read-window-range.mjs
// --exit <ask> [--margin <gp>]` (#9, built 2026-07-15 — back-solves the buy AND shows the exit's in-window
// reachability so a rarely-printed, over-stated exit is flagged). Pinned by quotecore.test.mjs.
export const maxBuyForExit = (sell, margin = 0, opts) => {
  const target = sell - margin;                                   // the largest break-even the exit can carry
  if (opts && opts.bond) { const fee = bondFee(opts.guide); if (fee == null) return null; const b = target - fee; return b >= 0 ? Math.floor(b) : null; }
  if (target < 0) return null;
  if (target < 50) return Math.floor(target);                     // sub-50 tax-exempt: breakEven(buy) = buy
  if (target > TAXCAP/0.02) return Math.floor(target - TAXCAP);    // tax-capped region (target > 250m)
  return Math.floor(target * 0.98);                               // uncapped: inverse of ceil(buy/0.98)
};
// grossFromNet(net) — exact sell-side inverse of tax(): the SMALLEST integer g with g − tax(g) ===
// round(net) (PLAN-SALE-LOG-TAX — `.json`-era sale logs record `worth` net of tax; the ONE-tax-home
// rule pins this beside breakEven, which answers ≥ and overshoots where two g share one net). A
// preimage sits within ±2 of round(net/0.98) or net+TAXCAP (cap region); lower center scanned first.
// Fractional net inverts the rounded value (≤1gp, display-only — realised never routes through this).
// Bond caveat: tax()-based, so the tax-exempt bond shares matchTrades' latent bond gap (reconstruct.mjs).
export const grossFromNet = (net) => {
  if (net == null || !Number.isFinite(net)) return null;
  const n = Math.round(net);
  if (n <= 0) return n;
  for (const c of [Math.round(n / 0.98), n + TAXCAP]) {
    for (let g = c - 2; g <= c + 2; g++) if (g - tax(g) === n) return g;
  }
  return null;   // unreachable for integer net ≥ 0 (pinned by the round-trip sweep in quotecore.test.mjs)
};
// Total lot value (qty × avgCost, i.e. capital at risk — NOT per-unit) at/above which a 2h
// breakdown against a rising regime is CLEARED rather than held (chunk 6 cut-trigger). Named +
// tunable; lives here (the shared node+browser module) so reviewPositions and quote-items.mjs --positions
// use ONE constant and can never drift.
export const BIG_TICKET_GP = 10_000_000;
// The two big-ticket predicates (SEP9a). Same threshold, two different quantities: a per-UNIT price
// (guide, mid, bid, unit cost) or a whole-LOT value (qty × cost). Compare through these, never bare.
export const isBigTicketUnit = price => price != null && price >= BIG_TICKET_GP;
export const isBigTicketLot = value => value != null && value >= BIG_TICKET_GP;
// V3 lot-context softening of the Gate-D clean-momentum CUT-CANDIDATE (see momVerdict). A lot
// bought less than FRESH_HOURS ago is DEFINITIONALLY underwater on the instant-clear price — a
// patient fill hasn't had its thesis window to work yet — so the "a genuine trough would have
// recovered by now" persistence-cut doesn't apply, "by now" being minutes. PLACEHOLDER (Ben's
// chosen 1h start) — monitor the real loop cadence and tune; cited nowhere as calibrated. Softens
// ONLY Gate-D; it NEVER touches the Gate-2 breakdown CUT.
export const FRESH_HOURS = 1;
// WAIT — an underwater lot of an item up to 100m is not cut on a 2h break or on persistence in its first two weeks.
// Fourteen-month 5m replay (2025-11 to 2026-12), sales asked at the instabuy: both triggers lost to waiting, and a
// sale of what is still under break-even on day 14 gained a little outside major updates (5-100m; no clear gain below).
// Under 100k cutting and waiting were close in calm weeks (provisional: cheap-wait). Over 100m, bonds and very thin items keep the cut matrix.
// Under 5m the replay needed 50m gp traded a day; quieter items wait untested. The replay
// asked for 25 trades a day over 14 days; WAIT_MIN_VOL reads ONE day, so it sits lower to keep a verdict from flipping.
export const WAIT_CHEAP_GP = 100_000, WAIT_MIN_GP = 5_000_000, WAIT_MAX_GP = 100_000_000, WAIT_MIN_VOL = 10;
export const WAIT_BE_DAYS = 7;       // from this lot age the ask goes to break-even
export const WAIT_SELL_DAYS = 14;    // from this age, still under break-even, selling at the instabuy is an option
export const COOLING_RATIO = 0.99;   // last 12h mid under this share of the prior 48h mid = cooling (provisional: cooling-ask)
export const WAIT_ASK_Q = 0.85;      // the quicker ask: this quantile of the last 24h of instabuy prints
export const isWaitUnit = unitCost => unitCost != null && unitCost >= WAIT_MIN_GP && unitCost <= WAIT_MAX_GP;   // the 5-100m rules: first ask, bid ceiling, cooling step
export const isWaited = unitCost => unitCost > 0 && unitCost <= WAIT_MAX_GP;

// --- PLAN-3 underwater-triage tunables (named, not magic numbers) --------------------------
// GATE 0 (quote reliability). A live /latest print older than STALE_QUOTE_MIN minutes is stale
// for a LIQUID item; for a THIN item (rare prints) the effective threshold is scaled UP to
// STALE_INTERVAL_MULT × the item's own typical inter-print gap (so a 4h-old instabuy on a
// liquid book is stale, while the same age on an item that trades twice a day is normal).
export const STALE_QUOTE_MIN     = 90;
export const STALE_INTERVAL_MULT = 3;
// QUICK_FRESH_MIN — the DISPLAY/PACE freshness bar, deliberately MUCH shorter than the 90-min
// reliability floor above. The reliability floor answers "is this even a price?" (→ NO-READ); this
// answers "is this a LIVE tick, or an old print I'd be wrong to quote as-is / run a pace comparison
// off?". A /latest side aged past this is not stale enough to void the quote, but it IS stale enough
// that (a) any rendered "live instabuy/instasell" must carry its age, and (b) the reach-margin pace
// read must NOT treat it as today's live price. Anchor: a 64-min-old godsword instabuy (39.75m) sat
// under the 90-min floor, rendered as live, and drove a false "lagging pace" read while the true live
// price had fallen ~500k (2026-07-21). PLACEHOLDER pending F1 — same honesty note as the gate consts.
export const QUICK_FRESH_MIN     = 15;
// minimum populated 5m windows in the 2h band to trust it as a real two-sided price.
export const MIN_BAND_WINDOWS    = 3;
// GATE 1 (diurnal). current 2h activity < QUIET_RATIO × the series' median 2h activity ⇒ a quiet
// (liquidity-trough) window; yesterday's same-clock window counts as a dip if its band low was
// ≥ DIURNAL_DIP_MARGIN below the series median low, recovered if prices later rose ≥
// DIURNAL_RECOVER_MARGIN back above that dip.
export const QUIET_RATIO             = 0.5;
export const DIURNAL_DIP_MARGIN      = 0.03;
export const DIURNAL_RECOVER_MARGIN  = 0.03;
// GATE 2 (shock vs bleed). a down-move concentrated in ≤ SHOCK_MAX_NEWLOWS new-low windows on a
// ≥ VOL_SPIKE_MULT× volume spike, then stabilizing = a one-off shock; ≥ BLEED_MIN_NEWLOWS
// distributed lower-lows still at the lows = a bleed (repricing under way).
export const SHOCK_MAX_NEWLOWS   = 3;
export const VOL_SPIKE_MULT      = 2.5;
export const BLEED_MIN_NEWLOWS   = 4;

/* --- type-7 quantile / median: the ONE shared home (SF-1) ---------------------------------------
   quotecore.js is lowest in the import graph, so the type-7 linear-interpolation quantile lives HERE and
   js/termstructure.mjs + pipeline/lib/retrojoin.mjs re-export/alias it (was three drifting copies).
   TWO shapes, so every caller keeps its exact contract:
     - quantileSorted(sortedAsc, q) — REQUIRES an ascending array (does NOT sort); q clamped to [0,1],
       empty → null. Used by robustBand's dense-side edge + termstructure (its mids arrive pre-sorted).
     - quantileOf(arr, q) / median(arr) — sort a COPY first (never mutate the input), empty/absent → null.
       The sorting convenience used by retrojoin's q25/q75 and quotecore's own `med` regime/phase math.
   median(arr) === the classic mean-of-two-middle median (type-7 at q=0.5 is byte-identical to it). */
export function quantileSorted(sorted, q){       // type-7 linear interpolation over an ascending array
  const n=sorted?.length||0;
  if(!n) return null;
  if(n===1) return sorted[0];
  const pos=(n-1)*Math.min(1,Math.max(0,q)), base=Math.floor(pos), rest=pos-base;
  return sorted[base+1]!=null ? sorted[base]+rest*(sorted[base+1]-sorted[base]) : sorted[base];
}
export const quantileOf = (arr, q) => (!arr || !arr.length) ? null : quantileSorted([...arr].sort((a,b)=>a-b), q);
export const median = arr => quantileOf(arr, 0.5);
const med = median;   // internal alias for the regime/phase/activity math below (was a private copy)
const cap=s=>s?s[0].toUpperCase()+s.slice(1):s;

/* --- regime-shift guard (MOVED here from trends.js so Trends + quotes share one impl) ----
   "Which way has the price LEVEL moved?" — the flat/rising/falling label surviveMode's per-niche doctrine and
   rateItem's regimeFactor read. Operates on a
   6h-timestep series (points with avgLowPrice/avgHighPrice/timestamp).

   R2 (PLAN-SIGNAL-RECENCY): the read is now floorCeilingTrack's slope-asymmetry CLASSIFICATION over
   the daily-bucketed 6h series — replacing the old single 3d-vs-14d MEDIAN DELTA. The delta couldn't
   tell a still-decelerating faller from an item that just turned the corner (the Letvek "Falling
   −13%" mislabel of a recovering item), because it had no slope/duration — just two medians and a
   subtraction. floorCeilingTrack (two projectTrajectory calls under the hood) reads the floor and
   ceiling slopes SEPARATELY + a discrete floor-break, which IS the recency-weighted signal.

   FIELD-COMPATIBLE: still returns {ok, driftPct, recentMed, priorMed} so regimeFactor's froth haircut
   and the display %-cell are unchanged — driftPct is recomputed as the recent-3-day vs prior daily-mid
   median delta (same idea, on daily buckets) — PLUS `classification` (the 6-way label) that regimeLabel
   maps to flat/rising/falling.

   DATA-SOURCE NOTE (R2): this gate classifies off the 6h ARCHIVE series (ts6h — deeper backfill), whereas
   `read-trajectory`/`read-window-range` classify off the 1h /timeseries. The two can disagree on the same
   item (different granularity + history depth), so a user cross-checking the gate's regime via the verify
   tool may see a different label — expected, not a bug. Kept on 6h deliberately (out of R2 scope to unify). */
export const REGIME_MIN_DAYS = 5;   // fewer daily buckets than this ⇒ unknown (floorCeilingTrack's own floor)
export function regimeDrift(points){
  if(!points || points.length<2) return {ok:false};
  // bucket the 6h series into full-LOCAL-day low/high (today auto-excluded; windowStats().days is the exact
  // floorCeilingTrack input). EC2: DELIBERATELY no `forming` — a GATE reads COMPLETED days only, stable intraday.
  const stats=windowStats(points, {nights:20, wStart:0, wEnd:0});
  if(!stats || !Array.isArray(stats.days) || stats.days.length<REGIME_MIN_DAYS) return {ok:false};
  const fc=floorCeilingTrack(stats.days);
  if(!fc) return {ok:false};
  // backward-compat driftPct/recentMed/priorMed: the recent-3-day vs prior daily-MID median delta (the
  // old 3d-vs-prior idea, recomputed on the daily buckets so regimeFactor + the display cell are stable).
  const mids=stats.days.map(([,n])=>(n.low!=null&&n.hi!=null)?(n.low+n.hi)/2:(n.low??n.hi)).filter(v=>v!=null);
  const recentMed=med(mids.slice(-3)), priorMids=mids.slice(0,-3), priorMed=priorMids.length?med(priorMids):null;
  const driftPct=(recentMed&&priorMed)?(recentMed-priorMed)/priorMed*100:0;
  return {ok:true, driftPct, recentMed, priorMed, classification:fc.classification, floorDir:fc.floor.dir, ceilingDir:fc.ceiling.dir};
}

/* The classification → {flat, rising, falling} mapping (R2). NAMED EXPLICITLY as a visible, Ben-vetoable
   decision (Fable's review note): only the DECISIVE down/up trajectories move the gate + grade; the
   ambiguous middle stays FLAT, so the swap does NOT newly-exclude a maul-shaped hold (flat floor, easing
   ceiling) that the old ±5% delta would have called flat. PLACEHOLDER mapping pending F1.
     crash-risk, cooling                    → falling  (a floor BREAK, or BOTH tracks decaying)
     healthy-trend                          → rising   (floor AND ceiling rising)
     compressing-up, mild-cooldown, ranging → flat     (floor holds / ambiguous — NOT a faller) */
export const REGIME_FALLING = new Set(['crash-risk', 'cooling']);
export const REGIME_RISING  = new Set(['healthy-trend']);
export function regimeLabel(regime){
  if(!regime || !regime.ok) return {label:'unknown', falling:false, rising:false};
  const c=regime.classification;
  if(c){
    if(REGIME_FALLING.has(c)) return {label:'falling', falling:true,  rising:false};
    if(REGIME_RISING.has(c))  return {label:'rising',  falling:false, rising:true};
    return {label:'flat', falling:false, rising:false};
  }
  // DEFENSIVE fallback for a regime object with no classification (the live regimeDrift always sets one;
  // this covers a hand-constructed regime, e.g. a unit fixture) — the pre-R2 ±5% driftPct thresholds.
  const d=regime.driftPct;
  if(d<=-5) return {label:'falling', falling:true,  rising:false};
  if(d>= 5) return {label:'rising',  falling:false, rising:true};
  return {label:'flat', falling:false, rising:false};
}

/* --- PHASE classifier — trajectory SHAPE over the ~21d 6h series (spike → decay → basing) -------
   COMPLEMENTARY to regimeDrift/regimeLabel, which stays the flat/rising/falling GATE driver (this
   changes NOTHING about that). phase() reads the *shape* of a pump-and-fade off the SAME `ts6h`
   points computeQuote already fetches (points = [{avgLowPrice, avgHighPrice, timestamp}]) → ZERO new
   network. ⚠ THE DEPLOYED APP DOES RENDER OFF THIS — `js/trends.js` imports `phase` and calls it to build
   the diurnalForecast ctx, then renders the "mid-spike/decay, the rhythm can't be projected through a
   shock" line. So a change to phase()/PHASE_SPIKE_PCT/PHASE_DECAY_FROM_PEAK_PCT DOES need an APP_VERSION
   bump (process rule 5). This comment claimed the opposite — "consumed ONLY by the pipeline … ships
   without a bump" — which was true when written and became false when Trends adopted it, so grep for
   app consumers before assuming a pipeline-only claim.

   Returns { phase, curMid, baseMid, peakMid, lowSlope }, phase ∈ 'base'|'spike'|'decay'|'basing'|'unknown':
     base    stable / no recent spike (or a spike so old it's the new normal)
     spike   currently elevated well above the pre-spike base, with a recent peak
     decay   pulled back off a recent peak and lows STILL stepping down (still falling)
     basing  pulled back off a recent peak, back near base, and recent lows FLATTENED (the DWH case)
     unknown too few points / no measurable current-or-base level

   ALL thresholds below are NAMED PLACEHOLDERS pending validation — same discipline as the
   rating.mjs grade cutoffs; do NOT cite them as calibrated. */
export const PHASE_CUR_DAYS            = 2;    // window whose median mid = the CURRENT level
export const PHASE_BASE_LOOKBACK_DAYS  = 14;   // points at/older than this = the pre-spike BASE
export const PHASE_PEAK_RECENT_DAYS    = 6;    // a peak within this many days of the series end is "recent"
export const PHASE_RECENT_LOW_DAYS     = 4;    // window over which the daily-low slope is measured
export const PHASE_SPIKE_PCT           = 0.08; // cur ≥ base×(1+this) ⇒ elevated (a spike)
export const PHASE_DECAY_FROM_PEAK_PCT = 0.08; // cur ≤ peak×(1−this) ⇒ pulled back off the peak
export const PHASE_LOW_FLAT_PCT        = 0.02; // |recent daily-low slope| ≤ this ⇒ lows flattened (basing)
export function phase(points){
  const nul={phase:'unknown', curMid:null, baseMid:null, peakMid:null, lowSlope:null};
  if(!points || points.length<2) return nul;
  const mid=p=>(p.avgLowPrice&&p.avgHighPrice)?(p.avgLowPrice+p.avgHighPrice)/2:(p.avgLowPrice||p.avgHighPrice);
  const pts=points.filter(p=>p && p.timestamp!=null && mid(p)!=null).slice().sort((a,b)=>a.timestamp-b.timestamp);
  if(pts.length<2) return nul;
  const tEnd=pts[pts.length-1].timestamp;
  // current level: median mid over the last CUR_DAYS; pre-spike base: median mid over the OLDEST
  // portion (points at/before tEnd − BASE_LOOKBACK_DAYS). Timestamp-window style mirrors regimeDrift.
  const curMid  = med(pts.filter(p=>p.timestamp>=tEnd-PHASE_CUR_DAYS*86400).map(mid));
  const baseMid = med(pts.filter(p=>p.timestamp<=tEnd-PHASE_BASE_LOOKBACK_DAYS*86400).map(mid));
  // peak: max mid over ALL points + its recency (first occurrence wins, so a flat series' "peak" is
  // its oldest point ⇒ not recent ⇒ never mistaken for a spike/decay).
  let peakMid=null, peakTs=tEnd;
  for(const p of pts){ const m=mid(p); if(peakMid==null || m>peakMid){ peakMid=m; peakTs=p.timestamp; } }
  const peakRecent = peakMid!=null && (tEnd-peakTs)<=PHASE_PEAK_RECENT_DAYS*86400;
  // recent daily-low slope: bucket the last RECENT_LOW_DAYS into LOCAL days (repo local-time rule),
  // take each day's MIN avgLowPrice, then the fractional change first-day→last-day. Negative = lows
  // stepping down; ~zero = flattened. null when <2 buckets / no first-day low.
  const lowCut=tEnd-PHASE_RECENT_LOW_DAYS*86400;
  const dayLow=new Map();
  for(const p of pts){
    if(p.timestamp<lowCut || p.avgLowPrice==null) continue;
    const dt=new Date(p.timestamp*1000);
    const key=dt.getFullYear()*10000+(dt.getMonth()+1)*100+dt.getDate();
    const cur=dayLow.get(key);
    if(cur==null || p.avgLowPrice<cur) dayLow.set(key, p.avgLowPrice);
  }
  const keys=[...dayLow.keys()].sort((a,b)=>a-b);
  let lowSlope=null;
  if(keys.length>=2){ const f=dayLow.get(keys[0]), l=dayLow.get(keys[keys.length-1]); if(f>0) lowSlope=(l-f)/f; }
  if(curMid==null || baseMid==null) return {phase:'unknown', curMid, baseMid, peakMid, lowSlope};
  // classify (ordered; each branch defers only on positive evidence)
  const elevated  = curMid >= baseMid*(1+PHASE_SPIKE_PCT);
  let ph;
  if(elevated && peakRecent) ph='spike';
  else {
    const pulledBack = peakRecent && peakMid!=null && curMid <= peakMid*(1-PHASE_DECAY_FROM_PEAK_PCT);
    if(pulledBack && lowSlope!=null && lowSlope < -PHASE_LOW_FLAT_PCT)          ph='decay';
    else if(pulledBack && lowSlope!=null && Math.abs(lowSlope) <= PHASE_LOW_FLAT_PCT) ph='basing';
    else ph='base';
  }
  return {phase:ph, curMid, baseMid, peakMid, lowSlope};
}

/* --- Bar E (Ben 2026-07-10) — robustify the band EDGES so a lone flier print can't set bandHi/bandLo.
   Bar D fixed WHETHER a band gates (density vs two-sidedness); Bar E fixes WHERE its edges sit. The raw
   min/max over the 2h of 5m prints lets ONE outlier (a lone 100k print against a 59k mid) set the edge
   and inflate the surfaced ROI — the "band-top artifact". On a DENSE side (≥ BAND_EDGE_MIN_SAMPLE
   prints) take the p90 high / p10 low instead of the raw extremum; on a SPARSE side keep the extremum,
   because a quantile over a handful of points either equals the max OR wrongly discards the one real
   high — exactly the thin big-ticket class Bar D just admitted (the reach validator backstops the
   residue there; per Ben, Bar E need not be exact — a surfaced outlier gets caught downstream).
   SHARED HOME (Scope B, Ben 2026-07-10): robustBand lives HERE (app+node shared, DOM-free) so BOTH the
   pipeline surfacing path (marketfetch.mjs loadBands re-imports it) AND the app-facing computeQuote
   Optimistic column robustify off the ONE implementation. Two paths stay RAW on purpose:
   marketfetch's loadHistBands (honest historical RECONSTRUCTION for the O1 backtest-join — the real band
   a trade sat in, flier and all) and computeQuote's MOMENTUM tell (rawBandLo/rawBandHi drive `mom`: a
   "fresh 2h high" must fire off the true band max, not the robust p90). All three thresholds are NAMED
   PLACEHOLDERS pending a validation pass (process rule 4). rawBandLo/rawBandHi are retained for audit AND
   for the ask-headroom signal (the FIRST live consumer of the raw residue): when the robust p90 shaved a
   TRADED in-band top, `computeQuote`'s inform-only `askHeadroom` surfaces the discarded upside so the
   operator ladders the ask up instead of relisting down (see the askHeadroom derivation below). That is a
   parallel READ of the raw edge, NOT a fork of the robust-edge rule — the quoted NUMBER still comes from
   the robust band everywhere (the value-niche q15/q85 twin in valueAmplitudeValidator is UNCHANGED and
   must stay so; don't "fix" it to match a misread of this signal). */
export const BAND_EDGE_MIN_SAMPLE = 8;   // < this many prints/side ⇒ raw extremum (a quantile is meaningless)
export const BAND_EDGE_HI_Q = 0.90;      // dense-side high edge quantile (was the raw max)
export const BAND_EDGE_LO_Q = 0.10;      // dense-side low edge quantile  (was the raw min)
// Bar E ask-headroom signal (inform-only; PLAN Bar-E-signal, Ben 2026-07-11). ALL PLACEHOLDERS pending
// F1 RETRO CALIBRATION — n=1 (one Soul rune lot, 566): analyze.mjs joins the ledger `askHeadroom` field
// to realized fills so F1 can measure how often a trusted raw top is actually reached before tuning these
// or graduating the deferred clamp-widen. Do NOT treat them as validated.
export const ASK_HEADROOM_MIN_PCT = 0.005;    // Class-1 materiality floor (0.5%) — a smaller gap isn't worth a ladder note
export const RAWTOP_TRUST_BUCKET_VOL = 50;    // min raw-top 5m-bucket highPriceVolume to TRUST the top traded size (sharper than counting buckets)
export const ASK_HEADROOM_VOL_FLOOR = 2000;   // item-level volDay fallback when bucket volumes are absent. (The "cf CHURN_MIN_VOL" rationale this carried until 2026-08-10 is DEAD: PLAN-VOL24 moved CHURN_MIN_VOL to 65000 in corrected units while this stayed at 2000, so the two are no longer a matched pair and 2000 is NOT "churn scale". Left at 2000 deliberately — it is a display-note materiality floor, not a gate — but it is now an UNCALIBRATED standalone number, not one anchored to churn.)
// quantileSorted is the shared type-7 impl defined at the top of this file (SF-1).
export function robustBand(los, his){
  const edge=(vals, q, dir)=>{
    const s=vals.filter(x=>x!=null && x>0).sort((a,b)=>a-b);
    if(!s.length) return {robust:null, raw:null};
    const raw=dir==='hi' ? s[s.length-1] : s[0];
    if(s.length<BAND_EDGE_MIN_SAMPLE) return {robust:raw, raw};   // sparse ⇒ keep the extremum
    return {robust:Math.round(quantileSorted(s, q)), raw};
  };
  const lo=edge(los, BAND_EDGE_LO_Q, 'lo');
  const hi=edge(his, BAND_EDGE_HI_Q, 'hi');
  return {bandLo:lo.robust, bandHi:hi.robust, rawBandLo:lo.raw, rawBandHi:hi.raw};
}

/* Build the full row model for one item from raw fetched inputs (all DOM-free):
     latest : {low, high, ...}         live /latest snapshot (low=instasell, high=instabuy)
     ts5m   : [{avgLowPrice,avgHighPrice,...}]  5m timeseries (last 24 used for the 2h band)
     ts6h   : [{avgLowPrice,avgHighPrice,timestamp}]  6h timeseries (regimeDrift)
     vol24  : {highPriceVolume,lowPriceVolume}   /24h endpoint (limiting-side Vol/d)
     guide  : GE guide price (NOT the wiki mapping value) or null
     limit  : buy limit or null
     held   : Ben holds an open lot (always shown)
     asked  : Ben explicitly loaded/asked this item (same exception) */
export function computeQuote({latest, ts5m, ts6h, vol24, guide, limit, held, asked, now, id}={}){
  const quickBuy  = (latest && latest.low)  || null;   // your BUY fills at the instasell
  const quickSell = (latest && latest.high) || null;   // your SELL fills at the instabuy
  // patient 2h band: last 24×5m points
  const recent=(ts5m||[]).slice(-24);
  const los=recent.map(p=>p.avgLowPrice).filter(Boolean);
  const his=recent.map(p=>p.avgHighPrice).filter(Boolean);
  // Bar E Scope B (2026-07-10): the band edges are SPLIT into two distinct jobs.
  //   • rawBandLo/rawBandHi = the TRUE min/max — drive the momentum tell (a "fresh 2h high" fires off
  //     the real band max) and the row.rawBandLo/rawBandHi audit fields.
  //   • bandLo/bandHi = the ROBUST edges (robustBand: p10 low / p90 high on a DENSE side ≥
  //     BAND_EDGE_MIN_SAMPLE, raw extremum on a SPARSE side) — feed ONLY the Optimistic clamp below, so a
  //     lone flier can't inflate optBuy/optSell (the "band-top artifact"). Sparse bands ⇒ robust==raw.
  const rb=robustBand(los, his);
  const rawBandLo=rb.rawBandLo, rawBandHi=rb.rawBandHi;
  const bandLo=rb.bandLo, bandHi=rb.bandHi;
  // --- GATE 0: quote reliability (PLAN-3, interpretation E; feed-inversion added in Q1) ----
  // Is this reading even a price? A quote is UNRELIABLE if it is stale (a /latest print aged
  // past a print-interval-scaled threshold), inverted (a crossed feed: live instasell above
  // the live instabuy — quoteOrdered() would fail), one-sided (only one side of the 2h band
  // ever printed), or too sparse (fewer than MIN_BAND_WINDOWS populated 5m windows). Everything
  // here comes from the SAME fetches the tick already makes — no new endpoints. lowTime/highTime
  // are unix SECONDS from /latest; `now` is ms (defaults Date.now()) so tests can pin it.
  const nowMs=(now!=null)?now:Date.now();
  const ageMin=t=>(t!=null && Number.isFinite(t))?(nowMs/1000 - t)/60:null;   // null = no timestamp → can't prove stale
  const buyAgeMin=ageMin(latest && latest.lowTime), sellAgeMin=ageMin(latest && latest.highTime);
  const allPop=(ts5m||[]).filter(p=>p.avgLowPrice||p.avgHighPrice).length;   // typical inter-print gap → scale for thin items
  const typicalGapMin=allPop>0?Math.min(360, 5*((ts5m||[]).length)/allPop):STALE_QUOTE_MIN;
  const staleThreshMin=Math.max(STALE_QUOTE_MIN, STALE_INTERVAL_MULT*typicalGapMin);
  const stale=(buyAgeMin!=null && buyAgeMin>staleThreshMin) || (sellAgeMin!=null && sellAgeMin>staleThreshMin);
  const bandTwoSided=los.length>0 && his.length>0;
  const bandPop=recent.filter(p=>p.avgLowPrice||p.avgHighPrice).length;
  // Q1: a crossed/inverted feed (live instasell above the live instabuy) is not a real
  // two-sided price — quoteOrdered() below would fail on it. Gate it here at the SINGLE
  // reliability source so `reliable` is correct for EVERY consumer (momVerdict's Gate 0,
  // watch-positions.mjs's `mom==='breakdown' && reliable`, quote-items.mjs's classify), not just one path.
  const inverted=quickBuy!=null && quickSell!=null && quickBuy>quickSell;
  let reliableReason;
  if(quickSell==null)        reliableReason='no-quote';       // no live instabuy → cannot price a sell/cut
  else if(inverted)          reliableReason='feed-inversion'; // crossed feed (instasell>instabuy) → basis unreliable
  else if(stale)             reliableReason='stale-quote';
  else if(!bandTwoSided)     reliableReason='one-sided-band';
  else if(bandPop<MIN_BAND_WINDOWS) reliableReason='sparse-band';
  else                       reliableReason='ok';
  const reliable=reliableReason==='ok';
  const regime=regimeDrift(ts6h||[]);
  const rl=regimeLabel(regime);
  const falling=rl.falling;
  // --- pre-clamp momentum tell (chunk 6; Bar E split, 2026-07-10) -------------------------
  // The momentum tell uses the TRUE RAW band extremes (rawBandLo/rawBandHi, computed above), NOT the
  // robust p90/p10 that feed the Optimistic clamp — a "fresh 2h high" must fire off the real band max,
  // so Bar E deliberately leaves this signal on the raw edges (byte-identical to pre-Bar-E). The
  // displayed opt prices clamp against the live quote (pricing correctness — never suggest buying above
  // the live market), which ANNIHILATES the signal — so `mom` is derived HERE, from the pre-clamp
  // live-vs-RAW-band comparison, independently of the clamp:
  //   quickBuy  < rawBandLo (live instasell below the 2h floor) → 'breakdown' (↓ active pullback)
  //   quickSell > rawBandHi (live instabuy above the 2h top)    → 'breakup'   (↑ fresh 2h high)
  //   otherwise                                                 → 'clean'     (ranging in-band)
  // Same single basis (live /latest + 2h 5m band from the SAME fetch) ⇒ a break is a real momentum
  // tell, not a base-mixing bug. That bug is guarded SEPARATELY by quoteOrdered() on the clamped
  // prices (row.ordered) — the clamp is not what prevents mixing.
  let mom='clean', momPct=0;
  if(quickBuy!=null && rawBandLo!=null && quickBuy<rawBandLo){ mom='breakdown'; momPct=(rawBandLo-quickBuy)/rawBandLo; }
  else if(quickSell!=null && rawBandHi!=null && quickSell>rawBandHi){ mom='breakup'; momPct=(quickSell-rawBandHi)/rawBandHi; }
  // Optimistic edges = the ROBUST band (bandLo/bandHi, Bar E) CLAMPED to the live quote → optBuy ≤
  // quickBuy and optSell ≥ quickSell ALWAYS (this is the ordering guarantee; single shared basis, no
  // mixing). The robust edges trim a flier out of the surfaced Optimistic ROI at source.
  let optBuy=quickBuy, optSell=quickSell;
  if(quickBuy!=null)  optBuy  = bandLo!=null?Math.min(quickBuy, bandLo):quickBuy;
  if(quickSell!=null) optSell = bandHi!=null?Math.max(quickSell, bandHi):quickSell;
  const mid=(quickBuy!=null&&quickSell!=null)?(quickBuy+quickSell)/2:(quickBuy||quickSell||null);
  const volDay=vol24?Math.min(vol24.highPriceVolume||0, vol24.lowPriceVolume||0):null;
  // --- buy/sell PRESSURE (realized 24h volume imbalance) — zero extra fetch ----------------
  // highPriceVolume = units that transacted at the instabuy side (buyers crossing the spread);
  // lowPriceVolume = units at the instasell side (sellers crossing). hpv/lpv > 1 ⇒ net aggressive
  // BUYING over the window; < 1 ⇒ net aggressive selling. Vol/d deliberately keeps only
  // min(hpv,lpv) (the two-sided-liquidity gate), so the imbalance itself is preserved here.
  // KNOWN SHORTCOMINGS (be honest when citing this number):
  //   • It is REALIZED flow, not the order book — Jagex exposes no resting bid/ask depth, so
  //     "N buyers vs M sellers waiting" is genuinely unavailable; this infers pressure from
  //     which side of the spread trades actually printed on.
  //   • Side attribution is the wiki's price-side heuristic (trade at the high = a buyer
  //     crossing) — a mispriced/instant flip can be attributed to the wrong side.
  //   • It is a TRAILING 24h window: it lags an intraday shift by hours. The Momentum column
  //     (live vs own 2h band, same read) is the LIVE directional tell; pressure is the slower
  //     flow backdrop. Don't read a fresh reversal from it.
  //   • Flip-heavy items trend toward 1.0× by construction (every flip prints once on each side),
  //     so a strong skew on a liquid item is more informative than balance is.
  // Display-only (quote/watch regime+note lines); NOT a gate, verdict, or rating input.
  const hpv=vol24?(vol24.highPriceVolume||0):null, lpv=vol24?(vol24.lowPriceVolume||0):null;
  const pressure={hpv, lpv, ratio:(hpv>0 && lpv>0)?hpv/lpv:null};
  // BOND cost model (the ONE tax exception — see money-math.js): a bond flip's net = sell − (buy + 10%×guide),
  // tax-free. bopt carries that through netMargin for BOTH the quick and optimistic legs; retradeFee is
  // surfaced on the row so downstream (estimators rank, quote note) don't re-derive it. Non-bond → null.
  const bond=isBond(id), retradeFee=bond?bondFee(guide):null;
  const bopt=bond?{bond:true, guide:guide??null}:null;
  const quickNet=(quickSell!=null&&quickBuy!=null)?netMargin(quickBuy,quickSell,bopt):null;
  const optNet  =(optSell!=null&&optBuy!=null)?netMargin(optBuy,optSell,bopt):null;
  const quickRoi=(quickNet!=null&&quickBuy)?quickNet/quickBuy*100:null;
  const optRoi  =(optNet!=null&&optBuy)?optNet/optBuy*100:null;
  // --- Bar E ask-headroom signal (inform-only; PLAN Bar-E-signal) --------------------------
  // "Real demand printed above the number I quoted — laddering is cheap under the GE better-price
  // rule." TWO classes (see the robustBand header):
  //   Class 1 — SHAVE GAP: the robust p90 discarded a TRADED in-band top (rawBandHi > optSell, which
  //     structurally implies a DENSE high side AND mom!=='breakup'). This is the gap the Momentum
  //     column CANNOT show — `mom` is 'clean' because the live print sits inside the raw band. This
  //     block emits the number.
  //   Class 2 — BREAKUP: optSell==quickSell (live print is the top, no in-band evidence above it) —
  //     the upside IS the Momentum 'breakup' tell (mom/momPct), voiced as ladder guidance at the
  //     render/verdict layer, NOT a new number here → askHeadroom stays null (the incident's own case).
  // INFORM-ONLY: never gates, drops, reprices, or grades. Trust = Bar E's density intent made sharper
  // (the raw-top BUCKET's own highPriceVolume — direct evidence the top PRICE traded size — falling
  // back to item volDay). netLever is the "why": near break-even a small gp gap is a large SHARE of
  // the after-tax net (Soul runes: 4gp gap ≈ 2× the 4gp net). All thresholds PLACEHOLDER, F1-routed.
  let askHeadroom=null;
  if(rawBandHi!=null && optSell!=null && rawBandHi>optSell && mom!=='breakup'){
    const gap=rawBandHi-optSell, gapPct=gap/optSell;
    if(gapPct>=ASK_HEADROOM_MIN_PCT){
      let topBucketVol=null;
      for(const p of recent){ if(p && p.avgHighPrice===rawBandHi){ topBucketVol=(p.highPriceVolume||0); break; } }
      const trusted = topBucketVol!=null ? topBucketVol>=RAWTOP_TRUST_BUCKET_VOL
                                         : (volDay!=null && volDay>=ASK_HEADROOM_VOL_FLOOR);
      const netLever=(optNet!=null && optNet>0)?gap/optNet:null;
      askHeadroom={gap, gapPct, rawTop:rawBandHi, topBucketVol, netLever, trusted};
    }
  }
  const row={ quickBuy, quickSell, optBuy, optSell, mid, guide:guide??null, volDay, pressure,
    quickNet, optNet, quickRoi, optRoi, limit:limit??null, bond, retradeFee,
    regime, regimeLabel:rl.label, cooling:isCooling(ts6h), falling, rising:rl.rising, held:!!held, asked:!!asked,
    mom, momPct, rawBandLo, rawBandHi, askHeadroom,
    reliable, reliableReason, quoteAgeMin:{buy:buyAgeMin, sell:sellAgeMin},
    // quickStale — the DISPLAY/PACE freshness flags (QUICK_FRESH_MIN, ~15m): a side whose last
    // /latest print is older than the short bar is a stale tick that must NOT be rendered/paced as
    // live, even though it's under the 90-min reliability floor (so `reliable` can still be true).
    quickStale:{ buy: buyAgeMin!=null && buyAgeMin>QUICK_FRESH_MIN, sell: sellAgeMin!=null && sellAgeMin>QUICK_FRESH_MIN },
    band:{lo:bandLo, hi:bandHi, n:recent.length} };
  row.ordered=quoteOrdered(row);
  return row;
}
/* Compact display text for row.pressure — the ONE formatter every surface prints from (quote-items.mjs
   regime line, watch-positions.mjs note lines), so the phrasing can't drift. Reads the DOMINANT side:
   `buy 1.4×` = 1.4 units bought aggressively per unit sold aggressively over the trailing 24h;
   `sell 1.3×` = the inverse. Full form appends the raw sides `(hpv 32.1k / lpv 23.0k)`; compact
   form is the bare `buy 1.4×`. Returns null when either side is zero/absent (a one-sided or
   unfetched book has no meaningful ratio — and one-sidedness is already the liquidity gate's job).
   Read the SHORTCOMINGS comment at the derivation in computeQuote before leaning on this number:
   realized trailing-24h flow, not an order book; lags intraday shifts (Momentum is the live tell). */
export function pressureText(pressure, {compact}={}){
  if(!pressure || pressure.ratio==null) return null;
  const r=pressure.ratio, side=r>=1?'buy':'sell', mag=r>=1?r:1/r;
  const head=side+' '+mag.toFixed(1)+'×';
  return compact?head:head+' (hpv '+fmt(pressure.hpv)+' / lpv '+fmt(pressure.lpv)+')';
}

/* Compact display text for row.askHeadroom — the ONE formatter every surface prints from (quote-items.mjs
   read, screen-flip-niches.mjs note block, renderHeldVerdict), so the phrasing can't drift. INFORM-ONLY prose:
   the robust p90 shaved a TRADED in-band top off the quoted Optimistic ask; laddering up is cheap
   under the GE better-price rule (a list at the quoted number already fills at the best standing bid).
   Returns null unless there is a TRUSTED Class-1 gap (untrusted gaps are logged for F1, not surfaced).
   Returns the BODY only (each surface adds its own `⤴ ask headroom:` / `⤴ ask headroom — <item>:` label,
   mirroring how screen labels the `ℹ trajectory/reach` notes). Body shape: `raw top 397 traded (1.2k u)
   above the quoted ask 393 — +4/u ≈ 2.0× the quoted net; ladder the ask, don't relist down`. netLever is
   stated because near break-even the gp gap is a large SHARE of the after-tax net — that ratio, not the
   raw %, is why it matters. PLACEHOLDER thresholds. */
export function askHeadroomText(row){
  const h=row && row.askHeadroom;
  if(!h || !h.trusted) return null;
  const lever=(h.netLever!=null)?` ≈ ${h.netLever.toFixed(1)}× the quoted net`:'';
  const vol=(h.topBucketVol!=null)?` traded (${fmt(h.topBucketVol)} u)`:'';
  return `raw top ${fmt(h.rawTop)}${vol} above the quoted ask ${fmt(row.optSell)} — +${fmt(h.gap)}/u${lever}; ladder the ask, don't relist down (inform-only, n=1)`;
}

/* the ordering INVARIANT as a testable predicate (chunk-2 acceptance asserts this on fixtures) */
export function quoteOrdered(row){
  return !!row && row.quickBuy!=null && row.quickSell!=null &&
    row.optBuy<=row.quickBuy && row.quickBuy<=row.quickSell && row.quickSell<=row.optSell;
}

/* --- GATE 1: diurnal liquidity-trough read (PLAN-3, interpretation A) ---------------------
   From the FULL ~30h 5m series (callers pass the WHOLE series — do NOT pre-slice): is the
   current 2h window a quiet liquidity trough that the same clock window dipped into ~24h ago
   and then recovered from? Compares current-2h activity vs the series' median 2h activity, and
   yesterday's same-clock band low + the recovery since. Zero extra fetches. now = ms (default
   Date.now()). Returns {quiet, yesterdayDipped, yesterdayRecovered, activityRatio}. */
export function diurnalRead(ts5m, now){
  const nul={quiet:false, yesterdayDipped:false, yesterdayRecovered:false, activityRatio:null};
  const s=(ts5m||[]).filter(p=>p && p.timestamp!=null).slice().sort((a,b)=>a.timestamp-b.timestamp);
  if(s.length<24) return nul;
  const nowSec=((now!=null)?now:Date.now())/1000, H=3600;
  const act=p=>(p.lowPriceVolume||0)+(p.highPriceVolume||0);
  const winAct=(lo,hi)=>{ let sum=0, any=false; for(const p of s){ if(p.timestamp>lo && p.timestamp<=hi){ sum+=act(p); any=true; } } return any?sum:null; };
  const curAct=winAct(nowSec-2*H, nowSec)||0;
  const blocks=[]; for(let hi=nowSec; hi>s[0].timestamp; hi-=2*H){ const a=winAct(hi-2*H, hi); if(a!=null) blocks.push(a); }
  const medAct=med(blocks)||0;
  const activityRatio=medAct>0?curAct/medAct:null;
  const quiet=activityRatio!=null && activityRatio<QUIET_RATIO;
  // yesterday's same-clock 2h window, and the interim between it and now
  const yWin=s.filter(p=>p.timestamp>nowSec-26*H && p.timestamp<=nowSec-24*H);
  const interim=s.filter(p=>p.timestamp>nowSec-24*H && p.timestamp<=nowSec-2*H);
  const yLows=yWin.map(p=>p.avgLowPrice).filter(Boolean);
  const yDipLow=yLows.length?Math.min(...yLows):null;
  const medLow=med(s.map(p=>p.avgLowPrice).filter(Boolean));
  const yesterdayDipped=yDipLow!=null && medLow!=null && yDipLow<=medLow*(1-DIURNAL_DIP_MARGIN);
  const iHis=interim.map(p=>p.avgHighPrice).filter(Boolean);
  const interimHigh=iHis.length?Math.max(...iHis):null;
  const yesterdayRecovered=yDipLow!=null && interimHigh!=null && interimHigh>=yDipLow*(1+DIURNAL_RECOVER_MARGIN);
  return {quiet, yesterdayDipped, yesterdayRecovered, activityRatio};
}
/* --- D-escalation: stateless underwater persistence (PLAN-3, interpretation D) -------------
   How many contiguous hours (from the series end) has avgHighPrice printed below break-even,
   and did that span cover a liquid (≥ median-activity) window? Underwater THROUGH a liquid
   peak defeats the diurnal defense (a real daily trough recovers when the book fills), so it
   escalates the WATCH-forever case to a cut. No tick-to-tick memory. */
export function underwaterHours(ts5m, breakEvenPrice){
  const s=(ts5m||[]).filter(p=>p && p.timestamp!=null && p.avgHighPrice).slice().sort((a,b)=>a.timestamp-b.timestamp);
  if(!s.length || breakEvenPrice==null) return {hours:0, coveredLiquidPeak:false};
  if(s[s.length-1].avgHighPrice>=breakEvenPrice) return {hours:0, coveredLiquidPeak:false};   // not underwater by the band now
  const act=p=>(p.lowPriceVolume||0)+(p.highPriceVolume||0);
  const medAct=med(s.map(act))||0;
  const endTs=s[s.length-1].timestamp; let startTs=endTs, coveredLiquidPeak=false;
  for(let i=s.length-1; i>=0; i--){
    if(s[i].avgHighPrice<breakEvenPrice){ startTs=s[i].timestamp; if(medAct>0 && act(s[i])>=medAct) coveredLiquidPeak=true; }
    else break;
  }
  return {hours:(endTs-startTs)/3600, coveredLiquidPeak};
}
/* isCooling — last 12h mid (two 6h points) against the 48h before it (eight). null = too little data to say. */
export function isCooling(ts6h){
  const s=(ts6h||[]).filter(p=>p && p.timestamp!=null).slice().sort((a,b)=>a.timestamp-b.timestamp);
  if(!s.length) return null;
  const end=s[s.length-1].timestamp, H6=6*3600;
  const mid=(from,to)=>{ const w=s.filter(p=>p.timestamp>end-from*H6 && p.timestamp<=end-to*H6);
    const avg=k=>{ const v=w.map(p=>p[k]).filter(Boolean); return v.length?v.reduce((a,b)=>a+b,0)/v.length:null; };
    const lo=avg('avgLowPrice'), hi=avg('avgHighPrice'); return lo!=null && hi!=null ? (lo+hi)/2 : null; };
  const last=mid(2,0), prior=mid(10,2);
  return last!=null && prior!=null ? last<COOLING_RATIO*prior : null;
}
/* waitRead — the underwater verdict on an item up to 100m; null above it, on a bond or a very thin item, or at/under the lot's
   declared abort (lotCtx.abort), where the cut matrix answers. The ask is never under break-even. */
export function waitRead(row, breakEvenPrice, ts5m, now, lotCtx, gate){
  const instabuy=row.quickSell, abort=lotCtx && lotCtx.abort;
  const unit=breakEvenPrice!=null ? Math.floor(breakEvenPrice*0.98) : null, cooling=row.cooling && isWaitUnit(unit);   // under 5m the cooling step was mixed (better at 100k-1m, worse at 1-5m)
  if(row.bond || instabuy==null || breakEvenPrice==null || instabuy>=breakEvenPrice || !isWaited(unit)) return null;
  if(row.volDay!=null && row.volDay<WAIT_MIN_VOL) return null;
  if(abort!=null && instabuy<=abort) return null;
  const nowSec=((now!=null)?now:Date.now())/1000, buyTs=lotCtx && lotCtx.buyTs;
  const days=buyTs!=null ? (nowSec-buyTs)/86400 : null;
  const down=1-instabuy/breakEvenPrice, downTxt=(down*100).toFixed(1)+'% under break-even';
  const his=(ts5m||[]).filter(p=>p && p.timestamp>nowSec-86400 && p.avgHighPrice).map(p=>p.avgHighPrice);
  const first=lotCtx && lotCtx.firstAsk>=breakEvenPrice ? lotCtx.firstAsk : null;   // the pipeline's 5-100m first ask; the app has none
  const quick=first ?? Math.max(breakEvenPrice, his.length>=3 ? Math.floor(quantileOf(his, WAIT_ASK_Q)) : 0);
  const own=lotCtx && lotCtx.askPrice>=breakEvenPrice ? lotCtx.askPrice : null;   // the lot's own resting ask
  const out=(phase, listAt, tag, why)=>({action:'HOLD_WAIT', verdict:phase==='sell-option'?'WATCH — sell or hold':'HOLD — wait', listAt, cls:'gold', gate, phase, tag, why});
  if(days!=null && days>=WAIT_SELL_DAYS)
    return out('sell-option', breakEvenPrice, 'day '+Math.floor(days)+' — ask '+fmtP(instabuy)+' to free the slot, or hold',
      downTxt+' after '+Math.floor(days)+' days. In the 14-month test, asking the instabuy ('+fmtP(instabuy)+') from day 14 '+(isWaitUnit(unit) ? 'earned slightly more per slot-day than holding on in calm weeks, and no more within about a week of a major update' : 'earned about the same per slot-day as holding on')+'. Sell if you can use the slot; otherwise hold the ask at break-even ('+fmtP(breakEvenPrice)+').');
  if(days!=null && days>=WAIT_BE_DAYS)
    return out('break-even', breakEvenPrice, 'day '+Math.floor(days)+' — ask at break-even',
      downTxt+' on day '+Math.floor(days)+'. After a week the ask goes to break-even ('+fmtP(breakEvenPrice)+'); from day 14 selling becomes an option.');
  if(cooling && own!=null && own<=quick)
    return out('cooling', own, 'market cooling — your ask is already at the quicker level',
      downTxt+', and the last 12h trade more than 1% under the 48h before. Your ask is already at or under '+fmtP(quick)+', the high end of what buyers paid in the last 24h. Leave it; do not sell at the instabuy ('+fmtP(instabuy)+').');
  if(cooling)
    return out('cooling', quick, own!=null ? 'market cooling — lower the ask to free the slot sooner' : 'market cooling — ask the quicker level',
      'The last 12h trade more than 1% under the 48h before. '+(own!=null ? 'Lower the ask now to ' : 'Ask ')+fmtP(quick)+(first!=null ? ' (what buyers usually pay' : ' (what buyers paid at the high end of the last 24h')+', never under break-even) rather than hold out. In the test this freed the slot about 2 days sooner for about the same gp per slot-day. Do not sell at the instabuy ('+fmtP(instabuy)+').');
  return out('early', own ?? quick, (days==null ? 'lot age unknown' : 'under a week old')+(own!=null ? ' — keep your ask' : ' — ask here, not at a loss'),
    downTxt+'. A lot is normally under break-even at first (the spread and the tax), and selling this early '+(unit<WAIT_CHEAP_GP ? 'was not clearly better than waiting in the 14-month test (under 100k the two were close). ' : 'lost to waiting in calm weeks of the 14-month test. ')+(own!=null ? 'Keep your ask.' : 'Ask '+fmtP(quick)+'.')+' Do not sell at the instabuy ('+fmtP(instabuy)+').');
}
/* --- GATE 2: shock vs bleed shape of the last-2h down-move (PLAN-3, interpretations B/C) ---
   'shock'     = drop concentrated in ≤ SHOCK_MAX_NEWLOWS new-low windows on a volume spike,
                 then stabilized (a one-off dump exhausting) → mean-reverts.
   'bleed'     = ≥ BLEED_MIN_NEWLOWS distributed lower-lows still at the lows (repricing).
   'ambiguous' = neither → the positive-evidence rule falls it through to the cut discipline. */
export function moveShape(ts5m){
  const recent=(ts5m||[]).slice(-24).filter(p=>p && p.avgLowPrice);
  if(recent.length<4) return 'ambiguous';
  const lows=recent.map(p=>p.avgLowPrice);
  const vols=recent.map(p=>(p.lowPriceVolume||0)+(p.highPriceVolume||0));
  let runMin=lows[0], newLows=0;
  for(let k=1;k<lows.length;k++){ if(lows[k]<runMin){ runMin=lows[k]; newLows++; } }
  const troughIdx=lows.indexOf(Math.min(...lows)), minLow=lows[troughIdx], endLow=lows[lows.length-1];
  const medVol=med(vols)||0, maxVol=Math.max(...vols);
  const spike=medVol>0 && maxVol>=VOL_SPIKE_MULT*medVol;
  const stabilized=troughIdx<=lows.length-3;   // trough ≥2 windows before the end → no fresh low since
  if(newLows<=SHOCK_MAX_NEWLOWS && spike && stabilized) return 'shock';
  if(newLows>=BLEED_MIN_NEWLOWS && endLow<=minLow*1.005) return 'bleed';
  return 'ambiguous';
}

// Is the held lot's OWN ask actively transacting ABOVE the clear price? The V3 Gate-D fill-progress
// test — an active sell with filled units priced above the live instabuy. Offer shape `{price, filled}`
// (pipeline normalizes to `{price, filled, total}`, STATE.offers already matches); null ask → false.
// Lives HERE, next to the gate that reads it, so the app and the pipeline can't fork the definition.
export function askIsFilling(row, ask){
  return !!(ask && ask.filled > 0 && row && row.quickSell != null && ask.price > row.quickSell);
}

/* --- cut-trigger overlay = the PLAN-3 underwater decision tree (was chunk-6 momVerdict) -----
   A HELD position's precise 2h read modifies the HOLD / list-at / CUT verdict. This is the ONE
   shared implementation — js/trends.js reviewPositions, pipeline/commands/quote-items.mjs --positions, and
   pipeline/commands/watch-positions.mjs all call it, so the matrix can't drift between app and scripts.

   Gate order (each gate defers ONLY on positive evidence; ambiguity falls through to the cut
   discipline, so the real bludgeon-style breakdown still cuts exactly as before):
     GATE 0  unreliable/missing/inverted quote → NO_READ (a missing/crossed feed must NEVER → CUT)
     GATE 1  underwater + quiet diurnal trough that dipped+recovered yesterday → DIURNAL_WATCH
     GATE 2  mom breakup                      → HOLD_STRONG
             mom breakdown, small-lot shock   → SHOCK_WATCH (one more cycle)
             mom breakdown otherwise          → CUT / HOLD_WATCH / CLEAR (unchanged matrix)
     D-esc.  mom clean but underwater through a liquid window → CUT-CANDIDATE, UNLESS lotCtx
             softens it (V3): a lot bought <FRESH_HOURS ago → WATCH — fresh entry; an own ask
             actively filling above the clear price → HOLD — ask filling. These softenings apply
             ONLY to this Gate-D CUT-CANDIDATE; they NEVER reach the Gate-2 breakdown CUT above,
             so the byte-identical breakdown-cut invariant holds (V3 regression fixture proves it).
     WAIT    an underwater item up to 100m (waitRead) → HOLD — wait (day 14 on: WATCH — sell or hold), in place of the SHOCK / CUT / CUT-CANDIDATE
             rows above. Gates 0 and 1, a breakup, a filling ask and a fresh entry still answer first.
     else    null → caller keeps its existing regime-based verdict
   Params: row (a computeQuote row — needs .mom/.quickSell/.rawBandHi/.optSell/.rising/.reliable/.ordered),
   breakEvenPrice = breakEven(avgCost) (tax-capped; see the breakEven definition above),
   lotValue = qty×avgCost (vs BIG_TICKET_GP). ts5m/now are
   optional — pass the full 5m series (and now, ms) to activate Gates 1/2-shape/D; without them
   the tree degrades to Gate 0 + the original breakdown matrix. lotCtx (V3) is optional too —
   { buyTs (unix SECONDS the lot was bought), askFilling (bool: the held lot's own ask is
   transacting above the clear price),
     askPrice (OPTIONAL: the lot's own resting ask, gp — the wait keeps it, or lowers it when cooling),
     abort (OPTIONAL: the lot's declared tripwire — at or under it the wait never applies),
     path (P4a, OPTIONAL: the js/held-item-strategy.mjs dominant path key this lot is being held under —
       'value-hold'/'hold-recovery'/'cut'/… ) } — when omitted, momVerdict is IDENTICAL to before
   (the ts5m/now optional-degradation precedent), so every existing caller is unaffected.
   P4a NOTE: `path` is PLUMBED THROUGH ONLY — NO gate reads it yet, so a lotCtx that carries a path
   yields a BYTE-IDENTICAL verdict to one that omits it (pinned in quotecore.test.mjs "P4a" fixture).
   Wiring a verdict to the dominant path is P4b/P5 work, deliberately not done here. Returns null
   or { action, verdict, listAt, cls, gate, why }; listAt is a price or null (HOLD, no reprice). */
export function momVerdict(row, breakEvenPrice, lotValue, ts5m, now, lotCtx){
  if(!row) return null;
  const instabuy=row.quickSell;   // clear-now price (live instabuy)
  // GATE 0 — is this reading even a price? An unreliable quote yields NO price action, and a
  // MISSING instabuy must never produce CUT (the old bug: null instabuy → most aggressive verdict).
  // `reliable===false` is the primary signal (computeQuote folds in stale/one-sided/sparse AND
  // the Q1 feed-inversion case); `ordered===false` is a belt-and-suspenders re-check of the
  // ordering invariant at the decision point, so a crossed feed can never print a decisive
  // verdict regardless of how the row was constructed (Q1 — the footnoted-CUT-CANDIDATE bug).
  if(instabuy==null || row.reliable===false || row.ordered===false){
    const reason=(row.reliableReason && row.reliableReason!=='ok')?row.reliableReason:(instabuy==null?'no-quote':'feed-inversion');
    return {action:'NO_READ', verdict:'NO-READ', listAt:null, cls:'mini', gate:0,
      why:'quote not reliable ('+reason+') — '+(instabuy==null?'no live instabuy to price against':'the feed is stale, inverted, one-sided, or too sparse to trust')+'. No price action off this read; keep any resting ask ≥ break-even'+(breakEvenPrice!=null?' ('+fmtP(breakEvenPrice)+')':'')+' and re-check at the next liquid window.'};
  }
  const underwater = breakEvenPrice!=null && instabuy<breakEvenPrice;
  // GATE 1 — is it the clock? Only when underwater: a quiet trough the same window dipped into
  // and recovered from yesterday → hold, don't cut into the thinnest book. Spent statelessly —
  // once THIS window is liquid (not quiet) and still underwater, the check no longer fires and
  // we fall through to Gate 2 (the diurnal defense is "one use per episode").
  if(underwater && ts5m){
    const d=diurnalRead(ts5m, now);
    if(d.quiet && d.yesterdayDipped && d.yesterdayRecovered){
      return {action:'DIURNAL_WATCH', verdict:'DIURNAL-WATCH', listAt:breakEvenPrice, cls:'gold', gate:1,
        why:'underwater at a quiet hour (2h activity '+(d.activityRatio!=null?Math.round(d.activityRatio*100)+'% of typical':'well below typical')+'); the same clock window dipped and recovered yesterday. Hold the ask ≥ break-even'+(breakEvenPrice!=null?' ('+fmtP(breakEvenPrice)+')':'')+' — do NOT cut into the trough. If still underwater at the next liquid window, this defense is spent → re-assess.'};
    }
  }
  // GATE 2 — momentum. breakup first (unchanged).
  if(row.mom==='breakup'){
    const listAt=(row.optSell!=null)?row.optSell:instabuy;   // the 2h top
    return {action:'HOLD_STRONG', verdict:'HOLD — list high', listAt, cls:'gain', gate:2,
      why:'2h breakup — the live instabuy ('+fmtP(instabuy)+') has pushed above the 2h top ('+fmtP(row.rawBandHi)+'). Be patient on the sell and list at the 2h top ('+fmtP(listAt)+'); don’t sell into strength.'};
  }
  if(row.mom==='breakdown'){
    const wait=waitRead(row, breakEvenPrice, ts5m, now, lotCtx, 2);
    if(wait) return wait;
    // shape: a small-lot one-off shock (a seller exhausting) on an intact regime earns ONE more
    // cycle; a bleed, a big-ticket lot, or an ambiguous shape falls straight through to the
    // cut matrix (positive-evidence rule — only a matched shock defers).
    const big = isBigTicketLot(lotValue);
    if(ts5m && !big && !row.falling && moveShape(ts5m)==='shock'){
      return {action:'SHOCK_WATCH', verdict:'SHOCK-WATCH', listAt:underwater?breakEvenPrice:instabuy, cls:'gold', gate:2,
        why:'2h breakdown, but the shape is a one-off shock (a volume-spike gap that then stabilized) on a sub-'+(BIG_TICKET_GP/1e6)+'m lot with an intact regime — likely a single seller exhausting. Hold one more cycle'+(underwater?' at break-even ('+fmtP(breakEvenPrice)+')':'')+'; a fresh low next tick makes it a bleed → cut.'};
    }
    // --- original breakdown matrix (outputs byte-identical to pre-PLAN-3) ---
    if(underwater){
      return {action:'CUT', verdict:'CUT', listAt:instabuy, cls:'loss', gate:2,
        why:'2h breakdown while underwater (live sell '+fmtP(instabuy)+' < break-even '+fmtP(breakEvenPrice)+') — the 2h break leads the multi-day regime, so cut at the instabuy now to free the capital rather than wait for the slower regime to confirm.'};
    }
    if(row.rising && !big){
      // a lone 2h dip on a small lot against a real uptrend is usually noise
      return {action:'HOLD_WATCH', verdict:'HOLD — watch', listAt:null, cls:'gold', gate:2,
        why:'2h pullback vs an uptrend on a sub-'+(BIG_TICKET_GP/1e6)+'m lot — a lone 2h dip against a rising regime is usually noise. HOLD and watch, it may reabsorb.'};
    }
    // breakdown + in profit + (flat/falling regime) OR (rising but big-ticket) → clear now
    const why = row.rising
      ? '2h breakdown against a rising regime, but this is a big-ticket lot (≥ '+(BIG_TICKET_GP/1e6)+'m at risk) → clearing: list at the instabuy ('+fmtP(instabuy)+'). The downside of a real drop on a large position outweighs the patient premium.'
      : '2h breakdown, in profit, flat/falling regime — list to clear at the instabuy ('+fmtP(instabuy)+') and bank it; don’t hold for the patient premium into a weakening market.';
    return {action:'CLEAR', verdict:'LIST-TO-CLEAR', listAt:instabuy, cls:'amber', gate:2, why};
  }
  // mom === 'clean' — no live 2h break. D-escalation: underwater THROUGH a liquid peak is
  // persistence, not the clock (a genuine daily trough recovers when the book fills) → cut.
  if(underwater && ts5m){
    const uw=underwaterHours(ts5m, breakEvenPrice);
    if(uw.coveredLiquidPeak){
      // V3 — lot-context softening, applied ONLY to this Gate-D clean-momentum persistence cut
      // (mom==='clean', so the mom==='breakdown' CUT above is never reached from here — the
      // byte-identical breakdown invariant is structurally preserved). Both branches downgrade
      // to a HOLD/WATCH; neither is an alert.
      const askFilling=!!(lotCtx && lotCtx.askFilling);
      const buyTs=lotCtx && lotCtx.buyTs;
      const nowMs2=(now!=null)?now:Date.now();
      // (1) fill-progress beats repricing down: an own ask actively transacting ABOVE the clear
      //     price is already exiting better than the instant-clear — hold it, don't reprice down.
      if(askFilling){
        return {action:'HOLD_FILLING', verdict:'HOLD — ask filling', listAt:breakEvenPrice, cls:'gain', gate:'D',
          why:'the band has printed below break-even for ~'+uw.hours.toFixed(1)+'h including a liquid window, but your own ask is actively filling ABOVE the clear price ('+fmtP(instabuy)+') — an ask transacting above the clear beats repricing down. Hold it and let the ask keep filling; don’t chase the price down.'};
      }
      // (2) entry-age: a fresh patient fill is definitionally underwater on the instant-clear
      //     price and hasn't had its thesis window — the persistence-cut's "would have recovered
      //     by now" is minutes here, not evidence. Give it the window; keep the ask ≥ break-even.
      if(buyTs!=null && (nowMs2 - buyTs*1000) < FRESH_HOURS*3600*1000){
        return {action:'HOLD_FRESH', verdict:'WATCH — fresh entry', listAt:breakEvenPrice, cls:'gold', gate:'D',
          why:'the band has printed below break-even for ~'+uw.hours.toFixed(1)+'h including a liquid window, but this lot was bought under '+FRESH_HOURS+'h ago — a fresh patient fill is definitionally underwater on the instant-clear price, and its thesis window hasn’t elapsed. Hold the ask ≥ break-even ('+fmtP(breakEvenPrice)+') and re-assess once it has had time to work; do NOT cut a brand-new fill on the instant read.'};
      }
      const wait=waitRead(row, breakEvenPrice, ts5m, now, lotCtx, 'D');
      if(wait) return wait;
      return {action:'CUT', verdict:'CUT-CANDIDATE', listAt:instabuy, cls:'loss', gate:'D',
        why:'no live 2h break, but the band has printed below break-even for ~'+uw.hours.toFixed(1)+'h including a liquid (busy-hour) window — a genuine daily trough would have recovered when the book filled. This is persistence, not the clock: list to clear at the instabuy ('+fmtP(instabuy)+').'};
    }
  }
  // a wait-band lot under break-even reads the same with or without a busy window behind it
  const fresh=!!(lotCtx && lotCtx.buyTs!=null && ((now!=null)?now:Date.now())-lotCtx.buyTs*1000 < FRESH_HOURS*3600*1000);
  if(underwater && !fresh) return waitRead(row, breakEvenPrice, ts5m, now, lotCtx, 'D');
  return null;   // clean, reliable, not escalated → caller keeps its existing regime verdict
}

/* Shared BUY-OFFER (resting bid) verdict — the ONE decision pipeline/commands/watch-positions.mjs (console) and the
   in-app Watch tab both consume, so a resting bid reads IDENTICALLY in both (the momVerdict
   precedent, extracted from watch-positions.mjs's inline bidVerdict by the Watch-tab build). Pure:
   (row, offerPrice) → one of 'CANCEL-BID' | 'NO-QUOTE' | 'CROSSING' | 'BID-BEHIND' | 'BID-OK'.
   Gate ORDER is load-bearing and matches watch-positions.mjs's original inline logic exactly:
     CANCEL-BID  a reliable 2h breakdown → a fill here is adverse selection
     NO-QUOTE    no live instasell to judge the bid against
     CROSSING    bid ≥ live instasell → expect fills about now
     BID-BEHIND  bid below the 2h band low → unlikely to fill soon
     BID-OK      resting inside the band
   Every verdict is a line on the bid; none is a headline alert (CANCEL-BID is unmeasured). Fixture-pinned in pipeline/test/watchcore.test.mjs.

   P5 — PATH-AWARE (OPTIONAL third arg). `pathCtx` is the DECLARED thesis this resting bid was placed
   under: a bare path key ('scalp' / 'value-hold', the js/held-item-strategy.mjs PATH_KEYS values) OR an object
   { path, tripwire }. It is OPTIONAL: omitted, a live reliable 2h breakdown cancels (the app Watch tab's call).
   The falling REGIME never cancels (PLAN-REGIME-LABELS RL1); a declared thesis cancels on its OWN tripwire:
     scalp       — flip-only intraday: it CANCEL-BIDs on
                   its own tripwire, a live reliable 2h breakdown (the intraday band collapsing under
                   the entry = the hard-stop trigger).
     value-hold  — buy near a durable multi-week floor and hold through froth: neither a falling
                   regime nor a 2h breakdown cancels; ONLY price breaking below the declared floor
                   `tripwire` (when supplied) does.
   Ben's memory anchor (patience-on-cancel-and-cut / falling-exclusion-amended): "no CANCEL-BID off
   falling regime alone for a deliberate scalp/value thesis." Every scalp/value threshold here is
   provisional (n≈0). NOTE: quotecore.js imports only money-math.js + money-format.js — the path keys are compared as string
   literals (the frozen js/held-item-strategy.mjs PATH_KEYS values) to keep that single-import invariant. */
export function offerVerdict(row, offerPrice, pathCtx){
  if(!row) return 'NO-QUOTE';
  const path = (pathCtx && typeof pathCtx==='object') ? pathCtx.path : pathCtx;
  const liveBreak = row.mom==='breakdown' && row.reliable;   // the live 2h break — the intraday tripwire
  if(path==='scalp'){
    if(liveBreak) return 'CANCEL-BID';                       // band collapsing NOW → the scalp hard stop
  } else if(path==='value-hold'){
    const tw = (pathCtx && typeof pathCtx==='object') ? pathCtx.tripwire : null;
    if(tw!=null && row.quickBuy!=null && row.quickBuy < tw) return 'CANCEL-BID';   // floor broken → thesis dead
  } else if(liveBreak) return 'CANCEL-BID';                  // path-less: the live 2h break only
  if(row.quickBuy==null) return 'NO-QUOTE';
  if(offerPrice>=row.quickBuy) return 'CROSSING';
  if(row.optBuy!=null && offerPrice<row.optBuy) return 'BID-BEHIND';
  return 'BID-OK';
}

/* Canonical formatted cells — the SINGLE source both the app HTML table (js/quote.js) and the
   chunk-3 markdown scripts build from, so the numbers are byte-identical everywhere.
   T1 (table v2): the composite Buy@/Sell@/Net columns collapsed into two SELF-CONTAINED
   columns — Quick and Optimistic — each carrying its own `buy → sell · net (ROI)`; Mid is
   dropped from the table (it's just the 24h-avg midpoint, redundant next to Guide + live
   prices — the model still exposes row.mid for rating.mjs/watch-positions.mjs). quoteCells now returns
   an ORDERED ARRAY of structured cells `{t, c}` (t = plain text for markdown/cellText; c =
   optional css class, app-only color). cellText() derives the exact markdown string the
   scripts print, so stdout stays plain while the app colors gain/loss + momentum. */
export const QUOTE_HEADERS=['Item','Guide','Quick','Optimistic','Vol/d','Momentum','Regime'];
// Momentum strength — at/above this fraction of overshoot BEYOND the item's own 2h band edge
// (row.momPct = (bandEdge−livePrice)/bandEdge, set pre-clamp in computeQuote) a break is
// "strong" → a double arrow (↓↓ / ↑↑); below it a single arrow. Named + tunable.
export const MOM_STRONG_PCT=0.02;   // ≥2% past the band edge = a strong break
// Momentum display token {sym, cls} from the categorical `mom` (unchanged — momVerdict/cut-trigger
// still consume `mom`) + its pre-clamp overshoot fraction. clean → '–' muted; single arrow amber;
// strong break → ↓↓ loss(red) / ↑↑ gain(green). Same symbols in markdown + app (color app-only).
export function momCell(mom, momPct){
  const p=momPct||0;
  if(mom==='breakdown') return p>=MOM_STRONG_PCT?{sym:'↓↓',cls:'loss'}:{sym:'↓',cls:'amber'};
  if(mom==='breakup')   return p>=MOM_STRONG_PCT?{sym:'↑↑',cls:'gain'}:{sym:'↑',cls:'amber'};
  return {sym:'–',cls:'mommuted'};
}
// signed price / roi for the composite cells (fmtP already renders a leading '-' for negatives)
const sfmtP=n=>n==null?'—':((n>0?'+':'')+fmtP(n));
const roiStr=r=>r==null?'—':((r>=0?'+':'')+r.toFixed(1)+'%');
// pull the plain markdown text out of a structured cell (or a bare string) — the ONE place the
// script stdout and the app HTML agree on what a cell says.
export const cellText=c=>(c && typeof c==='object' && 't' in c)?c.t:c;

/* regimeCellText(row, {full}) — the ONE shared regime display (R2, Ben's contextualization). Renders the
   regime as `<Label> · <classification>` [· N% below/above 2wk]. Post-R2 the label is the trajectory-slope
   CLASSIFICATION, not the median delta — so pairing it with a SIGNED driftPct read as a contradiction
   ("Rising -32%"). Here the classification is the trajectory shape (the real signal: crash-risk ≠ cooling),
   and driftPct is reframed as an UNSIGNED range-position — where live sits vs the 2-week median, i.e.
   discount ("32% below 2wk" on a recovering riser = room to run) vs overextended ("18% above 2wk"). `full`
   appends the range-position for roomy surfaces (hold/watch cards); the compact table omits it. ONE home,
   shared by the quote/screen cell + watch.js + watch-positions.mjs so stdout and app agree. */
export function regimeCellText(row, {full=false}={}){
  if(!row || !row.regime || !row.regime.ok) return '—';
  const word=cap(row.regimeLabel||'');
  const c=row.regime.classification;
  let s=c?`${word} · ${c}`:word;
  const d=row.regime.driftPct;
  if(full && Number.isFinite(d) && Math.round(d)!==0) s+=` · ${Math.round(Math.abs(d))}% ${d<0?'below':'above'} 2wk`;
  return s;
}
export function quoteCells(name, row){
  // one self-contained transact-basis cell: "buy → sell · +net (roi)", colored by net sign
  const composite=(buy,sell,net,roi)=>({
    t: fmtP(buy)+' → '+fmtP(sell)+' · '+sfmtP(net)+' ('+roiStr(roi)+')',
    c: net==null?undefined:(net>=0?'gain':'loss')
  });
  const m=momCell(row.mom, row.momPct);
  return [
    {t:name},
    {t:row.guide!=null?fmtP(row.guide):'—'},
    composite(row.quickBuy, row.quickSell, row.quickNet, row.quickRoi),
    composite(row.optBuy,   row.optSell,   row.optNet,   row.optRoi),
    {t:row.volDay!=null?fmt(row.volDay)+'/d':'—', c:'mini'},
    {t:m.sym, c:m.cls},
    {t:regimeCellText(row)}   // R2: `<Label> · <classification>` (compact); no signed driftPct (was the "Rising -32%" contradiction)
  ];
}
/* NOTE: a fixed-column quoteMarkdown() helper was removed by A1 (dead — quote-items.mjs/screen-flip-niches.mjs
   both APPEND columns and share pipeline/cli.mjs's mdTable + stdCells split instead). The
   structured quoteCells/cellText split above is the real shared table API. */

/* ============================================================================================
   S2 — POSTURE HELPERS (overnight vs active screening). A SEPARATE, appended block: these are new,
   independently-named pure helpers and do NOT touch momVerdict / the PLAN-3 gate tree. They reuse
   the same 5m-series + DIURNAL_DIP_MARGIN machinery as diurnalRead. Fixture-tested in
   pipeline/test/quotecore.test.mjs under the "S2 posture fixtures" header.
   ============================================================================================ */
// The overnight window is LOCAL wall-clock: an evening bid must survive unattended to morning.
export const OVERNIGHT_START_HOUR = 22;   // local hour, inclusive
export const OVERNIGHT_END_HOUR   = 6;    // local hour, exclusive
export const OVERNIGHT_SPAN_H     = 8;    // the forward window an overnight bid rests through
// Is `now` (ms, default Date.now()) inside the local overnight window? Wraps midnight. `--posture auto`
// on screen-flip-niches.mjs uses this; all displayed clocks are LOCAL (CLAUDE.md local-time rule).
export function isOvernightNow(now){
  const h=new Date(now!=null?now:Date.now()).getHours();
  return h>=OVERNIGHT_START_HOUR || h<OVERNIGHT_END_HOUR;
}
// Overnight staleness risk for a BUY bid placed now: did YESTERDAY's equivalent forward-8h overnight
// span (the [now-24h, now-16h] slice) print a low materially (≥ marginPct) BELOW `bid`? If so, a fill
// at `bid` tonight risks being underwater / above-market by morning (the price drifted below the bid
// last night, likely again) — the "stale/underwater by morning" test S2's overnight posture excludes on.
// Positive-evidence discipline: null bid, <24 pts, or no yesterday-window data → false (never exclude
// on ABSENCE of proof; one prior night is one sample anyway). now = ms (default Date.now()).
export function overnightStaleRisk(ts5m, bid, now, marginPct=DIURNAL_DIP_MARGIN){
  if(bid==null) return false;
  const s=(ts5m||[]).filter(p=>p && p.timestamp!=null && p.avgLowPrice).slice().sort((a,b)=>a.timestamp-b.timestamp);
  if(s.length<24) return false;
  const nowSec=((now!=null)?now:Date.now())/1000, H=3600;
  const win=s.filter(p=>p.timestamp>nowSec-24*H && p.timestamp<=nowSec-(24-OVERNIGHT_SPAN_H)*H);
  const lows=win.map(p=>p.avgLowPrice).filter(Boolean);
  if(!lows.length) return false;
  return Math.min(...lows) <= bid*(1-marginPct);
}

/* ============================================================================================
   DP1 (2026-07-10) — recentDirection: dip DIRECTION, not just depth. A SEPARATE appended block of
   pure, DOM-free 5m-shape math (quotecore.js imports only money-math.js + money-format.js — kept that way); it does NOT
   touch momVerdict / the gate tree. Fixture-pinned in pipeline/test/dipposture.test.mjs.

   WHY IT LIVES HERE. quotecore.js is the existing home for the 5m intraday-shape reads (bandCore,
   diurnalRead, overnightStaleRisk) — its natural neighbours. The 1h series is too coarse for this
   read (2–4 points over a ~3h lookback); the 5m /timeseries is the right resolution.

   THE MECHANIC (this is the dipPostureValidator DOCTRINE HOME). A RESTING BID only fills while price
   is still coming DOWN to it — a seller has to cross the spread down to your bid. Once a dip REVERTS
   (bounces off its low and runs away up) no seller crosses down, so the bid just sits there MISSING.
   dipPostureValidator's depth test (live under the 24h avg low) captures DEPTH; this
   captures DIRECTION (is the dip still falling, or has it already bounced?). The two are orthogonal.

   MEASURED 2026-08-08 — THE "CROSS OR PASS" CONCLUSION WAS WRONG, and the mechanic above is NOT
   separably testable (see THE GEOMETRY TRAP below). It does NOT apply to the level this validator
   actually quotes. Every band/churn suggestion
   was replayed through recentDirection at its own timestamp against the 5m archive (the replay is
   faithful: 84.9% of real firings reconstruct as 'reverting' vs 19.8% of non-firings), then a resting
   bid at the quoted level was scored for whether it was reached. Dip rows, n=5,535:
       falling    n=2,232 — reached 64.1% @1h · 82.6% @8h · 89.3% @24h
       flat       n=  360 — reached 68.6% @1h · 86.7% @8h · 93.6% @24h
       reverting  n=2,943 — reached 67.9% @1h · 85.7% @8h · 92.2% @24h
   The arm the validator WARNED about is reached MORE often than the FALLING arm it blessed, at every
   horizon — but ONLY against falling (corrected 2026-08-08: 'flat' is ALSO blessed, and flat beats
   reverting at every horizon, 86.7% vs 85.7% @8h — the honest claim is "reverting ≈ the blessed arms",
   not "beats them"). Within-item paired: +4.9pp, 38 items vs 22, p=0.052 — but that test used a ±2pp
   dead band that discarded 9 near-tied items; the strict sign test is 39 vs 26, p=0.136. Suggestive,
   NOT significant.
   WHY IT MISFIRES: the level named is quickBuy — the LIVE instasell, which ROSE WITH THE BOUNCE. In
   92.4% of 7,886 firings the quoted bid sat ABOVE the low it was warning about (median +1.24%). The
   bid is at the market, not stranded at the pre-bounce low, so "no seller crosses down to you"
   describes a bid nobody placed. (This also explains why 'falling' scores WORST: there quickBuy IS
   pinned at a fresh 3h low, so filling requires price to revisit it.)

   THE GEOMETRY TRAP (measured 2026-08-08; read this before "re-testing at the low"). The obvious
   rescue — "score a bid parked AT the 3h low instead, the level the mechanic was conceived for" —
   LOOKS like it confirms the warning and does not survive a control. Both results are real:
     · at each row's OWN 3h low:   falling 74.9% @8h · flat 60.2% · reverting 44.2%   (+30.7pp, "confirms")
     · at a FIXED offset below live (0.5% / 1% / 2%): falling 46.1 / 35.3 / 21.5% vs
       reverting 60.7 / 48.1 / 31.4%                                          (−14.6 / −12.7 / −9.9pp, REVERSES)
   Stratifying the first comparison by distance-to-the-low keeps a falling edge in every band
   (+16.1 / +10.3 / +22.2 / +21.7 / +24.5pp), so it is not purely a distance artifact — but the two
   framings cannot both be "the" answer, and the reason is that DIRECTION AND LEVEL ARE THE SAME
   VARIABLE HERE. recentDirection is DEFINED by where live sits relative to the 3h low (DIR_AT_LOW_PCT
   / DIR_REVERT_PCT), so "hold the level constant and vary direction" is not a thing this classifier
   permits: at the low, 'falling' means price is already there and still going; at a fixed offset under
   live, the same offset sits BELOW the low for a faller and AT it for a reverter. There is no
   unconfounded version of the question. What that leaves is the framing a trader actually faces —
   a bid some distance under the current market — and in THAT framing reverting fills MORE, agreeing
   with the quoted-level result above. Do NOT write "the mechanic is confirmed at the low" back into
   this file; it is an artifact of scoring each arm at a level its own direction defines.
   CONSEQUENCE: the reverting branch is an ENTRY-QUALITY note ("you are past the bottom"), NOT a
   fill-probability warning, and the cross-or-pass RECOMMENDATION is REMOVED — crossing cost a median
   2.83% spread (p25–p75 1.81–4.21%), and 61.4% of firings fell through to "cross unprofitable — pass",
   i.e. skip a bid that was in fact reached ~86% of the time within 8h. Both branches were wrong in the
   same direction: pay up, or walk away. DO NOT reinstate a fill-probability claim here without
   re-measuring at the level actually quoted.
   ANCHOR INCIDENTS (n=2, PRE-measurement — kept for history, NOT as evidence): a Searing-page resting
   bid @16,014 on a real dip that had ALREADY reverted, and an Abyssal-bludgeon bid @16.15m on a ~83/day
   item that never filled. Both are consistent with ordinary thin-book misses; neither survives as
   support for the general claim, and the measurement above outweighs them.

   HONESTY (process rule 4). The thresholds below remain NAMED PLACEHOLDERS — the measurement above
   falsified the POLICY built on the 'reverting' read, but it did not calibrate DIR_REVERT_PCT /
   DIR_FRESH_MIN / DIR_AT_LOW_PCT themselves. The claim as originally intended — a bid parked at minLow
   misses more often when reverting — scores BOTH ways depending on how the level is defined and is not
   separably testable with this classifier (THE GEOMETRY TRAP above). Treat it as UNRESOLVED, not
   confirmed and not refuted; the falsification that stands is the one at the level actually quoted.

   Reads the avgLowPrice side (the instasell side, where a resting bid fills). Pure over an
   already-fetched 5m series; no fetch/fs/DOM. Returns null on a thin/absent series (degrade — never
   guess a direction off too few prints), else { dir, minLow, minAgeMin, recentLevel, bouncePct, n }.
   dir ∈ 'falling' | 'reverting' | 'flat':
     falling   — the low is FRESH (≤ DIR_FRESH_MIN old) OR live sits within DIR_AT_LOW_PCT of the low
                 (still coming down / at the low) → a resting bid fills as it drops.
     reverting — bounced ≥ DIR_REVERT_PCT off the low AND the low is not fresh → the local bottom is
                 IN. ENTRY-QUALITY only; NOT a bid-misses signal (see the MEASURED block above).
     flat      — neither. */
export const DIR_LOOKBACK_H  = 3;       // PLACEHOLDER (n=2): hours of 5m prints scored for direction
export const DIR_MIN_POINTS  = 12;      // PLACEHOLDER (n=2): fewer non-null lows than this ⇒ null (too thin to call)
export const DIR_FRESH_MIN   = 15;      // PLACEHOLDER (n=2): a low this many minutes old or newer is still "fresh"
export const DIR_AT_LOW_PCT  = 0.002;   // PLACEHOLDER (n=2): recent level within this fraction of the low ⇒ still at the low → falling
export const DIR_REVERT_PCT  = 0.004;   // PLACEHOLDER (n=2): recent level ≥ this fraction above the low ⇒ reverting
export function recentDirection(ts5m, { lookbackH = DIR_LOOKBACK_H, now = new Date() } = {}){
  const nowMs = (now instanceof Date) ? now.getTime() : (now != null ? now : Date.now());
  const cut = nowMs/1000 - lookbackH*3600;
  const slice = (ts5m||[])
    .filter(p => p && p.timestamp != null && p.timestamp >= cut && p.avgLowPrice != null)
    .sort((a,b) => a.timestamp - b.timestamp);
  if (slice.length < DIR_MIN_POINTS) return null;   // degrade — never guess a direction off a thin series
  const lows = slice.map(p => p.avgLowPrice);
  const minLow = Math.min(...lows);
  // LAST occurrence of the min — a RETEST of the low counts as still-at-the-low, not a bounce.
  let minIdx = 0;
  for (let i = 0; i < lows.length; i++) if (lows[i] <= minLow) minIdx = i;
  const minAgeMin = (nowMs/1000 - slice[minIdx].timestamp) / 60;
  // recentLevel = MEDIAN of the last 3 non-null lows — ROBUST so a lone flier print can't fake a
  // bounce (the Bar E discipline). Reuses the shared type-7 median() (SF-1), not a re-derived one.
  const recentLevel = median(lows.slice(-3));
  const bouncePct = minLow > 0 ? (recentLevel - minLow) / minLow : 0;
  const fresh = minAgeMin <= DIR_FRESH_MIN;
  const atLow = bouncePct <= DIR_AT_LOW_PCT;
  let dir;
  if (fresh || atLow)                 dir = 'falling';
  else if (bouncePct >= DIR_REVERT_PCT) dir = 'reverting';
  else                                dir = 'flat';
  return { dir, minLow, minAgeMin, recentLevel, bouncePct, n: slice.length };
}
