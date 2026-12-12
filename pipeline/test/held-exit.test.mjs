/* held-exit.test.mjs — the held-lot sell card: who decides, one price, rungs with reach and net, week context. */
import assert from 'node:assert/strict';
import { heldExit, formatHeldExit, ret30From } from '../lib/market/held-exit.mjs';
import { fmtP } from '../../js/money-format.js';

let pass = 0;
const ok = (name, fn) => { fn(); pass++; console.log('  ✓ ' + name); };
console.log('held-exit card:');

const mid = new Date(2026, 11, 11, 12).getTime();
const day0 = new Date(2026, 11, 11).getTime();
// 7 finished days, day d tops at 1,000 + 20·d (the newest highest), lows 900; today tops at 1,050 so far.
const ts1h = [];
for (let d = 7; d >= 1; d--) for (let h = 0; h < 24; h++)
  ts1h.push({ timestamp: Math.floor((day0 - d * 86400000 + h * 3600000) / 1000), avgLowPrice: 900, avgHighPrice: 1000 + 20 * (7 - d), lowPriceVolume: 5, highPriceVolume: 5 });
for (let h = 0; h < 12; h++) ts1h.push({ timestamp: Math.floor((day0 + h * 3600000) / 1000), avgLowPrice: 950, avgHighPrice: 1050, lowPriceVolume: 5, highPriceVolume: 5 });
const row = { optSell: 1060, quickSell: 990 };
const base = { avgCost: 950, be: 980, row, ts1h, nowMs: mid };

ok('no declared plan: TODAY decides at the verdict price, and the head always carries list @ and BE', () => {
  const x = heldExit({ ...base, verdictListAt: 1060 });
  assert.equal(x.inCharge, 'today'); assert.equal(x.plan.price, 1060);
  assert.match(formatHeldExit(x, fmtP)[0], /^exit: TODAY decides — list @ 1,060 \(BE 980\)$/);
});
ok('a declared unexpired plan decides; an expired one hands back to today', () => {
  const thesis = { exitPrice: 1100, tripwire: 900, horizon: '2026-12-20', window: '1-3' };
  const x = heldExit({ ...base, verdictListAt: 1100, thesis, planInForce: true });
  assert.equal(x.inCharge, 'plan');
  assert.match(formatHeldExit(x, fmtP)[0], /PLAN decides — list @ 1,100 \(BE 980\) in 1-3h by 2026-12-20 · abort < 900 \(today's rungs are context\)/);
  assert.equal(heldExit({ ...base, verdictListAt: 1060, thesis: { ...thesis, horizon: '2026-12-01' }, planInForce: true }).inCharge, 'today');
  assert.equal(heldExit({ ...base, verdictListAt: 1060, thesis }).inCharge, 'today', 'a plan the frame is not applying (no tripwire, or breached) never decides');
});
ok('rungs: reach counts finished days, today is flagged, net is after tax, under-BE is marked', () => {
  const x = heldExit({ ...base, verdictListAt: 1060 });
  const top = x.rungs.find(r => r.price === 1060), clear = x.rungs.find(r => r.price === 990);
  assert.deepEqual(top.reach, { hit: 7 - 3, n: 7 }, 'days topping at 1,060+ are the newest four');
  assert.equal(top.today, false);
  assert.equal(top.net, 1060 - 21 - 950);
  assert.equal(clear.today, true); assert.equal(clear.underBe, false);
  assert.equal(heldExit({ ...base, be: 1000, verdictListAt: 1060 }).rungs.find(r => r.price === 990).underBe, true);
});
ok('near-duplicate rungs merge into one labelled rung', () => {
  const x = heldExit({ ...base, row: { optSell: 1060, quickSell: 1061 }, verdictListAt: 1060 });
  assert.equal(x.rungs.filter(r => Math.abs(r.price - 1060) <= 1).length, 1);
  assert.match(x.rungs[0].label, /^list = band top = .*clear now$/);
});
ok('week line is context only and prints the 7d position, 14d base and 30d change when given', () => {
  const x = heldExit({ ...base, verdictListAt: 1060, basePos: { pct: 7, label: 'decaying' }, ret30: 0.012 });
  const w = formatHeldExit(x, fmtP).at(-1);
  assert.match(w, /^ {2}week: live at \d+% of the 7d range · 14d base 7% decaying · 30d \+1\.2% .*\(context, not a forecast\)$/);
});
ok('ret30From reads ~30 days back and refuses a short series', () => {
  const s = Array.from({ length: 140 }, (_, i) => ({ ts: i * 21600, mid: 1000 + i }));
  assert.ok(Math.abs(ret30From(s) - (1139 / (1139 - 120) - 1)) < 1e-9);
  assert.equal(ret30From(s.slice(-20)), null);
  assert.equal(ret30From(null), null);
});
ok('no series: rungs carry no reach and the card still prints its price', () => {
  const x = heldExit({ avgCost: 950, be: 980, row, verdictListAt: 1060 });
  assert.equal(x.rungs[0].reach, null);
  assert.match(formatHeldExit(x, fmtP)[0], /list @ 1,060/);
});

console.log(`\nAll ${pass} checks passed.`);
