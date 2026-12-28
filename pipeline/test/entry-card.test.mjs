#!/usr/bin/env node
/* entry-card.test.mjs — the entry card (PLAN-CARDS CRD3 and CRD4, pipeline/lib/market/held-exit.mjs): Flip rungs over rolling
 * days with paired exits, the card (the scan's saved card while fresh, else limit-sized at the scan's ROI bar), a declared override as the plan
 * (no rungs, depth/zone/evidence lines), the override rule (plan-record entryOverride), and watch's bid verdict: PLAN
 * under a declared override, offerVerdict's own otherwise (byte-identical); a sold keep's Reverse card (the CRD4 block below).
 * Synthetic data, no archive. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { entryCard, entryCardFor, formatEntryCard, touchOn, rollingDays, scanCardOf, OVERRIDE_EVIDENCE, entryNote, reverseTag } from '../lib/market/held-exit.mjs';
import { entryOverride, fromBidThesis, fromHoldThesis, reversePlans, fromReverseFlip, cycleRealisedAsFlip } from '../lib/thesis/plan-record.mjs';
import { SHORT_MAX_AGE_DAYS } from '../lib/reconstruct/reconstruct.mjs';
import { reverseFlipPositionLines, soldKeepCards } from '../commands/quote-items.mjs';
import { applyCard } from '../commands/screen-flip-niches.mjs';
import { priceCardFor, CARD_MIN_ROI, BAND_MIN_ROI_PCT } from '../lib/market/levelvol.mjs';
import { bidCeiling } from '../lib/market/levelvol.mjs';
import { bidShown, bidAction, bidLower } from '../commands/watch-positions.mjs';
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
  for (let t = endSec - 9 * 86400; t < endSec; t += 300) { const w = Math.sin((t - endSec) / 7200 + 1.5); m5.push(pt(t * 1000, 1_000_000 + Math.round(8_000 * w), 1_052_000 + Math.round(8_000 * w), 6)); }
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
  for (let t = endSec - 9 * 86400; t < endSec; t += 300) { const w = Math.sin((t - endSec) / 7200 + 1.5); m5.push(pt(t * 1000, 1_000_000 + Math.round(8_000 * w), 1_028_000 + Math.round(8_000 * w), 6)); }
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

ok('bidLower: only a wholly unfilled 5-100m flip bid over the minimum, never a raise, a plan or a CANCEL-BID', () => {
  const r = { optBuy: 54_200_000, quickBuy: 54_600_000, mom: null, reliable: true }, off = { offer: 54_300_000, qty: 0, max: 1 }, ec = { playbook: 'flip' };
  assert.match(bidLower(r, off, null, ec, 55_000_000), /^lower to 53,6\d\d,\d{3} \(buyers usually pay 55m/);
  assert.match(bidLower(r, off, null, null, 55_000_000), /^lower to/, 'no entry card reads as an ordinary bid');
  const top = bidCeiling(54_300_000, 55_000_000), at = d => bidLower(r, { ...off, offer: Math.round(top * (1 + d)) }, null, ec, 55e6);
  assert.equal(at(0.002), null, 'under a 0.25% step it stays'); assert.match(at(0.003), /^lower to/);
  const none = [[r, off, ec, 60_000_000], [r, { ...off, qty: 1, max: 3 }, ec, 55e6], [r, off, { playbook: 'override' }, 55e6], [r, off, { playbook: 'swing' }, 55e6], [{ ...r, mom: 'breakdown' }, off, ec, 55e6], [r, off, ec, null]];
  for (const [rr, o, c, b] of none) assert.equal(bidLower(rr, o, null, c, b), null);
});

// CRD4: a sold keep's Reverse entry card — plan-record reversePlans (declared cycles and positions.json shorts, one plan per
// item), rungs with gp kept per unit = BE-rebuy − rung (⚠ at or over BE-rebuy), its one-line note for watch --brief and quiet,
// the RF4 positions block folding the card into the driftNote slot, soldKeepCards' one row per sold keep, and watch's wiring.
console.log('rebuy card (CRD4):');
{
  const okR = async (name, fn) => { await fn(); pass++; console.log('  ✓ ' + name); };
  const HMS = 3600000, DAY = 86400, NOW = new Date(2026, 11, 14, 12).getTime(), nowSec = NOW / 1000;
  const pt = (ms, lo, hi) => ({ timestamp: Math.floor(ms / 1000), avgLowPrice: lo, avgHighPrice: hi, lowPriceVolume: 1, highPriceVolume: 1 });
  // seven rolling days on 1h: lows 33.0m … 33.6m (day k = oldest + k), highs 34.5m
  const ts1h = [];
  for (let h = 7 * 24; h >= 1; h--) { const k = 6 - Math.floor((h - 1) / 24); ts1h.push(pt(NOW - h * HMS, 33_000_000 + 100_000 * k, 34_500_000)); }
  const row = { optBuy: 33_200_000, optSell: 34_400_000, quickBuy: 33_900_000, quickSell: 33_700_000 };
  const CYCLE = { id: 11785, name: 'Armadyl crossbow', state: 'awaiting-rebuy', soldQty: 1, soldEach: 34_300_000, soldTs: nowSec - 95 * DAY,
    beRebuy: 33_614_000, targetQty: 1, rebuyBidPrice: null, rebuyBidTs: null, declaredTs: nowSec - 20 * DAY };
  const [PLAN] = reversePlans([fromReverseFlip(CYCLE)]);

  await okR('reversePlans: a declared cycle is a declared plan; one plan per item from the FIFO-first short, qty summed; a hold-thesis reverseFlip marks a short declared; holding and other playbooks are not sold keeps', () => {
    assert.deepEqual([PLAN.id, PLAN.playbook, PLAN.source, PLAN.state, PLAN.beRebuy, PLAN.abort, PLAN.soldEach, PLAN.settleTs], [11785, 'reverse', 'declared', 'awaiting-rebuy', 33_614_000, 33_614_000, 34_300_000, null]);
    const shorts = [{ itemId: 5, qty: 2, sellEach: 1000, beRebuy: 980, sellTs: nowSec - 2 * DAY }, { itemId: 5, qty: 3, sellEach: 900, beRebuy: 882, sellTs: nowSec - 3 * DAY },
      { itemId: 6, qty: 1, sellEach: 50, beRebuy: 49, sellTs: nowSec - DAY }, { itemId: 11785, qty: 1, sellEach: 1, beRebuy: 1, sellTs: CYCLE.soldTs - 600 }];   // the cycle's own sale: placed before its fill
    const recs = [fromReverseFlip(CYCLE), fromReverseFlip({ ...CYCLE, id: 9, state: 'holding' }), fromHoldThesis({ id: 6, reverseFlip: true, ts: nowSec }), fromBidThesis({ id: 5, ts: nowSec })];
    const out = reversePlans(recs, shorts, { nameOf: id => `#${id}` });
    assert.deepEqual(out.map(k => k.id), [11785, 5, 6], 'a cycle\'s own short is not a second plan; holding is excluded');
    const five = out[1], six = out[2];
    assert.deepEqual([five.source, five.short, five.soldQty, five.soldEach, five.beRebuy, five.settleTs, five.name], ['inferred', true, 5, 900, 882, nowSec - 3 * DAY + SHORT_MAX_AGE_DAYS * DAY, '#5'], 'oldest short leads; settles SHORT_MAX_AGE_DAYS after its sale');
    assert.deepEqual([six.source, six.settleTs], ['declared', null], 'a hold-thesis reverseFlip short has no deadline');
    assert.deepEqual([reverseTag(PLAN), reverseTag(five), reverseTag(six)], ['awaiting-rebuy', 'undeclared short', 'declared short']);
    assert.deepEqual(reversePlans([], []), []);
  });

  await okR('the card: band low, typical low, buy now, each with gp kept = BE-rebuy − rung and touch reach; ⚠ only under BE-rebuy (at it: +0, no ⚠); a declared plan decides, an inferred one is TODAY', () => {
    const x = entryCard({ row, ts1h, reverse: PLAN, nowMs: NOW });
    assert.deepEqual([x.inCharge, x.playbook, x.plan.price], ['plan', 'reverse', null]);
    assert.deepEqual(x.rungs.map(r => [r.label, r.price, r.kept, r.overBe]), [
      ['band low', 33_200_000, 414_000, false], ['typical low', 33_300_000, 314_000, false], ['buy now', 33_900_000, -286_000, true]]);
    assert.deepEqual(x.rungs[0].reach, { hit: 3, n: 7, last24: false }, 'days whose low reached 33.2m');
    const atBe = entryCard({ row: { quickBuy: 33_614_000 }, reverse: PLAN, nowMs: NOW });
    assert.equal(atBe.rungs[0].overBe, false, 'a rebuy at BE-rebuy keeps 0 and loses nothing');
    assert.match(formatEntryCard(atBe, fmtP)[1], /buy now 33\.61m \+0\/u kept$/);
    const merged = entryCard({ row: { optBuy: 33_200_000, quickBuy: 33_210_000 }, reverse: PLAN, nowMs: NOW });
    assert.deepEqual(merged.rungs.map(r => r.label), ['band low = buy now'], 'rungs within 0.1% merge');
    assert.equal(entryCard({ row, reverse: { ...PLAN, source: 'inferred' }, nowMs: NOW }).inCharge, 'today');
    const armed = entryCard({ row, reverse: { ...PLAN, rebuyBidPrice: 33_000_000 }, bid: { price: 33_500_000 }, nowMs: NOW });
    assert.deepEqual([armed.plan.kept, armed.bid.kept], [614_000, 114_000], 'the declared rebuy price and your bid carry kept too');
  });

  await okR('a sold keep decides the entry card ahead of a declared override and a Swing bid, and entryCardFor reads no card or archive for it', () => {
    const ov = fromHoldThesis({ id: 11785, exitPrice: 35e6, ts: nowSec });
    const x = entryCard({ row, reverse: PLAN, override: ov, swing: { swingBid: true, rung: { price: 33e6 } }, nowMs: NOW });
    assert.equal(x.playbook, 'reverse');
    const y = entryCardFor({ archive: { get prepare() { throw new Error('archive read'); } }, records: [ov], nowMs: NOW, scan: null },
      { itemId: 11785, row, ts1h, bid: { price: 33_500_000, remaining: 1 }, reverse: PLAN });
    assert.deepEqual([y.playbook, y.bid.price], ['reverse', 33_500_000]);
  });

  await okR('formatEntryCard: the head carries the sale, BE-rebuy and who decides; the rung line names grain and proof; facts only, no imperative', () => {
    const lines = formatEntryCard(entryCard({ row, ts1h, reverse: PLAN, bid: { price: 33_500_000 }, nowMs: NOW }), fmtP);
    assert.deepEqual(lines, [
      'rebuy: PLAN decides (Reverse, declared) — sold ×1 @ 34.30m · BE-rebuy <33.61m · no declared rebuy price · your bid @ 33.50m +114k/u kept',
      '  Reverse rungs (rolling days · 1h · pending EPL2c; kept = BE-rebuy − rung): band low 33.20m 3/7d +414k/u kept · typical low 33.30m 4/7d +314k/u kept · buy now 33.90m 7/7d (last 24h ✓) −286k/u kept ⚠ over BE-rebuy']);
    const inferred = formatEntryCard(entryCard({ row: {}, reverse: { ...PLAN, source: 'inferred', short: true, settleTs: nowSec + 3 * DAY }, nowMs: NOW }), fmtP);
    assert.match(inferred[0], /^rebuy: TODAY decides \(undeclared sold keep\) — sold ×1 @ 34\.30m · BE-rebuy <33\.61m · settles at break-even 2026-12-17$/);
    assert.match(inferred[1], /: no live read$/);
    for (const l of [...lines, ...inferred]) assert.doesNotMatch(l, /rebuy (at|now)|\bplace\b|\bshould\b|revisit|consider|\bwait\b/i, l);
  });

  await okR('entryNote: a sold keep\'s facts only (sale, BE-rebuy, days pending; no rung, no kept figure, no prompt), once per item whatever the bid or market; the Swing note is unchanged', () => {
    const x = entryCard({ row, ts1h, reverse: PLAN, bid: { price: 33_500_000 }, nowMs: NOW });
    const note = entryNote('Armadyl crossbow', x, fmtP);
    assert.equal(note, 'Armadyl crossbow sold keep: sold ×1 @ 34.30m · BE-rebuy <33.61m · pending 95.0d');
    assert.doesNotMatch(note, /buy now|kept|band low|rebuy (at|now)|\bplace\b|\bshould\b|revisit|consider|\bwait\b|⚠ over/i);
    assert.equal(entryNote('A', entryCard({ row, reverse: PLAN, bid: { price: 1 }, nowMs: NOW }), fmtP), entryNote('A', entryCard({ row: {}, reverse: PLAN, nowMs: NOW }), fmtP), 'the live market never changes the line');
    assert.equal(entryNote('A', entryCard({ row, nowMs: NOW })), null, 'a Flip candidate has no note');
  });

  await okR('RF4 positions block: the card rides the driftNote slot and the head folds to tag + pending; without a card the store-only line stays; an undeclared short gets no stale nudge', () => {
    const card = entryCard({ row, ts1h, reverse: PLAN, nowMs: NOW });
    const lines = reverseFlipPositionLines([PLAN], { infoById: { 11785: { row, card } }, now: NOW });
    assert.equal(lines[2], '  Armadyl crossbow [awaiting-rebuy] · pending 95.0d');
    assert.equal(lines[3], `    ${formatEntryCard(card, fmtP).join('\n    ')}`);
    assert.match(lines[4], /rebuy pending ~95\.0d/, 'the declared cycle keeps its existing stale line');
    assert.equal(lines.filter(l => /sold ×1 @ 34\.30m/.test(l)).length, 1, 'the sale prints once');
    const bare = reverseFlipPositionLines([PLAN], { now: NOW });
    assert.equal(bare[2], '  Armadyl crossbow [awaiting-rebuy]: sold 34.30m · BE-rebuy <33.61m · live — · pending 95.0d');
    const short = reversePlans([], [{ itemId: 7, qty: 1, sellEach: 1000, beRebuy: 980, sellTs: nowSec - 10 * DAY }], { nameOf: () => 'Short' });
    const sl = reverseFlipPositionLines(short, { now: NOW });
    assert.deepEqual(sl.slice(2), ['  Short [undeclared short]: sold 1,000 · BE-rebuy <980 · live — · pending 10.0d']);
  });

  await okR('soldKeepCards: a held keep reuses its in-hand row; any other costs one row; a failed read leaves the store-only line', async () => {
    const calls = [], infoById = { 11785: { row, live: 1, ts1h } }, marks = new Map();
    const other = { ...PLAN, id: 2 }, broken = { ...PLAN, id: 3 };
    await soldKeepCards([PLAN, other, broken], { infoById, marks, nowMs: NOW, offers: [{ side: 'buy', itemId: 2, price: 33_000_000 }],
      getRow: async id => { calls.push(id); if (id === 3) throw new Error('fetch'); return { row, live: 33_700_000, ts1h: null }; } });
    assert.deepEqual(calls, [2, 3]);
    assert.equal(infoById[11785].card.playbook, 'reverse');
    assert.deepEqual([infoById[2].card.bid.price, marks.get(2).mark], [33_000_000, 33_700_000]);
    assert.equal(infoById[3], undefined);
  });

  await okR('mis-declared cycle: a declared cycle whose sale is a closed flip\'s sell leg (same item, price within 0.1%, filled within 24h after the offer opened) is flagged on the head and the note, its kept figures withheld; a keep round trip, another price or a far time is not', () => {
    // the real 12-14 book: closed flip bought 34.101m 09-09, sold 34.30m (offer opened 1789063288), −487k; the cycle's soldTs 1789063820
    const real = { ...CYCLE, soldTs: 1789063820 }, row0 = { itemId: 11785, qty: 1, buyEach: 34_101_000, sellEach: 34_300_000, realised: -487_000, buyTs: 1788932350, sellTs: 1789063288 };
    const keepSale = { itemId: 11785, qty: 1, sellEach: 37_749_000, beRebuy: 36_994_020, sellTs: 1785137400, settledTs: 1788242280, reason: 'aged-out' };
    const [k] = reversePlans([fromReverseFlip(real)], [], { closed: [row0] });
    assert.equal(k.realisedFlipTs, 1789063288);
    assert.equal(cycleRealisedAsFlip(fromReverseFlip({ ...real, soldTs: 1789063288 + 23 * 3600 }), [row0]), 1789063288, 'a big-ticket sell can fill most of a day after it opened');
    for (const c of [{ ...row0, keepRoundTrip: true }, { ...row0, sellEach: 34_400_000 }, { ...row0, sellTs: 1789063820 - 25 * 3600 }, { ...row0, itemId: 1 }, keepSale])
      assert.equal(cycleRealisedAsFlip(fromReverseFlip(real), [c]), null, JSON.stringify(c));
    const x = entryCard({ row, ts1h, reverse: k, nowMs: NOW });
    const day = (() => { const d = new Date(1789063288 * 1000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();
    assert.ok(formatEntryCard(x, fmtP)[0].includes(`· ⚠ sale already realised as a flip ${day}: check the cycle`));
    assert.match(formatEntryCard(x, fmtP)[1], /kept withheld until the cycle is checked/);
    assert.doesNotMatch(formatEntryCard(x, fmtP)[1], /\/u kept/, 'a flagged cycle prints no kept figures');
    assert.match(entryNote('Armadyl crossbow', x, fmtP), new RegExp(`^Armadyl crossbow sold keep: sold ×1 @ 34\\.30m · BE-rebuy <33\\.61m · pending \\d+\\.\\dd · ⚠ sale already realised as a flip ${day}: check the cycle$`));
    assert.doesNotMatch(entryNote('A', entryCard({ row, reverse: PLAN, nowMs: NOW }), fmtP), /realised/, 'no closed match, no flag');
  });

  await okR('the cycle\'s own sale stays the cycle even when its typed soldTs falls before the offer opened (price within 0.1%, within a day)', () => {
    const own = { itemId: 11785, qty: 1, sellEach: CYCLE.soldEach, beRebuy: CYCLE.beRebuy, sellTs: CYCLE.soldTs + 1200 };
    const [k] = reversePlans([fromReverseFlip(CYCLE)], [own]);
    assert.equal(k.short, undefined, 'not a fresh short');
    assert.equal(k.soldEach, CYCLE.soldEach);
  });

  await okR('settle date: an inferred short past its settle (revived, or not yet synced) never prints a past date', () => {
    const [past] = reversePlans([], [{ itemId: 7, qty: 1, sellEach: 1000, beRebuy: 980, sellTs: nowSec - 20 * DAY }]);
    const head = formatEntryCard(entryCard({ row: {}, reverse: past, nowMs: NOW }), fmtP)[0];
    assert.match(head, new RegExp(`· past the ${SHORT_MAX_AGE_DAYS}d settle \\(revived or not yet synced\\)$`));
    assert.doesNotMatch(head, /settles at/);
  });

  await okR('a fresh short newer than a declared cycle\'s sale leads and names the stale cycle; it is never swallowed', () => {
    const fresh = { itemId: 11785, qty: 2, sellEach: 27_000_000, beRebuy: 26_460_000, sellTs: nowSec - DAY };
    const out = reversePlans([fromReverseFlip(CYCLE)], [fresh], { nameOf: () => 'Armadyl crossbow' });
    assert.equal(out.length, 1);
    assert.deepEqual([out[0].short, out[0].soldQty, out[0].soldEach, out[0].source, out[0].other.soldEach], [true, 2, 27_000_000, 'inferred', 34_300_000]);
    const head = formatEntryCard(entryCard({ row: {}, reverse: out[0], nowMs: NOW }), fmtP)[0];
    assert.match(head, /^rebuy: TODAY decides \(undeclared sold keep\) — sold ×2 @ 27m · BE-rebuy <26\.46m · settles at break-even 2026-12-27 · also a declared cycle sold ×1 @ 34\.30m on 2026-09-1\d$/);
  });

  await okR('watch wiring: sold keeps are skipped under --targets-only, add a headline count only when present, and their note reaches --brief and quiet through entryNotes once', () => {
    const src = fs.readFileSync(new URL('../commands/watch-positions.mjs', import.meta.url), 'utf8');
    assert.ok(src.includes('const soldKeeps = TARGETS_ONLY ? [] : reversePlans(loadPlanRecords(), legs.shorts'));
    assert.ok(src.includes("if (soldKeeps.length) counts.push("));
    assert.ok(src.includes("if (n && !entryNotes.includes(`  ▣ ${n}`)) entryNotes.push(`  ▣ ${n}`);"));
    assert.ok(src.includes("reverse: soldKeeps.find(k => k.id === it.id) ?? null"));
    assert.equal(src.split('...entryNotes').length - 1, 2, 'entryNotes feed --brief and quiet, one each');
  });
}

console.log(`\nAll ${pass} checks passed.`);
