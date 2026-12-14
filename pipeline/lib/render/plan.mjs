/* plan.mjs — planLines(): the action-ordered, one-line-per-lot plan `quote-items.mjs --positions` prints even in quiet
 * mode. PURE. A lot is { name, qty, be, display (heldDisplay's result or null), verdictText, listAt (heldListAt with the
 * verdict), live (instabuy), holdListAt (heldListAt without it, never under BE), tripwire, prev }; a frame lists display.frameExit.
 * Only a CUT/LIST/SELL word may print a price under break-even. A thesis-covered CUT/CLEAR keeps its raw word and
 * cause in the machinery parens (PLAN-BIG-TICKET ruling 7). A `lane` lot prints its Swing plan unless a frame governs. */
import { fmtP } from '../../../js/money-format.js';
import { frameListAt } from './emit.mjs';

const GROUPS = [/^CUT/, /^(LIST|SELL)/, /^(WATCH|NO[ -]|UNDERWATER|DIURNAL|SHOCK)/];
const WATCH = 2;
const groupOf = word => { const i = GROUPS.findIndex(r => r.test(word)); return i < 0 ? GROUPS.length : i; };
const headWord = t => String(t || '').split(/ @| \(| —| ·/)[0].trim() || 'HOLD';
const clip = s => s.length > 70 ? s.slice(0, 69) + '…' : s;

/** lotPrice(l) — the one list price for a lot: the plan line and the held-exit card both print it. */
export function lotPrice(l) {
  const d = l.display, frame = d?.mvDisplay?.synthetic && d.mvDisplay.kind === 'frame';
  if (l.lane && !frame) return l.lane.due ? (l.live ?? l.listAt) : l.lane.listAt;
  const exitWord = !frame && groupOf(headWord(d ? d.token : l.verdictText)) < WATCH;
  return exitWord ? l.listAt : frame ? frameListAt(d.frameExit, l.be, l.holdListAt) : l.listAt >= l.be ? l.listAt : l.holdListAt;
}

export function planLine(l) {
  const d = l.display, kind = d?.mvDisplay?.synthetic ? d.mvDisplay.kind : null;
  const frame = kind === 'frame', expired = kind === 'expired';
  const shown = headWord(d ? d.token : l.verdictText);
  if (l.lane && !frame) return lanePlanLine(l, shown);
  const token = shown;
  const overrode = frame && /^(CUT|LIST-TO-CLEAR)/.test(d.raw || '');
  const word = overrode ? 'HOLD (overrode cut)' : frame ? 'HOLD' : token;
  let g = frame ? GROUPS.length : groupOf(token);
  const arming = d?.arming && d.armedKey ? `${d.armedKey} arming` : null;
  if (expired || (arming && /^CUT/.test(d.armedKey))) g = Math.min(g, WATCH);
  const exitWord = !frame && groupOf(token) < WATCH;
  const price = lotPrice(l);
  const reason = expired ? 'plan expired — reassess' : overrode && l.tripwire != null ? `abort < ${fmtP(l.tripwire)} (machinery: ${d.raw}${d.cause ? ` ${d.cause}` : ''})`
    : frame ? '' : arming ?? (/\(([^)]*)\)/.exec(l.verdictText || '') || [])[1] ?? '';
  const cur = d?.state?.displayVerdict;
  const parts = [`${word} ${l.name} ×${l.qty}`, `list @ ${fmtP(price)} (BE ${fmtP(l.be)})`];
  if (reason) parts.push(clip(reason));
  if (l.prev != null && cur != null && l.prev !== cur) parts.push(`was ${l.prev}`);
  return { g, line: parts.join(' · ') };
}

function lanePlanLine(l, machinery) {
  const parts = [`${l.lane.word} ${l.name} ×${l.qty}`, `list @ ${fmtP(lotPrice(l))} (BE ${fmtP(l.be)})`, l.lane.detail];
  if (machinery !== 'HOLD') parts.push(clip(`machinery: ${machinery}`));
  return { g: l.lane.due ? 0 : GROUPS.length, line: parts.join(' · ') };
}

export function planLines(lots) {
  if (!lots || !lots.length) return ['no held lots'];
  return lots.map((l, i) => ({ i, ...planLine(l) })).sort((a, b) => a.g - b.g || a.i - b.i).map(r => r.line);
}
