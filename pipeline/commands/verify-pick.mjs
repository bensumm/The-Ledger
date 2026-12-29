#!/usr/bin/env node
// @does One verdict line per pick: fresh trio at your bid and ask, print age, break-even, buy limit
// @ask "verify X at bid/ask", "is this pick still good?", "re-check my picks" => "<item>@<bid>:<ask>[@<flip-niche>]" [...] [--why]
// @ask "verify the whole scan", "does anything clear?" => --scan [N] [--all]
// @read run in the same turn as the rec; pitch only a PASS (no fill guarantee)
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { API, jget, loadMapping, fetchLatest, fetchTs, fetchTsCached, cachedAgeToken } from '../lib/market/marketfetch.mjs';
import { parseGp } from '../lib/render/cli.mjs';
import { ageMin, STALE_MIN } from '../lib/render/last-report-rows.mjs';
import { limitWindow, buysByItem } from '../lib/capital/limits.mjs';
import { LOG_DIR, readOfferRows, offersSnapshot, readOwnBook } from '../lib/reconstruct/offers.mjs';
import { readLiveState } from '../lib/live/runelite-state.mjs';
import { ownOfferPrint } from '../lib/thesis/ownfill.mjs';
import { REPO_DIR } from '../lib/paths.mjs';
import { logSuggestions, ownSides } from '../lib/render/suggestlog.mjs';
import { askReachDecay, fadeEntryRead } from '../lib/market/hourly-lmh.mjs';
import { regenerate } from './sync-fills.mjs';
import { windowStats, hourProfile, reachMargin, recencySplit, floorCeilingTrack, formatFloorCeiling } from '../../js/windowread.mjs';
import { breakEven, QUICK_FRESH_MIN, isBigTicketUnit } from '../../js/quotecore.js';
import { netMargin, isBond } from '../../js/money-math.js';
import { MODE_KEYS } from '../../js/flip-niches.mjs';
import { open as openArchive } from '../lib/market/archive.mjs';
import { history1h, deepRange, archiveSeries } from '../lib/market/archive-series.mjs';
import { ownFillDeltas, subtractOwn, rollingBlocks, sizeLevel, frontier, mergeM5, liveRead, lastHours, levelDepth, spikeGiveback, recent5m, buyerPrice, expectedNet, expectBand, BLOCKS, FILL_K } from '../lib/market/levelvol.mjs';
import { contextBlock, formatContextBlock } from '../lib/signal/context-block.mjs';
import { readCard } from '../lib/market/pricecard-cache.mjs';
import { readIndex } from '../lib/market/classindex.mjs';
import { zoneAt } from './build-price-card.mjs';
import { laneCalendar, loadLaneConfig } from '../lib/market/strategy-lane.mjs';

const TRIO = path.join(path.dirname(fileURLToPath(import.meta.url)), 'read-window-range.mjs');
const USAGE = `usage: node pipeline/commands/verify-pick.mjs "<item>@<bid>:<ask>[@<flip-niche>]" [...more] [--why]   niche: ${MODE_KEYS.join('|')} (default band)
       node pipeline/commands/verify-pick.mjs --scan [N] [--all] [--why]   the last scan's digest, churn and band rows (default all; N = top N)`;
const TRIO_NICHES = ['band', 'churn'];
const fin = Number.isFinite;
const fmt = n => fin(n) ? n.toLocaleString('en-US') : '—';
const signed = n => fin(n) ? (n < 0 ? '−' : '+') + fmt(Math.abs(n)) : '—';

export function parsePick(text) {
  const m = /^([^@]+)@([^:@]+):([^:@]+)(?:@([^:@]+))?$/.exec(text);
  if (!m || !m[1].trim()) return null;
  const bid = parseGp(m[2]), ask = parseGp(m[3]), niche = m[4] ? m[4].trim().toLowerCase() : 'band';
  return bid > 0 && ask > 0 && MODE_KEYS.includes(niche) ? { item: m[1].trim(), bid, ask, niche } : null;
}

// A rule returns {} (clean), { fail } or { unknown }.
const worst = parts => ['fail', 'unknown'].map(k => ({ [k]: parts.map(p => p[k]).filter(Boolean).join(', ') })).find(r => r.fail || r.unknown) || {};

// A missing instasell is unpriceable (gate); a missing or old instabuy, or an old instasell, is a note.
export function noLivePrint(f) { return !fin(f.live?.low) || !fin(f.live?.lowAgeMin) ? { unknown: 'no live instasell print' } : {}; }
export function staleLivePrint(f) {
  return worst([['instasell', 'low', 'lowAgeMin'], ['instabuy', 'high', 'highAgeMin']].map(([name, px, age]) =>
    !fin(f.live?.[px]) || !fin(f.live[age]) ? (px === 'high' ? { fail: `no live ${name} print` } : {})
      : f.live[age] > QUICK_FRESH_MIN ? { fail: `stale live print: ${name} ${Math.ceil(f.live[age])}m old` } : {}));
}

const ownSkip = (f, side, x) => x.fail && f.own && f.own[side] ? { unknown: `${side}: ${f.own[side].text}` } : x;

const FOLD_HINT = ' (name an ask recent days reach that clears BE)';
export function foldUnderBreakEven(f) {
  const fold = f.fold;
  if (!fin(f.be)) return { unknown: 'no break-even' };
  if (fold && fin(fold.estSellForward) && Math.round(fold.estSellForward) < f.be) return { fail: `fold list at ${fmt(Math.round(fold.estSellForward))} under BE ${fmt(f.be)}${FOLD_HINT}` };
  if (fold && fin(fold.estSell) && fold.estSell < f.be) return { fail: `reach-fold ${fmt(fold.estSell)} under BE ${fmt(f.be)}${FOLD_HINT}` };
  if (fold?.confidence?.beFloored) return { fail: `reach-fold floored at BE ${fmt(f.be)}${FOLD_HINT}` };
  return fold && fin(fold.estSell) ? {} : { unknown: 'no fold read' };
}

