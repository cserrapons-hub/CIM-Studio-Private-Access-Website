ALTER TABLE cajita_orders ADD COLUMN quantity INTEGER NOT NULL DEFAULT 1 CHECK(quantity BETWEEN 1 AND 9999);
ALTER TABLE cajita_orders ADD COLUMN order_coupon_count INTEGER NOT NULL DEFAULT 0 CHECK(order_coupon_count BETWEEN 0 AND 3 * quantity);
UPDATE cajita_orders SET order_coupon_count = coupon_count;
ALTER TABLE cajita_orders DROP COLUMN coupon_count;
ALTER TABLE cajita_orders RENAME COLUMN order_coupon_count TO coupon_count;
ALTER TABLE cajita_orders ADD COLUMN language TEXT NOT NULL DEFAULT 'es' CHECK(language IN ('ca','es','en'));
