#!/usr/bin/env node
/**
 * emit.test.mjs — the watch-positions.mjs per-HELD-item emit contract (chunk V5).
 *
 * emit.mjs orders + formats the already-computed pieces of a held-lot note block into ONE stable,
 * consistently-ordered shape. It decides nothing (V5 is output-format-only). This pins the contract
 * so a future editor can't silently drop the guaranteed sell field or re-order the block.
 *
 * BUSINESS REQUIREMENTS (what must not break):
 *   - The block ALWAYS emits a sell line (`sell: list @ X · break-even Y`) on a held lot — the
 *     standing user rule (Ben, 2026-07-06): always state the sell price for every held item.
 *   - Field ORDER is fixed: verdict → conviction → Δ → tripwire → sell. Optional fields drop out
 *     when null, WITHOUT shifting the sell line off the end.
 *   - `heldListAt` prefers the shared momVerdict's listAt; falls back to band-top-floored-at-BE,
 *     else max(instabuy, BE), else BE — never null when the lot is priceable.
 *
 * Synthetic fixtures only. Run: `node pipeline/test/emit.test.mjs` (exits non-zero on any failure).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fmtP } from '../../js/money-format.js';
import { askFrontierRead } from '../lib/market/levelvol.mjs';
import { heldNoteBlock, heldListAt, formatAsymFill, formatExitRungs, asymClassRateNote, formatAskFrontier, askFrontierNote,
  formatWindowExit, formatDiurnalLine, formatReachMargin,
  ASYM_RT_24H_PCT, ASYM_RT_24H_BIG_PCT, ASYM_MEASURED_ROWS } from '../lib/render/emit.mjs';

let pass = 0;
const ok = (name, fn) => { fn(); pass++; console.log('  ✓ ' + name); };

const sellLine = lines => lines.find(l => l.includes('sell: list @'));

/* --- reachRead — its position in the note contract ---------------------------------------------- */
ok('reachRead renders after marginBudget and before the guaranteed sell line', () => {
  // MUTANT: reorder reachRead before marginBudget — red. (After the sell line is already covered by
  // the sell-line-is-LAST case below; this case earns its keep on the marginBudget ordering alone.)
  const lines = heldNoteBlock({
    name: 'Dragon warhammer', verdict: 'HOLD.',
    marginBudget: 'margin budget: given back 6.2% of the original ask',
    reachRead: 'reach: margin +275 today · cushion fading +49→+275 (7d)',
    listAt: 30_000_000, breakEven: 29_000_000,
  });
  assert.equal(lines.length, 4);
  assert.ok(lines[1].includes('margin budget'));
  assert.ok(lines[2].includes('reach: margin'));
  assert.ok(lines[3].startsWith('    sell: list @'));
});

/* --- the sell line is ALWAYS present, and is always LAST -------------------------------------- */
ok('a quiet held lot (no conviction/delta/tripwire) still emits the sell line, last', () => {
  const lines = heldNoteBlock({
    name: 'Bandos chestplate', verdict: 'HOLD — list @ 21.1m (break-even-floored).',
    window: null, reliableReason: null,
    conviction: null, delta: null, tripwire: null,
    listAt: 21_100_000, breakEven: 20_500_000, fillProgress: 'NOT LISTED',
  });
  assert.equal(lines.length, 2);                 // header + guaranteed sell line only
  assert.ok(lines[0].startsWith('- Bandos chestplate:'));
  assert.equal(lines[1], '    sell: list @ 21.10m · break-even 20.50m · NOT LISTED');
});

ok('the sell line survives even when every optional field is present, and stays LAST', () => {
  const lines = heldNoteBlock({
    name: 'Twisted bow', verdict: 'CUT-CANDIDATE @ 1.63b — underwater.',
    window: 'ask 1.7b reached 3/7d', reliableReason: null,
    conviction: 'CUT-CANDIDATE armed — 1st underwater pass…',
    delta: 'Δ instabuy -12m (5m) · 2nd pass underwater',
    tripwire: 'support 1.60b (context — not a verdict)',
    listAt: 1_670_000_000, breakEven: 1_640_000_000, fillProgress: 'ask 5/10 @ 1.7b',
  });
  // order: header, conviction, delta, tripwire, sell
  assert.equal(lines.length, 5);
  assert.ok(lines[0].includes('CUT-CANDIDATE'));
  assert.ok(lines[1].includes('armed'));
  assert.ok(lines[2].startsWith('    Δ instabuy'));
  assert.ok(lines[3].startsWith('    support'));
  assert.equal(lines[4], '    sell: list @ 1.67b · break-even 1.64b · ask 5/10 @ 1.7b');
  assert.equal(sellLine(lines), lines[lines.length - 1]);  // ALWAYS last
});

