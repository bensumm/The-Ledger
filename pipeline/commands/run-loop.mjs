#!/usr/bin/env node
// @does Multiplexes the watch pass and the scan from one /loop; refreshes the book locally, never pushes
// @ask "loop positions AND scan", "positions every X, scan every Y" => [--watch min] [--scan min]
// @ask "is the loop running?", "stop the loop" => --status | --mute
// @read NO-interval /loop: wake at its `# pace:` line (pipeline/MONITORING.md §Cadence)
/**
 * run-loop.mjs — the monitoring-loop tick: sync + watch pass every --watch min, scan every --scan min,
 * then the pacing recommendation. Time-gated on loop-state.json, so any firing cadence is correct.
 *
 *   node pipeline/commands/run-loop.mjs [--watch <min>|off] [--scan <min>|off] [--min-idle <gp>] [--no-sync]
 *   node pipeline/commands/run-loop.mjs --status | --mute | --unmute
 *
 *   sync  — sync-fills.mjs --local with the watch pass: a LOCAL rebuild, zero git. The loop never
 *           publishes, so firing it unattended creates no writer to main (FILLS-PIPELINE §12).
 *   watch — watch-positions.mjs.
 *   scan  — screen-flip-niches.mjs --mode all, skipped while deployablePool (derive-cash-tiers.mjs)
 *           is under --min-idle. A skipped scan still stamps its run: the cadence is "decide whether
 *           to scan", not "retry until funded". Classifying resting bids costs one small live fetch
 *           of their item ids; a failed fetch degrades to availableCash (never over-counts).
 *   pace  — lib/loop/tick.mjs over the book and the watch pass's `pace` block; printed LAST,
 *           stored as loop-state.json `recommend`, one row appended to .cache/loop-ticks.jsonl.
 *           It RECOMMENDS: the agent schedules the wake.
 *
 * --status is the auto-start check (no sync, no fetch, no write). --mute syncs, then snapshots the
 * live offer keys so auto-start stays off until an offer outside the snapshot appears.
 * A pure driver: it execs the scripts and streams their stdout; it never places an offer.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadDerivedCash } from '../lib/capital/derive-cash-tiers.mjs';
import { readOffersSnapshot, loadSuspectBidEscrow, suspectBidNote } from '../lib/reconstruct/offers.mjs';
import { fetchItemInputs } from '../lib/market/marketfetch.mjs';
import { computeQuote } from '../../js/quotecore.js';
import { parseGp } from '../lib/render/cli.mjs';
import { buildAgenda, loopHeaderLine } from './read-schedule.mjs';
import { ensure as ensureDaemons } from '../daemons/manager.mjs';
import { paceTick, muteState, loopStatus } from '../lib/loop/tick.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.join(HERE, '..', '..');
const STATE = path.join(HERE, '..', '.cache', 'loop-state.json');
const WATCH_REPORT = path.join(HERE, '..', '.cache', 'last-report', 'watch.json');
const TICK_LOG = path.join(HERE, '..', '.cache', 'loop-ticks.jsonl');
const GRACE_MS = 60_000; // a tick firing up to 60s early still counts an action "due" (cron jitter)

// --- parse args ---
const argv = process.argv.slice(2);
const argOf = (flag, dflt) => { const i = argv.indexOf(flag); return i >= 0 && argv[i + 1] != null ? argv[i + 1] : dflt; };
const parseInterval = v => {
  if (v === 'off' || v === '0') return null;
  if (!Number.isFinite(Number(v))) { console.error(`error: "${v}" is not a number of minutes (or off)`); process.exit(1); }
  return Math.max(1, Math.round(Number(v)));
};
const watchMin = parseInterval(argOf('--watch', '30'));
const scanMin = parseInterval(argOf('--scan', '15'));
const minIdle = Math.max(0, parseGp(argOf('--min-idle', '20m')));
if (!Number.isFinite(minIdle)) { console.error('error: --min-idle is not a gp amount (e.g. 20m)'); process.exit(1); }
// sync (local book rebuild) rides with the watch pass — on by default, coupled to --watch's cadence.
const syncOn = watchMin != null && !argv.includes('--no-sync');

const gcd = (a, b) => b ? gcd(b, a % b) : a;
const cronMin = [watchMin, scanMin].filter(Boolean).reduce((a, b) => gcd(a, b), 0) || 15;
const capMin = watchMin && scanMin ? Math.min(watchMin, scanMin) : (watchMin ?? scanMin);

// --- load / init state ---
let state = {};
try { state = JSON.parse(fs.readFileSync(STATE, 'utf8')) || {}; } catch { state = {}; }
const now = Date.now();
const saveState = () => { try { fs.mkdirSync(path.dirname(STATE), { recursive: true }); fs.writeFileSync(STATE, JSON.stringify(state)); } catch {} };
const readBook = () => {
  let pos = {};
  try { pos = JSON.parse(fs.readFileSync(path.join(REPO, 'positions.json'), 'utf8')) || {}; } catch {}
  const len = k => (Array.isArray(pos[k]) ? pos[k].length : 0);
  return { open: len('open'), closed: len('closed'), awaitingRebuy: len('awaitingRebuy'), offers: readOffersSnapshot(path.join(REPO, 'offers.json')) };
};

if (argv.includes('--status')) { console.log(loopStatus({ state, book: readBook(), now }).line); process.exit(0); }
const muteOn = argv.includes('--mute');
if (muteOn || argv.includes('--unmute')) {
  if (muteOn && !argv.includes('--no-sync')) {
    try { execFileSync('node', ['pipeline/commands/sync-fills.mjs', '--local'], { cwd: REPO, stdio: 'ignore' }); } catch {}
  }
  state = muteState(state, readBook().offers, muteOn);
  saveState();
  console.log(muteOn
    ? `# loop: auto-start MUTED over ${state.mutedKeys.length} live offer(s); a new offer un-mutes it`
    : '# loop: auto-start armed');
  process.exit(0);
}
const due = (key, min) => min != null && (state[key] == null || (now - state[key]) >= min * 60_000 - GRACE_MS);

const fmtGp = n => n == null ? 'n/a' : (Math.abs(n) >= 1e6 ? (n / 1e6).toFixed(2) + 'm' : Math.round(n).toLocaleString('en-US'));
const hhmm = new Date(now).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

const watchDue = due('watch', watchMin);
const scanDue = due('scan', scanMin);

// PLAN-DAEMON-SUBSYSTEM Chunk 5 — opportunistic cache-warm hook, at the top of the per-tick action
// dispatch so an active /loop session drives cache-warm on its own cadence (no separate Task Scheduler
// tick needed during active hours). IN-PROCESS: manager.ensure() is cheap/local/self-throttling — cheap
// healthCheck every tick, expensive /1h backfill only when the archive is stale AND past
// MIN_CHECK_INTERVAL_MS, so it adds no fetch/latency on the fresh-cache common case — and never throws;
// the try/catch is belt-and-suspenders so a manager hiccup can't abort the tick.
try { await ensureDaemons(); } catch { /* opportunistic warm — never blocks the loop tick */ }

