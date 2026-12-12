/* held-exit.mjs — the ONE sell card for a held lot: who decides (a declared plan, or today), one planned
 * price, labelled rungs with 7-day reach and net per unit, and one week-context line. PURE: the caller
 * passes the 1h series and the reads it already holds. Every held surface prints this card; no other
 * "list @" for a held lot. Week context is description only: multi-day reads have not predicted
 * direction (docs/BACKLOG.md), so the card never turns a red ladder green on its own.
 */
import { tax } from '../../../js/money-math.js';
import { windowStats } from '../../../js/windowread.mjs';
import { thesisExpired } from '../thesis/holdthesis.mjs';

export const REACH_DAYS = 7;
const fin = v => Number.isFinite(v);

/** heldExit({ avgCost, be, row, verdictListAt, thesis, planInForce, ts1h, basePos, ret30, nowMs })
 *  -> { inCharge: 'plan'|'today', be, plan: { price, label }, rungs, week, thesis } */
export function heldExit({ avgCost = null, be = null, row = {}, verdictListAt = null, thesis = null, planInForce = false,
  ts1h = null, basePos = null, ret30 = null, nowMs = Date.now() } = {}) {
  // planInForce is the display frame's own test (tripwire set, live above it, in date): never re-derived here.
  const declared = !!(planInForce && thesis && !thesisExpired(thesis, nowMs));
  const st = ts1h && ts1h.length ? windowStats(ts1h, { nights: 14, wStart: 0, wEnd: 0, now: new Date(nowMs) }) : null;
  const week = st ? st.days.slice(-REACH_DAYS) : [];
  const reach = p => (week.length ? { hit: week.filter(([, d]) => d.hi != null && d.hi >= p).length, n: week.length } : null);
  const today = p => (st && st.forming && st.forming.hi != null ? st.forming.hi >= p : null);
  const net = p => (fin(avgCost) ? p - tax(p) - avgCost : null);

  const bandTop = fin(row.optSell) ? row.optSell : null;
  const highs = week.map(([, d]) => d.hi).filter(fin).sort((a, b) => a - b);
  const typical = highs.length ? highs[Math.floor(highs.length / 2)] : null;
  const fallback = declared ? thesis.exitPrice : bandTop != null && be != null && bandTop >= be ? bandTop : be;
  const plan = { price: fin(verdictListAt) ? verdictListAt : fallback, label: declared ? 'plan' : 'today' };

  const cand = [
    [plan.label === 'plan' ? 'plan' : 'list', plan.price],
    ['band top', bandTop],
    ['typical high', typical],
    ['clear now', fin(row.quickSell) ? row.quickSell : null],
  ];
  const rungs = [];
  for (const [label, price] of cand) {
    if (!fin(price)) continue;
    const near = rungs.find(r => Math.abs(r.price - price) <= Math.max(1, price * 0.001));
    if (near) { near.label += ` = ${label}`; continue; }
    rungs.push({ label, price, reach: reach(price), today: today(price), net: net(price), underBe: be != null && price < be });
  }

  const lows = week.map(([, d]) => d.low).filter(fin), his = week.map(([, d]) => d.hi).filter(fin);
  const live = fin(row.quickSell) ? row.quickSell : null;
  const lo = lows.length ? Math.min(...lows) : null, hi = his.length ? Math.max(...his) : null;
  const pos7 = live != null && lo != null && hi != null && hi > lo ? Math.round(((live - lo) / (hi - lo)) * 100) : null;
  return { inCharge: declared ? 'plan' : 'today', be, plan, rungs, week: { pos7, basePos, ret30 }, thesis: declared ? thesis : null };
}

/** ret30From(daily) — last mid vs the mid ~30 days before it, over loadDaily's { ts, mid } series; null when short. */
export function ret30From(daily) {
  if (!Array.isArray(daily) || daily.length < 2) return null;
  const last = daily[daily.length - 1], then = daily.find(p => p.ts >= last.ts - 30 * 86400);
  return then && then !== last && then.mid > 0 && last.ts - then.ts >= 25 * 86400 ? last.mid / then.mid - 1 : null;
}

/** formatHeldExit(x, fmtP, tail) -> lines (no leading indent); tail rides the head line (fill progress) */
export function formatHeldExit(x, fmtP, tail = null) {
  const sg = v => (v >= 0 ? '+' : '−') + fmtP(Math.abs(Math.round(v)));
  const head = x.inCharge === 'plan'
    ? `exit: PLAN decides — list @ ${fmtP(x.plan.price)} (BE ${fmtP(x.be)})${x.thesis.window ? ` in ${x.thesis.window}h` : ''}${x.thesis.horizon ? ` by ${x.thesis.horizon}` : ''}${fin(x.thesis.tripwire) ? ` · abort < ${fmtP(x.thesis.tripwire)}` : ''} (today's rungs are context)`
    : `exit: TODAY decides — list @ ${fmtP(x.plan.price)} (BE ${fmtP(x.be)})`;
  const rung = r => `${r.label} ${fmtP(r.price)}${r.reach ? ` ${r.reach.hit}/${r.reach.n}d` : ''}${r.today === true ? ' (today ✓)' : ''}${r.net != null ? ` ${sg(r.net)}/u` : ''}${r.underBe ? ' ⚠ under BE' : ''}`;
  const lines = [tail ? `${head} · ${tail}` : head, `  rungs: ${x.rungs.map(rung).join(' · ')}`];
  const w = x.week, bits = [];
  if (w.pos7 != null) bits.push(`live at ${w.pos7}% of the 7d range`);
  if (w.basePos) bits.push(`14d base ${w.basePos.pct}% ${w.basePos.label}`);
  if (fin(w.ret30)) bits.push(`30d ${w.ret30 >= 0 ? '+' : ''}${(w.ret30 * 100).toFixed(1)}% (30d moves partly revert)`);
  if (bits.length) lines.push(`  week: ${bits.join(' · ')} (context, not a forecast)`);
  return lines;
}
