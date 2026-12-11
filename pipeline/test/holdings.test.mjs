/* holdings.test.mjs — LS5: open lots against the account (bank + inventory + worn + GE slots + set form).
 * Fixtures only: a temp .runelite directory passed as runeliteDir, never a faked home directory. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { accountQty, holdingsCheck, holdingsLines, loadHoldings } from '../lib/live/holdings.mjs';
import { PROFILE_FILE, EXPORT_DIR } from '../lib/live/runelite-state.mjs';

let pass = 0;
const ok = (name, fn) => { fn(); pass++; console.log('  ✓ ' + name); };
console.log('holdings (LS5):');

const NAMES = { 1: 'Ultor ring', 2: "Inquisitor's great helm", 3: "Inquisitor's armour set", 4: 'Vial of blood', 5: 'Twisted bow' };
const nameFor = id => NAMES[id] ?? null;
const box = (items, mtimeMs = 2000e3) => ({ mtimeMs, items: items.map(([name, qty]) => ({ id: 0, name, qty })) });
const C = (bank = [], inventory = [], equipment = [], ms = 2000e3) => ({ bank: box(bank, ms), inventory: box(inventory, ms), equipment: box(equipment, ms) });
const fill = (itemId, ts) => ({ itemId, ts, filled: 1 });
const run = (open, containers, slots = [], events = [], owned = { items: [] }) => holdingsCheck({ open, nameFor, containers, slots, events, owned });

ok('a lot held in the bank, a noted inventory stack and an unsold sell slot all count', () => {
  const a = accountQty('Vial of blood', C([['Vial of blood', 100]], [['Vial of blood', 50]]), [{ itemId: 4, side: 'sell', phase: 'active', qty: 30, filled: 10 }], nameFor);
  assert.deepEqual([a.bank, a.inventory, a.selling, a.total], [100, 50, 20, 170]);
  const r = run([{ itemId: 4, qty: 120 }, { itemId: 4, qty: 50 }], C([['Vial of blood', 100]], [['Vial of blood', 50]]), [{ itemId: 4, side: 'sell', phase: 'active', qty: 30, filled: 10 }]);
  assert.deepEqual([r[0].book, r[0].state, holdingsLines(r).length], [170, 'match', 0]);
});

ok('a piece packed into its listed set counts (the 12-10 Inquisitor pieces)', () => {
  const r = run([{ itemId: 2, qty: 1 }], C(), [{ itemId: 3, side: 'sell', phase: 'active', qty: 1, filled: 0 }]);
  assert.deepEqual([r[0].account.packed, r[0].state], [1, 'match']);
  const both = run([{ itemId: 3, qty: 1 }, { itemId: 2, qty: 1 }], C([["Inquisitor's armour set", 1], ["Inquisitor's great helm", 1]]));
  assert.deepEqual(both.map(x => x.state), ['match', 'match'], 'a set lot and a piece lot both banked: the set does not make the piece a surplus');
});

ok('a lot the account does not hold prints the gap and the ready fix lines, never an edit (the Ultor case)', () => {
  const r = run([{ itemId: 1, qty: 1 }], C([['Coins', 5]]), [], [fill(1, 1000)]);
  assert.deepEqual([r[0].state, r[0].gap], ['gap', -1]);
  const [line] = holdingsLines(r, { now: new Date(2026, 11, 10, 20, 5) });
  assert.match(line, /^⚠ holdings Ultor ring: book 1 vs account 0 \(bank 0 · inventory 0 · worn 0 · selling 0\) · −1 · open the bank first .*; then, if personal use: add-manual-fill\.mjs --item "Ultor ring" --type withdraw --qty 1 --time 2026-12-10T20:05/);
});

ok('a fill newer than the bank or inventory export stands the item down', () => {
  const r = run([{ itemId: 1, qty: 1 }], C([], [], [], 500e3), [], [fill(1, 1000)]);
  assert.equal(r[0].state, 'stale');
  assert.deepEqual(holdingsLines([...r, ...r]), ['holdings: Ultor ring, Ultor ring filled since the last bank/inventory export; open a bank to check']);
});

ok('GE slots: only an active sell\'s remainder counts; buy fills and a cancelled sell\'s remainder only excuse a shortfall', () => {
  const vial = (slot) => run([{ itemId: 4, qty: 100 }], C([['Vial of blood', 100]]), [slot]);
  assert.equal(vial({ itemId: 4, side: 'buy', phase: 'active', qty: 200, filled: 100 })[0].state, 'match', 'collected units are already in the bank: no double count');
  assert.equal(run([{ itemId: 4, qty: 100 }], C(), [{ itemId: 4, side: 'buy', phase: 'active', qty: 200, filled: 100 }])[0].state, 'match', 'uncollected: the bid covers the lot');
  assert.equal(run([{ itemId: 4, qty: 100 }], C(), [{ itemId: 4, side: 'buy', phase: 'done', qty: 100, filled: 100 }])[0].state, 'match');
  assert.equal(vial({ itemId: 4, side: 'buy', phase: 'done', qty: 100, filled: 100 }).at(0).state, 'match', 'items collected, refund coins left: no double count');
  assert.equal(run([{ itemId: 4, qty: 100 }], C([['Vial of blood', 100]]), [{ itemId: 4, side: 'sell', phase: 'cancelled', qty: 150, filled: 50 }])[0].state, 'match', 'cancelled sell collected: no double count');
  assert.equal(run([{ itemId: 4, qty: 100 }], C(), [{ itemId: 4, side: 'sell', phase: 'cancelled', qty: 150, filled: 50 }])[0].state, 'match', 'a cancelled sell\'s 100 wait in the slot');
});

ok('a declared keep widens only the upper bound', () => {
  const owned = { items: [{ id: 5, seedQty: 1, seedTs: 0, classification: 'keep' }] };
  assert.equal(run([{ itemId: 5, qty: 1 }], C([['Twisted bow', 2]]), [], [], owned)[0].state, 'match');
  assert.equal(run([{ itemId: 5, qty: 1 }], C([['Twisted bow', 3]]), [], [], owned)[0].gap, 1);
  assert.equal(run([{ itemId: 5, qty: 1 }], C(), [], [], owned)[0].gap, -1);
});

ok('loader: fixture dirs only; unreadable exports → null', () => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'ls5-repo-')), rl = fs.mkdtempSync(path.join(os.tmpdir(), 'ls5-rl-'));
  try {
    fs.writeFileSync(path.join(repo, 'positions.json'), JSON.stringify({ open: [{ itemId: 1, qty: 1 }] }));
    fs.writeFileSync(path.join(repo, 'fills.json'), JSON.stringify({ events: [] }));
    assert.equal(loadHoldings(repo), null, 'no runeliteDir → the real home is never read');
    assert.equal(loadHoldings(repo, { runeliteDir: rl, nameFor }), null);
    fs.mkdirSync(path.join(rl, EXPORT_DIR)); fs.mkdirSync(path.join(rl, path.dirname(PROFILE_FILE)));
    for (const c of ['bank', 'inventory', 'equipment']) fs.writeFileSync(path.join(rl, EXPORT_DIR, `container_${c}.json`), '');
    fs.writeFileSync(path.join(rl, EXPORT_DIR, 'container_bank.json'), JSON.stringify({ id: 28307, quantity: 1, name: 'Ultor ring' }) + '\n');
    fs.writeFileSync(path.join(rl, PROFILE_FILE), '');
    assert.equal(loadHoldings(repo, { runeliteDir: rl, nameFor })[0].state, 'match');
  } finally { fs.rmSync(repo, { recursive: true, force: true }); fs.rmSync(rl, { recursive: true, force: true }); }
});

console.log(`holdings: ${pass} passed`);
