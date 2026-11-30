#!/usr/bin/env node
/**
 * archive-series.test.mjs — acceptance fixtures for archiveSeries/aggregate1hTo6h
 * (pipeline/lib/market/archive-series.mjs), the AF4 adapter that lets a Stage-2 gate read the LOCAL
 * archive instead of paying a per-item /timeseries call.
 *
 * Fixtures ONLY — a fake archive handle, no sqlite and no fetch.
 *
 * BUSINESS REQUIREMENTS pinned here:
 *   - THE RENAME IS THE POINT: the archive stores `ts`, every consumer reads `timestamp`. Fed raw,
 *     archive rows are silently dropped by `quotecore.js:246`'s `p.timestamp != null` filter and by
 *     windowread's date builders — windowStats returns empty, gates degrade-to-pass, nothing throws.
 *     This test exists so that failure can never ship: the emitted rows MUST carry `timestamp` and
 *     MUST NOT carry `ts`.
 *   - the four value columns pass through byte-identical (verified live: 364 identical / 0 differing
 *     1h buckets per item across four price tiers).
 *   - an unstored grain ('6h', '24h') → [] so the caller falls back to a live fetch, never a silent
 *     "no trades".
 *   - 6h aggregation is VOLUME-WEIGHTED and exact over an aligned partition — NOT a mean of means.
 *   - a side with zero volume in the whole window → null on that side (matches how the wiki reports an
 *     untraded side, so downstream null-handling is unchanged), while the OTHER side still reports.
 *   - `sourceBuckets` counts the 1h rows that fed each window. DESCRIPTIVE ONLY, never a gate: the
 *     "6/6 → exact" story died in a 165-item study (full coverage is NOT exact on cheap items; 1-of-6
 *     buckets ARE exact). Error tracks AGE — the /timeseries 15.2d horizon — not coverage.
 */
import assert from 'node:assert/strict';
import { archiveSeries, aggregate1hTo6h, STORED_GRAINS, history1h, deepRange } from '../lib/market/archive-series.mjs';

let pass = 0;
const ok = (name, fn) => { fn(); pass++; console.log('  ✓ ' + name); };

// a fake archive handle: seriesFor returns `ts`-keyed rows, exactly like the real sqlite reader.
const handleOf = rows => ({
  seriesFor(_id, _grain, { from, to }) {
    return rows.filter(r => r.ts >= from && r.ts <= to).sort((a, b) => a.ts - b.ts);
  },
});
const row = (ts, hi, lo, hv = 1, lv = 1) => ({ ts, avgHighPrice: hi, avgLowPrice: lo, highPriceVolume: hv, lowPriceVolume: lv });

console.log('archive-series:');

ok('emits `timestamp`, never `ts` — the silent-drop guard', () => {
  const out = archiveSeries(handleOf([row(1000, 50, 40)]), 1, '1h', { from: 0, to: 9999 });
  assert.equal(out.length, 1);
  assert.equal(out[0].timestamp, 1000);
  assert.ok(!('ts' in out[0]), 'row must not carry `ts` — consumers key on `timestamp`');
});

ok('passes the four value columns through unchanged', () => {
  const out = archiveSeries(handleOf([row(1000, 51, 40, 7, 9)]), 1, '1h', { from: 0, to: 9999 });
  assert.deepEqual(out[0], { timestamp: 1000, avgHighPrice: 51, avgLowPrice: 40, highPriceVolume: 7, lowPriceVolume: 9 });
});

ok('unstored grain → [] (caller falls back to live, never a fake "no trades")', () => {
  const h = handleOf([row(1000, 50, 40)]);
  assert.deepEqual(archiveSeries(h, 1, '6h', { from: 0, to: 9999 }), []);
  assert.deepEqual(archiveSeries(h, 1, '24h', { from: 0, to: 9999 }), []);
  assert.ok(STORED_GRAINS.has('1h') && STORED_GRAINS.has('5m') && !STORED_GRAINS.has('6h'));
});

ok('null/absent handle → [] rather than throwing', () => {
  assert.deepEqual(archiveSeries(null, 1, '1h', { days: 1 }), []);
});

ok('`days` window is honoured against an injected now', () => {
  const now = 1_000_000;
  const h = handleOf([row(now - 5 * 86400, 10, 9), row(now - 1 * 86400, 20, 19)]);
  const out = archiveSeries(h, 1, '1h', { days: 2, now });
  assert.equal(out.length, 1);
  assert.equal(out[0].avgHighPrice, 20);
});

ok('6h aggregation is VOLUME-WEIGHTED, not a mean of means', () => {
  // one 6h window: 100gp on 1 unit, 200gp on 9 units → vw mean 190, NOT the naive 150.
  const src = [
    { timestamp: 0, avgHighPrice: 100, avgLowPrice: 100, highPriceVolume: 1, lowPriceVolume: 1 },
    { timestamp: 3600, avgHighPrice: 200, avgLowPrice: 200, highPriceVolume: 9, lowPriceVolume: 9 },
  ];
  const out = aggregate1hTo6h(src);
  assert.equal(out.length, 1);
  assert.equal(out[0].avgHighPrice, 190);
  assert.equal(out[0].highPriceVolume, 10);
});

