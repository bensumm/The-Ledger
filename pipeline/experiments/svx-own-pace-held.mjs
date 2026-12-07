// OPEN MEASUREMENT (PLAN-SURFACE-CONTEXT; pass test of provisional `context-pace-gap`, held side): closed positions
// by the pace gap two and six hours after the buy while still held, against realised return on capital.
//   node pipeline/experiments/svx-own-pace-held.mjs [--since=YYYY-MM-DD]
import fs from 'node:fs';
const R = new URL('../../', import.meta.url).href, ROOT = (await import('node:url')).fileURLToPath(R);
const archive = await import(R + 'pipeline/lib/market/archive.mjs');
const { archiveSeries } = await import(R + 'pipeline/lib/market/archive-series.mjs');
const p = JSON.parse(fs.readFileSync(ROOT + 'positions.json', 'utf8'));
let names = {}; try { for (const [id, m] of Object.entries(JSON.parse(fs.readFileSync(ROOT + 'pipeline/.cache/mapping.cache.json', 'utf8')))) names[id] = m.name; } catch {}
const DAY = 86400, ERA2 = Date.UTC(2026, 8, 30, 8) / 1000, now = Math.floor(Date.now() / 1000);
const dk = ts => { const d = new Date(ts * 1000); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); };
const med = xs => { const t = [...xs].sort((a, b) => a - b), n = t.length; return n ? (n % 2 ? t[(n - 1) / 2] : (t[n / 2 - 1] + t[n / 2]) / 2) : NaN; };
const m = new Map();
const add = (c, open) => { const k = c.itemId + '|' + dk(c.buyTs) + (open ? '|open' : ''); const x = m.get(k) ?? m.set(k, { id: c.itemId, ts: c.buyTs, open, cost: 0, pl: 0, hold: 0, q: 0, each: c.buyEach, same: true }).get(k);
  x.ts = Math.min(x.ts, c.buyTs); x.cost += c.qty * c.buyEach; x.q += c.qty; if (!open) { x.pl += c.realised; x.hold += c.qty * (c.sellTs - c.buyTs); if (dk(c.sellTs) !== dk(c.buyTs)) x.same = false; } };
for (const c of p.closed) if (!c.banked && c.buyEach > 0 && c.sellEach > 0) add(c, false);
for (const o of p.open) { const lots = o.lots ?? [o]; for (const l of lots) { const c = { itemId: o.itemId ?? l.itemId, buyTs: l.buyTs ?? l.ts ?? o.buyTs, qty: l.qty ?? o.qty, buyEach: l.buyEach ?? l.price ?? o.avgCost }; if (c.buyTs > 0 && c.buyEach > 0) add(c, true); } }
const h = archive.open(archive.DEFAULT_DB, { readonly: true }), out = [];
for (const x of m.values()) {
  const s = archiveSeries(h, x.id, '5m', { from: x.ts - 9 * DAY, to: x.ts + 3 * DAY, now }), hr = new Date(x.ts * 1000).getHours();
  const live = s.filter(q => q.timestamp >= x.ts - 1800 && q.timestamp < x.ts && q.avgHighPrice > 0).pop();
  const usual = med(s.filter(q => q.timestamp < x.ts - 20 * 3600 && q.timestamp >= x.ts - 7 * DAY - 1800 && q.avgHighPrice > 0 && new Date(q.timestamp * 1000).getHours() === hr).map(q => q.avgHighPrice));
  const lvl = n => med(s.filter(q => q.avgHighPrice > 0 && dk(q.timestamp) === dk(x.ts - n * DAY)).map(q => q.avgHighPrice));
  const l1 = lvl(1), l3 = lvl(3);
  const gapAt = t => { const hh = new Date(t * 1000).getHours(), lv = s.filter(q => q.timestamp >= t - 1800 && q.timestamp < t && q.avgHighPrice > 0).pop(), us = med(s.filter(q => q.timestamp < t - 20 * 3600 && q.timestamp >= t - 7 * DAY - 1800 && q.avgHighPrice > 0 && new Date(q.timestamp * 1000).getHours() === hh).map(q => q.avgHighPrice)); return lv && us > 0 ? lv.avgHighPrice / us - 1 : NaN; };
  const holdS = x.open ? Infinity : x.hold / x.q; x.g2 = holdS > 2 * 3600 ? gapAt(x.ts + 2 * 3600) : NaN; x.g6 = holdS > 6 * 3600 ? gapAt(x.ts + 6 * 3600) : NaN;
  out.push({ ...x, gap: live && usual > 0 ? live.avgHighPrice / usual - 1 : NaN, bidGap: usual > 0 ? x.each / usual - 1 : NaN, run: l1 > 0 && l3 > 0 ? l1 / l3 - 1 : NaN, era2: x.ts >= ERA2, big: x.each >= 1e7, cls: x.each >= 1e7 ? 'big' : x.each >= 1e5 ? 'mid' : 'churn' });
}
h.close?.();
const gp = v => (v < 0 ? '−' : '+') + (Math.abs(v) >= 1e6 ? (Math.abs(v) / 1e6).toFixed(2) + 'm' : Math.round(Math.abs(v) / 1e3) + 'k'), pc = v => (v >= 0 ? '+' : '') + (v * 100).toFixed(1) + '%';
const line = (lab, G) => { if (!G.length) return console.log(`  ${lab.padEnd(34)} none`); const c = G.reduce((a, x) => a + x.cost, 0), pl = G.reduce((a, x) => a + x.pl, 0);
  console.log(`  ${lab.padEnd(34)} ${String(G.length).padStart(3)} positions · ${String(new Set(G.map(x => x.id)).size).padStart(3)} items · capital ${gp(c).slice(1).padStart(8)} · realised ${gp(pl).padStart(8)} · return on capital ${(pl / c * 100).toFixed(2)}% · median ROI ${(med(G.map(x => x.pl / x.cost)) * 100).toFixed(2)}% · winners ${Math.round(100 * G.filter(x => x.pl > 0).length / G.length)}% · closed same day ${Math.round(100 * G.filter(x => x.same).length / G.length)}% · median hold ${med(G.map(x => x.hold / x.q / 3600)).toFixed(1)}h · worst ${gp(Math.min(...G.map(x => x.pl)))}`); };
