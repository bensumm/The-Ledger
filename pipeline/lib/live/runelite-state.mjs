/* runelite-state.mjs — LS1 (PLAN-LIVE-STATE): the one reader of RuneLite's own state files.
 *
 * Sources, all written by the running client and never by us:
 *   - `~/.runelite/profiles2/$rsprofile--1.properties`: `geoffer.rsprofile.<id>.<slot>` (one JSON offer per
 *     occupied slot, no timestamp) and `grandexchange.rsprofile.<id>.tradeHistory` (a capped trade list).
 *   - `~/.runelite/Data Exports/container_{bank,inventory,equipment}.json`: one `{id,quantity,name}` per line;
 *     the bank file refreshes only when the bank is opened.
 * The Exchange Logger stays the record of fills and times; this module answers what is true now.
 *   - `questhelper.rsprofile.<id>.bankitems` and `shortestpath.rsprofile.<id>.lastSeenBankItems` in the same profile:
 *     each account's last-seen bank. The exports name no account; matching item ids against these says whose bank it is.
 * Read-only. The account `<id>` is used to group keys and never returned. Every value carries its file's mtime.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const RUNELITE_DIR = path.join(os.homedir(), '.runelite');
export const PROFILE_FILE = path.join('profiles2', '$rsprofile--1.properties');
export const EXPORT_DIR = 'Data Exports';
export const CONTAINERS = ['bank', 'inventory', 'equipment'];
export const COINS_ID = 995, PLATINUM_ID = 13204, PLATINUM_GP = 1000;
export const GE_SLOTS = 8;

const unescape = s => s.replace(/\\(u[0-9a-fA-F]{4}|.)/g, (_, c) =>
  c.length === 5 ? String.fromCharCode(parseInt(c.slice(1), 16)) : ({ t: '\t', n: '\n', r: '\r', f: '\f' })[c] ?? c);

/* Java properties text -> Map(key -> value). Comments, blank lines and continuation lines handled. */
export function parseProperties(text) {
  const out = new Map();
  const lines = String(text).split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i].replace(/^\s+/, '');
    if (!line || line[0] === '#' || line[0] === '!') continue;
    while (/(^|[^\\])(\\\\)*\\$/.test(line) && i + 1 < lines.length) line = line.slice(0, -1) + lines[++i].replace(/^\s+/, '');
    const m = /^((?:\\.|[^=:\s\\])*)\s*[=:\s]\s*(.*)$/.exec(line);
    if (m) out.set(unescape(m[1]), unescape(m[2]));
    else out.set(unescape(line), '');
  }
  return out;
}

const SIDE = { BUYING: 'buy', BOUGHT: 'buy', CANCELLED_BUY: 'buy', SELLING: 'sell', SOLD: 'sell', CANCELLED_SELL: 'sell' };
const PHASE = { BUYING: 'active', SELLING: 'active', BOUGHT: 'done', SOLD: 'done', CANCELLED_BUY: 'cancelled', CANCELLED_SELL: 'cancelled' };

function parseJson(v) { try { return JSON.parse(v); } catch { return null; } }

/* Map from parseProperties -> { accounts, slots, tradeHistory } for the active account.
 * slots: [{ slot, side, state, phase, itemId, price, qty, filled, spent }], phase active|done|cancelled
 * (done and cancelled still occupy the slot until collected). tradeHistory: [{ side, itemId, qty, price, ts }]
 * oldest first, ts in unix seconds. The active account has offer keys; the newest trade breaks a tie. */
function activeAccount(props) {
  const acc = new Map();
  const get = id => acc.get(id) || acc.set(id, { slots: [], tradeHistory: [] }).get(id);
  for (const [k, v] of props) {
    let m = /^geoffer\.rsprofile\.([^.]+)\.(\d+)$/.exec(k);
    if (m) {
      const o = parseJson(v);
      const slot = +m[2];
      if (!o || !SIDE[o.state] || !(slot >= 0 && slot < GE_SLOTS)) continue;
      get(m[1]).slots.push({ slot, side: SIDE[o.state], state: o.state, phase: PHASE[o.state], itemId: o.itemId,
        price: o.price, qty: o.totalQuantity, filled: o.quantitySold, spent: o.spent });
      continue;
    }
    m = /^grandexchange\.rsprofile\.([^.]+)\.tradeHistory$/.exec(k);
    if (m) {
      const list = parseJson(v);
      if (!Array.isArray(list)) continue;
      get(m[1]).tradeHistory = list.filter(t => t && Number.isFinite(t.t))
        .map(t => ({ side: t.b ? 'buy' : 'sell', itemId: t.i, qty: t.q, price: t.p, ts: Math.floor(t.t / 1000) }))
        .sort((a, b) => a.ts - b.ts);
    }
  }
  const newest = a => a.tradeHistory.length ? a.tradeHistory[a.tradeHistory.length - 1].ts : -Infinity;
  const ranked = [...acc.values()].sort((a, b) => (b.slots.length > 0) - (a.slots.length > 0) || newest(b) - newest(a));
  const active = ranked[0] || { slots: [], tradeHistory: [] };
  return { accounts: acc.size, active, id: [...acc].find(([, a]) => a === active)?.[0] ?? null };
}
export function parseProfile(props) {
  const { accounts, active } = activeAccount(props);
  return { accounts, slots: active.slots.sort((a, b) => a.slot - b.slot), tradeHistory: active.tradeHistory };
}

