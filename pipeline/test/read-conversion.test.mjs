#!/usr/bin/env node
import assert from 'node:assert/strict';
import { tax } from '../../js/money-math.js';
import { RECIPES } from '../lib/market/conversion.mjs';
import { findRecipe, tradeState, unconfirmedSale, restingSince, openLegs, renderState, ladderRows, rungRate, WINDOW_SEC, legVolume, trendLine } from '../commands/read-conversion.mjs';

let pass = 0;
const signed = n => (n < 0 ? '−' : '+') + Math.abs(n).toLocaleString('en-US');
const ok = (name, fn) => { fn(); pass++; console.log('  ✓ ' + name); };

const T = RECIPES.torva, SET = 31145, HELM = 26382, BODY = 26384, LEGS = 26386;
const ids = { 'Torva armour set': SET, 'Torva full helm': HELM, 'Torva platebody': BODY, 'Torva platelegs': LEGS };
const ev = (ts, slot, type, state, itemId, price, filled, spent, extra = {}) => ({ ts, slot, type, state, itemId, price, qty: 1, filled, spent, ...extra });
// The 12-05 Torva events as fills.json holds them, plus an August legs buy that must not match.
const SALE = 1796510043;
const TORVA = [
  ev(1787333977, 3, 'buy', 'complete', LEGS, 110301000, 1, 110301000),
  ev(1796508375, 6, 'sell', 'placed', SET, 414999000, 0, 0, { worthNet: true, taxAmt: 0 }),
  ev(SALE, 6, 'sell', 'complete', SET, 414999000, 1, 409999000, { worthNet: true, taxAmt: 5000000 }),
  ev(1796510367, 6, 'buy', 'placed', BODY, 142042000, 0, 0),
  ev(1796510384, 3, 'buy', 'placed', LEGS, 93515000, 0, 0),
  ev(1796513096, 1, 'buy', 'placed', HELM, 170251000, 0, 0),
  ev(1796516915, 1, 'buy', 'complete', HELM, 170251000, 1, 170251000),
  ev(1796516940, 8, 'withdraw', 'complete', HELM, 0, 1, 0),
  ev(1796516999, 7, 'sell', 'placed', HELM, 174998000, 0, 0, { worthNet: true, taxAmt: 0 }),
  ev(1796518169, 6, 'buy', 'complete', BODY, 142042000, 1, 142042000),
  ev(1796518205, 7, 'sell', 'cancelled', HELM, 174998000, 0, 0, { worthNet: true, taxAmt: 0 }),
  ev(1796519536, 3, 'buy', 'placed', LEGS, 93515000, 0, 0),
];
const NOW = 1796520000;

ok('findRecipe: set name, piece name and key resolve; an ambiguous query throws', () => {
  assert.equal(findRecipe('Torva armour set').key, 'torva');
  assert.equal(findRecipe('torva platelegs').key, 'torva');
  assert.equal(findRecipe("inquisitor").key, 'inquisitor');
  assert.throws(() => findRecipe('a'), /no single recipe/);
});

ok('Torva 12-05: sale net 409,999,000, helm + body filled, legs open, ceiling 97,706,000 (August legs buy ignored)', () => {
  const s = tradeState(T, ids, TORVA, NOW);
  assert.equal(s.direction, 'pack');
  assert.equal(s.saleNet, 409_999_000);
  assert.equal(s.sales[0].gross, 414_999_000);
  assert.deepEqual(s.filled.map(f => [f.name, f.price]), [['Torva full helm', 170_251_000], ['Torva platebody', 142_042_000]]);
  assert.deepEqual(s.open, ['Torva platelegs']);
  assert.equal(s.ceiling, 97_706_000);
  assert.equal(s.realised, null);
  assert.deepEqual(s.resold, [], 'a listed-then-cancelled sell is not a resale');
});

ok('legs fill → realised net +4,191,000 and the window closes at the last leg', () => {
  const s = tradeState(T, ids, [...TORVA, ev(NOW - 10, 3, 'buy', 'complete', LEGS, 93515000, 1, 93515000)], NOW);
  assert.equal(s.realised, 4_191_000);
  assert.equal(s.end, NOW - 10);
});

