#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { itemAt, thinCandidate, replay, delay, entryValue, cardRate, score, contrast, verdict, countLines, holeAt, grid, eraOf,
  STEP, GAP, MEANING, STATS, B_STATS, stat, passes, timingRows, coverageRows, THIN_RESERVE, EXPLORE_THIN, ERA2_TS, ARCHIVE_END, FWD_FROM, FWD_TO, DEPS, MIN_ITEMS } from '../commands/join-reserve-policy.mjs';
import { frozenAt } from '../lib/signal/frozen.mjs';
import * as archive from '../lib/market/archive.mjs';
import { netMargin } from '../../js/money-math.js';

process.env.TZ = 'America/Los_Angeles';
let pass = 0;
const ok = (name, fn) => { fn(); pass++; console.log('  ✓ ' + name); };
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), CLI = path.join(ROOT, 'pipeline/commands/join-reserve-policy.mjs');
const H = 3600, DAY = 86400, M5 = 300;
const T0 = Math.ceil(Date.UTC(2026, 10, 20, 21) / 1000 / STEP) * STEP;   // a 30-min grid point, era 2

const cand = (id, expGpDay, extra = {}) => ({ id, expGpDay, limitVol: 200, mid: 25e6, thin: true, bid: 24e6, ...extra });
const snap = (k, cands, hole = false) => ({ t: T0 + k * STEP, hole, cands });

// 1h and 5m rows for a thin 25m item: 10 units/h a side, low 0.98 m, high 1.02 m.
const rows = (from, to, step, vol, m = 25e6) => { const out = []; for (let t = from; t < to; t += step) out.push({ ts: t, avgLowPrice: Math.round(m * 0.98), avgHighPrice: Math.round(m * 1.02), lowPriceVolume: vol, highPriceVolume: vol }); return out; };
const MAP = { byId: { 7: { name: 'Fixture', limit: 8 } } };

ok('eras split at 2026-09-30 00:00 UTC−8; the grid is the rotation period; ARCHIVE_END is pinned', () => {
  assert.deepEqual([eraOf(ERA2_TS - 1), eraOf(ERA2_TS)], [1, 2]);
  assert.equal(STEP, 1800);
  assert.equal(ARCHIVE_END, Date.UTC(2026, 11, 2, 8) / 1000);
  assert.deepEqual(grid(T0, T0 + 3 * STEP), [T0, T0 + STEP, T0 + 2 * STEP]);
  assert.equal([THIN_RESERVE, EXPLORE_THIN].join(), '12,1');
});

ok('thinCandidate rebuilds the live loaders from rows before t: a 25m item at 240/day is a thin candidate', () => {
  const s1 = rows(T0 - 2 * DAY, T0 + DAY, H, 10), s5 = rows(T0 - DAY, T0 + DAY, M5, 1);
  const c = thinCandidate(7, s1, s5, T0, MAP);
  assert.ok(c && c.thin, 'thin');
  assert.equal(c.limitVol, 240);
  assert.equal(c.bid, Math.round(25e6 * 0.98));
  const { d, band } = itemAt(s1, s5, T0);
  assert.equal(d.lowPriceVolume, 240, '24 complete hours');
  assert.equal(band.tradedWin, 24, '24 complete 5m buckets');
});

ok('no lookahead: rows at or after t change nothing; a mutant that reads one step past t is caught', () => {
  const s1 = rows(T0 - 2 * DAY, T0 + DAY, H, 10), s5 = rows(T0 - DAY, T0 + DAY, M5, 1);
  const base = JSON.stringify(thinCandidate(7, s1, s5, T0, MAP));
  const spike = r => (r.ts >= T0 ? { ...r, avgLowPrice: 5e6, avgHighPrice: 90e6, lowPriceVolume: 5000, highPriceVolume: 5000 } : r);
  const fut1 = s1.map(spike), fut5 = s5.map(spike);   // buckets starting at or after t are not complete at t
  assert.equal(JSON.stringify(thinCandidate(7, fut1, fut5, T0, MAP)), base, 'future and still-open buckets are invisible');
  const mutant = (a, b, t) => thinCandidate(7, a, b, t + STEP, MAP);
  assert.notEqual(JSON.stringify(mutant(fut1, fut5, T0)), base, 'a peek past t would be detected');
});

