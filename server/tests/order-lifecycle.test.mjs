import test from 'node:test';
import assert from 'node:assert/strict';
import { validateOrderTransition } from '../order-lifecycle.mjs';

test('order status advances through review, payment and fulfilment', () => {
  assert.equal(validateOrderTransition('REQUESTED', 'CONFIRMED'), null);
  assert.equal(validateOrderTransition('CONFIRMED', 'AWAITING_PAYMENT'), null);
  assert.deepEqual(validateOrderTransition('AWAITING_PAYMENT', 'PAID', { method: 'EFT', amount: '450.00', reference: 'BANK-1234' }), {
    method: 'EFT', amount: '450.00', reference: 'BANK-1234',
  });
  assert.equal(validateOrderTransition('PAID', 'FULFILLED'), null);
  assert.equal(validateOrderTransition('REQUESTED', 'CANCELLED'), null);
});

test('paid cannot be asserted without a manual payment reference and amount', () => {
  assert.throws(() => validateOrderTransition('REQUESTED', 'PAID', { method: 'EFT', amount: '450.00', reference: 'BANK-1234' }), /next step/i);
  assert.throws(() => validateOrderTransition('AWAITING_PAYMENT', 'PAID'), /how the payment was received/i);
  assert.throws(() => validateOrderTransition('AWAITING_PAYMENT', 'PAID', { method: 'EFT', amount: '0.00', reference: 'BANK-1234' }), /amount received/i);
  assert.throws(() => validateOrderTransition('AWAITING_PAYMENT', 'PAID', { method: 'EFT', amount: '450.00', reference: 'bad' }), /payment reference/i);
  assert.throws(() => validateOrderTransition('AWAITING_PAYMENT', 'PAID', { method: 'EFT', amount: '100.00', reference: 'BANK-1234' }, { knownSubtotalCents: 45000, fulfillmentMethod: 'collection' }), /must match the item subtotal/i);
  assert.throws(() => validateOrderTransition('AWAITING_PAYMENT', 'PAID', { method: 'EFT', amount: '500.00', reference: 'BANK-1234' }, { knownSubtotalCents: 45000, fulfillmentMethod: 'collection' }), /must match the item subtotal/i);
  assert.throws(() => validateOrderTransition('AWAITING_PAYMENT', 'PAID', { method: 'EFT', amount: '450.00', reference: 'BANK-1234' }, { knownSubtotalCents: 45000, fulfillmentMethod: 'delivery' }), /recorded final total/i);
  assert.throws(() => validateOrderTransition('AWAITING_PAYMENT', 'PAID', { method: 'EFT', amount: '450.00', reference: 'BANK-1234' }, { hasUnknownPrices: true }), /without a recorded final price/i);
  assert.throws(() => validateOrderTransition('AWAITING_PAYMENT', 'PAID', { method: 'EFT', amount: 'Infinity', reference: 'BANK-1234' }), /amount received/i);
  assert.throws(() => validateOrderTransition('FULFILLED', 'CANCELLED'), /next step/i);
});