ok('P4b: an optional path line slots between recovery and the sell line; omitted when null', () => {
  const base = {
    name: 'Decay knife', verdict: 'CUT-CANDIDATE @ 39.5k — underwater.',
    window: null, reliableReason: null,
    conviction: null, delta: null, tripwire: null, recovery: 'recovery-read: likely drops — decay',
    listAt: 42_000, breakEven: 42_000, fillProgress: null,
  };
  const withPath = heldNoteBlock({ ...base, path: 'path MIGRATED hold-recovery → cut 0.89 (support, not a verdict)' });
  assert.equal(withPath.length, 4);                       // header, recovery, path, sell
  assert.ok(withPath[1].includes('recovery-read'));
  assert.ok(withPath[2].includes('path MIGRATED'), 'the path line rides after recovery');
  assert.equal(sellLine(withPath), withPath[withPath.length - 1], 'the sell line is STILL last');
  // no path → byte-identical to the pre-P4b block
  const noPath = heldNoteBlock(base);
  assert.deepEqual(noPath, [withPath[0], withPath[1], withPath[3]]);
});

ok('window + reliability flag ride the header line; a null fillProgress drops from the sell line', () => {
  const lines = heldNoteBlock({
    name: 'Dragon bones', verdict: 'HOLD — list @ 2.5k.',
    window: 'ask 2.6k reached 5/7d', reliableReason: 'feed-inversion',
    conviction: null, delta: null, tripwire: null,
    listAt: 2500, breakEven: 2450, fillProgress: null,
  });
  assert.ok(lines[0].includes('· window ask 2.6k reached 5/7d'));
  assert.ok(lines[0].includes('· ⚠ feed-inversion'));
  assert.equal(lines[1], '    sell: list @ 2,500 · break-even 2,450');   // no trailing fill-progress
});

ok('optional pressure rides the header line between window and the reliability flag; omitted when null', () => {
  const base = {
    name: 'Dragon bones', verdict: 'HOLD — list @ 2.5k.',
    window: 'ask 2.6k reached 5/7d', reliableReason: 'feed-inversion',
    conviction: null, delta: null, tripwire: null,
    listAt: 2500, breakEven: 2450, fillProgress: null,
  };
  const withPress = heldNoteBlock({ ...base, pressure: 'buy 1.4×' });
  assert.ok(withPress[0].includes('· window ask 2.6k reached 5/7d · pressure buy 1.4× · ⚠ feed-inversion'));
  // no pressure → byte-identical to the pre-pressure block
  assert.deepEqual(heldNoteBlock(base), heldNoteBlock({ ...base, pressure: null }));
});

/* --- heldListAt precedence ------------------------------------------------------------------- */
ok('heldListAt prefers the momVerdict listAt when present', () => {
  const mv = { listAt: 18_550_000 };
  assert.equal(heldListAt({ quickSell: 18_100_000, optSell: 18_900_000 }, 18_000_000, mv), 18_550_000);
});

ok('no mv → band top when it clears break-even, else max(instabuy, BE), else BE', () => {
  // band top ≥ BE → band top
  assert.equal(heldListAt({ quickSell: 100, optSell: 130 }, 110, null), 130);
  // band top < BE → max(instabuy, BE) = BE here (instabuy 100 < BE 120)
  assert.equal(heldListAt({ quickSell: 100, optSell: 105 }, 120, null), 120);
  // band top < BE, instabuy > BE → instabuy
  assert.equal(heldListAt({ quickSell: 125, optSell: 105 }, 120, null), 125);
  // nothing priceable → degrade to BE (never null)
  assert.equal(heldListAt({ quickSell: null, optSell: null }, 120, null), 120);
});

