#!/usr/bin/env node
/* runelite-state.test.mjs — LS1 (PLAN-LIVE-STATE): the RuneLite state-file reader and its print.
 * Fixtures only: a temp .runelite directory passed to readLiveState(dir), never a faked home directory.
 * Pinned:
 *   - Java properties escapes (`\:`, `\=`, `\uXXXX`), comments and continuation lines parse.
 *   - The active account is the one with offer keys; the newest trade breaks a tie. The account id is never printed.
 *   - Finished and cancelled offers occupy their slot until collected (phase done / cancelled).
 *   - Coins = bank + inventory coins and platinum tokens, dated at the older file; unknown when either is missing.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseProperties, parseProfile, parseContainer, coinsIn, readLiveState, bankOwner, PROFILE_FILE, EXPORT_DIR } from '../lib/live/runelite-state.mjs';
import { renderLiveState, ageText } from '../commands/read-live-state.mjs';

let pass = 0;
const ok = (name, fn) => { fn(); pass++; console.log('  ✓ ' + name); };
const esc = o => JSON.stringify(o).replace(/:/g, '\\:');
const offer = (itemId, state, qty, filled, price) => esc({ itemId, quantitySold: filled, totalQuantity: qty, price, spent: filled * price, state });

console.log('runelite-state reader:');

ok('properties: escapes, comments and continuation lines', () => {
  const m = parseProperties('#comment\n! also\na.b=x\\:y\\=z\nu=\\u0041B\nlong=one\\\n   two\nspaced : v\n');
  assert.equal(m.get('a.b'), 'x:y=z');
  assert.equal(m.get('u'), 'AB');
  assert.equal(m.get('long'), 'onetwo');
  assert.equal(m.get('spaced'), 'v');
  assert.equal(m.size, 4);
});

ok('profile: the account with offers is active; slot phases; junk slots dropped', () => {
  const text = [
    `geoffer.rsprofile.AAA.0=${offer(13190, 'SELLING', 1, 0, 11749000)}`,
    `geoffer.rsprofile.AAA.2=${offer(30750, 'BOUGHT', 1, 1, 70420000)}`,
    `geoffer.rsprofile.AAA.5=${offer(29110, 'CANCELLED_SELL', 100, 40, 893)}`,
    `geoffer.rsprofile.AAA.6=${offer(1, 'EMPTY', 0, 0, 0)}`,
    `geoffer.rsprofile.AAA.9=${offer(1, 'BUYING', 1, 0, 1)}`,
    `geoffer.rsprofile.AAA.4=not json`,
    `grandexchange.rsprofile.AAA.tradeHistory=${esc([{ b: true, i: 1, q: 1, p: 5, t: 2000000 }, { b: false, i: 2, q: 3, p: 7, t: 1000000 }])}`,
    `grandexchange.rsprofile.BBB.tradeHistory=${esc([{ b: true, i: 9, q: 1, p: 1, t: 9000000 }])}`,
  ].join('\n');
  const p = parseProfile(parseProperties(text));
  assert.equal(p.accounts, 2);
  assert.deepEqual(p.slots.map(s => [s.slot, s.side, s.phase]), [[0, 'sell', 'active'], [2, 'buy', 'done'], [5, 'sell', 'cancelled']]);
  assert.equal(p.slots[2].filled, 40);
  assert.deepEqual(p.tradeHistory.map(t => [t.side, t.ts]), [['sell', 1000], ['buy', 2000]], 'oldest first, seconds');
});

ok('profile: with no offers anywhere, the account with the newest trade is active', () => {
  const p = parseProfile(parseProperties([
    `grandexchange.rsprofile.AAA.tradeHistory=${esc([{ b: true, i: 1, q: 1, p: 5, t: 2000000 }])}`,
    `grandexchange.rsprofile.BBB.tradeHistory=${esc([{ b: true, i: 9, q: 1, p: 1, t: 9000000 }])}`,
  ].join('\n')));
  assert.equal(p.tradeHistory[0].itemId, 9);
  assert.deepEqual(parseProfile(new Map()), { accounts: 0, slots: [], tradeHistory: [] });
});

ok('containers and coins: bad lines skipped, platinum counted', () => {
  const items = parseContainer('{"id":995,"quantity":1500,"name":"Coins"}\nnope\n\n{"id":13204,"quantity":3,"name":"Platinum token"}\n{"id":4151}\n');
  assert.equal(items.length, 2);
  assert.equal(coinsIn(items, [{ id: 995, qty: 10 }]), 1500 + 3000 + 10);
});

ok('bankOwner: the export matches the stored bank of the trading account, another one, or none', () => {
  const ids = (a, n) => Array.from({ length: n }, (_, i) => a + i), qh = l => esc(l.flatMap(i => [i, 1]));
  const props = parseProperties([`geoffer.rsprofile.AAA.0=${offer(13190, 'SELLING', 1, 0, 11749000)}`, `questhelper.rsprofile.AAA.bankitems=${qh(ids(1000, 100))}`,
    `shortestpath.rsprofile.BBB.lastSeenBankItems=${ids(1080, 20).map(i => i + '\\:1').join(',')}`, 'questhelper.rsprofile.CCC.bankitems=null'].join('\n'));
  const bank = l => l.map(id => ({ id, qty: 1 }));
  assert.equal(bankOwner(props, bank(ids(1000, 95))), 'trading');
  assert.equal(bankOwner(props, bank(ids(1080, 19))), 'other', 'a small bank inside the big one is not the big one');
  assert.equal(bankOwner(props, bank(ids(5000, 50))), null);
  assert.equal(bankOwner(props, []), null); assert.equal(bankOwner(new Map(), bank(ids(1000, 95))), null);
});

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ls1-'));
fs.mkdirSync(path.join(tmp, path.dirname(PROFILE_FILE)), { recursive: true });
fs.mkdirSync(path.join(tmp, EXPORT_DIR));
fs.writeFileSync(path.join(tmp, PROFILE_FILE), `geoffer.rsprofile.SECRETID.3=${offer(30750, 'SOLD', 1, 1, 71990000)}\n`);
const bankP = path.join(tmp, EXPORT_DIR, 'container_bank.json'), invP = path.join(tmp, EXPORT_DIR, 'container_inventory.json');
fs.writeFileSync(bankP, '{"id":995,"quantity":1000000,"name":"Coins"}\n');

ok('readLiveState: coins unknown while the inventory export is missing', () => {
  const st = readLiveState(tmp);
  assert.equal(st.coins, null);
  assert.ok(st.containers.inventory.err && st.containers.equipment.err);
  assert.equal(st.profile.slots[0].phase, 'done');
});

ok('readLiveState: coins dated at the older of bank and inventory', () => {
  fs.writeFileSync(invP, '{"id":995,"quantity":250,"name":"Coins"}\n');
  fs.utimesSync(bankP, new Date(1e12), new Date(1e12));
  const st = readLiveState(tmp);
  assert.equal(st.coins.gp, 1000250);
  assert.equal(st.coins.asOfMs, 1e12);
});

ok('render: collect marks, ages, and no account id', () => {
  const st = readLiveState(tmp);
  const text = renderLiveState(st, { nameOf: id => (id === 30750 ? 'Oathplate helm' : null), nowMs: st.profile.mtimeMs + 5 * 60000 }).join('\n');
  assert.match(text, /slot 3 {2}SELL Oathplate helm {2}1\/1 @ 71,990,000 · finished, collect/);
  assert.match(text, /file saved 5m ago · 1 of 8 slots occupied\n {2}\(any plugin re-saves/);
  assert.match(text, /coins {2}1,000,250 in bank \+ inventory/);
  assert.doesNotMatch(text, /SECRETID/);
  assert.match(renderLiveState(readLiveState(path.join(tmp, 'nowhere'))).join('\n'), /profile {2}unreadable \(ENOENT\)[\s\S]*coins {2}unknown/);
});

ok('ageText: minutes, hours, days', () => {
  assert.equal(ageText(0, 59 * 60000), '59m ago');
  assert.equal(ageText(0, 125 * 60000), '2h 5m ago');
  assert.equal(ageText(0, 72 * 3600000), '3d ago');
});

fs.rmSync(tmp, { recursive: true, force: true });
console.log(`runelite-state: ${pass} passed`);
