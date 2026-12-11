/* slotmerge.mjs — LS3 (PLAN-LIVE-STATE ruling 4): the open-offer view from both sources, per slot; the newer wins.
 * The Exchange Logger's newest row for a slot against the RuneLite properties file's save time. Where the file is
 * newer it states which offer rests there; the filled count and times stay the log's (cash and the book are built
 * from logged fills), and the file's count shows as `slotFilled`. Fixes the restart-blind wipe: a relog writes EMPTY
 * for every slot while the offers still rest, and the file, saved after, still lists them. A finished slot not yet
 * collected is `collect`; a file count above the log's (manual fills on the item since included) is `missed`
 * (bug 25: the logger stalled while logged in). `decided`: the slots where the file was newer.
 * Limits: the file is saved on a timer and by any plugin, so its age is not proof the slots changed: logged out, a
 * re-save carries the slots as of logout (a phone cancel since is invisible), hence `savedMs` in the footer. With
 * no slots for any account in the file nothing is merged (the account can't be told apart). PURE. */
import { offerQuarantined } from '../ignored.mjs';

const ep = r => Date.parse(r.date + 'T' + r.time);
const STATE = { buy: { active: 'BUYING', done: 'BOUGHT', cancelled: 'CANCELLED_BUY' }, sell: { active: 'SELLING', done: 'SOLD', cancelled: 'CANCELLED_SELL' } };
const same = (r, f) => r.item === f.itemId && r.offer === f.price && r.max === f.qty && r.state === STATE[f.side].active;
const sameEpisode = (r, f) => r.item === f.itemId && r.offer === f.price && r.max === f.qty && Object.values(STATE[f.side]).includes(r.state);
const ACTIVE = new Set(['BUYING', 'SELLING']);
/* The slot's current placement of f, newest first: back over EMPTY rows, stopping at another offer, at a terminal row
 * once an active row is in (an earlier identical placement), or where the count would rise going back. */
function episode(hist, f) {
  const out = [];
  for (let i = hist.length - 1; i >= 0; i--) {
    const h = hist[i];
    if (h.r.state === 'EMPTY') continue;
    if (!sameEpisode(h.r, f)) break;
    if (out.length && ((!ACTIVE.has(h.r.state) && out.some(x => ACTIVE.has(x.r.state))) || (h.r.qty || 0) > (out[out.length - 1].r.qty || 0))) break;
    out.push(h);
  }
  return out;
}

/* mergeSlotOffers(active, rows, profile, { ignoredCfg }) -> { offers, collect, missed, dropped, decided, savedMs, merged }.
 * active: activeOffers(rows, ignoredCfg); profile: readLiveState().profile ({ mtimeMs, slots } or { err }). */
