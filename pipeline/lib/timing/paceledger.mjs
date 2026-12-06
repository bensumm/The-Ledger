/* paceledger.mjs — PLAN-BIG-TICKET PX5, the forward pace ledger. watch-positions.mjs appends one row per held ask
 * per pass to pipeline/.cache/pace-ledger.jsonl (gitignored, machine-local). Inputs only, logged before the outcome
 * exists, so it is a forward test by construction; k, bands, the read and the outcome (from fills.json) are computed
 * offline by pipeline/experiments/pace-ledger-join.mjs. Nothing is printed and a write failure never breaks a pass.
 * It stays until PLAN-BIG-TICKET BT20's `fresh-gap-scaled` entry decides, even if PX1 closes the exit-pace plan.
 *
 * Row: { ts (unix s), itemId, slot, ask, qty, filled, placedTs (ms, log), avgCost, be, live:{high,low,highAgeMin,
 * lowAgeMin}, askOverLive (ask − live high, gp), sides5m:{spanMin,hiPrints,loPrints} (the held 5m series' span and
 * per-side bucket counts: BT20's side gap = span ÷ that side's prints), hour (local), todayHigh (max 5m avgHigh since local midnight; null = no bucket),
 * printedToday (todayHigh ≥ ask, or a live high ≥ ask printed today), ownOffers:[{side,price,qty,filled,placedTs}] }.
 * ownOffers is every resting own offer on the item in the LOCAL RuneLite log (PLAN-BIG-TICKET BT22's join computes its
 * flag from it): a phone offer or a restart-blind slot is missing, and a restart-blind held ask writes no row.
 *
 * episodes/outcomeOf are the offline join's (experiments/pace-ledger-join.mjs); kept here so the experiment stays
 * removable. One episode = itemId + slot + ask + placedTs. Outcome: the first terminal sell on that slot, item and
 * price at or after the episode's first row: 'sold' (complete) or 'cancelled' (any filled count), else 'resting'. */
import fs from 'node:fs';
import path from 'node:path';
import { REPO_DIR } from '../paths.mjs';

export const PACE_LEDGER = path.join(REPO_DIR, 'pipeline', '.cache', 'pace-ledger.jsonl');
const fin = Number.isFinite;
const r1 = n => fin(n) ? Math.round(n * 10) / 10 : null;

// held: watch-positions items ({ id, row, be, avgCost, ts5m, latest }); offers: raw active log rows (state, item,
// offer, max, qty, slot, placedTs). One row per resting SELLING offer on a held item.
export function paceRows({ held, offers, now = Date.now() }) {
  const midnight = new Date(now); midnight.setHours(0, 0, 0, 0);
  const sinceSec = midnight / 1000, ageMin = t => fin(t) ? (now / 1000 - t) / 60 : null;
  const out = [];
  for (const it of held) {
    const mine = offers.filter(o => o.item === it.id);
    const asks = mine.filter(o => o.state === 'SELLING');
    if (!asks.length) continue;
    const lt = it.latest || {};
    const ts5 = it.ts5m || [], tsAll = ts5.map(b => b.timestamp).filter(fin);
    const sides5m = tsAll.length ? { spanMin: Math.round((Math.max(...tsAll) - Math.min(...tsAll)) / 60), hiPrints: ts5.filter(b => fin(b.avgHighPrice)).length, loPrints: ts5.filter(b => fin(b.avgLowPrice)).length } : null;
    const highs = ts5.filter(b => b.timestamp >= sinceSec && fin(b.avgHighPrice)).map(b => b.avgHighPrice);
    const todayHigh = highs.length ? Math.max(...highs) : null;
    const liveHighToday = fin(lt.high) && fin(lt.highTime) && lt.highTime >= sinceSec ? lt.high : null;
    const ownOffers = mine.map(o => ({ side: o.state === 'BUYING' ? 'buy' : 'sell', price: o.offer, qty: o.max, filled: o.qty, placedTs: o.placedTs ?? null }));
    for (const a of asks) out.push({
      ts: Math.floor(now / 1000), itemId: it.id, slot: a.slot ?? null, ask: a.offer, qty: a.max, filled: a.qty, placedTs: a.placedTs ?? null,
      avgCost: it.avgCost ?? null, be: it.be ?? null,
      live: { high: lt.high ?? null, low: lt.low ?? null, highAgeMin: r1(ageMin(lt.highTime)), lowAgeMin: r1(ageMin(lt.lowTime)) },
      askOverLive: fin(lt.high) ? a.offer - lt.high : null, sides5m, hour: new Date(now).getHours(), todayHigh,
      printedToday: (todayHigh != null && todayHigh >= a.offer) || (liveHighToday != null && liveHighToday >= a.offer),
      ownOffers,
    });
  }
  return out;
}

export function appendPaceLedger(rows, file = PACE_LEDGER) {
  if (!rows.length) return;
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.appendFileSync(file, rows.map(r => JSON.stringify(r)).join('\n') + '\n');
  } catch (e) { console.error('(pace ledger: append skipped — ' + ((e && e.message) || e) + ')'); }
}

export function episodes(rows) {
  const by = new Map();
  for (const r of rows) {
    const k = [r.itemId, r.slot, r.ask, r.placedTs].join('|');
    const e = by.get(k) || { itemId: r.itemId, slot: r.slot, ask: r.ask, placedTs: r.placedTs, rows: [] };
    e.rows.push(r); by.set(k, e);
  }
  return [...by.values()];
}

export function outcomeOf(ep, events) {
  const t0 = Math.min(...ep.rows.map(r => r.ts));
  const hit = events.find(e => e.type === 'sell' && e.itemId === ep.itemId && e.price === ep.ask && (ep.slot == null || e.slot === ep.slot) && e.ts >= t0 && (e.state === 'complete' || e.state === 'cancelled'));
  if (!hit) return { outcome: 'resting' };
  return { outcome: hit.state === 'complete' ? 'sold' : 'cancelled', filled: hit.filled ?? null, hoursAfterFirstRow: Math.round((hit.ts - t0) / 360) / 10 };
}
