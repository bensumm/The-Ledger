#!/usr/bin/env node
// @does Emits market alert events as JSON lines
/**
 * trigger-alerts.mjs — the PUSH-NOTIFICATION TRIGGER ENGINE (PLAN chunk N1, design-first).
 *
 * DELIVERY-AGNOSTIC by design. This script only DETECTS market events worth a buzz and
 * EMITS them as structured JSON lines (plus a human-readable line) on stdout. It NEVER
 * sends a notification itself — the scheduled Claude Code background session (delivery
 * option (a), see pipeline/MONITORING.md "Push notifications") runs `node pipeline/commands/trigger-alerts.mjs`
 * and calls ITS OWN PushNotification tool on this output. That keeps zero new infra in the
 * repo while the delivery mechanism is trialed live.
 *
 * Three trigger classes (spec'd in MONITORING.md):
 *   1. POSITION — a held position's verdict escalates to CUT / CUT-CANDIDATE, or Momentum
 *      hits ↓↓ (a strong 2h breakdown) on a held item. Verdict comes from the SHARED
 *      momVerdict() gate tree in js/quotecore.js (quote-items --positions adds askFilling, conviction and
 *      BT22's own-print reads, which this script lacks), never re-implemented here.
 *   2. FILL — a resting GE offer filled/completed (read from the exchange log via offers.mjs,
 *      the same source monitor-offers.mjs uses).
 *   3. PRICE — a live price crosses an explicit named alert ("tell me if X breaks Y"), read
 *      from the tracked repo-root alerts.json.
 *
 * TRANSITION-ONLY: every class fires on a STATE CHANGE vs the last run, never on a level.
 * Last-run state lives in a small gitignored file (.alerts-state.json); the first run seeds
 * it and emits nothing new, a second run with an unchanged market emits nothing at all, and
 * only a genuine transition (a new verdict, a new fill, a fresh price cross) prints a line.
 *
 * Quiet hours (S2 posture clock, 22:00–06:00 local via isOvernightNow) SUPPRESS position and
 * price alerts so the phone doesn't buzz overnight — but a suppressed transition is NOT
 * committed to state, so it re-surfaces (fires once) at the first run after 06:00. FILLS are
 * exempt from quiet hours: a completed trade always notifies.
 *
 * Read-only w.r.t. trade data: never touches positions.json / fills.json / the exchange log
 * except to READ. The only file it writes is its own gitignored state file.
 *
 * Usage:  node pipeline/commands/trigger-alerts.mjs            # detect + emit transitions
 *         node pipeline/commands/trigger-alerts.mjs --dry-run  # detect + emit WITHOUT updating the state file
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { computeQuote, momVerdict, breakEven, grossFromNet, isOvernightNow, MOM_STRONG_PCT } from '../../js/quotecore.js';
import { fmtP } from '../../js/money-format.js';
import { loadMapping, loadGuide, fetchLatest, fetchItemInputs, sleep } from '../lib/market/marketfetch.mjs';
import { readOpenPositions } from '../lib/reconstruct/positions.mjs';
import { readExchangeLog } from '../lib/reconstruct/offers.mjs';
import { ownFillRow } from '../lib/thesis/ownfill.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const POSITIONS = path.join(HERE, '..', '..', 'positions.json');
const FILLS = path.join(HERE, '..', '..', 'fills.json');
const ALERTS = path.join(HERE, '..', '..', 'alerts.json');          // TRACKED — named price alerts, edited in sessions
const STATE_FILE = path.join(HERE, '..', '.cache', '.alerts-state.json'); // GITIGNORED (pipeline/.cache/, OR2) — last-run state

const DRY_RUN = process.argv.includes('--dry-run');

/* ---- Named dedupe / cooldown constants (tune here, never inline) --------------------------
 * ALERT_COOLDOWN_MIN — a POSITION or PRICE alert for the same (class, item) won't re-fire
 *   within this window even if the state keeps oscillating (anti-flap). A genuine NEW
 *   transition is still required; the cooldown just throttles a chattering signal.
 * FILL_WINDOW_MIN    — how far back each run scans the exchange log for terminal fill events.
 * FILL_DEDUPE_TTL_MIN— how long a fired fill-event key is remembered so a still-in-window
 *   terminal line isn't re-alerted on the next run (must exceed FILL_WINDOW_MIN with margin).
 */
