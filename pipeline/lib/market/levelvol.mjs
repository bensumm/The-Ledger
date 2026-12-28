// Volume at a price level over rolling 24h blocks of 5m buckets: units at or beyond a level, the level that covers a
// size, the size frontier (today and k of n blocks), and time to fill (no surface prints it). One home (PLAN-SIZE-FRONTIER).
// Rulings (Ben 2026-12-04/05): coverage is k = 6 of 8 rolling days and today must cover; the frontier CAPS size, never
// the size term; no unit multiplier (SZF5 failed, so the cushion stays open: provisional frontier-cushion).
// Ruling (Ben, not provisional): a past-days level is read against the last 4h of prints (liveRead). Past the
// whole range on the side that fills at once (`through`) the default is the last print; ≥3 nets the far side (`away`) it
// stays and warns, except a conversion buy leg (urgent) takes the last print. No pace input, no price-class split.
// Evidence and re-check recipe: ../coffer-reports/2026-12-10-card-replay/HARDENED-PLAN.md.
import { breakEven, isWaitUnit, WAIT_BE_DAYS } from '../../../js/quotecore.js';
import { netMargin } from '../../../js/money-math.js';
import { archiveSeries } from './archive-series.mjs';

export const BLOCKS = 8, FILL_K = 6, TTF_CAP_H = 24;
const DAY = 86400, H = 3600;
const fin = Number.isFinite;

// Rolling blocks: block 0 = [end − span, end), block i ends i×24h earlier (span 24h = whole days; 4h = the same clock
// hours each day). Never calendar days.
export function rollingBlocks(m5, endSec, n = BLOCKS, span = DAY) {
  return Array.from({ length: n }, (_, i) => {
    const to = endSec - i * DAY, from = to - span;
    return { from, to, rows: m5.filter(b => b.timestamp >= from && b.timestamp < to) };
  });
}
export const px = (b, side) => side === 'bid' ? b.avgLowPrice : b.avgHighPrice;
export const vol = (b, side) => (side === 'bid' ? b.lowPriceVolume : b.highPriceVolume) || 0;
export const beyond = (p, side, L) => fin(p) && (side === 'bid' ? p <= L : p >= L);
export const unitsAt = (rows, side, L) => rows.reduce((s, b) => s + (beyond(px(b, side), side, L) ? vol(b, side) : 0), 0);
const extreme = (rows, side) => {
  const ps = rows.filter(b => vol(b, side) > 0 && fin(px(b, side))).map(b => px(b, side));
  return ps.length ? (side === 'bid' ? Math.min(...ps) : Math.max(...ps)) : null;
};

// The level reached in at least k of the blocks (bid: k-th lowest block low; ask: k-th highest block high).
export function kOfN(blocks, side, k) {
  const ex = blocks.map(b => extreme(b.rows, side)).filter(fin).sort((a, b) => side === 'bid' ? a - b : b - a);
  return ex.length >= k ? ex[k - 1] : null;
}

// HX7 level depth: units at or past a level per rolling day, oldest first. Fading = the last FADE_RECENT days'
// mean is at most FADE_RATIO of the FADE_PRIOR days' before (pre-registered: coffer-reports 5m-grain E1).
export const FADE_RECENT = 3, FADE_PRIOR = 4, FADE_RATIO = 0.5;
export function levelDepth(m5, { side, level, endSec }) {
  if (!m5?.length || !fin(level)) return null;
  const perDay = rollingBlocks(m5, endSec, FADE_RECENT + FADE_PRIOR).map(b => b.rows.length ? unitsAt(b.rows, side, level) : null).reverse();
  if (perDay.includes(null)) return { perDay, fading: null };
  const mean = a => a.reduce((t, x) => t + x, 0) / a.length;
  const prior = mean(perDay.slice(0, FADE_PRIOR)), recent = mean(perDay.slice(FADE_PRIOR));
  return { perDay, fading: prior > 0 ? recent <= FADE_RATIO * prior : null };
}

