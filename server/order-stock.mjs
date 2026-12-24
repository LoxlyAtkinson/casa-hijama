import { HttpError } from './api-utils.mjs';

const heldStatuses = "'CONFIRMED', 'AWAITING_PAYMENT', 'PAYMENT_REVIEW', 'PAID'";
export const reservedStockSql = `(SELECT COALESCE(SUM(held_item.quantity), 0)
  FROM order_items held_item JOIN orders held_order ON held_order.id = held_item.order_id
  WHERE held_item.product_id = p.id AND held_order.status IN (${heldStatuses}))`;

export async function reservedStock(db, ids) {
  if (!ids.length) return new Map();
  const [rows] = await db.query(`SELECT i.product_id, COALESCE(SUM(i.quantity), 0) AS reserved
    FROM order_items i JOIN orders o ON o.id = i.order_id
    WHERE i.product_id IN (${ids.map(() => '?').join(',')}) AND o.status IN (${heldStatuses})
    GROUP BY i.product_id`, ids);
  return new Map(rows.map(row => [Number(row.product_id), Number(row.reserved)]));
}

export function availableStock(product, reserved) {
  return product.stock_quantity == null ? null : Math.max(0, Number(product.stock_quantity) - (reserved || 0));
}

export async function lockOrderStock(connection, orderId) {
  const [items] = await connection.execute('SELECT product_id, product_name, quantity FROM order_items WHERE order_id = ? ORDER BY product_id FOR UPDATE', [orderId]);
  if (!items.length) throw new HttpError(409, 'ORDER_EMPTY', 'This order has no products to reserve.');
  const ids = items.map(item => item.product_id);
  const [products] = await connection.query(`SELECT id, name, stock_quantity, stock_status
    FROM products WHERE id IN (${ids.map(() => '?').join(',')}) ORDER BY id FOR UPDATE`, ids);
  if (products.length !== ids.length) throw new HttpError(409, 'PRODUCT_UNAVAILABLE', 'An order product no longer exists. Review the order before continuing.');
  return { items, products, reserved: await reservedStock(connection, ids) };
}

export function assertStockCanReserve({ items, products, reserved }) {
  const byId = new Map(products.map(product => [product.id, product]));
  for (const item of items) {
    const product = byId.get(item.product_id);
    // A product removed from the Shop after the order was placed can still be supplied.
    if (product.stock_status === 'unavailable' ||
        (availableStock(product, reserved.get(item.product_id)) ?? Infinity) < item.quantity) {
      throw new HttpError(409, 'PRODUCT_UNAVAILABLE', `${item.product_name} does not have enough available stock to confirm this order.`);
    }
  }
}

export async function fulfilReservedStock(connection, { items, products }) {
  const byId = new Map(products.map(product => [product.id, product]));
  for (const item of items) {
    const product = byId.get(item.product_id);
    if (product.stock_quantity == null) continue;
    const [result] = await connection.execute('UPDATE products SET stock_quantity = stock_quantity - ? WHERE id = ? AND stock_quantity >= ?', [item.quantity, item.product_id, item.quantity]);
    if (result.affectedRows !== 1) throw new HttpError(409, 'STOCK_RECONCILIATION_REQUIRED', `${item.product_name} has less on-hand stock than the held order. Reconcile stock before fulfilment.`);
  }
}
