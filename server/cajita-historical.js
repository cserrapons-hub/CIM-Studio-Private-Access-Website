import {COUPON_CENTS,MAX_COUPONS} from './cajita-pricing.js';
import {Rejection} from './forms.js';

export const HISTORICAL_DISCOUNT_CENTS=COUPON_CENTS*MAX_COUPONS;

export async function historicalOffer(env,token,launch){
 if(env.CAJITA_HISTORICAL_PROMOTION_ENABLED!=='true'||typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token))
  throw new Rejection('historical_unavailable',409);
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token));
 const accessHash=Array.from(new Uint8Array(bytes),byte=>byte.toString(16).padStart(2,'0')).join('');
 const grant=await env.FORMS_DB.prepare(`SELECT h.contact_id,h.stripe_customer_id,h.order_id,o.state,m.owner_hash
  FROM cajita_historical_offers h JOIN cajita_historical_members m USING(contact_id)
  LEFT JOIN cajita_orders o ON o.id=h.order_id WHERE h.access_hash=?`)
  .bind(accessHash).first();
 if(!grant)throw new Rejection('historical_unavailable',409);
 return {...grant,direct:launch&&(!grant.order_id||grant.state==='open')};
}

export function reserveHistoricalOffer(db,grant,{id,subtotal,shipping,live,origin,at,pickup,language}){
 return [
  db.prepare(`INSERT OR IGNORE INTO cajita_orders
   (id,coupon_count,subtotal,shipping,live,origin,created_at,discount_cents,pickup_window,quantity,language,historical_contact_id)
   SELECT ?,0,?,?,?,?,?,?,?,1,?,contact_id FROM cajita_historical_offers
   WHERE contact_id=? AND (order_id IS NULL OR order_id=?)`)
   .bind(id,subtotal,shipping,live,origin,at,HISTORICAL_DISCOUNT_CENTS,pickup,language,grant.contact_id,id),
  db.prepare(`UPDATE cajita_historical_offers SET order_id=? WHERE contact_id=? AND order_id IS NULL
   AND EXISTS(SELECT 1 FROM cajita_orders WHERE id=? AND historical_contact_id=? AND state='open')`)
   .bind(id,grant.contact_id,id,grant.contact_id),
 ];
}