// Spike give-back (pre-registered F4, coffer-reports 5m-grain): the low's 12h medians peaked at least 5% over the
// 4–14-day base, the latest block is 2%+ off that peak but still above base, and the latest block's volume-weighted p10 low
// is under the one before. Same call at 5m or 1h; minRows printing rows per 12h block.
const med = a => { const s = [...a].sort((x, y) => x - y), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : null; };
const p10Low = rows => {
  const s = rows.filter(b => (b.lowPriceVolume || 0) > 0).sort((a, b) => a.avgLowPrice - b.avgLowPrice), tot = s.reduce((t, b) => t + b.lowPriceVolume, 0);
  if (!tot) return Math.min(...rows.map(b => b.avgLowPrice));
  let c = 0; for (const b of s) { c += b.lowPriceVolume; if (c >= 0.1 * tot) return b.avgLowPrice; }
  return s[s.length - 1].avgLowPrice;
};
export function spikeGiveback(rows, endSec, { minRows = 3 } = {}) {
  const lows = (from, to) => (rows || []).filter(b => b.timestamp >= from && b.timestamp < to && fin(b.avgLowPrice));
  const base = med(lows(endSec - 14 * DAY, endSec - 4 * DAY).map(b => b.avgLowPrice));
  const blocks = Array.from({ length: 8 }, (_, i) => lows(endSec - (i + 1) * DAY / 2, endSec - i * DAY / 2));
  if (!fin(base) || blocks.some(b => b.length < minRows)) return null;
  const M = blocks.map(b => med(b.map(x => x.avgLowPrice))), peak = Math.max(...M);
  const flag = peak / base - 1 >= 0.05 && M[0] <= 0.98 * peak && p10Low(blocks[0]) < p10Low(blocks[1]) && M[0] > base;
  return { flag, base, peak, now: M[0] };
}

// Replay as if placed at endSec's time of day on each of the n prior days (a full 24h horizon each), hours until the
// units traded at-or-beyond L reach size. Infinity = not within TTF_CAP_H. An offer through the live print is the caller's.
export function timeToFill(m5, { side, level, size, endSec, n = BLOCKS }) {
  const rows = m5.filter(b => beyond(px(b, side), side, level) && vol(b, side) > 0).sort((a, b) => a.timestamp - b.timestamp);
  const t = [];
  for (let d = 1; d <= n; d++) {
    const st = endSec - d * DAY;
    let c = 0, done = Infinity;
    for (const b of rows) {
      if (b.timestamp < st) continue;
      if (b.timestamp >= st + TTF_CAP_H * H) break;
      c += vol(b, side);
      if (c >= size) { done = (b.timestamp + 300 - st) / H; break; }
    }
    t.push(done);
  }
  if (!t.length) return null;
  const s = [...t].sort((a, b) => a - b), w = h => t.filter(x => x <= h).length / t.length;
  return { median: s[Math.floor(s.length / 2)], within4: w(4), within24: w(TTF_CAP_H), starts: t.length };
}

// Per block, the level at which cumulative volume first covers size; the frontier is the k-th best of those.
export function sizeLevel(rows, side, size) {
  const sorted = rows.filter(b => vol(b, side) > 0 && fin(px(b, side))).sort((a, b) => side === 'bid' ? px(a, side) - px(b, side) : px(b, side) - px(a, side));
  let c = 0;
  for (const b of sorted) { c += vol(b, side); if (c >= size) return px(b, side); }
  return null;
}
// The k-th best block's size level, and today's (block 0) must cover too: older, cheaper days never vouch alone.
export function frontier(blocks, size, k = FILL_K) {
  const best = side => {
    const lv = blocks.map(b => sizeLevel(b.rows, side, size)).filter(fin).sort((a, b) => side === 'bid' ? a - b : b - a);
    const today = blocks.length ? sizeLevel(blocks[0].rows, side, size) : null;
    if (lv.length < k || !fin(today)) return null;
    return side === 'bid' ? Math.max(lv[k - 1], today) : Math.min(lv[k - 1], today);
  };
  const bid = best('bid'), ask = best('ask');
  return { size, bid, ask, net: fin(bid) && fin(ask) && ask >= breakEven(bid) ? netMargin(bid, ask) : null };
}

