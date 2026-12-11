#!/usr/bin/env node
/* archive-series-parity.mjs — chunk 4(b) of the archive-first fetch: does the archive-only series (fetchTs with
 * COFFER_ARCHIVE_FIRST=1) equal the per-item series a real scan consumed, item by item and step by step?
 *
 * INPUT: every per-item series the last scan cached under pipeline/.cache/ts/ (written by fetchTsCached, so it is
 * exactly what the scan read) younger than --max-age minutes. Run the scan with archive-first OFF first.
 * BEFORE COMPARING: ensureTail bulk-fills each step's COVER window, so a missing bucket is not scored as a mismatch.
 * Each archive series is cut as of the moment its live twin was fetched (only buckets complete by then).
 * PASS RULES (fixed before the first run):
 *   per step, PASS iff every item matches row for row (timestamp and the four fields) apart from the newest bucket,
 *   and items whose newest bucket differs number no more than 2%. Each mismatch is listed with its field, its bucket's
 *   age and whether the decision read built on that step moved: the 2h band edges (5m), the rolled-up vol24 (1h),
 *   the regime label and phase (6h).
 *   Promotion (chunk 4c) is per step: a step that FAILS stays on the per-item request.
 * --live (added after the first run, to test the production path's timing): for the same items, fetch the per-item
 *   series now and, back to back, read fetchTs with archive-first on (its own cover check and tail fill), instead of
 *   reading the cache. Costs one per-item request per item and step, paced; --steps limits it.
 * Writes to the archive only through archive.append.
 * Run: node pipeline/experiments/archive-series-parity.mjs [--max-age 30] [--live] [--steps 5m,1h,6h] [--out path] */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { open as openArchive } from '../lib/market/archive.mjs';
import { ensureTail, COVER, BUCKET_STEP, rolling24FromTs1h, loadMapping, fetchTs, fetchTsLive, setArchiveFirst, archiveFirstFor, archiveFirstStats, sleep } from '../lib/market/marketfetch.mjs';
import { seriesV1, TS_STEP_S } from '../lib/market/series-v1.mjs';
import { regimeDrift, regimeLabel, phase, robustBand } from '../../js/quotecore.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const TS_DIR = path.join(ROOT, 'pipeline', '.cache', 'ts');
const FIELDS = ['avgHighPrice', 'avgLowPrice', 'highPriceVolume', 'lowPriceVolume'];
const TAIL_CEILING = 0.02;
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const MAX_AGE_MS = Number(arg('--max-age', 30)) * 60000;
const LIVE = process.argv.includes('--live'), STEPS = String(arg('--steps', '5m,1h,6h')).split(',');
const OUT = arg('--out', path.join(ROOT, 'pipeline', '.cache', 'archive-series-parity.json'));
const same = (a, b) => a.timestamp === b.timestamp && FIELDS.every(f => (a[f] ?? null) === (b[f] ?? null));

const now = Date.now();
const files = fs.readdirSync(TS_DIR).map(f => /^(\d+)-(5m|1h|6h)\.json$/.exec(f)).filter(Boolean)
  .map(m => ({ id: +m[1], step: m[2], ...JSON.parse(fs.readFileSync(path.join(TS_DIR, m[0]), 'utf8')) }))
  .filter(c => now - c.ts < MAX_AGE_MS && Array.isArray(c.data));
if (!files.length) { console.error(`no per-item series under ${path.relative(ROOT, TS_DIR)} younger than ${MAX_AGE_MS / 60000}m: run the scan first`); process.exit(1); }

const db = openArchive();
const fill = {};
for (const step of STEPS) {
  const { grain, span } = COVER[step];
  const oldest = Math.min(...files.filter(c => c.step === step).map(c => c.ts), now);
  const r = await ensureTail(grain, Math.floor(oldest / 1000) - span, { db });
  fill[step] = r;
}
const names = (await loadMapping()).byId;

