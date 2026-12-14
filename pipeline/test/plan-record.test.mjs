#!/usr/bin/env node
/* plan-record.test.mjs — pins pipeline/lib/thesis/plan-record.mjs (CRD1): the record shape and its playbook key, the
 * three legacy-store mappers, the read-only loader (files byte-identical), the declared Swing exit's window, the plan
 * store, the declare CLI against temp files, and a declared exit honoured end to end through positionsLane and the exit
 * card on a fixture archive. Never touches the real stores. */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { makeRecord, fromHoldThesis, fromBidThesis, fromReverseFlip, swingRecord, declaredSwingExit, planDeclError, loadPlanRecords,
  loadPlanStore, savePlanStore, upsertPlanRecord, clearPlanRecord, prunePlanStore, PLAYBOOKS, PLAN_RECORD_TTL_DAYS } from '../lib/thesis/plan-record.mjs';
import { lanePlan, swingExits, positionsLane, loadLaneConfig, laneEntryFor, readShown } from '../lib/market/strategy-lane.mjs';
import { exitCard, formatExitCard, entryCard, entryNote } from '../lib/market/held-exit.mjs';
import { fmtP } from '../../js/money-format.js';
import { open } from '../lib/market/archive.mjs';

let pass = 0;
const ok = (name, fn) => { fn(); pass++; console.log('  ✓ ' + name); };
const DAY = 86400, H = 3600, NOW = 1_800_000_000;
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'crd1-'));
const sha = p => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const KEYS = ['id', 'playbook', 'entry', 'exit', 'cutTs', 'abort', 'declaredTs', 'source'];

ok('makeRecord: every record carries a known playbook and source; a missing or unknown playbook yields no record', () => {
  assert.deepEqual(Object.keys(makeRecord({ id: 1, playbook: 'flip', source: 'inferred' })), KEYS);
  assert.equal(makeRecord({ id: 1, source: 'declared' }), null);
  assert.equal(makeRecord({ id: 1, playbook: 'value', source: 'declared' }), null, 'value is not a playbook');
  assert.equal(makeRecord({ id: 1, playbook: 'swing' }), null, 'a source is required');
  assert.deepEqual(PLAYBOOKS, ['flip', 'swing', 'reverse', 'override']);
  assert.equal(makeRecord({ id: 1, playbook: 'swing', source: 'declared', exitPlan: 'A' }).exitPlan, 'A');
  assert.equal('exitPlan' in makeRecord({ id: 1, playbook: 'override', source: 'declared', exitPlan: 'A' }), false, 'exitPlan is Swing-only');
  assert.equal('exitPlan' in makeRecord({ id: 1, playbook: 'swing', source: 'declared', exitPlan: 'C' }), false);
});

ok('fromHoldThesis: an override (reverse with the marker); tripwire is the abort; a date horizon ends at the next local midnight', () => {
  const r = fromHoldThesis({ id: 5, exitPrice: 4848, tripwire: 4678, horizon: '2026-12-20', window: '1-3', path: 'value-hold', enteredUnder: 'value-hold', ts: NOW });
  assert.deepEqual(r, { id: 5, playbook: 'override', entry: null, exit: 4848, cutTs: new Date(2026, 11, 21).getTime() / 1000, abort: 4678, declaredTs: NOW, source: 'declared' });
  assert.equal(fromHoldThesis({ id: 5, horizon: 'multi-day', ts: NOW }).cutTs, null);
  assert.equal(fromHoldThesis({ id: 6, reverseFlip: true, ts: NOW }).playbook, 'reverse');
});

