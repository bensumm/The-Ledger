#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildDays, rowsOf, offset, lossOf, fitLAD, fitCoef, score, verdict, classOf, addDays, COEF, DEPS, CANDIDATES,
  SCORE_FROM, SCORE_END, SCORE_END_TS, LATE_HOUR, MIN_ITEMS } from '../commands/join-anchor-projection.mjs';
import { frozenAt } from '../lib/signal/frozen.mjs';
import * as archive from '../lib/market/archive.mjs';

process.env.TZ = 'America/Los_Angeles';
let pass = 0;
const ok = (name, fn) => { fn(); pass++; console.log('  ✓ ' + name); };
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), CLI = path.join(ROOT, 'pipeline/commands/join-anchor-projection.mjs');
const H = 3600, at = (y, m, d, h) => new Date(y, m, d, h).getTime() / 1000;
const pt = (ts, lo, hi) => ({ timestamp: ts, avgLowPrice: lo, avgHighPrice: hi, lowPriceVolume: 1, highPriceVolume: 1 });

ok('buildDays: local days, min low / max high, late = the median of hours >= LATE_HOUR per side', () => {
  const s = [pt(at(2026, 10, 2, 3), 90, 110), pt(at(2026, 10, 2, 12), 100, 120), pt(at(2026, 10, 2, LATE_HOUR), 104, 114), pt(at(2026, 10, 2, 23), 106, 116), pt(at(2026, 10, 3, 1), 95, 105)];
  const d = buildDays(s);
  assert.deepEqual(d[0], ['2026-11-02', { low: 90, hi: 120, lateLow: 105, lateHi: 115 }]);
  assert.equal(d[1][0], '2026-11-03'); assert.ok(Number.isNaN(d[1][1].lateLow), 'no late hour: no late price');
});

const mk = (n, f) => Array.from({ length: n }, (_, i) => [addDays('2026-11-01', i), f(i)]);
ok('rowsOf: origin needs FIT_N scored days; outcome is the calendar day after; gap and rev are logs against today', () => {
  const days = mk(9, i => ({ low: 100 + i, hi: 200 + i, lateLow: 102 + i, lateHi: NaN }));
  const rs = rowsOf(1, days), low = rs.filter(r => r.tr === 'low');
  assert.equal(low[0].key, '2026-11-05'); assert.equal(low[0].outKey, '2026-11-06');
  assert.ok(Math.abs(low[0].y - Math.log(105 / 104)) < 1e-12 && Math.abs(low[0].gap - Math.log(106 / 104)) < 1e-12);
  assert.ok(Number.isNaN(low[0].rev) && Math.abs(low[2].rev - Math.log(103 / 106)) < 1e-12, 'rev needs 7 scored days');
  assert.ok(rs.filter(r => r.tr === 'hi').every(r => Number.isNaN(r.gap)));
  assert.equal(classOf(99_999), 'churn'); assert.equal(classOf(5e6), 'mid'); assert.equal(classOf(3e7), 'big');
});

ok('offset: FLAT 0; no late price 0; big-ticket ANCHOR+REV uses ANCHOR; a missing rev term contributes 0', () => {
  const coef = { ANCHOR: { 'low|big': [0.01, 0.8], 'low|mid': [0, 0.5] }, 'ANCHOR+REV': { 'low|mid': [0, 0.5, 0.2] } };
  const r = { tr: 'low', cls: 'big', gap: 0.02, rev: 0.05, today: 3e7, y: 0.016 };
  assert.equal(offset(r, 'FLAT', coef), 0);
  assert.ok(Math.abs(offset(r, 'ANCHOR', coef) - 0.026) < 1e-12);
  assert.equal(offset(r, 'ANCHOR+REV', coef), offset(r, 'ANCHOR', coef));
  assert.equal(offset({ ...r, gap: NaN }, 'ANCHOR', coef), 0);
  const m = { ...r, cls: 'mid' };
  assert.ok(Math.abs(offset(m, 'ANCHOR+REV', coef) - 0.02) < 1e-12);
  assert.ok(Math.abs(offset({ ...m, rev: NaN }, 'ANCHOR+REV', coef) - 0.01) < 1e-12);
  assert.ok(Math.abs(lossOf(r, 0.026) - 0.01) < 1e-12 && Math.abs(lossOf(r, 0) - 0.016) < 1e-12);
});

