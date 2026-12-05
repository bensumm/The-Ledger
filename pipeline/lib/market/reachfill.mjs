/* reachfill.mjs — EPL2f: the chance a resting offer's level is reached, from the item's own recent excursions.
 * PURE. Per hour: the share of the item's trailing REACH_WINDOW_H excursions beyond the level's distance from that
 * hour's average, shrunk toward the EPL2d cell (fillmodel.mjs) with weight SHRINK_K; under MIN_LOCAL prior hours, the
 * cell alone. Hours combine as a max (reach persists from hour to hour). Confirmed on never-traded items
 * (plans/PLAN-ENTRY-PLACEMENT.md, EPL2f). On Ben's offers resting 1h or more, reach used as the fill probability scored
 * best of the forms tried, so no conversion step is applied (post-hoc). Sub-hour rests: it over-predicts fills (about
 * 40% vs 27%); a sub-hour caller needs a conversion step this module lacks. 5m minima are averages. A prior
 * excursion equal to d counts as not reached (as in the confirmed spec), though a touch fills. */
import { fillProb, completeHours } from './fillmodel.mjs';

export const REACH_WINDOW_H = 72, MIN_LOCAL = 12, SHRINK_K = 12;
const H = 3600, EPS = 1e-9;   // strictly beyond d, robust to d recomputed from a level
const SIDE = { buy: { px: 'avgLowPrice', vol: 'lowPriceVolume' }, sell: { px: 'avgHighPrice', vol: 'highPriceVolume' } };
export { completeHours };

/* One side's per-hour excursions → Map hourTs → { bucket, avg, ext, x }. complete = Set of hour starts whose
 * twelve 5m market buckets exist (null = trust every hour). */
export function hourExcursions(h1, m5, side, complete = null) {
  const { px, vol } = SIDE[side], by5 = new Map(), out = new Map();
  for (const r of m5) { const h = Math.floor(r.ts / H) * H; (by5.get(h) || by5.set(h, []).get(h)).push(r); }
  for (const b of h1) {
    if (complete && !complete.has(b.ts)) continue;
    const avg = b[px];
    if (avg == null || !(avg > 0) || (b[vol] ?? 0) < 1) continue;
    const xs = (by5.get(b.ts) || []).filter(r => r[px] != null && (r[vol] ?? 0) >= 1).map(r => r[px]);
    if (!xs.length) continue;
    const ext = side === 'buy' ? Math.min(...xs) : Math.max(...xs);
    out.set(b.ts, { bucket: b, avg, ext, x: Math.max(0, side === 'buy' ? (avg - ext) / avg : (ext - avg) / avg) });
  }
  return out;
}

/* Excursions of the hours that ended by t, within the trailing window. */
export function priorAt(hx, t, windowH = REACH_WINDOW_H) {
  const out = [];
  for (const [h, o] of hx) if (h >= t - windowH * H && h + H <= t) out.push(o.x);
  return out;
}

export function shrunkReach(pool, prior, d) {
  if (prior.length < MIN_LOCAL) return pool;
  let c = 0;
  for (const x of prior) if (x > d + EPS) c++;
  return (SHRINK_K * pool + c) / (SHRINK_K + prior.length);
}

/* P(level reached in hour `bucket`) given the prior excursions. Crossed or untraded hours follow fillProb (1 / 0). */
export function hourReach(model, { side, level, bucket, prior }) {
  const pc = fillProb(model, { side, level, bucket }), avg = bucket[SIDE[side].px];
  if (pc >= 1 || avg == null || (bucket[SIDE[side].vol] ?? 0) < 1) return pc;
  const d = side === 'buy' ? (avg - level) / avg : (level - avg) / avg;
  return shrunkReach(pc, prior, d);
}

/* A buy-then-sell round trip from per-bucket chances. ts = ascending bucket starts in (t, t + (fillH + exitH)h];
 * pE / pX = per-bucket chance the bid / ask level is reached in that bucket (aligned with ts); agg 'max' (the running
 * max) or 'indep' (1 − Π(1 − p)). The bid rests on buckets ≤ t + fillH; after a first fill in bucket k the ask rests on
 * (ts_k, ts_k + exitH]; unreached → bailNetAt(ts_k) (null → censored). Unfilled nets 0. hours = expected capital-hours
 * from t: to the exit bucket's end, the bail window's end, or the fillH rest when unfilled. */
export function expectedPair({ t, ts, pE, pX, agg = 'max', fillH, exitH, askNet, bailNetAt }) {
  const step = (F, p) => (agg === 'max' ? Math.max(F, p) : 1 - (1 - F) * (1 - Math.min(1, Math.max(0, p))));
  let F = 0, eNet = 0, pRT = 0, hours = 0;
  for (let k = 0; k < ts.length && ts[k] <= t + fillH * H; k++) {
    const Fk = step(F, pE[k]), Pk = Fk - F;
    F = Fk;
    if (!(Pk > 0)) continue;
    let G = 0, hx = 0;
    for (let j = k + 1; j < ts.length && ts[j] <= ts[k] + exitH * H; j++) { const Gj = step(G, pX[j]); hx += (Gj - G) * (ts[j] + H - t); G = Gj; }
    let net = G * askNet;
    if (G < 1) { const b = bailNetAt(ts[k]); if (b == null) return null; net += (1 - G) * b; hx += (1 - G) * (ts[k] + exitH * H - t); }
    eNet += Pk * net; pRT += Pk * G; hours += Pk * hx / H;
  }
  hours += (1 - F) * fillH;
  return { eNetFrac: eNet, pFill: F, pRT, hours };
}