// A past-days level against the last 4h of prints on its side (recent: those rows; blocks: the 24h blocks, block 0 the
// last 24h). Under 3 prints: unknown, unchanged. through = a bid above the 4h high or an ask below the 4h low: use the
// last print (confident) and show the last 24h's size level beyond it (optimistic). away = ≥3 nets (the pair's net, at
// least 0.5% of the level) past the far end: keep the level and warn; urgent takes the last print. days = blocks reaching it. An ask over 1 unit keeps the
// level, as does hold (the last instabuy covered the size far less often than the frontier did: unmeasured as a default).
const LIVE_MIN_PRINTS = 3, AWAY_NETS = 3, LIVE_NET_FLOOR = 0.005;
export const lastHours = (rows, endSec, h = 4) => (rows || []).filter(b => b.timestamp >= endSec - h * H && b.timestamp < endSec);
const g = n => n.toLocaleString('en-US');
export function liveRead({ side, level, size = 1, net = null, recent, blocks = [], urgent = false, hold = false, label = 'frontier' }) {
  const ps = (recent || []).filter(b => vol(b, side) > 0 && fin(px(b, side))).sort((a, b) => a.timestamp - b.timestamp);
  if (!fin(level) || ps.length < LIVE_MIN_PRINTS) return { state: 'unknown', side, level, price: level, use: 'level', token: '' };
  const prices = ps.map(b => px(b, side)), lo = Math.min(...prices), hi = Math.max(...prices), last = prices[prices.length - 1];
  const bid = side === 'bid', unit = Math.max(fin(net) && net > 0 ? net : 0, LIVE_NET_FLOOR * level);
  const day = blocks[0]?.rows ?? [], reached = p => blocks.filter(b => b.rows.some(x => vol(x, side) > 0 && beyond(px(x, side), side, p))).length;
  const rung = p => ({ price: p, days: reached(p) });
  const pct = r => (blocks.length ? ' (reached ' + r.days + '/' + blocks.length + ' days)' : '');
  const nets = bid ? (lo - level) / unit : (level - hi) / unit, through = bid ? level > hi : level < lo;
  const range = '4h range ' + g(lo) + '–' + g(hi), base = { side, level, lo, hi, last, prints: ps.length, nets };
  if (through) {
    const o = sizeLevel(day, side, size), confident = rung(last), optimistic = fin(o) && (bid ? o < last : o > last) ? rung(o) : null, keep = !bid && (size > 1 || hold);
    return { ...base, state: 'through', confident, optimistic, use: keep ? 'level' : 'confident', price: keep ? level : last,
      token: `${label} ${g(level)} ${bid ? 'above' : 'below'} the ${range} · confident ${g(last)}${pct(confident)}${optimistic ? ' · optimistic ' + g(o) + pct(optimistic) : ''}${keep ? (size > 1 ? ' (size ' + g(size) : ' (room for more than 1 unit') + ': the frontier ask stands)' : ''}` };
  }
  if (nets >= AWAY_NETS) {
    const confident = rung(last), optimistic = rung(level);
    return { ...base, state: 'away', confident, optimistic, use: urgent ? 'confident' : 'level', price: urgent ? last : level,
      token: `⚠ ${label} ${g(level)} ${nets.toFixed(1)} nets ${bid ? 'under' : 'over'} the ${range}${urgent ? ' · confident ' + g(last) + pct(confident) + ' · optimistic ' + g(level) + pct(optimistic) : ''}` };
  }
  return { ...base, state: 'in', price: level, use: 'level', token: '' };
}

