// All queries using this predicate must alias referral_coupons as c.
export const availableCoupon=`c.redeemed_at IS NULL
 AND NOT EXISTS(SELECT 1 FROM cajita_reservations r WHERE r.coupon_id=c.coupon_id)
 AND NOT EXISTS(SELECT 1 FROM referral_coupon_state s
  WHERE s.coupon_id=c.coupon_id AND s.expires_at<=unixepoch()*1000)`;
