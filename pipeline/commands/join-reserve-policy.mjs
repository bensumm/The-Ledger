#!/usr/bin/env node
// @does Registered BT19-R test: which thin-reserve policy fetches big tickets earliest, and does earlier earn more?
// @ask "which reserve policy sees big tickets earliest?", "run BT19-R" => [--count] [--json path]
// @read read the verdict line; --count reads no outcome
/* join-reserve-policy.mjs — BT19-R (plans/PLAN-BIG-TICKET.md, BT19, rulings 10–13), read-only over the archive and fills.json.
 * FROZEN-AT: <placeholder: set by the freeze commit>
 *   A scoring run refuses unless this file and DEPS match that commit (a worktree at it, --db/--fills/--mapping pointing
 *   at the main checkout). At the placeholder only --synthetic (a non-archive --db) and --count run.
 * PRE-REGISTERED RULE (drafted blind: no outcome was computed before the freeze):
 *   Snapshots every 30 min (ROTATE_MS) over [FIRST_TS, ARCHIVE_END); a run needs the archive to reach ARCHIVE_END + 72h.
 *     A snapshot missing a 1h or 5m bucket of its windows is a hole: no item is a candidate there.
 *   Pool at t, before t only, as the live screen builds it: v24 from the 24 complete 1h buckets (loadAll24hRolling), the
 *     band from the 24 complete 5m buckets via robustBand (loadBands); gateCandidates('band') at DEFAULT_THRESHOLDS with
 *     THROUGHPUT_CAP_GP = MAX_PRICE = C; candidates with thin = true; an item above C is excluded, as live. No
 *     track-record boost (it would leak today's book). C = 137m, the December live maxPrice median (p10 70m, p90 203m,
 *     measured on 77 logged passes). Fidelity at C = 137m: the 13 logged passes before ARCHIVE_END match their logged
 *     thinIds on 8–12 of 12 (median 10); passes with a low live cap (36–62m) match 4–7.
 *   Policies, same thin budget: A (today) = pickFetchPool's thin survivors: top THIN_RESERVE by expGpDay, plus the
 *     rotation's explore slot(s) at now = t. B (starvation-first) = A's top THIN_RESERVE, with A's explore slot count
 *     given to the remaining candidates unfetched longest under B (oldest last B fetch; never fetched first, by earliest
 *     current-episode start, then id). C = every candidate.
 *   Episode: a run of snapshots in which an item is a candidate, merging gaps of ≤ GAP (4) snapshots (2h; a hole counts
 *     as a gap snapshot). Per policy: the first fetch snapshot in the merged episode, or never. Era = the start's
 *     (before 2026-09-30 00:00 UTC−8 is era 1); strata by the start's mid: ≥ BIG (10m), ≥ HUGE (20m, the 30m class).
 *     The all-items stratum decides; ≥10m and ≥20m are descriptive.
 *   Outcome per (episode, policy), gp per unit, from entry time tf only (never the admission key): P_buy × net, where
 *     bid = the band low at tf; P_buy = the EPL4 price card's 24h completion rate for (class of bid, buy, zone at tf);
 *     zone from join-zone-fills (live = the last avgLow print within 1h before tf, band = the 2h minimum, own fills
 *     subtracted); a thin class cell borrows the card's pooled side × zone rate (borrowed cells are printed);
 *     net = netMargin(bid, median avgHigh of the 5m prints in [tf + 24h, tf + 72h), own fills subtracted). Never = 0.
 *     An episode is dropped (counted) when any policy's entry has no rate (no live print, or a card cell with no rate).
 *   Statistics (STATS), per-episode mean per era: FULL = B − A over every episode (equal slots at every snapshot);
 *     TIMING = B − A over episodes A and B both fetch; COVERAGE = B − A over episodes only one fetches; C-TIMING = C − A
 *     over episodes A fetches (C has no slot or capital limit, so A's never-fetched would pass by volume). 95%
 *     item-cluster bootstrap (ITERS, SEED) when ≥ MIN_ITEMS items, else a t-interval on weekly means (df = G − 1).
 *   Each statistic: PASS iff its era-2 lower bound > 0 AND its era-1 point > 0, else FAIL (no interval = FAIL).
 *     Verdict line `B: FULL ✓/✗ · TIMING ✓/✗ · COVERAGE ✓/✗ · C-TIMING ✓/✗`, descriptive (MEANING): the owner decides
 *     whether to ship from these; no single pre-set ship rule (owner 2026-12-06). No re-run fork.
 *   Descriptive: delay in snapshots, share never fetched, both strata (three B statistics each), A's never-fetched at C.
 * PRIOR LOOKS: 81 logged passes (thinIds): an excluded item waits a median of 6 scans; Dragon hunter lance, Venator bow,
 *   Ultor ring and Avernic treads almost never get a slot. The price card includes Ben's own fills and spans both eras
 *   (in sample, alike for every policy); its rate is a completion rate for Ben's offers, not a fill model of this bid,
 *   and the forward median avgHigh is an average, not a fill. The BT19-M premise (rank favours churn) was deleted.
 *   POST-HOC: anything added after FROZEN-AT is labelled POST-HOC in its output line and decides nothing. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as archive from '../lib/market/archive.mjs';
import { archiveSeries } from '../lib/market/archive-series.mjs';
import { gateCandidates, DEFAULT_THRESHOLDS } from '../lib/signal/gatecandidates.mjs';
import { pickFetchPool, EXPLORE_RESERVE_DEFAULT, ROTATE_MS } from '../lib/signal/admission.mjs';
import { ownFillDeltas, subtractOwn } from '../lib/market/levelvol.mjs';
import { buildUnits, assignZones, priceCard, liveBand, zoneOf, classOf } from './join-zone-fills.mjs';
import { pairedClusterCI } from '../lib/signal/cluster-ci.mjs';
import { frozenCheck, refuseRun } from '../lib/signal/frozen.mjs';
import { robustBand } from '../../js/quotecore.js';
import { netMargin } from '../../js/money-math.js';
import { parseArgs } from '../lib/render/cli.mjs';

/* INTERPRETATIONS (plan-silent details, fixed before the first run):
 *   the universe is items whose archived 1h avgHigh ever reached MIN_MID (a thin candidate needs mid ≥ GP_FLOOR / FLOOR).
 *   the live screen runs when Ben runs it, not every 30 min: the grid is the rotation period, so A's rotation is exact
 *     per snapshot and delays count snapshots, not Ben's passes.
 *   B keeps its own fetch history across episodes; A's explore count is ⌈EXPLORE_RESERVE_DEFAULT / 2⌉ when candidates
 *     remain outside the top THIN_RESERVE, else 0 (pickFetchPool's thin split).
 *   episodes still open at ARCHIVE_END are cut there; the forward window may read up to ARCHIVE_END + 72h.
 *   a forward window with no avgHigh print scores no rate (drops the episode, counted). */
