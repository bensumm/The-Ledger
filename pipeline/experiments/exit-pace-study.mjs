#!/usr/bin/env node
/* exit-pace-study.mjs — is a held ask "on pace" to clear, and does a missed ask carry? (2026-12-02)
 *
 * Companion report: EXIT-PACE-FINDINGS.md. Plan: plans/PLAN-BIG-TICKET.md "Exit pace". Removable per this
 * directory's README: nothing imports it and it writes nothing the pipeline reads.
 *
 *   node pipeline/experiments/exit-pace-study.mjs --cross [--min-price 200000]
 *   node pipeline/experiments/exit-pace-study.mjs --item <id> --ask <gp> [--qty N] [--cost gp] [--until H]
 *
 * READ-ONLY over the local archive (`archive.mjs`, opened readonly) plus the live ts cache for --item.
 * POST-HOC relative to EPL2b (PLAN-ENTRY-PLACEMENT): it imports DEPS modules, never edits them.
 *
 * Basis: day D is scored against ref = the mean 1h mid over D-1 20:00-24:00 local. Reach = an hourly
 * avgHigh >= the level (the instabuy side an ask sells into; a bound on a one-unit fill, not a fill).
 * Hour index h is the bucket h:00-(h+1):00, so "by end of h" prints as (h+1):00.
 *
 * Circularity rule (amp-cycle-reproduction.mjs): an item's scale k is the q40 of daily-max-over-ref
 * fitted on the FIT_DAYS strictly before the scored day. Band cut points are FIXED in k units.
 */
import { open } from '../lib/market/archive.mjs';
import { archiveSeries } from '../lib/market/archive-series.mjs';
import { tax } from '../../js/money-math.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const FIT_DAYS = 60;
const K_QUANTILE = 0.40;
const PACE_CHECKPOINTS = [2, 5, 9, 12, 15, 18];
const PACE_BANDS = [1.0, 1.5];
const CARRY_BANDS = [1.37, 2.03];
const ERA = '2026-09-30';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const args = process.argv.slice(2);
const opt = (name, dflt = null) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : dflt; };
const fmt = v => Math.round(v).toLocaleString('en-US');
const pc = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : '-');
const q = (a, f) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(f * (s.length - 1))]; };
const dayKey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dayGap = (a, b) => (new Date(b) - new Date(a)) / 864e5;
const midOf = (hi, lo) => (hi && lo ? (hi + lo) / 2 : null);

function withLive(rows, id, grain) {
  const p = path.join(ROOT, 'pipeline/.cache/ts', `${id}-${grain}.json`);
  if (!fs.existsSync(p)) return rows;
  const m = new Map(rows.map(r => [r.timestamp, r]));
  for (const r of JSON.parse(fs.readFileSync(p, 'utf8')).data || []) m.set(r.timestamp, r);
  return [...m.values()].sort((a, b) => a.timestamp - b.timestamp);
}

function byDay(rows) {
  const days = new Map();
  for (const r of rows) {
    const d = new Date(r.timestamp * 1000), k = dayKey(d);
    if (!days.has(k)) days.set(k, { hi: Array(24).fill(null), lo: Array(24).fill(null), hv: Array(24).fill(0) });
    const D = days.get(k), h = d.getHours();
    D.hi[h] = r.avgHighPrice; D.lo[h] = r.avgLowPrice; D.hv[h] = r.highPriceVolume || 0;
  }
  return days;
}

const eveningRef = D => {
  const ev = [20, 21, 22, 23].map(j => midOf(D.hi[j], D.lo[j])).filter(Boolean);
  return ev.length >= 2 ? ev.reduce((a, b) => a + b, 0) / ev.length : null;
};

function samples(days, { minHours = 16 } = {}) {
  const today = dayKey(new Date());
  const ks = [...days.keys()].sort().filter(k => k < today);
  const out = [];
  for (let i = 1; i < ks.length; i++) {
    if (dayGap(ks[i - 1], ks[i]) !== 1) continue;
    const D = days.get(ks[i]), ref = eveningRef(days.get(ks[i - 1]));
    if (!ref || D.hi.filter(Boolean).length < minHours || D.lo.filter(Boolean).length < minHours) continue;
    out.push({
      k: ks[i], ref, D,
      hi: D.hi.map(v => (v ? v / ref - 1 : null)),
      mi: D.hi.map((_, j) => { const v = midOf(D.hi[j], D.lo[j]); return v ? v / ref - 1 : null; }),
    });
  }
  return out;
}