export const ALERT_COOLDOWN_MIN = 60;
export const FILL_WINDOW_MIN = 60;
export const FILL_DEDUPE_TTL_MIN = 720;   // 12h

/* Quiet-hours contract (N1), as one pure named rule (TD2.3 — testable):
 * during quiet hours (S2 posture clock, 22:00–06:00 local via isOvernightNow) POSITION and
 * PRICE transitions are suppressed so the phone doesn't buzz overnight, but FILLS are EXEMPT —
 * a completed trade always notifies. `quiet` is the boolean from isOvernightNow(). */
export const QUIET_EXEMPT_CLASSES = new Set(['fill']);
export function quietSuppresses(cls, quiet) { return !!quiet && !QUIET_EXEMPT_CLASSES.has(cls); }

const now = Date.now();
const nowIso = new Date(now).toISOString();
const minsSince = ms => (now - ms) / 60000;

/* ---- state I/O ---------------------------------------------------------------------------- */
function loadState() {
  try { return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')); }
  catch { return { version: 1, held: {}, fills: {}, price: {} }; }
}
function saveState(st) {
  if (DRY_RUN) return;
  st.version = 1; st.updatedAt = nowIso;
  try { fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true }); fs.writeFileSync(STATE_FILE, JSON.stringify(st, null, 0)); }
  catch (e) { console.error('! could not write alert state: ' + (e && e.message || e)); }
}

/* ---- emit: one JSON line + one human line per alert, ONLY on a transition ----------------- */
const emitted = [];
function emit(obj, human) {
  emitted.push({ obj, human });
  console.log(JSON.stringify({ type: 'alert', ts: nowIso, ...obj }));
  console.log('ALERT [' + obj.class + '] ' + human);
}

/* ==========================================================================================
 * CLASS 1 — POSITION verdict escalation / strong breakdown
 * ========================================================================================== */
// Returns the alertable signal for a held row, or null. `sig` is the transition key stored in
// state; a change in sig (and cooldown clear) is what fires. Verdict text is sourced from the
// shared momVerdict() so it can't drift from the app / quote-items.mjs.
// `lotCtx` carries Gate D's V3 softenings; without it a fresh fill or a filling ask escalates to
// CUT-CANDIDATE and pushes a spurious alert. askFilling is unavailable here (this loop reads
// positions.json, never the live offer book) so it stays false — same as before; buyTs is not.
export function positionSignal(row, be, lotValue, ts5m, lotCtx) {
  const mv = momVerdict(row, be, lotValue, ts5m, undefined, lotCtx);
  const strongDown = row.mom === 'breakdown' && (row.momPct || 0) >= MOM_STRONG_PCT;
  const underwater = be != null && row.quickSell != null && row.quickSell < be;
  // (a) momVerdict escalated to a CUT-class decision (CUT or CUT-CANDIDATE both carry action CUT)
  if (mv && mv.action === 'CUT') {
    return { sig: mv.verdict + (strongDown ? '+↓↓' : ''), verdict: mv.verdict, why: mv.why, mom: strongDown ? '↓↓' : null };
  }
  // (b) falling regime + underwater with a clean/na mom (momVerdict returns null here) — this is
  // the CUT quote-items.mjs --positions prints from its falling branch; surface it as a push too.
  if (!mv && row.falling && underwater && row.reliable !== false) {
    return { sig: 'CUT-FALLING', verdict: 'CUT', why: 'falling regime & underwater — free capital (0.20.0 clear rule).', mom: null };
  }
  // (c) strong 2h breakdown (↓↓) on a held lot is itself a trigger even before the verdict flips
  if (strongDown && row.reliable !== false) {
    return { sig: '↓↓' + (mv ? '+' + mv.verdict : ''), verdict: mv ? mv.verdict : 'HOLD', why: 'live 2h strong breakdown (↓↓) on a held lot — the live sell has pushed >' + Math.round(MOM_STRONG_PCT * 100) + '% below its own 2h floor.', mom: '↓↓' };
  }
  return null;
}

