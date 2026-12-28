#!/usr/bin/env node
// @does Market read for named items, or for held positions
// @ask "how's X?", "quote X", "what's X doing?", "check X and Y" => "<item>" [...] --verbose
/**
 * quote-items.mjs — the canonical market read for a Claude session. ONE command, finished table.
 * NEVER hand-write a `node -e` fetch for a market read again — this is the workflow.
 *
 * Two modes:
 *   node pipeline/commands/quote-items.mjs "Abyssal bludgeon" 23959 "Crystal seed" ...
 *       Per-item read: resolves each name/id, fetches latest/5m/6h/24h + GE guide, and
 *       prints the standard Quick/Optimistic market table (one combined table, one regime
 *       line per item).
 *   node pipeline/commands/quote-items.mjs --positions
 *       Positions-vs-market: reads OPEN lots from repo-root positions.json, groups by item
 *
 *   DEFAULT is now quiet: prints ONE summary line + the last-report dump path, not the markdown
 *       table. The report object is ALWAYS written to pipeline/.cache/last-report/quote.json
 *       (gitignored, overwritten per run) — read THAT file for the actual data; the summary line
 *       carries none. Pass --verbose for the markdown table (the "paste this to Ben" case). AO1,
 *       default flipped after Ben's correction: an agent must not treat the summary line as the
 *       read — quiet-by-default forces the JSON to be the only source, so it can't be skipped.
 *       at weighted-avg cost, quotes each held item live, and prints the standard table
 *       PLUS Held@ / Break-even columns + a HOLD / list-at-X / CUT verdict per row.
 *
 * ALL quote/tax/regime math comes from js/quotecore.js (imported) — this file only fetches
 * and formats. computeQuote guarantees optBuy ≤ quickBuy and quickSell ≤ optSell; the MIDDLE
 * relation is not guaranteed — a crossed feed (quickBuy > quickSell) is a real condition it detects
 * and labels 'feed-inversion', at ~17% of a live snapshot, and a ⚠ basis flag prints on it.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runLocalSync } from '../lib/reconstruct/sync-invoke.mjs';   // AR1 — the ONE shared "always sync first" (SY1) invocation
import { ensure as ensureDaemons } from '../daemons/manager.mjs';   // PLAN-DAEMON-SUBSYSTEM Chunk 5 — opportunistic cache-warm hook
import { computeQuote, QUOTE_HEADERS, isOvernightNow, phase, pressureText, askHeadroomText, maxBuyForExit, isBigTicketLot, QUICK_FRESH_MIN } from '../../js/quotecore.js';   // BIG_TICKET_GP (PLAN-POSITIONS-WINDOW-READ) — the ≥10m whole-lot bar that gates the auto ask-side window-clear read
import { diurnalForecast, whenBuyable, whenSellable, fmtEta } from '../../js/forecast.mjs';   // #6 (PF1) — the "buyable/sellable in ~Xh" forecast lines off the in-hand hourProfile
import { tax, netMargin } from '../../js/money-math.js';   // netMargin — the dwell line's rest-day/per-lot nets (the ONE tax impl, bond-aware)
import { fmtP, fmt, fmtHour } from '../../js/money-format.js';
import { hourProfile, deriveDiurnalRange, diurnalTimedLap, softBuyRead, formatSoftBuy, displayFitNights, windowStats, trajectoryRead, floorCeilingTrack, formatFloorCeiling, asymPair, touchedDays, reachedDays, recencySplit, windowClear, windowClearDiverges, placement, askExitRead, realityClause, computeReality, askReachDecayNote, liveAgeTag, windowReliability } from '../../js/windowread.mjs';   // softBuyRead/formatSoftBuy — per-held-lot ⏳ soft-buy timing (ADD-while-holding); PLAN-DRIFT-VS-CRASH — floorCeilingTrack/formatFloorCeiling: the phase-aligned floor+ceiling slope-asymmetry read folded under the trajectory line (both quote surfaces); COD-4 — diurnal BID/ASK timing off the now-in-hand 1h series; PART II — asym deep-bid/high-reach-ask pair off the same series; PLAN-OUTPUT-TABLE — touch/reach counts (+ RC1 recent-3 split) feed the est confidence; PLAN-WINDOW-CLEAR B2 — within-window clear read + divergence flag; placement — the percentile read read-window-range.mjs surfaces (PLAN-QUOTE-PLACEMENT: fold it onto the quote itself, zero new fetch); PLAN-DIURNAL-TIMING DT3 — diurnalTimedLap replaces the inline hourProfile+deriveDiurnalRange diurnal NOTE computation (prof/dr themselves stay — they still feed extraEst.diurnal, windowClear's peak window, pushTrajectory, and the forward E4 inputs); PLAN-DIURNAL-TRIAGE DT3 — askReachDecayNote, the shared compact ask-reach-decay note (replaced the deleted hourly-drift note)
import { askReachDecay, fadeEntryRead } from '../lib/market/hourly-lmh.mjs';   // DT3 — the ask-reach decay read (is the intended ask sliding out of reach?), folded onto every price-recommendation surface (bare quote + held/watched positions), reusing the already-fetched 1h series. Replaced the deleted hourlyDrift slope read — see hourly-lmh.mjs's tombstone. HF4 — fadeEntryRead feeds the soft-buy 'fading-day' cue.
import { asymEstimate, estimatePair, estPairCells, estConfLean, EST_HEADERS, dayHighFrom5m, SELL_TOP_MODELS } from '../lib/signal/estimators.mjs';   // PART II — the asymmetric-fill inform read (P_ask weight / P_bid optionality); PLAN-OUTPUT-TABLE — the reconciliation Est. buy/sell pair (default view; --raw restores Quick/Optimistic); PC3 — SELL_TOP_MODELS validates --est-sell
import { FLIP_NICHES } from '../../js/flip-niches.mjs';     // PART II — the neutral band thesis for the asym read (same convention as screen's watchlist rank)
import { warmOverride } from '../lib/market/warm-term-structure.mjs';   // COD-4 + R3 — warm .trajectory AND .recentTrend off ts1h so trajectoryValidator + floorValidator's recency gate FIRE on the explicit-ask surface
import { loadWatchlistIds } from '../lib/config/watchlist.mjs';
import { open as openArchive } from '../lib/market/archive.mjs';
import { archiveSeries } from '../lib/market/archive-series.mjs';
import { recent5m, usualBuyer } from '../lib/market/levelvol.mjs';
import { dislocationRead, formatDislocation } from '../lib/signal/dislocation.mjs';
import { loadMapping, loadGuide, fetchItemInputs, loadSnapshot, loadDaily, loadAll24hWarm, fetchTsCached, TS_TTL_1H, vol24FromInputs } from '../lib/market/marketfetch.mjs';   // SF-3 — warm-only bulk /24h read (fetch-free class convergence); fetchTsCached — Proposal C's targeted 1h read; vol24FromInputs (PLAN-VOL24) — corrected per-item rolling-24h volume off the in-hand ts1h
import { staleExitRead, STALE_EXIT_RECENT_FRAC } from '../lib/timing/staleexit.mjs';   // Proposal C — stale declared-exit auto-flag (inform-only)
import { readOpenPositions } from '../lib/reconstruct/positions.mjs';
import { readOffersSnapshot, askFromSnapshot, bidFromSnapshot, readOwnBook } from '../lib/reconstruct/offers.mjs';   // P0 — offers.json book (the askFilling source quote lacked)
import { stdCells, writeLastReport } from '../lib/render/cli.mjs';   // mdTable is no longer called here — the table now renders via render.mjs's `table` section (VZ3); writeLastReport — AO1 agent-readable dump
import { resolve, loadPipelineConfig } from '../lib/market/compose.mjs';   // PC1 — the flag>config>default precedence resolver (routes --est-sell here)
import { planLines, lotPrice } from '../lib/render/plan.mjs';
import { positionsLane, laneWarningLines, laneEntryFor } from '../lib/market/strategy-lane.mjs';
import { exitCard, formatExitCard, weekInputs, entryCard, entryCardFor, formatEntryCard, entryNote, loadScanDigest, reverseTag } from '../lib/market/held-exit.mjs';
import { loadPlanRecords, reversePlans, loadBookLegs } from '../lib/thesis/plan-record.mjs';
import { renderReport } from '../lib/render/render.mjs';   // VZ3 (PLAN-VIZ-LAYER) — the ONE render layer; both modes build a report object and print renderReport(buildQuoteReport(...)); the flat lines[] is now typed note items (the sigil moved from the push site into render.mjs's per-kind formatter)
import { logSuggestions, suggestionEntry, classAndSource, asymShadow, windowExitShadow } from '../lib/render/suggestlog.mjs';   // SF-3 — classAndSource picks class + volSrc from a warm bulk map (or per-item fallback); RC-S2 — shared asym ledger-shadow reshaper; WC1 — windowExitShadow (the window-clear ask-rung forward record)
import { runValidators, flags, leanValidators, durableFloorRead } from '../../js/validate.mjs';   // P2 — validator registry (reachValidator); quote NEVER hides a row, only annotates
import { buysByItem, limitWindow } from '../lib/capital/limits.mjs';   // LM1 — per-item 4h buy-limit window (regime-line + limitValidator)
import { termStructure } from '../../js/termstructure.mjs';   // P3 — term structure / durable floor for floorValidator
import { loadGuideHistory, guideUpdates, guideAnchorModel, guideAnchorLine } from '../lib/market/guideanchor.mjs';   // YP1 advisory
import { buildItemContext, renderHeldVerdict, staleBookBanner, abortOf } from '../lib/market/item-context.mjs';   // P0 — the shared context chain + held-verdict renderer; COD-4 — the shared positions.json-age banner
import { formatTimedLap, formatAsymFill, asymClassRateNote, dwellSellClassRateNote, formatReachMargin, formatDwell, formatWindowExit, heldListAt, askFrontierNote, floorCeilingNote } from '../lib/render/emit.mjs';   // PLAN-DIURNAL-TIMING DT3 — the ONE shared diurnalTimedLap renderer (also DT2's screen call site); formatAsymFill — the shared ◆ asym fill clause pair (screen emits the same line)
import { loadState, ALERT_PERSIST_MS } from '../lib/thesis/watchstate.mjs';   // P0 — READ the watch loop's cross-pass state (conviction timers; quote never writes it)
import { loadHoldThesis, pruneHoldThesis, episodeThesis } from '../lib/thesis/holdthesis.mjs';   // P0 — declared-hold-thesis (silences expected-underwater), READ-ONLY
import { ownFillNote } from '../lib/thesis/ownfill.mjs';   // BT18
import { contextBlock, formatContextBlock } from '../lib/signal/context-block.mjs';
import { zoneAt } from './build-price-card.mjs';
import { verifyBlock } from './verify-pick.mjs';
import { readCard } from '../lib/market/pricecard-cache.mjs';
import { readIndex } from '../lib/market/classindex.mjs';
import { reverseFlipPendingEntries, reverseFlipCycleNotes } from '../../js/reverseflip.mjs';   // RF4 — shared pure cycle-surfacing core

const HERE = path.dirname(fileURLToPath(import.meta.url));
const POSITIONS = path.join(HERE, '..', '..', 'positions.json');
const OFFERS = path.join(HERE, '..', '..', 'offers.json');   // P0: flat live-offer snapshot (LW1); the book for askFilling
const GUIDE_HISTORY = path.join(HERE, '..', '.guide-history.jsonl');   // YP1: watch-positions.mjs writes it, we read it advisory
const WATCH_STATE = path.join(HERE, '..', '.cache', 'watch-state.json');   // P0: gitignored cross-pass state written by watch-positions.mjs (read-only here)
const HOLD_THESIS_PATH = path.join(HERE, '..', '..', 'hold-thesis.json');   // P0: tracked declared-hold-thesis store (read-only here)
const FILLS = path.join(HERE, '..', '..', 'fills.json');   // LM1: RuneLite-logged fills → per-item 4h buy-limit windows (no fetch)

// Proposal C: the stale declared-exit read needs the 1h series, which this booked-lots view doesn't
// otherwise fetch. The fetch is TARGETED (only lots with a declared numeric thesis exit — typically
// 0–2 items) and TTL-cached (same fetchTsCached mechanism as screen-flip-niches.mjs's Leg-B survivor fetch), so
// a re-run inside the TTL is fetch-free (marketfetch's TS_TTL_1H).
// Incidental-inventory filter — shared threshold + watchlist exemption with watch-positions.mjs
// (the /positions skill's incidental-inventory rule, code-enforced here rather than left as prose).
const NOISE_OFFER_GP = 100_000;

const args = process.argv.slice(2);
const POSITIONS_MODE = args.includes('--positions');
// PLAN-OUTPUT-TABLE: the per-item table's DEFAULT view is the reconciliation-estimator
// pair (Est. buy/sell/Net/BE, confidence in the cells — estimatePair, PLACEHOLDER model n≈14);
// --raw restores the model-free Quick + Optimistic columns. --positions is INTENT-DIFFERENT (the
// held-lot clear-price/list-at frame) and keeps Quick/Optimistic unconditionally — see runPositions.
const RAW = args.includes('--raw');
// PC3 — the SELL-TOP MODEL selection, routed through the shared flag>config>default resolver.
// --est-sell takes the `=value` form (a bare positional would be swallowed as an item target by `tokens`
// below). The PB4 pressure trial (`--pressure-exit`, `--est-sell=pressure`) is RETIRED
// (join-exit-ev.mjs's pre-registered criterion) — a retired name now fails registry validation below.
if (args.some(a => a === '--pressure-exit' || a.startsWith('--pressure-exit='))) { console.error(`! --pressure-exit was RETIRED 2026-08-30 (join-exit-ev.mjs's pre-registered criterion: the pressure exit ask lost to the incumbents). The neutral reach-fold prices the sell leg.`); process.exit(1); }
if (args.includes('--est-sell')) { console.error(`! --est-sell takes the =value form (--est-sell=reach-fold); a space-separated value is swallowed as an item target.`); process.exit(1); }
const estSellArg = args.find(a => a.startsWith('--est-sell='));
const SELL_MODEL = resolve('sellModel', {
  flag: estSellArg ? estSellArg.slice('--est-sell='.length).toLowerCase() : undefined,
  config: loadPipelineConfig().sellModel, fallback: 'reach-fold',
}).active;
if (!SELL_TOP_MODELS[SELL_MODEL]) { console.error(`! unknown --est-sell. Use one of: ${Object.keys(SELL_TOP_MODELS).join(', ')}. ('pressure' was retired from exit pricing 2026-08-30 — join-exit-ev.mjs.)`); process.exit(1); }
// --dwell=attended|away|overnight — the STATED dwell horizon (→ the ledger's lean `dwell` field;
// absent = not stated). `=` form only. DISTINCT from `posture`, a clock heuristic — never merged.
const DWELL_HORIZONS = ['attended', 'away', 'overnight'];
if (args.includes('--dwell')) { console.error(`! --dwell takes the =value form (--dwell=away); a space-separated value is swallowed as an item target.`); process.exit(1); }
const dwellArg = args.find(a => a.startsWith('--dwell='));
const DWELL = dwellArg ? dwellArg.slice('--dwell='.length).toLowerCase() : null;
if (DWELL && !DWELL_HORIZONS.includes(DWELL)) { console.error(`! unknown --dwell. Use one of: ${DWELL_HORIZONS.join(', ')}.`); process.exit(1); }
const tokens = args.filter(a => !a.startsWith('--'));
// AO1 (PLAN-REACH-CALIBRATION Part 2; default flipped post-review — Ben: an agent running the quiet
// path must read the JSON dump, not the summary line, so quiet has to be the DEFAULT or that habit
// is optional). --verbose opts INTO the markdown stdout (the "paste this to Ben" case); the report
// object is ALWAYS written to the last-report dump either way. Implemented by no-op'ing console.log
// unless --verbose (keeps `realLog` for the summary); the report is captured for the dump at the
// single renderReport emission point. The no-op is installed INSIDE the entrypoint guard at the foot
// of this file — see the comment there for why module scope was the wrong home.
const VERBOSE = args.includes('--verbose');
const realLog = console.log;

// LM1: per-item 4h buy-limit windows, built ONCE per run from the repo-root fills.json (local file, no
// fetch). Empty map (absent/unreadable) ⇒ every item has zero in-window buys ⇒ byte-identical output.
function loadFillEvents() {
  try { return JSON.parse(fs.readFileSync(FILLS, 'utf8')).events || []; }
  catch { return []; }
}
function loadBuysByItem() {
  try { return buysByItem(JSON.parse(fs.readFileSync(FILLS, 'utf8')).events || []); }
  catch { return new Map(); }
}
// LOCAL wall-clock HH:MM for a unix-SECONDS instant (repo rule: rendered times are local).
function hhmm(tsSec) { return tsSec == null ? '—' : new Date(tsSec * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); }

// STALE-LIVE guard note (QUICK_FRESH_MIN, quotecore): fires on ANY lot whose displayed "live"
// instabuy/instasell is an OLD /latest print rather than a live tick — the class of error where a
// 64-min-old godsword instabuy (39.75m) rendered as live and drove a false pace read while the true
// price had fallen ~500k. Names the stale side + its age and points at the fresher side
// as the truer current level, so no surface can quote a stale number without the age attached.
function staleLiveNote(name, itemId, row) {
  const qs = row.quickStale; if (!qs || (!qs.buy && !qs.sell)) return null;
  const age = s => Math.ceil(s ?? 0);   // CEILING, matching liveAgeTag stale branch — same age never prints two numbers
  const bits = [];
  if (qs.sell) bits.push(`instabuy ${fmt(row.quickSell)} is ${age(row.quoteAgeMin?.sell)}m old`);
  if (qs.buy)  bits.push(`instasell ${fmt(row.quickBuy)} is ${age(row.quoteAgeMin?.buy)}m old`);
  const fresher = (!qs.sell && row.quickSell != null) ? `instabuy ${fmt(row.quickSell)}`
                : (!qs.buy && row.quickBuy != null) ? `instasell ${fmt(row.quickBuy)}` : null;
  return { kind: 'staleLive', itemId, text: `${name}: ⚠ stale live print — ${bits.join(', ')}; an old print, not a live tick — ${fresher ? `read the fresher ${fresher} as the current level and ` : ''}re-quote before pricing off it.` };
}

function regimeLine(name, row, limit, win) {
  const r = row.regime;
  const drift = (r && r.ok) ? `${r.driftPct >= 0 ? '+' : ''}${r.driftPct.toFixed(1)}% (3d vs prior ~2wk median)` : 'insufficient history';
  // buy limit per ~4h window — already fetched (loadMapping); /overnight sizing reads it here. LM1: when
  // there ARE in-window logged buys, append what's been bought / left / when capacity next frees (local).
  let lim = limit != null ? ` · buy limit ${limit.toLocaleString()}/4h` : '';
  if (win && win.boughtInWindow > 0) {
    const left = win.remaining == null ? 'limit unknown' : `${win.remaining.toLocaleString()} left`;
    lim += ` (bought ${win.boughtInWindow.toLocaleString()} this window — ${left}, next frees ~${hhmm(win.nextFreeAt)})`;
  }
  // buy/sell pressure — realized trailing-24h flow imbalance (zero extra fetch; see the
  // SHORTCOMINGS comment in computeQuote — flow proxy, not an order book, lags intraday shifts)
  const pt = pressureText(row.pressure);
  const press = pt ? ` · pressure ${pt}` : '';
  const inv = row.ordered ? '' : '  ⚠ feed inversion — quote basis unreliable';
  // BOND note: bonds are tax-exempt but cost 10% of guide to make re-tradeable, so the net already
  // shown reflects sell − (buy + fee). Surface the fee so the tax-free-but-fee'd basis is explicit.
  const bnd = row.bond ? `  · bond: TAX-EXEMPT, but +${fmtP(row.retradeFee || 0)} retrade fee (10% guide) on buy — net = sell − (buy + fee)` : '';
  return `- ${name}: regime ${row.regimeLabel} ${drift}${lim}${press}${bnd}${inv}`;
}

// PLAN-OUTPUT-TABLE: the standing explainer under the estimated (non-RAW) items table (was an inline
// string literal at the emission site; hoisted so buildQuoteReport can reference it as the estExplainer).
const EST_EXPLAINER = `(Est. buy/sell are ESTIMATES — reach-folded, PLACEHOLDER model n≈3–14. Confidence rides in the cell as RECENT-3 · FULL when they diverge (0/3 · 12/14 = stale); the fold price/P use the FULL window (2026-08-09); '–' = no read. Est. sell is the HONEST reach-fold price (FULL-WINDOW basis since 2026-08-09 — recent-3 still prints beside it when the two diverge, but no longer sets the number; phase-blind) shown with its P(fill) beside the net; when it sits below break-even the cell ANNOTATES that ("reach-fold floored to BE X") rather than substituting BE — the real (possibly-negative) net is shown, never a "+1". "list ~X (conf)" is the forward-projected exit (phase-aware, n≈0 inform). Est. sell anchors to a DECLARED thesis exit when one exists ("(declared)"). --raw restores the model-free Quick/Optimistic columns.)`;

// VZ3 (PLAN-VIZ-LAYER) — assemble the quote output pass into ONE plain report object (R4), rendered by
// render.mjs's renderReport. PURE (no fetch/fs/clock): it takes ALREADY-computed pieces (the table
// headers/rows, the typed note items, the banner/explainer flags) and only decides section ORDER + the
// blank-line contract, so it is testable off fixtures. Byte-identical to the pre-VZ3 console.log
// sequence (pinned by pipeline/test/render.test.mjs). `notes` are typed {kind,tier,text} items — the
// per-kind sigil now lives in render.mjs's formatNote (NOTE_KINDS), not at the push site. The
// keepEmpty:true notes section reproduces the pre-VZ3 pattern where the block was always two
// unconditional console.log calls (a blank then the joined lines) even with zero notes.
// Fold the multi-day trajectory read onto EVERY quote surface (the fang under-read fix). The exact
// under-read the fang exposed: reach/placement read "fill-now A-" while the
// `days` array (already in hand from windowStats) showed an oscillator sitting at its 2-week floor.
// Renders the full DAILY TRAJECTORY block (per-day low/high, oldest→newest) + ONE combined floor/ceiling
// note. R6 (PLAN-SIGNAL-RECENCY): the trajectoryRead SHAPE synthesis line is RETIRED — its blended-mid
// rising/falling/based/elevated verdict was weaker than (and could visibly contradict) floorCeilingTrack's
// independent-slope classification, which uses the same inputs. Its UNIQUE fields survive: floor/ceiling +
// livePos fold into the fcTrack note (via formatFloorCeiling's `live` opt), and the oscillation-density read
// rides fc.oscillating (the one signal fc's classifier can't otherwise express). Data rows ride as plain
// strings (the V5-block pattern). ZERO new fetch — `days` is already in hand. `label` prefixes the header
// on the multi-item positions surface so each block stays tied to its item.
// @test-only: exported so render.test.mjs can pin exact-gp prints; production calls it in-module.
export function pushTrajectory(notes, days, { liveRef = null, label = '', forming = null } = {}) {
  const note = floorCeilingNote(days, { liveRef, label, forming, todayKey: localDayKey() });
  if (!note) return null;
  const { tr, fc, text: fcText } = note;
  notes.push(`  ${label ? label + ': ' : ''}trajectory (14d window low/high, oldest→newest):`);
  for (const [key, n] of tr.scored) notes.push(`    ${key}  low ${fmtP(n.low)}  high ${fmtP(n.hi)}`);
  // PLAN-DRIFT-VS-CRASH + R6: the floor/ceiling slope-asymmetry + floor-break read, now ALSO carrying
  // trajectoryRead's retired band + livePos + the oscillation qualifier — one combined note. EC2:
  // `forming` = windowStats().forming feeds the contradiction read; todayKey = the hand-built-days guard.
  if (fcText) notes.push({ kind: 'fcTrack', text: fcText });
  return fc;   // hand the floorCeilingTrack read back so the caller can thread it into pushSoftBuy's floor-aware @floor cue (no recompute)
}
// local 'YYYY-MM-DD' of now — matches windowStats' dayKey (wStart=0) so the forming-day guard lines up.
function localDayKey(d = new Date()) {
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
// The ADD-while-holding SOFT-BUY timing note — "when is it cheapest to add, and is now that time?" off the
// SAME hourProfile the diurnal note derives. SHARED so BOTH surfaces push it identically: runItems passes the
// already-computed `prof` (zero new fetch); runPositions passes `ts1h` (in hand from the vol24 parity fetch)
// and this computes the profile. This helper exists because the note originally lived ONLY in runItems, so
// `--positions` — the held-lot surface the whole feature is FOR — silently never rendered it; centralizing the
// push is what keeps the two surfaces from drifting again (the same shared-helper discipline as pushTrajectory).
// `live` = the live buy-side (the instabuy Ben would pay to add now). `fc` = the floorCeilingTrack read
// pushTrajectory just returned (the SAME multi-day floor read) — it drives the @floor floor-aware cue
// (caution on a breaking floor, favorable on a dip-in-uptrend) with NO re-derived slope. Inform-only,
// never a gate; null profile → no note; null fc → the cue honestly degrades to the bare 'buy now'.
// DT4: the dip HOURS are gated on windowReliability's split-half r; the FLOOR level and the
// floor-aware cue are unaffected. `ts1h` (the RAW in-hand 1h series) is what the gate needs — it pins its
// own 14-day window, because at the nights=7 window this note's profile uses, the parity halves fall under
// HOURPROFILE_MIN_DAYS and the gate is uncomputable for ~100% of items. Both call sites pass ts1h; without
// it `reliable` stays null and the note honestly says the hours are unverified rather than asserting them.
// DT4b — there is deliberately NO `prof` PARAMETER. The dip WINDOW this note prints has to be fitted
// over the window the gate verified (the fit-window transfer gap; see displayFitNights), and a
// caller-supplied profile is exactly the basis-mismatch hole this closes (the one caller that had one
// handed in a nights:7 fit built for OTHER consumers). This always fits its own profile at the resolved
// `fitNights`, which makes the mismatch unrepresentable rather than merely unlikely. Pass `lap` (the
// already-built diurnalTimedLap) to reuse its resolved
// basis at zero recompute; without one — the --positions site has no lap — it resolves its own.
function pushSoftBuy(notes, { ts1h = null, live = null, itemId = null, fc = null, durable = null, lap = null, row = null } = {}) {
  if (!ts1h) return null;
  // PREFER the lap's already-computed values over re-deriving them — softBuyRead's header states that
  // re-deriving `reliable` is a second home for it, and the first version of this line broke that rule
  // at the very site where it was written. `fitNights` rides along for the same reason: one basis.
  const fit = (lap && !lap.degraded && lap.fitNights != null)
    ? { fitNights: lap.fitNights, reliable: lap.reliable ?? null }
    : (({ fitNights, reliability }) => ({ fitNights, reliable: reliability.reliable }))(displayFitNights(ts1h, { nights: 7 }));
  const p = hourProfile(ts1h, { nights: fit.fitNights });
  if (!p) return null;
  // HF4: the entry fade read at the candidate exit ask (see fadeEntryRead); no `row` ⇒ byte-identical.
  const fade = row ? fadeEntryRead(ts1h, { ask: row.optSell ?? null, liveLo: row.quickBuy ?? null,
    liveHi: row.quickSell ?? null, staleLo: !!row.quickStale?.buy, staleHi: !!row.quickStale?.sell }) : null;
  const sbTxt = formatSoftBuy(softBuyRead(p, { live, fc, durable, reliable: fit.reliable, fade }), { fmtHour, fmt });
  if (sbTxt) notes.push({ kind: 'softBuy', itemId, text: sbTxt });
  return sbTxt ? p.dip?.level ?? null : null;
}

// RF4 (PLAN-REVERSE-FLIP) — the additive reverse-flip PENDING block for the --positions surface, rendered
// AFTER the normal held-lots table. PURE over the sold keeps (plan-record reversePlans: declared cycles and
// positions.json shorts; raw store entries also read) and an in-hand marks/infoById map. A sold keep owns no
// open FIFO lot, so this block is its only home on the positions surface. Returns [] when none is pending → NO
// section. CRD4: infoById[id].card (the Reverse entry card) rides the driftNote slot and carries the sale and
// BE-rebuy, so the head line folds to tag + pending; an undeclared short gets no stale nudge (its settle date is
// on the card). INFORM-ONLY, n≈0.
export function reverseFlipPositionLines(plans, { marks = new Map(), infoById = {}, now = Date.now() } = {}) {
  const entries = reverseFlipPendingEntries(plans, { marks, infoById, now });
  if (!entries.length) return [];
  const lines = ['', 'Reverse-flip pending (sold keeps awaiting rebuy; capital-free, no lot/slot; inform-only, n≈0):'];
  for (const e of entries) {
    const plan = (plans || []).find(k => k && k.id === e.id) || {}, card = infoById[e.id]?.card ?? null;
    const pend = e.daysPending != null ? `${e.daysPending.toFixed(1)}d` : '—';
    if (card) lines.push(`  ${e.name} [${reverseTag(plan)}] · pending ${pend}`);
    else lines.push(`  ${e.name} [${reverseTag(plan)}]: sold ${e.soldEach != null ? fmtP(e.soldEach) : '—'} · BE-rebuy <${e.beRebuy != null ? fmtP(e.beRebuy) : '—'} · live ${e.live != null ? fmtP(e.live) : '—'} · pending ${pend}`);
    const notes = reverseFlipCycleNotes(plan.source === 'inferred' ? {} : e, { row: e.row, driftNote: card ? formatEntryCard(card, fmtP).join('\n    ') : null, now, fmt });
    for (const n of notes) lines.push(`    ${n}`);
  }
  return lines;
}

/* CRD4: each sold keep's Reverse entry card into infoById[id].card, off a held item's in-hand row or else one quote row per
 * sold keep (getRow -> { row, live, ts1h }); a resting buy on the item (offers.json) shows as "your bid". A failed read leaves
 * the keep on its store-only line. */
