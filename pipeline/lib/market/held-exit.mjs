/* held-exit.mjs — the card module (PLAN-CARDS): the entry card (CRD3, below; a sold keep's rebuy, CRD4) and the exit card (CRD2).
 * The exit card is the ONE sell card for a held lot on watch and `quote --positions`.
 * Who decides comes from the lot's plan record: a declared override in force (the frame's planInForce, in date), else a
 * Swing lot's record (swingRecord: exit A or B, declared or inferred), else TODAY (the Flip playbook). Rungs are grouped
 * by playbook, each group naming its grain and proof; reach is N of 7 ROLLING 24h days, the last ending now (Ben
 * 2026-12-11: "today" means the last 24 hours, not the calendar day). Swing rungs come from strategy-lane.mjs on 5m;
 * Flip rungs from the 1h series. Week context is description only: multi-day reads have not predicted direction
 * (docs/BACKLOG.md), so the card never turns a red ladder green on its own. PURE, apart from entryCardFor (reads the
 * archive handle it is given) and loadScanDigest (reads the saved scan report).
 */
import { tax } from '../../../js/money-math.js';
import { breakEven, isBigTicketUnit } from '../../../js/quotecore.js';
import { termStructure, basePosition } from '../../../js/termstructure.mjs';
import { rollingBlocks, priceCardFor, levelDepth, recent5m, CARD_MIN_ROI, BAND_MIN_ROI_PCT } from './levelvol.mjs';
import { fromHoldThesis, entryOverride } from '../thesis/plan-record.mjs';
import { SHORT_MAX_AGE_DAYS } from '../reconstruct/reconstruct.mjs';
import { zoneText } from '../signal/context-block.mjs';
import { digestRowsOf, ageMin, STALE_MIN } from '../render/last-report-rows.mjs';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const SCAN_REPORT = fileURLToPath(new URL('../../.cache/last-report/screen.json', import.meta.url));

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

/* ---- Entry card (CRD3): the ONE buy card for a candidate or a resting bid on watch and quote. Who decides: a declared
 * override in force (plan-record entryOverride) prints its price as the plan with no rungs (a deep bid is a declaration,
 * never a rung: OVERRIDE_EVIDENCE); a Swing bid follows the Swing rule (24h low on 5m, exit B by default) and carries the
 * rule's note (re-set, past 24h life, stand-aside cancel); otherwise TODAY decides at the first Flip rung. Flip rungs:
 * card (the scan's saved card while fresh, else a limit-sized priceCardFor), band low, typical low (median rolling-day low), buy now; each
 * with its paired exit, net per unit there and its touch reach (N of 7 rolling days whose low reached it). PURE. A resting
 * bid's own touch count is the window line's, not repeated here. */
export const OVERRIDE_EVIDENCE = 'measured worse: deep bids completed 31% vs 58% in the band; wider anchors (7d low, 21d hold) failed the null; deeper entries than the 24h low earned less; the band rest-day pair lost to Swing 17 of 18; single-item stacks past ~150m unrepeatable';

/** touchOn(days, p) -> { hit, n, last24 }: rolling days whose low reached p, of the days with a print; null when none. */
export function touchOn(days, p) {
  const seen = (days || []).filter(d => d.low != null), last = days?.at(-1);
  return seen.length && fin(p) ? { hit: seen.filter(d => d.low <= p).length, n: seen.length, last24: last && last.low != null ? last.low <= p : null } : null;
}

const midOf = xs => { const s = xs.filter(fin).sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null; };
const netAt = (p, x) => (fin(p) && fin(x) ? x - tax(x) - p : null);

/** entryCard({ bid, row, ts1h, card, swing, override, depth, zone, reverse, nowMs })
 *  bid: the resting offer { price } or null (a candidate). card: { bid, ask, size, src: 'scan' (with ageMin) | 'limit' } or null.
 *  swing: strategy-lane's entry provider ({ swingBid, rung: { price, reach }, exits: { A, B }, note }) or null.
 *  override: a declared override record in force, or null. depth (big ticket only) and zone feed the override's lines.
 *  reverse: a sold keep's Reverse plan (plan-record reversePlans), or null; it decides ahead of everything else.
 *  -> { inCharge: 'plan'|'today', playbook: 'reverse'|'override'|'swing'|'flip', plan, bid, rungs, swing, override, depth, zone } */
