/* strategy-lane.mjs — Swing (the PLAN-LONG-HORIZON shadow arm, holds of a day to two weeks) as a live, inform-only lane.
 * Impure: reads the archive, pipeline/lib/config/strategy-forward.json, the forward log, the score cache and the
 * shown-bid log (written by the scan block and re-set duties, so a lot is recognised by item, bid price and time).
 * computeLane is the one pick computation (log-strategy-picks.mjs, the scan block).
 * Pure pieces (exitRule, scorePick, cacheKey, pickRefs, matchStrategyLots, isSwingBid, lanePlan, swingExits, swingEntry,
 * swingBidNote, laneBlockLines) are tested. */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { open } from './archive.mjs';
import { breakEven } from '../../../js/quotecore.js';
import { loadPlanRecords, declaredSwingExit, swingRecord, EXIT_PLANS } from '../thesis/plan-record.mjs';
import { rollingDays, reachOn, touchOn, REACH_DAYS } from './held-exit.mjs';
import { dailyStats, eventTimes, inStandAside, levelsAt, levelSeries, marginOf, rankBlend, rankPicks, scanScore, shadowSize, simulateOneUnit, trailingScore } from './strategy-sim.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const LANE_CONFIG = path.join(HERE, '..', 'config', 'strategy-forward.json');
export const LANE_LOG = path.join(HERE, '..', '..', '.strategy-forward.jsonl');
const CACHE = path.join(HERE, '..', '..', '.cache', 'strategy-lane.json');
export const SHOWN_LOG = path.join(HERE, '..', '..', '.cache', 'swing-shown.jsonl');
const DAY = 86400, LIVE_DAYS = 18, STALE_SEC = 2 * 3600, BID_DRIFT = 0.005;
export const LANE_TITLE = 'Swing';
export const LANE_ARMS = ['shadow', 'h14p85'];   // forward-log arms whose picks share one entry list (exit A, exit B)

/* Exit A is cfg.rule (24h p75, day 7); exit B swaps in cfg.exitB's ask quantile and hold. PURE. */
export const exitRule = (cfg, which) => (which === 'B' ? { ...cfg.rule, askQuantile: cfg.exitB.askQuantile, holdDays: cfg.exitB.holdDays } : cfg.rule);
export const scoreRuleFor = (cfg, version) => exitRule(cfg, cfg.exitB && version === cfg.exitB.version ? 'B' : 'A');

/* One logged pick replayed as one unit: entry in its first 24h, then rule's exits. PURE. */
export function scorePick(r, rows, rule) {
  const [t] = simulateOneUnit(rows, { rule, events: [], levels: levelSeries(rows, rule), entryFrom: r.ts, entryUntil: r.ts + DAY, maxTrades: 1 });
  return t ? { how: t.how, pct: t.pct, gp: (r.qty || 1) * t.cost * t.pct / 100 } : { how: 'never-filled' };
}

export const loadLaneConfig = (p = LANE_CONFIG) => JSON.parse(fs.readFileSync(p, 'utf8'));
const parseLine = l => { try { return JSON.parse(l); } catch { return null; } };   // a torn line drops only itself
export const readLaneLog = (p = LANE_LOG) => { try { return fs.readFileSync(p, 'utf8').split('\n').filter(Boolean).map(parseLine).filter(Boolean); } catch { return []; } };

/* Stand-aside, the active update and whether the calendar still holds a future one, at ts. PURE. */
export function laneCalendar(cfg, ts) {
  const ev = cfg.updates.map(u => ({ ...u, t: eventTimes([u.date])[0] }));
  const standAside = inStandAside(ts, ev.map(e => e.t), cfg.rule);
  return { standAside, event: standAside ? ev.find(e => inStandAside(ts, [e.t], cfg.rule)) : null, futureUpdate: ev.some(e => e.t > ts) };
}

/* Score-cache key: the newest 5m bucket's hour plus a hash of the frozen config. PURE. */
export function cacheKey(newest, cfg) {
  return `${Math.floor(newest / 3600)}:${crypto.createHash('sha1').update(JSON.stringify(cfg)).digest('hex').slice(0, 12)}`;
}

