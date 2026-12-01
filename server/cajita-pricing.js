export const COUPON_CENTS=500;
export const MAX_COUPONS=3;
export const SHIPPING_CENTS=1540;

const launchEndsOn='2026-12-31';
const cutoff=Date.parse('2027-01-01T00:00:00+01:00');
const launchPrice=5000;
const standardPrice=6000;

export function cajitaOffer(at=Date.now()){
 const launch=at<cutoff;
 return {price:launch?launchPrice:standardPrice,launch,launchEndsOn,standardPrice,
  shipping:SHIPPING_CENTS,coupon:COUPON_CENTS,maxCoupons:MAX_COUPONS};
}

export const cajitaPrice=at=>cajitaOffer(at).price;
