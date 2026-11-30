#!/usr/bin/env node
/**
 * dl-flush-replay.mjs — does the DL2 "flush" dip-buy rule (js/quotecore.js `flushSignal`) carry a real
 * edge over the 5m archive, or was the rough replay's +1.28% median (15 items, 1,651 events, 67% win)
 * an artifact of look-ahead pool choice, avgLow-as-fill, a future-median exit, row-count windows,
 * day clustering, spread widening, or one era?
 *
 * ── PRE-REGISTERED DECISION RULE (written 2026-11-30 BEFORE the first run on real data) ─────────────
 * UNIVERSES (point-in-time; "day" = a fixed UTC−8 calendar day, DAY_OFF below, used for universe,
 * clustering, eras and halves; hour-of-day/weekday matching uses the machine's true local getters):
 *   For day D, build a v24-shaped entry per item from the 1h archive over days D−7..D−1 ONLY (≥4 of
 *   the 7 days present): hpv/lpv = coverage-normalised daily mean volumes; avgLow/avgHigh = volume-
 *   weighted means. Band proxy (the live 2h robust band is a 5m object not reconstructible for the whole
 *   market): per day, the median over consecutive-hour pairs of (max avgHigh − min avgLow)/min avgLow;
 *   7d value = median of the daily medians; bandLo = avgLow7, bandHi = avgLow7×(1+amp), sawLow/sawHigh
 *   = side volume > 0. Then the PRODUCTION `nominateDip(v24, band)`.
 *     PIT-DL4 (PRIMARY)  : nominateDip track === 'liquid' (uncapped).
 *     PIT-CAP15          : PIT-DL4 top DL4_POOL_CAP_LIQUID by nominateDip score (the live pool cap).
 *     PIT-LIQUID         : the full liquid universe — limitVol = min(hpv,lpv) ≥ DIP_LOOP_LIQUID_FLOOR only.
 *     POOL15-TODAY       : dip-watchlist.json's current liquid track — LOOK-AHEAD, comparison only.
 * TRIGGER (per 5m bucket i, evaluated at now = ts_i+300, i.e. bucket close): the PRODUCTION
 *   `flushSignal(row, ts5m, avgLow24, {now})` with `flush === true` (all four gates), where
 *   quickBuy = bucket i avgLow; avgLow24 = volume-weighted avgLow over ts ∈ [ts_i−24h, ts_i) by
 *   TIMESTAMP (≥144 non-null lows required, else no evaluation); volDay = min(Σhpv, Σlpv) over the same
 *   window × 288/rows-present (coverage-normalised); ts5m = buckets in the trailing 3h through i;
 *   optSell = max(bucket-i avgHigh, robustBand bandHi over the trailing 2h of 5m) — the live optSell is
 *   that band top; reliable = true; limit from mapping.cache.json. 6h per-item cooldown from each
 *   trigger (filled or not), applied separately within each universe.
 * ENTRY: bid P = bucket-i avgLow. Filled at P at the FIRST later bucket j with ts_j ≤ ts_i+2h and
 *   avgLow_j < P (STRICT, primary); sensitivities: ≤P (LOOSE) and ≤0.995P (DEEP). Size =
 *   min(4h limit, max(1, floor(0.10 × lowPriceVolume_j))); null limit → the quotecore fallback
 *   max(1, floor(DIP_LOOP_DEPLOY_VOL_FRAC × volDay)). The 6h cooldown exceeds the 4h limit window plus
 *   the 2h fill window, so the remaining limit is always the full limit (one fill per trigger).
 *   Unfilled → no trade, counted in the fill rate.
 * EXIT: ask A fixed from data before the trigger = median avgHigh over ts ∈ [ts_i−24h, ts_i) (MED24,
 *   primary); sensitivity A = round(P×1.03). Sold at A at the first bucket k > j with ts_k ≤ ts_j+H and
 *   avgHigh_k > A (strictly through); else bail at the avgLow of the last bucket within the horizon.
 *   H = 24h primary, 48h sensitivity. A trade whose horizon runs past the archive end unsold is
 *   CENSORED (dropped, counted). net = A − tax(A) − P per unit (canonical js/money-math.js tax);
 *   net% = net/P; gp = net × size.
 * CONTROL: per trigger, K=3 origins drawn (seeded) from the SAME item, same local weekday AND hour, a
 *   day on which the item is in the same universe, ≥6h from any flush firing of that item, passing
 *   gates (i) liquidity and (iv) exit-clears and the ≥144-low window rule, not itself a signal.
 *   Identical entry/exit mechanics (P = origin avgLow). PLACEBO: mirrored spike — bucket avgHigh ≥1.03 ×
 *   vol-weighted trailing-24h avgHigh, direction = recentDirection on reciprocal highs === 'falling'
 *   (i.e. highs still rising), gates (i)+(iv), same cooldown and mechanics. Placebo is descriptive.
 * MICROSTRUCTURE: trigger bucket avgHigh ≥2% below the vol-weighted trailing-24h avgHigh → MID-DIP;
 *   else SPREAD-ONLY (avgLow fell, avgHigh did not); bucket avgHigh missing → NO-HIGH. Descriptive.
 * INFERENCE: day-cluster bootstrap — resample the calendar days present (trigger and control trades of
 *   a day move together), N=5,000, mulberry32(SEED). Statistic: mean net% per filled trigger trade −
 *   mean net% per filled control trade. Effective n = distinct days with a filled trigger trade.
 *   Reported per cell: n triggers, fill rate, filled n, censored, mean/median net%, win rate, p05/p95
 *   net% (per-trade distribution), gp/trade, gp/day = Σgp / calendar days with 5m coverage in the cell.
 * ERAS: PRE < 2026-09-30 00:00 (UTC−8) ≤ POST; and HALF1/HALF2 split at the midpoint of the 5m span.
 * DECISION (PRIMARY universe, STRICT fill, MED24 ask, 24h horizon — nothing else decides):
 *   UNDERPOWERED  if POST filled trigger trades < 100 → no claim either way.
 *   PASS          iff ALL: POST diff mean > 0 AND its 95% day-bootstrap CI excludes 0;
 *                 diff point estimate > 0 in BOTH HALF1 and HALF2 (full-span halves);
 *                 POST trigger gp/day ≥ 250,000.
 *   FAIL          otherwise.
 * Everything else (other universes, LOOSE/DEEP fills, ×1.03 ask, 48h, placebo, microstructure, the
 * inflation ladder) is DESCRIPTIVE and decides nothing.
 * INFLATION LADDER (descriptive, POOL15-TODAY unless noted; each rung adds one fix to the previous):
 *   L1 rough trigger (avgLow ≤0.97×simple-mean trailing 24h by TIMESTAMP, last 3 lows falling) +
 *      entry at the next bucket's avgLow + exit at the median of the next 24h's avgHigh;
 *   L2 production flushSignal trigger, same entry/exit;  L3 + strict through-fill at P (exit still the
 *   future median, from the fill); L4 + fixed MED24 ask / bail (the primary mechanics);
 *   L5 PRIMARY universe instead of POOL15;  L6 L5 minus control.  L0 (the row-index original) is
 *   replay2.mjs's own output, quoted, not re-run here.
 * HONESTY: avgLow/avgHigh are 5m AVERAGES used as touch proxies — "a later avgLow < P" means some trades
 *   printed below P on average, not that a resting bid at P had queue priority; size 10% of crossed
 *   volume is an assumption, not a measurement. No competition, no slot or capital constraint, every
 *   signal taken. One archive (~144d of 5m at partial coverage), one game/season context.
 * ─────────────────────────────────────────────────────────────────────────────────────────────────
 * ADDED AFTER the first run (descriptive only, decide nothing; primary/decision output unchanged):
 * `--dump <path>` per-trade rows, and the `dm` ask — each control's ask at its paired trigger's A/P
 * ratio, so trigger and control chase an equally distant target.
 *
 * Reads the archive READ-ONLY; writes nothing the pipeline reads. NOT runnable on a clean checkout
 * (needs the local archive + mapping cache).
 * Run: `node pipeline/experiments/dl-flush-replay.mjs [--json <path>] [--selftest] [--limit-items N]`
 */
