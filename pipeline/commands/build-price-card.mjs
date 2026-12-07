#!/usr/bin/env node
// @does Rebuild the cached price card the context line reads; the sync runs it when due
/* build-price-card.mjs — writes pipeline/.cache/price-card.json (PLAN-SURFACE-CONTEXT SVX2). Read-only over fills.json
 * and the 5m archive; the units and zones are join-zone-fills.mjs's own (`buildUnits`, `assignZones`). Run by
 * `runChores` (pipeline/lib/config/chores.mjs), detached; by hand it prints the cells.
 *
 *   node pipeline/commands/build-price-card.mjs */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as archive from '../lib/market/archive.mjs';
import { archiveSeries } from '../lib/market/archive-series.mjs';
import { buildUnits, assignZones, isThin, SIDES, liveBand, zoneOf } from './join-zone-fills.mjs';
import { cardCells, writeCard, zoneRead, PRICE_CARD } from '../lib/market/pricecard-cache.mjs';

/* The card's read for an offer at `price` now, off an in-hand 5m series; null without a print inside the last hour. */
export function zoneAt(card, side, price, ts5m, nowMs = Date.now()) {
  const lb = price > 0 && ts5m ? liveBand(ts5m, side, Math.floor(nowMs / 3e5) * 300) : null;
  return lb ? zoneRead(card, side, zoneOf(side, price, lb.live, lb.band)) : null;
}

function main() {
  const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  const ar = archive.open(undefined, { readonly: true });
  const events = JSON.parse(fs.readFileSync(path.join(ROOT, 'fills.json'), 'utf8')).events || [];
  const zoned = assignZones(buildUnits(events, Math.floor(Date.now() / 1000)).units, events, (id, from, to) => archiveSeries(ar, id, '5m', { from, to })).units;
  const cells = cardCells(zoned, { sides: SIDES, isThin });
  writeCard(cells);
  const g = x => (x ? `${Math.round(x.rate * 100)}% of ${x.n}` : 'thin');
  for (const c of cells) console.log(`${c.side.padEnd(4)} ${c.zone.padEnd(13)} to 12-04: ${g(c.base)} · since 12-05: ${g(c.recent)}`);
  console.log(`→ ${path.relative(ROOT, PRICE_CARD)}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