ok('fitLAD recovers a line through outliers; fitCoef fits per track × class and skips big-ticket reversion', () => {
  const rows = Array.from({ length: 400 }, (_, i) => { const x = (i % 21 - 10) / 100; return [[x], 0.01 + 0.7 * x + (i % 50 === 0 ? 5 : 0)]; });
  const c = fitLAD(rows, 2);
  assert.ok(Math.abs(c[0] - 0.01) < 1e-3 && Math.abs(c[1] - 0.7) < 1e-2, JSON.stringify(c));
  const fr = []; for (const cls of ['big', 'mid']) for (let i = 0; i < 200; i++) { const gap = (i % 11 - 5) / 200, rev = (i % 7 - 3) / 100; fr.push({ tr: 'low', cls, gap, rev, y: 0.6 * gap + 0.3 * rev }); }
  const fc = fitCoef(fr);
  assert.ok(Math.abs(fc.ANCHOR['low|big'][1] - 0.6) < 0.05 && !('low|big' in fc['ANCHOR+REV']));
  assert.ok(Math.abs(fc['ANCHOR+REV']['low|mid'][2] - 0.3) < 0.02);
});

ok('the frozen coefficient table covers every track × class and big tickets carry no reversion term', () => {
  for (const tr of ['low', 'hi']) for (const cls of ['churn', 'mid', 'big']) assert.equal(COEF.ANCHOR[tr + '|' + cls].length, 2);
  assert.deepEqual(Object.keys(COEF['ANCHOR+REV']).sort(), ['hi|churn', 'hi|mid', 'low|churn', 'low|mid']);
});

const synth = (n, b) => { const rs = []; for (let id = 1; id <= n; id++) for (let k = 0; k < 8; k++) { const gap = ((id * 3 + k * 5) % 9 - 4) / 100; rs.push({ id, key: 'd' + k, tr: 'low', cls: 'mid', today: 1e6, gap, rev: NaN, y: b * gap + ((id + k) % 3 - 1) / 2000 }); } return rs; };
ok('score pools tracks per origin; verdict: a real anchor effect wins, ANCHOR over ANCHOR+REV on a tie, else FLAT', () => {
  const coef = { ANCHOR: { 'low|mid': [0, 0.6] }, 'ANCHOR+REV': { 'low|mid': [0, 0.6, 0.3] } };
  const S = score(synth(MIN_ITEMS + 5, 0.6), coef);
  assert.equal(S.length, (MIN_ITEMS + 5) * 8); assert.ok(S.every(r => CANDIDATES.every(c => Number.isFinite(r.v[c]))));
  assert.equal(verdict(S, { iters: 300 }).winner, 'ANCHOR');
  assert.equal(verdict(score(synth(MIN_ITEMS + 5, 0), coef), { iters: 300 }).winner, 'FLAT');
  assert.equal(verdict(score(synth(4, 0.6), coef), { iters: 300 }).winner, 'FLAT', 'under MIN_ITEMS items: no interval');
});

ok('DEPS = the static import closure; the study is pinned', () => {
  const closure = new Set(), visit = rel => {
    if (closure.has(rel)) return;
    closure.add(rel);
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    for (const m of src.matchAll(/^(?:import|export)\s[^;]*?from\s+'(\.[^']+)'/gm)) visit(path.posix.normalize(path.posix.join(path.posix.dirname(rel), m[1])));
  };
  visit('pipeline/commands/join-anchor-projection.mjs');
  closure.delete('pipeline/commands/join-anchor-projection.mjs');
  assert.equal([...closure].sort().join('\n'), [...DEPS].sort().join('\n'));
  assert.match(frozenAt(fs.readFileSync(CLI, 'utf8')) ?? '', /^[0-9a-f]{7,40}$/, 'the study is pinned');
});

ok('CLI (never the real run): a fixture short of SCORE_END is refused as not powered; a full one runs SYNTHETIC', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tp3-'));
  const build = (name, end) => { const db = path.join(dir, name), h = archive.open(db);
    for (let t = SCORE_END_TS - 70 * 86400; t < end; t += H) { const m = 2e6 * (1 + 0.01 * Math.sin(t / 86400)); h.append('1h', t, { 7: { avgLowPrice: Math.round(m * 0.98), avgHighPrice: Math.round(m * 1.02), lowPriceVolume: 3, highPriceVolume: 3 } }); }
    h.close(); return db; };
  const run = a => spawnSync(process.execPath, [CLI, ...a], { encoding: 'utf8' });
  const r1 = run(['--db', build('short.sqlite', SCORE_END_TS - 5 * 86400)]);
  assert.equal(r1.status, 2); assert.match(r1.stderr, /not powered/);
  const r2 = run(['--db', build('full.sqlite', SCORE_END_TS)]);
  assert.equal(r2.status, 0, r2.stderr);
  assert.match(r2.stdout, /SYNTHETIC RUN, decides nothing/);
  assert.match(r2.stdout, new RegExp(`outcome days from ${SCORE_FROM}, before ${SCORE_END}`));
  assert.match(r2.stdout, /coverage: 720 of 720 1h buckets/);
  assert.match(r2.stdout, /items 1; scored origins [1-9]/);
  for (const k of ['all', 'churn', 'mid', 'big']) assert.match(r2.stdout, new RegExp(`VERDICT ${k}: FLAT wins`));
  fs.rmSync(dir, { recursive: true, force: true });
});
console.log(`join-anchor-projection: ${pass} passed`);