ok('resale exclusion: a leg bought then sold in the window is not filled', () => {
  const s = tradeState(T, ids, [...TORVA, ev(1796519000, 7, 'sell', 'complete', HELM, 175000000, 1, 171500000, { worthNet: true, taxAmt: 3500000 })], NOW);
  assert.deepEqual(s.open.sort(), ['Torva full helm', 'Torva platelegs']);
  assert.deepEqual(s.resold, ['Torva full helm']);
  assert.equal(s.ceiling, 409_999_000 - 142_042_000);
});

ok('window bound: a legs buy past 14 days after the sale does not fill the leg', () => {
  const late = SALE + WINDOW_SEC + 60, s = tradeState(T, ids, [...TORVA, ev(late, 3, 'buy', 'complete', LEGS, 93515000, 1, 93515000)], late + 60);
  assert.equal(s, null, 'the sale is older than 14 days at that now');
  const s2 = tradeState(T, ids, [...TORVA, ev(SALE + WINDOW_SEC + 60, 3, 'buy', 'complete', LEGS, 93515000, 1, 93515000)], SALE + WINDOW_SEC - 60);
  assert.deepEqual(s2.open, ['Torva platelegs'], 'a buy after now is not seen');
  const helmSale = ev(SALE + WINDOW_SEC + 60, 7, 'sell', 'complete', HELM, 175e6, 1, 171.5e6, { worthNet: true, taxAmt: 3.5e6 });
  const setBuy = ts => ev(ts, 2, 'buy', 'complete', SET, 405e6, 1, 405e6);
  const s4 = tradeState(T, ids, [...TORVA, helmSale, setBuy(SALE + WINDOW_SEC + 120)], SALE + WINDOW_SEC + 3600);
  assert.equal(s4?.direction, 'unpack', 'a piece sale past the 14-day window opens its own trade, not a resale');
  const filledThenSold = [...TORVA, ev(NOW - 10, 3, 'buy', 'complete', LEGS, 93515000, 1, 93515000), { ...helmSale, ts: NOW + 60 }, setBuy(NOW + 90)];
  assert.equal(tradeState(T, ids, filledThenSold, NOW + 120).direction, 'unpack', 'after every leg filled, the next sale opens a new trade');
  const s3 = tradeState(T, ids, [...TORVA, ev(SALE + WINDOW_SEC - 30, 3, 'buy', 'complete', LEGS, 93515000, 1, 93515000)], SALE + WINDOW_SEC - 10);
  assert.equal(s3.realised, 4_191_000);
});

ok('window cap: an old trade whose last leg fills after day 14 does not swallow a set sale 12 days ago', () => {
  const now = 1800000000, d = n => now - n * 86400, sold = (ts, gross) => ev(ts, 6, 'sell', 'complete', SET, gross, 1, gross - 5e6, { worthNet: true, taxAmt: 5e6 });
  const evs = [sold(d(27), 410e6), ev(d(26), 1, 'buy', 'complete', HELM, 170e6, 1, 170e6), ev(d(26), 2, 'buy', 'complete', BODY, 142e6, 1, 142e6),
    sold(d(12), 415e6), ev(d(11), 3, 'buy', 'complete', LEGS, 93e6, 1, 93e6)];
  const s = tradeState(T, ids, evs, now);
  assert.equal(s?.start, d(12));
  assert.equal(s.saleNet, 410e6);
  assert.deepEqual(s.filled.map(f => f.name), ['Torva platelegs']);
});