import { pathToFileURL } from 'node:url';
import * as path from 'node:path';
import * as fs from 'node:fs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', '..');
const imp = rel => import(pathToFileURL(path.join(ROOT, rel)).href);

const { open } = await imp('pipeline/lib/market/archive.mjs');
const { archiveSeries } = await imp('pipeline/lib/market/archive-series.mjs');
const QC = await imp('js/quotecore.js');
const { recentDirection, robustBand, breakEven } = QC;
const { tax, netMargin } = await imp('js/money-math.js');
const { execSync } = await import('node:child_process');

// FROZEN copy of the production code this study replayed, deleted from js/quotecore.js on 2026-11-30
// with the DL2 loop (source: git show cc77bbb:js/quotecore.js). Logic verbatim; comments dropped.
const DIP_LOOP_LIQUID_FLOOR   = 40000;
const DIP_LOOP_FLUSH_PCT      = 0.03;
const DIP_LOOP_DEPLOY_VOL_FRAC = 0.01;
const DL4_WIDE_BAND_PCT = 0.03;
const DL4_WIDE_DAY_PCT  = 0.05;
const DL4_MIN_GP_FLOW = 9_000_000;
const DL4_MIN_ABS_SWING = 50;
const DL4_POOL_CAP_LIQUID = 15;
function flushSignal(row, ts5m, avgLow24, { now = new Date() } = {}) {
  if (!row || !ts5m || avgLow24 == null || !(avgLow24 > 0) || row.quickBuy == null) return null;   // degrade — never guess
  const liquid = row.volDay != null && row.volDay >= DIP_LOOP_LIQUID_FLOOR;
  const depthPct = (avgLow24 - row.quickBuy) / avgLow24;
  const dir = recentDirection(ts5m, { now })?.dir ?? null;
  const nowSec = ((now instanceof Date) ? now.getTime() : (now != null ? now : Date.now())) / 1000;
  const pts = (ts5m || []).filter(p => p && p.timestamp != null).slice().sort((a, b) => a.timestamp - b.timestamp);
  const inLast5 = pts.filter(p => p.timestamp >= nowSec - 300);
  const bucketVol = inLast5.length
    ? inLast5.reduce((s, p) => s + (p.lowPriceVolume || 0), 0)
    : (pts.length ? (pts[pts.length - 1].lowPriceVolume || 0) : 0);
  const bondOpts = row.bond ? { bond: true, guide: row.guide } : undefined;
  const afterTaxMargin = (row.optSell != null && row.quickBuy != null) ? netMargin(row.quickBuy, row.optSell, bondOpts) : null;
  const price = row.quickBuy;
  const volProxy = Math.max(1, Math.floor((row.volDay || 0) * DIP_LOOP_DEPLOY_VOL_FRAC));
  const deployUnits = (row.limit != null) ? Math.min(row.limit, volProxy) : volProxy;
  const deployableGp = price * deployUnits;
  const dipScore = Math.log10(Math.max(1, row.volDay || 1)) * deployableGp * (afterTaxMargin || 0);
  const deepEnough = depthPct >= DIP_LOOP_FLUSH_PCT;                                        // (ii)
  const stillFalling = dir === 'falling';                                                   // (iii)
  const signal = deepEnough && stillFalling;
  const exitClears = row.reliable === true && row.optSell != null &&                        // (iv)
    afterTaxMargin != null && afterTaxMargin > 0 && row.optSell > breakEven(row.quickBuy, bondOpts);
  return { flush: signal && liquid && exitClears, signal, dir, depthPct, bucketVol, deployableGp, afterTaxMargin, dipScore, liquid };
}
function nominateDip(v24Entry, bandEntry, { now } = {}) {   // `now` unused today — kept for signature parity / future recency gating
  if (!v24Entry) return null;
  const hpv = v24Entry.highPriceVolume, lpv = v24Entry.lowPriceVolume;
  if (hpv == null || lpv == null) return null;                     // missing volume → can't judge → degrade, never guess
  const limitVol = Math.min(hpv, lpv);
  const twoSided = (!!bandEntry && bandEntry.sawLow === true && bandEntry.sawHigh === true) || (hpv > 0 && lpv > 0);
  if (!twoSided) return null;
  const haveBand = !!bandEntry && bandEntry.bandLo != null && bandEntry.bandHi != null && bandEntry.bandLo > 0;
  let amplitude;
  if (haveBand) amplitude = (bandEntry.bandHi - bandEntry.bandLo) / bandEntry.bandLo;
  else {
    if (v24Entry.avgLowPrice == null || v24Entry.avgHighPrice == null || !(v24Entry.avgLowPrice > 0)) return null;
    amplitude = (v24Entry.avgHighPrice - v24Entry.avgLowPrice) / v24Entry.avgLowPrice;
  }
  if (!(amplitude >= (haveBand ? DL4_WIDE_BAND_PCT : DL4_WIDE_DAY_PCT))) return null;   // not volatile enough to flush
  const mid = haveBand ? (bandEntry.bandLo + bandEntry.bandHi) / 2
                       : (v24Entry.avgLowPrice + v24Entry.avgHighPrice) / 2;
  const gpFlow = mid * limitVol;
  if (!(gpFlow >= DL4_MIN_GP_FLOW)) return null;   // below DL4_MIN_GP_FLOW (9m) → not worth watching
  const swingGp = haveBand ? (bandEntry.bandHi - bandEntry.bandLo)
                           : (v24Entry.avgHighPrice - v24Entry.avgLowPrice);
  if (!(swingGp >= DL4_MIN_ABS_SWING)) return null;
  const track = (limitVol >= DIP_LOOP_LIQUID_FLOOR) ? 'liquid' : 'illiquid';
  const score = amplitude * Math.log10(Math.max(10, limitVol));
  return { track, score, amplitude, swingGp, limitVol, gpFlow, twoSided: true };
}