ok('fromBidThesis and fromReverseFlip: a bid is an override lapsing at its TTL; a cycle enters at the rebuy bid, aborts at BE-rebuy', () => {
  assert.deepEqual(fromBidThesis({ id: 7, side: 'buy', note: 'deep', ts: NOW }),
    { id: 7, playbook: 'override', entry: null, exit: null, cutTs: NOW + 14 * DAY, abort: null, declaredTs: NOW, source: 'declared', side: 'buy' });
  assert.deepEqual(fromReverseFlip({ id: 8, name: 'X', state: 'rebuy-armed', soldQty: 1, soldEach: 57e6, soldTs: NOW - DAY, beRebuy: 55.86e6, targetQty: 1, rebuyBidPrice: 54.05e6, rebuyBidTs: NOW, declaredTs: NOW }),
    { id: 8, playbook: 'reverse', entry: 54.05e6, exit: null, cutTs: NOW + 30 * DAY, abort: 55.86e6, declaredTs: NOW, source: 'declared', state: 'rebuy-armed',
      name: 'X', soldQty: 1, soldEach: 57e6, soldTs: NOW - DAY, beRebuy: 55.86e6, rebuyBidPrice: 54.05e6 });
});

ok('loadPlanRecords: maps all four stores, prunes stale entries in memory only; every file stays byte-identical (load never writes)', () => {
  const d = tmp(), p = f => path.join(d, f);
  fs.writeFileSync(p('hold.json'), JSON.stringify([{ id: 1, exitPrice: 10, tripwire: 9, horizon: null, window: null, path: 'scalp', enteredUnder: 'scalp', ts: NOW - H },
    { id: 2, exitPrice: 10, tripwire: 9, ts: NOW - 20 * DAY }], null, 2) + '\n');
  fs.writeFileSync(p('bid.json'), '[{"id":3,"side":"buy","note":null,"ts":' + (NOW - H) + '}]');
  fs.writeFileSync(p('rf.json'), JSON.stringify([{ id: 4, state: 'awaiting-rebuy', beRebuy: 100, declaredTs: NOW - DAY }]));
  fs.writeFileSync(p('plan.json'), JSON.stringify([{ id: 5, playbook: 'swing', exitPlan: 'A', source: 'declared', declaredTs: NOW - H }, { id: 6, source: 'declared', declaredTs: NOW }, 'junk']));
  const files = ['hold.json', 'bid.json', 'rf.json', 'plan.json'].map(p);
  const before = files.map(f => [sha(f), fs.statSync(f).mtimeMs]);
  const recs = loadPlanRecords({ holdPath: files[0], bidPath: files[1], reversePath: files[2], planPath: files[3] }, NOW);
  assert.deepEqual(recs.map(r => [r.id, r.playbook]), [[1, 'override'], [3, 'override'], [4, 'reverse'], [5, 'swing']]);
  assert.ok(recs.every(r => PLAYBOOKS.includes(r.playbook)), 'no record without a playbook');
  assert.deepEqual(files.map(f => [sha(f), fs.statSync(f).mtimeMs]), before);
  assert.deepEqual(loadPlanRecords({ holdPath: p('none'), bidPath: p('none'), reversePath: p('none'), planPath: p('none') }, NOW), [], 'missing stores degrade to none');
  fs.rmSync(d, { recursive: true, force: true });
});

ok('declaredSwingExit: the newest declared Swing exit for the item, made after the buy or at most 24h before it', () => {
  const sw = (id, exitPlan, declaredTs, source = 'declared') => makeRecord({ id, playbook: 'swing', exitPlan, declaredTs, source });
  const buy = NOW;
  assert.deepEqual(declaredSwingExit([sw(1, 'A', buy + H)], 1, buy), { exitPlan: 'A', declaredTs: buy + H });
  assert.equal(declaredSwingExit([sw(1, 'A', buy - 23 * H)], 1, buy).exitPlan, 'A', 'declared at bid time');
  assert.equal(declaredSwingExit([sw(1, 'A', buy - 25 * H)], 1, buy), null, "an earlier holding's declaration");
  assert.equal(declaredSwingExit([sw(2, 'A', buy)], 1, buy), null);
  assert.equal(declaredSwingExit([sw(1, 'A', buy, 'inferred')], 1, buy), null);
  assert.equal(declaredSwingExit([makeRecord({ id: 1, playbook: 'override', source: 'declared', declaredTs: buy })], 1, buy), null);
  assert.equal(declaredSwingExit([sw(1, 'A', buy + H), sw(1, 'B', buy + 2 * H)], 1, buy).exitPlan, 'B');
  assert.equal(declaredSwingExit([sw(1, 'A', buy)], 1, null), null);
});

