/* plan-record.mjs — CRD1 (PLAN-CARDS): one plan record per position, keyed by playbook.
 * Record: { id, playbook, entry, exit, cutTs, abort, declaredTs, source: 'declared'|'inferred', exitPlan? }
 * (gp prices, unix-second times; null when the source does not say). Loaders map hold-thesis.json,
 * bid-thesis.json and reverse-flip-state.json into records READ-ONLY (those stores stay their own writers);
 * the plan store (pipeline/.plan-record.json, gitignored, backed up) holds only declarations with no older
 * home: today a Swing exit (A or B). A Swing exit is not a hold thesis: a hold-thesis entry activates the
 * thesis frame, which decides the exit card ahead of the Swing plan. Pure core; loadPlanRecords is the IO loader. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadHoldThesis, pruneHoldThesis, parseHorizonDate } from './holdthesis.mjs';
import { loadBidThesis, pruneBidThesis, BID_THESIS_TTL_DAYS } from './bidthesis.mjs';
import { loadReverseFlip, pruneReverseFlip, REVERSE_FLIP_TTL_DAYS } from './reverseflipstate.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..', '..', '..');
export const PLAN_RECORD_PATH = path.join(ROOT, 'pipeline', '.plan-record.json');
export const PLAYBOOKS = ['flip', 'swing', 'reverse', 'override'];
export const EXIT_PLANS = ['A', 'B'];
export const PLAN_RECORD_TTL_DAYS = 30;
const DAY = 86400;
const SWING_ENTRY_WINDOW_S = DAY;   // a Swing lot is bought within 24h of its pick (matchStrategyLots)

const num = v => (Number.isFinite(v) ? v : null);

/* The one constructor: every record carries a known playbook; anything else is null. PURE. */
export function makeRecord({ id, playbook, entry = null, exit = null, cutTs = null, abort = null, declaredTs = null, source, exitPlan, ...extra }) {
  if (id == null || !PLAYBOOKS.includes(playbook) || (source !== 'declared' && source !== 'inferred')) return null;
  const rec = { id: Number(id), playbook, entry: num(entry), exit: num(exit), cutTs: num(cutTs), abort: num(abort), declaredTs: num(declaredTs), source, ...extra };
  if (playbook === 'swing' && EXIT_PLANS.includes(exitPlan)) rec.exitPlan = exitPlan;
  return rec;
}

/* Error text for a plan declaration, or null. Only Swing declares here; the others keep their own CLIs. PURE. */
export function planDeclError({ playbook, exitPlan }) {
  if (playbook !== 'swing') return `--playbook must be swing (got "${playbook}"): a hold plan is \`set --path\`, a deep bid is \`bid\`, a reverse flip is declare-reverse-flip.mjs`;
  if (!EXIT_PLANS.includes(exitPlan)) return `--exit-plan must be A or B (got "${exitPlan}")`;
  return null;
}

const nextLocalMidnight = d => new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime() / 1000;

/* A hold-thesis entry is a declared override (reverse when it carries the reverseFlip marker); its date horizon
 * lapses at the end of that local day (thesisExpired). PURE. */
export const fromHoldThesis = e => makeRecord({
  id: e.id, playbook: e.reverseFlip === true ? 'reverse' : 'override', exit: e.exitPrice, abort: e.tripwire,
  cutTs: parseHorizonDate(e.horizon) ? nextLocalMidnight(parseHorizonDate(e.horizon)) : null, declaredTs: e.ts, source: 'declared',
});

/* A declared deep/long bid: an override with no stored price, lapsing at its TTL. PURE. */
export const fromBidThesis = e => makeRecord({
  id: e.id, playbook: 'override', declaredTs: e.ts, cutTs: e.ts != null ? e.ts + BID_THESIS_TTL_DAYS * DAY : null,
  source: 'declared', side: e.side || 'buy',
});

/* A reverse-flip cycle: the rebuy is the entry, BE-rebuy the abort (a rebuy above it loses). PURE. */
export const fromReverseFlip = e => makeRecord({
  id: e.id, playbook: 'reverse', entry: e.rebuyBidPrice, abort: e.beRebuy, declaredTs: e.declaredTs,
  cutTs: e.declaredTs != null ? e.declaredTs + REVERSE_FLIP_TTL_DAYS * DAY : null, source: 'declared', state: e.state ?? null,
});

