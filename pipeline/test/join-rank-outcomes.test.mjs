#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { eraOf, ERA2_TS, median, ranks, weightedSpearman, fitC, joinLots, mergePositions, lastFillTs, buildUnits, buildRows, paceAt, driftAt, scanRank, scanOrdinals, score, report, mulberry32, resampler, quantile, bootstrap, holm, decideDiff,
  run, SEED, B, synthetic, DEPS, NO_PASS, MIN_N, MIN_ITEMS, C_HI, C_LO } from '../commands/join-rank-outcomes.mjs';
import { frozenAt } from '../lib/signal/frozen.mjs';

let pass = 0;
const ok = (name, fn) => { fn(); pass++; console.log('  ✓ ' + name); };
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DAY = 86400, H = 3600, close = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} ≈ ${b}`);

ok('eras split at 2026-09-30 00:00 UTC−8, never pooled', () => {
  assert.equal(ERA2_TS, Date.UTC(2026, 8, 30, 8) / 1000);
  assert.deepEqual([eraOf(ERA2_TS - 1), eraOf(ERA2_TS), eraOf(ERA2_TS + DAY)], [1, 2, 2]);
});
ok('median averages the middle pair; ranks are fractional on ties', () => {
  assert.deepEqual([median([3, 1, 2]), median([4, 1, 3, 2]), median([null, 5]), median([])], [2, 2.5, 5, null]);
  assert.deepEqual(ranks([5, 5, 1, 9]), [2.5, 2.5, 1, 4]);
});
ok('weightedSpearman: weighted Pearson on ranks, each row 1 / its item count', () => {
  const R = (itemId, s, y) => ({ itemId, s, y });
  close(weightedSpearman([R(1, 1, 1), R(1, 2, 2), R(2, 3, 0)]), -0.875 / 1.375);
  close(weightedSpearman([R(1, 1, 1), R(2, 2, 2), R(3, 3, 0)]), -0.5);
  close(weightedSpearman([R(1, 1, 10), R(2, 2, 20), R(3, 3, 30)]), 1);
  close(weightedSpearman([R(1, 1, 30), R(2, 2, 20), R(3, 3, 10)]), -1);
  assert.equal(weightedSpearman([R(1, 1, 1), R(2, 1, 2)]), null, 'a constant score has no rank variance');
  const heavy = [R(1, 1, 1), R(2, 2, 2), R(3, 3, 3), ...Array.from({ length: 20 }, (_, i) => R(9, 4 + i, 100 - i))];
  assert.ok(weightedSpearman(heavy) > 0, 'one item with 20 discordant rows weighs as one item');
});
ok('fitC: the 24h-completion MLE; boundaries when every or no campaign completed', () => {
  const rows = Array.from({ length: 40 }, (_, i) => ({ vol24: 20, qty: 10, done24: i < 30 }));
  close(fitC(rows), Math.log(4) / 2, 1e-6);
  const two = [...Array.from({ length: 10 }, (_, i) => ({ vol24: 10, qty: 10, done24: i < 5 })), ...Array.from({ length: 10 }, (_, i) => ({ vol24: 40, qty: 10, done24: i < 9 }))];
  const c = fitC(two), g = two.reduce((s, r) => { const x = r.vol24 / r.qty; return s + (r.done24 ? x * Math.exp(-c * x) / -Math.expm1(-c * x) : -x); }, 0);
  close(g, 0, 1e-6);
  assert.equal(fitC(rows.map(r => ({ ...r, done24: true }))), C_HI);
  assert.equal(fitC(rows.map(r => ({ ...r, done24: false }))), C_LO);
  assert.equal(fitC([]), null);
});

const O = (tsOpen, tsClose, o = {}) => ({ slot: 0, itemId: 1, type: 'buy', price: 100, qty: 10, filled: 10, spent: 1000, state: 'complete', tsOpen, tsClose, tsFirstFill: tsOpen + 60, ...o });
ok('joinLots: a lot joins the same-item buy campaign whose window holds its buyTs; non-sales skip', () => {
  const A = { itemId: 1, type: 'buy', offers: [O(0, 100, { state: 'cancelled' }), O(200, 500)] }, B = { itemId: 2, type: 'buy', offers: [O(0, 900, { itemId: 2 })] };
  const L = (buyTs, o = {}) => ({ itemId: 1, buyTs, sellTs: buyTs + 1000, realised: 10, ...o });
  const { buys, stat } = joinLots([A, B, { itemId: 1, type: 'sell', offers: [O(0, 900, { type: 'sell' })] }],
    [L(200), L(500), L(600), L(50, { itemId: 2 }), L(200, { withdrawn: true }), L(200, { keepRoundTrip: true }), L(200, { banked: true })]);
  assert.deepEqual([buys.length, buys[0].lots.length, buys[1].lots.length], [2, 2, 1]);
  assert.deepEqual(stat, { joined: 3, unjoined: 1, ambiguous: 0, skipped: 3 });
  const P = { itemId: 1, type: 'buy', offers: [O(0, 1000, { slot: 1 })] }, Q = { itemId: 1, type: 'buy', offers: [O(300, 800, { slot: 2 })] };
  const amb = joinLots([P, Q], [L(300), L(400)]);
  assert.deepEqual([amb.buys[0].lots.length, amb.buys[1].lots.length, amb.stat.ambiguous], [0, 2, 2], 'parallel ladders: the buy offer, else the latest placed');
  const own = joinLots([P, Q], [L(0)]);
  assert.equal(own.buys[0].lots.length, 1);
  const open = joinLots([{ itemId: 1, type: 'buy', offers: [O(0, null, { state: 'buying' })] }], [L(5000)]);
  assert.equal(open.stat.joined, 1, 'an open last offer: the window runs on');
});

const E = (ts, slot, type, state, o = {}) => ({ ts, slot, itemId: 7, type, state, price: 100, qty: 10, filled: 0, spent: 0, ...o });
const T = ERA2_TS + 20 * DAY;
const flip = (t, slot = 1, o = {}) => [E(t, slot, 'buy', 'placed', o), E(t + 600, slot, 'buy', 'cancelled', { filled: 4, spent: 400, ...o }),
  E(t + 700, slot, 'buy', 'placed', { price: 101, qty: 6, ...o }), E(t + 2000, slot, 'buy', 'complete', { price: 101, qty: 6, filled: 6, spent: 606, ...o }),
  E(t + 3 * H, slot, 'sell', 'placed', { price: 120, ...o }), E(t + 4 * H, slot, 'sell', 'complete', { price: 120, filled: 10, spent: 1200, ...o })];
ok('buildUnits: a stitched campaign, first offer bid and qty, realised summed, slot-hours to the last sell, manual out', () => {
  const { units, drop, campaigns } = buildUnits([...flip(T), ...flip(ERA2_TS - 5 * DAY, 2, { itemId: 8 }), ...flip(T, 9, { itemId: 9 })]);
  assert.equal(campaigns, 3);
  assert.equal(drop.manual, 1);
  const u = units.find(x => x.itemId === 7);
  assert.deepEqual([u.bid, u.qty, u.era, u.slotH, u.ttff, u.done24], [100, 10, 2, 4, 600, true]);
  assert.equal(u.realised, (120 - 2) * 10 - 1006);
  close(u.outcome, u.realised / 4);
  assert.equal(units.find(x => x.itemId === 8).era, 1);
  const late = [...flip(T).slice(0, 5), E(T + 5 * H, 1, 'sell', 'partial', { price: 120, filled: 4, spent: 480 }), E(T + 30 * H, 1, 'sell', 'complete', { price: 120, filled: 10, spent: 1200 })];
  const lu = buildUnits(late);
  assert.deepEqual([lu.units[0].slotH, lu.lots.fallback], [30, { tsClose: 0, sellTs: 0 }], 'slot-hours end at the sell completion, not its placement at 3h');
  const tail = [...flip(T).slice(0, 4), E(T + 3 * H, 1, 'sell', 'placed', { price: 120, qty: 12 }), E(T + 10 * H, 1, 'sell', 'partial', { price: 120, qty: 12, filled: 10, spent: 1200 }),
    E(T + 20 * H, 1, 'sell', 'partial', { price: 120, qty: 12, filled: 10, spent: 1200 }), E(T + 30 * H, 1, 'sell', 'cancelled', { price: 120, qty: 12, filled: 10, spent: 1200 })];
  assert.equal(buildUnits(tail).units[0].slotH, 10, 'the last fill event, not a later repeat or the cancel');
  assert.equal(lastFillTs([E(0, 1, 'sell', 'placed'), E(60, 1, 'sell', 'partial', { filled: 0 })], { slot: 1, itemId: 7, type: 'sell', tsOpen: 0, tsClose: 60 }), null);
});
ok('buildUnits: terminal never-filled positions are 0-gp units to the last tsClose; open ones and filled-but-unsold are apart', () => {
  const never = [E(T, 1, 'buy', 'placed'), E(T + 600, 1, 'buy', 'cancelled'), E(T + 700, 1, 'buy', 'placed', { price: 99 }), E(T + 2 * H, 1, 'buy', 'cancelled', { price: 99 })];
  const n = buildUnits(never).units[0];
  assert.deepEqual([n.kind, n.realised, n.outcome, n.slotH, n.done24, n.ttff], ['never', 0, 0, 2, false, null]);
  assert.deepEqual([buildUnits([E(T, 1, 'buy', 'placed')]).drop.open, buildUnits([E(T, 1, 'buy', 'placed')]).units.length], [1, 0], 'still open: excluded');
  const unsold = buildUnits(flip(T).slice(0, 4)).units[0];
  assert.deepEqual([unsold.kind, unsold.outcome], ['unsold', null]);
  assert.equal(buildUnits(flip(T), { keeps: new Set([7]) }).units[0].keepLots, 2);
});
ok('mergePositions: a campaign placed inside another same-item window merges, transitively; bid qty-weighted, qty summed', () => {
  const C = (from, to, item = 1) => ({ c: { itemId: item }, from, to });
  const m = mergePositions([C(0, 100), C(50, 300), C(250, 400), C(401, 500), C(60, 70, 2)]);
  assert.deepEqual(m.map(x => [x.itemId, x.from, x.to, x.parts.length]), [[1, 0, 400, 3], [2, 60, 70, 1], [1, 401, 500, 1]]);
  const ev = [E(T, 1, 'buy', 'placed', { qty: 10 }), E(T + 60, 2, 'buy', 'placed', { price: 130, qty: 30 }),
    E(T + 600, 1, 'buy', 'complete', { qty: 10, filled: 10, spent: 1000 }), E(T + 900, 2, 'buy', 'complete', { price: 130, qty: 30, filled: 30, spent: 3900 }),
    E(T + H, 3, 'sell', 'placed', { price: 150, qty: 40 }), E(T + 2 * H, 3, 'sell', 'complete', { price: 150, qty: 40, filled: 40, spent: 6000 })];
  const u = buildUnits(ev);
  assert.deepEqual([u.units.length, u.merged, u.units[0].bid, u.units[0].qty, u.units[0].placementTs, u.units[0].slotH], [1, 1, 122.5, 40, T, 2]);
});

const tape = (from, to, f = () => ({})) => {
  const out = [];
  for (let t = from; t < to; t += 300) out.push({ timestamp: t, avgLowPrice: 100, lowPriceVolume: 1, avgHighPrice: 110, highPriceVolume: 1, ...f(t) });
  return out;
};
ok('buildRows: 9-day inputs as of placement, own fills out, short history and missing inputs dropped', () => {
  const end = Math.floor(T / 300) * 300, m5 = tape(end - 15 * DAY, end + DAY, t => (t >= end - DAY && t < end - 12 * H ? { avgHighPrice: 120 } : {}));
  const read = (id, f, t) => m5.filter(b => b.timestamp >= f && b.timestamp <= t);
  const u = { itemId: 7, placementTs: T, era: 2, bid: 100, qty: 10, kind: 'sold', realised: 50, slotH: 2, outcome: 25, done24: true, ttff: 60, firstFillTs: T + 60 };
  const { rows, drop } = buildRows([u, { ...u, itemId: 8 }, { ...u, itemId: 9 }], [], (id, f, t) => id === 8 ? read(id, end - 7 * DAY, t) : id === 9 ? read(id, f, t).map(b => ({ ...b, avgHighPrice: null })) : read(id, f, t));
  assert.deepEqual(drop, { history: 1, inputs: 1 });
  assert.deepEqual([rows.length, rows[0].askEst, rows[0].vol24], [1, 115, 576]);
  assert.equal(rows[0].net, 115 - 2 - 100);
  const own = [E(end - 2 * H, 1, 'buy', 'placed'), E(end - H, 1, 'buy', 'complete', { filled: 10, spent: 1000 })];
  assert.equal(buildRows([u], own, read).rows[0].vol24, 566, 'own fills logged before placement come off the low side');
  assert.equal(buildRows([u], [E(end + 60, 1, 'buy', 'placed'), E(end + 120, 1, 'buy', 'complete', { filled: 10, spent: 1000 })], read).rows[0].vol24, 576, 'later fills stay');
  let asked = null;
  buildRows([u, { ...u, placementTs: T + DAY, firstFillTs: T + 3 * DAY }], [], (id, f, t) => { asked = t; return read(id, f, t); });
  assert.equal(asked, T + 3 * DAY + 7 * H, 'the read reaches the latest first fill + 7h');
  const us = buildRows([{ ...u, kind: 'unsold' }], [], (id, f, t) => read(id, f, t).map(b => ({ ...b, avgHighPrice: b.timestamp >= end - H ? null : b.avgHighPrice })));
  assert.deepEqual([us.rows.length, us.rows[0].pace, us.drop.inputs], [1, null, 0], 'unsold rows carry pace only, never dropped for inputs');
});
ok('paceAt: the last high in the hour before ÷ the median same-hour mean over 13 days − 1', () => {
  const end = Math.floor(T / H) * H + 1800, series = tape(end - 14 * DAY, end, t => ({ avgHighPrice: t >= end - 600 ? 99 : 100 }));
  close(paceAt(series, end), -0.01);
  const lagging = tape(end - 16 * DAY, end, t => ({ avgHighPrice: t >= end - 300 ? 107 * 0.98 : 100 + Math.round((end - t) / DAY) }));
  close(paceAt(lagging, end), -0.02, 1e-9);
  assert.equal(paceAt(series.filter(b => b.timestamp < end - H), end), null, 'no high print within 1h: no pace');
});
ok('driftAt: median low over [first fill + 5h, + 7h) ÷ bid − 1', () => {
  const series = tape(T, T + 10 * H, t => ({ avgLowPrice: t < T + 5 * H ? 50 : t < T + 6 * H ? 95 : t < T + 7 * H ? 96 : 200 }));
  close(driftAt(series, T, 100), -0.045);
  assert.equal(driftAt(series, null, 100), null);
});
ok('scanRank: the latest band screen row in the 2h before placement, as its ascending ordinal within its run', () => {
  const S = (dt, rank, o = {}) => ({ ts: T + dt, script: 'screen', mode: 'band', itemId: 7, rank, ...o }), R = xs => scanRank(scanOrdinals(xs), 7, T);
  assert.equal(R([S(-7201, 1), S(-7200, 2), S(-60, 3, { script: 'quote' }), S(-120, 4, { itemId: 8 }), S(0, 5)]), 1, 'alone in its run: ordinal 1');
  assert.equal(R([S(-7200, 2), S(-7200, 50, { itemId: 8 }), S(-7200, 0.5, { itemId: 9 })]), 2, 'middle of three');
  assert.equal(R([S(-60, 1, { mode: 'churn' }), S(-60, 9e9, { mode: 'churn', itemId: 8 }), S(-90, 7), S(-90, 3, { itemId: 8 })]), 2, 'band only; higher rank = higher ordinal');
  assert.equal(R([S(-7201, 1)]), null);
  assert.equal(R([S(-1, null)]), null);
  assert.deepEqual(scanOrdinals([S(0, 5), S(0, 5, { itemId: 8 })]).map(x => x.ord), [1.5, 1.5], 'run ties share an ordinal');
});

const row = (i, era, o = {}) => ({ itemId: i % MIN_ITEMS, era, net: 10, qty: 1 + ((i * 7) % 30), get vol24() { return this.qty * (i + 1); },
  get outcome() { return i + 1; }, realised: 1, done24: i % 3 > 0, pace: null, drift: null, ttff: 60, dRank: null, ...o });
const eraRows = (era, n, o = {}) => Array.from({ length: n }, (_, i) => row(i, era, o));
const anti = (era, n, mod) => Array.from({ length: n }, (_, i) => ({ ...row(i, era), itemId: 100 + (i % mod), outcome: n - i }));
ok('mulberry32 / bootstrap: the pinned seed gives a fixed, repeatable stream', () => {
  const r = mulberry32(SEED);
  assert.deepEqual([r(), r(), r()], [0.41521963849663734, 0.8179832799360156, 0.5915262366179377]);
  assert.equal(B, 2000);
  const st = [eraRows(1, 20)], f = rs => rs[0].reduce((s, x) => s + x.outcome, 0);
  assert.deepEqual(bootstrap(st, f), bootstrap(st, f));
  assert.equal(bootstrap(st, () => null).every(v => v === -Infinity), true, 'an undefined statistic counts as −∞');
});
ok('resampler: items drawn with replacement per stratum, each draw a new item, rows of an item kept together', () => {
  const st = [[{ itemId: 'x', v: 1 }, { itemId: 'x', v: 2 }, { itemId: 'y', v: 3 }], [{ itemId: 'z', v: 4 }]], out = resampler(st)(mulberry32(1));
  assert.equal(new Set(out[0].map(r => r.itemId)).size <= 2, true);
  assert.ok(out[0].length === 2 || out[0].length === 3 || out[0].length === 4);
  assert.deepEqual(out[1], [{ itemId: 0, v: 4 }]);
  const dup = resampler([[{ itemId: 'x', v: 1 }, { itemId: 'y', v: 2 }]])(() => 0);
  assert.deepEqual(dup[0].map(r => r.itemId), [0, 1], 'a repeated item is relabelled per draw');
  assert.deepEqual([quantile([1, 2, 3, 4], 0.5), quantile([-Infinity, 5], 0.5), quantile([], 0.5)], [2.5, -Infinity, null]);
});
ok('holm: ascending p against 0.05/3, 0.05/2, 0.05, strict, stopping at the first failure', () => {
  const pass = h => Object.fromEntries(Object.entries(h).map(([k, v]) => [k, v.pass]));
  assert.deepEqual(pass(holm({ b: 0.01, c: 0.02, d: 0.04 })), { b: true, c: true, d: true });
  assert.deepEqual(pass(holm({ b: 0.03, c: 0.001, d: 0.04 })), { b: false, c: true, d: false }, 'd would clear 0.05 but Holm stopped at b');
  assert.deepEqual(pass(holm({ b: 0.05 / 3, c: 1, d: 1 })), { b: false, c: false, d: false }, 'p equal to α fails');
  const h = holm({ b: 0.2, c: 0.001, d: 0.01 });
  assert.deepEqual(['b', 'c', 'd'].map(k => [h[k].step, +h[k].alpha.toFixed(4)]), [[3, 0.05], [1, 0.0167], [2, 0.025]]);
});
ok('rank: (b) passes on a clear margin and is adopted; (c) reads era 2 only; (d) absent never passes', () => {
  const s = score([...eraRows(1, MIN_N), ...eraRows(2, MIN_N)]);
  assert.ok(s.cands.b.point > 0.5 && s.cands.b.lb > 0 && s.cands.b.p < 0.05 / 3);
  assert.deepEqual([s.cands.b.pass, s.cands.d.pass, s.cands.c.eras, s.rankVerdict], [true, false, [2], 'rank on (b) net ÷ (qty / vol24)']);
  assert.ok(report(s).some(l => /^\(b\) .*era 1 .*\[.*era 2 .*\[.*combined .*\[/.test(l)), 'point and 95% CI per era and combined');
});
ok('rank: the per-era sign check binds only on eras with ≥ 15 units on ≥ 8 items', () => {
  const big = eraRows(1, 2 * MIN_N);
  const s = score([...big, ...anti(2, 15, 8)]);
  assert.ok(s.cands.b.point > 0 && s.cands.b.eraM[1] < 0);
  assert.deepEqual([s.cands.b.signOk, s.cands.b.pass, s.rankVerdict], [false, false, NO_PASS]);
  assert.equal(score([...big, ...anti(2, 14, 8)]).cands.b.signOk, true, '14 units: the era is not checked');
  assert.deepEqual(score([...big, ...anti(2, 14, 8)]).cands.b.used, [1], 'and not combined');
  assert.equal(score([...big, ...anti(2, 15, 7)]).cands.b.signOk, true, '7 items: the era is not checked');
});
ok('rank: the scored set needs ≥ 30 units on ≥ 15 items', () => {
  const spread = (n1, n2) => [...eraRows(1, n1), ...eraRows(2, n2).map(r => ({ ...r, itemId: r.itemId + 50, vol24: r.vol24, outcome: r.outcome }))];
  assert.equal(score(spread(15, 14)).cands.b.sizeOk, false, '29 units on 29 items');
  assert.equal(score(spread(15, 15)).cands.b.sizeOk, true);
  const few = [...eraRows(1, MIN_N), ...eraRows(2, MIN_N)].map(r => ({ ...r, itemId: r.itemId % 14, vol24: r.vol24, outcome: r.outcome }));
  assert.deepEqual([score(few).cands.b.sizeOk, score(few).cands.b.pass], [false, false]);
});
ok('rank: (d) scores its subset against (a) there; with several passes the largest Holm lower bound wins', () => {
  const base = [...eraRows(1, MIN_N), ...eraRows(2, MIN_N)].map((r, i) => ({ ...r, vol24: r.vol24, outcome: r.outcome, dRank: r.outcome }));
  const s = score(base);
  assert.deepEqual([s.cands.d.n, s.cands.b.pass, s.cands.d.pass], [[MIN_N, MIN_N], true, true]);
  assert.equal(s.winner, s.cands.b.lb >= s.cands.d.lb ? 'b' : 'd');
  assert.deepEqual(score(base.map((r, i) => ({ ...r, dRank: i % 2 ? r.dRank : null }))).cands.d.n, [MIN_N / 2, MIN_N / 2], 'only rows with a scan rank');
  const flip = score(base.map(r => ({ ...r, net: r.qty, vol24: r.vol24, outcome: r.outcome })));
  assert.equal(flip.winner, ['b', 'c', 'd'].filter(k => flip.cands[k].pass).sort((x, y) => flip.cands[y].lb - flip.cands[x].lb)[0] ?? null);
});
ok('rank: a stratum under the era floor is left out of the combine; none qualifying is a clean not-pass', () => {
  const healthy = eraRows(2, MIN_N).map(r => ({ ...r, vol24: r.vol24, outcome: r.outcome, dRank: r.outcome }));
  const s = score([row(0, 1, { dRank: 5 }), ...eraRows(1, MIN_N).slice(1), ...healthy]);
  assert.deepEqual([s.cands.d.used, s.cands.d.n, s.cands.d.pass], [[2], [1, MIN_N], true], '(d) passes on era 2 alone');
  assert.ok(report(s).some(l => l.startsWith('(d) ') && l.includes('combined over era 2 ')));
  const flat = score([...eraRows(1, MIN_N, { dRank: 5 }), ...healthy]);
  assert.deepEqual([flat.cands.d.eraM[0], flat.cands.d.used, flat.cands.d.pass], [null, [2], true], 'an undefined era margin is left out, not fatal');
  const none = score([...eraRows(1, 10), ...eraRows(2, 10)]);
  assert.deepEqual([none.cands.b.used, none.cands.b.point, none.cands.b.p, none.cands.b.pass], [[], null, 1, false]);
});
ok('decideDiff: too few, YES at the bar, NO under it, NO on a checked era of the wrong sign', () => {
  assert.equal(decideDiff([{ nx: 19, ny: 30, diff: 1 }, { nx: 0, ny: 0, diff: null }], 0.1).text, 'NO (too few: 19/30)');
  assert.equal(decideDiff([{ nx: 10, ny: 10, diff: 0.1 }, { nx: 10, ny: 10, diff: 0.1 }], 0.1).text, 'YES');
  assert.equal(decideDiff([{ nx: 10, ny: 10, diff: 0.0999 }, { nx: 10, ny: 10, diff: 0.0999 }], 0.1).text, 'NO');
  assert.equal(decideDiff([{ nx: 30, ny: 30, diff: 0.3 }, { nx: 10, ny: 10, diff: -0.05 }], 0.1).text, 'NO', 'combined 0.2125 but era 2 disagrees');
  assert.equal(decideDiff([{ nx: 30, ny: 30, diff: 0.3 }, { nx: 9, ny: 10, diff: -0.05 }], 0.1).text, 'YES', 'era 2 has 9 in a group: unchecked');
  close(decideDiff([{ nx: 30, ny: 10, diff: 0.2 }, { nx: 5, ny: 15, diff: 0.05 }], 0.1).comb, (0.2 * 7.5 + 0.05 * 3.75) / 11.25);
  assert.notEqual(decideDiff([{ nx: 25, ny: 25, diff: 0.001 }, { nx: 1, ny: 200, diff: 1.0 }], 0.1).text, 'YES', 'one unit in a group cannot carry an era');
});
ok('score: pace (lagging < −1%) and fast fill (ttff ≤ 900s fast) decide now, with a bootstrap CI', () => {
  const pace = [...eraRows(1, 40).map((r, i) => ({ ...r, pace: i < 20 ? -0.02 : -0.01, realised: (i < 20 && i < 6) || (i >= 20 && i < 22) ? -1 : 1 })),
    ...eraRows(2, 40).map((r, i) => ({ ...r, pace: i < 20 ? -0.05 : 0, realised: (i < 20 && i < 5) || (i >= 20 && i < 22) ? -1 : 1 }))];
  const s = score(pace);
  assert.deepEqual([s.pace.eras.map(e => [e.nx, e.ny]), s.paceVerdict], [[[20, 20], [20, 20]], 'YES']);
  assert.ok(s.pace.ci[0] < s.pace.comb && s.pace.comb < s.pace.ci[1]);
  const fast = [...eraRows(1, 40).map((r, i) => ({ ...r, ttff: i < 20 ? 900 : 901, drift: i < 20 ? -0.03 : -0.01 })), ...eraRows(2, 40).map((r, i) => ({ ...r, ttff: i < 20 ? 900 : 901, drift: i < 20 ? -0.01 : -0.012 }))];
  const f = score(fast);
  assert.deepEqual([f.fast.eras[0].ny, f.fastVerdict], [20, 'NO'], 'combined 0.009 under the bar');
  assert.equal(score(fast.slice(0, 30)).fastVerdict, 'NO (too few: 10/20)');
  const near = [...eraRows(1, 40).map((r, i) => ({ ...r, ttff: i < 20 ? 60 : 1000, drift: i < 20 ? -0.022 : -0.01 })), ...eraRows(2, 40).map((r, i) => ({ ...r, ttff: i < 20 ? 60 : 1000, drift: i < 20 ? -0.016 : -0.01 }))];
  assert.equal(score(near).fastVerdict, 'NO', 'combined 0.009, both eras positive: under the 0.01 bar');
  const loss = (n, k) => Array.from({ length: n }, (_, i) => i < k);
  const p9 = [...loss(100, 19).map((l, i) => row(i, 1, { pace: -0.02, realised: l ? -1 : 1 })), ...loss(100, 10).map((l, i) => row(i, 1, { pace: 0, realised: l ? -1 : 1 }))];
  assert.equal(score(p9).paceVerdict, 'NO', '9 points: under the 10-point bar');
});
ok('score: filled-but-unsold rows never score; never-filled rows score at 0 and are counted per era', () => {
  const base = [...eraRows(1, MIN_N), ...eraRows(2, MIN_N)];
  const extra = [row(900, 1, { kind: 'unsold', outcome: null, pace: -0.05 }), row(901, 1, { kind: 'unsold', outcome: null, pace: 0 }), row(902, 1, { kind: 'unsold', outcome: null, pace: null }), row(903, 2, { kind: 'never', realised: 0, outcome: 0 })];
  const s = score([...base, ...extra]);
  assert.deepEqual([s.eras[1].n, s.eras[1].unsold, s.eras[2].n, s.eras[2].never], [MIN_N, { lag: 1, non: 1, none: 1 }, MIN_N + 1, 1]);
  assert.ok(run(synthetic()).lines.some(l => /era 1 descriptive: never-filled 0 .*filled-but-unsold 0/.test(l)));
});
ok('score: c is fitted on era 1 only', () => {
  const base = [...eraRows(1, MIN_N), ...eraRows(2, MIN_N)];
  assert.equal(score(base).c, score([...eraRows(1, MIN_N), ...eraRows(2, MIN_N, { done24: true })]).c);
  assert.notEqual(score(base).c, score([...eraRows(1, MIN_N, { done24: true }), ...eraRows(2, MIN_N)]).c);
});
ok('run(synthetic): end to end on the fixture market, nothing real', () => {
  const r = run(synthetic());
  assert.equal(r.drop.history + r.drop.inputs + r.drop.open, 0);
  assert.ok(r.score.eras[1].dN === 32 && r.score.cands.d.point != null, '(d) scores on multi-item runs');
  assert.equal(r.score.eras[1].n, 32);
  assert.ok(r.lines.some(l => l === `RANK DECISION: ${NO_PASS}`));
  assert.ok(!r.lines.some(l => /INCONCLUSIVE|UNDERPOWERED|re-run/i.test(l)), 'every verdict decides now');
});
ok('DEPS = the static import closure; the placeholder parses as unfrozen; the study is pinned', () => {
  const closure = new Set(), visit = rel => {
    if (closure.has(rel)) return;
    closure.add(rel);
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    for (const m of src.matchAll(/^(?:import|export)\s[^;]*?from\s+'(\.[^']+)'/gm)) visit(path.posix.normalize(path.posix.join(path.posix.dirname(rel), m[1])));
  };
  visit('pipeline/commands/join-rank-outcomes.mjs');
  closure.delete('pipeline/commands/join-rank-outcomes.mjs');
  assert.equal([...closure].sort().join('\n'), [...DEPS].sort().join('\n'));
  assert.equal(frozenAt(' * FROZEN-AT: (placeholder)'), null);
  assert.match(frozenAt(fs.readFileSync(path.join(ROOT, 'pipeline/commands/join-rank-outcomes.mjs'), 'utf8')) ?? '', /^[0-9a-f]{7,40}$/, 'the study is pinned');
});
console.log(`join-rank-outcomes: ${pass} passed`);
