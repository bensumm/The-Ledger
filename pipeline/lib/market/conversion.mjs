/* conversion.mjs — pure leg math for a conversion Ben chooses (PLAN-CONVERSIONS CNV1). No fetches, no fs.
 * A recipe is names only: `set` (one unit) and `pieces` (one each). pack = buy pieces, sell set; unpack = the reverse.
 * direction is which form is the input, not leg order: the Torva 12-05 reverse (set sold first) is direction pack.
 * prices: { [name]: { instabuy, instasell, frontierBid, frontierAsk, id? } }, gp per unit; `id` feeds isBond.
 * Tax goes through js/money-math.js only. taxSaved is a counterfactual and never enters legNet. */
import { tax, isBond } from '../../../js/money-math.js';

// @test-only: consumer is read-conversion.mjs (CNV2); drop this marker there.
export const RECIPES = Object.freeze({
  torva: { set: 'Torva armour set', pieces: ['Torva full helm', 'Torva platebody', 'Torva platelegs'] },
  inquisitor: { set: "Inquisitor's armour set", pieces: ["Inquisitor's great helm", "Inquisitor's hauberk", "Inquisitor's plateskirt"] },
});

const legNames = r => [r.set, ...r.pieces];
const bondLeg = (recipe, prices) => [recipe.set, ...recipe.pieces].some(n => isBond(prices?.[n]?.id));
const capped = p => tax(p) === tax(Number.MAX_SAFE_INTEGER);

// Throws on the first name the mapping cannot resolve; returns { [name]: id }.
// @test-only: consumer is read-conversion.mjs (CNV2); drop this marker there.
export function resolveRecipe(recipe, mapping) {
  const ids = {};
  for (const n of legNames(recipe)) {
    const hit = mapping.resolve(n);
    if (!hit || !(hit.id > 0)) throw new Error(`conversion recipe: "${n}" does not resolve in the item mapping`);
    ids[n] = hit.id;
  }
  return ids;
}

const BASIS = {
  instant: { buy: 'instabuy', sell: 'instasell' },
  liveEdge: { buy: 'instasell', sell: 'instabuy' },
  frontier: { buy: 'frontierBid', sell: 'frontierAsk' },
};

// Net gp per conversion after sell-side tax; null when any leg lacks its price.
// @test-only: consumer is read-conversion.mjs (CNV2); drop this marker there.
export function legNet(recipe, prices, { direction, basis }) {
  const field = BASIS[basis];
  if (!field) throw new Error(`legNet: unknown basis "${basis}"`);
  if (direction !== 'pack' && direction !== 'unpack') throw new Error(`legNet: unknown direction "${direction}"`);
  if (bondLeg(recipe, prices)) throw new Error('bond leg not modelled (retrade fee)');
  const [buyNames, sellNames] = direction === 'pack' ? [recipe.pieces, [recipe.set]] : [[recipe.set], recipe.pieces];
  const legs = [];
  for (const [side, names] of [['buy', buyNames], ['sell', sellNames]]) {
    for (const name of names) {
      const price = prices?.[name]?.[field[side]];
      if (!(price > 0)) return null;
      const t = side === 'sell' ? tax(price) : 0;
      legs.push({ name, side, price, tax: t, net: side === 'sell' ? price - t : -price });
    }
  }
  return { direction, basis, legs, net: legs.reduce((s, l) => s + l.net, 0) };
}

// Tax the set's cap saves against selling the pieces at their instasell; 0 when the set's tax is under the cap.
// @test-only: consumer is read-conversion.mjs (CNV2); drop this marker there.
export function taxSaved(recipe, prices, field = 'instasell') {
  const setP = prices?.[recipe.set]?.[field];
  if (!(setP > 0)) return null;
  if (bondLeg(recipe, prices)) throw new Error('bond leg not modelled (retrade fee)');
  if (!capped(setP)) return 0;
  let pieceTax = 0;
  for (const n of recipe.pieces) {
    const p = prices?.[n]?.[field];
    if (!(p > 0)) return null;
    pieceTax += tax(p);
  }
  return pieceTax - tax(setP);
}

// The most the unfilled input legs can cost together while the trade still nets >= 0.
// @test-only: consumer is read-conversion.mjs (CNV2); drop this marker there.
export function remainingCeiling(recipe, { saleNet, filled = [], direction = 'pack' }) {
  const inputs = direction === 'unpack' ? [recipe.set] : recipe.pieces;
  let spent = 0;
  const done = new Set();
  for (const f of filled) {
    if (!inputs.includes(f.name)) throw new Error(`remainingCeiling: "${f.name}" is not an input leg`);
    spent += f.price * (f.qty ?? 1);
    done.add(f.name);
  }
  return { ceiling: saleNet - spent, open: inputs.filter(n => !done.has(n)) };
}