const H = 3600, DAY = 86400, M5 = 300, WIN = 24;
export const STEP = ROTATE_MS / 1000, THIN_RESERVE = 12, EXPLORE_THIN = Math.ceil(EXPLORE_RESERVE_DEFAULT / 2);
export const FIRST_TS = Date.UTC(2026, 5, 29, 8) / 1000, ARCHIVE_END = Date.UTC(2026, 11, 2, 8) / 1000;
export const ERA2_TS = Date.UTC(2026, 8, 30, 8) / 1000, FWD_FROM = 24 * H, FWD_TO = 72 * H;
export const C = 137_000_000, GAP = 4, BIG = 10_000_000, HUGE = 20_000_000, MIN_MID = DEFAULT_THRESHOLDS.GP_FLOOR / DEFAULT_THRESHOLDS.FLOOR;
export const MIN_ITEMS = 15, ITERS = 4000, SEED = 20261206;
export const POLICIES = ['A', 'B', 'C'];
export const MEANING = 'the owner decides whether to ship from these; no single pre-set ship rule (owner 2026-12-06)';
export const eraOf = ts => (ts < ERA2_TS ? 1 : 2);
export const THRESHOLDS = { ...DEFAULT_THRESHOLDS, THROUGHPUT_CAP_GP: C, MAX_PRICE: C };

const vwap = pairs => {
  let num = 0, den = 0;
  for (const [p, v] of pairs) { if (p == null || !(v > 0)) continue; num += p * v; den += v; }
  return den > 0 ? Math.round(num / den) : null;
};
const lowerBound = (rows, ts) => { let lo = 0, hi = rows.length; while (lo < hi) { const m = (lo + hi) >> 1; if (rows[m].ts < ts) lo = m + 1; else hi = m; } return lo; };