ok('a plain piece flip before a set sale does not open an unpack trade; the set (pack) trade reconstructs', () => {
  const evs = [ev(NOW - 7200, 1, 'buy', 'complete', HELM, 168e6, 1, 168e6), ev(NOW - 6000, 1, 'sell', 'complete', HELM, 171e6, 1, 167.58e6, { worthNet: true, taxAmt: 3.42e6 }),
    ev(NOW - 3000, 6, 'sell', 'complete', SET, 414999000, 1, 409999000, { worthNet: true, taxAmt: 5e6 }), ev(NOW - 1000, 6, 'buy', 'complete', BODY, 142042000, 1, 142042000)];
  const s = tradeState(T, ids, evs, NOW);
  assert.equal(s?.direction, 'pack');
  assert.equal(s.ceiling, 409_999_000 - 142_042_000);
  assert.equal(tradeState(T, ids, evs.slice(0, 2), NOW), null, 'a piece flip alone is not a trade');
});

ok('--direction unpack: a piece sale opens the trade before any set buy; ceiling and set bid age print', () => {
  const sale = ev(NOW - 3600, 1, 'sell', 'complete', HELM, 175e6, 1, 171.5e6, { worthNet: true, taxAmt: 3.5e6 });
  const bid = ev(NOW - 1800, 2, 'buy', 'placed', SET, 400e6, 0, 0), evs = [sale, bid];
  assert.equal(tradeState(T, ids, evs, NOW), null, 'without the flag an unconfirmed piece sale is no trade');
  const s = tradeState(T, ids, evs, NOW, { unpack: true });
  assert.equal(s.direction, 'unpack');
  assert.equal(s.saleNet, 171.5e6);
  assert.deepEqual(s.open, ['Torva armour set']);
  assert.equal(s.ceiling, 171.5e6);
  const legs = openLegs(s, ids, [{ slot: 2, side: 'buy', itemId: SET, price: 400e6 }], evs, NOW);
  assert.deepEqual(legs, [{ name: 'Torva armour set', bid: 400e6, ageSec: 1800 }]);
  const lines = renderState(s, legs, NOW);
  assert.ok(lines.some(l => /^- sold Torva full helm @ 175,000,000 at .* → net 171,500,000$/.test(l)));
  assert.ok(lines.includes('remaining ceiling 171,500,000 for Torva armour set (net ≥ 0 at or under it)'));
  assert.equal(tradeState(T, ids, TORVA, NOW, { unpack: true }), null, 'with the flag a set sale opens nothing');
});

ok('no flag: an unconfirmed piece sale prints one line; an older one under a newer trade does not', () => {
  const sale = ev(NOW - 3600, 1, 'sell', 'complete', HELM, 175e6, 1, 171.5e6, { worthNet: true, taxAmt: 3.5e6 });
  const p = unconfirmedSale(T, ids, [sale], NOW);
  assert.deepEqual([p.name, p.gross], ['Torva full helm', 175e6]);
  assert.deepEqual(renderState(null, [], NOW, p).slice(1), ['piece sale Torva full helm @ 175,000,000: a flip unless a set buy follows (--direction unpack to price the set buy)']);
  assert.equal(unconfirmedSale(T, ids, [{ ...sale, ts: SALE - 60 }, ...TORVA], NOW), null);
  assert.equal(unconfirmedSale(T, ids, TORVA, NOW), null);
});

ok('unpack: sell helm, buy set, sell body: the body sale joins the trade, with and without the flag', () => {
  const sell = (ts, id, g) => ev(ts, 1, 'sell', 'complete', id, g, 1, g - tax(g), { worthNet: true, taxAmt: tax(g) });
  const evs = [sell(NOW - 9000, HELM, 175e6), ev(NOW - 6000, 2, 'buy', 'complete', SET, 410e6, 1, 410e6), sell(NOW - 3000, BODY, 145e6)];
  for (const unpack of [false, true]) {
    const s = tradeState(T, ids, evs, NOW, { unpack });
    assert.equal(s.start, NOW - 9000, `unpack=${unpack}: the body sale opens no new trade`);
    assert.deepEqual(s.sales.map(x => x.name), ['Torva full helm', 'Torva platebody']);
    assert.deepEqual(s.filled.map(x => [x.name, x.price]), [['Torva armour set', 410e6]]);
    assert.deepEqual(s.salesMissing, ['Torva platelegs']);
    const lines = renderState(s, [], NOW, unpack ? null : unconfirmedSale(T, ids, evs, NOW));
    assert.ok(lines.includes(`every input filled; net so far ${signed(175e6 - tax(175e6) + 145e6 - tax(145e6) - 410e6)} until Torva platelegs sell`));
    assert.ok(!lines.some(l => /a flip unless|remaining ceiling/.test(l)));
  }
  const all = [...evs, sell(NOW - 1000, LEGS, 95e6)], s = tradeState(T, ids, all, NOW);
  assert.equal(s.end, NOW - 1000, 'closes at the last output sale');
  assert.equal(s.realised, 175e6 - tax(175e6) + 145e6 - tax(145e6) + 95e6 - tax(95e6) - 410e6);
  assert.equal(tradeState(T, ids, [...all, sell(NOW - 500, HELM, 176e6)], NOW).start, NOW - 9000, 'a later piece sale after close is a plain flip');
});