const SEED = 20261130;
const BOOT_N = 5000;
const K_CTRL = 3;
const MIN_POST_FILLED = 100;
const GPD_FLOOR = 250_000;
const DAY_OFF = -8 * 3600;
const COOLDOWN = 6 * 3600;
const FILL_WIN = 2 * 3600;
const MIN_LOWS_24H = 144;
const SPIKE_PCT = 0.03;
const MID_DIP_PCT = 0.02;
const dayKey = ts => Math.floor((ts + DAY_OFF) / 86400);
const dayStart = d => d * 86400 - DAY_OFF;
const ERA_TS = dayStart(dayKey(Date.UTC(2026, 8, 30, 12) / 1000));

const args = process.argv.slice(2);
const argVal = k => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };

function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const medianOf = xs => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const quant = (xs, q) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); const p = (s.length - 1) * q, lo = Math.floor(p), hi = Math.ceil(p); return s[lo] + (s[hi] - s[lo]) * (p - lo); };
const mean = xs => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;

const FILLS = { strict: (lo, P) => lo < P, loose: (lo, P) => lo <= P, deep: (lo, P) => lo <= P * 0.995 };
const ASKS = ['med24', 'p103', 'dm'];   // dm = distance-matched (added AFTER pre-registration, descriptive): control ask at its trigger's A/P ratio
const HORIZONS = [24, 48];