export function entryCard({ bid = null, row = {}, ts1h = null, card = null, swing = null, override = null, depth = null, zone = null, reverse = null, nowMs = Date.now() } = {}) {
  const days = ts1h && ts1h.length ? rollingDays(ts1h, nowMs) : [];
  const own = bid && fin(bid.price) ? { price: bid.price } : null;
  if (reverse) return reverseCard(reverse, own, row, days, nowMs);
  if (override) {
    const price = fin(override.entry) ? override.entry : own ? own.price : null;
    return { inCharge: 'plan', playbook: 'override', plan: { price, exit: fin(override.exit) ? override.exit : null }, bid: own, rungs: [], swing: null, override, depth, zone };
  }
  const bandTop = fin(row.optSell) ? row.optSell : null;
  const cand = [
    card && fin(card.bid) ? { label: card.src === 'scan' ? `the scan's card (${card.ageMin}m ago)` : 'limit-sized card', src: card.src === 'scan' ? 'scan' : 'limit', price: card.bid, exit: card.ask, exitLabel: 'card ask', size: card.size } : null,
    { label: 'band low', price: row.optBuy, exit: bandTop, exitLabel: 'band top' },
    { label: 'typical low', price: midOf(days.map(d => d.low)), exit: midOf(days.map(d => d.hi)), exitLabel: 'typical high' },
    { label: 'buy now', price: row.quickBuy, exit: bandTop, exitLabel: 'band top' },
  ].filter(c => c && fin(c.price));
  const rungs = [];
  for (const c of cand) {
    const near = rungs.find(r => Math.abs(r.price - c.price) <= Math.max(1, c.price * 0.001));
    if (near) { near.label += ` = ${c.label}`; continue; }
    const net = netAt(c.price, c.exit);
    rungs.push({ ...c, exit: fin(c.exit) ? c.exit : null, reach: touchOn(days, c.price), net, underBe: net != null && net <= 0 });
  }
  const low = swing?.rung && fin(swing.rung.price) ? swing.rung.price : null;
  const sw = swing ? { ...swing, exitRungs: low == null ? [] : ['B', 'A'].map(w => swing.exits?.[w]).filter(E => E && fin(E.listAt))
    .map(E => ({ which: E.which, listAt: E.listAt, net: netAt(low, E.listAt) })) } : null;
  if (sw?.swingBid) {
    return { inCharge: 'plan', playbook: 'swing', plan: { price: low, exit: sw.exitRungs.find(e => e.which === 'B')?.listAt ?? null }, bid: own, rungs, swing: sw, override: null, depth, zone };
  }
  const first = rungs[0] ?? null;
  return { inCharge: 'today', playbook: 'flip', plan: first && { price: first.price, exit: first.exit, label: first.label, size: first.size ?? null, net: first.net },
    bid: own, rungs, swing: sw, override: null, depth, zone };
}

/* CRD4: a sold keep's rebuy (plan-record reversePlans). Its plan is declared (a reverse-flip cycle, or a short a hold thesis
 * marks) or inferred (an undeclared short, settling at break-even on settleTs). Rungs: band low, typical low, buy now, each
 * with gp kept per unit = BE-rebuy − rung (⚠ over BE-rebuy when negative; a rebuy at BE-rebuy keeps 0 and loses nothing, and
 * reconstruct closes a short at or below it). Inform-only: facts, no timing. Proof: pending EPL2c. The card also carries
 * days pending and whether an inferred short's settle date has already passed (a REVIVEd or not-yet-synced short). */
