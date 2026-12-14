/* held-exit.mjs — the exit card (PLAN-CARDS CRD2), the ONE sell card for a held lot on watch and `quote --positions`.
 * Who decides comes from the lot's plan record: a declared override in force (the frame's planInForce, in date), else a
 * Swing lot's record (swingRecord: exit A or B, declared or inferred), else TODAY (the Flip playbook). Rungs are grouped
 * by playbook, each group naming its grain and proof; reach is N of 7 ROLLING 24h days, the last ending now (Ben
 * 2026-12-11: "today" means the last 24 hours, not the calendar day). Swing rungs come from strategy-lane.mjs on 5m;
 * Flip rungs from the 1h series. Week context is description only: multi-day reads have not predicted direction
 * (docs/BACKLOG.md), so the card never turns a red ladder green on its own. PURE.
 */
import { tax } from '../../../js/money-math.js';
import { termStructure, basePosition } from '../../../js/termstructure.mjs';
import { rollingBlocks } from './levelvol.mjs';
import { fromHoldThesis } from '../thesis/plan-record.mjs';

export const REACH_DAYS = 7;
const SWING_PROOF = 'in-sample · forward log pending';
const fin = v => Number.isFinite(v);

/** rollingDays(series, nowMs, n) -> n rolling 24h days, oldest first, the last ending at nowMs: { from, to, hi, low }
 *  (hi/low null for a day with no print). Rows carry `timestamp` (API) or `ts` (archive). */
export function rollingDays(series, nowMs, n = REACH_DAYS) {
  const rows = (series || []).map(r => (r.timestamp != null ? r : { ...r, timestamp: r.ts }));
  return rollingBlocks(rows, Math.floor(nowMs / 1000), n).reverse().map(({ from, to, rows: rs }) => {
    const his = rs.map(r => r.avgHighPrice).filter(fin), lows = rs.map(r => r.avgLowPrice).filter(fin);
    return { from, to, hi: his.length ? Math.max(...his) : null, low: lows.length ? Math.min(...lows) : null };
  });
}

/** reachOn(days, p) -> { hit, n, last24 }: rolling days whose high reached p, of the days with a print; null when none. */
export function reachOn(days, p) {
  const seen = (days || []).filter(d => d.hi != null), last = days?.at(-1);
  return seen.length && fin(p) ? { hit: seen.filter(d => d.hi >= p).length, n: seen.length, last24: last && last.hi != null ? last.hi >= p : null } : null;
}

/** weekInputs(daily) -> { basePos, ret30 } from loadDaily's { ts, mid } series (both surfaces pass the same). */
export const weekInputs = daily => ({ basePos: daily ? basePosition(termStructure(daily)) : null, ret30: ret30From(daily) });

/** exitCard({ avgCost, be, row, verdictListAt, thesis, planInForce, swing, ts1h, basePos, ret30, nowMs })
 *  swing: strategy-lane's provider result for the item ({ record, whole, covered, total, exits: { A, B }, ownAsk, under }).
 *  -> { inCharge: 'plan'|'today', record, be, plan: { price, label, playbook, word, detail, due, exit }, rungs, swing, week } */
export function exitCard({ avgCost = null, be = null, row = {}, verdictListAt = null, thesis = null, planInForce = false,
  swing = null, ts1h = null, basePos = null, ret30 = null, nowMs = Date.now() } = {}) {
  const nowSec = nowMs / 1000;
  // planInForce is the display frame's own test (tripwire set, live above it): never re-derived here.
  const override = planInForce && thesis ? fromHoldThesis({ ...thesis, id: thesis.id ?? 0 }) : null;
  const record = override && (override.cutTs == null || nowSec < override.cutTs) ? override
    : swing?.whole && swing.record?.playbook === 'swing' ? swing.record : null;
  const net = p => (fin(avgCost) ? p - tax(p) - avgCost : null);
  const days = ts1h && ts1h.length ? rollingDays(ts1h, nowMs) : [];

  const bandTop = fin(row.optSell) ? row.optSell : null;
  const highs = days.map(d => d.hi).filter(fin).sort((a, b) => a - b);
  const typical = highs.length ? highs[Math.floor(highs.length / 2)] : null;
  let plan;
  if (record?.playbook === 'swing') {
    const E = swing.exits[record.exitPlan], due = record.cutTs != null && nowSec >= record.cutTs;
    plan = { price: due ? (fin(row.quickSell) ? row.quickSell : record.exit) : record.exit, label: 'plan', playbook: 'swing', due, exit: E,
      word: due ? `CUT (day-${E.days})` : 'SWING', detail: due ? `exit ${E.which}: day-${E.days} cut due: sell at market` : `exit ${E.which} · cut ${E.cutLabel}` };
  } else {
    const fallback = record ? record.exit : bandTop != null && be != null && bandTop >= be ? bandTop : be;
    plan = { price: fin(verdictListAt) ? verdictListAt : fallback, label: record ? 'plan' : 'today', playbook: record ? record.playbook : 'flip', due: false, exit: null };
  }

  const mk = (label, price, reach, extra = {}) => ({ label, price, reach, net: net(price), underBe: be != null && price < be, ...extra });
  const cand = [
    ...(plan.playbook === 'swing' ? [] : [[plan.label === 'plan' ? 'plan' : 'list', plan.price]]),
    ['band top', bandTop],
    ['typical high', typical],
    ['clear now', fin(row.quickSell) ? row.quickSell : null],
  ];
  const rungs = [];
  for (const [label, price] of cand) {
    if (!fin(price)) continue;
    const near = rungs.find(r => Math.abs(r.price - price) <= Math.max(1, price * 0.001));
    if (near) { near.label += ` = ${label}`; continue; }
    rungs.push(mk(label, price, reachOn(days, price)));
  }
  const swingRungs = swing ? ['B', 'A'].map(w => swing.exits[w]).filter(E => E && fin(E.listAt))
    .map(E => mk(`exit ${E.which}${plan.exit === E ? ' (plan)' : ''}`, E.listAt, E.reach ?? null, { cutLabel: E.cutLabel, due: E.due })) : [];

  const lows = days.map(d => d.low).filter(fin), his = days.map(d => d.hi).filter(fin);
  const live = fin(row.quickSell) ? row.quickSell : null;
  const lo = lows.length ? Math.min(...lows) : null, hi = his.length ? Math.max(...his) : null;
  const pos7 = live != null && lo != null && hi != null && hi > lo ? Math.round(((live - lo) / (hi - lo)) * 100) : null;
  return { inCharge: record ? 'plan' : 'today', record, be, plan, rungs, swing: swing ? { ...swing, rungs: swingRungs } : null,
    thesis: record?.playbook === 'override' || record?.playbook === 'reverse' ? thesis : null, week: { pos7, basePos, ret30 } };
}

