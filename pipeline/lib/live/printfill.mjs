/* printfill.mjs — session-report finding B: a market print past a resting offer's price, with no fill in the log
 * since, means the offer likely filled out of the log's sight (logged out, a stalled logger, a restart-blind slot).
 * The GE fills the better-priced offer first, so an instabuy ABOVE your ask means no cheaper ask was left (the 12-10
 * Masori night: rung prints, then one past the top rung; all 7 had sold); a print AT your price is weaker (another
 * offer at the same price may be ahead of yours). On an offer the log confirms, a print counts only when the whole
 * log is silent since it; on a slot the log lost (restart-blind, or read from the slot file) the caller passes
 * logLastMs -Infinity, since a relog's EMPTY sweep moves the log on while the slot stays blind. A bid at its 4h buy
 * limit rests but cannot fill, so it is skipped. Mirror for bids. Prints younger than GRACE_MIN are skipped.
 * Inform-only (provisional `print-fill`); never a fill, a verdict input or an edit. PURE. */
export const GRACE_MIN = 10;

/* printAtOffer({ side, price, sinceMs }, ts5m, latest, { nowMs, logLastMs, limitLeft }) -> null | { kind: 'at'|'past', ts, px }.
 * sinceMs: the offer's newest log row; logLastMs: the newest row of the whole log; limitLeft: units the 4h buy limit
 * still allows (null when unknown).
 * ts5m: 5m rows {timestamp, avgHighPrice, highPriceVolume, avgLowPrice, lowPriceVolume}; latest: {high, highTime, low, lowTime}. */
export function printAtOffer({ side, price, sinceMs }, ts5m, latest, { nowMs = Date.now(), logLastMs = Infinity, limitLeft = null, graceMin = GRACE_MIN } = {}) {
  if (!(price > 0) || !Number.isFinite(sinceMs) || (side === 'buy' && limitLeft != null && limitLeft <= 0)) return null;
  const sell = side === 'sell', cut = nowMs - graceMin * 60e3, hits = [];
  const judge = (px, tsMs) => {
    if (!(px > 0) || !(tsMs > sinceMs) || !(tsMs <= cut) || !(tsMs > logLastMs)) return;
    if (sell ? px > price : px < price) hits.push({ kind: 'past', ts: tsMs, px });
    else if (px === price) hits.push({ kind: 'at', ts: tsMs, px });
  };
  for (const b of ts5m || []) {
    const start = b.timestamp * 1000;
    if (!(start >= sinceMs) || start + 300e3 > cut) continue;
    if (sell ? b.highPriceVolume > 0 : b.lowPriceVolume > 0) judge(sell ? b.avgHighPrice : b.avgLowPrice, start + 300e3);
  }
  if (latest) judge(sell ? latest.high : latest.low, (sell ? latest.highTime : latest.lowTime) * 1000);
  if (!hits.length) return null;
  hits.sort((a, b) => a.ts - b.ts);
  return hits.find(h => h.kind === 'past') || hits[0];
}

const hm = ms => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
export function printAtOfferNote(f, { side, price, filled = 0, max = 0, blind = false }, fmt) {
  const word = side === 'sell' ? 'ask' : 'bid', ins = side === 'sell' ? 'instabuy' : 'instasell';
  const what = max > 1 ? `likely filling (some or all; the log shows ${filled}/${max})` : 'likely filled';
  return f.kind === 'past'
    ? `${word} @ ${fmt(price)}: ${what}: an ${ins} printed ${fmt(f.px)} at ${hm(f.ts)}, past your price, and ${blind ? 'the log lost this slot' : 'the whole log has been silent since (logged out, or the logger stalled?)'}`
    : `${word} @ ${fmt(price)}: ${what}: an ${ins} printed at your price at ${hm(f.ts)} and ${blind ? 'the log lost this slot' : 'the whole log has been silent since (logged out?)'}`;
}