ok('holeAt: a missing 1h or 5m bucket in either window makes the snapshot a hole', () => {
  const has1 = new Set(rows(T0 - 2 * DAY, T0, H, 1).map(r => r.ts)), has5 = new Set(rows(T0 - DAY, T0, M5, 1).map(r => r.ts));
  assert.equal(holeAt(T0, has1, has5), false);
  has5.delete(T0 - 2 * H + M5 * 3);
  assert.equal(holeAt(T0, has1, has5), true);
});

ok('episodes merge gaps of ≤ GAP (4) snapshots, holes included; a gap of 5 splits; first fetch is the first in the merged run', () => {
  assert.equal(GAP, 4);
  const on = k => snap(k, [cand(1, 9)]), off = k => snap(k, []), hole = k => snap(k, [cand(1, 9)], true);
  const eps = replay([on(0), off(1), off(2), hole(3), off(4), on(5), off(6), off(7), off(8), off(9), off(10), on(11)]);
  assert.deepEqual(eps.map(e => [e.start, e.end].map(t => (t - T0) / STEP)), [[0, 5], [11, 11]]);
  assert.deepEqual([eps[0].first.A, eps[0].first.C], [T0, T0], 'one first fetch per merged episode');
});

const fourteen = (n = 14) => Array.from({ length: n }, (_, i) => cand(i + 1, 1000 - i));
ok('policy A = top 12 by expGpDay plus the rotation slot (sorted id, bucket = t / 30 min); C = every candidate', () => {
  const k0 = (T0 / STEP) % 2 === 0 ? 0 : 1;   // a snapshot whose bucket is even: rotation picks the first remainder id
  const eps = replay([snap(k0, fourteen()), snap(k0 + 1, fourteen())]);
  const at = id => eps.find(e => e.id === id);
  assert.equal(delay(at(1), 'A'), 0);
  assert.equal(delay(at(12), 'A'), 0);
  assert.equal(delay(at(13), 'A'), 0, 'even bucket → remainder[0]');
  assert.equal(delay(at(14), 'A'), 1, 'odd bucket → remainder[1]');
  for (const e of eps) assert.equal(delay(e, 'C'), 0);
});

ok('policy B: same top 12, the explore slot goes to the candidate unfetched longest (never first, then episode start, then id)', () => {
  const r3 = fourteen(15);   // remainder 13, 14, 15
  const k = [0, 1, 2].find(j => ((T0 / STEP) + j) % 3 === 2);   // A's rotation picks 15 here
  const late = cand(16, 1);
  const eps = replay([snap(k, r3), snap(k + 1, r3), snap(k + 2, [...r3, late]), snap(k + 3, [...r3, late]), snap(k + 4, [...r3, late])]);
  const at = id => eps.find(e => e.id === id);
  assert.equal(delay(at(15), 'A'), 0, 'rotation picked 15 first');
  assert.deepEqual([13, 14, 15, 16].map(id => (at(id).first.B - T0) / STEP - k), [0, 1, 2, 3], 'B: 13, 14 (id tie), then 15 before 16 (both never fetched; 15 started earlier)');
  assert.equal(at(1).first.B, at(1).first.A, 'the top 12 are shared');
});

ok('B keeps its fetch history across episodes: an item fetched before waits behind a never-fetched one', () => {
  const pool = fourteen(14);
  const k = (T0 / STEP) % 2 === 0 ? 0 : 1;
  const gone = Array.from({ length: GAP + 1 }, (_, j) => snap(k + 1 + j, pool.slice(0, 13))), back = k + GAP + 2;
  const eps = replay([snap(k, pool), ...gone, snap(back, pool), snap(back + 1, pool)]);
  const ep14 = eps.filter(e => e.id === 14), ep13 = eps.filter(e => e.id === 13);
  assert.equal(ep13.length, 1, '13 never leaves');
  assert.equal(ep14.length, 2, 'a gap of GAP + 1 splits');
  assert.deepEqual([ep13[0].first.B, ep14[0].first.B], [T0 + k * STEP, null], 'snapshot k: 13 wins the id tie; 14 leaves unfetched');
  assert.equal(ep14[1].first.B, T0 + back * STEP, '14 (never fetched) beats 13 (fetched while 14 was away)');
});