// The price card for a new pick: over sizes up to capUnits (limit left, capital), the bid volume covers in the buy window
// (bidBlocks, e.g. 4h) and the ask it covers over a day (askBlocks), each through liveRead (the 1-unit ask lift only at cap 1), at the size making the most gp per flip.
// null when no size nets CARD_MIN_ROI after tax (the /scan thin-flip bar). capUnits null = today's bid-side volume in the buy window.
export const CARD_MIN_ROI = 0.005;
export function cardSize(bidBlocks, askBlocks, capUnits, minRoi = CARD_MIN_ROI) {
  const cap = fin(capUnits) ? Math.floor(capUnits) : (bidBlocks[0]?.rows.reduce((t, b) => t + vol(b, 'bid'), 0) ?? 0);
  if (!(cap >= 1)) return null;
  const grid = new Set([1, 2, 3]);
  for (let n = cap; n >= 1; n *= 0.9) grid.add(Math.floor(n));   // ~10% steps: the size is within 10% of the volume's
  let best = null;
  for (const n of [...grid].filter(x => x >= 1 && x <= cap)) {
    const fb = frontier(bidBlocks, n).bid, fa = frontier(askBlocks, n).ask, day = askBlocks[0]?.rows ?? [];
    const fnet = fin(fb) && fin(fa) ? netMargin(fb, fa) : null;
    const live = { bid: liveRead({ side: 'bid', level: fb, size: n, net: fnet, recent: bidBlocks[0]?.rows, blocks: askBlocks }),
      ask: liveRead({ side: 'ask', level: fa, size: n, hold: cap > 1, net: fnet, recent: lastHours(day, askBlocks[0]?.to), blocks: askBlocks, label: 'frontier ask' }) };
    const bid = live.bid.price, ask = live.ask.price;
    const net = fin(bid) && fin(ask) && ask >= breakEven(bid) ? netMargin(bid, ask) : null;
    if (fin(net) && net > 0 && net >= minRoi * bid && (!best || net * n > best.gp)) best = { size: n, bid, ask, net, gp: net * n, capped: n === cap, frontier: { bid: fb, ask: fa }, live };
  }
  return best;
}

// The price buyers usually pay: the lower of the last 24h's median instabuy and the median of the last 5 readings (5m rows
// with buyer trades). It drops with a falling market at the item's own pace and a brief spike cannot raise it.
export const BUYER_READINGS = 5;
// The least expected profit worth a slot, by bid: a share of the bid and gp per item. First row the bid is under.
export const EXPECT_BANDS = [
  { under: 100_000, roi: 0.02, net: 0, label: '2% under 100k' },
  { under: 5_000_000, roi: 0.01, net: 0, label: '1% to 5m' },
  { under: Infinity, roi: 0.005, net: 200_000, label: '0.5% and 200k at 5m+' },
];
export const expectBand = bid => EXPECT_BANDS.find(b => bid < b.under);
export function buyerPrice(m5, endSec) {
  const rows = (m5 || []).filter(b => b.timestamp < endSec && vol(b, 'ask') > 0 && b.avgHighPrice > 0).sort((a, b) => a.timestamp - b.timestamp);
  const mid = r => r.map(b => b.avgHighPrice).sort((a, b) => a - b)[r.length >> 1];
  if (!rows.length) return null;
  const day = rows.filter(b => b.timestamp >= endSec - DAY), last = mid(rows.slice(-BUYER_READINGS));
  return day.length ? Math.min(mid(day), last) : last;
}
// Expected profit per item at that price (never more than the pair's own ask pays), and whether it meets the bid's band.
// No gp-per-order bar: on bulk a higher one earned less.
export function expectedNet(bid, buyer, ask = null) {
  if (!(bid > 0) || !fin(buyer)) return null;
  const net = netMargin(bid, fin(ask) ? Math.min(ask, buyer) : buyer);
  const band = expectBand(bid);
  return { buyer, net, roi: net / bid, ok: net >= band.roi * bid && net >= band.net };
}