ok('plan store: declare validates; upsert replaces per (id, playbook) and stamps; clear and prune; malformed rows drop on load', () => {
  assert.equal(planDeclError({ playbook: 'swing', exitPlan: 'A' }), null);
  assert.match(planDeclError({ playbook: 'override', exitPlan: 'A' }), /--playbook must be swing/);
  assert.match(planDeclError({ playbook: 'swing', exitPlan: 'b' }), /--exit-plan must be A or B/);
  let s = upsertPlanRecord([], { id: 1, playbook: 'swing', exitPlan: 'A' }, NOW);
  s = upsertPlanRecord(s, { id: 1, playbook: 'swing', exitPlan: 'B' }, NOW + 1);
  s = upsertPlanRecord(s, { id: 2, exitPlan: 'B' }, NOW);
  assert.deepEqual(s, [{ id: 1, playbook: 'swing', entry: null, exit: null, cutTs: null, abort: null, declaredTs: NOW + 1, source: 'declared', exitPlan: 'B' }]);
  assert.deepEqual(clearPlanRecord(s, 1, 'swing'), []);
  assert.deepEqual(prunePlanStore(s, NOW + (PLAN_RECORD_TTL_DAYS + 1) * DAY), []);
  const d = tmp(), f = path.join(d, 'p.json');
  assert.equal(savePlanStore(f, s), true);
  assert.deepEqual(loadPlanStore(f), s);
  fs.writeFileSync(f, '{"not":"an array"}');
  assert.deepEqual(loadPlanStore(f), []);
  fs.rmSync(d, { recursive: true, force: true });
});

const RULE = { lookbackSec: DAY, minPrints: 5, askQuantile: 0.75, refreshSec: 3600, holdDays: 7, standAsideBeforeDays: 8, standAsideAfterDays: 7, trailDays: 14, slots: 8, minRows: 50 };
const CFG = { plan: 'PLAN-CARDS', version: 'v', simStart: '2026-06-27', rule: RULE, exitB: { version: 'b', arm: 'h14p85', askQuantile: 0.85, holdDays: 14 },
  shadow: { slotBudgetGp: 150e6 }, updates: [], lane: { slots: 2 }, universe: [{ id: 101, name: 'Alpha' }] };

ok('lanePlan: a declared exit beats the default and the resting ask; swingRecord says declared or inferred', () => {
  const lot = { itemId: 101, buyTs: NOW, buyEach: 10_000_000 }, asks = { askA: 10_500_000, askB: 10_800_000 };
  const inf = lanePlan(lot, asks, CFG, NOW + H);
  assert.equal(inf.chosen, 'B');
  assert.deepEqual(swingRecord(lot, inf), { id: 101, playbook: 'swing', entry: 10_000_000, exit: 10_800_000, cutTs: NOW + 14 * DAY, abort: null, declaredTs: null, source: 'inferred', exitPlan: 'B' });
  assert.equal(swingRecord(lot, lanePlan(lot, asks, CFG, NOW + H, 10_700_000)).exitPlan, 'A', 'an ask at A\'s level with the lists apart infers A');
  const decA = lanePlan(lot, asks, CFG, NOW + H, null, { exitPlan: 'A', declaredTs: NOW + 60 });
  assert.deepEqual([decA.chosen, decA.listAt, decA.A.cutTs], ['A', 10_500_000, NOW + 7 * DAY]);
  const head = (p, ask = null) => formatExitCard(exitCard({ be: p.be, swing: swingExits(p, swingRecord(lot, p), [], { whole: true, covered: 1, total: 1 }), nowMs: (NOW + H) * 1000 }), fmtP)[0];
  assert.match(head(decA), /^exit: PLAN decides \(Swing exit A, declared\) — list @ 10\.50m /);
  assert.deepEqual(swingRecord(lot, decA), { id: 101, playbook: 'swing', entry: 10_000_000, exit: 10_500_000, cutTs: NOW + 7 * DAY, abort: null, declaredTs: NOW + 60, source: 'declared', exitPlan: 'A' });
  const decB = lanePlan(lot, asks, CFG, NOW + H, 10_700_000, { exitPlan: 'B', declaredTs: NOW });
  assert.equal(decB.chosen, 'B', 'a declared B holds even with the ask at A\'s level');
  assert.match(head(decB), /PLAN decides \(Swing exit B, declared; your ask @ 10\.70m\)/);
});

