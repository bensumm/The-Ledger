#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tax, BOND_ID } from '../../js/money-math.js';
import { RECIPES, resolveRecipe, legNet, taxSaved, remainingCeiling } from '../lib/market/conversion.mjs';

let pass = 0;
const ok = (name, fn) => { fn(); pass++; console.log('  ✓ ' + name); };

const T = RECIPES.torva;
const at = (set, helm, body, legs) => ({
  'Torva armour set': { instasell: set }, 'Torva full helm': { instasell: helm },
  'Torva platebody': { instasell: body }, 'Torva platelegs': { instasell: legs },
});
const SET = 414_999_000, BODY = 142_042_000, HELM = 170_251_000, LEGS = 93_515_000;

ok('Torva golden: set sale 414,999,000 nets 409,999,000 (tax capped)', () => {
  const r = legNet(T, { 'Torva armour set': { instasell: SET }, ...Object.fromEntries(T.pieces.map(n => [n, { instabuy: 1 }])) }, { direction: 'pack', basis: 'instant' });
  assert.equal(r.legs.find(l => l.side === 'sell').net, 409_999_000);
});
ok('Torva golden: body + helm filled leaves a 97,706,000 ceiling for the legs', () => {
  const c = remainingCeiling(T, { saleNet: 409_999_000, filled: [{ name: 'Torva platebody', price: BODY, qty: 1 }, { name: 'Torva full helm', price: HELM, qty: 1 }] });
  assert.deepEqual(c, { ceiling: 97_706_000, open: ['Torva platelegs'] });
});
ok('Torva golden PLANNED: legs at 93,515,000 net +4,191,000 (re-pin from the real legs fill)', () => {
  const prices = { 'Torva armour set': { instasell: SET }, 'Torva full helm': { instabuy: HELM }, 'Torva platebody': { instabuy: BODY }, 'Torva platelegs': { instabuy: LEGS } };
  assert.equal(legNet(T, prices, { direction: 'pack', basis: 'instant' }).net, 4_191_000);
});
ok('Torva golden: tax saved on the pieces is the per-piece tax minus the 5m cap, and stays out of the net', () => {
  const want = tax(BODY) + tax(HELM) + tax(LEGS) - 5_000_000;
  assert.equal(want, 3_116_160);
  assert.equal(taxSaved(T, at(SET, HELM, BODY, LEGS)), want);
});

ok('a set under the 250m cap point saves no tax, whatever the piece prices', () => {
  assert.equal(taxSaved(T, at(200_000_000, 70_000_000, 70_000_000, 60_000_000)), 0);
  assert.equal(taxSaved(T, at(240_000_000, 60_000_000, 60_000_000, 60_000_000)), 0);
});
ok('a bond leg throws: its retrade fee is not modelled', () => {
  const R = { set: 'Big set', pieces: ['Old school bond', 'Other piece'] };
  const p = { 'Big set': { instabuy: 400_000_000, instasell: 400_000_000 }, 'Old school bond': { id: BOND_ID, instasell: 300_000_000 }, 'Other piece': { instasell: 100_000_000 } };
  assert.throws(() => legNet(R, p, { direction: 'unpack', basis: 'instant' }), /bond leg not modelled/);
  assert.throws(() => taxSaved(R, p), /bond leg not modelled/);
});

