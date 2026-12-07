#!/usr/bin/env node
/**
 * verify-coverage.test.mjs — every command that prints a buy price runs the verify check (PLAN-SURFACE-CONTEXT SVX9).
 *
 * BUSINESS REQUIREMENTS:
 *   - A command that renders a buy suggestion (the estimated pair, the soft-buy floor, the window agenda, the
 *     watchlist table, the scan digest) calls the shared verify entry in the same file.
 *   - A new command that renders one of those without verifying fails here until it verifies or is exempted
 *     with a reason.
 *
 * Structural: reads source text only. Run: `node pipeline/test/verify-coverage.test.mjs`.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'commands');
const SUGGESTS = /estPairCells\(|formatSoftBuy\(|buildAgenda\(|buildWatchlistReport\(|buildDigestBlock\(/;
const VERIFIES = /verifyBlock\(|verifyRows\(/;
const EXEMPT = { 'run-loop.mjs': 'relays agenda window times only; read-schedule.mjs verifies the levels' };

let pass = 0, fail = 0;
const ok = (name, fn) => { try { fn(); pass++; console.log(`  ✓ ${name}`); } catch (e) { fail++; console.log(`  ✗ ${name}\n    ${e.message}`); } };
const files = fs.readdirSync(DIR).filter(f => f.endsWith('.mjs')).map(f => ({ f, src: fs.readFileSync(path.join(DIR, f), 'utf8') }));

ok('every command that prints a buy suggestion verifies it', () => {
  const bare = files.filter(x => SUGGESTS.test(x.src) && !VERIFIES.test(x.src) && !EXEMPT[x.f]).map(x => x.f);
  assert.deepEqual(bare, []);
});
ok('the known surfaces are all found, so the pattern has not gone blind', () => {
  const found = files.filter(x => SUGGESTS.test(x.src)).map(x => x.f).sort();
  for (const f of ['quote-items.mjs', 'read-schedule.mjs', 'read-watchlist.mjs', 'screen-flip-niches.mjs']) assert.ok(found.includes(f), f);
  assert.ok(VERIFIES.test(files.find(x => x.f === 'watch-positions.mjs').src), 'resting bids');
});
ok('an exemption names a file that still exists and still suggests', () => {
  for (const f of Object.keys(EXEMPT)) assert.ok(files.some(x => x.f === f && SUGGESTS.test(x.src)), f);
});

console.log(`\nverify-coverage: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