/* End to end: a temp archive, config, forward log and plan store; positionsLane opens them through io. */
function fixture() {
  const d = tmp(), f = n => path.join(d, n);
  const newest = NOW - (NOW % 300), db = open(f('a.sqlite'));
  for (let t = newest - 2 * DAY; t <= newest; t += 300) {
    const k = Math.round((t - newest) / 300);
    db.append('5m', t, { 101: { avgLowPrice: 9_990_000, avgHighPrice: 10_400_000 + (((k % 20) + 20) % 20) * 80_000, lowPriceVolume: 1, highPriceVolume: 1 } });
  }
  db.close();
  fs.writeFileSync(f('cfg.json'), JSON.stringify(CFG));
  fs.writeFileSync(f('log.jsonl'), JSON.stringify({ ts: newest - 10 * H, itemId: 101, arm: 'h14p85', bid: 10_000_000 }) + '\n');
  const nowMs = (newest + 300) * 1000, buyTs = newest - 8 * H;
  const io = { configPath: f('cfg.json'), logPath: f('log.jsonl'), shownPath: f('shown.jsonl'), dbPath: f('a.sqlite'),
    plans: { holdPath: f('none'), bidPath: f('none'), reversePath: f('none'), planPath: f('plan.json') } };
  const run = (asks = [], bids = [], candidates = []) => positionsLane({ groups: [{ itemId: 101, name: 'Alpha', lots: [{ buyTs, buyEach: 10_010_000, qty: 2 }] }], bids, asks, candidates, nowMs, io });
  return { d, f, run, buyTs, nowMs, nowSec: newest + 300 };
}

ok('positionsLane end to end: B by default; a stored declaration of A flips the card, its plan price and the record; an old one does not', () => {
  const { d, f, run, buyTs } = fixture();
  const inf = run();
  assert.deepEqual([inf.warnings, inf.entries.size], [[], 0]);
  const card = r => exitCard({ be: 10_100_000, swing: r.swing.get(101), nowMs: (buyTs + 8 * H) * 1000 });
  assert.equal(inf.swing.get(101).whole, true);
  assert.match(formatExitCard(card(inf), fmtP)[0], /^exit: PLAN decides \(Swing exit B, default\) — list @ /);
  assert.equal(card(inf).plan.detail.startsWith('exit B · cut '), true);
  assert.deepEqual([inf.records[0].exitPlan, inf.records[0].source], ['B', 'inferred']);
  savePlanStore(f('plan.json'), upsertPlanRecord([], { id: 101, playbook: 'swing', exitPlan: 'A' }, buyTs + H));
  const dec = run();
  assert.match(formatExitCard(card(dec), fmtP)[0], /^exit: PLAN decides \(Swing exit A, declared\)/);
  assert.ok(card(dec).plan.price < card(inf).plan.price, 'exit A lists under exit B on this fixture');
  assert.ok(dec.swing.get(101).exits.B.reach.n >= 2, 'the 5m reach reads the fixture archive');
  assert.deepEqual([dec.records[0].exitPlan, dec.records[0].source, dec.records[0].declaredTs], ['A', 'declared', buyTs + H]);
  savePlanStore(f('plan.json'), upsertPlanRecord([], { id: 101, playbook: 'swing', exitPlan: 'A' }, buyTs - 2 * DAY));
  assert.equal(card(run()).record.exitPlan, 'B', 'a declaration from before the entry window is ignored');
  fs.rmSync(d, { recursive: true, force: true });
});