// buildMarketRef(repoDir) -> { itemId: { live, bandLow } } for every item with a resting BUY offer, so
// cashderive can classify each bid DEEP (reclaimable) vs COMMITTED. SMALL live fetch — only the (usually
// 1–3) item ids that actually have a resting bid. Any per-item failure is skipped (that item → COMMITTED,
// conservative); no resting bids → null (no ref → deployablePool == availableCash).
async function buildMarketRef(repoDir) {
  let offers = [];
  try { offers = readOffersSnapshot(path.join(repoDir, 'offers.json')); } catch { return null; }
  const ids = [...new Set(offers.filter(o => o && o.side === 'buy' && ((o.qty || 0) - (o.filled || 0)) > 0).map(o => o.itemId))];
  if (!ids.length) return null;
  const ref = {};
  for (const id of ids) {
    try {
      const row = computeQuote({ ...(await fetchItemInputs(id)), id });
      ref[id] = { live: row.quickBuy ?? null, bandLow: row.band?.lo ?? null };
    } catch { /* skip — missing ref classifies COMMITTED (conservative) */ }
  }
  return ref;
}

// --- scan capital gate (only evaluated when the scan is actually due) ---
let scanRun = false, scanSkipReason = null, idle = null, dcRec = null;
if (scanDue) {
  try {
    const marketRef = await buildMarketRef(REPO);   // null on any failure → deployablePool degrades to availableCash
    dcRec = loadDerivedCash(REPO, { marketRef });
    idle = dcRec && dcRec.known ? dcRec.deployablePool : null;
  } catch { idle = null; dcRec = null; }
  // idle unknown (no cash anchor) → don't block discovery; run the scan.
  if (idle != null && idle < minIdle) scanSkipReason = `deployable ${fmtGp(idle)} < floor ${fmtGp(minIdle)} — no capital to deploy`;
  else scanRun = true;
}

