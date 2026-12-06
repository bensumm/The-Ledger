#!/usr/bin/env node
/* pace-ledger-join.mjs — the offline half of PLAN-BIG-TICKET PX5: reads pipeline/.cache/pace-ledger.jsonl (written by
 * watch-positions.mjs through lib/timing/paceledger.mjs) and joins each logged ask to what followed in fills.json.
 * Removable per this directory's README: nothing imports it and it writes nothing the pipeline reads.
 *
 *   node pipeline/experiments/pace-ledger-join.mjs [--json]
 *
 * Episodes and outcomes: lib/timing/paceledger.mjs (episodes, outcomeOf). k, the bands and the pace read are
 * PX1/PX2's (not computed here).
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { REPO_DIR } from '../lib/paths.mjs';
import { PACE_LEDGER, episodes, outcomeOf } from '../lib/timing/paceledger.mjs';

function main() {
  let rows = [];
  try { rows = fs.readFileSync(PACE_LEDGER, 'utf8').split(/\r?\n/).filter(Boolean).map(l => JSON.parse(l)); } catch { /* absent until the first watch pass with a held ask */ }
  const events = JSON.parse(fs.readFileSync(path.join(REPO_DIR, 'fills.json'), 'utf8')).events.slice().sort((a, b) => a.ts - b.ts);
  const eps = episodes(rows).map(ep => ({ ...ep, ...outcomeOf(ep, events) }));
  if (process.argv.includes('--json')) { console.log(JSON.stringify(eps.map(({ rows: rs, ...e }) => ({ ...e, nRows: rs.length })), null, 1)); return; }
  if (!rows.length) { console.log(`pace ledger empty (${PACE_LEDGER}): rows accrue from watch passes with a held ask`); return; }
  const day = ts => new Date(ts * 1000).toLocaleDateString('en-CA');
  const tally = eps.reduce((m, e) => (m[e.outcome] = (m[e.outcome] || 0) + 1, m), {});
  console.log(`${rows.length} rows, ${eps.length} ask episodes on ${new Set(eps.map(e => e.itemId)).size} items, ${day(rows[0].ts)} → ${day(rows.at(-1).ts)}`);
  console.log('outcomes: ' + Object.entries(tally).map(([k, n]) => `${k} ${n}`).join(', '));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
