/* expectedfill.mjs — EF1: the placement harness's round trip with fills counted as probabilities (EPL2d's fill model)
 * instead of yes/no. Pure except loadFillModel. Mirrors scoreRoundTrip's contract (legs, asOf, clampBE, cover,
 * censoring); with a strict model ({ cuts: {}, cells: {} }: cross → 1, else 0) it returns scoreRoundTrip's net exactly,
 * which expectedfill.test.mjs asserts. Never edits placement.mjs (a dependency of frozen tests); its two private
 * guards are copied. Hours are treated as independent. */
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { firstIndexAfter, HOUR } from '../../../js/forward-reach.mjs';
import { lastSeen, bailPrice, roundTripNet, breakEvenExit } from './placement.mjs';
import { fillProb } from './fillmodel.mjs';
import { breakEven } from '../../../js/quotecore.js';

/* → { model, sha256, frozen } or null when the file is missing. */
export function loadFillModel(file) {
  if (!fs.existsSync(file)) return null;
  const buf = fs.readFileSync(file), model = JSON.parse(buf.toString('utf8'));
  return { model, sha256: createHash('sha256').update(buf).digest('hex'), frozen: model.frozen ?? null };
}

const other = side => (side === 'buy' ? 'sell' : 'buy');
const underwater = (side, entryPx, exitPx) => (side === 'buy' ? exitPx < breakEven(entryPx) : exitPx > breakEvenExit('sell', entryPx));
function assertLevel(leg, t, k) {
  if (!Number.isFinite(leg.price) || !(leg.price > 0)) throw new Error(`expectedfill: legs[${k}].price must be a positive number`);
  if (!Number.isFinite(leg.asOf)) throw new Error(`expectedfill: legs[${k}].asOf (newest bucket ts the level read) is required`);
  if (leg.asOf >= Math.floor(t / HOUR) * HOUR) throw new Error(`expectedfill: legs[${k}] level read a bucket (ts ${leg.asOf}) not readable at t=${t}`);
}

/* An order resting from `from` for windowH hours: [{ i, ts, p }] = the chance it first fills in each seen bucket, and
 * pNone; `reachesUnseen` when mass is left and the window runs past lastSeen(nowSec). */
export function fillCurve(model, series, from, level, { side, windowH, nowSec }) {
  const end = from + windowH * HOUR, seen = lastSeen(nowSec), curve = [];
  let none = 1;
  for (let i = firstIndexAfter(series, from); i < series.length && series[i].ts <= Math.min(end, seen) && none > 0; i++) {
    const p = fillProb(model, { side, level, bucket: series[i] });
    if (p > 0) { curve.push({ i, ts: series[i].ts, p: none * p }); none *= 1 - p; }
  }
  return { curve, pNone: none, reachesUnseen: none > 0 && end > seen };
}

const CENSORED = Object.freeze({ status: 'censored', eNet: null, eNetFrac: null, pFill: null, pExitGivenFill: null });

/* E[net] of one round trip: Σ_k P_k · [Σ_m Q_{m|k} · net(exit) + Q_{none|k} · net(bail from k)]; unfilled → 0.
 * status: scored | censored | excluded. */
export function expectedRoundTrip(model, series, t, { legs, bail = { mode: 'median24' }, clampBE = false, cover = false, nowSec }) {
  const [a, b] = legs, side = a.side ?? 'buy';
  assertLevel(a, t, 0);
  assertLevel(b, t, 1);
  if (!(nowSec > 0)) throw new Error('expectedfill: nowSec is required');
  let exitLevel = b.price;
  if (underwater(side, a.price, exitLevel)) {
    if (clampBE === 'exclude') return { ...CENSORED, status: 'excluded' };
    if (clampBE === 'raise') exitLevel = breakEvenExit(side, a.price);
  }
  if (cover && t + (a.windowH + b.windowH) * HOUR > lastSeen(nowSec)) return CENSORED;
  const entry = fillCurve(model, series, t, a.price, { side, windowH: a.windowH, nowSec });
  if (entry.reachesUnseen) return CENSORED;
  const exitNet = roundTripNet(side, a.price, exitLevel).netFrac;
  let eFrac = 0, pExit = 0;
  for (const { ts, p } of entry.curve) {
    const ex = fillCurve(model, series, ts, exitLevel, { side: other(side), windowH: b.windowH, nowSec });
    if (ex.reachesUnseen) return CENSORED;
    const reached = 1 - ex.pNone;
    let k = reached * exitNet;
    if (ex.pNone > 0) {
      const px = bailPrice(series, ts, b.windowH, bail.mode, { exitSide: other(side) });
      if (px == null) return CENSORED;
      k += ex.pNone * roundTripNet(side, a.price, px).netFrac;
    }
    eFrac += p * k;
    pExit += p * reached;
  }
  const pFill = 1 - entry.pNone;
  return { status: 'scored', eNet: eFrac * a.price, eNetFrac: eFrac, pFill, pExitGivenFill: pFill > 0 ? pExit / pFill : null };
}