/* ---------------------------------------------------------------------------------------------- */
/* Per-item engine. `rows` = archiveSeries 5m rows ascending. Pure over its inputs (selftest drives it). */
export function analyseItem(rows, { limit = null, inUniverse = () => true, universes = ['ALL'], rng = Math.random, ladder = false } = {}) {
  const n = rows.length;
  const ts = new Float64Array(n), lo = new Float64Array(n), hi = new Float64Array(n), lv = new Float64Array(n), hv = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const r = rows[i]; ts[i] = r.timestamp;
    lo[i] = r.avgLowPrice > 0 ? r.avgLowPrice : NaN; hi[i] = r.avgHighPrice > 0 ? r.avgHighPrice : NaN;
    lv[i] = r.lowPriceVolume || 0; hv[i] = r.highPriceVolume || 0;
  }
  // prefix sums over [0,i)
  const P = k => new Float64Array(n + 1);
  const sLW = P(), sLV = P(), sLsum = P(), sLc = P(), sHW = P(), sHV = P(), sHsum = P(), sHc = P(), sHvol = P(), sLvol = P();
  for (let i = 0; i < n; i++) {
    const vl = !isNaN(lo[i]), vh = !isNaN(hi[i]);
    sLW[i + 1] = sLW[i] + (vl ? lo[i] * lv[i] : 0); sLV[i + 1] = sLV[i] + (vl ? lv[i] : 0);
    sLsum[i + 1] = sLsum[i] + (vl ? lo[i] : 0); sLc[i + 1] = sLc[i] + (vl ? 1 : 0);
    sHW[i + 1] = sHW[i] + (vh ? hi[i] * hv[i] : 0); sHV[i + 1] = sHV[i] + (vh ? hv[i] : 0);
    sHsum[i + 1] = sHsum[i] + (vh ? hi[i] : 0); sHc[i + 1] = sHc[i] + (vh ? 1 : 0);
    sHvol[i + 1] = sHvol[i] + hv[i]; sLvol[i + 1] = sLvol[i] + lv[i];
  }
  // a24[i] = first index with ts >= ts_i - 24h ; a3[i] first with ts >= ts_i+300-3h ; a2[i] first with ts > ts_i - 2h
  const a24 = new Int32Array(n), a3 = new Int32Array(n), a2 = new Int32Array(n);
  { let p24 = 0, p3 = 0, p2 = 0; for (let i = 0; i < n; i++) {
    while (ts[p24] < ts[i] - 86400) p24++; a24[i] = p24;
    while (ts[p3] < ts[i] + 300 - 3 * 3600) p3++; a3[i] = p3;
    while (ts[p2] <= ts[i] - 7200) p2++; a2[i] = p2; } }

  const win = i => {   // trailing-24h stats over [a24[i], i)
    const a = a24[i], cl = sLc[i] - sLc[a], rowsN = i - a;
    if (cl < MIN_LOWS_24H) return null;
    const lvSum = sLV[i] - sLV[a];
    const avgLow24 = lvSum > 0 ? (sLW[i] - sLW[a]) / lvSum : (sLsum[i] - sLsum[a]) / cl;
    const meanLow24 = (sLsum[i] - sLsum[a]) / cl;
    const hc = sHc[i] - sHc[a], hvSum = sHV[i] - sHV[a];
    const avgHigh24 = hc ? (hvSum > 0 ? (sHW[i] - sHW[a]) / hvSum : (sHsum[i] - sHsum[a]) / hc) : null;
    const volDay = Math.min(sHvol[i] - sHvol[a], sLvol[i] - sLvol[a]) * 288 / Math.max(1, rowsN);
    return { avgLow24, meanLow24, avgHigh24, volDay };
  };
  const optSellAt = i => {
    const los = [], his = []; for (let k = a2[i]; k <= i; k++) { if (!isNaN(lo[k])) los.push(lo[k]); if (!isNaN(hi[k])) his.push(hi[k]); }
    const b = robustBand(los, his);
    const qs = isNaN(hi[i]) ? null : hi[i];
    return b.bandHi != null ? Math.max(qs ?? -Infinity, b.bandHi) : qs;
  };
  const exitClears = (Pb, opt) => opt != null && (opt - tax(opt) - Pb) > 0 && opt > breakEven(Pb);
  const slice3 = (i, mapHigh = false) => {
    const out = []; for (let k = a3[i]; k <= i; k++) {
      if (mapHigh) { if (!isNaN(hi[k])) out.push({ timestamp: ts[k], avgLowPrice: 1e12 / hi[k] }); }
      else if (!isNaN(lo[k])) out.push({ timestamp: ts[k], avgLowPrice: lo[k] });
    } return out;
  };
  const med24High = i => { const xs = []; for (let k = a24[i]; k < i; k++) if (!isNaN(hi[k])) xs.push(hi[k]); return medianOf(xs); };
  const sizeFor = (j, volDay) => {
    const f = Math.max(1, Math.floor(0.10 * lv[j]));
    const cap = limit != null ? limit : Math.max(1, Math.floor(DIP_LOOP_DEPLOY_VOL_FRAC * volDay));
    return Math.min(cap, f);
  };
  const lastTs = ts[n - 1];

  // full outcome grid for an origin bucket i (bid P = lo[i]).
  function evalOrigin(i, w, ratio = null) {
    const Pb = lo[i]; const out = {};
    const askV = { med24: med24High(i), p103: Math.round(Pb * 1.03) };
    askV.dm = ratio != null ? Math.round(Pb * ratio) : askV.med24;
    for (const fm of Object.keys(FILLS)) {
      let j = -1; for (let k = i + 1; k < n && ts[k] <= ts[i] + FILL_WIN; k++) if (!isNaN(lo[k]) && FILLS[fm](lo[k], Pb)) { j = k; break; }
      if (j < 0) { out[fm] = { filled: false, censored: ts[i] + FILL_WIN > lastTs }; continue; }
      const size = sizeFor(j, w.volDay); const res = { filled: true, fillTs: ts[j], size };
      for (const ak of ASKS) for (const H of HORIZONS) {
        const A = askV[ak]; const end = ts[j] + H * 3600; let sold = null, lastLo = null, exitVol = null, exitTs = null;
        if (A != null) for (let k = j + 1; k < n && ts[k] <= end; k++) { if (!isNaN(hi[k]) && hi[k] > A) { sold = A; exitVol = hv[k]; exitTs = ts[k]; break; } if (!isNaN(lo[k])) lastLo = lo[k]; }
        let sell = sold, how = 'ask';
        if (sell == null) { if (end > lastTs) { res[ak + H] = { censored: true }; continue; } sell = lastLo; how = 'bail'; }
        if (sell == null) { res[ak + H] = { censored: true }; continue; }
        const net = sell - tax(sell) - Pb;
        res[ak + H] = { net, pct: net / Pb, gp: net * size, how, exitVol, exitTs, A };
      }
      out[fm] = res;
    }
    return out;
  }

  // pass 1 — classify each bucket.
  const flushIdx = [], spikeIdx = [], roughIdx = [], candByWH = new Map();
  const wCache = new Array(n);
  for (let i = 0; i < n; i++) {
    if (isNaN(lo[i])) continue;
    const w = win(i); if (!w) continue; wCache[i] = w;
    const depth = (w.avgLow24 - lo[i]) / w.avgLow24;
    let isFlush = false;
    if (depth >= DIP_LOOP_FLUSH_PCT && w.volDay >= DIP_LOOP_LIQUID_FLOOR) {
      const row = { quickBuy: lo[i], volDay: w.volDay, reliable: true, optSell: optSellAt(i), limit };
      const sig = flushSignal(row, slice3(i), w.avgLow24, { now: new Date((ts[i] + 300) * 1000) });
      if (sig && sig.flush) { isFlush = true; flushIdx.push(i); }
    }
    if (ladder && i >= 2 && lo[i] <= w.meanLow24 * 0.97 && !isNaN(lo[i - 1]) && !isNaN(lo[i - 2]) && lo[i] < lo[i - 1] && lo[i - 1] <= lo[i - 2]) roughIdx.push(i);
    if (w.volDay >= DIP_LOOP_LIQUID_FLOOR && !isNaN(hi[i]) && w.avgHigh24 && (hi[i] - w.avgHigh24) / w.avgHigh24 >= SPIKE_PCT) {
      const d = recentDirection(slice3(i, true), { now: new Date((ts[i] + 300) * 1000) });
      if (d && d.dir === 'falling' && exitClears(lo[i], optSellAt(i))) spikeIdx.push(i);
    }
    if (!isFlush && w.volDay >= DIP_LOOP_LIQUID_FLOOR) {
      const dt = new Date(ts[i] * 1000); const key = dt.getDay() * 24 + dt.getHours();
      (candByWH.get(key) || candByWH.set(key, []).get(key)).push(i);
    }
  }
  const flushTs = flushIdx.map(i => ts[i]);
  const nearFlush = t => { let a = 0, b = flushTs.length; while (a < b) { const m = (a + b) >> 1; if (flushTs[m] < t - COOLDOWN) a = m + 1; else b = m; } return a < flushTs.length && flushTs[a] <= t + COOLDOWN; };

  const cooled = (idxs, U) => { const out = []; let last = -Infinity; for (const i of idxs) { if (!inUniverse(U, ts[i])) continue; if (ts[i] - last < COOLDOWN) continue; last = ts[i]; out.push(i); } return out; };
  const microOf = (i) => { const w = wCache[i]; if (isNaN(hi[i]) || !w.avgHigh24) return 'no-high'; return (w.avgHigh24 - hi[i]) / w.avgHigh24 >= MID_DIP_PCT ? 'mid-dip' : 'spread-only'; };
  const rec = (i, kind, U, extra = {}, ratio = null) => ({ kind, U, ts: ts[i], day: dayKey(ts[i]), P: lo[i], micro: kind === 'trig' ? microOf(i) : null, o: evalOrigin(i, wCache[i], ratio), ...extra });

  const events = [];
  for (const U of universes) {
    for (const i of cooled(flushIdx, U)) {
      events.push(rec(i, 'trig', U)); const m24 = med24High(i); const ratio = m24 != null ? m24 / lo[i] : null;
      const dt = new Date(ts[i] * 1000); const pool = candByWH.get(dt.getDay() * 24 + dt.getHours()) || [];
      for (let c = 0; c < K_CTRL; c++) {
        let got = null; for (let t = 0; t < 60 && pool.length; t++) {
          const k = pool[Math.floor(rng() * pool.length)];
          if (!inUniverse(U, ts[k]) || nearFlush(ts[k])) continue;
          if (!exitClears(lo[k], optSellAt(k))) continue;
          got = k; break;
        }
        if (got != null) events.push(rec(got, 'ctrl', U, { trigTs: ts[i] }, ratio)); else events.push({ kind: 'ctrl-miss', U, ts: ts[i], day: dayKey(ts[i]) });
      }
    }
    for (const i of cooled(spikeIdx, U)) events.push(rec(i, 'plac', U));
  }
  // ladder rungs L1-L3 (POOL15 only; caller passes ladder=true for those items)
  const ladderEv = [];
  if (ladder) {
    const futMedHigh = (fromIdx, fromTs) => { const xs = []; for (let k = fromIdx + 1; k < n && ts[k] <= fromTs + 86400; k++) if (!isNaN(hi[k])) xs.push(hi[k]); return (ts[n - 1] >= fromTs + 86400 && xs.length) ? medianOf(xs) : null; };
    const roughEntry = (i) => { const j = i + 1; if (j >= n) return null; const e = isNaN(lo[j]) ? lo[i] : lo[j]; const m = futMedHigh(j, ts[j]); return m == null ? null : (m - tax(m) - e) / e; };
    const strictFuture = (i) => { const Pb = lo[i]; let j = -1; for (let k = i + 1; k < n && ts[k] <= ts[i] + FILL_WIN; k++) if (!isNaN(lo[k]) && lo[k] < Pb) { j = k; break; } if (j < 0) return { filled: false }; const m = futMedHigh(j, ts[j]); return m == null ? { filled: true, pct: null } : { filled: true, pct: (m - tax(m) - Pb) / Pb }; };
    for (const i of cooled(roughIdx, 'POOL15')) ladderEv.push({ rung: 'L1', ts: ts[i], day: dayKey(ts[i]), pct: roughEntry(i) });
    for (const i of cooled(flushIdx, 'POOL15')) { ladderEv.push({ rung: 'L2', ts: ts[i], day: dayKey(ts[i]), pct: roughEntry(i) }); const s = strictFuture(i); ladderEv.push({ rung: 'L3', ts: ts[i], day: dayKey(ts[i]), pct: s.filled ? s.pct : null, unfilled: !s.filled }); }
  }
  return { events, ladderEv, nFlushRaw: flushIdx.length, firstTs: ts[0], lastTs };
}

