#!/usr/bin/env node
// @does Deep validation of one pick: bid/ask rungs over rolling 24h blocks, time to fill, size frontier, verdict in words
// @ask "validate X", "check X like we did sweets" => "<item>" [--bid B] [--ask A] [--size S]
// @read inform-only
import { pathToFileURL } from 'node:url';
import { loadMapping, fetchLatest, fetchTs } from '../lib/market/marketfetch.mjs';
import { parseArgs, parseGp, median, mdTable } from '../lib/render/cli.mjs';
import { limitWindow } from '../lib/capital/limits.mjs';
import { open as openArchive } from '../lib/market/archive.mjs';
import { archiveSeries, history1h } from '../lib/market/archive-series.mjs';
import { fieldsFrom, judge, RULES, WARN_RULES, SHOWN, runTrio, readLog, readPrintBook, askAbovePeakLevel, askNeverReached, noMarginAfterTax, BASE_LOOKBACK_DAYS } from './verify-pick.mjs';
import { windowStats, floorCeilingTrack, reachMarginTrigger } from '../../js/windowread.mjs';
import { breakEven, isBigTicketUnit, grossFromNet } from '../../js/quotecore.js';
import { netMargin, isBond } from '../../js/money-math.js';

const USAGE = 'usage: node pipeline/commands/validate-item.mjs "<item>" [--bid B] [--ask A] [--size S | --units n] [--sizes 5000,10000]';
export const BLOCKS = 8, RECENT = 3, FILL_K = 6, TTF_CAP_H = 24, PROBE_SEC = 15 * 60, PROBE_DAYS = 3;
const DAY = 86400, H = 3600;
const fin = Number.isFinite;
const fmt = n => fin(n) ? Math.round(n).toLocaleString('en-US') : '—';
const signed = n => fin(n) ? (n < 0 ? '−' : '+') + fmt(Math.abs(n)) : '—';
const kfmt = n => !fin(n) ? '—' : n >= 1e6 ? (n / 1e6).toFixed(n >= 1e7 ? 0 : 1) + 'm' : n >= 1e4 ? Math.round(n / 1e3) + 'k' : fmt(n);
const hrs = h => h == null ? '—' : h === Infinity ? `>${TTF_CAP_H}` : h.toFixed(1);

// Rolling 24h blocks: block 0 = [end − 24h, end), block i ends i×24h earlier. Never calendar days.
export function rollingBlocks(m5, endSec, n = BLOCKS) {
  return Array.from({ length: n }, (_, i) => {
    const to = endSec - i * DAY, from = to - DAY;
    return { from, to, rows: m5.filter(b => b.timestamp >= from && b.timestamp < to) };
  });
}
const px = (b, side) => side === 'bid' ? b.avgLowPrice : b.avgHighPrice;
const vol = (b, side) => (side === 'bid' ? b.lowPriceVolume : b.highPriceVolume) || 0;
const beyond = (p, side, L) => fin(p) && (side === 'bid' ? p <= L : p >= L);
export const unitsAt = (rows, side, L) => rows.reduce((s, b) => s + (beyond(px(b, side), side, L) ? vol(b, side) : 0), 0);
const extreme = (rows, side) => {
  const ps = rows.filter(b => vol(b, side) > 0 && fin(px(b, side))).map(b => px(b, side));
  return ps.length ? (side === 'bid' ? Math.min(...ps) : Math.max(...ps)) : null;
};

// The level reached in at least k of the blocks (bid: k-th lowest block low; ask: k-th highest block high).
export function kOfN(blocks, side, k) {
  const ex = blocks.map(b => extreme(b.rows, side)).filter(fin).sort((a, b) => side === 'bid' ? a - b : b - a);
  return ex.length >= k ? ex[k - 1] : null;
}
export function rungLevels(blocks) {
  const n = blocks.length, q = f => Math.ceil(f * n), recent = blocks.slice(0, RECENT);
  return {
    bid: { q50: kOfN(blocks, 'bid', q(0.5)), q75: kOfN(blocks, 'bid', q(0.75)), everyDay: kOfN(blocks, 'bid', n) },
    ask: { everyDay: kOfN(blocks, 'ask', n), q75: kOfN(blocks, 'ask', q(0.75)), q50: kOfN(blocks, 'ask', q(0.5)), recent50: kOfN(recent, 'ask', Math.ceil(RECENT / 2)) },
  };
}