export async function soldKeepCards(plans, { infoById, marks, offers = [], getRow, nowMs = Date.now() }) {
  for (const k of plans || []) {
    if (!infoById[k.id]) {
      try { infoById[k.id] = await getRow(k.id); marks.set(k.id, { mark: infoById[k.id].live ?? null }); } catch { continue; }
    }
    const info = infoById[k.id], bid = offers.find(o => o && o.side === 'buy' && o.itemId === k.id);
    info.card = entryCard({ row: info.row || {}, ts1h: info.ts1h ?? null, reverse: k, bid: bid ? { price: bid.price } : null, nowMs });
  }
}

export function buildQuoteReport({
  mode = 'items',
  header = null,          // positions: the '# Open positions …\n' line (with its trailing \n)
  staleBanner = null,     // positions: the shared stale-book banner (with its trailing \n)
  headers = [], rows = [],
  estExplainer = null,    // items non-RAW: the standing Est. explainer line
  notes = [],             // flat, ordered typed note items (strings also accepted)
  convLines = [], lateNightLine = null,   // positions extra blocks
  reverseFlipLines = [],  // RF4 — the additive reverse-flip pending block (positions; [] on an empty store → no section)
} = {}) {
  const sections = [];
  // The asym class rate rides ONCE, appended after every per-row asym note, and only when one exists.
  // Homed here rather than at the push site because `notes` is the single flat array both modes render
  // from, and the wording is emit.mjs's (never restated). Non-mutating: the caller's array is not
  // appended to in place.
  // The gate covers BOTH kinds that print asym-quantile tallies: 'asym' (runItems only — the
  // held-lot asym note was BUILT and REVERTED: on a surface with a Break-even column its net is
  // computed against the asym deep bid, not the lot's basis) and 'dwell' (BOTH surfaces — its
  // REST-DAY half prints the same quantile levels, so positions must carry a class-rate footer
  // too; a levels-without-footer surface is the misread the footer exists to kill). A dwell-ONLY
  // surface (positions) gets the SELL-LEG variant — the round-trip rate has no held-lot meaning.
  const noteItems = notes.some(n => n && n.kind === 'asym')
    ? [...notes, { kind: 'asym', text: `asym fill — ${asymClassRateNote()}` }]
    : notes.some(n => n && n.kind === 'dwell')
      ? [...notes, { kind: 'dwell', text: dwellSellClassRateNote() }]
      : notes;
  if (mode === 'positions') {
    if (header) sections.push({ type: 'lines', lines: [header], blank: false });
    if (staleBanner) sections.push({ type: 'lines', lines: [staleBanner + '\n'], blank: false });
    sections.push({ type: 'table', headers, rows, blank: false });
    sections.push({ type: 'notes', items: noteItems, blank: true, keepEmpty: true });
    if (convLines.length) sections.push({ type: 'lines', lines: ['', 'Conviction (shared watch-state):', ...convLines], blank: false });
    if (lateNightLine) sections.push({ type: 'lines', lines: ['', lateNightLine], blank: false });
    if (reverseFlipLines.length) sections.push({ type: 'lines', lines: reverseFlipLines, blank: false });
  } else {
    sections.push({ type: 'table', headers, rows, blank: false });
    if (estExplainer) sections.push({ type: 'lines', lines: [estExplainer], blank: false });
    sections.push({ type: 'notes', items: noteItems, blank: true, keepEmpty: true });
  }
  return { kind: 'quote', generatedAt: null, sections };
}