ok('positionsLane entries (CRD3): a Swing bid off its 24h low gets the re-set note on its entry card (and a shown ref); a non-Swing bid or a candidate gets the rung without one', () => {
  const { d, f, run, nowMs } = fixture();
  const placedMs = nowMs - 9 * H * 1000;
  const lane = run([], [{ itemId: 101, name: 'Alpha', price: 10_040_000, placedMs }, { itemId: 101, name: 'Alpha', price: 9_000_000, placedMs }], [101]);
  const sw = laneEntryFor(lane, 101, 10_040_000), other = laneEntryFor(lane, 101, 9_000_000);
  assert.deepEqual([sw.swingBid, sw.rung.price, sw.note], [true, 9_990_000, '24h low rolled down: Swing rule re-sets to 9,990,000']);
  assert.ok(sw.exits.B.listAt >= sw.exits.A.listAt && sw.rung.reach.n >= 2, 'both exits from the low, 5m reach over the fixture days');
  assert.deepEqual([other.swingBid, other.note, other.rung.price], [false, null, 9_990_000], 'a bid far from every ref is no Swing bid: the candidate rung');
  assert.equal(entryNote('Alpha', entryCard({ bid: { price: 10_040_000 }, swing: sw })), 'Alpha bid @ 10,040,000: 24h low rolled down: Swing rule re-sets to 9,990,000');
  assert.deepEqual(readShown(f('shown.jsonl')).map(r => [r.itemId, r.bid, r.src]), [[101, 9_990_000, 'duty']], 'the re-set level becomes a ref');
  assert.deepEqual(lane.warnings, []);
  assert.equal(laneEntryFor(run([], [], [202]), 202), null, 'outside the universe: no Swing rung');
  fs.rmSync(d, { recursive: true, force: true });
});

ok('declare-thesis plan / plan-clear: writes the temp plan store and a kind:plan history line; a bad exit plan is refused', () => {
  const CLI = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'commands', 'declare-thesis.mjs');
  const d = tmp(), env = { ...process.env, COFFER_PLAN_RECORD_PATH: path.join(d, 'plan.json'), COFFER_THESIS_HISTORY_PATH: path.join(d, 'hist.jsonl') };
  const U = loadLaneConfig().universe[0].id, NOT_U = 101;
  const run = args => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', env });
  const r = run(['plan', String(U), '--playbook', 'swing', '--exit-plan', 'A']);
  assert.equal(r.status, 0, r.stderr);
  const store = loadPlanStore(env.COFFER_PLAN_RECORD_PATH);
  assert.deepEqual(store.map(x => [x.id, x.playbook, x.exitPlan, x.source]), [[U, 'swing', 'A', 'declared']]);
  const hist = fs.readFileSync(env.COFFER_THESIS_HISTORY_PATH, 'utf8').trim().split('\n').map(l => JSON.parse(l));
  assert.deepEqual([hist[0].kind, hist[0].id, hist[0].exitPlan, typeof hist[0].declaredAt], ['plan', U, 'A', 'number']);
  const bad = run(['plan', String(U), '--playbook', 'swing', '--exit-plan', 'C']);
  assert.equal(bad.status, 1); assert.match(bad.stderr, /REFUSED/);
  const outside = run(['plan', String(NOT_U), '--playbook', 'swing', '--exit-plan', 'B']);
  assert.equal(outside.status, 1); assert.match(outside.stderr, /not in the Swing universe/);
  assert.equal(run(['plan-clear', String(U)]).status, 0);
  const again = run(['plan-clear', String(U)]);
  assert.equal(again.status, 0); assert.match(again.stdout, /nothing to clear/);
  assert.equal(fs.readFileSync(env.COFFER_THESIS_HISTORY_PATH, 'utf8').trim().split('\n').length, 2);
  assert.deepEqual(loadPlanStore(env.COFFER_PLAN_RECORD_PATH), []);
  fs.rmSync(d, { recursive: true, force: true });
});

console.log(`plan-record: ${pass} passed`);