// Replay: from every whole-hour start in [end − 8×24h, end − 24h) (a full 24h horizon each), hours until the units
// traded at-or-beyond L reach size. Infinity = not within TTF_CAP_H.
export function timeToFill(m5, { side, level, size, endSec, n = BLOCKS }) {
  const rows = m5.filter(b => beyond(px(b, side), side, level) && vol(b, side) > 0).sort((a, b) => a.timestamp - b.timestamp);
  const t = [];
  for (let st = Math.ceil((endSec - n * DAY) / H) * H; st < endSec - TTF_CAP_H * H; st += H) {
    let c = 0, done = Infinity;
    for (const b of rows) {
      if (b.timestamp < st) continue;
      if (b.timestamp >= st + TTF_CAP_H * H) break;
      c += vol(b, side);
      if (c >= size) { done = (b.timestamp + 300 - st) / H; break; }
    }
    t.push(done);
  }
  if (!t.length) return null;
  const s = [...t].sort((a, b) => a - b), w = h => t.filter(x => x <= h).length / t.length;
  return { median: s[Math.floor(s.length / 2)], within4: w(4), within24: w(TTF_CAP_H), starts: t.length };
}

// Per block, the level at which cumulative volume first covers size; the frontier is the k-th best of those.
export function sizeLevel(rows, side, size) {
  const sorted = rows.filter(b => vol(b, side) > 0 && fin(px(b, side))).sort((a, b) => side === 'bid' ? px(a, side) - px(b, side) : px(b, side) - px(a, side));
  let c = 0;
  for (const b of sorted) { c += vol(b, side); if (c >= size) return px(b, side); }
  return null;
}
export function frontier(blocks, size, k = FILL_K) {
  const best = side => {
    const lv = blocks.map(b => sizeLevel(b.rows, side, size)).filter(fin).sort((a, b) => side === 'bid' ? a - b : b - a);
    return lv.length >= k ? lv[k - 1] : null;
  };
  const bid = best('bid'), ask = best('ask');
  return { size, bid, ask, net: fin(bid) && fin(ask) && ask >= breakEven(bid) ? netMargin(bid, ask) : null };
}

// Speed vs margin: each level's fill-time distribution once (ttf(side, L)), combined per pair with net > 0.
export function speedGrid(bids, asks, ttf, size) {
  const rows = [];
  for (const b of bids) for (const a of asks) {
    const net = netMargin(b, a), tb = ttf('bid', b), ta = ttf('ask', a);
    if (!(net > 0) || !tb || !ta) continue;
    const trip = tb.median + ta.median;
    rows.push({ bid: b, ask: a, net, tb, ta, trip, both: tb.within24 * ta.within24, gpFlip: net * size, gpHour: fin(trip) && trip > 0 ? net * size / trip : null });
  }
  const best = k => rows.reduce((m, r) => fin(r[k]) && (!m || r[k] > m[k]) ? r : m, null);
  return { rows, bestHour: best('gpHour'), bestFlip: best('gpFlip') };
}

// A warned PASS whose ask sits above the peak window's level shows the status re-verified at that level.
export function honestStatus(main, atPeak) {
  const warned = main.j.status === 'PASS' && askAbovePeakLevel(main.f).fail;
  return warned && atPeak ? { status: atPeak.j.status, reverified: true, peakAsk: atPeak.f.ask } : { status: main.j.status, reverified: false };
}

const tagOf = s => SHOWN[s] ?? s;
const ruleWords = r => r.name.replace(/([A-Z])/g, ' $1').toLowerCase();
const said = (r, text) => text.toLowerCase().startsWith(ruleWords(r)) ? text : `${ruleWords(r)}: ${text}`;
export function verdictWords(v) {
  const gating = RULES.filter(r => !WARN_RULES.has(r)).map(r => [r, r(v.f)]);
  const lines = gating.filter(([, x]) => x.fail).map(([r, x]) => said(r, x.fail));
  const unk = gating.filter(([, x]) => !x.fail && x.unknown).map(([r, x]) => said(r, x.unknown));
  const warns = RULES.filter(r => WARN_RULES.has(r)).map(r => [r, r(v.f)]).filter(([, x]) => x.fail).map(([r, x]) => said(r, x.fail));
  return { lines, unk, warns };
}