export const BULK_MIN_LIMIT = 1000;
export function hourInstabuy(m5, nowSec) {
  const px = (m5 || []).filter(b => b.timestamp >= nowSec - 3600 && b.timestamp <= nowSec && b.avgHighPrice > 0 && b.highPriceVolume > 0).map(b => b.avgHighPrice).sort((a, b) => a - b);
  return px.length ? px[px.length >> 1] : null;
}
export function buyersUnderBreakEven(f) {
  if (f.limit?.limit != null && f.limit.limit < BULK_MIN_LIMIT) return {};
  if (!f.limit || f.limit.limit == null) return { unknown: 'buy limit unknown: bulk or not' };
  if (!fin(f.be) || !fin(f.hourBuy)) return { unknown: 'no instabuy in the last hour' };
  return f.hourBuy < f.be ? { fail: `buyers under BE: the last hour's median instabuy ${fmt(Math.round(f.hourBuy))} is under BE ${fmt(f.be)} (in a replay, bulk entries like this did about 1% worse)` } : {};
}

export function expectedUnderMinimum(f) {
  if (!f.expect) return { unknown: 'no buyer price' };
  return f.expect.ok ? {} : { fail: `expected ${signed(f.expect.net)} at the price buyers usually pay, ${fmt(f.expect.buyer)}, is under the scan's minimum (${expectBand(f.bid).label})` };
}

export const UPDATE_MIN_GP = 5_000_000;
export function updateNear(now = new Date(), load = loadLaneConfig) {
  try {
    const cfg = load(), ts = +now / 1000, near = cfg.updates.map(u => laneCalendar({ ...cfg, updates: [u] }, ts).event).filter(Boolean);
    const event = near.find(e => ts < e.t) ?? near.at(-1);
    return event ? { name: event.name, date: event.date, ahead: ts < event.t, before: cfg.rule.standAsideBeforeDays, after: cfg.rule.standAsideAfterDays } : null;
  } catch { return undefined; }
}
export function nearGameUpdate(f) {
  if (!(f.bid >= UPDATE_MIN_GP) || f.bond) return {};
  if (f.update === undefined) return { unknown: 'game update calendar unreadable' };
  const u = f.update;
  return u ? { fail: `${u.ahead ? 'before' : 'just after'} the ${u.name} update (${u.date}): ${u.ahead ? `5m+ buys in the ${u.before} days before an update did worse than in quiet weeks` : `5m+ buys in the ${u.after} days after did worse for some updates, not all`}` } : {};
}

export function bidAboveFrontier(f) {
  const s = f.trailSized;
  if (!s || !fin(s.bid)) return { unknown: 'no size frontier read' };
  const what = s.live?.state === 'through' ? `confident bid ${fmt(s.bid)} (the last print; the size frontier ${fmt(s.frontier)} sits above the 4h range)` : `size frontier bid ${fmt(s.bid)} (the size traded there today and on ≥${s.need}/${s.n} days)`;
  return !s.atBand && !f.atCard && fin(f.bid) && f.bid > s.bid ? { fail: `bid ${fmt(f.bid)} is ${fmt(f.bid - s.bid)}/u above the ${what}: bid ${fmt(s.bid)}` } : {};
}

// An ask on at most ASK_BLOCK_MAX_DAYS finished days (hourly highs) that no 5m print reached in the last 24h. The
// finished-day count leaves out today, so the 5m check keeps an ask priced off today's market from reading as a mirage.
export const ASK_BLOCK_MAX_DAYS = 1, ASK_BLOCK_MIN_N = 10;
export function askNeverReached(f) {
  const a = f.day?.ask;
  if (!a || !fin(a.hit) || !(a.n >= ASK_BLOCK_MIN_N)) return { unknown: 'all-day ask reach not scored' };
  if (a.hit > ASK_BLOCK_MAX_DAYS || f.askPrinted24h === true) return {};
  return { fail: `ask reached on only ${a.hit}/${a.n} finished days${f.askPrinted24h === false ? ' and no 5m print at it in 24h' : ''}` };
}

export function askReachFading(f) {
  const a = f.day?.ask, d = f.depth;
  if (!a || !fin(a.hit) || !(a.n >= ASK_BLOCK_MIN_N)) return { unknown: 'all-day ask reach not scored' };
  if (a.hit < a.n - 1) return {};
  if (d?.fading == null) return { unknown: 'units at the ask not scored' };
  return d.fading ? { fail: `ask reached ${a.hit}/${a.n} days but fading: units at or above it per day ${d.perDay.map(fmt).join('→')} (not a certain clear)` } : {};
}

export function spikeGivingBack(f) {
  const g = f.giveback;
  if (!g) return { unknown: 'spike give-back not scored' };
  return g.flag ? { fail: `giving back a spike: the low peaked ${fmt(Math.round(g.peak))} over a base of ${fmt(Math.round(g.base))}, now ${fmt(Math.round(g.now))} with lows still falling (expect a deeper drawdown and a longer hold; in churn more trades lose; not a lower average)` } : {};
}