/* --- depthReachClause: DELETED 2026-08-30 with the pressure exit retirement -------------------- */
// Its only render path was gated on the retired --pressure-exit trial. The retirement pin: the
// retired clause and its trial flag must not resurface in the two commands that carried them.
ok('RETIRED: depthReachClause and the --pressure-exit gate are gone from watch/quote', () => {
  const watch = fs.readFileSync('pipeline/commands/watch-positions.mjs', 'utf8');
  const quote = fs.readFileSync('pipeline/commands/quote-items.mjs', 'utf8');
  for (const [name, src] of [['watch-positions', watch], ['quote-items', quote]]) {
    assert.ok(!src.includes('depthReachClause('), name + ' no longer calls the deleted clause');
    assert.ok(!src.includes('PRESSURE_EXIT'), name + ' no longer branches on the retired trial flag');
  }
});

/* formatAsymFill — the ◆ asym fill clause pair. The BUSINESS REQUIREMENT: a quoted price must never be
   presented as the quantile level it was not measured at. asymEstimate's ordering guards can move
   bid/ask off the quantile levels, and when they do the clause names the LEVEL beside the price. No
   hit-count tally is printed (it was the quantile read back). */
const AP = { deepBid: 100, highReachAsk: 140, nDays: 14 };
const AE = { bid: 100, ask: 140, nDays: 14 };

ok('formatAsymFill: neither guard binds ⇒ plain price, no tally', () => {
  const af = formatAsymFill(AE, AP);
  assert.equal(af.askTxt, 'ask 140');
  assert.equal(af.bidTxt, 'deep-bid 100 (rest as optionality)');
});

ok('formatAsymFill: ask guard BINDS ⇒ names the live price AND the quantile level', () => {
  const af = formatAsymFill({ ...AE, ask: 150 }, AP);
  assert.equal(af.askTxt, 'ask 150 (= live instabuy, above the 140 high-reach level)');
});

ok('formatAsymFill: bid guard BINDS ⇒ same treatment, and it stays resting optionality', () => {
  const af = formatAsymFill({ ...AE, bid: 90 }, AP);
  assert.equal(af.bidTxt, 'deep-bid 90 (= live instasell, below the 100 flush level — rest as optionality)');
});

ok('formatAsymFill: states no EXECUTION claim and prints no k/Nd tally', () => {
  // quotecore.js's header records n=4 real round trips coming out REVERSED against the model's
  // quick legs. A draft of this clause said "clears now"/"buys now"; that verb must not return.
  const bound = formatAsymFill({ ...AE, ask: 150, bid: 90 }, AP);
  for (const t of [bound.askTxt, bound.bidTxt]) {
    assert.ok(!/clears now|buys now|fills now/.test(t), `execution claim leaked: ${t}`);
    assert.ok(!/\bprints\b|\bfills ~/.test(t), `present-tense reach claim leaked: ${t}`);
    assert.ok(!/\d+\/\d+d/.test(t), `in-sample tally leaked: ${t}`);
  }
});

ok('formatAsymFill: full-gp resolution — a sub-bucket guard gap must not render as two equal prices', () => {
  // `fmt` buckets to 0.1k above 1e3, which collapsed `ask 5,240 … 5,220` into "5.2k … 5.2k" —
  // a self-contradicting sentence. Same class d37e818 fixed for offer prices in read-schedule.
  const af = formatAsymFill({ ...AE, bid: 5000, ask: 5240 }, { ...AP, deepBid: 5000, highReachAsk: 5220 });
  assert.equal(af.askTxt, 'ask 5,240 (= live instabuy, above the 5,220 high-reach level)');
  assert.ok(!/5\.2k/.test(af.askTxt), 'bucketed rendering would make the two prices indistinguishable');
});

ok('formatAsymFill: above fmtP\'s 100k full-gp cutoff, a sub-bucket gap drops the level clause', () => {
  // fmtP falls back to fmt (0.1k buckets) at/above 100k, so a big-ticket guard binding by a few gp
  // renders both prices identically; at that resolution they ARE the same level, so plain is honest.
  const af = formatAsymFill({ ...AE, bid: 219_910, ask: 219_940 }, { ...AP, deepBid: 219_950, highReachAsk: 219_910 });
  assert.equal(af.askTxt, 'ask 219.9k', 'collapsed pair ⇒ no self-contradicting clause');
  assert.ok(!/above the/.test(af.askTxt) && !/below the/.test(af.bidTxt));
  // but a gap the display CAN resolve is still named
  const wide = formatAsymFill({ ...AE, ask: 220_200 }, { ...AP, highReachAsk: 218_500 });
  assert.equal(wide.askTxt, 'ask 220.2k (= live instabuy, above the 218.5k high-reach level)');
});

