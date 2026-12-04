#!/usr/bin/env node
/* own-offer-print-join.mjs — PLAN-BIG-TICKET BT22's descriptive counter: how often a logged live print (every suggestions
 * ledger month, watch/quote/screen rows) equals Ben's own offer resting on that item, fill-backed or not. Own offer episodes are
 * rebuilt from fills.json by GE slot (collapseOffers); the flag is the shipped ownOfferPrint, run at each row's ts.
 * Read-only; removable per this directory's README (nothing imports it, it writes nothing).
 *
 *   node pipeline/experiments/own-offer-print-join.mjs [--json]
 *
 * Limits: an episode's end is its terminal row, else the slot's next episode; an offer the logger never saw (a phone
 * offer, a restart-blind slot) is invisible, so a no-fill flag can also be a fill the logger missed.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { REPO_DIR } from '../lib/paths.mjs';
import { collapseOffers, dedupeSnapshots } from '../lib/reconstruct/reconstruct.mjs';
import { ownOfferPrint } from '../lib/thesis/ownfill.mjs';
import { readSuggestionLines } from '../lib/render/suggestlog.mjs';

const SCRIPTS = ['watch', 'quote', 'screen'];
const SIDES = [['bid', 'buy', 'quickBuy'], ['ask', 'sell', 'quickSell']];

function episodesWithEnd(events) {
  const eps = collapseOffers(dedupeSnapshots(events)).filter(o => o.type === 'buy' || o.type === 'sell');
  const bySlot = new Map();
  for (const o of eps) (bySlot.get(o.slot) || bySlot.set(o.slot, []).get(o.slot)).push(o);
  for (const list of bySlot.values()) list.forEach((o, i) => { o.tsEnd = o.done ? o.tsClose : (list[i + 1] ? list[i + 1].tsOpen : Infinity); });
  return eps;
}

function joinRows(rows, events) {
  const eps = episodesWithEnd(events), byItem = new Map(), evByItem = new Map();
  for (const o of eps) (byItem.get(o.itemId) || byItem.set(o.itemId, []).get(o.itemId)).push(o);
  for (const e of events) (evByItem.get(e.itemId) || evByItem.set(e.itemId, []).get(e.itemId)).push(e);
  const tally = {};
  for (const r of rows) {
    const resting = (byItem.get(r.itemId) || []).filter(o => o.tsOpen <= r.ts && r.ts < o.tsEnd);
    const offers = resting.map(o => ({ side: o.type, itemId: o.itemId, price: o.price }));
    const flag = ownOfferPrint(r.itemId, { low: r.quickBuy ?? null, high: r.quickSell ?? null }, { offers, events: evByItem.get(r.itemId) || [] }, r.ts * 1000);
    for (const [side, offerSide, px] of SIDES) {
      if (r[px] == null) continue;
      const hasOffer = offers.some(o => o.side === offerSide), f = flag && flag[side];
      if (!hasOffer && !f) continue;
      const t = tally[`${r.script} ${side}`] ||= { rowsWithOwnOffer: 0, flagged: 0, fillBacked: 0, noFill: 0 };
      if (hasOffer) t.rowsWithOwnOffer++;
      if (!f) continue;
      t.flagged++;
      if (f.fillBacked) t.fillBacked++; else t.noFill++;
    }
  }
  return tally;
}

function main() {
  const rows = readSuggestionLines()
    .map(l => { try { return JSON.parse(l); } catch { return null; } })
    .filter(r => r && SCRIPTS.includes(r.script) && r.itemId != null && Number.isFinite(r.ts));
  const events = JSON.parse(fs.readFileSync(path.join(REPO_DIR, 'fills.json'), 'utf8')).events || [];
  const tally = joinRows(rows, events);
  if (process.argv.includes('--json')) { console.log(JSON.stringify(tally, null, 1)); return; }
  const day = ts => new Date(ts * 1000).toLocaleDateString('en-CA');
  console.log(`${rows.length} logged rows (${SCRIPTS.join('/')}), ${rows.length ? `${day(rows.reduce((m, r) => Math.min(m, r.ts), Infinity))} → ${day(rows.reduce((m, r) => Math.max(m, r.ts), 0))}` : '—'}`);
  console.log('script side | rows with an own offer resting | live = resting own price | fill-backed | no own fill');
  for (const [k, t] of Object.entries(tally).sort()) console.log(`${k.padEnd(11)} | ${t.rowsWithOwnOffer} | ${t.flagged} | ${t.fillBacked} | ${t.noFill}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