async function runItems() {
  if (!tokens.length) { console.error('usage: node pipeline/commands/quote-items.mjs "<item or id>" [...more]  |  node pipeline/commands/quote-items.mjs --positions'); process.exit(1); }
  const map = await loadMapping();
  const guide = await loadGuide();
  const resolved = [];
  for (const t of tokens) {
    const hit = map.resolve(t);
    if (!hit) { console.error(`! no item named "${t}" — check spelling or pass a numeric id`); continue; }
    resolved.push(hit);
  }
  const hist = loadGuideHistory(GUIDE_HISTORY);   // YP1 advisory (gated → silent until history accrues)
  const buysByItemMap = loadBuysByItem();   // LM1: per-item 4h buy-limit windows (regime-line + limitValidator)
  const holdThesisStore = pruneHoldThesis(loadHoldThesis(HOLD_THESIS_PATH));   // PLAN-OUTPUT-TABLE rev2: declared exits anchor Est. sell (READ-ONLY)
  // FIX 1: a declared exit is a HELD-LOT plan, so an ad-hoc per-item read anchors Est. sell
  // to it ONLY when that id is actually held (an open lot in positions.json) — never on a bare "how's X"
  // read of an item we don't hold. Build the open-position id set once (read-only; degrades to empty).
  const heldIds = new Set();
  const heldQty = new Map();   // itemId → total open qty (PLAN-LIQUIDITY-REACH: real lot size feeds reachRelief, not the buy-limit proxy)
  const heldEpisodeTs = new Map();
  try { const { groups } = readOpenPositions(POSITIONS); for (const g of (groups || [])) { heldIds.add(g.itemId); heldQty.set(g.itemId, g.qty); heldEpisodeTs.set(g.itemId, g.episodeTs); } } catch { /* no positions.json → nothing held → no anchoring */ }
  // P3: read-only daily mids from whatever the Tier-1 archive already holds (noFetch → zero network,
  // no fetch-semantics change on this surface) → floorValidator's term structure. Cold archive → empty
  // series → floorValidator degrades to pass. Best-effort: any archive error leaves daily empty.
  let daily = {};
  try { ({ series: daily } = await loadDaily(28, 6, { noFetch: true })); } catch { daily = {}; }
  // SF-3: warm-ONLY bulk /24h map (null unless a recent screen wrote all24h.json within its TTL). When
  // warm, the logged liquidity `class` converges with screen-flip-niches.mjs (both read the bulk snapshot) and tags
  // volSrc:'bulk'; when cold it's null → classAndSource keeps the per-item volume, tags volSrc:'peritem'.
  // NEVER fetches — loadAll24hWarm is a pure file read; a 1-item ask never triggers the ~4000-item dump.
  const warm24h = loadAll24hWarm();
  let archH = null;
  try { archH = openArchive(undefined, { readonly: true }); } catch { archH = null; }
  // CRD3: the entry card per item, for each resting bid on it (offers.json) or as a candidate; zero new fetch.
  const nowMs = Date.now(), offersNow = readOffersSnapshot(OFFERS), priceCard = readCard({ now: nowMs });
  const entryCtx = { archive: archH, events: loadFillEvents(), records: loadPlanRecords(undefined, Math.floor(nowMs / 1000)), nowMs, scan: loadScanDigest() };
  const lane = positionsLane({ groups: [], bids: laneBids(offersNow, map).filter(b => resolved.some(r => r.id === b.itemId)), candidates: resolved.map(r => r.id), nowMs });
  const legs = loadBookLegs(POSITIONS), soldKeeps = reversePlans(entryCtx.records, legs.shorts, { closed: legs.closed });   // CRD4: a quoted sold keep's entry card prices the rebuy
  const rows = [], notes = [], sugg = [], quotedPairs = [];
  for (const { id, name } of resolved) {
    // COD-4: BUDGETED ts1h fetch (1–2 items/invocation — cheap). Closes the A4 asymmetry: without a 1h
    // series reach/trajectory DEGRADE to pass on exactly the surface Ben uses most ("how's X?"). With it
    // in hand reachValidator FIRES (real window read), trajectoryValidator fires off the warm 1h-derived
    // term structure, and the diurnal timing line can print.
    // SF-2: this ts1h fetch is UNCAPPED — the "1–2 items/invocation" budget is a usage
    // convention, NOT enforced, so `quote A B C … J` amplifies the 1h fetch count one-per-item linearly.
    // Fine at the intended handful; if large-batch quotes ever become routine, add a soft cap here
    // (skip the ts1h enrichment past N items, degrading reach/diurnal to "not fetched — batch too large").
    const inp = await fetchItemInputs(id, { ts1h: true });
    // PLAN-VOL24: the /24h per-item endpoint is unusable as a trailing-24h source (a complete UTC-day
    // aggregate closing 0–24h before the read; "~24–48h" is BULK's staleness, don't apply it here —
    // marketfetch.mjs loadAll24hRolling header). Correct vol24 from the
    // in-hand 1h series (rolling24, zero new fetch); degrades to the warm bulk /24h file or null (fetchItemInputs).
    // Reassigned on inp so EVERY downstream use — computeQuote's Vol/d + pressure, avgLow24/avgHigh24 dip
    // reference, reach-relief input — reads the corrected value. computeQuote itself is untouched (app-safe).
    const _cv = vol24FromInputs(inp); inp.vol24 = _cv.vol24;
    const row = computeQuote({ ...inp, id, guide: guide[id] ?? null, limit: map.byId[id]?.limit ?? null, asked: true });
    // PHASE — computed ONCE here, up front, because every diurnalForecast/driftExitFrom ctx below needs it.
    // DO NOT write `phase: row.phase`: computeQuote() returns NO `phase` field (js/quotecore.js:470-479),
    // so that reads `undefined` and js/forecast.mjs's `ctx.phase === 'spike'|'decay'` post-shock-shape
    // refusal is FAIL-OPEN by absence — the Snape-grass miss the refusal exists to stop.
    // check-forecast-guards.mjs resolves the VALUE rather than matching the WORD `phase` in the argument
    // text, precisely because that spelling passed a word-match guard at 3 sites in this file.
    // Reused at the validator ctx below.
    const ph = phase(inp.ts6h);
    const std = stdCells(name, row);   // PLAN-OUTPUT-TABLE: the row is pushed AFTER the est pair is computed below (view-dependent cells)
    const limWin = limitWindow({ buys: buysByItemMap.get(id) || [], limit: map.byId[id]?.limit ?? null });
    // TF2 (WPC §6 iv): a falling row's quotable dislocation cell renders DIRECTLY under the regime
    // warning (+ pointer); row.falling IS the measured {crash-risk, cooling} set — mild-cooldown untouched.
    const dTxt = formatDislocation(dislocationRead({ series1h: archH ? archiveSeries(archH, id, '1h', { days: 120 }) : null, name, limit: map.byId[id]?.limit ?? null }), { fmt });
    const fallingAdj = !!(row.falling && dTxt);
    notes.push({ kind: 'regime', itemId: id, text: regimeLine(name, row, map.byId[id]?.limit ?? null, limWin) + (fallingAdj ? ' → measured cell:' : '') });
    if (fallingAdj) notes.push({ kind: 'dislocation', itemId: id, text: dTxt });
    { const s = staleLiveNote(name, id, row); if (s) notes.push(s); }
    const gl = guideAnchorLine(guideAnchorModel(guideUpdates(hist, id)), guide[id] ?? null);
    if (gl) notes.push({ kind: 'guideAnchor', itemId: id, text: gl });
    { const myBids = offersNow.filter(o => o && o.side === 'buy' && o.itemId === id), it = { itemId: id, row, ts1h: inp.ts1h, ts5m: inp.ts5m, held: heldIds.has(id), reverse: soldKeeps.find(k => k.id === id) ?? null };
      const cards = myBids.length
        ? myBids.map(o => entryCardFor(entryCtx, { ...it, bid: { price: o.price, remaining: Math.max(0, (o.qty || 0) - (o.filled || 0)) }, swing: laneEntryFor(lane, id, o.price), zone: zoneAt(priceCard, 'buy', o.price, inp.ts5m, nowMs) }))
        : [entryCardFor(entryCtx, { ...it, limitLeft: limWin.remaining, swing: laneEntryFor(lane, id) })];
      for (const x of cards) notes.push({ kind: 'entry', itemId: id, text: `${name}: ${formatEntryCard(x, fmtP).join('\n    ')}` }); }
    // P2/P3 validators. reachValidator scores the patient ask (optSell) against the reach window — NOW it
    // FIRES because ts1h is fetched above (COD-4). P3's floorValidator scores the patient BUY (optBuy) —
    // a per-item quote IS a buy-interest read — against the durable multi-week floor from the read-only
    // daily mids (cold archive → degrade); its .trajectory is OVERRIDDEN with the WARM 1h-derived shape
    // (trajectoryFrom1h, the same warm-term-structure.mjs helper screen-flip-niches.mjs uses) so trajectoryValidator fires too.
    // An explicit ask is NEVER hidden: a fired flag is a NOTE + logged; the table row is untouched.
    const ts = termStructure(daily[id]);
    warmOverride(ts, inp.ts1h);   // warm .trajectory AND .recentTrend (R3) off the 1h series while loadDaily is cold
    const vres = runValidators({
      market: { row },
      history: { termStructure: ts },
      intraday: {
        ts1h: inp.ts1h ?? null,
        ts5m: inp.ts5m ?? null,                          // DP1: dip-posture reads the 5m direction shape
        avgLow24: inp.vol24?.avgLowPrice ?? null,        // DP1: dip-depth reference (24h avg low)
        reach: row.optSell != null ? { side: 'ask', level: row.optSell } : null,
      },
      floor: { level: row.optBuy != null ? row.optBuy : null },
      limits: { window: limWin },   // LM1: a buy read — limitValidator flags an exhausted/near buy limit as a NOTE (never hides the row)
    });
    for (const f of flags(vres)) notes.push({ kind: 'validator', itemId: id, text: `${f.key}: ${f.reason}` });
    // COD-4: diurnal BID/ASK timing line — the SAME hourProfile/deriveDiurnalRange the screen's Diurnal
    // block uses, now feasible on quote because the 1h series is in hand. Support, not a gate; the bid is
    // stale-guarded to live (the Ghrazi lesson lives in deriveDiurnalRange). tax() nets the after-tax swing.
    const prof = hourProfile(inp.ts1h, { nights: 7 });
    const dr = prof ? deriveDiurnalRange(prof, { liveLo: row.quickBuy ?? null, liveHi: row.quickSell ?? null }) : null;
    // PLAN-DIURNAL-TIMING DT3: the RENDERED note is now the shared diurnalTimedLap + formatTimedLap
    // (pipeline/lib/emit.mjs) — same `diurnal` NOTE_KIND/sigil, richer text (timed AND same-hour net,
    // range, bid/ask reach, hold horizon, base trend, liquidity/tranche segment). prof/dr above are KEPT
    // AS-IS — they still feed extraEst.diurnal, windowClear's peak window, pushTrajectory, and the
    // forward E4 inputs below (zero behavior change to those paths).
    // DT4b — `dr.bid`/`dr.ask` are NOT identical to what the timed lap derives. On a gate-PASSING item the
    // lap refits over the gate's 14-day window (displayFitNights), so its bid/ask can differ from `dr`'s:
    // the lap renders the window that was VERIFIED, while `dr`/`prof` stay on the 7-day basis their own
    // consumers were built and measured against. Read `timedLap.fitNights` for which basis a lap is on;
    // do NOT assume the two agree.
    // §7 softened: no note on a degrade (formatTimedLap returns null).
    const timedLap = { ...diurnalTimedLap(inp.ts1h, {
      nights: 7, buyLimit: map.byId[id]?.limit ?? null, volDay: row.volDay ?? null,
      liveLo: row.quickBuy ?? null, liveHi: row.quickSell ?? null,
    }), volDay: row.volDay ?? null, buyLimit: map.byId[id]?.limit ?? null };
    const timedLapText = formatTimedLap(timedLap, { fmt });
    if (timedLapText) notes.push({ kind: 'diurnal', itemId: id, text: timedLapText });
    // (SOFT-BUY moved below pushTrajectory so its @floor cue can reuse the floorCeilingTrack fc — see there.)
    // #6 (PF1 forecast): the module's motivating ask — "not buyable/sellable at a good
    // price NOW, but ~Xh from now." whenBuyable/whenSellable over ONE diurnalForecast (all js/forecast.mjs).
    // Inform-only, provisional (n≈0, diurnal+trend only) — zero new fetch (reuses the in-hand prof); never
    // a table/verdict/price input. The projection is computed ONCE and shared by both timing lines.
    const { forecast: fc } = prof
      ? diurnalForecast(prof, { liveLo: row.quickBuy, liveHi: row.quickSell, phase: ph?.phase ?? null, mom: row.mom, reliable: row.reliable })
      : { forecast: null };
    // BUY timing (any item): profitable target = maxBuyForExit(optSell,0), the tax-exact inverse of
    // breakEven; optSell OVER-states the in-window exit, so the ceiling is conservative and "not buyable
    // now" fires less often (PLAN-WINDOW-CLEAR caveat; #9's read-window-range --exit is the exact form).
    if (fc && row.quickBuy != null && row.optSell != null) {
      const bondOpts = row.bond ? { bond: true, guide: row.guide } : undefined;
      const targetBid = maxBuyForExit(row.optSell, 0, bondOpts);
      if (targetBid != null && row.quickBuy > targetBid) {            // live buy doesn't clear BE at the reachable exit
        const wb = whenBuyable(fc, targetBid);
        const head = `not profitably buyable now (live ${fmt(row.quickBuy)} > ~${fmt(targetBid)} to clear BE at ${fmt(row.optSell)})`;
        if (wb) notes.push({ kind: 'forecast', itemId: id, text: `forecast: ${head} → buyable ${fmtEta(wb.etaH)} (${fmtHour(wb.atHours[0])}) @ ~${fmt(wb.projLevel)} [${fmt(wb.band.lo)}–${fmt(wb.band.hi)}] (provisional, n≈0 — diurnal+trend)` });
        else notes.push({ kind: 'forecast', itemId: id, text: `forecast: ${head} — NOT projected buyable within ${fc.horizonH}h on this model (provisional, n≈0)` });
      }
    }
    // SELL timing (HELD lot only — a non-held read is a buy decision): when does the projected high reach
    // your target ask? Target = the DECLARED thesis exit if set, else the reachable band top (optSell).
    // "not sellable now" = the live instabuy sits below the target. whenSellable's held-lot home — zero
    // new fetch, the same shared fc.
    if (fc && heldIds.has(id) && row.quickSell != null) {
      const targetAsk = (episodeThesis(holdThesisStore, id, heldEpisodeTs.get(id))?.exitPrice ?? null) ?? row.optSell;
      if (targetAsk != null && row.quickSell < targetAsk) {          // can't sell at the target at the live instabuy now
        const ws = whenSellable(fc, targetAsk);
        const head = `not sellable at ${fmt(targetAsk)} now (live instabuy ${fmt(row.quickSell)})`;
        if (ws) notes.push({ kind: 'forecast', itemId: id, text: `forecast: ${head} → sellable ${fmtEta(ws.etaH)} (${fmtHour(ws.atHours[0])}) @ ~${fmt(ws.projLevel)} [${fmt(ws.band.lo)}–${fmt(ws.band.hi)}] (provisional, n≈0 — diurnal+trend)` });
        else notes.push({ kind: 'forecast', itemId: id, text: `forecast: ${head} — NOT projected sellable within ${fc.horizonH}h on this model (provisional, n≈0)` });
      }
    }
    if (dTxt && !fallingAdj) notes.push({ kind: 'dislocation', itemId: id, text: dTxt });   // TF2: falling rows carry it beside the regime warning above
    // Bar E ask-headroom (inform-only): the robust p90 shaved a TRADED in-band top off the quoted ask —
    // ladder up, don't relist down (the GE better-price rule makes the ladder cheap). Null unless trusted.
    const ah = askHeadroomText(row);
    if (ah) notes.push({ kind: 'askHeadroom', itemId: id, text: `ask headroom: ${ah}` });
    // PART II (PLAN-GRADE-REACH): the asym-fill inform line — deep flush bid → high-reach ask off the
    // day-level quantiles of the SAME in-hand ts1h (zero new fetch; full-day window, ~14 nights). Same
    // inform pattern as the diurnal line above: decision support, never a table/verdict/price input.
    // The deep bid is "rest it as optionality" (doctrine: js/estimators.mjs asymEstimate).
    const ast = inp.ts1h ? windowStats(inp.ts1h, { nights: 14, wStart: 0, wEnd: 0 }) : null;
    const ap = ast ? asymPair(ast) : null;
    const ae = ap ? asymEstimate(FLIP_NICHES.band, row, ap) : null;
    // ONE home for the clause wording (lib/render/emit.mjs); defaults to fmtP — full gp on a price an offer
    // is placed at. PP2 hoisted it out of the note block: extraEst below passes it to the BE-floored cell.
    const af = ae ? formatAsymFill(ae, ap) : null;
    if (ae) {
      const roi = ae.bid > 0 ? (ae.net / ae.bid * 100).toFixed(1) : null;
      if (af) notes.push({ kind: 'asym', itemId: id, text: `asym fill: ${af.bidTxt} → ${af.askTxt} · net ${fmt(ae.net)}/u${roi != null ? ` (${roi}%)` : ''} (quantile levels, n≈${ap.nDays}d)` });
    }
    // ⇄ DWELL — FILL-NOW vs REST-DAY. REST-DAY prints the RAW quantile levels (NOT asymEstimate's
    // guarded pair — its guards pull toward live, the very basis this line separates), net AT them.
    if (ap) {
      const bopt = row.bond ? { bond: true, guide: row.guide } : undefined;
      const dwellText = formatDwell({
        fillNow: {
          buy: row.quickBuy, sell: row.quickSell, net: row.quickNet,
          // age tag ONLY on a stale /latest print — a stale edge must not read as a live tick.
          buyTag: row.quickStale?.buy ? liveAgeTag(row.quoteAgeMin?.buy, { freshMin: QUICK_FRESH_MIN }) : '',
          sellTag: row.quickStale?.sell ? liveAgeTag(row.quoteAgeMin?.sell, { freshMin: QUICK_FRESH_MIN }) : '',
        },
        restDay: {
          bid: ap.deepBid, ask: ap.highReachAsk,
          net: (ap.deepBid != null && ap.highReachAsk != null) ? netMargin(ap.deepBid, ap.highReachAsk, bopt) : null,
          bidReality: ast?.days ? computeReality(ast.days, ap.deepBid, 'bid') : null,
          askReality: ast?.days ? computeReality(ast.days, ap.highReachAsk, 'ask') : null,
          poolLo: ast?.medVolLo ?? null, poolHi: ast?.medVolHi ?? null,
        },
      });
      if (dwellText) notes.push({ kind: 'dwell', itemId: id, text: dwellText });
    }
    // PLAN-OUTPUT-TABLE: the reconciliation estimate off the SAME in-hand reads (windowStats touch/
    // reach at the patient pair, the diurnal dip/peak levels, the asym high-reach ask) — zero new
    // fetch. Rendered as the DEFAULT table columns (--raw restores Quick/Optimistic) and logged as
    // the estBuy/estSell/estConfidence shadow fields either way (the F1 accrual).
    // rev1: the RC1 recent-3 split (recencySplit over ast.days) rides alongside the full-window count so
    // estimatePair folds on recent-3 and the confidence token shows it (with the full window on divergence).
    // ⚠ WINDOW SCOPE (EF1(d), PLAN-ESTIMATOR-FIDELITY): these reach counts are FULL-DAY (ast = windowStats
    // wStart 0, wEnd 0 — "does the level print at some point in a day?"). The SCREEN's bid/ask reach is the
    // reachValidator's CLOCK-ANCHORED coming-8h window ("will it print in the window it rests through?"),
    // so the same level can legitimately read 2/3 here and 0/3 on the screen minutes apart (the diagnosed
    // neitiznot divergence). Intentional difference, documented in both homes + js/validate.mjs.
    const bidRc = (ast && ast.days && row.optBuy != null) ? recencySplit(ast.days, 'bid', row.optBuy) : null;
    const askRc = (ast && ast.days && row.optSell != null) ? recencySplit(ast.days, 'ask', row.optSell) : null;
    const bidReach = (ast && ast.lows && ast.lows.length && row.optBuy != null)
      ? { reachedDays: touchedDays(ast.lows, row.optBuy), nDays: ast.lows.length, recentHit: bidRc?.recentHit, recentDays: bidRc?.recentDays } : null;
    const askReach = (ast && ast.his && ast.his.length && row.optSell != null)
      ? { reachedDays: reachedDays(ast.his, row.optSell), nDays: ast.his.length, recentHit: askRc?.recentHit, recentDays: askRc?.recentDays } : null;
    // PLAN-QUOTE-PLACEMENT: fold read-window-range.mjs's --bid/--ask placement percentile onto the quote
    // itself, so an overnight-listing decision needs no separate manual read-window-range.mjs run.
    // Zero new fetch: reuses the SAME ast.lows/ast.his + bidReach/askReach
    // already computed above for the patient pair (row.optBuy/row.optSell). Mirrors read-window-range.mjs's
    // wording exactly (touched/reached k/N · recent m/3 · placement pXX of the N-day daily-LOW/HIGH
    // distribution); degrades to whichever side has usable data, and is skipped entirely when neither does
    // (same guard shape as the asym-fill note above). Inform-only — never a table/verdict/price input.
    const bidPlace = bidReach ? placement(ast.lows, row.optBuy) : null;
    const askPlace = askReach ? placement(ast.his, row.optSell) : null;
    if (bidPlace != null || askPlace != null) {
      const pct = f => 'p' + Math.round(f * 100);
      const parts = [];
      if (bidPlace != null) parts.push(`bid ${fmt(row.optBuy)} touched ${bidReach.reachedDays}/${bidReach.nDays}d (recent ${bidReach.recentHit ?? '—'}/${bidReach.recentDays ?? '—'}) · placement ${pct(bidPlace)} of the ${bidReach.nDays}-day daily-LOW distribution`);
      if (askPlace != null) parts.push(`ask ${fmt(row.optSell)} reached ${askReach.reachedDays}/${askReach.nDays}d (recent ${askReach.recentHit ?? '—'}/${askReach.recentDays ?? '—'}) · placement ${pct(askPlace)} of the ${askReach.nDays}-day daily-HIGH distribution`);
      notes.push({ kind: 'reachPlacement', itemId: id, text: `reach/placement: ${parts.join(' — ')}` });
    }
    // multi-day trajectory (shape + floor/ceiling + live position) — the fang under-read fix; zero fetch.
    const fcTraj = pushTrajectory(notes, ast && ast.days, { liveRef: row.quickBuy ?? row.quickSell, forming: ast && ast.forming });
    // The ADD-while-holding SOFT-BUY timing read — pushed AFTER pushTrajectory so its @floor cue reuses the
    // floorCeilingTrack fc just computed (bare-quote & --positions surfaces stay identical; zero new fetch).
    pushSoftBuy(notes, { ts1h: inp.ts1h, lap: timedLap, live: row.quickBuy ?? null, itemId: id, fc: fcTraj, durable: durableFloorRead(vres), row });
    // PLAN-WINDOW-CLEAR B2: the within-window CLEAR read — does the quoted ask actually PRINT inside its
    // diurnal PEAK window (not just on N/M days), and does that window's volume absorb a buy-limit tranche?
    // Inform-only (the ⤴ ask-headroom / ◆ asym pattern): a divergence — healthy all-day reach but the ask
    // rarely prints IN the peak window, or size ≫ the window pool — is the days-reach ≠ lap-clear trap.
    // Zero new fetch (reuses the in-hand ts1h + the peak window the diurnal line already derived). Never a
    // table/verdict/price input; a lean `winClear` rides suggestions.jsonl for F1. Placeholders (n≈0).
    let winClear = null;
    if (dr && dr.peakWindow && row.optSell != null && inp.ts1h) {
      const units = map.byId[id]?.limit ?? null;
      const wc = windowClear(inp.ts1h, { ask: row.optSell, units, wStart: dr.peakWindow.startH, wEnd: dr.peakWindow.endH, nights: 14 });
      const dayFrac = askReach && askReach.nDays ? askReach.reachedDays / askReach.nDays : null;
      const div = windowClearDiverges(wc, dayFrac);
      // NOTE on the WINDOW-REACH divergence only (the clean days-reach ≠ lap-clear signal); the sizeShort
      // leg stays shadow-only for now — a narrow peak window mis-reads size on a continuously-clearing lap
      // (PLAN-WINDOW-CLEAR open question). clearRatio/diverges still ride suggestions.jsonl for F1.
      if (wc && div.windowShort) {
        const dayTxt = dayFrac != null ? ` (vs ${askReach.reachedDays}/${askReach.nDays} all-day)` : '';
        notes.push({ kind: 'windowClear', itemId: id, text: `window-clear: ask ${fmt(row.optSell)} prints ${wc.reachedDays}/${wc.nDays} in the ${fmtHour(dr.peakWindow.startH)}–${fmtHour(dr.peakWindow.endH)} peak window${dayTxt} — days-reach ≠ lap-clear (placeholder, n≈0)` });
      }
      if (wc) winClear = { windowReach: wc.windowReach, reachedDays: wc.reachedDays, nDays: wc.nDays, pool: wc.pool, clearRatio: wc.clearRatio, wStart: wc.wStart, wEnd: wc.wEnd, diverges: div.diverges };
    }
    // PLAN-HOURLY-3DAY-TREND HT2 → DT3: the ask-reach decay read (the per-hour drift slope it replaced was DELETED as a measured non-signal) — surfaced on a bare "how's X" quote
    // whenever a price recommendation is actually being emitted (an ask or bid side present), zero new
    // fetch (reuses inp.ts1h, already in hand). Scores the ask-reachability-decay sub-signal against the
    // patient ask (row.optSell) when present. INFORM-ONLY, n≈0 — never gates/prices; a null/degraded read
    // (< 2 local dates) omits the note entirely (honest absence).
    if (inp.ts1h && (row.optSell != null || row.optBuy != null)) {
      const hdr = askReachDecay(inp.ts1h, { days: 3, ask: row.optSell ?? null });
      const hdrText = askReachDecayNote(hdr, { ask: row.optSell ?? null, fmt });
      if (hdrText) notes.push({ kind: 'askReachDecay', itemId: id, text: `${name}: ${hdrText}` });
    }
    // rev2 + FIX 1: a declared thesis exit anchors Est. sell ONLY when the id is an actual open lot
    // (a declared exit is a held-lot SELL plan; it must not inflate an ad-hoc read of an item we don't
    // hold). spec stays FLIP_NICHES.band — an explicit "how's X" is a generic flip read.
    const declaredExit = heldIds.has(id) ? (episodeThesis(holdThesisStore, id, heldEpisodeTs.get(id))?.exitPrice ?? null) : null;
    // PLAN-LIQUIDITY-REACH: dayHigh = the observed trailing-24h 5m-bucket max off the in-hand ts5m —
    // Part B's de-bias reference; applied only when reachRelief > 0 (liquid + small limit÷flow).
    const extraEst = {
      bidReach, askReach,
      diurnal: dr ? { bid: dr.bid, ask: dr.ask } : null,
      asym: ap, declaredExit,
      asymEst: ae, asymFill: af,   // PP2: the guarded pair + its pre-rendered clause — the BE-floored cell names them inline (js/ can't import emit.mjs)
      dayHigh: dayHighFrom5m(inp.ts5m),
      // PLAN-LIQUIDITY-REACH: on a held lot, the reach relief sizes off the REAL lot qty, not the buy-limit
      // proxy (absent → estimatePair degrades to row.limit, byte-identical for a bare "how's X" read).
      intendedUnits: heldIds.has(id) ? (heldQty.get(id) ?? null) : null,
      // PLAN-ESTIMATOR-HONEST-SELL E4: the FORWARD "list at X" inputs — the SAME in-hand hourProfile (prof)
      // + daily windowStats series (ast.days) this file already computes for its trajectory/diurnal notes
      // (ZERO new fetch). The shell computes driftExitFrom off these; absent them → forward fields null (degrade).
      // This file quotes every row against FLIP_NICHES.band (line below), so the forward horizon is band's
      // own driftInform.holdDays (~2h), NOT the shell's 1.5d OSC_HOLD_HORIZON_DAYS default — matching the screen's F-C niche-conditioning so
      // "list at X (~Nd hold)" isn't a mis-scaled 1.5d.
      // `phase` rides the bundle because pair.mjs is a PURE module with no series of its own; reading
      // `row.phase` instead would be nonexistent ⇒ undefined ⇒ forecast's post-shock-shape refusal
      // fail-open. The series lives here, so the caller resolves it and hands over the value.
      forward: (prof && ast && ast.days && ast.days.length)
        ? { profile: prof, days: ast.days, phase: ph?.phase ?? null, holdHorizonDays: FLIP_NICHES.band.driftInform?.holdDays }
        : null,
    };
    // The NEUTRAL est is what the retro co-log scores (unbiased).
    // PC3: `est` = the NEUTRAL reach-fold (the retro co-log, per-item read has no verdict); `estShown` =
    // the ACTIVE model when --est-sell names a non-default one (else the same neutral).
    const est = estimatePair(FLIP_NICHES.band, row, extraEst, { sellModel: 'reach-fold' });
    const estShown = SELL_MODEL === 'reach-fold' ? est : estimatePair(FLIP_NICHES.band, row, extraEst, { sellModel: SELL_MODEL });
    // EC3: dipReality rides the est → estPairCells' buy-vs-dip line (same attach as the screen).
    if (timedLap && timedLap.dipReality && timedLap.dipReality.typicalLevel != null) {
      const drl = timedLap.dipReality;
      const dipRef = { level: drl.typicalLevel, reachedDays: drl.reachedDays, nDays: drl.nDays, recentHit: drl.recentHit, recentDays: drl.recentDays };
      if (est) est.dipRef = dipRef;
      if (estShown && estShown !== est) estShown.dipRef = dipRef;
    }
    // PLAN-LIQUIDITY-REACH inform line (never a table/verdict/price-column input): the relief that
    // counterweights the ⚠ reach caution above on a liquid small-relative-size book.
    if (est && est.confidence.relief) {
      const rl = est.confidence.relief;
      notes.push({ kind: 'reachRelief', itemId: id, text: `reach relief: liquid book (${fmt(row.volDay)}/d, buy limit ~${(rl.sizeRatio * 100).toFixed(1)}% of flow) softens the ask-reach fold ${Math.round(rl.relief * 100)}%${rl.debiasedTop != null ? `; top de-biased to ${fmt(rl.debiasedTop)} (≤ observed 24h high)` : ''} (PLACEHOLDER, n=1)` });
    }
    rows.push(RAW ? std : [std[0], std[1], ...estPairCells(estShown), std[4], std[5], std[6]]);
    if (!RAW && estShown && estShown.estBuy > 0 && estShown.estSell > 0) quotedPairs.push({ itemId: id, name, bid: estShown.estBuy, ask: estShown.estSell, mode: 'band' });
    const cs = classAndSource(row, id, warm24h);   // SF-3: class + volSrc ('bulk' when warm24h had it, else 'peritem')
    sugg.push(suggestionEntry(row, { itemId: id, cls: cs.cls, volDay: cs.volDay, volSrc: cs.volSrc, verdict: null, posture: isOvernightNow() ? 'overnight' : 'active', dwell: DWELL, validators: leanValidators(vres),
      estBuy: est ? est.estBuy : null, estSell: est ? est.estSell : null, estConfidence: estConfLean(est), winClear,
      asym: asymShadow(ae) }));  // per-item read has no verdict; PLAN-OUTPUT-TABLE shadow pair + PLAN-WINDOW-CLEAR winClear + RC-S2 asym ride the row
  }
  if (archH) { try { archH.close?.(); } catch {} }
  for (const w of laneWarningLines(lane)) notes.push({ kind: 'lane', text: w });
  // O1 suggestions ledger: log every emitted read at emit time, unconditionally (analytics only).
  logSuggestions('quote', { mode: null, params: { positions: false } }, sugg);
  if (!rows.length) process.exit(1);
  // PLAN-OUTPUT-TABLE: default = the estimated view; --raw = the model-free Quick/Optimistic set.
  const headers = RAW ? QUOTE_HEADERS : ['Item', 'Guide', ...EST_HEADERS, 'Vol/d', 'Momentum', 'Regime'];
  // VZ3: build the report + render it ONCE — the ONE emission point (mdTable, the Est. explainer
  // (non-RAW), then the typed note block; pinned by pipeline/test/render.test.mjs).
  const report = buildQuoteReport({
    mode: 'items',
    headers, rows,
    estExplainer: RAW ? null : EST_EXPLAINER,
    notes,
  });
  const verifyLines = await verifyBlock(quotedPairs, { scan: false, from: 'quote' });
  if (verifyLines.length) report.sections.push({ type: 'lines', lines: ['', ...verifyLines], blank: false });
  console.log(renderReport(report));   // no-op unless --verbose
  const rel = writeLastReport('quote', report);   // AO1: always dump the report object for an agent read
  if (!VERBOSE) realLog(`# quote (quiet default; --verbose for the table) — ${rows.length} item(s) → ${rel}`);
}

