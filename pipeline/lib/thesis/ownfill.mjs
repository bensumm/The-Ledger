/* ownfill.mjs — PLAN-BIG-TICKET BT18 (ruling 8, provisional own-fill-not-break). A deep bid that fills becomes the
 * latest instasell print, so the row reads a 2h breakdown off the holder's own fill. Inside FRESH_HOURS of a lot's
 * buy, a live instasell EQUAL to that lot's fill price is not a break; any lower print still is. GE prices are whole
 * gp and every logged buyEach is too, so the test is exact equality. PURE; returns the row unchanged unless it fires. */
import { FRESH_HOURS } from '../../../js/quotecore.js';

export function ownFillRow(row, lots, nowMs = Date.now()) {
  if (!row || row.mom !== 'breakdown' || row.quickBuy == null || !Array.isArray(lots)) return row;
  const own = lots.some(l => { const t = l && (l.fillTs ?? l.buyTs);   // the FILL time: a rested bid's buyTs is when it was placed
    return t != null && l.buyEach === row.quickBuy && nowMs >= t * 1000 && nowMs - t * 1000 < FRESH_HOURS * 3600 * 1000; });
  return own ? { ...row, mom: 'clean', momPct: 0, ownFillPrint: true, rawMom: row.mom, rawMomPct: row.momPct } : row;
}

export const ownFillNote = row => row && row.ownFillPrint ? `own fill print — not a break (live instasell ${row.quickBuy.toLocaleString('en-US')} = your fill)` : null;