const maxHi = (s, a, b) => { let m = -Infinity; for (let j = a; j <= b; j++) if (s.hi[j] != null) m = Math.max(m, s.hi[j]); return m; };
const lastMid = (s, h) => { for (let j = h; j >= 0; j--) if (s.mi[j] != null) return s.mi[j]; return null; };
const fitK = (S, i) => (i >= FIT_DAYS ? q(S.slice(i - FIT_DAYS, i).map(s => maxHi(s, 0, 23)), K_QUANTILE) : null);
const band = (x, cuts) => (x <= cuts[0] ? 0 : x <= cuts[1] ? 1 : 2);

function cross() {
  const h = open(undefined, { readonly: true });
  const now = Math.floor(Date.now() / 1000);
  const snap = h.marketAt('1h', Math.floor(now / 3600) * 3600 - 3 * 3600) || {};
  const minPrice = Number(opt('--min-price', 200000));
  const ids = Object.entries(snap).filter(([, r]) => (r.avgHighPrice || r.avgLowPrice) >= minPrice).map(([id]) => Number(id));
  const pace = {}, carry = [], rel = { rn: 0, rr: 0, mn: 0, mr: 0 };
  let items = 0, monoItems = 0, monoDen = 0;
  for (const id of ids) {
    const rows = archiveSeries(h, id, '1h', { days: 200 });
    if (rows.length < 2500) continue;
    const S = samples(byDay(rows), { minHours: 20 });
    if (S.length < FIT_DAYS + 30) continue;
    items++;
    const perItem = { near: [0, 0], far: [0, 0] };
    for (let i = FIT_DAYS; i < S.length; i++) {
      const s = S[i], k = fitK(S, i), era = s.k < ERA ? 'pre' : 'post';
      for (const hh of [9, 12]) {
        if (maxHi(s, 0, hh) >= k) continue;
        const m = lastMid(s, hh);
        if (m == null) continue;
        const b = band((k - m) / k, PACE_BANDS), y = maxHi(s, hh + 1, 23) >= k;
        for (const key of [`${hh}`, `${hh}:${era}`]) {
          pace[key] = pace[key] || { n: [0, 0, 0], y: [0, 0, 0] };
          pace[key].n[b]++; if (y) pace[key].y[b]++;
        }
        if (hh === 9 && b !== 1) { const t = b === 0 ? perItem.near : perItem.far; t[0]++; if (y) t[1]++; }
      }
      const prev = S[i - 1];
      if (dayGap(prev.k, s.k) === 1) {
        const p = maxHi(prev, 0, 23) >= k, c = maxHi(s, 0, 23) >= k;
        if (p) { rel.rn++; if (c) rel.rr++; } else { rel.mn++; if (c) rel.mr++; }
      }
      const A = s.ref * (1 + k);
      if (Math.max(...s.D.hi.filter(Boolean)) >= A) continue;
      const eve = [20, 21, 22, 23].map(j => midOf(s.D.hi[j], s.D.lo[j])).filter(Boolean);
      const next = S.slice(i + 1, i + 4).filter(o => dayGap(s.k, o.k) <= 3);
      if (!eve.length || !next.length) continue;
      const gapK = (A / (eve.reduce((a, b) => a + b, 0) / eve.length) - 1) / k;
      const mx = next.map(o => Math.max(...o.D.hi.filter(Boolean)));
      carry.push({ era, b: band(gapK, CARRY_BANDS),
        d1: dayGap(s.k, next[0].k) === 1 && mx[0] >= A, d3: mx.some(v => v >= A), deep: Math.max(...mx) < A * (1 - k) });
    }
    if (perItem.near[0] >= 5 && perItem.far[0] >= 5) {
      monoDen++; if (perItem.far[1] / perItem.far[0] < perItem.near[1] / perItem.near[0]) monoItems++;
    }
  }
  console.log(`items ${items} (>= ${fmt(minPrice)} gp, >= ${FIT_DAYS + 30} scorable days) · k fitted on the ${FIT_DAYS} days before each scored day`);
  const lbl = ['near', 'mid', 'far'];
  for (const key of ['9', '9:pre', '9:post', '12', '12:pre', '12:post']) {
    const t = pace[key]; if (!t) continue;
    const [hh, era] = key.split(':');
    console.log(`PACE not reached by ${Number(hh) + 1}:00${era ? ` [${era}]` : ''} · mid gap bands <=${PACE_BANDS[0]}k / <=${PACE_BANDS[1]}k / beyond: ${lbl.map((l, b) => `${l} ${pc(t.y[b], t.n[b])} (n=${t.n[b]})`).join(' | ')}`);
  }
  console.log(`PACE items where far < near at 10:00 (both bands n>=5): ${monoItems}/${monoDen}`);
  console.log(`RELATIVE target: P(reach | prev reached) ${pc(rel.rr, rel.rn)} (n=${rel.rn}) vs P(reach | prev missed) ${pc(rel.mr, rel.mn)} (n=${rel.mn})`);
  for (const era of [null, 'pre', 'post']) {
    const c = era ? carry.filter(e => e.era === era) : carry;
    console.log(`CARRY fixed ask missed on day 1${era ? ` [${era}]` : ''} (n=${c.length}): day 2 ${pc(c.filter(e => e.d1).length, c.length)} · days 2-4 ${pc(c.filter(e => e.d3).length, c.length)} · deep miss ${pc(c.filter(e => e.deep).length, c.length)}`);
    if (era) continue;
    lbl.forEach((l, b) => { const a = c.filter(e => e.b === b); console.log(`  evening gap ${l} (${b === 0 ? `<=${CARRY_BANDS[0]}k` : b === 1 ? `<=${CARRY_BANDS[1]}k` : `>${CARRY_BANDS[1]}k`}): day 2 ${pc(a.filter(e => e.d1).length, a.length)} · days 2-4 ${pc(a.filter(e => e.d3).length, a.length)} · deep miss ${pc(a.filter(e => e.deep).length, a.length)} (n=${a.length})`); });
  }
}

