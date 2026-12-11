/* slotmerge.test.mjs — LS3: the open-offer view from the log and the RuneLite slot file, per slot, newer wins. */
import assert from 'node:assert/strict';
import { activeOffers } from '../lib/reconstruct/offers.mjs';
import { mergeSlotOffers, slotViewLines } from '../lib/live/slotmerge.mjs';

let pass = 0;
const ok = (name, fn) => { fn(); pass++; console.log('  ✓ ' + name); };
console.log('slotmerge (LS3):');

const row = (time, slot, state, item = 0, offer = 0, max = 0, qty = 0) => ({ date: '2026-12-10', time, slot, state, item, offer, max, qty, worth: 0 });
const at = t => Date.parse('2026-12-10T' + t);
const fslot = (slot, side, state, phase, itemId, price, qty, filled = 0) => ({ slot, side, state, phase, itemId, price, qty, filled, spent: 0 });
const VIAL = 22446;
const merge = (rows, slots, saved, opts) => mergeSlotOffers(activeOffers(rows, opts?.ignoredCfg), rows, { mtimeMs: at(saved), slots }, opts);

ok('relog wipe: the log reads EMPTY, the newer file still lists the bid -> kept, log times', () => {
  const rows = [row('10:00:00', 2, 'BUYING', VIAL, 7300, 1500), row('11:00:00', 2, 'BUYING', VIAL, 7300, 1500, 200), row('12:07:00', 2, 'EMPTY')];
  const m = merge(rows, [fslot(2, 'buy', 'BUYING', 'active', VIAL, 7300, 1500, 200)], '12:10:00');
  assert.equal(activeOffers(rows).length, 0);
  assert.equal(m.offers.length, 1);
  const o = m.offers[0];
  assert.deepEqual([o.state, o.item, o.offer, o.max, o.qty, o.source], ['BUYING', VIAL, 7300, 1500, 200, 'slots']);
  assert.equal(o.slotFilled, 200);
  assert.equal(o.ts, at('11:00:00')); assert.equal(o.placedTs, at('10:00:00'));
});

ok('the log is newer than the file save -> the log stands', () => {
  const rows = [row('10:00:00', 1, 'SELLING', VIAL, 7745, 100), row('12:30:00', 1, 'CANCELLED_SELL', VIAL, 7745, 100)];
  const m = merge(rows, [fslot(1, 'sell', 'SELLING', 'active', VIAL, 7745, 100)], '12:10:00');
  assert.equal(m.offers.length, 0); assert.equal(m.dropped.length, 0);
});

ok('logger stalled: the file shows more filled -> the log count stays, the file count beside it, a missed line (bug 25)', () => {
  const rows = [row('22:00:00', 1, 'SELLING', VIAL, 7689, 5000), row('22:38:00', 1, 'SELLING', VIAL, 7689, 5000, 100)];
  const m = merge(rows, [fslot(1, 'sell', 'SELLING', 'active', VIAL, 7689, 5000, 400)], '23:30:00');
  assert.deepEqual([m.offers[0].qty, m.offers[0].slotFilled], [100, 400]);
  assert.deepEqual([m.missed[0].qty, m.missed[0].fromMs, m.missed[0].toMs, m.missed[0].active], [300, at('22:38:00'), at('23:30:00'), true]);
  const withManual = [...rows, { date: '2026-12-10', time: '23:00:00', state: 'SOLD', slot: 8, item: VIAL, offer: 7689, max: 300, qty: 300 }];
  assert.equal(merge(withManual, [fslot(1, 'sell', 'SELLING', 'active', VIAL, 7689, 5000, 400)], '23:30:00').missed.length, 0);
});

ok('a finished slot not collected -> collect, not open; its unlogged fill is missed', () => {
  const rows = [row('09:00:00', 4, 'SELLING', 27229, 56_899_000, 1)];
  const m = merge(rows, [fslot(4, 'sell', 'SOLD', 'done', 27229, 56_899_000, 1, 1)], '10:00:00');
  assert.equal(m.offers.length, 0);
  assert.equal(m.collect[0].slot, 4); assert.equal(m.missed[0].qty, 1);
});

ok('a finished slot whose fill the log already has (a terminal row after a wipe) -> no missed line', () => {
  const rows = [row('00:00:00', 3, 'SELLING', VIAL, 7745, 82), row('00:03:42', 3, 'EMPTY'), row('00:05:05', 3, 'SOLD', VIAL, 7745, 82, 82)];
  const m = merge(rows, [fslot(3, 'sell', 'SOLD', 'done', VIAL, 7745, 82, 82)], '00:05:30');
  assert.equal(m.missed.length, 0); assert.equal(m.collect[0].slot, 3); assert.ok(m.decided.has(3));
});

ok('the newer file has no offer in a slot the log thinks open -> dropped and said so', () => {
  const rows = [row('09:00:00', 5, 'BUYING', VIAL, 7000, 1000)];
  const m = merge(rows, [fslot(0, 'sell', 'SELLING', 'active', 13190, 11_749_000, 1)], '10:00:00');
  assert.equal(m.offers.filter(o => o.slot === 5).length, 0);
  assert.equal(m.dropped[0].why, 'empty in RuneLite');
});