async function runPositions(st) {
  // open lots grouped by itemId at weighted-avg cost — the shared reader (same view as
  // quote-items.mjs --positions / watch-positions.mjs); positions.json is read-only here.
  const { err, groups } = readOpenPositions(POSITIONS, { fillsPath: FILLS });
  if (err) { console.error('! cannot read positions.json — skipping position alerts'); return; }
  if (!groups.length) return;
  const map = await loadMapping();
  const guide = await loadGuide();
  const quiet = isOvernightNow();
  const seen = new Set();
  for (const { itemId, qty, cost, avgCost, buyTs, fillTs, lots } of groups) {
    seen.add(String(itemId));
    const name = map.byId[itemId]?.name || ('#' + itemId);
    const be = breakEven(avgCost);
    const inp = await fetchItemInputs(itemId);
    const row = ownFillRow(computeQuote({ ...inp, guide: guide[itemId] ?? null, limit: map.byId[itemId]?.limit ?? null, held: true, asked: true }), lots);
    const s = positionSignal(row, be, cost, inp.ts5m, { buyTs: fillTs ?? buyTs ?? null, askFilling: false });
    const prev = st.held[String(itemId)] || null;
    if (!s) { st.held[String(itemId)] = { sig: null }; continue; }   // no longer alerting → clear baseline
    const transitioned = !prev || prev.sig !== s.sig;
    const cooldownOk = !prev || !prev.alertedAt || minsSince(prev.alertedAt) >= ALERT_COOLDOWN_MIN;
    if (transitioned && cooldownOk) {
      if (quietSuppresses('position', quiet)) { /* suppressed overnight: DO NOT commit — leave prev so it re-fires after 06:00 */ continue; }
      emit(
        { class: 'position', itemId, item: name, qty, verdict: s.verdict, mom: s.mom, instabuy: row.quickSell, breakEven: be, why: s.why },
        `${name} ×${qty} — ${s.verdict}${s.mom ? ' ' + s.mom : ''} · live ${fmtP(row.quickSell)} vs break-even ${fmtP(be)}. ${s.why}`
      );
      st.held[String(itemId)] = { sig: s.sig, alertedAt: now };
    } else {
      // same signal (or cooling down): keep the stored sig/alertedAt current, don't re-fire
      st.held[String(itemId)] = { sig: s.sig, alertedAt: prev && prev.alertedAt ? prev.alertedAt : (prev && prev.sig === s.sig ? now : undefined) };
    }
  }
  // drop state for items no longer held
  for (const k of Object.keys(st.held)) if (!seen.has(k)) delete st.held[k];
}

/* ==========================================================================================
 * CLASS 2 — FILL: a resting offer filled/completed (exchange log, via offers.mjs)
 * ========================================================================================== */
// Terminal fill events in the last FILL_WINDOW_MIN, keyed by a stable identity so the same
// log line is alerted exactly once. FILLS bypass quiet hours (a completed trade always buzzes).
function runFills(st, names) {
  let logRead;
  try { logRead = readExchangeLog(); }
  catch { return; }   // no exchange log on this machine → no fill alerts (e.g. running off-PC)
  const { rows } = logRead;
  const ep = r => Date.parse(r.date + 'T' + r.time);
  const cutoff = now - FILL_WINDOW_MIN * 60000;
  const terminal = rows.filter(r => /BOUGHT|SOLD/.test(r.state) && Number.isFinite(ep(r)) && ep(r) >= cutoff);
  // prune expired dedupe keys first
  for (const k of Object.keys(st.fills)) if (minsSince(st.fills[k]) > FILL_DEDUPE_TTL_MIN) delete st.fills[k];
  for (const r of terminal) {
    const key = `${r.slot}:${r.item}:${r.state}:${r.date}T${r.time}`;
    if (st.fills[key]) continue;                       // already alerted this exact terminal line
    st.fills[key] = now;                               // remember it (transition = a new key)
    const side = /BOUGHT/.test(r.state) ? 'BUY' : 'SELL';
    const px = r.qty > 0
      ? (r.worthNet && side === 'SELL'
        ? (Number.isFinite(r.tax) ? Math.round((r.worth + r.tax) / r.qty) : grossFromNet(r.worth / r.qty))   // json-era sell worth is net — recover gross (recorded tax when present)
        : Math.round(r.worth / r.qty))
      : r.offer;
    const nm = names[r.item] || ('#' + r.item);
    emit(
      { class: 'fill', itemId: r.item, item: nm, side, qty: r.qty, price: px, slot: r.slot },
      `${side} filled — ${nm} ×${r.qty} @ ${fmtP(px)} (slot ${r.slot})`
    );
  }
}