/* ---------------------------------------------------------------------------------------------- */
function summarise(evs, kind, { fm = 'strict', ak = 'med24', H = 24 } = {}) {
  const sel = evs.filter(e => e.kind === kind);
  const filled = [], cens = { n: 0 }; let unfilled = 0;
  for (const e of sel) {
    const o = e.o[fm];
    if (!o.filled) { if (o.censored) cens.n++; else unfilled++; continue; }
    const r = o[ak + H]; if (!r || r.censored) { cens.n++; continue; }
    filled.push({ ...r, day: e.day, ts: e.ts, micro: e.micro });
  }
  const pcts = filled.map(f => f.pct);
  return { n: sel.length, judged: filled.length + unfilled, filled, unfilled, censored: cens.n,
    fillRate: (filled.length + unfilled) ? filled.length / (filled.length + unfilled) : null,
    mean: mean(pcts), median: medianOf(pcts), win: pcts.length ? pcts.filter(x => x > 0).length / pcts.length : null,
    p05: quant(pcts, 0.05), p95: quant(pcts, 0.95), gpTrade: mean(filled.map(f => f.gp)), gpSum: filled.reduce((a, f) => a + f.gp, 0),
    askRate: filled.length ? filled.filter(f => f.how === 'ask').length / filled.length : null,
    days: new Set(filled.map(f => f.day)).size };
}
function bootDiff(trig, ctrl, seed) {
  const byDay = new Map(); const add = (d, k, v) => { let x = byDay.get(d); if (!x) byDay.set(d, x = { ts: 0, tn: 0, cs: 0, cn: 0 }); x[k + 's'] += v; x[k + 'n']++; };
  for (const f of trig) add(f.day, 't', f.pct); for (const f of ctrl) add(f.day, 'c', f.pct);
  const days = [...byDay.values()]; const rng = mulberry32(seed); const stats = [];
  for (let b = 0; b < BOOT_N; b++) { let ts = 0, tn = 0, cs = 0, cn = 0; for (let k = 0; k < days.length; k++) { const d = days[Math.floor(rng() * days.length)]; ts += d.ts; tn += d.tn; cs += d.cs; cn += d.cn; } if (tn && cn) stats.push(ts / tn - cs / cn); }
  return { lo: quant(stats, 0.025), hi: quant(stats, 0.975), nDays: days.length };
}

