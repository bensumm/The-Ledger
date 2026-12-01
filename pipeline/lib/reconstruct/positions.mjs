/* positions.mjs — the ONE reader for OPEN positions from repo-root positions.json.
   Parses positions.json, filters open lots (qty>0), and groups them by itemId at
   weighted-average cost — the block that was copied verbatim into quote-items.mjs / watch-positions.mjs /
   trigger-alerts.mjs (X1 dedup). READ-ONLY: positions.json is the DERIVED view, written solely by
   sync-fills.mjs (via reconstruct.mjs's WITHDRAWN/BANKED-aware FIFO). */
import fs from 'node:fs';

/* readOpenPositions(positionsPath) -> one of:
     { err }                                    // positions.json unreadable/unparseable
     { pos, groups, openLots, ageMin }          // success (groups may be empty)
   groups: [{ itemId, qty, cost, avgCost, buyTs, episodeTs }] — episodeTs = episodeStartTs (below); open lots summed per item at weighted-avg
     cost (cost = Σ qty·buyEach; avgCost = cost/qty). buyTs (V3) = the OLDEST lot's buy timestamp
     (unix seconds) in the group, so entry-age softening needs the ENTIRE position recent. null when no lot carries a buyTs. Insertion order follows first-seen itemId in
     the open-lots list (stable, matches the prior inline grouping). openLots = number of open
     lots (pre-grouping) for the "N items, M lots" line. ageMin = minutes since pos.generatedAt
     (the ~sync-lag age), or null if absent.
   Callers own the error POLICY: quote-items.mjs exits, watch-positions.mjs warns + continues, trigger-alerts.mjs skips. */
/* episodeStartTs — first buy since itemId's open qty was last zero (closed+open lots; buys first on a tie), or null. */
export function episodeStartTs(pos, itemId) {
  const ev = [];
  for (const l of (pos && pos.closed) || []) if (l.itemId === itemId && l.buyTs != null) {
    ev.push([l.buyTs, 0, l.qty]); if (l.sellTs != null) ev.push([l.sellTs, 1, -l.qty]);
  }
  for (const l of (pos && pos.open) || []) if (l.itemId === itemId && l.buyTs != null && l.qty > 0) ev.push([l.buyTs, 0, l.qty]);
  ev.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let q = 0, start = null;
  for (const [ts, , d] of ev) { if (d > 0 && q <= 0) start = ts; q += d; }
  return start;
}

export function readOpenPositions(positionsPath) {
  let pos;
  try { pos = JSON.parse(fs.readFileSync(positionsPath, 'utf8')); }
  catch (e) { return { err: (e && e.message) || String(e) }; }
  const open = (pos.open || []).filter(l => l.qty > 0);
  const byItem = new Map();
  for (const l of open) {
    const g = byItem.get(l.itemId) || { qty: 0, cost: 0, buyTs: null };
    g.qty += l.qty; g.cost += l.qty * l.buyEach;
    if (l.buyTs != null) g.buyTs = (g.buyTs == null) ? l.buyTs : Math.min(g.buyTs, l.buyTs); // oldest lot
    byItem.set(l.itemId, g);
  }
  const groups = [...byItem].map(([itemId, g]) => ({ itemId, qty: g.qty, cost: g.cost, avgCost: g.cost / g.qty, buyTs: g.buyTs,
    episodeTs: episodeStartTs(pos, itemId) }));
  const ageMin = pos.generatedAt ? Math.round((Date.now() - Date.parse(pos.generatedAt)) / 60000) : null;
  return { pos, groups, openLots: open.length, ageMin };
}
