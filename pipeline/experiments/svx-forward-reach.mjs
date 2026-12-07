// OPEN MEASUREMENT (PLAN-SURFACE-CONTEXT; pass test of provisional `context-forward-reach`): a level picked off the
// last seven daily tops (reached 4, 6 or 7 of 7 days) against the share of the NEXT three days that reached it, by
// price class and by the two-day change in level net of the class index (quiet, run-up, fall). Both eras.
//   node pipeline/experiments/svx-forward-reach.mjs [--since=YYYY-MM-DD]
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
  const day = new Map(), vol = new Map();
  for (const p of archiveSeries(h, id, '1h', { from: FIRST_TS, to: END_TS - 1, now: END_TS })) { const kk = key(new Date(p.timestamp * 1000)); vol.set(kk, (vol.get(kk) || 0) + (p.highPriceVolume || 0) + (p.lowPriceVolume || 0)); if (p.avgHighPrice > 0) { const k = key(new Date(p.timestamp * 1000)); (day.get(k) ?? day.set(k, []).get(k)).push(p.avgHighPrice); } }
  const L = new Map(); for (const [k, v] of day) if (v.length >= 8) L.set(k, med(v));
  if (L.size < 30 || !(med([...L.values()]) >= 1000)) continue;
  items.push({ id, L, vol, top: new Map([...day].map(([k, v]) => [k, Math.max(...v)])), cls: cls(med([...L.values()])) });
}
h.close();
const idx = {};                                               // class -> day -> cumulative log index
for (const c of ['big', 'mid', 'churn']) {
  const ch = new Map();
  for (const it of items) if (it.cls === c) for (const [k, v] of it.L) { const p = it.L.get(add(k, -1)); if (p > 0) (ch.get(k) ?? ch.set(k, []).get(k)).push(Math.log(v / p)); }
  let cum = 0; idx[c] = new Map(); for (const k of [...ch.keys()].sort()) { cum += med(ch.get(k)); idx[c].set(k, cum); }
}
const rows = [];
for (const it of items) { const I = idx[it.cls];
  for (const [k, v] of it.L) {
    const l1 = it.L.get(add(k, 1)), l4 = it.L.get(add(k, 4)), i0 = I.get(k), i1 = I.get(add(k, 1)), i4 = I.get(add(k, 4));
    if (!(l1 > 0 && l4 > 0) || i0 == null || i1 == null || i4 == null) continue;
    const r = { id: it.id, cls: it.cls, era2: add(k, 1) >= ERA2, fwd: Math.log(l4 / l1) - (i4 - i1) };
    for (const n of [1, 2, 3]) { const p = it.L.get(add(k, -n)), ip = I.get(add(k, -n)); r['up' + n] = p > 0 && ip != null ? Math.log(v / p) - (i0 - ip) : NaN; }
    const base = [-7, -6, -5, -4, -3].map(o => it.L.get(add(k, o))).filter(x => x > 0), ib = I.get(add(k, -5));
    r.upB = base.length >= 4 && ib != null ? Math.log(v / med(base)) - (i0 - ib) : NaN;   // vs the median of the 5 days before the last two
    const a = it.L.get(add(k, -12)), b2 = it.L.get(add(k, -2)), ia = I.get(add(k, -12)), ib2 = I.get(add(k, -2));
    r.trend = a > 0 && b2 > 0 && ia != null && ib2 != null ? (Math.log(b2 / a) - (ib2 - ia)) / 10 : NaN;      // index-adjusted slope/day over days -12..-2
    const pv = [-1, -2, -3, -4, -5, -6, -7].map(o => it.vol.get(add(k, o))).filter(x => x > 0); r.pace = pv.length >= 5 ? Math.max(it.vol.get(k) || 0, it.vol.get(add(k, -1)) || 0) / med(pv) : NaN;
    const pt = [-3, -4, -5, -6, -7].map(o => it.top.get(add(k, o))).filter(x => x > 0); r.brk = pt.length >= 4 ? it.top.get(k) / Math.max(...pt) - 1 : NaN;
    const T = o => it.top.get(add(k, o)), w7 = [0, -1, -2, -3, -4, -5, -6].map(T).filter(x => x > 0), old5 = [-2, -3, -4, -5, -6].map(T).filter(x => x > 0), nx = [1, 2, 3].map(T).filter(x => x > 0);
    if (w7.length === 7 && old5.length === 5 && nx.length === 3) { const t = [...w7].sort((a, b) => a - b); r.lv = {};
      for (const [nm, X] of [['q50', t[3]], ['q75', t[1]], ['every', t[0]]]) r.lv[nm] = { all: w7.filter(x => x >= X).length / 7, old: old5.filter(x => x >= X).length / 5, got: nx.filter(x => x >= X).length / 3, any: nx.some(x => x >= X) ? 1 : 0 }; }
    r.dow = 0;
    if (!SINCE || k >= SINCE) rows.push(r);
  }
}
let seed = 9917; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
const mean = xs => xs.reduce((a, b) => a + b, 0) / xs.length;
function ci(rs) { const g = new Map(); for (const r of rs) { const x = g.get(r.id) ?? g.set(r.id, [0, 0]).get(r.id); x[0] += r.w; x[1]++; } const it = [...g.values()]; if (it.length < 15) return null;
  const out = []; for (let i = 0; i < 1000; i++) { let s = 0, n = 0; for (let j = 0; j < it.length; j++) { const x = it[Math.floor(rnd() * it.length)]; s += x[0]; n += x[1]; } out.push(s / n); } out.sort((a, b) => a - b); return [out[25], out[974]]; }
