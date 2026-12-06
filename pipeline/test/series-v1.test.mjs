#!/usr/bin/env node
// series-v1 + the v2 fetch seam (PLAN-WIKI-V2 WV2): v1-shaped series from v2's live window and a fixture archive.
import assert from 'node:assert/strict';
import { open } from '../lib/market/archive.mjs';
import { seriesV1, V1_POINTS, TS_STEP_S } from '../lib/market/series-v1.mjs';
import { fetchTsLive, fetchTs, fetch24hOne, setTsArchive } from '../lib/market/marketfetch.mjs';

let pass = 0;
const ok = async (name, fn) => { await fn(); pass++; console.log('  ✓ ' + name); };
const ID = 4151, H = 3600;
const row = (ts, p) => ({ timestamp: ts, avgHighPrice: p + 10, avgLowPrice: p, highPriceVolume: 3, lowPriceVolume: 4 });

function archiveWith(grain, stamps) {
  const h = open(':memory:');
  for (const t of stamps) h.append(grain, t, { [ID]: { avgHighPrice: 1000 + (t / H) % 50 + 10, avgLowPrice: 1000 + (t / H) % 50, highPriceVolume: 3, lowPriceVolume: 4 } });
  return h;
}
function stubFetch(body, onUrl = () => {}) {
  const real = globalThis.fetch;
  globalThis.fetch = async u => { onUrl(u); return { ok: true, json: async () => structuredClone(body) }; };
  return () => { globalThis.fetch = real; };
}

await ok('jget rounds averages half up on a bulk map; fetch24hOne reads yesterday as ?timestamp=', async () => {
  let url = null;
  const restore = stubFetch({ data: { [ID]: { avgHighPrice: 668463.5, avgLowPrice: 655858.4, highPriceVolume: 7 } } }, u => { url = u; });
  try {
    assert.deepEqual(await fetch24hOne(ID), { avgHighPrice: 668464, avgLowPrice: 655858, highPriceVolume: 7 });
    assert.ok(url.endsWith('/api/v2/osrs/24h?timestamp=' + (Math.floor(Date.now() / 86400e3) - 1) * 86400), url);
  } finally { restore(); }
});

await ok('a gappy item keeps the last 365 NON-EMPTY points, reaching past any time window', () => {
  const T0 = 1_790_000_000 - (1_790_000_000 % H);
  const older = Array.from({ length: 600 }, (_, i) => T0 + i * 7 * H);          // one row every 7 hours
  const liveFrom = T0 + 600 * 7 * H;
  const live = [row(liveFrom + 2 * H, 2000), row(liveFrom + 30 * H, 2001)];
  const r = seriesV1(archiveWith('1h', older), ID, '1h', live, { liveFrom });
  assert.equal(r.series.length, V1_POINTS);
  assert.equal(r.archiveRows, V1_POINTS - 2);
  assert.equal(r.series.at(-1).avgLowPrice, 2001);
  assert.equal(r.series[0].timestamp, older[600 - (V1_POINTS - 2)]);
  assert.ok(r.series.every((p, i) => i === 0 || p.timestamp > r.series[i - 1].timestamp));
});

await ok('live wins inside its window: no archive row at or after liveFrom', () => {
  const T0 = 1_790_000_000 - (1_790_000_000 % H);
  const liveFrom = T0 + 100 * H;
  const h = archiveWith('1h', Array.from({ length: 101 }, (_, i) => T0 + i * H));   // archive ends at the live window, as real data does
  const r = seriesV1(h, ID, '1h', [row(liveFrom, 5)], { liveFrom });
  assert.equal(r.series.filter(p => p.timestamp >= liveFrom).length, 1);
  assert.equal(r.series.at(-1).avgLowPrice, 5);
});

await ok('an hour v2 has not published yet is filled from the archive (v2 per-item 1h can trail by one)', () => {
  const T0 = 1_790_000_000 - (1_790_000_000 % H);
  const h = archiveWith('1h', Array.from({ length: 10 }, (_, i) => T0 + i * H));
  const live = Array.from({ length: 8 }, (_, i) => row(T0 + 1 * H + i * H, 7));     // live ends one bucket early
  const r = seriesV1(h, ID, '1h', live, { liveFrom: T0 + H });
  assert.deepEqual(r.series.map(p => p.timestamp), Array.from({ length: 10 }, (_, i) => T0 + i * H));
  assert.equal(r.series.at(-2).avgLowPrice, 7);
  assert.notEqual(r.series.at(-1).avgLowPrice, 7);
});

await ok('no archive: the live rows alone, flagged short', () => {
  const r = seriesV1(null, ID, '5m', [row(300, 1), row(600, 2)], { liveFrom: 0 });
  assert.deepEqual(r.series.map(p => p.avgLowPrice), [1, 2]);
  assert.equal(r.short, true);
});

await ok('6h beyond the live window is aggregated from archive 1h, whole windows only', () => {
  const SIX = TS_STEP_S['6h'];
  const T0 = 1_790_006_400 - (1_790_006_400 % SIX);
  const liveFrom = T0 + 10 * SIX;
  const h = archiveWith('1h', Array.from({ length: 60 }, (_, i) => T0 + i * H));
  const r = seriesV1(h, ID, '6h', [], { liveFrom });
  assert.equal(r.series.length, 10);
  assert.ok(r.series.every(p => p.timestamp % SIX === 0 && !('sourceBuckets' in p)));
});

await ok('fetchTsLive maps the step to a lookback and throws, with a stderr line, on a changed step', async () => {
  const realErr = process.stderr.write.bind(process.stderr);
  let url = null, err = '';
  let restore = stubFetch({ data: [{ timestamp: 3600, avgHighPrice: 1.5, avgLowPrice: 1 }], timestep: 300, startTimestamp: 0 }, u => { url = u; });
  process.stderr.write = s => { err += s; return true; };
  try {
    await assert.rejects(fetchTsLive(ID, '1h'), /wiki v2 timestep changed/);
    assert.match(url, /\/api\/v2\/osrs\/timeseries\?id=4151&lookback=7d$/);
    assert.match(err, /timestep changed/);
    restore();
    restore = stubFetch({ data: [{ timestamp: 3600, avgHighPrice: 1.5, avgLowPrice: 1 }], timestep: 3600, startTimestamp: 3600 });
    setTsArchive(null);
    assert.deepEqual(await fetchTs(ID, '1h'), [{ timestamp: 3600, avgHighPrice: 2, avgLowPrice: 1 }]);
  } finally { restore(); process.stderr.write = realErr; }
});

console.log(`series-v1: ${pass} passed`);