const readCache = (key, p) => { try { const c = JSON.parse(fs.readFileSync(p, 'utf8')); return c.key === key ? c : null; } catch { return null; } };
const writeCache = (c, p) => { try { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, JSON.stringify(c) + '\n'); } catch { /* cache is an optimisation */ } };

/* Candidates and both arms' picks as of asOf. cache 'off' simulates every item from cfg.simStart (and refreshes the
 * cache); 'use' takes trailing scores from the cache when its key matches and reads only LIVE_DAYS for levels. */
export function computeLane({ db, cfg, asOf, newest, cache = 'use', cachePath = CACHE }) {
  const { rule, shadow } = cfg;
  const events = eventTimes(cfg.updates.map(u => u.date));
  const key = cacheKey(newest, cfg);
  const hit = cache === 'use' ? readCache(key, cachePath) : null;
  const simFrom = eventTimes([cfg.simStart])[0], cands = [], scores = {};
  for (const u of cfg.universe) {
    let rows, score;
    if (hit) {
      if (!(u.id in hit.scores)) continue;
      rows = db.seriesFor(u.id, '5m', { from: asOf - LIVE_DAYS * DAY, to: newest });
      score = hit.scores[u.id];
    } else {
      rows = db.seriesFor(u.id, '5m', { from: simFrom, to: newest });
      if (rows.length < rule.minRows) continue;
      score = trailingScore(simulateOneUnit(rows, { rule, events }), asOf, rule);
    }
    scores[u.id] = score;
    const levels = levelsAt(rows, rows.length, rule, asOf), days = dailyStats(rows, shadow);
    const askB = cfg.exitB ? levelsAt(rows, rows.length, exitRule(cfg, 'B'), asOf)?.ask ?? null : null;
    cands.push({ id: u.id, name: u.name, levels, askB, days, score, scan: scanScore(days, levels, asOf, shadow) });
  }
  if (!hit) writeCache({ key, asOf, scores }, cachePath);
  const cal = laneCalendar(cfg, asOf);
  const picks = rankPicks(cands, { rule, standAside: cal.standAside });
  const shadowPicks = rankBlend(cands.filter(c => c.levels && c.levels.bid <= shadow.slotBudgetGp), { rule, standAside: cal.standAside })
    .map(p => ({ ...p, qty: shadowSize(p.days, p.levels, asOf, shadow) }));
  return { cands, picks, shadowPicks, ...cal, fromCache: !!hit };
}

/* Open the archive read-only and run fn({ db, newest, asOf, ageSec }); null + reason when it can't. */
export function withArchive(fn, nowSec = Date.now() / 1000, dbPath = undefined) {
  let db;
  try { db = open(dbPath, { readonly: true }); } catch (e) { return { reason: `archive unavailable (${(e && e.message || 'open failed').split('\n')[0]})` }; }
  try {
    const newest = db.newestBucket('5m');
    if (newest == null) return { reason: 'archive holds no 5m buckets' };
    return fn({ db, newest, asOf: Math.min(nowSec, newest + 300), ageSec: nowSec - (newest + 300) });
  } finally { db.close(); }
}

