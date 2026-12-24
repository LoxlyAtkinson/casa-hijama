import { bad } from './api-utils.mjs';

export const orderStates = new Set(['REQUESTED', 'CONFIRMED', 'AWAITING_PAYMENT', 'PAID', 'FULFILLED', 'CANCELLED']);

const nextStates = {
  REQUESTED: new Set(['CONFIRMED', 'CANCELLED']),
  CONFIRMED: new Set(['AWAITING_PAYMENT', 'CANCELLED']),
  AWAITING_PAYMENT: new Set(['PAID', 'CANCELLED']),
  PAID: new Set(['FULFILLED']),
  FULFILLED: new Set(),
  CANCELLED: new Set(),
};

export function validateOrderTransition(fromStatus, toStatus, paymentEvidence, order = {}) {
  if (!orderStates.has(toStatus)) throw bad('Choose a valid order status.');
  if (fromStatus === toStatus) return null;
  if (!nextStates[fromStatus]?.has(toStatus)) throw bad(`Move the order from ${fromStatus.toLowerCase().replaceAll('_', ' ')} to its next step before choosing ${toStatus.toLowerCase().replaceAll('_', ' ')}.`);
  if (toStatus !== 'PAID') return null;

  const method = typeof paymentEvidence?.method === 'string' ? paymentEvidence.method.trim() : '';
  const reference = typeof paymentEvidence?.reference === 'string' ? paymentEvidence.reference.trim() : '';
  const amount = paymentEvidence?.amount;
  if (!['CARD_LINK', 'EFT', 'CASH', 'OTHER'].includes(method)) throw bad('Choose how the payment was received.');
  if (!/^[\p{L}\p{N}][\p{L}\p{N} ._\/-]{3,79}$/u.test(reference)) throw bad('Enter a payment reference of 4–80 characters.');
  if (typeof amount !== 'string' || !/^(?:[1-9]\d{0,6}|0)\.\d{2}$/.test(amount) || amount === '0.00') throw bad('Enter the amount received in rand with two decimal places.');
  if (order.hasUnknownPrices) throw bad('This order has an item without a recorded final price. Paid status is unavailable until that price can be set.');
  if (order.fulfillmentMethod === 'delivery') throw bad('Delivery needs a recorded final total before it can be marked paid. Arrange the delivery quote with the customer first.');
  const paidCents = Number(amount.replace('.', ''));
  if (Number.isSafeInteger(order.knownSubtotalCents) && paidCents !== order.knownSubtotalCents) throw bad('The recorded amount must match the item subtotal for collection. Check the payment before marking this order paid.');
  return { method, reference, amount };
}
