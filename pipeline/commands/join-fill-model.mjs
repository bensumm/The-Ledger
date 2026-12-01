#!/usr/bin/env node
// @does Registered EPL2d test: an hourly fill model vs the strict and touch rules on resting offers
/* join-fill-model.mjs — EPL2d, read-only over the 1h + 5m archive and fills.json.
 * FROZEN-AT: <to be filled>. A real-archive run refuses unless this file and DEPS match that commit.
 * PRE-REGISTERED RULE (copied from plans/PLAN-ENTRY-PLACEMENT.md, EPL2d, as amended pre-data 2026-11-30):
 *   Calibration: hours whose twelve 5m market-wide buckets are all archived with rows; per item-hour and side, the
 *     excursion of the lowest 5m avgLow under the hourly avgLow (mirror for highs), sides needing ≥ 1 unit; cells
 *     price class × volume quintile × gap tercile, a cell under 200 hours falling back to class × volume, then class.
 *     P(fill at distance d past the average) = the cell's share with x > d; a level the average crosses → 1.
 *     Universe: items with whole-archive low-side volume ≥ 280k or a ≥ 1m price (a superset of EPL2's), plus every
 *     item in Ben's offers. Coverage check (descriptive): covered vs all hours' median volume and gap per class.
 *   Validation: Ben's resting closed offers (no fill within 5 minutes) with ≥ 1 resting 1h bucket (start ≥ placement,
 *     before the first fill or close). P(fill) = 1 − Π(1 − p_h); outcome = any fill before close. Comparators: strict
 *     (an average crossed), touch (met or crossed), and a distance-blind model (each hour's P(x > 0) wherever the
 *     average did not cross). Win: (1) the model's Brier below strict's and touch's with paired intervals below zero;
 *     (2) among offers no average reached, AUC interval above 0.5; (3) there, AUC(model) − AUC(blind) interval above
 *     zero. Intervals: 4,000 draws, seed 20261130, the wider of offer-day and item clusters, 2.5–97.5 percentiles.
 *     Win → expected-fill mode + EPL2b secondary. Any decisive interval failing → null: one BACKLOG line.
 *   Disclosed: the trade-log diagnostic (2026-11-30) already showed non-strict resting offers fill ~20–33% of the
 *     time, so condition (1) is close to assured; (2) and (3) carry the test.
 * INTERPRETATIONS (fixed before the first run): a side's "hourly volume" is that side's volume; gap needs both sides
 *   (else the class × volume cell); offer days are fixed UTC−8 days of placement; offers from the 1h archive start;
 *   manual slots, withdraw/banked offers and offers not complete or cancelled are excluded; the model is compressed to
 *   a 1,001-point quantile grid per cell before validation, and that grid is what --write saves; AUC counts ties half.
 * POST-HOC rule: anything added after FROZEN-AT is labelled POST-HOC in its output line and decides nothing. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as archive from '../lib/market/archive.mjs';
import { completeHours, excursions, addSamples, buildModel, fillProb, fillOver, classOf, MIN_CELL } from '../lib/market/fillmodel.mjs';
import { pairedClusterCI } from '../lib/signal/cluster-ci.mjs';
import { frozenAt, frozenCheck, refuseRun } from '../lib/signal/frozen.mjs';
import { reconstructCampaigns } from '../lib/reconstruct/campaigns.mjs';
import { isManualSlot } from '../lib/reconstruct/reconstruct.mjs';
import { parseArgs } from '../lib/render/cli.mjs';

const H = 3600, DAY = 86400, OFF = 8 * H;
export const SEED = 20261130, ITERS = 4000, GRID = 1000;
const dayIdx = ts => Math.floor((ts - OFF) / DAY);
const median = xs => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const mean = xs => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const SIDE = { buy: { px: 'avgLowPrice', vol: 'lowPriceVolume' }, sell: { px: 'avgHighPrice', vol: 'highPriceVolume' } };

/* The model as validated and saved: each cell's sorted excursions reduced to GRID + 1 quantiles. */
export function compress(model, k = GRID) {
  const cells = {};
  for (const [key, xs] of Object.entries(model.cells)) cells[key] = xs.length <= k + 1 ? xs : Array.from({ length: k + 1 }, (_, i) => xs[Math.round((i * (xs.length - 1)) / k)]);
  return { ...model, cells, counts: Object.fromEntries(Object.entries(model.cells).map(([key, xs]) => [key, xs.length])) };
}

