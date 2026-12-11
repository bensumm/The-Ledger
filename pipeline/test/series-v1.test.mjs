#!/usr/bin/env node
// series-v1 + the v2 fetch seam (PLAN-WIKI-V2 WV2): v1-shaped series from v2's live window and a fixture archive.
// Archive-first request counts: with the fetcher stubbed, N items read against a fresh archive make zero per-item requests.
import assert from 'node:assert/strict';
import { open } from '../lib/market/archive.mjs';
import { seriesV1, V1_POINTS, TS_STEP_S } from '../lib/market/series-v1.mjs';
import { fetchTsLive, fetchTs, fetchItemInputs, setTsArchive, fetchTsCachedAged, setArchiveFirst, archiveFirstFor, archiveFirstStats, tailPlan, TAIL_GAP_CAP } from '../lib/market/marketfetch.mjs';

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

await ok('jget rounds averages half up; fetchItemInputs rolls vol24 up from the 1h series with no /24h request', async () => {
  const urls = [], end = Math.floor(Date.now() / 1000 / H) * H - H;
  const real = globalThis.fetch;
  globalThis.fetch = async u => {
    urls.push(String(u));
    const lb = /lookback=(\w+)/.exec(u)?.[1];
    const body = !lb ? { data: { [ID]: { high: 2, low: 1 } } }
      : lb === '7d' ? { timestep: H, startTimestamp: end - 47 * H, data: Array.from({ length: 48 }, (_, i) => ({ ...row(end - (47 - i) * H, 1000), avgHighPrice: 668463.5 })) }
      : { timestep: TS_STEP_S[lb === '24h' ? '5m' : '6h'], startTimestamp: null, data: [] };
    return { ok: true, json: async () => body };
  };
  setTsArchive(null);
  try {
    const inp = await fetchItemInputs(ID);
    assert.equal(inp.ts1h.at(-1).avgHighPrice, 668464);
    assert.deepEqual(inp.vol24, { highPriceVolume: 72, lowPriceVolume: 96, avgHighPrice: 668464, avgLowPrice: 1000 });
    assert.equal(urls.filter(u => u.includes('/24h')).length, 0, urls.join(' '));
  } finally { globalThis.fetch = real; setTsArchive(undefined); }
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

// --- archive-first
const IDS = [560, 565, 4151];
const STEP = { '5m': 300, '1h': 3600 };
const last = grain => Math.floor(Date.now() / 1000 / STEP[grain]) * STEP[grain] - STEP[grain];
const snap = t => Object.fromEntries(IDS.map(id => [id, { avgHighPrice: 1000 + id + (t / 300) % 7, avgLowPrice: 990 + id, highPriceVolume: 5, lowPriceVolume: 6 }]));

// buckets for the 5m day and the 1h week the per-item request would have served, minus the newest `skip5m`
function fixture({ skip5m = 0 } = {}) {
  const h = open(':memory:');
  for (let t = last('5m') - 86400 + 300; t <= last('5m') - skip5m * 300; t += 300) h.append('5m', t, snap(t));
  for (let t = last('1h') - 7 * 86400 + 3600; t <= last('1h'); t += 3600) h.append('1h', t, snap(t));
  return h;
}
function stub() {
  const urls = [], real = globalThis.fetch;
  globalThis.fetch = async u => {
    urls.push(String(u));
    const ts = /timestamp=(\d+)/.exec(u)?.[1], lb = /lookback=(\w+)/.exec(u)?.[1];
    const body = ts ? { timestamp: +ts, data: snap(+ts) }
      : lb ? { timestep: { '24h': 300, '7d': 3600, '30d': 21600 }[lb], startTimestamp: null, data: [] } : { data: {} };
    return { ok: true, json: async () => structuredClone(body) };
  };
  return { urls, perItem: () => urls.filter(u => u.includes('/timeseries')).length, bulk: () => urls.filter(u => /\/(5m|1h)\?timestamp=/.test(u)).length, restore: () => { globalThis.fetch = real; } };
}
async function readAll(steps) { for (const id of IDS) for (const s of steps) await fetchTs(id, s); }

await ok('tailPlan: covered, bulk when the gap is no bigger than the items it serves (ties to bulk), per item past the cap', () => {
  assert.equal(tailPlan({ missing: 0, items: 1, cap: 72 }), 'none');
  assert.equal(tailPlan({ missing: 1, items: 1, cap: 72 }), 'bulk');
  assert.equal(tailPlan({ missing: 3, items: 1, cap: 72 }), 'per-item');
  assert.equal(tailPlan({ missing: 60, items: 150, cap: 72 }), 'bulk');
  assert.equal(tailPlan({ missing: 80, items: 150, cap: 72 }), 'per-item');
});

await ok('fresh archive: N items × 5m and 1h make zero requests, and the series is the archive stitch', async () => {
  const s = stub(); setTsArchive(fixture()); setArchiveFirst(true); archiveFirstFor(IDS.length);
  try {
    await readAll(['5m', '1h']);
    assert.equal(s.perItem(), 0, s.urls.join(' '));
    const got = await fetchTs(IDS[0], '5m');
    assert.ok(got.length === 288 || got.length === 289);   // 289 only if a bucket closes mid-test
    assert.deepEqual(got.at(-1), { timestamp: last('5m'), ...snap(last('5m'))[IDS[0]] });
    const { cachedAgeMs } = await fetchTsCachedAged(IDS[0], '1h', 60e3);
    assert.equal(cachedAgeMs, null);
    assert.equal(s.perItem(), 0);
  } finally { s.restore(); }
});

await ok('6h stays per item: one request per item', async () => {
  const s = stub(); setTsArchive(fixture()); setArchiveFirst(true); archiveFirstFor(IDS.length);
  try { await readAll(['6h']); assert.equal(s.perItem(), IDS.length); } finally { s.restore(); }
});

await ok('a two-bucket 5m gap with three items is filled in bulk, then zero per-item requests', async () => {
  const s = stub(), h = fixture({ skip5m: 2 }); setTsArchive(h); setArchiveFirst(true); archiveFirstFor(IDS.length);
  try {
    await readAll(['5m', '1h']);
    assert.ok(s.bulk() >= 2 && s.bulk() <= 3, s.urls.join(' '));   // 3 only if a bucket closes mid-test
    assert.equal(s.perItem(), 0);
    assert.ok(h.hasBucket('5m', last('5m')));
  } finally { s.restore(); }
});

await ok('the same gap for one item is cheaper per item: no bulk fill', async () => {
  const s = stub(); setTsArchive(fixture({ skip5m: 2 })); setArchiveFirst(true); archiveFirstFor(1);
  try { await fetchTs(IDS[0], '5m'); assert.equal(s.bulk(), 0); assert.equal(s.perItem(), 1); } finally { s.restore(); }
});

await ok('a gap past the cap goes per item for that step only, and says so', async () => {
  const s = stub(); setTsArchive(fixture({ skip5m: TAIL_GAP_CAP['5m'] + 2 })); setArchiveFirst(true); archiveFirstFor(1000);
  try {
    await readAll(['5m', '1h']);
    assert.equal(s.bulk(), 0);
    assert.equal(s.perItem(), IDS.length);
    assert.ok(archiveFirstStats().capped.some(c => c.startsWith('5m ')));
  } finally { s.restore(); }
});

await ok('off: every read is a per-item request, stitched as before', async () => {
  const s = stub(), h = fixture(); setTsArchive(h); setArchiveFirst(false);
  try {
    const got = await fetchTs(IDS[0], '1h');
    assert.equal(s.perItem(), 1);
    assert.deepEqual(got, seriesV1(h, IDS[0], '1h', [], { liveFrom: Math.floor(Date.now() / 1000) }).series);
  } finally { s.restore(); setArchiveFirst(true); setTsArchive(undefined); }
});

console.log(`series-v1: ${pass} passed`);