/* One item's market at t from its own rows, before t only: { d: v24 entry, band } (either null when absent). */
export function itemAt(s1, s5, t) {
  const lastHour = Math.floor(t / H) * H - H, latest5 = Math.floor(t / M5) * M5 - M5;
  let hpv = 0, lpv = 0, n1 = 0;
  const hi = [], lo = [];
  for (let i = lowerBound(s1, lastHour - (WIN - 1) * H); i < s1.length && s1[i].ts <= lastHour; i++) {
    const e = s1[i]; n1++;
    hpv += e.highPriceVolume || 0; lpv += e.lowPriceVolume || 0;
    hi.push([e.avgHighPrice, e.highPriceVolume || 0]); lo.push([e.avgLowPrice, e.lowPriceVolume || 0]);
  }
  const d = n1 ? { highPriceVolume: hpv, lowPriceVolume: lpv, avgHighPrice: vwap(hi), avgLowPrice: vwap(lo) } : null;
  const b = { los: [], his: [], active5m: 0, tradedWin: 0, sawLow: false, sawHigh: false };
  let n5 = 0;
  for (let i = lowerBound(s5, latest5 - (WIN - 1) * M5); i < s5.length && s5[i].ts <= latest5; i++) {
    const e = s5[i]; n5++;
    if (e.avgLowPrice) b.los.push(e.avgLowPrice);
    if (e.avgHighPrice) b.his.push(e.avgHighPrice);
    const lv = e.lowPriceVolume || 0, hv = e.highPriceVolume || 0;
    if (lv > 0 && hv > 0) b.active5m++;
    if (lv > 0 || hv > 0) b.tradedWin++;
    if (lv > 0) b.sawLow = true;
    if (hv > 0) b.sawHigh = true;
  }
  if (!n5) return { d, band: null };
  const { los, his, ...rest } = b, r = robustBand(los, his);
  return { d, band: { ...rest, bandLo: r.bandLo, bandHi: r.bandHi, rawBandLo: r.rawBandLo, rawBandHi: r.rawBandHi } };
}

/* The thin candidate this item is at t, or null. */
export function thinCandidate(id, s1, s5, t, map) {
  const { d, band } = itemAt(s1, s5, t);
  if (!d || !band) return null;
  const c = gateCandidates('band', { v24: { [id]: d }, map, bands: { [id]: band }, guide: null }, THRESHOLDS)[0];
  return c && c.thin ? { ...c, bid: band.bandLo } : null;
}

export const grid = (from = FIRST_TS, to = ARCHIVE_END) => { const out = []; for (let t = Math.ceil(from / STEP) * STEP; t < to; t += STEP) out.push(t); return out; };
export function holeAt(t, has1h, has5m) {
  const lastHour = Math.floor(t / H) * H - H, latest5 = Math.floor(t / M5) * M5 - M5;
  for (let i = 0; i < WIN; i++) if (!has1h.has(lastHour - i * H) || !has5m.has(latest5 - i * M5)) return true;
  return false;
}

/* snapshots: [{ t, hole, cands: [candidate] }] in time order → episodes [{ id, start, end, mid, first: { A, B, C } }]. */
export function replay(snapshots) {
  const open = new Map(), done = [], lastB = new Map(), miss = new Map();
  for (const snap of snapshots) {
    const cands = snap.hole ? [] : snap.cands, ids = new Set(cands.map(c => c.id));
    for (const [id, ep] of open) {
      if (ids.has(id)) { miss.set(id, 0); continue; }
      const m = (miss.get(id) || 0) + 1;
      if (m > GAP) { done.push(ep); open.delete(id); miss.delete(id); } else miss.set(id, m);
    }
    for (const c of cands) if (!open.has(c.id)) open.set(c.id, { id: c.id, start: snap.t, end: snap.t, mid: c.mid, first: { A: null, B: null, C: null }, at: {} });
    if (!cands.length) continue;
    const pool = pickFetchPool('band', cands.map(c => ({ ...c, held: false, watched: false })), {}, { thinReserve: THIN_RESERVE, exploreReserve: EXPLORE_RESERVE_DEFAULT, now: snap.t * 1000, trackIndex: null });
    const thinIn = pool.survivors.filter(c => c.thin), top = new Set(thinIn.filter(c => c.via !== 'explore').map(c => c.id)), A = new Set(thinIn.map(c => c.id));
    const nExplore = A.size - top.size, rest = cands.filter(c => !top.has(c.id));
    const starved = rest.sort((x, y) => (lastB.get(x.id) ?? -Infinity) - (lastB.get(y.id) ?? -Infinity) || open.get(x.id).start - open.get(y.id).start || x.id - y.id).slice(0, nExplore);
    const B = new Set([...top, ...starved.map(c => c.id)]);
    for (const id of B) lastB.set(id, snap.t);
    for (const c of cands) {
      const ep = open.get(c.id);
      ep.end = snap.t;
      for (const [p, set] of [['A', A], ['B', B], ['C', ids]]) if (ep.first[p] == null && set.has(c.id)) { ep.first[p] = snap.t; ep.at[p] = c; }
    }
  }
  return [...done, ...open.values()].sort((a, b) => a.start - b.start || a.id - b.id);
}

