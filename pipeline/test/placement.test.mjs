#!/usr/bin/env node
/**
 * placement.test.mjs — acceptance for pipeline/lib/market/placement.mjs (PLAN-ENTRY-PLACEMENT EPL2a).
 * Synthetic 1h series plus one frozen real item-day (fixtures/placement-item-day.json); `nowSec` explicit.
 *
 * BUSINESS REQUIREMENTS pinned here (the plan's fixture list):
 *   - FILL: strict needs a print THROUGH the level, `≤` a print AT it; a zero-volume print never fills.
 *   - NO-FILL nets 0; a window the archive has not covered is CENSORED, never a no-fill or a bail.
 *   - The second leg rests only on buckets strictly after the fill bucket.
 *   - BAIL: median24 ignores one junk last bucket that endLow takes; a forced REBUY settles at the median mid.
 *   - TAX: capped at TAXCAP on a 300m sale, zero under 50 gp; a reverse flip nets S − tax(S) − rebuy over S.
 *   - BE CLAMP: 'exclude' drops an ask under break-even, 'raise' lifts it to break-even.
 *   - LOOK-AHEAD: a level that read a bucket not readable at t throws.
 *   - One real item-day hand-checked bucket by bucket.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { restingFill, bailPrice, roundTripNet, scoreRoundTrip, scorePaired, breakEvenExit, median } from '../lib/market/placement.mjs';
import { breakEven } from '../../js/quotecore.js';
import { tax, TAXCAP } from '../../js/money-math.js';

const H = 3600;
const T = Date.UTC(2026, 9, 1, 21) / 1000;
let pass = 0;
const ok = (name, fn) => { fn(); pass++; console.log('  ✓ ' + name); };

// Hourly rows from T−2h; f(i) patches bucket i (i = 0 is ts T−2h). Default: flat low 100 / high 110, 10 units a side.
function mk(hours, f = () => ({})) {
  return Array.from({ length: hours }, (_, i) => ({ ts: T + (i - 2) * H, avgLowPrice: 100, avgHighPrice: 110, lowPriceVolume: 10, highPriceVolume: 10, ...f(i) }));
}
const at = h => T + h * H;            // bucket stamped h hours after t
const idx = h => h + 2;
const NOW = at(200);
const buy = (price, windowH = 24) => ({ side: 'buy', price, windowH, asOf: T - H });
const sell = (price, windowH = 24) => ({ price, windowH, asOf: T - H });

ok('strict vs ≤ at equality: a print AT the bid fills only the ≤ order', () => {
  const s = mk(60, i => (i === idx(3) ? { avgLowPrice: 95 } : {}));
  assert.equal(restingFill(s, T, 95, { side: 'buy', windowH: 24, strict: true, nowSec: NOW }).status, 'unfilled');
  assert.deepEqual(restingFill(s, T, 95, { side: 'buy', windowH: 24, strict: false, nowSec: NOW }), { status: 'filled', ts: at(3), price: 95 });
  const u = mk(60, i => (i === idx(3) ? { avgHighPrice: 120 } : {}));
  assert.equal(restingFill(u, T, 120, { side: 'sell', windowH: 24, strict: true, nowSec: NOW }).status, 'unfilled');
  assert.equal(restingFill(u, T, 120, { side: 'sell', windowH: 24, strict: false, nowSec: NOW }).status, 'filled');
});

ok('zero-volume print never fills, even when asked for minVol 0', () => {
  const s = mk(60, i => (i === idx(3) ? { avgLowPrice: 50, lowPriceVolume: 0 } : i === idx(5) ? { avgLowPrice: 50, lowPriceVolume: null } : {}));
  assert.equal(restingFill(s, T, 95, { side: 'buy', windowH: 24, minVol: 0, nowSec: NOW }).status, 'unfilled');
  assert.equal(restingFill(s, T, 95, { side: 'buy', windowH: 4, minVol: 0, nowSec: NOW }).status, 'unfilled');
});

ok('no-fill: the bid is never printed through → nofill, nets 0', () => {
  const r = scoreRoundTrip(mk(80), T, { legs: [buy(95), sell(105)], nowSec: NOW });
  assert.equal(r.status, 'nofill');
  assert.equal(r.net, 0);
  assert.equal(r.netFrac, 0);
  assert.equal(r.fillTs, null);
});

ok('censored at archive end: an open fill window or an open exit window is censored, not a miss', () => {
  const s = mk(20);
  const edge = at(17) + 2 * H;          // lastSeen = at(18): the 24h fill window is not covered
  assert.equal(scoreRoundTrip(s, T, { legs: [buy(95), sell(105)], nowSec: edge }).status, 'censored');
  const f = mk(20, i => (i === idx(2) ? { avgLowPrice: 90 } : {}));
  const r = scoreRoundTrip(f, T, { legs: [buy(95), sell(200)], nowSec: edge });
  assert.equal(r.status, 'censored');
  assert.equal(r.fillTs, at(2));
  assert.equal(r.net, null);
  const covered = mk(60, i => (i === idx(2) ? { avgLowPrice: 90 } : {}));
  assert.equal(scoreRoundTrip(covered, T, { legs: [buy(95), sell(200)], nowSec: NOW }).status, 'bail');
});

ok('cover: a window the archive does not reach is censored even when its exit already printed', () => {
  const s = mk(40, i => (i === idx(2) ? { avgLowPrice: 90 } : i === idx(4) ? { avgHighPrice: 130 } : {}));
  const edge = at(37) + H;              // lastSeen = at(36) < t + 48h
  assert.equal(scoreRoundTrip(s, T, { legs: [buy(95), sell(120)], nowSec: edge }).status, 'exit');
  const r = scoreRoundTrip(s, T, { legs: [buy(95), sell(120)], cover: true, nowSec: edge });
  assert.equal(r.status, 'censored');
  assert.equal(r.reason, 'window not covered');
  assert.equal(scoreRoundTrip(s, T, { legs: [buy(95), sell(120)], cover: true, nowSec: at(49) + H }).status, 'exit');
  assert.equal(scorePaired(s, T, { arms: { a: buy(95) }, exit: sell(120), cover: true, nowSec: edge }).a.status, 'censored');
});

ok('second leg only after the fill: a high print in the fill bucket itself does not exit', () => {
  const s = mk(80, i => (i === idx(4) ? { avgLowPrice: 90, avgHighPrice: 130 } : i === idx(9) ? { avgHighPrice: 130 } : {}));
  const r = scoreRoundTrip(s, T, { legs: [buy(95), sell(120)], nowSec: NOW });
  assert.equal(r.status, 'exit');
  assert.equal(r.fillTs, at(4));
  assert.equal(r.exitTs, at(9));
});

ok('a print stamped exactly t is outside the fill window (it covers the hour after t)', () => {
  const s = mk(80, i => (i === idx(0) ? { avgLowPrice: 50 } : {}));
  assert.equal(scoreRoundTrip(s, T, { legs: [buy(95), sell(120)], nowSec: NOW }).status, 'nofill');
});

ok('junk last bucket: median24 ignores it, endLow takes it', () => {
  const s = mk(80, i => (i === idx(2) ? { avgLowPrice: 90 } : i === idx(26) ? { avgLowPrice: 1 } : {}));
  assert.equal(bailPrice(s, at(2), 24, 'endLow'), 1);
  assert.equal(bailPrice(s, at(2), 24, 'median24'), 100);
  const robust = scoreRoundTrip(s, T, { legs: [buy(95), sell(200)], bail: { mode: 'median24' }, nowSec: NOW });
  const junk = scoreRoundTrip(s, T, { legs: [buy(95), sell(200)], bail: { mode: 'endLow' }, nowSec: NOW });
  assert.equal(robust.status, 'bail');
  assert.equal(robust.exitPx, 100);
  assert.equal(robust.net, 100 - tax(100) - 95);
  assert.equal(robust.exitTs, at(26));
  assert.equal(junk.exitPx, 1);
});

ok('median24 reads only the final 24h of a longer window, and the even-n median averages the middle pair', () => {
  const s = mk(120, i => (i === idx(2) ? { avgLowPrice: 90 } : i > idx(2) && i <= idx(26) ? { avgLowPrice: 50 } : {}));
  assert.equal(bailPrice(s, at(2), 48, 'median24'), 100);
  assert.equal(median([1, 2, 3, 10]), 2.5);
});

ok('tax: capped at TAXCAP on a 300m sale; nothing under 50 gp', () => {
  const big = mk(80, i => (i === idx(2) ? { avgLowPrice: 290_000_000 } : i === idx(5) ? { avgHighPrice: 330_000_000 } : {}));
  const r = scoreRoundTrip(big, T, { legs: [buy(300_000_000), sell(320_000_000)], nowSec: NOW });
  assert.equal(r.status, 'exit');
  assert.equal(r.net, 320_000_000 - TAXCAP - 300_000_000);
  const tiny = mk(80, i => (i === idx(2) ? { avgLowPrice: 30 } : i === idx(5) ? { avgHighPrice: 60 } : {}));
  const t = scoreRoundTrip(tiny, T, { legs: [buy(40), sell(49)], nowSec: NOW });
  assert.equal(t.net, 9);
  assert.equal(t.netFrac, 9 / 40);
});

ok('BE clamp: exclude drops an ask under break-even; raise lifts it to break-even; false keeps it', () => {
  const s = mk(80, i => (i === idx(2) ? { avgLowPrice: 900 } : i === idx(5) ? { avgHighPrice: 1100 } : {}));
  const legs = [buy(1000), sell(1010)];
  assert.ok(1010 < breakEven(1000));
  assert.equal(scoreRoundTrip(s, T, { legs, clampBE: 'exclude', nowSec: NOW }).status, 'excluded');
  const raised = scoreRoundTrip(s, T, { legs, clampBE: 'raise', nowSec: NOW });
  assert.equal(raised.exitPx, breakEven(1000));
  assert.ok(raised.net >= 0);
  assert.equal(scoreRoundTrip(s, T, { legs, clampBE: false, nowSec: NOW }).exitPx, 1010);
  assert.equal(scoreRoundTrip(s, T, { legs: [buy(1000), sell(breakEven(1000))], clampBE: 'exclude', nowSec: NOW }).status, 'exit');
});

ok('reverse: sell first, rebuy never fills → forced rebuy at the median hourly mid, not one junk high', () => {
  const s = mk(80, i => (i === idx(2) ? { avgHighPrice: 130 } : i === idx(26) ? { avgHighPrice: 5000 } : {}));
  const legs = [{ side: 'sell', price: 120, windowH: 24, asOf: T - H }, { price: 90, windowH: 24, asOf: T - H }];
  const r = scoreRoundTrip(s, T, { legs, bail: { mode: 'median24' }, nowSec: NOW });
  assert.equal(r.status, 'bail');
  assert.equal(r.fillTs, at(2));
  assert.equal(r.exitPx, 105);
  assert.equal(r.net, 120 - tax(120) - 105);
  assert.equal(r.netFrac, (120 - tax(120) - 105) / 120);
  assert.equal(scoreRoundTrip(s, T, { legs, bail: { mode: 'endHigh' }, nowSec: NOW }).exitPx, 5000);
  const rebought = mk(80, i => (i === idx(2) ? { avgHighPrice: 130 } : i === idx(6) ? { avgLowPrice: 80 } : {}));
  const x = scoreRoundTrip(rebought, T, { legs, nowSec: NOW });
  assert.equal(x.status, 'exit');
  assert.equal(x.net, 120 - tax(120) - 90);
  assert.equal(breakEvenExit('sell', 120), 120 - tax(120));
  assert.equal(scoreRoundTrip(s, T, { legs: [legs[0], { ...legs[1], price: 119 }], clampBE: 'exclude', nowSec: NOW }).status, 'excluded');
});

ok('look-ahead: a level that read the bucket stamped hour(t) throws; one readable at t does not', () => {
  const s = mk(80);
  assert.throws(() => scoreRoundTrip(s, T, { legs: [{ ...buy(95), asOf: T }, sell(105)], nowSec: NOW }), /not readable/);
  assert.throws(() => scoreRoundTrip(s, T, { legs: [buy(95), { ...sell(105), asOf: T + 2 * H }], nowSec: NOW }), /not readable/);
  assert.throws(() => scoreRoundTrip(s, T, { legs: [{ side: 'buy', price: 95, windowH: 24 }, sell(105)], nowSec: NOW }), /asOf/);
  assert.doesNotThrow(() => scoreRoundTrip(s, T + 30 * 60, { legs: [{ ...buy(95), asOf: T - H }, sell(105)], nowSec: NOW }));
});

ok('scorePaired: two arms share one exit and one bail', () => {
  const s = mk(80, i => (i === idx(2) ? { avgLowPrice: 96 } : i === idx(4) ? { avgLowPrice: 90 } : i === idx(10) ? { avgHighPrice: 130 } : {}));
  const p = scorePaired(s, T, { arms: { control: buy(97), deep: buy(92) }, exit: sell(120), nowSec: NOW });
  assert.equal(p.control.fillTs, at(2));
  assert.equal(p.deep.fillTs, at(4));
  assert.equal(p.control.exitTs, at(10));
  assert.equal(p.deep.exitTs, at(10));
  assert.equal(p.deep.net - p.control.net, 5);
});

ok('roundTripNet: buy and sell sides', () => {
  assert.deepEqual(roundTripNet('buy', 100, 110), { net: 110 - tax(110) - 100, netFrac: (110 - tax(110) - 100) / 100 });
  assert.equal(roundTripNet('sell', 110, 100).net, 110 - tax(110) - 100);
});

// The frozen real item-day: origin 2026-11-10 13:00 fixed UTC−8 (21:00Z). Readable buckets end at 12:00 local;
// the 11:00 and 12:00 lows are 228 and 230. Hand-read from the fixture rows (local hh:00 → avgLow / avgHigh):
//   bid 231: first low THROUGH 231 after t is 20:00 (230); first low AT 231 is 17:00 (231).
//   ask 243 from the 20:00 fill: highs 21:00 241, 22:00 239, 23:00 239, 00:00 242, 01:00 243, 02:00 244 → exit 02:00.
//   ask 245: no high above 245 in (20:00, 20:00+24h] → bail at the median of the 24 lows 21:00..20:00 = 233
//   (sorted counts 230×1, 231×4, 232×5, 233×6 → the 12th and 13th are both 233).
ok('frozen item-day, hand-checked bucket by bucket', () => {
  const fx = JSON.parse(fs.readFileSync(fileURLToPath(new URL('./fixtures/placement-item-day.json', import.meta.url)), 'utf8'));
  const s = fx.rows.map(([ts, hi, lo, hv, lv]) => ({ ts, avgHighPrice: hi, avgLowPrice: lo, highPriceVolume: hv, lowPriceVolume: lv }));
  const t = 1794344400, now = 1794470400, asOf = 1794340800;
  const lows = s.filter(b => b.ts >= t - 2 * H && b.ts < t).map(b => b.avgLowPrice);
  assert.deepEqual(lows, [228, 230]);
  const strict = scoreRoundTrip(s, t, { legs: [{ side: 'buy', price: 231, windowH: 24, asOf }, { price: 243, windowH: 24, asOf }], nowSec: now });
  assert.equal(strict.status, 'exit');
  assert.equal(strict.fillTs, 1794369600);
  assert.equal(strict.exitTs, 1794391200);
  assert.equal(strict.net, 243 - 4 - 231);
  const loose = scoreRoundTrip(s, t, { legs: [{ side: 'buy', price: 231, windowH: 24, asOf }, { price: 243, windowH: 24, asOf }], fill: { strict: false }, nowSec: now });
  assert.equal(loose.fillTs, 1794358800);
  const bailed = scoreRoundTrip(s, t, { legs: [{ side: 'buy', price: 231, windowH: 24, asOf }, { price: 245, windowH: 24, asOf }], nowSec: now });
  assert.equal(bailed.status, 'bail');
  assert.equal(bailed.exitPx, 233);
  assert.equal(bailed.net, 233 - 4 - 231);
  const control = scoreRoundTrip(s, t, { legs: [{ side: 'buy', price: Math.min(...lows), windowH: 24, asOf }, { price: 243, windowH: 24, asOf }], nowSec: now });
  assert.equal(control.status, 'nofill');
});

console.log(`placement.test.mjs: ${pass} assertions passed`);
