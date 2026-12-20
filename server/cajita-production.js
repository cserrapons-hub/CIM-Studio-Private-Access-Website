import {orderDiscount} from './cajita-pricing.js';
import {ORIGIN,referralTest} from './referral-environment.js';
import {sendCajitaOrderEmails,sendCajitaSyncAlert} from './cajita-mail.js';

const stripeVersion='2026-11-18.endive';
const payId=/^pi_[A-Za-z0-9]+$/;
const sessionId=(id,live)=> (live?/^cs_live_[A-Za-z0-9]+$/:/^cs_test_[A-Za-z0-9]+$/).test(id||'');
const liveReceiver='https://cim-production-demo.onrender.com';

export function productionSyncEnabled(env,origin){
 if(origin===ORIGIN)return env.CAJITA_PRODUCTION_SYNC==='live'&&
  env.CONTROLLED_TEST_MODE!=='true'&&env.REFERRALS_TEST_MODE!=='true'&&
  env.CAJITA_PRODUCTION_URL===liveReceiver&&(env.CAJITA_PRODUCTION_SECRET?.length>=32)&&
  (env.CAJITA_SYNC_CRON_SECRET?.length>=32)&&/^(sk|rk)_live_/.test(env.STRIPE_SECRET_KEY||'');
 return env.CAJITA_PRODUCTION_SYNC==='test'&&env.CAJITA_TEST_ORIGIN===origin&&
  typeof origin==='string'&&/^https:\/\/[a-z0-9-]+\.pages\.dev$/.test(origin)&&
  env.CAJITA_LIVE_ENABLED!=='true'&&env.CAJITA_LIVE_VERIFIED!=='true';
}

export function enqueueCajitaOrder(db,order,session,event,now=Date.now()){
 if(!payId.test(session.payment_intent||'')||!sessionId(session.id,Boolean(order.live))||
    !Number.isSafeInteger(event.created)||event.created<=0)throw Error('invalid_stripe_purchase');
 return db.prepare(`INSERT INTO cajita_production_sync(order_id,stripe_session,stripe_payment,paid_at,next_attempt)
  SELECT id,?,?,?,? FROM cajita_orders
  WHERE id=? AND stripe_session=? AND state='paid' AND live=?
  ON CONFLICT(order_id) DO NOTHING`).bind(session.id,session.payment_intent,event.created,now,order.id,session.id,order.live);
}

export async function stripe(env,path,fetcher){
 const response=await fetcher('https://api.stripe.com/v1/'+path,{
  redirect:'manual',signal:AbortSignal.timeout(6000),
  headers:{Authorization:'Bearer '+env.STRIPE_SECRET_KEY,'Stripe-Version':stripeVersion},
 });
 if(!response.ok)throw Error('stripe_unavailable');
 return response.json();
}

export async function sendCajitaCustomerConfirmation(env,order,session,fetcher=fetch){
 let shipping;
 if(order.shipping){
  if(!payId.test(session.payment_intent||''))throw Error('invalid_stripe_purchase');
  const payment=await stripe(env,'payment_intents/'+session.payment_intent,fetcher);
  if(payment.id!==session.payment_intent||payment.livemode!==Boolean(order.live)||payment.status!=='succeeded'||
   payment.currency!=='eur'||payment.amount_received!==order.subtotal+order.shipping||
   payment.metadata?.order_id!==order.id||!payment.shipping?.address)throw Error('invalid_stripe_purchase');
  shipping=payment.shipping;
 }
 return sendCajitaOrderEmails(env,order,session,{kind:'customer',shipping,fetcher});
}

export function destination(env,live){
 if(live)return liveReceiver;
 const url=new URL(env.CAJITA_PRODUCTION_URL);
 if(url.protocol!=='https:'||url.host==='cim-production-demo.onrender.com'||url.username||url.password||
   url.pathname!=='/'||url.search||url.hash||!(env.CAJITA_PRODUCTION_SECRET?.length>=32)||
   !/^(sk|rk)_test_/.test(env.STRIPE_SECRET_KEY||''))throw Error('sandbox_configuration');
 return url.origin;
}

async function verifyPayment(env,order,row,fetcher){
 if(!sessionId(row.stripe_session,Boolean(order.live))||!payId.test(row.stripe_payment))throw Error('invalid_stripe_purchase');
 const session=await stripe(env,'checkout/sessions/'+row.stripe_session,fetcher);
 const payment=await stripe(env,'payment_intents/'+row.stripe_payment,fetcher);
 const total=order.subtotal+order.shipping;
 if(session.id!==row.stripe_session||session.payment_intent!==row.stripe_payment||session.livemode!==Boolean(order.live)||
  session.metadata?.order_id!==order.id||session.payment_status!=='paid'||session.currency!=='eur'||
  session.amount_total!==total||payment.id!==row.stripe_payment||payment.livemode!==Boolean(order.live)||
  payment.status!=='succeeded'||payment.currency!=='eur'||payment.amount_received!==total||
  payment.metadata?.order_id!==order.id)throw Error('invalid_stripe_purchase');
 return {session,payment,total};
}

