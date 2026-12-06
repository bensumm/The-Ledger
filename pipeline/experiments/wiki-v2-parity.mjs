#!/usr/bin/env node
/* wiki-v2-parity.mjs — PLAN-WIKI-V2 WV1: does seriesV1 (v2 live window + local archive) reproduce what Wiki API v1
 * serves, item by item? Runs only while v1 still answers. Networked, read-only; writes one fixture JSON.
 *
 * SAMPLE (fixed before the first run): held open lots, every item id in the last saved scan, then the highest-priced
 * items on v2 /latest until big tickets (>= 10m) number BIG_N; capped at MAX_ITEMS. Requests spaced SPACING_MS.
 * PASS RULES (fixed before the first run):
 *   5m, 1h: v1's 365 rows equal ours (timestamp + four fields) for every item whose oldest v1 point is not older
 *           than the archive's first bucket at that grain (the 1h grain for 6h); the rest are the accepted loss,
 *           listed by name with how far v1 reaches past the archive, and must still match on the rows both hold.
 *   6h:     rows equal inside v2's 30-day window; beyond it the phase() label agrees, flips <= FLIP_CEILING of items.
 *   24h:    v1 /24h?id= equals v2 /24h?timestamp=<v1's T>, every field, every item.
 * AMENDED AFTER RUN 1 (2026-12-06): v1 and v2 publish the newest bucket at different moments (measured both ways round
 * on two items), so each 365-row window slid one row. Both series are now cut at their common newest bucket and the
 * trailing min-length rows compared; the 6h bucket still forming is skipped. Run 1's output is kept beside run 2's.
 * AMENDED AFTER REVIEW (2026-12-06): the cut hid v2's per-item 1h trailing v1 by one bucket, so a separate TAIL line
 * counts items whose newest row is older than v1's (5m/1h must be 0; seriesV1 now fills that bucket from the archive).
 * Run: node pipeline/experiments/wiki-v2-parity.mjs [--max N] [--out path] */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { UA } from '../lib/market/marketfetch.mjs';