const REVERSE_PROOF = 'pending EPL2c';
const keptAt = (be, p) => (fin(be) && fin(p) ? be - p : null);
function reverseCard(reverse, own, row, days, nowMs) {
  const be = reverse.beRebuy, rungs = [];
  for (const c of [{ label: 'band low', price: row.optBuy }, { label: 'typical low', price: midOf(days.map(d => d.low)) }, { label: 'buy now', price: row.quickBuy }]) {
    if (!fin(c.price)) continue;
    const near = rungs.find(r => Math.abs(r.price - c.price) <= Math.max(1, c.price * 0.001));
    if (near) { near.label += ` = ${c.label}`; continue; }
    const kept = keptAt(be, c.price);
    rungs.push({ ...c, reach: touchOn(days, c.price), kept, overBe: kept != null && kept < 0 });
  }
  const price = fin(reverse.rebuyBidPrice) ? reverse.rebuyBidPrice : null, since = reverse.soldTs ?? reverse.declaredTs ?? null;
  return { inCharge: reverse.source === 'declared' ? 'plan' : 'today', playbook: 'reverse', plan: { price, kept: keptAt(be, price) },
    bid: own && { ...own, kept: keptAt(be, own.price) }, rungs, reverse, swing: null, override: null, depth: null, zone: null,
    pendingDays: since != null ? (nowMs / 1000 - since) / 86400 : null, settlePast: reverse.settleTs != null && reverse.settleTs <= nowMs / 1000 };
}

const pad2 = n => String(n).padStart(2, '0');
const localDay = ts => { const d = new Date(ts * 1000); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };
const gpFull = n => Math.round(n).toLocaleString('en-US');

/** formatEntryCard(x, fmtP) -> lines (no leading indent) */
export function formatEntryCard(x, fmtP) {
  const sg = v => (v >= 0 ? '+' : '−') + fmtP(Math.abs(Math.round(v)));
  const p = x.plan, be = v => (fin(v) ? ` (BE ${fmtP(breakEven(v))})` : '');
  const reach = r => (r ? ` ${r.hit}/${r.n}d${r.last24 === true ? ' (last 24h ✓)' : ''}` : '');
  const yours = x.bid ? ` · your bid @ ${fmtP(x.bid.price)}` : '';
  const lines = [];
  if (x.playbook === 'reverse') {
    const r = x.reverse, kept = q => (r.realisedFlipTs != null ? '' : keptTxt(q.kept, fmtP));   // a flagged cycle's BE-rebuy is suspect: no kept figures
    lines.push(`rebuy: ${x.inCharge === 'plan' ? 'PLAN decides (Reverse, declared)' : 'TODAY decides (undeclared sold keep)'} — ${reverseFacts(x, fmtP)}${otherLeg(r, fmtP)}${flipFlag(r)}`
      + (r.source === 'declared' ? (fin(p.price) ? ` · declared rebuy bid @ ${fmtP(p.price)}${kept(p)}` : ' · no declared rebuy price') : '')
      + (x.bid ? ` · your bid @ ${fmtP(x.bid.price)}${kept(x.bid)}` : ''));
    lines.push(`  Reverse rungs (rolling days · 1h · ${REVERSE_PROOF}; ${r.realisedFlipTs != null ? 'kept withheld until the cycle is checked' : 'kept = BE-rebuy − rung'}): ${x.rungs.length ? x.rungs.map(q => `${q.label} ${fmtP(q.price)}${reach(q.reach)}${kept(q)}`).join(' · ') : 'no live read'}`);
    return lines;
  }
  if (x.playbook === 'override') {
    const o = x.override, t = [];
    if (o.cutTs != null) t.push(`until ${localDay(o.cutTs)}`);
    if (fin(o.abort)) t.push(`abort < ${fmtP(o.abort)}`);
    lines.push(`entry: PLAN decides (declared override) — bid @ ${fin(p.price) ? fmtP(p.price) + be(p.price) : '— (no resting bid)'}`
      + (p.exit != null ? ` → list @ ${fmtP(p.exit)}${fin(p.price) ? ` ${sg(netAt(p.price, p.exit))}/u` : ''}` : ' → exit: the exit card decides on fill')
      + (t.length ? ` · ${t.join(' · ')}` : '') + ' · no rungs (a declared price is not a rung)');
    if (x.depth?.perDay) lines.push(`  depth (5m, big ticket): units at or under ${fmtP(p.price)} per rolling day ${x.depth.perDay.map(v => (v == null ? '—' : gpFull(v))).join('→')}${x.depth.fading ? ' (fading)' : ''}`);
    if (x.zone) lines.push(`  ${zoneText(x.zone)}`);
    lines.push(`  evidence: ${OVERRIDE_EVIDENCE}`);
    return lines;
  }
  if (x.playbook === 'swing') {
    lines.push(`entry: PLAN decides (Swing bid) — ${fin(p.price) ? `24h low @ ${fmtP(p.price)}${be(p.price)}${p.exit != null ? ` → exit B list @ ${fmtP(p.exit)}` : ''}` : 'no 24h low read'}${yours}`);
  } else if (p) {
    lines.push(`entry: TODAY decides — ${p.label}${p.size ? ` ×${p.size}` : ''} @ ${fmtP(p.price)}${be(p.price)}${p.exit != null ? ` → list @ ${fmtP(p.exit)} ${sg(p.net)}/u` : ''}${yours}`);
  } else lines.push(`entry: TODAY decides — no priceable rung${yours}`);
  const s = x.swing;
  if (s && (s.exitRungs.length || s.note)) {
    const parts = s.exitRungs.length ? [`24h low ${fmtP(s.rung.price)}${reach(s.rung.reach)} → ${s.exitRungs.map(e => `exit ${e.which}${e.which === 'B' ? ' (default)' : ''} ${fmtP(e.listAt)} ${sg(e.net)}/u${e.net <= 0 ? ' ⚠ no margin' : ''}`).join(' · ')}`] : [];
    if (s.note) parts.push(`${s.swingBid ? 'your bid: ' : ''}${s.note}`);
    lines.push(`  Swing rung (rolling days · 5m · ${SWING_PROOF}): ${parts.join(' · ')}`);
  }
  if (x.rungs.length) {
    const rung = q => `${q.label}${q.size ? ` ×${q.size}` : ''} ${fmtP(q.price)}${reach(q.reach)}${q.exit != null ? ` → ${q.exitLabel} ${fmtP(q.exit)} ${sg(q.net)}/u` : ''}${q.underBe ? ' ⚠ no margin' : ''}`;
    const src = x.rungs.find(q => q.src)?.src;
    const why = src === 'scan' ? "; the scan's card: its saved digest, verbatim" : src === 'limit' ? "; limit-sized card: the scan's rule on 5m, sized to the units left, not capital" : '';
    lines.push(`  ${x.playbook === 'flip' ? 'Flip rungs' : "today's Flip rungs"} (rolling days · 1h · live record${why}): ${x.rungs.map(rung).join(' · ')}`);
  }
  return lines;
}

