#!/usr/bin/env node
/**
 * alert-cause.test.mjs — PLAN-BIG-TICKET BT1: one cause per held alert, the support level as its own
 * context note, action-before-gate tags, and ruling 7 (a declared thesis above its tripwire covers a
 * Gate-2 breakdown CUT), the episode rule, and the covered lot's sell price. Synthetic rows only, no fetch. Gate-D CUT-CANDIDATE is covered at the
 * heldCause layer only: driving momVerdict's liquid-window read needs a 5m series this file does not build.
 */
import assert from 'node:assert/strict';
import { heldAlert, heldSellAt, supportLine, bidAction } from '../commands/watch-positions.mjs';
import { heldCause, heldDisplay, renderHeldVerdict, positionStage } from '../lib/market/item-context.mjs';
import { episodeThesis, THESIS_EPISODE_SLACK_S } from '../lib/thesis/holdthesis.mjs';
import { readOpenPositions, episodeStartTs } from '../lib/reconstruct/positions.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { convictionGate } from '../lib/thesis/watchstate.mjs';
import { planLines } from '../lib/render/plan.mjs';
import { heldListAt } from '../lib/render/emit.mjs';

let pass = 0;
const ok = (name, fn) => { fn(); pass++; console.log('  ✓ ' + name); };
const causeCount = msg => (msg.match(/cause: /g) || []).length;

const BE = 1_100;
const row = o => ({ quickSell: 1_000, quickBuy: 990, optSell: 1_020, optBuy: 980, rawBandLo: 980, rawBandHi: 1_020,
  reliable: true, ordered: true, mom: 'clean', falling: false, rising: false, regime: { ok: true }, volDay: 9, ...o });   // very thin: the cut matrix, not the wait rule
const held = (r, extra = {}) => ({ name: 'X', row: r, be: BE, avgCost: 1_080, lotValue: 50e6, ts5m: null, gate: null, ...extra });

console.log('BT1 cause tokens:');

ok('table: every momVerdict action maps to exactly one cause (HOLD family → none)', () => {
  const T = [
    [{ action: 'NO_READ', gate: 0 }, 'no-read'],
    [{ action: 'DIURNAL_WATCH', gate: 1 }, 'diurnal'],
    [{ action: 'SHOCK_WATCH', gate: 2 }, 'shock'],
    [{ action: 'CUT', gate: 2 }, '2h-break'],
    [{ action: 'CLEAR', gate: 2 }, '2h-break'],
    [{ action: 'CUT', gate: 'D' }, 'persistence'],
    [{ action: 'HOLD_STRONG', gate: 2 }, null],
    [{ action: 'HOLD_WATCH', gate: 2 }, null],
    [{ action: 'HOLD_FILLING', gate: 'D' }, null],
    [{ action: 'HOLD_FRESH', gate: 'D' }, null],
    [null, null],
  ];
  for (const [mv, want] of T) assert.equal(heldCause(mv), want, JSON.stringify(mv));
});

ok('mutation: swapping the fixture gate (2 ↔ D) on the same CUT changes the cause token', () => {
  assert.notEqual(heldCause({ action: 'CUT', gate: 2 }), heldCause({ action: 'CUT', gate: 'D' }));
});

ok('every heldAlert branch reachable without a 5m series ends with ONE cause token naming its gate', () => {
  const cases = [
    [held(row({ reliable: false, reliableReason: 'stale' })), 'no-read'],
    [held(row({})), 'underwater'],
  ];
  assert.equal(heldAlert(held(row({ quickSell: 1_150, falling: true, regime: { classification: 'cooling', driftPct: -5 } }))), null, 'a falling label alone raises no headline');
  for (const [it, want] of cases) {
    const a = heldAlert(it);
    assert.ok(a, `alert expected for ${want}`);
    assert.equal(a.cause, want);
    assert.equal(causeCount(a.msg), 1, a.msg);
    assert.ok(a.msg.endsWith(` · cause: ${want}`), a.msg);
  }
});

ok('heldSellAt is lotPrice: an armed CUT under a HOLD display lists at the hold price, never under BE', () => {
  const r = row({ quickSell: 95, quickBuy: 94, optSell: 100, optBuy: 93, rawBandLo: 93, rawBandHi: 100 });
  const mv = { action: 'CUT', verdict: 'CUT-CANDIDATE', listAt: 95, gate: 'D' };
  assert.ok(heldSellAt(held(r, { be: 105, _display: { token: 'HOLD' } }), mv) >= 105);
  assert.equal(heldSellAt(held(r, { be: 105, _display: null }), mv), 95, 'a shown CUT word may list under BE');
});