// Own 1-unit buy/sell pairs within PROBE_SEC, at GROSS price (a net-worth sell's spent + its tax).
export function probePairs(events, itemId, { sinceSec = 0, gapSec = PROBE_SEC } = {}) {
  const one = (events || []).filter(e => e.itemId === itemId && e.state === 'complete' && e.qty === 1 && e.filled === 1 && e.ts >= sinceSec).sort((a, b) => a.ts - b.ts);
  const gross = e => e.type === 'sell' && e.worthNet ? (e.taxAmt != null ? e.spent + e.taxAmt : grossFromNet(e.spent)) : e.spent;
  const out = [];
  for (let i = 0; i < one.length - 1; i++) {
    const a = one[i], b = one[i + 1];
    if (a.type !== b.type && b.ts - a.ts <= gapSec) {
      const [buy, sell] = a.type === 'buy' ? [a, b] : [b, a];
      out.push({ ts: b.ts, buy: gross(buy), sell: gross(sell), sellWorth: sell.worthNet ? sell.spent : null });
      i++;
    }
  }
  return out;
}

const mergeM5 = (arch, live) => [...new Map([...arch, ...(live || [])].map(b => [b.timestamp, b])).values()].sort((a, b) => a.timestamp - b.timestamp);


function parseCli(argv) {
  const A = parseArgs(argv), item = argv.find((a, i) => !a.startsWith('--') && (i === 0 || !argv[i - 1].startsWith('--')));
  const num = k => A[k] == null ? null : parseGp(A[k]);
  const sizes = A.sizes ? String(A.sizes).split(',').map(parseGp) : null;
  const o = { item, bid: num('bid'), ask: num('ask'), size: num('size') ?? num('units'), sizes };
  const bad = !item || [o.bid, o.ask, o.size].some(v => v != null && !(v > 0)) || (sizes && !sizes.every(s => s > 0));
  return bad ? null : o;
}

