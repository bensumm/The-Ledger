#!/usr/bin/env node
/* entry-card.test.mjs — the entry card (PLAN-CARDS CRD3, pipeline/lib/market/held-exit.mjs): Flip rungs over rolling
 * days with paired exits, the card (the scan's saved card while fresh, else limit-sized at the scan's ROI bar), a declared override as the plan
 * (no rungs, depth/zone/evidence lines), the override rule (plan-record entryOverride), and watch's bid verdict: PLAN
 * under a declared override, offerVerdict's own otherwise (byte-identical). Synthetic data, no archive. */
import assert from 'node:assert/strict';
import { entryCard, entryCardFor, formatEntryCard, touchOn, rollingDays, scanCardOf, OVERRIDE_EVIDENCE } from '../lib/market/held-exit.mjs';
import { entryOverride, fromBidThesis, fromHoldThesis } from '../lib/thesis/plan-record.mjs';
import { applyCard } from '../commands/screen-flip-niches.mjs';
import { priceCardFor, CARD_MIN_ROI, BAND_MIN_ROI_PCT } from '../lib/market/levelvol.mjs';
import { bidShown, bidAction } from '../commands/watch-positions.mjs';
import { breakEven } from '../../js/quotecore.js';
import { fmtP } from '../../js/money-format.js';

let pass = 0;
const ok = (name, fn) => { fn(); pass++; console.log('  ✓ ' + name); };
console.log('entry card:');

const HMS = 3600000, NOW = new Date(2026, 11, 14, 12).getTime(), nowSec = NOW / 1000;
const pt = (ms, lo, hi, v = 5) => ({ timestamp: Math.floor(ms / 1000), avgLowPrice: lo, avgHighPrice: hi, lowPriceVolume: v, highPriceVolume: v });
// seven rolling days on 1h: day k (0 = oldest) lows 1,000,000 − 5,000·k, highs 1,060,000 + 2,000·k
const ts1h = [];
for (let h = 7 * 24; h >= 1; h--) { const k = 6 - Math.floor((h - 1) / 24); ts1h.push(pt(NOW - h * HMS, 1_000_000 - 5_000 * k, 1_060_000 + 2_000 * k)); }
const row = { optBuy: 995_000, optSell: 1_065_000, quickBuy: 1_010_000, quickSell: 1_000_000 };

