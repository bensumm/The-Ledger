#!/usr/bin/env node
/* strategy-lane.test.mjs — pins pipeline/lib/market/strategy-lane.mjs: cache keying and cache-hit equivalence, the
 * calendar read, exit-B scoring, strategy-lot matching, both exit plans and the ask that picks one, the Swing bid notes and rung,
 * the scan block, the exit card a Swing lot prints (held-exit.mjs) and its plan line (pipeline/lib/render/plan.mjs). Synthetic data, no archive. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { breakEven } from '../../js/quotecore.js';
import { cacheKey, computeLane, withArchive, laneCalendar, pickRefs, matchStrategyLots, isSwingBid, recordShown, readShown, lanePlan, swingExits, swingBidNote, swingEntry, laneBlockLines, exitRule, scoreRuleFor, scorePick } from '../lib/market/strategy-lane.mjs';
import { planLines, lotPrice } from '../lib/render/plan.mjs';
import { exitCard, formatExitCard, entryCard, formatEntryCard, entryNote } from '../lib/market/held-exit.mjs';
import { swingRecord } from '../lib/thesis/plan-record.mjs';
import { fmtP } from '../../js/money-format.js';

let pass = 0;
const ok = (name, fn) => { fn(); pass++; console.log('  ✓ ' + name); };
const DAY = 86400, H = 3600;
const RULE = { lookbackSec: 86400, minPrints: 5, askQuantile: 0.75, refreshSec: 3600, holdDays: 7, standAsideBeforeDays: 8, standAsideAfterDays: 7, trailDays: 14, slots: 8, minRows: 50 };
const SHADOW = { version: 's', dayOffsetSec: 0, scanDays: 14, scanMinDays: 8, slotBudgetGp: 150e6, volCapFrac: 0.06, volCapDays: 14, volCapMinDays: 8 };
const localMidnight = d => { const [y, m, dd] = d.split('-').map(Number); return new Date(y, m - 1, dd).getTime() / 1000; };
const EXIT_B = { version: 'b', arm: 'h14p85', askQuantile: 0.85, holdDays: 14 };
const cfgOf = (updates = []) => ({ plan: 'PLAN-LONG-HORIZON', version: 'v', simStart: '2026-06-27', rule: RULE, shadow: SHADOW, exitB: EXIT_B, updates, lane: { slots: 2 },
  universe: [{ id: 1, name: 'Alpha' }, { id: 2, name: 'Beta' }, { id: 3, name: 'Gamma' }] });

ok('cacheKey: same hour and config share a key; a new hour or a config edit changes it', () => {
  const cfg = cfgOf(), t = 1_800_000_000 - (1_800_000_000 % H);
  assert.equal(cacheKey(t, cfg), cacheKey(t + 55 * 60, cfg));
  assert.notEqual(cacheKey(t, cfg), cacheKey(t + H, cfg));
  assert.notEqual(cacheKey(t, cfg), cacheKey(t, { ...cfg, lane: { slots: 3 } }));
});

ok('laneCalendar: stand-aside 8d before to 7d after an update, names it; futureUpdate only while one lies ahead', () => {
  const cfg = cfgOf([{ date: '2027-01-20', name: 'Big update' }]), e = localMidnight('2027-01-20');
  assert.deepEqual(laneCalendar(cfg, e - 9 * DAY), { standAside: false, event: null, futureUpdate: true });
  const mid = laneCalendar(cfg, e - 8 * DAY);
  assert.equal(mid.standAside, true); assert.equal(mid.event.name, 'Big update');
  assert.equal(laneCalendar(cfg, e + 6 * DAY).standAside, true);
  assert.deepEqual(laneCalendar(cfg, e + 7 * DAY), { standAside: false, event: null, futureUpdate: false });
});

ok('exit rules: exit B swaps only the ask quantile and hold; scoring picks the rule by logged version', () => {
  const cfg = cfgOf();
  assert.equal(exitRule(cfg, 'A'), RULE);
  assert.deepEqual(exitRule(cfg, 'B'), { ...RULE, askQuantile: 0.85, holdDays: 14 });
  assert.equal(scoreRuleFor(cfg, 'b').holdDays, 14);
  assert.equal(scoreRuleFor(cfg, 's'), RULE);
  assert.equal(scoreRuleFor(cfg, 'v'), RULE);
});

ok('scorePick: the same pick sells at p75 under exit A, holds for the p85 under exit B, and B forces on day 14 not day 7', () => {
  const T = 1_800_000_000, rows = [];
  for (let k = -288; k < 16 * 288; k++) rows.push({ ts: T + k * 300, avgLowPrice: 10_000, avgHighPrice: 11_000 + (((k % 12) + 12) % 12) * 50, lowPriceVolume: 1, highPriceVolume: 1 });
  const r = { ts: T, qty: 2 };
  const a = scorePick(r, rows, exitRule(cfgOf(), 'A')), b = scorePick(r, rows, exitRule(cfgOf(), 'B'));
  assert.equal(a.how, 'sold'); assert.equal(b.how, 'sold');
  assert.ok(b.pct > a.pct, 'the p85 exit sells at the higher level');
  const flat = rows.map(x => (x.ts <= T ? x : { ...x, avgHighPrice: 10_050, avgLowPrice: x.ts >= T + 10 * DAY ? 9_000 : 10_000 }));
  const fa = scorePick(r, flat, exitRule(cfgOf(), 'A')), fb = scorePick(r, flat, exitRule(cfgOf(), 'B'));
  assert.equal(fa.how, 'forced'); assert.equal(fb.how, 'forced');
  assert.ok(fb.pct < fa.pct, 'exit B is forced on day 14, after the day-10 drop; exit A on day 7, before it');
  assert.equal(fa.gp, 2 * 10_000 * fa.pct / 100);
  assert.equal(scorePick({ ts: T + 20 * DAY }, rows, RULE).how, 'never-filled');
});

ok('matchStrategyLots: same item, bought within 24h after a lane-arm or shown bid, cost within 0.5% of it (latest wins); frozen-arm rows, other items and off-price lots never match', () => {
  const log = [{ ts: 1000, itemId: 7, arm: 'shadow', bid: 100_000 }, { ts: 1000, itemId: 8, bid: 100_000 }, { ts: 50_000, itemId: 7, arm: 'h14p85', bid: 100_000 }];
  const shown = [{ ts: 2 * DAY, itemId: 7, bid: 120_000 }];
  const refs = pickRefs(log, shown);
  assert.equal(refs.length, 3);
  const lot = (buyTs, buyEach = 100_200) => ({ itemId: 7, buyTs, buyEach });
  const lots = [lot(999), lot(20_000), lot(1001 + DAY), { itemId: 8, buyTs: 2000, buyEach: 100_000 }, lot(null), lot(60_000), lot(30_000, 101_000), lot(2 * DAY + 10, 120_400)];
  const m = matchStrategyLots(lots, refs);
  assert.deepEqual(m.map(x => [x.buyTs, x.pick.ts]), [[20_000, 1000], [1001 + DAY, 50_000], [60_000, 50_000], [2 * DAY + 10, 2 * DAY]]);
});

ok('recordShown/readShown: appends shown bids and prunes rows older than 3 days', () => {
  const p = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'swing-')), 'shown.jsonl');
  recordShown([{ itemId: 1, bid: 10.4 }], 1000, p);
  recordShown([{ itemId: 2, bid: 20 }], 1000 + 3 * DAY + 1, p);
  assert.deepEqual(readShown(p), [{ ts: 1000 + 3 * DAY + 1, itemId: 2, bid: 20, src: 'scan' }]);
  fs.appendFileSync(p, '{"ts":1,"itemI\n');
  assert.equal(readShown(p).length, 1, 'a torn line drops only itself');
});

ok('lanePlan + the exit card: exit B by default; an ask picks A only when the lists differ; an ask under both is flagged; never lowers his ask; cut wording', () => {
  const cfg = cfgOf(), lot = { itemId: 1, buyTs: 1_800_000_000, buyEach: 10_000_000 }, be = breakEven(10_000_000);
  const asks = { askA: 10_500_000, askB: 10_800_000 }, close = { askA: 10_500_000, askB: 10_520_000 }, at = d => lot.buyTs + d * DAY;
  const p = lanePlan(lot, asks, cfg, at(1));
  assert.equal(lanePlan({ ...lot, fillTs: lot.buyTs + 6 * H }, asks, cfg, at(1)).B.cutTs, at(14) + 6 * H, 'the cut counts from the fill');
  assert.deepEqual([p.A.listAt, p.A.cutTs, p.B.listAt, p.B.cutTs, p.chosen, p.listAt], [10_500_000, at(7), 10_800_000, at(14), 'B', 10_800_000]);
  assert.equal(lanePlan(lot, { askA: 9e6, askB: 9.5e6 }, cfg, at(0)).A.listAt, be);
  assert.equal(lanePlan(lot, null, cfg, at(0)).B.listAt, be);
  const card = (q, now, quickSell = 9_800_000) => exitCard({ avgCost: 10_000_000, be: q.be, row: { quickSell },
    swing: swingExits(q, swingRecord(lot, q), [], { whole: true, covered: 3, total: 3 }), nowMs: now * 1000 });
  const lines = (q, now) => formatExitCard(card(q, now), fmtP);
  const def = lines(p, at(1));
  assert.match(def[0], /^exit: PLAN decides \(Swing exit B, default\) — list @ 10\.80m \(BE [\d.]+m\) · cut \S+ \S+$/);
  assert.match(def[1], /^ {2}Swing rungs \(rolling days · 5m · in-sample · forward log pending\): exit B \(plan\) 10\.80m \+[\d.]+k\/u · cut \S+ \S+ · exit A 10\.50m \+[\d.]+k\/u · cut \S+ \S+$/);
  assert.deepEqual([card(p, at(1)).plan.word, card(p, at(1)).plan.price, card(p, at(1)).plan.due], ['SWING', 10_800_000, false]);
  assert.equal(lanePlan(lot, asks, cfg, at(1), 10_760_000).chosen, 'B');
  assert.equal(lanePlan(lot, asks, cfg, at(1), 10_700_000).chosen, 'A');
  assert.equal(lanePlan(lot, close, cfg, at(1), 10_500_000).chosen, 'B', 'lists within 0.5%: the ask cannot tell them apart, B stays');
  const hi = lanePlan(lot, asks, cfg, at(1), 11_500_000);
  assert.deepEqual([hi.chosen, hi.listAt], ['B', 11_500_000], 'an ask above the exit list is printed, never lowered');
  const lo = lanePlan(lot, asks, cfg, at(1), 10_000_000);
  assert.deepEqual([lo.chosen, lo.under, lo.listAt], ['B', true, 10_800_000]);
  assert.match(lines(lo, at(1))[0], /\(Swing exit B, your ask @ 10m is under both exits\) — list @ 10\.80m/);
  const fa = card(lanePlan(lot, asks, cfg, at(7), 10_600_000), at(7));
  assert.match(formatExitCard(fa, fmtP)[0], /\(Swing exit A, your ask @ 10\.60m\) — day-7 cut due: sell at market @ 9\.80m \(BE/);
  assert.deepEqual([fa.plan.word, fa.plan.due, fa.plan.price], ['CUT (day-7)', true, 9_800_000]);
  const d7 = lines(lanePlan(lot, asks, cfg, at(7)), at(7));
  assert.match(d7[0], /\(Swing exit B, default\) — list @ 10\.80m .* · cut \S+ \S+$/);
  assert.match(d7[1], /exit A 10\.50m .* · cut \S+ \S+ \(due\)$/, "exit A's day-7 cut shows due beside the plan");
  const d14 = card(lanePlan(lot, asks, cfg, at(14), 10_800_000), at(14));
  assert.match(formatExitCard(d14, fmtP)[0], /Swing exit B, .*day-14 cut due: sell at market/);
  assert.deepEqual([d14.plan.word, d14.plan.due], ['CUT (day-14)', true]);
});

ok('swingBidNote: only Swing bids (near a ref bid, placed within 24h after it); stand-aside cancels; ≥ 24h drops or re-places; > 0.5% off the low re-sets', () => {
  const now = 2_000_000_000_000, nowS = now / 1000, low = 10_000_000;
  const bid = (itemId, price, ageH) => ({ itemId, name: 'X' + itemId, price, placedMs: now - ageH * H * 1000 });
  const ref = (itemId, b, ageH, src = 'scan') => ({ itemId, bid: b, ts: nowS - ageH * H, src });
  const refs = [ref(1, 10_040_000, 3), ref(2, 9_900_000, 3), ref(3, 10_000_000, 25), ref(3, 10_000_000, 2), ref(4, 10_000_000, 1), ref(5, 9_000_000, 3), ref(6, 9_000_000, 3, 'duty'), ref(6, 9_000_000, 30)];
  assert.equal(isSwingBid(bid(5, 10_000_000, 2), refs, now), false, 'an ordinary bid far from the shown bid');
  assert.equal(isSwingBid(bid(1, 10_040_000, 4), refs, now), false, 'placed before the bid was shown');
  const swingBids = [bid(1, 10_040_000, 2), bid(2, 9_900_000, 2), bid(3, 10_000_000, 24), bid(5, 10_000_000, 2), { ...bid(4, 10_000_000, 0), placedMs: null }, bid(6, 9_000_000, 2)].filter(b => isSwingBid(b, refs, now));
  const notes = swingBids.map(b => [b.name, swingBidNote(b, { refs, low, nowMs: now })]).filter(([, n]) => n.note);
  assert.deepEqual(notes.map(([n, x]) => `${n}: ${x.note}`), ['X2: 24h low rolled up: Swing rule re-sets to 10,000,000', 'X3: bid past its 24h life: drop or re-place at 10,000,000',
    'X6: no longer a fresh Swing pick: drop']);
  assert.deepEqual(notes.map(([, x]) => x.advise), [10_000_000, 10_000_000, null], 'a duty-only ref keeps a bid recognised but never re-offers it');
  const sa = swingBidNote(bid(1, 10_040_000, 1), { refs, low, nowMs: now, standAside: true, event: { name: 'Big update', date: '2027-01-20' } });
  assert.deepEqual(sa, { note: 'cancel: update stand-aside (Big update, 2027-01-20)', advise: null });
  assert.deepEqual(swingBidNote(bid(1, 10_040_000, 1), { refs, low: null, nowMs: now }), { note: null, advise: null });
});

ok('swingEntry + entryCard: the 24h low with both exits listed from it (≥ its BE); a Swing bid follows the rule and carries its note to the card and the brief line', () => {
  const L = { bid: 10_000_000, ask: 10_150_000, askB: 10_600_000, days: [{ low: 9_900_000, hi: 10_700_000 }, { low: 10_050_000, hi: 10_500_000 }] };
  const e = swingEntry(L);
  assert.deepEqual([e.rung.price, e.rung.reach.hit, e.rung.reach.n, e.exits.A.listAt, e.exits.B.listAt], [10_000_000, 1, 2, breakEven(10_000_000), 10_600_000], 'exit A under BE is raised to BE');
  assert.deepEqual(swingEntry(null), { rung: null, exits: {} });
  const x = entryCard({ bid: { price: 9_900_000 }, swing: { swingBid: true, ...e, note: '24h low rolled up: Swing rule re-sets to 10,000,000' } });
  assert.deepEqual([x.inCharge, x.playbook, x.plan.price, x.plan.exit], ['plan', 'swing', 10_000_000, 10_600_000]);
  const lines = formatEntryCard(x, fmtP);
  assert.match(lines[0], /^entry: PLAN decides \(Swing bid\) — 24h low @ 10m \(BE .*\) → exit B list @ 10\.60m · your bid @ 9\.90m$/);
  assert.equal(lines[1], '  Swing rung (rolling days · 5m · in-sample · forward log pending): 24h low 10m 1/2d → exit B (default) 10.60m +388k/u · exit A 10.20m +1/u · your bid: 24h low rolled up: Swing rule re-sets to 10,000,000');
  assert.equal(lines.length, 2, 'no row: no Flip rungs line');
  assert.equal(entryNote('X2', x), 'X2 bid @ 9,900,000: 24h low rolled up: Swing rule re-sets to 10,000,000', 'the brief line keeps the old duty wording');
  assert.equal(entryNote('X2', entryCard({ bid: { price: 9_900_000 }, swing: { swingBid: false, ...e, note: 'stand-aside: no new Swing entries (U, 2027-01-20)' } })), null, 'a candidate rung never prints as a bid note');
});

const lanePick = (id, name, bid, ask, qty) => ({ id, name, levels: { bid, ask }, askB: ask * 1.02, qty });
ok('laneBlockLines: degrades to one line on a reason or a stale archive; stand-aside prints no picks; table carries tags and the limit flag', () => {
  const cfg = cfgOf();
  assert.deepEqual(laneBlockLines({ reason: 'archive unavailable (x)' }, { cfg, slots: 2 }), ['Swing (unproven · PLAN-LONG-HORIZON): archive unavailable (x)']);
  assert.equal(laneBlockLines({}, { cfg, slots: 2, asOf: 0, ageSec: 3 * H }).length, 1);
  const sa = laneBlockLines({ standAside: true, futureUpdate: true, event: { name: 'U', date: '2027-01-20' }, shadowPicks: [lanePick(1, 'Alpha', 1e7, 1.1e7, 3)] }, { cfg, slots: 2, asOf: 0, ageSec: 0 });
  assert.equal(sa.length, 2); assert.match(sa[1], /^stand-aside: .* U \(2027-01-20\); no new entries$/);
  const lane = { futureUpdate: false, picks: [{ id: 2 }], shadowPicks: [lanePick(1, 'Alpha', 1e7, 1.1e7, 15), lanePick(2, 'Beta', 2e7, 2.2e7, 2), lanePick(3, 'Gamma', 3e7, 3.3e7, 1)] };
  const out = laneBlockLines(lane, { cfg, slots: 2, asOf: 0, ageSec: 0, limitOf: id => (id === 1 ? 8 : null), book: { held: new Set([2]), bids: new Set([1]), asks: new Set() } });
  assert.match(out[1], /^⚠ the update calendar holds no future game update/);
  assert.match(out[2], /^Item\s+Bid \(24h low\)\s+Ask A \(p75\)\s+Ask B \(p85\)\s+Net\/u \(A\)\s+BE\s+Qty\s+Lot gp\s+Limit\/4h$/);
  assert.match(out[3], /^Alpha \[bid resting\]\s+10,000,000\s+11,000,000\s+11,220,000\s+[\d,]+\s+[\d,]+\s+15 \(>8\/4h\)\s+150,000,000\s+8$/);
  assert.match(out[4], /^Beta \[trailing rank too, held\]\s/);
  assert.match(out[5], /exit A: list 24h p75 .* day 7 · exit B: list 24h p85 .* day 14/);
  assert.equal(out.some(l => l.startsWith('Gamma')), false);
});

ok('plan line: a Swing-decided card prints SWING at its plan price with the cut time and the machinery word; a due cut prints CUT at the live price, first', () => {
  const swingCard = (due, playbook = 'swing') => ({ plan: { playbook, price: due ? 9_800_000 : 11_000_000, due, word: due ? 'CUT (day-7)' : 'SWING',
    detail: due ? 'exit A: day-7 cut due: sell at market' : 'exit A · cut 2027-01-02 03:04' } });
  const base = { name: 'Alpha', qty: 3, be: 10_200_000, display: null, verdictText: 'CUT @ 9.8m (2h-break)', listAt: 9_800_000, holdListAt: 10_200_000, live: 9_800_000 };
  const other = { ...base, name: 'Other', verdictText: 'HOLD', listAt: 5, holdListAt: 5 };
  const [a, b] = planLines([other, { ...base, card: swingCard(false) }]);
  assert.match(a, /^HOLD Other/);
  assert.match(b, /^SWING Alpha ×3 · list @ 11(\.0)?m \(BE 10\.20?m\) · exit A · cut 2027-01-02 03:04 · machinery: CUT$/);
  assert.equal(lotPrice({ ...base, card: swingCard(false) }), 11_000_000);
  const due = { ...base, card: swingCard(true) };
  assert.equal(lotPrice(due), 9_800_000);
  const [first] = planLines([other, due]);
  assert.match(first, /^CUT \(day-7\) Alpha ×3 · list @ 9\.80?m \(BE 10\.20?m\) · exit A: day-7 cut due: sell at market/);
  const framed = { ...base, card: swingCard(false, 'override'), display: { mvDisplay: { synthetic: true, kind: 'frame' }, frameExit: 12e6, token: 'HOLD — per thesis' } };
  assert.doesNotMatch(planLines([framed])[0], /^SWING/, 'a card the frame decides keeps the frame line');
});

ok('computeLane: a cache hit at the same newest bucket reproduces the fresh picks and skips the full-series read (a later bucket in the hour reuses the cached trailing scores, so the ranking may lag up to an hour)', () => {
  const T = 1_800_000_000 - (1_800_000_000 % DAY), start = T - 40 * DAY, series = {};
  for (const id of [1, 2, 3]) {
    series[id] = [];
    for (let t = start; t < T; t += 3600) {
      const wob = Math.sin(t / 7200 + id) * 0.02 * id;
      series[id].push({ ts: t, avgLowPrice: Math.round(1e7 * id * (1 - 0.03 + wob)), avgHighPrice: Math.round(1e7 * id * (1 + 0.03 + wob)), lowPriceVolume: 5, highPriceVolume: 5 });
    }
  }
  const reads = [];
  const db = { seriesFor: (id, g, { from, to }) => { reads.push(from); return series[id].filter(r => r.ts >= from && r.ts <= to); } };
  const cfg = { ...cfgOf(), simStart: '2026-01-01' }, newest = T - 3600, asOf = newest + 300;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lane-')), cachePath = path.join(dir, 'c.json');
  const fresh = computeLane({ db, cfg, asOf, newest, cache: 'off', cachePath });
  assert.equal(fresh.fromCache, false);
  assert.ok(fresh.cands.length === 3 && fresh.shadowPicks.length > 0, 'the fixture must produce picks');
  assert.ok(fs.existsSync(cachePath));
  reads.length = 0;
  const hit = computeLane({ db, cfg, asOf, newest, cachePath });
  assert.equal(hit.fromCache, true);
  assert.ok(reads.every(f => f >= asOf - 18 * DAY));
  const view = l => l.shadowPicks.map(p => [p.id, p.levels.bid, p.levels.ask, p.askB, p.qty, p.score, p.scan]);
  assert.deepEqual(view(hit), view(fresh));
  assert.deepEqual(hit.picks.map(p => p.id), fresh.picks.map(p => p.id));
  assert.equal(computeLane({ db, cfg, asOf: asOf + 3600, newest: newest + 3600, cachePath }).fromCache, false);
  fs.rmSync(dir, { recursive: true, force: true });
});

ok('withArchive: a missing archive degrades to a reason, never a throw', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lane-'));
  const r = withArchive(() => assert.fail('fn must not run'), undefined, path.join(dir, 'missing', 'none.sqlite'));
  assert.match(r.reason, /^archive unavailable \(/);
  fs.rmSync(dir, { recursive: true, force: true });
});

console.log(`strategy-lane: ${pass} passed`);