async function main() {
  const t0 = Date.now(), o = parseCli(process.argv.slice(2));
  if (!o) { console.error(USAGE); process.exit(1); }
  const map = await loadMapping(), r = map.resolve(o.item);
  if (!r) { console.error(`${o.item}: not in the item mapping`); process.exit(1); }
  const id = r.id, limitN = map.byId[id]?.limit ?? null, or = v => v.catch(() => null);
  const trioEarly = o.bid && o.ask ? or(runTrio(id, { bid: o.bid, ask: o.ask, niche: 'band' })) : null;
  const [latest, series, m5live] = await Promise.all([or(fetchLatest(id)), or(fetchTs(id, '1h')), or(fetchTs(id, '5m'))]);
  let archive = null;
  try { archive = openArchive(undefined, { readonly: true }); } catch {}
  const now = new Date(), endSec = Math.floor(+now / 300000) * 300;
  const m5 = mergeM5(archive ? archiveSeries(archive, id, '5m', { from: endSec - (BLOCKS + 1) * DAY, to: endSec }) : [], m5live);
  const blocks = rollingBlocks(m5, endSec), lv = rungLevels(blocks);
  const log = readLog(), book = readPrintBook();
  const mid = fin(latest?.low) && fin(latest?.high) ? (latest.low + latest.high) / 2 : (o.bid ?? latest?.low ?? 0);
  const big = isBigTicketUnit(mid);
  const sizes = o.sizes ?? (big ? [1, 2, 3] : [5000, 10000]), S = o.size ?? sizes[0];

  const notes = [];
  const frS = frontier(blocks, S), bid = o.bid ?? frS.bid ?? lv.bid.q75 ?? latest?.low;
  if (!o.bid) notes.push(`bid ${fmt(bid)} = ${fin(frS.bid) ? `the size-${fmt(S)} frontier bid (volume covers the size in ≥${FILL_K}/${BLOCKS} blocks)` : 'the ~75% rolling bid-touch level'}`);
  const askPick = [['every-day', lv.ask.everyDay], ['~75%', lv.ask.q75], ['~50%', lv.ask.q50]].find(([, a]) => fin(a) && a > breakEven(bid));
  const ask = o.ask ?? askPick?.[1] ?? lv.ask.q50;
  if (!o.ask) notes.push(`ask ${fmt(ask)} = the ${askPick ? askPick[0] : '~50%'} rolling ask level ${askPick ? `(lowest rung above BE ${fmt(breakEven(bid))})` : `(no rung clears BE ${fmt(breakEven(bid))})`}`);
  if (!fin(bid) || !fin(ask)) { console.error(`${r.name}: no 5m history to derive a bid/ask; pass --bid and --ask`); process.exit(1); }

  const limit = log.buys ? limitWindow({ buys: log.buys.get(id) || [], limit: limitN }) : null;
  const deep = archive && isBigTicketUnit(bid) ? history1h(archive, id, series, { days: BASE_LOOKBACK_DAYS + 1 }) : null;
  const fieldsAt = (a, trio = null) => fieldsFrom({ itemId: id, name: r.name, bid, ask: a, niche: 'band', trio, series, m5: m5live, trailSize: S, ownEvents: log.events ?? null, latest, limit, bond: isBond(id), deep, book, now });
  const verify = async (a, early = null) => { const trio = await (early ?? or(runTrio(id, { bid, ask: a, niche: 'band' }))); const f = fieldsAt(a, trio); return { f, j: judge(f), trio }; };
  const main = await verify(ask, trioEarly);
  const peakLevel = main.trio?.windowScored?.peak?.level ?? null;
  const atPeak = fin(peakLevel) && peakLevel !== ask ? await verify(peakLevel) : null;
  const honest = honestStatus(main, atPeak);

  const out = [`## ${r.name} — validate ${fmt(bid)} → ${fmt(ask)} · size ${fmt(S)} · BE ${fmt(breakEven(bid))} · limit ${fmt(limitN)}${fin(limit?.remaining) ? ` (${fmt(limit.remaining)} left)` : ''}`,
    `live ${fmt(latest?.low)} / ${fmt(latest?.high)} · ${BLOCKS} rolling 24h blocks ending ${now.toTimeString().slice(0, 5)} local (5m archive + live 5m)`, ...notes.map(n => `chose: ${n}`)];

  const memo = new Map(), ttfAt = (side, L, size = S) => {
    const k = `${side}|${L}|${size}`;
    if (!memo.has(k)) memo.set(k, timeToFill(m5, { side, level: L, size, endSec }));
    return memo.get(k);
  };
  const block = (side, L) => {
    const u = blocks.map(b => unitsAt(b.rows, side, L));
    return { hit: blocks.filter(b => b.rows.some(x => vol(x, side) > 0 && beyond(px(x, side), side, L))).length,
      recent: blocks.slice(0, RECENT).filter(b => b.rows.some(x => vol(x, side) > 0 && beyond(px(x, side), side, L))).length,
      units: `${kfmt(median(u))} med · ≥S ${u.filter(x => x >= S).length}/${BLOCKS}`, ttf: ttfAt(side, L) };
  };
  const pct = x => fin(x) ? Math.round(x * 100) + '%' : '—';
  const dedupe = rows => rows.filter(([, L], i) => fin(L) && rows.findIndex(([, M]) => M === L) === i).map(([, L]) => [rows.filter(([, M]) => M === L).map(x => x[0]).join(' = '), L]);

  out.push('', `### BID rungs (fill ${fmt(S)})`);
  const bidRows = dedupe([['your bid', bid], ['dip floor (~50% blocks)', lv.bid.q50],['~75% blocks', lv.bid.q75], ['every block', lv.bid.everyDay]]);
  out.push(mdTable(['Rung', 'Bid', `Touched /${BLOCKS}`, `Recent /${RECENT}`, 'Units ≤ bid per 24h', 'Med h to fill', '≤4h', '≤24h'],
    bidRows.map(([k, L]) => { const x = block('bid', L); return [k, fmt(L), x.hit, x.recent, x.units, hrs(x.ttf?.median), pct(x.ttf?.within4), pct(x.ttf?.within24)]; })));

  const pace = rm => { const p = rm?.pace; return !p ? '—' : p.stale ? `stale ${Math.ceil(p.ageMin ?? 0)}m` : `${p.onPace ? 'on' : 'OFF'} (${fmt(p.liveNow)} vs ${fmt(p.medianAtHour)})`; };
  const dayRules = f => {
    const t = reachMarginTrigger(f.day?.ask?.rm), fails = [noMarginAfterTax(f).fail, askNeverReached(f).fail, t ? 'sell-early (all-day)' : null].filter(Boolean);
    return 'day rules: ' + (fails.length ? fails.join('; ') : 'ok');
  };
  const askRows = dedupe([['your ask', ask], ['peak-window level', peakLevel], ['every block', lv.ask.everyDay], ['~75% blocks', lv.ask.q75], ['~50% blocks', lv.ask.q50], [`recent ${RECENT} ~50%`, lv.ask.recent50]]);
  out.push('', `### ASK rungs (clear ${fmt(S)}, net from bid ${fmt(bid)})`);
  out.push(mdTable(['Rung', 'Ask', `Reached /${BLOCKS}`, `Recent /${RECENT}`, 'Units ≥ ask per 24h', 'Med h to clear', 'Net/u', 'Pace*', 'Cushion*', 'Verify*'],
    askRows.map(([k, A]) => {
      const x = block('ask', A), v = A === ask ? main : atPeak && A === peakLevel ? atPeak : null, f = v?.f ?? fieldsAt(A);
      const status = v ? `full: ${tagOf(v.j.status)}${v.j.warns.length ? ' (warn)' : ''}${v === main && honest.reverified ? ` → at peak ${fmt(honest.peakAsk)}: ${tagOf(honest.status)}` : ''}` : dayRules(f);
      return [k, fmt(A), x.hit, x.recent, x.units, hrs(x.ttf?.median), signed(netMargin(bid, A)), pace(f.day?.ask?.rm), `${f.day?.ask?.rm?.trend ?? '—'} ${signed(f.day?.ask?.rm?.cushionNow)}`, status];
    })));
  out.push(`full verify (read-window-range trio): your pair${atPeak ? ` and the peak-level pair ${fmt(bid)}→${fmt(peakLevel)}` : ''}; other rows: day-level reads only. * = verify-pick's local-day reads (14 calendar days), not the rolling blocks.`);

  out.push('', `### SIZE frontier (fill on ≥${FILL_K}/${BLOCKS} blocks, both legs)`);
  const legH = (side, L, size) => ttfAt(side, L, size)?.median;
  const gph = (net, units, h) => fin(net) && fin(h) && h > 0 ? signed(net * units / h) : '—';
  const left = fin(limit?.remaining) ? limit.remaining : limitN;
  out.push(mdTable(['Size', 'Size with price: bid → ask', 'Net/u', 'gp/flip', 'Fill+clear h', 'P(both ≤24h)', 'gp/h', 'Size with time: 2 laps of half', 'Limit'],
    sizes.map(s => {
      const fr = frontier(blocks, s), ok = fin(fr.net), tb = ok ? ttfAt('bid', fr.bid, s) : null, ta = ok ? ttfAt('ask', fr.ask, s) : null;
      const h = tb && ta ? tb.median + ta.median : null;
      const hs = Math.ceil(s / 2), half = s >= 2 ? frontier(blocks, hs) : null;
      const hh = half && fin(half.net) ? 2 * (legH('bid', half.bid, hs) + legH('ask', half.ask, hs)) : null;
      const time = half && fin(half.net) ? `2 × ${fmt(hs)} @ ${fmt(half.bid)} → ${fmt(half.ask)} = ${signed(half.net * hs * 2)} in ${hrs(hh)}h (${gph(half.net, hs * 2, hh)}/h)` : '—';
      return [fmt(s), fin(fr.bid) && fin(fr.ask) ? `${fmt(fr.bid)} → ${fmt(fr.ask)}` : '—', signed(fr.net), ok ? signed(fr.net * s) : '—',
        hrs(h), tb && ta ? pct(tb.within24 * ta.within24) : '—', gph(fr.net, s, h), time,
        !fin(limitN) ? 'limit unknown' : s > left ? `over ${fmt(left)} left of ${fmt(limitN)}` : 'ok'];
    })));
  if (big) out.push(`concentration: ${sizes.map(s => `${s}u = ${kfmt(bid * s)}`).join(', ')} on one item; a crash cannot be exited at size (information only, never caps size).`);

  const live = latest?.low, bidGrid = [bid, ...(fin(live) && live > bid ? [1, 2, 3].map(k => Math.round(bid + (live - bid) * k / 3)) : []), frS.bid].filter(fin);
  const rungAsks = [...new Set(askRows.map(([, A]) => A))].sort((a, b) => a - b);
  const askGrid = [...new Set([rungAsks.filter(A => A < ask * 0.9975).at(-1), ask, rungAsks.find(A => A > ask * 1.0025), frS.ask].filter(fin))];
  const sp = speedGrid([...new Set(bidGrid)], askGrid, ttfAt, S);
  out.push('', `### SPEED vs margin (${fmt(S)} per leg; bids step toward live ${fmt(live)}, asks = adjacent rungs; the size frontier pair included)`);
  out.push(sp.rows.length ? mdTable(['Bid', 'Ask', 'Net/u', 'Bid med h (≤24h)', 'Ask med h (≤24h)', 'Round-trip h', 'P(both ≤24h)', 'gp/h', 'Best'],
    sp.rows.map(x => [fmt(x.bid), fmt(x.ask), signed(x.net), `${hrs(x.tb.median)} (${pct(x.tb.within24)})`, `${hrs(x.ta.median)} (${pct(x.ta.within24)})`, hrs(x.trip), pct(x.both),
      fin(x.gpHour) ? fmt(x.gpHour) : '—', [x === sp.bestHour && 'gp/h', x === sp.bestFlip && 'gp/flip'].filter(Boolean).join(' + ')])) : 'no pair with net > 0');

  out.push('', '### Verdict');
  const w = verdictWords(main);
  out.push(`${tagOf(main.j.status)}${main.j.warns.length ? ' (warn)' : ''} at ${fmt(bid)} → ${fmt(ask)} (${signed(netMargin(bid, ask))}/u).`);
  for (const l of w.lines) out.push(`- fails: ${l}`);
  for (const l of w.unk) out.push(`- unknown: ${l}`);
  for (const l of w.warns) out.push(`- warns: ${l}`);
  if (honest.reverified) {
    const pw = verdictWords(atPeak);
    out.push(`- re-verified at the peak level ${fmt(peakLevel)} (${signed(netMargin(bid, peakLevel))}/u): ${tagOf(atPeak.j.status)}${pw.lines.length ? ' — ' + pw.lines.join('; ') : ''}`);
  }

  const st = series?.length ? windowStats(series, { wStart: 0, wEnd: 0, now }) : null;
  const pad = n => String(n).padStart(2, '0'), todayKey = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const fc = st ? floorCeilingTrack(st.days, { todayKey, forming: st.forming }) : null, pf = fc?.floor?.projected, pc = fc?.ceiling?.projected;
  out.push('', `### Next day (read-trajectory projection; heuristic, inform-only)`,
    pf || pc ? `projected low ~${fmt(pf?.value)} · high ~${fmt(pc?.value)} (confidence: ${pf?.confidence === 'ok' && pc?.confidence === 'ok' ? 'ok' : 'low'})` : 'too thin to project');

  const probes = probePairs(log.events, id, { sinceSec: endSec - PROBE_DAYS * DAY }).slice(-3);
  out.push('', `### Own 1-unit probes (last ${PROBE_DAYS}×24h, gross)`);
  if (!probes.length) out.push('none');
  for (const p of probes) {
    const d = new Date(p.ts * 1000);
    out.push(`- ${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}: bought @ ${fmt(p.buy)} (the ask side) · sold @ ${fmt(p.sell)} gross${p.sellWorth != null ? ` (worth ${fmt(p.sellWorth)} + tax ${fmt(p.sell - p.sellWorth)})` : ''} (the top bid)`);
  }
  out.push('', `(${((Date.now() - t0) / 1000).toFixed(1)}s · fills assume front of queue at your price; own prints are in the volume)`);
  console.log(out.join('\n'));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
