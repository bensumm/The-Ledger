#!/usr/bin/env node
/**
 * context-block.test.mjs — the shared context block (PLAN-SURFACE-CONTEXT SVX1).
 *
 * BUSINESS REQUIREMENTS:
 *   - Pace reads the live instabuy against the SAME local hour over the prior week, never today's own hour.
 *   - A held lot is marked only two hours or more after the buy and only when the price runs under usual; a
 *     bid is marked only when the price runs well above usual. The mark never appears on a stale or own print.
 *   - The reach line prints a forward rate only for a measured class, state and rung; otherwise the count alone.
 *   - A missing input yields no part, never a guess.
 *
 * Synthetic fixtures only. Run: `node pipeline/test/context-block.test.mjs`.
 */
import assert from 'node:assert/strict';
import { paceGap, forwardReach, runUp, contextBlock, formatContextBlock, classOf, FORWARD_REACH, WEEKDAY_SIDE } from '../lib/signal/context-block.mjs';
import { dayKey } from '../lib/market/classindex.mjs';

let pass = 0, fail = 0;
const ok = (name, fn) => { try { fn(); pass++; console.log(`  ✓ ${name}`); } catch (e) { fail++; console.log(`  ✗ ${name}\n    ${e.message}`); } };

const NOW = new Date(2026, 11, 7, 12, 30, 0), T = Math.floor(NOW.getTime() / 1000), H = 3600;
/* 1h series for the 10 days before NOW; level(dayIndexBack, hour) → instabuy. Day 0 is today. */
const series = level => { const out = []; for (let h = 10 * 24; h >= 1; h--) { const ts = T - 1800 - h * H, d = new Date(ts * 1000);
  const back = Math.round((new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5);
  out.push({ timestamp: ts, avgHighPrice: level(back, d.getHours()), avgLowPrice: level(back, d.getHours()) - 10 }); } return out; };
const flat = series(() => 4000);

ok('held reach: a near-certain count on an ask whose units fade says so; steady units say nothing more', () => {
  const end = Math.floor(T / H) * H, vs = recent => flat.map(b => ({ ...b, highPriceVolume: Math.floor((end - b.timestamp) / 86400) < 3 ? recent : 10 }));
  const at = s1h => formatContextBlock(contextBlock({ side: 'held', level: 4000, own: true, series1h: s1h, m5: s1h, live: 4000, now: NOW }));
  assert.match(at(vs(2)), /your ask 4000 reached 7\/7 days but fading \(units at or above it per day 240→240→240→240→\d+→\d+→\d+\) →/);
  assert.doesNotMatch(formatContextBlock(contextBlock({ side: 'held', level: 4000, own: true, series1h: vs(2), live: 4000, now: NOW })), /fading/, 'no 5m series, no units clause');
  assert.doesNotMatch(at(vs(10)), /fading/);
});
ok('pace: live against the same hour of prior days', () => {
  const s = series((back, hour) => (hour === 12 ? 3986 : 5000));
  const p = paceGap({ series1h: s, live: 3845, now: NOW });
  assert.equal(p.usual, 3986); assert.equal(p.hour, 12); assert.ok(Math.abs(p.gap + 0.0354) < 0.001);
});
ok('pace: today\'s own prints are not the usual', () => {
  const s = series((back, hour) => (back === 0 ? 9999 : 4000));
  assert.equal(paceGap({ series1h: s, live: 4000, now: NOW }).usual, 4000);
});
ok('pace: stale print, no series and no live give no gap', () => {
  assert.deepEqual(paceGap({ series1h: flat, live: 4000, liveAgeMin: 61, now: NOW }), { stale: true, ageMin: 61 });
  assert.equal(paceGap({ series1h: [], live: 4000, now: NOW }), null);
  assert.equal(paceGap({ series1h: flat, live: null, now: NOW }), null);
});

ok('held mark: under usual two hours after the buy; the chinchompa shape', () => {
  const b = contextBlock({ side: 'held', level: 3935, price: 3810, series1h: series(() => 3986), live: 3845, heldSince: T - 3 * H, now: NOW });
  assert.equal(b.mark, 'under');
  assert.match(formatContextBlock(b), /pace −3\.5% vs the 12h usual 3986 ⚠ pace (.*returned less)/);
  assert.equal(contextBlock({ side: 'held', level: 3935, price: 3810, series1h: series(() => 3986), live: 3845, heldSince: T - 13 * H, now: NOW }).mark, null, 'past the hours the record was read at');
  assert.equal(contextBlock({ side: 'held', level: 4100, price: 4000, series1h: flat, live: 4200, heldSince: T - 9 * H, ownText: 'x', now: NOW }).pace.own, undefined, 'an own print above usual is still a read');
});
ok('held mark: mild shortfall, and none inside the first two hours or on pace', () => {
  const mk = (live, ago) => contextBlock({ side: 'held', level: 4100, price: 4000, series1h: flat, live, heldSince: T - ago * H, now: NOW }).mark;
  assert.equal(mk(3940, 3), 'under'); assert.equal(mk(3940, 1), null); assert.equal(mk(3990, 3), null); assert.equal(mk(4300, 3), null);
});
ok('buy mark: only well above usual, worded as what was measured; the Sanfew shape', () => {
  const b = contextBlock({ side: 'buy', price: 16006, series1h: series(() => 15150), live: 16000, now: NOW });
  assert.equal(b.mark, 'over'); assert.equal(b.reach, null);
  assert.match(formatContextBlock(b), /pace \+5\.6% .* reached their ask less often and earned more/);
  assert.equal(contextBlock({ side: 'buy', price: 30e6, series1h: series(() => 28e6), live: 30e6, now: NOW }).mark, null, 'no wording above 100k: one half is null there');
  assert.equal(contextBlock({ side: 'buy', price: 4000, series1h: flat, live: 4100, now: NOW }).mark, null);
});
ok('own print and stale print carry no mark', () => {
  const own = contextBlock({ side: 'held', level: 4100, price: 4000, series1h: flat, live: 3000, heldSince: T - 9 * H, ownText: 'the live print is your own ask', now: NOW });
  assert.equal(own.mark, null); assert.match(formatContextBlock(own), /pace n\/a \(the live print is your own ask\)/);
  const stale = contextBlock({ side: 'held', level: 4100, price: 4000, series1h: flat, live: 3000, liveAgeMin: 90, heldSince: T - 9 * H, now: NOW });
  assert.equal(stale.mark, null); assert.match(formatContextBlock(stale), /pace n\/a \(live print 90m old\)/);
});

const big = lvl => series(lvl);
ok('reach: quiet big ticket, every-day level prints the measured forward rate', () => {
  const r = forwardReach({ series1h: big(() => 30e6), level: 30e6, price: 29.5e6, now: NOW });
  assert.deepEqual([r.hit, r.n, r.rung, r.state], [7, 7, 'every', 'quiet']); assert.equal(r.forward, FORWARD_REACH.big.quiet.every);
});
ok('reach: after a fall the same count carries a lower rate', () => {
  const s = big(back => (back <= 2 ? 28e6 : 30e6));
  const r = forwardReach({ series1h: s, level: 30e6, price: 29e6, now: NOW });
  assert.equal(r.state, 'fall'); assert.equal(r.hit, 5); assert.equal(r.rung, 'half'); assert.equal(r.forward, FORWARD_REACH.big.fall.half);
  assert.match(formatContextBlock({ side: 'held', pace: null, mark: null, reach: r, level: 30e6 }), /reached 5\/7 days → after a fall such a level was reached on 14% or more of the next three days$/);
});
ok('reach: after a run-up', () => {
  const r = forwardReach({ series1h: big(back => (back <= 1 ? 32e6 : 30e6)), level: 30e6, price: 30e6, now: NOW });
  assert.equal(r.state, 'runup'); assert.equal(r.forward, FORWARD_REACH.big.runup.every);
});
ok('reach: under 100k carries its own rates; an in-between change and a rarely reached level print the count alone', () => {
  const churn = forwardReach({ series1h: flat, level: 4000, price: 3900, now: NOW });
  assert.equal(classOf(3900), 'churn'); assert.equal(churn.forward, FORWARD_REACH.churn.quiet.every); assert.equal(churn.state, 'quiet');
  const between = forwardReach({ series1h: big(back => (back <= 1 ? 30.6e6 : 30e6)), level: 30e6, price: 30e6, now: NOW });
  assert.equal(between.state, null); assert.equal(between.forward, null);
  const rare = forwardReach({ series1h: big(() => 30e6), level: 31e6, price: 30e6, now: NOW });
  assert.equal(rare.hit, 0); assert.equal(rare.rung, null); assert.equal(rare.forward, null);
  assert.match(formatContextBlock({ side: 'held', pace: null, mark: null, reach: between, level: 30e6 }), /^context: list @ 30000000 reached 7\/7 days$/);
});
ok('an unreliable quote is no pace read', () => {
  const b = contextBlock({ side: 'held', level: 872, price: 835, series1h: series(() => 866), live: 803, heldSince: T - 4 * H, noRead: 'feed-inversion', now: NOW });
  assert.equal(b.mark, null); assert.match(formatContextBlock(b), /^context: pace n\/a \(feed-inversion\) · list @ 872 reached/);
});
ok('pace: fewer than four same-hour buckets is no usual', () => {
  assert.equal(paceGap({ series1h: flat.filter(p => p.timestamp > T - 3.5 * 86400), live: 4000, now: NOW }), null);
});
ok('reach: a missing day among the seven gives no part', () => {
  const gap = flat.filter(p => { const d = new Date(p.timestamp * 1000); return d.getDate() !== NOW.getDate() - 4; });
  assert.equal(forwardReach({ series1h: gap, level: 4000, now: NOW }), null);
});
ok('reach: fewer than seven complete days, or no level, gives no part', () => {
  assert.equal(forwardReach({ series1h: flat.slice(-100), level: 4000, now: NOW }), null);
  assert.equal(forwardReach({ series1h: flat, level: null, now: NOW }), null);
});
ok('zone: the owner\'s rate there, the recent group and one zone shallower; a missing card says so', () => {
  const cell = { side: 'sell', zone: 'beyond-band', base: { n: 17, rate: 0.29 }, recent: { n: 21, rate: 0.14 } };
  const zone = { side: 'sell', zone: 'beyond-band', cell, shallower: { base: { n: 45, rate: 0.51 }, zone: 'live-to-band' }, unavailable: false };
  const line = formatContextBlock(contextBlock({ side: 'held', level: 893, own: true, zone, price: 835, series1h: flat, live: null, now: NOW }));
  assert.equal(line, 'context: your ask 893 reached 7/7 days → on quiet days such a level was reached on 80% or more of the next three days · zone beyond-band: 29% of your 17 first asks placed there completed in 24h before 12-05 (14% of 21 since) · live-to-band 51%');
  const thin = formatContextBlock({ zone: { side: 'buy', zone: 'live-to-band', cell: { base: null, recent: null }, shallower: null, unavailable: false } });
  assert.equal(thin, 'context: zone live-to-band');
  assert.equal(formatContextBlock({ zone: { side: 'buy', zone: 'through-live', cell: null, shallower: null, unavailable: true } }), 'context: zone through-live (card unavailable)');
  assert.match(formatContextBlock(contextBlock({ side: 'held', level: 4000, price: 3900, series1h: flat, live: null, now: NOW })), /^context: list @ 4000 reached/);
});
ok('run-up: net of the class index, printed past the class line on either side; the Sanfew shape', () => {
  const s = series(back => (back <= 1 ? 16500 : 15000)), day = back => dayKey(new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() - back, 12).getTime() / 1000);
  const raw = runUp({ series1h: s, price: 16000, now: NOW });
  assert.equal(raw.state, 'runup'); assert.equal(raw.net, false); assert.ok(Math.abs(raw.change - Math.log(1.1)) < 1e-9);
  const index = { churn: { [day(1)]: 0.05, [day(2)]: 0.04 } };
  const net = runUp({ series1h: s, price: 16000, index, now: NOW });
  assert.equal(net.net, true); assert.ok(Math.abs(net.change - (Math.log(1.1) - 0.09)) < 1e-9); assert.equal(net.state, 'quiet', 'the class moved with it');
  assert.equal(runUp({ series1h: s, price: 16000, index: { churn: { [day(1)]: 0.05 } }, now: NOW }).net, false, 'a missing index day falls back to the raw change, and says so');
  const b = contextBlock({ side: 'buy', price: 16000, series1h: s, live: null, now: NOW });
  assert.match(formatContextBlock(b), /^context: run-up \+9\.5% over two days \(raw: no class index\), past the 8% line: since 9-30 such moves gave back/);
  assert.match(formatContextBlock(contextBlock({ side: 'buy', price: 16000, series1h: s, live: null, index: { churn: { [day(1)]: 0, [day(2)]: 0 } }, now: NOW })), /net of its class, past the 8% line/);
  assert.equal(contextBlock({ side: 'buy', price: 16000, series1h: flat, live: null, now: NOW }).run, null);
  assert.equal(contextBlock({ side: 'buy', price: 16000, series1h: series(back => (back <= 1 ? 13000 : 15000)), live: null, now: NOW }).run, null, 'a fall is the reach line\'s to name');
});
ok('weekday: from 10m, the two local weekdays with a clear shape, as a count of dates', () => {
  const on = (d, price) => contextBlock({ side: 'buy', price, series1h: [], live: null, now: new Date(2026, 11, d, 23, 30) });
  assert.deepEqual(on(9, 30e6).weekday, { day: 3, ...WEEKDAY_SIDE.big[3] });
  assert.equal(formatContextBlock(on(9, 30e6)), "context: Wed: items from 10m sat under their week's level on 10 of 10 Wednesdays since 9-30");
  assert.match(formatContextBlock(on(12, 30e6)), /^context: Sat: items from 10m sat above .* on 8 of 9 Saturdays/);
  for (const d of [6, 7, 8, 10, 11]) assert.equal(on(d, 30e6).weekday, null);
  assert.equal(on(9, 5e5).weekday, null, 'nothing under 10m'); assert.equal(on(9, 4000).weekday, null);
});
ok('pick: the ask carries the reach part; an every-day level at or under break-even is named under 10m only', () => {
  const s = series((back, hour) => (hour === 15 ? 4100 : 4000));
  const b = contextBlock({ side: 'buy', level: 4100, be: 4100, price: 4000, series1h: s, live: null, now: NOW });
  assert.deepEqual(b.everyUnder, { most: 4100, be: 4100 });
  assert.match(formatContextBlock(b), /^context: ask 4100 reached on 7 of the last 7 days → on quiet days .*; the level six of those days reached, 4100, is at or under break-even 4100$/);
  assert.equal(contextBlock({ side: 'buy', level: 4100, be: 4050, price: 4000, series1h: s, live: null, now: NOW }).everyUnder, null);
  assert.equal(contextBlock({ side: 'buy', level: 30e6, be: 31e6, price: 30e6, series1h: big(() => 30e6), live: null, now: NOW }).everyUnder, null, 'nothing from 10m up');
  assert.equal(contextBlock({ side: 'held', level: 4100, be: 4100, price: 4000, series1h: s, live: null, now: NOW }).everyUnder, null);
  assert.equal(contextBlock({ side: 'buy', price: 4000, series1h: s, live: null, now: NOW }).reach, null, 'a resting bid names no ask');
});
ok('format: nothing to say is null', () => {
  assert.equal(formatContextBlock(contextBlock({ side: 'buy', series1h: [], live: null, now: NOW })), null);
  assert.equal(formatContextBlock(null), null);
});

console.log(`\ncontext-block: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
