/* verify-pick.test.mjs — each rule flips on its own field; one definition of each number; the CLI's usage errors. */
import assert from 'node:assert/strict';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { subtractOwn } from '../lib/market/levelvol.mjs';
import { trailLow24, trailFrontier, bidOrders, parsePick, judge, formatLine, formatWhy, fieldsFrom, RULES, noLivePrint, bidAboveFrontier, askNeverReached, staleLivePrint, sellEarlyTrigger, bidPullingAway, foldUnderBreakEven,
  fadingBidAboveTodaysLow, askRarelyReached, askReachFading, spikeGivingBack, noMarginAfterTax, bidAboveMaxBuy, askAbovePeakLevel, staleReach, bidNotTouched, buyLimitSpent, peakWindowMissing, bondFee, noListedLimit, trioArgs, nicheUnfolded, WARN_RULES, warnSide, dumpRefusal, scanCandidates, scanReport, mapLimit, verifyEntry, ownOffersOn } from '../commands/verify-pick.mjs';
import { digestVerify, contextLine, SHOWN } from '../commands/verify-pick.mjs';
import { breakEven, maxBuyForExit, QUICK_FRESH_MIN } from '../../js/quotecore.js';
import { netMargin } from '../../js/money-math.js';

let pass = 0;
const ok = (name, fn) => { fn(); pass++; console.log('  ✓ ' + name); };

const rm = (o = {}) => ({ trend: 'stable', cushionNow: 10, cushionFrom: 12, cushionTo: 10, pace: { onPace: true, liveNow: 1000, medianAtHour: 1000 }, ...o });
const rec = (o = {}) => ({ fullHit: 12, fullN: 14, recentHit: 3, recentDays: 3, staleOptimistic: false, ...o });
const leg = (o = {}) => ({ hit: 12, n: 14, recency: rec(), rm: rm(), ...o });
const base = (o = {}) => ({
  name: 'Test rune', bid: 1000, ask: 1100, be: breakEven(1000), net: netMargin(1000, 1100), maxBuy: maxBuyForExit(1100, 0),
  live: { low: 1005, high: 1095, lowAgeMin: 2, highAgeMin: 3 }, trailSized: { bid: 1000, need: 6, n: 8 },
  day: { bid: leg(), ask: leg(), todayLow: 1010 },
  peak: { resolved: true, window: { start: 18, end: 22 }, bid: leg(), ask: leg(), rarelyPrints: false, gap: -5, level: 1105 },
  fold: { estSell: 1080, estSellForward: 1085.4, confidence: { beFloored: false } },
  limit: { limit: 10000, boughtInWindow: 0, remaining: 10000 },
  giveback: { flag: false, peak: 1000, base: 1000, now: 1000 },
  ...o,
});
const peak = o => ({ ...base().peak, ...o });
const day = o => ({ ...base().day, ...o });
const bad = rm({ trend: 'fading', pace: { onPace: false, liveNow: 980, medianAtHour: 1000 } });
const noPace = rm({ pace: null });

ok('the clean fixture passes every rule', () => { assert.deepEqual(judge(base()), { status: 'PASS', fails: [], unknowns: [], warns: [] }); });
ok('a skill caution warns and never changes the status', () => {
  const f = base({ peak: peak({ gap: 5, level: 1095 }) }), j = judge(f);
  assert.equal(j.status, 'PASS'); assert.equal(j.warns.length, 1); assert.match(formatLine(f, j), /warn: exit: ask 5 above/);
  assert.deepEqual([...WARN_RULES].map(r => r.name).sort(), ['askAbovePeakLevel', 'askRarelyReached', 'askReachFading', 'bidAboveFrontier', 'bidNotTouched', 'bidPullingAway', 'fadingBidAboveTodaysLow', 'foldUnderBreakEven', 'nicheUnfolded', 'noListedLimit', 'sellEarlyTrigger', 'spikeGivingBack', 'staleLivePrint', 'staleReach']);
  assert.equal(judge(base({ day: day({ bid: leg({ recency: null }) }) })).status, 'PASS');
});
ok('the fail list (SCP0) is exactly the rules that can FAIL a pick', () => {
  const gate = RULES.filter(r => !WARN_RULES.has(r)).map(r => r.name).sort();
  assert.deepEqual(gate, ['askNeverReached', 'bidAboveMaxBuy', 'bondFee', 'buyLimitSpent', 'noLivePrint', 'noMarginAfterTax', 'peakWindowMissing']);
  const fade = base({ peak: peak({ bid: leg({ rm: rm({ trend: 'fading' }) }) }), day: day({ todayLow: 1e9 }) });
  assert.ok(fadingBidAboveTodaysLow(fade).fail, 'the fixture trips the rule');
  const j = judge(fade);
  assert.equal(j.status, 'PASS'); assert.equal(j.warns.length, 1);
});
ok('a fired sell-early trigger warns and never changes the status (demoted 2026-12-05)', () => {
  const j = judge(base({ peak: peak({ ask: leg({ rm: bad }) }) }));
  assert.equal(j.status, 'PASS'); assert.equal(j.fails.length, 0); assert.match(j.warns.join(' '), /⚠⚠ sell-early/);
  assert.equal(judge(base({ peak: peak({ ask: leg({ rm: noPace }) }) })).status, 'PASS', 'an untestable pace is not an UNKNOWN either');
});
ok('askReachFading: a 13+/14 ask warns on a units fade only; under 13 or not fading it is silent', () => {
  const near = o => base({ day: day({ ask: leg({ hit: 14, n: 14, ...o }) }) });
  const fade = { perDay: [9, 9, 9, 9, 3, 3, 3], fading: true }, flat = { perDay: [9, 9, 9, 9, 9, 9, 9], fading: false };
  assert.match(askReachFading({ ...near(), depth: fade }).fail, /14\/14 days but fading: units at or above it per day 9→9→9→9→3→3→3/);
  assert.deepEqual(askReachFading({ ...near({ rm: rm({ trend: 'fading' }) }), depth: flat }), {}, 'a fading cushion slope alone is not the measured read');
  assert.ok(askReachFading(near()).unknown, 'no units read: unknown');
  assert.deepEqual(askReachFading({ ...near(), depth: flat }), {});
  assert.deepEqual(askReachFading({ ...base(), depth: fade }), {}, '12/14 is not a near-certain count');
  const j = judge({ ...near(), depth: fade });
  assert.equal(j.status, 'PASS'); assert.equal(j.warns.length, 1);
});
ok('every warning names its side: entry, exit or data; staleReach takes the leg that fired', () => {
  const SIDES = ['entry', 'exit', 'data', 'margin'];
  for (const r of WARN_RULES) assert.ok(SIDES.includes(warnSide(r, 'ask x')) && SIDES.includes(warnSide(r, 'bid x')), r.name);
  assert.equal(warnSide(foldUnderBreakEven, 'reach-fold 4,098 under BE 4,184'), 'margin');
  assert.equal(warnSide(staleReach, 'bid reach ⚠ stale all-day (x), ask reach ⚠ stale in peak (y)'), 'entry+exit');
  assert.equal(warnSide(staleReach, 'ask reach ⚠ stale'), 'exit'); assert.equal(warnSide(staleReach, 'bid reach ⚠ stale'), 'entry');
  assert.match(judge(base({ limit: { limit: null, boughtInWindow: 0, remaining: null } })).warns[0], /^entry: no buy limit listed/);
});
ok('a bid out of reach at the peak is not a warning: only the all-day bid counts', () => { assert.deepEqual(bidPullingAway(base({ peak: peak({ bid: leg({ rm: bad }) }) })), {}); });
ok('an item with no listed limit warns and can still PASS; an unreadable log cannot', () => {
  const j = judge(base({ limit: { limit: null, boughtInWindow: 0, remaining: null } }));
  assert.equal(j.status, 'PASS'); assert.match(j.warns[0], /no buy limit listed/);
  assert.equal(judge(base({ limit: null })).status, 'UNKNOWN');
});
ok('the trio argv: ask, bid and exit in place, peak window', () => { assert.deepEqual(trioArgs(566, { bid: 371, ask: 395 }), ['566', '--ask', '395', '--bid', '371', '--exit', '395', '--window', 'peak', '--profile', '--json']); });
ok('a bond is UNKNOWN: its retrade fee is not modelled', () => { assert.equal(judge(base({ bond: true })).status, 'UNKNOWN'); assert.deepEqual(bondFee(base()), {}); });