/** reverseTag(plan) -> a sold keep's bracket tag: the cycle state, or whether a positions.json short is declared. */
export const reverseTag = k => (k?.short ? (k.source === 'inferred' ? 'undeclared short' : 'declared short') : k?.state ?? 'sold');
const keptTxt = (k, fmtP) => (k != null ? ` ${k >= 0 ? '+' : '−'}${fmtP(Math.abs(Math.round(k)))}/u kept${k < 0 ? ' ⚠ over BE-rebuy' : ''}` : '');
/* A sold keep's facts: qty and sale, BE-rebuy (soldOnly: the one-line note's part), then an inferred short's settle date, never a past one. */
const soldFacts = r => fmtP => `sold ×${r.soldQty ?? '?'} @ ${fin(r.soldEach) ? fmtP(r.soldEach) : '—'} · BE-rebuy <${fin(r.beRebuy) ? fmtP(r.beRebuy) : '—'}`;
const reverseFacts = (x, fmtP) => soldFacts(x.reverse)(fmtP)
  + (x.reverse.settleTs == null ? '' : x.settlePast ? ` · past the ${SHORT_MAX_AGE_DAYS}d settle (revived or not yet synced)` : ` · settles at break-even ${localDay(x.reverse.settleTs)}`);
/* The stale declared cycle a fresher short displaced (plan-record reversePlans), and the mis-declared-cycle flag. */
const otherLeg = (r, fmtP) => (r.other ? ` · also a declared cycle sold ×${r.other.soldQty ?? '?'} @ ${fin(r.other.soldEach) ? fmtP(r.other.soldEach) : '—'}${r.other.soldTs != null ? ` on ${localDay(r.other.soldTs)}` : ''}` : '');
const flipFlag = r => (r.realisedFlipTs != null ? ` · ⚠ sale already realised as a flip ${localDay(r.realisedFlipTs)}: check the cycle` : '');