/* Resting closed offers with ≥ 1 resting hour → { offers: [{ id, day, side, price, buckets, filled }], unexposed }. */
export function restingOffers(offers, seriesOf, first1h) {
  const out = [];
  let unexposed = 0;
  for (const o of offers) {
    if ((o.type !== 'buy' && o.type !== 'sell') || isManualSlot(o.slot) || !(o.price > 0) || o.tsOpen < first1h) continue;
    if (o.tsClose == null || (o.state !== 'complete' && o.state !== 'cancelled')) continue;
    const ff = o.tsFirstFill;
    if (ff != null && ff <= o.tsOpen + 300) continue;
    const stop = ff ?? o.tsClose;
    const buckets = seriesOf(o.itemId).filter(b => b.ts >= o.tsOpen && b.ts < stop);
    if (!buckets.length) { unexposed++; continue; }
    out.push({ id: o.itemId, day: dayIdx(o.tsOpen), side: o.type, price: o.price, buckets, filled: (o.filled || 0) > 0 });
  }
  return { offers: out, unexposed };
}

/* Per offer: strict, touch, model and distance-blind probabilities. */
export function score(o, model) {
  const { px, vol } = SIDE[o.side];
  let strict = 0, touch = 0;
  for (const b of o.buckets) {
    const v = b[px];
    if (v == null || (b[vol] ?? 0) < 1) continue;
    if (o.side === 'buy' ? v < o.price : v > o.price) strict = 1;
    if (o.side === 'buy' ? v <= o.price : v >= o.price) touch = 1;
  }
  const p = b => fillProb(model, { side: o.side, level: o.price, bucket: b });
  const blindP = b => { const v = b[px]; return v != null && (o.side === 'buy' ? v < o.price : v > o.price) ? p(b) : fillProb(model, { side: o.side, level: v ?? o.price, bucket: b }); };
  return { strict, touch, model: fillOver(o.buckets.map(p)), blind: fillOver(o.buckets.map(blindP)), y: o.filled ? 1 : 0 };
}

export function auc(rows, k = 'p') {
  const pos = rows.filter(r => r.y === 1).map(r => r[k]), neg = rows.filter(r => r.y === 0).map(r => r[k]);
  if (!pos.length || !neg.length) return null;
  const all = [...pos.map(p => [p, 1]), ...neg.map(p => [p, 0])].sort((a, b) => a[0] - b[0]);
  let rankSum = 0;
  for (let i = 0; i < all.length;) { let j = i; while (j < all.length && all[j][0] === all[i][0]) j++; const r = (i + j + 1) / 2; for (let q = i; q < j; q++) if (all[q][1]) rankSum += r; i = j; }
  return (rankSum - (pos.length * (pos.length + 1)) / 2) / (pos.length * neg.length);
}
/* A statistic's percentile interval from resampling whole clusters (key). Null under 4 clusters. */
export function clusterBoot(rows, key, stat, { iters = ITERS, seed = SEED } = {}) {
  const by = new Map();
  for (const r of rows) (by.get(key(r)) || by.set(key(r), []).get(key(r))).push(r);
  const cl = [...by.values()];
  if (cl.length < 4) return null;
  let s = seed >>> 0;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const out = [];
  for (let i = 0; i < iters; i++) { const pick = []; for (let q = 0; q < cl.length; q++) pick.push(...cl[Math.floor(rnd() * cl.length)]); const v = stat(pick); if (v != null) out.push(v); }
  if (out.length < iters / 4) return null;
  out.sort((a, b) => a - b);
  return { lo: out[Math.floor(out.length * 0.025)], hi: out[Math.floor(out.length * 0.975)] };
}
export const wider = (a, b) => (!a || !b ? null : a.hi - a.lo >= b.hi - b.lo ? a : b);
const byDay = r => r.day, byItem = r => r.id;