const pad = n => String(n).padStart(2, '0');
export const localStamp = ts => { const d = new Date(ts * 1000); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const gp = n => Math.round(n).toLocaleString('en-US');

/* Shown bids: every bid the scan block (src 'scan') or an entry card's re-set note (src 'duty') showed, { ts, itemId, bid, src }; pruned to
 * 3 days on write; written to a temp file and renamed. */
export const readShown = (p = SHOWN_LOG) => readLaneLog(p);
export function recordShown(rows, nowSec, p = SHOWN_LOG) {
  try {
    const keep = readShown(p).filter(r => nowSec - r.ts <= 3 * DAY).concat(rows.map(r => ({ ts: Math.round(nowSec), itemId: r.itemId, bid: Math.round(r.bid), src: r.src || 'scan' })));
    fs.mkdirSync(path.dirname(p), { recursive: true });
    const tmp = `${p}.${process.pid}.tmp`; fs.writeFileSync(tmp, keep.map(r => JSON.stringify(r)).join('\n') + '\n'); fs.renameSync(tmp, p);
  } catch { /* best effort: a missing record only means a lot is not recognised */ }
}
/* The Swing bid references: lane-arm forward-log rows plus shown bids. PURE. */
export const pickRefs = (logRows, shown = []) => [...logRows.filter(r => LANE_ARMS.includes(r.arm)), ...shown].filter(r => r.bid > 0);
const nearBid = (price, bid) => Math.abs(price - bid) / bid <= BID_DRIFT;

/* Open lots a Swing bid covers: same item, ref.ts ≤ lot.buyTs ≤ ref.ts + 24h, cost within 0.5% of the bid. PURE.
 * lots: [{ itemId, buyTs, buyEach, qty }]; refs: pickRefs() → [{ ...lot, pick }]. */
export function matchStrategyLots(lots, refs) {
  const out = [];
  for (const l of lots) {
    if (l.buyTs == null) continue;
    const pick = refs.filter(p => p.itemId === l.itemId && p.ts <= l.buyTs && l.buyTs <= p.ts + DAY && nearBid(l.buyEach, p.bid)).sort((a, b) => b.ts - a.ts)[0];
    if (pick) out.push({ ...l, pick });
  }
  return out;
}

/* Both exit plans for one lot. A declared exit (plan-record.mjs declaredSwingExit) wins; else exit B is the default (it
 * won every paired backtest) and a resting ask picks A only when the lists are > 0.5% apart and the ask sits under B's.
 * An ask under A's list is flagged. listAt never lowers his ask. asks = { askA, askB } (24h p75 / p85). PURE. */
export function lanePlan(lot, asks, cfg, nowSec, ownAsk = null, declared = null) {
  const be = breakEven(lot.buyEach);
  const exit = (which, ask) => {
    const days = exitRule(cfg, which).holdDays, cutTs = (lot.fillTs ?? lot.buyTs) + days * DAY;   // the backtest holds from the fill
    return { which, days, listAt: ask != null ? Math.max(ask, be) : be, cutTs, cutLabel: localStamp(cutTs), due: nowSec >= cutTs };
  };
  const A = exit('A', asks?.askA), B = exit('B', asks?.askB);
  const apart = A.listAt < B.listAt * (1 - BID_DRIFT);
  const under = ownAsk != null && ownAsk < A.listAt * (1 - BID_DRIFT);
  const chosen = declared?.exitPlan ?? (ownAsk != null && !under && apart && ownAsk < B.listAt * (1 - BID_DRIFT) ? 'A' : 'B');
  const E = chosen === 'A' ? A : B;
  return { be, A, B, chosen, ownAsk, under, declared: !!declared, declaredTs: declared?.declaredTs ?? null,
    listAt: ownAsk != null && !under ? Math.max(ownAsk, E.listAt) : E.listAt };
}

/* The exit card's Swing provider for one item: both exits with their 5m reach over rolling days (days5m: held-exit
 * rollingDays) and the plan record of the oldest matched lot. whole: every held lot of the item is a Swing lot. PURE. */
export function swingExits(plan, record, days5m, { covered, total, whole }) {
  const exits = {};
  for (const w of EXIT_PLANS) exits[w] = { ...plan[w], reach: reachOn(days5m, plan[w].listAt) };
  return { record, exits, ownAsk: plan.ownAsk, under: plan.under, whole, covered, total };
}

/* A Swing bid: within 0.5% of a ref bid of its item, placed within 24h after that ref (unknown placement: a ref in the
 * last 24h). b: { itemId, price, placedMs }. PURE. */
export const isSwingBid = (b, refs, nowMs) => {
  const at = Number.isFinite(b.placedMs) ? b.placedMs / 1000 : nowMs / 1000;
  return refs.some(r => r.itemId === b.itemId && nearBid(b.price, r.bid) && r.ts <= at + 300 && at - r.ts <= DAY);
};

/* The entry card's Swing rung for one item: the rolling 24h low (5m), its 5m touch reach and both exits listed from it
 * (24h p75 / p85, each at least the low's BE). L: positionsLane's levels ({ bid, ask, askB, days }). PURE. */
export function swingEntry(L) {
  if (!L || !Number.isFinite(L.bid)) return { rung: null, exits: {} };
  const be = breakEven(L.bid), at = ask => (Number.isFinite(ask) ? Math.max(ask, be) : be);
  return { rung: { price: L.bid, reach: touchOn(L.days, L.bid) }, exits: { A: { which: 'A', listAt: at(L.ask) }, B: { which: 'B', listAt: at(L.askB) } } };
}

/* The Swing rule's note on a Swing bid (the entry card prints it on the Swing rung): cancel in a stand-aside; with a
 * scan or log ref of the item under 24h old (the backtest enters only in the 24h after a pick), past 24h → drop or
 * re-place at the low, > 0.5% off the low → re-set; with none, drop. advise = the level offered (it becomes a ref).
 * low null: no note. -> { note, advise }. PURE. */
export function swingBidNote(b, { refs, low, standAside = false, event = null, nowMs }) {
  if (standAside) return { note: `cancel: update stand-aside (${event ? `${event.name}, ${event.date}` : 'game update'})`, advise: null };
  if (low == null) return { note: null, advise: null };
  const live = refs.some(r => r.itemId === b.itemId && r.src !== 'duty' && nowMs / 1000 - r.ts <= DAY);
  const old = Number.isFinite(b.placedMs) && nowMs - b.placedMs >= DAY * 1000;
  if (!live) return { note: old || !nearBid(b.price, low) ? 'no longer a fresh Swing pick: drop' : null, advise: null };
  if (old) return { note: `bid past its 24h life: drop or re-place at ${gp(low)}`, advise: low };
  if (!nearBid(b.price, low)) return { note: `24h low rolled ${low > b.price ? 'up' : 'down'}: Swing rule re-sets to ${gp(low)}`, advise: low };
  return { note: null, advise: null };
}

export const entryKey = (itemId, price = null) => (price == null ? `${itemId}` : `${itemId}@${Math.round(price)}`);

/* The scan block. lane = computeLane's result (or { reason }); book = { held:Set, bids:Set, asks:Set }. PURE. */
export function laneBlockLines(lane, { cfg, slots, asOf, ageSec, limitOf = () => null, book = {} }) {
  const head = `${LANE_TITLE} (unproven · ${cfg.plan})`;
  if (lane.reason) return [`${head}: ${lane.reason}`];
  if (ageSec > STALE_SEC) return [`${head}: archive ${Math.round(ageSec / 3600)}h stale, no picks (run node pipeline/commands/backfill-archive.mjs)`];
  const out = [`${head} · ${slots} slots × ${cfg.shadow.slotBudgetGp / 1e6}m · as of ${localStamp(asOf)}${lane.fromCache ? ' · ranking cached this hour' : ''}`];
  if (!lane.futureUpdate) out.push(`⚠ the update calendar holds no future game update: stand-aside cannot fire until one is added to pipeline/lib/config/strategy-forward.json`);
  if (lane.standAside) { out.push(`stand-aside: within ${cfg.rule.standAsideBeforeDays}d before / ${cfg.rule.standAsideAfterDays}d after ${lane.event.name} (${lane.event.date}); no new entries`); return out; }
  const picks = lane.shadowPicks.slice(0, slots);
  if (!picks.length) { out.push('no item passes the blend rank today: no picks'); return out; }
  const trailing = new Set((lane.picks || []).map(p => p.id));
  const tag = id => [trailing.has(id) && 'trailing rank too', book.held?.has(id) && 'held', book.bids?.has(id) && 'bid resting', book.asks?.has(id) && 'ask resting'].filter(Boolean).join(', ');
  const rows = picks.map(p => {
    const lim = limitOf(p.id), t = tag(p.id);
    return [p.name + (t ? ` [${t}]` : ''), gp(p.levels.bid), gp(p.levels.ask), p.askB == null ? '—' : gp(Math.max(p.askB, breakEven(p.levels.bid))), gp(marginOf(p.levels)), gp(breakEven(p.levels.bid)),
      lim != null && p.qty > lim ? `${p.qty} (>${lim}/4h)` : String(p.qty), gp(p.qty * p.levels.bid), lim == null ? '—' : gp(lim)];
  });
  const headers = ['Item', 'Bid (24h low)', 'Ask A (p75)', 'Ask B (p85)', 'Net/u (A)', 'BE', 'Qty', 'Lot gp', 'Limit/4h'];
  const w = headers.map((h, k) => Math.max(h.length, ...rows.map(r => r[k].length)));
  const line = r => r.map((c, k) => (k === 0 ? c.padEnd(w[k]) : c.padStart(w[k]))).join('  ');
  out.push(line(headers), ...rows.map(line));
  out.push(`one entry list (blend rank): bid the 24h low · exit A: list 24h p75 (≥ BE), cut at market on day ${cfg.rule.holdDays} · exit B: list 24h p${Math.round(cfg.exitB.askQuantile * 100)} (≥ BE), cut day ${cfg.exitB.holdDays} · both forward-logged, unproven; re-check 1-3×/day`);
  return out;
}

/* The scan block end to end; never throws. held: Set of held ids; offers: offers.json rows. */
export function scanLaneLines({ held = new Set(), offers = [], limitOf = () => null, nowSec = Date.now() / 1000, record = true } = {}) {
  try {
    const cfg = loadLaneConfig(), slots = cfg.lane?.slots ?? 4;
    const side = s => new Set(offers.filter(o => o && o.side === s).map(o => o.itemId));
    const book = { held, bids: side('buy'), asks: side('sell') };
    let meta = {};
    const lane = withArchive(a => {
      meta = a;
      const cal = laneCalendar(cfg, a.asOf);
      return a.ageSec > STALE_SEC ? {} : cal.standAside ? { ...cal, shadowPicks: [] } : computeLane({ db: a.db, cfg, asOf: a.asOf, newest: a.newest });
    }, nowSec);
    const lines = laneBlockLines(lane, { cfg, slots, asOf: meta.asOf, ageSec: meta.ageSec, limitOf, book });
    if (record && !lane.reason && !lane.standAside && meta.ageSec <= STALE_SEC) recordShown((lane.shadowPicks || []).slice(0, slots).map(p => ({ itemId: p.id, bid: p.levels.bid, src: 'scan' })), nowSec);
    return lines;
  } catch (e) { return [`${LANE_TITLE}: unavailable (${(e && e.message || 'error').split('\n')[0]})`]; }
}

/* The positions surfaces' lane warnings (stale archive, lane unavailable): a Swing lot prints on its exit card, a bid's
 * Swing rung on its entry card. PURE. */
export const laneWarningLines = (lane, prefix = '') => lane.warnings.map(l => prefix + l);

/* Positions surfaces: the exit card's Swing provider per item, plan records, and the entry card's Swing rung per bid
 * (entries, keyed entryKey(itemId, price): Swing bids carry swingBid and the rule's note) and per candidate universe item
 * (keyed entryKey(itemId)). groups: [{ itemId, name, lots:[{ buyTs, buyEach, qty }] }]; bids: [{ itemId, name, price,
 * placedMs }]; asks: [{ itemId, price }] (resting sells pick the exit unless a Swing exit is declared); candidates: item ids
 * whose entry card wants a Swing rung (outside the universe: none). io overrides the lane files, the archive and
 * loadPlanRecords' paths (tests). Opens the archive only when a lot, bid or candidate touches the lane. */
export function positionsLane({ groups, bids, asks = [], candidates = [], nowMs = Date.now(), io = {} }) {
  try { return positionsLaneOf(groups, bids, asks, candidates, nowMs, io); }
  catch (e) { return { swing: new Map(), records: [], entries: new Map(), warnings: [`${LANE_TITLE}: unavailable (${(e && e.message || 'error').split('\n')[0]})`] }; }
}

function positionsLaneOf(groups, bids, asks, candidates, nowMs, io) {
  const cfg = loadLaneConfig(io.configPath), log = readLaneLog(io.logPath), nowSec = nowMs / 1000;
  const universe = new Set(cfg.universe.map(u => u.id));
  const refs = pickRefs(log, readShown(io.shownPath));
  const lots = matchStrategyLots(groups.flatMap(g => g.lots.map(l => ({ ...l, itemId: g.itemId, name: g.name }))), refs);
  const laneBids = bids.filter(b => universe.has(b.itemId) && isSwingBid(b, refs, nowMs));
  const candIds = [...new Set(candidates)].filter(id => universe.has(id));
  const empty = { swing: new Map(), records: [], entries: new Map(), warnings: [] };
  if (!lots.length && !laneBids.length && !candIds.length) return empty;
  const res = withArchive(({ db, newest, asOf, ageSec }) => {
    const levelsOf = new Map();
    const lv = id => {
      if (!levelsOf.has(id)) {
        const rows = db.seriesFor(id, '5m', { from: asOf - REACH_DAYS * DAY, to: newest }), L = levelsAt(rows, rows.length, cfg.rule, asOf);
        levelsOf.set(id, L && { ...L, askB: levelsAt(rows, rows.length, exitRule(cfg, 'B'), asOf)?.ask ?? null, days: rollingDays(rows, asOf * 1000) });
      }
      return levelsOf.get(id);
    };
    const swing = new Map(), records = [], declared = lots.length ? loadPlanRecords(io.plans, Math.floor(nowSec)) : [];
    const byItem = new Map(groups.map(g => [g.itemId, g.lots])), matched = new Map();
    for (const l of lots) matched.set(l.itemId, [...(matched.get(l.itemId) || []), l]);
    const units = xs => xs.reduce((s, x) => s + (x.qty || 0), 0);
    for (const l of [...lots].sort((x, y) => x.buyTs - y.buyTs)) {
      const L = lv(l.itemId), ownAsk = asks.find(a => a.itemId === l.itemId)?.price ?? null;
      const plan = lanePlan(l, L && { askA: L.ask, askB: L.askB }, cfg, nowSec, ownAsk, declaredSwingExit(declared, l.itemId, l.buyTs));
      const rec = swingRecord(l, plan);
      records.push(rec);
      if (swing.has(l.itemId)) continue;   // the oldest matched lot's plan speaks for the item
      const all = byItem.get(l.itemId) || [], mine = matched.get(l.itemId);
      swing.set(l.itemId, swingExits(plan, rec, L?.days ?? [], { whole: mine.length === all.length, covered: units(mine), total: units(all) }));
    }
    const entries = new Map(), cal = laneCalendar(cfg, nowSec), advised = [];
    for (const b of laneBids) {
      const n = swingBidNote(b, { refs, low: lv(b.itemId)?.bid ?? null, ...cal, nowMs });
      if (n.advise != null) advised.push({ itemId: b.itemId, bid: n.advise, src: 'duty' });
      entries.set(entryKey(b.itemId, b.price), { swingBid: true, ...swingEntry(lv(b.itemId)), note: n.note });
    }
    for (const id of candIds) entries.set(entryKey(id), { swingBid: false, ...swingEntry(lv(id)),
      note: cal.standAside ? `stand-aside: no new Swing entries (${cal.event ? `${cal.event.name}, ${cal.event.date}` : 'game update'})` : null });
    if (advised.length && ageSec <= STALE_SEC) recordShown(advised, nowSec, io.shownPath);
    const warnings = ageSec > STALE_SEC && (swing.size || entries.size) ? [`⚠ ${LANE_TITLE} levels are from an archive ${Math.round(ageSec / 3600)}h stale`] : [];
    return { swing, records, entries, warnings };
  }, nowSec, io.dbPath);
  return res.reason ? { ...empty, warnings: [`${LANE_TITLE}: ${res.reason}`] } : res;
}

/* The entry card's Swing provider for one offer or candidate: the bid's own entry, else the item's candidate entry. PURE. */
export const laneEntryFor = (lane, itemId, price = null) => (price != null ? lane.entries.get(entryKey(itemId, price)) : null) ?? lane.entries.get(entryKey(itemId)) ?? null;
