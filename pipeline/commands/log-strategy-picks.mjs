#!/usr/bin/env node
// @does Forward log of the frozen long-horizon strategy: daily picks; --score reads them against the market
// @ask "what would the strategy buy today?", "log the strategy picks", "score the forward log" => [--dry | --score]
// @read inform-only; add new game updates to the config by hand
/**
 * log-strategy-picks.mjs — the forward log for the frozen Swing strategy (plans/PLAN-CARDS.md "Swing evidence"; research in the folded PLAN-LONG-HORIZON).
 *
 *   node pipeline/commands/log-strategy-picks.mjs [--dry]
 *       Picks as of the archive's newest 5m bucket; appends one row per pick to pipeline/.strategy-forward.jsonl.
 *       A second run on the same local day appends nothing (the first record stands). --dry never appends.
 *       Three arms, each its own version: the frozen trailing rank (one unit), the shadow arm (cfg.shadow: blend
 *       rank, lot size capped by volume) and exit B (cfg.exitB: the shadow arm's picks with the p85 ask and 14-day cut),
 *       logged side by side so the forward record decides between them.
 *       Row ts is the archive as-of time, so a stale archive is scored from what the pick actually saw.
 *   node pipeline/commands/log-strategy-picks.mjs --score [--list]
 *       Each pick with its arm's hold + 1 days of archive after it: one unit, entry in its first 24h, then its exits.
 *       No stand-aside here: the pick already passed it, and a calendar edited later must not rewrite old picks.
 *       Read per version; a shadow pick also reports gp at its logged size (qty × the one-unit result, an upper
 *       bound). The shadow arm skips items bid above its slot budget, as the backtest did.
 *
 * Reads the local archive only (no backfill). Frozen inputs: pipeline/lib/config/strategy-forward.json.
 * Rule and ranking: pipeline/lib/market/strategy-sim.mjs; picks: computeLane in strategy-lane.mjs (shared with
 * the scan block), always fresh here, never from its score cache. Displayed times are local.
 */
import fs from 'node:fs';
import path from 'node:path';
import { open } from '../lib/market/archive.mjs';
import { loadMapping } from '../lib/market/marketfetch.mjs';
import { breakEven } from '../../js/quotecore.js';
import { eventTimes, marginOf } from '../lib/market/strategy-sim.mjs';
import { computeLane, loadLaneConfig, readLaneLog, scorePick, scoreRuleFor, LANE_CONFIG, LANE_LOG } from '../lib/market/strategy-lane.mjs';

const CONFIG = LANE_CONFIG, LOG = LANE_LOG;
const DAY = 86400, STALE_SEC = 2 * 3600;

const args = process.argv.slice(2);
const cfg = loadLaneConfig();
const { rule, shadow, exitB } = cfg;
const db = open(undefined, { readonly: true });
const newest = db.newestBucket('5m');
if (newest == null) { console.log('archive holds no 5m buckets: nothing to read'); process.exit(1); }
const asOf = Math.min(Date.now() / 1000, newest + 300);

