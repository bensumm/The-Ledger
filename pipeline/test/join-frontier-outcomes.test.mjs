#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { offerEpisodes, kmF, harrellC, score, buildRows, DEPS, MIN_N, MIN_ITEMS, FIRST_TS, ANCHOR } from '../commands/join-frontier-outcomes.mjs';
import { frozenAt } from '../lib/signal/frozen.mjs';

let pass = 0;
const ok = (name, fn) => { fn(); pass++; console.log('  ✓ ' + name); };
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const E = (ts, slot, state, o = {}) => ({ ts, slot, state, type: 'buy', itemId: 1, price: 100, qty: 10, filled: 0, ...o });

ok('offerEpisodes: placed → complete | cancelled per slot; manual, orphan and unclosed are counted out', () => {
  const { episodes, drop } = offerEpisodes([E(0, 1, 'placed'), E(60, 1, 'partial', { filled: 4 }), E(3600, 1, 'complete', { filled: 10 }),
    E(100, 2, 'placed'), E(7200, 2, 'cancelled', { filled: 3 }), E(50, 3, 'placed'), E(80, 3, 'partial', { price: 101 }), E(10, 9, 'complete'), E(20, 4, 'placed'), E(30, 5, 'complete')]);
  assert.deepEqual(episodes.map(e => [e.placed, e.end, e.done, e.filled, e.prev]), [[0, 3600, true, 10, 60], [100, 7200, false, 3, 100]]);
  assert.deepEqual(drop, { manual: 1, orphan: 1, unclosed: 2 });
});
ok('offerEpisodes: a login re-emit of the open offer keeps the first placement and stamps a terminal at that login', () => {
  const { episodes, drop } = offerEpisodes([E(0, 1, 'placed'), E(3600, 1, 'placed'), E(3601, 1, 'complete', { filled: 10 })]);
  assert.deepEqual([episodes[0].placed, episodes[0].login, drop.unclosed], [0, true, 0]);
  assert.equal(offerEpisodes([E(0, 1, 'placed'), E(3600, 1, 'placed', { qty: 11 })]).drop.unclosed, 2, 'a different qty is a new offer');
  const burst = offerEpisodes([E(0, 1, 'placed'), E(0, 2, 'placed', { itemId: 2 }), E(0, 3, 'placed', { itemId: 3 }), E(9000, 2, 'partial', { itemId: 2, filled: 1 }), E(9000, 3, 'partial', { itemId: 3, filled: 1 }), E(9001, 1, 'complete', { filled: 10 })]);
  assert.equal(burst.episodes[0].login, true, 'two other slots logging within 2s mark a login');
  assert.equal(offerEpisodes([E(0, 1, 'placed'), E(9001, 1, 'complete', { filled: 10 })]).episodes[0].login, false);
  const tie = offerEpisodes([E(0, 1, 'placed'), E(5, 1, 'cancelled'), E(5, 1, 'placed'), E(900, 1, 'complete', { filled: 10 })]);
  assert.deepEqual(tie.episodes.map(e => [e.placed, e.done]), [[0, false], [5, true]], 'same-second lines keep file order');
  const caught = offerEpisodes([E(0, 1, 'placed'), E(600, 1, 'partial', { filled: 2 }), E(3599, 1, 'placed', { filled: 2 }), E(3599, 1, 'partial', { filled: 9 }), E(3600, 1, 'complete', { filled: 10 })]);
  assert.deepEqual([caught.episodes[0].login, caught.episodes[0].prev], [true, 600], 'the login catch-up partial never becomes the interval start');
});
ok('kmF: weighted Kaplan–Meier; a cancel is censored, never a fill, and drops out of later risk sets', () => {
  const R = (u, done = true, w = 1) => ({ u, done, w });
  assert.equal(kmF([R(0.5), R(2), R(3), R(4)], 1), 0.25);
  assert.equal(kmF([R(0.5), R(0.8, false), R(2), R(3)], 1), 0.25, 'the cancel at 0.8 is not a fill');
  assert.ok(Math.abs(kmF([R(0.2, false), R(0.5), R(2), R(3)], 1) - 1 / 3) < 1e-12, 'an early cancel leaves the risk set: 1 of 3');
  assert.equal(kmF([R(0.5, true, 3), R(2, true, 1)], 1), 0.75, 'weights count');
  assert.equal(kmF([R(0.5), R(2, false)], 1), 0.5);
});
ok('harrellC: comparable when the shorter time is a completion; ties in score count half; a constant scores 0.5', () => {
  const R = (score, t, done = true) => ({ score, t, done });
  assert.equal(harrellC([R(1, 1), R(2, 2), R(3, 3)]), 1);
  assert.equal(harrellC([R(3, 1), R(2, 2), R(1, 3)]), 0);
  assert.equal(harrellC([R(5, 1), R(5, 2), R(5, 3)]), 0.5);
  assert.equal(harrellC([R(1, 1, false), R(2, 2)]), null, 'a cancel first is never comparable');
  assert.equal(harrellC([R(1, 1), R(2, 5, false)]), 1, 'a cancel that outlived a completion is slower than it');
});
ok('score: per-item calibration; realised instants stay in; RANK needs C ≥ 0.55 and beats the knee; SHARE ignores predicted instants', () => {
  const row = (i, p, h, o = {}) => ({ itemId: i % MIN_ITEMS, side: 'buy', placed: i, p, lo: h, hi: h, done: true, login: false, predInstant: false, covered: true, knee: 1, ...o });
  const good = Array.from({ length: 2 * MIN_N }, (_, i) => row(i, 2 + i, i % 2 ? 1.5 + i : 2.5 + i));
  assert.deepEqual([score(good).f1.toFixed(6), score(good).cPred > 0.9, score(good).verdict], ['0.500000', true, 'PASS']);
  assert.equal(score(good.map(r => ({ ...r, itemId: r.itemId % 3 }))).verdict, 'INSUFFICIENT', 'under MIN_ITEMS items');
  const logins = good.concat(Array.from({ length: 4 * MIN_N }, (_, i) => row(900 + i, 2, 30, { login: true, lo: 0 })));
  assert.equal(score(logins).f1.toFixed(6), '0.500000', 'login-stamped offers stay out of CALIB');
  assert.equal(score(good.map(r => ({ ...r, hi: r.hi / 10, lo: r.lo / 10 }))).calibPass, false, 'everything faster than predicted: not a median');
  assert.equal(score(good.map(r => ({ ...r, hi: r.hi * 10, lo: r.lo * 10 }))).calibPass, false, 'everything slower than predicted: not a median');
  const weak = good.map((r, i) => ({ ...r, p: i === 0 ? 1 : 500 }));
  assert.ok(score(weak).cPred > 0.5 && score(weak).cPred < 0.55, 'fixture: barely better than a constant');
  assert.equal(score(weak).rankPass, false, 'C must clear 0.55, not just the knee');
  assert.equal(score(good.map(r => ({ ...r, hi: 0.01, lo: 0.01 }))).verdict, 'FAIL', 'filled in a minute: faster, never dropped');
  assert.equal(score(good.map(r => ({ ...r, p: 5 }))).rankPass, false, 'a constant guess scores C = 0.5');
  assert.equal(score(good.map(r => ({ ...r, knee: r.hi }))).rankPass, false, 'no better than the knee');
  assert.equal(score(good.map(r => ({ ...r, knee: Infinity }))).rankN, 0, 'no 24h volume: out of both orderings');
  const heavy = [...good, ...Array.from({ length: 200 }, (_, i) => row(500 + i, 3, 30, { itemId: 99 }))];
  assert.equal(score(heavy).calibPass, true, 'one item with 200 slow offers is one item of sixteen');
  const share = [...Array.from({ length: 10 }, (_, i) => row(i, 5, 1, { predInstant: true })), ...Array.from({ length: 10 }, (_, i) => row(i, 5, 3, { covered: false, done: false }))];
  assert.equal(score(share).share.ok, false, 'instant covered offers never carry SHARE');
  const two = [...Array.from({ length: 10 }, (_, i) => row(i, 5, 1)), ...Array.from({ length: 10 }, (_, i) => row(i, 5, 3, { covered: false })), row(50, 5, 3, { login: true }), row(51, 5, 1, { login: true })];
  assert.deepEqual([score(two).share.pass, score(two).share.covered], [true, 11], 'a 2h horizon; a login-stamped complete counts only when it ended inside it');
});
ok('buildRows: as of placement, own earlier fills out; anchor, early and short history dropped; login interval', () => {
  const T0 = FIRST_TS + 20 * 86400, end = Math.floor(T0 / 300) * 300, m5 = [];
  for (let t = end - 10 * 86400; t < end + 86400; t += 300) m5.push({ timestamp: t, avgLowPrice: 100, lowPriceVolume: 1, avgHighPrice: 110, highPriceVolume: 1 });
  const read = (id, from, to) => m5.filter(b => b.timestamp >= from && b.timestamp <= to);
  const ep = (o = {}) => ({ itemId: 7, side: 'buy', price: 100, qty: 24, placed: T0, end: T0 + 7200, prev: T0, done: true, login: false, filled: 24, ...o });
  const { rows, drop } = buildRows([ep(), ep({ placed: FIRST_TS - 1 }), ep({ itemId: ANCHOR.itemId, placed: ANCHOR.from }), ep({ itemId: 8 })], [], (id, f, t) => (id === 8 ? [] : read(id, f, t)));
  assert.deepEqual(drop, { anchor: 1, early: 1, history: 1 });
  assert.deepEqual([rows.length, rows[0].p, rows[0].covered, rows[0].predInstant, rows[0].lo, rows[0].hi], [1, 2, true, false, 2, 2]);
  assert.deepEqual([buildRows([ep({ login: true, prev: T0 + 3600 })], [], read).rows[0].lo], [1], 'login-stamped: realised is (prev line, end]');
  const own = [{ ts: end - 3600, slot: 1, type: 'buy', state: 'placed', itemId: 7, price: 100, qty: 999, filled: 0, spent: 0 }];
  for (let t = end - 3600 + 300; t < end; t += 300) own.push({ ts: t, slot: 1, type: 'buy', state: 'partial', itemId: 7, price: 100, qty: 999, filled: (t - end + 3600) / 300, spent: 100 * (t - end + 3600) / 300 });
  assert.equal(buildRows([ep({ qty: 288 })], [], read).rows[0].covered, true, 'today holds exactly 288 at ≤ 100');
  assert.equal(buildRows([ep({ qty: 288 })], own, read).rows[0].covered, false, 'own fills before placement come off today');
  assert.equal(buildRows([ep({ price: 110 })], [], read).rows[0].predInstant, true, 'a bid at the newest high print is instant');
});
ok('DEPS = the static import closure; the placeholder parses as unfrozen', () => {
  const closure = new Set(), visit = rel => {
    if (closure.has(rel)) return;
    closure.add(rel);
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    for (const m of src.matchAll(/^(?:import|export)\s[^;]*?from\s+'(\.[^']+)'/gm)) visit(path.posix.normalize(path.posix.join(path.posix.dirname(rel), m[1])));
  };
  visit('pipeline/commands/join-frontier-outcomes.mjs');
  closure.delete('pipeline/commands/join-frontier-outcomes.mjs');
  assert.equal([...closure].sort().join('\n'), [...DEPS].sort().join('\n'));
  assert.equal(frozenAt(' * FROZEN-AT: <to be filled>'), null);
});
console.log(`join-frontier-outcomes: ${pass} passed`);