// No profit: the ask under break-even after tax, or the bid above the most the ask can pay for.
export function noMarginAfterTax(f) {
  if (!fin(f.net) || !fin(f.be)) return { unknown: 'break-even or net missing' };
  if (f.net <= 0 || f.ask < f.be) return { fail: `no margin after tax: ask ${fmt(f.ask)} vs BE ${fmt(f.be)} (net ${signed(f.net)})` };
  if (f.maxBuy === undefined) return { unknown: 'no --exit back-solve' };
  if (f.maxBuy === null) return { fail: `ask ${fmt(f.ask)} carries no profitable buy` };
  return fin(f.maxBuy) && f.bid > f.maxBuy ? { fail: `bid ${fmt(f.bid)} above max profitable buy ${fmt(f.maxBuy)}` } : {};
}

export function bidNotTouched(f) { return ownSkip(f, 'bid', bidNotTouchedRaw(f)); }
function bidNotTouchedRaw(f) {
  const r = f.day?.bid?.recency;
  if (!r || !(r.recentDays > 0)) return { unknown: 'recent bid touches unknown' };
  if (r.recentHit > 0 || (fin(f.day.todayLow) && f.day.todayLow <= f.bid) || (fin(f.live?.low) && f.live.low <= f.bid)) return {};
  return { fail: `bid touched on 0/${r.recentDays} recent days and live ${fmt(f.live?.low)} is above it` };
}

export function buyLimitSpent(f) {
  if (!f.limit) return { unknown: 'buy limit left unknown' };
  if (f.limit.limit == null) return {};
  if (f.limit.remaining == null) return { unknown: 'buy limit left unknown' };
  return f.limit.remaining <= 0 ? { fail: `buy limit exhausted (${fmt(f.limit.boughtInWindow)}/${fmt(f.limit.limit)} this 4h window)` } : {};
}

export function reachUnscored(f) { return f.day?.ask?.n >= ASK_BLOCK_MIN_N ? {} : { fail: `reach not scored (${f.day?.ask?.n ?? 0} days of hourly history)` }; }

export function noListedLimit(f) { return f.limit && f.limit.limit == null ? { fail: 'no buy limit listed (not unlimited)' } : {}; }


// Each rule's side (entry: the bid and size; exit: the sell; margin: the profit; data: a read's quality) and whether it
// gates. Only a gate sets the status, and no exit rule gates: a sell-side read prices the sell, never blocks the buy.
export const RULE_META = {
  noLivePrint: { side: 'data', gate: true }, noMarginAfterTax: { side: 'margin', gate: true }, buyLimitSpent: { side: 'entry', gate: true },
  staleLivePrint: { side: 'data' }, foldUnderBreakEven: { side: 'margin' }, askNeverReached: { side: 'exit' }, askReachFading: { side: 'exit' },
  spikeGivingBack: { side: 'entry' }, buyersUnderBreakEven: { side: 'margin' }, expectedUnderMinimum: { side: 'margin' }, nearGameUpdate: { side: 'entry' }, bidAboveFrontier: { side: 'entry' }, bidNotTouched: { side: 'entry' }, noListedLimit: { side: 'data' }, reachUnscored: { side: 'data' },
};
export const RULES = [noLivePrint, staleLivePrint, foldUnderBreakEven, askNeverReached, askReachFading, spikeGivingBack,
  noMarginAfterTax, buyersUnderBreakEven, expectedUnderMinimum, nearGameUpdate, bidAboveFrontier, bidNotTouched, buyLimitSpent, noListedLimit, reachUnscored];
export const isGate = r => RULE_META[r.name]?.gate === true;
export const sideOf = r => RULE_META[r.name]?.side;
export function judge(f) {
  const gate = RULES.filter(isGate).map(r => r(f));
  const fails = gate.map(r => r.fail).filter(Boolean), unknowns = gate.map(r => r.unknown).filter(Boolean);
  const warns = RULES.filter(r => !isGate(r)).map(r => [r, r(f).fail]).filter(([, t]) => t).map(([r, t]) => `${sideOf(r)}: ${t}`);
  return { status: fails.length ? 'FAIL' : unknowns.length ? 'UNKNOWN' : 'PASS', fails, unknowns, warns };
}

