import {ORIGIN,referralTest} from './referral-environment.js';
import {productionSyncEnabled,destination,stripe} from './cajita-production.js';

const refundId=/^re_[A-Za-z0-9]+$/;
const paymentId=/^pi_[A-Za-z0-9]+$/;
const events=new Set(['refund.created','refund.updated']);

export async function enqueueCajitaRefund(env,event,origin){
 if(!events.has(event.type))return false;
 if(!productionSyncEnabled(env,origin)||event.livemode!==(origin===ORIGIN))return true;
 const refund=event.data?.object;
 if(!refundId.test(refund?.id||'')||!paymentId.test(refund.payment_intent||'')||
    (refund.livemode!==undefined&&refund.livemode!==event.livemode))return true;
 await env.FORMS_DB.prepare(`INSERT INTO cajita_refunds(refund_id,stripe_payment,origin,live)
  VALUES(?,?,?,?) ON CONFLICT(refund_id) DO UPDATE SET next_attempt=0
  WHERE delivered_at IS NULL AND stripe_payment=excluded.stripe_payment AND origin=excluded.origin AND live=excluded.live`)
  .bind(refund.id,refund.payment_intent,origin,Number(event.livemode)).run();
 return true;
}

export async function drainCajitaRefunds(env,fetcher=fetch,now=Date.now()){
 const live=env.CAJITA_PRODUCTION_SYNC==='live',origin=live?ORIGIN:env.CAJITA_TEST_ORIGIN;
 if(!productionSyncEnabled(env,origin)||(!live&&!referralTest(env)))return;
 const db=env.FORMS_DB;
 const {results}=await db.prepare(`SELECT * FROM cajita_refunds
  WHERE live=? AND origin=? AND delivered_at IS NULL AND next_attempt<=?
  ORDER BY next_attempt,refund_id LIMIT 8`).bind(Number(live),origin,now).all();
 for(const row of results){
  const lease=await db.prepare(`UPDATE cajita_refunds SET attempts=attempts+1,next_attempt=?
   WHERE refund_id=? AND delivered_at IS NULL AND next_attempt<=?`)
   .bind(now+90000,row.refund_id,now).run();
  if(!lease.meta.changes)continue;
  const attempt=row.attempts+1;
  let retry='provider_pending';
  try{
   const refund=await stripe(env,'refunds/'+row.refund_id,fetcher);
   if(refund.id!==row.refund_id||refund.payment_intent!==row.stripe_payment||
      (refund.livemode!==undefined&&refund.livemode!==live)||refund.currency!=='eur')throw Error('refund_mismatch');
   if(['failed','canceled'].includes(refund.status)){
    await complete(db,row,attempt,now,refund.status);
    continue;
   }
   if(refund.status!=='succeeded'){
    retry='refund_pending';
    throw Error(retry);
   }
   const payment=await stripe(env,'payment_intents/'+row.stripe_payment,fetcher);
   if(payment.id!==row.stripe_payment||payment.livemode!==live||payment.currency!=='eur'||
      payment.status!=='succeeded')throw Error('payment_mismatch');
   const reference=payment.metadata?.order_id;
   const order=reference&&await db.prepare(`SELECT o.*,s.stripe_payment,s.production_order_id
    FROM cajita_orders o LEFT JOIN cajita_production_sync s ON s.order_id=o.id
    WHERE o.id=? AND o.live=? AND o.origin=?`).bind(reference,Number(live),origin).first();
   if(!order){
    await complete(db,row,attempt,now,'unrelated_payment');
    continue;
   }
   const gross=order.subtotal+order.shipping;
   if(!Number.isSafeInteger(refund.amount)||refund.amount<=0||refund.amount>gross||
      !Number.isSafeInteger(refund.created)||refund.created<=0||payment.amount_received!==gross)
    throw Error('refund_amount');
   if(order.state!=='paid'||order.stripe_payment!==row.stripe_payment){
    retry='purchase_pending';
    throw Error(retry);
   }
   const stored=await db.prepare(`UPDATE cajita_refunds SET order_id=?,amount=?,refunded_at=?
    WHERE refund_id=? AND attempts=? AND ?+(SELECT COALESCE(SUM(amount),0) FROM cajita_refunds
     WHERE order_id=? AND refund_id<>?)<=?`)
    .bind(order.id,refund.amount,refund.created,row.refund_id,attempt,refund.amount,order.id,row.refund_id,gross).run();
   if(!stored.meta.changes)throw Error('refund_amount');
   retry='receiver_pending';
   const response=await fetcher(destination(env,live)+'/api/web-orders/v1/refunds',{
    method:'POST',redirect:'manual',signal:AbortSignal.timeout(6000),
    headers:{Authorization:'Bearer '+env.CAJITA_PRODUCTION_SECRET,'Content-Type':'application/json'},
    body:JSON.stringify({reference:order.id,stripe_payment:row.stripe_payment,refund_id:row.refund_id,live,
     amount:refund.amount,currency:'eur',refunded_at:new Date(refund.created*1000).toISOString()}),
   });
   if(!response.ok){await response.body?.cancel();throw Error(retry);}
   const reply=await response.json();
   if(reply.refund_id!==row.refund_id||reply.order_id!==order.production_order_id)throw Error('refund_ack');
   await complete(db,row,attempt,now,null);
  }catch{
   const delay=Math.min(3600000,30000*2**Math.min(attempt-1,7));
   await db.prepare('UPDATE cajita_refunds SET next_attempt=?,last_error=? WHERE refund_id=? AND attempts=? AND delivered_at IS NULL')
    .bind(now+delay,retry,row.refund_id,attempt).run();
  }
 }
}

function complete(db,row,attempt,now,result){
 return db.prepare('UPDATE cajita_refunds SET delivered_at=?,last_error=? WHERE refund_id=? AND attempts=?')
  .bind(now,result,row.refund_id,attempt).run();
}
