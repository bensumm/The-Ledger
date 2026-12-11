/**
 * tick.mjs — run-loop's glue around pace(): book + the watch pass's `pace` block + loop-state.json
 * -> pace() input, the next state, and the printed lines. Pure (no fs, no clock): run-loop.mjs owns
 * the I/O. A missing or pre-pace state file is a fresh start. Recommends only; never schedules.
 */
import { pace, loopPresumedDead } from './pace.mjs';
import { offerVerdict } from '../../../js/quotecore.js';
import { classifyBid } from '../capital/derive-cash-tiers.mjs';

const num = v => (Number.isFinite(v) ? v : null);
const NOISE_OFFER_GP = 100_000;   // = watch-positions.mjs NOISE_OFFER_GP: an offer the watch pass ignores
const live = o => o && ((o.qty || 0) - (o.filled || 0)) > 0 && (o.qty || 0) * (o.price || 0) >= NOISE_OFFER_GP;
const offerKey = o => [o.slot, o.side, o.itemId, o.price, o.placedTs].join('|');

/** { offerKey: filled } for every live offer in an offers.json `offers` array. */
export function offerFills(offers) {
  const out = {};
  for (const o of (Array.isArray(offers) ? offers : []).filter(live)) out[offerKey(o)] = o.filled || 0;
  return out;
}

const stillMuted = (state, keys) => state.muted === true
  && !Object.keys(keys).some(k => !(Array.isArray(state.mutedKeys) ? state.mutedKeys : []).includes(k));

/**
 * watchPaceBlock — the `pace` block watch-positions.mjs writes into last-report/watch.json: its own
 * post-filter counts plus each offer's verdict and deep|committed placement, off rows it already
 * has. `bids` are confirmed resting bids; `others` (asks, restart-blind suspects) carry no verdict
 * and so read committed. Offers are exchange-log rows { state, item, qty: filled, max, offer }.
 */
export function watchPaceBlock({ items = [], lots = 0, alerts = 0, alertKeys = [], cadence = null, bids = [], others = [] }) {
  const side = o => (o.state === 'BUYING' ? 'buy' : 'sell');
  return {
    lots, alerts, alertKeys, classCadenceMin: num(cadence),
    offers: [
      ...others.map(o => ({ side: side(o), qty: o.max, filled: o.qty, verdict: null, placement: null })),
      ...bids.map(o => {
        const it = items.find(x => x.id === o.item);
        return { side: 'buy', qty: o.max, filled: o.qty,
          verdict: it ? offerVerdict(it.row, o.offer, it._bidPathCtx) : null,
          placement: it ? classifyBid(o.offer, { live: it.row?.quickBuy ?? null, bandLow: it.row?.band?.lo ?? null }) : null };
      }),
    ],
  };
}

/**
 * paceTick — one tick's pacing decision.
 *   book    { open, closed, awaitingRebuy, offers } — positions.json counts + offers.json offers
 *   watch   the `pace` block of a watch.json written since the loop's last watch pass, else null
 *           (null falls back to the raw book: every offer reads committed, the fast side)
 *   dueMin  minutes to the next due action, null when --watch and --scan are both off
 *   capMin  the faster of --watch/--scan; `slower` flags a tier wake beyond it
 *   restart the CLI flags the STOP line echoes
 *   watchMissed  a watch pass was expected but left no fresh block: an ACTIVE loop holds ACTIVE (HOLD_MAX ticks)
 * -> { state, rec, line, slower, log }; rec.nextWakeMin is the wake actually recommended (tier wake,
 *    never sooner than the next due action). `log` is the row run-loop appends to loop-ticks.jsonl:
 *    what this tick found, for scoring the placeholder cadences later.
 */
