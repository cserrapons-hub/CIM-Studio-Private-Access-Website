import {assertHistoricalProof} from './cajita-historical-verification.js';
import {drainCajitaRefunds,enqueueCajitaRefund} from './cajita-refunds.js';
import {json,readJson,hash,Rejection} from './forms.js';
import {ORIGIN,ownerForToken,throttle} from './referrals.js';
import {sendCajitaOrderEmails} from './cajita-mail.js';
import {drainCajitaOrders,enqueueCajitaOrder,productionSyncEnabled,sendCajitaCustomerConfirmation} from './cajita-production.js';
import {cajitaOffer,SHIPPING_CENTS,COUPON_CENTS,LEGACY_COUPON_CENTS,MAX_COUPONS,cajitaProductName} from './cajita-pricing.js';
import {availableCoupon} from './referral-coupon-availability.js';
import {historicalOffer,HISTORICAL_DISCOUNT_CENTS,reserveHistoricalOffer} from './cajita-historical.js';
export {cajitaPrice} from './cajita-pricing.js';

const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const STRIPE_API_VERSION='2026-11-18.endive';

function shippingDetails(raw){
 const postal=typeof raw?.postal_code==='string'?raw.postal_code.trim():'';
 const province=Number(postal.slice(0,2));
 if(raw?.country!=='ES'||!/^\d{5}$/.test(postal)||province<1||province>50||province===35||province===38)
  throw new Rejection('shipping_zone',422);
 const required=(value,max)=>{
  if(typeof value!=='string'||!value.trim()||value.trim().length>max||/[\x00-\x1f\x7f]/.test(value))
   throw new Rejection('shipping_address',422);
  return value.trim();
 };
 return {
  name:required(raw.name,100),
  address:{country:'ES',postal_code:postal,city:required(raw.city,100),line1:required(raw.line1,200)},
 };
}
const checkoutMode=(env,origin)=>{
 if(!env.FORMS_DB||!/^whsec_/.test(env.STRIPE_WEBHOOK_SECRET||'')||!(env.AUDIT_HASH_SECRET?.length>=32))return null;
 if(origin===ORIGIN){
  return env.CAJITA_LIVE_ENABLED==='true'&&env.CAJITA_LIVE_VERIFIED==='true'&&env.CAJITA_ORDER_EMAILS_ENABLED==='true'&&env.RESEND_API_KEY&&env.MAIL_FROM&&
   productionSyncEnabled(env,origin)?'live':null;
 }
 return origin!=='https://www.cimstudio.es'&&origin===env.CAJITA_TEST_ORIGIN&&env.CAJITA_TEST_ENABLED==='true'&&
  /^(sk|rk)_test_/.test(env.STRIPE_SECRET_KEY||'')?'test':null;
};