// The 5-100m first ask and resting-bid cap (provisional: big-ticket-first-ask). usualBuyer: buyerPrice with own fills out;
// null, so callers keep today's price, on a bond, an unreliable quote or a book that will not load.
export function usualBuyer({ archive, live5m, events, itemId, row, nowMs }) {
  if (!row || row.bond || !row.reliable || !events?.length) return null;
  const endSec = Math.floor(nowMs / 1000), arch5m = archive ? archiveSeries(archive, itemId, '5m', { from: endSec - 2 * DAY, to: endSec }) : [];
  return buyerPrice(itemBlocks({ arch5m, live5m, events, itemId, endSec }).m5, endSec);
}
// An unlisted lot under a week old lists at the usual buyer price, never under break-even or the live instasell (row).
// null = today's price stands; a 2h breakup keeps its list-high price, which earned slightly more.
export function firstAsk({ unitCost, be, buyer, ownAsk = null, ageDays = null, row = null }) {
  if (!isWaitUnit(unitCost) || ownAsk != null || !fin(be) || !fin(buyer) || ageDays >= WAIT_BE_DAYS || row?.mom === 'breakup') return null;
  return Math.max(Math.floor(buyer), Math.ceil(be), row?.quickBuy ?? 0);
}
export const LOWER_STEP = 0.0025;   // a bid less than this over its ceiling stays: smaller steps made no clear difference
// The highest bid that still meets the 5m+ minimum at that buyer price; null outside the band or when none does.
export function bidCeiling(bid, buyer) {
  if (!isWaitUnit(bid) || !fin(buyer)) return null;
  const { roi, net } = expectBand(bid), proceeds = netMargin(1, buyer) + 1;
  const top = Math.floor(Math.min(proceeds - net, proceeds / (1 + roi)));
  return isWaitUnit(top) ? top : null;
}

// The scan's price card for one item (applyCard) and the entry card's card bid (PLAN-CARDS CRD3): one computation, so the
// two surfaces agree on the same inputs. short = under FILL_K of the 8 rolling days printed (no card). The band ROI bar is
// the scan's --min-roi default; churn rows take CARD_MIN_ROI.
export const BAND_MIN_ROI_PCT = 1.5, CARD_BUY_WINDOW_S = 4 * H;   // the GE buy-limit window
export function priceCardFor({ archive, live5m = [], events, itemId, endSec, capUnits, minRoi }) {
  const arch5m = archive ? archiveSeries(archive, itemId, '5m', { from: endSec - (BLOCKS + 1) * DAY, to: endSec }) : [];
  const blocks = span => itemBlocks({ arch5m, live5m, events, itemId, endSec, span });
  const { m5, blocks: day } = blocks(DAY), short = day.filter(b => b.rows.length).length < FILL_K;
  return { short, buyer: buyerPrice(m5, endSec), card: short ? null : cardSize(blocks(CARD_BUY_WINDOW_S).blocks, day, capUnits, minRoi) };
}

// A held lot's exit: the highest ask whose qty traded at or above it in the last 24h and on ≥ k of n blocks, own fills out;
// drift = the last 6h's median high against the last 24h's.
export function askFrontierRead({ arch5m, live5m, events, itemId, qty, endSec, k = FILL_K, n = BLOCKS }) {
  const { blocks } = itemBlocks({ arch5m, live5m, events, itemId, endSec, n }), seen = blocks.filter(b => b.rows.length).length;
  if (seen < k) return { ask: null, short: true, seen, n };
  const medHi = rows => { const s = rows.map(b => b.avgHighPrice).filter(fin).sort((x, y) => x - y); return s.length ? s[s.length >> 1] : null; };
  const h24 = medHi(blocks[0].rows), h6 = medHi(blocks[0].rows.filter(b => b.timestamp >= endSec - 6 * H));
  const ask = frontier(blocks, qty, k).ask, live = liveRead({ side: 'ask', level: ask, size: qty, recent: lastHours(blocks[0].rows, endSec), blocks, label: 'frontier ask' });
  return { ask, live, days: blocks.filter(b => fin(sizeLevel(b.rows, 'ask', qty))).length, today: fin(sizeLevel(blocks[0].rows, 'ask', qty)), drift: h24 && h6 ? h6 / h24 - 1 : null, k, n };
}

