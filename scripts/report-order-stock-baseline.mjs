import mysql from 'mysql2/promise';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

export async function stockBaseline(db) {
  const [rows] = await db.query(`SELECT p.id, p.name, p.active, p.stock_status, p.stock_quantity,
    COALESCE(SUM(CASE WHEN o.status IN ('CONFIRMED', 'AWAITING_PAYMENT', 'PAID') THEN i.quantity ELSE 0 END), 0) AS held_quantity,
    COALESCE(SUM(CASE WHEN o.status = 'REQUESTED' THEN i.quantity ELSE 0 END), 0) AS requested_quantity,
    COALESCE(SUM(CASE WHEN o.status = 'FULFILLED' THEN i.quantity ELSE 0 END), 0) AS fulfilled_quantity,
    COUNT(DISTINCT CASE WHEN o.status IN ('CONFIRMED', 'AWAITING_PAYMENT', 'PAID') THEN o.id END) AS held_orders
    FROM products p LEFT JOIN order_items i ON i.product_id = p.id
    LEFT JOIN orders o ON o.id = i.order_id
    GROUP BY p.id, p.name, p.active, p.stock_status, p.stock_quantity ORDER BY p.id`);
  return rows.map(row => {
    const onHand = row.stock_quantity == null ? null : Number(row.stock_quantity);
    const held = Number(row.held_quantity);
    return { productId: Number(row.id), name: row.name, active: Boolean(row.active), stockStatus: row.stock_status,
      onHand, held, available: onHand == null ? null : Math.max(0, onHand - held),
      overcommitted: onHand == null ? null : Math.max(0, held - onHand),
      requested: Number(row.requested_quantity), historicalFulfilled: Number(row.fulfilled_quantity), heldOrders: Number(row.held_orders) };
  });
}

export async function readOnlyStockBaseline(connection) {
  await connection.query('SET TRANSACTION READ ONLY');
  await connection.query('START TRANSACTION WITH CONSISTENT SNAPSHOT');
  try {
    const products = await stockBaseline(connection);
    await connection.commit();
    return products;
  } catch (error) {
    await connection.rollback();
    throw error;
  }
}

async function main() {
  const required = ['DB_HOST', 'DB_PORT', 'DB_NAME', 'DB_USER', 'DB_PASSWORD'];
  if (required.some(name => !process.env[name])) throw new Error('Set DB_HOST, DB_PORT, DB_NAME, DB_USER and DB_PASSWORD through the approved environment.');
  const connection = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT), database: process.env.DB_NAME,
    user: process.env.DB_USER, password: process.env.DB_PASSWORD, dateStrings: true });
  try {
    const products = await readOnlyStockBaseline(connection);
    console.log(JSON.stringify({ generatedAt: new Date().toISOString(), products,
      note: 'Database quantities cannot show whether staff manually adjusted stock for historical orders. Compare with a physical count before deploying holds.' }, null, 2));
  } finally { await connection.end(); }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  await main();
}