ok('quarantined items stay out; an empty or unreadable profile merges nothing', () => {
  const ignoredCfg = { ids: new Set([13190]), greenlisted: [] };
  const m = merge([], [fslot(0, 'sell', 'SELLING', 'active', 13190, 11_749_000, 1)], '10:00:00', { ignoredCfg });
  assert.equal(m.offers.length, 0);
  const act = activeOffers([row('09:00:00', 5, 'BUYING', VIAL, 7000, 1000)]);
  assert.equal(mergeSlotOffers(act, [], { mtimeMs: at('10:00:00'), slots: [] }).merged, false);
  assert.equal(mergeSlotOffers(act, [], { err: 'ENOENT' }).offers, act);
});

ok('a re-placed identical offer starts from its own count, not the earlier placement (12-06 Vial bid)', () => {
  const rows = [row('08:00:00', 6, 'BUYING', VIAL, 7562, 5000), row('09:00:00', 6, 'BUYING', VIAL, 7562, 5000, 3670),
    row('10:00:00', 6, 'CANCELLED_BUY', VIAL, 7562, 5000, 3670), row('11:00:00', 6, 'BUYING', VIAL, 7562, 5000), row('12:07:00', 6, 'EMPTY')];
  const m = merge(rows, [fslot(6, 'buy', 'BUYING', 'active', VIAL, 7562, 5000, 0)], '12:10:00');
  assert.deepEqual([m.offers[0].qty, m.offers[0].placedTs, m.missed.length], [0, at('11:00:00'), 0]);
  const terminalMissed = [row('08:00:00', 6, 'SELLING', 28307, 96_111_000, 1), row('08:30:00', 6, 'SOLD', 28307, 96_111_000, 1, 1), row('09:00:00', 6, 'SELLING', 28307, 96_111_000, 1)];
  assert.equal(merge(terminalMissed, [fslot(6, 'sell', 'SOLD', 'done', 28307, 96_111_000, 1, 1)], '10:00:00').missed[0].qty, 1);
});

ok('re-placed after the log\'s terminal row, unlogged: starts at 0, not the old count', () => {
  const rows = [row('08:00:00', 5, 'SELLING', VIAL, 7745, 5), row('08:30:00', 5, 'SOLD', VIAL, 7745, 5, 5), row('09:00:00', 5, 'EMPTY')];
  const m = merge(rows, [fslot(5, 'sell', 'SELLING', 'active', VIAL, 7745, 5, 0)], '10:00:00');
  assert.deepEqual([m.offers[0].qty, m.offers[0].placedTs, m.missed.length], [0, null, 0]);
});

ok('one manual fill covers one slot, not every slot of the item', () => {
  const rows = [row('08:00:00', 2, 'SELLING', 13190, 11_749_000, 1), row('08:00:00', 3, 'SELLING', 13190, 11_749_000, 1),
    { date: '2026-12-10', time: '09:00:00', state: 'SOLD', slot: 8, item: 13190, offer: 11_749_000, max: 1, qty: 1 }];
  const sold = s => fslot(s, 'sell', 'SOLD', 'done', 13190, 11_749_000, 1, 1);
  assert.equal(merge(rows, [sold(2), sold(3)], '10:00:00').missed.length, 1);
});

ok('a restart-blind offer the newer file shows gone -> dropped, said so (filled offline, collected after the relog)', () => {
  const rows = [row('08:00:00', 4, 'SELLING', 27229, 56_489_995, 1), row('09:35:00', 4, 'EMPTY')];
  const m = merge(rows, [fslot(0, 'sell', 'SELLING', 'active', 13190, 11_749_000, 1)], '09:40:00');
  assert.deepEqual([m.dropped.length, m.dropped[0].slot, m.dropped[0].why], [1, 4, 'empty in RuneLite']);
});

ok('footer lines: read-from-file, collect, missed with a ready manual line', () => {
  const rows = [row('22:00:00', 1, 'SELLING', VIAL, 7689, 5000), row('22:38:00', 1, 'SELLING', VIAL, 7689, 5000, 100), row('23:00:00', 1, 'EMPTY'), row('09:00:00', 4, 'SELLING', 27229, 56_899_000, 1)];
  const m = merge(rows, [fslot(1, 'sell', 'SELLING', 'active', VIAL, 7689, 5000, 400), fslot(4, 'sell', 'SOLD', 'done', 27229, 56_899_000, 1, 1)], '23:30:00');
  const L = slotViewLines(m, id => ({ [VIAL]: 'Vial of blood', 27229: 'Masori body' })[id], n => n.toLocaleString('en-US'));
  assert.ok(L.some(l => /^slot 1: Vial of blood ask 400\/5000 @ 7,689 read from RuneLite's slot file saved 23:30/.test(l)));
  assert.ok(L.some(l => /^slot 1: Vial of blood: .*relog first/.test(l)));
  assert.ok(L.some(l => /^slot 4: Masori body SOLD 1\/1 .*collect it/.test(l)));
  assert.ok(L.some(l => l.includes('add-manual-fill.mjs --item "Vial of blood" --type sell --qty 300') && l.includes('between 22:38 and 23:30')));
  assert.deepEqual(slotViewLines({ merged: false }, () => '', String), []);
});

console.log(`slotmerge: ${pass} passed`);
