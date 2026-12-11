#!/usr/bin/env node
// @does One set conversion: bases, trade state, leg rungs
// @ask "price the conversion for X", "rebid the pieces", "how's my set trade?" => "<recipe or item>"
/* read-conversion.mjs — PLAN-CONVERSIONS CNV2. Never wired into /scan, /positions, watch or the loop (Ben 2026-12-05).
 * Reads fills.json as it sits (sync first): positions.json drops withdrawn pieces. Rungs are reach, not fill. */
import { pathToFileURL } from 'node:url';
import { loadMapping, fetchLatest, fetchTs } from '../lib/market/marketfetch.mjs';
import { open as openArchive } from '../lib/market/archive.mjs';
import { archiveSeries, history1h } from '../lib/market/archive-series.mjs';
import { windowStats, floorCeilingTrack, formatFloorCeiling } from '../../js/windowread.mjs';
import { baseRange, baseToken, BASE_LOOKBACK_DAYS } from './verify-pick.mjs';
import { BLOCKS, frontier, itemBlocks, liveRead, lastHours } from '../lib/market/levelvol.mjs';
import { RECIPES, resolveRecipe, legNet, taxSaved, remainingCeiling } from '../lib/market/conversion.mjs';
import { rungLevels } from './validate-item.mjs';
import { buildUnits, assignZones, priceCard, liveBand, zoneOf, classOf, isThin } from './join-zone-fills.mjs';
import { readOwnBook } from '../lib/reconstruct/offers.mjs';
import { parseArgs, mdTable } from '../lib/render/cli.mjs';
import { REPO_DIR } from '../lib/paths.mjs';
import { tax } from '../../js/money-math.js';
import { grossFromNet } from '../../js/quotecore.js';

