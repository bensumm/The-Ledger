// OPEN MEASUREMENT (PLAN-SURFACE-CONTEXT; pass test of provisional `context-pace-gap`, buy side): screen picks by how
// far the live instabuy sat above that local hour's 7-day median when pitched, against whether the pitched ask was
// reached and the net at a typical next-day sale. The market's outcome, not the owner's fills.
//   node pipeline/experiments/svx-pace-gap-outcomes.mjs [--since=YYYY-MM-DD]
import fs from 'node:fs';
const R = new URL('../../', import.meta.url).href, ROOT = (await import('node:url')).fileURLToPath(R);
const archive = await import(R + 'pipeline/lib/market/archive.mjs');
const { archiveSeries } = await import(R + 'pipeline/lib/market/archive-series.mjs');
const { tax } = await import(R + 'js/money-math.js');
const { breakEven } = await import(R + 'js/quotecore.js');
const SINCE = (process.argv.find(a => a.startsWith('--since=')) || '').slice(8) || null;   // local YYYY-MM-DD: picks pitched from it
const sinceTs = SINCE ? new Date(SINCE + 'T00:00:00').getTime() / 1000 : 0;
const files = [ROOT + 'suggestions.jsonl', ...fs.readdirSync(ROOT + 'pipeline/suggestions-archive').map(f => ROOT + 'pipeline/suggestions-archive/' + f)];
const seen = new Set(), rows = [];
for (const f of files) for (const l of fs.readFileSync(f, 'utf8').split('\n')) {
  if (!l.includes('"script":"screen"') || l.includes('"admitSkip"')) continue; let r; try { r = JSON.parse(l); } catch { continue; }
  if (r.mode !== 'band' && r.mode !== 'churn') continue; r.bid = r.bid ?? r.estBuy ?? r.optBuy; r.ask = r.ask ?? r.estSell ?? r.optSell; if (!(r.bid > 0 && r.ask > r.bid)) continue; r.be = breakEven(r.bid); if (!(r.be > 0 && r.ask > r.be)) continue;
  const d = new Date(r.ts * 1000), k = r.itemId + '|' + d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate(); if (seen.has(k)) continue; seen.add(k); if (r.ts >= sinceTs) rows.push(r);
}
rows.sort((a, b) => a.ts - b.ts);
const h = archive.open(archive.DEFAULT_DB, { readonly: true }), DAY = 86400, now = Math.floor(Date.now() / 1000), byItem = new Map();
for (const r of rows) (byItem.get(r.itemId) ?? byItem.set(r.itemId, []).get(r.itemId)).push(r);
const out = [];
for (const [id, rs] of byItem) {
  const s = archiveSeries(h, id, '5m', { from: rs[0].ts - 9 * DAY, to: Math.min(now, rs[rs.length - 1].ts + 4 * DAY), now });
  for (const r of rs) {
    if (r.ts + 3 * DAY > now) continue;                         // outcome not complete
    const tops = []; for (let b = 0; b < 8; b++) { const a = r.ts - (b + 1) * DAY, e = r.ts - b * DAY; let t = 0; for (const p of s) if (p.timestamp >= a && p.timestamp < e && p.avgHighPrice > 0 && (p.highPriceVolume || 0) > 0 && p.avgHighPrice > t) t = p.avgHighPrice; if (t) tops.push(t); }
    if (tops.length < 6) continue; tops.sort((x, y) => x - y);
    const lv = { every: tops[0], q75: tops[Math.max(0, tops.length - Math.ceil(0.75 * tops.length))], q50: tops[tops.length - Math.ceil(0.5 * tops.length)] };
    const med = xs => { const t = [...xs].sort((x, y) => x - y), n = t.length; return n ? (n % 2 ? t[(n - 1) / 2] : (t[n / 2 - 1] + t[n / 2]) / 2) : NaN; };
    const hr = new Date(r.ts * 1000).getHours(), liveP = s.filter(p => p.timestamp >= r.ts - 1800 && p.timestamp < r.ts && p.avgHighPrice > 0).pop();
    const usual = med(s.filter(p => p.timestamp >= r.ts - 7 * DAY - 1800 && p.timestamp < r.ts - 20 * 3600 && p.avgHighPrice > 0 && new Date(p.timestamp * 1000).getHours() === hr).map(p => p.avgHighPrice));
    const gap = liveP && usual > 0 ? liveP.avgHighPrice / usual - 1 : NaN;
    const touch = s.find(p => p.timestamp >= r.ts && p.timestamp < r.ts + DAY && p.avgLowPrice > 0 && p.avgLowPrice <= r.bid);
    const o = { id, bid: r.bid, ts: r.ts, era2: r.ts >= Date.UTC(2026, 8, 30, 8) / 1000, big: r.bid >= 1e7, warned: !!r.warned, killEvery: lv.every <= r.be, kill75: lv.q75 <= r.be, askOverQ50: r.ask > lv.q50, gap, margin: (r.ask - tax(r.ask) - r.bid) / r.bid, fill: !!touch };
    if (touch) { const aft = s.filter(p => p.timestamp > touch.timestamp && p.timestamp <= touch.timestamp + 2 * DAY && p.avgHighPrice > 0), d1 = aft.filter(p => p.timestamp <= touch.timestamp + DAY).map(p => p.avgHighPrice).sort((x, y) => x - y);
      if (d1.length < 12) continue; const p70 = d1[Math.round(0.7 * (d1.length - 1))];
      o.askHit = aft.some(p => p.avgHighPrice >= r.ask); o.beHit = aft.some(p => p.avgHighPrice > r.be); o.net = (p70 - tax(p70) - r.bid) / r.bid; }
    out.push(o);
  }
}
h.close();
const mean = xs => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN), pct = v => (Number.isFinite(v) ? Math.round(v * 100) + '%' : '—'), pc = v => (Number.isFinite(v) ? (v >= 0 ? '+' : '') + (v * 100).toFixed(2) + '%' : '—');
let seed = 4242; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
function diff(A, B, f) { const g = S => { const m = new Map(); for (const r of S) { const v = f(r); if (!Number.isFinite(v)) continue; const x = m.get(r.id) ?? m.set(r.id, [0, 0]).get(r.id); x[0] += v; x[1]++; } return [...m.values()]; }, ga = g(A), gb = g(B); if (ga.length < 10 || gb.length < 10) return 'n/a';
  const bm = G => { let s = 0, n = 0; for (let j = 0; j < G.length; j++) { const x = G[Math.floor(rnd() * G.length)]; s += x[0]; n += x[1]; } return s / n; }, o = []; for (let i = 0; i < 2000; i++) o.push(bm(ga) - bm(gb)); o.sort((x, y) => x - y);
  return `${pc(mean(A.map(f).filter(Number.isFinite)) - mean(B.map(f).filter(Number.isFinite)))} [${pc(o[50])}, ${pc(o[1949])}]`; }
