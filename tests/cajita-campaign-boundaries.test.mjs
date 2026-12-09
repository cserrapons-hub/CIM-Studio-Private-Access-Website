import test from 'node:test';
import assert from 'node:assert/strict';
import {cajitaOffer} from '../server/cajita-pricing.js';

test('the Mallorca campaign changes collection and pricing at local midnight', () => {
  const cases = [
    ['2026-12-16T22:59:59.999Z', 5800, '24 de diciembre de 2026'],
    ['2026-12-16T23:00:00.000Z', 5800, '4 de enero de 2027'],
    ['2026-12-31T22:59:59.999Z', 5800, '4 de enero de 2027'],
    ['2026-12-31T23:00:00.000Z', 7000, null],
  ];
  for (const [instant, price, pickupDay] of cases) {
    const offer = cajitaOffer(Date.parse(instant));
    assert.equal(offer.price, price, instant);
    assert.equal(offer.pickupWindow, pickupDay && pickupDay + ', de 15:00 a 18:00 h', instant);
    assert.equal(offer.shipping, 1040);
    assert.equal(offer.coupon, 700);
    assert.equal(offer.maxCoupons, 3);
  }
});