export function validate(scored) {
  const sq = (p, y) => (p - y) ** 2, o = { iters: ITERS, seed: SEED };
  const brier = k => mean(scored.map(r => sq(r[k], r.y)));
  const paired = k => {
    const rows = key => scored.map(r => ({ rec: { itemId: key(r) }, per: { A: { edgeFrac: sq(r.model, r.y) }, B: { edgeFrac: sq(r[k], r.y) } } }));
    return wider(pairedClusterCI(rows(byDay), 'A', 'B', o), pairedClusterCI(rows(byItem), 'A', 'B', o));
  };
  const neither = scored.filter(r => !r.strict && !r.touch).map(r => ({ day: r.day, id: r.id, p: r.model, pb: r.blind, y: r.y }));
  const aucM = rows => auc(rows, 'p'), dAuc = rows => { const a = auc(rows, 'p'), b = auc(rows, 'pb'); return a == null || b == null ? null : a - b; };
  const res = {
    n: scored.length, days: new Set(scored.map(byDay)).size, items: new Set(scored.map(byItem)).size,
    brier: { model: brier('model'), strict: brier('strict'), touch: brier('touch'), blind: brier('blind') },
    vsStrict: paired('strict'), vsTouch: paired('touch'),
    neither: { n: neither.length, filled: neither.filter(r => r.y).length, auc: aucM(neither), aucBlind: auc(neither, 'pb'), dAuc: dAuc(neither),
      aucCi: wider(clusterBoot(neither, byDay, aucM), clusterBoot(neither, byItem, aucM)), dAucCi: wider(clusterBoot(neither, byDay, dAuc), clusterBoot(neither, byItem, dAuc)) },
  };
  const checks = [
    res.vsStrict && (res.vsStrict.hi < 0 && res.brier.model < res.brier.strict),
    res.vsTouch && (res.vsTouch.hi < 0 && res.brier.model < res.brier.touch),
    res.neither.aucCi && res.neither.aucCi.lo > 0.5,
    res.neither.dAucCi && res.neither.dAucCi.lo > 0,
  ];
  res.win = checks.every(c => c === true);
  res.verdict = res.win ? 'WIN — the model beats the strict, touch and distance-blind reads: add the expected-fill mode; EPL2b registers it as a secondary'
    : checks.some(c => c === false) ? 'no detectable improvement — one BACKLOG line; replays keep the strict rule'
      : 'INSUFFICIENT DATA — no claim';
  return res;
}

/* Calibration over { id, h1, m5 } items (any iterable, read one at a time) and the complete-hour set. */
export function calibrate(items, complete) {
  const groups = new Map(), cover = {};
  for (const { h1, m5 } of items) {
    const byHour = new Map();
    for (const b of m5) { const h = Math.floor(b.ts / H) * H; (byHour.get(h) || byHour.set(h, []).get(h)).push(b); }
    for (const b of h1) {
      const covered = complete.has(b.ts), lv = b.lowPriceVolume ?? 0;
      if (b.avgLowPrice != null && lv >= 1 && b.avgHighPrice != null) {
        const c = (cover[classOf(b.avgLowPrice)] ||= { all: { v: [], g: [] }, cov: { v: [], g: [] } }), g = (b.avgHighPrice - b.avgLowPrice) / ((b.avgHighPrice + b.avgLowPrice) / 2);
        c.all.v.push(lv); c.all.g.push(g);
        if (covered) { c.cov.v.push(lv); c.cov.g.push(g); }
      }
      if (covered) addSamples(groups, excursions(b, byHour.get(b.ts) || []));
    }
  }
  const coverage = Object.fromEntries(Object.entries(cover).map(([k, c]) => [k, { allVol: median(c.all.v), covVol: median(c.cov.v), allGap: median(c.all.g), covGap: median(c.cov.g), nAll: c.all.v.length, nCov: c.cov.v.length }]));
  return { model: compress(buildModel(groups)), coverage };
}