const reach = l => l && fin(l.hit) && l.n > 0 ? `${l.hit}/${l.n}` : '—';
// BT3: the multi-week base (read-window-range --trajectory --lookback's deep range). Description only: no rule reads it.
// A high position is a weak caution (BT6: tercile cuts, no calibrated level); a low one is never a credit.
export const BASE_LOOKBACK_DAYS = 45;
export function baseRange(deep, live) {
  if (!deep || deep.basis.archiveFrom == null) return null;
  const st = windowStats(deep.series, { nights: BASE_LOOKBACK_DAYS, wStart: 0, wEnd: 0 });
  const ref = live ? (live.low ?? live.high ?? null) : null, dr = st && st.days.length ? deepRange(st.days, ref) : null;
  return dr && { n: st.days.length, live: ref, pos: dr.pos, floor: dr.floor, ceiling: dr.ceiling, floorDay: dr.floorDay, ceilingDay: dr.ceilingDay };
}
// Older extreme first (a faller reads ↘, never a base); live ≥ a third of the range off the later one adds its leg.
export const baseToken = b => {
  if (!b) return [];
  const md = k => k.slice(5), lo = [b.floor, b.floorDay], hi = [b.ceiling, b.ceilingDay];
  const [a, z] = b.floorDay <= b.ceilingDay ? [lo, hi] : [hi, lo];
  const off = fin(b.pos) ? (z === hi ? 1 - b.pos : b.pos) : 0, leg = fin(b.live) && off >= 1 / 3 ? ` ${z === hi ? '↘' : '↗'} live ${fmt(b.live)}` : '';
  return [`base ${b.n}d live p${fin(b.pos) ? Math.round(b.pos * 100) : '—'} ${a === lo ? '↗' : '↘'} ${fmt(a[0])} (${md(a[1])}) → ${fmt(z[0])} (${md(z[1])})${leg}`];
};
export const SHOWN = { PASS: '✅', FAIL: '❌ FAIL', UNKNOWN: '? UNKNOWN' };
export function trailLow24(series, now = new Date()) {
  const end = Math.floor(+now / 1000 / 3600) * 3600;
  let low = null;
  for (const b of series || []) if (b.timestamp >= end - 24 * 3600 && b.timestamp < end && fin(b.avgLowPrice) && (low == null || b.avgLowPrice < low)) low = b.avgLowPrice;
  return low;
}
// Lift-only to the frontier bid (traded today and on ≥ k of n days) read against the last 4h (liveRead); never under trail24.
export function trailFrontier(m5, { trail, size, endSec, ask = null, k = FILL_K, n = BLOCKS }) {
  if (!fin(trail) || !fin(size) || size <= 0 || !m5?.length) return null;
  const blocks = rollingBlocks(m5, endSec, n), seen = blocks.filter(b => b.rows.length > 0).length;
  if (seen < k) return { bid: null, short: true, seen, need: k, n };
  const days = blocks.filter(b => fin(sizeLevel(b.rows, 'bid', size))).length, lvl = frontier(blocks, size, k).bid;
  if (!fin(lvl)) return { bid: null, days, today: fin(sizeLevel(blocks[0].rows, 'bid', size)), need: k, n };
  const live = liveRead({ side: 'bid', level: lvl, size, net: fin(ask) ? netMargin(lvl, ask) : null, recent: lastHours(m5, endSec), blocks });
  return { bid: Math.max(trail, live.price), lifted: live.price > trail, frontier: lvl, live, days, need: k, n };
}
const trailToken = f => {
  if (!fin(f.trail24)) return [];
  const s = f.trailSized, at = bid => `→${fmt(f.ask)} ${signed(netMargin(bid, f.ask))}`;
  if (!s) return [`trail24 ${fmt(f.trail24)} (unsized: no 5m data or limit)`];
  if (s.short) return [`trail24 ${fmt(f.trail24)} (only ${s.seen} of ${s.n} days of 5m history)`];
  if (s.bid == null) return [`trail24 ${fmt(f.trail24)} thin: ${s.today === false ? 'size not covered today' : `size covered on ${s.days} of ${s.n} days (need ${s.need})`}`];
  return [`trail24 ${fmt(f.trail24)}${s.atBand ? (s.above ? ' above the band bid' : ' lifted to the band bid') : s.lifted ? ` lifted ${fmt(s.bid)}` : ''}${s.atBand ? '' : at(s.bid)}${s.live?.token ? ` · ${s.live.token}` : ''}`];
};
export function formatLine(f, j) {
  const left = fin(f.limit?.remaining) ? `${fmt(f.limit.remaining)} left` : 'limit left —';
  return [`${SHOWN[j.status] ?? j.status} ${f.name} ${fmt(f.bid)}→${fmt(f.ask)} ${f.expect && f.expect.net < f.net ? `expected ${signed(f.expect.net)} at buyers' ${fmt(f.expect.buyer)}, ${signed(f.net)} at the ask` : signed(f.net)} BE ${fmt(f.be)}`, ...trailToken(f),
    `reach bid ${reach(f.day?.bid)} ask ${reach(f.day?.ask)} (peak ask ${reach(f.peak?.ask)})`, left, ...baseToken(f.base), ...(f.seriesCachedAgeMs == null ? [] : [cachedAgeToken(f.seriesCachedAgeMs)]),
    ...j.fails, ...(j.warns.length ? ['warn: ' + j.warns.join('; ')] : []), ...(j.unknowns.length ? ['unknown: ' + j.unknowns.join('; ')] : [])].join(' · ');
}

export function formatWhy(f) {
  const age = a => fin(a) ? `${Math.ceil(a)}m` : '—', w = f.peak?.window;
  const leg = l => `${reach(l)}, recent ${l?.recency ? `${l.recency.recentHit}/${l.recency.recentDays}` : '—'}, cushion ${l?.rm?.trend ?? '—'} ${signed(l?.rm?.cushionNow)}`;
  return [`live ${fmt(f.live?.low)} (${age(f.live?.lowAgeMin)}) / ${fmt(f.live?.high)} (${age(f.live?.highAgeMin)}) · today's low ${fmt(f.day?.todayLow)} · max buy ${fmt(f.maxBuy)}`,
    ...['bid', 'ask'].filter(s => f.own?.[s]).map(s => `⚠ ${f.own[s].fit}`),
    `all-day bid ${leg(f.day?.bid)} · ask ${leg(f.day?.ask)}`,
    `peak ${f.peak?.resolved ? `${w.start}:00–${w.end}:00` : '—'} level ${fmt(f.peak?.level)} (ask ${signed(f.peak?.gap)}) · bid ${leg(f.peak?.bid)} · ask ${leg(f.peak?.ask)}`,
    `fold ${fmt(f.fold?.estSell)} · list at ${fmt(f.fold?.estSellForward == null ? null : Math.round(f.fold.estSellForward))}`,
    ...(f.track ? [f.track] : []),
    ...RULES.map(r => { const x = r(f); return `${x.fail ? '✗' : x.unknown ? '?' : '✓'} ${r.name}${x.fail || x.unknown ? ': ' + (x.fail || x.unknown) : ''}`; }),
  ].map(s => '    ' + s).join('\n');
}

