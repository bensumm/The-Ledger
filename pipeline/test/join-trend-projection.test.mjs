#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { project, theil, damped, loss, pinball, originsOf, strataOf, rowsAt, fitDamped, contrast, verdict, eraOf,
  FIT_N, ARCHIVE_END, FIRST_TS, DEPS, CANDIDATES, MIN_ITEMS } from '../commands/join-trend-projection.mjs';
import { frozenAt } from '../lib/signal/frozen.mjs';
import * as archive from '../lib/market/archive.mjs';

process.env.TZ = 'America/Los_Angeles';
let pass = 0;
const ok = (name, fn) => { fn(); pass++; console.log('  ✓ ' + name); };
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), CLI = path.join(ROOT, 'pipeline/commands/join-trend-projection.mjs');
const RAPIER_LOW = [17791067, 17756649, 17328945, 17089272, 17029705];

ok('Rapier floor: flat and the production OLS projection are pinned; Theil-Sen is latest + median slope', () => {
  const p = project(RAPIER_LOW, 1, { alpha: 0.5, beta: 0.5, phi: 0.8 });
  assert.equal(p.FLAT, 17029705);
  assert.equal(Math.round(p.OLS), 16810695);
  assert.equal(Math.round(p.THEIL), 17029705 + Math.round(theil(RAPIER_LOW)));
  assert.ok(p.DAMPED > p.OLS && p.DAMPED < p.FLAT, 'a damped decline projects between OLS and flat');
});

ok('damped: φ → 0 is flat at the smoothed level; a flat series stays flat; horizon sums φ^k', () => {
  const flat = [100, 100, 100, 100, 100];
  assert.ok(Math.abs(damped(flat, 2, { alpha: 0.4, beta: 0.3, phi: 0.9 }) - 100) < 1e-9);
  const up = [100, 110, 121, 133.1, 146.41];
  const g = damped(up, 1, { alpha: 1, beta: 1, phi: 1 });
  assert.ok(Math.abs(g - 161.051) < 1e-6, 'α = β = φ = 1 on a geometric series is the next term');
  const h2 = damped(up, 2, { alpha: 1, beta: 1, phi: 0.5 });
  assert.ok(Math.abs(Math.log(h2 / 146.41) - Math.log(1.1) * 0.75) < 1e-9);
});

ok('loss is |ln(actual/proj)|; pinball weights the side; a non-positive projection scores nothing', () => {
  assert.ok(Math.abs(loss(110, 100) - Math.log(1.1)) < 1e-12);
  assert.ok(Math.abs(loss(100, 0) - Math.log(100)) < 1e-12, 'a projection at or below 0 scores as 1 gp');
  assert.ok(Math.abs(loss(100, -5e6) - Math.log(100)) < 1e-12);
  assert.equal(loss(0, 100), null);
  assert.ok(Math.abs(pinball(110, 100, 0.25) - 0.25 * Math.log(1.1)) < 1e-12);
  assert.ok(Math.abs(pinball(100, 110, 0.25) - 0.75 * Math.log(1.1)) < 1e-12);
});

const day = (k, low, hi) => [k, { low, hi }];
ok('origins: the window is the last FIT_N scored days ending at d; the outcome is the calendar day d + h', () => {
  const days = [day('2026-10-01', 10, 20), day('2026-10-02', 11, 21), day('2026-10-04', 12, 22), day('2026-10-05', 13, 23), day('2026-10-06', 14, 24), day('2026-10-07', 15, 25), day('2026-10-09', 16, 26)];
  const os_ = originsOf(1, days).filter(o => o.track === 'low');
  assert.deepEqual(os_.map(o => o.key), ['2026-10-06', '2026-10-07']);
  assert.deepEqual(os_[0].ys, [10, 11, 12, 13, 14]);
  assert.deepEqual(os_[0].outcome, { 1: 15 });
  assert.deepEqual(os_[1].outcome, { 2: 16 }, 'a missing calendar day is no outcome, never the next scored day');
  assert.equal(eraOf('2026-09-29'), 1); assert.equal(eraOf('2026-09-30'), 2);
});

ok('a crash: an extrapolator projecting below 0 loses on that track instead of dropping it', () => {
  const days = [day('2026-10-01', 5000, 6000), day('2026-10-02', 4000, 6000), day('2026-10-03', 3000, 6000), day('2026-10-04', 2000, 6000), day('2026-10-05', 1000, 6000), day('2026-10-06', 900, 6000)];
  const [r] = rowsAt(originsOf(1, days), 1, null);
  assert.ok(r.v.OLS > r.v.FLAT && r.v.THEIL > r.v.FLAT, JSON.stringify(r.v));
  const zero = originsOf(2, [day('2026-10-01', 0, 6000), ...days.slice(1)]).filter(o => o.track === 'low');
  assert.equal(zero.length, 0, 'a window holding a 0 low is skipped for every candidate');
});