const pct = v => (v == null ? '—' : `${(v * 100).toFixed(2)}%`);
const f4 = v => (v == null ? '—' : v.toFixed(4));
export function render(r, meta) {
  const L = [`EPL2d fill model — ${meta.items} items, ${meta.samples} calibration item-hour sides, ${meta.offers} exposed resting offers (${meta.unexposed} with no resting hour excluded).`];
  const fz = meta.frozen;
  const postHoc = meta.postHoc || !fz || fz.state !== 'matches' || !fz.deps || fz.deps.length > 0;
  if (fz) {
    L.push(`FROZEN-AT ${fz.sha ?? 'placeholder'}: ${fz.state === 'placeholder' ? `not frozen${meta.db ? ' (--db run)' : ''}` : fz.state === 'matches' ? 'this file matches that commit' : fz.state}.`);
    if (fz.deps && fz.deps.length) L.push(`  ⚠ dependencies DIFFER: ${fz.deps.join(', ')}.`);
  }
  L.push('', 'Coverage check (descriptive): median low-side volume and gap, covered hours vs all hours');
  for (const [k, c] of Object.entries(r.coverage)) L.push(`  ${['<10k', '10k-1m', '>=1m'][k].padEnd(7)} vol ${c.covVol} vs ${c.allVol}   gap ${pct(c.covGap)} vs ${pct(c.allGap)}   hours ${c.nCov} of ${c.nAll}`);
  const v = r.validation, ci = c => (!c ? 'no interval' : `[${f4(c.lo)}, ${f4(c.hi)}]`);
  L.push('', `Validation over ${v.n} offers, ${v.days} days, ${v.items} items — Brier: model ${f4(v.brier.model)}, strict ${f4(v.brier.strict)}, touch ${f4(v.brier.touch)} (blind ${f4(v.brier.blind)})`);
  L.push(`  model − strict ${ci(v.vsStrict)}   model − touch ${ci(v.vsTouch)}`);
  L.push(`  offers no average reached: ${v.neither.n} (${v.neither.filled} filled): AUC ${f4(v.neither.auc)} ${ci(v.neither.aucCi)}; blind ${f4(v.neither.aucBlind)}; model − blind ${f4(v.neither.dAuc)} ${ci(v.neither.dAucCi)}`);
  L.push(`  VERDICT${postHoc ? ' (POST-HOC, decides nothing)' : ''}: ${v.verdict}`);
  return L.join('\n');
}

const SELF = fileURLToPath(import.meta.url), ROOT = fileURLToPath(new URL('../../', import.meta.url));
export const DEPS = ['pipeline/lib/market/fillmodel.mjs', 'pipeline/lib/signal/cluster-ci.mjs', 'pipeline/lib/signal/frozen.mjs', 'pipeline/lib/market/archive.mjs',
  'pipeline/lib/reconstruct/campaigns.mjs', 'pipeline/lib/reconstruct/reconstruct.mjs', 'pipeline/lib/render/cli.mjs'];
export const MODEL_PATH = path.join(ROOT, 'pipeline/.cache/fill-model.json');
const PREFILTER = "SELECT itemId FROM observations WHERE grain = '1h' GROUP BY itemId HAVING SUM(lowPriceVolume) >= 280000 OR MAX(avgHighPrice) >= 1000000";

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.selftest) { selftest(); return; }
  const frozen = frozenCheck({ text: fs.readFileSync(SELF, 'utf8'), rel: 'pipeline/commands/join-fill-model.mjs', deps: DEPS, root: ROOT });
  if (args.db && !fs.existsSync(String(args.db))) { console.error(`join-fill-model: refused — --db ${args.db} is not a file.`); process.exitCode = 2; return; }
  if (refuseRun(args, frozen, archive.DEFAULT_DB)) { console.error(`join-fill-model: refused — FROZEN-AT is ${frozen.state}. Freeze the reviewed script first; --post-hoc runs anyway and labels the output.`); process.exitCode = 2; return; }
  const db = archive.open(args.db || archive.DEFAULT_DB, { readonly: true });
  const fives = db.db.prepare("SELECT ts FROM buckets WHERE grain = '5m' AND rows > 0 ORDER BY ts").all().map(r => r.ts);
  const first1h = db.db.prepare("SELECT MIN(ts) m FROM buckets WHERE grain = '1h'").get().m;
  const complete = completeHours(fives), from = fives[0] ?? Infinity;
  const { offers } = reconstructCampaigns(JSON.parse(fs.readFileSync(path.join(ROOT, 'fills.json'), 'utf8')).events);
  const ids = new Set([...db.db.prepare(PREFILTER).all().map(r => r.itemId), ...offers.map(o => o.itemId)]);
  function* items() { for (const id of ids) yield { id, h1: db.seriesFor(id, '1h', { from }), m5: db.seriesFor(id, '5m', { from }) }; }
  const { model, coverage } = calibrate(items(), complete);
  const cache = new Map(), seriesOf = id => cache.get(id) ?? cache.set(id, db.seriesFor(id, '1h')).get(id);
  const rest = restingOffers(offers, seriesOf, first1h);
  const validation = validate(rest.offers.map(o => ({ day: o.day, id: o.id, ...score(o, model) })));
  console.log(render({ coverage, validation }, { items: ids.size, samples: model.n, offers: rest.offers.length, unexposed: rest.unexposed, frozen, db: args.db || null, postHoc: !!args['post-hoc'] }));
  if (args.write) { fs.mkdirSync(path.dirname(MODEL_PATH), { recursive: true }); fs.writeFileSync(MODEL_PATH, JSON.stringify({ frozen: frozen.sha, minCell: MIN_CELL, ...model })); console.log(`model written: ${MODEL_PATH}`); }
}

