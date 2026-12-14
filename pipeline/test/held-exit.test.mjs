/* held-exit.test.mjs — the exit card (CRD2): who decides from the plan record, rungs over rolling 24h days grouped by
 * playbook, a Swing lot's two exits, the week line, and watch and quote printing the same card for the same lot. */
import assert from 'node:assert/strict';
import { exitCard, formatExitCard, ret30From, rollingDays, reachOn } from '../lib/market/held-exit.mjs';
import { windowStats } from '../../js/windowread.mjs';
import { watchExitCard } from '../commands/watch-positions.mjs';
import { positionExitCard } from '../commands/quote-items.mjs';
import { fmtP } from '../../js/money-format.js';

let pass = 0;
const ok = (name, fn) => { fn(); pass++; console.log('  ✓ ' + name); };
console.log('exit card:');

const HMS = 3600000;
const mid = new Date(2026, 11, 11, 12).getTime();
const day0 = new Date(2026, 11, 11).getTime();
const pt = (ms, lo, hi) => ({ timestamp: Math.floor(ms / 1000), avgLowPrice: lo, avgHighPrice: hi, lowPriceVolume: 5, highPriceVolume: 5 });
// 7 calendar days, day d tops at 1,000 + 20·(7 − d) (the newest highest), lows 900; today tops at 1,050 until noon.
const ts1h = [];
for (let d = 7; d >= 1; d--) for (let h = 0; h < 24; h++) ts1h.push(pt(day0 - d * 86400000 + h * HMS, 900, 1000 + 20 * (7 - d)));
for (let h = 0; h < 12; h++) ts1h.push(pt(day0 + h * HMS, 950, 1050));
const row = { optSell: 1060, quickSell: 990 };
const base = { avgCost: 950, be: 980, row, ts1h, nowMs: mid };
const thesis = { id: 9, exitPrice: 1100, tripwire: 900, horizon: '2026-12-20', window: '1-3' };

const cutTs = mid / 1000 + 5 * 86400;
const exits = { A: { which: 'A', days: 7, listAt: 1040, cutTs, cutLabel: '2026-12-16 12:00', due: false, reach: { hit: 6, n: 7, last24: true } },
  B: { which: 'B', days: 14, listAt: 1080, cutTs: cutTs + 7 * 86400, cutLabel: '2026-12-23 12:00', due: false, reach: { hit: 4, n: 7, last24: true } } };
const swingOf = (exitPlan, source = 'inferred', more = {}) => ({ record: { id: 9, playbook: 'swing', entry: 950, exit: exits[exitPlan].listAt, cutTs: exits[exitPlan].cutTs,
  abort: null, declaredTs: source === 'declared' ? mid / 1000 : null, source, exitPlan }, exits, ownAsk: null, under: false, whole: true, covered: 3, total: 3, ...more });