const pc = v => (v >= 0 ? '+' : '') + (v * 100).toFixed(2) + '%';
const BINS = [[-9, -0.08], [-0.08, -0.05], [-0.05, -0.03], [-0.03, -0.02], [-0.02, -0.01], [-0.01, 0.01], [0.01, 0.02], [0.02, 0.03], [0.03, 0.05], [0.05, 0.08], [0.08, 0.12], [0.12, 9]];
const lab = ([a, b]) => (a < -1 ? `under ${b * 100}%` : b > 1 ? `over +${a * 100}%` : `${a >= 0 ? '+' : ''}${a * 100} to ${b >= 0 ? '+' : ''}${b * 100}%`);
const pctf = v => (Number.isFinite(v) ? Math.round(v * 100) + '%' : '—');
console.log('REACH CHECK: an ask level picked from the last 7 daily tops (~50% rung = reached 4 of 7 days; ~75% = 6 of 7; every-day = 7 of 7).');
console.log('"all days" = share of the last 7 days that reached it; "leave out 2" = share of days -6..-2 only; "happened" = share of the NEXT 3 days that reached it.');
for (const [era, E] of [['ERA 2', rows.filter(r => r.era2)], ['ERA 1', rows.filter(r => !r.era2)]]) for (const [c, lo] of [['big', 0.03], ['mid', 0.08], ['churn', 0.08]]) {
  const C = E.filter(r => r.cls === c && r.lv && Number.isFinite(r.up2));
  console.log(`
--- ${era} · ${c} ---`);
  for (const [bn, B] of [['no run-up (-1 to +1% over 2 days)', C.filter(r => Math.abs(r.up2) < 0.01)], [`run-up past the line (over +${lo * 100}%)`, C.filter(r => r.up2 >= lo)], [`run-up past the line AND a new 5-day high`, C.filter(r => r.up2 >= lo && r.brk > 0)], [`fall (under -${lo * 100}%)`, C.filter(r => r.up2 <= -lo)]]) {
    if (B.length < 80) { console.log(`  ${bn}: n=${B.length} (too few)`); continue; }
    console.log(`  ${bn} · n=${B.length}`);
    for (const nm of ['q50', 'q75', 'every']) { const a = mean(B.map(r => r.lv[nm].all)), o = mean(B.map(r => r.lv[nm].old)), g = mean(B.map(r => r.lv[nm].got)), mn = mean(B.map(r => Math.min(r.lv[nm].all, r.lv[nm].old)));
      const br = k => mean(B.map(r => ((k === 'min' ? Math.min(r.lv[nm].all, r.lv[nm].old) : r.lv[nm][k]) - r.lv[nm].got) ** 2));
      console.log(`    ${({ q50: '~50% rung', q75: '~75% rung', every: 'every-day rung' })[nm].padEnd(15)} all days said ${pctf(a)} · leave out 2 said ${pctf(o)} · lower of the two ${pctf(mn)} · happened ${pctf(g)} (reached at least once in 3 days: ${pctf(mean(B.map(r => r.lv[nm].any)))}) · error: all days ${br('all').toFixed(3)}, leave out 2 ${br('old').toFixed(3)}, lower ${br('min').toFixed(3)}`); }
  }
}
