// levels.mjs — PURE structural-support level for the watch loop (chunk V2). Description only.
//
// Given a recent per-day LOW series (which watch-positions.mjs derives from the 1h /timeseries it ALREADY
// fetches for its window-context line — no new network here), compute the recent STRUCTURAL SUPPORT.
// watch-positions.mjs prints it as context on held rows and recovery.mjs reads it as one lean driver; it changes
// NO verdict and raises NO alert. The cut-trigger below it and its escalation were deleted by BT6-R (CHANGELOG).
// Pure, DOM-free, fs-free, network-free — node-importable + fixture-tested.

// Lookback (most recent N daily lows) over which structural support is read. ~5 days = enough to
// see a swing without dragging in a stale regime.
export const SUPPORT_LOOKBACK_DAYS = 5;

/* Recent structural support from a per-day LOW series (chronological, oldest→newest).
   Definition: the most recent HIGHER-LOW — the pivot low that HELD, i.e. the earlier low of the
   most recent adjacent pair where the later day's low did NOT undercut it (low[i] >= low[i-1] ⇒
   low[i-1] is support that held). If the series only steps DOWN (no higher-low anywhere in the
   lookback), support degrades to the N-day minimum low (the ultimate recent floor).
   Graceful degradation: fewer than 2 usable lows → null (too little to call a level). */
export function structuralSupport(dayLows, lookback = SUPPORT_LOOKBACK_DAYS) {
  const lows = (dayLows || []).filter(v => v != null && v > 0).slice(-lookback);
  if (lows.length < 2) return null;
  for (let i = lows.length - 1; i >= 1; i--) {
    if (lows[i] >= lows[i - 1]) return lows[i - 1];   // the level the later day held above
  }
  return Math.min(...lows);   // monotonic decline → the recent floor is the only support
}