ok('formatAsymFill: degrades to null when there is no pair', () => {
  assert.equal(formatAsymFill(null, AP), null);
  assert.equal(formatAsymFill(AE, null), null);
  assert.equal(formatAsymFill({ ...AE, ask: null }, AP), null, 'no ask ⇒ nothing to say');
});


/* asymClassRateNote — the ONE-TIME class-rate footer (PLAN-PATIENT-PAIR §7). It exists because the
   levels are in-sample quantiles and a reader had to supply "so how often does this complete?"
   from nowhere. The measured answer is ~4.3%, so the wording has to survive being read by someone
   who wants it to be good news. */
ok('asymClassRateNote: names the measured rate, both strata, and refuses to be a per-row number', () => {
  const t = asymClassRateNote();
  assert.match(t, /4\.3%/, 'the pooled round trip is named');
  assert.match(t, /1\.5%/, 'the big-ticket stratum is named — it is the class the plan was written about');
  assert.match(t, /CLASS rate, not this row/, 'MUTANT: drop the class-vs-row disclaimer — red. 766 items, not this item');
  assert.match(t, /touched\/reached ≠ filled/, 'MUTANT: drop the upper-bound caveat — red');
  assert.match(t, /in-sample quantiles, NOT fill rates/, 'MUTANT: call the levels a fill rate — red');
  assert.doesNotMatch(t, /placeholder/i, 'they are no longer placeholders; they are measured, and measured wrong');
});

ok('asymClassRateNote: the numbers come from the exported constants, never a restated literal', () => {
  // This assertion was WRONG before, and green: it claimed "MUTANT: hardcode 4.3 in the template" would
  // go red, and hardcoding it left all checks passing — because interpolating a constant and pasting its
  // current value produce the identical STRING. A false mutant claim in a guard's own comment is the
  // failure class the repo's rule 10 anchors on, so the check is now on the SOURCE, where the difference
  // actually lives. MUTANT: replace either \${ASYM_RT_24H_PCT} or \${ASYM_RT_24H_BIG_PCT} in emit.mjs's
  // template with its literal value — red. Verified by applying exactly that.
  const src = fs.readFileSync(new URL('../lib/render/emit.mjs', import.meta.url), 'utf8');
  const body = src.slice(src.indexOf('export function asymClassRateNote'));
  const fn = body.slice(0, body.indexOf('\n}'));
  assert.ok(fn.includes('${ASYM_RT_24H_PCT}'), 'the pooled rate must be INTERPOLATED, not pasted');
  assert.ok(fn.includes('${ASYM_RT_24H_BIG_PCT}'), 'the big-ticket rate must be INTERPOLATED, not pasted');
  assert.doesNotMatch(fn, /\d+\.\d+%/, 'no bare decimal percentage literal may appear in the template');
  // and the rendered text still carries them (escaped — an unescaped '.' here matched "~4X3%").
  const esc = x => String(x).replace('.', '\\.');
  assert.match(asymClassRateNote(), new RegExp(`~${esc(ASYM_RT_24H_PCT)}% within 24h`));
  assert.match(asymClassRateNote(), new RegExp(`~${esc(ASYM_RT_24H_BIG_PCT)}% on`));
  assert.ok(ASYM_RT_24H_BIG_PCT < ASYM_RT_24H_PCT,
    'the big-ticket stratum converts WORSE than pooled — that ordering is the finding, not a typo');
});