// SCP1 (PLAN-SCAN-PRECISION): one ledger row per verdict, inputs only; schema in suggestlog.mjs "VERIFY ROWS".
// A rule reads 'warn' when a non-gate rule fails, so the row keeps the gate/warn split it was judged under.
const r1 = n => fin(n) ? Math.round(n * 10) / 10 : null;
const legRow = l => l ? { hit: l.hit ?? null, n: l.n ?? null, recentHit: l.recency?.recentHit ?? null, recentDays: l.recency?.recentDays ?? null,
  stale: l.recency?.staleOptimistic ?? null, trend: l.rm?.trend ?? null, cushionNow: l.rm?.cushionNow ?? null,
  paceLive: l.rm?.pace?.liveNow ?? null, paceMedian: l.rm?.pace?.medianAtHour ?? null } : null;
const ctxRow = c => ({ pace: c.pace?.gap != null ? Math.round(c.pace.gap * 1e4) / 1e4 : null, mark: c.mark, zone: c.zone?.zone ?? null, reach: c.reach ? c.reach.hit : null, state: c.reach?.state ?? null,
  run: c.run ? Math.round(c.run.change * 1e4) / 1e4 : null, everyUnder: !!c.everyUnder, weekday: c.weekday ? c.weekday.dir : null });
export const contextLine = f => { const t = f.ctx ? formatContextBlock(f.ctx, { fmt }) : null; return t ? [`  ◎ ${t}`] : []; };
// A PASS also prints its floor/ceiling track: the skill reads it before pitching.
export const pickLines = (f, j) => [formatLine(f, j), ...contextLine(f), ...(j.status === 'PASS' && f.track ? [`  ⇅ ${f.track}`] : [])];
export function verifyEntry(f, j, { ownOffers = null } = {}) {
  const rules = Object.fromEntries(RULES.map(r => { const x = r(f); return [r.name, x.fail ? (isGate(r) ? 'fail' : 'warn') : x.unknown ? 'unknown' : 'ok']; }));
  const pk = f.peak;
  return {
    itemId: f.itemId, mode: f.niche ?? null, bid: f.bid, ask: f.ask, be: f.be ?? null, net: f.net ?? null, maxBuy: f.maxBuy ?? null,
    status: j.status, warned: j.warns.length > 0, rules,
    live: f.live ? { low: f.live.low, high: f.live.high, lowAgeMin: r1(f.live.lowAgeMin), highAgeMin: r1(f.live.highAgeMin) } : null,
    todayLow: f.day?.todayLow ?? null, day: f.day ? { bid: legRow(f.day.bid), ask: legRow(f.day.ask) } : null,
    peak: pk ? { resolved: !!pk.resolved, window: pk.resolved ? [pk.window.start, pk.window.end] : null, level: pk.level ?? null, gap: pk.gap ?? null,
      rarelyPrints: pk.rarelyPrints ?? null, bid: legRow(pk.bid), ask: legRow(pk.ask) } : null,
    fold: f.fold ? { estSell: f.fold.estSell ?? null, listAt: fin(f.fold.estSellForward) ? Math.round(f.fold.estSellForward) : null } : null,
    limitLeft: f.limit?.remaining ?? null, trail24: f.trail24 ?? null, trailBid: f.trailSized?.bid ?? null, trailFrontier: f.trailSized?.frontier ?? null, trailLive: f.trailSized?.live?.state ?? null,
    decay: f.decay ? { fracs: f.decay.perDay.map(d => fin(d.frac) ? Math.round(d.frac * 1000) / 1000 : null), decaying: f.decay.decaying } : null,
    fade: f.fade ? { trigger: f.fade.trigger, hours: f.fade.hours } : null,
    depth: f.depth ?? null,
    giveback: f.giveback ?? null, hourBuy: f.hourBuy ?? null, expect: f.expect ? { buyer: f.expect.buyer, net: Math.round(f.expect.net) } : null,
    ...(f.ctx ? { ctx: ctxRow(f.ctx) } : {}),
    ...(ownOffers ? { ownOffers } : {}),
    ...(f.own ? { ownPrint: ownSides(f.own) } : {}),
  };
}
// Every resting own offer on the item from the live RuneLite log ([] = none); null when the log is unreadable.
function readLiveBook() {
  if (!fs.existsSync(LOG_DIR)) return null;
  let profile = null; try { profile = readLiveState(path.dirname(LOG_DIR)).profile; } catch { /* log only */ }
  try { const rows = readOfferRows(); return offersSnapshot(rows, undefined, null, profile).offers; } catch { return null; }
}
export const ownOffersOn = (book, itemId) => book && book.filter(o => o.itemId === itemId).map(o => ({ side: o.side, price: o.price, qty: o.qty, filled: o.filled, placedTs: o.placedTs }));
function logVerdicts(rows, params) {
  const book = readLiveBook();
  logSuggestions('verify', { params: { ...params, warnRules: RULES.filter(r => !isGate(r)).map(r => r.name) } }, rows.filter(x => x.f.itemId != null).map(({ row, f, j }) => ({ ...verifyEntry(f, j, { ownOffers: ownOffersOn(book, f.itemId) }), ...(row?.cardFrontier ? { cardFrontier: row.cardFrontier, cardLive: row.cardLive ?? null } : {}) })));
}

export function readPrintBook() { const b = readOwnBook(REPO_DIR), live = readLiveBook(); return live ? { ...b, offers: live } : b; }

const atBand = (s, bid, trail) => (s && fin(s.bid) && fin(bid) && s.bid >= bid ? { ...s, bid, atBand: true, above: trail > bid } : s);