const pad = n => String(n).padStart(2, '0');
const localDay = ts => { const d = new Date(ts * 1000); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const localTime = ts => { const d = new Date(ts * 1000); return `${localDay(ts)} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const gp = n => (n == null ? '—' : Math.round(n).toLocaleString('en-US'));
const pct = n => (n == null || Number.isNaN(n) ? '—' : `${n >= 0 ? '+' : ''}${n.toFixed(2)}%`);
const table = (head, rows) => {
  const w = head.map((h, k) => Math.max(h.length, ...rows.map(r => String(r[k]).length)));
  const line = r => r.map((c, k) => (k === 0 ? String(c).padEnd(w[k]) : String(c).padStart(w[k]))).join('  ');
  console.log(line(head)); for (const r of rows) console.log(line(r));
};
const readLog = () => readLaneLog();

function header() {
  const age = Date.now() / 1000 - (newest + 300);
  console.log(`strategy ${cfg.version} (${cfg.plan}) · archive newest 5m bucket ${localTime(newest)} (${Math.round(age / 60)}m old)`);
  if (age > STALE_SEC) console.log(`⚠ archive is stale (>${STALE_SEC / 3600}h): picks are as of ${localTime(asOf)}; run node pipeline/commands/backfill-archive.mjs to catch up`);
  const next = cfg.updates.filter(u => eventTimes([u.date])[0] > asOf);
  if (!next.length) console.log(`⚠ the update calendar holds no future game update: add the next one to ${path.relative(process.cwd(), CONFIG)} by hand`);
}

async function logPicks() {
  header();
  const { cands, picks, shadowPicks, standAside, event: e } = computeLane({ db, cfg, asOf, newest, cache: 'off' });
  if (standAside) console.log(`stand-aside: within ${rule.standAsideBeforeDays}d before / ${rule.standAsideAfterDays}d after ${e.name} (${e.date}); no new entries`);
  let limits = {};
  try { limits = (await loadMapping()).byId; } catch { console.log('buy limits unavailable (mapping fetch failed): shown as —'); }
  if (picks.length) {
    table(['Item', 'Bid', 'Ask', 'Net/u', 'BE', 'Score', 'Limit/4h'], picks.map(p => [
      p.name, gp(p.levels.bid), gp(p.levels.ask), gp(marginOf(p.levels)), gp(breakEven(p.levels.bid)), pct(p.score), limits[p.id]?.limit == null ? '— (unknown)' : gp(limits[p.id].limit)]));
  } else if (!standAside) console.log(`no item has a positive trailing ${rule.trailDays}d score and a positive margin: no picks`);
  console.log(`scored ${cands.length}/${cfg.universe.length} items; score = summed one-unit return of trades closed in the last ${rule.trailDays}d`);
  if (shadowPicks.length) {
    console.log(`\nshadow arm ${shadow.version}: blend rank (trailing + scan positions), size ≤ ${shadow.volCapFrac * 100}% of ${shadow.volCapDays}d thin-side daily volume within ${gp(shadow.slotBudgetGp)} a slot`);
    table(['Item', 'Bid', 'Ask', 'Net/u', 'Qty', 'Lot gp', 'Score', 'Scan', 'Limit/4h'], shadowPicks.map(p => [
      p.name, gp(p.levels.bid), gp(p.levels.ask), gp(marginOf(p.levels)), p.qty, gp(p.qty * p.levels.bid), pct(p.score), pct(p.scan * 100), limits[p.id]?.limit == null ? '— (unknown)' : gp(limits[p.id].limit)]));
  }
  if (shadowPicks.length) console.log(`exit-B arm ${exitB.version}: the same picks, listed at the 24h p${Math.round(exitB.askQuantile * 100)} (≥ BE) and cut on day ${exitB.holdDays}`);
  if (args.includes('--dry')) return;
  const loggedAt = Math.round(Date.now() / 1000), day = localDay(loggedAt), log = readLog();
  const arms = [[cfg.version, picks, p => ({})], [shadow.version, shadowPicks, p => ({ arm: 'shadow', qty: p.qty, scan: +p.scan.toFixed(5) })],
    [exitB.version, shadowPicks, p => ({ arm: exitB.arm, qty: p.qty, scan: +p.scan.toFixed(5) })]];
  for (const [version, list, extra] of arms) {
    if (!list.length) continue;
    if (log.some(r => r.version === version && (r.day === day || r.ts === Math.round(asOf)))) { console.log(`${version}: already logged for ${day}, nothing appended (the first record of a day stands)`); continue; }
    fs.appendFileSync(LOG, list.map(p => JSON.stringify({ ts: Math.round(asOf), loggedAt, day, itemId: p.id, name: p.name, rank: p.rank, bid: p.levels.bid, ask: p.levels.ask, score: +p.score.toFixed(3), version, ...extra(p) })).join('\n') + '\n');
    console.log(`${version}: appended ${list.length} picks for ${day} to ${path.relative(process.cwd(), LOG)}`);
  }
}

function scoreLog() {
  header();
  const log = readLog();
  if (!log.length) { console.log('forward log is empty: run without --score first'); return; }
  const res = log.map(r => {
    const armRule = scoreRuleFor(cfg, r.version);
    if (newest < r.ts + (armRule.holdDays + 1) * DAY) return { r, how: 'pending' };
    return { r, ...scorePick(r, db.seriesFor(r.itemId, '5m', { from: r.ts - rule.lookbackSec, to: newest }), armRule) };
  });
  for (const version of [...new Set(log.map(r => r.version))]) summarise(version, res.filter(x => x.r.version === version));
  if (args.includes('--list')) table(['Item', 'Version', 'Logged', 'Rank', 'Qty', 'Bid', 'Outcome', 'P/L', 'gp'], res.map(x => [x.r.name, x.r.version, localTime(x.r.ts), x.r.rank, x.r.qty || 1, gp(x.r.bid), x.how, pct(x.pct), x.gp == null ? '—' : gp(x.gp)]));
}

function summarise(version, res) {
  console.log(`\n${version}`);
  const n = h => res.filter(x => x.how === h).length;
  const filled = res.filter(x => x.how === 'sold' || x.how === 'forced');
  const mean = filled.length ? filled.reduce((a, x) => a + x.pct, 0) / filled.length : null;
  console.log(`picks ${res.length}: pending ${n('pending')} · never filled ${n('never-filled')} · sold ${n('sold')} · forced ${n('forced')}${n('open') ? ` · still open ${n('open')}` : ''}`);
  console.log(`filled mean ${pct(mean)} a trade (n=${filled.length}) · forced share ${filled.length ? ((n('forced') / filled.length) * 100).toFixed(1) + '%' : '—'}`);
  if (version === shadow.version || version === exitB.version) {
    console.log(`gp at logged size ${gp(filled.reduce((a, x) => a + x.gp, 0))} over ${filled.length} filled picks (upper bound: every unit fills at the first touch and sells on one print, no buy limit)`);
    if (version === shadow.version) console.log(`backtest (${shadow.backtest.note}): +${shadow.backtest.returnPct}% over 168d, ${pct(shadow.backtest.perTradePct)} a trade; no pick replay for this arm`);
    else console.log(`backtest (${exitB.backtest.note}); exit p${Math.round(exitB.askQuantile * 100)}, cut day ${exitB.holdDays}; no pick replay for this arm`);
    if (filled.length && filled.length < 30) console.log(`n=${filled.length}: too few filled picks to read against the backtest yet`);
    return;
  }
  if (version !== cfg.version) return;
  const b = cfg.backtest;
  console.log(`backtest (in-sample): ${pct(b.preUpdatePct)} a trade before the ${b.splitDate} update, ${pct(b.postUpdatePct)} after, ~${b.forcedSharePct}% forced`);
  const p = cfg.pickReplay;
  console.log(`pick replay (in-sample, same scoring): ${pct(p.preUpdatePct)} (${p.preForcedPct}% forced) before, ${pct(p.postUpdatePct)} (${p.postForcedPct}% forced) after; ${p.neverFilledPct}% of picks never filled`);
  if (filled.length && filled.length < 30) console.log(`n=${filled.length}: too few filled picks to read against the backtest yet`);
}

try { if (args.includes('--score')) scoreLog(); else await logPicks(); }
finally { db.db.close(); }