/* --- EC5: held-lot exit rungs carry break-even; a rung under it is marked, never floored -------- */
ok('EC5: a rung under break-even is marked with its per-unit shortfall; others are not; BE shown', () => {
  const as = { q50: 30_800_000, q75: 31_200_000, everyDay: 30_120_000, recent50: 30_900_000 };
  const t = formatExitRungs(as, 30_520_000, fmtP);
  assert.match(t, /every-day 30\.12m ⚠ under BE by 400k/);
  assert.doesNotMatch(t, /~50% 30\.80m ⚠/);
  assert.doesNotMatch(t, /~75% 31\.20m ⚠/);
  assert.doesNotMatch(t, /recent-3 ~50% 30\.90m ⚠/);
  assert.match(t, /BE 30\.52m/);
});
ok('EC5: every rung clearing BE -> no warning; null BE -> no mark and no BE term', () => {
  const as = { q50: 31_000_000, q75: 32_000_000, everyDay: 30_600_000, recent50: null };
  assert.doesNotMatch(formatExitRungs(as, 30_520_000, fmtP), /⚠/);
  assert.doesNotMatch(formatExitRungs(as, null, fmtP), /⚠|BE/);
  assert.match(fs.readFileSync(new URL('../commands/quote-items.mjs', import.meta.url), 'utf8'), /formatWindowExit\(\{ aer, be,/, 'the held-lot call site passes break-even');
  assert.match(fs.readFileSync(new URL('../commands/quote-items.mjs', import.meta.url), 'utf8'), /hoursOk: windowReliability\(inp\.ts1h\)\.reliable !== false, fmt: fmtP \}\)/, 'the window-clear line prints exact gp');
});

const weAer = { nDays: 14, ask: { level: 7_812, reachedDays: 9, nDays: 14, placement: 0.6, recency: { recentHit: 2, recentDays: 3 } },
  askSide: { q50: 7_843, q75: 7_801, everyDay: 7_750, recent50: 7_820 }, grain5m: null };
const weArgs = { aer: weAer, be: 7_790, live: 7_805, peakWindow: { startH: 18, endH: 22 }, peakLevel: 7_861, fmt: fmtP };
ok('formatWindowExit: a reliable profile names the peak window; prices under 10k print exact gp', () => {
  const t = formatWindowExit(weArgs);
  assert.match(t, /peak window 18:00–22:00/);
  assert.match(t, /list 7,812 .* ~50% 7,843 .* live instabuy 7,805 .* peak level 7,861/);
  assert.doesNotMatch(t, /\d\.\dk/, 'no abbreviated price under 10k');
});
ok('formatWindowExit: an UNRELIABLE profile keeps the peak LEVEL and names no window', () => {
  const t = formatWindowExit({ ...weArgs, hoursOk: false });
  assert.doesNotMatch(t, /peak window \d|18:00/);
  assert.match(t, /peak level 7,861 \(hourly profile UNRELIABLE: no peak window\)/);
});
ok('formatDiurnalLine: levels always; dip/peak hours only on a reliable profile', () => {
  const prof = { dip: { startH: 3, endH: 6, level: 7_702 }, peak: { startH: 18, endH: 22, level: 7_861 }, amplitudePct: 0.02, trendPerDay: -12 };
  assert.match(formatDiurnalLine(prof), /^diurnal: dip 03:00–06:00.* 7,702 · peak 18:00–22:00.* 7,861 · amp 2\.0% · trend -12\/day$/);
  const u = formatDiurnalLine(prof, { hoursOk: false });
  assert.equal(u, 'diurnal: dip level 7,702 · peak level 7,861 (hourly profile UNRELIABLE: no window named) · amp 2.0% · trend -12/day');
});
ok('formatReachMargin: the cushion prints through the formatter it is given', () => {
  const rm = { cushionNow: 1_234, trend: 'fading', cushionFrom: 2_345, cushionTo: 1_234, nRecent: 3, pace: null };
  assert.match(formatReachMargin(rm, { fmt: fmtP }), /margin \+1,234 today · cushion ⚠ fading \+2,345→\+1,234/);
  assert.match(formatReachMargin(rm), /margin \+1\.2k today/, 'the default stays the compact formatter');
});

