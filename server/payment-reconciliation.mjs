import { bad, HttpError } from './api-utils.mjs';
import { recordAdminAudit } from './operations.mjs';
import { quoteExists } from './order-quotes.mjs';
import { advanceOrderNoticeVersion } from './order-notices.mjs';

function reference(value, label) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!/^[\p{L}\p{N}][\p{L}\p{N} ._\/-]{3,119}$/u.test(text)) throw bad(`${label} must be 4–120 characters.`);
  return text;
}

export async function reconcilePaymentReview(db, orderId, input, actor) {
  if (actor?.role !== 'SUPER_ADMIN') throw new HttpError(403, 'FORBIDDEN', 'Only a Super Admin can resolve an uncertain payment.');
  if (input?.acknowledgeProviderChecked !== true) throw bad('Check the provider record and confirm it matches this order before resolving it.');
  const providerStatus = input?.providerStatus;
  if (!['PAID', 'NO_CHARGE', 'REFUNDED'].includes(providerStatus)) throw bad('Choose the provider result you verified.');
  const providerReference = reference(input.providerReference, 'Provider or support reference');
  const refundReference = providerStatus === 'REFUNDED' ? reference(input.refundReference, 'Refund reference') : null;
  const amount = providerStatus === 'PAID' ? String(input.amount || '') : null;
  if (amount != null && !/^(?:[1-9]\d{0,6}|0)\.\d{2}$/.test(amount)) throw bad('Enter the verified amount in rand with two decimals.');

  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [[order]] = await connection.execute(`SELECT id,status,known_subtotal_cents,has_unknown_prices,fulfillment_method
      FROM orders WHERE id=? FOR UPDATE`, [orderId]);
    if (!order) throw new HttpError(404, 'NOT_FOUND', 'Order not found.');
    if (providerStatus === 'PAID' && await quoteExists(connection, orderId)) {
      throw new HttpError(409, 'QUOTED_PAYMENT_GATED', 'A quoted order cannot be marked paid against the original test amount.');
    }
    if (order.status !== 'PAYMENT_REVIEW') throw new HttpError(409, 'PAYMENT_REVIEW_CHANGED', 'This order is no longer waiting for provider reconciliation. Refresh it before acting.');
    const [[attempt]] = await connection.execute('SELECT id,state,amount_cents,checkout_id FROM payment_attempts WHERE order_id=? FOR UPDATE', [orderId]);
    if (!attempt || attempt.state !== 'EXCEPTION') throw new HttpError(409, 'PAYMENT_RECORD_MISSING', 'The held checkout record needs further review. No order change was made.');
    if (providerStatus === 'PAID') {
      const paidCents = Number(amount.replace('.', ''));
      if (Boolean(order.has_unknown_prices) || order.fulfillment_method !== 'collection'
        || paidCents !== Number(attempt.amount_cents) || paidCents !== Number(order.known_subtotal_cents)) {
        throw bad('The verified payment must match the frozen priced collection total.');
      }
    }
    if (providerStatus === 'NO_CHARGE') {
      const [[signedSuccess]] = await connection.execute(`SELECT COUNT(*) AS n FROM payment_events
        WHERE attempt_id=? AND event_type='payment.succeeded'`, [attempt.id]);
      if (Number(signedSuccess.n)) throw new HttpError(409, 'SIGNED_PAYMENT_EXISTS', 'A signed success event exists. Confirm a refund before cancelling this order.');
    }
    const nextStatus = providerStatus === 'PAID' ? 'PAID' : 'CANCELLED';
    await connection.execute('UPDATE orders SET status=?,payment_link=NULL WHERE id=?', [nextStatus, orderId]);
    await advanceOrderNoticeVersion(connection, orderId, 'PROVIDER_RECONCILED');
    await connection.execute(`UPDATE payment_attempts SET state=?,last_error_code='STAFF_RECONCILED_PROVIDER',redirect_url=NULL WHERE id=?`,
      [providerStatus === 'PAID' ? 'RECONCILED_PAID' : 'RECONCILED_CANCELLED', attempt.id]);
    await recordAdminAudit(connection, { actor, action: 'PAYMENT_REVIEW_RESOLVED', subjectType: 'ORDER', subjectId: orderId,
      details: { fromStatus: 'PAYMENT_REVIEW', toStatus: nextStatus, stockChange: nextStatus === 'CANCELLED' ? 'RELEASED' : 'HELD',
        payment: { verification: 'STAFF_RECONCILED_PROVIDER', providerStatus, providerReference,
          ...(refundReference ? { refundReference } : {}), ...(amount ? { amount } : {}), checkoutId: attempt.checkout_id } } });
    await connection.commit();
    return { id: orderId, status: nextStatus, providerStatus, verification: 'STAFF_RECONCILED_PROVIDER' };
  } catch (error) { await connection.rollback(); throw error; }
  finally { connection.release(); }
}