function item() {
  const id = Number(opt('--item')), ask = Number(opt('--ask'));
  const qty = Number(opt('--qty', 0)), cost = Number(opt('--cost', 0)), until = Number(opt('--until', 12));
  if (!id || !ask) { console.error('usage: --item <id> --ask <gp> [--qty N] [--cost gp] [--until H]'); process.exit(2); }
  const h = open(undefined, { readonly: true });
  const days = byDay(withLive(archiveSeries(h, id, '1h', { days: 200 }), id, '1h'));
  const S = samples(days);
  if (S.length < FIT_DAYS + 1) { console.error(`only ${S.length} scorable days; need ${FIT_DAYS + 1}`); process.exit(1); }
  const today = dayKey(new Date());
  const yKey = [...days.keys()].sort().filter(k => k < today).at(-1);
  const refT = eveningRef(days.get(yKey)), k = fitK(S, S.length), kA = ask / refT - 1;
  if (!refT) { console.error(`no evening ref for ${yKey}`); process.exit(1); }
  const fit = S.slice(-FIT_DAYS);
  const first = fit.map(s => { for (let j = 0; j < 24; j++) if (s.hi[j] != null && s.hi[j] >= kA) return j + 1; return null; }).filter(x => x != null);
  console.log(`item ${id} · ask ${fmt(ask)} · ref ${fmt(refT)} (${yKey} 20:00-24:00 mid) · ask +${(kA * 100).toFixed(2)}% · k ${(k * 100).toFixed(2)}% (ask = ${(kA / k).toFixed(2)}k)`);
  console.log(`reached during the day (last ${FIT_DAYS}d): ${pc(first.length, fit.length)} · first reach by ${first.length ? `q25/med/q75 ${q(first, 0.25)}:00/${q(first, 0.5)}:00/${q(first, 0.75)}:00` : 'never'}`);
  // Today so far: once the ask has printed, the pace question is spent and what remains is whether the
  // quantity clears (--qty). Without this the checkpoint rows below read as a forecast for today.
  // withLive reads the cached 1h series only, so "through" is the last hour it holds, never the wall clock.
  const T = days.get(today);
  const lastH = T ? T.hi.findLastIndex(v => v != null) : -1;
  const touchH = T ? T.hi.findIndex(v => v != null && v >= ask) : -1;
  if (touchH >= 0) console.log(`TODAY: the ask printed in the ${String(touchH).padStart(2, '0')}:00 hour (avgHigh ${fmt(T.hi[touchH])}); the pace read is spent: what remains is whether ${qty ? fmt(qty) : 'your quantity'} clears${qty ? ' (CLEAR below)' : ' (re-run with --qty)'}`);
  else if (lastH >= 0) console.log(`TODAY: the ask has not printed through the ${String(lastH).padStart(2, '0')}:00 hour (the last hour in the cached series)`);
  else console.log('TODAY: no data for today in the cached 1h series');
  console.log(`PACE base (P later reach | not reached yet) and cross-item bands in gp, calibrated at ask = k (off pace = mid below the far line):`);
  for (const hh of PACE_CHECKPOINTS) {
    const live = fit.filter(s => maxHi(s, 0, hh) < kA);
    const later = live.filter(s => maxHi(s, hh + 1, 23) >= kA).length;
    const line = g => fmt(ask / (1 + g * k));
    const base = live.length < 5 ? `n/a — reached by then on ${fit.length - live.length}/${fit.length} days` : `base ${pc(later, live.length).padStart(4)} (n=${live.length})`;
    console.log(`  by ${String(hh + 1).padStart(2)}:00  ${base}  near >= ${line(PACE_BANDS[0])} · far < ${line(PACE_BANDS[1])}`);
  }
  console.log(`CARRY tonight if missed: evening mid >= ${fmt(ask / (1 + CARRY_BANDS[0] * k))} near · < ${fmt(ask / (1 + CARRY_BANDS[1] * k))} far (cross-item: see --cross)`);
  if (cost) { const net = ask - tax(ask) - cost; console.log(`net at ask vs cost ${fmt(cost)}: ${net >= 0 ? '+' : ''}${fmt(net)}/u${qty ? ` · ${fmt(net * qty)} on ${fmt(qty)}` : ''}`); }
  if (!qty) return;
  const d5 = byDay5m(withLive(archiveSeries(h, id, '5m', { days: 60 }), id, '5m'));
  const ks5 = [...d5.keys()].sort().filter(x => x < today);
  const res = ks5.map(x => {
    const b = d5.get(x).filter(r => r.h < until);
    if (b.length < until * 12 * 0.7) return null;
    const prevKey = [...days.keys()].sort().filter(y => y < x).at(-1);
    const ref = prevKey && dayGap(prevKey, x) === 1 ? eveningRef(days.get(prevKey)) : null;
    const v = b.filter(r => r.avgHighPrice != null && r.avgHighPrice >= ask).reduce((s, r) => s + (r.highPriceVolume || 0), 0);
    return { x, v, similar: ref != null && Math.abs(ref / refT - 1) <= 0.01 };
  }).filter(Boolean);
  for (const [name, set] of [['all', res], ['similar start (+-1%)', res.filter(r => r.similar)]]) {
    const v = set.map(r => r.v);
    console.log(`CLEAR 00:00-${until}:00 [${name}, n=${set.length}]: printed ${pc(v.filter(x => x > 0).length, v.length)} · vol(buckets avgHigh>=ask) >= qty ${pc(v.filter(x => x >= qty).length, v.length)} · >= 3x qty ${pc(v.filter(x => x >= 3 * qty).length, v.length)} · median ${v.length ? fmt(q(v, 0.5)) : '-'}`);
  }
}

function byDay5m(rows) {
  const days = new Map();
  for (const r of rows) {
    const d = new Date(r.timestamp * 1000), k = dayKey(d);
    if (!days.has(k)) days.set(k, []);
    days.get(k).push({ h: d.getHours(), avgHighPrice: r.avgHighPrice, highPriceVolume: r.highPriceVolume });
  }
  return days;
}

if (args.includes('--cross')) cross();
else item();
