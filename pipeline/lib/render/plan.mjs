/* plan.mjs — planLines(): the action-ordered, one-line-per-lot plan `quote-items.mjs --positions` prints even in quiet
 * mode. PURE. A lot is { name, qty, be, display (heldDisplay's result or null), verdictText, listAt (heldListAt with the
 * verdict), holdListAt (heldListAt without it, never under BE), firstAsk (levelvol.mjs, or null), tripwire, prev }; a frame lists display.frameExit.
 * Only a CUT/LIST/SELL word may print a price under break-even. A thesis-covered CUT/CLEAR keeps its raw word and
 * cause in the machinery parens (PLAN-BIG-TICKET ruling 7). A lot its exit card (`card`) puts on a Swing plan prints it. */
import { fmtP } from '../../../js/money-format.js';
import { frameListAt } from './emit.mjs';

const GROUPS = [/^CUT/, /^(LIST|SELL)/, /^(WATCH|NO[ -]|UNDERWATER|DIURNAL|SHOCK)/];
const WATCH = 2;
const groupOf = word => { const i = GROUPS.findIndex(r => r.test(word)); return i < 0 ? GROUPS.length : i; };
const headWord = t => String(t || '').split(/ @| \(| —| ·/)[0].trim() || 'HOLD';
const clip = s => s.length > 70 ? s.slice(0, 69) + '…' : s;

/** lotPrice(l) — the one list price for a lot: the plan line and the held-exit card both print it. A Swing plan, declared plan or exit word outranks firstAsk. */
export function lotPrice(l) {
  const d = l.display, frame = d?.mvDisplay?.synthetic && d.mvDisplay.kind === 'frame';
  if (l.card?.plan.playbook === 'swing') return l.card.plan.price;
  if (onFirstAsk(l)) return l.firstAsk;
  const exitWord = !frame && groupOf(headWord(d ? d.token : l.verdictText)) < WATCH;
  return exitWord ? l.listAt : frame ? frameListAt(d.frameExit, l.be, l.holdListAt) : l.listAt >= l.be ? l.listAt : l.holdListAt;
}

function onFirstAsk(l) {
  const d = l.display, frame = d?.mvDisplay?.synthetic && d.mvDisplay.kind === 'frame';
  return l.firstAsk != null && l.card?.plan.playbook !== 'swing' && !frame && groupOf(headWord(d ? d.token : l.verdictText)) >= WATCH;
}

export function planLine(l) {
  const d = l.display, kind = d?.mvDisplay?.synthetic ? d.mvDisplay.kind : null;
  const frame = kind === 'frame', expired = kind === 'expired';
  const shown = headWord(d ? d.token : l.verdictText);
  if (l.card?.plan.playbook === 'swing') return swingPlanLine(l, shown);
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
  if (onFirstAsk(l)) parts.push(`no ask seen: first ask at ${l.firstAsk > Math.ceil(l.be) ? 'what buyers usually pay' : 'break-even, buyers usually pay less'}`);
  if (l.prev != null && cur != null && l.prev !== cur) parts.push(`was ${l.prev}`);
  return { g, line: parts.join(' · ') };
}

function swingPlanLine(l, machinery) {
  const p = l.card.plan, parts = [`${p.word} ${l.name} ×${l.qty}`, `list @ ${fmtP(p.price)} (BE ${fmtP(l.be)})`, p.detail];
  if (machinery !== 'HOLD') parts.push(clip(`machinery: ${machinery}`));
  return { g: p.due ? 0 : GROUPS.length, line: parts.join(' · ') };
}

export function planLines(lots) {
  if (!lots || !lots.length) return ['no held lots'];
  return lots.map((l, i) => ({ i, ...planLine(l) })).sort((a, b) => a.g - b.g || a.i - b.i).map(r => r.line);
}