const line = (name, S) => { const F = S.filter(r => r.fill); console.log(`  ${name.padEnd(46)} picks ${String(S.length).padStart(4)} (${new Set(S.map(r => r.id)).size} items) · pitched margin ${pc(mean(S.map(r => r.margin)))} · bid touched ${pct(F.length / S.length)} · of those: pitched ask reached in 48h ${pct(mean(F.map(r => (r.askHit ? 1 : 0))))} · never above break-even in 48h ${pct(mean(F.map(r => (r.beHit ? 0 : 1))))} · net at a typical next-day sale ${pc(mean(F.map(r => r.net)))} · per pick ${pc(mean(S.map(r => (r.fill ? r.net : 0))))}`); };
console.log('PACE GAP at the pick: last 5m instabuy (avgHigh) within 30 min, against the median instabuy for that hour over the prior 7 days.');
const B = [[-9, -0.06], [-0.06, -0.04], [-0.04, -0.03], [-0.03, -0.02], [-0.02, -0.01], [-0.01, 0.01], [0.01, 0.02], [0.02, 0.04], [0.04, 9]], lab = ([a, b]) => (a < -1 ? 'under ' + b * 100 + '%' : b > 1 ? 'over +' + a * 100 + '%' : (a >= 0 ? '+' : '') + a * 100 + ' to ' + (b >= 0 ? '+' : '') + b * 100 + '%');
for (const [t, S0] of [['ALL', out], ['ERA 2 (from 09-30)', out.filter(r => r.era2)], ['ERA 1', out.filter(r => !r.era2)], ['BIG TICKETS (bid >= 10m)', out.filter(r => r.big)], ['100k to 10m', out.filter(r => !r.big && r.bid >= 1e5)], ['UNDER 100k', out.filter(r => r.bid < 1e5)]]) {
  const S = S0.filter(r => Number.isFinite(r.gap)), base = S.filter(r => Math.abs(r.gap) < 0.01); console.log(`
=== ${t} · picks with a pace read ${S.length} ===`);
  for (const b of B) { const G = S.filter(r => r.gap >= b[0] && r.gap < b[1]), F = G.filter(r => r.fill); if (G.length < 60) { console.log(`  pace ${lab(b).padEnd(13)} n=${G.length} (too few)`); continue; }
    console.log(`  pace ${lab(b).padEnd(13)} picks ${String(G.length).padStart(5)} (${new Set(G.map(r => r.id)).size} items) · bid touched ${pct(F.length / G.length)} · pitched ask reached in 48h ${pct(mean(F.map(r => (r.askHit ? 1 : 0))))} · never above break-even ${pct(mean(F.map(r => (r.beHit ? 0 : 1))))} · net at a typical next-day sale ${pc(mean(F.map(r => r.net)))} · vs on-pace picks: ask reached ${diff(F, base.filter(r => r.fill), r => (r.askHit ? 1 : 0))} · net ${diff(F, base.filter(r => r.fill), r => r.net)}`); }
}
