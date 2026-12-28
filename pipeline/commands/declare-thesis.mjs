#!/usr/bin/env node
// @does Records a hold thesis; with --path it gates the held verdict
/* declare-thesis.mjs — CLI to record / clear / list the #4 SESSION THESIS per item (PLAN-YIELD). The SOLE
   writer of .cache/session-thesis.json (gitignored); watch-positions.mjs is a read-only consumer that prints
   the reminder under each held lot. A thesis is INTENT — never a verdict/alert input, decides nothing.
   NO PII in a thesis string (the repo is public; the store is local but the discipline stands).

   P4a — `--path <key>` also DECLARES the path-engine entry path for the lot into the TRACKED
   hold-thesis store (repo-root hold-thesis.json, the path-carrying store js/held-item-strategy.mjs' enteredUnder
   feeds off — NOT the gitignored session-thesis file). VN-2 widened that write: with `--path` the
   hold-thesis entry now ALSO takes a NUMERIC `--tripwire` (parseGp — the TG1 gating level),
   `--exit <gp>` (the declared target sell, the VN-2 render frame's exit price), and `--window`
   (the declared exit window, "h-h" local hours) — each preserved from the existing entry when the
   flag is omitted or unparseable. enteredUnder defaults to the declared path on FIRST declaration
   (override with `--entered-under <key>`). A path key is one of js/held-item-strategy.mjs' PATH_KEYS
   ('value-hold'/'hold-recovery'/'scalp'/'be-escape'/'list-to-clear'/'cut').
   (Two-store note: session-thesis = free-text INTENT/reminder; hold-thesis = the declared, gating,
   path-carrying plan. `--path` is what routes the flags into the latter. `clear` removes the id from
   BOTH stores — FIX 2, 2026-07-13 — so a cleared plan can't leave a gating exit/tripwire behind.)

   TF1/TF3 — a `--path` declaration with no failure condition REFUSES exit 1 (`pathDeclGate`;
   `--no-tripwire` overrides); `--until <YYYY-MM-DD>` → `horizon` (frame lapse; past it no Gate-2 CUT cover; beyond-TTL warns).

   FD4 — `bid`/`bid-clear` declare/clear a DEEP/LONG resting-bid intent into TRACKED root bid-thesis.json (bidthesis.mjs): silences watch's stale-bid flag until TTL, gates nothing else.
   CRD1 — `plan`/`plan-clear` declare/clear a Swing exit (A|B) in the plan store (plan-record.mjs); a matched Swing lot follows it (COFFER_* env paths: test-only).

     node pipeline/commands/declare-thesis.mjs set "<item|id>" "<thesis>" [--tripwire "<level>"] [--exit "<gp>"] [--window "<h-h>"] [--until <YYYY-MM-DD>] [--path <key>] [--entered-under <key>] [--no-tripwire]
     node pipeline/commands/declare-thesis.mjs clear "<item|id>"
     node pipeline/commands/declare-thesis.mjs bid "<item|id>" ["<note>"] [--side buy|sell]
     node pipeline/commands/declare-thesis.mjs bid-clear "<item|id>" [--side buy|sell]
     node pipeline/commands/declare-thesis.mjs list */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadMapping } from '../lib/market/marketfetch.mjs';
import { loadThesis, saveThesis, upsertThesis, clearThesis, pruneThesis, thesisLine } from '../lib/thesis/sessionthesis.mjs';
import { loadHoldThesis, saveHoldThesis, pruneHoldThesis, keepAborts, thesisFor as holdThesisFor, upsertThesis as upsertHoldThesis, clearThesis as clearHoldThesis, logDeclaration, parseHorizonDate, HOLD_THESIS_TTL_DAYS } from '../lib/thesis/holdthesis.mjs';
import { loadBidThesis, saveBidThesis, pruneBidThesis, upsertBidThesis, clearBidThesis, BID_THESIS_TTL_DAYS } from '../lib/thesis/bidthesis.mjs';   // FD4 — declared deep/long-bid store
import { loadPlanStore, savePlanStore, prunePlanStore, upsertPlanRecord, clearPlanRecord, planDeclError, loadPlanRecords, PLAN_RECORD_PATH } from '../lib/thesis/plan-record.mjs';
import { loadLaneConfig } from '../lib/market/strategy-lane.mjs';
import { parseGp } from '../lib/render/cli.mjs';   // VN-2 — numeric tripwire/exit for the hold-thesis write

