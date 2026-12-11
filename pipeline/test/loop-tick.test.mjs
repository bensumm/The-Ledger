#!/usr/bin/env node
/**
 * loop-tick.test.mjs — fixtures for run-loop's pace glue (pipeline/lib/loop/tick.mjs): what one
 * tick recommends from a book + the watch pass's pace block + a loop-state.json of any vintage.
 * Synthetic only. Run: node pipeline/test/loop-tick.test.mjs.
 */
import assert from 'node:assert/strict';
import { paceTick, HOLD_MAX, muteState, loopStatus, offerFills, watchPaceBlock } from '../lib/loop/tick.mjs';
import { PACE_DEEP_MIN, PACE_GLANCE_MIN, PACE_DEAD_FACTOR } from '../lib/loop/pace.mjs';

let pass = 0;
const ok = (name, fn) => { fn(); pass++; console.log('  ✓ ' + name); };
console.log('run-loop pace glue:');

const T0 = 1_800_000_000_000, MIN = 60_000;
const offer = (slot, side, extra = {}) => ({ slot, side, itemId: 100 + slot, price: 100_000, qty: 10, filled: 0, placedTs: 5, ...extra });
const book = (over = {}) => ({ open: 0, closed: 50, awaitingRebuy: 0, offers: [], ...over });
const wOffer = (side, verdict, placement) => ({ side, qty: 10, filled: 0, verdict, placement });
const watch = (over = {}) => ({ lots: 0, alerts: 0, classCadenceMin: 15, offers: [], ...over });
// run consecutive ticks, each `gapMin` after the last, feeding the state forward
const run = (steps, state = {}, gapMin = 15) => steps.map((s, i) => {
  const r = paceTick({ state, now: T0 + i * gapMin * MIN, dueMin: 15, capMin: 15, scanMin: 15, restart: '--watch 30 --scan 15', ...s });
  state = r.state;
  return r;
});