ok('Flip rungs: card, band low, typical low, buy now, each with its paired exit, net there and touch reach; merged within 0.1%', () => {
  const card = { bid: 994_500, ask: 1_050_000, size: 40, src: 'limit' };
  const x = entryCard({ row, ts1h, card, nowMs: NOW });
  assert.deepEqual([x.inCharge, x.playbook], ['today', 'flip']);
  assert.deepEqual(x.rungs.map(r => r.label), ['limit-sized card = band low', 'typical low', 'buy now'], 'band low sits within 0.1% of the card bid');
  const [c, typ, now] = x.rungs;
  assert.deepEqual([c.price, c.exit, c.exitLabel, c.size], [994_500, 1_050_000, 'card ask', 40], 'a merged rung keeps the first rung\'s pair');
  const days = rollingDays(ts1h, NOW), lows = days.map(d => d.low).sort((a, b) => a - b);
  assert.equal(typ.price, lows[Math.floor(lows.length / 2)]);
  assert.deepEqual(touchOn(days, 995_000), { hit: 6, n: 7, last24: true }, 'six of the seven days dipped to it');
  assert.equal(now.net, 1_065_000 - 21_300 - 1_010_000);
  const lines = formatEntryCard(x, fmtP);
  assert.match(lines[0], /^entry: TODAY decides — limit-sized card = band low ×40 @ 994\.5k \(BE 1\.01m\) → list @ 1\.05m \+34,500\/u$/);
  assert.match(lines[1], /^  Flip rungs \(rolling days · 1h · live record; limit-sized card: the scan's rule on 5m, sized to the units left, not capital\): limit-sized card = band low ×40 994\.5k 5\/7d \(last 24h ✓\) → card ask 1\.05m \+34,500\/u · typical low /);
  assert.equal(lines.length, 2, 'no Swing provider: no Swing line');
});

ok('a resting bid shows where it sits; a rung whose paired exit does not clear its BE is flagged; no card falls back to the band low', () => {
  const thin = { ...row, optSell: 1_012_000 };
  const x = entryCard({ bid: { price: 990_000 }, row: thin, ts1h, nowMs: NOW });
  assert.match(formatEntryCard(x, fmtP)[0], /^entry: TODAY decides — band low @ 995k .* · your bid @ 990k$/);
  assert.ok(x.rungs.find(r => r.label === 'buy now').underBe, 'buy now 1,010,000 → band top 1,012,000 nets under zero');
  assert.match(formatEntryCard(x, fmtP)[1], /buy now 1\.01m .* ⚠ no margin$/);
  assert.match(formatEntryCard(x, fmtP)[1], /^  Flip rungs \(rolling days · 1h · live record\): band low/, 'no card rung: no card phrase in the header');
  assert.match(formatEntryCard(entryCard({ row: {}, nowMs: NOW }), fmtP)[0], /^entry: TODAY decides — no priceable rung$/);
});

ok('a declared override prints its price as the plan: no rungs, the big-ticket depth line, the zone rate and the evidence line', () => {
  const rec = fromBidThesis({ id: 27229, side: 'buy', note: 'deep', ts: nowSec - 3600 });
  const depth = { perDay: [3, 4, 2, 5, 1, 1, 0], fading: true };
  const zone = { side: 'buy', zone: 'under-band', cell: { base: { rate: 0.31, n: 26 } }, shallower: null };
  const x = entryCard({ bid: { price: 53_500_000 }, row: { optBuy: 54_200_000, optSell: 56_000_000, quickBuy: 54_600_000 }, ts1h, override: rec, depth, zone, nowMs: NOW });
  assert.deepEqual([x.inCharge, x.playbook, x.plan.price, x.rungs.length, x.swing], ['plan', 'override', 53_500_000, 0, null]);
  const lines = formatEntryCard(x, fmtP);
  assert.match(lines[0], /^entry: PLAN decides \(declared override\) — bid @ 53\.50m \(BE [\d.]+m\) → exit: the exit card decides on fill · until \d{4}-\d\d-\d\d · no rungs \(a declared price is not a rung\)$/);
  assert.equal(lines[1], '  depth (5m, big ticket): units at or under 53.50m per rolling day 3→4→2→5→1→1→0 (fading)');
  assert.match(lines[2], /^  zone under-band: 31% of your 26 first bids placed there completed in 24h/);
  assert.equal(lines[3], `  evidence: ${OVERRIDE_EVIDENCE}`);
  assert.ok(!lines.join('\n').includes('BID-BEHIND'));
  const held = entryCard({ override: { ...fromHoldThesis({ id: 1, exitPrice: 57_000_000, tripwire: 50_000_000, horizon: '2026-12-20', ts: nowSec }), entry: 53_000_000 }, nowMs: NOW });
  assert.match(formatEntryCard(held, fmtP)[0], /— bid @ 53m \(BE [\d.]+m\) → list @ 57m \+[\d.]+[mk]\/u · until 2026-12-21 · abort < 50m · no rungs/);
});

ok('entryOverride: newest in-date override for the item; abort broken, out of date, a sell-side declaration or a hold thesis on a held item do not count', () => {
  const bid = fromBidThesis({ id: 5, side: 'buy', ts: nowSec - 3600 }), sell = fromBidThesis({ id: 5, side: 'sell', ts: nowSec });
  const hold = fromHoldThesis({ id: 5, exitPrice: 120, tripwire: 90, ts: nowSec - 60 });
  assert.equal(entryOverride([bid, sell], 5, { nowSec }), bid);
  assert.equal(entryOverride([bid], 6, { nowSec }), null, 'another item');
  assert.equal(entryOverride([bid], 5, { nowSec: nowSec + 15 * 86400 }), null, 'past the 14-day bid TTL');
  assert.equal(entryOverride([sell], 5, { nowSec }), null, 'a sell declaration is not an entry plan');
  assert.equal(entryOverride([bid, hold], 5, { nowSec }), hold, 'the newer hold thesis on an unheld item');
  assert.equal(entryOverride([bid, hold], 5, { nowSec, held: true }), bid, 'on a held item the hold thesis is the exit\'s plan');
  assert.equal(entryOverride([hold], 5, { nowSec, live: 80 }), null, 'live under the abort');
  assert.equal(entryOverride([hold], 5, { nowSec, live: 95 }), hold);
});

ok("with no scan card the limit-sized card is the scan's rule: applyCard and entryCardFor agree on the same 5m inputs", () => {
  const endSec = Math.floor(NOW / 300000) * 300, m5 = [];
  for (let t = endSec - 9 * 86400; t < endSec; t += 300) { const w = Math.sin(t / 7200); m5.push(pt(t * 1000, 1_000_000 + Math.round(8_000 * w), 1_052_000 + Math.round(8_000 * w), 6)); }
  const [r] = applyCard([{ itemId: 77, name: 'Fixture', bid: 1_000_000, ask: 1_050_000, units: 300, mode: 'band' }], { archive: null, live5m: () => m5, events: [], vol24Of: () => 5_000, nowMs: NOW });
  assert.equal(r.card, 'frontier', 'the fixture yields a card');
  const x = entryCardFor({ archive: null, events: [], records: [], nowMs: NOW }, { itemId: 77, row: { quickBuy: 1_004_000, optBuy: 993_000, optSell: 1_058_000 }, ts5m: m5, limitLeft: 300 });
  const c = x.rungs.find(r0 => r0.src === 'limit');
  assert.deepEqual([c.price, c.exit, c.size], [r.bid, r.ask, r.cardSize]);
  const resting = entryCardFor({ archive: null, events: [], records: [fromBidThesis({ id: 77, side: 'buy', ts: nowSec })], nowMs: NOW }, { itemId: 77, row: { quickBuy: 1_004_000 }, ts5m: m5, bid: { price: 990_000, remaining: 10 } });
  assert.deepEqual([resting.playbook, resting.plan.price, resting.depth], ['override', 990_000, null], 'a declared bid prices no card; under 10m there is no depth line');
});

ok("the scan's card: printed verbatim with its age while fresh; stale or absent, a limit-sized card at the band bar unless the scan rated the item churn", () => {
  const endSec = Math.floor(NOW / 300000) * 300, m5 = [];
  // a 2.8% spread: the churn bar (0.5%) and the band bar (1.5%) price different cards
  for (let t = endSec - 9 * 86400; t < endSec; t += 300) { const w = Math.sin(t / 7200); m5.push(pt(t * 1000, 1_000_000 + Math.round(8_000 * w), 1_028_000 + Math.round(8_000 * w), 6)); }
  const bar = minRoi => priceCardFor({ archive: null, live5m: m5, events: [], itemId: 77, endSec, capUnits: 300, minRoi }).card;
  const churnC = bar(CARD_MIN_ROI), bandC = bar(BAND_MIN_ROI_PCT / 100);
  assert.notEqual(churnC.bid, bandC.bid, 'the fixture separates the two bars');
  const it = { itemId: 77, row: { quickBuy: 1_004_000, optBuy: 997_000, optSell: 1_013_000 }, ts5m: m5, limitLeft: 300 };
  const ctx = scan => ({ archive: null, events: [], records: [], nowMs: NOW, scan });
  const at = min => new Date(NOW - min * 60000).toISOString();
  const cardRow = { itemId: 77, mode: 'churn', card: 'frontier', bid: 991_000, ask: 1_020_000, cardSize: 120, verify: 'PASS' };
  const fresh = entryCardFor(ctx({ generatedAt: at(12), rows: [cardRow] }), it), fc = fresh.rungs.find(q => q.src);
  assert.deepEqual([fc.src, fc.label, fc.price, fc.exit, fc.size], ['scan', "the scan's card (12m ago)", 991_000, 1_020_000, 120], 'verbatim, never recomputed');
  assert.match(formatEntryCard(fresh, fmtP)[1], /live record; the scan's card: its saved digest, verbatim\): the scan's card \(12m ago\) ×120 991k/);
  assert.deepEqual(scanCardOf({ generatedAt: at(31), rows: [cardRow] }, 77, NOW).card.stale, true, 'past STALE_MIN (30m)');
  for (const v of ['FAIL', 'UNKNOWN', undefined]) assert.equal(scanCardOf({ generatedAt: at(5), rows: [{ ...cardRow, verify: v }] }, 77, NOW).card, null, `a ${v} row is a pick the scan withheld, never the scan's card`);
  const stale = entryCardFor(ctx({ generatedAt: at(45), rows: [cardRow] }), it).rungs.find(q => q.src);
  assert.deepEqual([stale?.src, stale?.price, stale?.size], ['limit', churnC.bid, churnC.size], 'a stale scan card is not printed: limit-sized at the churn bar (the saved churn row)');
  assert.ok(!stale.label.includes("scan's"));
  const band = entryCardFor(ctx({ generatedAt: at(5), rows: [{ itemId: 77, mode: 'band', card: 'none', bid: 990_000, ask: 1_030_000 }] }), it);
  const bc = band.rungs.find(q => q.src);
  assert.deepEqual([bc.label, bc.price, bc.size], ['limit-sized card', bandC.bid, bandC.size], 'a band row without a card: the band bar');
  const none = entryCardFor(ctx(null), it).rungs.find(q => q.src);
  assert.deepEqual([none.price, none.size], [bandC.bid, bandC.size], 'no saved scan: the band bar, never the price class');
});

ok('watch bid verdict: BID-BEHIND shows PLAN under a declared override; undeclared and every other verdict are offerVerdict\'s own, byte-identical', () => {
  const r = { optBuy: 54_200_000, quickBuy: 54_600_000, mom: null, reliable: true }, off = { offer: 53_500_000, qty: 0, max: 6 };
  const flip = bidShown(r, off, null, { playbook: 'flip' });
  assert.deepEqual([flip.raw, flip.verdict, flip.action], ['BID-BEHIND', 'BID-BEHIND', bidAction(r, off, null)]);
  assert.match(flip.action, /^BID-BEHIND \(0\/6 filled\)/);
  const plan = bidShown(r, off, null, { playbook: 'override' });
  assert.deepEqual([plan.raw, plan.verdict], ['BID-BEHIND', 'PLAN']);
  assert.match(plan.action, /^PLAN decides \(declared override\) — bid 53\.50m is below the 2h band low 54\.20m/);
  assert.ok(!plan.action.includes('BID-BEHIND'));
  for (const [rr, o] of [[{ ...r, mom: 'breakdown' }, off], [r, { ...off, offer: 54_700_000 }], [r, { ...off, offer: 54_300_000 }]]) {
    const s = bidShown(rr, o, null, { playbook: 'override' });
    assert.deepEqual([s.verdict, s.action], [s.raw, bidAction(rr, o, null)], `${s.raw} is never demoted`);
  }
  assert.equal(breakEven(53_500_000) > 53_500_000, true);
});

console.log(`\nAll ${pass} checks passed.`);