/* ---- selftest: hand-computed ---- */
export function selftest() {
  const assert = (c, m) => { if (!c) throw new Error(`selftest: ${m}`); };
  const near = (a, b, m) => assert(a != null && Math.abs(a - b) < 1e-9, `${m}: ${a} ≠ ${b}`);
  // excursions: hourly avgLow 1000 with 5m lows {1000, 990, 995} → x = 0.01; highs 1100 vs 5m {1100, 1122} → 0.02.
  const h = { ts: 0, avgLowPrice: 1000, avgHighPrice: 1100, lowPriceVolume: 30, highPriceVolume: 20 };
  const m5 = [{ ts: 0, avgLowPrice: 1000, lowPriceVolume: 10, avgHighPrice: 1100, highPriceVolume: 10 }, { ts: 300, avgLowPrice: 990, lowPriceVolume: 10, avgHighPrice: 1122, highPriceVolume: 10 }, { ts: 600, avgLowPrice: 985, lowPriceVolume: 0, avgHighPrice: null, highPriceVolume: 10 }];
  const ex = excursions(h, m5);
  near(ex.find(e => e.side === 'buy').x, 0.01, 'low excursion (a zero-volume 985 print ignored)'); near(ex.find(e => e.side === 'sell').x, 0.02, 'high excursion');
  assert(excursions({ ...h, avgHighPrice: null }, m5).length === 0, 'no gap → no sample');
  assert(ex.find(e => e.side === 'sell').vol === 20 && ex.find(e => e.side === 'buy').vol === 30, 'each side carries its own volume');
  assert(excursions({ ...h, highPriceVolume: 0 }, m5).map(e => e.side).join() === 'buy', 'a side with no hourly volume gives no sample');
  const twelve = Array.from({ length: 12 }, (_, i) => i * 300);
  assert(completeHours([...twelve, 3600]).size === 1 && completeHours(twelve.slice(1)).size === 0, 'twelve buckets make an hour; eleven do not');
  // calibrate: hour 0 covered (5m low 990), hour 3600 not (5m low 900) → one buy sample x = 0.01.
  const cal = calibrate([{ h1: [h, { ...h, ts: 3600 }], m5: [...m5, { ts: 3900, avgLowPrice: 900, lowPriceVolume: 5, avgHighPrice: 1100, highPriceVolume: 5 }] }], new Set([0]));
  assert(cal.model.n === 2 && cal.model.cells['buy|0'].length === 1, 'only the covered hour calibrates'); near(cal.model.cells['buy|0'][0], 0.01, 'calibrated excursion');
  assert(cal.coverage[0].nAll === 2 && cal.coverage[0].nCov === 1, 'coverage counts covered and all hours');
  // Routing: buy cells by volume {10, 100} × gap {0.01, 0.10}, 250 each, x = 0 / 0.02 / 0.01 / 0.03; a sell class at x = 0.05.
  const S = [];
  for (const [vol, gap, x] of [[10, 0.01, 0], [10, 0.10, 0.02], [100, 0.01, 0.01], [100, 0.10, 0.03]]) for (let i = 0; i < 250; i++) S.push({ side: 'buy', cls: 0, vol, gap, x });
  for (let i = 0; i < 1000; i++) S.push({ side: 'sell', cls: 0, vol: 100, gap: 0.05, x: 0.05 });
  const M = compress(buildModel(S));
  const b = (vol, hi) => ({ avgLowPrice: 1000, lowPriceVolume: vol, avgHighPrice: hi, highPriceVolume: 100 });
  near(fillProb(M, { side: 'buy', level: 990, bucket: b(10, 1120) }), 1, 'fine cell (low volume, wide gap: x = 0.02)');
  near(fillProb(M, { side: 'buy', level: 990, bucket: b(10, 1011) }), 0, 'fine cell (low volume, narrow gap: x = 0)');
  near(fillProb(M, { side: 'buy', level: 995, bucket: b(10, null) }), 0.5, 'no gap → the class × volume cell (the class cell would read 0.75)');
  near(fillProb(M, { side: 'buy', level: 975, bucket: b(100, 1120) }), 1, 'high volume, wide gap: x = 0.03 > 0.025');
  near(fillProb(M, { side: 'buy', level: 965, bucket: b(100, 1120) }), 0, 'beyond every excursion');
  near(fillProb(M, { side: 'buy', level: 1001, bucket: b(10, 1120) }), 1, 'the average already crossed');
  near(fillProb(M, { side: 'buy', level: 990, bucket: { ...b(10, 1120), lowPriceVolume: 0 } }), 0, 'no low-side trades');
  const sb = { avgLowPrice: 990, lowPriceVolume: 100, avgHighPrice: 1000, highPriceVolume: 100 };
  near(fillProb(M, { side: 'sell', level: 1040, bucket: sb }), 1, 'the sell model (x = 0.05)');
  near(fillProb(M, { side: 'sell', level: 1060, bucket: sb }), 0, 'past the sell excursion');
  assert(M.cuts['buy|0'].vol.length === 4 && M.cuts['buy|0'].gap.length === 2, 'volume quintiles and gap terciles');
  near(fillProb(M, { side: 'buy', level: 980, bucket: b(10, 1120) }), 0, 'strict: a level exactly at the excursion does not count');
  near(fillProb(M, { side: 'buy', level: 1000, bucket: b(10, 1011) }), 0, 'a level at the average is not crossed (x = 0 cell)');
  const small = compress(buildModel([...S.filter(s => !(s.vol === 10 && s.gap === 0.10)), ...Array.from({ length: 150 }, () => ({ side: 'buy', cls: 0, vol: 10, gap: 0.10, x: 0.02 }))]));
  assert(!small.cells['buy|0|2|2'] && small.cells['buy|0|2|1'], 'a fine cell under 200 hours falls back; one at 250 stays');
  near(fillOver([0.5, 0.5]), 0.75, 'two hours');
  const so = score({ side: 'sell', price: 1060, buckets: [sb], filled: false }, M);
  assert(so.strict === 0 && so.touch === 0 && so.model === 0 && so.y === 0, 'a sell is scored on the high side with the sell model; unfilled → y 0');
  near(so.blind, 1, 'the sell blind read: P(x > 0) in the sell cell');
  // blind ignores distance: a buy 2.5% under the average in the x = 0.02 cell → model 0, blind = P(x > 0) = 1.
  const sc = score({ side: 'buy', price: 975, buckets: [b(10, 1120)], filled: true }, M);
  near(sc.model, 0, 'model: 2.5% is past every excursion'); near(sc.blind, 1, 'blind: P(x > 0) in that cell');
  const at = score({ side: 'buy', price: 1000, buckets: [b(10, 1120)], filled: false }, M);
  assert(at.touch === 1 && at.strict === 0, 'touch at the average is not strict');
  assert(score({ side: 'buy', price: 1005, buckets: [{ ...b(10, 1120), lowPriceVolume: 0 }], filled: false }, M).strict === 0, 'an average with no volume never crosses');
  near(auc([{ p: 0.9, y: 1 }, { p: 0.1, y: 0 }, { p: 0.5, y: 1 }, { p: 0.5, y: 0 }]), 0.875, 'AUC with a tie counted half');
  // validate: 8 days × 2 items; model separates, blind is flat → win.
  const rows = [];
  for (let d = 0; d < 8; d++) rows.push({ day: d, id: d, strict: 0, touch: 0, model: 0.9, blind: 0.3, y: 1 }, { day: d, id: 100 + d, strict: 0, touch: 0, model: 0.1, blind: 0.3, y: 0 });
  const v = validate(rows);
  near(v.brier.model, 0.01, 'model Brier'); near(v.brier.strict, 0.5, 'strict Brier'); near(v.neither.dAuc, 0.5, 'model − blind AUC');
  assert(v.win, `the model wins (${v.verdict})`);
  const flat = validate(rows.map(r => ({ ...r, model: 0.5 })));
  assert(!flat.win && flat.brier.model < flat.brier.strict && /no detectable/.test(flat.verdict), 'Brier alone (a flat 0.5) never wins');
  assert(!validate(rows.map(r => ({ ...r, blind: r.model }))).win, 'no better than the distance-blind read → no win');
  const onlyAuc = validate(rows.map(r => ({ ...r, model: 0.5, blind: r.y ? 0.1 : 0.9 })));
  assert(onlyAuc.neither.dAuc > 0 && !onlyAuc.win && /no detectable/.test(onlyAuc.verdict), 'AUC not above 0.5 alone blocks the win');
  assert(/no detectable/.test(validate(rows.map(r => ({ ...r, model: 1 - r.model }))).verdict), 'an inverted model is a null');
  const worse = validate(rows.map(r => ({ ...r, strict: 1, touch: 1, model: 0.5, y: 1 })));
  assert(worse.neither.n === 0 && /no detectable/.test(worse.verdict), 'a failed Brier is a null even with no AUC set');
  assert(/INSUFFICIENT/.test(validate(rows.filter(r => r.day < 3)).verdict), 'under 4 clusters → INSUFFICIENT DATA');
  assert(validate([...rows, { day: 0, id: 0, strict: 0, touch: 1, model: 1, blind: 1, y: 1 }]).neither.n === rows.length, 'a touched offer is outside the no-average-reached set');
  near(wider({ lo: 0, hi: 1 }, { lo: 0.4, hi: 0.5 }).hi, 1, 'the wider interval decides');
  // restingOffers: instant fills, manual slots, placed/partial offers and offers with no resting hour are excluded.
  const ser = () => [{ ts: 3600, avgLowPrice: 1 }, { ts: 7200, avgLowPrice: 1 }, { ts: 10800, avgLowPrice: 1 }];
  const base = { type: 'buy', slot: 1, itemId: 1, price: 10, tsOpen: 3000, tsClose: 9000, state: 'cancelled', filled: 0, tsFirstFill: null };
  const ro = restingOffers([base, { ...base, tsFirstFill: 3100, filled: 1, state: 'complete' }, { ...base, state: 'placed' }, { ...base, state: 'partial', filled: 1 }, { ...base, tsClose: 3500 }, { ...base, tsFirstFill: 5000, filled: 1 }, { ...base, slot: 8 }], ser, 0);
  assert(ro.offers.length === 2 && ro.offers[0].buckets.length === 2 && ro.unexposed === 1, 'resting buckets start ≥ placement and end before close; no hour → excluded');
  assert(ro.offers[1].buckets.length === 1 && ro.offers[1].filled === true, 'the span stops at the first fill; a cancelled partial counts as filled');
  assert(restingOffers([base], ser, 3001).offers.length === 0, 'offers before the 1h archive start are excluded');
  assert(frozenAt(' * FROZEN-AT: <to be filled>') === null, 'placeholder parse');
  console.log('join-fill-model selftest: PASS');
}

if (process.argv[1] && path.resolve(process.argv[1]) === SELF) main().catch(e => { console.error(e); process.exitCode = 1; });