ok('pack unchanged: set sold, pieces bought, a later piece sale after close opens nothing', () => {
  const all = [...TORVA, ev(NOW - 10, 3, 'buy', 'complete', LEGS, 93515000, 1, 93515000)];
  assert.equal(tradeState(T, ids, all, NOW).realised, 4_191_000);
  const later = [...all, ev(NOW + 60, 7, 'sell', 'complete', HELM, 175e6, 1, 171.5e6, { worthNet: true, taxAmt: 3.5e6 })];
  assert.equal(tradeState(T, ids, later, NOW + 120).realised, 4_191_000);
  assert.equal(unconfirmedSale(T, ids, later, NOW + 120)?.name, 'Torva full helm');
});

ok('window bound: buys before the sale never count', () => {
  const pre = TORVA.map(e => e.itemId === BODY && e.state === 'complete' ? { ...e, ts: SALE - 60 } : e);
  assert.deepEqual(tradeState(T, ids, pre, NOW).open.sort(), ['Torva platebody', 'Torva platelegs']);
});

ok('no completed sale within 14 days → null', () => {
  assert.equal(tradeState(T, ids, TORVA.filter(e => e.type !== 'sell'), NOW), null);
});

ok('a piece sale anchors an unpack trade; the set buy is the input', () => {
  const evs = [ev(1000, 1, 'sell', 'complete', HELM, 170e6, 1, 166.6e6, { worthNet: true, taxAmt: 3.4e6 }), ev(2000, 1, 'buy', 'complete', SET, 400e6, 1, 400e6)];
  const s = tradeState(T, ids, evs, 3000);
  assert.equal(s.direction, 'unpack');
  assert.deepEqual(s.salesMissing, ['Torva platebody', 'Torva platelegs']);
  assert.equal(s.realised, null, 'no realised net while pieces are unsold');
});

ok('restingSince: a relog re-place keeps the first placement; open leg age from it', () => {
  const offer = { slot: 3, side: 'buy', itemId: LEGS, price: 93515000, placedTs: 1796519536000 };
  assert.equal(restingSince(TORVA, offer), 1796510384);
  const legs = openLegs(tradeState(T, ids, TORVA, NOW), ids, [offer], TORVA, NOW);
  assert.deepEqual(legs, [{ name: 'Torva platelegs', bid: 93515000, ageSec: NOW - 1796510384 }]);
  assert.equal(restingSince([...TORVA.slice(0, -1), ev(1796519000, 3, 'buy', 'cancelled', LEGS, 93515000, 0, 0), TORVA.at(-1)], offer), 1796519536);
});

