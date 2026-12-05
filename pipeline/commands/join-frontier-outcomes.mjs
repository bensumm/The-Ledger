#!/usr/bin/env node
// @does Registered SZF5 test: does the size frontier's time to fill match Ben's real offers?
// @ask "run the SZF5 test", "does the size frontier predict fill time?" => [--json path]
// @read read the verdict lines
/* join-frontier-outcomes.mjs — SZF5 (plans/PLAN-SIZE-FRONTIER.md), read-only over fills.json and the 5m archive.
 * FROZEN-AT: <to be filled>
 * PRE-REGISTERED RULE (frozen blind: no prediction was compared with an outcome before the freeze):
 *   Offers: every logged GE episode (slot < 8: a `placed` line, then the same slot, item, side and price until
 *     `complete` or `cancelled`), placed from FIRST_TS, both sides. A `placed` line repeating the open episode's item,
 *     side, price and qty with no fewer filled is a login re-emit: the episode keeps its first placement. Excluded and
 *     counted: manual lines, terminals with no open placement (orphan), episodes never closed, items with fewer than
 *     BLOCKS rolling days of 5m before placement, and the ANCHOR set (Vial of blood placed 2026-11-30..12-04 local: it
 *     chose the same-time replay).
 *   Prediction, as of placement (endSec = placement floored to 5m): levelvol on [endSec − 9d, endSec) of archive 5m,
 *     own fills logged before endSec subtracted. p = timeToFill(side, level = price, size = qty).median (Infinity = not
 *     within TTF_CAP_H). Covered = frontier(size = qty) bid ≤ price (buy) / ask ≥ price (sell). Predicted instant =
 *     price at or through the newest opposite-side 5m print in the LIVE_S before placement.
 *   Realised: complete → hours from placement to the complete line. A terminal line within LOGIN_S of a login marker (a
 *     re-emit, or lines on ≥ 2 other slots) is login-stamped: realised is the interval (the slot's last line before
 *     end − LOGIN_S, else the placement; end]. A single-slot login is invisible (its exposure is printed: completes whose
 *     slot was silent over SILENT_S before them). cancelled → censored at the cancel line.
 *   CALIB, over offers neither predicted instant nor login-stamped: Kaplan–Meier on u = realised / q (q = p, TTF_CAP_H
 *     when p is Infinity), completes as events, cancels censored at their cancel time (independent censoring assumed:
 *     Ben cancels slow offers, so the true share is likely lower), each offer weighted 1 / its item's offer count. PASS
 *     iff ≥ MIN_N offers on ≥ MIN_ITEMS items and F(1), the share filled by the predicted median, is in [CAL_LO, CAL_HI].
 *   RANK: Harrell's C over offers not predicted instant, not login-stamped and with 24h volume, completes and cancels, longer p
 *     = slower: a pair is comparable when the shorter observed time is a completion (strictly shorter); concordant when
 *     that offer has the smaller p, ties in p count half. PASS iff C ≥ 0.5 + C_MARGIN (any constant guess scores 0.5) and
 *     C beats the same C with qty / 24h volume as the score, the retired `~N clear` knee's ordering (24h volume = both
 *     sides' 5m units before endSec).
 *   SHARE: over offers not predicted instant that completed (end ≤ SHARE_H for a login-stamped one) or were cancelled
 *     after SHARE_H, the within-SHARE_H completion rate of covered offers beats uncovered by ≥ SHARE_GAP, with ≥ MIN_GROUP
 *     in each group.
 *   Verdict: under MIN_N or MIN_ITEMS → INSUFFICIENT (wait to the size-frontier decide-by). CALIB and RANK pass → PASS:
 *     the scan's `fills` cell stays; SHARE decides its share word (FAIL or INSUFFICIENT deletes the word, hours stay).
 *     Else FAIL: the `fills` cell is deleted and the no-cushion default reopens.
 *   Descriptive, deciding nothing: CALIB unweighted, buys and sells apart, the time halves, instant agreement, the median
 *     realised / predicted ratio, login-stamped and silent-slot counts.
 * PRIOR LOOKS: the replay start mode was chosen on the ANCHOR set (excluded). Episode counts and shapes were read before
 *   the freeze (power, the login re-emit and burst counts, cancel timing). A pre-freeze review scored constant-p guesses
 *   (no market data) against these outcomes under the old band (about 0.6, then 0.32 with instants apart), and replayed a
 *   leave-one-out ceiling on random archive queries (0.26): why the band went. Under this CALIB constant p passes at about
 *   0.47–11h (weighted KM median about 2.5h): CALIB checks centring, RANK skill. No frontier prediction met an outcome.
 * POST-HOC rule: anything added after FROZEN-AT is labelled POST-HOC in its output line and decides nothing. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as archive from '../lib/market/archive.mjs';
import { archiveSeries } from '../lib/market/archive-series.mjs';
import { rollingBlocks, frontier, timeToFill, ownFillDeltas, subtractOwn, BLOCKS, TTF_CAP_H } from '../lib/market/levelvol.mjs';
import { frozenCheck, refuseRun } from '../lib/signal/frozen.mjs';
import { parseArgs } from '../lib/render/cli.mjs';

export const FIRST_TS = Date.UTC(2026, 6, 6, 8) / 1000;
export const ANCHOR = { itemId: 22446, from: Date.UTC(2026, 10, 30, 8) / 1000, to: Date.UTC(2026, 11, 5, 8) / 1000 };
export const CAL_LO = 0.35, CAL_HI = 0.65, C_MARGIN = 0.05, MIN_N = 30, MIN_ITEMS = 15, SHARE_GAP = 0.15, MIN_GROUP = 10, SHARE_H = 2;
export const LIVE_S = 900, LOGIN_S = 2, SILENT_S = 3600;
export const DEPS = [
  'js/money-format.js',
  'js/money-math.js',
  'js/quotecore.js',
  'js/windowread.mjs',
  'pipeline/lib/market/archive-series.mjs',
  'pipeline/lib/market/archive.mjs',
  'pipeline/lib/market/levelvol.mjs',
  'pipeline/lib/render/cli.mjs',
  'pipeline/lib/signal/frozen.mjs',
];
const DAY = 86400, H = 3600, fin = Number.isFinite;

export function offerEpisodes(events) {
  const ev = [...(events || [])].filter(x => x && (x.type === 'buy' || x.type === 'sell')).sort((a, b) => a.ts - b.ts);
  const open = new Map(), lines = new Map(), markers = [], out = [], drop = { manual: 0, orphan: 0, unclosed: 0 };
  const slotsAt = new Map();
  for (const e of ev) if (e.slot < 8) { if (!slotsAt.has(e.ts)) slotsAt.set(e.ts, new Set()); slotsAt.get(e.ts).add(e.slot); }
  for (const e of ev) {
    if (e.slot >= 8) { drop.manual++; continue; }
    const o = open.get(e.slot), seen = lines.get(e.slot) ?? [];
    lines.set(e.slot, seen); seen.push(e.ts);
    if (e.state === 'placed') {
      if (o && o.itemId === e.itemId && o.side === e.type && o.price === e.price && o.qty === e.qty && (e.filled ?? 0) >= o.filled) { markers.push(e.ts); continue; }
      if (o) drop.unclosed++;
      open.set(e.slot, { slot: e.slot, itemId: e.itemId, side: e.type, price: e.price, qty: e.qty, placed: e.ts, filled: 0 });
      continue;
    }
    if (!o || o.itemId !== e.itemId || o.side !== e.type || o.price !== e.price) {
      if (o) { drop.unclosed++; open.delete(e.slot); } else if (e.state === 'complete' || e.state === 'cancelled') drop.orphan++;
      continue;
    }
    if (e.state === 'complete' || e.state === 'cancelled') { out.push({ ...o, end: e.ts, prev: Math.max(o.placed, ...seen.filter(t => t >= o.placed && t < e.ts - LOGIN_S)), done: e.state === 'complete', filled: e.filled ?? 0 }); open.delete(e.slot); }
    else o.filled = Math.max(o.filled, e.filled ?? 0);
  }
  const others = (ts, slot) => { const s = new Set(); for (let t = ts - LOGIN_S; t <= ts + LOGIN_S; t++) for (const x of slotsAt.get(t) || []) if (x !== slot) s.add(x); return s.size; };
  for (const x of out) x.login = markers.some(m => Math.abs(m - x.end) <= LOGIN_S) || others(x.end, x.slot) >= 2;
  return { episodes: out, drop: { ...drop, unclosed: drop.unclosed + open.size } };
}

// Weighted Kaplan–Meier: rows { u, done, w } → F(x) = 1 − S(x), the weighted share with an event by x.
export function kmF(rows, x) {
  const ev = [...new Set(rows.filter(r => r.done && r.u <= x).map(r => r.u))].sort((a, b) => a - b);
  let S = 1;
  for (const t of ev) {
    const atRisk = rows.reduce((a, r) => a + (r.u >= t ? r.w : 0), 0), d = rows.reduce((a, r) => a + (r.done && r.u === t ? r.w : 0), 0);
    if (atRisk > 0) S *= 1 - d / atRisk;
  }
  return 1 - S;
}

// Harrell's C: rows { score, t, done }; higher score = expected slower.
export function harrellC(rows) {
  let conc = 0, n = 0;
  for (const a of rows) {
    if (!a.done) continue;
    for (const b of rows) {
      if (!(a.t < b.t)) continue;
      n++;
      conc += a.score < b.score ? 1 : a.score === b.score ? 0.5 : 0;
    }
  }
  return n ? conc / n : null;
}

// Rows carry { itemId, side, placed, p, predInstant, covered, knee, lo, hi (hours), done, login }.
export function score(rows) {
  const timed = rows.filter(r => !r.predInstant);
  const cal = timed.filter(r => !r.login), per = new Map();
  for (const r of cal) per.set(r.itemId, (per.get(r.itemId) ?? 0) + 1);
  const km = cal.map(r => ({ u: r.hi / (fin(r.p) ? r.p : TTF_CAP_H), done: r.done, w: 1 / per.get(r.itemId) }));
  const n = cal.length, items = per.size, f1 = n ? kmF(km, 1) : null, pooledF1 = n ? kmF(km.map(r => ({ ...r, w: 1 })), 1) : null;
  const rk = timed.filter(r => !r.login && fin(r.knee)), big = Number.MAX_VALUE;
  const cPred = harrellC(rk.map(r => ({ score: fin(r.p) ? r.p : big, t: r.hi, done: r.done }))), cKnee = harrellC(rk.map(r => ({ score: r.knee, t: r.hi, done: r.done })));
  const known = timed.filter(r => (r.done && (!r.login || r.hi <= SHARE_H)) || (!r.done && r.hi >= SHARE_H));
  const rate = g => g.filter(r => r.done && r.hi <= SHARE_H).length / g.length, cov = known.filter(r => r.covered), unc = known.filter(r => !r.covered);
  const enough = n >= MIN_N && items >= MIN_ITEMS;
  const calibPass = enough && f1 >= CAL_LO && f1 <= CAL_HI, rankPass = cPred != null && cKnee != null && cPred >= 0.5 + C_MARGIN && cPred > cKnee;
  const shareOk = cov.length >= MIN_GROUP && unc.length >= MIN_GROUP, sharePass = shareOk && rate(cov) - rate(unc) >= SHARE_GAP;
  const realInstant = r => r.done && !r.login && r.hi * H <= 300;
  const agree = (p, q) => rows.filter(x => !!x.predInstant === p && realInstant(x) === q).length;
  return { n, items, f1, pooledF1,
    login: rows.filter(r => r.login).length, cPred, cKnee, rankN: rk.length,
    share: { covered: cov.length, uncovered: unc.length, rateCov: cov.length ? rate(cov) : null, rateUnc: unc.length ? rate(unc) : null, ok: shareOk, pass: sharePass },
    instants: { both: agree(true, true), predOnly: agree(true, false), realOnly: agree(false, true) },
    calibPass, rankPass, verdict: !enough ? 'INSUFFICIENT' : calibPass && rankPass ? 'PASS' : 'FAIL' };
}

export function buildRows(episodes, events, readSeries) {
  const byItem = new Map(), rows = [], drop = { anchor: 0, early: 0, history: 0 };
  for (const e of episodes) {
    if (e.placed < FIRST_TS) { drop.early++; continue; }
    if (e.itemId === ANCHOR.itemId && e.placed >= ANCHOR.from && e.placed < ANCHOR.to) { drop.anchor++; continue; }
    if (!byItem.has(e.itemId)) byItem.set(e.itemId, []);
    byItem.get(e.itemId).push(e);
  }
  for (const [id, eps] of byItem) {
    const lo = Math.min(...eps.map(e => e.placed)) - 9 * DAY, hi = Math.max(...eps.map(e => e.placed));
    const all = readSeries(id, lo, hi), own = { buy: ownFillDeltas(id, events, 'buy'), sell: ownFillDeltas(id, events, 'sell') };
    for (const e of eps) {
      const end = Math.floor(e.placed / 300) * 300, raw = all.filter(b => b.timestamp >= end - 9 * DAY && b.timestamp < end);
      const m5 = subtractOwn(raw, { buy: own.buy.filter(o => o.at < end), sell: own.sell.filter(o => o.at < end) }), blocks = rollingBlocks(m5, end);
      if (blocks.filter(b => b.rows.length).length < BLOCKS) { drop.history++; continue; }
      const side = e.side === 'buy' ? 'bid' : 'ask', fr = frontier(blocks, e.qty);
      const live = [...raw].reverse().find(b => b.timestamp >= end - LIVE_S && fin(side === 'bid' ? b.avgHighPrice : b.avgLowPrice));
      const vol24 = raw.filter(b => b.timestamp >= end - DAY).reduce((s, b) => s + (b.lowPriceVolume || 0) + (b.highPriceVolume || 0), 0);
      const hiH = (e.end - e.placed) / H, loH = e.login && e.done ? Math.max(0, (e.prev - e.placed) / H) : hiH;
      rows.push({ itemId: id, side: e.side, placed: e.placed, done: e.done, login: !!e.login && e.done, lo: loH, hi: hiH, silent: e.done && !e.login && e.end - e.prev > SILENT_S,
        p: timeToFill(m5, { side, level: e.price, size: e.qty, endSec: end })?.median ?? Infinity,
        predInstant: !!live && (side === 'bid' ? e.price >= live.avgHighPrice : e.price <= live.avgLowPrice),
        covered: side === 'bid' ? fin(fr.bid) && fr.bid <= e.price : fin(fr.ask) && fr.ask >= e.price,
        knee: vol24 > 0 ? e.qty / vol24 : null });
    }
  }
  return { rows, drop };
}

const pct = x => (x == null ? '—' : `${Math.round(x * 100)}%`), r2 = x => (x == null ? '—' : x.toFixed(2));
export function report(s, label = '') {
  return [`${label}CALIB: ${s.n} offers on ${s.items} items (login-stamped ${s.login} apart); filled by the predicted median, Kaplan–Meier item-weighted ${pct(s.f1)} (pass ${pct(CAL_LO)}–${pct(CAL_HI)}), unweighted ${pct(s.pooledF1)} → ${s.calibPass ? 'PASS' : 'FAIL'}`,
    `${label}RANK over ${s.rankN}: Harrell's C frontier ${r2(s.cPred)} (need ≥ ${r2(0.5 + C_MARGIN)}) vs ~N clear knee ${r2(s.cKnee)} → ${s.rankPass ? 'PASS' : 'FAIL'}`,
    `${label}SHARE: covered ${pct(s.share.rateCov)} of ${s.share.covered} vs uncovered ${pct(s.share.rateUnc)} of ${s.share.uncovered} complete within ${SHARE_H}h (gap ≥ ${pct(SHARE_GAP)}) → ${!s.share.ok ? 'INSUFFICIENT' : s.share.pass ? 'PASS' : 'FAIL'}`];
}
const median = xs => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : null; };

async function main() {
  const args = parseArgs(process.argv.slice(2)), SELF = fileURLToPath(import.meta.url), ROOT = path.resolve(path.dirname(SELF), '../..');
  const frozen = frozenCheck({ text: fs.readFileSync(SELF, 'utf8'), rel: 'pipeline/commands/join-frontier-outcomes.mjs', deps: DEPS, root: ROOT });
  if (refuseRun(args, frozen, archive.DEFAULT_DB)) { console.error(`SZF5 refuses: FROZEN-AT is ${frozen.state}${frozen.deps?.length ? `, dependencies differ (${frozen.deps.join(', ')})` : ''}; run from a worktree at the frozen commit with --fills pointing at the main checkout.`); process.exit(2); }
  const ar = archive.open(args.db, { readonly: true });
  const events = JSON.parse(fs.readFileSync(args.fills ?? path.join(ROOT, 'fills.json'), 'utf8')).events || [];
  const { episodes, drop } = offerEpisodes(events);
  const { rows, drop: d2 } = buildRows(episodes, events, (id, from, to) => archiveSeries(ar, id, '5m', { from, to }));
  const s = score(rows), half = rows.map(r => r.placed).sort((a, b) => a - b)[rows.length >> 1];
  const out = [`SZF5 — size frontier vs real offers (FROZEN-AT ${frozen.sha ?? 'placeholder'}: ${frozen.state}${args['post-hoc'] ? ', POST-HOC override' : ''})`,
    `episodes ${episodes.length} · dropped: manual ${drop.manual}, orphan ${drop.orphan}, unclosed ${drop.unclosed}, early ${d2.early}, anchor ${d2.anchor}, under ${BLOCKS} days of 5m ${d2.history} · rows ${rows.length}`,
    ...report(s), `VERDICT: ${s.verdict}${s.verdict === 'PASS' ? ` (share word: ${s.share.pass ? 'stays' : 'deleted'})` : ''}`,
    `descriptive: instants predicted+realised ${s.instants.both}, predicted only ${s.instants.predOnly}, realised only ${s.instants.realOnly}`,
    `descriptive: completes whose slot was silent over ${SILENT_S / 3600}h before them (a one-slot login is invisible) ${rows.filter(r => r.silent).length} of ${rows.filter(r => r.done).length}`,
    `descriptive: median realised/predicted over completed finite, not login-stamped ${r2(median(rows.filter(r => r.done && !r.login && fin(r.p) && r.p > 0).map(r => r.hi / r.p)))}`,
    ...['buy', 'sell'].flatMap(k => report(score(rows.filter(r => r.side === k)), `descriptive ${k}s: `)),
    ...report(score(rows.filter(r => r.placed < half)), 'descriptive first half: '), ...report(score(rows.filter(r => r.placed >= half)), 'descriptive second half: ')];
  console.log(out.join('\n'));
  if (args.json) fs.writeFileSync(args.json, JSON.stringify({ frozen, drop: { ...drop, ...d2 }, score: s }, null, 2));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