export async function handleCajita(request,env){
 try{
  const origin=new URL(request.url).origin;
  const mode=checkoutMode(env,origin);
  const at=Date.now(),offer=cajitaOffer(at),{price}=offer;
  if(request.method==='GET'){
   const historicalAccess=request.headers.get('X-Historical-Access');
   const referralAccess=request.headers.get('X-Referral-Access');
   if(historicalAccess||referralAccess){
    if(origin!==ORIGIN&&origin!==env.CAJITA_TEST_ORIGIN)throw new Rejection('origin',403);
   }
   const grant=historicalAccess?await historicalOffer(env,historicalAccess,offer.launch):null;
   let couponValues;
   if(!grant?.direct&&(grant||referralAccess)){
    const owner=grant?.owner_hash??await ownerForToken(env,referralAccess);
    const {results}=await env.FORMS_DB.prepare('SELECT c.value_cents FROM referral_coupons c WHERE c.owner_hash=? AND '+availableCoupon+
     ' ORDER BY c.value_cents DESC,c.coupon_id').bind(owner).all();
    couponValues=results.map(c=>c.value_cents);
    if(grant&&!couponValues.length)throw new Rejection('historical_unavailable',409);
   }
   return json({available:mode!==null,test:mode==='test',
    businessTaxDetails:productionSyncEnabled(env,origin),...offer,couponValues,
    ...(grant?.direct?{historicalDiscount:HISTORICAL_DISCOUNT_CENTS,historicalOrder:grant.order_id}:{})});
  }
  if(request.method!=='POST')return json({error:'method'},405);
  if(!mode)throw new Rejection('unavailable',503);
  const live=Number(mode==='live');
  if(request.headers.get('Origin')!==origin||request.headers.get('Sec-Fetch-Site')==='cross-site')throw new Rejection('origin',403);
  const {id,count,quantity=1,language='es',delivery,access,historicalAccess,historicalBrowser,historicalCode,shipTo,total,pickupWindow}=await readJson(request);
  if(typeof id!=='string'||!UUID.test(id)||!Number.isInteger(count)||count<0||!Number.isInteger(quantity)||quantity<1||quantity>9999||count>MAX_COUPONS*quantity||
   !['ca','es','en'].includes(language)||!['pickup','shipping'].includes(delivery)||!Number.isInteger(total))
   throw new Rejection('invalid');
  const destination=delivery==='shipping'?shippingDetails(shipTo):null;
  const shipping=destination?SHIPPING_CENTS*quantity:0;
  const subtotal=total-shipping,discount=price*quantity-subtotal;
  if(subtotal<=0)throw new Rejection('price_changed',409);
  const grant=historicalAccess?await historicalOffer(env,historicalAccess,offer.launch):null;
  if(grant)await assertHistoricalProof(env,grant,historicalAccess,historicalBrowser,historicalCode);
  const historical=grant?.direct?grant:null;
  if(grant&&!historical&&!count)throw new Rejection('historical_unavailable',409);
  if(historical&&(quantity!==1||count!==0||discount!==HISTORICAL_DISCOUNT_CENTS))
   throw new Rejection('price_changed',409);
  if(historical?.order_id&&historical.order_id!==id)throw new Rejection('conflict',409);
  const db=env.FORMS_DB;
  const existing=await db.prepare('SELECT pickup_window FROM cajita_orders WHERE id=?').bind(id).first();
  const pickup=delivery==='pickup'?(existing?existing.pickup_window:offer.pickupWindow):null;
  if(pickupWindow!==undefined&&pickupWindow!==pickup)throw new Rejection('pickup_changed',409);
  if(!historical&&!existing&&(discount<count*LEGACY_COUPON_CENTS||discount>count*COUPON_CENTS))throw new Rejection('price_changed',409);
  await throttle(request,env,'checkout');
  const owner=count?(grant?.owner_hash??await ownerForToken(env,access)):null;
  const destinationHash=destination?await hash(env.AUDIT_HASH_SECRET,'cajita-shipping:'+id+':'+JSON.stringify(destination)):null;
  const selected='SELECT c.coupon_id,c.value_cents FROM referral_coupons c WHERE c.owner_hash=? AND '+availableCoupon+
   ' ORDER BY c.value_cents DESC,c.coupon_id LIMIT ?';
  const matches='(SELECT COUNT(*)=? AND COALESCE(SUM(value_cents),0)=? FROM ('+selected+'))';
  await db.batch([
   ...(historical?reserveHistoricalOffer(db,historical,{id,subtotal,shipping,live,origin,at,pickup,language}):[db.prepare('INSERT OR IGNORE INTO cajita_orders(id,owner_hash,coupon_count,subtotal,shipping,live,origin,created_at,discount_cents,pickup_window,quantity,language) '+
    'SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE '+matches)
    .bind(id,owner,count,subtotal,shipping,live,origin,at,discount,pickup,quantity,language,count,discount,owner,count)]),
   ...(destination?[db.prepare('INSERT OR IGNORE INTO cajita_shipping_destinations(order_id,address_hash) '+
    "SELECT id,? FROM cajita_orders WHERE id=? AND owner_hash IS ? AND coupon_count=? AND subtotal=? AND shipping=? AND origin=? AND live=? AND state='open' AND stripe_session IS NULL")
    .bind(destinationHash,id,owner,count,subtotal,shipping,origin,live)]:[]),
   ...(!historical?[db.prepare('INSERT INTO cajita_reservations(coupon_id,order_id) SELECT coupon_id,? FROM ('+selected+') '+
    "WHERE EXISTS(SELECT 1 FROM cajita_orders o WHERE o.id=? AND o.owner_hash IS ? AND o.coupon_count=? AND o.subtotal=? AND o.discount_cents=? AND o.state='open') "+
    'AND NOT EXISTS(SELECT 1 FROM cajita_reservations WHERE order_id=?) AND '+matches)
    .bind(id,owner,count,id,owner,count,subtotal,discount,id,count,discount,owner,count)]:[]),
  ]);
  const order=await db.prepare('SELECT o.*,d.address_hash FROM cajita_orders o LEFT JOIN cajita_shipping_destinations d ON d.order_id=o.id WHERE o.id=?').bind(id).first();
  if(!order)throw new Rejection('price_changed',409);
  if((order.historical_contact_id??null)!==(historical?.contact_id??null)||
   order.quantity!==quantity||order.owner_hash!==owner||order.coupon_count!==count||order.subtotal!==subtotal||order.shipping!==shipping||
   order.address_hash!==destinationHash||order.origin!==origin||order.live!==live||order.state!=='open')
   throw new Rejection('conflict',409);
  if(Date.now()-order.created_at>=23*3600000)throw new Rejection('conflict',409);
  const params=new URLSearchParams({
   mode:'payment',locale:order.language==='ca'?'es':order.language,billing_address_collection:'required',
   'phone_number_collection[enabled]':destination?'true':'false','allowed_payment_method_types[0]':'card','adaptive_pricing[enabled]':'false',
   'line_items[0][price_data][currency]':'eur',
   'line_items[0][price_data][unit_amount]':String(Math.floor(order.subtotal/quantity)),
   'line_items[0][price_data][product_data][name]':cajitaProductName(order.language),
   'line_items[0][quantity]':String(quantity-order.subtotal%quantity),'metadata[order_id]':id, 'metadata[delivery]':delivery,
   'payment_intent_data[metadata][order_id]':id,'payment_intent_data[metadata][delivery]':delivery,
   'payment_intent_data[metadata][coupon_count]':String(count),
   success_url:origin+'/cajita/confirmacion/',cancel_url:origin+'/cajita/?resultado=cancelado',
  });
  if(order.pickup_window)params.set('custom_text[submit][message]','Recogida en Sa Pobla: '+order.pickup_window);
  if(grant)params.set('customer',grant.stripe_customer_id);
  if(productionSyncEnabled(env,origin)){
   params.set('tax_id_collection[enabled]','true');
   if(grant){
    params.set('customer_update[name]','auto');
    params.set('customer_update[address]','auto');
   }
  }
  if(destination){
   params.set('line_items[1][price_data][product_data][name]','Envío a Baleares o Península');
   params.set('line_items[1][price_data][unit_amount]',String(SHIPPING_CENTS));
   params.set('line_items[1][price_data][currency]','eur');
   params.set('line_items[1][quantity]',String(quantity));
   const prefix='payment_intent_data[shipping]';
   params.set(prefix+'[name]',destination.name);
   for(const [field,value] of Object.entries(destination.address))params.set(prefix+'[address]['+field+']',value);
  }
  // Split uneven order-level discounts across two unit prices, preserving every cent.
  const remainder=order.subtotal%quantity;
  if(remainder){
   const line='line_items['+(destination?2:1)+']';
   params.set(line+'[quantity]',String(remainder));
   params.set(line+'[price_data][currency]','eur');
   params.set(line+'[price_data][unit_amount]',String(Math.floor(order.subtotal/quantity)+1));
   params.set(line+'[price_data][product_data][name]',params.get('line_items[0][price_data][product_data][name]'));
  }
  // Keep the Stripe session already associated with this order, including its original item name.
  const stripeEndpoint='https://api.stripe.com/v1/checkout/sessions';
  const headers={Authorization:'Bearer '+env.STRIPE_SECRET_KEY,'Stripe-Version':STRIPE_API_VERSION};
  const response=order.stripe_session?
   await fetch(stripeEndpoint+'/'+encodeURIComponent(order.stripe_session),{
    method:'GET',redirect:'manual',signal:AbortSignal.timeout(12000),headers,
   }):
   await fetch(stripeEndpoint,{
    method:'POST',redirect:'manual',signal:AbortSignal.timeout(12000),body:params,
    headers:{...headers,'Idempotency-Key':'cajita/'+id},
   });
  if(!response.ok)throw new Rejection('unavailable',503);
  const session=await response.json();
  if(session.livemode!==Boolean(live)||!session.id?.startsWith('cs_'+mode+'_')||new URL(session.url).origin!=='https://checkout.stripe.com'||
   grant&&session.customer!==grant.stripe_customer_id)
   throw new Rejection('unavailable',503);
  const saved=await db.prepare("UPDATE cajita_orders SET stripe_session=? WHERE id=? AND state='open' AND (stripe_session IS NULL OR stripe_session=?) RETURNING id")
   .bind(session.id,id,session.id).first();
  if(!saved)throw new Rejection('conflict',409);
  return json({url:session.url});
 }catch(error){return json({error:error instanceof Rejection?error.code:'unavailable'},error instanceof Rejection?error.status:503);}
}

