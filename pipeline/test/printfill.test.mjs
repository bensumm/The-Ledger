/* printfill.test.mjs — finding B: a print past (or, with a silent log, at) a resting offer's price. */
import assert from 'node:assert/strict';
import { printAtOffer, printAtOfferNote } from '../lib/live/printfill.mjs';

let pass = 0;
const ok = (name, fn) => { fn(); pass++; console.log('  ✓ ' + name); };
console.log('printfill (finding B):');

const T0 = Date.UTC(2026, 11, 10, 2, 0) / 1000;               // offer's last log row
const bucket = (minAfter, hi, hv = 1, lo = 0, lv = 0) => ({ timestamp: T0 + minAfter * 60, avgHighPrice: hi, highPriceVolume: hv, avgLowPrice: lo, lowPriceVolume: lv });
const now = (T0 + 600 * 60) * 1000, since = T0 * 1000;
const fmt = n => n.toLocaleString('en-US');

ok('12-10 Masori night: rung prints then one past the top rung -> past', () => {
  const ts = [bucket(60, 56_489_995), bucket(120, 56_789_999), bucket(180, 56_899_000), bucket(240, 56_903_209)];
  const f = printAtOffer({ side: 'sell', price: 56_899_000, sinceMs: since }, ts, null, { nowMs: now, logLastMs: since });
  assert.equal(f.kind, 'past'); assert.equal(f.px, 56_903_209);
  assert.equal(printAtOffer({ side: 'sell', price: 56_489_995, sinceMs: since }, ts, null, { nowMs: now, logLastMs: since }).kind, 'past');
});

ok('a print at or past the price counts only when the whole log is silent since it', () => {
  for (const px of [7_745, 7_800]) {
    const ts = [bucket(60, px)];
    assert.ok(printAtOffer({ side: 'sell', price: 7_745, sinceMs: since }, ts, null, { nowMs: now, logLastMs: since }));
    assert.equal(printAtOffer({ side: 'sell', price: 7_745, sinceMs: since }, ts, null, { nowMs: now, logLastMs: since + 90 * 60e3 }), null);
  }
});

ok('a bid at its 4h buy limit rests but cannot fill -> nothing (Blood rune 25,000/50,000 at limit 25k)', () => {
  const ts = [bucket(60, 0, 0, 331, 1)];
  assert.equal(printAtOffer({ side: 'buy', price: 332, sinceMs: since }, ts, null, { nowMs: now, logLastMs: since, limitLeft: 0 }), null);
  assert.equal(printAtOffer({ side: 'buy', price: 332, sinceMs: since }, ts, null, { nowMs: now, logLastMs: since, limitLeft: 5 }).kind, 'past');
});

ok('under the ask, before the last row, inside the grace, or no volume: nothing', () => {
  const o = { side: 'sell', price: 7_745, sinceMs: since };
  assert.equal(printAtOffer(o, [bucket(60, 7_700)], null, { nowMs: now, logLastMs: 0 }), null);
  assert.equal(printAtOffer(o, [bucket(-30, 7_800)], null, { nowMs: now, logLastMs: 0 }), null);
  assert.equal(printAtOffer(o, [bucket(596, 7_800)], null, { nowMs: now, logLastMs: 0 }), null);
  assert.equal(printAtOffer(o, [bucket(60, 7_800, 0)], null, { nowMs: now, logLastMs: 0 }), null);
});

ok('bid mirror: an instasell under the bid -> past; instabuy prints ignored', () => {
  const ts = [bucket(60, 40, 5, 53_400_000, 1)];
  assert.equal(printAtOffer({ side: 'buy', price: 53_555_555, sinceMs: since }, ts, null, { nowMs: now, logLastMs: since }).kind, 'past');
  assert.equal(printAtOffer({ side: 'buy', price: 53_000_000, sinceMs: since }, ts, null, { nowMs: now, logLastMs: since }), null);
});

ok('the /latest print counts when old enough', () => {
  const latest = { high: 7_800, highTime: T0 + 300 * 60, low: 7_600, lowTime: T0 + 300 * 60 };
  assert.equal(printAtOffer({ side: 'sell', price: 7_745, sinceMs: since }, [], latest, { nowMs: now, logLastMs: since }).px, 7_800);
});

ok('note: a multi-unit offer says some or all with the log count', () => {
  const f = { kind: 'past', ts: now - 3600e3, px: 7_800 };
  assert.match(printAtOfferNote(f, { side: 'sell', price: 7_689, filled: 100, max: 5_000 }, fmt), /likely filling \(some or all; the log shows 100\/5000\): an instabuy printed 7,800/);
  assert.match(printAtOfferNote({ ...f, kind: 'at' }, { side: 'buy', price: 53_555_555, filled: 0, max: 1 }, fmt), /^bid @ 53,555,555: likely filled: an instasell printed at your price/);
});

ok('a lost slot (restart-blind or from the slot file): no silence gate, and the note says so', () => {
  const ts = [bucket(60, 56_903_209)];
  const f = printAtOffer({ side: 'sell', price: 56_489_995, sinceMs: since }, ts, null, { nowMs: now, logLastMs: -Infinity });
  assert.equal(f.kind, 'past');
  assert.match(printAtOfferNote(f, { side: 'sell', price: 56_489_995, filled: 0, max: 1, blind: true }, fmt), /past your price, and the log lost this slot$/);
});

console.log(`printfill: ${pass} passed`);