export const BANK_MATCH_MIN = 0.6;   // measured 2026-12-28: the owner's bank 0.93, the next account 0.18
/* Whose bank the export is: 'trading' (the account parseProfile shows), 'other', or null when no stored bank matches.
 * Match = shared item ids over all ids of both, so a small bank inside a big one does not match the big one. */
export function bankOwner(props, bankItems) {
  const ids = new Set((bankItems || []).map(i => i.id)), banks = new Map();
  for (const [k, v] of props) {
    const m = /^(questhelper|shortestpath)\.rsprofile\.([^.]+)\.(bankitems|lastSeenBankItems)$/.exec(k);
    if (!m) continue;
    const list = m[1] === 'questhelper' ? parseJson(v) : String(v).split(',').map(p => +p.split(':')[0]);
    if (!Array.isArray(list)) continue;
    const seen = new Set(m[1] === 'questhelper' ? list.filter((_, i) => i % 2 === 0) : list);
    const shared = [...ids].filter(i => seen.has(i)).length, score = shared / (ids.size + seen.size - shared);
    if (score > (banks.get(m[2]) ?? 0)) banks.set(m[2], score);
  }
  const best = [...banks].sort((a, b) => b[1] - a[1])[0];
  return best && best[1] >= BANK_MATCH_MIN ? (best[0] === activeAccount(props).id ? 'trading' : 'other') : null;
}

/* A container export -> [{ id, qty, name }]; unparseable lines are skipped. */
export function parseContainer(text) {
  const out = [];
  for (const line of String(text).split(/\r?\n/)) {
    const o = line.trim() ? parseJson(line) : null;
    if (o && Number.isFinite(o.id) && Number.isFinite(o.quantity)) out.push({ id: o.id, qty: o.quantity, name: o.name ?? null });
  }
  return out;
}

/* Coins plus platinum tokens across the given item lists. */
export function coinsIn(...lists) {
  let gp = 0;
  for (const items of lists) for (const it of items || []) {
    if (it.id === COINS_ID) gp += it.qty;
    else if (it.id === PLATINUM_ID) gp += it.qty * PLATINUM_GP;
  }
  return gp;
}

function readFile(p) {
  try { return { text: fs.readFileSync(p, 'utf8'), mtimeMs: fs.statSync(p).mtimeMs }; }
  catch (e) { return { err: e.code || String(e) }; }
}

/* The fs seam. `dir` is the .runelite directory (tests pass a fixture dir; never fake the home directory).
 * Returns { profile: {mtimeMs, accounts, slots, tradeHistory} | {err}, containers: {bank, inventory, equipment}
 * each {mtimeMs, items} | {err}, coins: {gp, asOfMs, newestMs} | null }. coins needs bank and inventory both
 * read; asOfMs is the older of the two files, newestMs the newer (the export rewrites a file on each change, so
 * the sum holds from the newer write on: the cash anchor dates it there, derive-cash-tiers.mjs). owner: bankOwner. */
export function readLiveState(dir = RUNELITE_DIR) {
  const pf = readFile(path.join(dir, PROFILE_FILE)), props = pf.err ? null : parseProperties(pf.text);
  const profile = pf.err ? { err: pf.err } : { mtimeMs: pf.mtimeMs, ...parseProfile(props) };
  return { profile, ...readContainers(dir, props) };
}

/* readContainers(dir, props) -> { containers, coins, owner }: the export half of readLiveState. */
export function readContainers(dir = RUNELITE_DIR, props) {
  if (props === undefined) { const pf = readFile(path.join(dir, PROFILE_FILE)); props = pf.err ? null : parseProperties(pf.text); }
  const containers = {};
  for (const c of CONTAINERS) {
    const f = readFile(path.join(dir, EXPORT_DIR, `container_${c}.json`));
    containers[c] = f.err ? { err: f.err } : { mtimeMs: f.mtimeMs, items: parseContainer(f.text) };
  }
  const { bank, inventory } = containers;
  const coins = bank.items && inventory.items
    ? { gp: coinsIn(bank.items, inventory.items), asOfMs: Math.min(bank.mtimeMs, inventory.mtimeMs),
        newestMs: Math.max(bank.mtimeMs, inventory.mtimeMs) } : null;
  return { containers, coins, owner: props && bank.items ? bankOwner(props, bank.items) : null };
}