function purchasePayload(order,row,{session,payment,total}){
 const buyer=session.customer_details;
 const shipping=payment.shipping;
 const discount=orderDiscount(order);
 if(!buyer?.name||!buyer.email||!buyer.address||(order.shipping&&(!shipping?.name||!shipping.address)))
  throw Error('missing_stripe_details');
 const base=Math.floor((total*100+60)/121);
 return {
  reference:order.id,stripe_session:session.id,stripe_payment:payment.id,
  paid_at:new Date(row.paid_at*1000).toISOString(),live:Boolean(order.live),currency:'eur',sku:'cajita-two-mugs',quantity:order.quantity??1,
  delivery:order.shipping?'shipping':'pickup',
  ...(order.pickup_window?{pickup_window:order.pickup_window}:{}),
  customer:{name:buyer.name,email:buyer.email,phone:buyer.phone||'',tax_id:buyer.tax_ids?.[0]?.value||'',billing:cleanAddress(buyer.address),
   ...(buyer.business_name?{company:buyer.business_name}:{}),...(buyer.individual_name?{contact:buyer.individual_name}:{})},
  destination:order.shipping?{...cleanAddress(shipping.address),name:shipping.name}:null,
  original:order.subtotal+discount,discount,shipping:order.shipping,vat_rate:21,base,vat:total-base,total,paid:payment.amount_received,
 };
}

function cleanAddress(address){
 return Object.fromEntries(['line1','line2','city','postal_code','state','country'].map(key=>[key,address[key]||'']));
}

export async function drainCajitaOrders(env,fetcher=fetch,now=Date.now()){
 const live=env.CAJITA_PRODUCTION_SYNC==='live';
 const origin=live?ORIGIN:env.CAJITA_TEST_ORIGIN;
 if(!productionSyncEnabled(env,origin)||(!live&&!referralTest(env)))return {delivered:0,pending:0};
 const db=env.FORMS_DB;
 const {results}=await db.prepare(`SELECT s.* FROM cajita_production_sync s JOIN cajita_orders o ON o.id=s.order_id
  WHERE s.delivered_at IS NULL AND s.next_attempt<=? AND s.lease_until<=?
  AND o.live=? AND o.origin=? ORDER BY s.paid_at LIMIT 8`).bind(now,now,Number(live),origin).all();
 let delivered=0;
 for(const row of results){
  const token=crypto.randomUUID(),attempt=row.attempts+1;
  const claim=await db.prepare(`UPDATE cajita_production_sync SET attempts=attempts+1,lease_token=?,lease_until=?
   WHERE order_id=? AND delivered_at IS NULL AND lease_until<=?`).bind(token,now+90000,row.order_id,now).run();
  if(!claim.meta.changes)continue;
  const order=await db.prepare("SELECT * FROM cajita_orders WHERE id=? AND state='paid' AND live=?").bind(row.order_id,Number(live)).first();
  let orderId=row.production_order_id,result='delivered',alerted=row.alerted_at,customerMail;
  try{
   if(!order||order.origin!==origin)throw Error('invalid_order_state');
   const purchase=await verifyPayment(env,order,row,fetcher);
   const {session}=purchase;
   const shipping=purchase.payment.shipping;
   customerMail=sendCajitaOrderEmails(env,order,session,{kind:'customer',shipping,fetcher}).then(()=>true,()=>false);
   const base=destination(env,live);
   if(!orderId){
    const payload=purchasePayload(order,row,purchase);
    const response=await fetcher(base+'/api/web-orders/v1',{
     method:'POST',redirect:'manual',signal:AbortSignal.timeout(6000),
     headers:{Authorization:'Bearer '+env.CAJITA_PRODUCTION_SECRET,'Content-Type':'application/json'},
     body:JSON.stringify(payload),
    });
    if(![200,201].includes(response.status)){
     await response.body?.cancel();
     result='receiver_'+response.status;throw Error(result);
    }
    const reply=await response.json();
    if(!Number.isSafeInteger(reply.order_id)||reply.order_id<1||reply.path!=='/orders/'+reply.order_id)
     throw Error('invalid_ack');
    orderId=reply.order_id;
   }
   await sendCajitaOrderEmails(env,order,session,{kind:'studio',shipping,orderUrl:base+'/orders/'+orderId,fetcher});
   if(!await customerMail)throw Error('notification_pending');
   delivered++;
  }catch{
   await customerMail;
   if(result==='delivered')result=orderId?'notification_pending':'delivery_pending';
   if(attempt>=3&&!alerted&&order){
    try{await sendCajitaSyncAlert(env,order,fetcher);alerted=now;}catch{/* Retry the alert on the next attempt. */}
   }
  }
  const done=result==='delivered';
  const delay=Math.min(3600000,30000*2**Math.min(attempt-1,7));
  await db.batch([
   db.prepare(`INSERT OR IGNORE INTO cajita_production_attempts(order_id,attempt,logged_at,result)
    SELECT order_id,?,?,? FROM cajita_production_sync WHERE order_id=? AND lease_token=?`)
    .bind(attempt,now,result,row.order_id,token),
   db.prepare(`UPDATE cajita_production_sync SET production_order_id=?,delivered_at=?,next_attempt=?,
    last_error=?,alerted_at=?,lease_token=NULL,lease_until=0 WHERE order_id=? AND lease_token=?`)
    .bind(orderId,done?now:null,now+delay,done?null:result,alerted,row.order_id,token),
  ]);
 }
 const pending=await db.prepare('SELECT COUNT(*) AS count FROM cajita_production_sync WHERE delivered_at IS NULL').first();
 return {delivered,pending:pending.count};
}
