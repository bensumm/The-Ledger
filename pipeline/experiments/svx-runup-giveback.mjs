// OPEN MEASUREMENT (PLAN-SURFACE-CONTEXT; pass test of provisional `context-run-up`): a two-day run-up in level, net
// of the class index, against the change over the following three days. Item-clustered 95% ranges, both eras.
//   node pipeline/experiments/svx-runup-giveback.mjs [--since=YYYY-MM-DD]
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
console.log(`run-up vs give-back · items ${items.length} · rows ${rows.length}. Both sides net of the class market index. Give-back = D1→D4 change after the run-up day D0.`);
for (const [era, E] of [['ERA 2', rows.filter(r => r.era2)], ['ERA 1', rows.filter(r => !r.era2)]]) for (const c of ['big', 'mid', 'churn']) {
  const C = E.filter(r => r.cls === c && Number.isFinite(r.fwd)); const lo = [...C.map(r => r.fwd)].sort((a, b) => a - b), w0 = lo[Math.floor(0.01 * lo.length)], w1 = lo[Math.floor(0.99 * lo.length)];
  for (const r of C) r.w = Math.min(w1, Math.max(w0, r.fwd));
  for (const [f, name] of [['up2', 'run-up over the last 2 days'], ['upB', 'run-up vs the median of days -7..-3'], ['up1', 'run-up over 1 day']]) {
    console.log(`\n--- ${era} · ${c} · ${name} ---`);
    if (f === 'up2') { const line = c === 'big' ? 0.03 : 0.08, S = C.filter(r => r.up2 >= line), q = S.length >= 80 ? ci(S) : null;
      console.log(`  PAST THE LINE (over +${line * 100}%) n=${S.length}${S.length ? ` · next 3 days ${pc(mean(S.map(r => r.w)))} ${q ? `[${pc(q[0])}, ${pc(q[1])}]` : '(too few for a range)'}` : ''}`); }
    for (const b of BINS) { const S = C.filter(r => r[f] >= b[0] && r[f] < b[1]); if (S.length < 80) { console.log(`  ${lab(b).padEnd(14)} n=${S.length} (too few)`); continue; }
      const m = mean(S.map(r => r.w)), q = ci(S), mu = mean(S.map(r => r[f]));
      console.log(`  ${lab(b).padEnd(14)} n=${String(S.length).padStart(6)} · next 3 days ${pc(m)} ${q ? `[${pc(q[0])}, ${pc(q[1])}]` : ''} · share of the move undone ${Math.abs(mu) > 0.005 ? Math.round(-m / mu * 100) + '%' : '—'} · fell further than 2% ${Math.round(100 * mean(S.map(r => (r.fwd < -0.02 ? 1 : 0))))}%${q && q[1] < 0 ? '  <-- gives back' : q && q[0] > 0 ? '  <-- keeps rising' : ''}`); }
  }
}