export function fieldsFrom({ itemId = null, name, bid, ask, niche = null, trio, series, m5 = null, trailSize = null, ownEvents = null, latest, limit, bond = false, deep = null, book = null, card = null, index = null, atCard = false, now = new Date() }) {
  const ageMin = t => fin(t) ? (now / 1000 - t) / 60 : null;
  const live = latest && { low: latest.low ?? null, high: latest.high ?? null, lowAgeMin: ageMin(latest.lowTime), highAgeMin: ageMin(latest.highTime) };
  const isStale = age => !(fin(age) && age <= QUICK_FRESH_MIN);
  const pace = live && { lo: live.low, hi: live.high, staleLo: isStale(live.lowAgeMin), staleHi: isStale(live.highAgeMin), loAgeMin: live.lowAgeMin, hiAgeMin: live.highAgeMin };
  const st = series?.length ? windowStats(series, { wStart: 0, wEnd: 0, now }) : null;
  const profile = st && hourProfile(series, { now });
  const dayLeg = (side, level) => {
    const recency = recencySplit(st.days, side, level);
    return { hit: recency.fullHit, n: recency.fullN, recency, rm: reachMargin(st.days, side, level, { profile, live: pace, now }) };
  };
  const trioLeg = (l, hit) => l ? { hit, n: l.nDays, recency: l.recency, rm: l.reachMargin } : null;
  const pk = trio?.windowScored?.peak, own = ownEvents ?? book?.events, clean = m5?.length ? subtractOwn(m5, { buy: ownFillDeltas(itemId, own), sell: ownFillDeltas(itemId, own, 'sell') }) : m5;
  return {
    itemId, name, bid, ask, niche, bond, update: updateNear(now), own: latest && book ? ownOfferPrint(itemId, { low: latest.low, high: latest.high }, book, +now) : null, base: isBigTicketUnit(bid) ? baseRange(deep, latest) : null, be: breakEven(bid), net: netMargin(bid, ask), maxBuy: trio?.exit?.maxBuy, live, fold: trio?.fold ?? null, limit, seriesCachedAgeMs: trio?.seriesCachedAgeMs ?? null,
    trail24: series?.length ? trailLow24(series, now) : null,
    trailSized: series?.length ? atBand(trailFrontier(clean, { trail: trailLow24(series, now), size: trailSize ?? limit?.remaining, endSec: Math.floor(+now / 300000) * 300, ask }), bid, trailLow24(series, now)) : null,
    atCard,
    giveback: series?.length ? spikeGiveback(series, Math.floor(+now / 3600000) * 3600) : null,
    depth: m5?.length ? levelDepth(m5, { side: 'ask', level: ask, endSec: Math.floor(+now / 300000) * 300 }) : null,
    hourBuy: hourInstabuy(m5, +now / 1000), expect: expectedNet(bid, buyerPrice(clean, +now / 1000), ask),
    askPrinted24h: m5?.length ? m5.some(p => p.timestamp >= +now / 1000 - 86400 && p.avgHighPrice >= ask) : null,
    track: st ? formatFloorCeiling(floorCeilingTrack(st.days, { forming: st.forming }), fmt) : null,
    day: st && { bid: dayLeg('bid', bid), ask: dayLeg('ask', ask), todayLow: st.forming?.low ?? null },
    peak: trio ? { resolved: trio.window?.resolvedFrom === 'peak', window: trio.window, level: pk?.level, gap: pk?.user?.gap ?? null, rarelyPrints: trio.exit?.rarelyPrints,
      bid: trioLeg(trio.bid, trio.bid?.touchedDays), ask: trioLeg(trio.ask, trio.ask?.reachedDays) } : null,
    ctx: series?.length ? contextBlock({ side: 'buy', level: ask, be: breakEven(bid), price: bid, zone: zoneAt(card, 'buy', bid, m5, +now), index, series1h: series, live: latest?.high ?? null, liveAgeMin: ageMin(latest?.highTime), now }) : null,
    // SCP1: logged for SCP2's cells only; no rule reads them.
    decay: series?.length ? askReachDecay(series, { days: 3, ask }) : null,
    fade: series?.length ? fadeEntryRead(series, { ask, liveLo: live?.low ?? null, liveHi: live?.high ?? null, staleLo: pace?.staleLo ?? true, staleHi: pace?.staleHi ?? true, now }) : null,
  };
}

export const trioArgs = (id, { bid, ask, niche }) => [String(id), '--ask', String(ask), '--bid', String(bid), '--exit', String(ask), '--window', 'peak', '--profile', '--json', ...(TRIO_NICHES.includes(niche) ? ['--niche', niche] : [])];
export async function runTrio(id, p) {
  const { stdout } = await promisify(execFile)(process.execPath, [TRIO, ...trioArgs(id, p)], { maxBuffer: 1 << 26, timeout: 60000 });
  return JSON.parse(stdout).items[0];
}

// null (limit UNKNOWN) when no desktop log was read; regenerate() exits the process on a missing dir.
export function readLog() {
  if (!fs.existsSync(LOG_DIR)) return {};
  try {
    const r = regenerate({ write: false, warn: false });
    return r.sources.length > (r.mobilePresent ? 1 : 0) ? { buys: buysByItem(r.merged), events: r.merged } : {};
  } catch { return {}; }
}

function readArchive() { try { return openArchive(undefined, { readonly: true }); } catch { return null; } }