ok('strata: SLOWING is the last step with the slope sign and under half its size (the Rapier shape)', () => {
  const s = strataOf({ ys: RAPIER_LOW });
  assert.equal(s.shape, 'SLOWING'); assert.equal(s.dir, 'falling'); assert.equal(s.cls, 'large (big-ticket)');
  assert.equal(strataOf({ ys: [100, 99, 98, 97, 90] }).shape, 'SPEEDING');
});

// n items, each a straight decline with its own noise: OLS should beat flat.
const linear = (n, slope) => { const out = []; for (let id = 1; id <= n; id++) { const days = []; for (let k = 0; k < 12; k++) { const d = new Date(Date.UTC(2026, 9, 1 + k)).toISOString().slice(0, 10); const v = 1e6 * (1 + slope * k) * (1 + 0.001 * ((id * 7 + k * 3) % 5)); days.push(day(d, v, v * 1.05)); } out.push(...originsOf(id, days)); } return out; };
ok('rows pool both tracks per origin; contrast clusters by item; a clean linear trend makes OLS win over flat', () => {
  const origins = linear(MIN_ITEMS + 5, -0.02);
  const rows = rowsAt(origins, 1, { alpha: 0.5, beta: 0.3, phi: 0.9 });
  assert.ok(rows.every(r => CANDIDATES.every(c => Number.isFinite(r.v[c]))));
  assert.equal(new Set(rows.map(r => r.id + '|' + r.key)).size, rows.length);
  const c = contrast(rows, 'OLS', 'FLAT', { iters: 300 });
  assert.equal(c.items, MIN_ITEMS + 5); assert.ok(c.hi < 0);
  assert.notEqual(verdict(rows, { iters: 300 }).winner, 'FLAT');
  const few = contrast(rows.filter(r => r.id <= 3), 'OLS', 'FLAT', { iters: 300 });
  assert.equal(few.lo, null, 'under MIN_ITEMS items: no interval, so nothing clears flat');
});

ok('verdict: nothing clears flat → FLAT; a random walk keeps flat', () => {
  const rows = []; for (let id = 1; id <= MIN_ITEMS + 2; id++) for (let k = 0; k < 6; k++) rows.push({ id, key: String(k), era: 2, v: { FLAT: 0.01, OLS: 0.01 + (k % 2 ? 0.002 : -0.002), THEIL: 0.012, DAMPED: 0.011 } });
  assert.equal(verdict(rows, { iters: 300 }).winner, 'FLAT');
});

ok('fitDamped reads era 1 only and returns a GRID point', () => {
  const origins = linear(4, -0.02).map(o => ({ ...o, key: o.key.replace('2026-10', '2026-08') }));
  const p = fitDamped(origins);
  assert.ok(p && p.n > 0 && [0.2, 0.4, 0.6, 0.8].includes(p.alpha));
  assert.equal(fitDamped(linear(4, -0.02)), null, 'era-2 origins only: nothing to fit');
});

ok('DEPS = the static import closure; the placeholder parses as unfrozen; the study is pinned', () => {
  const closure = new Set(), visit = rel => {
    if (closure.has(rel)) return;
    closure.add(rel);
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    for (const m of src.matchAll(/^(?:import|export)\s[^;]*?from\s+'(\.[^']+)'/gm)) visit(path.posix.normalize(path.posix.join(path.posix.dirname(rel), m[1])));
  };
  visit('pipeline/commands/join-trend-projection.mjs');
  closure.delete('pipeline/commands/join-trend-projection.mjs');
  assert.equal([...closure].sort().join('\n'), [...DEPS].sort().join('\n'));
  assert.equal(frozenAt(' * FROZEN-AT: <placeholder: set by the freeze commit>'), null);
  assert.match(frozenAt(fs.readFileSync(CLI, 'utf8')) ?? '', /^[0-9a-f]{7,40}$/, 'the study is pinned');
});

ok('CLI (never the real run): a --db fixture runs and is labelled SYNTHETIC', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tp1-')), db = path.join(dir, 'a.sqlite');
  const h = archive.open(db);
  for (let t = ARCHIVE_END - 40 * 86400; t < ARCHIVE_END; t += 3600) {
    const k = (t - FIRST_TS) / 86400, m = 2e6 * (1 - 0.001 * k);
    h.append('1h', t, { 7: { avgLowPrice: Math.round(m * (0.98 + 0.01 * Math.sin(t / 3600))), avgHighPrice: Math.round(m * 1.02), lowPriceVolume: 3, highPriceVolume: 3 } });
  }
  h.close();
  const r = spawnSync(process.execPath, [CLI, '--db', db], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /SYNTHETIC RUN, decides nothing/);
  assert.match(r.stdout, /VERDICT: FLAT wins/, 'one item: no interval, flat by rule');
  assert.match(r.stdout, /items 1; origins era 1 0, era 2 [1-9]/);
  fs.rmSync(dir, { recursive: true, force: true });
});
console.log(`join-trend-projection: ${pass} passed`);