const res = {};
if (LIVE) { setArchiveFirst(true); archiveFirstFor(files.length); }
for (const step of STEPS) {
  const r = res[step] = { items: 0, exact: 0, tailOnly: [], interior: [], decision: [], youngestDiffDays: null, diffRows: 0 };
  for (const c of files.filter(x => x.step === step)) {
    r.items++;
    let T = Math.floor(c.ts / 1000), arch, live = c.data;
    if (LIVE) {
      const j = await fetchTsLive(c.id, step); await sleep(70);
      T = Math.floor(Date.now() / 1000);
      live = seriesV1(db, c.id, step, j.rows, { liveFrom: j.liveFrom }).series;
      arch = await fetchTs(c.id, step);
    } else {
      const grain = COVER[step].grain, edge = step === '6h' ? T : Math.floor(T / BUCKET_STEP[grain]) * BUCKET_STEP[grain];
      arch = seriesV1(db, c.id, step, [], { liveFrom: edge }).series;
    }
    const nm = names[c.id]?.name || '#' + c.id;
    const n = Math.max(arch.length, live.length);
    const byTs = new Map(arch.map(p => [p.timestamp, p]));
    const newest = Math.max(arch.at(-1)?.timestamp ?? 0, live.at(-1)?.timestamp ?? 0);
    const bad = [];
    for (const p of live) { const q = byTs.get(p.timestamp); if (!q) bad.push({ t: p.timestamp, why: 'live only' }); else if (!same(p, q)) bad.push({ t: p.timestamp, why: FIELDS.filter(f => (p[f] ?? null) !== (q[f] ?? null)).join('+') }); }
    const liveTs = new Set(live.map(p => p.timestamp));
    for (const q of arch) if (!liveTs.has(q.timestamp) && q.timestamp >= (live[0]?.timestamp ?? 0)) bad.push({ t: q.timestamp, why: 'archive only' });
    const interior = bad.filter(b => b.t !== newest);
    const ageD = t => ((T - t) / 86400).toFixed(1) + 'd';
    for (const b of interior) { const d = (T - b.t) / 86400; r.diffRows++; if (r.youngestDiffDays == null || d < r.youngestDiffDays) r.youngestDiffDays = +d.toFixed(2); }
    if (!bad.length && arch.length === live.length) r.exact++;
    else if (!interior.length) r.tailOnly.push(`${nm}: newest bucket ${bad.map(b => b.why).join(', ')} (arch ${arch.length} rows, live ${live.length})`);
    else r.interior.push(`${nm}: ${interior.length}/${n} rows — ${interior.slice(0, 4).map(b => `${b.why} @${ageD(b.t)}`).join('; ')}${interior.length > 4 ? ' …' : ''}`);
    if (!bad.length) continue;
    let moved = null;
    if (step === '5m') {
      const band = s => { const w = s.slice(-24); return robustBand(w.map(p => p.avgLowPrice).filter(Boolean), w.map(p => p.avgHighPrice).filter(Boolean)); };
      const a = band(arch), b = band(live);
      if (a.bandLo !== b.bandLo || a.bandHi !== b.bandHi) moved = `band ${b.bandLo}–${b.bandHi} → ${a.bandLo}–${a.bandHi}`;
    } else if (step === '1h') {
      const a = rolling24FromTs1h(arch, c.ts), b = rolling24FromTs1h(live, c.ts);
      if (JSON.stringify(a) !== JSON.stringify(b)) moved = `vol24 ${b?.highPriceVolume}/${b?.lowPriceVolume} → ${a?.highPriceVolume}/${a?.lowPriceVolume}`;
    } else {
      const ra = regimeDrift(arch), rb = regimeDrift(live), pa = phase(arch).phase, pb = phase(live).phase;
      const la = `${regimeLabel(ra).label}/${ra.classification ?? '-'}`, lb = `${regimeLabel(rb).label}/${rb.classification ?? '-'}`;
      if (la !== lb || pa !== pb) moved = `regime ${lb} → ${la}, phase ${pb} → ${pa}`;
    }
    if (moved) r.decision.push(`${nm}: ${moved}`);
  }
}

const verdicts = STEPS.map(step => {
  const r = res[step], pass = !r.interior.length && r.tailOnly.length <= TAIL_CEILING * r.items;
  return `${step}: ${pass ? 'PASS' : 'FAIL'} · ${r.items} items · exact ${r.exact} · newest-bucket only ${r.tailOnly.length} · interior ${r.interior.length} · decision read moved ${r.decision.length} ·${r.diffRows ? ` ${r.diffRows} differing rows, youngest ${r.youngestDiffDays}d old ·` : ''} tail fill ${fill[step].fetched}/${fill[step].missing} buckets`;
});
if (LIVE) verdicts.push(`archive-first: ${JSON.stringify(archiveFirstStats())}`);
console.log(verdicts.join('\n'));
for (const step of STEPS) for (const k of ['interior', 'tailOnly', 'decision']) if (res[step][k].length) console.log(`\n${step} ${k} (${res[step][k].length}):\n  ` + res[step][k].slice(0, 25).join('\n  ') + (res[step][k].length > 25 ? '\n  …' : ''));
db.close();
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify({ generatedAt: new Date().toISOString(), verdicts, res, fill }));
console.log(`\n→ ${path.relative(ROOT, OUT)}`);