const HERE = path.dirname(fileURLToPath(import.meta.url));
const THESIS_PATH = path.join(HERE, '..', '.cache', 'session-thesis.json');
const HOLD_THESIS_PATH = path.join(HERE, '..', '..', 'hold-thesis.json');   // TRACKED repo-root store (P4a path decl)
const THESIS_HISTORY = process.env.COFFER_THESIS_HISTORY_PATH || path.join(HERE, '..', '.thesis-history.jsonl');
const PLAN_PATH = process.env.COFFER_PLAN_RECORD_PATH || PLAN_RECORD_PATH;
const BID_THESIS_PATH = path.join(HERE, '..', '..', 'bid-thesis.json');     // TRACKED repo-root store (FD4 bid decl)

// BT3: refuse a placeholder or non-numeric value rather than silently keeping the old one. PURE; error text or null.
export function placeholderFlagError(flags) {
  for (const k of ['tripwire', 'exit', 'path']) {
    const v = flags[k];
    if (v == null) continue;
    if (String(v).includes('<')) return `--${k} "${v}" is a placeholder: fill in a real value`;
    if (k !== 'path' && !Number.isFinite(parseGp(v))) return `--${k} "${v}" is not a number (gp, e.g. 15.5m)`;
  }
  return null;
}

/* TF1 — the PURE path-declaration gate: a failure condition (numeric tripwire / date horizon) or
   the explicit `--no-tripwire` frame-only override, else { ok:false, reason }. */
export function pathDeclGate({ tripwire = null, horizon = null, noTripwire = false } = {}) {
  if (tripwire != null || noTripwire || parseHorizonDate(horizon) != null) return { ok: true };
  return {
    ok: false,
    reason: 'a --path declaration with no numeric tripwire and no --until date would be DECLARED BUT NON-GATING: '
      + 'the convictionGate thesis branch no-ops without a numeric tripwire, so the UNDERWATER headline keeps firing '
      + 'and nothing tells you the plan is inert. Pass --tripwire "<level>" to arm it, --until <YYYY-MM-DD> to date the '
      + 'failure condition, or --no-tripwire to declare display-frame-only intent deliberately.',
  };
}

function usage() {
  console.log('Usage:\n' +
    '  node pipeline/commands/declare-thesis.mjs set "<item|id>" "<thesis>" [--tripwire "<level>"] [--window "<h-h>"] [--until <YYYY-MM-DD>] [--path <key>] [--entered-under <key>] [--no-tripwire]\n' +
    '  node pipeline/commands/declare-thesis.mjs clear "<item|id>"\n' +
    '  node pipeline/commands/declare-thesis.mjs bid "<item|id>" ["<note>"] [--side buy|sell]\n' +
    '  node pipeline/commands/declare-thesis.mjs bid-clear "<item|id>" [--side buy|sell]\n' +
    '  node pipeline/commands/declare-thesis.mjs plan "<item|id>" --playbook swing --exit-plan A|B\n' +
    '  node pipeline/commands/declare-thesis.mjs plan-clear "<item|id>"\n' +
    '  node pipeline/commands/declare-thesis.mjs list');
}

async function resolveId(token) {
  if (/^\d+$/.test(token)) return { id: +token, name: '#' + token };
  const map = await loadMapping();
  const r = map.resolve(token);
  if (!r) { console.error(`! unknown item "${token}"`); process.exit(1); }
  return r;
}