export const delay = (ep, p) => (ep.first[p] == null ? null : (ep.first[p] - ep.start) / STEP);

/* Card rate for a buy at bid with { live, band }: { rate, cell } (cell = 'cls|zone', pooled flagged). */
export function cardRate(card, bid, lb) {
  if (!lb) return { rate: null, cell: null };
  const zone = zoneOf('buy', bid, lb.live, lb.band), cls = classOf(bid), c = card.cells.find(x => x.side === 'buy' && x.zone === zone && x.cls === cls);
  return { rate: c?.rate ?? null, cell: `${cls}|${zone}${c?.source === 'pooled' ? ' (pooled)' : ''}` };
}

/* gp per unit of entering at tf with bid, from m5 rows (timestamp field) and own fills. Pure in (rows, own, tf, bid, card). */
export function entryValue(m5, own, tf, bid, card) {
  const pre = o => o.at >= tf - 2 * H && o.at < tf, fwd = o => o.at >= tf + FWD_FROM && o.at < tf + FWD_TO;
  const before = subtractOwn(m5.filter(b => b.timestamp >= tf - 2 * H && b.timestamp < tf), { buy: own.buy.filter(pre), sell: own.sell.filter(pre) });
  const { rate, cell } = cardRate(card, bid, liveBand(before, 'buy', tf));
  const after = subtractOwn(m5.filter(b => b.timestamp >= tf + FWD_FROM && b.timestamp < tf + FWD_TO), { buy: own.buy.filter(fwd), sell: own.sell.filter(fwd) });
  const his = after.filter(b => b.avgHighPrice != null && (b.highPriceVolume || 0) > 0).map(b => b.avgHighPrice).sort((a, b) => a - b), m = his.length >> 1;
  const med = !his.length ? null : his.length % 2 ? his[m] : (his[m - 1] + his[m]) / 2;
  if (rate == null || med == null) return { value: null, cell };
  return { value: rate * netMargin(bid, med), cell };
}

/* Episodes → scored rows { id, era, mid, v: { A, B, C } } plus drops and the borrowed cells. readM5(id) → 5m rows. */
export function score(episodes, { readM5, events, card }) {
  const rows = [], cells = new Map(), byItem = new Map();
  let dropped = 0;
  for (const ep of episodes) (byItem.get(ep.id) ?? byItem.set(ep.id, []).get(ep.id)).push(ep);
  for (const [id, eps] of byItem) {
    const m5 = readM5(id), own = { buy: ownFillDeltas(id, events, 'buy'), sell: ownFillDeltas(id, events, 'sell') };
    for (const ep of eps) {
      const v = {};
      let ok = true;
      for (const p of POLICIES) {
        if (ep.first[p] == null) { v[p] = 0; continue; }
        const r = entryValue(m5, own, ep.first[p], ep.at[p].bid, card);
        if (r.cell?.includes('pooled')) cells.set(r.cell, (cells.get(r.cell) || 0) + 1);
        if (r.value == null) { ok = false; break; }
        v[p] = r.value;
      }
      if (ok) rows.push({ id, era: eraOf(ep.start), start: ep.start, mid: ep.mid, v, got: Object.fromEntries(POLICIES.map(p => [p, ep.first[p] != null])) }); else dropped++;
    }
  }
  return { rows, dropped, borrowed: [...cells] };
}