// Card and entry: one cell per (cls, zone); live = the last avgLow print, band = the 2h minimum.
const CARD = { cells: ['through-live', 'live-to-band', 'beyond-band'].flatMap((zone, i) => ['churn', 'mid', 'large'].map(cls => ({ side: 'buy', zone, cls, rate: [0.8, 0.5, 0.2][i], source: cls === 'large' && i === 2 ? 'pooled' : 'cell' }))) };
const m5 = (tf, low, high, fwdHigh) => [...rows(tf - 2 * H, tf, M5, 1).map(r => ({ timestamp: r.ts, ...r, avgLowPrice: low, avgHighPrice: high })),
  ...rows(tf + FWD_FROM, tf + FWD_TO, M5, 1).map(r => ({ timestamp: r.ts, ...r, avgHighPrice: fwdHigh }))];
const NOOWN = [];

ok('entryValue = P_buy(zone of bid at tf) × netMargin(bid, median forward avgHigh in [tf+24h, tf+72h)); never touches the key', () => {
  const tf = T0, rowsA = m5(tf, 24e6, 26e6, 27e6);
  const v = entryValue(rowsA, { buy: [], sell: [] }, tf, 24e6, CARD);
  assert.equal(v.cell, 'large|through-live');
  assert.equal(v.value, 0.8 * netMargin(24e6, 27e6));
  const deep = entryValue(rowsA, { buy: [], sell: [] }, tf, 23e6, CARD);
  assert.equal(deep.cell, 'large|beyond-band (pooled)', 'borrowed cells are named');
  assert.equal(deep.value, 0.2 * netMargin(23e6, 27e6));
  assert.equal(entryValue(rowsA.filter(r => r.timestamp < tf), { buy: [], sell: [] }, tf, 24e6, CARD).value, null, 'no forward print → no rate');
  assert.equal(cardRate(CARD, 24e6, null).rate, null);
});

ok('key-only check: identical entry times score an exactly zero difference whatever the admission key says', () => {
  const tf = T0, rs = m5(tf, 24e6, 26e6, 27e6);
  const ep = (id, keyA, keyB) => ({ id, start: tf, mid: 25e6, first: { A: tf, B: tf, C: tf }, at: { A: cand(id, keyA, { bid: 24e6 }), B: cand(id, keyB, { bid: 24e6 }), C: cand(id, 1, { bid: 24e6 }) } });
  const s = score([ep(1, 1e9, 1), ep(2, 1, 1e9)], { readM5: () => rs, events: NOOWN, card: CARD });
  assert.equal(s.rows.length, 2);
  for (const r of s.rows) assert.ok(r.v.B - r.v.A === 0 && r.v.C - r.v.A === 0);
  const never = score([{ ...ep(3, 1, 1), first: { A: null, B: tf, C: tf } }], { readM5: () => rs, events: NOOWN, card: CARD });
  assert.equal(never.rows[0].v.A, 0, 'never fetched scores 0');
});