export const WINDOW_SEC = 14 * 86400;
const DAY = 86400, fin = Number.isFinite;
const fmt = n => fin(n) ? Math.round(n).toLocaleString('en-US') : '—';
const signed = n => fin(n) ? (n < 0 ? '−' : '+') + fmt(Math.abs(n)) : '—';
const pad = n => String(n).padStart(2, '0');
const when = ts => { const d = new Date(ts * 1000); return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
// Market units per 24h block (both sides, own fills included): today's block and the median, when ≥6 blocks traded.
export function legVolume(raw) {
  const per = (raw || []).map(b => b.rows.reduce((t, r) => t + (r.lowPriceVolume || 0) + (r.highPriceVolume || 0), 0));
  const s = per.filter(v => v > 0).sort((a, b) => a - b);
  return { today: per[0] ?? null, median: s.length >= 6 ? s[s.length >> 1] : null };
}
// The single-item trend read per leg: floor/ceiling track (falling legs read as falling, not cheap) and the 45d base.
export function trendLine(name, series1h, deep, latest) {
  const st = series1h?.length ? windowStats(series1h, { wStart: 0, wEnd: 0 }) : null;
  const track = st ? formatFloorCeiling(floorCeilingTrack(st.days, { forming: st.forming }), fmt) : null;
  const parts = [track, ...baseToken(baseRange(deep, latest))].filter(Boolean);
  return `- ${name}: ${parts.length ? parts.join(' · ') : 'no 1h history'}`;
}
const age = s => s < 3600 ? `${Math.round(s / 60)}m` : s < DAY ? `${(s / 3600).toFixed(1)}h` : `${(s / DAY).toFixed(1)}d`;

// Recipe by key, set name or piece name (case-insensitive); a unique substring also matches.
export function findRecipe(query) {
  const q = String(query || '').trim().toLowerCase(), all = Object.entries(RECIPES);
  const names = r => [r.set, ...r.pieces].map(n => n.toLowerCase());
  const exact = all.filter(([k, r]) => k === q || names(r).includes(q));
  const hits = exact.length ? exact : all.filter(([k, r]) => k.includes(q) || names(r).some(n => n.includes(q)));
  if (hits.length !== 1) throw new Error(`no single recipe matches "${query}" (recipes: ${all.map(([, r]) => r.set).join('; ')})`);
  return { key: hits[0][0], recipe: hits[0][1] };
}

// Per unit: a worth-net sell's spent is already net of tax; otherwise spent is gross.
const sellUnit = e => {
  const u = e.spent / e.filled;
  if (e.worthNet) return { gross: e.taxAmt != null ? (e.spent + e.taxAmt) / e.filled : grossFromNet(u), net: u };
  return { gross: u, net: u - tax(u) };
};

/* The trade in progress. Completed sales walk in time order. Inside an open window a sale of the output form joins the
 * output; of the input form it is a resale when it sells a leg bought in the window (FIFO), else a plain flip. Outside
 * one, a set sale opens a pack trade; a piece sale opens an unpack trade only once a set buy follows it in its window,
 * else it is a plain flip, printed as an unconfirmed sale. With { unpack } (--direction unpack) only piece sales open
 * trades, at once, so the set buy can be priced before it fills. A window runs from its first sale until every input
 * leg holds a completed buy and every output sold, capped at WINDOW_SEC; the last trade counts if it opened within
 * WINDOW_SEC of now. */
function walk(byId, done, inputs, start, cap) {
  const lots = new Map(inputs.map(n => [n, []])), resold = new Set();
  for (const e of done.filter(x => x.ts > start && x.ts <= cap).sort((a, b) => a.ts - b.ts)) {
    const L = lots.get(byId.get(e.itemId));
    if (!L) continue;
    if (e.type === 'buy') for (let i = 0; i < e.filled; i++) L.push({ ts: e.ts, price: e.spent / e.filled });
    else if (e.type === 'sell') { if (L.splice(0, e.filled).length) resold.add(byId.get(e.itemId)); }
    else continue;
    if (inputs.every(n => lots.get(n).length)) return { lots, resold, end: e.ts };
  }
  return { lots, resold, end: null };
}

// A trade closes once every input leg filled AND every output sold: the later of the two; null while still open.
function closedAt(t) {
  const sold = new Set(t.sales.map(e => e.itemId)), all = t.outputs.every(n => sold.has(t.ids[n]));
  return t.w.end != null && all ? Math.max(t.w.end, ...t.sales.map(e => e.ts)) : null;
}

function scan(recipe, ids, events, nowSec, unpack) {
  const byId = new Map(Object.entries(ids).map(([n, id]) => [id, n]));
  const done = (events || []).filter(e => e && e.state === 'complete' && byId.has(e.itemId) && e.filled > 0 && e.ts <= nowSec);
  const formOf = e => byId.get(e.itemId) === recipe.set ? 'set' : 'pieces';
  let t = null, pending = null;
  for (const e of done.filter(x => x.type === 'sell' && x.ts >= nowSec - 2 * WINDOW_SEC).sort((a, b) => a.ts - b.ts)) {
    const closed = t && closedAt(t), inWindow = t && e.ts <= t.start + WINDOW_SEC && !(closed != null && closed < e.ts);
    if (inWindow && formOf(e) === t.output) { if (!t.sales.some(s => byId.get(s.itemId) === byId.get(e.itemId))) t.sales.push(e); continue; }
    if (inWindow) continue;
    const direction = formOf(e) === 'set' ? 'pack' : 'unpack', inputs = direction === 'pack' ? recipe.pieces : [recipe.set];
    const cap = Math.min(nowSec, e.ts + WINDOW_SEC);
    if (unpack && direction === 'pack') continue;
    if (!unpack && direction === 'unpack' && !done.some(x => x.type === 'buy' && x.itemId === ids[recipe.set] && x.ts > e.ts && x.ts <= cap)) { pending = e; continue; }
    t = { direction, output: formOf(e), inputs, outputs: direction === 'pack' ? [recipe.set] : recipe.pieces, ids, start: e.ts, sales: [e], w: walk(byId, done, inputs, e.ts, cap) };
  }
  if (t && t.start < nowSec - WINDOW_SEC) t = null;
  if (pending && (pending.ts < nowSec - WINDOW_SEC || (t && pending.ts < t.start))) pending = null;
  return { t, pending, byId };
}

// The latest piece sale no set buy has confirmed (newer than any trade shown), or null.
export function unconfirmedSale(recipe, ids, events, nowSec) {
  const { pending, byId } = scan(recipe, ids, events, nowSec, false);
  return pending ? { name: byId.get(pending.itemId), ts: pending.ts, ...sellUnit(pending) } : null;
}

export function tradeState(recipe, ids, events, nowSec, { unpack = false } = {}) {
  const { t, byId } = scan(recipe, ids, events, nowSec, unpack);
  if (!t) return null;
  const outputs = t.outputs, end = closedAt(t);
  const sales = t.sales.map(e => ({ name: byId.get(e.itemId), ts: e.ts, ...sellUnit(e) }));
  const filled = t.inputs.filter(n => t.w.lots.get(n).length).map(n => ({ name: n, qty: 1, ...t.w.lots.get(n)[0] }));
  const saleNet = sales.reduce((s, x) => s + x.net, 0), c = remainingCeiling(recipe, { saleNet, filled, direction: t.direction });
  const salesMissing = outputs.filter(n => !sales.some(s => s.name === n));
  return { direction: t.direction, sales, salesMissing, start: t.start, end, filled, resold: [...t.w.resold],
    open: c.open, saleNet, ceiling: c.ceiling, realised: end != null ? c.ceiling : null };
}

// The earliest placement of the offer resting in this slot: a relog re-logs `placed` at the same price with no terminal between.
export function restingSince(events, offer) {
  const slot = (events || []).filter(e => e && e.slot === offer.slot && (e.type === 'buy' || e.type === 'sell')).sort((a, b) => a.ts - b.ts);
  let since = null;
  for (let i = slot.length - 1; i >= 0; i--) {
    const e = slot[i];
    if (e.itemId !== offer.itemId || e.type !== offer.side || e.price !== offer.price || e.state === 'cancelled' || e.state === 'complete') break;
    if (e.state === 'placed') since = e.ts;
  }
  return since ?? (fin(offer.placedTs) ? Math.floor(offer.placedTs / 1000) : null);
}

export function openLegs(state, ids, offers, events, nowSec) {
  return state.open.map(name => {
    const o = (offers || []).find(x => x && x.itemId === ids[name] && x.side === 'buy');
    const since = o ? restingSince(events, o) : null;
    return { name, bid: o?.price ?? null, ageSec: since != null ? nowSec - since : null };
  });
}

// The EPC1 cell for one rung (zone from the live/band read at now; no print within 1h → no zone), plus the era-2 rate of
// the same units; card.zoned = the zoned units priceCard read.
export function rungRate(card, side, price, lb) {
  if (!card || !lb) return { zone: null, rate: null };
  const cls = classOf(price), zone = zoneOf(side, price, lb.live, lb.band), c = card.cells.find(x => x.cls === cls && x.side === side && x.zone === zone);
  const src = (card.zoned || []).filter(u => !u.after && u.outcome !== 'pending' && u.side === side && u.zone === zone && (c?.source === 'pooled' || u.cls === cls));
  const e2 = src.filter(u => u.era === 2);
  return { zone, rate: c?.rate ?? null, source: c?.source ?? null, n: c?.srcN ?? 0,
    era2: { n: e2.length, rate: e2.length ? e2.filter(u => u.outcome === 'done').length / e2.length : null, thin: isThin(e2) } };
}
const pct = x => x == null ? '—' : `${Math.round(100 * x)}%`;
export const rateText = r => r.rate == null ? '—'
  : `${pct(r.rate)}${r.source === 'pooled' ? ' side-pooled' : ''}${r.era2 ? ` · era 2 ${pct(r.era2.rate)} (n ${r.era2.n}${r.era2.thin ? ', thin' : ''})` : ''}`;

// otherOpen: the direction of a live trade the --direction flag hid.
export function renderState(st, legs, nowSec, pending = null, { direction = null, otherOpen = null } = {}) {
  const note = pending ? [`piece sale ${pending.name} @ ${fmt(pending.gross)}: a flip unless a set buy follows (--direction unpack to price the set buy)`] : [];
  if (!st) return [`no ${direction ? direction + ' ' : ''}trade in progress${otherOpen ? ` (a ${otherOpen} trade is open: drop --direction)` : ' (no sale in the last 14 days opens one)'}`, ...note];
  const out = [...note, `direction ${st.direction} · window ${when(st.start)} → ${st.end != null ? when(st.end) : `open (${age(nowSec - st.start)} of 14d)`}`];
  for (const s of st.sales) out.push(`- sold ${s.name} @ ${fmt(s.gross)} at ${when(s.ts)} → net ${fmt(s.net)}`);
  for (const n of st.salesMissing) out.push(`- not sold yet: ${n} (sale net incomplete; the ceiling below excludes it)`);
  for (const f of st.filled) out.push(`- filled ${f.name} @ ${fmt(f.price)} at ${when(f.ts)}`);
  for (const n of st.resold) out.push(`- resold in the window: ${n} (not counted as a filled leg)`);
  for (const l of legs) out.push(`- open ${l.name}: ${l.bid != null ? `bid ${fmt(l.bid)} resting ${l.ageSec != null ? age(l.ageSec) : '—'}` : 'no live bid'}`);
  if (st.realised != null) out.push(`realised net ${signed(st.realised)} (every leg filled)`);
  else if (!st.open.length) out.push(`every input filled; net so far ${signed(st.ceiling)} until ${st.salesMissing.join(' + ')} sell`);
  else {
    out.push(`remaining ceiling ${fmt(st.ceiling)} for ${st.open.join(' + ')} (net ≥ 0 at or under it)`);
    const bids = legs.filter(l => l.bid != null);
    if (bids.length === legs.length && legs.length) out.push(`at the resting bids: net ${signed(st.ceiling - bids.reduce((s, l) => s + l.bid, 0))} (planned)`);
  }
  return out;
}

const RUNGS = { buy: [['every block', 'everyDay'], ['~75% blocks', 'q75'], ['~50% blocks', 'q50']], sell: [['every block', 'everyDay'], ['~75% blocks', 'q75'], ['~50% blocks', 'q50'], ['recent 3 ~50%', 'recent50']] };
export function ladderRows(name, side, lv, extra, rateAt) {
  const rows = [...extra, ...RUNGS[side].map(([k, f]) => [k, lv[side === 'buy' ? 'bid' : 'ask'][f]])].filter(([, p]) => fin(p));
  return rows.map(([k, p]) => { const r = rateAt(side, p); return [name, side, k, fmt(p), r.zone ?? '— (no print ≤1h)', rateText(r)]; });
}

function parseCli(argv) {
  const A = parseArgs(argv), q = argv.find((a, i) => !a.startsWith('--') && (i === 0 || !argv[i - 1].startsWith('--')));
  if (!q || (A.direction && !['pack', 'unpack'].includes(A.direction))) return null;
  return { q, direction: A.direction ?? null };
}

async function main() {
  const o = parseCli(process.argv.slice(2));
  if (!o) { console.error('usage: node pipeline/commands/read-conversion.mjs "<recipe or item>" [--direction pack|unpack]'); process.exit(1); }
  const { recipe } = findRecipe(o.q), map = await loadMapping(), ids = resolveRecipe(recipe, map), names = [recipe.set, ...recipe.pieces];
  const nowSec = Math.floor(Date.now() / 1000), endSec = Math.floor(nowSec / 300) * 300, { offers, events } = readOwnBook(REPO_DIR);
  let archive = null;
  try { archive = openArchive(undefined, { readonly: true }); } catch {}
  const or = p => p.catch(() => null);
  const legs = await Promise.all(names.map(async n => {
    const id = ids[n], [latest, live5m, series1h] = await Promise.all([or(fetchLatest(id)), or(fetchTs(id, '5m')), or(fetchTs(id, '1h'))]);
    const arch5m = archive ? archiveSeries(archive, id, '5m', { from: endSec - (BLOCKS + 1) * DAY, to: endSec }) : [];
    const b = itemBlocks({ arch5m, live5m: live5m || [], events, itemId: id, endSec }), fr = frontier(b.blocks, 1);
    const recent = lastHours(b.blocks[0].rows, endSec), blocks = b.blocks;
    const rd = { bid: liveRead({ side: 'bid', level: fr.bid, net: fr.net, recent, blocks, urgent: true }), ask: liveRead({ side: 'ask', level: fr.ask, net: fr.net, recent, blocks, label: 'frontier ask' }) };
    const deep = archive && series1h ? history1h(archive, id, series1h, { days: BASE_LOOKBACK_DAYS + 1 }) : null;
    return { n, id, fr, rd, vol: legVolume(b.raw), trend: trendLine(n, series1h, deep, latest), limit: map.byId[id]?.limit ?? null, lv: rungLevels(b.raw), lb: { buy: liveBand(b.m5, 'buy', endSec), sell: liveBand(b.m5, 'sell', endSec) },
      price: { id, instabuy: latest?.high ?? null, instasell: latest?.low ?? null, frontierBid: rd.bid.price, frontierAsk: rd.ask.price } };
  }));
  const prices = Object.fromEntries(legs.map(l => [l.n, l.price]));
  const out = [`## ${recipe.set} ⇄ ${recipe.pieces.join(' + ')} · size 1 per leg`,
    'pack = buy the pieces, sell the set; unpack = the reverse. Pack/unpack at the GE clerk is assumed free and instant (a game fact the repo cannot confirm).', '',
    mdTable(['Leg', 'Instabuy', 'Instasell', 'Frontier bid', 'Frontier ask', '4h read (bid; ask)', 'Market units 24h (8d median)', '4h limit'], legs.map(l => [l.n, fmt(l.price.instabuy), fmt(l.price.instasell), fmt(l.fr.bid), fmt(l.fr.ask), [l.rd.bid, l.rd.ask].map(r => r.token || (r.state === 'unknown' ? 'under 3 prints in 4h' : 'in range')).join('; '), `${fmt(l.vol.today)} (${fmt(l.vol.median)})`, fmt(l.limit)])), '',
    '### Leg trends (on a falling floor or a ↘ base, a leg under its frontier is no discount)', ...legs.map(l => l.trend), '',
    mdTable(['Basis', 'Pack net', 'Unpack net'], [['instant (certain downside)', 'instant'], ['live edge', 'liveEdge'], [`frontier (k 6/${BLOCKS}), read against the last 4h: a moved or urgent leg at its confident rung`, 'frontier']]
      .map(([k, b]) => [k, ...['pack', 'unpack'].map(d => signed(legNet(recipe, prices, { direction: d, basis: b })?.net))]))];
  const ts = taxSaved(recipe, prices);
  out.push(`tax saved (counterfactual: pieces sold one by one at instasell vs the set's capped tax; never in a net): ${fmt(ts)}`);

  const unpack = o.direction === 'unpack', st = tradeState(recipe, ids, events, nowSec, { unpack }), open = st ? openLegs(st, ids, offers, events, nowSec) : [];
  out.push('', '### Trade in progress (fills.json events)', ...renderState(st, open, nowSec, unpack ? null : unconfirmedSale(recipe, ids, events, nowSec),
    { direction: unpack ? 'unpack' : null, otherOpen: unpack && !st ? tradeState(recipe, ids, events, nowSec)?.direction ?? null : null }));

  let card = null;
  if (archive) {
    const z = assignZones(buildUnits(events, nowSec).units, events, (id, from, to) => archiveSeries(archive, id, '5m', { from, to }));
    card = { ...priceCard(z.units, { ci: false }), zoned: z.units };
  }
  const dir = o.direction ?? st?.direction ?? 'pack', buyNames = dir === 'pack' ? recipe.pieces : [recipe.set];
  const done = new Set(st?.direction === dir ? [...st.filled, ...st.sales].map(f => f.name) : []);
  const rows = legs.flatMap(l => {
    const side = buyNames.includes(l.n) ? 'buy' : 'sell';
    if (done.has(l.n)) return [];
    const bid = open.find(x => x.name === l.n && x.bid != null);
    return ladderRows(l.n, side, l.lv, bid && side === 'buy' ? [['your bid', bid.bid]] : [], (s, p) => rungRate(card, s, p, l.lb[s]));
  });
  out.push('', `### Leg ladders (${dir}; filled and sold legs omitted; rolling-block rungs; the last column is OUR OWN first offers' completion ≤24h by class × side × zone, not the leg's market volume)`,
    mdTable(['Leg', 'Side', 'Rung', 'Price', 'Zone now', 'Own offers filled ≤24h (EPC1)'], rows),
    card ? 'EPC1 rates pool every item of the class (set legs are large); legs are not independent of each other or of the market, so no P(all legs) is printed.' : 'no 5m archive: no EPC1 rates.');
  console.log(out.join('\n'));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
