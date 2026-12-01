/* fillmodel.mjs — EPL2d: the chance that real trades in an hour reached a level beyond that hour's average.
 * PURE. Calibrated on hours whose twelve 5m buckets are archived: the excursion of the lowest 5m avgLow under the
 * hourly avgLow (and the highest 5m avgHigh over the hourly avgHigh), binned by price class × the side's volume
 * quintile × the hour's gap tercile. 5m minima are averages too, so every probability is a lower bound. */
const HOUR = 3600, FIVE = 300;
export const MIN_CELL = 200;
export const classOf = p => (p < 1e4 ? 0 : p < 1e6 ? 1 : 2);
const SIDE = { buy: { px: 'avgLowPrice', vol: 'lowPriceVolume', key: 'low' }, sell: { px: 'avgHighPrice', vol: 'highPriceVolume', key: 'high' } };
const gapOf = b => (b.avgHighPrice != null && b.avgLowPrice != null ? (b.avgHighPrice - b.avgLowPrice) / ((b.avgHighPrice + b.avgLowPrice) / 2) : null);

/* Hour starts whose twelve 5m market-wide buckets are all present. */
export function completeHours(fiveMinTs) {
  const n = new Map();
  for (const t of fiveMinTs) { const h = Math.floor(t / HOUR) * HOUR; n.set(h, (n.get(h) || 0) + 1); }
  return new Set([...n].filter(([, c]) => c === HOUR / FIVE).map(([h]) => h));
}

/* One item-hour → up to two samples { side, cls, vol, gap, x }. m5 = that hour's 5m rows. */
export function excursions(h1, m5) {
  const out = [], gap = gapOf(h1);
  if (gap == null) return out;
  for (const side of ['buy', 'sell']) {
    const { px, vol } = SIDE[side], avg = h1[px];
    if (avg == null || !(avg > 0) || (h1[vol] ?? 0) < 1) continue;
    const xs = m5.filter(b => b[px] != null && (b[vol] ?? 0) >= 1).map(b => b[px]);
    if (!xs.length) continue;
    const ext = side === 'buy' ? Math.min(...xs) : Math.max(...xs);
    out.push({ side, cls: classOf(avg), vol: h1[vol], gap, x: Math.max(0, side === 'buy' ? (avg - ext) / avg : (ext - avg) / avg) });
  }
  return out;
}

const quantileCuts = (vals, k) => { const s = [...vals].sort((a, b) => a - b); return Array.from({ length: k - 1 }, (_, i) => s[Math.floor(((i + 1) * s.length) / k)]); };
const binOf = (v, cuts) => { let i = 0; while (i < cuts.length && v >= cuts[i]) i++; return i; };

/* Columnar sample store: 'side|cls' → { vol: [], gap: [], x: [] } (millions of samples stay cheap). */
export function addSamples(groups, samples) {
  for (const s of samples) { const k = `${s.side}|${s.cls}`, g = groups.get(k) || groups.set(k, { vol: [], gap: [], x: [] }).get(k); g.vol.push(s.vol); g.gap.push(s.gap); g.x.push(s.x); }
  return groups;
}

/* samples (array or a columnar store) → { cuts: { 'side|cls': { vol, gap } }, cells: { key: sorted xs }, n }. Keys:
 * side|cls|vq|gq, side|cls|vq, side|cls; a fine cell under MIN_CELL is not stored, so lookup falls back to the coarser one. */
export function buildModel(samples) {
  const groups = Array.isArray(samples) ? addSamples(new Map(), samples) : samples;
  const cuts = {}, cells = {};
  let n = 0;
  for (const [k, g] of groups) {
    const c = { vol: quantileCuts(g.vol, 5), gap: quantileCuts(g.gap, 3) };
    cuts[k] = c;
    n += g.x.length;
    const add = (key, x) => (cells[key] ||= []).push(x);
    for (let i = 0; i < g.x.length; i++) { const vq = binOf(g.vol[i], c.vol), gq = binOf(g.gap[i], c.gap); add(`${k}|${vq}|${gq}`, g.x[i]); add(`${k}|${vq}`, g.x[i]); add(k, g.x[i]); }
  }
  for (const key of Object.keys(cells)) {
    if (key.split('|').length > 2 && cells[key].length < MIN_CELL) delete cells[key];
    else cells[key].sort((a, b) => a - b);
  }
  return { cuts, cells, n };
}

const shareAbove = (xs, d) => { let lo = 0, hi = xs.length; while (lo < hi) { const m = (lo + hi) >> 1; if (xs[m] <= d) lo = m + 1; else hi = m; } return (xs.length - lo) / xs.length; };

/* P(a resting order at `level` fills in hour `bucket`): a BUY needs a trade under level, a SELL one over it.
 * The hour's average already past the level → 1; no trades on that side → 0. */
export function fillProb(model, { side, level, bucket }) {
  const { px, vol } = SIDE[side], avg = bucket[px];
  if (avg == null || (bucket[vol] ?? 0) < 1) return 0;
  if (side === 'buy' ? avg < level : avg > level) return 1;
  const d = side === 'buy' ? (avg - level) / avg : (level - avg) / avg, k = `${side}|${classOf(avg)}`, c = model.cuts[k];
  if (!c) return 0;
  const vq = binOf(bucket[vol], c.vol), g = gapOf(bucket);
  const xs = (g != null && model.cells[`${k}|${vq}|${binOf(g, c.gap)}`]) || model.cells[`${k}|${vq}`] || model.cells[k];
  return xs ? shareAbove(xs, d) : 0;
}

/* P(fill over several hours), hours independent: 1 − Π(1 − p). */
export const fillOver = ps => 1 - ps.reduce((q, p) => q * (1 - p), 1);
