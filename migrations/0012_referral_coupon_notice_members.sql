CREATE TABLE IF NOT EXISTS referral_coupon_notice_members (
  coupon_id TEXT PRIMARY KEY REFERENCES referral_coupons(coupon_id),
  notice_id TEXT NOT NULL REFERENCES referral_coupons(coupon_id)
);
CREATE INDEX IF NOT EXISTS idx_referral_coupon_notice_members_notice ON referral_coupon_notice_members(notice_id);