export const HOLD_MAX = 2;
export const ALERT_MEMORY_MS = 6 * 3600_000;
export function paceTick({ state = {}, book, watch = null, watchMissed = false, now, dueMin = null, capMin = null, scanMin = null, restart = '' }) {
  const prior = state.recommend && typeof state.recommend === 'object' ? state.recommend : null;
  const dead = loopPresumedDead(prior, now);
  const keys = offerFills(book.offers);
  // a restarted loop takes the book as its baseline; only a running one diffs against the last tick
  const prev = !dead && state.lastOfferKeys && typeof state.lastOfferKeys === 'object' ? state.lastOfferKeys : null;
  const delta = (cur, last) => (dead || num(last) == null ? 0 : Math.max(0, cur - last));
  const fresh = prev ? Object.keys(keys).filter(k => !(k in prev)).length : 0;
  const partial = prev ? Object.keys(keys).filter(k => k in prev && keys[k] > prev[k]).length : 0;

  const alertKeys = watch && Array.isArray(watch.alertKeys) ? watch.alertKeys : null;
  const alertsFresh = prior && !prior.stop && Number.isFinite(Number(prior.at)) && now - prior.at <= ALERT_MEMORY_MS;
  const lastAlerts = alertsFresh && Array.isArray(state.lastAlertKeys) ? state.lastAlertKeys : [];
  const newAlerts = alertKeys ? alertKeys.filter(k => !lastAlerts.includes(k)).length : (watch ? watch.alerts : 0);
  const hold = !watch && watchMissed && !dead && prior.tier === 'ACTIVE' && (num(state.heldTicks) ?? 0) < HOLD_MAX;
  const fills = delta(book.closed, state.lastClosedCount) + partial;
  const added = fresh + delta(book.open, state.lastOpenCount);
  const p = pace({
    lots: watch ? watch.lots : book.open,
    offers: watch ? watch.offers : (book.offers || []).filter(live).map(o => ({ side: o.side, qty: o.qty, filled: o.filled })),
    alerts: watch ? newAlerts : (hold ? 1 : 0),
    alertsKeyed: !!alertKeys,
    classCadenceMin: watch ? watch.classCadenceMin : null,
    fillsSince: fills,
    newExposure: added,
    awaitingRebuy: book.awaitingRebuy,
    prevTier: dead ? null : prior.tier,
    idleTicks: dead && !(prior && prior.stop) ? 0 : state.idleTicks,
    scanMin: scanMin ?? undefined,
  });

  const wake = p.stop ? null : Math.max(p.nextWakeMin, num(dueMin) ?? 0);
  const slower = !p.stop && num(capMin) != null && p.nextWakeMin > capMin;
  const muted = stillMuted(state, keys);
  const rec = { tier: p.tier, nextWakeMin: wake, stop: p.stop, startable: p.startable, reasons: p.reasons, at: now };
  const next = { ...state, recommend: rec, idleTicks: p.idleTicks, lastClosedCount: book.closed,
    lastOpenCount: book.open, lastOfferKeys: keys, lastAlertKeys: alertKeys ?? (watch ? [] : lastAlerts), muted, heldTicks: hold ? (num(state.heldTicks) ?? 0) + 1 : 0 };
  if (!muted) delete next.mutedKeys;

  const why = (hold ? ['no fresh watch read, holding ACTIVE'] : p.reasons).join('; ');
  const flag = muted ? ' · auto-start MUTED' : (state.muted === true ? ' · un-muted: new offer' : '');
  const line = p.stop
    ? `# pace: IDLE → STOP the loop (${why}). Restart: /loop node pipeline/commands/run-loop.mjs${restart ? ' ' + restart : ''}${flag}`
    : `# pace: ${p.tier} → next wake ~${wake}m (${why}${wake > p.nextWakeMin ? `; tier ${p.nextWakeMin}m, next work due in ${wake}m` : ''}) · tighten on: fill / new offer / alert${flag}`;
  const log = { at: now, tier: p.tier, wakeMin: wake, sinceMin: prior && num(Number(prior.at)) != null ? Math.round((now - prior.at) / 60000) : null,
    fills, fresh: added, alerts: watch ? watch.alerts : null, newAlerts: watch ? newAlerts : null, alertKeys, held: hold };
  return { state: next, rec, line, slower, log };
}

/** muteState — `--mute` snapshots the live offer keys; `--unmute` clears. A later tick or status
 *  check un-mutes on any offer key outside the snapshot (fresh exposure always wins). */
export function muteState(state = {}, offers, on) {
  const next = { ...state, muted: !!on };
  if (on) next.mutedKeys = Object.keys(offerFills(offers)); else delete next.mutedKeys;
  return next;
}

/** loopStatus — the auto-start check: start ⇔ presumed dead AND not muted AND exposure on the book. */
export function loopStatus({ state = {}, book, now }) {
  const rec = state.recommend && typeof state.recommend === 'object' ? state.recommend : null;
  const dead = loopPresumedDead(rec, now);
  const keys = offerFills(book.offers);
  const offers = Object.keys(keys).length;
  const muted = stillMuted(state, keys);
  // a tick already judged this exact book not worth a loop (incidental lots the watch pass drops)
  const judged = rec && rec.startable === false && book.open === state.lastOpenCount && book.closed === state.lastClosedCount
    && Object.keys(keys).every(k => k in (state.lastOfferKeys || {}));
  const startable = (book.open > 0 || offers > 0) && !judged;
  const start = dead && !muted && startable;
  const when = !rec ? 'no record' : `${rec.stop ? 'stopped itself, ' : ''}last tick ${Math.max(0, Math.round((now - rec.at) / 60000))}m ago at ${rec.tier}`;
  const line = `# loop: ${dead ? 'presumed DEAD' : 'RUNNING'} (${when})`
    + ` · ${muted ? 'MUTED' : 'armed'} · book ${startable ? `${book.open} lot${book.open === 1 ? '' : 's'}, ${offers} offer${offers === 1 ? '' : 's'}` : 'empty'}`
    + ` → ${start ? 'START: run one tick now, then /loop at its # pace: wake' : 'leave it'}`;
  return { dead, muted, startable, start, line };
}