ok('no plan record: TODAY decides at the verdict price, and the head always carries list @ and BE', () => {
  const x = exitCard({ ...base, verdictListAt: 1060 });
  assert.deepEqual([x.inCharge, x.plan.price, x.plan.playbook, x.record], ['today', 1060, 'flip', null]);
  assert.match(formatExitCard(x, fmtP)[0], /^exit: TODAY decides — list @ 1,060 \(BE 980\)$/);
});
ok('a declared override in force decides through its plan record; out of date, or not applied by the frame, hands back to today', () => {
  const x = exitCard({ ...base, verdictListAt: 1100, thesis, planInForce: true });
  assert.deepEqual([x.inCharge, x.record.playbook, x.record.abort], ['plan', 'override', 900]);
  assert.match(formatExitCard(x, fmtP)[0], /^exit: PLAN decides \(declared override\) — list @ 1,100 \(BE 980\) in 1-3h by 2026-12-20 · abort < 900 \(today's rungs are context\)$/);
  assert.equal(exitCard({ ...base, verdictListAt: 1060, thesis: { ...thesis, horizon: '2026-12-01' }, planInForce: true }).inCharge, 'today');
  assert.equal(exitCard({ ...base, verdictListAt: 1060, thesis }).inCharge, 'today', 'a plan the frame is not applying (no tripwire, or breached) never decides');
  assert.equal(exitCard({ ...base, thesis, planInForce: true }).plan.price, 1100, 'no verdict price: the record\'s exit');
});
ok('rungs: reach counts rolling 24h days ending now, the last 24h is flagged, net is after tax, under-BE is marked', () => {
  const x = exitCard({ ...base, verdictListAt: 1060 });
  const top = x.rungs.find(r => r.price === 1060), clear = x.rungs.find(r => r.price === 990);
  assert.deepEqual(top.reach, { hit: 5, n: 7, last24: true }, 'rolling day k tops at calendar day k\'s high; the last 24h holds yesterday afternoon');
  assert.equal(top.net, 1060 - 21 - 950);
  assert.deepEqual(clear.reach, { hit: 7, n: 7, last24: true }); assert.equal(clear.underBe, false);
  assert.equal(exitCard({ ...base, be: 1000, verdictListAt: 1060 }).rungs.find(r => r.price === 990).underBe, true);
  assert.match(formatExitCard(x, fmtP)[1], /^ {2}rungs \(rolling days · 1h · live record\): list = band top 1,060 5\/7d \(last 24h ✓\) \+89\/u · /);
});
ok('09:00: a peak at 20:00 yesterday is missed by the calendar day ("today ✗") and caught by the rolling last 24h ("last 24h ✓")', () => {
  const nine = new Date(2026, 11, 11, 9).getTime(), s = [];
  for (let d = 7; d >= 1; d--) for (let h = 0; h < 24; h++) s.push(pt(day0 - d * 86400000 + h * HMS, 900, d === 1 && h === 20 ? 1100 : 1000));
  for (let h = 0; h < 9; h++) s.push(pt(day0 + h * HMS, 900, 1000));
  const cal = windowStats(s, { nights: 14, wStart: 0, wEnd: 0, now: new Date(nine) });
  assert.ok(cal.forming.hi < 1100, 'calendar: today has not reached 1,100');
  const x = exitCard({ avgCost: 950, be: 980, row: { optSell: 1100, quickSell: 990 }, ts1h: s, nowMs: nine, verdictListAt: 1100 });
  const r = x.rungs.find(q => q.price === 1100);
  assert.deepEqual(r.reach, { hit: 1, n: 7, last24: true });
  assert.match(formatExitCard(x, fmtP)[1], /list = band top 1,100 1\/7d \(last 24h ✓\)/);
});
ok('rollingDays: archive rows (ts) read like API rows (timestamp); an empty day has no high', () => {
  const now = day0 + 12 * HMS;
  const d = rollingDays([{ ts: now / 1000 - 600, avgHighPrice: 7, avgLowPrice: 5 }], now, 3);
  assert.deepEqual(d.map(x => x.hi), [null, null, 7]);
  assert.deepEqual(reachOn(d, 7), { hit: 1, n: 1, last24: true });
  assert.equal(reachOn([], 7), null);
});
ok('a Swing lot: the plan record picks the exit and the price; both exits print on 5m with cut dates and proof; Flip rungs are context', () => {
  const a = exitCard({ ...base, verdictListAt: 1060, swing: swingOf('A', 'declared') });
  assert.deepEqual([a.inCharge, a.plan.playbook, a.plan.price, a.plan.word, a.plan.detail], ['plan', 'swing', 1040, 'SWING', 'exit A · cut 2026-12-16 12:00']);
  const L = formatExitCard(a, fmtP);
  assert.match(L[0], /^exit: PLAN decides \(Swing exit A, declared\) — list @ 1,040 \(BE 980\) · cut 2026-12-16 12:00$/);
  assert.match(L[1], /^ {2}Swing rungs \(rolling days · 5m · in-sample · forward log pending\): exit B 1,080 4\/7d \(last 24h ✓\) \+109\/u · cut 2026-12-23 12:00 · exit A \(plan\) 1,040 6\/7d/);
  assert.match(L[2], /^ {2}today's rungs \(rolling days · 1h · live record\): band top 1,060 /);
  assert.doesNotMatch(L[2], /list|plan/, 'the verdict price is not a rung of a Swing-decided lot');
  const b = exitCard({ ...base, verdictListAt: 1060, swing: swingOf('B') });
  assert.deepEqual([b.plan.price, b.record.exitPlan], [1080, 'B']);
  assert.match(formatExitCard(b, fmtP)[0], /\(Swing exit B, default\) — list @ 1,080/);
  const asked = exitCard({ ...base, swing: { ...swingOf('A'), ownAsk: 1045, record: { ...swingOf('A').record, exit: 1045 } } });
  assert.equal(asked.plan.price, 1045, 'the record\'s exit carries his higher ask');
  assert.match(formatExitCard(asked, fmtP)[0], /\(Swing exit A, your ask @ 1,045\)/);
});
ok('a Swing cut past its date: CUT at the live price; a frame beats Swing; a part-Swing holding stays on today', () => {
  const late = { ...swingOf('A'), record: { ...swingOf('A').record, cutTs: mid / 1000 - 60 } };
  const x = exitCard({ ...base, swing: late });
  assert.deepEqual([x.plan.word, x.plan.due, x.plan.price], ['CUT (day-7)', true, 990]);
  assert.match(formatExitCard(x, fmtP)[0], /day-7 cut due: sell at market @ 990 \(BE 980\)$/);
  const f = exitCard({ ...base, verdictListAt: 1100, thesis, planInForce: true, swing: swingOf('B') });
  assert.deepEqual([f.record.playbook, f.plan.price], ['override', 1100]);
  assert.match(formatExitCard(f, fmtP)[1], /^ {2}Swing rungs /, 'Swing rungs stay as context under a frame');
  const part = exitCard({ ...base, verdictListAt: 1060, swing: swingOf('B', 'inferred', { whole: false, covered: 2, total: 5 }) });
  assert.equal(part.inCharge, 'today');
  assert.match(formatExitCard(part, fmtP)[1], /exit B 1,080 .* · covers 2 of 5 units: today decides$/);
});
ok('near-duplicate rungs merge into one labelled rung', () => {
  const x = exitCard({ ...base, row: { optSell: 1060, quickSell: 1061 }, verdictListAt: 1060 });
  assert.equal(x.rungs.filter(r => Math.abs(r.price - 1060) <= 1).length, 1);
  assert.match(x.rungs[0].label, /^list = band top = .*clear now$/);
});
ok('week line is context only and prints the 7d position, 14d base and 30d change when given', () => {
  const x = exitCard({ ...base, verdictListAt: 1060, basePos: { pct: 7, label: 'decaying' }, ret30: 0.012 });
  const w = formatExitCard(x, fmtP).at(-1);
  assert.match(w, /^ {2}week: live at \d+% of the 7d range · 14d base 7% decaying · 30d \+1\.2% .*\(context, not a forecast\)$/);
});
ok('ret30From reads ~30 days back and refuses a short series', () => {
  const s = Array.from({ length: 140 }, (_, i) => ({ ts: i * 21600, mid: 1000 + i }));
  assert.ok(Math.abs(ret30From(s) - (1139 / (1139 - 120) - 1)) < 1e-9);
  assert.equal(ret30From(s.slice(-20)), null);
  assert.equal(ret30From(null), null);
});
ok('no series: rungs carry no reach and the card still prints its price', () => {
  const x = exitCard({ avgCost: 950, be: 980, row, verdictListAt: 1060 });
  assert.equal(x.rungs[0].reach, null);
  assert.match(formatExitCard(x, fmtP)[0], /list @ 1,060/);
});
ok('watch and quote print the same card for the same lot (Flip, frame and Swing; the week line included)', () => {
  const daily = Array.from({ length: 140 }, (_, i) => ({ ts: mid / 1000 - (139 - i) * 21600, mid: 1000 + (i % 9) }));
  for (const [th, frame, swing] of [[null, false, null], [thesis, true, null], [null, false, swingOf('A', 'declared')]]) {
    const display = { frame };
    const w = watchExitCard({ avgCost: 950, _thesis: th, _display: display, _swing: swing, ts1h }, { be: 980, row, verdictListAt: 1060, daily, nowMs: mid });
    const q = positionExitCard({ avgCost: 950, be: 980, row, display, thesisEntry: th, ts1h, daily, swing, verdictListAt: 1060, nowMs: mid });
    assert.deepEqual(formatExitCard(w, fmtP), formatExitCard(q, fmtP));
    assert.match(formatExitCard(w, fmtP).at(-1), /14d base|30d/, 'both surfaces carry the week inputs');
  }
});

console.log(`\nAll ${pass} checks passed.`);