// --- header ---
const plan = [];
if (watchDue && syncOn) plan.push('sync');
if (watchDue) plan.push('watch');
if (scanDue) plan.push(scanRun ? 'scan' : 'scan(skipped)');
const cad = m => m == null ? 'off' : `${m}m`;
// tiering note: name the deployable figure and, when bids are resting, the free-vs-reclaimable split
// (deployable = free stack + reclaimable deep-bid escrow) so the gate is never a silent binary.
const tierNote = (dcRec && dcRec.known && dcRec.reserved > 0)
  ? ` (free ${fmtGp(dcRec.availableCash)}${dcRec.restingDeepN > 0 ? ` + ${fmtGp(dcRec.reservedDeep)} reclaimable from ${dcRec.restingDeepN} deep bid${dcRec.restingDeepN > 1 ? 's' : ''}` : ''} · liquid ${fmtGp(dcRec.liquidCapital)})`
  : '';
// L2 — flag restart-blind suspect bids that may inflate the deployable figure (only meaningful when the
// scan gate actually derived a deployable number this tick). Local log read; off-machine → no note.
const suspectNote = scanDue ? suspectBidNote(loadSuspectBidEscrow(), fmtGp) : '';
const idleNote = scanSkipReason ? ` · ${scanSkipReason}${tierNote}${suspectNote}` : (idle != null ? ` · deployable ${fmtGp(idle)}${tierNote}${suspectNote}` : '');
console.log(`# loop-tick ${hhmm} — cadence watch ${cad(watchMin)} / scan ${cad(scanMin)} · fire every ${cronMin}m`);
console.log(`# this tick: ${plan.length ? plan.join(', ') : 'nothing due'}${idleNote}\n`);

// ⏭ next-window banner (PLAN-SCHEDULE Chunk 2) — the single soonest buy/sell window across CURRENT
// positions (-c scope: open lots ∪ open offers), the actionable set mid-loop. Gated on a watch-due tick.
// COST — the "cheap" claim was FALSE and is corrected here (2026-08-09). It used to read: read-schedule's
// per-item fetchTs('1h') is served by marketfetch's 15-min disk cache, kept warm by watch-positions —
// "keep the two in sync". There is no such cache to keep warm. `fetchTs` (marketfetch.mjs:169) routes
// through `cachedJget`, which is a straight PASSTHROUGH unless COFFER_FETCH_CACHE=1, and nothing in the
// repo sets it; `FETCH_TTL.tsSlow` is declared but inert. (The genuinely-unconditional memo is
// `fetchTsCached`, whose own docstring says it is used ONLY by the screen — read-schedule doesn't import
// it.) So this banner pays a REAL 1h fetch per held item on every watch-due tick. That is affordable at a
// handful of held lots and is why it stays gated on the watch tick rather than every loop pass — but it
// is a real cost, not a free ride, and the old note told a future agent to preserve a coupling that
// never existed. Best-effort: a failure never breaks the tick.
if (watchDue) {
  try {
    const { rows } = await buildAgenda({ scope: ['c'], repoRoot: REPO });
    const line = loopHeaderLine(rows);
    if (line) console.log(line + '\n');
  } catch { /* schedule banner is best-effort — the loop tick proceeds regardless */ }
}

