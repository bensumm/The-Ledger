#!/usr/bin/env node
import assert from 'node:assert/strict';
import { samePriceChain, zoneOf, liveBand, outcomeOf, buildUnits, assignZones, priceCard, priceCardLoo, ordering, recentGroup, classOf, clusterCI, run, render,
  ZONES, ERA2_TS, BEHAVIOUR_TS, CHURN_GP, HORIZON, T_FLOOR, MIN_N, MIN_ITEMS } from '../commands/join-zone-fills.mjs';
import { BIG_TICKET_GP } from '../../js/quotecore.js';

let pass = 0;
const ok = (name, fn) => { fn(); pass++; console.log('  ✓ ' + name); };
const H = 3600, DAY = 86400, [THRU, L2B, BEYOND] = ZONES, close = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} ≈ ${b}`);

ok('zones: through-live, live-to-band, beyond-band; a level in two zones takes the shallower', () => {
  assert.deepEqual([110, 100, 95, 90, 89].map(p => zoneOf('buy', p, 100, 90)), [THRU, THRU, L2B, L2B, BEYOND]);
  assert.deepEqual([90, 100, 105, 110, 111].map(p => zoneOf('sell', p, 100, 110)), [THRU, THRU, L2B, L2B, BEYOND]);
  assert.equal(zoneOf('buy', 100, 100, 100), THRU);
  assert.equal(zoneOf('sell', 100, 100, 100), THRU);
});
ok('liveBand: last print within 1h and the 2h extreme; empty buckets are not prints; none within 1h → null', () => {
  const end = 100 * H, b = (dt, lo, lv, hi, hv) => ({ timestamp: end - dt, avgLowPrice: lo, lowPriceVolume: lv, avgHighPrice: hi, highPriceVolume: hv });
  const m5 = [b(7000, 80, 3, 130, 1), b(3000, 95, 2, 120, 2), b(600, 99, 2, 111, 0), b(300, 70, 0, 112, 1)];
  assert.deepEqual(liveBand(m5, 'buy', end), { live: 99, band: 80 });
  assert.deepEqual(liveBand(m5, 'sell', end), { live: 112, band: 130 });
  assert.equal(liveBand([b(4000, 99, 5, 110, 5)], 'buy', end), null);
  assert.equal(liveBand([b(0, 99, 5, 110, 5)], 'buy', end), null, 'the bucket at placement is not yet known');
});
ok('outcome: complete within 24h succeeds; late, cancelled, repriced or stale-open fails; open under 24h is pending', () => {
  const o = (state, dt, ts = 1000) => ({ tsOpen: ts, tsClose: dt == null ? null : ts + dt, state });
  assert.deepEqual(outcomeOf(o('complete', 23 * H), false, 1e9), { outcome: 'done', ttc: 23 * H, tEnd: 23 * H, completed: true });
  assert.equal(outcomeOf(o('complete', 25 * H), false, 1e9).outcome, 'fail');
  assert.deepEqual(outcomeOf(o('cancelled', 1800), false, 1e9), { outcome: 'fail', ttc: null, tEnd: 1800, completed: false });
  assert.equal(outcomeOf(o('partial', 1800), true, 1e9).outcome, 'unseen', 'no terminal event and the slot reused: excluded, never a failure');
  assert.equal(outcomeOf(o('cancelled', 1800), true, 1e9).outcome, 'fail');
  assert.equal(outcomeOf(o('buying', 600), false, 1000 + HORIZON).outcome, 'fail');
  assert.equal(outcomeOf(o('buying', 600), false, 1000 + HORIZON - 1).outcome, 'pending');
});
ok('same-price chain: cancel-then-re-place at the first price stitches; a new price or a completion ends it', () => {
  const O = (price, state) => ({ price, state });
  assert.equal(samePriceChain([O(100, 'cancelled'), O(100, 'cancelled'), O(100, 'complete')]).length, 3);
  assert.equal(samePriceChain([O(100, 'cancelled'), O(101, 'complete')]).length, 1);
  assert.equal(samePriceChain([O(100, 'cancelled'), O(100, 'cancelled'), O(99, 'complete'), O(100, 'complete')]).length, 2);
  assert.equal(samePriceChain([O(100, 'complete')]).length, 1);
  assert.equal(samePriceChain([O(100, 'partial'), O(100, 'complete')]).length, 1, 'only a cancel stitches');
});
ok('class: churn under 100k, large at BIG_TICKET_GP', () => {
  assert.deepEqual([CHURN_GP - 1, CHURN_GP, BIG_TICKET_GP - 1, BIG_TICKET_GP].map(classOf), ['churn', 'mid', 'mid', 'large']);
});

// Units directly: n per item for `items` items in one class × side × zone.
const mk = ({ items, per = 1, cls = 'churn', side = 'buy', zone = THRU, done = 1, era = 1, id0 = 0, ttc = 600, after = false }) => {
  const out = [];
  for (let i = 0; i < items; i++) for (let k = 0; k < per; k++) {
    const d = (i * per + k) % Math.round(1 / done || 1e9) === 0 && done > 0;
    out.push({ itemId: id0 + i, cls, side, zone, era, after, outcome: d ? 'done' : 'fail', ttc: d ? ttc : null, tEnd: d ? ttc : 900, completed: d });
  }
  return out;
};
const cell = (card, cls, side, zone) => card.cells.find(c => c.cls === cls && c.side === side && c.zone === zone);

ok('thin cell (under 15 units or 8 items) takes side × zone pooled over classes, rate and t together', () => {
  const units = [...mk({ items: 7, per: 3, cls: 'mid', done: 1, ttc: 60 }), ...mk({ items: 20, cls: 'churn', done: 0.5, ttc: 1800, id0: 100 })];
  const card = priceCard(units), mid = cell(card, 'mid', 'buy', THRU), churn = cell(card, 'churn', 'buy', THRU);
  assert.equal(MIN_N, 15); assert.equal(MIN_ITEMS, 8);
  assert.equal(mid.n, 21); assert.equal(mid.items, 7); assert.ok(mid.thin); assert.equal(mid.source, 'pooled');
  close(mid.rate, (21 + 10) / 41); assert.equal(mid.srcN, 41);
  assert.equal(churn.source, 'cell'); close(churn.rate, 0.5); assert.equal(churn.t, 1800);
  assert.equal(mid.t, T_FLOOR, 't comes from the pooled set (median 60s) and floors at 5 min');
  const empty = cell(card, 'large', 'sell', BEYOND);
  assert.equal(empty.source, null); assert.equal(empty.rate, null);
});
ok('still thin pooled: no rate, excluded and counted', () => {
  const card = priceCard([...mk({ items: 14, cls: 'mid' }), ...mk({ items: 10, id0: 20 }), ...mk({ items: 10, side: 'sell', id0: 50 })]);
  const c = cell(card, 'mid', 'buy', THRU);
  assert.ok(c.thin); assert.equal(c.source, 'pooled'); assert.equal(c.srcN, 24);
  const s = cell(card, 'churn', 'sell', THRU);
  assert.equal(s.source, null); assert.equal(s.rate, null);
  assert.equal(card.excluded, 10);
});
ok('LOO: the floor and fallback apply after the item is removed', () => {
  const units = mk({ items: 8, per: 2, done: 1 });
  assert.equal(cell(priceCard(units), 'churn', 'buy', THRU).source, 'cell');
  const loo = priceCardLoo(units, 0);
  assert.equal(cell(loo, 'churn', 'buy', THRU).source, null);
  assert.equal(cell(loo, 'churn', 'buy', THRU).ci, undefined);
});
ok('behaviour boundary: offers from BEHAVIOUR_TS print apart and never enter the rates', () => {
  assert.equal(BEHAVIOUR_TS, Date.UTC(2026, 11, 5, 8) / 1000);
  const ev = [BEHAVIOUR_TS - 1, BEHAVIOUR_TS].map((ts, slot) => ({ ts, slot, itemId: 7 + slot, type: 'buy', state: 'placed', price: 100, qty: 1, filled: 0, spent: 0 }));
  assert.deepEqual(buildUnits(ev, BEHAVIOUR_TS + DAY).units.map(u => u.after), [false, true]);
  const base = mk({ items: 16, done: 0.5 }), late = mk({ items: 16, done: 1, era: 2, after: true, id0: 200 });
  const a = cell(priceCard(base), 'churn', 'buy', THRU), b = cell(priceCard([...base, ...late]), 'churn', 'buy', THRU);
  assert.deepEqual([a.rate, a.n], [b.rate, b.n]);
  assert.deepEqual(recentGroup([...base, ...late]), [{ side: 'buy', zone: THRU, n: 16, done: 16, fail: 0, pending: 0 }]);
  const lateFail = mk({ items: 16, done: 0, era: 2, after: true, id0: 200 }), deep2 = mk({ items: 16, zone: L2B, era: 2, done: 1, id0: 300 });
  assert.equal(ordering([...base, ...lateFail, ...deep2]).length, 0, 'post-boundary through-live units are not compared');
});
ok('ordering: a reversal is printed per era, pooled over classes decides, class level needs the floor', () => {
  const units = [...mk({ items: 10, zone: THRU, done: 0.5 }), ...mk({ items: 10, zone: L2B, done: 1, id0: 50 }),
    ...mk({ items: 10, zone: THRU, era: 2, done: 1, id0: 100 }), ...mk({ items: 10, zone: L2B, era: 2, done: 0, id0: 150 })];
  const rev = ordering(units);
  assert.deepEqual(rev.filter(o => o.decides).map(o => [o.era, o.side, o.shallow.zone, o.deep.zone]), [[1, 'buy', THRU, L2B]]);
  assert.equal(rev.filter(o => !o.decides).length, 0, 'class cells under 15 units are not checked');
});
ok('render: the censored share (pulled before 24h) prints; no KM column', () => {
  const card = priceCard(mk({ items: 16, done: 0.5 })), lines = render({ campaigns: 0, stitched: 0, card, ordering: [], recent: [], drop: {} });
  close(cell(card, 'churn', 'buy', THRU).censored, 0.5);
  assert.ok(lines.some(l => l.startsWith('| churn | buy | through-live |') && l.includes('| 50% | 10m |')));
  assert.ok(!lines.some(l => /KM/.test(l)));
});
ok('cluster CI is seeded and brackets the rate', () => {
  const us = mk({ items: 12, per: 3, done: 0.5 }), a = clusterCI(us), b = clusterCI(us);
  assert.deepEqual(a, b); assert.ok(a[0] <= 0.5 && 0.5 <= a[1]);
});

// End to end over fills events and a 5m tape: own fills subtracted, the first offer decides, manual and pending counted.
ok('run: first offer is the unit (deep bid repriced then filled is a failure), own fills subtracted, counts printed', () => {
  const t0 = ERA2_TS - 20 * DAY, events = [], E = (ts, slot, itemId, type, state, price, qty, filled) => events.push({ ts, slot, itemId, type, state, price, qty, filled, spent: filled * price });
  // item 1: deep bid at 90 (live 100, band 95), cancelled and repriced to 100, which completes.
  E(t0, 0, 1, 'buy', 'placed', 90, 10, 0); E(t0 + 1800, 0, 1, 'buy', 'cancelled', 90, 10, 0);
  E(t0 + 1900, 0, 1, 'buy', 'placed', 100, 10, 0); E(t0 + 2500, 0, 1, 'buy', 'complete', 100, 10, 10);
  // item 2: through-live buy completing in 10 min; item 3: manual slot; item 4: still open, placed 1h before now.
  E(t0, 1, 2, 'buy', 'placed', 100, 5, 0); E(t0 + 600, 1, 2, 'buy', 'complete', 100, 5, 5);
  E(t0, 9, 3, 'buy', 'placed', 100, 5, 0); E(t0 + 600, 9, 3, 'buy', 'complete', 100, 5, 5);
  const now = t0 + 10 * DAY;
  E(now - H, 2, 4, 'buy', 'placed', 100, 5, 0);
  // item 5: the only print in the last hour is Ben's own earlier fill → no print → excluded.
  E(t0 - 1200, 3, 5, 'buy', 'placed', 100, 4, 0); E(t0 - 1100, 3, 5, 'buy', 'complete', 100, 4, 4);
  E(t0, 3, 5, 'sell', 'placed', 200, 4, 0); E(t0 + 300, 3, 5, 'sell', 'complete', 200, 4, 4);
  E(t0 + 900, 4, 5, 'buy', 'placed', 100, 4, 0);
  // item 9: cancelled, re-placed at the same price 100s later, completes 1h after the first placement → one unit, done.
  E(t0, 6, 9, 'buy', 'placed', 100, 8, 0); E(t0 + 600, 6, 9, 'buy', 'cancelled', 100, 8, 2);
  E(t0 + 700, 6, 9, 'buy', 'placed', 100, 6, 0); E(t0 + H, 6, 9, 'buy', 'complete', 100, 6, 6);
  // item 6: no terminal event, its slot reused by item 8 → excluded as no terminal, never a failure.
  E(t0, 5, 6, 'buy', 'partial', 100, 4, 1); E(t0 + H, 5, 8, 'buy', 'placed', 100, 4, 0); E(t0 + 2 * H, 5, 8, 'buy', 'complete', 100, 4, 4);
  const readSeries = (id, from, to) => {
    const rows = [];
    for (let t = Math.ceil(from / 300) * 300; t <= to; t += 300) {
      if (id === 5) { if (t === Math.floor((t0 - 1100) / 300) * 300) rows.push({ timestamp: t, avgLowPrice: 100, lowPriceVolume: 4, avgHighPrice: 110, highPriceVolume: 0 }); continue; }
      rows.push({ timestamp: t, avgLowPrice: t < t0 - H ? 95 : 100, lowPriceVolume: 3, avgHighPrice: 110, highPriceVolume: 3 });
    }
    return rows;
  };
  const b = buildUnits(events, now);
  assert.equal(b.drop.manual, 1); assert.equal(b.drop.noTerminal, 1); assert.ok(!b.units.some(u => u.itemId === 6));
  const z = assignZones(b.units, events, readSeries);
  const u1 = z.units.find(u => u.itemId === 1), u2 = z.units.find(u => u.itemId === 2);
  assert.deepEqual([u1.zone, u1.outcome, u1.live, u1.band], [BEYOND, 'fail', 100, 95]);
  assert.deepEqual([u2.zone, u2.outcome, u2.ttc], [THRU, 'done', 600]);
  const u9 = z.units.find(u => u.itemId === 9);
  assert.deepEqual([u9.outcome, u9.ttc, u9.relisted, b.stitched], ['done', H, true, 1], 'a same-price relist is not a pull');
  assert.equal(z.units.find(u => u.itemId === 4).outcome, 'pending');
  assert.ok(!z.units.some(u => u.itemId === 5 && u.tsOpen === t0 + 900), 'own fills are subtracted before the print test');
  assert.ok(z.noPrint >= 1);
  const r = run({ events, readSeries, nowSec: now });
  assert.equal(r.drop.pending, 1);
  assert.ok(r.lines[0].includes('same-price relists stitched 1'));
  assert.ok(r.lines.some(l => /^\| churn \| buy \| through-live \|/.test(l)));
  assert.ok(r.lines.some(l => l.startsWith('ORDERING era 1')) && r.lines.some(l => l.startsWith('ORDERING era 2')));
});

console.log(`join-zone-fills: ${pass} passed`);