async function runPositions() {
  // ALWAYS sync first — "sync before every read" as CODE, not doctrine: as prose it was skipped
  // repeatedly and a real position closed unnoticed (the anglerfish anchor incident).
  // Local/zero-git, cheap, never blocks the read on failure.
  // AR1: the ONE shared invocation (pipeline/lib/sync-invoke.mjs).
  runLocalSync({ offBookNote: 'reading off the current book' });

  // PLAN-DAEMON-SUBSYSTEM Chunk 5 — opportunistic cache-warm hook. Same "before the read" seam as the sync
  // above but IN-PROCESS: manager.ensure() is cheap/local/self-throttling (cheap healthCheck every call,
  // expensive backfill only when the archive is stale AND past MIN_CHECK_INTERVAL_MS), so it adds NO
  // fetch/latency on the fresh-cache common case, and never throws — the try/catch is belt-and-suspenders.
  try { await ensureDaemons({ log: () => {} }); } catch { /* opportunistic warm — never blocks the read */ }

  let daily = {};
  try { ({ series: daily } = await loadDaily(35, 6, { noFetch: true })); } catch { daily = {}; }
  const { err, groups: allGroups, openLots, ageMin } = readOpenPositions(POSITIONS, { fillsPath: FILLS });
  if (err) { console.error('cannot read positions.json: ' + err); process.exit(1); }
  // TERMINAL-STATE EMISSION. An early return must NOT report through bare `console.log`: main() stubs
  // that to a no-op under the QUIET DEFAULT, so a book whose every lot is incidental prints ZERO BYTES
  // and exits 0, indistinguishable from a crash or a hang. It must also not return BEFORE
  // writeLastReport, which would leave `last-report/quote.json` holding an OLDER run that an agent
  // following the AO1 read-the-dump contract consumes as current. Silent success plus silently-stale
  // data is the worst pair on this surface. Same bug class as screen-flip-niches.mjs:530 ("a safety
  // disclosure that a verbosity flag can suppress is not a disclosure"). Every terminal path emits like
  // the successful one: render (verbose), dump ALWAYS, realLog a one-liner when quiet.
  const finishEarly = (msg) => {
    const report = buildQuoteReport({ mode: 'positions', header: msg + '\n', headers: [], rows: [], notes: [] });
    console.log(renderReport(report));            // no-op unless --verbose, exactly like the main path
    const rel = writeLastReport('quote', report); // AO1: refresh the dump so no agent reads a stale prior run
    realLog(planLines([]).join('\n'));
    const offs = readOffersSnapshot(OFFERS), ln = swingBidLines(positionsLane({ groups: [], bids: laneBids(offs) }), offs).lines;
    if (ln.length) realLog(ln.join('\n'));
    if (!VERBOSE) realLog(`${msg} → ${rel}`);
  };
  if (!allGroups.length) { finishEarly('No open positions in positions.json.'); return; }
  // P0: one loadSnapshot() per pass — the position surface's mapping/guide + the passive Tier-1
  // archive append (quote-items.mjs is, with watch-positions.mjs, loadSnapshot's first consumer). Robust fallback:
  // if the archive/snapshot can't open, degrade to the plain loaders so the read never breaks.
  const ids = allGroups.map(g => g.itemId);
  let snap = null;
  try { snap = await loadSnapshot({ budgetIds: ids }); } catch { snap = null; }
  const map = snap ? snap.mapping : await loadMapping();
  const guide = snap ? snap.guide : await loadGuide();
  // Incidental-inventory filter (code-enforced here rather than left as /positions skill prose; matches
  // watch-positions.mjs): a lot worth < NOISE_OFFER_GP and NOT on the watchlist never
  // reaches the table/verdict loop at all. Collapsed into one summary line instead.
  const watchlistIds = loadWatchlistIds({ map, tolerant: true });
  const incidentalNames = [];
  const groups = allGroups.filter(g => {
    if (g.cost < NOISE_OFFER_GP && !watchlistIds.has(g.itemId)) {
      incidentalNames.push(map.byId[g.itemId]?.name || ('#' + g.itemId)); return false;
    }
    return true;
  });
  if (!groups.length) { finishEarly('Only incidental inventory in positions.json — ignored: ' + incidentalNames.join(', ')); return; }
  const getInputs = async id => (snap ? (await snap.series(id)) : null) ?? await fetchItemInputs(id);
  // SF-3: the bulk /24h map for the logged liquidity `class` (converges with screen-flip-niches.mjs). On the normal
  // path loadSnapshot ALREADY fetched the whole-market /24h (snap.v24) — reusing it adds ZERO fetch and
  // tags volSrc:'bulk'; on the degraded no-snapshot path fall back to the warm-only file read (still
  // fetch-free — never forces the bulk dump), null → classAndSource keeps per-item volume, volSrc:'peritem'.
  const warm24h = snap ? snap.v24 : loadAll24hWarm();
  // P0: the live book (offers.json) + the watch loop's cross-pass state + declared hold theses —
  // the inputs quote-items.mjs never read before, so it can now print HOLD — ask filling + conviction.
  const offers = readOffersSnapshot(OFFERS);
  const ownBook = readOwnBook(path.join(HERE, '..', '..'));
  const nowMs = Date.now(), priceCard = readCard({ now: nowMs }), classIndex = readIndex({ now: nowMs });
  const priorState = loadState(WATCH_STATE);   // READ-ONLY: quote never persists (only the watch loop owns the write)
  const allPlans = loadHoldThesis(HOLD_THESIS_PATH), holdThesisStore = pruneHoldThesis(allPlans);
  const headers = [...QUOTE_HEADERS, 'Held@', 'Break-even', 'Verdict'];
  const hist = loadGuideHistory(GUIDE_HISTORY);   // YP1 advisory (gated → silent until history accrues)
  const buysByItemMap = loadBuysByItem();   // LM1: per-item 4h buy-limit windows (regime-line + limitValidator — accumulation awareness on a held lot)
  const planLots = [];
  const lane = positionsLane({ groups: groups.map(g => ({ itemId: g.itemId, name: map.byId[g.itemId]?.name || ('#' + g.itemId), lots: g.lots })), bids: laneBids(offers, map), asks: offers.filter(o => o && o.side === 'sell').map(o => ({ itemId: o.itemId, price: o.price })), nowMs });
  let ownEvents = [];
  try { ownEvents = JSON.parse(fs.readFileSync(FILLS, 'utf8')).events || []; } catch { ownEvents = []; }
  const rows = [], notes = [], sugg = [], staleRisk = [], convLines = [], softPairs = [];
  const rfMarks = new Map(), rfInfoById = {};   // RF4: in-hand marks/rows/ts1h for any sold keep that overlaps the held set (no new fetch)
  for (const { itemId, qty, cost, avgCost, buyTs, fillTs, episodeTs, lots } of groups) {
    const name = map.byId[itemId]?.name || ('#' + itemId);
    const inp = await getInputs(itemId);
    // PLAN-VOL24 parity fix: this booked-lots view was computing Vol/d + pressure off the raw, BROKEN
    // /24h read (never corrected), while the single-item path above corrects it from a live 1h series —
    // the two surfaces disagreed by ~10x on the same item. Budgeted, TTL-cached 1h fetch (same
    // fetchTsCached mechanism the stale-exit read below already pays for on this lot;
    // reused via inp.ts1h so this doesn't double the fetch) before computeQuote ever sees vol24.
    if (!inp.ts1h) { try { inp.ts1h = await fetchTsCached(itemId, '1h', TS_TTL_1H); } catch { inp.ts1h = null; } }
    inp.vol24 = vol24FromInputs(inp).vol24;
    const thesisEntry = episodeThesis(holdThesisStore, itemId, episodeTs);   // Proposal C reads it too (declared exit)
    // Build the shared item context: identity → market → history → intraday → position. The position
    // stage folds in the live ask (askFilling), the cross-pass state (conviction), and any hold thesis.
    const ctx = buildItemContext({
      identity: { id: itemId, name },
      market: { inp, guide: guide[itemId] ?? null, limit: map.byId[itemId]?.limit ?? null, held: true, asked: true },
      history: { ts6h: inp.ts6h },
      intraday: { ts5m: inp.ts5m, ts6h: inp.ts6h, ts1h: inp.ts1h ?? null },
      position: {
        held: true, qty, avgCost, buyTs: fillTs ?? buyTs,
        ask: askFromSnapshot(offers, itemId), bid: bidFromSnapshot(offers, itemId),
        // conviction covers underwater/breakdown/thesis persistence off the shared state.
        watchStatePrior: priorState['held:' + itemId] || null, nowMs, thesisEntry, abort: abortOf(episodeThesis(allPlans, itemId, episodeTs)), ownLots: lots, ownBook,
        buyerOf: r => usualBuyer({ archive: snap?.archive ?? null, live5m: inp.ts5m, events: ownEvents, itemId, row: r, nowMs }),
      },
    });
    const row = ctx.market.row;
    const be = ctx.position.be;
    // RF4: stash this held item's in-hand mark + row so a reverse-flip cycle on the SAME id renders its live
    // price, thin read and rebuy card with zero new fetch (a sold keep not held this pass costs one row: soldKeepCards).
    rfMarks.set(itemId, { mark: row.quickSell ?? null });
    rfInfoById[itemId] = { row, live: row.quickSell ?? null, ts1h: inp.ts1h ?? null };
    const v = renderHeldVerdict(ctx, { mode: 'compact' });   // the shared held-verdict renderer (P0)
    let listAt;
    {
      const P = ctx.position, dl = P.deltas, fresh = !dl || dl.firstSeen || dl.reset;
      const lot = { name, qty, be, display: P.display, verdictText: v, listAt: heldListAt(row, be, P.mv), holdListAt: heldListAt(row, be, null), firstAsk: P.lotCtx.firstAsk,
        tripwire: thesisEntry && thesisEntry.tripwire,
        prev: fresh ? null : ((priorState['held:' + itemId] || {}).displayVerdict ?? null) };
      planLots.push(lot);
      lot.card = positionExitCard({ avgCost, be, row, display: P.display, thesisEntry, ts1h: inp.ts1h, daily: daily[itemId],
        swing: lane.swing.get(itemId) ?? null, verdictListAt: lotPrice(lot), nowMs });
      listAt = lotPrice(lot);
      notes.push({ kind: 'exit', itemId, text: `${name}: ${formatExitCard(lot.card, fmtP).join('\n    ')}` });
    }
    // P2 validators — the level we'd list the held lot at (patient band top). Set the reach candidate
    // on the built ctx (row now available) and run the registry. ts1h is NOT fetched here → degrade to
    // pass/no-data; a held lot is NEVER hidden, a fired flag is a NOTE + logged (verdict unchanged).
    ctx.intraday.reach = row.optSell != null ? { side: 'ask', level: row.optSell } : null;
    // LM1: buy-limit window overlay — accumulation awareness on a held lot (if you'd top up, how much
    // room is left this 4h window). limitValidator flags an exhausted/near limit as a NOTE (never hides).
    const limWin = limitWindow({ buys: buysByItemMap.get(itemId) || [], limit: map.byId[itemId]?.limit ?? null });
    ctx.limits = { window: limWin };
    const vres = runValidators(ctx);
    rows.push([...stdCells(name + ` ×${qty}`, row), fmtP(Math.round(avgCost)), fmtP(be), v]);
    // TF2 (WPC §6 iv): falling + quotable cell → measured line directly under the regime warning.
    const dTxtHeld = formatDislocation(dislocationRead({ series1h: (snap && snap.archive) ? archiveSeries(snap.archive, itemId, '1h', { days: 120 }) : null, name, limit: map.byId[itemId]?.limit ?? null, nowMs }), { fmt });
    const fallingAdjHeld = !!(row.falling && dTxtHeld);
    notes.push({ kind: 'regime', itemId, text: regimeLine(name, row, map.byId[itemId]?.limit ?? null, limWin) + (fallingAdjHeld ? ' → measured cell:' : '') });
    if (fallingAdjHeld) notes.push({ kind: 'dislocation', itemId, text: `${name}: ${dTxtHeld}` });
    { const s = staleLiveNote(name, itemId, row); if (s) notes.push(s); }
    { const ownAsk = ctx.position.ask?.price ?? null, lvl = ownAsk ?? listAt;
      const cx = formatContextBlock(contextBlock({ side: 'held', level: lvl, own: ownAsk != null, index: classIndex, zone: zoneAt(priceCard, 'sell', lvl, inp.ts5m, nowMs), price: avgCost, series1h: inp.ts1h, m5: recent5m(snap?.archive ?? null, itemId, inp.ts5m, { nowMs }), live: row.quickSell ?? null,
        liveAgeMin: row.quoteAgeMin?.sell ?? null, heldSince: fillTs ?? buyTs ?? null, ownText: ctx.position.ownPrint?.ask?.text ?? null,
        noRead: row.reliable ? null : row.reliableReason || 'unreliable quote', now: new Date(nowMs) }), { fmt: fmtP });
      if (cx) notes.push({ kind: 'context', itemId, text: `${name}: ${cx}` }); }
    { const of = ownFillNote(row); if (of) notes.push({ kind: 'ownFill', itemId, text: `${name}: ${of}` }); }
    for (const s of ['bid', 'ask']) { const o = ctx.position.ownPrint && ctx.position.ownPrint[s];
      if (o) notes.push({ kind: 'ownFill', itemId, text: `${name}: ${o.fit}` }); }
    const gl = guideAnchorLine(guideAnchorModel(guideUpdates(hist, itemId)), guide[itemId] ?? null);
    if (gl) notes.push({ kind: 'guideAnchor', itemId, text: gl });
    for (const f of flags(vres)) notes.push({ kind: 'validator', itemId, text: `${name} ${f.key}: ${f.reason}` });
    // WC1 (PLAN-WINDOW-CLEAR-OUTCOMES): this held lot's O1 suggestion push is DEFERRED to after the
    // big-ticket windowExit note block below, so the window-clear ask-rung shadow (`windowExit`) can ride
    // the SAME row — the note block computes the askExitRead the shadow reshapes (zero extra fetch). The
    // deferral moves NO stdout and reads nothing from `sugg` in between; windowExitShadowVal stays null for
    // a non-big-ticket lot (→ byte-identical row).
    let windowExitShadowVal = null;
    // P0: conviction timers — surfaced as an informational line (the table's Verdict column is
    // unchanged). Mirrors watch-positions.mjs's armed/escalated read off the SAME shared watch-state, so the
    // two surfaces agree on how long a lot has been underwater / whether an escalation has confirmed.
    const g = ctx.position.gate, d = ctx.position.deltas;
    const persistMin = Math.round(ALERT_PERSIST_MS / 60000);
    const heldMin = ms => Math.max(0, Math.round((ms || 0) / 60000));
    if (g && g.armed && g.reason === 'cut-candidate-armed')
      convLines.push(`  ${name}: CUT-CANDIDATE armed — underwater ~${heldMin(d && d.underwaterMs)}m through a liquid window; confirms once it persists ~${persistMin}m (per shared watch-state).`);
    else if (g && g.armed && g.reason === 'thesis-armed')
      convLines.push(`  ${name}: ${ctx.position.mv && ctx.position.mv.action === 'CUT' && ctx.position.mv.gate === 2 ? 'CUT (2h-break) covered' : 'expected-underwater'} — silenced above declared tripwire ${fmtP(ctx.position.thesis?.tripwire)} (per hold thesis).`);
    else if (g && g.escalate && g.reason === 'cut-candidate')
      convLines.push(`  ${name}: CUT-CANDIDATE confirmed — underwater sustained ~${heldMin(d && d.underwaterMs)}m (≥ ${persistMin}m) through a liquid window.`);
    // Bar E ask-headroom (inform-only, PLAN Bar-E-signal): on a HELD lot the verdict's "list @ X" is a
    // FLOOR, not a ceiling — surface upside above it so the ask ladders UP, not down. Class 1 = the robust
    // p90 shaved a TRADED in-band top (askHeadroomText); Class 2 = a live breakup above the 2h band (the
    // EXISTING mom tell re-voiced as ladder guidance, no new number). Sibling line off the verdict (the
    // renderPathLine pattern) — the verdict string + momVerdict are UNTOUCHED (no APP_VERSION, no
    // byte-identity break); never an alert/reprice input. The lean askHeadroom field is logged via suggestionEntry.
    // Proposal C: stale declared-exit auto-flag — INFORM-ONLY. When the hold thesis
    // declares a numeric exit, score it against the recent full-day reach history (lib/staleexit.mjs
    // — windowread's own windowStats/recencySplit/recentQuant, the reachValidator machinery). A
    // declared exit recent nights no longer print gets a NOTE naming the reachable level (the
    // 44.34m-Masori / 3.24m-Berserker miss). NEVER moves a quoted number, verdict, gate, or the
    // break-even floor; the thesis stays as declared until Ben re-declares it. The 1h fetch is
    // targeted (declared-exit lots only) + TTL-cached — see TS_TTL_1H above.
    if (thesisEntry && typeof thesisEntry.exitPrice === 'number' && Number.isFinite(thesisEntry.exitPrice)) {
      let ts1hExit = inp.ts1h ?? null;                       // reuse a series if one is ever in hand
      if (!ts1hExit) { try { ts1hExit = await fetchTsCached(itemId, '1h', TS_TTL_1H); } catch { ts1hExit = null; } }
      const se = staleExitRead({ ts1h: ts1hExit, exitLevel: thesisEntry.exitPrice, now: new Date(nowMs) });
      if (se && se.stale) {
        const reach = se.reachable != null ? `; recent reachable peak ~${fmtP(se.reachable)}` : '';
        notes.push({ kind: 'staleExit', itemId, text: `${name}: declared exit ${fmtP(thesisEntry.exitPrice)} looks STALE on reach — printed ${se.recentHit}/${se.recentDays} recent nights (${se.fullHit}/${se.fullN} over ~14d, bar <${Math.round(STALE_EXIT_RECENT_FRAC * 3)}/3 recent)${reach}. Inform-only (PLACEHOLDER threshold, n≈0; touched ≠ filled) — verdict/thesis unchanged; re-declare via declare-thesis.mjs if you agree.` });
      }
    }
    if (dTxtHeld && !fallingAdjHeld) notes.push({ kind: 'dislocation', itemId, text: `${name}: ${dTxtHeld}` });   // TF2: falling rows carry it beside the regime warning above
    const ahHeld = askHeadroomText(row);
    if (ahHeld) notes.push({ kind: 'askHeadroom', itemId, text: `${name}: ask headroom — ${ahHeld}` });
    else if (row.mom === 'breakup' && row.optSell != null) notes.push({ kind: 'askHeadroom', itemId, text: `${name}: list @ ${fmtP(row.optSell)} is a FLOOR, not a target — live broke +${(row.momPct * 100).toFixed(1)}% above the 2h band; step the ask above the live print (the GE better-price rule fills higher if depth is there). Inform-only, n=1.` });
    // PLAN-QUOTE-PLACEMENT: the same reach/placement fold as the plain-quote path above,
    // on the held-lot view — inp.ts1h is already fetched unconditionally for this booked-lots row (the
    // PLAN-VOL24 parity fix above), so this is zero new fetch. Degrades/skips the same way.
    const astHeld = inp.ts1h ? windowStats(inp.ts1h, { nights: 14, wStart: 0, wEnd: 0 }) : null;
    const bidReachHeld = (astHeld && astHeld.lows && astHeld.lows.length && row.optBuy != null)
      ? { reachedDays: touchedDays(astHeld.lows, row.optBuy), nDays: astHeld.lows.length, ...recencySplit(astHeld.days, 'bid', row.optBuy) } : null;
    const askReachHeld = (astHeld && astHeld.his && astHeld.his.length && row.optSell != null)
      ? { reachedDays: reachedDays(astHeld.his, row.optSell), nDays: astHeld.his.length, ...recencySplit(astHeld.days, 'ask', row.optSell) } : null;
    const bidPlaceHeld = bidReachHeld ? placement(astHeld.lows, row.optBuy) : null;
    const askPlaceHeld = askReachHeld ? placement(astHeld.his, row.optSell) : null;
    const pct = f => 'p' + Math.round(f * 100);
    // PLAN-POSITIONS-WINDOW-READ: for a BIG-TICKET held lot (lot value ≥ BIG_TICKET_GP, or a watchlist
    // member — the same force-include the incidental filter uses), auto-surface the full ask-side
    // window-clear / "typical exit" read, so it needs no manual `read-window-range.mjs "<item>" --ask
    // <level>` — the daily-HIGH typical-exit levels, the list-price reach/placement, the
    // less-smoothed 5m-grain reach, live-instabuy-vs-list, and which diurnal window the level prints in.
    // ONE assembly via the shared askExitRead (byte-parity with read-window-range's --ask block); ZERO new
    // fetch (inp.ts1h is already in hand; the 5m grain is a best-effort local archive read via snap). The
    // whole block is fetch-resilient: a null 1h series (its fetch failed above) or any throw degrades to a
    // single "window read unavailable" note — the table/verdict is the critical output, this is enrichment.
    // The ask-side placement is folded into this richer note, so reachPlacement drops its ASK clause here
    // (kept for non-big-ticket lots); the BID clause still rides on reachPlacement (ask-side-only per the plan).
    // WHY the size bar exists, and why it is NOT a cost gate: the read is ZERO extra fetch, so nothing is
    // saved by excluding a lot. The bar is purely OUTPUT NOISE — at ≥ BIG_TICKET_GP a stranded premium (or
    // "which window does this clear?") costs real gp and earns the extra note; below it the note is noise.
    // So don't narrow it to save fetches — there are none — and don't widen it for consistency either.
    const bigTicket = isBigTicketLot(cost) || watchlistIds.has(itemId);
    let windowExitDone = false;
    if (bigTicket) {
      try {
        const list = (thesisEntry?.exitPrice ?? null) ?? (row.optSell ?? null);   // the intended list-at level
        // 5m-grain window stats off the read-only archive snap already open this pass (best-effort, null-safe).
        let stats5m = null;
        try {
          const rows5 = (snap && snap.archive) ? snap.archive.seriesFor(itemId, '5m') : null;
          if (rows5 && rows5.length) {
            const mapped = rows5.map(x => ({ timestamp: x.ts, avgLowPrice: x.avgLowPrice, avgHighPrice: x.avgHighPrice, lowPriceVolume: x.lowPriceVolume, highPriceVolume: x.highPriceVolume }));
            stats5m = windowStats(mapped, { nights: 14, wStart: 0, wEnd: 0 });
          }
        } catch { stats5m = null; }
        // which diurnal window the level prints in + the pace read (zero-fetch off the in-hand series);
        // profH is computed BEFORE askExitRead so the reach-margin pace read has the hour profile in hand.
        const profH = hourProfile(inp.ts1h, { nights: 14 });
        const drH = profH ? deriveDiurnalRange(profH, {}) : null;
        // thread the /latest print AGE + staleness (row.quoteAgeMin/row.quickStale) into the live object so
        // the reach-margin pace read refuses to run off a stale tick (the 64-min godsword anchor).
        const aerLive = { lo: row.quickBuy ?? null, hi: row.quickSell ?? null,
          staleLo: !!row.quickStale?.buy, staleHi: !!row.quickStale?.sell,
          loAgeMin: row.quoteAgeMin?.buy ?? null, hiAgeMin: row.quoteAgeMin?.sell ?? null };
        const aer = astHeld ? askExitRead(astHeld, { ask: list, stats5m, profile: profH, live: aerLive }) : null;
        if (!aer) {
          notes.push({ kind: 'windowExit', itemId, text: `${name}: window read unavailable — no 1h series this pass` });
        } else {
          // live instabuy — ALWAYS carries its AGE via the shared liveAgeTag: `(Nm ago)` when
          // fresh, `⚠ Nm old` past QUICK_FRESH_MIN. Never read a stale print as a live tick (the godsword
          // 39.75m@64m lesson) — and, equally, never mistake an unchanged-but-current price for a stale one.
          // reach-margin FADE clause — cushion trend + today's pace (emit.mjs owns the wording).
          const askRm = aer.ask && aer.ask.reachMargin;
          const rmText = formatReachMargin(askRm, { fmt: fmtP });
          // PLAN-DIURNAL-RECENCY-GUARD — flag when the profile's PEAK level is spike-inflated/stale, so a
          // held-lot exit anchored to an unreachable peak (the leather 4,375 anchor) shows its typical.
          //
          // Chunk 2c: this clause is rendered WITH the peak level it describes, in the peak-window bit —
          // it must NEVER dangle at the end of `parts`. The line's headline number is `list`
          // (`thesisEntry.exitPrice ?? row.optSell`), and `aer.ask.level` IS that `list`; the clause is
          // computed from `profH.peak.reality`, which describes `profile.peak.level` — a DIFFERENT number
          // whenever a thesis declares an exit or the band top isn't the peak. Appended bare it reads as
          // `list 4,375 … ⚠ spike-top — typical ~1,828`, i.e. a typical for a price not on the line: the
          // exact "one number wearing another's conditions" defect this guard exists to prevent, and the
          // one `item-context.mjs` refuses by never clausing a DECLARED exitPrice.
          const peakLvl = profH && profH.peak ? profH.peak.level : null;
          const exitRC = realityClause(profH && profH.peak && profH.peak.reality, { side: 'ask', fmt: fmtP, style: 'exit' });
          const weText = formatWindowExit({ aer, be, live: row.quickSell ?? null, liveTag: liveAgeTag(row.quoteAgeMin?.sell, { freshMin: QUICK_FRESH_MIN }),
            rmText, peakWindow: drH && drH.peakWindow, peakLevel: peakLvl, exitRC,
            hoursOk: windowReliability(inp.ts1h).reliable !== false, fmt: fmtP });
          notes.push({ kind: 'windowExit', itemId, text: `${name}: ${weText}`,
            data: { list, live: row.quickSell ?? null, peakWindow: (drH && drH.peakWindow) ? drH.peakWindow : null, ...aer } });
          // WC1: the lean forward record for F1 — the surfaced rung + both reach signals off the SAME aer.
          windowExitShadowVal = windowExitShadow(aer, {
            list, live: row.quickSell ?? null,
            peakWindow: (drH && drH.peakWindow) ? [drH.peakWindow.startH, drH.peakWindow.endH] : null,
          });
          windowExitDone = true;
        }
        // PLAN-DIURNAL-TRIAGE DT3: the ask-reach decay read on this held/watched lot — same bigTicket
        // gate as the windowExit read above (cost ≥ BIG_TICKET_GP or a watchlist member), zero new fetch
        // (reuses inp.ts1h already in hand). Scored against the intended list-at level (`list`, the same
        // declared-exit-or-band-top level windowExit reads): is that ask sliding out of reach? INFORM-ONLY,
        // n≈0. (Was the 3-day hourly drift note until the slope was deleted — see hourly-lmh.mjs.)
        const hdrHeld = inp.ts1h ? askReachDecay(inp.ts1h, { days: 3, ask: list }) : null;
        const hdrHeldText = askReachDecayNote(hdrHeld, { ask: list, fmt });
        if (hdrHeldText) notes.push({ kind: 'askReachDecay', itemId, text: `${name}: ${hdrHeldText}` });
      } catch (e) {
        notes.push({ kind: 'windowExit', itemId, text: `${name}: window read unavailable (${(e && e.message || 'error').split('\n')[0]})` });
      }
    }
    // WC1: the deferred O1 suggestion push (moved down from above so the big-ticket `windowExit` rung shadow
    // rides this row). windowExitShadowVal is null for a non-big-ticket lot → byte-identical to the prior row.
    const cs = classAndSource(row, itemId, warm24h);   // SF-3: class + volSrc ('bulk' via snap.v24 on the normal path)
    sugg.push(suggestionEntry(row, { itemId, cls: cs.cls, volDay: cs.volDay, volSrc: cs.volSrc, verdict: v, posture: isOvernightNow() ? 'overnight' : 'active', dwell: DWELL, validators: leanValidators(vres), windowExit: windowExitShadowVal }));  // the emitted per-position verdict string
    // reachPlacement — the existing bid+ask percentile note. For a big-ticket lot the ASK clause is now
    // carried by the richer windowExit note above, so keep only the BID clause here (no redundancy); a
    // non-big-ticket lot keeps both, unchanged.
    {
      const parts = [];
      if (bidPlaceHeld != null) parts.push(`bid ${fmt(row.optBuy)} touched ${bidReachHeld.reachedDays}/${bidReachHeld.nDays}d (recent ${bidReachHeld.recentHit ?? '—'}/${bidReachHeld.recentDays ?? '—'}) · placement ${pct(bidPlaceHeld)} of the ${bidReachHeld.nDays}-day daily-LOW distribution`);
      if (!windowExitDone && askPlaceHeld != null) parts.push(`ask ${fmt(row.optSell)} reached ${askReachHeld.reachedDays}/${askReachHeld.nDays}d (recent ${askReachHeld.recentHit ?? '—'}/${askReachHeld.recentDays ?? '—'}) · placement ${pct(askPlaceHeld)} of the ${askReachHeld.nDays}-day daily-HIGH distribution`);
      if (parts.length) notes.push({ kind: 'reachPlacement', itemId, text: `${name}: reach/placement — ${parts.join(' — ')}` });
    }
    // ⇄ DWELL, held-lot SELL leg. REST-DAY = the DECLARED thesis exit when set (labelled, counted at
    // ITS level, never claused), else the asym high-reach ask; both legs net vs the LOT
    // (netMargin(avgCost, level)). ALL lots — the basis choice exists on every resting ask.
    {
      const apHeld = astHeld ? asymPair(astHeld) : null;
      const declaredHeld = (thesisEntry && typeof thesisEntry.exitPrice === 'number' && Number.isFinite(thesisEntry.exitPrice)) ? thesisEntry.exitPrice : null;
      const restAsk = declaredHeld ?? (apHeld ? apHeld.highReachAsk : null);
      if (restAsk != null && astHeld && astHeld.his && astHeld.his.length) {
        const boptHeld = row.bond ? { bond: true, guide: row.guide } : undefined;
        const dwellHeldText = formatDwell({
          restDay: {
            ask: restAsk, ...(declaredHeld != null ? { askHit: reachedDays(astHeld.his, restAsk), askN: astHeld.his.length } : {}),
            askReality: declaredHeld != null ? null : computeReality(astHeld.days, restAsk, 'ask'),
            askLabel: declaredHeld != null ? 'declared exit' : null,
            net: netMargin(avgCost, restAsk, boptHeld),
          },
          side: 'ask',
        });
        if (dwellHeldText) notes.push({ kind: 'dwell', itemId, text: `${name}: ${dwellHeldText}` });
      }
    }
    {
      const faText = askFrontierNote({ archive: snap?.archive ?? null, live5m: inp.ts5m, events: ownEvents, itemId, qty, ask: askFromSnapshot(offers, itemId)?.price ?? null, nowMs });
      if (faText) notes.push({ kind: 'askFrontier', itemId, text: `${name}: ${faText}` });
    }
    // multi-day trajectory (shape + floor/ceiling + live position) — the fang under-read fix; zero fetch.
    const fcHeld = pushTrajectory(notes, astHeld && astHeld.days, { liveRef: row.quickBuy ?? row.quickSell, label: name, forming: astHeld && astHeld.forming });
    // ADD-while-holding SOFT-BUY timing — the held-lot surface is exactly where the "should I add at the dip?"
    // decision lives. inp.ts1h is in hand (fetched at the vol24 parity step above), so this is zero new fetch.
    // fcHeld (the floorCeilingTrack just computed) drives the @floor floor-aware cue — caution on a breaking floor.
    { const floor = pushSoftBuy(notes, { ts1h: inp.ts1h, live: row.quickBuy ?? null, itemId, fc: fcHeld, durable: durableFloorRead(vres), row }), ask = ctx.position.ask?.price ?? listAt;
      if (floor > 0 && ask > 0) softPairs.push({ itemId, name, bid: Math.round(row.quickBuy > 0 ? Math.min(floor, row.quickBuy) : floor), ask: Math.round(ask), mode: 'band' }); }
    // S2 morning-staleness watch (informational only — the Verdict column above is UNCHANGED). A resting
    // SELL is at risk of being stale/underwater by morning if it can't clear at profit now (instabuy <
    // break-even) or the market is weakening (a live 2h breakdown).
    if (row.reliable && ((row.quickSell != null && row.quickSell < be) || row.mom === 'breakdown')) staleRisk.push(name);
  }
  // O1 suggestions ledger: log the position verdicts at emit time, unconditionally.
  const swingBids = swingBidLines(lane, offers, map);
  notes.push(...swingBids.notes);
  logSuggestions('quote', { mode: null, params: { positions: true } }, sugg);
  if (snap) { try { snap.archive.close(); } catch {} }   // P0: loadSnapshot leaves the archive open when it owns it
  // VZ3: build the report + render it ONCE (byte-identical to the prior console.log sequence). The
  // header, the SHARED stale-book banner (item-context.mjs staleBookBanner —
  // COD-4, so watch/quote word the stale-book warning identically), the table, the typed note block,
  // and the conviction/late-night blocks all become ordered report sections.
  const lateNightLine = (isOvernightNow() && staleRisk.length)
    ? `ℹ Late-night: ${staleRisk.length} held position(s) may be stale/underwater by morning — re-verdict at the morning liquid window (${staleRisk.join(', ')}).`
    : null;
  // RF4: the additive reverse-flip pending block (rendered after the held-lots table), stores read-only. CRD4: every sold
  // keep carries its Reverse entry card; a keep not held this pass costs one quote row. None pending → no section.
  const legs = loadBookLegs(POSITIONS), keeps = reversePlans(loadPlanRecords(undefined, Math.floor(nowMs / 1000)), legs.shorts, { nameOf: id => map.byId[id]?.name || ('#' + id), closed: legs.closed });
  await soldKeepCards(keeps, { infoById: rfInfoById, marks: rfMarks, offers, nowMs, getRow: async id => {
    const inp = await getInputs(id);
    if (!inp.ts1h) { try { inp.ts1h = await fetchTsCached(id, '1h', TS_TTL_1H); } catch { inp.ts1h = null; } }
    inp.vol24 = vol24FromInputs(inp).vol24;
    const row = computeQuote({ ...inp, id, guide: guide[id] ?? null, limit: map.byId[id]?.limit ?? null, asked: true });
    return { row, live: row.quickSell ?? null, ts1h: inp.ts1h };
  } });
  const reverseFlipLines = reverseFlipPositionLines(keeps, { marks: rfMarks, infoById: rfInfoById, now: nowMs });
  const report = buildQuoteReport({
    mode: 'positions',
    header: `# Open positions vs market (${groups.length} items, ${openLots} lots)\n`
      + (incidentalNames.length ? `incidental inventory, ignored: ${incidentalNames.join(', ')}\n` : ''),
    staleBanner: staleBookBanner(ageMin),
    headers, rows,
    notes,
    convLines, lateNightLine,
    reverseFlipLines,
  });
  { const v = await verifyBlock(softPairs, { scan: false, from: 'positions' }, { log: false });
    if (v.length) report.sections.push({ type: 'lines', lines: ['', 'an add at the soft-buy floor (or live, when lower) against your resting ask, else the list price:', ...v], blank: false }); }
  console.log(renderReport(report));   // no-op unless --verbose
  const rel = writeLastReport('quote', report);   // AO1: always dump the report object for an agent read
  realLog(planLines(planLots).join('\n'));
  if (swingBids.lines.length) realLog(swingBids.lines.join('\n'));
  if (!VERBOSE) realLog(`# positions (quiet default; --verbose for the table) — ${groups.length} item(s), ${openLots} lot(s) → ${rel}`);
}