// [rule, name, fields that must FAIL, text, fields that must be UNKNOWN]
const cases = [
  [bidAboveFrontier, 'bid above the size frontier bid', { trailSized: { bid: 990, need: 6, n: 8 } }, /bid 1,000 is 10\/u above the size frontier bid 990/, { trailSized: null }],
  [staleLivePrint, 'instasell print older than the bar', { live: { ...base().live, lowAgeMin: QUICK_FRESH_MIN + 0.1 } }, /stale live print: instasell 16m old/, { live: { ...base().live, highAgeMin: null } }],
  [staleLivePrint, 'instabuy print older than the bar', { live: { ...base().live, highAgeMin: 64 } }, /instabuy 64m old/, { live: null }],
  [sellEarlyTrigger, 'ask trigger in the peak window', { peak: peak({ ask: leg({ rm: bad }) }) }, /⚠⚠ sell-early.*peak/, { peak: peak({ ask: leg({ rm: noPace }) }) }],
  [sellEarlyTrigger, 'ask trigger all-day', { day: day({ ask: leg({ rm: bad }) }) }, /⚠⚠ sell-early.*all-day/, { day: day({ ask: leg({ rm: null }) }) }],
  [sellEarlyTrigger, 'negative cushion that is not fading', { peak: peak({ ask: leg({ rm: rm({ cushionNow: -4, pace: { onPace: false } }) }) }) }, /cushion now −4/, { peak: peak({ ask: null }) }],
  [bidPullingAway, 'bid trigger all-day', { day: day({ bid: leg({ rm: bad }) }) }, /⚠⚠ market pulling away.*all-day/, { day: day({ bid: null }) }],
  [foldUnderBreakEven, 'forward list-at under break-even', { fold: { estSell: 1080, estSellForward: 1019, confidence: {} } }, /list at 1,019 under BE 1,021/, { fold: { estSell: 1080, estSellForward: null, confidence: {} } }],
  [foldUnderBreakEven, 'reach-fold under break-even', { fold: { estSell: 1000, estSellForward: 1085, confidence: {} } }, /reach-fold 1,000 under BE/, { fold: null }],
  [foldUnderBreakEven, 'reach-fold floored to break-even', { fold: { estSell: 1080, estSellForward: 1085, confidence: { beFloored: true } } }, /floored/, { fold: { estSellForward: 1085, confidence: {} } }],
  [foldUnderBreakEven, 'no confidence bundle', { fold: { estSell: 1000, estSellForward: 1085 } }, /reach-fold/, { fold: { estSell: 1080, estSellForward: 1085 } }],
  [fadingBidAboveTodaysLow, 'fading bid under today’s low (all-day)', { day: day({ bid: leg({ rm: rm({ trend: 'fading' }) }) }) }, /today's low 1,010 is above the bid 1,000/, { day: day({ bid: leg({ rm: rm({ trend: 'fading' }) }), todayLow: null }) }],
  [fadingBidAboveTodaysLow, 'fading bid under today’s low (peak)', { peak: peak({ bid: leg({ rm: rm({ trend: 'fading' }) }) }) }, /FADING/, { day: day({ bid: leg({ rm: rm({ trend: null }) }) }) }],
  [askRarelyReached, 'ask reached on too few peak-window days', { peak: peak({ rarelyPrints: true, ask: leg({ hit: 6, n: 14 }) }) }, /ask reached only 6\/14 peak-window days \(12\/14 any hour\)/, { peak: peak({ rarelyPrints: undefined }) }],
  [askReachFading, 'units fade on a 14/14 ask', { day: day({ ask: leg({ hit: 14, n: 14 }) }), depth: { perDay: [9, 9, 9, 9, 3, 3, 3], fading: true } }, /14\/14 days but fading/, { day: day({ ask: leg({ n: 9 }) }) }],
  [spikeGivingBack, 'the low gives back a spike', { giveback: { flag: true, peak: 4508.5, base: 4100, now: 4253.5 } }, /giving back a spike: the low peaked 4,509 over a base of 4,100, now 4,254/, { giveback: null }],
  [askNeverReached, 'ask printed on 1 of 14 days at any hour', { day: day({ ask: leg({ hit: 1, n: 14 }) }) }, /ask reached on only 1\/14 days at any hour/, { day: day({ ask: leg({ n: 9 }) }) }],
  [noMarginAfterTax, 'no net after tax', { net: 0 }, /no margin after tax/, { net: null }],
  [noMarginAfterTax, 'ask under break-even', { ask: 1020, net: -1 }, /ask 1,020 vs BE 1,021/, { be: null }],
  [bidAboveMaxBuy, 'bid above the back-solved buy', { maxBuy: 999 }, /bid 1,000 above max profitable buy 999/, { maxBuy: undefined }],
  [bidAboveMaxBuy, 'exit carries no profitable buy', { maxBuy: null }, /no profitable buy/, { maxBuy: undefined }],
  [askAbovePeakLevel, 'ask above the peak level', { peak: peak({ gap: 5, level: 1095 }) }, /ask 5 above the peak window's level 1,095/, { peak: peak({ gap: null }) }],
  [staleReach, 'stale bid reach', { day: day({ bid: leg({ recency: rec({ staleOptimistic: true, recentHit: 0 }) }) }) }, /bid reach ⚠ stale all-day \(recent 0\/3/, { day: day({ bid: leg({ recency: null }) }) }],
  [staleReach, 'stale ask reach in the peak window', { peak: peak({ ask: leg({ recency: rec({ staleOptimistic: true, recentHit: 0 }) }) }) }, /ask reach ⚠ stale in peak/, { peak: peak({ ask: leg({ recency: rec({ fullN: 4 }) }) }) }],
  [bidNotTouched, 'no recent touch and live above the bid', { day: day({ bid: leg({ recency: rec({ recentHit: 0 }) }) }) }, /touched on 0\/3 recent days and live 1,005/, { day: day({ bid: leg({ recency: rec({ recentDays: 0 }) }) }) }],
  [buyLimitSpent, 'limit exhausted', { limit: { limit: 100, boughtInWindow: 100, remaining: 0 } }, /buy limit exhausted \(100\/100/, { limit: { limit: 100, boughtInWindow: 0, remaining: null } }],
  [buyLimitSpent, 'more bought than the limit', { limit: { limit: 100, boughtInWindow: 120, remaining: 0 } }, /exhausted/, { limit: null }],
];
for (const [rule, name, f, re, u] of cases) {
  ok(`${rule.name}: FAIL — ${name}`, () => {
    assert.match(rule(base(f)).fail ?? '', re);
    if (WARN_RULES.has(rule)) assert.ok(judge(base(f)).warns.length && !judge(base(f)).fails.includes(rule(base(f)).fail));
    else assert.equal(judge(base(f)).status, 'FAIL');
  });
  ok(`${rule.name}: UNKNOWN when its input is missing (${name})`, () => {
    const r = rule(base(u));
    assert.ok(r.unknown && !r.fail, JSON.stringify(r));
    if (!WARN_RULES.has(rule)) assert.notEqual(judge(base(u)).status, 'PASS');
  });
  ok(`${rule.name}: silent on the clean fixture (${name})`, () => assert.deepEqual(rule(base()), {}));
}
ok('every rule in RULES has a flipping case or the window case', () => {
  const tested = new Set([...cases.map(c => c[0]), peakWindowMissing, bondFee, noListedLimit, nicheUnfolded, noLivePrint]);
  for (const r of RULES) assert.ok(tested.has(r), r.name);
  assert.equal(tested.size, RULES.length);
});
ok('noLivePrint: a missing live price is UNKNOWN; an old one only warns (placeholder bar)', () => {
  assert.match(noLivePrint(base({ live: null })).unknown, /no live instasell print, no live instabuy print/);
  assert.equal(judge(base({ live: { ...base().live, highAgeMin: null } })).status, 'UNKNOWN');
  assert.deepEqual(noLivePrint(base()), {});
  const j = judge(base({ live: { ...base().live, lowAgeMin: 40 } }));
  assert.equal(j.status, 'PASS'); assert.match(j.warns.join(), /stale live print: instasell 40m old/);
  const stale = { live: { ...base().live, highAgeMin: 70 } }, noPace = { pace: { stale: true, ageMin: 70 } };
  const u = judge(base({ ...stale, peak: peak({ ask: leg({ rm: rm(noPace) }) }), day: day({ ask: leg({ rm: rm(noPace) }) }) }));
  assert.equal(u.status, 'PASS', 'an old instabuy blanks the sell-early pace, and that trigger only warns');
  assert.match(u.warns.join(), /stale live print: instabuy 70m old/);
  assert.match(sellEarlyTrigger(base({ ...stale, day: day({ ask: leg({ rm: rm(noPace) }) }) })).unknown, /no live pace to test the ⚠⚠ trigger \(instabuy print 70m old\)/);
  const k = judge(base({ peak: peak({ rarelyPrints: true, ask: leg({ hit: 2, n: 13 }) }) }));
  assert.equal(k.status, 'PASS'); assert.match(k.warns.join(), /ask reached only 2\/13/);
  assert.deepEqual(askNeverReached(base({ day: day({ ask: leg({ hit: 2, n: 14 }) }) })), {}, 'two days is the warning tier, not the block');
  assert.equal(judge(base({ day: day({ ask: leg({ hit: 1, n: 14 }) }) })).status, 'FAIL', 'one day at any hour blocks (Piscatoris)');
});
ok('peakWindowMissing: a fallback window is UNKNOWN, never a pass', () => {
  assert.match(peakWindowMissing(base({ peak: peak({ resolved: false }) })).unknown, /peak window/);
  assert.equal(judge(base({ peak: peak({ resolved: false }) })).status, 'UNKNOWN');
  assert.deepEqual(peakWindowMissing(base()), {});
});
ok('a stale pace leaves the sell-early trigger unevaluable; it is a warning rule, so the status stays PASS', () => {
  const f = base({ day: day({ ask: leg({ rm: rm({ pace: { stale: true, ageMin: 70 } }) }) }) });
  assert.ok(sellEarlyTrigger(f).unknown);
  assert.equal(judge(f).status, 'PASS');
});
ok('an exactly-at-bar print is fresh; a fading bid at today’s low is not a fail', () => {
  assert.deepEqual(staleLivePrint(base({ live: { ...base().live, lowAgeMin: QUICK_FRESH_MIN } })), {});
  assert.deepEqual(fadingBidAboveTodaysLow(base({ day: day({ bid: leg({ rm: rm({ trend: 'fading' }) }), todayLow: 1000 }) })), {});
});
ok('a bid live or today already reached is not an untouched bid', () => {
  const bid = leg({ recency: rec({ recentHit: 0 }) });
  assert.deepEqual(bidNotTouched(base({ day: day({ bid, todayLow: 1000 }) })), {});
  assert.deepEqual(bidNotTouched(base({ day: day({ bid }), live: { ...base().live, low: 1000 } })), {});
});
ok('both stale sides are named', () => {
  assert.equal(staleLivePrint(base({ live: { ...base().live, lowAgeMin: 40, highAgeMin: 50 } })).fail, 'stale live print: instasell 40m old, stale live print: instabuy 50m old');
});
ok('a fail in one window outranks an unknown in the other', () => {
  assert.ok(sellEarlyTrigger(base({ peak: null, day: day({ ask: leg({ rm: bad }) }) })).fail);
  assert.ok(staleLivePrint(base({ live: { ...base().live, lowAgeMin: null, highAgeMin: 90 } })).fail);
});
ok('FAIL outranks UNKNOWN and both are listed; nothing at all is UNKNOWN', () => {
  const j = judge(base({ maxBuy: 5, limit: null }));
  assert.equal(j.status, 'FAIL'); assert.equal(j.unknowns.length, 1);
  assert.equal(judge({ name: 'x', bid: 1, ask: 2 }).status, 'UNKNOWN');
});
ok('bid above ask on real numbers fails', () => {
  const f = base({ bid: 1100, ask: 1000, be: breakEven(1100), net: netMargin(1100, 1000), maxBuy: maxBuyForExit(1000, 0) });
  assert.ok(noMarginAfterTax(f).fail && bidAboveMaxBuy(f).fail);
});

ok('parsePick accepts k/m/b, decimals, commas and an id', () => {
  assert.deepEqual(parsePick('Soul rune@371:395'), { item: 'Soul rune', bid: 371, ask: 395, niche: 'band' });
  assert.deepEqual(parsePick('566@1.2k:1.25k'), { item: '566', bid: 1200, ask: 1250, niche: 'band' });
  assert.deepEqual(parsePick('Twisted bow@1.5b:1.61b'), { item: 'Twisted bow', bid: 1.5e9, ask: 1.61e9, niche: 'band' });
  assert.deepEqual(parsePick('Fang@30.1m:31,200,000'), { item: 'Fang', bid: 30100000, ask: 31200000, niche: 'band' });
});
ok('parsePick takes a niche suffix and refuses an unknown one', () => {
  assert.equal(parsePick('Soul rune@371:395@Churn').niche, 'churn');
  assert.equal(parsePick('Fang@30m:31m@value').niche, 'value');
  assert.equal(parsePick('Fang@30m:31m@amplitude'), null, 'a deleted niche is refused');
  assert.equal(parsePick('Fang@30m:31m@nope'), null);
});
ok('trioArgs passes --niche only where read-window-range has that fold; the rest is a warn', () => {
  assert.deepEqual(trioArgs(566, { bid: 371, ask: 395, niche: 'churn' }).slice(-2), ['--niche', 'churn']);
  assert.ok(!trioArgs(566, { bid: 371, ask: 395, niche: 'value' }).includes('--niche'));
  assert.match(nicheUnfolded(base({ niche: 'value' })).fail, /no value fold/);
  assert.deepEqual(nicheUnfolded(base({ niche: 'churn' })), {});
});
for (const s of ['', 'Soul rune', 'Soul rune@371', '@371:395', 'Soul rune@x:395', 'Soul rune@371:', 'Soul rune@0:395', 'Soul rune@-5:395', 'Soul rune@371:395:400', 'a@b@1:2'])
  ok(`parsePick refuses ${JSON.stringify(s)}`, () => assert.equal(parsePick(s), null));

ok('one line per pick, with the fields in order', () => {
  assert.equal(formatLine(base(), judge(base())), '✅ Test rune 1,000→1,100 +78 BE 1,021 · reach bid 12/14 ask 12/14 (peak ask 12/14) · 10,000 left');
  const f = base({ maxBuy: 999 }), x = formatLine(f, judge(f));
  assert.match(x, /^❌ FAIL /); assert.ok(!x.includes('\n'));
  const u = formatLine({ name: 'x', bid: 1, ask: 2 }, judge({ name: 'x', bid: 1, ask: 2 }));
  assert.match(u, /^\? UNKNOWN x 1→2 — BE — · reach bid — ask —/); assert.ok(!u.includes('\n'));
});
ok('--why survives a missing block and names every rule', () => {
  for (const f of [base(), { name: 'x', bid: 1, ask: 2 }]) for (const r of RULES) assert.ok(formatWhy(f).includes(r.name), r.name);
});

const now = new Date(2026, 5, 20, 15, 30);
const series = [];
for (let d = 14; d >= 0; d--) for (let h = 0; h < 24; h++) {
  const t = new Date(2026, 5, 20 - d, h);
  if (t <= now) series.push({ timestamp: t / 1000, avgLowPrice: 1000 + (d ? 0 : 7) + h, avgHighPrice: 1100 + h, lowPriceVolume: 50, highPriceVolume: 50 });
}
const trio = {
  item: 'Test rune', window: { start: 18, end: 22, resolvedFrom: 'peak' }, windowScored: { peak: { level: 1105, user: { gap: -5 } } },
  bid: { touchedDays: 9, nDays: 14, recency: rec(), reachMargin: rm() }, ask: { reachedDays: 8, nDays: 14, recency: rec(), reachMargin: rm() },
  exit: { maxBuy: 1078, rarelyPrints: false }, fold: base().fold,
};
const nowSec = now / 1000;
const inputs = { name: 'Test rune', bid: 1000, ask: 1100, trio, series, latest: { low: 1005, high: 1095, lowTime: nowSec - 120, highTime: nowSec - 1800 }, limit: base().limit, now };
ok('fieldsFrom reads the trio and scores the full local day, hour 23 included', () => {
  const f = fieldsFrom(inputs);
  assert.deepEqual([f.peak.resolved, f.peak.rarelyPrints, f.peak.gap, f.peak.level, f.peak.ask.hit, f.peak.ask.n, f.maxBuy], [true, false, -5, 1105, 8, 14, 1078]);
  assert.equal(f.day.todayLow, 1007);
  assert.equal(f.day.bid.n, 14); assert.equal(f.day.bid.hit, 14);
  assert.equal(fieldsFrom({ ...inputs, ask: 1123 }).day.ask.hit, 14);
  assert.equal(f.live.lowAgeMin, 2); assert.equal(f.live.highAgeMin, 30);
  assert.equal(f.day.ask.rm.pace.stale, undefined, 'a 30-min instabuy is inside PACE_FRESH_MIN: pace is read');
  const old = fieldsFrom({ ...inputs, latest: { ...inputs.latest, highTime: nowSec - 70 * 60 } });
  assert.equal(old.day.ask.rm.pace.stale, true, 'a 70-min instabuy stays stale');
  assert.equal(f.be, breakEven(1000)); assert.equal(f.net, netMargin(1000, 1100));
});
for (const [name, o] of [['trio', { trio: null }], ['series', { series: null }], ['points in the series', { series: [] }], ['latest', { latest: null }], ['limit', { limit: null }]])
  ok(`fieldsFrom with no ${name}: never PASS, never throws`, () => { assert.notEqual(judge(fieldsFrom({ ...inputs, ...o })).status, 'PASS'); });
ok('SCP1 verifyEntry: every rule recorded, a warning recorded without changing status', () => {
  const f = base({ itemId: 7, niche: 'band', peak: peak({ gap: 20 }) }), j = judge(f), e = verifyEntry(f, j);
  assert.equal(j.status, 'PASS'); assert.equal(e.status, 'PASS'); assert.equal(e.warned, true);
  assert.deepEqual(Object.keys(e.rules), RULES.map(r => r.name));
  assert.equal(e.rules.askAbovePeakLevel, 'warn'); assert.equal(e.rules.noMarginAfterTax, 'ok');
  assert.deepEqual([e.itemId, e.mode, e.bid, e.ask, e.peak.window, e.fold.listAt], [7, 'band', 1000, 1100, [18, 22], 1085]);
  assert.ok(!('ownOffers' in e), 'absent when the book was unreadable');
  const g = base({ itemId: 7, maxBuy: 999 }), eg = verifyEntry(g, judge(g), { ownOffers: [] });
  assert.equal(eg.status, 'FAIL'); assert.equal(eg.rules.bidAboveMaxBuy, 'fail'); assert.deepEqual(eg.ownOffers, []);
  const u = verifyEntry({ itemId: 1, bid: 1, ask: 2 }, judge({ bid: 1, ask: 2 }));
  assert.equal(u.status, 'UNKNOWN'); assert.equal(u.live, null); assert.equal(u.decay, null);
});
ok('the context block rides the entry as ctx and prints under the line; the logged status stays PASS / FAIL / UNKNOWN', () => {
  const ctx = { side: 'buy', pace: { gap: 0.05612, usual: 15150, hour: 12 }, mark: 'over', reach: { hit: 5, n: 7, state: 'fall', forward: 0.36, change: -0.1, every: 900 }, level: 1100, zone: { side: 'buy', zone: 'live-to-band', cell: null, shallower: null, unavailable: false },
    run: null, everyUnder: { most: 900, be: 1021 }, weekday: null };
  const f = base({ itemId: 7, ctx }), e = verifyEntry(f, judge(f));
  assert.deepEqual(e.ctx, { pace: 0.0561, mark: 'over', zone: 'live-to-band', reach: 5, state: 'fall', run: null, everyUnder: true, weekday: null });
  assert.equal(e.status, 'PASS'); assert.equal(e.warned, false, 'a pace mark is no warning');
  for (const o of [{}, { net: 0 }, { limit: null }]) assert.ok(['PASS', 'FAIL', 'UNKNOWN'].includes(verifyEntry(base(o), judge(base(o))).status));
  assert.equal(verifyEntry(base(), judge(base())).ctx, undefined, 'no block, no key');
  const [line] = contextLine(f);
  assert.match(line, /^  ◎ context: pace \+5\.6% vs the 12h usual 15,150 \(under 100k, .*\) · ask 1,100 reached on 5 of the last 7 days → after a fall .*; the level six of those days reached, 900, is at or under break-even 1,021 · zone live-to-band$/);
  assert.deepEqual(contextLine(base()), []);
  assert.deepEqual(Object.values(SHOWN), ['✅', '❌ FAIL', '? UNKNOWN']);
});
ok('SCP1 ownOffersOn keeps only that item; a null book stays null', () => {
  const book = [{ itemId: 7, side: 'buy', price: 990, qty: 5, filled: 1, placedTs: 1, slot: 2, item: 'x' }, { itemId: 8, side: 'sell', price: 1, qty: 1, filled: 0, placedTs: 2 }];
  assert.deepEqual(ownOffersOn(book, 7), [{ side: 'buy', price: 990, qty: 5, filled: 1, placedTs: 1 }]);
  assert.deepEqual(ownOffersOn(book, 9), []); assert.equal(ownOffersOn(null, 7), null);
});
ok('fieldsFrom carries the item id and the decay/fade reads for the log', () => {
  const f = fieldsFrom({ ...inputs, itemId: 42 });
  assert.equal(f.itemId, 42); assert.equal(typeof f.decay.decaying, 'boolean'); assert.ok(f.fade === null || 'trigger' in f.fade);
  assert.equal(fieldsFrom({ ...inputs, series: [] }).decay, null);
});
ok('an exit with no profitable buy is null, a missing exit block undefined', () => {
  assert.equal(fieldsFrom({ ...inputs, trio: { ...trio, exit: { maxBuy: null } } }).maxBuy, null);
  assert.equal(fieldsFrom({ ...inputs, trio: { ...trio, exit: undefined } }).maxBuy, undefined);
});

const T = Date.parse('2026-06-20T12:00:00Z'), dump = min => ({ generatedAt: new Date(T - min * 60000).toISOString(), laneRows: [] });
ok('--scan refuses a dump over 30 min old, undated, or without laneRows', () => {
  assert.equal(dumpRefusal(dump(30), T), null);
  assert.match(dumpRefusal(dump(30.3), T), /30m old \(limit 30m\)/);
  assert.match(dumpRefusal({ ...dump(5), laneRows: undefined }, T), /no laneRows.*5m old/);
  assert.match(dumpRefusal({ laneRows: [] }, T), /no readable age/);
  assert.match(dumpRefusal(null, T), /no laneRows/);
});
const L = (itemId, mode, o = {}) => ({ itemId, name: 'i' + itemId, mode, grade: 'B', bid: 100, ask: 110, netEach: 8, units: 10, ...o });
ok('--scan candidates: digest, all churn, top N band by net × units, one per item+mode', () => {
  const c = scanCandidates({ digestRows: [L(1, 'band')], laneRows: [L(1, 'band', { units: 1 }), L(2, 'band', { units: 50 }), L(3, 'band', { units: 20 }),
    L(4, 'churn', { units: 0 }), L(5, 'churn'), L(1, 'churn')] }, 1);
  assert.deepEqual(c.picks.map(r => r.itemId + r.mode), ['1band', '4churn', '5churn', '1churn', '2band']);
  assert.deepEqual([c.bonds, c.unpriced, c.bandTotal], [0, 0, 3]);
});
ok('--scan counts bonds and unpriced rows instead of checking them; no size keeps table order', () => {
  const c = scanCandidates({ laneRows: [L(13190, 'band'), L(2, 'churn', { ask: null }), L(3, 'band', { bid: 0 })] });
  assert.deepEqual([c.picks.length, c.bonds, c.unpriced], [0, 1, 2]);
  assert.deepEqual(scanCandidates({ laneRows: [L(1, 'band', { units: null }), L(2, 'band', { units: 0, netEach: 9 })] }, 1).picks.map(r => r.itemId), [1]);
});
const res = (o, row) => { const f = base(o); return { row: L(1, 'churn', row), f, j: judge(f) }; };
ok('--scan report: clean PASS, then warned PASS, then one tally line; --all adds the FAIL lines', () => {
  const rs = [res({ maxBuy: 999, name: 'F1' }), res({ peak: peak({ gap: 5, level: 1095 }), name: 'W' }), res({ limit: null, name: 'U' }), res({ name: 'P' }, { grade: null, mode: 'band' }), res({ maxBuy: null, net: 0, name: 'F2' })];
  const out = scanReport(rs);
  assert.match(out[0], /^✅ P .* · band —$/); assert.match(out[1], /^✅ W .*warn: .* · churn B$/);
  assert.equal(out[2], '❌ FAIL 2: bid above max buy 1, no margin after tax 1 · ? UNKNOWN 1: U');
  assert.deepEqual(out.slice(3), bidOrders(rs), 'the bid-order block closes the report');
  assert.equal(scanReport(rs, { all: true }).filter(l => /^❌ FAIL F/.test(l)).length, 2);
});
ok('the scan\'s digest: a status per row; UNKNOWN, an unchecked row and a check that never ran are unverified', () => {
  const D = (id, name) => ({ itemId: id, name, mode: 'churn' });
  const r = (id, name, o) => { const f = base({ name, ...o }); return { row: D(id, name), f, j: judge(f) }; };
  const rows = [D(1, 'P'), D(2, 'F'), D(3, 'U'), D(4, 'X')];
  const dv = digestVerify(rows, [r(1, 'P'), r(2, 'F', { net: 0 }), r(3, 'U', { limit: null })]);
  assert.deepEqual(rows.map(x => dv.marks.get(x.itemId + ':churn').status), ['PASS', 'FAIL', 'UNKNOWN', 'UNKNOWN']);
  assert.equal(dv.lines.length, 4); assert.match(dv.lines[1], /^✅ P /); assert.match(dv.lines[2], /^❌ FAIL F /);
  assert.match(dv.lines[3], /^unverified, removed from the digest \(2\): U \(.+\), X \(not checked\)$/);
  const none = digestVerify(rows, null);
  assert.equal(none.unverified.length, 4); assert.equal(none.lines.length, 2);
  assert.ok([...none.marks.values()].every(m => m.status === 'UNKNOWN'));
  const nc = digestVerify([{ ...D(5, 'N'), card: 'none' }, { ...D(6, 'S'), card: 'short' }], []);
  assert.ok(nc.lines.at(-1).includes('N (no card: the 6/8 bid→ask spread misses the ROI floor at every size), S (no card: under 6 days'));
});
ok('a hand bid above the 24h size frontier warns (the Frost 6,400 vs 6,365 overpay); a card pick, the band, or at/under it is silent', () => {
  const t = (x, o = {}) => base({ bid: 6400, trailSized: x, ...o });
  assert.ok(judge(t({ bid: 6365, need: 6, n: 8 })).warns.some(w => w.includes('6,400 is 35/u above the size frontier bid 6,365')));
  for (const [x, o] of [[{ bid: 6365, need: 6, n: 8 }, { atCard: true }], [{ bid: 6400, need: 6, n: 8 }], [{ bid: 6365, atBand: true }], [{ bid: null }], [null]]) assert.ok(!judge(t(x, o)).warns.some(w => /size frontier/.test(w)));
});
ok('--scan says so when nothing passes', () => {
  assert.match(scanReport([res({ net: 0 })])[0], /nothing clears at the checked prices \(1 checked\)/);
  assert.match(scanReport([res({ limit: null })])[0], /1 checked, 1 UNKNOWN/);
  assert.match(scanReport([])[0], /0 checked/);
});
{
  let live = 0, max = 0;
  const out = await mapLimit([1, 2, 3, 4, 5, 6, 7], 3, async x => { max = Math.max(max, ++live); await new Promise(r => setTimeout(r, 5)); live--; return x * 2; });
  ok('mapLimit keeps order and its bound', () => { assert.deepEqual(out, [2, 4, 6, 8, 10, 12, 14]); assert.equal(max, 3); });
}

const CLI = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'commands', 'verify-pick.mjs');
for (const a of [[], ['Soul rune'], ['Soul rune@371:395', 'junk'], ['--why'], ['Soul rune@371:395', '--wat'], ['--all'], ['--scan', '0'], ['--scan', 'x'], ['--scan', 'Soul rune@371:395'], ['--scan', '5', '6']])
  ok(`usage error exits 1: ${JSON.stringify(a)}`, () => {
    const r = spawnSync(process.execPath, [CLI, ...a], { encoding: 'utf8' });
    assert.equal(r.status, 1); assert.match(r.stderr, /usage/);
  });
ok('trail24: the min avgLow of the 24 completed hours before now, printed beside the bid with its net', () => {
  const now = new Date(Date.UTC(2026, 11, 5, 12, 30)), end = Date.UTC(2026, 11, 5, 12) / 1000;
  const ser = [{ timestamp: end - 25 * 3600, avgLowPrice: 900 }, { timestamp: end - 24 * 3600, avgLowPrice: 980 }, { timestamp: end - 3600, avgLowPrice: 990 }, { timestamp: end, avgLowPrice: 950 }, { timestamp: end - 7200, avgLowPrice: null }];
  assert.equal(trailLow24(ser, now), 980, 'the hour 25h back and the forming hour are outside; a null low is skipped');
  assert.equal(trailLow24([], now), null);
  const line = formatLine({ name: 'x', bid: 1000, ask: 1100, net: 78, be: 1021, trail24: 980 }, judge({ name: 'x', bid: 1000, ask: 1100 }));
  assert.ok(line.includes('trail24 980 (unsized: no 5m data or limit) ·'), line);
  const sized = f => formatLine({ name: 'x', bid: 1000, ask: 1100, trail24: 980, trailSized: f }, judge({ name: 'x', bid: 1000, ask: 1100 }));
  assert.ok(sized({ bid: 980, lifted: false }).includes(`trail24 980→1,100 +${netMargin(980, 1100)} ·`));
  assert.ok(sized({ bid: 990, lifted: true }).includes(`trail24 980 lifted 990→1,100 +${netMargin(990, 1100)} ·`));
  assert.ok(sized({ bid: null, days: 4, need: 6, n: 8 }).includes('trail24 980 thin: size covered on 4 of 8 days (need 6) ·'));
  assert.ok(sized({ bid: null, today: false, days: 7, need: 6, n: 8 }).includes('trail24 980 thin: size not covered today ·'));
  assert.ok(sized({ bid: null, short: true, seen: 2, need: 6, n: 8 }).includes('trail24 980 (only 2 of 8 days of 5m history) ·'));
  assert.ok(sized({ bid: 1000, lifted: true, atBand: true }).includes('trail24 980 lifted to the band bid ·'));
  assert.ok(sized({ bid: 1000, atBand: true, above: true }).includes('trail24 980 above the band bid ·'));
  const NOW = new Date(Date.UTC(2026, 11, 5, 12, 30)), E = Math.floor(+NOW / 300000) * 300, ser1 = [{ timestamp: E - 1800 - 3600, avgLowPrice: 980 }];
  const m5 = Array.from({ length: 8 }, (_, d) => ({ timestamp: E - d * 86400 - 7200, avgLowPrice: 1010, lowPriceVolume: 10 }));
  const fx = fieldsFrom({ itemId: 1, name: 'x', bid: 1000, ask: 1100, series: ser1, m5, trailSize: 10, now: NOW });
  assert.deepEqual([fx.trailSized.bid, fx.trailSized.atBand, fx.trailSized.above], [1000, true, false], 'a covered level above the band bid is capped at it');
  const hi = fieldsFrom({ itemId: 1, name: 'x', bid: 970, ask: 1100, series: ser1, m5, trailSize: 1, now: NOW });
  assert.deepEqual([hi.trailSized.bid, hi.trailSized.above], [970, true], 'trail24 over the band bid reads above it, not lifted');
  assert.ok(!formatLine({ name: 'x', bid: 1, ask: 2 }, judge({ name: 'x', bid: 1, ask: 2 })).includes('trail24'), 'no series → no token');
});
ok('bidOrders: the top by gp/window at each bid, side by side, tagged with status', () => {
  const r = (name, net, trail24, units, status = 'PASS', lifted = false) => ({ row: { units }, f: { name, net, ask: 1100, trail24, trailSized: trail24 == null ? null : { bid: trail24, lifted } }, j: { status } });
  const lines = bidOrders([r('A', 50, 1060, 100), r('B', 40, 900, 100, 'FAIL'), r('C', 60, null, 10), r('D', 99, 900, null)]);
  assert.equal(lines.length, 4);
  assert.ok(lines[1].startsWith('  1. A +5,000 (✅) | B +') && lines[1].includes('(❌ FAIL)'), lines[1]);
  assert.ok(lines[3].startsWith('  3. C +600 (✅) | ') && lines[3].endsWith('| '), 'no trail24 → absent from the trail column; no units → absent from both');
  assert.deepEqual(bidOrders([r('D', 99, 900, null)]), []);
  assert.ok(bidOrders([r('A', 50, 1060, 100, 'PASS', true)])[1].endsWith(`| A +${(netMargin(1060, 1100) * 100).toLocaleString('en-US')} @1,060↑ (✅)`), 'a lifted trail bid shows the price used');
  const thin = { row: { units: 100 }, f: { name: 'T', net: 50, ask: 1100, trail24: 900, trailSized: { bid: null } }, j: { status: 'PASS' } };
  assert.ok(bidOrders([thin])[1].endsWith('| '), 'a thin trail level leaves the trail column');
});
ok('trailFrontier: lift-only to where the size traded today and on ≥ k of n days; short history and thin are told apart', () => {
  const E = 1_800_000_000 - (1_800_000_000 % 300), at = (d, px, v) => ({ timestamp: E - d * 86400 - 7200, avgLowPrice: px, lowPriceVolume: v });
  const flat = Array.from({ length: 8 }, (_, d) => at(d, 100, 10));
  const { bid, lifted, days, need, n, frontier: fr, live } = trailFrontier(flat, { trail: 95, size: 10, endSec: E });
  assert.deepEqual({ bid, lifted, days, need, n, fr, state: live.state }, { bid: 100, lifted: true, days: 8, need: 6, n: 8, fr: 100, state: 'unknown' });
  const stepDown = [...flat.map(b => ({ ...b, timestamp: b.timestamp - 4 * 3600 })), ...[3, 2, 1].map(h => ({ timestamp: E - h * 1200, avgLowPrice: 97 + (3 - h), lowPriceVolume: 1 }))];
  const sd = trailFrontier(stepDown, { trail: 90, size: 10, endSec: E });
  assert.equal(sd.live.state, 'through'); assert.equal(sd.frontier, 100); assert.equal(sd.bid, 99, 'the frontier above the whole 4h range → the last print');
  assert.ok(sd.live.token.startsWith('frontier 100 above the 4h range 97–99 · confident 99'), sd.live.token);
  assert.equal(trailFrontier(stepDown, { trail: 99.5, size: 10, endSec: E }).bid, 99.5, 'still never under trail24');
  assert.equal(trailFrontier(flat, { trail: 105, size: 10, endSec: E }).bid, 105, 'never under trail24');
  const rising = [at(0, 95, 5), at(0, 105, 20), ...Array.from({ length: 7 }, (_, i) => at(i + 1, 90, 50))];
  assert.equal(trailFrontier(rising, { trail: 95, size: 10, endSec: E }).bid, 105, 'cheaper old days cannot vouch alone: today covers only at 105');
  const thin = [...Array.from({ length: 5 }, (_, d) => at(d, 100, 10)), ...[5, 6, 7].map(d => at(d, 100, 4))];
  assert.deepEqual(trailFrontier(thin, { trail: 95, size: 10, endSec: E }), { bid: null, days: 5, today: true, need: 6, n: 8 });
  const notToday = [at(0, 100, 4), ...Array.from({ length: 7 }, (_, i) => at(i + 1, 100, 10))];
  assert.equal(trailFrontier(notToday, { trail: 95, size: 10, endSec: E }).today, false);
  const short = Array.from({ length: 4 }, (_, d) => at(d, 100, 10));
  assert.deepEqual(trailFrontier(short, { trail: 95, size: 10, endSec: E }), { bid: null, short: true, seen: 4, need: 6, n: 8 });
  assert.equal(trailFrontier(flat, { trail: 95, size: null, endSec: E }), null);
  const quiet = [...Array.from({ length: 4 }, (_, d) => at(d, 100, 10)), ...[4, 5, 6, 7].map(d => at(d, 100, 0))];
  assert.equal(trailFrontier(quiet, { trail: 95, size: 10, endSec: E }).short, undefined, 'days with prints but no instasells are thin, not short history');
});
ok('fieldsFrom: a crossed own sell (a dump into bids) never counts as trail cover', () => {
  const now = new Date(Date.UTC(2026, 11, 5, 12, 30)), e0 = Math.floor(Date.UTC(2026, 11, 5, 12) / 1000);
  const E = Math.floor(+now / 300000) * 300, m5 = Array.from({ length: 8 }, (_, d) => ({ timestamp: E - d * 86400 - 7200, avgLowPrice: 992, lowPriceVolume: 12 }));
  const ser = [{ timestamp: e0 - 3600, avgLowPrice: 980 }];
  const dump = [{ ts: E - 7200 - 60, slot: 1, type: 'sell', state: 'placed', itemId: 1, price: 900, qty: 10, filled: 0, spent: 0 }, { ts: E - 7200, slot: 1, type: 'sell', state: 'complete', itemId: 1, price: 900, qty: 10, filled: 10, spent: 9920 }];
  const at = ownEvents => fieldsFrom({ itemId: 1, name: 'x', bid: 2000, ask: 2100, series: ser, m5, trailSize: 10, ownEvents, now }).trailSized;
  assert.equal(at([]).bid, 992, 'covered today and on every day at 992');
  assert.equal(at(dump).today, false, 'the dumped 10 come off today\'s bucket (12 → 2), so today no longer covers 10');
});
console.log(`verify-pick: ${pass} passed`);
