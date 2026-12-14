#!/usr/bin/env node
/**
 * bigticket-base.test.mjs — PLAN-BIG-TICKET BT3: verify-pick's base token (description only: never moves the
 * status; older extreme first so a faller reads ↘), watch's once-per-episode `· undeclared` prompt riding the
 * rendered line (never the verdict string), and declare-thesis refusing a placeholder value.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { fieldsFrom, formatLine, judge, baseRange, baseToken, BASE_LOOKBACK_DAYS } from '../commands/verify-pick.mjs';
import { undeclaredPrompt } from '../lib/thesis/watchstate.mjs';
import { undeclaredStem, withSuffix, briefRowLines } from '../commands/watch-positions.mjs';
import { placeholderFlagError } from '../commands/declare-thesis.mjs';
import { briefLine, briefDot } from '../../js/watchcore.js';
import { heldNoteBlock } from '../lib/render/emit.mjs';

let pass = 0;
const ok = (name, fn) => { fn(); pass++; console.log('  ✓ ' + name); };

// 50 complete days of 1h rows; lowOf(daysAgo) sets each day's low (high = low + 1m).
const mid = new Date(); mid.setHours(0, 0, 0, 0);
const mkDeep = lowOf => {
  const series = [];
  for (let d = 50; d >= 1; d--) for (let h = 0; h < 24; h++) {
    const low = lowOf(d);
    series.push({ timestamp: Math.floor((mid.getTime() - d * 86400000 + h * 3600000) / 1000),
      avgLowPrice: low, avgHighPrice: low + 1_000_000, lowPriceVolume: 5, highPriceVolume: 5 });
  }
  return { series, basis: { archiveFrom: series[0].timestamp, liveFrom: null, gapHours: 0 } };
};
const md = daysAgo => {
  const t = new Date(mid.getTime() - daysAgo * 86400000);
  return `${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
};
const falling = mkDeep(d => 15_000_000 + d * 100_000), rising = mkDeep(d => 20_000_000 - d * 100_000);
const latest = { low: 15_500_000, high: 15_600_000 };
const pick = (bid, d) => fieldsFrom({ name: 'X', bid, ask: bid + 600_000, trio: null, series: null, latest, limit: null, deep: d });
const line = f => formatLine(f, judge(f));
const fmtN = n => n.toLocaleString('en-US');
const TOKEN = / · base \d+d live p\d+ [↗↘] [\d,]+ \(\d\d-\d\d\) → [\d,]+ \(\d\d-\d\d\)/;

console.log('BT3 base token (verify-pick):');

ok('a ≥10m bid with archive rows carries one base token over the lookback', () => {
  const b = baseRange(falling, latest);
  assert.equal(b.n, BASE_LOOKBACK_DAYS);
  assert.equal(b.floor, 15_100_000);
  assert.ok(b.ceiling >= 20_500_000 && b.ceiling <= 20_600_000, `${b.ceiling}`);   // a DST shift can move one hour across days
  const l = line(pick(16_000_000, falling));
  assert.equal((l.match(/ · base /g) || []).length, 1, l);
  assert.ok(TOKEN.test(l), l);
});

ok('direction: a faller reads ↘ ceiling then floor, a riser ↗ floor then ceiling; p is the LIVE position', () => {
  const fall = line(pick(16_000_000, falling));
  assert.ok(fall.includes(` · base 45d live p7 ↘ ${fmtN(baseRange(falling, latest).ceiling)} (${md(45)}) → 15,100,000 (${md(1)})`), fall);
  const rise = line(pick(16_000_000, rising));
  const r = baseRange(rising, latest);
  assert.ok(rise.includes(`↗ ${fmtN(r.floor)} (${md(45)}) → ${fmtN(r.ceiling)} (${md(1)})`), rise);
});

ok('a riser that gave a third or more back adds a ↘ live leg; a faller at its low adds none (Torva 12-10)', () => {
  const torva = { n: 45, floor: 369_734_007, floorDay: '2026-11-18', ceiling: 430_047_558, ceilingDay: '2026-11-27', live: 403_000_000 };
  torva.pos = (torva.live - torva.floor) / (torva.ceiling - torva.floor);
  assert.equal(baseToken(torva)[0], 'base 45d live p55 ↗ 369,734,007 (11-18) → 430,047,558 (11-27) ↘ live 403,000,000');
  assert.ok(!baseToken({ ...torva, live: 425e6, pos: (425e6 - torva.floor) / (torva.ceiling - torva.floor) })[0].includes('live 425'), 'near the high: no leg');
  const helm = { n: 45, floor: 84_996_020, floorDay: '2026-12-06', ceiling: 167_622_618, ceilingDay: '2026-10-30', live: 85.5e6, pos: 0.01 };
  assert.equal(baseToken(helm)[0], 'base 45d live p1 ↘ 167,622,618 (10-30) → 84,996,020 (12-06)');
});

ok('no archive rows → no token, and the line is otherwise byte-identical', () => {
  const lw = line(pick(16_000_000, falling));
  assert.equal(line(pick(16_000_000, { series: falling.series, basis: { archiveFrom: null } })), lw.replace(TOKEN, ''));
  assert.equal(line(pick(16_000_000, null)), lw.replace(TOKEN, ''));
});

ok('a sub-10m bid never carries the token', () => {
  const f = pick(9_999_999, falling);
  assert.equal(f.base, null);
  assert.ok(!TOKEN.test(line(f)));
});

ok('the token moves no status: judge() is identical with and without it', () => {
  const a = pick(16_000_000, falling), b = pick(16_000_000, null);
  assert.ok(a.base && !b.base);
  assert.deepEqual(judge(a), judge(b));
});

console.log('\nBT3 undeclared prompt (watch):');

ok('pass 1 prompts, pass 2 does not, a new holding episode prompts again', () => {
  const p1 = undeclaredPrompt(null, { bigUnit: true, declared: false, episodeTs: 100 });
  assert.equal(p1.prompt, true);
  const p2 = undeclaredPrompt({ undeclaredPromptedEp: p1.promptedEp }, { bigUnit: true, declared: false, episodeTs: 100 });
  assert.equal(p2.prompt, false);
  assert.equal(p2.promptedEp, 100, 'carried forward');
  assert.equal(undeclaredPrompt({ undeclaredPromptedEp: 100 }, { bigUnit: true, declared: false, episodeTs: 200 }).prompt, true);
});

ok('never on a declared lot or a sub-10m unit', () => {
  assert.equal(undeclaredPrompt(null, { bigUnit: true, declared: true, episodeTs: 1 }).prompt, false);
  assert.equal(undeclaredPrompt(null, { bigUnit: false, declared: false, episodeTs: 1 }).prompt, false);
});

ok('the stem is a suffix with the declare-thesis command and no pre-filled abort level', () => {
  const s = undeclaredStem('Primordial boots');
  assert.ok(s.startsWith(' · undeclared — node pipeline/commands/declare-thesis.mjs set "Primordial boots" '), s);
  assert.ok(s.includes('--tripwire <abort gp>') && !/--tripwire \d/.test(s), s);
});

ok('the brief row keeps its dot and verdict: the suffix rides after the rendered line', () => {
  const stem = undeclaredStem('X');
  const row = { verdict: 'CUT-CANDIDATE', name: 'X', position: '×3 @ 16.60m', listAt: 16_540_000, breakEven: 16_940_000 };
  const [withIt] = briefRowLines([{ ...row, suffix: stem }]);
  assert.equal(withIt, briefLine(row) + stem);
  assert.ok(withIt.startsWith(briefDot('CUT-CANDIDATE')), withIt);
  assert.deepEqual(briefRowLines([row]), [briefLine(row)], 'no suffix → unchanged');
  const src = readFileSync(new URL('../commands/watch-positions.mjs', import.meta.url), 'utf8');
  assert.ok(src.includes("briefRows.push({ verdict: heldVer, name, position: heldPos, listAt: heldLa, breakEven: be, suffix: it._undeclared });"), 'the held call site passes the suffix apart from the verdict');
  assert.ok(src.includes("BRIEF ? [...briefRowLines(briefRows), ...swingDue, ...entryNotes, ...laneWarningLines(lane, '  ▣ ')]") && src.includes('notes.push(...withSuffix(heldNoteBlock({'), 'both render paths append after rendering; --brief (the loop) carries due Swing cuts and the Swing bid notes off the entry cards');
  assert.ok(src.includes("realLog(quietLine(headlineText, rel, alerts, [freedLine, blindLine, ...swingDue, ...entryNotes, ...laneWarningLines(lane, '  ▣ ')]))"), 'the quiet run carries them too');
  assert.ok(src.includes('const n = entryNote(it.name, x, fmtP);') && src.includes('if (n && !entryNotes.includes(`  ▣ ${n}`)) entryNotes.push('), 'the Swing bid and sold-keep notes come from the entry card, once each');
});

ok('the note block keeps its verdict line and only the header gains the suffix', () => {
  const stem = undeclaredStem('X');
  const block = heldNoteBlock({ name: 'X', verdict: 'CUT-CANDIDATE @ 16.53m — persistence', listAt: 16_540_000, breakEven: 16_940_000 });
  const out = withSuffix(block, stem);
  assert.equal(out[0], block[0] + stem);
  assert.deepEqual(out.slice(1), block.slice(1));
  assert.deepEqual(withSuffix(block, null), block);
});

console.log('\nBT3 declare-thesis placeholder refusal:');

ok('a placeholder or non-numeric --tripwire/--exit, or a placeholder --path, is refused', () => {
  assert.match(placeholderFlagError({ path: 'value-hold', tripwire: '<abort gp>' }), /--tripwire .*placeholder/);
  assert.match(placeholderFlagError({ path: 'value-hold', exit: 'soon' }), /--exit .*not a number/);
  assert.match(placeholderFlagError({ path: '<key>', tripwire: '15.5m' }), /--path .*placeholder/);
  assert.equal(placeholderFlagError({ path: 'value-hold', tripwire: '15.5m', exit: '17m' }), null);
});

ok('the CLI exits 1 on the pasted stem before touching any store', () => {
  const cli = fileURLToPath(new URL('../commands/declare-thesis.mjs', import.meta.url));
  const r = spawnSync(process.execPath, [cli, 'set', '13239', '<plan>', '--path', '<key>', '--tripwire', '<abort gp>'], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /REFUSED — --tripwire "<abort gp>" is a placeholder/);
});

console.log(`\nAll ${pass} BT3 checks passed.`);
