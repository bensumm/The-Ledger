/* modules/anchor.mjs — the ⚓ round-number anchor PRICE-NUDGE probe (PM1).
 *
 * THEORY (under test; rule 4). Buyers and sellers cluster their limit orders at round numbers
 * (10,700 · 5,000 · 250,000). Per the /scan anchor-pricing doctrine, when the natural actionable price
 * lands in the DEAD ZONE just the wrong side of an anchor, a one-tick nudge to just-inside jumps the
 * whole queue at that anchor for a trivial give-up:
 * an ask just ABOVE an anchor → anchor−1 ("under 10,700"); a bid just BELOW → anchor+1 ("over 5,000").
 * A PRICE-NUDGE (stage:'price', {price, reason}), not a state tag. The shown net is computed after it, and
 * anchorPair never takes that net to 0 or below. Delete the file → the price reverts to the raw band value.
 */

// The nudge fires only when its whole give-up (gap to the wall + the one tick inside it) is within NUDGE_FRAC
// of the anchor: a wide gap means the anchor isn't the binding wall; on a cheap item one tick can exceed it.
export const NUDGE_FRAC = 0.005;   // within 0.5% of the anchor

// The fine round-number grid: 10^(floor(log10(price))−2), min 1gp — ~10,700 → step 100, ~5,000 → step 10.
// A 1gp grid has no round numbers (every price sits on it), so it is never a wall.
export function anchorStep(price) {
  if (!(price > 0)) return null;
  return Math.max(1, Math.pow(10, Math.floor(Math.log10(price)) - 2));
}

const GRID_LEVELS = 3;   // the fine grid plus ×10 and ×100: the step-10 grid alone never sees 5,000
export const ANCHOR_SPREAD_FRAC = 0.15;   // both legs' give-up together ≤ 15% of the pair's spread (owner-set)

const reasonOf = (side, c) => c && { price: c.price, reason: side === 'bid'
  ? `⚓ bid ${c.price.toLocaleString()} (over ${c.wall.toLocaleString()})`
  : `⚓ ask ${c.price.toLocaleString()} (under ${c.wall.toLocaleString()})` };
function behind(side, p, step) {   // the wall p sits behind on this grid, one tick past it, and the give-up
  const wall = side === 'bid' ? Math.ceil(p / step) * step : Math.floor(p / step) * step;
  const price = side === 'bid' ? wall + 1 : wall - 1;
  return wall > 0 && Math.abs(price - p) <= wall * NUDGE_FRAC ? { wall, price, giveUp: Math.abs(price - p) } : null;
}
function ahead(side, p, step, coarse) {   // already queue-leading: one tick past a wall, or within the cap on a coarse one
  const wall = side === 'bid' ? Math.floor(p / step) * step : Math.ceil(p / step) * step, d = Math.abs(p - wall);
  return wall > 0 && (d === 1 || (coarse && d >= 1 && d <= wall * NUDGE_FRAC));
}
/* anchorCandidates → walls worth nudging to, coarsest first; scanning stops at a grid the price already leads
   (7,651; 5,005). A price one tick past any wall moves only to escape a MAJOR one (leading digit: 5,000, 30m). A nudge landing behind a coarser wall is dropped (1,982) unless that wall is itself a candidate:
   then it stays as a cheaper fallback for anchorPair's budget (74,650: 75,001, else 74,701). */
export function anchorCandidates(side, proposed) {
  if (!(proposed > 0) || (side !== 'ask' && side !== 'bid')) return [];
  const p = Math.round(proposed), fine = anchorStep(p), out = [];
  const steps = Array.from({ length: GRID_LEVELS }, (_, i) => fine * 10 ** (GRID_LEVELS - 1 - i)).filter(st => st > 1);
  const tick = steps.slice(1).some(st => ahead(side, p, st, false));   // already one tick past a minor wall (7,929)
  for (let i = 0; i < steps.length; i++) {
    if (ahead(side, p, steps[i], i < steps.length - 1) || (i > 0 && tick)) break;
    const c = behind(side, p, steps[i]);
    if (!c || out.some(o => o.price === c.price)) continue;
    const coarser = steps.slice(0, i).find(s => behind(side, c.price, s) && !ahead(side, c.price, s, false));
    const under = coarser && behind(side, c.price, coarser).wall;
    if (under && !out.some(o => o.wall === under)) continue;
    out.push({ ...c, level: steps.length - i, ...(under && { under }) });
  }
  return out;
}
export function anchorNudge(side, proposed) { return reasonOf(side, anchorCandidates(side, proposed)[0]) || null; }

/* anchorPair(bid, ask, {maxBid, minAsk, net}) → {bid, ask}, each {price, reason}|null: the best walls inside the live
   bounds whose combined give-up fits ANCHOR_SPREAD_FRAC of the spread and leaves net(bid, ask) > 0 — most legs
   anchored, then the bigger walls, then the cheaper give-up. */
export function anchorPair(bid, ask, { maxBid = Infinity, minAsk = -Infinity, net = null } = {}) {
  const budget = bid > 0 && ask > bid ? (ask - bid) * ANCHOR_SPREAD_FRAC : 0;
  const bids = anchorCandidates('bid', bid).filter(c => c.price <= maxBid);
  const asks = anchorCandidates('ask', ask).filter(c => c.price >= minAsk);
  const fits = (b, a) => (b?.giveUp ?? 0) + (a?.giveUp ?? 0) <= budget && !((b || a) && net && !(net(b?.price ?? bid, a?.price ?? ask) > 0));
  const sibFits = (c, list, side) => c?.under && list.some(o => o.wall === c.under && (side === 'bid' ? fits(o, null) : fits(null, o)));
  let best = { b: null, a: null, key: [0, 0, 0] };
  for (const b of [null, ...bids]) for (const a of [null, ...asks]) {
    const cost = (b?.giveUp ?? 0) + (a?.giveUp ?? 0);
    if (!fits(b, a) || sibFits(b, bids, 'bid') || sibFits(a, asks, 'ask')) continue;
    const key = [!!b + !!a, (b?.level ?? 0) + (a?.level ?? 0), -cost];
    const i = key.findIndex((v, j) => v !== best.key[j]);
    if (i >= 0 && key[i] > best.key[i]) best = { b, a, key };
  }
  return { bid: reasonOf('bid', best.b) || null, ask: reasonOf('ask', best.a) || null };
}

export default {
  name: 'anchor',
  version: 1,
  theory: 'a proposed price in the dead zone just past a round-number wall → nudge one tick inside to jump the queue',
  stage: 'price',
  surfaces: ['screen', 'quote'],
  probe(row, priceCtx = {}, _ctx = {}) {
    if (!row || !row.reliable) return null;
    const { side, proposed } = priceCtx;
    if (proposed == null) return null;
    return anchorNudge(side || 'ask', proposed);
  },
};
