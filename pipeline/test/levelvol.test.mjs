#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { mergeM5, ownFillDeltas, subtractOwn, askFrontierRead, cardSize, rollingBlocks, liveRead, lastHours, frontier, levelDepth, spikeGiveback, buyerPrice, expectedNet, firstAsk, bidCeiling, usualBuyer } from '../lib/market/levelvol.mjs';

let pass = 0;
const ok = (name, fn) => { fn(); pass++; console.log('  ✓ ' + name); };

ok('levelDepth: units at or past the level per rolling day, oldest first; fading = last 3 days at most half the prior 4', () => {
  const D = 86400, end = 7 * D, row = (day, p, v) => ({ timestamp: day * D + 600, avgHighPrice: p, highPriceVolume: v });
  const m5 = (u) => u.flatMap((v, i) => [row(i, 100, v), row(i, 90, 50)]);
  const d = levelDepth(m5([10, 10, 10, 10, 5, 5, 5]), { side: 'ask', level: 100, endSec: end });
  assert.deepEqual(d.perDay, [10, 10, 10, 10, 5, 5, 5]); assert.equal(d.fading, true, 'exactly half fades');
  assert.equal(levelDepth(m5([10, 10, 10, 10, 6, 6, 6]), { side: 'ask', level: 100, endSec: end }).fading, false);
  assert.equal(levelDepth(m5([0, 0, 0, 0, 0, 0, 0]), { side: 'ask', level: 100, endSec: end }).fading, null, 'nothing at the level: no read');
  assert.equal(levelDepth(m5([10, 10, 10, 10, 5, 5]), { side: 'ask', level: 100, endSec: end }).fading, null, 'a day with no rows: no read');
  assert.equal(levelDepth([], { side: 'ask', level: 100, endSec: end }), null);
});
ok('spikeGiveback: peak 5%+ over the 4–14d base, now 2%+ off it and above base, lows still falling; else no flag', () => {
  const D = 86400, end = 20 * D, H = 3600;
  const rows = low => { const out = []; for (let t = end - 15 * D; t < end; t += H) out.push({ timestamp: t, avgLowPrice: low((end - t) / H), lowPriceVolume: 10 }); return out; };
  const spike = h => h > 96 ? 100 : h > 36 ? 112 : 104 + h / 36;   // base 100, a 112 plateau, giving back toward 104 with the newest hours lowest
  assert.equal(spikeGiveback(rows(spike), end).flag, true);
  assert.equal(spikeGiveback(rows(h => h > 96 ? 100 : 112), end).flag, false, 'still at the peak');
  assert.equal(spikeGiveback(rows(h => h > 96 ? 100 : h > 36 ? 112 : 99), end).flag, false, 'back under the base');
  assert.equal(spikeGiveback(rows(() => 100), end).flag, false, 'no spike');
  assert.equal(spikeGiveback([], end), null);
});
ok('mergeM5: one row per bucket, the live row wins, sorted by time', () => {
  const m = mergeM5([{ timestamp: 600, lowPriceVolume: 1 }, { timestamp: 300, lowPriceVolume: 2 }], [{ timestamp: 600, lowPriceVolume: 9 }, { timestamp: 900, lowPriceVolume: 3 }]);
  assert.deepEqual(m.map(b => [b.timestamp, b.lowPriceVolume]), [[300, 2], [600, 9], [900, 3]]);
  assert.equal(mergeM5([], null).length, 0);
});
ok('ownFillDeltas: filled deltas per slot episode in 5m buckets; a re-placed offer restarts its count; one side only', () => {
  const ev = [{ ts: 1000, slot: 1, type: 'buy', state: 'placed', itemId: 7, price: 50, filled: 0 }, { ts: 1100, slot: 1, type: 'buy', state: 'partial', itemId: 7, price: 50, filled: 40 },
    { ts: 1400, slot: 1, type: 'buy', state: 'cancelled', itemId: 7, price: 50, filled: 60 }, { ts: 1500, slot: 1, type: 'buy', state: 'placed', itemId: 7, price: 50, filled: 0 },
    { ts: 1600, slot: 1, type: 'buy', state: 'partial', itemId: 7, price: 50, filled: 25 }, { ts: 1600, slot: 2, type: 'sell', state: 'partial', itemId: 7, price: 60, filled: 99 },
    { ts: 1600, slot: 3, type: 'buy', state: 'partial', itemId: 8, price: 60, filled: 99 }];
  const u = (at, from, qty, price) => ({ at, from, qty, price, crossed: false });
  assert.deepEqual(ownFillDeltas(7, ev), [u(900, 900, 40, 50), u(1200, 900, 20, 50), u(1500, 1500, 25, 50)]);
  assert.deepEqual(ownFillDeltas(7, ev, 'sell'), [u(1500, 1500, 99, 60)]);
  assert.deepEqual(ownFillDeltas(7, null), []);
});
ok('subtractOwn: buys off the low volume, sells off the high, spilling back to from and never below 0', () => {
  const m5 = [0, 300, 600].map(t => ({ timestamp: t, lowPriceVolume: 10, highPriceVolume: 5 }));
  const r = subtractOwn(m5, { buy: [{ at: 600, from: 300, qty: 14 }], sell: [{ at: 300, from: 0, qty: 99 }] });
  assert.deepEqual(r.map(b => [b.lowPriceVolume, b.highPriceVolume]), [[10, 0], [6, 0], [0, 5]], 'buy spills 600→300 and stops at from; sell clamps at 0 back to from');
  assert.deepEqual(m5[2], { timestamp: 600, lowPriceVolume: 10, highPriceVolume: 5 }, 'input untouched');
  assert.deepEqual(subtractOwn(m5).map(b => b.lowPriceVolume), [10, 10, 10]);
});
ok('ownFillDeltas: a fill that beat its price crossed (sells grossed up from net); slot bound and count reset across items; manual lines stand alone', () => {
  const B = (ts, slot, state, filled, spent, o = {}) => ({ ts, slot, type: 'buy', state, itemId: 7, price: 100, qty: 10, filled, spent, ...o });
  assert.equal(ownFillDeltas(7, [B(0, 1, 'placed', 0, 0), B(300, 1, 'partial', 10, 950)])[0].crossed, true, 'avg 95 under a 100 bid: it swept the asks');
  assert.equal(ownFillDeltas(7, [B(0, 1, 'placed', 0, 0), B(300, 1, 'partial', 10, 1000)])[0].crossed, false);
  const S = { type: 'sell', worthNet: true };
  assert.equal(ownFillDeltas(7, [B(0, 1, 'placed', 0, 0, S), B(300, 1, 'complete', 10, 1030, { ...S, taxAmt: 20 })], 'sell')[0].crossed, true, 'gross 1,050 over 10 beats a 100 ask');
  const ev = [B(0, 1, 'placed', 0, 0), B(300, 1, 'partial', 10, 1000), { ...B(3000, 1, 'placed', 0, 0), itemId: 9 }, { ...B(3300, 1, 'complete', 10, 1000), itemId: 9 }, B(9000, 1, 'complete', 5, 500)];
  assert.deepEqual(ownFillDeltas(7, ev).map(o => [o.at, o.from, o.qty]), [[300, 0, 10], [9000, 3300, 5]], 'another item in the slot resets the count and bounds from');
  const M = [B(1000, 8, 'complete', 2, 200), B(2000, 8, 'complete', 3, 300)];
  assert.deepEqual(ownFillDeltas(7, M).map(o => [o.at, o.from, o.qty]), [[900, 900, 2], [1800, 1800, 3]]);
});
ok('subtractOwn: a crossed fill comes off the other side; the spill is by time only', () => {
  const m5 = [0, 300, 600].map((t, i) => ({ timestamp: t, lowPriceVolume: 10, highPriceVolume: 10, avgLowPrice: [99, 110, 100][i], avgHighPrice: [120, 105, 101][i] }));
  const x = subtractOwn(m5, { buy: [{ at: 600, from: 600, qty: 4, price: 100, crossed: true }] });
  assert.deepEqual(x.map(b => [b.lowPriceVolume, b.highPriceVolume]), [[10, 10], [10, 10], [10, 6]], 'a crossing buy thins the instabuy side');
  const y = subtractOwn(m5, { buy: [{ at: 600, from: 0, qty: 15, price: 100 }] });
  assert.deepEqual(y.map(b => b.lowPriceVolume), [10, 5, 0], 'the spill drains the next bucket back whatever its average price');
  const s = subtractOwn(m5, { sell: [{ at: 600, from: 600, qty: 3, price: 100, crossed: true }] });
  assert.deepEqual(s.map(b => [b.lowPriceVolume, b.highPriceVolume]), [[10, 10], [10, 10], [7, 10]], 'a crossing sell thins the instasell side');
});
ok('askFrontierRead: the k-th best day capped by today, own sells out, short history and an untraded today say so', () => {
  const end = 30 * 86400, day = (d, p) => Array.from({ length: 288 }, (_, i) => ({ timestamp: end - (d + 1) * 86400 + i * 300, avgHighPrice: i === 0 ? p : null, highPriceVolume: i === 0 ? 10 : 0, lowPriceVolume: 0 }));
  const week = today => [day(0, today), ...Array.from({ length: 7 }, (_, d) => day(d + 1, 101 + d))].flat();
  const live = week(100);
  const { live: lv0, ...base } = askFrontierRead({ arch5m: [], live5m: live, events: [], itemId: 1, qty: 10, endSec: end });
  assert.deepEqual(base, { ask: 100, days: 8, today: true, drift: null, k: 6, n: 8 }, 'today (100) caps the 6th best day; one print in 24h, none in the last 6h');
  assert.equal(lv0.state, 'unknown', 'no 4h prints: the frontier ask stands');
  const lifted = [...live, ...[3, 2, 1].map(i => ({ timestamp: end - i * 1200, avgHighPrice: 104 + i, highPriceVolume: 1, lowPriceVolume: 0 }))];
  const up = askFrontierRead({ arch5m: [], live5m: lifted, events: [], itemId: 1, qty: 1, endSec: end });
  assert.deepEqual([up.live.state, up.live.price], ['through', 105], 'one unit, every 4h instabuy above the frontier ask: the last one is the confident ask');
  const upN = askFrontierRead({ arch5m: [], live5m: lifted, events: [], itemId: 1, qty: 10, endSec: end });
  assert.deepEqual([upN.ask, upN.live.state, upN.live.price], [100, 'through', 100], 'ten units: the frontier ask stands');
  assert.equal(askFrontierRead({ arch5m: [], live5m: week(110), events: [], itemId: 1, qty: 10, endSec: end }).ask, 103, 'the 6th best of 110, 107…101 is 103');
  const late = [...live, { timestamp: end - 600, avgHighPrice: 90, highPriceVolume: 1, lowPriceVolume: 0 }];
  assert.equal(askFrontierRead({ arch5m: [], live5m: late, events: [], itemId: 1, qty: 10, endSec: end }).drift.toFixed(3), '-0.100', 'last 6h median 90 against the 24h median 100 (upper of two)');
  const sold = [{ ts: end - 86400 + 60, slot: 1, type: 'sell', state: 'placed', itemId: 1, price: 100, qty: 4, filled: 0 }, { ts: end - 86400 + 200, slot: 1, type: 'sell', state: 'complete', itemId: 1, price: 100, qty: 4, filled: 4, spent: 400, worthNet: false }];
  assert.equal(askFrontierRead({ arch5m: [], live5m: live, events: sold, itemId: 1, qty: 10, endSec: end }).today, false, 'own sells come off today');
  assert.deepEqual(askFrontierRead({ arch5m: [], live5m: live.slice(0, 288 * 3), events: [], itemId: 1, qty: 10, endSec: end }), { ask: null, short: true, seen: 3, n: 8 });
});
ok('cardSize: buy-window volume caps the size; the ask comes from the day blocks; no size clears BE → null', () => {
  const DAY = 86400, end = 10 * DAY, rows = [];
  for (let d = 0; d < 9; d++) for (let h = 0; h < 24; h++) {
    const ts = end - d * DAY - (h + 1) * 3600;
    rows.push({ timestamp: ts, avgLowPrice: 1000, lowPriceVolume: h < 4 ? 50 : 500, avgHighPrice: 1100, highPriceVolume: 500 });
  }
  const bid4 = rollingBlocks(rows, end, 8, 4 * 3600), day = rollingBlocks(rows, end, 8);
  const c = cardSize(bid4, day, 10000);
  assert.ok(c.size > 180 && c.size <= 200, 'the last 4h hold 4 x 50 bid units each day: ' + c.size);
  assert.equal(c.bid, 1000); assert.equal(c.ask, 1100); assert.equal(c.capped, false);
  assert.equal(cardSize(bid4, day, 150).capped, true, 'a cap under the volume binds');
  const dip = rows.map(r => (r.timestamp >= end - 4 * 3600 ? { ...r, avgLowPrice: 980 } : r));
  const m = cardSize(rollingBlocks(dip, end, 8, 4 * 3600), rollingBlocks(dip, end, 8), 10000);
  assert.deepEqual([m.frontier.bid, m.live.bid.state, m.bid, m.ask], [1000, 'through', 980, 1100], 'the 4h trades under the frontier: the card bids the last print, frontier kept');
  const flat = rows.map(r => ({ ...r, avgHighPrice: 1012 }));   // clears BE, nets under 0.5%
  assert.equal(cardSize(rollingBlocks(flat, end, 8, 4 * 3600), rollingBlocks(flat, end, 8), 10000), null);
  const pop = flat.map(r => (r.timestamp >= end - 4 * 3600 ? { ...r, avgHighPrice: 1150 } : r));
  const P = cap => cardSize(rollingBlocks(pop, end, 8, 4 * 3600), rollingBlocks(pop, end, 8), cap);
  assert.equal(P(10000), null, 'room for more than 1 unit: the ask keeps the frontier at every size, so no 1u card the market cannot size');
  assert.deepEqual([P(1).size, P(1).ask], [1, 1150], 'a 1-unit cap: the measured 1-unit lift');
});