ok('buckets align to 6h boundaries and sort ascending', () => {
  const SIX = 21600;
  const out = aggregate1hTo6h([
    { timestamp: SIX + 100, avgHighPrice: 10, avgLowPrice: 9, highPriceVolume: 1, lowPriceVolume: 1 },
    { timestamp: 50, avgHighPrice: 20, avgLowPrice: 19, highPriceVolume: 1, lowPriceVolume: 1 },
  ]);
  assert.deepEqual(out.map(r => r.timestamp), [0, SIX]);
});

ok('a side with no volume → null on that side, other side still reports', () => {
  const out = aggregate1hTo6h([
    { timestamp: 0, avgHighPrice: 100, avgLowPrice: null, highPriceVolume: 5, lowPriceVolume: 0 },
  ]);
  assert.equal(out[0].avgHighPrice, 100);
  assert.equal(out[0].avgLowPrice, null);
  assert.equal(out[0].lowPriceVolume, 0);
});

ok('sourceBuckets counts contributing 1h rows (descriptive, not a gate)', () => {
  const src = [0, 3600, 7200].map(t => ({ timestamp: t, avgHighPrice: 10, avgLowPrice: 9, highPriceVolume: 1, lowPriceVolume: 1 }));
  const out = aggregate1hTo6h(src);
  assert.equal(out[0].sourceBuckets, 3);   // descriptive count only — NOT a quality signal, see header
});

ok('empty / malformed input degrades to [] rather than throwing', () => {
  assert.deepEqual(aggregate1hTo6h([]), []);
  assert.deepEqual(aggregate1hTo6h(null), []);
  assert.deepEqual(aggregate1hTo6h([null, { timestamp: null }]), []);
});

// --- history1h / deepRange (PLAN-ARCHIVE-HISTORY HD1) ---
const H = 3600, T0 = 1790000000 - (1790000000 % H);
const arow = (ts, lo) => ({ ts, avgHighPrice: lo + 10, avgLowPrice: lo, highPriceVolume: 5, lowPriceVolume: 5 });
const lrow = (ts, lo) => ({ timestamp: ts, avgHighPrice: lo + 10, avgLowPrice: lo, highPriceVolume: 5, lowPriceVolume: 5 });
// archive: hours 0..9 stored except hour 3 (market-wide hole) and hour 8 (inside live's span)
const stored = new Set([0, 1, 2, 4, 5, 6, 7, 9].map(h => T0 + h * H));
const fakeHandle = {
  seriesFor: (id, grain, { from, to }) => [...stored].sort((a, b) => a - b).filter(t => t >= from && t <= to).map(t => arow(t, 100)),
  hasBucket: (grain, t) => stored.has(t),
};
const live = [lrow(T0 + 6 * H, 200), lrow(T0 + 7 * H, 200), lrow(T0 + 8 * H, 200), lrow(T0 + 9 * H, 200)];

ok('history1h: archive before live, live rows untouched inside its span (fills the archive hole at hour 8)', () => {
  const liveCopy = JSON.parse(JSON.stringify(live));
  const { series, basis } = history1h(fakeHandle, 1, live, { days: 1, now: T0 + 10 * H });
  assert.deepEqual(series.map(r => (r.timestamp - T0) / H), [0, 1, 2, 4, 5, 6, 7, 8, 9]);
  assert.ok(series.slice(-4).every(r => r.avgLowPrice === 200), 'the live span is the live rows');
  assert.ok(series.slice(0, 5).every(r => r.avgLowPrice === 100), 'older hours come from the archive');
  assert.deepEqual(basis, { archiveFrom: T0, liveFrom: T0 + 6 * H, gapHours: 1 }, 'only hour 3 is unfillable');
  assert.deepEqual(live, liveCopy, 'never mutates the live series');
});

ok('history1h: no handle, or nothing older in the archive, returns the live series alone', () => {
  const a = history1h(null, 1, live, { days: 1, now: T0 + 10 * H });
  assert.deepEqual(a.series, live);
  assert.equal(a.basis.archiveFrom, null);
  const b = history1h(fakeHandle, 1, live, { days: 0.1, now: T0 + 10 * H });   // window starts inside live's span
  assert.deepEqual(b.series, live);
});

ok('deepRange: floor/ceiling with their days and where live sits; null when nothing printed', () => {
  const days = [['2026-08-01', { low: 300, hi: 340 }], ['2026-08-02', { low: 280, hi: 390 }], ['2026-08-03', { low: null, hi: 350 }]];
  assert.deepEqual(deepRange(days, 335), { floor: 280, floorDay: '2026-08-02', ceiling: 390, ceilingDay: '2026-08-02', pos: 0.5 });
  assert.equal(deepRange(days).pos, null, 'no live price → no position');
  assert.equal(deepRange([['2026-08-01', { low: null, hi: null }]], 1), null);
  assert.equal(deepRange([]), null);
});

console.log(`  ${pass} assertion group(s) passed`);
