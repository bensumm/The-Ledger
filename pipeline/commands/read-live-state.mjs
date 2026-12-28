#!/usr/bin/env node
// @does What RuneLite's own files show as of their last save: GE slots (with uncollected ones), coins, file ages
// @ask "what's in my GE slots right now?", "what does RuneLite show?", "how many coins does the game show?" =>
// @read the bank file is only as fresh as the last bank open: read its age
/* read-live-state.mjs — LS1 (PLAN-LIVE-STATE). Prints the reader's view of RuneLite's state files
 * (pipeline/lib/live/runelite-state.mjs): every occupied GE slot, including finished and cancelled ones
 * not yet collected, the container files' ages, and coins in bank plus inventory. Read-only; no consumer
 * reads this yet, and fills and times still come from the Exchange Logger.
 *
 *   node pipeline/commands/read-live-state.mjs [--dir <.runelite dir>] */
import { pathToFileURL } from 'node:url';
import { readLiveState, GE_SLOTS, CONTAINERS } from '../lib/live/runelite-state.mjs';
import { loadMapping } from '../lib/market/marketfetch.mjs';

const fmt = n => Number.isFinite(n) ? Math.round(n).toLocaleString('en-US') : '—';

export function ageText(mtimeMs, nowMs) {
  const min = Math.max(0, Math.round((nowMs - mtimeMs) / 60000));
  if (min < 60) return `${min}m ago`;
  const h = Math.floor(min / 60);
  return h < 48 ? `${h}h${min % 60 ? ' ' + (min % 60) + 'm' : ''} ago` : `${Math.round(h / 24)}d ago`;
}

const PHASE_TEXT = { active: '', done: ' · finished, collect', cancelled: ' · cancelled, collect' };

/* Pure: the reader's result -> printed lines. nameOf(id) -> name or null. */
export function renderLiveState(st, { nameOf = () => null, nowMs = Date.now() } = {}) {
  const out = ['RuneLite live state (read-only)'];
  const p = st.profile;
  if (p.err) out.push(`profile  unreadable (${p.err})`);
  else {
    const which = p.slots.length ? 'the one with offers' : 'the one with the newest trade';
    out.push(`profile  file saved ${ageText(p.mtimeMs, nowMs)} · ${p.slots.length} of ${GE_SLOTS} slots occupied${p.accounts > 1 ? ` · ${p.accounts} accounts in file, showing ${which}` : ''}`);
    out.push('  (any plugin re-saves the file; slots stop updating while logged out, and the Exchange Logger is newer between saves)');
    for (const s of p.slots) {
      const name = nameOf(s.itemId) || `#${s.itemId}`;
      out.push(`  slot ${s.slot}  ${s.side.toUpperCase().padEnd(4)} ${name}  ${fmt(s.filled)}/${fmt(s.qty)} @ ${fmt(s.price)}${PHASE_TEXT[s.phase]}`);
    }
    const th = p.tradeHistory;
    out.push(th.length ? `trade history  ${fmt(th.length)} trades, newest ${ageText(th[th.length - 1].ts * 1000, nowMs)}` : 'trade history  none');
  }
  out.push('containers  ' + CONTAINERS.map(c => {
    const x = st.containers[c];
    return x.err ? `${c} missing` : `${c} ${ageText(x.mtimeMs, nowMs)} (${fmt(x.items.length)} lines)`;
  }).join(' · '));
  out.push(st.coins ? `coins  ${fmt(st.coins.gp)} in bank + inventory, as of ${ageText(st.coins.asOfMs, nowMs)} (coins in a GE slot not counted)${st.owner === 'other' ? " · ⚠ another account's bank, not the one with the GE slots above" : ''}`
    : 'coins  unknown (bank or inventory export missing)');
  return out;
}

async function main() {
  const at = process.argv.indexOf('--dir');
  const st = at >= 0 && process.argv[at + 1] ? readLiveState(process.argv[at + 1]) : readLiveState();
  let byId = {};
  try { byId = (await loadMapping()).byId || {}; } catch { /* names fall back to #id */ }
  console.log(renderLiveState(st, { nameOf: id => byId[id]?.name || null }).join('\n'));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main();
