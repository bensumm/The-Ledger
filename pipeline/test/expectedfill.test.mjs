#!/usr/bin/env node
/* expectedfill.test.mjs — EF1 acceptance. (1) EQUIVALENCE: with the real fillProb on an empty model (cross → 1, else 0),
 * expectedRoundTrip equals scoreRoundTrip (status class and net) over seeded random series and the frozen real item-day,
 * across buy-first and sell-first legs, windows, both cover modes, every clampBE mode and nowSec edges (strict, minVol 1
 * only: the touch rule and other minVol are out of scope). (2) Hand-computed probabilistic cases. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { scoreRoundTrip } from '../lib/market/placement.mjs';
import { expectedRoundTrip, fillCurve, loadFillModel } from '../lib/market/expectedfill.mjs';
import { buildModel } from '../lib/market/fillmodel.mjs';
import { tax } from '../../js/money-math.js';

const H = 3600, STRICT = { cuts: {}, cells: {} };
let pass = 0;
const ok = (name, fn) => { fn(); pass++; console.log('  ✓ ' + name); };

let s = 20261130;
const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
const T0 = Date.UTC(2026, 9, 1, 21) / 1000;
function randomSeries(hours) {
  const out = [];
  let mid = 1000;
  for (let i = 0; i < hours; i++) {
    if (rnd() < 0.08) continue;   // gaps
    mid *= 1 + (rnd() - 0.5) * 0.04;
    const spread = 0.01 + rnd() * 0.03, lv = rnd() < 0.1 ? 0 : Math.floor(rnd() * 50), hv = rnd() < 0.1 ? 0 : Math.floor(rnd() * 50);
    out.push({ ts: T0 + (i - 2) * H, avgLowPrice: rnd() < 0.05 ? null : Math.round(mid * (1 - spread / 2)), avgHighPrice: rnd() < 0.05 ? null : Math.round(mid * (1 + spread / 2)), lowPriceVolume: lv, highPriceVolume: hv });
  }
  return out;
}
const same = (x, e, ctx) => {
  const cls = x.status === 'censored' ? 'censored' : x.status === 'excluded' ? 'excluded' : 'scored';
  assert.equal(e.status, cls, `status ${ctx}`);
  if (cls === 'scored') assert.ok(Math.abs(e.eNetFrac - x.netFrac) < 1e-12, `net ${ctx}: ${e.eNetFrac} vs ${x.netFrac}`);
};
function compare(series, t, nowSec, ctx) {
  for (const side of ['buy', 'sell']) for (const [d0, d1] of [[0.97, 1.03], [0.99, 1.01], [1.0, 1.05], [0.95, 0.99]]) for (const [w0, w1] of [[24, 24], [6, 72], [24, 168]]) {
    const ref = series.find(b => b.ts < t && b.avgLowPrice != null) ?? { avgLowPrice: 1000 };
    const px0 = Math.round(ref.avgLowPrice * (side === 'buy' ? d0 : 2 - d0)), px1 = Math.round(ref.avgLowPrice * (side === 'buy' ? d1 : 2 - d1));
    if (!(px0 > 0 && px1 > 0)) continue;
    const legs = [{ side, price: px0, windowH: w0, asOf: t - H }, { price: px1, windowH: w1, asOf: t - H }];
    for (const cover of [false, true]) for (const clampBE of [false, 'exclude', 'raise']) for (const bail of [{ mode: 'median24' }, { mode: 'endLow' }]) {
      const o = { legs, cover, clampBE, bail, nowSec };
      same(scoreRoundTrip(series, t, o), expectedRoundTrip(STRICT, series, t, o), `${ctx} ${side} ${d0}/${d1} ${w0}/${w1} cover=${cover} clamp=${clampBE} ${bail.mode}`);
    }
  }
}

ok('EQUIVALENCE: strict model = scoreRoundTrip on 120 seeded random series at several origins and nowSec edges', () => {
  for (let n = 0; n < 120; n++) {
    const ser = randomSeries(260);
    for (const off of [0, 5, 30]) {
      const t = T0 + off * H;
      for (const nowH of [40, 100, 200, 300]) compare(ser, t, T0 + nowH * H, `series ${n} t+${off} now+${nowH}`);
    }
  }
});

ok('EQUIVALENCE: the frozen real item-day, every origin hour', () => {
  const j = JSON.parse(fs.readFileSync(fileURLToPath(new URL('./fixtures/placement-item-day.json', import.meta.url)), 'utf8'));
  const ser = j.rows.map(([ts, avgHighPrice, avgLowPrice, highPriceVolume, lowPriceVolume]) => ({ ts, avgHighPrice, avgLowPrice, highPriceVolume, lowPriceVolume }));
  for (let i = 2; i < ser.length - 2; i++) for (const extra of [0, 24 * H]) compare(ser, ser[i].ts + 1, j.meta.frozenTo + H + extra, `item-day ${i}`);
});

// A model whose buy cell (class 0) has x ∈ {0, 0.02} equally: P(x > 0.01) = 0.5; its sell cell x ∈ {0.05}.
const S = [];
for (let i = 0; i < 400; i++) S.push({ side: 'buy', cls: 0, vol: 10, gap: 0.05, x: i % 2 ? 0.02 : 0 });
for (let i = 0; i < 400; i++) S.push({ side: 'sell', cls: 0, vol: 10, gap: 0.05, x: 0.05 });
const M = buildModel(S);
const row = (k, lo = 1000, hi = 1050) => ({ ts: T0 + k * H, avgLowPrice: lo, avgHighPrice: hi, lowPriceVolume: 10, highPriceVolume: 10 });

ok('fillCurve: two hours at p = 0.5 → first-fill chances 0.5, 0.25; none 0.25', () => {
  const c = fillCurve(M, [row(1), row(2)], T0, 990, { side: 'buy', windowH: 2, nowSec: T0 + 10 * H });
  assert.deepEqual(c.curve.map(x => x.p), [0.5, 0.25]); assert.equal(c.pNone, 0.25); assert.equal(c.reachesUnseen, false);
});

ok('fillCurve: mass left past lastSeen is flagged; none left is not', () => {
  assert.equal(fillCurve(M, [row(1)], T0, 990, { side: 'buy', windowH: 5, nowSec: T0 + 2 * H }).reachesUnseen, true);
  assert.equal(fillCurve(M, [row(1)], T0, 1001, { side: 'buy', windowH: 5, nowSec: T0 + 2 * H }).reachesUnseen, false, 'the average crosses → filled with certainty');
});

ok('expectedRoundTrip hand case: buy 990 fills with 0.5 (one hour); the 1040 ask is reached with certainty → E = 0.5 × net', () => {
  // hour 1: buy p = 0.5; hour 2: avgHigh 1050 > 1040 → exit certain.
  const ser = [row(1), row(2)];
  const e = expectedRoundTrip(M, ser, T0, { legs: [{ side: 'buy', price: 990, windowH: 1, asOf: T0 - H }, { price: 1040, windowH: 1, asOf: T0 - H }], nowSec: T0 + 10 * H });
  const net = (1040 - tax(1040) - 990) / 990;
  assert.equal(e.status, 'scored'); assert.ok(Math.abs(e.eNetFrac - 0.5 * net) < 1e-12); assert.equal(e.pFill, 0.5); assert.equal(e.pExitGivenFill, 1);
});

ok('expectedRoundTrip hand case: an exit that is never reached bails at the median24 low from the fill', () => {
  const ser = [row(1), row(2, 980, 1000), row(3, 970, 1000)];
  const e = expectedRoundTrip(M, ser, T0, { legs: [{ side: 'buy', price: 990, windowH: 1, asOf: T0 - H }, { price: 1100, windowH: 2, asOf: T0 - H }], nowSec: T0 + 10 * H });
  // fill p 0.5 at hour 1; exit 1100 vs highs 1000: d = 10% past the 5% sell excursion → never; bail = median(980, 970) = 975.
  assert.ok(Math.abs(e.eNetFrac - 0.5 * (975 - tax(975) - 990) / 990) < 1e-12); assert.equal(e.pExitGivenFill, 0);
});

// A second model: sell excursions x ∈ {0, 0.04} → P(x > 0.02) = 0.5.
const S2 = [];
for (let i = 0; i < 400; i++) S2.push({ side: 'sell', cls: 0, vol: 10, gap: 0.05, x: i % 2 ? 0.04 : 0 });
const M2 = buildModel(S2);

ok('expectedRoundTrip hand case: a certain fill, the exit reached with 0.5 → half exit, half median24 bail', () => {
  // hour 1: avgLow 1000 < 1001 → filled for certain; hour 2: sell at 1020 vs avgHigh 1000 (d = 2%) → 0.5; bail = hour 2's low 995.
  const ser = [row(1), row(2, 995, 1000)];
  const e = expectedRoundTrip(M2, ser, T0, { legs: [{ side: 'buy', price: 1001, windowH: 1, asOf: T0 - H }, { price: 1020, windowH: 1, asOf: T0 - H }], nowSec: T0 + 10 * H });
  const exit = (1020 - tax(1020) - 1001) / 1001, bail = (995 - tax(995) - 1001) / 1001;
  assert.ok(Math.abs(e.eNetFrac - (0.5 * exit + 0.5 * bail)) < 1e-12); assert.equal(e.pFill, 1); assert.equal(e.pExitGivenFill, 0.5);
});

ok('expectedRoundTrip: a fill bucket with mass but no bail print is censored', () => {
  const ser = [row(1), { ts: T0 + 2 * H, avgLowPrice: null, avgHighPrice: 1000, lowPriceVolume: 0, highPriceVolume: 10 }];
  const e = expectedRoundTrip(M2, ser, T0, { legs: [{ side: 'buy', price: 1001, windowH: 1, asOf: T0 - H }, { price: 1100, windowH: 1, asOf: T0 - H }], nowSec: T0 + 10 * H });
  assert.equal(e.status, 'censored');
});

ok('loadFillModel: missing file → null', () => { assert.equal(loadFillModel('C:/nonexistent/fill-model.json'), null); });

console.log(`expectedfill.test: ${pass} passed`);