/** entryNote(name, x, fmtP) -> one line for watch --brief and quiet, or null: the Swing rule's note on a resting Swing bid
 *  (quote --positions too), or a sold keep's facts (sale, BE-rebuy, days pending, the mis-declared flag): no rung, no kept
 *  figure, since this line prints every loop pass and a pending cycle carries what it is, never a prompt. */
export function entryNote(name, x, fmtP = gpFull) {
  if (x?.playbook === 'reverse') {
    return `${name} sold keep: ${soldFacts(x.reverse)(fmtP)}${x.pendingDays != null ? ` · pending ${x.pendingDays.toFixed(1)}d` : ''}${flipFlag(x.reverse)}`;
  }
  return x?.swing?.swingBid && x.swing.note && x.bid ? `${name} bid @ ${gpFull(x.bid.price)}: ${x.swing.note}` : null;
}

/** entryCardFor(ctx, it) -> the entry card for one offer or candidate, its inputs gathered the same way on watch and quote.
 *  ctx: { archive, events, records, nowMs }; it: { itemId, row, ts1h, ts5m, bid: { price, remaining } | null, limitLeft,
 *  held, swing (strategy-lane laneEntryFor), zone (zoneAt for the bid price), reverse (the item's sold keep, which skips
 *  the card and override reads) }; ctx.scan: loadScanDigest(). The card is
 *  the scan's own card row verbatim while the digest is at most STALE_MIN old; else priceCardFor sized to the bid's
 *  unfilled units or the limit left, ROI bar CARD_MIN_ROI for an item in the saved churn rows, else the band default. */
export function entryCardFor({ archive = null, events = [], records = [], nowMs = Date.now(), scan = null }, { itemId, row = {}, ts1h = null, ts5m = null, bid = null, limitLeft = null, held = false, swing = null, zone = null, reverse = null }) {
  if (reverse) return entryCard({ bid: bid && { price: bid.price }, row, ts1h, reverse, nowMs });
  const endSec = Math.floor(nowMs / 300000) * 300;
  const override = entryOverride(records, itemId, { nowSec: nowMs / 1000, live: row.quickBuy ?? null, held });
  const price = bid?.price ?? override?.entry ?? null, ref = row.quickBuy ?? row.optBuy ?? price;
  const sc = scanCardOf(scan, itemId, nowMs);
  let card = null;
  if (!override && fin(ref)) {
    if (sc.card && !sc.card.stale) card = { ...sc.card, src: 'scan' };
    else {
      const c = priceCardFor({ archive, live5m: ts5m ?? [], events, itemId, endSec, capUnits: bid ? bid.remaining : limitLeft,
        minRoi: sc.churn ? CARD_MIN_ROI : BAND_MIN_ROI_PCT / 100 }).card;
      card = c && { bid: c.bid, ask: c.ask, size: c.size, src: 'limit' };
    }
  }
  const depth = override && fin(price) && isBigTicketUnit(price) ? levelDepth(recent5m(archive, itemId, ts5m, { nowMs }), { side: 'bid', level: price, endSec }) : null;
  return entryCard({ bid: bid && { price: bid.price }, row, ts1h, card, swing, override, depth, zone: override ? zone : null, nowMs });
}

/** loadScanDigest(file) -> { generatedAt, rows } from the saved scan report (read-only), or null. */
export function loadScanDigest(file = SCAN_REPORT) {
  try { const p = JSON.parse(readFileSync(file, 'utf8')), rows = digestRowsOf(p); return rows ? { generatedAt: p.generatedAt, rows } : null; } catch { return null; }
}

/** scanCardOf(digest, itemId, nowMs) -> { churn, card: { bid, ask, size, ageMin, stale } | null }: the item's saved verify-PASS card row
 *  (stale past STALE_MIN, read-rows' rule) and whether the scan rated it in churn. */
export function scanCardOf(digest, itemId, nowMs = Date.now()) {
  const rows = (digest?.rows || []).filter(r => r && r.itemId === itemId);
  const r = rows.find(x => x.verify === 'PASS' && x.card && x.card !== 'none' && fin(x.bid) && fin(x.ask) && fin(x.cardSize)), age = ageMin(digest?.generatedAt, nowMs);
  return { churn: rows.some(x => x.mode === 'churn'),
    card: r ? { bid: r.bid, ask: r.ask, size: r.cardSize, ageMin: age, stale: age == null || age > STALE_MIN } : null };
}