ok('a confirmed LIST-TO-CLEAR is a line verdict, never a headline', () => {
  assert.equal(heldAlert(held(row({ mom: 'breakdown', quickSell: 1_150 }), { gate: { escalate: true, reason: 'clear' } })), null);
});

ok('a fresh fill raises no UNDERWATER headline, even outside the PARKED dead-band; an older lot does', () => {
  const now = Math.floor(Date.now() / 1000), tight = row({ quickSell: 1_000, rawBandLo: 995, rawBandHi: 1_005 });
  assert.equal(heldAlert(held(tight, { fillTs: now - 600 })), null, '10 minutes after the fill');
  assert.equal(heldAlert(held(tight, { fillTs: now - 2 * 3600 })).level, 'UNDERWATER', 'two hours after the fill');
});

ok('live below support raises no headline at any unit size (BT6-R deleted the support escalation)', () => {
  for (const avgCost of [1_000, 12_000_000]) {
    const live = avgCost * 1.15, be = avgCost * 1.02;   // above break-even, well under a support at 1.2×
    const r = row({ quickSell: live, quickBuy: live * 0.99, optSell: live * 1.01, optBuy: live * 0.98, rawBandLo: live * 0.98, rawBandHi: live * 1.02 });
    const ctx = { market: { row: r }, intraday: { ts5m: null } };
    positionStage(ctx, { held: true, qty: 3, avgCost });
    assert.equal(ctx.position.gate.reason, null, `unit ${avgCost}`);
    assert.equal(heldAlert(held(r, { be, avgCost, gate: ctx.position.gate, _support: avgCost * 1.2 })), null, `unit ${avgCost}`);
  }
  assert.equal(heldAlert(held(row({ mom: 'breakdown' }), { _support: 1_050 })), null, 'a CUT is a line verdict, never a headline');
});

ok('the support level is its own context note, marked when live is below it', () => {
  const mid = new Date(); mid.setHours(0, 0, 0, 0);
  const ts1h = [];
  for (let d = 7; d >= 1; d--) for (let h = 0; h < 24; h++)
    ts1h.push({ timestamp: Math.floor((mid.getTime() - d * 86400000 + h * 3600000) / 1000),
      avgLowPrice: 1_000, avgHighPrice: 1_040, lowPriceVolume: 50, highPriceVolume: 50 });
  const above = supportLine(ts1h, 1_010), through = supportLine(ts1h, 900);
  assert.match(above, /^support 1,000 \(context — not a verdict\)$/);
  assert.match(through, /^support 1,000 · live below it \(context — not a verdict\)$/);
});

ok('a hold verdict (fresh entry / ask filling, both Gate D) never carries the Gate-D cut rationale', () => {
  for (const action of ['HOLD_FRESH', 'HOLD_FILLING']) {
    const mv = { action, verdict: action === 'HOLD_FRESH' ? 'WATCH — fresh entry' : 'HOLD — ask filling', listAt: BE, gate: 'D' };
    const ctx = { market: { row: row({}) }, intraday: {}, position: { be: BE, mv } };
    for (const mode of ['compact', 'verbose']) {
      const s = renderHeldVerdict(ctx, { mode });
      assert.ok(!/underwater through a liquid window/.test(s), `${action} ${mode}: ${s}`);
    }
  }
  const cand = { action: 'CUT', verdict: 'CUT-CANDIDATE', listAt: 1_000, gate: 'D' };
  assert.match(renderHeldVerdict({ market: { row: row({}) }, intraday: {}, position: { be: BE, mv: cand } }, { mode: 'compact' }),
    /underwater through a liquid window/, 'the real Gate-D CUT keeps its rationale');
});

console.log('\nruling 7 — a declared thesis covers a Gate-2 CUT above its tripwire:');

const NOW = Date.parse('2026-11-24T12:00:00Z');
const GATE2 = { action: 'CUT', verdict: 'CUT', listAt: 1_000, gate: 2 };
const THESIS = { path: 'base-hold', tripwire: 950, exitPrice: 1_200, ts: Math.floor(NOW / 1000) };
function pass1(thesis, live = 1_000, diurnalAsk = null, peakReality = null) {
  const r = row({ mom: 'breakdown', quickSell: live });
  const mv = { ...GATE2, listAt: live };
  const gate = convictionGate({ verdict: 'CUT', gate: 2, price: live, underwater: true, thesis, nowMs: NOW });
  const display = heldDisplay({ row: r, be: BE, mv, prior: { displayVerdict: 'HOLD — per thesis' }, nowMs: NOW, thesis, diurnalAsk, peakReality });
  const it = held(r, { gate, _thesis: thesis, _display: display });
  const alert = heldAlert(it);
  const ctx = { market: { row: r }, intraday: {}, position: { be: BE, mv, display, thesis } };
  const [plan] = planLines([{ name: 'X', qty: 1, be: BE, display, verdictText: renderHeldVerdict(ctx, { mode: 'compact' }),
    listAt: heldListAt(r, BE, mv), holdListAt: heldListAt(r, BE, null), live, tripwire: thesis?.tripwire }]);
  return { gate, display, alert, plan, sellAt: heldSellAt(it, mv), planAt: plan && (/list @ (\S+)/.exec(plan) || [])[1] };
}

