/* context-block.mjs — the ONE context block printed on a held lot, a resting bid and a pick (PLAN-SURFACE-CONTEXT).
 * Pure: no fetch, no clock but `now`. A part whose input is missing is absent, never guessed. Inform-only: it
 * changes no verdict and no verify status.
 *
 * Part 1, pace: the live instabuy against the median 1h instabuy for this local hour over the prior week.
 * Part 2, zone: where the price sits against the live price and the 2h band, with the owner's own 24h completion
 *   rate for first offers placed there (`zoneRead` of pricecard-cache.mjs), and the rate one zone shallower.
 * Part 3, reach: how many of the last seven days reached a level, beside how often the level reached on that many
 *   days was reached over the next three, in the same state (quiet / after a run-up / after a fall). A list price
 *   sits at or under that level, so the rate is a floor.
 * The thresholds and rates are open measurements of 2026-12-07; the scripts are `pipeline/experiments/svx-*.mjs`:
 * pace `svx-own-pace-held` and `svx-pace-gap-outcomes`; reach `svx-forward-reach` (era 2, the index-adjusted
 * two-day change); run-up `svx-runup-giveback`; weekday `svx-weekday-by-date`. Each has a `provisional.json`
 * entry.
 * Part 4, run-up: yesterday's level against the level two days before, net of the class index (classindex.mjs),
 *   printed past the class line. Without a fresh index the change is raw and the line says so.
 * Part 5, weekday: for items from 10m, on how many era-2 dates the class sat above or under its own week on this
 *   local weekday (clustered by date). Two weekdays qualify. */

import { classOf, median, dayKey, indexChange, BIG_GP } from '../market/classindex.mjs';
import { levelDepth } from '../market/levelvol.mjs';

export { classOf };
const DAY = 86400, HOUR = 3600;
export const PACE_FRESH_MIN = 60;          // a print older than this is not a pace read
export const PACE_MIN_SAMPLE = 4;          // same-hour buckets needed for a usual
export const PACE_BUY_OVER = 0.04;         // buy side: above this the pitched ask was reached less often, and the buys earned more
export const PACE_HELD_UNDER = 0.01;       // held side: such lots returned less than on-pace ones
export const PACE_HELD_MIN_H = 2, PACE_HELD_MAX_H = 12;   // the record was read two and six hours after the buy
export const RUN_LINE = { big: 0.03, mid: 0.08, churn: 0.08 }, QUIET = 0.01;
/* Share of the next three days that reached a level, by class, state and the level's trailing rung. */
export const FORWARD_REACH = {
  big: { quiet: { half: 0.39, most: 0.58, every: 0.69 }, runup: { half: 0.69, most: 0.83, every: 0.90 }, fall: { half: 0.14, most: 0.33, every: 0.53 } },
  mid: { quiet: { half: 0.41, most: 0.61, every: 0.71 }, runup: { half: 0.68, most: 0.85, every: 0.91 }, fall: { half: 0.20, most: 0.38, every: 0.58 } },
  churn: { quiet: { half: 0.51, most: 0.70, every: 0.80 }, runup: { half: 0.65, most: 0.81, every: 0.89 }, fall: { half: 0.36, most: 0.56, every: 0.72 } },
};
/* Local weekday (Sunday 0) → on how many of the era-2 dates the class's mean level sat above or under its own
 * week. Only cells whose date-clustered interval excludes zero; from 10m only. */
export const WEEKDAY_SIDE = { big: { 3: { dir: 'under', hit: 10, n: 10 }, 6: { dir: 'above', hit: 8, n: 9 } } };
const DAY_NAME = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], DAY_PLURAL = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];
const SPLIT = '12-05';   // the patience change the card's two groups straddle
const STATE_TEXT = { quiet: 'on quiet days', runup: 'after a run-up', fall: 'after a fall' };

const secOf = now => Math.floor(now.getTime() / 1000);