const T975 = [12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228, 2.201, 2.179, 2.160, 2.145, 2.131, 2.120, 2.110, 2.101, 2.093, 2.086, 2.080, 2.074, 2.069, 2.064, 2.060, 2.056, 2.052, 2.048, 2.045, 2.042];
export const tCrit = df => (df < 1 ? Infinity : df <= 30 ? T975[df - 1] : 1.96 + 2.4 / df);
/* Paired x − A over rows: { n, items, point, lo, hi, by }. */
export function contrast(rows, x, { iters = ITERS } = {}) {
  const n = rows.length, items = new Set(rows.map(r => r.id)).size, point = n ? rows.reduce((a, r) => a + r.v[x] - r.v.A, 0) / n : null;
  if (items >= MIN_ITEMS) {
    const ci = pairedClusterCI(rows.map(r => ({ rec: { itemId: r.id }, per: { X: { edgeFrac: r.v[x] }, A: { edgeFrac: r.v.A } } })), 'X', 'A', { iters, seed: SEED });
    return { n, items, point, lo: ci?.lo ?? null, hi: ci?.hi ?? null, by: 'item' };
  }
  const wk = new Map();
  for (const r of rows) { const k = Math.floor(r.start / (7 * DAY)); (wk.get(k) ?? wk.set(k, []).get(k)).push(r.v[x] - r.v.A); }
  const ms = [...wk.values()].map(xs => xs.reduce((a, b) => a + b, 0) / xs.length), G = ms.length;
  if (G < 2) return { n, items, point, lo: null, hi: null, by: 'week' };
  const m = ms.reduce((a, b) => a + b, 0) / G, sd = Math.sqrt(ms.reduce((a, b) => a + (b - m) ** 2, 0) / (G - 1)), w = tCrit(G - 1) * sd / Math.sqrt(G);
  return { n, items, point, lo: m - w, hi: m + w, by: 'week' };
}

export const timingRows = (rows, x) => rows.filter(r => r.got.A && r.got[x]);
export const coverageRows = (rows, x) => rows.filter(r => r.got.A !== r.got[x]);
/* The pre-registered statistics: name → rows → [the rows it averages, the policy compared with A]. */
export const STATS = {
  FULL: rows => [rows, 'B'],
  TIMING: rows => [timingRows(rows, 'B'), 'B'],
  COVERAGE: rows => [coverageRows(rows, 'B'), 'B'],
  'C-TIMING': rows => [timingRows(rows, 'C'), 'C'],
};
export const B_STATS = ['FULL', 'TIMING', 'COVERAGE'];
export const stat = (name, rows, opts = {}) => { const [rs, x] = STATS[name](rows); return contrast(rs, x, opts); };
export const passes = ([e1, e2]) => e2.lo != null && e2.lo > 0 && e1.point != null && e1.point > 0;
export function verdict(rows, opts = {}) {
  const by = e => rows.filter(r => r.era === e), stats = {};
  for (const name of Object.keys(STATS)) { const eras = [1, 2].map(e => stat(name, by(e), opts)); stats[name] = { eras, pass: passes(eras) }; }
  const mark = name => `${name} ${stats[name].pass ? '✓' : '✗'}`;
  return { verdict: `B: ${B_STATS.map(mark).join(' · ')} · ${mark('C-TIMING')}`, stats };
}

const strata = [['all', () => true], ['≥10m', ep => ep.mid >= BIG], ['≥20m', ep => ep.mid >= HUGE]];
const pctl = (xs, q) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(q * (s.length - 1))] : null; };
export function countLines(episodes, holes, snapshots = []) {
  const sizes = snapshots.filter(x => !x.hole).map(x => x.cands.length), lens = episodes.map(ep => (ep.end - ep.start) / STEP + 1);
  const L = [`holes ${holes}; episodes ${episodes.length}; pool size median ${pctl(sizes, 0.5) ?? '—'} p90 ${pctl(sizes, 0.9) ?? '—'}; episode length (snapshots) median ${pctl(lens, 0.5) ?? '—'} p90 ${pctl(lens, 0.9) ?? '—'}`];
  for (const e of [1, 2]) for (const [k, f] of strata) {
    const es = episodes.filter(ep => eraOf(ep.start) === e && f(ep));
    L.push(`  era ${e} ${k}: episodes ${es.length}, items ${new Set(es.map(ep => ep.id)).size}`);
  }
  return L;
}
export function delayLines(episodes) {
  const L = [];
  for (const e of [1, 2]) for (const [k, f] of strata) {
    const es = episodes.filter(ep => eraOf(ep.start) === e && f(ep));
    L.push(`  era ${e} ${k}: ` + POLICIES.map(p => { const ds = es.map(ep => delay(ep, p)).filter(x => x != null); return `${p} median ${pctl(ds, 0.5) ?? '—'} mean ${ds.length ? (ds.reduce((a, b) => a + b, 0) / ds.length).toFixed(1) : '—'} never ${es.length ? (100 * (es.length - ds.length) / es.length).toFixed(0) : '—'}%`; }).join(' | '));
  }
  return L;
}

