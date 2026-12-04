/* paceledger.test.mjs — PX5: one row per resting held ask, inputs only; the offline join's episode and outcome. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { paceRows, appendPaceLedger, episodes, outcomeOf } from '../lib/timing/paceledger.mjs';

let pass = 0;
const ok = (name, fn) => { fn(); pass++; console.log('  ✓ ' + name); };

const now = new Date(2026, 11, 4, 15, 30).getTime(), sec = now / 1000, mid = new Date(2026, 11, 4).getTime() / 1000;
const it = { id: 7, avgCost: 1000, be: 1021, latest: { high: 1090, highTime: sec - 600, low: 1050, lowTime: sec - 60 },
  ts5m: [{ timestamp: mid - 300, avgHighPrice: 1200 }, { timestamp: mid + 3600, avgHighPrice: 1095 }, { timestamp: mid + 7200, avgHighPrice: null }] };
const offers = [{ state: 'SELLING', item: 7, offer: 1100, max: 10, qty: 2, slot: 3, placedTs: 1 }, { state: 'BUYING', item: 7, offer: 990, max: 5, qty: 0, slot: 4, placedTs: 2 },
  { state: 'SELLING', item: 8, offer: 5, max: 1, qty: 0, slot: 5 }];

ok('one row per resting ask on a held item, with every resting own offer', () => {
  const rows = paceRows({ held: [it, { id: 9, latest: {} }], offers, now });
  assert.equal(rows.length, 1);
  const r = rows[0];
  assert.deepEqual(r.sides5m, { spanMin: 125, hiPrints: 2, loPrints: 0 });
  assert.deepEqual([r.itemId, r.slot, r.ask, r.qty, r.filled, r.askOverLive, r.hour, r.todayHigh, r.printedToday], [7, 3, 1100, 10, 2, 10, 15, 1095, false]);
  assert.deepEqual(r.live, { high: 1090, low: 1050, highAgeMin: 10, lowAgeMin: 1 });
  assert.deepEqual(r.ownOffers.map(o => [o.side, o.price, o.filled]), [['sell', 1100, 2], ['buy', 990, 0]]);
});
ok("yesterday's high never counts as printed today; a live high today does", () => {
  assert.equal(paceRows({ held: [{ ...it, ts5m: [] }], offers, now })[0].todayHigh, null);
  const live = { ...it, latest: { ...it.latest, high: 1100 } };
  assert.equal(paceRows({ held: [live], offers, now })[0].printedToday, true);
  const stale = { ...it, latest: { ...it.latest, high: 1100, highTime: mid - 60 } };
  assert.equal(paceRows({ held: [stale], offers, now })[0].printedToday, false);
});
ok('no ask, no row; no live print, nulls never fabricated', () => {
  assert.deepEqual(paceRows({ held: [it], offers: offers.filter(o => o.state === 'BUYING'), now }), []);
  const r = paceRows({ held: [{ id: 7 }], offers, now })[0];
  assert.deepEqual([r.askOverLive, r.sides5m, r.live.high, r.live.highAgeMin, r.todayHigh, r.printedToday], [null, null, null, null, null, false]);
});
ok('append writes one JSON line per row and never throws', () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pace-')), 'sub', 'l.jsonl');
  appendPaceLedger(paceRows({ held: [it], offers, now }), f); appendPaceLedger([], f);
  assert.equal(fs.readFileSync(f, 'utf8').trim().split('\n').length, 1);
  fs.rmSync(path.dirname(path.dirname(f)), { recursive: true, force: true });
});
ok('join: passes fold into one episode; the first terminal sell at that price is the outcome', () => {
  const r = { itemId: 7, slot: 3, ask: 1100, placedTs: 1 };
  const eps = episodes([{ ...r, ts: 100 }, { ...r, ts: 200 }, { ...r, ask: 1090, ts: 300 }]);
  assert.equal(eps.length, 2);
  const ev = [{ type: 'sell', itemId: 7, price: 1100, ts: 50, state: 'complete', slot: 3 }, { type: 'sell', itemId: 7, price: 1100, ts: 150, state: 'complete', slot: 6 }, { type: 'sell', itemId: 7, price: 1100, ts: 3700, state: 'complete', filled: 10, slot: 3 }];
  assert.deepEqual(outcomeOf(eps[0], ev), { outcome: 'sold', filled: 10, hoursAfterFirstRow: 1 });
  assert.deepEqual(outcomeOf(eps[1], ev), { outcome: 'resting' });
  assert.equal(outcomeOf(eps[0], [{ type: 'sell', itemId: 7, price: 1100, ts: 150, state: 'cancelled', filled: 3, slot: 3 }]).outcome, 'cancelled');
});
console.log(`paceledger: ${pass} passed`);