/* The live instabuy against this hour's usual. → null | { gap, usual, hour } | { stale, ageMin } */
export function paceGap({ series1h, live, liveAgeMin = null, now = new Date() }) {
  if (!(live > 0) || !series1h || !series1h.length) return null;
  if (liveAgeMin != null && liveAgeMin > PACE_FRESH_MIN) return { stale: true, ageMin: liveAgeMin };
  const t = secOf(now), hour = now.getHours();
  const same = series1h.filter(p => p.avgHighPrice > 0 && p.timestamp < t - 20 * HOUR && p.timestamp >= t - 7 * DAY - HOUR
    && new Date(p.timestamp * 1000).getHours() === hour).map(p => p.avgHighPrice);
  if (same.length < PACE_MIN_SAMPLE) return null;
  const usual = median(same);
  return { gap: live / usual - 1, usual, hour };
}

/* The seven local days before `now`, oldest first: the top and the median 1h instabuy of each, or null when a day
 * is missing or thin. */
function lastSevenDays(series1h, now) {
  const by = new Map();
  for (const p of series1h || []) {
    if (!(p.avgHighPrice > 0)) continue;
    const k = dayKey(p.timestamp);
    (by.get(k) ?? by.set(k, []).get(k)).push(p.avgHighPrice);
  }
  const out = [];
  for (let back = 7; back >= 1; back--) {
    const v = by.get(dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - back, 12).getTime() / 1000));
    if (!v || v.length < 8) return null;
    out.push({ top: Math.max(...v), level: median(v), key: dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - back, 12).getTime() / 1000) });
  }
  return out;
}

/* Yesterday's level against the level two days before it, net of the class index when one is given.
 * → null | { change, net, cls, line, state } — state runup / fall past the class line, quiet inside QUIET, else null. */
export function runUp({ series1h, price, index = null, now = new Date(), days = lastSevenDays(series1h, now) }) {
  const cls = classOf(price), line = RUN_LINE[cls] ?? null;
  if (!days || line == null) return null;
  const a = days[6], b = days[4];
  if (!(a.level > 0 && b.level > 0)) return null;
  const mkt = indexChange(index, cls, b.key, a.key), change = Math.log(a.level / b.level) - (mkt ?? 0);
  return { change, net: mkt != null, cls, line, state: change > line ? 'runup' : change < -line ? 'fall' : Math.abs(change) < QUIET ? 'quiet' : null };
}

/* How many of the last seven days reached `level`, and the measured forward rate for the state.
 * → null | { hit, n, rung, state, change, forward } — `forward` is null where nothing was measured. */
export function forwardReach({ series1h, level, price = null, index = null, now = new Date() }) {
  if (!(level > 0)) return null;
  const days = lastSevenDays(series1h, now);
  if (!days) return null;
  const hit = days.filter(d => d.top >= level).length;
  const rung = hit === 7 ? 'every' : hit >= 6 ? 'most' : hit >= 4 ? 'half' : null;
  const ru = runUp({ series1h, price: price ?? level, index, now, days }), state = ru ? ru.state : null;
  const forward = rung && state ? FORWARD_REACH[ru.cls][state][rung] : null;
  return { hit, n: 7, rung, state, change: ru ? ru.change : null, forward, most: days.map(d => d.top).sort((x, y) => x - y)[1] };
}

/* side 'held' (a lot, with `level` the ask it names: `own` when it is the owner's listed ask) or 'buy' (a bid, or
 * a pick when `level` is its ask and `be` its break-even).
 * `zone` is a `zoneRead`. `ownText` marks a live print that is the
 * owner's own offer, and `noRead` an unreliable quote: neither is a pace read. */
export function contextBlock({ side, level = null, own = false, be = null, zone = null, index = null, price = null, series1h, m5 = null, live, liveAgeMin = null, heldSince = null, ownText = null, noRead = null, now = new Date() }) {
  const raw = paceGap({ series1h, live, liveAgeMin, now });
  const pace = noRead ? { own: noRead } : ownText && raw && raw.gap < 0 ? { own: ownText } : raw;   // a lagging print that is the owner's own offer is no read
  let mark = null;
  if (pace && pace.gap != null) {
    const heldH = heldSince != null ? (secOf(now) - heldSince) / HOUR : null;
    if (side === 'held' && heldH != null && heldH >= PACE_HELD_MIN_H && heldH <= PACE_HELD_MAX_H && pace.gap < -PACE_HELD_UNDER) mark = 'under';
    if (side === 'buy' && pace.gap > PACE_BUY_OVER && classOf(price) === 'churn') mark = 'over';   // both halves hold under 100k only
  }
  const reach = level > 0 ? forwardReach({ series1h, level, price, index, now }) : null;
  const everyUnder = side === 'buy' && reach && be > 0 && price < BIG_GP && reach.most <= be ? { most: reach.most, be } : null;
  const run = runUp({ series1h, price: price ?? level, index, now });
  const cls = classOf(price ?? level), wd = WEEKDAY_SIDE[cls]?.[now.getDay()] ?? null;
  const depth = side === 'held' && reach && m5?.length ? levelDepth(m5, { side: 'ask', level, endSec: Math.floor(+now / 300000) * 300 }) : null;   // units on the 5m grain, as verify
  return { side, pace, mark, reach, level, own, zone, everyUnder, depth, run: run && run.state === 'runup' ? run : null,
    weekday: wd ? { day: now.getDay(), ...wd } : null };
}