ok('liveRead: in range unchanged; a bid above / an ask below the 4h range takes the last print; 3+ nets the far side warns, urgent takes the last print', () => {
  const r = (t, lo, hi, v = 2) => ({ timestamp: t, avgLowPrice: lo, lowPriceVolume: v, avgHighPrice: hi, highPriceVolume: v });
  const recent = [r(100, 98, 103), r(200, 97, 104), r(300, 99, 102)], blocks = [{ rows: [r(10, 90, 110, 10), ...recent] }, { rows: [r(5, 99, 101)] }, { rows: [r(4, 105, 95)] }];
  assert.equal(liveRead({ side: 'bid', level: 98, recent, blocks }).state, 'in');
  assert.equal(liveRead({ side: 'bid', level: 98, recent, blocks }).price, 98);
  const th = liveRead({ side: 'bid', level: 101, recent, blocks });
  assert.deepEqual([th.state, th.price, th.lo, th.hi, th.optimistic.price], ['through', 99, 97, 99, 90], 'the last print by time, not the low; the 24h size level beyond it');
  assert.deepEqual([th.confident.days, th.optimistic.days], [2, 1], 'blocks whose instasells reached 99 / 90');
  assert.equal(th.token, 'frontier 101 above the 4h range 97–99 · confident 99 (reached 2/3 days) · optimistic 90 (reached 1/3 days)');
  const ask = liveRead({ side: 'ask', level: 101, recent, blocks, label: 'frontier ask' });
  assert.deepEqual([ask.state, ask.price, ask.optimistic.price], ['through', 102, 110], 'the sell mirror: an ask under every 4h instabuy lifts to the last one');
  const askN = liveRead({ side: 'ask', level: 101, size: 5, recent, blocks, label: 'frontier ask' });
  assert.deepEqual([askN.state, askN.price, askN.use], ['through', 101, 'level'], 'over 1 unit the ask stays: the last print covered the size far less often');
  assert.ok(askN.token.endsWith('(size 5: the frontier ask stands)'), askN.token);
  const away = liveRead({ side: 'bid', level: 80, net: 2, recent, blocks });
  assert.deepEqual([away.state, away.price, away.use, away.nets], ['away', 80, 'level', 8.5]);
  assert.ok(away.token.startsWith('⚠ frontier 80 8.5 nets under the 4h range 97–99') && !away.token.includes('confident'), away.token);
  const urgent = liveRead({ side: 'bid', level: 80, net: 2, recent, blocks, urgent: true });
  assert.deepEqual([urgent.price, urgent.use], [99, 'confident']); assert.ok(urgent.token.includes('· confident 99'), urgent.token);
  assert.equal(liveRead({ side: 'bid', level: 95, net: 2, recent, blocks }).state, 'in', '1 net under is in range');
  assert.equal(liveRead({ side: 'bid', level: 95, recent, blocks }).state, 'away', 'no net: the 0.5%-of-level floor is the net (4 nets)');
  assert.deepEqual(liveRead({ side: 'bid', level: 101, recent: recent.slice(0, 2), blocks }), { state: 'unknown', side: 'bid', level: 101, price: 101, use: 'level', token: '' });
  assert.equal(liveRead({ side: 'bid', level: null, recent, blocks }).price, null);
  assert.deepEqual(lastHours([r(0), r(3600 * 5), r(3600 * 8)], 3600 * 8).map(b => b.timestamp), [3600 * 5]);
});
ok('liveRead on the 12-10 cases (archive fixture): helm through, plateskirt away, hauberk and Frost in range', () => {
  const { cases } = JSON.parse(fs.readFileSync(new URL('./fixtures/live-read-cases.json', import.meta.url), 'utf8'));
  const read = name => {
    const c = cases[name], m5 = c.rows.map(([timestamp, avgLowPrice, lowPriceVolume, avgHighPrice, highPriceVolume]) => ({ timestamp, avgLowPrice, lowPriceVolume, avgHighPrice, highPriceVolume }));
    const blocks = rollingBlocks(m5, c.end), fr = frontier(blocks, c.size);
    return { fr, bid: liveRead({ side: 'bid', level: fr.bid, size: c.size, net: fr.net, recent: lastHours(m5, c.end), blocks, urgent: c.urgent }) };
  };
  const helm = read("Inquisitor's great helm");
  assert.deepEqual([helm.fr.bid, helm.bid.state, helm.bid.price, helm.bid.optimistic.price], [89226663, 'through', 87000000, 85711487], 'the helm bought at 87.25m printed 85.0m by 13:50');
  const skirt = read("Inquisitor's plateskirt");
  assert.deepEqual([skirt.fr.bid, skirt.bid.state, skirt.bid.nets.toFixed(1), skirt.bid.price], [112136470, 'away', '4.4', 115050000], 'an urgent leg 4.4 nets under takes the last print (filled at 116.10m)');
  assert.equal(read("Inquisitor's hauberk").bid.state, 'in');
  const frost = read('Frost dragon bones');
  assert.deepEqual([frost.fr.bid, frost.bid.state, frost.bid.price], [6365, 'in', 6365], 'Frost: the frontier stands, so a 6,400 hand bid still warns');
});
ok('buyerPrice: the lower of the 24h median and the last 5 readings; a spike never raises it; quiet items reach back', () => {
  const END = 1_800_000_000, row = (hAgo, p, v = 1) => ({ timestamp: END - hAgo * 3600, avgHighPrice: p, highPriceVolume: v });
  const day = Array.from({ length: 20 }, (_, i) => row(23 - i, 1000));
  assert.equal(buyerPrice(day, END), 1000);
  assert.equal(buyerPrice([...day, ...[2.5, 2, 1.5, 1, 0.5].map(h => row(h, 900))], END), 900, 'a fall shows at once');
  assert.equal(buyerPrice([...day, ...[2.5, 2, 1.5, 1, 0.5].map(h => row(h, 1200))], END), 1000, 'a spike does not');
  assert.equal(buyerPrice([row(60, 700), row(50, 710), row(40, 720)], END), 710, 'no print in 24h: the last readings');
  assert.equal(buyerPrice([...day, row(-1, 1), row(0.2, 1, 0)], END), 1000, 'the future and rows without buyers are left out');
  assert.equal(buyerPrice([], END), null);
});
ok('firstAsk: the usual buyer price, never under break-even; null with an ask, from day 7, outside 5-100m or with no buyer price', () => {
  const b = { unitCost: 50_000_000, be: 51_020_408, buyer: 52_000_000.5, ageDays: 1 };
  assert.equal(firstAsk(b), 52_000_000);
  assert.equal(firstAsk({ ...b, buyer: 50_500_000 }), 51_020_408);
  assert.equal(firstAsk({ ...b, ageDays: null }), 52_000_000, 'unknown age reads as new, as waitRead does');
  for (const o of [{ ownAsk: 53_000_000 }, { ageDays: 7 }, { buyer: null }, { be: null }, { unitCost: 4_999_999 }, { unitCost: 100_000_001 }]) assert.equal(firstAsk({ ...b, ...o }), null, JSON.stringify(o));
  assert.equal(firstAsk({ ...b, row: { mom: 'clean', quickBuy: 52_300_000 } }), 52_300_000, 'never under the live instasell');
  assert.equal(firstAsk({ ...b, row: { mom: 'breakup', quickBuy: 51_000_000 } }), null, 'a breakup lists high');
  for (const unitCost of [5_000_000, 100_000_000]) assert.equal(firstAsk({ ...b, unitCost }), 52_000_000);
});
ok('bidCeiling: the highest bid that meets the 5m+ minimum, 1 gp more fails; null outside 5-100m', () => {
  for (const buyer of [5_400_000, 9_999_999, 30_123_457, 40_000_000, 41_000_001, 72_460_000, 101_000_000]) {
    const top = bidCeiling(20_000_000, buyer);
    assert.ok(expectedNet(top, buyer).ok && !expectedNet(top + 1, buyer).ok, `${buyer}: ${top}`);
  }
  for (const [bid, buyer] of [[4_999_999, 9e6], [100_000_001, 9e6], [20e6, null], [5_100_000, 5_200_000]]) assert.equal(bidCeiling(bid, buyer), null);
});
ok('usualBuyer: own fills out; null on a bond, an unreliable quote or no fill log', () => {
  const now = 1_800_000_000, m5 = [5, 4, 3, 2, 1].map(i => ({ timestamp: now - i * 300, avgHighPrice: 50_000_000 + i, highPriceVolume: 2, avgLowPrice: 49_000_000, lowPriceVolume: 2 }));
  const a = { archive: null, live5m: m5, events: [{ ts: 1, type: 'buy', itemId: 9, qty: 1, price: 1 }], itemId: 5, row: { reliable: true }, nowMs: now * 1000 };
  assert.equal(usualBuyer(a), 50_000_003);
  for (const o of [{ row: { reliable: true, bond: true } }, { row: { reliable: false } }, { row: null }, { events: [] }, { live5m: [] }]) assert.equal(usualBuyer({ ...a, ...o }), null, JSON.stringify(o));
});
ok('expectedNet: 2% under 100k, 1% to 5m, 0.5% and 200k from 5m; never above what the ask pays', () => {
  assert.equal(expectedNet(1000, 1040).ok, true);           // 1040 - 20 - 1000 = 20
  assert.equal(expectedNet(1000, 1039).ok, false);
  // the least buyer price that passes, either side of each band edge
  const least = bid => { let p = bid; while (!expectedNet(bid, p).ok) p += Math.max(1, Math.floor(bid / 1e5)); return expectedNet(bid, p).net; };
  for (const [bid, need] of [[99_999, 2000], [100_000, 1000], [4_999_999, 50_000], [5_000_000, 200_000], [60_000_000, 300_000]]) { const n = least(bid); assert.ok(n >= need && n < need * 1.01, `${bid}: ${n}`); }
  assert.equal(expectedNet(1000, 1100, 1030).net, 10);
  assert.equal(expectedNet(10_000_000, 10_400_000).ok, false, '192k: past 0.5% but under 200k');
  assert.equal(expectedNet(10_000_000, 10_410_000).ok, true);
  assert.equal(expectedNet(1000, null), null);
});
console.log(`levelvol: ${pass} passed`);