ok('empty book: DRY, then IDLE → STOP on the second tick, restart line echoes the flags', () => {
  const [a, b] = run([{ book: book(), watch: watch({ classCadenceMin: null }) }, { book: book(), watch: watch({ classCadenceMin: null }) }]);
  assert.equal(a.rec.tier, 'DRY'); assert.equal(a.rec.stop, false); assert.equal(a.rec.nextWakeMin, 15);
  assert.equal(a.rec.startable, false);
  assert.equal(b.rec.tier, 'IDLE'); assert.equal(b.rec.stop, true); assert.equal(b.rec.nextWakeMin, null);
  assert.match(b.line, /^# pace: IDLE → STOP the loop \(.*\)\. Restart: \/loop node pipeline\/commands\/run-loop\.mjs --watch 30 --scan 15$/);
});

ok('a stopped loop that keeps firing on an empty book keeps saying STOP', () => {
  const [, b, c] = run([{ book: book() }, { book: book() }, { book: book() }]);
  assert.equal(b.rec.stop, true); assert.equal(c.rec.stop, true);
});

ok(`one deep bid → DEEP ~${PACE_DEEP_MIN}m, and the next-due line is flagged slower`, () => {
  const [a] = run([{ book: book({ offers: [offer(1, 'buy')] }), watch: watch({ offers: [wOffer('buy', 'BID-OK', 'deep')] }) }]);
  assert.equal(a.rec.tier, 'DEEP'); assert.equal(a.rec.nextWakeMin, PACE_DEEP_MIN);
  assert.equal(a.slower, true); assert.equal(a.rec.startable, true);
  assert.match(a.line, /^# pace: DEEP → next wake ~60m \(/);
});

ok('a watch alert on the deep-bid book tightens to ACTIVE the same tick', () => {
  const b1 = book({ offers: [offer(1, 'buy')] }), deep = [wOffer('buy', 'BID-OK', 'deep')];
  const [a, b] = run([{ book: b1, watch: watch({ offers: deep }) }, { book: b1, watch: watch({ offers: deep, alerts: 1 }) }], {}, 60);
  assert.equal(a.rec.tier, 'DEEP'); assert.equal(b.rec.tier, 'ACTIVE');
});

ok('a tier faster than the caps wakes at the next due action, never sooner', () => {
  const [a] = run([{ book: book({ open: 1 }), watch: watch({ lots: 1, classCadenceMin: 3 }) }]);
  assert.equal(a.rec.tier, 'ACTIVE'); assert.equal(a.rec.nextWakeMin, 15); assert.equal(a.slower, false);
  assert.match(a.line, /tier 3m, next work due in 15m/);
});

ok('no watch block (watch off / stale report) falls back to the raw book: GLANCE, never DEEP', () => {
  const [a] = run([{ book: book({ offers: [offer(1, 'buy')] }), watch: null }]);
  assert.equal(a.rec.tier, 'GLANCE'); assert.equal(a.rec.nextWakeMin, PACE_GLANCE_MIN); assert.equal(a.slower, false);
});

ok('a new offer, a partial fill, a closed lot and a new lot each tighten a running loop', () => {
  const held = { book: book({ open: 1, offers: [offer(1, 'sell')] }), watch: watch({ lots: 1, offers: [wOffer('sell')] }) };
  const cases = {
    'new offer': book({ open: 1, offers: [offer(1, 'sell'), offer(2, 'buy')] }),
    'partial fill': book({ open: 1, offers: [offer(1, 'sell', { filled: 4 })] }),
    'closed lot': book({ open: 1, closed: 51, offers: [offer(1, 'sell')] }),
    'new lot': book({ open: 2, offers: [offer(1, 'sell')] }),
  };
  for (const [name, b] of Object.entries(cases)) {
    const [a, c] = run([held, { book: b, watch: held.watch }]);
    assert.equal(a.rec.tier, 'GLANCE', name); assert.equal(c.rec.tier, 'ACTIVE', name);
    assert.equal(c.log.fills + c.log.fresh > 0, true, name); assert.equal(c.log.sinceMin, 15, name);
  }
  const [first] = run([held]);
  assert.deepEqual(first.log, { at: T0, tier: 'GLANCE', wakeMin: 15, sinceMin: null, fills: 0, fresh: 0, alerts: 0, newAlerts: 0, alertKeys: null, held: false });
});

ok('an old or missing loop-state.json is a fresh start: computed tier, no phantom deltas', () => {
  const b = book({ open: 2, offers: [offer(1, 'buy')] }), w = watch({ lots: 2, offers: [wOffer('buy', 'BID-OK', 'committed')] });
  for (const state of [{}, { watch: 1, scan: 2 }, { recommend: 'garbage', lastOfferKeys: 7, idleTicks: 'x' }]) {
    const r = paceTick({ state, book: b, watch: w, now: T0, dueMin: 15, scanMin: 15 });
    assert.equal(r.rec.tier, 'GLANCE'); assert.deepEqual(r.state.lastOfferKeys, offerFills(b.offers));
    assert.equal(r.state.idleTicks, 0); assert.equal(r.state.muted, false);
  }
  assert.equal(paceTick({ state: { watch: 1, scan: 2 }, book: b, watch: w, now: T0 }).state.scan, 2);
});

ok('a loop presumed dead restarts on the book as it stands: a deep bid goes straight to DEEP', () => {
  const stale = { recommend: { tier: 'ACTIVE', nextWakeMin: 5, stop: false, at: T0 - (PACE_DEAD_FACTOR * 5 + 1) * MIN }, lastOfferKeys: {}, lastOpenCount: 0, lastClosedCount: 1 };
  const r = paceTick({ state: stale, book: book({ offers: [offer(1, 'buy')] }), watch: watch({ offers: [wOffer('buy', 'BID-BEHIND', 'committed')] }), now: T0, dueMin: 15 });
  assert.equal(r.rec.tier, 'DEEP');
});

ok('--mute holds over the snapshot, a reprice or new offer un-mutes, --unmute clears', () => {
  const o1 = offer(1, 'buy');
  let state = muteState({}, [o1, offer(9, 'sell', { filled: 10 })], true);
  assert.deepEqual(state.mutedKeys, Object.keys(offerFills([o1])));
  const same = paceTick({ state, book: book({ offers: [o1] }), now: T0 });
  assert.equal(same.state.muted, true); assert.match(same.line, /auto-start MUTED$/);
  const fewer = paceTick({ state: same.state, book: book(), now: T0 + MIN });
  assert.equal(fewer.state.muted, true);
  const fresh = paceTick({ state: fewer.state, book: book({ offers: [offer(2, 'buy')] }), now: T0 + 2 * MIN });
  assert.equal(fresh.state.muted, false); assert.equal('mutedKeys' in fresh.state, false);
  assert.match(fresh.line, /un-muted: new offer$/);
  const repriced = paceTick({ state, book: book({ offers: [{ ...o1, price: 100_001 }] }), now: T0 });
  const noise = paceTick({ state, book: book({ offers: [o1, offer(4, 'sell', { price: 50 })] }), now: T0 });
  assert.equal(noise.state.muted, true);
  assert.equal(repriced.state.muted, false);
  assert.equal(muteState(state, [], false).muted, false);
});

ok('loopStatus: START only when dead, armed and exposed; a tick makes the second check RUNNING', () => {
  const exposed = book({ open: 1 });
  assert.equal(loopStatus({ state: {}, book: exposed, now: T0 }).start, true);
  assert.equal(loopStatus({ state: {}, book: book(), now: T0 }).start, false);
  const muted = muteState({}, [], true);
  assert.equal(loopStatus({ state: muted, book: exposed, now: T0 }).start, false);
  assert.equal(loopStatus({ state: muted, book: book({ offers: [offer(3, 'buy')] }), now: T0 }).start, true);
  const ticked = paceTick({ state: {}, book: exposed, watch: watch({ lots: 1 }), now: T0, dueMin: 15 }).state;
  const again = loopStatus({ state: ticked, book: exposed, now: T0 + MIN });
  assert.equal(again.start, false); assert.match(again.line, /^# loop: RUNNING \(last tick 1m ago at GLANCE\) · armed · book 1 lot, 0 offers → leave it$/);
  const stopped = run([{ book: book() }, { book: book() }])[1].state;
  assert.match(loopStatus({ state: stopped, book: exposed, now: T0 + 16 * MIN }).line, /presumed DEAD \(stopped itself, .*→ START/);
});

ok('watchPaceBlock: a bid takes the shared verdict + deep|committed placement off its item row; an ask and a rowless bid stay unclassified', () => {
  const row = { quickBuy: 1000, optBuy: 980, band: { lo: 980 }, mom: 'flat', reliable: true, falling: false };
  const bid = (item, offer) => ({ state: 'BUYING', item, qty: 2, max: 10, offer });
  const blk = watchPaceBlock({
    items: [{ id: 1, row }, { id: 2, row: { ...row, mom: 'breakdown' } }], lots: 1, alerts: 0, cadence: Infinity,
    bids: [bid(1, 990), bid(1, 900), bid(1, 1000), bid(2, 990), bid(3, 990)],
    others: [{ state: 'SELLING', item: 1, qty: 0, max: 5, offer: 1100 }, { state: 'BUYING', item: 4, qty: 0, max: 5, offer: 10 }],
  });
  assert.equal(blk.classCadenceMin, null);
  assert.deepEqual(blk.offers.map(o => [o.side, o.verdict, o.placement]), [
    ['sell', null, null], ['buy', null, null],
    ['buy', 'BID-OK', 'committed'], ['buy', 'BID-BEHIND', 'deep'], ['buy', 'CROSSING', 'committed'],
    ['buy', 'CANCEL-BID', 'committed'], ['buy', null, null],
  ]);
  assert.deepEqual(blk.offers[2], { side: 'buy', qty: 10, filled: 2, verdict: 'BID-OK', placement: 'committed' });
  const deepOnly = watchPaceBlock({ items: [{ id: 1, row }], bids: [bid(1, 900)] });
  const t = paceTick({ state: {}, book: book({ offers: [offer(1, 'buy')] }), watch: deepOnly, now: T0, dueMin: 15 });
  assert.equal(t.rec.tier, 'DEEP');
});

ok('a watch pass that left no fresh block holds ACTIVE instead of loosening past the alert', () => {
  const b1 = book({ open: 1 }), w = watch({ lots: 1, alerts: 1 });
  const [, missed] = run([{ book: b1, watch: w }, { book: b1, watch: null, watchMissed: true }]);
  assert.equal(missed.rec.tier, 'ACTIVE'); assert.match(missed.line, /no fresh watch read, holding ACTIVE/);
  const [, off] = run([{ book: b1, watch: w }, { book: b1, watch: null }]);
  assert.equal(off.rec.tier, 'GLANCE');
  const miss = { book: book(), watch: null, watchMissed: true };
  const ticks = run([{ book: b1, watch: w }, ...Array(HOLD_MAX + 5).fill(miss)]);
  assert.ok(ticks.slice(1, HOLD_MAX + 1).every(t => t.rec.tier === 'ACTIVE' && t.log.held));
  assert.ok(ticks.at(-1).rec.stop, 'a watch pass that keeps failing cannot pin the loop at ACTIVE');
});

ok('loopStatus does not re-START a book a tick already judged empty; a new offer or lot re-arms it', () => {
  const raw = book({ open: 1 }), empty = watch({ classCadenceMin: null });
  const ticks = run([{ book: raw, watch: empty }, { book: raw, watch: empty }]);
  for (const [i, t] of ticks.entries()) {
    const st = loopStatus({ state: t.state, book: raw, now: T0 + (i * 15 + 500) * MIN });
    assert.equal(st.start, false); assert.match(st.line, /book empty → leave it$/);
  }
  const s2 = ticks[1].state, later = T0 + 600 * MIN;
  assert.equal(loopStatus({ state: s2, book: book({ open: 2 }), now: later }).start, true);
  assert.equal(loopStatus({ state: s2, book: book({ open: 1, offers: [offer(1, 'buy')] }), now: later }).start, true);
  assert.equal(loopStatus({ state: s2, book: book({ open: 1, offers: [offer(1, 'sell', { price: 50 })] }), now: later }).start, false);
  assert.equal(loopStatus({ state: s2, book: book({ open: 1, closed: 51 }), now: later }).start, true, 'a lot that closed and refilled unseen re-arms');
});

const alertReason = t => t.rec.reasons.some(r => /alert/.test(r));
ok('an alert paces once, on the tick it first fires; a new one tightens again; keyless blocks count every alert', () => {
  const b1 = book({ open: 1 }), k = keys => watch({ lots: 1, alerts: keys.length, alertKeys: keys, classCadenceMin: null });
  const [a, b, c] = run([{ book: b1, watch: k(['FADE|1']) }, { book: b1, watch: k(['FADE|1']) }, { book: b1, watch: k(['FADE|1', 'UNDERWATER|2']) }]);
  assert.equal(a.log.newAlerts, 1); assert.ok(alertReason(a));
  assert.equal(b.log.newAlerts, 0); assert.ok(!alertReason(b), b.line);
  assert.equal(c.log.newAlerts, 1); assert.ok(alertReason(c));
  assert.equal(run([{ book: b1, watch: watch({ lots: 1, alerts: 2 }) }])[0].log.newAlerts, 2);
  const [, scanOnly] = run([{ book: b1, watch: k(['FADE|1']) }, { book: b1, watch: null }]);
  assert.deepEqual(scanOnly.state.lastAlertKeys, ['FADE|1'], 'a tick with no watch pass keeps the last keys');
});

ok('an hourly loop under a 15m wake still remembers a standing alert; a standing CANCEL-BID does not re-pace', () => {
  const b1 = book({ open: 1 }), k = keys => watch({ lots: 1, alerts: keys.length, alertKeys: keys, classCadenceMin: null });
  const ticks = run([{ book: b1, watch: k(['UNDERWATER|5']) }, { book: b1, watch: k(['UNDERWATER|5']) }, { book: b1, watch: k(['UNDERWATER|5']) }].map(s => ({ ...s, dueMin: null })), {}, 60);
  assert.deepEqual(ticks.map(x => x.log.newAlerts), [1, 0, 0]);
  const cb = { side: 'buy', qty: 10, filled: 0, verdict: 'CANCEL-BID', placement: 'committed' };
  const kc = watch({ lots: 1, alerts: 1, alertKeys: ['CANCEL-BID|7'], offers: [cb], classCadenceMin: null });
  const [, again] = run([{ book: b1, watch: kc }, { book: b1, watch: kc }].map(s => ({ ...s, dueMin: null })), {}, 60);
  assert.ok(!alertReason(again), again.line);
  const [, late] = run([{ book: b1, watch: k(['UNDERWATER|5']) }, { book: b1, watch: k(['UNDERWATER|5']) }], {}, 7 * 60);
  assert.equal(late.log.newAlerts, 1, 'past ALERT_MEMORY_MS a standing alert counts as new');
});

console.log(`\n${pass} passed`);