/* The exit card for one held lot on this surface; watch-positions.mjs watchExitCard is its twin (same card, same lot). */
export const positionExitCard = ({ avgCost, be, row, display, thesisEntry, ts1h, daily, swing, verdictListAt, nowMs }) =>
  exitCard({ avgCost, be, row, verdictListAt, thesis: thesisEntry, planInForce: !!(display && display.frame), swing, ts1h, ...weekInputs(daily), nowMs });

/* A Swing bid's entry card on the held-lot view (archive levels only, zero fetch): the card as notes, and its rule note plus
 * the lane warnings as the plain lines quiet prints. */
function swingBidLines(lane, offers, map) {
  const notes = [], lines = [];
  for (const b of laneBids(offers, map)) {
    const e = laneEntryFor(lane, b.itemId, b.price);
    if (!e?.swingBid) continue;
    const x = entryCard({ bid: { price: b.price }, swing: e });
    notes.push({ kind: 'entry', itemId: b.itemId, text: `${b.name}: ${formatEntryCard(x, fmtP).join('\n    ')}` });
    const n = entryNote(b.name, x);
    if (n) lines.push(n);
  }
  for (const w of laneWarningLines(lane)) { notes.push({ kind: 'lane', text: w }); lines.push(w); }
  return { notes, lines };
}

const laneBids = (offers, map) => offers.filter(o => o && o.side === 'buy')
  .map(o => ({ itemId: o.itemId, name: map?.byId[o.itemId]?.name || o.item || ('#' + o.itemId), price: o.price, placedMs: o.placedTs ?? null }));

// Entrypoint guard (matches watch-positions.mjs / screen-flip-niches.mjs): importing this module for a
// unit test (buildQuoteReport off fixtures) must NOT fire a live market read / hit the API.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // AO1's quiet default is applied HERE, not at module scope. It is a global mutation of `console.log`
  // — silencing this module AND every library it calls — which is correct for a CLI process and wrong
  // for an importer. At module scope it leaked into every test that imports buildQuoteReport:
  // render.test.mjs printed ZERO BYTES and exited 0, and run-tests.mjs stamped a ✓ over the silence,
  // so 31 assertions ran unobserved and an empty suite would have looked identical. Same guard the
  // live read already sits behind, so the CLI blackout is byte-for-byte what it was.
  if (!VERBOSE) console.log = () => {};
  if (POSITIONS_MODE) await runPositions();
  else await runItems();
}
