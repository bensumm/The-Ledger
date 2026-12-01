#!/usr/bin/env node
/**
 * ownfill.test.mjs — PLAN-BIG-TICKET BT18 (ruling 8): inside FRESH_HOURS of a lot's buy, a live instasell EQUAL to
 * that lot's fill is not a 2h breakdown; a lower print, an older lot or no own lot changes nothing. The 11-30 boots
 * shape: 2 × 16.03m and 1 × 16.006m, live instasell 16,006,000 six minutes after the last fill.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ownFillRow, ownFillNote } from '../lib/thesis/ownfill.mjs';
import { positionStage } from '../lib/market/item-context.mjs';
import { readOpenPositions, buyFillTimes } from '../lib/reconstruct/positions.mjs';
import { suggestionEntry } from '../lib/render/suggestlog.mjs';
import { momVerdict, breakEven, FRESH_HOURS } from '../../js/quotecore.js';

let pass = 0;
const ok = (name, fn) => { fn(); pass++; console.log('  ✓ ' + name); };

const NOW = Date.parse('2026-11-30T23:09:00Z'), FILL_TS = Math.floor(NOW / 1000) - 6 * 60;
const lots = [{ qty: 2, buyEach: 16_030_000, buyTs: FILL_TS - 240 }, { qty: 1, buyEach: 16_006_000, buyTs: FILL_TS }];
const avgCost = (2 * 16_030_000 + 16_006_000) / 3, BE = breakEven(avgCost);
const row = q => ({ quickBuy: q, quickSell: q + 40_000, optBuy: q, optSell: q + 300_000, rawBandLo: 16_100_000, rawBandHi: 16_500_000,
  reliable: true, ordered: true, mom: 'breakdown', momPct: 0.005, falling: false, rising: false, regime: { ok: true } });
const verdict = r => momVerdict(r, BE, 3 * avgCost, null, undefined, { buyTs: lots[0].buyTs, askFilling: false });

console.log('BT18 own fill print:');

ok('11-30: live instasell === own fill within the fresh window → no 2h break, no Gate-2 CUT', () => {
  const r = ownFillRow(row(16_006_000), lots, NOW);
  assert.equal(r.mom, 'clean');
  assert.equal(r.ownFillPrint, true);
  assert.notEqual(verdict(r)?.action, 'CUT');
  assert.equal(verdict(row(16_006_000))?.action, 'CUT', 'fixture: unadjusted, Gate 2 fires');
  assert.match(ownFillNote(r), /own fill print — not a break \(live instasell 16,006,000 = your fill\)/);
});

ok('one gp below the fill → still a break, CUT fires', () => {
  const r = ownFillRow(row(16_005_999), lots, NOW);
  assert.equal(r.mom, 'breakdown');
  assert.equal(verdict(r).action, 'CUT');
});

ok('any of several fills counts; past the window, nothing changes', () => {
  assert.equal(ownFillRow(row(16_030_000), lots, NOW).mom, 'clean', 'the other lot\'s price is an own print too');
  const late = NOW + FRESH_HOURS * 3600 * 1000;
  assert.equal(ownFillRow(row(16_006_000), lots, late).mom, 'breakdown');
  assert.equal(verdict(ownFillRow(row(16_006_000), lots, late)).action, 'CUT');
});

ok('no own lot → the row is returned untouched', () => {
  const r = row(16_006_000);
  assert.equal(ownFillRow(r, null, NOW), r);
  assert.equal(ownFillRow(r, [], NOW), r);
  assert.equal(ownFillNote(r), null);
});

ok('positionStage (quote) applies it from ownLots, so quote and watch agree', () => {
  const stage = ownLots => {
    const ctx = { market: { row: row(16_006_000) }, intraday: { ts5m: null } };
    positionStage(ctx, { held: true, qty: 3, avgCost, buyTs: lots[0].buyTs, nowMs: NOW, ownLots });
    return ctx;
  };
  const a = stage(lots), b = stage(null);
  assert.notEqual(a.position.mv?.action, 'CUT');
  assert.equal(a.market.row.mom, 'clean');
  assert.equal(b.position.mv.action, 'CUT');
});

ok('readOpenPositions carries each group\'s open lots; watch and trigger-alerts wrap computeQuote with ownFillRow', () => {
  const p = path.join(os.tmpdir(), `bt18-pos-${process.pid}.json`);
  fs.writeFileSync(p, JSON.stringify({ open: lots.map(l => ({ itemId: 13239, ...l })), closed: [] }));
  try { assert.deepEqual(readOpenPositions(p).groups[0].lots.map(l => l.buyEach), [16_030_000, 16_006_000]); }
  finally { fs.unlinkSync(p); }
  for (const f of ['../commands/watch-positions.mjs', '../commands/trigger-alerts.mjs'])
    assert.match(fs.readFileSync(new URL(f, import.meta.url), 'utf8'), /ownFillRow\(computeQuote\(/, f);
});

ok('a bid that rested 3h and filled 6 minutes ago: the FILL time opens the window (fills.json)', () => {
  const placed = FILL_TS - 3 * 3600;
  const events = [
    { ts: placed, type: 'buy', state: 'placed', itemId: 13239, price: 16_006_000, qty: 1, filled: 0, spent: 0 },
    { ts: FILL_TS, type: 'buy', state: 'complete', itemId: 13239, price: 16_006_000, qty: 1, filled: 1, spent: 16_006_000 },
  ];
  assert.equal(buyFillTimes(events).latest.get('13239:16006000'), FILL_TS);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bt18-'));
  try {
    fs.writeFileSync(path.join(dir, 'p.json'), JSON.stringify({ open: [{ itemId: 13239, qty: 1, buyEach: 16_006_000, buyTs: placed }], closed: [] }));
    fs.writeFileSync(path.join(dir, 'f.json'), JSON.stringify({ events }));
    const g = readOpenPositions(path.join(dir, 'p.json'), { fillsPath: path.join(dir, 'f.json') }).groups[0];
    assert.equal(g.lots[0].fillTs, FILL_TS);
    assert.equal(g.fillTs, FILL_TS, "the group's fresh-entry clock is the fill, not the placement");
    assert.equal(ownFillRow(row(16_006_000), g.lots, NOW).mom, 'clean');
    assert.equal(ownFillRow(row(16_006_000), [{ ...g.lots[0], fillTs: undefined }], NOW).mom, 'breakdown', 'placed time alone misses it');
    assert.equal(readOpenPositions(path.join(dir, 'p.json')).groups[0].lots[0].fillTs, placed, 'no fills file → buyTs');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

ok('a same-price re-bid: the merged lot keeps the earliest buyTs, the window keys on the LATEST fill at that price', () => {
  const events = [
    { ts: FILL_TS - 2 * 3600, type: 'buy', state: 'complete', itemId: 13239, qty: 1, filled: 1, spent: 16_006_000 },
    { ts: FILL_TS, type: 'buy', state: 'complete', itemId: 13239, qty: 1, filled: 1, spent: 16_006_000 },
  ];
  const t = buyFillTimes(events).latest.get('13239:16006000');
  assert.equal(t, FILL_TS);
  assert.equal(ownFillRow(row(16_006_000), [{ qty: 2, buyEach: 16_006_000, buyTs: FILL_TS - 3 * 3600, fillTs: t }], NOW).mom, 'clean');
});

ok('Gate-D fresh entry reads the fill time on every pipeline caller (momVerdict untouched)', () => {
  const src = f => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
  assert.ok(src('../commands/watch-positions.mjs').includes('const lotCtxOf = it => ({ buyTs: it.fillTs ?? it.buyTs,'));
  assert.ok(src('../commands/quote-items.mjs').includes('held: true, qty, avgCost, buyTs: fillTs ?? buyTs,'));
  assert.ok(src('../commands/trigger-alerts.mjs').includes('{ buyTs: fillTs ?? buyTs ?? null, askFilling: false }'));
});

ok('the ledger keeps the RAW mom and marks the suppression with ownFill', () => {
  const adj = ownFillRow(row(16_006_000), lots, NOW);
  const e = suggestionEntry(adj, { itemId: 13239 });
  assert.equal(e.mom, 'breakdown');
  assert.equal(e.ownFill, true);
  const plain = suggestionEntry(row(16_005_999), { itemId: 13239 });
  assert.equal(plain.mom, 'breakdown');
  assert.equal(plain.ownFill, undefined);
});

ok('buyFillTimes counts only real fills: filled must ROSE on the offer (slot-keyed)', () => {
  const T = 1_800_000_000, H = 3600;
  const ev = (ts, state, filled, spent, slot = 1, itemId = 7) => ({ ts, slot, type: 'buy', state, itemId, qty: 10, filled, spent });
  // partial at T, cancel at T+3h carrying the same filled/spent → the fill time stays T
  let r = buyFillTimes([ev(T - H, 'placed', 0, 0), ev(T, 'bought', 4, 4000), ev(T + 3 * H, 'cancelled', 4, 4000)]);
  assert.equal(r.latest.get('7:1000'), T);
  assert.deepEqual(r.byItem.get(7), [T]);
  // a non-progress re-emission is ignored
  r = buyFillTimes([ev(T, 'bought', 4, 4000), ev(T + 2 * H, 'bought', 4, 4000)]);
  assert.equal(r.latest.get('7:1000'), T);
  // several partials → the last real progress
  r = buyFillTimes([ev(T, 'bought', 2, 2000), ev(T + H, 'bought', 5, 5000), ev(T + 2 * H, 'complete', 10, 10000)]);
  assert.equal(r.latest.get('7:1000'), T + 2 * H);
  assert.deepEqual(r.byItem.get(7), [T, T + H, T + 2 * H]);
  // price improvement: keyed on the cumulative average price
  r = buyFillTimes([ev(T, 'complete', 2, 1990)]);
  assert.equal(r.latest.get('7:995'), T);
  // a new offer in the same slot starts from zero again
  r = buyFillTimes([ev(T, 'complete', 4, 4000), ev(T + H, 'bought', 2, 2000)]);
  assert.equal(r.latest.get('7:1000'), T + H);
});

ok('readOpenPositions fillsPath: lots key on their latest fill; the group Gate-D clock is the EARLIEST fill at/after its buyTs', () => {
  const T0 = FILL_TS - 3 * 3600;
  const events = [
    { ts: T0, slot: 1, type: 'buy', state: 'placed', itemId: 13239, qty: 2, filled: 0, spent: 0 },
    { ts: T0 + 600, slot: 1, type: 'buy', state: 'complete', itemId: 13239, qty: 2, filled: 2, spent: 32_012_000 },
    { ts: FILL_TS - 60, slot: 2, type: 'buy', state: 'placed', itemId: 13239, qty: 1, filled: 0, spent: 0 },
    { ts: FILL_TS, slot: 2, type: 'buy', state: 'complete', itemId: 13239, qty: 1, filled: 1, spent: 16_006_000 },
  ];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bt18b-'));
  try {
    fs.writeFileSync(path.join(dir, 'p.json'), JSON.stringify({ open: [{ itemId: 13239, qty: 3, buyEach: 16_006_000, buyTs: T0 }], closed: [] }));
    fs.writeFileSync(path.join(dir, 'f.json'), JSON.stringify({ events }));
    const g = readOpenPositions(path.join(dir, 'p.json'), { fillsPath: path.join(dir, 'f.json') }).groups[0];
    assert.equal(g.lots[0].fillTs, FILL_TS, 'the own-print key is the newest fill at that price (the top-up)');
    assert.equal(g.fillTs, T0 + 600, 'a same-price top-up does not make the merged lot look fresh to Gate D');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

console.log(`\nAll ${pass} BT18 checks passed.`);