const row = (id, era, dB, dC, start) => ({ id, era, start: start ?? (era === 1 ? ERA2_TS - 10 * DAY : ERA2_TS + 10 * DAY), mid: 25e6, v: { A: 0, B: dB, C: dC }, got: { A: true, B: true, C: true } });
const items = (era, n, f) => Array.from({ length: n }, (_, i) => row(100 + i, era, ...f(i)));
const cover = (era, n, f, got = { A: true, B: false, C: true }) => items(era, n, f).map(r => ({ ...r, id: r.id + 50, got }));
const both = (fT, fCov, gotCov) => [1, 2].flatMap(e => [...items(e, MIN_ITEMS, fT), ...cover(e, MIN_ITEMS, fCov, gotCov)]);
ok('three B statistics and C-TIMING each PASS or FAIL on their own rows', () => {
  const tOnly = verdict(both(i => [1000 + i, 0], i => [-5000 - i, 0]), { iters: 500 });
  assert.equal(tOnly.verdict, 'B: FULL ✗ · TIMING ✓ · COVERAGE ✗ · C-TIMING ✗');
  const cOnly = verdict(both(i => [0, 2000 + i], i => [3000 + i, 0], { A: false, B: true, C: true }), { iters: 500 });
  assert.equal(cOnly.verdict, 'B: FULL ✓ · TIMING ✗ · COVERAGE ✓ · C-TIMING ✓');
  assert.deepEqual(['FULL', 'TIMING', 'COVERAGE', 'C-TIMING'].map(k => cOnly.stats[k].eras[1].n), [2 * MIN_ITEMS, MIN_ITEMS, MIN_ITEMS, MIN_ITEMS]);
  assert.equal(stat('TIMING', both(i => [1000 + i, 0], i => [-5000 - i, 0]).filter(r => r.era === 2)).point, contrast(items(2, MIN_ITEMS, i => [1000 + i, 0]), 'B').point);
});
ok('PASS needs the era-2 lower bound > 0 and the era-1 point > 0; no interval is FAIL', () => {
  const eraOneNeg = [...items(1, MIN_ITEMS, () => [-1, -1]), ...items(2, MIN_ITEMS, i => [5000 + i, 5000 + i])];
  assert.equal(verdict(eraOneNeg, { iters: 500 }).stats.FULL.pass, false);
  const straddle = [...items(1, MIN_ITEMS, () => [10, 10]), ...items(2, MIN_ITEMS, i => [i % 2 ? 1000 : -1000, i % 2 ? 1000 : -1000])];
  assert.equal(verdict(straddle, { iters: 500 }).stats.FULL.pass, false);
  assert.equal(verdict([], { iters: 500 }).verdict, 'B: FULL ✗ · TIMING ✗ · COVERAGE ✗ · C-TIMING ✗');
  assert.equal(verdict([row(1, 1, 5, 5), row(1, 2, 5, 5)], { iters: 500 }).stats.FULL.pass, false, 'one week → no interval → FAIL');
  assert.equal(passes([{ point: 1 }, { lo: 1 }]), true);
});
ok('C-TIMING is timing only: episodes A never fetches cannot pass it (volume by construction)', () => {
  const unseen = e => cover(e, MIN_ITEMS, i => [0, 9000 + i], { A: false, B: false, C: true });
  const rs = [...items(1, MIN_ITEMS, () => [0, 0]), ...items(2, MIN_ITEMS, () => [0, 0]), ...unseen(1), ...unseen(2)];
  const v = verdict(rs, { iters: 500 });
  assert.equal(v.stats['C-TIMING'].pass, false, "A's never-fetched value is description, not a pass");
  assert.equal(v.stats['C-TIMING'].eras[1].n, MIN_ITEMS, 'only episodes A fetches');
  assert.equal(timingRows(rs, 'C').length, 2 * MIN_ITEMS);
  assert.equal(coverageRows(rs, 'B').length, 0);
});
ok('the header pre-registers exactly the statistics the code computes; the all-items stratum decides', () => {
  const head = fs.readFileSync(CLI, 'utf8').split('*/')[0].replace(/\s*\n \*\s*/g, ' ');
  const line = /`B: (.*?)`/.exec(head)[1], named = line.split(' · ').map(x => x.replace(/ ✓\/✗$/, ''));
  assert.deepEqual(named, Object.keys(STATS));
  assert.deepEqual(B_STATS, named.slice(0, 3));
  assert.ok(head.includes(MEANING), 'MEANING is stated in the header');
  assert.match(head, /PASS iff its era-2 lower bound > 0 AND its era-1 point > 0, else FAIL \(no interval = FAIL\)/);
  assert.match(head, /The all-items stratum decides; ≥10m and ≥20m are descriptive\./);
  const small = [...items(1, MIN_ITEMS, i => [1000 + i, 0]), ...items(2, MIN_ITEMS, i => [5000 + 10 * i, 0])].map(r => ({ ...r, mid: 2e6 }));
  assert.equal(verdict(small, { iters: 500 }).stats.FULL.pass, true, 'sub-10m episodes count toward the deciding stratum');
});
ok('fewer than MIN_ITEMS items: a t-interval on weekly means', () => {
  const rs = [0, 1, 2, 3].map(w => row(1, 2, 100 + w, 0, ERA2_TS + (w * 7 + 1) * DAY));
  const c = contrast(rs, 'B');
  assert.equal(c.by, 'week');
  assert.ok(c.lo > 0 && c.point === 101.5);
});

