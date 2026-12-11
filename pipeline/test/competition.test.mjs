/* competition.test.mjs — HX8: a resting offer against the 5m prints since it was placed. */
import assert from 'node:assert/strict';
import { competition, competitionLine } from '../lib/market/competition.mjs';
import { placedAcrossWipes } from '../lib/live/slotmerge.mjs';

let pass = 0;
const ok = (name, fn) => { fn(); pass++; console.log('  ✓ ' + name); };
console.log('competition (HX8):');

const T0 = Date.UTC(2026, 11, 10, 18, 0) / 1000, now = (T0 + 600 * 60) * 1000, fmt = n => n.toLocaleString('en-US');
const b = (min, hi, hv, lo = 0, lv = 0) => ({ timestamp: T0 + min * 60, avgHighPrice: hi, highPriceVolume: hv, avgLowPrice: lo, lowPriceVolume: lv });

ok('12-10 set ask: sales at 326,483,324-5 then 326,477,477 went to cheaper sellers', () => {
  const ts = [b(10, 326_489_000, 1), b(60, 326_483_325, 1), b(120, 326_483_324, 1), b(180, 326_477_477, 1), b(240, 326_500_000, 1)];
  const c = competition({ side: 'sell', price: 326_489_000, sinceMs: T0 * 1000 }, ts, { nowMs: now });
  assert.deepEqual([c.windows, c.ahead, c.units, c.latest.px, c.extreme.px, c.thin], [5, 3, 3, 326_477_477, 326_477_477, true]);
  assert.match(competitionLine(c, fmt), /^sold under you in 3 windows since \d\d:\d\d, up to 3 units · latest 326,477,477 at \d\d:\d\d · low 326,477,477$/);
});

ok('Masori bid: sells into higher bids, top and latest; at or under your bid is not ahead', () => {
  const ts = [b(10, 0, 0, 53_250_000, 1), b(20, 0, 0, 53_500_000, 2), b(30, 0, 0, 53_800_000, 1), b(40, 0, 0, 53_400_000, 1)];
  const c = competition({ side: 'buy', price: 53_400_000, sinceMs: T0 * 1000 }, ts, { nowMs: now });
  assert.deepEqual([c.windows, c.ahead, c.units, c.latest.px, c.extreme.px], [4, 2, 3, 53_800_000, 53_800_000]);
  assert.match(competitionLine(c, fmt), /^sold into higher bids in 2 windows .*, up to 3 units · latest 53,800,000 .* · top 53,800,000$/);
});

ok('a busy item (bonds: 25 a window) prints windows and prices, no units', () => {
  const c = competition({ side: 'sell', price: 11_749_000, sinceMs: T0 * 1000 }, [b(10, 11_700_000, 25)], { nowMs: now });
  assert.doesNotMatch(competitionLine(c, fmt), /units/);
});

ok('a cheaper item prints windows and prices, no units; nothing ahead says so; no trades prints nothing', () => {
  const ts = [b(10, 7_623, 450), b(20, 7_700, 90)];
  assert.doesNotMatch(competitionLine(competition({ side: 'sell', price: 7_689, sinceMs: T0 * 1000 }, ts, { nowMs: now }), fmt), /units/);
  assert.match(competitionLine(competition({ side: 'sell', price: 7_600, sinceMs: T0 * 1000 }, ts, { nowMs: now }), fmt), /^nothing sold under you since \d\d:\d\d \(2 windows traded\)$/);
  assert.equal(competitionLine(competition({ side: 'sell', price: 7_600, sinceMs: (T0 + 100 * 60) * 1000 }, ts, { nowMs: now }), fmt), null);
});

ok('the window is capped at 24h before now', () => {
  const c = competition({ side: 'sell', price: 7_689, sinceMs: 0 }, [b(-2000, 7_600, 1), b(10, 7_600, 1)], { nowMs: now });
  assert.equal(c.windows, 1);
});

ok('placement walks back over a relog EMPTY sweep', () => {
  const row = (time, state, qty = 0) => ({ date: '2026-12-10', time, slot: 1, state, item: 22446, offer: 7689, max: 5000, qty });
  const rows = [row('18:00:00', 'SELLING'), row('19:00:00', 'SELLING', 100), { ...row('20:00:00', 'EMPTY'), item: 0, offer: 0, max: 0 }, row('20:01:00', 'SELLING', 100)];
  assert.equal(placedAcrossWipes(rows, { slot: 1, item: 22446, offer: 7689, max: 5000, state: 'SELLING' }), Date.parse('2026-12-10T18:00:00'));
});

console.log(`competition: ${pass} passed`);