const gp = x => (x == null || !Number.isFinite(x) ? '—' : Math.abs(x) >= 1e6 ? `${(x / 1e6).toFixed(2)}m` : `${(x / 1e3).toFixed(1)}k`);
const ci = c => `${gp(c.point)} ${c.lo != null ? `[${gp(c.lo)}, ${gp(c.hi)}] by ${c.by}` : '(no interval)'} n ${c.n} items ${c.items}`;
export function render(episodes, s, meta) {
  const v = verdict(s.rows, meta), L = [];
  L.push(`join-reserve-policy (BT19-R) — snapshots to ${new Date(ARCHIVE_END * 1000).toISOString()}; FROZEN-AT ${meta.frozen.sha ?? '(placeholder)'} ${meta.frozen.state}${meta.postHoc ? ' — POST-HOC RUN, decides nothing' : ''}${meta.synthetic ? ' — SYNTHETIC RUN, decides nothing' : ''}`);
  L.push(...countLines(episodes, meta.holes, meta.snapshots), `scored ${s.rows.length}, dropped (no rate) ${s.dropped}; borrowed pooled cells: ${s.borrowed.map(([k, n]) => `${k} ×${n}`).join(', ') || 'none'}`);
  L.push(`VERDICT: ${v.verdict} — ${MEANING}`, '  per-episode gp/unit, all items; PASS = era-2 lower bound > 0 and era-1 point > 0');
  for (const name of Object.keys(STATS)) L.push(`  ${name} ${v.stats[name].pass ? 'PASS' : 'FAIL'}: era 1 ${ci(v.stats[name].eras[0])}; era 2 ${ci(v.stats[name].eras[1])}`);
  L.push('', 'Descriptive (decides nothing): fetch delay in snapshots and share never fetched', ...delayLines(episodes));
  for (const e of [1, 2]) {
    const unseen = s.rows.filter(r => r.era === e && !r.got.A);
    L.push(`  era ${e} episodes A never fetches: ${unseen.length}, mean value at C's entry ${gp(unseen.length ? unseen.reduce((a, r) => a + r.v.C, 0) / unseen.length : null)}`);
  }
  for (const e of [1, 2]) for (const [k, f] of strata.slice(1)) {
    const rs = s.rows.filter(r => r.era === e && f(r));
    L.push(`  era ${e} ${k}: ` + B_STATS.map(name => `${name} ${ci(stat(name, rs, meta))}`).join('; '));
  }
  return { text: L.join('\n'), verdict: v };
}

const SELF = fileURLToPath(import.meta.url), ROOT = fileURLToPath(new URL('../../', import.meta.url));
export const DEPS = [
  'js/desk-cadence.mjs',
  'js/flip-niches.mjs',
  'js/held-item-strategy.mjs',
  'js/money-format.js',
  'js/money-math.js',
  'js/quotecore.js',
  'js/reverseflip.mjs',
  'js/termstructure.mjs',
  'js/valuescreen.mjs',
  'js/windowread.mjs',
  'pipeline/commands/join-zone-fills.mjs',
  'pipeline/lib/market/archive-series.mjs',
  'pipeline/lib/market/archive.mjs',
  'pipeline/lib/market/levelvol.mjs',
  'pipeline/lib/reconstruct/campaigns.mjs',
  'pipeline/lib/reconstruct/reconstruct.mjs',
  'pipeline/lib/render/cli.mjs',
  'pipeline/lib/signal/admission.mjs',
  'pipeline/lib/signal/cluster-ci.mjs',
  'pipeline/lib/signal/frozen.mjs',
  'pipeline/lib/signal/gatecandidates.mjs',
  'pipeline/lib/signal/structural-admission.mjs',
];
export const MAPPING_PATH = path.join(ROOT, 'pipeline/.cache/mapping.cache.json');

export function loadMap(file = MAPPING_PATH) {
  const raw = JSON.parse(fs.readFileSync(file, 'utf8')), byId = {};
  for (const [id, v] of Object.entries(raw)) byId[id] = v && typeof v === 'object' ? { name: v.name, limit: v.limit ?? null } : { name: v, limit: null };
  return { byId };
}

