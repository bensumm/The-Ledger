/** digest-extras.test.mjs — the lines under the scan digest and the numeric rows behind them. PURE. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildDigestRows, buildLaneRows, sizeDigestRow, sizeLine, digestDiffLine, readDigestPrev, writeDigestPrev, nicheLine, coverageLine, dayShareText, expectLaneRows, writeExpectLog } from '../lib/render/digest-extras.mjs';
import { selectDigestRows, buildDigestBlock, applyCard } from '../commands/screen-flip-niches.mjs';
import { digestReachAndPlacement } from '../lib/signal/digest.mjs';

const R = { id: 1, name: 'X', nicheKey: 'band', grade: 'A', verdict: 'fill-now', bid: 1000, ask: 1100, netEach: 78, be: 1021,
  reachHit: 2, reachDays: 3, reachBasis: 'recent', limit: 100, volDay: 1e6, deployUnits: 250 };

test('digestRows: numeric, and null where unknown', () => {
  const [d] = buildDigestRows([R], { prevOf: () => 'mirage top' });
  assert.deepEqual(d, { itemId: 1, name: 'X', mode: 'band', grade: 'A', verdict: 'fill-now', bid: 1000, ask: 1100, netEach: 78, roi: 7.8,
    be: 1021, reachHit: 2, reachDays: 3, reachBasis: 'recent', limit: 100, units: null, gp: null, windows: null, bound: null, dayShare: null, prev: 'mirage top' });
  const [n] = buildDigestRows([{ id: 2, name: 'Y' }]);
  for (const k of ['bid', 'ask', 'netEach', 'roi', 'be', 'reachHit', 'reachDays', 'limit', 'units', 'gp', 'windows', 'bound', 'prev']) assert.equal(n[k], null, k);
});

test('laneRows: numeric, sized by the digest helper, null where unknown', () => {
  const [l] = buildLaneRows([R], { sizeOf: r => sizeDigestRow(r, { capital: 1e9, bought: 70 }) });
  assert.deepEqual(l, { itemId: 1, name: 'X', mode: 'band', grade: 'A', bid: 1000, ask: 1100, netEach: 78, be: 1021, limit: 100, volDay: 1e6, units: 30, gpPerWindow: 2340 });
  assert.equal(buildLaneRows([R], { sizeOf: () => ({ units: 0 }) })[0].gpPerWindow, 0);
  const [n] = buildLaneRows([{ id: 2, name: 'Y', nicheKey: 'churn' }]);
  assert.equal(n.mode, 'churn');
  for (const k of ['grade', 'bid', 'ask', 'netEach', 'be', 'limit', 'volDay', 'units', 'gpPerWindow']) assert.equal(n[k], null, k);
});

test('selectDigestRows is exactly the set buildDigestBlock renders', () => {
  const pool = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, name: `item${i + 1}`, rank: 100 - i, bigTicket: i > 9 }));
  const { main, bigExtra } = selectDigestRows(pool);
  assert.equal(main.length, 8);
  assert.deepEqual(bigExtra.map(r => r.id), [11, 12]);
  const block = buildDigestBlock(pool);
  for (const r of pool) assert.equal(block.includes(`| ${r.name} |`), main.includes(r) || bigExtra.includes(r), r.name);
});

test('reach counts follow the basis the fraction was read on', () => {
  const his = [10, 20, 30, 40], row = { optSell: 35, quickBuy: 25 }, spec = { fillShape: 'asym' };
  const recent = digestReachAndPlacement({ spec, row, his, askReachExtra: { reachedDays: 4, nDays: 14, recentHit: 1, recentDays: 3 } });
  assert.deepEqual([recent.reachHit, recent.reachDays], [1, 3]);
  const full = digestReachAndPlacement({ spec, row, his, askReachExtra: { reachedDays: 4, nDays: 14 } });
  assert.deepEqual([full.reachHit, full.reachDays], [4, 14]);
  const guarded = digestReachAndPlacement({ spec, row: { ...row, quickStale: { sell: true } }, his });
  assert.deepEqual([guarded.reachHit, guarded.reachDays], [2, 4]);
  const none = digestReachAndPlacement({ spec: { fillShape: 'symmetric' }, row: { optSell: 20 }, his });
  assert.deepEqual([none.reachHit, none.reachDays], [null, null]);
});

const size = (over, opts = {}) => sizeDigestRow({ ...R, ...over }, { capital: 1e9, ...opts });
test('size: buy limit or capital binds', () => {
  assert.equal(size({}, { vol24: 400 }).dayShare, 0.25, 'units ÷ both sides\' 24h volume');
  assert.equal(size({}, { vol24: 0 }).dayShare, null);
  const vl = v => sizeLine(buildDigestRows([R], { sizeOf: r => sizeDigestRow(r, { capital: 1e9, vol24: v }) }));
  assert.match(vl(400), /X 100u 100k x3w limit 25% of 24h vol$/);
  assert.match(vl(40_000), /limit 0\.3% of 24h vol$/);
  assert.match(vl(null), /x3w limit$/);
  assert.deepEqual(size({}), { units: 100, gp: 100_000, windows: 3, bound: 'buy-limit', dayShare: null });
  assert.deepEqual(size({}, { capital: 30_500 }), { units: 30, gp: 30_000, windows: 9, bound: 'capital', dayShare: null });
});
test('size: what was bought in the window comes off this window only', () => {
  assert.deepEqual(size({}, { bought: 70 }), { units: 30, gp: 30_000, windows: 4, bound: 'buy-limit', dayShare: null });
  assert.deepEqual(size({}, { bought: 100 }), { units: 0, gp: 0, windows: 3, bound: 'buy-limit', dayShare: null });
});
test('size: thin, capital-less and unknown inputs never invent a size', () => {
  assert.deepEqual(size({ volDay: 113 }), { units: 100, gp: 100_000, windows: 3, bound: 'buy-limit', dayShare: null });
  assert.deepEqual(size({}, { capital: 0 }), { units: 0, gp: 0, windows: null, bound: 'capital', dayShare: null });
  assert.deepEqual(size({ bid: null }), { units: null, gp: null, windows: null, bound: null, dayShare: null });
  assert.deepEqual(size({ limit: null }, { capital: 30_500 }), { units: 30, gp: 30_000, windows: 9, bound: 'capital', dayShare: null });
  assert.equal(size({ deployUnits: 0.4 }).windows, null);
  assert.equal(size({ deployUnits: 100 }).windows, 1);
});
test('size line: null limit prints limit unknown; the label separates it from deploy', () => {
  const line = sizeLine(buildDigestRows([R, { ...R, id: 2, name: 'Y', limit: null }, { ...R, id: 3, name: 'Z', volDay: 113 }], { sizeOf: r => sizeDigestRow(r, { capital: 1e9 }) }));
  assert.match(line, /^size per 4h window .*2-day deploy column/);
  assert.match(line, /X 100u 100k x3w limit \|/);
  assert.match(line, /Y 1,000,000u .*capital, limit unknown/);
  assert.match(sizeLine(buildDigestRows([R]), { placeholderCapital: true }), /PLACEHOLDER capital/);
  assert.ok(!line.includes('PLACEHOLDER'));
  assert.ok(!/Infinity|NaN|unlimited/.test(line));
  assert.equal(line.split('\n').length, 1);
  assert.equal(sizeLine([]), null);
});

const D = (itemId, verdict) => ({ itemId, name: 'i' + itemId, mode: 'band', verdict, grade: 'A' });
const PREV = { ts: 1e12, rows: { 1: { name: 'i1', mode: 'band', verdict: 'fill-now' }, 2: { name: 'i2', mode: 'band', verdict: 'fill-now' }, 9: { name: 'i9', mode: 'churn', verdict: 'fill-now' }, 8: { name: 'i8', mode: 'band', verdict: 'fill-now' } } };
test('diff: NEW, changed and GONE with a reason only when known', () => {
  const line = digestDiffLine(PREV, [D(1, 'fill-now'), D(2, 'mirage top'), D(3, 'fill-now')], { now: 1e12 + 14 * 60e3, goneWhy: (id, p) => id === 9 ? `${p.mode} falling` : null });
  assert.equal(line, 'Δ vs 14m ago: NEW i3 · i2 fill-now→mirage top · GONE i8, i9 (churn falling)');
  assert.equal(digestDiffLine({ ts: 1e12, rows: { 1: PREV.rows[1] } }, [D(1, 'fill-now')], { now: 1e12 + 3 * 3600e3 }), 'Δ vs 3.0h ago: no change');
});
test('diff: first run prints nothing, a partial scan never reports GONE', () => {
  assert.equal(digestDiffLine(null, [D(1, 'fill-now')]), null);
  assert.equal(digestDiffLine(null, [], { partial: ['digest empty'] }), null);
  const line = digestDiffLine(PREV, [D(1, 'fill-now')], { now: 1e12, partial: ['band windows 3/24'] });
  assert.match(line, /^Δ skipped: partial scan \(band windows 3\/24\); baseline from 0m ago kept$/);
});
test('digest-prev: scoped, survives corruption, never overwritten by a partial or empty scan', () => {
  const dir = mkdtempSync(join(tmpdir(), 'digest-prev-')), f = join(dir, 'digest-prev.json');
  try {
    assert.equal(readDigestPrev(f, 'all'), null);
    assert.equal(writeDigestPrev(f, 'all', [D(1, 'a')], { now: 5 }), true);
    assert.equal(writeDigestPrev(f, 'band', [D(2, 'b')], { now: 6 }), true);
    assert.equal(writeDigestPrev(f, 'all', [D(3, 'c')], { now: 7, partial: ['x'] }), false);
    assert.equal(writeDigestPrev(f, 'all', [], { now: 8 }), false);
    assert.deepEqual(readDigestPrev(f, 'all'), { ts: 5, rows: { 1: { name: 'i1', mode: 'band', verdict: 'a', grade: 'A' } } });
    assert.ok(readDigestPrev(f, 'band').rows[2]);
    writeFileSync(f, '{oops');
    assert.equal(readDigestPrev(f, 'all'), null);
    assert.equal(writeDigestPrev(f, 'all', [D(4, 'd')]), true);
    for (let i = 0; i < 20; i++) writeDigestPrev(f, 's' + i, [D(1, 'a')], { now: 1e15 + i });
    assert.equal(Object.keys(JSON.parse(readFileSync(f, 'utf8')).scopes).length, 8);
    assert.ok(readDigestPrev(f, 's19'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

const N = { mode: 'band', gated: 192, fetched: 103, shown: 44, excluded: [{ id: 1, name: 'Maul', expGpDay: 5e6, reason: 'thin-reserve-full' }, { id: 2, name: 'Rune', expGpDay: 1e5, reason: 'top-n-full' }], picks: [{ name: 'A', expGpDay: 9e6 }, { name: 'B', expGpDay: 3e6 }] };
test('niche line: counts close, and the crowded-out name prints only when it beats the weakest digest row', () => {
  assert.equal(nicheLine(N), 'band: 44 shown · 59 rejected · 2 crowded out · ⚠ Maul ~5m/d beats digest row B ~3m/d (thin-reserve-full, never fetched)');
  assert.equal(nicheLine({ ...N, picks: [{ name: 'B', expGpDay: 5e6 }] }), 'band: 44 shown · 59 rejected · 2 crowded out');
  assert.ok(!nicheLine({ ...N, picks: [] }).includes('Maul'));
  assert.ok(!nicheLine({ ...N, picks: [{ name: 'B', expGpDay: null }] }).includes('Maul'));
  const watch = nicheLine({ ...N, excluded: [{ ...N.excluded[0], reason: 'watch-reserve-full' }] });
  assert.match(watch, /0 crowded out$/);
  assert.match(nicheLine({ ...N, mode: 'churn', elsewhere: 50 }), /44 shown · 9 rejected · 50 shown in band/);
});
test('niche line: an empty niche says why', () => {
  assert.match(nicheLine({ mode: 'churn', gated: 0, fetched: 0, shown: 0 }), /nothing: gate empty$/);
  assert.match(nicheLine({ mode: 'churn', gated: 9, fetched: 3, shown: 0, why: ['falling', 'x', 'falling'] }), /nothing: falling x2$/);
  assert.match(nicheLine({ mode: 'band', gated: 9, fetched: 3, shown: 0, subFloor: 'sub-floor fallback (liquidity)' }), /nothing: sub-floor fallback \(liquidity\)$/);
});
test('coverage line: a lane that did not run says so', () => {
  assert.equal(coverageLine([{ label: 'Band big-tickets', n: 0 }, { label: 'Churn', n: 6, top: 'Rune' }, { label: 'Watchlist', n: null }]),
    'coverage: Band big-tickets 0 · Churn 6 (top Rune) · Watchlist NOT RUN');
});
test('dayShareText: under 0.1% says so instead of a false 0.0%', () => {
  assert.deepEqual([dayShareText(0.0002), dayShareText(0.005), dayShareText(0.06), dayShareText(null)], [' <0.1% of 24h vol', ' 0.5% of 24h vol', ' 6% of 24h vol', '']);
});



test('expected profit: a lane row reads at the buyer price, an unpriced row is unchanged, the log writes once per 4h', () => {
  const lane = [{ itemId: 1, bid: 1000, ask: 1100, netEach: 78, units: 10 }, { itemId: 2, bid: 5, ask: 9, netEach: 4, units: 1 }];
  const [a, b] = expectLaneRows(lane, [{ itemId: 1, buyer: 1022 }]);
  assert.deepEqual([a.netEach, a.askNet, a.expectOk, a.gpPerWindow], [2, 78, false, 20]);
  assert.equal(b, lane[1]);
  const [nc] = expectLaneRows(lane, [{ itemId: 1, card: 'none', buyer: 1022 }]);
  assert.deepEqual([nc.expectOk, nc.netEach, /no price card/.test(nc.cardWhy)], [false, 2, true], 'no card still reads at the buyer price');
  const dir = mkdtempSync(join(tmpdir(), 'exp-')), f = join(dir, 'e.jsonl'), rows = [{ itemId: 1, mode: 'band', bid: 1000, ask: 1100, cardSize: 3, buyer: 1022, askNet: 78, netEach: 2, card: 'thin' }, { itemId: 2, card: 'none' }];
  assert.equal(writeExpectLog(f, rows), true);
  assert.equal(writeExpectLog(f, rows), false, 'under 4h');
  assert.deepEqual(JSON.parse(readFileSync(f, 'utf8')).rows, [[1, 'band', 1000, 1100, 3, 1022, 78, 2, 0]]);
  rmSync(dir, { recursive: true });
});
test('applyCard: a row with no card or no limit left keeps its buyer price', () => {
  const t0 = Math.floor(Date.now() / 300000) * 300, m5 = Array.from({ length: 100 }, (_, i) => ({ timestamp: t0 - 300 * (i + 1), avgLowPrice: 1000, avgHighPrice: 1010, lowPriceVolume: 5, highPriceVolume: 5 }));
  const run = (units, left) => applyCard([{ itemId: 7, bid: 1000, ask: 1060, units, mode: 'band' }], { archive: null, live5m: () => m5, events: [], vol24Of: () => 9000, limitLeftOf: () => left })[0];
  assert.deepEqual([run(100).card, run(100).buyer], ['short', 1010]);
  assert.deepEqual([run(0, 0).card, run(0, 0).buyer], ['spent', 1010]);
});
test('applyCard: a card whose buyers usually pay too little is thin, with both profits kept', () => {
  const endSec = Math.floor(Date.now() / 300000) * 300, m5 = [];
  // the ask is reached for two hours a day; most buyers pay under break-even
  for (let t = endSec - 9 * 86400; t < endSec; t += 300) { const h = Math.floor((endSec - t) / 3600) % 24; m5.push({ timestamp: t, avgLowPrice: 1000, avgHighPrice: h >= 6 && h < 8 ? 1060 : 1010, lowPriceVolume: 50, highPriceVolume: 50 }); }
  const [r] = applyCard([{ itemId: 7, bid: 1000, ask: 1060, units: 100, mode: 'band' }], { archive: null, live5m: () => m5, events: [], vol24Of: () => 9000 });
  assert.equal(r.card, 'thin');
  assert.ok(r.askNet > 0 && r.netEach < 0 && r.buyer === 1010, JSON.stringify(r));
});
