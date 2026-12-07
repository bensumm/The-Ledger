/* pricecard-cache.mjs — the cached price card the context line reads (PLAN-SURFACE-CONTEXT SVX2).
 * `build-price-card.mjs` writes it from a chore; a read never rebuilds it. A cell is one side × placement zone, pooled
 * over price classes (the held-out check found class adds nothing). `base` covers offers placed from the guide era
 * up to the patience change of 2026-12-05, `recent` those placed since; a thin group carries no rate. */
import fs from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const PRICE_CARD = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '.cache', 'price-card.json');
export const CARD_MAX_AGE_H = 72;
export const ZONE_ORDER = ['through-live', 'live-to-band', 'beyond-band'];

/* units: zoned, resolved first offers ({ side, zone, outcome, after, era, itemId }). → cells[] */
export function cardCells(units, { sides, isThin }) {
  const grp = us => (isThin(us) ? null : { n: us.length, rate: us.filter(u => u.outcome === 'done').length / us.length });
  const cells = [];
  for (const side of sides) for (const zone of ZONE_ORDER) {
    const us = units.filter(u => u.side === side && u.zone === zone && u.outcome !== 'pending');
    cells.push({ side, zone, base: grp(us.filter(u => !u.after && u.era === 2)), recent: grp(us.filter(u => u.after)) });
  }
  return cells;
}

export function writeCard(cells, { now = Date.now(), file = PRICE_CARD } = {}) {
  fs.mkdirSync(dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ builtAt: now, cells }));
}

/* → { cells, ageH } | null when missing, unreadable or older than CARD_MAX_AGE_H. */
export function readCard({ now = Date.now(), file = PRICE_CARD } = {}) {
  try {
    const j = JSON.parse(fs.readFileSync(file, 'utf8')), ageH = (now - j.builtAt) / 3600e3;
    return Array.isArray(j.cells) && ageH <= CARD_MAX_AGE_H ? { cells: j.cells, ageH } : null;
  } catch { return null; }
}

/* → { side, zone, cell, shallower } — `cell` null when the card is unavailable; `shallower` is the next zone toward
 * the live price, absent at through-live. */
export function zoneRead(card, side, zone) {
  if (!zone) return null;
  const at = z => (card ? card.cells.find(c => c.side === side && c.zone === z) ?? null : null), i = ZONE_ORDER.indexOf(zone);
  return { side, zone, cell: at(zone), shallower: i > 0 ? at(ZONE_ORDER[i - 1]) : null, unavailable: !card };
}