async function checkPick(p, { map, buys, ownEvents = null, latest = fetchLatest, ts = fetchTs, archive = null, book = null, card = null, index = null }) {
  const r = map?.resolve(p.item);
  if (!r) return { name: p.item + ' (not in the item mapping)', bid: p.bid, ask: p.ask, be: breakEven(p.bid), net: netMargin(p.bid, p.ask) };
  const or = v => v.catch(() => null);
  const [live, series, m5live, trio] = await Promise.all([or(latest(r.id)), or(ts(r.id, '1h')), or(ts(r.id, '5m')), or(runTrio(r.id, p))]);
  const m5 = recent5m(archive, r.id, m5live);
  const deep = archive && isBigTicketUnit(p.bid) ? history1h(archive, r.id, series, { days: BASE_LOOKBACK_DAYS + 1 }) : null;
  return fieldsFrom({ itemId: r.id, name: r.name, bid: p.bid, ask: p.ask, niche: p.niche, trio, series, m5, trailSize: p.size ?? null, atCard: !!p.atCard, ownEvents, latest: live, bond: isBond(r.id), deep, book,
    card, index,
    limit: buys && limitWindow({ buys: buys.get(r.id) || [], limit: map.byId[r.id]?.limit ?? null }) });
}

export const SCAN_BAND_DEFAULT = Infinity;
const SCAN_CONCURRENCY = 4, BLOCK_DEADLINE_MS = 45000;
const IN_SCAN_TS_TTL_MS = 5 * 60 * 1000;
const SCREEN_DUMP = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.cache', 'last-report', 'screen.json');

export function dumpRefusal(payload, now = Date.now()) {
  const age = ageMin(payload?.generatedAt, now);
  if (!Array.isArray(payload?.laneRows)) return `no laneRows in the last scan dump${age == null ? '' : ` (${age}m old)`}: re-run the scan`;
  if (age == null) return 'the last scan dump has no readable age: re-run the scan';
  return now - Date.parse(payload.generatedAt) > STALE_MIN * 60000 ? `the last scan dump is ${age}m old (limit ${STALE_MIN}m): re-run the scan` : null;
}

// Equal gp (no capital: all 0) keeps the dump's wallet-free table order.
export function scanCandidates({ laneRows = [], digestRows = [] }, n = SCAN_BAND_DEFAULT) {
  const of = m => laneRows.filter(r => r.mode === m), gp = r => (r.netEach ?? 0) * (r.units ?? 0);
  const band = of('band').sort((a, b) => gp(b) - gp(a)).slice(0, n);
  const seen = new Map();
  for (const r of [...digestRows, ...of('churn'), ...band]) if (!seen.has(r.itemId + ':' + r.mode)) seen.set(r.itemId + ':' + r.mode, r);
  const priced = r => r.bid > 0 && r.ask > 0;
  const rows = [...seen.values()], trade = rows.filter(r => !isBond(r.itemId) && r.expectOk !== false);
  return {
    picks: trade.filter(priced), digest: digestRows.length, bandTotal: of('band').length, bonds: rows.filter(r => isBond(r.itemId)).length, thin: rows.filter(r => !isBond(r.itemId) && r.expectOk === false).length, unpriced: trade.filter(r => !priced(r)).length,
  };
}

export async function mapLimit(items, limit, fn) {
  const out = [];
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => { while (next < items.length) { const i = next++; out[i] = await fn(items[i]); } }));
  return out;
}

const ruleWords = r => r.name.replace(/([A-Z])/g, ' $1').toLowerCase();
const leadingReason = f => ruleWords(RULES.find(r => isGate(r) && r(f).fail));

// results: [{ row, f, j }]
export function bidOrders(results, k = 8) {
  const tag = j => SHOWN[j.status] ?? j.status, rows = results.filter(x => fin(x.row?.units) && x.row.units > 0);
  const by = gp => rows.map(x => ({ x, gp: gp(x) })).filter(r => fin(r.gp)).sort((a, b) => b.gp - a.gp).slice(0, k);
  const band = by(({ f, row }) => f.net * row.units), trail = by(({ f, row }) => (fin(f.trailSized?.bid) ? netMargin(f.trailSized.bid, f.ask) * row.units : null));
  if (!band.length) return [];
  const cell = (r, lift) => (r ? `${r.x.f.name} ${signed(r.gp)}${lift && r.x.f.trailSized.lifted ? ` @${fmt(r.x.f.trailSized.bid)}↑` : ''} (${tag(r.x.j)})` : '');
  return [`top by gp/window — band bid | trail24 bid, lifted until the units traded at or under it today and on ≥${FILL_K} of ${BLOCKS} days (descriptive; the official order stays the band bid)`,
    ...Array.from({ length: Math.max(band.length, trail.length) }, (_, i) => `  ${i + 1}. ${cell(band[i])} | ${cell(trail[i], true)}`)];
}

export function scanReport(results, { all = false, why = false } = {}) {
  const of = s => results.filter(x => x.j.status === s);
  const passes = of('PASS'), fails = of('FAIL'), unknowns = of('UNKNOWN');
  const line = ({ row, f, j }) => { const [head, ...rest] = pickLines(f, j); return [head + ` · ${row.mode} ${row.grade ?? '—'}`, ...rest, ...(why ? [formatWhy(f)] : [])]; };
  const counts = new Map();
  for (const { f } of fails) counts.set(leadingReason(f), (counts.get(leadingReason(f)) || 0) + 1);
  const tally = [...counts].sort((a, b) => b[1] - a[1]).map(([r, k]) => `${r} ${k}`).join(', ');
  return [
    ...(passes.length ? [] : [`⚠ nothing clears at the checked prices (${results.length} checked${unknowns.length ? `, ${unknowns.length} UNKNOWN` : ''})`]),
    ...passes.filter(x => !x.j.warns.length).flatMap(line), ...passes.filter(x => x.j.warns.length).flatMap(line),
    `${SHOWN.FAIL} ${fails.length}${tally ? ': ' + tally : ''} · ${SHOWN.UNKNOWN} ${unknowns.length}${unknowns.length ? ': ' + unknowns.map(x => x.f.name).join(', ') : ''}`,
    ...(all ? fails.flatMap(line) : []),
    ...bidOrders(results),
  ];
}

