/* competition.mjs — HX8 (PLAN-HOLD-EXIT-READS): a resting offer against the 5m prints since it was placed.
 * Ask: buys that went to a cheaper seller (instabuy windows averaging under your price). Bid: sells that went into a
 * higher bid (instasell windows averaging over it): on a thin item someone ahead of you; on a busy one the average
 * blends trades, so it says the level, not who. Facts only: the count, the latest and extreme price, never a price
 * to move to (Ben, 12-11). Units print only when every such window held at most THIN_TRADES trades (an average is
 * then near a trade price), as "up to N": not every unit in a window traded past you. The 5m data is a sample, so
 * "nothing sold under you" is not "nothing traded". Inform-only, provisional `offer-competition`. PURE. */
export const THIN_TRADES = 3;

export const CAP_HOURS = 24;

/* competition({ side, price, sinceMs }, ts5m, { nowMs }) -> null | { side, fromMs, windows, ahead, units, latest, extreme }.
 * windows: 5m windows with trades on your side since fromMs; ahead: those priced past you; latest/extreme: { ts, px }. */
export function competition({ side, price, sinceMs }, ts5m, { nowMs = Date.now(), capHours = CAP_HOURS } = {}) {
  if (!(price > 0)) return null;
  const sell = side === 'sell', fromMs = Math.max(Number.isFinite(sinceMs) ? sinceMs : -Infinity, nowMs - capHours * 3600e3);
  let windows = 0, ahead = 0, units = 0, thin = true, latest = null, extreme = null;
  for (const b of ts5m || []) {
    const ts = b.timestamp * 1000, px = sell ? b.avgHighPrice : b.avgLowPrice, vol = sell ? b.highPriceVolume : b.lowPriceVolume;
    if (!(ts >= fromMs) || !(vol > 0) || !(px > 0)) continue;
    windows++;
    if (sell ? px >= price : px <= price) continue;
    ahead++; units += vol; if (vol > THIN_TRADES) thin = false;
    if (!latest || ts > latest.ts) latest = { ts, px };
    if (!extreme || (sell ? px < extreme.px : px > extreme.px)) extreme = { ts, px };
  }
  return { side, price, fromMs, windows, ahead, units, latest, extreme, thin: ahead > 0 && thin };
}

const hm = ms => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
export function competitionLine(c, fmt) {
  if (!c || !c.windows) return null;
  const since = `since ${hm(c.fromMs)}`;
  if (!c.ahead) return `nothing ${c.side === 'sell' ? 'sold under you' : 'sold into a higher bid'} ${since} (${c.windows} windows traded)`;
  const what = c.side === 'sell' ? 'sold under you' : 'sold into higher bids';
  const units = c.thin ? `, up to ${c.units} unit${c.units === 1 ? '' : 's'}` : '';
  return `${what} in ${c.ahead} window${c.ahead === 1 ? '' : 's'} ${since}${units} · latest ${fmt(Math.round(c.latest.px))} at ${hm(c.latest.ts)} · ${c.side === 'sell' ? 'low' : 'top'} ${fmt(Math.round(c.extreme.px))}`;
}