const hh = h => String(h).padStart(2, '0') + 'h';
const pct = (v, d = 1) => (v >= 0 ? '+' : '−') + Math.abs(v * 100).toFixed(d) + '%';
const MARK_TEXT = {
  under: '⚠ pace (your lots still held under usual a few hours in returned less)',
  over: '(under 100k, picks pitched this far above usual reached their ask less often and earned more)',
};

/* A zoneRead as text: the owner's 24h completion rate for first offers placed in the zone (also the entry card's
 * declared-override line). */
export function zoneText(zone) {
  const what = zone.side === 'buy' ? 'bids' : 'asks', p = g => `${Math.round(g.rate * 100)}%`;
  let t = `zone ${zone.zone}`;
  if (zone.unavailable) t += ' (card unavailable)';
  else if (zone.cell && zone.cell.base) {
    t += `: ${p(zone.cell.base)} of your ${zone.cell.base.n} first ${what} placed there completed in 24h before ${SPLIT}`;
    if (zone.cell.recent) t += ` (${p(zone.cell.recent)} of ${zone.cell.recent.n} since)`;
    if (zone.shallower && zone.shallower.base) t += ` · ${zone.shallower.zone} ${p(zone.shallower.base)}`;
  }
  return t;
}

/* → one line, or null when no part has a read. */
export function formatContextBlock(block, { fmt = v => String(Math.round(v)) } = {}) {
  if (!block) return null;
  const bits = [], { side, pace, mark, reach, level, own, zone, run, weekday, everyUnder, depth } = block;
  if (pace && pace.own) bits.push(`pace n/a (${pace.own})`);
  else if (pace && pace.stale) bits.push(`pace n/a (live print ${Math.ceil(pace.ageMin)}m old)`);
  else if (pace && pace.gap != null) bits.push(`pace ${pct(pace.gap)} vs the ${hh(pace.hour)} usual ${fmt(pace.usual)}${mark ? ` ${MARK_TEXT[mark]}` : ''}`);
  if (reach) {
    let t = side === 'buy' ? `ask ${fmt(level)} reached on ${reach.hit} of the last ${reach.n} days` : `${own ? 'your ask' : 'list @'} ${fmt(level)} reached ${reach.hit}/${reach.n} days`;
    if (depth?.fading && reach.hit >= reach.n - 1) t += ` but fading (units at or above it per day ${depth.perDay.map(fmt).join('→')})`;
    if (reach.forward != null) t += ` → ${STATE_TEXT[reach.state]} such a level was reached on ${Math.round(reach.forward * 100)}% or more of the next three days`;
    else if (reach.state === 'fall') t += ` (${STATE_TEXT[reach.state]}, ${pct(reach.change)} over two days)`;
    if (everyUnder) t += `; the level six of those days reached, ${fmt(everyUnder.most)}, is at or under break-even ${fmt(everyUnder.be)}`;
    bits.push(t);
  }
  if (zone) bits.push(zoneText(zone));
  if (run) bits.push(`run-up ${pct(run.change)} over two days${run.net ? ' net of its class' : ' (raw: no class index)'}, past the ${Math.round(run.line * 100)}% line: since 9-30 such moves gave back about a tenth to a sixth over the next three days`);
  if (weekday) bits.push(`${DAY_NAME[weekday.day]}: items from 10m sat ${weekday.dir} their week's level on ${weekday.hit} of ${weekday.n} ${DAY_PLURAL[weekday.day]} since 9-30`);
  return bits.length ? `context: ${bits.join(' · ')}` : null;
}