import { open as openArchive } from '../lib/market/archive.mjs';
import { seriesV1, TS_LOOKBACK, TS_STEP_S, V1_POINTS } from '../lib/market/series-v1.mjs';
import { phase, isBigTicketUnit } from '../../js/quotecore.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const V1 = 'https://prices.runescape.wiki/api/v1/osrs', V2 = 'https://prices.runescape.wiki/api/v2/osrs';
const BIG_N = 15, SPACING_MS = 80, FLIP_CEILING = 0.05;
const FIELDS = ['avgHighPrice', 'avgLowPrice', 'highPriceVolume', 'lowPriceVolume'];
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const MAX_ITEMS = Number(arg('--max', 60));
const OUT = arg('--out', path.join(ROOT, 'pipeline', '.cache', 'wiki-v2-parity.json'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const round = v => (v == null ? null : Math.round(v));
const roundRows = rows => (rows || []).map(p => ({ ...p, avgHighPrice: round(p.avgHighPrice), avgLowPrice: round(p.avgLowPrice) }));
async function get(url) { const r = await fetch(url, { headers: { 'user-agent': UA } }); if (!r.ok) throw new Error(`http ${r.status} ${url}`); await sleep(SPACING_MS); return r.json(); }
const same = (a, b) => a.timestamp === b.timestamp && FIELDS.every(f => (a[f] ?? null) === (b[f] ?? null));

function sampleIds(latest) {
  const ids = new Set();
  try { for (const l of JSON.parse(fs.readFileSync(path.join(ROOT, 'positions.json'), 'utf8')).open || []) ids.add(l.itemId); } catch {}
  try { for (const m of fs.readFileSync(path.join(ROOT, 'pipeline', '.cache', 'last-report', 'screen.json'), 'utf8').matchAll(/"(?:itemId|id)":(\d+)/g)) ids.add(+m[1]); } catch {}
  const big = Object.entries(latest).map(([id, v]) => [+id, Math.max(v.high || 0, v.low || 0)]).filter(([, p]) => isBigTicketUnit(p)).sort((a, b) => b[1] - a[1]);
  let n = [...ids].filter(id => isBigTicketUnit(latest[id]?.high || 0)).length;
  for (const [id] of big) { if (n >= BIG_N) break; if (!ids.has(id)) { ids.add(id); n++; } }
  return [...ids].filter(id => latest[id]).slice(0, MAX_ITEMS);
}

const handle = openArchive(undefined, { readonly: true });
const firstBucket = g => handle.db.prepare('SELECT MIN(ts) AS t FROM buckets WHERE grain = ?').get(g).t;
const archStart = { '5m': firstBucket('5m'), '1h': firstBucket('1h'), '6h': firstBucket('1h') };
const names = Object.fromEntries((await get(V2 + '/mapping')).map(m => [m.id, m.name]));
const latest = (await get(V2 + '/latest')).data;
const ids = sampleIds(latest);
console.log(`sample ${ids.length} items · archive starts 5m ${new Date(archStart['5m'] * 1000).toISOString().slice(0, 10)}, 1h ${new Date(archStart['1h'] * 1000).toISOString().slice(0, 10)}`);

const tail = { '5m': [], '1h': [] };
const res = { '5m': { pass: 0, fail: [], loss: [] }, '1h': { pass: 0, fail: [], loss: [] }, '6h': { pass: 0, fail: [], loss: [], flips: [] } };
const fixture = {};
for (const id of ids) {
  for (const step of ['5m', '1h', '6h']) {
    const v1Raw = (await get(`${V1}/timeseries?id=${id}&timestep=${step}`)).data || [];
    const j2 = await get(`${V2}/timeseries?id=${id}&lookback=${TS_LOOKBACK[step]}`);
    if (j2.timestep !== TS_STEP_S[step]) throw new Error(`v2 ${step} served timestep ${j2.timestep}`);
    const oursRaw = seriesV1(handle, id, step, roundRows(j2.data), { liveFrom: j2.startTimestamp }).series;
    const cut = Math.min(v1Raw.at(-1)?.timestamp ?? Infinity, oursRaw.at(-1)?.timestamp ?? Infinity) - (step === '6h' ? TS_STEP_S['6h'] : 0);
    const v1c = v1Raw.filter(p => p.timestamp <= cut), oc = oursRaw.filter(p => p.timestamp <= cut);
    const k = Math.min(v1c.length, oc.length), v1 = v1c.slice(-k), ours = oc.slice(-k);
    const nm = names[id] || id, r = res[step];
    if (tail[step] && (oursRaw.at(-1)?.timestamp ?? 0) < (v1Raw.at(-1)?.timestamp ?? 0)) tail[step].push(`${nm}: ours ends ${(v1Raw.at(-1).timestamp - (oursRaw.at(-1)?.timestamp ?? 0)) / TS_STEP_S[step]} bucket(s) before v1`);
    if (id === ids[0]) fixture[step] = { id, v1: v1Raw, v2: j2, ours: oursRaw };
    const byTs = new Map(ours.map(p => [p.timestamp, p]));
    const common = v1.filter(p => byTs.has(p.timestamp));
    const commonBad = common.filter(p => !same(p, byTs.get(p.timestamp)));
    const beyond = v1Raw.length && v1Raw[0].timestamp < archStart[step];
    if (step === '6h') {
      const inLive = v1.filter(p => p.timestamp >= j2.startTimestamp);
      const liveBad = inLive.filter(p => !byTs.has(p.timestamp) || !same(p, byTs.get(p.timestamp))).length;
      const pv1 = phase(v1).phase, pus = phase(ours).phase;
      if (pv1 !== pus) r.flips.push(`${nm} ${pv1}→${pus}`);
      if (liveBad) r.fail.push(`${nm}: ${liveBad}/${inLive.length} live-window rows differ`);
      else if (beyond) r.loss.push(`${nm}: v1 reaches ${Math.round((archStart[step] - v1Raw[0].timestamp) / 86400)}d before the archive`);
      else r.pass++;
      continue;
    }
    const exact = k >= Math.min(v1Raw.length, oursRaw.length) - 2 && v1.every((p, i) => same(p, ours[i]));
    if (exact) r.pass++;
    else if (beyond && !commonBad.length) r.loss.push(`${nm}: v1 ${v1.length} rows reach ${Math.round((archStart[step] - v1Raw[0].timestamp) / 86400)}d before the archive; ours ${ours.length}`);
    else r.fail.push(`${nm}: v1 ${v1.length} ours ${ours.length}, ${commonBad.length}/${common.length} shared rows differ${beyond ? ' (also beyond archive)' : ''}`);
  }
}

const a = await get(V1 + '/24h?id=2'), b = await get(`${V2}/24h?timestamp=${a.timestamp}`);
let d24 = 0, n24 = 0;
for (const [id, v] of Object.entries(a.data)) { const w = b.data?.[id]; if (!w) { d24++; continue; } n24++; for (const f of FIELDS) if ((f.startsWith('avg') ? round(w[f]) : w[f] ?? null) !== (v[f] ?? null)) d24++; }

const verdicts = [];
for (const step of ['5m', '1h']) verdicts.push(`${step}: ${res[step].fail.length || tail[step].length ? 'FAIL' : 'PASS'} · tail behind v1 ${tail[step].length} · exact ${res[step].pass}, accepted loss ${res[step].loss.length}, fail ${res[step].fail.length}`);
const flipFrac = res['6h'].flips.length / ids.length;
verdicts.push(`6h: ${res['6h'].fail.length || flipFrac > FLIP_CEILING ? 'FAIL' : 'PASS'} · live-window exact ${ids.length - res['6h'].fail.length}/${ids.length}, phase flips ${res['6h'].flips.length} (ceiling ${(FLIP_CEILING * 100).toFixed(0)}%), beyond archive ${res['6h'].loss.length}`);
verdicts.push(`24h: ${d24 ? 'FAIL' : 'PASS'} · ${n24} items, ${d24} differing fields (v1 ?id= T ${a.timestamp} vs v2 ?timestamp=)`);
console.log('\n' + verdicts.join('\n'));
for (const step of ['5m', '1h', '6h']) {
  if (tail[step]?.length) console.log(`\n${step} tail:\n  ` + tail[step].join('\n  '));
  for (const k of ['fail', 'loss', 'flips']) if (res[step][k]?.length) console.log(`\n${step} ${k}:\n  ` + res[step][k].join('\n  '));
}
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify({ generatedAt: new Date().toISOString(), points: V1_POINTS, verdicts, res, fixture }));
console.log(`\nfixture → ${path.relative(ROOT, OUT)}`);