/* ==========================================================================================
 * CLASS 3 — PRICE: an explicit named alert crosses ("tell me if X breaks Y")
 * ========================================================================================== */
// alerts.json (tracked): [{ itemId, direction: "above"|"below", price, note? }].
// Basis: the live mid ((instabuy+instasell)/2 from /latest) — a single symmetric reference.
// Transition: fires only when the mid CROSSES from the not-triggered side to the triggered
// side (below→above for "above", above→below for "below"); a persistent breach doesn't re-fire.
async function runPriceAlerts(st, map, names) {
  let defs = [];
  try { defs = JSON.parse(fs.readFileSync(ALERTS, 'utf8')); } catch { return; }
  if (!Array.isArray(defs) || !defs.length) return;
  const quiet = isOvernightNow();
  for (let i = 0; i < defs.length; i++) {
    const d = defs[i]; if (!d || d.itemId == null || d.price == null) continue;
    const dir = d.direction === 'above' ? 'above' : 'below';
    const id = String(d.itemId);
    const key = `${id}:${dir}:${d.price}`;             // identity survives reordering of the array
    const latest = await fetchLatest(d.itemId); await sleep(60);
    const hi = latest && latest.high, lo = latest && latest.low;
    const mid = (hi != null && lo != null) ? (hi + lo) / 2 : (hi ?? lo ?? null);
    if (mid == null) continue;
    const triggered = dir === 'above' ? mid >= d.price : mid <= d.price;
    const prev = st.price[key] || null;
    const wasTriggered = prev && prev.crossed;
    if (triggered && !wasTriggered) {
      const cooldownOk = !prev || !prev.alertedAt || minsSince(prev.alertedAt) >= ALERT_COOLDOWN_MIN;
      if (cooldownOk && !quietSuppresses('price', quiet)) {
        const nm = names[d.itemId] || map.byId[d.itemId]?.name || ('#' + d.itemId);
        emit(
          { class: 'price', itemId: d.itemId, item: nm, direction: dir, threshold: d.price, price: Math.round(mid), note: d.note || null },
          `${nm} ${dir === 'above' ? 'rose above' : 'fell below'} ${fmtP(d.price)} — now ~${fmtP(Math.round(mid))}${d.note ? ' (' + d.note + ')' : ''}`
        );
        st.price[key] = { crossed: true, alertedAt: now };
      } else if (quiet) {
        /* suppressed overnight — leave prev (or absent) so the cross re-fires after 06:00 */
      } else {
        st.price[key] = { crossed: true, alertedAt: prev && prev.alertedAt ? prev.alertedAt : now };
      }
    } else {
      st.price[key] = { crossed: triggered, alertedAt: prev && prev.alertedAt ? prev.alertedAt : undefined };
    }
  }
  // prune state for alerts removed from alerts.json
  const live = new Set(defs.filter(d => d && d.itemId != null).map(d => `${d.itemId}:${d.direction === 'above' ? 'above' : 'below'}:${d.price}`));
  for (const k of Object.keys(st.price)) if (!live.has(k)) delete st.price[k];
}

/* ---- main -------------------------------------------------------------------------------- */
async function main() {
  const st = loadState();
  const map = await loadMapping();
  const names = {}; for (const id in map.byId) names[id] = map.byId[id].name;

  await runPositions(st);
  runFills(st, names);
  await runPriceAlerts(st, map, names);

  saveState(st);

  // Diagnostics go to STDERR so stdout carries ONLY alert lines (empty stdout = nothing fired).
  console.error(`alerts: ${emitted.length} transition(s)${DRY_RUN ? ' [dry-run: state not written]' : ''}${isOvernightNow() ? ' [quiet hours: position/price suppressed, fills exempt]' : ''} @ ${nowIso}`);
}

// Run only when invoked directly (`node pipeline/commands/trigger-alerts.mjs …`); importing the module (e.g. the
// TD2.3 positionSignal unit test) must NOT fire a full run / hit the API. process.argv[1] is
// undefined under `node -e`, so guard it (an eval context is never a direct invocation).
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
