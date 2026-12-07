/* classindex.mjs — the per-class market index the context line nets a run-up against (PLAN-SURFACE-CONTEXT SVX5).
 * A day's level is the median 1h instabuy of a local day; the index of a class is the median, over its items,
 * of the daily log change in level. `build-price-card.mjs` writes the cache from a chore; a read never
 * rebuilds it. */
import fs from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const CLASS_INDEX = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '.cache', 'class-index.json');
export const INDEX_MAX_AGE_H = 48;
export const INDEX_MIN_DAYS = 5, INDEX_MIN_GP = 1000, INDEX_MIN_ITEMS = 15;
export const BIG_GP = 1e7, MID_GP = 1e5;
export const classOf = gp => (gp == null ? null : gp >= BIG_GP ? 'big' : gp >= MID_GP ? 'mid' : 'churn');
export const median = xs => { const s = [...xs].sort((a, b) => a - b), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : null; };
export const dayKey = ts => { const d = new Date(ts * 1000); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); };

/* 1h series → Map(local day key → level); a day under eight priced buckets is left out. */
export function dailyLevels(series1h) {
  const by = new Map();
  for (const p of series1h || []) if (p.avgHighPrice > 0) { const k = dayKey(p.timestamp); (by.get(k) ?? by.set(k, []).get(k)).push(p.avgHighPrice); }
  const out = new Map();
  for (const [k, v] of by) if (v.length >= 8) out.set(k, median(v));
  return out;
}

const prevKey = k => dayKey(new Date(Math.floor(k / 10000), Math.floor(k / 100) % 100 - 1, k % 100 - 1, 12).getTime() / 1000);

/* levels: one Map per item. → { big, mid, churn }, each { dayKey: the class's median log change into that day }; a
 * day with too few items moving is absent. */
export function buildClassIndex(levels) {
  const ch = { big: new Map(), mid: new Map(), churn: new Map() };
  for (const L of levels) {
    if (L.size < INDEX_MIN_DAYS) continue;
    const mid = median([...L.values()]);
    if (!(mid >= INDEX_MIN_GP)) continue;
    const c = ch[classOf(mid)];
    for (const [k, v] of L) { const p = L.get(prevKey(k)); if (p > 0) (c.get(k) ?? c.set(k, []).get(k)).push(Math.log(v / p)); }
  }
  const out = {};
  for (const cls of Object.keys(ch)) { out[cls] = {}; for (const [k, v] of ch[cls]) if (v.length >= INDEX_MIN_ITEMS) out[cls][k] = median(v); }
  return out;
}

/* The index's log change from local day `from` to a later day `to`; null when a day in between is absent. */
export function indexChange(index, cls, from, to) {
  const I = index && index[cls];
  if (!I || !(to > from)) return null;
  let sum = 0;
  for (let k = to, n = 0; k > from; k = prevKey(k), n++) { if (I[k] == null || n > 10) return null; sum += I[k]; }
  return sum;
}

export function writeIndex(index, { now = Date.now(), file = CLASS_INDEX } = {}) {
  fs.mkdirSync(dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ builtAt: now, index }) + '\n');
}

/* → the index, or null when the cache is missing, unreadable or older than INDEX_MAX_AGE_H. */
export function readIndex({ now = Date.now(), file = CLASS_INDEX } = {}) {
  try {
    const j = JSON.parse(fs.readFileSync(file, 'utf8'));
    return j && j.index && (now - j.builtAt) / 3600e3 <= INDEX_MAX_AGE_H ? j.index : null;
  } catch { return null; }
}