ok('above the tripwire: plan line with the CUT in its machinery parens, no headline, no escalation', () => {
  const p = pass1(THESIS);
  assert.equal(p.gate.escalate, false);
  assert.equal(p.gate.reason, 'thesis-armed');
  assert.equal(p.alert, null, 'no headline alert');
  assert.equal(p.display.frame, true);
  assert.match(p.display.label, /^PLAN base-hold .*\(machinery: CUT — 2h breakdown & underwater\)$/);
  assert.match(p.plan, /^HOLD \(overrode cut\) X ×1 · list @ 1,200 .*abort < 950 \(machinery: CUT 2h-break\)$/);
});

ok('the watch note/brief sell price on a covered lot is the frame exit (as the plan line), never the cut price', () => {
  assert.equal(pass1(THESIS).sellAt, 1_200);
  assert.equal(pass1({ ...THESIS, exitPrice: 1_050 }).sellAt, BE, 'an exit under break-even floors at BE');
  assert.equal(pass1({ ...THESIS, exitPrice: null }).sellAt, BE, 'no exit → the no-verdict hold price');
  assert.equal(pass1(null).sellAt, 1_000, 'no frame → the CUT price, unchanged');
});

ok('a frame with no declared exit: note/brief and plan line list the ONE exit the frame rendered (diurnal)', () => {
  const p = pass1({ ...THESIS, exitPrice: null }, 1_000, 1_250);
  assert.equal(p.display.frameExit, 1_250);
  assert.match(p.display.label, /exit 1,250/);
  assert.equal(p.sellAt, 1_250);
  assert.equal(p.planAt, '1,250');
});

ok('a spike-top diurnal ask (no exitPrice) is never the list price: plan line, note and brief fall back to the hold price', () => {
  const spike = { spikeTop: true, typicalLevel: 1_150, reachedDays: 1, nDays: 6 };
  const p = pass1({ ...THESIS, exitPrice: null }, 1_000, 1_250, spike);
  assert.match(p.display.label, /exit 1,250 ⚠ spike-top/, 'the frame label keeps its warning');
  assert.equal(p.display.frameExit, null);
  assert.equal(p.sellAt, BE);
  assert.equal(p.planAt, '1,100');
  const clean = pass1({ ...THESIS, exitPrice: null }, 1_000, 1_250, { spikeTop: false, staleOptimistic: false });
  assert.equal(clean.sellAt, 1_250);
  assert.equal(clean.planAt, '1,250');
});

ok('at or below the tripwire: the CUT escalates exactly as without a thesis, on its line only', () => {
  for (const live of [950, 900]) {
    const p = pass1(THESIS, live), bare = pass1(null, live);
    assert.equal(p.gate.reason, 'breakdown');
    assert.equal(p.alert, null); assert.equal(bare.alert, null);
    assert.equal(p.display.token, 'CUT');
    assert.match(p.plan, /^CUT X/);
  }
});

ok('an expired thesis does not cover the CUT (convictionGate reads expiry off nowMs itself)', () => {
  const p = pass1({ ...THESIS, horizon: '2026-11-01' });
  assert.equal(p.gate.reason, 'breakdown');
  assert.equal(p.alert, null);
  assert.equal(p.display.frame, false);
  assert.equal(p.display.token, 'CUT');
  const live = pass1({ ...THESIS, horizon: '2026-11-24' });   // through its own date (EOD-local)
  assert.equal(live.gate.reason, 'thesis-armed');
});

ok('positionStage passes its clock to the expiry test (a past-dated fixture clock is not the wall clock)', () => {
  const stage = horizon => {
    const ctx = { market: { row: row({ mom: 'breakdown' }) }, intraday: { ts5m: null } };
    positionStage(ctx, { held: true, qty: 1, avgCost: 1_080, buyTs: Math.floor(NOW / 1000) - 7200, nowMs: NOW,
      thesisEntry: { ...THESIS, horizon } });
    return ctx.position.gate.reason;
  };
  assert.equal(stage('2026-11-25'), 'thesis-armed', 'in date at the fixture clock');
  assert.equal(stage('2026-11-20'), 'breakdown', 'expired at the fixture clock');
});