ok('renderState shape: sale, fills, open bid with age, ceiling, planned net; realised when done', () => {
  const s = tradeState(T, ids, TORVA, NOW), lines = renderState(s, openLegs(s, ids, [{ slot: 3, side: 'buy', itemId: LEGS, price: 93515000 }], TORVA, NOW), NOW);
  assert.match(lines[0], /^direction pack · window .* → open/);
  assert.ok(lines.some(l => /sold Torva armour set @ 414,999,000 .* net 409,999,000/.test(l)));
  assert.ok(lines.some(l => /open Torva platelegs: bid 93,515,000 resting/.test(l)));
  assert.ok(lines.includes('remaining ceiling 97,706,000 for Torva platelegs (net ≥ 0 at or under it)'));
  assert.ok(lines.includes('at the resting bids: net +4,191,000 (planned)'));
  assert.ok(!lines.some(l => /tax saved/i.test(l)), 'tax saved never prints inside the trade net');
  const done = tradeState(T, ids, [...TORVA, ev(NOW - 10, 3, 'buy', 'complete', LEGS, 93515000, 1, 93515000)], NOW);
  assert.ok(renderState(done, [], NOW).includes('realised net +4,191,000 (every leg filled)'));
  assert.match(renderState(null, [], NOW)[0], /^no trade in progress/);
  assert.equal(renderState(null, [], NOW, null, { direction: 'unpack', otherOpen: 'pack' })[0], 'no unpack trade in progress (a pack trade is open: drop --direction)');
});

ok('ladder rows: your bid first, rung levels, zone and EPC1 rate from the card cell', () => {
  const zoned = [...Array(18)].map((_, i) => ({ itemId: i, side: 'buy', zone: 'beyond-band', cls: 'large', era: 2, outcome: i < 2 ? 'done' : 'fail' }));
  const card = { zoned, cells: [{ cls: 'large', side: 'buy', zone: 'beyond-band', rate: 0.2, source: 'cell', srcN: 85 }, { cls: 'large', side: 'buy', zone: 'through-live', rate: 0.68, source: 'pooled', srcN: 31 }] };
  const lb = { live: 94_000_000, band: 93_600_000 };
  const lv = { bid: { everyDay: 94_566_000, q75: 93_381_115, q50: null } };
  const rows = ladderRows('Torva platelegs', 'buy', lv, [['your bid', 93_515_000]], (s, p) => rungRate(card, s, p, lb));
  assert.deepEqual(rows, [
    ['Torva platelegs', 'buy', 'your bid', '93,515,000', 'beyond-band', '20% · era 2 11% (n 18)'],
    ['Torva platelegs', 'buy', 'every block', '94,566,000', 'through-live', '68% side-pooled · era 2 — (n 0, thin)'],
    ['Torva platelegs', 'buy', '~75% blocks', '93,381,115', 'beyond-band', '20% · era 2 11% (n 18)'],
  ]);
  assert.deepEqual(rungRate(card, 'buy', 1, null), { zone: null, rate: null });
});

ok('legVolume: both sides per block; today is block 0; the median needs 6 traded blocks', () => {
  const blk = v => ({ rows: v.map(([l, h]) => ({ lowPriceVolume: l, highPriceVolume: h })) });
  const six = [blk([[60, 71]]), blk([[80, 80]]), blk([]), blk([[90, 100]]), blk([[70, 70]]), blk([[85, 85]]), blk([[75, 75]])];
  assert.deepEqual(legVolume(six), { today: 131, median: 160 });
  assert.deepEqual(legVolume(six.slice(0, 4)), { today: 131, median: null }, 'no archive: a 3-day median is not an 8d one');
  assert.deepEqual(legVolume([]), { today: null, median: null });
});

ok('trendLine: a falling leg prints its falling floor and a ↘ 45d base (the 12-10 helm read as cheap)', () => {
  const now = Math.floor(Date.now() / 3600000) * 3600, rows = [];
  for (let h = 46 * 24; h >= 1; h--) { const p = 85e6 + h * 75_000; rows.push({ timestamp: now - h * 3600, avgLowPrice: p - 1e6, avgHighPrice: p + 1e6, lowPriceVolume: 3, highPriceVolume: 3 }); }
  const line = trendLine('helm', rows.slice(-14 * 24), { basis: { archiveFrom: rows[0].timestamp }, series: rows }, { low: 85e6, high: 86e6 });
  assert.match(line, /^- helm: .*floor falling/);
  assert.match(line, /base 4\d+d live p-?\d+ ↘/);
  assert.equal(trendLine('set', null, null, null), '- set: no 1h history');
});

console.log(`read-conversion: ${pass} passed`);
