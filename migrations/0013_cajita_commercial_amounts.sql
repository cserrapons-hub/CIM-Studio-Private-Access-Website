-- Existing coupons keep their issued denomination. Existing orders keep their historical subtotal.
ALTER TABLE referral_coupons ADD COLUMN value_cents INTEGER NOT NULL DEFAULT 500 CHECK(value_cents > 0);
ALTER TABLE cajita_orders ADD COLUMN discount_cents INTEGER CHECK(discount_cents >= 0);
ALTER TABLE referral_coupon_state ADD COLUMN notice_cents INTEGER CHECK(notice_cents >= 0);
