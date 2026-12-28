/* holdthesis.mjs — TG1: the AGENT-WRITTEN declared-hold-thesis store (the greenlist pattern).
 *
 * The problem it solves. watch-positions.mjs's UNDERWATER / CUT-CANDIDATE headline measures the live instabuy
 * against BREAK-EVEN. But a patient / accumulation hold is DEFINITIONALLY underwater on the
 * instant-clear from the moment its bid fills — so the headline cries wolf every pass on a lot where
 * being underwater IS the plan (Ben, 2026-07-07: "I'm tired of being told I'm underwater when that's
 * the plan from the start"). The real risk on such a lot isn't break-even, it's the TRIPWIRE (the
 * declared structural break level, e.g. nest 4,678). A declared thesis silences the expected-underwater
 * HEADLINE while the live price holds above the tripwire, and lets the headline fire once it breaks.
 *
 * Where the gating decision lives: NOT here. This module is only the store (load / lookup / write).
 * The decision is the thesis branch of convictionGate() (pipeline/lib/watchstate.mjs) — the layer that
 * already owns headline-vs-quiet-note escalation (V4/V7). momVerdict() (js/quotecore.js) is UNTOUCHED:
 * the verdict stays honest (you ARE underwater vs the instant-clear); only the headline is gated.
 *
 * AGENT-WRITTEN, watch-READ-ONLY (the greenlist pattern, exactly like ignored-items.json's greenlist).
 * When Ben declares a hold plan ("accumulate nest, exit 4,848, tripwire 4,678, multi-day"), the agent
 * APPENDS/UPSERTS an entry via upsertThesis() (or hand-edits the JSON). watch-positions.mjs only ever READS it —
 * it is a DECLARATION, never mutates fills/positions, and watch stays read-only. It is a verdict/alert
 * input ONLY through the convictionGate thesis branch (the one deliberate exception, and only to
 * SILENCE a known-expected signal — never to manufacture a new one; honesty rule 4).
 *
 * TRACKED at repo root as hold-thesis.json (deliberately NOT gitignored, unlike YT1's session-thesis
 * .cache file). A declared multi-day hold plan must survive across sessions and machines and is
 * agent-written like watchlist.json / ignored-items.json's greenlist — a session-scoped gitignored
 * cache would silently forget the plan on the next machine. It carries item ids/prices only (no PII).
 *
 * Store shape: a flat ARRAY of entries (mirrors the greenlist), one per declared lot:
 *   { id, exitPrice, tripwire, horizon, window, path, enteredUnder, ts }
 *     id           — item id (number)
 *     exitPrice    — the declared target sell (gp); feeds the VN-2 thesis render frame's exit
 *     tripwire     — the declared structural break level (gp); THE gating level
 *     horizon      — free-text plan horizon ("multi-day", …) OR an ISO `YYYY-MM-DD` failure DATE
 *                    (TF3; parseHorizonDate is the ONE shape test; renders `until`/day counts,
 *                    lapses LOUDLY past it; past it the Gate-2 CUT cover ends too). ⚠ The 14d prune still applies
 *                    regardless (declare-thesis warns on a beyond-TTL date; re-declare restamps ts).
 *     window       — (VN-2, optional) the declared exit WINDOW, local hours "h-h" (e.g. "1-3" =
 *                    the diurnal peak window the exit targets); display/frame only, never gates
 *     path         — (P4a, optional) the CURRENT declared path key for the lot (js/held-item-strategy.mjs
 *                    PATH_KEYS — 'value-hold' / 'hold-recovery' / …); null when undeclared
 *     enteredUnder — (P4a, optional) the path key the lot was ENTERED under; feeds the path
 *                    engine's MIGRATION flag (dominant ≠ enteredUnder); null when undeclared
 *     ts           — unix SECONDS the entry was declared; drives TTL expiry
 * An entry with no numeric tripwire cannot gate (thesisFor still returns it for display, but the
 * convictionGate branch no-ops without a tripwire — safe-degrade to today's behavior).
 *
 * BACK-COMPAT: path/enteredUnder (P4a) and window (VN-2) are additive + optional, default null, never read by
 * load/lookup/prune; a missing path reads as "undeclared" to the path engine.
 *
 * RF0 (PLAN-REVERSE-FLIP) adds an optional additive `reverseFlip: true` MARKER — the Case-A flag that
 * elects a normal tracked hold into the reverse-flip candidate pool (owned ∪ hold-thesis reverseFlip:true,
 * RF2). It rides the SAME additive contract: the key is written ONLY when set (a bare upsert produces the
 * pre-RF0 shape byte-for-byte, so legacy entries + existing fixtures stay valid), and an omitted arg on a
 * later upsert PRESERVES a previously-set reverseFlip rather than clobbering it. load/lookup/prune never
 * read it — only the RF2 pool builder does.
 */
import fs from 'node:fs';

export const HOLD_THESIS_TTL_DAYS = 14;   // a declared plan older than this is stale intent → pruned

/* parseHorizonDate — the ONE shape test for a date-valued `horizon`: a real `YYYY-MM-DD` string →
   local-midnight Date, anything else (free text, impossible dates, non-strings) → null. */
export function parseHorizonDate(horizon) {
  if (typeof horizon !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(horizon);
  if (!m) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3]);
  return (d.getFullYear() === +m[1] && d.getMonth() === +m[2] - 1 && d.getDate() === +m[3]) ? d : null;
}