ok('formatAskFrontier: the exit price, the pace clause only when the ask is at or under it, and why it is missing', () => {
  const o = { qty: 990, fmt: fmtP }, fa = { ask: 4249, days: 8, today: true, k: 6, n: 8 };
  assert.match(formatAskFrontier(fa, { ...o, ask: 4149 }), /frontier ask 4,249: 990 traded .* ≥6 of 8 days .* your ask 4,149 is at or under it: a lagging pace alone/);
  assert.match(formatAskFrontier(fa, { ...o, ask: 4249 }), /at or under it/);
  assert.match(formatAskFrontier(fa, { ...o, ask: 4250 }), /your ask 4,250 is above it$/);
  assert.doesNotMatch(formatAskFrontier(fa, { ...o, ask: null }), /your ask/);
  assert.match(formatAskFrontier({ ask: null, days: 4, today: true, k: 6, n: 8 }, o), /none, 990 traded on only 4 of 8 days \(need 6\)/);
  assert.match(formatAskFrontier({ ask: null, days: 7, today: false, k: 6, n: 8 }, o), /none, 990 not traded in the last 24h/);
  assert.match(formatAskFrontier({ ask: null, short: true, seen: 3, n: 8 }, o), /only 3 of 8 days/);
  assert.match(formatAskFrontier({ ...fa, drift: -0.03 }, { ...o, ask: 4149 }), /is at or under it · the last 6h run 3% under the last 24h: .* does not hold an ask up$/);
  assert.match(formatAskFrontier({ ...fa, drift: -0.03 }, { ...o, ask: null }), /days \(front of queue; no fill time\) · the last 6h run 3% under/, 'the slide shows with no ask listed');
  assert.match(formatAskFrontier({ ...fa, drift: -0.005 }, { ...o, ask: 4149 }), /a lagging pace alone/, 'a sub-1% slide still protects');
  assert.equal(formatAskFrontier(null, o), null);
  const up = { ...fa, live: { state: 'through', use: 'confident', price: 4400, token: 'frontier ask 4,249 below the 4h range 4,350–4,420 · confident 4,400 (reached 5/8 days)' } };
  assert.match(formatAskFrontier(up, { ...o, ask: 4249 }), /no fill time\) · frontier ask 4,249 below the 4h range .* · your ask 4,249 is 151\/u under the confident level 4,400 \(sizing read; the exit card prices the lot\)$/, 'the frontier reports the gap, never a list price');
  assert.doesNotMatch(formatAskFrontier(up, { ...o, ask: 4249 }), /list @/);
  assert.match(formatAskFrontier(up, { ...o, ask: 4400 }), /your ask 4,400 is at or under it/);
  assert.match(formatAskFrontier(up, { ...o, ask: 4450 }), /your ask 4,450 is above it$/);
  assert.match(formatAskFrontier({ ...fa, live: { ...up.live, use: 'level', price: 4249 } }, { ...o, ask: 4249 }), /at or under it/, 'a held lot over 1 unit: token only, no reprice nudge');
  const warn = { ...fa, live: { state: 'away', price: 4249, token: '⚠ frontier ask 4,249 3.2 nets over the 4h range 4,100–4,180' } };
  assert.match(formatAskFrontier(warn, { ...o, ask: 4249 }), /no fill time\) · ⚠ frontier ask 4,249 3\.2 nets over .* at or under it/);
});

const end = 30 * 86400, nowMs = end * 1000;
const day = (d, p) => Array.from({ length: 288 }, (_, i) => ({ timestamp: end - (d + 1) * 86400 + i * 300, avgHighPrice: i === 0 ? p : null, highPriceVolume: i === 0 ? 10 : 0, lowPriceVolume: 0 }));
const week = [day(0, 7_812), ...Array.from({ length: 7 }, (_, d) => day(d + 1, 7_820 + d))].flat();

ok('the note is formatAskFrontier over askFrontierRead at the 5m-aligned end, exact gp by default', () => {
  const t = askFrontierNote({ live5m: week, itemId: 1, qty: 10, ask: 7_900, nowMs });
  assert.equal(t, formatAskFrontier(askFrontierRead({ arch5m: [], live5m: week, events: [], itemId: 1, qty: 10, endSec: end }), { qty: 10, ask: 7_900, fmt: fmtP }));
  assert.match(t, /^volume frontier ask 7,812: 10 traded/);
  assert.match(t, /your ask 7,900 is above it/);
});
ok('a short history says so instead of naming an ask', () => {
  assert.match(askFrontierNote({ live5m: week.slice(0, 288 * 3), itemId: 1, qty: 10, nowMs }), /only 3 of 8 days of 5m history/);
});
console.log(`\nAll ${pass} checks passed.`);
