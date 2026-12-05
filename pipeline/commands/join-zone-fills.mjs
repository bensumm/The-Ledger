#!/usr/bin/env node
// @does EPL4 price card: first-offer 24h completion by class, side and placement zone
// @ask "how often do my bids fill by zone?", "the price card" => [--json path]
// @read pulls fail; read both eras
/* join-zone-fills.mjs — EPL4 EPC1 (plans/PLAN-ENTRY-PLACEMENT.md), read-only over fills.json and the 5m archive.
 * Unit: a non-manual campaign's FIRST offer, stitched to cancel-and-re-place successors at the SAME price (a relist, not a
 * pull). Success: the chain completes within HORIZON of the first placement; a cancel or a different-price re-place fails it.
 * Zone at placement, own fills subtracted, a print needing ≥ 1 unit on the side: a buy reads live = the last avgLow print
 * within 1h and band = the 2h avgLow minimum, a sell avgHigh and the 2h maximum; a tie takes the shallower zone.
 * A cell under MIN_N units on MIN_ITEMS items takes its side × zone pooled over classes; still thin → no rate.
 * Offers placed from BEHAVIOUR_TS (bids left resting longer) print as their own group, never pooled. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as archive from '../lib/market/archive.mjs';
import { archiveSeries } from '../lib/market/archive-series.mjs';
import { ownFillDeltas, subtractOwn } from '../lib/market/levelvol.mjs';
import { reconstructCampaigns, campaignBase } from '../lib/reconstruct/campaigns.mjs';
import { isBigTicketUnit } from '../../js/quotecore.js';
import { parseArgs } from '../lib/render/cli.mjs';

const H = 3600, DAY = 86400, GRAIN = 300, fin = Number.isFinite;
export const HORIZON = DAY, T_FLOOR = GRAIN, LIVE_S = H, BAND_S = 2 * H, MIN_N = 15, MIN_ITEMS = 8, B = 2000, SEED = 4404;
export const CHURN_GP = 100_000;
export const ERA2_TS = Date.UTC(2026, 8, 30, 8) / 1000;
export const BEHAVIOUR_TS = Date.UTC(2026, 11, 5, 8) / 1000;
export const CLASSES = ['churn', 'mid', 'large'], SIDES = ['buy', 'sell'], ZONES = ['through-live', 'live-to-band', 'beyond-band'];

export const eraOf = ts => (ts < ERA2_TS ? 1 : 2);
export const classOf = price => (price < CHURN_GP ? 'churn' : isBigTicketUnit(price) ? 'large' : 'mid');
const median = xs => {
  const s = xs.filter(fin).sort((a, b) => a - b), m = s.length >> 1;
  return !s.length ? null : s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export function zoneOf(side, price, live, band) {
  if (side === 'buy') return price >= live ? ZONES[0] : price >= band ? ZONES[1] : ZONES[2];
  return price <= live ? ZONES[0] : price <= band ? ZONES[1] : ZONES[2];
}

// m5 rows before `end` (own fills already subtracted) → { live, band } or null when no print within LIVE_S.
export function liveBand(m5, side, end) {
  const px = side === 'buy' ? 'avgLowPrice' : 'avgHighPrice', vol = side === 'buy' ? 'lowPriceVolume' : 'highPriceVolume';
  const prints = m5.filter(b => b.timestamp >= end - BAND_S && b.timestamp < end && fin(b[px]) && (b[vol] || 0) > 0).sort((a, b) => a.timestamp - b.timestamp);
  const last = prints[prints.length - 1];
  if (!last || last.timestamp < end - LIVE_S) return null;
  const ps = prints.map(b => b[px]);
  return { live: last[px], band: side === 'buy' ? Math.min(...ps) : Math.max(...ps) };
}

// First offer → outcome: 'done' | 'fail' | 'pending' | 'unseen' (no terminal, slot reused).
export function outcomeOf(first, slotReused, nowSec) {
  const dur = (first.tsClose ?? nowSec) - first.tsOpen;
  if (first.state === 'complete') return { outcome: dur <= HORIZON ? 'done' : 'fail', ttc: dur, tEnd: dur, completed: true };
  if (first.state === 'cancelled') return { outcome: 'fail', ttc: null, tEnd: dur, completed: false };
  if (slotReused) return { outcome: 'unseen' };
  const age = nowSec - first.tsOpen;
  return { outcome: age >= HORIZON ? 'fail' : 'pending', ttc: null, tEnd: age, completed: false };
}

// The leading run of a campaign's offers at the first price, each predecessor cancelled (grouping already bounds the gap).
export function samePriceChain(offers) {
  let k = 1;
  while (k < offers.length && offers[k].price === offers[0].price && offers[k - 1].state === 'cancelled') k++;
  return offers.slice(0, k);
}

export function buildUnits(events, nowSec) {
  const { campaigns, offers } = reconstructCampaigns(events), units = [], drop = { manual: 0, noPrice: 0, noTerminal: 0 };
  let stitched = 0;
  for (const c of campaigns) {
    if (campaignBase(c).manual) { drop.manual++; continue; }
    const first = c.offers[0];
    if (!(first.price > 0)) { drop.noPrice++; continue; }
    const chain = samePriceChain(c.offers), end = chain[chain.length - 1];
    const o = outcomeOf({ tsOpen: first.tsOpen, tsClose: end.tsClose, state: end.state }, offers.some(x => x.slot === end.slot && x.tsOpen > end.tsOpen), nowSec);
    if (o.outcome === 'unseen') { drop.noTerminal++; continue; }
    units.push({ itemId: c.itemId, side: c.type, price: first.price, tsOpen: first.tsOpen, era: eraOf(first.tsOpen),
      after: first.tsOpen >= BEHAVIOUR_TS, cls: classOf(first.price), relisted: chain.length > 1, ...o });
    if (chain.length > 1) stitched++;
  }
  return { units, drop, campaigns: campaigns.length, stitched };
}

export function assignZones(units, events, readSeries) {
  const byItem = new Map(), out = [];
  let noPrint = 0;
  for (const u of units) (byItem.get(u.itemId) ?? byItem.set(u.itemId, []).get(u.itemId)).push(u);
  for (const [id, us] of byItem) {
    const ends = us.map(u => Math.floor(u.tsOpen / GRAIN) * GRAIN);
    const series = readSeries(id, Math.min(...ends) - BAND_S, Math.max(...ends));
    const own = { buy: ownFillDeltas(id, events, 'buy'), sell: ownFillDeltas(id, events, 'sell') };
    us.forEach((u, i) => {
      const end = ends[i], inWin = o => o.at >= end - BAND_S && o.at < end;
      const m5 = subtractOwn(series.filter(b => b.timestamp >= end - BAND_S && b.timestamp < end), { buy: own.buy.filter(inWin), sell: own.sell.filter(inWin) });
      const lb = liveBand(m5, u.side, end);
      if (!lb) { noPrint++; return; }
      out.push({ ...u, ...lb, zone: zoneOf(u.side, u.price, lb.live, lb.band) });
    });
  }
  return { units: out, noPrint };
}

const nItems = us => new Set(us.map(u => u.itemId)).size;
const rate = us => (us.length ? us.filter(u => u.outcome === 'done').length / us.length : null);
export const isThin = us => us.length < MIN_N || nItems(us) < MIN_ITEMS;

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
// Item-cluster bootstrap 95% interval of the completion rate.
export function clusterCI(us) {
  const g = new Map();
  for (const u of us) { const x = g.get(u.itemId) ?? g.set(u.itemId, { d: 0, n: 0 }).get(u.itemId); x.n++; if (u.outcome === 'done') x.d++; }
  const items = [...g.values()], rand = mulberry32(SEED), out = [];
  if (!items.length) return null;
  for (let b = 0; b < B; b++) { let d = 0, n = 0; for (let k = 0; k < items.length; k++) { const x = items[Math.floor(rand() * items.length)]; d += x.d; n += x.n; } out.push(d / n); }
  out.sort((a, b) => a - b);
  return [out[Math.floor(0.025 * B)], out[Math.ceil(0.975 * B) - 1]];
}

export function stats(us, { ci = true } = {}) {
  const ttc = median(us.filter(u => u.outcome === 'done').map(u => u.ttc));
  return { n: us.length, items: nItems(us), rate: rate(us), t: ttc == null ? null : Math.max(T_FLOOR, ttc),
    censored: us.length ? us.filter(u => !u.completed && u.tEnd < HORIZON).length / us.length : null,
    ci: ci ? clusterCI(us) : null, eras: Object.fromEntries([1, 2].map(e => { const s = us.filter(u => u.era === e); return [e, { n: s.length, rate: rate(s) }]; })) };
}

// The table EPC2 and EPC3 read: zoned, resolved units placed before BEHAVIOUR_TS; per cell its own stats or the fallback's.
export function priceCard(units, { ci = true } = {}) {
  const use = units.filter(u => !u.after && u.outcome !== 'pending'), cells = [];
  let excluded = 0;
  for (const side of SIDES) for (const zone of ZONES) {
    const pooled = use.filter(u => u.side === side && u.zone === zone), pooledThin = isThin(pooled);
    for (const cls of CLASSES) {
      const own = pooled.filter(u => u.cls === cls), thin = isThin(own), source = !thin ? 'cell' : !pooledThin ? 'pooled' : null;
      if (!source) excluded += own.length;
      const s = source ? stats(source === 'cell' ? own : pooled, { ci }) : { rate: null, t: null };
      cells.push({ ...s, cls, side, zone, n: own.length, items: nItems(own), thin, source, srcN: s.n ?? 0 });
    }
  }
  return { cells, excluded, units: use.length };
}

// @test-only: EPC3 (SZF6b2) imports it; the floor and fallback apply after the item is removed
export const priceCardLoo = (units, itemId) => priceCard(units.filter(u => u.itemId !== itemId), { ci: false });

// Per era: side pooled over classes (decides), and class × side where both cells clear the floor in that era (descriptive).
export function ordering(units) {
  const use = units.filter(u => !u.after && u.outcome !== 'pending'), out = [];
  for (const era of [1, 2]) for (const side of SIDES) for (const cls of [null, ...CLASSES]) {
    const set = use.filter(u => u.era === era && u.side === side && (cls == null || u.cls === cls));
    const z = ZONES.map(zone => set.filter(u => u.zone === zone)).map((s, i) => ({ zone: ZONES[i], n: s.length, rate: rate(s), ok: cls == null ? s.length > 0 : !isThin(s) }));
    for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) {
      if (z[i].ok && z[j].ok && z[i].rate < z[j].rate) out.push({ era, side, cls, decides: cls == null, shallow: z[i], deep: z[j] });
    }
  }
  return out;
}

// Offers from BEHAVIOUR_TS: descriptive counts by side × zone, never a rate input.
export function recentGroup(units) {
  const rows = [];
  for (const side of SIDES) for (const zone of ZONES) {
    const s = units.filter(u => u.after && u.side === side && u.zone === zone);
    if (s.length) rows.push({ side, zone, n: s.length, done: s.filter(u => u.outcome === 'done').length, fail: s.filter(u => u.outcome === 'fail').length, pending: s.filter(u => u.outcome === 'pending').length });
  }
  return rows;
}

const pct = x => (x == null ? '—' : `${Math.round(100 * x)}%`);
const dur = s => (s == null ? '—' : s < H ? `${Math.round(s / 60)}m` : `${(s / H).toFixed(1)}h`);
export function render(r) {
  const out = ['| Class | Side | Zone | n (items) | Completes ≤24h | 95% CI | Era 1 | Era 2 | Censored | t |', '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |'];
  for (const c of r.card.cells) {
    const head = `| ${c.cls} | ${c.side} | ${c.zone} | ${c.n} (${c.items}) |`;
    if (!c.source) { out.push(`${head} thin, side pooled thin too: no rate | — | — | — | — | — |`); continue; }
    const tag = c.source === 'pooled' ? ` thin → side pooled (n ${c.srcN})` : '';
    out.push(`${head} ${pct(c.rate)}${tag} | ${c.ci ? `${pct(c.ci[0])}–${pct(c.ci[1])}` : '—'} | ${pct(c.eras[1].rate)} (${c.eras[1].n}) | ${pct(c.eras[2].rate)} (${c.eras[2].n}) | ${pct(c.censored)} | ${dur(c.t)} |`);
  }
  const d = r.drop, lines = [`campaigns ${r.campaigns} · same-price relists stitched ${r.stitched} · manual ${d.manual} · no price ${d.noPrice} · no terminal event (slot reused) ${d.noTerminal} · no print within 1h ${d.noPrint} · unresolved (open under 24h) ${d.pending} · from the behaviour boundary ${d.after} · rate units ${r.card.units} · in no-rate cells ${r.card.excluded}`, '', ...out, ''];
  const dec = r.ordering.filter(o => o.decides), desc = r.ordering.filter(o => !o.decides), fmt = o => `era ${o.era} ${o.side}${o.cls ? ` ${o.cls}` : ''}: ${o.shallow.zone} ${pct(o.shallow.rate)} (${o.shallow.n}) < ${o.deep.zone} ${pct(o.deep.rate)} (${o.deep.n})`;
  for (const era of [1, 2]) { const rev = dec.filter(o => o.era === era); lines.push(`ORDERING era ${era}: ${rev.length ? `REVERSED — ${rev.map(fmt).join('; ')}` : 'holds (shallower completes more, side pooled over classes)'}`); }
  if (desc.length) lines.push(`descriptive class reversals: ${desc.map(fmt).join('; ')}`);
  lines.push('', `From ${new Date(BEHAVIOUR_TS * 1000).toISOString().slice(0, 10)} (bids rest longer; descriptive, never pooled):`);
  lines.push(...(r.recent.length ? r.recent.map(x => `- ${x.side} ${x.zone}: ${x.n} offers · completed ≤24h ${x.done} · failed ${x.fail} · open ${x.pending}`) : ['- none yet']));
  lines.push('', 'Era 2 crude rates were seen by the plan review: PRIOR LOOK. Rates are Ben\'s own placements only.');
  return lines;
}

export function run({ events, readSeries, nowSec }) {
  const b = buildUnits(events, nowSec), z = assignZones(b.units, events, readSeries);
  const r = { campaigns: b.campaigns, stitched: b.stitched, card: priceCard(z.units), ordering: ordering(z.units), recent: recentGroup(z.units),
    drop: { ...b.drop, noPrint: z.noPrint, pending: z.units.filter(u => !u.after && u.outcome === 'pending').length, after: z.units.filter(u => u.after).length } };
  return { ...r, lines: render(r) };
}

async function main() {
  const args = parseArgs(process.argv.slice(2)), ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  const ar = archive.open(args.db, { readonly: true });
  const events = JSON.parse(fs.readFileSync(args.fills ?? path.join(ROOT, 'fills.json'), 'utf8')).events || [];
  const r = run({ events, nowSec: Math.floor(Date.now() / 1000), readSeries: (id, from, to) => archiveSeries(ar, id, '5m', { from, to }) });
  console.log(['EPL4 EPC1 — first-offer completion within 24h by placement zone', ...r.lines].join('\n'));
  if (args.json) fs.writeFileSync(args.json, JSON.stringify({ card: r.card, ordering: r.ordering, recent: r.recent, drop: r.drop }, null, 2));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