ok('no thesis: HEAD output, plus only the cause suffix (recorded strings, not a self-comparison)', () => {
  const p = pass1(null);
  assert.deepEqual(p.gate, { escalate: true, armed: false, reason: 'breakdown' });
  assert.equal(p.display.label, 'CUT');
  assert.equal(p.alert, null, 'CUT prints on the plan line, not as a headline');
  assert.match(p.plan, /^CUT X/);
});

console.log('\nBT1 — a thesis applies only to the current lot episode:');

ok('episodeThesis: an entry declared before this lot (minus the slack) reads as absent', () => {
  const buyTs = 1_800_000_000, store = [{ id: 7, tripwire: 1, ts: buyTs - THESIS_EPISODE_SLACK_S - 1 }];
  assert.equal(episodeThesis(store, 7, buyTs), null, 'a closed lot\'s plan does not reach the new lot');
  assert.ok(episodeThesis([{ id: 7, tripwire: 1, ts: buyTs - THESIS_EPISODE_SLACK_S }], 7, buyTs), 'declared as the bid was placed');
  assert.ok(episodeThesis([{ id: 7, tripwire: 1, ts: buyTs + 60 }], 7, buyTs), 'declared after the fill');
  assert.ok(episodeThesis([{ id: 7, tripwire: 1, ts: 1, reverseFlip: true }], 7, buyTs), 'reverseFlip predates its rebuy by design');
  assert.ok(episodeThesis([{ id: 7, tripwire: 1 }], 7, buyTs), 'ts-less: kept, as prune keeps it');
  assert.ok(episodeThesis(store, 7, null), 'no lot timing → unchanged lookup');
});

// FIFO roll: lot A bought T0, top-up B bought T0+4h, A sells T0+5h. The holding never went flat, but the oldest
// OPEN buy is now B's. flatThenRebuy: A sells before B is bought, so B starts a new episode.
const T0 = 1_800_000_000, H = 3600;
const rolled = { closed: [{ itemId: 7, qty: 2, buyTs: T0, sellTs: T0 + 5 * H }], open: [{ itemId: 7, qty: 1, buyEach: 1_000, buyTs: T0 + 4 * H }] };
const flatThenRebuy = { closed: [{ itemId: 7, qty: 2, buyTs: T0, sellTs: T0 + 5 * H }], open: [{ itemId: 7, qty: 1, buyEach: 1_000, buyTs: T0 + 6 * H }] };
const readGroup = pos => {
  const p = path.join(os.tmpdir(), `bt1-pos-${process.pid}.json`);
  fs.writeFileSync(p, JSON.stringify(pos));
  try { return readOpenPositions(p).groups.find(g => g.itemId === 7); } finally { fs.unlinkSync(p); }
};

ok('episode start survives a FIFO roll: the plan declared at the first buy still binds the held top-up', () => {
  const g = readGroup(rolled);
  assert.equal(g.buyTs, T0 + 4 * H, 'fixture: the oldest OPEN buy has rolled forward');
  assert.equal(g.episodeTs, T0, 'the holding never went flat, so the episode began at T0');
  assert.ok(episodeThesis([{ id: 7, tripwire: 1, ts: T0 + H }], 7, g.episodeTs), 'declared an hour after the first buy: still bound');
});

ok('a holding that went flat starts a new episode: the old plan reads as absent', () => {
  const g = readGroup(flatThenRebuy);
  assert.equal(g.episodeTs, T0 + 6 * H);
  assert.equal(episodeThesis([{ id: 7, tripwire: 1, ts: T0 + H }], 7, g.episodeTs), null);
  assert.equal(episodeStartTs(flatThenRebuy, 8), null, 'no lots for the item → null');
});

ok('positionStage with a stale entry: no frame, no cover — the Gate-2 CUT escalates', () => {
  const ctx = { market: { row: row({ mom: 'breakdown' }) }, intraday: { ts5m: null } };
  const buyTs = Math.floor(NOW / 1000) - 600;
  const thesisEntry = episodeThesis([{ ...THESIS, id: 7, ts: buyTs - 3 * 86400 }], 7, buyTs);
  positionStage(ctx, { held: true, qty: 1, avgCost: 1_080, buyTs, nowMs: NOW, thesisEntry });
  assert.equal(ctx.position.gate.reason, 'breakdown');
  assert.equal(ctx.position.display.frame, false);
});

ok('BT4: BID-BEHIND names the dip window and never says to reprice up', () => {
  const r = row({ quickBuy: 1_000, quickSell: 1_010, optBuy: 990 });
  const t = bidAction(r, { offer: 900, qty: 0, max: 10 }, null);
  assert.ok(t.startsWith('BID-BEHIND (0/10 filled)'), t);
  assert.ok(t.includes('read-schedule.mjs -c') && !/nudge up/i.test(t), t);
});

console.log(`\nAll ${pass} BT1 checks passed.`);
