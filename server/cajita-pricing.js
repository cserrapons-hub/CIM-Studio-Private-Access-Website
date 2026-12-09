export const COUPON_CENTS=700;
export const MAX_COUPONS=3;
export const MAX_REFERRAL_REWARDS=MAX_COUPONS-1;
export const SHIPPING_CENTS=1040;
export const cajitaProductName=language=>({
 ca:'Set de dues tasses de tallat',
 es:'Set de dos tazas de cortado',
 en:'Set of two cortado cups',
})[language]??'Set de dos tazas de cortado';

const launchEndsOn='2026-12-31';
const cutoff=Date.parse('2027-01-01T00:00:00+01:00');
const launchPrice=5800;
const standardPrice=7000;

const madridDay=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Madrid',dateStyle:'short'});

export function pickupWindow(at=Date.now()){
 const day=madridDay.format(at);
 if(day<'2026-12-01'||day>'2026-12-31')return null;
 return (day<='2026-12-16'?'24 de diciembre de 2026':'4 de enero de 2027')+', de 15:00 a 18:00 h';
}

export function cajitaOffer(at=Date.now()){
 const launch=at<cutoff;
 return {price:launch?launchPrice:standardPrice,launch,launchEndsOn,standardPrice,
  shipping:SHIPPING_CENTS,pickupWindow:pickupWindow(at),coupon:COUPON_CENTS,maxCoupons:MAX_COUPONS};
}

// Orders and notices created before denomination tracking retain their original €5 units.
export const LEGACY_COUPON_CENTS=500;
export const orderDiscount=order=>order.discount_cents??order.coupon_count*LEGACY_COUPON_CENTS;

export const cajitaPrice=at=>cajitaOffer(at).price;
