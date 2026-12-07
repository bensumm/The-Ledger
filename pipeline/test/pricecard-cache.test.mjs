#!/usr/bin/env node
/**
 * pricecard-cache.test.mjs — the cached price card (PLAN-SURFACE-CONTEXT SVX2).
 *
 * BUSINESS REQUIREMENTS:
 *   - A cell's rate is the share of resolved first offers that completed, on the same units and thinness rule as
 *     join-zone-fills.mjs; offers placed from the patience change are a separate group, never pooled.
 *   - A missing, unreadable or old cache yields no card, so a row prints no rate.
 *   - zoneAt reads the zone off a 5m series and returns nothing without a recent print.
 *
 * Synthetic fixtures only. Run: `node pipeline/test/pricecard-cache.test.mjs`.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cardCells, writeCard, readCard, zoneRead, CARD_MAX_AGE_H } from '../lib/market/pricecard-cache.mjs';
import { isThin, SIDES, stats } from '../commands/join-zone-fills.mjs';
import { zoneAt } from '../commands/build-price-card.mjs';

let pass = 0, fail = 0;
const ok = (name, fn) => { try { fn(); pass++; console.log(`  ✓ ${name}`); } catch (e) { fail++; console.log(`  ✗ ${name}\n    ${e.message}`); } };
const unit = (i, o = {}) => ({ itemId: i % 10, side: 'buy', zone: 'live-to-band', outcome: i % 4 ? 'fail' : 'done', after: false, era: 2, ...o });
const U = [...Array.from({ length: 20 }, (_, i) => unit(i)), ...Array.from({ length: 20 }, (_, i) => unit(i, { after: true, outcome: 'done' })),
  ...Array.from({ length: 20 }, (_, i) => unit(i, { era: 1, outcome: 'done' })), unit(1, { outcome: 'pending' }), ...Array.from({ length: 5 }, (_, i) => unit(i, { side: 'sell', zone: 'beyond-band' }))];

ok('cells: era 2 before the change is the base, later offers their own group, era 1 and pending left out', () => {
  const c = cardCells(U, { sides: SIDES, isThin }).find(x => x.side === 'buy' && x.zone === 'live-to-band');
  const base = U.filter(u => u.side === 'buy' && u.zone === 'live-to-band' && !u.after && u.era === 2 && u.outcome !== 'pending');
  assert.equal(c.base.n, 20); assert.equal(c.base.rate, stats(base, { ci: false }).rate); assert.equal(c.base.rate, 0.25);
  assert.deepEqual(c.recent, { n: 20, rate: 1 });
});
ok('cells: a thin group carries no rate', () => {
  const c = cardCells(U, { sides: SIDES, isThin }).find(x => x.side === 'sell' && x.zone === 'beyond-band');
  assert.equal(c.base, null); assert.equal(c.recent, null);
});
ok('cache: round trip, then missing, corrupt and old all read as no card', () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'card-')), 'c.json'), now = 1e12;
  assert.equal(readCard({ now, file: f }), null);
  writeCard(cardCells(U, { sides: SIDES, isThin }), { now, file: f });
  assert.equal(readCard({ now: now + 3600e3, file: f }).cells.length, 6);
  assert.equal(readCard({ now: now + (CARD_MAX_AGE_H + 1) * 3600e3, file: f }), null);
  fs.writeFileSync(f, '{'); assert.equal(readCard({ now, file: f }), null);
});
ok('zoneRead: the cell, the next zone toward live, and an unavailable card', () => {
  const card = { cells: cardCells(U, { sides: SIDES, isThin }) };
  const z = zoneRead(card, 'buy', 'beyond-band');
  assert.equal(z.cell.zone, 'beyond-band'); assert.equal(z.shallower.zone, 'live-to-band'); assert.equal(z.unavailable, false);
  assert.equal(zoneRead(card, 'buy', 'through-live').shallower, null);
  assert.deepEqual(zoneRead(null, 'buy', 'live-to-band'), { side: 'buy', zone: 'live-to-band', cell: null, shallower: null, unavailable: true });
  assert.equal(zoneRead(card, 'buy', null), null);
});
ok('zoneAt: zone from the last hour of 5m prints; no recent print, no zone', () => {
  const now = 1.8e12, end = Math.floor(now / 3e5) * 300;
  const m5 = [0, 1, 2, 3].map(i => ({ timestamp: end - 300 * (i + 1), avgLowPrice: 100 - i, lowPriceVolume: 5, avgHighPrice: 110 + i, highPriceVolume: 5 }));
  assert.equal(zoneAt(null, 'buy', 100, m5, now).zone, 'through-live');
  assert.equal(zoneAt(null, 'buy', 98, m5, now).zone, 'live-to-band');
  assert.equal(zoneAt(null, 'buy', 90, m5, now).zone, 'beyond-band');
  assert.equal(zoneAt(null, 'sell', 120, m5, now).zone, 'beyond-band');
  assert.equal(zoneAt(null, 'buy', 100, m5.map(b => ({ ...b, timestamp: b.timestamp - 7200 })), now), null);
  assert.equal(zoneAt(null, 'buy', 100, null, now), null);
});

console.log(`\npricecard-cache: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
