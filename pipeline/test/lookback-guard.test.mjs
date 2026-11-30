/* lookback-guard.test.mjs — read-window-range.mjs --lookback deepens DESCRIPTION only (PLAN-ARCHIVE-HISTORY HD1).
 * phase() on 180d of history flips 82 of the top 300 items (75 to `base`, switching off the post-shock forecast
 * refusal), so no guard or estimator may receive the deep series. Structural: every call of a guarded function in
 * the source is scanned for the deep identifiers; the one allowed call builds the display table. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = fs.readFileSync(path.join(HERE, '..', 'commands', 'read-window-range.mjs'), 'utf8');
const GUARDED = ['phase', 'trajectoryRead', 'floorCeilingTrack', 'driftExitFrom', 'hourProfile', 'windowStats',
  'deriveDiurnalRange', 'windowReliability', 'askExitRead', 'reachMargin', 'hourlyLMH', 'askReachDecay',
  'estimatePair', 'recencySplit', 'reachedDays', 'touchedDays', 'placement'];
const DEEP = /\b(deep|deepStats|rows)\b/;
const ALLOWED = /const deepStats = deep \? windowStats\(deep\.series, \{ nights: LOOKBACK, wStart: 0, wEnd: 0 \}\)/;

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('  ✓ ' + name); };

export function deepLeaks(src) {
  const leaks = [];
  const re = new RegExp(`\\b(${GUARDED.join('|')})\\(`, 'g');
  let m;
  while ((m = re.exec(src))) {
    const stmtEnd = src.indexOf(';', m.index);
    const lineStart = src.lastIndexOf('\n', m.index) + 1;
    const stmt = src.slice(lineStart, stmtEnd < 0 ? src.length : stmtEnd + 1);
    const args = src.slice(m.index + m[0].length, stmtEnd < 0 ? src.length : stmtEnd);
    if (DEEP.test(args) && !ALLOWED.test(stmt)) leaks.push(`${m[1]}: ${stmt.trim().slice(0, 120)}`);
  }
  return leaks;
}

ok('no guard or estimator in read-window-range.mjs receives the --lookback deep series', () => {
  assert.ok(ALLOWED.test(SRC), 'the allowed display-table call moved or changed: update ALLOWED deliberately');
  assert.deepEqual(deepLeaks(SRC), []);
});

ok('the scan catches a leak (mutation check)', () => {
  const mutated = SRC.replace('const fcPhase = phase(series);', 'const fcPhase = phase(deep ? deep.series : series);');
  assert.notEqual(mutated, SRC, 'mutation anchor missing');
  assert.equal(deepLeaks(mutated).length, 1);
  const mutated2 = SRC.replace('const tr = trajectoryRead(tdays,', 'const tr = trajectoryRead(rows,');
  assert.notEqual(mutated2, SRC, 'mutation anchor missing');
  assert.equal(deepLeaks(mutated2).length, 1);
});

console.log(`All ${n} checks passed.`);
