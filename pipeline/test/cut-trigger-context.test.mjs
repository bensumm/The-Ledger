#!/usr/bin/env node
/**
 * cut-trigger-context.test.mjs — PLAN-BIG-TICKET BT2: on a lot ≥ BIG_TICKET_GP per unit the structural
 * support / cut-trigger is context only (no headline); a smaller lot escalates as before. Synthetic
 * pump-then-retrace daily lows: the latest higher-low is the pump's base, so a retrace breaks it.
 */
import assert from 'node:assert/strict';
import { heldAlert, supportLine } from '../commands/watch-positions.mjs';
import { convictionGate, isBigTicketUnit } from '../lib/thesis/watchstate.mjs';
import fs from 'node:fs';
import { structuralSupport, cutTrigger } from '../lib/signal/levels.mjs';
import { BIG_TICKET_GP } from '../../js/quotecore.js';
import { positionStage } from '../lib/market/item-context.mjs';

let pass = 0;
const ok = (name, fn) => { fn(); pass++; console.log('  ✓ ' + name); };

const LOWS = [1_000, 1_100, 1_200, 1_300, 1_250];   // pump, then a retrace day
function scenario(scale) {
  const mid = new Date(); mid.setHours(0, 0, 0, 0);
  const ts1h = [];
  LOWS.forEach((low, i) => {
    const dayStart = mid.getTime() - (LOWS.length - i) * 86400000;
    for (let h = 0; h < 24; h++) ts1h.push({ timestamp: Math.floor((dayStart + h * 3600000) / 1000),
      avgLowPrice: low * scale, avgHighPrice: (low + 40) * scale, lowPriceVolume: 50, highPriceVolume: 50 });
  });
  const support = structuralSupport(LOWS.map(l => l * scale)), trig = cutTrigger(support);
  const live = 1_150 * scale, avgCost = 1_000 * scale;   // through the trigger, still above break-even
  const row = { quickSell: live, quickBuy: live - 5 * scale, optSell: live + 10 * scale, optBuy: live - 10 * scale,
    rawBandLo: live - 10 * scale, rawBandHi: live + 10 * scale, reliable: true, ordered: true, mom: 'clean', falling: false, rising: false, regime: { ok: true } };
  const gate = convictionGate({ verdict: null, gate: null, price: live, support, cutTrigger: trig,
    bigTicketUnit: avgCost >= BIG_TICKET_GP });
  const alert = heldAlert({ name: 'X', row, be: avgCost * 1.02, avgCost, lotValue: 3 * avgCost, ts5m: null, gate,
    _support: support, _cutTrigger: trig });
  return { support, trig, gate, alert, note: supportLine(ts1h, live) };
}

console.log('BT2 — the cut-trigger is context on big-ticket units:');

ok('fixture: the pump base is the support and live is through the trigger', () => {
  const s = scenario(1);
  assert.equal(s.support, 1_200);
  assert.ok(1_150 < s.trig);
});

ok('a ≥10m-per-unit lot through the trigger: no headline, the support note still prints the breach', () => {
  const s = scenario(10_000);   // 11.5m live per unit
  assert.equal(s.gate.escalate, false);
  assert.equal(s.gate.armed, false);
  assert.equal(s.alert, null);
  assert.match(s.note, /^support 12m · cut-trigger 11\.94m · live through it \(context — not a verdict\)$/);
});

ok('a sub-10m lot through the same trigger still escalates (structural, cause: support)', () => {
  const s = scenario(1);
  assert.equal(s.gate.reason, 'structural');
  assert.equal(s.alert.cause, 'support');
  assert.match(s.alert.msg, /also broke structural support 1,200/);
});

ok('positionStage derives the size class from the unit cost', () => {
  const reason = scale => {
    const s = scenario(scale);
    const ctx = { market: { row: { quickSell: 1_150 * scale, quickBuy: 1_145 * scale, reliable: true, ordered: true,
      mom: 'clean', falling: false } }, intraday: { ts5m: null } };
    positionStage(ctx, { held: true, qty: 3, avgCost: 1_000 * scale, support: s.support, cutTrigger: s.trig });
    return ctx.position.gate.reason;
  };
  assert.equal(reason(10_000), null);
  assert.equal(reason(1), 'structural');
  assert.equal(reason(4_000), 'structural', 'a 4m unit in a 12m lot is not a big-ticket unit');
});

ok('isBigTicketUnit: the per-unit class, and BOTH convictionGate callers pass it', () => {
  assert.equal(isBigTicketUnit(BIG_TICKET_GP), true);
  assert.equal(isBigTicketUnit(BIG_TICKET_GP - 1), false);
  assert.equal(isBigTicketUnit(null), false);
  for (const [f, arg] of [['../commands/watch-positions.mjs', 'it.avgCost'], ['../lib/market/item-context.mjs', 'avgCost']]) {
    const src = fs.readFileSync(new URL(f, import.meta.url), 'utf8');
    assert.ok(src.includes(`bigTicketUnit: isBigTicketUnit(${arg}),`), `${f} passes the shared helper to convictionGate`);
    assert.equal((src.match(/bigTicketUnit:/g) || []).length, 1, `${f}: one call site`);
  }
});

console.log(`\nAll ${pass} BT2 checks passed.`);