/* thesisExpired — the ONE expiry test (frame + Gate-2 cover): past a date horizon, EOD-local; free text never. */
export function thesisExpired(thesis, nowMs = Date.now()) {
  const until = parseHorizonDate(thesis && thesis.horizon);
  if (!until) return false;
  const d = new Date(nowMs);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() > until.getTime();
}

/* loadHoldThesis — read the tracked store. Degrades to [] on ANY failure (missing / corrupt) so a
   bad store file can never break a watch pass — matches watchstate.loadState's degrade-not-throw. */
export function logDeclaration(file, entry, nowSec = Math.floor(Date.now() / 1000)) {
  try { fs.appendFileSync(file, JSON.stringify({ ...entry, declaredAt: nowSec }) + '\n'); return true; } catch { return false; }
}

export function loadHoldThesis(p) {
  try { const o = JSON.parse(fs.readFileSync(p, 'utf8')); return Array.isArray(o) ? o : []; }
  catch { return []; }
}
/* saveHoldThesis — write the whole array back (pretty, trailing newline) for a clean tracked diff. */
export function saveHoldThesis(p, store) {
  try { fs.writeFileSync(p, JSON.stringify(store || [], null, 2) + '\n'); } catch {}
}

/* thesisFor — the active declared thesis for an item id (the most-recently-declared if several),
   or null. PURE. This is watch-positions.mjs's only read path. */
export function thesisFor(store, id) {
  const matches = (store || []).filter(e => e && e.id === id);
  if (!matches.length) return null;
  return matches.reduce((a, b) => ((b.ts ?? 0) >= (a.ts ?? 0) ? b : a));
}

/* episodeThesis — thesisFor for a HELD lot: an entry declared before the holding's episode start (positions.mjs
   episodeStartTs, minus the slack) is an earlier holding's plan → null. reverseFlip:true (predates its rebuy by design), ts-less and no-buyTs keep thesisFor. */
export const THESIS_EPISODE_SLACK_S = 2 * 3600;   // PLACEHOLDER: a plan declared as its bid was placed
export function episodeThesis(store, id, episodeTs, slackS = THESIS_EPISODE_SLACK_S) {
  const t = thesisFor(store, id);
  if (!t || t.reverseFlip === true || t.ts == null || episodeTs == null) return t;
  return t.ts >= episodeTs - slackS ? t : null;
}

/* upsertThesis — the agent's write path: replace any existing entry for the id, else append. PURE
   (returns a new array). tripwire/exitPrice/horizon/path/enteredUnder default to null; ts stamps the
   declaration. path/enteredUnder (P4a) are additive — omitting them writes a null-valued but
   fully-shaped entry, so a store of new-shape entries reads identically to the legacy shape wherever
   those keys go unused. */
export function upsertThesis(store,
  { id, exitPrice = null, tripwire = null, horizon = null, window: win = null, path = null, enteredUnder = null, reverseFlip } = {},
  now = Math.floor(Date.now() / 1000)) {
  const prev = (store || []).find(e => e && e.id === id);
  const rest = (store || []).filter(e => !(e && e.id === id));
  const entry = { id, exitPrice, tripwire, horizon, window: win, path, enteredUnder, ts: now };
  // RF0 reverseFlip marker: additive + optional. Only attach the key when it's actually set (this call
  // or a prior entry's value), so a bare upsert keeps the pre-RF0 shape and existing fixtures/consumers
  // are byte-identical. An omitted arg carries forward a previously-set marker rather than dropping it.
  const rf = reverseFlip !== undefined ? reverseFlip : (prev ? prev.reverseFlip : undefined);
  if (rf) entry.reverseFlip = true;   // presence-of-true marker: a falsy/omitted-and-never-set value leaves the key off entirely
  return [...rest, entry];
}

/* clearThesis — drop every entry for an id (the plan is done / abandoned). PURE. */
export function clearThesis(store, id) { return (store || []).filter(e => !(e && e.id === id)); }

/* pruneHoldThesis — drop entries older than ttlDays (stale declared intent) or malformed. PURE.
   watch-positions.mjs prunes on read so a forgotten TIMESTAMPED plan can't silence forever.

   KNOWN GAP, deliberately left (do not "fix" without Ben): a `ts`-LESS entry is kept forever, so the
   sentence above does NOT hold for one — an un-expirable entry could hide a CUT indefinitely. Expiring
   it is WORSE: declare-thesis.mjs SAVES the pruned store, so dropping ts-less entries would delete a
   HAND-WRITTEN thesis the next time any thesis was declared. Unreachable in practice (setThesis always
   stamps `ts`); pinned in holdthesis.test.mjs.

   H1 EXEMPTION, same mechanism: a `reverseFlip:true` entry never expires here — matchTrades reads the
   marker to keep a short out of its age settle. Only an explicit clear drops it. */
export function pruneHoldThesis(store, now = Math.floor(Date.now() / 1000), ttlDays = HOLD_THESIS_TTL_DAYS) {
  const cutoff = now - ttlDays * 86400;
  return (store || []).filter(e => e && e.id != null && (e.reverseFlip === true || e.ts == null || e.ts >= cutoff));
}

// keepAborts — what a save writes back: also lapsed entries naming an abort, which still binds an open lot (one per item).
export const keepAborts = (store, now) => {
  const live = new Set(pruneHoldThesis(store, now));
  return (store || []).filter(e => live.has(e) || (e && e.id != null && e.tripwire != null));
};