export function mergeSlotOffers(active, rows, profile, { ignoredCfg = null } = {}) {
  const none = { offers: active, collect: [], missed: [], dropped: [], decided: new Set(), savedMs: null, merged: false };
  if (!profile || profile.err || !Array.isArray(profile.slots) || !profile.slots.length || !Number.isFinite(profile.mtimeMs)) return none;
  const bySlot = new Map();
  rows.forEach((r, idx) => { const e = ep(r); if (Number.isFinite(e) && r.slot != null) (bySlot.get(r.slot) ?? bySlot.set(r.slot, []).get(r.slot)).push({ r, e, idx }); });
  for (const a of bySlot.values()) a.sort((x, y) => x.e - y.e || x.idx - y.idx);
  const file = new Map(profile.slots.map(s => [s.slot, s]));
  const logActive = new Map(active.map(o => [o.slot, o]));
  const slots = new Set([...file.keys(), ...logActive.keys(), ...[...bySlot.keys()].filter(k => k >= 0 && k < 8)]);
  const offers = [], collect = [], missed = [], dropped = [], decided = new Set();
  const manualLeft = new Map(rows.filter(r => r.slot >= 8 && (r.state === 'BOUGHT' || r.state === 'SOLD') && Number.isFinite(ep(r))).map(r => [r, r.qty || 0]));
  for (const slot of [...slots].sort((a, b) => a - b)) {
    const hist = bySlot.get(slot) || [], lastE = hist.length ? hist[hist.length - 1].e : -Infinity;
    const f = file.get(slot), lo = logActive.get(slot);
    if (!(profile.mtimeMs >= lastE + 1000)) { if (lo) offers.push(lo); continue; }   // log rows are whole seconds: a same-second save may predate the row
    decided.add(slot);
    let blind = null;   // a restart-blind offer: the last real row before trailing EMPTYs, still active
    for (let i = hist.length - 1; !lo && i >= 0; i--) if (hist[i].r.state !== 'EMPTY') { if (hist[i].r.state === 'BUYING' || hist[i].r.state === 'SELLING') blind = { ...hist[i].r, ts: hist[i].e }; break; }
    if (blind && ignoredCfg && offerQuarantined(ignoredCfg, blind.item, blind.offer)) blind = null;
    const gone = lo || (blind && !(f && same(blind, f)) ? blind : null);
    if (!f) { if (gone) dropped.push({ ...gone, why: 'empty in RuneLite' }); continue; }
    const quarantined = ignoredCfg && offerQuarantined(ignoredCfg, f.itemId, f.price);
    if (gone && !same(gone, f)) dropped.push({ ...gone, why: 'RuneLite shows a different offer' });
    let ep0 = episode(hist, f);
    if (ep0.length && !ACTIVE.has(ep0[0].r.state) && f.phase === 'active') ep0 = [];   // re-placed since the log's terminal row
    const act = ep0.filter(h => ACTIVE.has(h.r.state));
    const logQty = ep0.length ? ep0[0].r.qty || 0 : 0, fromMs = ep0.length ? ep0[0].e : null;
    let manualQty = 0;
    for (const [r, left] of manualLeft) {
      if (manualQty >= f.filled - logQty) break;
      if (r.item !== f.itemId || r.state !== STATE[f.side].done || !(f.side === 'sell' ? r.offer >= f.price : r.offer <= f.price) || !(ep(r) >= (fromMs ?? -Infinity)) || !(left > 0)) continue;
      const take = Math.min(left, f.filled - logQty - manualQty); manualQty += take; manualLeft.set(r, left - take);
    }
    if (f.filled > logQty + manualQty) missed.push({ slot, side: f.side, item: f.itemId, price: f.price, qty: f.filled - logQty - manualQty, logged: logQty + manualQty,
      filled: f.filled, max: f.qty, active: f.phase === 'active', fromMs, toMs: profile.mtimeMs, quarantined: !!quarantined });
    if (f.phase !== 'active') { collect.push({ slot, side: f.side, state: f.state, item: f.itemId, price: f.price, filled: f.filled, max: f.qty, quarantined: !!quarantined }); continue; }
    if (quarantined) continue;
    if (lo && same(lo, f)) { offers.push(f.filled > lo.qty ? { ...lo, slotFilled: f.filled } : lo); continue; }
    offers.push({ slot, state: STATE[f.side].active, item: f.itemId, offer: f.price, max: f.qty, qty: logQty, slotFilled: f.filled,
      ts: act.length ? act[0].e : profile.mtimeMs, placedTs: act.length ? act[act.length - 1].e : null, source: 'slots' });
  }
  return { offers: offers.sort((a, b) => a.slot - b.slot), collect, missed, dropped, decided, savedMs: profile.mtimeMs, merged: true };
}

const hm = ms => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
/* slotViewLines(view, nameFor, fmt) -> footer lines for what the slot file settled and the log did not. */
export function slotViewLines(view, nameFor, fmt) {
  if (!view || !view.merged) return [];
  const name = id => nameFor(id) || '#' + id, out = [];
  for (const o of view.offers) if (o.source) out.push(`slot ${o.slot}: ${name(o.item)} ${o.state === 'BUYING' ? 'bid' : 'ask'} ${o.slotFilled}/${o.max} @ ${fmt(o.offer)} read from RuneLite's slot file saved ${hm(view.savedMs)} (the log lost it)`);
  for (const c of view.collect) out.push(`slot ${c.slot}: ${name(c.item)} ${c.state} ${c.filled}/${c.max} @ ${fmt(c.price)}: finished, collect it (the slot stays taken until you do)`);
  for (const d of view.dropped) out.push(`slot ${d.slot}: the log's ${name(d.item)} @ ${fmt(d.offer)} is ${d.why === 'empty in RuneLite' ? 'not in' : 'replaced in'} RuneLite's newer slot file: cancelled or collected while the log was blind?`);
  for (const m of view.missed) if (!m.quarantined) out.push(`slot ${m.slot}: ${name(m.item)}: RuneLite shows ${m.filled}/${m.max} filled, the log ${m.logged}; relog first (a relog re-emits the count); if it stays, a fill the log missed: add-manual-fill.mjs --item "${name(m.item)}" --type ${m.side} --qty ${m.qty} --price <gp; your price ${fmt(m.price)} or better> --time <${m.fromMs ? 'between ' + hm(m.fromMs) + ' and ' : 'by '}${hm(m.toMs)}>`);
  return out;
}

/* placedAcrossWipes(rows, offer) -> epoch ms the log first shows this placement, walking back over relog EMPTY sweeps
 * (activeOffers' placedTs restarts at each wipe); null when the log has no row for it. offer: an activeOffers row. */
export function placedAcrossWipes(rows, o) {
  const hist = rows.filter(r => r.slot === o.slot).map((r, idx) => ({ r, e: ep(r), idx })).filter(h => Number.isFinite(h.e)).sort((x, y) => x.e - y.e || x.idx - y.idx);
  const act = episode(hist, { itemId: o.item, price: o.offer, qty: o.max, side: o.state === 'BUYING' ? 'buy' : 'sell' }).filter(h => ACTIVE.has(h.r.state));
  return act.length ? act[act.length - 1].e : null;
}
