/* ownfill.mjs — PLAN-BIG-TICKET BT18 (ruling 8, provisional own-fill-not-break). A deep bid that fills becomes the
 * latest instasell print, so the row reads a 2h breakdown off the holder's own fill. Inside FRESH_HOURS of a lot's
 * buy, a live instasell EQUAL to that lot's fill price is not a break; any lower print still is. GE prices are whole
 * gp and every logged buyEach is too, so the test is exact equality. PURE; returns the row unchanged unless it fires.
 * BT22, encoded with no provisional: GE matching fills at the RESTING offer's price, so while Ben's ask rests at P no
 * instabuy prints above P and his resting bid floors the instasell at P, whoever trades. The bias is mechanical, and
 * the skip prints n/a, never a reversed call. A bid flag skips only reads an inflated bid could falsely trigger, never
 * a breakdown, CUT or CANCEL-BID; an ask flag skips weak-ask reads. Residual risk: logger lag can leave a stale "rest". */
import { FRESH_HOURS } from '../../../js/quotecore.js';

export const OWN_BID_BLIND = 'no drop can print under it while it rests with units and buy limit left: stop on units bought or the instabuy, never a lower instasell';
const FRESH_MS = FRESH_HOURS * 3600 * 1000;

export function ownFillRow(row, lots, nowMs = Date.now()) {
  if (!row || row.mom !== 'breakdown' || row.quickBuy == null || !Array.isArray(lots)) return row;
  const own = lots.some(l => { const t = l && (l.fillTs ?? l.buyTs);   // the FILL time: a rested bid's buyTs is when it was placed
    return t != null && l.buyEach === row.quickBuy && nowMs >= t * 1000 && nowMs - t * 1000 < FRESH_MS; });
  return own ? { ...row, mom: 'clean', momPct: 0, ownFillPrint: true, rawMom: row.mom, rawMomPct: row.momPct } : row;
}

export const ownFillNote = row => row && row.ownFillPrint ? `own fill print — not a break (live instasell ${row.quickBuy.toLocaleString('en-US')} = your fill)` : null;

function freshFillPrices(itemId, events, nowMs) {
  const out = { buy: new Set(), sell: new Set() }, last = new Map();
  for (const e of (events || []).filter(x => x && x.itemId === itemId && (x.type === 'buy' || x.type === 'sell') && x.ts * 1000 <= nowMs).sort((a, b) => a.ts - b.ts)) {
    const key = `${e.slot}|${e.type}|${e.price}`, p = last.get(e.slot);
    const prev = p && p.key === key && e.state !== 'placed' ? p.filled : 0;
    if ((e.filled || 0) > prev && nowMs - e.ts * 1000 < FRESH_MS) out[e.type].add(e.price);
    last.set(e.slot, { key, filled: Math.max(prev, e.filled || 0) });
  }
  return out;
}

export const ownPaceSkip = (own, rm) => own && rm && own[rm.side] && rm.pace && !rm.pace.stale && rm.pace.onPace === false ? own[rm.side] : null;

/* live = { low (instasell, vs own buys), high (instabuy, vs own sells) }; book = readOwnBook() or the live log's offers.
 * A side flags only when its print EQUALS a resting own offer; fillBacked notes an own fill there inside FRESH_HOURS. */
export function ownOfferPrint(itemId, live, book, nowMs = Date.now()) {
  if (itemId == null || !live || !book) return null;
  const fills = freshFillPrices(itemId, book.events, nowMs);
  const side = (px, offerSide, fillSet, word, fit) => {
    if (!Number.isFinite(px)) return null;
    const resting = (book.offers || []).some(o => o && o.itemId === itemId && o.side === offerSide && o.price === px);
    const fillBacked = fillSet.has(px);
    if (!resting) return null;
    const why = `own ${word} ${px.toLocaleString('en-US')}, ${fillBacked ? 'fill-backed' : 'no own fill'}`;
    return { price: px, resting, fillBacked, text: `own offer at live, not scored (${why})`, fit: `own offer at the ${fit} (${why})${offerSide === 'buy' ? ` · ${OWN_BID_BLIND}` : ''}` };
  };
  const bid = side(live.low, 'buy', fills.buy, 'bid', 'low'), ask = side(live.high, 'sell', fills.sell, 'ask', 'high');
  return bid || ask ? { bid, ask } : null;
}
