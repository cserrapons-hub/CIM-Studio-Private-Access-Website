CREATE TABLE cajita_refunds (
  refund_id TEXT PRIMARY KEY,
  stripe_payment TEXT NOT NULL,
  origin TEXT NOT NULL,
  live INTEGER NOT NULL CHECK(live IN (0,1)),
  order_id TEXT REFERENCES cajita_orders(id),
  amount INTEGER CHECK(amount>0),
  refunded_at INTEGER,
  next_attempt INTEGER NOT NULL DEFAULT 0,
  attempts INTEGER NOT NULL DEFAULT 0,
  delivered_at INTEGER,
  last_error TEXT
);
CREATE INDEX idx_cajita_refunds_due ON cajita_refunds(origin,live,delivered_at,next_attempt);
CREATE INDEX idx_cajita_refunds_order ON cajita_refunds(order_id);

CREATE VIEW cajita_order_economics AS
SELECT o.id AS order_id,o.subtotal+o.shipping AS captured,
       COALESCE(r.refunded,0) AS refunded,o.subtotal+o.shipping-COALESCE(r.refunded,0) AS net_paid,
       CASE WHEN r.refunded=o.subtotal+o.shipping THEN 'refunded'
            WHEN r.refunded>0 THEN 'partially_refunded' ELSE 'paid' END AS payment_state
FROM cajita_orders o LEFT JOIN (
  SELECT order_id,SUM(amount) AS refunded FROM cajita_refunds WHERE amount IS NOT NULL GROUP BY order_id
) r ON r.order_id=o.id
WHERE o.state='paid';