export async function verifyRows(rows, params = { scan: true }, { log: logIt = true } = {}) {
  const [map, bulk] = await Promise.all([loadMapping().catch(() => null), jget(API + '/latest').then(j => j.data, () => null)]);
  const log = readLog();
  const ctx = { map, buys: log.buys ?? null, ownEvents: log.events ?? null, latest: bulk ? async id => bulk[id] ?? null : fetchLatest, ts: params.inScan ? (id, step) => fetchTsCached(id, step, IN_SCAN_TS_TTL_MS) : fetchTs, archive: readArchive(), book: readPrintBook(), card: readCard(), index: readIndex() };
  const results = (await mapLimit(rows, SCAN_CONCURRENCY, async row => {
    try {
      const f = await checkPick({ item: map && row.itemId != null ? String(row.itemId) : row.name, bid: row.bid, ask: row.ask, niche: row.mode, size: row.cardSize ?? row.units, atCard: row.card === 'frontier' }, ctx);
      return { row, f, j: judge(f) };
    } catch { return null; }
  })).filter(Boolean);
  if (logIt) logVerdicts(results, params);
  return results;
}

export async function verifyBlock(pairs, params, opts) {
  if (!pairs.length) return [];
  const t0 = Date.now();
  let res = null;
  try { res = await Promise.race([verifyRows(pairs, params, opts), new Promise(r => { const t = setTimeout(r, BLOCK_DEADLINE_MS, null); t.unref?.(); })]); } catch { res = null; }
  const by = new Map((res || []).map(x => [x.row, x])), shown = x => { try { return pickLines(x.f, x.j); } catch { return null; } };
  return [`verify: each pair as printed (${((Date.now() - t0) / 1000).toFixed(1)}s; a different price needs its own check)`,
    ...pairs.flatMap(p => { const x = by.get(p); return (x && shown(x)) || [`${SHOWN.UNKNOWN} ${p.name}: not checked`]; })];
}

export function digestVerify(rows, results) {
  const by = new Map((results || []).map(x => [x.row.itemId + ':' + x.row.mode, x]));
  const marks = new Map(), lines = [], unverified = [];
  for (const r of rows) {
    const x = by.get(r.itemId + ':' + r.mode), status = x ? x.j.status : 'UNKNOWN';
    const why = 'not checked';
    marks.set(r.itemId + ':' + r.mode, { status, shown: SHOWN[status], note: x ? [...x.j.fails, ...x.j.unknowns, ...x.j.warns.map(w => 'warn: ' + w)].join('; ') || null : why });
    if (status === 'UNKNOWN') unverified.push(x ? `${r.name} (${x.j.unknowns.join('; ') || 'no read'})` : `${r.name} (${why})`);
    else lines.push(...pickLines(x.f, x.j));
  }
  const head = 'verify: each digest pick at its price-card pair (a re-priced pair needs its own check; rows outside the digest: verify-pick.mjs --scan)';
  return { marks, unverified, lines: [head, ...lines, ...(unverified.length ? [`unverified, removed from the digest (${unverified.length}): ${unverified.join(', ')}`] : [])] };
}

async function runScan(n, opts) {
  let payload;
  try { payload = JSON.parse(fs.readFileSync(SCREEN_DUMP, 'utf8')); } catch { console.error('no readable scan dump: run the scan first'); process.exit(1); }
  const refusal = dumpRefusal(payload);
  if (refusal) { console.error(refusal); process.exit(1); }
  const c = scanCandidates(payload, n);
  const skipped = [c.bonds && `${c.bonds} bond skipped`, c.thin && `${c.thin} under the expected-profit minimum skipped`, c.unpriced && `${c.unpriced} unpriced skipped`].filter(Boolean).join(', ');
  console.log(`scan dump ${ageMin(payload.generatedAt)}m old: checking ${c.picks.length} (${c.digest} digest + churn + top ${Math.min(n, c.bandTotal)} of ${c.bandTotal} band)${skipped ? ', ' + skipped : ''}`);
  console.log(scanReport(await verifyRows(c.picks), opts).join('\n'));
}

function scanArgs(args) {
  const rest = args.filter(a => !['--scan', '--all', '--why'].includes(a));
  if (rest.length > 1 || (rest.length && (!/^[1-9]\d*$/.test(rest[0]) || args[args.indexOf('--scan') + 1] !== rest[0]))) return null;
  return rest.length ? +rest[0] : SCAN_BAND_DEFAULT;
}

async function main() {
  const args = process.argv.slice(2), why = args.includes('--why');
  if (args.includes('--scan')) {
    const n = scanArgs(args);
    if (n == null) { console.error(USAGE); process.exit(1); }
    return runScan(n, { all: args.includes('--all'), why });
  }
  const picks = args.filter(a => a !== '--why').map(a => a.startsWith('--') ? null : parsePick(a));
  if (!picks.length || picks.includes(null)) { console.error(USAGE); process.exit(1); }
  const map = await loadMapping().catch(() => null), log = readLog(), buys = log.buys ?? null, ownEvents = log.events ?? null, archive = readArchive(), book = readPrintBook(), card = readCard(), index = readIndex();
  const results = [];
  for (const p of picks) {
    const f = await checkPick(p, { map, buys, ownEvents, archive, book, card, index }), j = judge(f);
    console.log(pickLines(f, j).join('\n'));
    if (why) console.log(formatWhy(f));
    results.push({ f, j });
  }
  logVerdicts(results, { scan: false });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