/** ret30From(daily) — last mid vs the mid ~30 days before it, over loadDaily's { ts, mid } series; null when short. */
export function ret30From(daily) {
  if (!Array.isArray(daily) || daily.length < 2) return null;
  const last = daily[daily.length - 1], then = daily.find(p => p.ts >= last.ts - 30 * 86400);
  return then && then !== last && then.mid > 0 && last.ts - then.ts >= 25 * 86400 ? last.mid / then.mid - 1 : null;
}

/** formatExitCard(x, fmtP, tail) -> lines (no leading indent); tail rides the head line (fill progress) */
export function formatExitCard(x, fmtP, tail = null) {
  const sg = v => (v >= 0 ? '+' : '−') + fmtP(Math.abs(Math.round(v)));
  const r = x.record, p = x.plan, be = `(BE ${fmtP(x.be)})`;
  let head;
  if (p.playbook === 'swing') {
    const s = x.swing, ask = s.ownAsk == null ? null : `your ask @ ${fmtP(s.ownAsk)}${s.under ? ' is under both exits' : ''}`;
    const why = [r.source === 'declared' ? 'declared' : s.ownAsk == null ? 'default' : null, ask].filter(Boolean).join('; ');
    head = `exit: PLAN decides (Swing exit ${r.exitPlan}, ${why}) — ` + (p.due
      ? `day-${p.exit.days} cut due: sell at market @ ${fmtP(p.price)} ${be}` : `list @ ${fmtP(p.price)} ${be} · cut ${p.exit.cutLabel}`);
  } else if (x.inCharge === 'plan') {
    const t = x.thesis || {};
    head = `exit: PLAN decides (declared ${r.playbook}) — list @ ${fmtP(p.price)} ${be}${t.window ? ` in ${t.window}h` : ''}${t.horizon ? ` by ${t.horizon}` : ''}${fin(r.abort) ? ` · abort < ${fmtP(r.abort)}` : ''} (today's rungs are context)`;
  } else head = `exit: TODAY decides — list @ ${fmtP(p.price)} ${be}`;
  const rung = q => `${q.label} ${fmtP(q.price)}${q.reach ? ` ${q.reach.hit}/${q.reach.n}d` : ''}${q.reach?.last24 === true ? ' (last 24h ✓)' : ''}${q.net != null ? ` ${sg(q.net)}/u` : ''}${q.underBe ? ' ⚠ under BE' : ''}${q.cutLabel ? ` · cut ${q.cutLabel}${q.due ? ' (due)' : ''}` : ''}`;
  const lines = [tail ? `${head} · ${tail}` : head];
  if (x.swing && x.swing.rungs.length) {
    const part = x.swing.whole ? '' : ` · covers ${x.swing.covered} of ${x.swing.total} units: today decides`;
    lines.push(`  Swing rungs (rolling days · 5m · ${SWING_PROOF}): ${x.swing.rungs.map(rung).join(' · ')}${part}`);
  }
  lines.push(`  ${p.playbook === 'flip' ? 'rungs' : "today's rungs"} (rolling days · 1h · live record): ${x.rungs.map(rung).join(' · ')}`);
  const w = x.week, bits = [];
  if (w.pos7 != null) bits.push(`live at ${w.pos7}% of the 7d range`);
  if (w.basePos) bits.push(`14d base ${w.basePos.pct}% ${w.basePos.label}`);
  if (fin(w.ret30)) bits.push(`30d ${w.ret30 >= 0 ? '+' : ''}${(w.ret30 * 100).toFixed(1)}% (30d moves partly revert)`);
  if (bits.length) lines.push(`  week: ${bits.join(' · ')} (context, not a forecast)`);
  return lines;
}
