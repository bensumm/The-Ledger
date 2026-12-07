// OPEN MEASUREMENT (PLAN-SURFACE-CONTEXT; pass test of provisional `context-weekday`): the class mean level against
// its own week by local weekday, clustered by calendar date.
//   node pipeline/experiments/svx-weekday-by-date.mjs [--since=YYYY-MM-DD]
const R = new URL('../../', import.meta.url).href;
const archive = await import(R + 'pipeline/lib/market/archive.mjs');
const { archiveSeries } = await import(R + 'pipeline/lib/market/archive-series.mjs');
const SINCE = (process.argv.find(a => a.startsWith('--since=')) || '').slice(8) || null;   // local YYYY-MM-DD: tabulate only days from it
const FIRST_TS = Date.UTC(2026, 5, 29, 7) / 1000, END_TS = Math.floor(Date.now() / 1000), ERA2 = '2026-09-30';
const med = xs => { const s = [...xs].sort((a, b) => a - b), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : NaN; };
const key = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const add = (k, n) => new Date(new Date(k + 'T12:00:00Z').getTime() + n * 864e5).toISOString().slice(0, 10);
const cls = v => (v < 1e5 ? 'churn' : v >= 1e7 ? 'big' : 'mid');
const h = archive.open(archive.DEFAULT_DB, { readonly: true });
const ids = h.db.prepare("SELECT DISTINCT itemId FROM observations WHERE grain='1h' AND ts>=? AND ts<?").all(FIRST_TS, END_TS).map(r => r.itemId);
const items = [];
for (const id of ids) {
  const day = new Map();
  for (const p of archiveSeries(h, id, '1h', { from: FIRST_TS, to: END_TS - 1, now: END_TS })) if (p.avgHighPrice > 0) { const k = key(new Date(p.timestamp * 1000)); (day.get(k) ?? day.set(k, []).get(k)).push(p.avgHighPrice); }
  const L = new Map(); for (const [k, v] of day) if (v.length >= 8) L.set(k, med(v));
  if (L.size < 30 || !(med([...L.values()]) >= 1000)) continue;
  items.push({ id, L, cls: cls(med([...L.values()])) });
}
h.close();
const D = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], mean = xs => xs.reduce((a, b) => a + b, 0) / xs.length;
for (const c of ['big', 'mid']) {
  const byDate = new Map();
  for (const it of items) { if (it.cls !== c) continue;
    for (const [k, v] of it.L) { if (k < (SINCE ?? ERA2)) continue; const w = [-3, -2, -1, 0, 1, 2, 3].map(o => it.L.get(add(k, o))); if (w.every(x => x > 0)) (byDate.get(k) ?? byDate.set(k, []).get(k)).push(v / mean(w) - 1); } }
  console.log(`--- ERA 2 · ${c} · date-clustered ---`);
  for (let d = 0; d < 7; d++) {
    const dates = [...byDate].filter(([k, v]) => new Date(k + 'T12:00:00').getDay() === d && v.length >= 20).sort();
    const m = dates.map(([, v]) => mean(v)), mu = mean(m), se = Math.sqrt(m.reduce((q, y) => q + (y - mu) ** 2, 0) / (m.length - 1) / m.length);
    const pos = m.filter(x => x > 0).length;
    console.log(`  ${D[d]}: mean over dates ${(mu * 100).toFixed(2)}% ±${(196 * se).toFixed(2)} (t-ish ${(mu / se).toFixed(1)}) · dates ${m.length} · positive on ${pos} · per-date: ${dates.map(([k, v]) => k.slice(5) + ' ' + (mean(v) * 100).toFixed(1)).join(', ')}`);
  }
}
