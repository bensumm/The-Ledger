/* check-warn-cap.mjs — a verify warning that fires on more than WARN_CAP of passing picks must be scored.
 * Reads the verify rows of suggestions.jsonl from the WINDOW_DAYS before its newest row. CI's committed copy
 * predates verify rows, so the real enforcement is the local /cleanup run; CI says so and passes. A live non-gate rule over the cap on at
 * least MIN_N passing rows fails unless a provisional.json entry names it in `warnRules`: that entry's
 * decideBy date then decides the rule. Rules no longer in RULES are skipped; a missing log passes.
 */
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { RULES, isGate } from '../commands/verify-pick.mjs';

export const WARN_CAP = 0.25;
export const MIN_N = 40;
export const WINDOW_DAYS = 7;

export function overCap(rows, ruleNames, scored) {
  const verify = rows.filter(r => r && r.script === 'verify' && r.rules && r.status === 'PASS');
  if (!verify.length) return [];
  const newest = Math.max(...verify.map(r => r.ts));
  const win = verify.filter(r => r.ts > newest - WINDOW_DAYS * 86400);
  const out = [];
  for (const name of ruleNames) {
    const seen = win.filter(r => name in r.rules);
    const warned = seen.filter(r => r.rules[name] === 'warn').length;
    if (seen.length >= MIN_N && warned / seen.length > WARN_CAP && !scored.has(name))
      out.push({ name, warned, n: seen.length });
  }
  return out;
}

function main() {
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const log = path.join(root, 'suggestions.jsonl');
  if (!existsSync(log)) { console.log('✓ warn cap — no suggestions.jsonl, nothing to check'); return; }
  const rows = readFileSync(log, 'utf8').split('\n').filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return null; } });
  const prov = JSON.parse(readFileSync(path.join(root, 'pipeline', 'ci', 'provisional.json'), 'utf8'));
  const scored = new Set(prov.flatMap(e => e.warnRules || []));
  const live = RULES.filter(r => !isGate(r)).map(r => r.name);
  if (!rows.some(r => r && r.script === 'verify')) { console.log('✓ warn cap — this log has no verify rows (CI\'s committed copy); run locally to enforce'); return; }
  const bad = overCap(rows, live, scored);
  for (const b of bad) console.log(`✗ ${b.name} warned on ${b.warned}/${b.n} passing picks (cap ${WARN_CAP * 100}%) with no provisional.json entry listing it in warnRules — score it or delete it`);
  if (bad.length) process.exit(1);
  console.log(`✓ warn cap — ${live.length} warning rules, none over ${WARN_CAP * 100}% of passing picks unscored`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