/* ---------------------------------------------------------------------------------------------- */
function buildUniverses(a, pool15) {
  const t0 = Date.now();
  const agg = a.db.prepare(`SELECT itemId, CAST((ts + ?) / 86400 AS INTEGER) AS d, COUNT(*) AS n,
      SUM(highPriceVolume) AS hv, SUM(lowPriceVolume) AS lv,
      SUM(CASE WHEN avgLowPrice > 0 THEN avgLowPrice * lowPriceVolume ELSE 0 END) AS lw,
      SUM(CASE WHEN avgLowPrice > 0 THEN lowPriceVolume ELSE 0 END) AS lvv,
      SUM(CASE WHEN avgHighPrice > 0 THEN avgHighPrice * highPriceVolume ELSE 0 END) AS hw,
      SUM(CASE WHEN avgHighPrice > 0 THEN highPriceVolume ELSE 0 END) AS hvv
    FROM observations WHERE grain = '1h' GROUP BY itemId, d`).all(DAY_OFF);
  const per = new Map();
  for (const r of agg) { let m = per.get(r.itemId); if (!m) per.set(r.itemId, m = new Map()); m.set(r.d, r); }
  const allDays = new Set(agg.map(r => r.d)); const dMin = Math.min(...allDays), dMax = Math.max(...allDays);
  const roll = (m, D) => { let n = 0, hv = 0, lv = 0, lw = 0, lvv = 0, hw = 0, hvv = 0, nd = 0; for (let d = D - 7; d < D; d++) { const r = m.get(d); if (!r) continue; nd++; n += r.n; hv += r.hv || 0; lv += r.lv || 0; lw += r.lw || 0; lvv += r.lvv || 0; hw += r.hw || 0; hvv += r.hvv || 0; } if (nd < 4 || !n) return null; return { hpv: hv * 24 / n, lpv: lv * 24 / n, avgLow: lvv ? lw / lvv : null, avgHigh: hvv ? hw / hvv : null }; };
  const LIQ = new Map(); // D -> Set ids ; also DL4, CAP
  const DL4 = new Map(), CAP = new Map();
  const liqIds = new Set();
  for (let D = dMin + 7; D <= dMax + 1; D++) { LIQ.set(D, new Set()); DL4.set(D, []); }
  for (const [id, m] of per) for (let D = dMin + 7; D <= dMax + 1; D++) { const v = roll(m, D); if (v && Math.min(v.hpv, v.lpv) >= DIP_LOOP_LIQUID_FLOOR) { LIQ.get(D).add(id); liqIds.add(id); } }
  for (const id of liqIds) {
    const s = archiveSeries(a, id, '1h', { from: dayStart(dMin), to: dayStart(dMax + 1) });
    const dayAmp = new Map();
    for (let k = 1; k < s.length; k++) { if (s[k].timestamp - s[k - 1].timestamp !== 3600) continue; const l = Math.min(s[k].avgLowPrice || Infinity, s[k - 1].avgLowPrice || Infinity); const h = Math.max(s[k].avgHighPrice || 0, s[k - 1].avgHighPrice || 0); if (!(l < Infinity) || !h) continue; const d = dayKey(s[k].timestamp); (dayAmp.get(d) || dayAmp.set(d, []).get(d)).push((h - l) / l); }
    const dMed = new Map([...dayAmp].map(([d, xs]) => [d, medianOf(xs)]));
    const m = per.get(id);
    for (let D = dMin + 7; D <= dMax + 1; D++) {
      const v = roll(m, D); if (!v || v.avgLow == null || v.avgHigh == null) continue;
      const amps = []; for (let d = D - 7; d < D; d++) if (dMed.has(d)) amps.push(dMed.get(d)); if (!amps.length) continue;
      const amp = medianOf(amps);
      const v24 = { highPriceVolume: v.hpv, lowPriceVolume: v.lpv, avgLowPrice: v.avgLow, avgHighPrice: v.avgHigh };
      const band = { bandLo: v.avgLow, bandHi: v.avgLow * (1 + amp), sawLow: v.lpv > 0, sawHigh: v.hpv > 0 };
      const nom = nominateDip(v24, band);
      if (nom && nom.track === 'liquid') DL4.get(D).push({ id, score: nom.score });
    }
  }
  const DL4S = new Map(); for (const [D, xs] of DL4) { DL4S.set(D, new Set(xs.map(x => x.id))); CAP.set(D, new Set([...xs].sort((p, q) => q.score - p.score).slice(0, DL4_POOL_CAP_LIQUID).map(x => x.id))); }
  console.error(`universes built in ${((Date.now() - t0) / 1000).toFixed(0)}s: liquid ids ${liqIds.size}`);
  const memberDays = (map, id) => { const s = new Set(); for (const [D, set] of map) if (set.has(id)) s.add(D); return s; };
  return { LIQ, DL4: DL4S, CAP, liqIds, memberDays, pool15: new Set(pool15) };
}

/* ---------------------------------------------------------------------------------------------- */
function selftest() {
  // 3 days flat (low 1000, high 1030), then a planted flush: lows step 1000→985→960 (fresh low, 4% under),
  // next bucket 955 (strict through-fill at 960), then highs 1040 > med24 ask 1030 → sell at 1030.
  const rows = []; const t0 = 1_790_000_000 - (1_790_000_000 % 300);
  const push = (t, l, h, v = 5000) => rows.push({ timestamp: t, avgLowPrice: l, avgHighPrice: h, lowPriceVolume: v, highPriceVolume: v });
  let t = t0; for (let k = 0; k < 288 * 3; k++, t += 300) push(t, 1000 + (k % 2), 1030, 30000);
  push(t, 985, 1028, 30000); t += 300;
  const trigTs = t; push(t, 960, 1025, 30000); t += 300;      // trigger: depth 4%, fresh low
  push(t, 955, 1020, 30000); t += 300;                         // through-fill
  for (let k = 0; k < 6; k++, t += 300) push(t, 970, 1000, 30000);
  push(t, 1000, 1040, 30000); t += 300;                        // sells at ask
  for (let k = 0; k < 600; k++, t += 300) push(t, 1000, 1030, 30000);
  const r = analyseItem(rows, { limit: 1000, rng: mulberry32(1) });
  const trig = r.events.filter(e => e.kind === 'trig');
  const ok = []; const chk = (c, m) => { ok.push([c, m]); if (!c) console.error('SELFTEST FAIL:', m); };
  chk(trig.length === 1, `exactly one trigger (got ${trig.length})`);
  chk(trig[0]?.ts === trigTs, 'trigger at the planted bucket');
  const s = trig[0]?.o.strict; chk(s?.filled && s.fillTs === trigTs + 300, 'strict fill on the next bucket');
  const x = s?.med24_24 ?? s?.['med2424'];
  const res = s?.['med24' + 24];
  chk(res && res.how === 'ask' && res.net === 1030 - tax(1030) - 960, `sold at the 1030 ask, net ${1030 - tax(1030) - 960} (got ${JSON.stringify(res)})`);
  chk(s?.size === Math.min(1000, Math.floor(0.1 * 30000)), 'size = min(limit, 10% lpv)');
  chk(trig[0]?.micro === 'spread-only', `micro split: highs fell <2% → spread-only (got ${trig[0]?.micro})`);
  // unfilled variant: after the trigger nothing prints below 960
  const rows2 = rows.map(r0 => ({ ...r0 })); rows2.find(q => q.timestamp === trigTs + 300).avgLowPrice = 965;
  const r2 = analyseItem(rows2, { limit: 1000, rng: mulberry32(1) }).events.filter(e => e.kind === 'trig');
  chk(r2.length === 1 && r2[0].o.strict.filled === false, 'strict: no print below P within 2h → unfilled');
  chk(r2[0]?.o.loose.filled === false, 'loose: 965 > 960 is not a touch either');
  // bail variant: highs never exceed the ask after the fill
  const rows3 = rows.map(r0 => ({ ...r0, avgHighPrice: r0.timestamp > trigTs ? 1010 : r0.avgHighPrice }));
  const r3 = analyseItem(rows3, { limit: 1000, rng: mulberry32(1) }).events.filter(e => e.kind === 'trig');
  const b = r3[0]?.o.strict['med24' + 24];
  chk(b && b.how === 'bail' && b.net === 1000 - tax(1000) - 960, `bail at the horizon's last avgLow 1000 (got ${JSON.stringify(b)})`);
  const pass = ok.every(([c]) => c);
  console.log(`selftest: ${ok.filter(([c]) => c).length}/${ok.length} ${pass ? 'PASS' : 'FAIL'}`);
  for (const [c, m] of ok) console.log(`  ${c ? 'ok ' : 'XX '} ${m}`);
  process.exit(pass ? 0 : 1);
}