ok('--count lines name each era and stratum, from episodes alone', () => {
  const eps = replay([snap(0, [cand(1, 9, { mid: 30e6 }), cand(2, 9, { mid: 2e6 })])]);
  const L = countLines(eps, 3);
  assert.equal(L[0], 'holes 3; episodes 2; pool size median — p90 —; episode length (snapshots) median 1 p90 1');
  assert.ok(L.includes('  era 2 ≥20m: episodes 1, items 1'));
  assert.ok(L.includes('  era 2 all: episodes 2, items 2'));
});

ok('DEPS = the static import closure; the placeholder parses as unfrozen; the study is pinned', () => {
  const closure = new Set(), visit = rel => {
    if (closure.has(rel)) return;
    closure.add(rel);
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    for (const m of src.matchAll(/^(?:import|export)\s[^;]*?from\s+'(\.[^']+)'/gm)) visit(path.posix.normalize(path.posix.join(path.posix.dirname(rel), m[1])));
  };
  visit('pipeline/commands/join-reserve-policy.mjs');
  closure.delete('pipeline/commands/join-reserve-policy.mjs');
  assert.equal([...closure].sort().join('\n'), [...DEPS].sort().join('\n'));
  assert.equal(frozenAt(' * FROZEN-AT: <placeholder: set by the freeze commit>'), null);
  assert.match(frozenAt(fs.readFileSync(CLI, 'utf8')) ?? '', /^[0-9a-f]{7,40}$/, 'the study is pinned');
});

ok('CLI (never the real run once pinned): --synthetic needs a non-archive --db; a synthetic run prints the verdict', () => {
  const run = a => spawnSync(process.execPath, [CLI, ...a], { encoding: 'utf8' });
  const r1 = run(['--synthetic']);
  assert.equal(r1.status, 2); assert.match(r1.stderr, /never the real one/);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bt19r-')), db = path.join(dir, 'a.sqlite');
  const h = archive.open(db), t = ARCHIVE_END - 10 * DAY;
  const one = (m, v) => ({ 7: { avgLowPrice: Math.round(m * 0.98), avgHighPrice: Math.round(m * 1.02), lowPriceVolume: v, highPriceVolume: v } });
  for (let x = t - 2 * DAY; x < t + 4 * DAY; x += H) h.append('1h', x, one(25e6, 10));
  for (let x = t - 3 * H; x < t + 4 * DAY; x += M5) h.append('5m', x, one(25e6, 1));
  h.close();
  fs.writeFileSync(path.join(dir, 'map.json'), JSON.stringify({ 7: { name: 'Fixture', limit: 8 } }));
  fs.writeFileSync(path.join(dir, 'fills.json'), JSON.stringify({ events: [] }));
  const r2 = run(['--synthetic', '--db', db, '--mapping', path.join(dir, 'map.json'), '--fills', path.join(dir, 'fills.json')]);
  assert.equal(r2.status, 0, r2.stderr);
  assert.match(r2.stdout, /SYNTHETIC RUN, decides nothing/);
  assert.match(r2.stdout, /VERDICT: B: FULL ✗ · TIMING ✗ · COVERAGE ✗ · C-TIMING ✗/);
  assert.match(r2.stdout, /era 2 all: episodes [1-9]/);
  fs.rmSync(dir, { recursive: true, force: true });
});
console.log(`join-reserve-policy: ${pass} passed`);