export async function handleStripeWebhook(request,env,waitUntil){
 try{
  if(request.method!=='POST')return json({error:'method'},405);
  // Continue settling existing orders after new checkout is disabled.
  if(!env.FORMS_DB||!/^whsec_/.test(env.STRIPE_WEBHOOK_SECRET||''))return json({error:'unavailable'},503);
  const signature=request.headers.get('Stripe-Signature')||'';
  const parts=signature.split(',');
  const time=parts.find(part=>/^t=\d+$/.test(part))?.slice(2);
  if(!time||Math.abs(Date.now()/1000-Number(time))>300||!request.body)return json({error:'invalid'},400);
  const reader=request.body.getReader(),chunks=[];
  let size=0;
  for(;;){
   const {done,value}=await reader.read();
   if(done)break;
   size+=value.length;
   if(size>65536){await reader.cancel();return json({error:'invalid'},400);}
   chunks.push(value);
  }
  const bytes=new Uint8Array(size);
  let offset=0;
  for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
  const raw=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes),encoder=new TextEncoder();
  const key=await crypto.subtle.importKey('raw',encoder.encode(env.STRIPE_WEBHOOK_SECRET),{name:'HMAC',hash:'SHA-256'},false,['verify']);
  let verified=false;
  for(const part of parts.filter(value=>/^v1=[a-f0-9]{64}$/.test(value))){
   const mac=Uint8Array.from(part.slice(3).match(/../g),hex=>parseInt(hex,16));
   if(await crypto.subtle.verify('HMAC',key,mac,encoder.encode(time+'.'+raw))){verified=true;break;}
  }
  if(!verified)return json({error:'invalid'},400);
  const event=JSON.parse(raw);
  if(await enqueueCajitaRefund(env,event,new URL(request.url).origin)){
   if(waitUntil)waitUntil(drainCajitaRefunds(env).catch(()=>console.warn('cajita_refund_sync_deferred')));
   return new Response(null,{status:204});
  }
  if(typeof event.livemode!=='boolean'||!['checkout.session.completed','checkout.session.expired'].includes(event.type))return new Response(null,{status:204});
  const session=event.data?.object,id=session?.metadata?.order_id;
  if(!UUID.test(id||'')||session.livemode!==event.livemode||!session.id?.startsWith(event.livemode?'cs_live_':'cs_test_'))return new Response(null,{status:204});
  const db=env.FORMS_DB,order=await db.prepare('SELECT * FROM cajita_orders WHERE id=?').bind(id).first();
  const paid=event.type==='checkout.session.completed';
  if(!order||order.origin!==new URL(request.url).origin||order.live!==Number(event.livemode)||(order.state!=='open'&&!(paid&&order.state==='paid'))||
   (order.stripe_session&&session.id!==order.stripe_session))return new Response(null,{status:204});
  if(paid&&(session.payment_status!=='paid'||session.currency!=='eur'||session.amount_total!==order.subtotal+order.shipping))
   return json({error:'invalid'},409);
  if(paid&&order.historical_contact_id){
   const grant=await db.prepare('SELECT stripe_customer_id FROM cajita_historical_offers WHERE contact_id=? AND order_id=?')
    .bind(order.historical_contact_id,id).first();
   if(!grant||session.customer!==grant.stripe_customer_id)return json({error:'invalid'},409);
  }
  if(!paid&&session.status!=='expired')return json({error:'invalid'},409);
  const state=paid?'paid':'expired';
  const statements=[db.prepare("UPDATE cajita_orders SET state=?,stripe_session=? WHERE id=? AND state='open' AND (stripe_session IS NULL OR stripe_session=?)")
   .bind(state,session.id,id,session.id)];
  if(paid)statements.push(db.prepare("UPDATE referral_coupons SET redeemed_at=? WHERE redeemed_at IS NULL AND coupon_id IN (SELECT r.coupon_id FROM cajita_reservations r JOIN cajita_orders o ON o.id=r.order_id WHERE o.id=? AND o.state='paid' AND o.stripe_session=?)")
   .bind(new Date().toISOString(),id,session.id));
  statements.push(db.prepare('DELETE FROM cajita_reservations WHERE order_id IN (SELECT id FROM cajita_orders WHERE id=? AND state=? AND stripe_session=?)').bind(id,state,session.id));
  if(!paid&&order.historical_contact_id)statements.push(db.prepare(`UPDATE cajita_historical_offers SET order_id=NULL
   WHERE order_id IN (SELECT id FROM cajita_orders WHERE id=? AND state='expired' AND stripe_session=?)`)
   .bind(id,session.id));
  const sync=paid&&productionSyncEnabled(env,order.origin);
  if(sync)statements.push(enqueueCajitaOrder(db,order,session,event));
  await db.batch(statements);
  if(sync&&waitUntil){
   const work=[];
   if(env.CAJITA_ORDER_EMAILS_ENABLED==='true'){
    work.push(sendCajitaCustomerConfirmation(env,order,session)
     .catch(()=>console.warn('cajita_customer_mail_deferred')));
   }
   work.push(drainCajitaOrders(env).catch(()=>console.warn('cajita_sync_deferred')));
   waitUntil(Promise.all(work));
  }
  if(paid&&env.CAJITA_ORDER_EMAILS_ENABLED==='true'&&(!sync||!waitUntil)){
   const settled=await db.prepare("SELECT * FROM cajita_orders WHERE id=? AND stripe_session=? AND state='paid'").bind(id,session.id).first();
   if(settled){
    if(sync)await sendCajitaCustomerConfirmation(env,settled,session);
    else await sendCajitaOrderEmails(env,settled,session);
   }
  }
  return new Response(null,{status:204});
 }catch{return json({error:'unavailable'},503);}
}