/* The snapshot series over the archive. → { snapshots, holes }. */
export function buildSnapshots(h, map, { from = FIRST_TS, to = ARCHIVE_END, ids = null } = {}) {
  const ts = g => new Set(h.db.prepare('SELECT ts FROM buckets WHERE grain = ?').all(g).map(r => r.ts));
  const has1h = ts('1h'), has5m = ts('5m'), times = grid(from, to), byT = new Map(times.map(t => [t, []]));
  const universe = ids ?? h.db.prepare("SELECT itemId FROM observations WHERE grain = '1h' AND ts < ? GROUP BY itemId HAVING MAX(avgHighPrice) >= ?").all(to, MIN_MID).map(r => r.itemId);
  for (const id of universe) {
    const s1 = h.seriesFor(id, '1h', { from: from - 2 * DAY, to }), s5 = h.seriesFor(id, '5m', { from: from - 2 * DAY, to });
    if (!s1.length || !s5.length) continue;
    for (const t of times) { const c = thinCandidate(id, s1, s5, t, map); if (c) byT.get(t).push(c); }
  }
  let holes = 0;
  const snapshots = times.map(t => { const hole = holeAt(t, has1h, has5m); if (hole) holes++; return { t, hole, cands: byT.get(t).sort((a, b) => a.id - b.id) }; });
  return { snapshots, holes };
}

async function main() {
  process.env.TZ = 'America/Los_Angeles';
  const args = parseArgs(process.argv.slice(2));
  const refuse = why => { console.error(`join-reserve-policy: refused — ${why}`); process.exitCode = 2; };
  if (args.db && !fs.existsSync(String(args.db))) return refuse(`--db ${args.db} is not a file.`);
  const frozen = frozenCheck({ text: fs.readFileSync(SELF, 'utf8'), rel: 'pipeline/commands/join-reserve-policy.mjs', deps: DEPS, root: ROOT });
  if (!args.count) {
    if (frozen.state === 'placeholder' && !args.synthetic) return refuse('FROZEN-AT is the placeholder (only --synthetic and --count run before the freeze).');
    if (args.synthetic && (!args.db || path.resolve(String(args.db)) === path.resolve(archive.DEFAULT_DB))) return refuse('--synthetic needs --db on a synthetic archive, never the real one.');
    if (refuseRun(args, frozen, archive.DEFAULT_DB)) return refuse(`FROZEN-AT is ${frozen.state}${frozen.deps?.length ? `, dependencies differ (${frozen.deps.join(', ')})` : ''}. --post-hoc runs anyway and labels the output.`);
  }
  const map = loadMap(args.mapping || MAPPING_PATH), h = archive.open(args.db || archive.DEFAULT_DB, { readonly: true });
  try {
    const newest = h.newestBucket('5m');
    if (!args.count && !args.synthetic && !(newest >= ARCHIVE_END + FWD_TO)) return refuse(`the archive ends ${new Date(newest * 1000).toISOString()}, before ARCHIVE_END + 72h.`);
    const { snapshots, holes } = buildSnapshots(h, map), episodes = replay(snapshots);
    if (args.count) { console.log(['join-reserve-policy --count (no outcome read)', ...countLines(episodes, holes, snapshots)].join('\n')); return; }
    const events = JSON.parse(fs.readFileSync(args.fills || path.join(ROOT, 'fills.json'), 'utf8')).events || [];
    const readSeries = (id, f, t) => archiveSeries(h, id, '5m', { from: f, to: t });
    const card = priceCard(assignZones(buildUnits(events, newest).units, events, readSeries).units, { ci: false });
    const s = score(episodes, { events, card, readM5: id => archiveSeries(h, id, '5m', { from: FIRST_TS - 3 * H, to: ARCHIVE_END + FWD_TO }) });
    const { text, verdict: v } = render(episodes, s, { frozen, holes, snapshots, postHoc: !!args['post-hoc'], synthetic: !!args.synthetic });
    console.log(text);
    if (typeof args.json === 'string') fs.writeFileSync(args.json, JSON.stringify({ verdict: v.verdict, stats: v.stats, scored: s.rows.length, dropped: s.dropped }, null, 1));
  } finally { h.close(); }
}

if (process.argv[1] && path.resolve(process.argv[1]) === SELF) main().catch(e => { console.error(e); process.exitCode = 1; });