const BOOK = {
  'Torva armour set': { instabuy: 420, instasell: 410, frontierBid: 412, frontierAsk: 418 },
  'Torva full helm': { instabuy: 171, instasell: 168, frontierBid: 169, frontierAsk: 170 },
  'Torva platebody': { instabuy: 143, instasell: 140, frontierBid: 141, frontierAsk: 142 },
  'Torva platelegs': { instabuy: 95, instasell: 92, frontierBid: 93, frontierAsk: 94 },
};
const sellP = (r, n) => r.legs.find(l => l.name === n && l.side === 'sell').price;
const buyP = (r, n) => r.legs.find(l => l.name === n && l.side === 'buy').price;
ok('instant basis: buy legs at instabuy, sell legs at instasell (both directions)', () => {
  const pk = legNet(T, BOOK, { direction: 'pack', basis: 'instant' });
  assert.equal(buyP(pk, 'Torva full helm'), 171); assert.equal(sellP(pk, 'Torva armour set'), 410);
  assert.equal(pk.net, 410 - tax(410) - 171 - 143 - 95);
  const un = legNet(T, BOOK, { direction: 'unpack', basis: 'instant' });
  assert.equal(buyP(un, 'Torva armour set'), 420); assert.equal(sellP(un, 'Torva platelegs'), 92);
  assert.equal(un.net, 168 + 140 + 92 - tax(168) - tax(140) - tax(92) - 420);
});
ok('live-edge basis: buy legs at instasell, sell legs at instabuy', () => {
  const r = legNet(T, BOOK, { direction: 'pack', basis: 'liveEdge' });
  assert.equal(r.net, 420 - tax(420) - 168 - 140 - 92);
  assert.equal(buyP(r, 'Torva platebody'), 140); assert.equal(sellP(r, 'Torva armour set'), 420);
});
ok('frontier basis: buy legs at the frontier bid, sell legs at the frontier ask', () => {
  const r = legNet(T, BOOK, { direction: 'unpack', basis: 'frontier' });
  assert.equal(buyP(r, 'Torva armour set'), 412); assert.equal(sellP(r, 'Torva full helm'), 170);
  assert.equal(r.net, 170 + 142 + 94 - tax(170) - tax(142) - tax(94) - 412);
});
ok('a missing leg price returns null; an unknown basis or direction throws', () => {
  assert.equal(legNet(T, { ...BOOK, 'Torva platelegs': {} }, { direction: 'pack', basis: 'instant' }), null);
  assert.throws(() => legNet(T, BOOK, { direction: 'pack', basis: 'mid' }));
  assert.throws(() => legNet(T, BOOK, { direction: 'sideways', basis: 'instant' }));
  assert.throws(() => remainingCeiling(T, { saleNet: 1, filled: [{ name: 'Torva armour set', price: 1 }] }));
});
ok('taxSaved never enters legNet: the net equals sell - tax(sell) - buys exactly', () => {
  const prices = { 'Torva armour set': { instasell: SET }, 'Torva full helm': { instabuy: HELM }, 'Torva platebody': { instabuy: BODY }, 'Torva platelegs': { instabuy: LEGS } };
  const r = legNet(T, prices, { direction: 'pack', basis: 'instant' });
  assert.equal(r.net, SET - tax(SET) - HELM - BODY - LEGS);
  assert.equal(Object.keys(r).sort().join(), 'basis,direction,legs,net');
});

const FIX_IDS = { 'torva armour set': 1, 'torva full helm': 2, 'torva platebody': 3, 'torva platelegs': 4 };
const FIX = { resolve: n => (FIX_IDS[n.toLowerCase()] ? { id: FIX_IDS[n.toLowerCase()], name: n } : null) };
ok('resolveRecipe throws loudly on a name the mapping cannot resolve', () => {
  assert.doesNotThrow(() => resolveRecipe(T, FIX));
  assert.throws(() => resolveRecipe({ set: 'Torva armour set', pieces: ['Torva full helm', 'Torva platebodyy'] }, FIX), /Torva platebodyy/);
});
const CACHE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.cache', 'mapping.cache.json');
const rich = (() => { try { const m = JSON.parse(fs.readFileSync(CACHE, 'utf8')); const s = m[Object.keys(m)[0]]; return s && typeof s === 'object' && 'name' in s ? m : null; } catch { return null; } })();
if (rich) {
  const byName = Object.fromEntries(Object.entries(rich).map(([id, v]) => [v.name.toLowerCase(), +id]));
  const mapping = { resolve: n => (byName[n.toLowerCase()] ? { id: byName[n.toLowerCase()], name: n } : null) };
  ok('every inline recipe name resolves in the local item mapping cache', () => {
    for (const r of Object.values(RECIPES)) resolveRecipe(r, mapping);
  });
} else console.log('  - skipped: no local mapping cache, recipe names checked against the item mapping only on a machine that has one');

console.log(`conversion: ${pass} passed`);