const SINCE = (process.argv.find(a => a.startsWith('--since=')) || '').slice(8) || null;   // local YYYY-MM-DD: positions bought from it
const sinceTs = SINCE ? new Date(SINCE + 'T00:00:00').getTime() / 1000 : 0;
const C = out.filter(x => !x.open && x.ts >= sinceTs), withGap = C.filter(x => Number.isFinite(x.gap));
console.log(`closed positions ${C.length} · with a pace read at the buy ${withGap.length} (no 5m print in the 30 min before, or under a week of history: ${C.length - withGap.length})`);
const runLine = x => (x.cls === 'big' ? 0.03 : 0.08);
for (const [t, S] of [['ALL', withGap], ['ERA 2 (bought from 09-30)', withGap.filter(x => x.era2)], ['ERA 1', withGap.filter(x => !x.era2)], ['BIG TICKETS', withGap.filter(x => x.big)], ['100k to 10m', withGap.filter(x => x.cls === 'mid')], ['UNDER 100k', withGap.filter(x => x.cls === 'churn')]]) {
  console.log(`\n=== ${t} ===`);
  line('pace over +4%  (FLAGGED)', S.filter(x => x.gap > 0.04));
  line('pace +2 to +4%', S.filter(x => x.gap > 0.02 && x.gap <= 0.04));
  line('pace -2 to +2%', S.filter(x => Math.abs(x.gap) <= 0.02));
  line('pace under -2%', S.filter(x => x.gap < -0.02));
  line('not flagged (all others)', S.filter(x => !(x.gap > 0.04)));
  const Rn = S.filter(x => Number.isFinite(x.run));
  line('run-up past the class line', Rn.filter(x => x.run > runLine(x)));
  line('no run-up', Rn.filter(x => !(x.run > runLine(x))));
  line('either flag', S.filter(x => x.gap > 0.04 || x.run > runLine(x)));
  line('neither flag', S.filter(x => !(x.gap > 0.04 || x.run > runLine(x))));
}
console.log('\n=== FLAGGED positions (pace over +4%), worst first ===');
for (const x of withGap.filter(x => x.gap > 0.04).sort((a, b) => a.pl - b.pl)) console.log(`  ${new Date(x.ts * 1000).toLocaleDateString('en-US', { month: '2-digit', day: '2-digit' })} ${(names[x.id] ?? '#' + x.id).padEnd(30)} buy ${String(Math.round(x.each)).padStart(11)} · pace ${pc(x.gap)} · own buy vs usual ${pc(x.bidGap)} · 2d run-up ${Number.isFinite(x.run) ? pc(x.run) : 'n/a'} · ${gp(x.pl)} (${(x.pl / x.cost * 100).toFixed(2)}%) · ${x.same ? 'same day' : 'carried'} ${(x.hold / x.q / 3600).toFixed(1)}h`);
console.log('\n=== 15 WORST closed positions: were they flagged? ===');
for (const x of [...C].sort((a, b) => a.pl - b.pl).slice(0, 15)) console.log(`  ${new Date(x.ts * 1000).toLocaleDateString('en-US', { month: '2-digit', day: '2-digit' })} ${(names[x.id] ?? '#' + x.id).padEnd(30)} ${gp(x.pl)} (${(x.pl / x.cost * 100).toFixed(2)}%) · pace ${Number.isFinite(x.gap) ? pc(x.gap) : 'no read'} · 2d run-up ${Number.isFinite(x.run) ? pc(x.run) : 'n/a'} · ${x.gap > 0.04 ? 'PACE FLAG' : ''} ${x.run > runLine(x) ? 'RUN-UP FLAG' : ''}`);
console.log('\n=== OPEN lots (not scored) ===');
for (const x of out.filter(x => x.open)) console.log(`  ${new Date(x.ts * 1000).toLocaleDateString('en-US', { month: '2-digit', day: '2-digit' })} ${(names[x.id] ?? '#' + x.id).padEnd(30)} cost ${gp(x.cost).slice(1)} · pace at buy ${Number.isFinite(x.gap) ? pc(x.gap) : 'no read'} · 2d run-up ${Number.isFinite(x.run) ? pc(x.run) : 'n/a'}`);
console.log('\n=== HELD SIDE: pace gap read while the lot was still held (2h and 6h after the buy), against how the position ended ===');
for (const [k, lab] of [['g2', 'still held 2h after the buy'], ['g6', 'still held 6h after the buy']]) for (const [t, S] of [['ALL', C], ['ERA 2', C.filter(x => x.era2)], ['ERA 1', C.filter(x => !x.era2)], ['BIG', C.filter(x => x.big)]]) {
  const H = S.filter(x => Number.isFinite(x[k])); console.log('\n--- ' + lab + ' · ' + t + ' · ' + H.length + ' positions ---');
  line('pace under -3%', H.filter(x => x[k] < -0.03)); line('pace -3 to -1%', H.filter(x => x[k] >= -0.03 && x[k] < -0.01)); line('pace -1 to +1%', H.filter(x => Math.abs(x[k]) <= 0.01)); line('pace over +1%', H.filter(x => x[k] > 0.01));
}