// One item's 5m series: raw (touches) and net of own fills (units, frontier), each also as rolling blocks.
export function itemBlocks({ arch5m, live5m, events, itemId, endSec, n = BLOCKS, span = DAY }) {
  const m5raw = mergeM5(arch5m || [], live5m);
  const m5 = subtractOwn(m5raw, { buy: ownFillDeltas(itemId, events, 'buy'), sell: ownFillDeltas(itemId, events, 'sell') });
  return { m5raw, m5, blocks: rollingBlocks(m5, endSec, n, span), raw: rollingBlocks(m5raw, endSec, n, span) };
}

// Archive 5m plus the live 5m tail, one row per bucket (live wins).
export const mergeM5 = (arch, live) => [...new Map([...arch, ...(live || [])].map(b => [b.timestamp, b])).values()].sort((a, b) => a.timestamp - b.timestamp);

// Own fills of one side, per slot episode: logged at `at`, filled in [from, at], from = the slot's previous log line for any
// item (a logged-out fill logs at login). Manual slots (8+) are one trade per line. `crossed`: the fill beat its own
// price, so it took the other side of the book (an at-touch cross is invisible and stays uncrossed).
export function ownFillDeltas(itemId, events, type = 'buy') {
  const out = [], last = new Map(), lastAny = new Map();
  for (const e of (events || []).filter(x => x && (x.type === 'buy' || x.type === 'sell')).sort((a, b) => a.ts - b.ts)) {
    const anyTs = lastAny.get(e.slot);
    lastAny.set(e.slot, e.ts);
    if (e.itemId !== itemId || e.type !== type) { last.delete(e.slot); continue; }
    const manual = e.slot >= 8, key = `${e.slot}|${e.price}`, p = last.get(e.slot), cont = !manual && p && p.key === key && e.state !== 'placed';
    const prev = cont ? p.filled : 0, prevGp = cont ? p.gp : 0, gp = (e.spent || 0) + (e.worthNet ? e.taxAmt || 0 : 0);
    const d = (e.filled || 0) - prev, at = Math.floor(e.ts / 300) * 300, avg = (gp - prevGp) / d;
    if (d > 0) out.push({ at, from: manual ? at : Math.floor((anyTs ?? e.ts) / 300) * 300, qty: d, price: e.price, crossed: e.spent > 0 && (type === 'buy' ? avg < e.price : avg > e.price) });
    last.set(e.slot, { key, filled: Math.max(prev, e.filled || 0), gp: Math.max(prevGp, gp) });
  }
  return out;
}

// A resting buy or a crossing sell prints as instasell (low) volume; a resting sell or a crossing buy as instabuy (high).
// What the logged bucket cannot absorb spills back toward `from` (a bucket's average price cannot say where a fill printed).
export function subtractOwn(m5, { buy = [], sell = [] } = {}) {
  const side = (list, crossed) => list.filter(o => !!o.crossed === crossed);
  const low = [...side(buy, false), ...side(sell, true)].sort((a, b) => a.at - b.at);
  const high = [...side(sell, false), ...side(buy, true)].sort((a, b) => a.at - b.at);
  const take = (rows, vkey, own) => {
    const v = new Map(rows.map(b => [b.timestamp, b[vkey] || 0]));
    for (const o of own) {
      let left = o.qty;
      for (let t = o.at; left > 0 && t >= o.from; t -= 300) {
        if (!v.has(t)) continue;
        const x = Math.min(left, v.get(t)); v.set(t, v.get(t) - x); left -= x;
      }
    }
    return rows.map(b => ({ ...b, [vkey]: v.get(b.timestamp) }));
  };
  return take(take(m5 || [], 'lowPriceVolume', low), 'highPriceVolume', high);
}


/* The recent 5m series every level-depth read uses: the archive's last BLOCKS+1 days merged with the live fetch. */
export function recent5m(handle, id, live5m, { nowMs = Date.now() } = {}) {
  if (!handle) return live5m || null;
  const end = Math.floor(nowMs / 300000) * 300;
  return mergeM5(archiveSeries(handle, id, '5m', { from: end - (BLOCKS + 1) * 86400, to: end }), live5m);
}