/* ---------------------------------------------------------------------------------------------- */
const pct = x => x == null ? '   -   ' : ((x >= 0 ? '+' : '') + (x * 100).toFixed(2) + '%').padStart(7);
const gpf = x => x == null ? '-' : (Math.abs(x) >= 1e6 ? (x / 1e6).toFixed(2) + 'm' : Math.abs(x) >= 1e3 ? (x / 1e3).toFixed(0) + 'k' : x.toFixed(0));

async function main() {
  if (args.includes('--selftest')) return selftest();
  const a = open(undefined, { readonly: true });
  const mapping = JSON.parse(fs.readFileSync(path.join(ROOT, 'pipeline/.cache/mapping.cache.json'), 'utf8'));
  // dip-watchlist.json was deleted 2026-11-30; POOL15 now reads its last committed copy (cc77bbb), not the working copy the first run used.
  const pool15 = JSON.parse(execSync('git show cc77bbb:dip-watchlist.json', { cwd: ROOT, encoding: 'utf8' })).filter(x => x.track === 'liquid').map(x => Number(x.id));
  const U = buildUniverses(a, pool15);
  const span = a.db.prepare(`SELECT MIN(ts) mi, MAX(ts) ma FROM buckets WHERE grain='5m'`).get();
  const MID_TS = (span.mi + span.ma) / 2;
  const cov5m = new Set(a.db.prepare(`SELECT ts FROM buckets WHERE grain='5m'`).all().map(r => dayKey(r.ts)));
  const ids = [...new Set([...U.liqIds, ...pool15])];
  const lim = argVal('--limit-items'); const todo = lim ? ids.slice(0, Number(lim)) : ids;
  const UNIS = ['PIT-DL4', 'PIT-CAP15', 'PIT-LIQUID', 'POOL15'];
  const rng = mulberry32(SEED);
  const all = [], ladder = []; let nRaw = 0; const t0 = Date.now();
  for (let q = 0; q < todo.length; q++) {
    const id = todo[q];
    const mem = { 'PIT-DL4': U.memberDays(U.DL4, id), 'PIT-CAP15': U.memberDays(U.CAP, id), 'PIT-LIQUID': U.memberDays(U.LIQ, id) };
    const inPool = U.pool15.has(id);
    const unis = UNIS.filter(u => u === 'POOL15' ? inPool : mem[u].size > 0);
    if (!unis.length) continue;
    const rows = archiveSeries(a, id, '5m', { from: span.mi, to: span.ma });
    if (rows.length < 400) continue;
    const inUniverse = (u, t) => u === 'POOL15' ? inPool : mem[u].has(dayKey(t));
    const r = analyseItem(rows, { limit: mapping[id]?.limit ?? null, inUniverse, universes: unis, rng, ladder: inPool });
    nRaw += r.nFlushRaw;
    for (const e of r.events) { e.id = id; all.push(e); }
    for (const e of r.ladderEv) ladder.push(e);
    if (q % 50 === 0) console.error(`  ${q}/${todo.length} items, ${all.length} events, ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  }
  const eraOf = e => e.ts < ERA_TS ? 'PRE' : 'POST';
  const halfOf = e => e.ts < MID_TS ? 'HALF1' : 'HALF2';
  const covDays = (pred) => [...cov5m].filter(d => pred(dayStart(d) + 43200)).length;
  const SLICES = { ALL: () => true, PRE: e => eraOf(e) === 'PRE', POST: e => eraOf(e) === 'POST', HALF1: e => halfOf(e) === 'HALF1', HALF2: e => halfOf(e) === 'HALF2' };
  const sliceTs = { ALL: () => true, PRE: t => t < ERA_TS, POST: t => t >= ERA_TS, HALF1: t => t < MID_TS, HALF2: t => t >= MID_TS };
  const out = { meta: { seed: SEED, eraTs: ERA_TS, midTs: MID_TS, span, items: todo.length, rawFlushBuckets: nRaw }, cells: [], ladder: {} };

  const cell = (uni, sl, cfg, bootSeed) => {
    const evs = all.filter(e => e.U === uni && SLICES[sl](e));
    const T = summarise(evs, 'trig', cfg), C = summarise(evs, 'ctrl', cfg), Pl = summarise(evs, 'plac', cfg);
    const nd = covDays(sliceTs[sl]);
    const bt = bootSeed != null && T.filled.length && C.filled.length ? bootDiff(T.filled, C.filled, bootSeed) : null;
    const res = { uni, sl, cfg, T, C, Pl, diff: (T.mean != null && C.mean != null) ? T.mean - C.mean : null, boot: bt, covDays: nd, gpDay: T.gpSum / Math.max(1, nd), ctrlMiss: evs.filter(e => e.kind === 'ctrl-miss').length };
    out.cells.push({ ...res, T: strip(T), C: strip(C), Pl: strip(Pl) });
    return res;
  };
  const strip = s => { const { filled, ...r } = s; return r; };
  const line = (r) => `${r.uni.padEnd(10)} ${r.sl.padEnd(5)} ${(r.cfg.fm + '/' + r.cfg.ak + '/' + r.cfg.H + 'h').padEnd(17)} trig n=${String(r.T.n).padStart(5)} fill=${pct(r.T.fillRate)} filled=${String(r.T.filled.length).padStart(5)} mean=${pct(r.T.mean)} med=${pct(r.T.median)} win=${pct(r.T.win)} | ctrl filled=${String(r.C.filled.length).padStart(5)} mean=${pct(r.C.mean)} | diff=${pct(r.diff)} CI[${pct(r.boot?.lo)},${pct(r.boot?.hi)}] effDays=${r.T.days} | plac filled=${String(r.Pl.filled.length).padStart(4)} mean=${pct(r.Pl.mean)} | gp/trade=${gpf(r.T.gpTrade)} gp/day=${gpf(r.gpDay)}`;

  let bs = SEED;
  const primaryCfg = { fm: 'strict', ak: 'med24', H: 24 };
  console.log(`\n== DL2 flush replay — ${todo.length} items, ${nRaw} raw flush buckets; era split ${new Date(ERA_TS * 1000).toISOString()}, half split ${new Date(MID_TS * 1000).toISOString()}`);
  console.log('\n-- headline grid (bootstrap CI on trigger-minus-control mean net%) --');
  const prim = {};
  for (const uni of UNIS) for (const sl of Object.keys(SLICES)) for (const cfg of [primaryCfg, { fm: 'loose', ak: 'med24', H: 24 }]) {
    const r = cell(uni, sl, cfg, bs++); console.log(line(r));
    if (uni === 'PIT-DL4' && cfg === primaryCfg) prim[sl] = r;
  }
  console.log('\n-- sensitivities (PIT-DL4) --');
  for (const sl of ['ALL', 'POST']) for (const cfg of [{ fm: 'strict', ak: 'dm', H: 24 }, { fm: 'strict', ak: 'dm', H: 48 }, { fm: 'deep', ak: 'med24', H: 24 }, { fm: 'strict', ak: 'p103', H: 24 }, { fm: 'strict', ak: 'med24', H: 48 }, { fm: 'strict', ak: 'p103', H: 48 }]) console.log(line(cell('PIT-DL4', sl, cfg, bs++)));
  for (const uni of ['POOL15', 'PIT-LIQUID']) for (const sl of ['ALL', 'POST']) console.log(line(cell(uni, sl, { fm: 'strict', ak: 'dm', H: 24 }, bs++)));
  console.log('\n-- microstructure split (trigger trades, strict/med24/24h) --');
  for (const uni of ['PIT-DL4', 'POOL15']) for (const sl of ['ALL', 'POST']) {
    const T = summarise(all.filter(e => e.U === uni && SLICES[sl](e)), 'trig', primaryCfg);
    for (const m of ['mid-dip', 'spread-only', 'no-high']) { const xs = T.filled.filter(f => f.micro === m).map(f => f.pct); console.log(`${uni.padEnd(10)} ${sl.padEnd(5)} ${m.padEnd(12)} n=${String(xs.length).padStart(5)} mean=${pct(mean(xs))} med=${pct(medianOf(xs))} win=${pct(xs.length ? xs.filter(x => x > 0).length / xs.length : null)}`); out.ladder[`micro:${uni}:${sl}:${m}`] = { n: xs.length, mean: mean(xs), median: medianOf(xs) }; }
  }
  console.log('\n-- inflation ladder (net% per trade; L0 = replay2.mjs output, quoted: median +1.28%, n=1651) --');
  for (const rung of ['L1', 'L2', 'L3']) { const xs = ladder.filter(e => e.rung === rung && e.pct != null).map(e => e.pct); const unf = ladder.filter(e => e.rung === rung && e.unfilled).length; console.log(`${rung} POOL15 n=${xs.length}${unf ? ' unfilled=' + unf : ''} mean=${pct(mean(xs))} med=${pct(medianOf(xs))} win=${pct(xs.length ? xs.filter(x => x > 0).length / xs.length : null)}`); out.ladder[rung] = { n: xs.length, unfilled: unf, mean: mean(xs), median: medianOf(xs) }; }
  const L4 = summarise(all.filter(e => e.U === 'POOL15'), 'trig', primaryCfg), L5 = prim.ALL.T;
  console.log(`L4 POOL15 filled=${L4.filled.length} mean=${pct(L4.mean)} med=${pct(L4.median)} win=${pct(L4.win)}`);
  console.log(`L5 PIT-DL4 filled=${L5.filled.length} mean=${pct(L5.mean)} med=${pct(L5.median)} win=${pct(L5.win)}`);
  console.log(`L6 PIT-DL4 minus control: diff=${pct(prim.ALL.diff)} CI[${pct(prim.ALL.boot?.lo)},${pct(prim.ALL.boot?.hi)}]`);

  // ---- the pre-registered decision ----
  const post = prim.POST, h1 = prim.HALF1, h2 = prim.HALF2;
  let verdict, why = [];
  if (post.T.filled.length < MIN_POST_FILLED) { verdict = 'UNDERPOWERED'; why.push(`POST filled ${post.T.filled.length} < ${MIN_POST_FILLED}`); }
  else {
    const c1 = post.diff > 0 && post.boot && post.boot.lo > 0; why.push(`POST diff ${pct(post.diff)} CI[${pct(post.boot?.lo)},${pct(post.boot?.hi)}] ${c1 ? 'ok' : 'FAILS'}`);
    const c2 = h1.diff > 0 && h2.diff > 0; why.push(`halves ${pct(h1.diff)} / ${pct(h2.diff)} ${c2 ? 'ok' : 'FAILS'}`);
    const c3 = post.gpDay >= GPD_FLOOR; why.push(`POST gp/day ${gpf(post.gpDay)} ${c3 ? 'ok' : 'FAILS'} (floor ${gpf(GPD_FLOOR)})`);
    verdict = c1 && c2 && c3 ? 'PASS' : 'FAIL';
  }
  console.log(`\nVERDICT: ${verdict} — ${why.join('; ')}`);
  out.verdict = { verdict, why };
  // --dump (added AFTER the pre-registration, descriptive diagnostics only): per-trade rows, primary cfg.
  const dp = argVal('--dump'); if (dp) fs.writeFileSync(dp, JSON.stringify(all.filter(e => e.kind !== 'ctrl-miss' && (e.U === 'PIT-DL4' || e.U === 'POOL15' || e.U === 'PIT-LIQUID')).map(e => ({ id: e.id, U: e.U, kind: e.kind, ts: e.ts, day: e.day, P: e.P, micro: e.micro, s: e.o.strict.filled ? { size: e.o.strict.size, fillTs: e.o.strict.fillTs, r: e.o.strict.med2424, p103: e.o.strict.p10324, dm: e.o.strict.dm24 } : null, l: e.o.loose.filled ? { size: e.o.loose.size, r: e.o.loose.med2424 } : null }))));
  const jp = argVal('--json'); if (jp) fs.writeFileSync(jp, JSON.stringify(out, null, 1));
  a.close();
}
await main();
