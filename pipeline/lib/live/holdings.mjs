/* holdings.mjs — LS5 (PLAN-LIVE-STATE ruling 3): each open lot's book qty against what the account holds.
 *
 * Account qty = bank + inventory + worn (Data Export containers, matched by NAME so a noted stack counts) + the
 * unsold remainder of an active sell slot (profile slots, the active account). A buy slot's bought units and a cancelled
 * sell's remainder may already be collected (the slot keeps its counts until both boxes are empty), so they only
 * excuse a shortfall (`inSlot`), as does `packed`: a piece held as its set, or a set held as a full run of its pieces (RECIPES). A gap prints only when the bank and inventory exports are both newer than the item's last fill;
 * otherwise the line says the read stands down. A declared keep (owned-items.json) widens the upper bound only: the
 * account may hold its keeps beside the lot. Prints the gap and the ready add-manual-fill lines; never names the
 * cause and never edits the book (ruling 5). No check when the bank file is another account's
 * (bankOwner); if the owner is unknown, a whole column of gaps means another account wrote it. PURE (holdingsCheck) + one fs seam (loadHoldings). */
import fs from 'node:fs';
import path from 'node:path';
import { REPO_DIR } from '../paths.mjs';
import { loadOwned, ownedFor, computeOwnedQty } from '../capital/ownedledger.mjs';
import { readLiveState, RUNELITE_DIR } from './runelite-state.mjs';
import { RECIPES } from '../market/conversion.mjs';

const norm = s => String(s || '').trim().toLowerCase();
const sumName = (items, name) => (items || []).reduce((t, it) => t + (norm(it.name) === name ? it.qty : 0), 0);

// directQty(name, containers, slots, nameFor) -> { bank, inventory, worn, selling, inSlot, total }. PURE.
function directQty(name, containers, slots, nameFor) {
  const n = norm(name), c = containers || {};
  const bank = sumName(c.bank?.items, n), inventory = sumName(c.inventory?.items, n), worn = sumName(c.equipment?.items, n);
  let selling = 0, inSlot = 0;
  for (const s of slots || []) {
    if (norm(nameFor(s.itemId)) !== n) continue;
    const rest = Math.max(0, (s.qty || 0) - (s.filled || 0));
    if (s.side === 'sell' && s.phase === 'active') selling += rest;
    else if (s.side === 'sell' && s.phase === 'cancelled') inSlot += rest;
    else if (s.side === 'buy') inSlot += s.filled || 0;
  }
  return { bank, inventory, worn, selling, inSlot, total: bank + inventory + worn + selling };
}
// accountQty(name, containers, slots, nameFor) -> directQty + packed (set form; excuses a shortfall only). PURE.
export function accountQty(name, containers, slots, nameFor = () => null) {
  const d = directQty(name, containers, slots, nameFor), n = norm(name), held = x => directQty(x, containers, slots, nameFor).total;
  let packed = 0;
  for (const r of Object.values(RECIPES)) {
    if (r.pieces.some(p => norm(p) === n)) packed += held(r.set);
    if (norm(r.set) === n) packed += Math.min(...r.pieces.map(held));
  }
  return { ...d, packed };
}

/* holdingsCheck({ open, nameFor, containers, slots, events, owned }) -> [{ itemId, name, book, keep, account, gap,
 * state: 'match'|'gap'|'stale', lastFillMs, asOfMs }] for every item with an open lot. PURE. */
export function holdingsCheck({ open, nameFor, containers, slots, events, owned }) {
  const book = new Map();
  for (const l of open || []) book.set(l.itemId, (book.get(l.itemId) || 0) + (l.qty || 0));
  const asOfMs = Math.min(containers?.bank?.mtimeMs ?? NaN, containers?.inventory?.mtimeMs ?? NaN);
  const out = [];
  for (const [itemId, qty] of book) {
    const name = nameFor(itemId) || `#${itemId}`, mine = (events || []).filter(e => e && e.itemId === itemId && e.filled > 0);
    const lastFillMs = mine.length ? Math.max(...mine.map(e => e.ts * 1000)) : null;
    const entry = ownedFor(owned, itemId), keep = entry ? Math.max(0, computeOwnedQty(entry, events)) : 0;
    const account = accountQty(name, containers, slots, nameFor);
    const fresh = Number.isFinite(asOfMs) && !(lastFillMs > asOfMs);
    const gap = account.total + account.inSlot + account.packed < qty ? account.total + account.inSlot + account.packed - qty : account.total > qty + keep ? account.total - qty - keep : 0;
    out.push({ itemId, name, book: qty, keep, account, gap, state: !fresh ? 'stale' : gap ? 'gap' : 'match', lastFillMs, asOfMs });
  }
  return out;
}

const n0 = v => v.toLocaleString('en-US');
// One line per gap or stand-down; matches print nothing. `now` stamps the ready --time (edit it to the real time).
export function holdingsLines(rows, { now = new Date() } = {}) {
  const p = x => String(x).padStart(2, '0');
  const t = `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}T${p(now.getHours())}:${p(now.getMinutes())}`;
  const lines = [], stale = rows.filter(r => r.state === 'stale').map(r => r.name);
  if (stale.length) lines.push(`holdings: ${stale.join(', ')} filled since the last bank/inventory export; open a bank to check`);
  for (const r of rows) {
    if (r.state !== 'gap') continue;
    const a = r.account, where = `bank ${n0(a.bank)} · inventory ${n0(a.inventory)} · worn ${n0(a.worn)} · selling ${n0(a.selling)}${a.inSlot ? ` · maybe in a GE slot ${n0(a.inSlot)}` : ''}${a.packed ? ` · as set/pieces ${n0(a.packed)}` : ''}`;
    const fix = r.gap < 0
      ? `open the bank first (a collect-to-bank since its last export reads as missing); then, if personal use: add-manual-fill.mjs --item "${r.name}" --type withdraw --qty ${n0(-r.gap)} --time ${t}; a sale the log missed: --type sell --price <gp>`
      : `a buy the log missed: add-manual-fill.mjs --item "${r.name}" --type buy --qty ${n0(r.gap)} --price <gp> --time ${t}; own stock: --type banked`;
    lines.push(`⚠ holdings ${r.name}: book ${n0(r.book)}${r.keep ? ` (+${n0(r.keep)} keep)` : ''} vs account ${n0(a.total)} (${where}) · ${r.gap > 0 ? '+' : '−'}${n0(Math.abs(r.gap))} · ${fix}`);
  }
  return lines;
}

/* loadHoldings(repoDir, { runeliteDir, nameFor }) -> rows, or null when the RuneLite files are unreadable. runeliteDir
 * defaults to ~/.runelite for the real repo only (the faked-home rule: tests pass fixture dirs). */
export function loadHoldings(repoDir = REPO_DIR, { runeliteDir, nameFor = () => null } = {}) {
  const dir = runeliteDir !== undefined ? runeliteDir : (path.resolve(repoDir) === path.resolve(REPO_DIR) ? RUNELITE_DIR : null);
  if (!dir) return null;
  const read = f => { try { return JSON.parse(fs.readFileSync(path.join(repoDir, f), 'utf8')); } catch { return null; } };
  const pos = read('positions.json'), fills = read('fills.json');
  const s = readLiveState(dir);
  if (!pos || s.owner === 'other' || s.containers.bank.err || s.containers.inventory.err) return null;
  return holdingsCheck({ open: pos.open, nameFor, containers: s.containers, slots: s.profile.slots || [],
    events: Array.isArray(fills) ? fills : (fills?.events || []), owned: loadOwned(path.join(repoDir, 'owned-items.json')) });
}