async function main() {
  const argv = process.argv.slice(2);
  const cmd = argv[0];
  if (!cmd || cmd === 'help' || cmd === '--help') { usage(); return; }

  if (cmd === 'list') {
    const store = pruneThesis(loadThesis(THESIS_PATH));
    const ids = Object.keys(store);
    const bstore = pruneBidThesis(loadBidThesis(BID_THESIS_PATH));   // FD4: bid declarations list too
    const records = loadPlanRecords({ planPath: PLAN_PATH });
    if (!ids.length && !bstore.length && !records.length) { console.log('(no session theses, bid declarations or plan records recorded)'); return; }
    const map = await loadMapping();
    for (const id of ids) console.log(`- ${map.byId[id]?.name || ('#' + id)} (${id}): ${thesisLine(store[id])}`);
    for (const e of bstore) console.log(`- ${map.byId[e.id]?.name || ('#' + e.id)} (${e.id}): declared ${e.side || 'buy'}-side deep/long bid${e.note ? ` — ${e.note}` : ''} (${(e.side || 'buy') === 'buy' ? 'stale-bid flag silent' : 'no consumer yet — stale flag is bid-only'}; TTL ${BID_THESIS_TTL_DAYS}d)`);
    for (const r of records.filter(r => r.side == null)) console.log(`- ${map.byId[r.id]?.name || ('#' + r.id)} (${r.id}): plan record ${r.playbook}${r.exitPlan ? ` exit ${r.exitPlan}` : ''} (${r.source})`
      + `${r.entry != null ? ` entry=${r.entry}` : ''}${r.exit != null ? ` exit=${r.exit}` : ''}${r.abort != null ? ` abort=${r.abort}` : ''}${r.cutTs != null ? ` until ${new Date(r.cutTs * 1000).toLocaleString()}` : ''}`);
    return;
  }

  const flags = {}, pos = [];
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--tripwire') flags.tripwire = argv[++i];
    else if (a === '--exit') flags.exit = argv[++i];
    else if (a === '--window') flags.window = argv[++i];
    else if (a === '--until') flags.until = argv[++i];
    else if (a === '--path') flags.path = argv[++i];
    else if (a === '--entered-under') flags.enteredUnder = argv[++i];
    else if (a === '--side') flags.side = argv[++i];
    else if (a === '--playbook') flags.playbook = argv[++i];
    else if (a === '--exit-plan') flags.exitPlan = argv[++i];
    else if (a === '--no-tripwire') flags.noTripwire = true;
    else pos.push(a);
  }

  if (cmd === 'bid' || cmd === 'bid-clear') {
    if (!pos.length) { usage(); process.exit(1); }
    const side = flags.side || 'buy';
    if (side !== 'buy' && side !== 'sell') { console.error(`! --side must be buy or sell (got "${flags.side}")`); process.exit(1); }
    const { id, name } = await resolveId(pos[0]);
    const bstore = pruneBidThesis(loadBidThesis(BID_THESIS_PATH));
    if (cmd === 'bid-clear') {
      saveBidThesis(BID_THESIS_PATH, clearBidThesis(bstore, id, side));
      console.log(`cleared ${side}-side bid declaration for ${name} (${id})${side === 'buy' ? ' — the stale-bid flag re-arms' : ''} (bid-thesis.json).`);
      return;
    }
    const note = pos.slice(1).join(' ') || null;
    saveBidThesis(BID_THESIS_PATH, upsertBidThesis(bstore, { id, side, note }));
    console.log(`declared ${side}-side deep/long bid for ${name} (${id})${note ? `: ${note}` : ''} — ${side === 'buy'
      ? `stale-bid flag silent for ${BID_THESIS_TTL_DAYS}d`
      : 'stored, but NO consumer reads sell-side yet (the stale flag is bid-only) — nothing is silenced'} (bid-thesis.json).`);
    return;
  }

  if (cmd === 'plan' || cmd === 'plan-clear') {
    if (!pos.length) { usage(); process.exit(1); }
    const bad = cmd === 'plan' ? planDeclError(flags) : null;
    if (bad) { console.error(`! REFUSED — ${bad}`); process.exit(1); }
    const { id, name } = await resolveId(pos[0]);
    const store = prunePlanStore(loadPlanStore(PLAN_PATH));
    if (cmd === 'plan-clear') {
      if (!store.some(e => e && e.id === id && e.playbook === 'swing')) { console.log(`no Swing plan recorded for ${name} (${id}): nothing to clear.`); return; }
      if (!savePlanStore(PLAN_PATH, clearPlanRecord(store, id, 'swing'))) { console.error(`! could not write ${PLAN_PATH}`); process.exit(1); }
      logDeclaration(THESIS_HISTORY, { kind: 'plan', id, playbook: 'swing', cleared: true });
      console.log(`cleared the Swing plan for ${name} (${id}): its lot follows the inferred exit again.`);
      return;
    }
    if (!loadLaneConfig().universe.some(u => u.id === id)) { console.error(`! REFUSED — ${name} (${id}) is not in the Swing universe: no Swing lot of it can exist.`); process.exit(1); }
    const next = upsertPlanRecord(store, { id, playbook: flags.playbook, exitPlan: flags.exitPlan });
    if (!savePlanStore(PLAN_PATH, next)) { console.error(`! could not write ${PLAN_PATH}`); process.exit(1); }
    logDeclaration(THESIS_HISTORY, { kind: 'plan', ...next[next.length - 1] });
    console.log(`declared Swing exit ${flags.exitPlan} for ${name} (${id}): a Swing lot of it bought before now or within the next 24h follows exit ${flags.exitPlan} (plan record).`);
    return;
  }

  if (cmd === 'clear') {
    if (!pos.length) { usage(); process.exit(1); }
    const { id, name } = await resolveId(pos[0]);
    // clear BOTH stores (FIX 2 — a cleared plan must not leave a gating exit/tripwire behind)
    saveThesis(THESIS_PATH, clearThesis(pruneThesis(loadThesis(THESIS_PATH)), id));
    const hstore = loadHoldThesis(HOLD_THESIS_PATH);
    const hadHold = holdThesisFor(hstore, id) != null;
    if (hadHold) saveHoldThesis(HOLD_THESIS_PATH, clearHoldThesis(hstore, id));
    console.log(`cleared thesis for ${name} (${id}) — session-thesis.json`
      + `${hadHold ? ' + hold-thesis.json (declared plan removed)' : ' (no declared plan in hold-thesis.json)'}.`);
    return;
  }

  if (cmd === 'set') {
    if (pos.length < 2) { usage(); process.exit(1); }
    const bad = flags.path ? placeholderFlagError(flags) : null;
    if (bad) { console.error(`! REFUSED — ${bad}`); process.exit(1); }
    const { id, name } = await resolveId(pos[0]);
    const thesis = pos.slice(1).join(' ');
    // P4a: `--path` ALSO declares the path-engine entry path into the tracked hold-thesis store (the
    // ONLY store js/held-item-strategy.mjs reads enteredUnder off); TF1 refusals run BEFORE either store is written.
    let hold = null;
    if (flags.path) {
      const hstore = pruneHoldThesis(loadHoldThesis(HOLD_THESIS_PATH));
      const prev = holdThesisFor(hstore, id) || {};
      const enteredUnder = flags.enteredUnder != null ? flags.enteredUnder
        : (prev.enteredUnder != null ? prev.enteredUnder : flags.path);   // first declaration = entered under this path
      const trip = flags.tripwire != null && Number.isFinite(parseGp(flags.tripwire)) ? parseGp(flags.tripwire) : (prev.tripwire ?? null);
      const exit = flags.exit != null && Number.isFinite(parseGp(flags.exit)) ? parseGp(flags.exit) : (prev.exitPrice ?? null);
      const win = flags.window != null ? flags.window : (prev.window ?? null);
      // an explicit --until must parse (a silently-preserved typo would fake a failure condition)
      if (flags.until != null && parseHorizonDate(flags.until) == null) {
        console.error(`! --until "${flags.until}" is not a valid YYYY-MM-DD date`); process.exit(1);
      }
      const horizon = flags.until != null ? flags.until : (prev.horizon ?? null);
      // TF1: refuse a declared-but-non-gating entry (no tripwire, no date, no explicit override).
      const gate = pathDeclGate({ tripwire: trip, horizon, noTripwire: !!flags.noTripwire });
      if (!gate.ok) { console.error(`! REFUSED — ${gate.reason}`); process.exit(1); }
      hold = { hstore: keepAborts(loadHoldThesis(HOLD_THESIS_PATH)), enteredUnder, trip, exit, win, horizon };
    } else if (flags.until != null) {
      console.log(`⚠ --until is IGNORED without --path — a date only rides a hold-thesis declaration. Re-run with --path to declare the plan.`);
    }
    const store = upsertThesis(pruneThesis(loadThesis(THESIS_PATH)), id, { thesis, tripwire: flags.tripwire, window: flags.window });
    saveThesis(THESIS_PATH, store);
    console.log(`set thesis for ${name} (${id}): ${thesisLine(store[id])}`);
    if (hold) {
      const { hstore, enteredUnder, trip, exit, win, horizon } = hold;
      const untilDate = parseHorizonDate(horizon);
      const ttlEnd = new Date(Date.now() + HOLD_THESIS_TTL_DAYS * 86400000);
      const next = upsertHoldThesis(hstore, {
        id, exitPrice: exit, tripwire: trip,
        horizon, window: win, path: flags.path, enteredUnder,
      });
      saveHoldThesis(HOLD_THESIS_PATH, next);
      logDeclaration(THESIS_HISTORY, { id, exitPrice: exit, tripwire: trip, horizon, window: win, path: flags.path, enteredUnder });
      console.log(`declared plan for ${name} (${id}): path=${flags.path} enteredUnder=${enteredUnder}`
        + `${trip != null ? ` tripwire=${trip}` : ''}${exit != null ? ` exit=${exit}` : ''}${win != null ? ` window=${win}` : ''}`
        + `${untilDate != null ? ` until=${horizon} (frame lapses LOUDLY past it, and the Gate-2 CUT cover ends)` : ''} (hold-thesis.json)`);
      if (trip == null)
        console.log(`⚠ frame-only declaration: NO numeric tripwire — the convictionGate stays un-armed, so the UNDERWATER headline stays LIVE for this lot.`);
      if (untilDate != null && untilDate.getTime() > ttlEnd.getTime())
        console.log(`⚠ --until ${horizon} is beyond the ${HOLD_THESIS_TTL_DAYS}d hold-thesis TTL: this entry expires SILENTLY ~${ttlEnd.toLocaleDateString()} — before its own date can lapse loudly. Re-declare mid-hold to extend (a re-declare restamps the TTL clock).`);
    }
    return;
  }

  usage(); process.exit(1);
}

// `process.argv[1] &&` guard (chunk 5) — matches sync-fills/screen-flip-niches/trigger-alerts: an
// import from a context with no argv[1] (some test/embed harnesses) would otherwise crash in pathToFileURL.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