const runScript = (label, args) => {
  console.log(`\n===== ${label} =====`);
  try {
    execFileSync('node', args, { cwd: REPO, stdio: 'inherit' });
  } catch (e) {
    // a sub-script's non-zero exit shouldn't abort the tick — report and continue to the next action.
    console.log(`(${label} exited non-zero: ${e.status ?? e.message})`);
  }
};

if (watchDue) {
  // refresh the book from the exchange logs FIRST (local rebuild, zero git) so watch reads fresh.
  if (syncOn) runScript('SYNC (sync-fills.mjs --local)', ['pipeline/commands/sync-fills.mjs', '--local']);
  runScript('POSITIONS (watch-positions.mjs)', ['pipeline/commands/watch-positions.mjs']);
  state.watch = now;
}
if (scanDue) {
  if (scanRun) runScript('SCAN (screen-flip-niches.mjs --mode all)', ['pipeline/commands/screen-flip-niches.mjs', '--mode', 'all']);
  else console.log(`\n===== SCAN skipped =====\n${scanSkipReason} (re-checks in ${scanMin}m)`);
  state.scan = now; // stamp regardless — the cadence is "decide whether to scan", not "retry until funded"
}

// --- persist state ---
saveState();

if (!watchDue && !scanDue) console.log('(nothing due this tick — next action within one interval)');

// --- next-iteration schedule (Ben, 2026-07-12): name the local time each action is next DUE, and the
// earliest of them (the next tick that actually does work). Due = lastRun + interval; an action that just
// ran was stamped `now`, so its next-due is now + interval. The cron fires every `cronMin`, so the real run
// is the first fire at/after the due time — we print the due time (the meaningful "when will it run" answer).
const localHM = ms => new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const relMin = ms => Math.max(0, Math.round((ms - now) / 60000));
const dueAt = (key, min) => min == null ? null : (state[key] ?? now) + min * 60_000;
const nextWatch = dueAt('watch', watchMin), nextScan = dueAt('scan', scanMin);
const parts = [];
if (nextWatch != null) parts.push(`watch ~${localHM(nextWatch)} (${relMin(nextWatch)}m)`);
if (nextScan != null) parts.push(`scan ~${localHM(nextScan)} (${relMin(nextScan)}m)`);
const earliest = [nextWatch, nextScan].filter(v => v != null).sort((a, b) => a - b)[0];
// --- pace: the watch pass's own counts count only when that report postdates the loop's last watch pass
let watchPace = null;
try {
  const w = JSON.parse(fs.readFileSync(WATCH_REPORT, 'utf8'));
  if (w.pace && watchMin != null && state.watch != null && Date.parse(w.generatedAt) >= state.watch) watchPace = w.pace;
} catch {}
const restart = [`--watch ${watchMin ?? 'off'}`, `--scan ${scanMin ?? 'off'}`,
  ...(argv.includes('--min-idle') ? [`--min-idle ${argOf('--min-idle')}`] : []), ...(argv.includes('--no-sync') ? ['--no-sync'] : [])].join(' ');
const tick = paceTick({ state, book: readBook(), watch: watchPace, now: Date.now(), scanMin, restart,
  watchMissed: watchMin != null && state.watch != null && !watchPace,
  dueMin: earliest != null ? relMin(earliest) : null, capMin });
state = tick.state;
saveState();
try { fs.appendFileSync(TICK_LOG, JSON.stringify(tick.log) + '\n'); } catch {}
const paced = tick.slower ? ` · paced ${tick.rec.tier}: next wake ~${localHM(now + tick.rec.nextWakeMin * 60_000)}` : '';
if (parts.length) console.log(`\n# next due: ${parts.join(' · ')}${earliest != null ? ` → next work ~${localHM(earliest)} local` : ''}${paced}`);
console.log(tick.line);
