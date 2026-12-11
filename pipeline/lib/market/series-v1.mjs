/* series-v1.mjs — rebuild the per-item series Wiki API v1's `/timeseries?timestep=` served, from v2's shorter live
 * window plus the local archive (PLAN-WIKI-V2 WV2). v1 returned the last 365 NON-EMPTY points at the step, however far
 * back they reach; v2 serves only a lookback window. Live rows win inside v2's window; archive rows (the same
 * buckets the wiki served, rounded identically) fill everything older, and any newer row v2 has not published yet
 * (its per-item 1h can trail by an hour); the newest 365 kept. Pure: no fetch, no open.
 * Lives apart from archive-series.mjs because that file sits in frozen studies' DEPS. With no live rows it is the
 * archive-first series (marketfetch fetchTs), which does reach priced band edges: it serves only once the archive holds
 * every bucket the per-item request would have, which supersedes archive-series.mjs's "never a quoted price" line. */
import { archiveSeries, aggregate1hTo6h } from './archive-series.mjs';

export const V1_POINTS = 365;
export const TS_LOOKBACK = Object.freeze({ '5m': '24h', '1h': '7d', '6h': '30d' });
export const TS_STEP_S = Object.freeze({ '5m': 300, '1h': 3600, '6h': 21600 });

const SPAN_GUESS = 2;   // first archive read covers this many nominal 365-point spans before falling back to all history

function olderRows(handle, id, step, to, from) {
  if (step === '6h') {
    const SIX = TS_STEP_S['6h'];
    const rows = archiveSeries(handle, id, '1h', { from: from === -Infinity ? from : Math.floor(from / SIX) * SIX, to });
    return aggregate1hTo6h(rows).filter(b => b.timestamp + SIX - 1 <= to).map(({ sourceBuckets, ...wire }) => wire);
  }
  return archiveSeries(handle, id, step, { from, to });
}

/* seriesV1(handle, id, step, live, { liveFrom }) → { series, archiveRows, short }
 * live: v2 rows for the step; liveFrom: v2's startTimestamp (rows older than it come from the archive).
 * short: fewer than V1_POINTS after the stitch (a young item, or v1's reach predates the archive). */
export function seriesV1(handle, id, step, live, { liveFrom = null, points = V1_POINTS } = {}) {
  if (!TS_STEP_S[step]) throw new Error(`seriesV1: unknown step ${step}`);
  const liveRows = (live || []).filter(p => p && p.timestamp != null).sort((a, b) => a.timestamp - b.timestamp);
  const edge = liveFrom ?? (liveRows.length ? liveRows[0].timestamp : Math.floor(Date.now() / 1000));
  const newer = handle && step !== '6h' && liveRows.length
    ? archiveSeries(handle, id, step, { from: liveRows.at(-1).timestamp + 1 }) : [];
  const head = liveRows.concat(newer);
  const need = points - head.length;
  let older = [];
  if (handle && need > 0) {
    const to = edge - 1;
    older = olderRows(handle, id, step, to, to - SPAN_GUESS * points * TS_STEP_S[step]);
    if (older.length < need) older = olderRows(handle, id, step, to, -Infinity);
    older = older.filter(p => p.avgHighPrice != null || p.avgLowPrice != null).slice(-need);
  }
  const series = need > 0 ? older.concat(head) : head.slice(-points);
  return { series, archiveRows: older.length + newer.length, short: series.length < points };
}