/* A Swing lot's record from strategy-lane's lanePlan: declared when its exit came from a declaration. PURE. */
export const swingRecord = (lot, plan) => makeRecord({
  id: lot.itemId, playbook: 'swing', entry: lot.buyEach, exit: plan.listAt, cutTs: plan[plan.chosen].cutTs,
  declaredTs: plan.declared ? plan.declaredTs : null, source: plan.declared ? 'declared' : 'inferred', exitPlan: plan.chosen,
});

/* The declared Swing exit that governs a lot: the newest swing declaration for its item made after the buy or at most
 * 24h before it (a Swing bid lives 24h), so an earlier holding's declaration never carries over. PURE. */
export function declaredSwingExit(records, itemId, buyTs) {
  const hit = (records || []).filter(r => r && r.playbook === 'swing' && r.source === 'declared' && r.id === itemId
    && EXIT_PLANS.includes(r.exitPlan) && buyTs != null && r.declaredTs != null && r.declaredTs >= buyTs - SWING_ENTRY_WINDOW_S)
    .sort((a, b) => b.declaredTs - a.declaredTs)[0];
  return hit ? { exitPlan: hit.exitPlan, declaredTs: hit.declaredTs } : null;
}

/* The declared override that decides an item's entry card (CRD3): the newest override for the item still in date with its
 * abort unbroken (live at or above it). A bid declaration (bid-thesis, side buy) always counts; a hold thesis only while
 * nothing is held, since on a held item it is the exit's plan. PURE. */
export function entryOverride(records, itemId, { nowSec, live = null, held = false } = {}) {
  return (records || []).filter(r => r && r.id === itemId && r.playbook === 'override' && r.source === 'declared'
    && (r.side == null ? !held : r.side === 'buy') && (r.cutTs == null || nowSec < r.cutTs)
    && !(Number.isFinite(r.abort) && Number.isFinite(live) && live < r.abort))
    .sort((a, b) => (b.declaredTs ?? 0) - (a.declaredTs ?? 0))[0] ?? null;
}

/* Plan store (declarations only). Degrades to [] like the other stores; writes pretty with a trailing newline. */
export function loadPlanStore(p = PLAN_RECORD_PATH) {
  try { const o = JSON.parse(fs.readFileSync(p, 'utf8')); return Array.isArray(o) ? o.map(r => (r && typeof r === 'object' ? makeRecord(r) : null)).filter(Boolean) : []; }
  catch { return []; }
}
export function savePlanStore(p, store) {
  try { fs.writeFileSync(p, JSON.stringify(store || [], null, 2) + '\n'); return true; } catch { return false; }
}
/* Replace the id's record for the same playbook, else append. PURE. */
export function upsertPlanRecord(store, rec, now = Math.floor(Date.now() / 1000)) {
  const r = makeRecord({ ...rec, source: 'declared', declaredTs: now });
  if (!r) return store || [];
  return [...(store || []).filter(e => !(e && e.id === r.id && e.playbook === r.playbook)), r];
}
export const clearPlanRecord = (store, id, playbook = null) => (store || []).filter(e => !(e && e.id === id && (playbook == null || e.playbook === playbook)));
export function prunePlanStore(store, now = Math.floor(Date.now() / 1000), ttlDays = PLAN_RECORD_TTL_DAYS) {
  return (store || []).filter(e => e && e.id != null && e.declaredTs != null && e.declaredTs >= now - ttlDays * DAY);
}

/* Every declared record: the three legacy stores (each pruned by its own TTL, never written) plus the plan store. */
export function loadPlanRecords({ holdPath = path.join(ROOT, 'hold-thesis.json'), bidPath = path.join(ROOT, 'bid-thesis.json'),
  reversePath = path.join(ROOT, 'reverse-flip-state.json'), planPath = PLAN_RECORD_PATH } = {}, nowSec = Math.floor(Date.now() / 1000)) {
  return [
    ...pruneHoldThesis(loadHoldThesis(holdPath), nowSec).map(fromHoldThesis),
    ...pruneBidThesis(loadBidThesis(bidPath), nowSec).map(fromBidThesis),
    ...pruneReverseFlip(loadReverseFlip(reversePath), nowSec).map(fromReverseFlip),
    ...prunePlanStore(loadPlanStore(planPath), nowSec),
  ].filter(Boolean);
}
