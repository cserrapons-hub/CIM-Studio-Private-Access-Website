import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHmac} from 'node:crypto';
import {fixture} from './helpers/launch-fixture.mjs';
import {handleStripeWebhook} from '../server/cajita.js';
import {drainCajitaOrders} from '../server/cajita-production.js';
import {controlledTestBoundary} from '../server/controlled-test.js';
import {sendCajitaOrderEmails} from '../server/cajita-mail.js';

test('paid Cajita remains queued through receiver outage and replay, and emails have separate timing',async t=>{
 const s=await fixture(); t.after(()=>s.close());
 for(const path of ['referrals-migration.sql','migrations/0011_cajita_production_sync.sql','migrations/0013_cajita_commercial_amounts.sql','migrations/0014_cajita_pickup_window.sql','migrations/0016_cajita_quantity.sql']){
  s.forms.sqlite.exec(readFileSync(new URL('../'+path,import.meta.url),'utf8'));
 }
 const origin='https://cim-referrals-test.pages.dev',receiver='https://isolated-cim.example.test';
 const email='person+referral@example.test',billingEmail='billing@example.test',secret='test-only-'.repeat(5);
 const env={...s.env,CAJITA_PRODUCTION_SYNC:'test',CAJITA_PRODUCTION_URL:receiver,CAJITA_PRODUCTION_SECRET:secret,
  CAJITA_TEST_ORIGIN:origin,CAJITA_ORDER_EMAILS_ENABLED:'true',STRIPE_WEBHOOK_SECRET:'whsec_simulated',
  STRIPE_SECRET_KEY:'sk_test_simulated',REFERRALS_TEST_MODE:'true',CONTROLLED_TEST_MODE:'true',
  CONTROLLED_TEST_ORIGIN:origin,NEWSLETTER_ORIGIN:origin,GETRESPONSE_CAMPAIGN_ID:'test-campaign',
  CONTROLLED_TEST_USER:'test',CONTROLLED_TEST_PASSWORD:secret,REFERRALS_TEST_EMAILS:email+',pedidos@cimstudio.es'};
 const id=crypto.randomUUID(),stripe_session='cs_test_ValidSession',stripe_payment='pi_ValidPayment';
 const address={line1:'Carrer 1',city:'Sa Pobla',postal_code:'07420',country:'ES'};
 const session={id:stripe_session,payment_intent:stripe_payment,livemode:false,metadata:{order_id:id},
  payment_status:'paid',currency:'eur',amount_total:5540,customer_details:{name:'Prueba Local',email:billingEmail,address}};
 const payment={id:stripe_payment,livemode:false,status:'succeeded',currency:'eur',amount_received:5540,
  metadata:{order_id:id},shipping:{name:'Prueba Local',address}};
 const second=Math.floor(Date.now()/1000);
 const owner='test-referral-owner',iv=new Uint8Array(12);
 const key=await crypto.subtle.importKey('raw',Buffer.from(env.NEWSLETTER_DATA_KEY,'base64'),'AES-GCM',false,['encrypt']);
 const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:Buffer.from(owner)},key,Buffer.from(email));
 s.forms.sqlite.prepare('INSERT INTO referral_owners VALUES(?,?,?,?)')
  .run(owner,'test-referral-code',Buffer.from(iv).toString('base64')+'.'+Buffer.from(cipher).toString('base64'),new Date().toISOString());
 s.forms.sqlite.prepare('INSERT INTO cajita_orders(id,owner_hash,coupon_count,subtotal,shipping,live,origin,created_at,stripe_session) VALUES(?,?,2,4000,1540,0,?,?,?)')
  .run(id,owner,origin,Date.now(),stripe_session);
 const originalFetch=globalThis.fetch,mails=[];
 let simulatedFailure=true,dispatches=0,customerAttempts=0;
 const fetcher=async(url,options)=>{
  if(url.endsWith('/checkout/sessions/'+stripe_session))return Response.json(session);
  if(url.endsWith('/payment_intents/'+stripe_payment))return Response.json(payment);
  if(url===receiver+'/api/web-orders/v1'){
   dispatches++;
   assert.equal(options.headers.Authorization,'Bearer '+secret);
   const payload=JSON.parse(options.body);
   assert.deepEqual([payload.original,payload.discount,payload.shipping,payload.total,payload.paid],[5000,1000,1540,5540,5540]);
   assert.equal(payload.base+payload.vat,5540);
   assert.equal(payload.customer.email,billingEmail);
   if(simulatedFailure)return new Response(null,{status:503});
   if(process.env.CIM_LOCAL_RECEIVER)return originalFetch(process.env.CIM_LOCAL_RECEIVER+'/api/web-orders/v1',options);
   return Response.json({order_id:12,path:'/orders/12'},{status:201});
  }
  assert.equal(url,'https://api.resend.com/emails');
  const message=JSON.parse(options.body);
  if(message.subject.includes('Confirmación de compra')){
   assert.deepEqual(message.to,[email]);
   assert.equal(options.headers['Idempotency-Key'],'cajita-order/'+id+'/customer');
   if(++customerAttempts===1)return new Response(null,{status:503});
  }
  mails.push(message);
  return new Response(null,{status:200});
 };
 globalThis.fetch=fetcher;t.after(()=>{globalThis.fetch=originalFetch});
 const webhook=async(type,mod={})=>{
  const raw=JSON.stringify({created:second,livemode:false,type,data:{object:{...session,...mod}}});
  const signature=createHmac('sha256',env.STRIPE_WEBHOOK_SECRET).update(second+'.'+raw).digest('hex');
  return handleStripeWebhook(new Request(origin+'/api/webhooks/stripe',{method:'POST',body:raw,
   headers:{'Stripe-Signature':'t='+second+',v1='+signature}}),env);
 };
 assert.equal(await controlledTestBoundary(new Request(origin+'/api/cajita/reconcile-test',{method:'POST'}),env),null);
 assert.equal((await webhook('checkout.session.completed',{payment_status:'unpaid'})).status,409);
 assert.equal((await webhook('payment_intent.payment_failed')).status,204);
 assert.equal(s.forms.sqlite.prepare('SELECT count(*) n FROM cajita_production_sync').get().n,0);
 assert.equal((await webhook('checkout.session.completed')).status,503);
 assert.equal(mails.length,0);
 assert.equal(s.forms.sqlite.prepare('SELECT count(*) n FROM cajita_production_sync').get().n,1);
 let now=Date.now()+1000;
 assert.deepEqual(await drainCajitaOrders(env,fetcher,now),{delivered:0,pending:1});
 assert.equal(mails.length,1);
 assert.deepEqual(mails[0].to,[email]);
 assert.equal((await webhook('checkout.session.completed')).status,204);
 assert.deepEqual(await drainCajitaOrders(env,fetcher,now+30000),{delivered:0,pending:1});
 assert.deepEqual(await drainCajitaOrders(env,fetcher,now+90000),{delivered:0,pending:1});
 assert.equal(mails.length,2);
 assert.match(mails[1].subject,/pendiente de sincronización/);
 simulatedFailure=false;
 assert.deepEqual(await drainCajitaOrders(env,fetcher,now+210000),{delivered:1,pending:0});
 assert.deepEqual(await drainCajitaOrders(env,fetcher,now+300000),{delivered:0,pending:0});
 assert.equal(dispatches,4);
 assert.equal(customerAttempts,2);
 assert.equal(mails.length,3);
 assert.match(mails[2].text,/Prueba Local/);
 assert.match(mails[2].text,/isolated-cim\.example\.test\/orders\/\d+/);
 for(const message of [mails[0],mails[2]]){
  assert.match(message.text,/Dirección de envío: Carrer 1 · 07420 Sa Pobla · ES/);
  assert.ok(message.text.includes('Correo electrónico: '+billingEmail));
  assert.match(message.text,/1 × Set de dos tazas de cortado/);
 }
 assert.doesNotMatch(mails[0].text,/isolated-cim\.example\.test/);
 assert.deepEqual(s.forms.sqlite.prepare('SELECT result FROM cajita_production_attempts ORDER BY attempt').all().map(row=>row.result),
  ['receiver_503','receiver_503','receiver_503','delivered']);
});

test('pickup confirmations use the live buyer email and omit empty shipping details',async t=>{
 const s=await fixture(); t.after(()=>s.close());
 s.forms.sqlite.exec(readFileSync(new URL('../referrals-migration.sql',import.meta.url),'utf8'));
 s.forms.sqlite.exec(readFileSync('migrations/0013_cajita_commercial_amounts.sql','utf8'));
 s.forms.sqlite.exec(readFileSync('migrations/0014_cajita_pickup_window.sql','utf8'));
 s.forms.sqlite.exec(readFileSync('migrations/0016_cajita_quantity.sql','utf8'));
 s.forms.sqlite.exec(readFileSync('migrations/0017_direct_welcome.sql','utf8'));
 const order={id:crypto.randomUUID(),live:1,shipping:0,subtotal:4500,coupon_count:1,owner_hash:'unused',origin:'https://cimstudio.es'};
 s.forms.sqlite.prepare("INSERT INTO cajita_orders(id,live,shipping,subtotal,coupon_count,origin,created_at,state) VALUES(?,1,0,4500,1,?,?,'paid')")
  .run(order.id,order.origin,Date.now());
 const sent=[];
 const session={id:'cs_live_example',customer_details:{name:'Nombre Comprador',email:'comprador@example.test',address:{line1:'Carrer 1',city:'Sa Pobla',postal_code:'07420',country:'ES'}}};
 const options={kind:'customer',fetcher:async(_url,request)=>{sent.push(JSON.parse(request.body));return new Response(null,{status:200})}};
 await sendCajitaOrderEmails(s.env,order,session,options);
 await sendCajitaOrderEmails(s.env,order,session,options);
 assert.equal(sent.length,1);
 assert.deepEqual(sent[0].to,['comprador@example.test']);
 assert.match(sent[0].text,/Recogida en el taller de Sa Pobla/);
 assert.match(sent[0].text,/Dirección de facturación: Carrer 1/);
 assert.doesNotMatch(sent[0].text,/Dirección de envío|Pedido en CIM Production|undefined|null/);
});

test('confirmation status trusts only the stored order on the matching origin',async t=>{
 const s=await fixture(); t.after(()=>s.close());
 s.forms.sqlite.exec(readFileSync(new URL('../referrals-migration.sql',import.meta.url),'utf8'));
 s.forms.sqlite.exec(readFileSync('migrations/0013_cajita_commercial_amounts.sql','utf8'));
 s.forms.sqlite.exec(readFileSync('migrations/0014_cajita_pickup_window.sql','utf8'));
 s.forms.sqlite.exec(readFileSync('migrations/0016_cajita_quantity.sql','utf8'));
 s.forms.sqlite.exec(readFileSync('migrations/0017_direct_welcome.sql','utf8'));
 const {onRequest}=await import('../functions/api/cajita/status.js');
 const origin='https://cim-referrals-test.pages.dev',id=crypto.randomUUID();
 s.forms.sqlite.prepare('INSERT INTO cajita_orders(id,coupon_count,subtotal,shipping,live,origin,created_at) VALUES(?,0,5000,0,0,?,?)')
  .run(id,origin,Date.now());
 const request=(base,headers)=>onRequest({request:new Request(base+'/api/cajita/status?resultado=recibido',{headers}),env:s.env});
 assert.equal((await request(origin,{})).status,404);
 assert.equal((await request('https://cimstudio.es',{'X-Cajita-Reference':id})).status,404);
 const headers={'X-Cajita-Reference':id};
 assert.equal((await (await request(origin,headers)).json()).state,'open');
 s.forms.sqlite.prepare("UPDATE cajita_orders SET state='paid' WHERE id=?").run(id);
 const paid=await request(origin,headers);
 assert.equal(paid.headers.get('Cache-Control'),'no-store');
 assert.deepEqual(await paid.json(),{state:'paid',reference:id,pickupWindow:null});
});

test('live reconciliation cannot dispatch Sandbox orders and checkout stays closed without explicit live flags',async t=>{
 const s=await fixture();t.after(()=>s.close());
 for(const path of ['referrals-migration.sql','migrations/0011_cajita_production_sync.sql','migrations/0013_cajita_commercial_amounts.sql','migrations/0014_cajita_pickup_window.sql','migrations/0016_cajita_quantity.sql']){
  s.forms.sqlite.exec(readFileSync(new URL('../'+path,import.meta.url),'utf8'));
 }
 const origin='https://cimstudio.es',receiver='https://cim-production-demo.onrender.com',secret='simulated-test-'.repeat(3);
 const env={...s.env,CAJITA_PRODUCTION_SYNC:'live',CAJITA_PRODUCTION_URL:receiver,CONTROLLED_TEST_MODE:'false',REFERRALS_TEST_MODE:'false',
  CAJITA_PRODUCTION_SECRET:secret,CAJITA_SYNC_CRON_SECRET:secret,STRIPE_SECRET_KEY:'sk_live_simulated',
  STRIPE_WEBHOOK_SECRET:'whsec_simulated',CAJITA_ORDER_EMAILS_ENABLED:'true',CAJITA_LIVE_ENABLED:'false',CAJITA_LIVE_VERIFIED:'false'};
 const {handleCajita}=await import('../server/cajita.js');
 const {onRequest:reconcile}=await import('../functions/api/cajita/reconcile.js');
 assert.equal((await (await handleCajita(new Request(origin+'/api/cajita/checkout'),env)).json()).available,false);
 assert.equal((await reconcile({request:new Request(origin+'/api/cajita/reconcile',{method:'POST'}),env})).status,403);
 assert.equal((await reconcile({request:new Request(origin+'/api/cajita/reconcile',{method:'POST'}),
  env:{...env,STRIPE_SECRET_KEY:'sk_test_simulated'}})).status,404);
 const live=crypto.randomUUID(),sandbox=crypto.randomUUID(),now=Date.now();
 for(const [id,mode,host] of [[live,1,origin],[sandbox,0,'https://cim-referrals-test.pages.dev']]){
  const modeName=mode?'live':'test',session='cs_'+modeName+'_Session';
  s.forms.sqlite.prepare('INSERT INTO cajita_orders(id,coupon_count,subtotal,shipping,live,origin,created_at,stripe_session,state) VALUES(?,0,5800,0,?,?,?,?,\'paid\')')
   .run(id,mode,host,now,session);
  s.forms.sqlite.prepare('INSERT INTO cajita_production_sync(order_id,stripe_session,stripe_payment,paid_at,next_attempt) VALUES(?,?,?,?,?)')
   .run(id,session,'pi_'+modeName,Math.floor(now/1000),now);
 }
 const address={line1:'Carrer 1',city:'Sa Pobla',postal_code:'07420',country:'ES'};
 let dispatched=0;
 const provider=async(url,options)=>{
  if(url.endsWith('/checkout/sessions/cs_live_Session'))return Response.json({id:'cs_live_Session',payment_intent:'pi_live',
   livemode:true,metadata:{order_id:live},payment_status:'paid',currency:'eur',amount_total:5800,
   customer_details:{name:'Prueba',email:'buyer@example.test',address}});
  if(url.endsWith('/payment_intents/pi_live'))return Response.json({id:'pi_live',livemode:true,status:'succeeded',
   currency:'eur',amount_received:5800,metadata:{order_id:live}});
  if(url===receiver+'/api/web-orders/v1'){
   const data=JSON.parse(options.body);dispatched++;
   assert.deepEqual([data.reference,data.live,data.total,data.base,data.vat],[live,true,5800,4793,1007]);
   return Response.json({order_id:21,path:'/orders/21'},{status:201});
  }
  assert.equal(url,'https://api.resend.com/emails');
  return new Response(null,{status:200});
 };
 assert.equal((await drainCajitaOrders(env,provider,now)).delivered,1);
 assert.equal((await drainCajitaOrders(env,provider,now)).delivered,0);
 assert.equal(dispatched,1);
 assert.equal(s.forms.sqlite.prepare('SELECT attempts FROM cajita_production_sync WHERE order_id=?').get(sandbox).attempts,0);
});

test('signed refunds reconcile successive partial amounts and retry a lost receiver acknowledgement',async t=>{
 const s=await fixture();t.after(()=>s.close());
 for(const path of ['referrals-migration.sql','migrations/0011_cajita_production_sync.sql','migrations/0018_cajita_refunds.sql']){
  s.forms.sqlite.exec(readFileSync(new URL('../'+path,import.meta.url),'utf8'));
 }
 const {drainCajitaRefunds}=await import('../server/cajita-refunds.js');
 const origin='https://cim-referrals-test.pages.dev',secret='sandbox-test-'.repeat(3),id=crypto.randomUUID();
 const env={...s.env,CAJITA_PRODUCTION_SYNC:'test',CAJITA_PRODUCTION_URL:'https://isolated-cim.example.test',
  CAJITA_PRODUCTION_SECRET:secret,CAJITA_TEST_ORIGIN:origin,STRIPE_WEBHOOK_SECRET:'whsec_simulated',
  STRIPE_SECRET_KEY:'sk_test_simulated',REFERRALS_TEST_MODE:'true',CONTROLLED_TEST_MODE:'true',
  CONTROLLED_TEST_ORIGIN:origin,NEWSLETTER_ORIGIN:origin,GETRESPONSE_CAMPAIGN_ID:'test-campaign',
  CONTROLLED_TEST_USER:'test',CONTROLLED_TEST_PASSWORD:secret,REFERRALS_TEST_EMAILS:'test@example.test,pedidos@cimstudio.es'};
 const db=s.forms.sqlite,created=Math.floor(Date.now()/1000);
 db.prepare("INSERT INTO cajita_orders(id,coupon_count,subtotal,shipping,live,origin,created_at,state) VALUES(?,0,5800,0,0,?,?,'paid')").run(id,origin,created);
 db.prepare("INSERT INTO cajita_production_sync(order_id,stripe_session,stripe_payment,paid_at,next_attempt,production_order_id) VALUES(?,'cs_test_Purchase','pi_Purchase',?,0,23)").run(id,created);
 const signed=async refund=>{
  const event={type:'refund.updated',livemode:false,data:{object:{id:refund,payment_intent:'pi_Purchase',livemode:false}}};
  const raw=JSON.stringify(event);
  const mac=createHmac('sha256',env.STRIPE_WEBHOOK_SECRET).update(created+'.'+raw).digest('hex');
  return handleStripeWebhook(new Request(origin+'/api/webhooks/stripe',{method:'POST',
   headers:{'Stripe-Signature':'t='+created+',v1='+mac},body:raw}),env);
 };
 const dispatches=new Map();
 let fail=true;
 async function provider(url,options){
  if(url.endsWith('/payment_intents/pi_Purchase'))return Response.json({id:'pi_Purchase',livemode:false,
   currency:'eur',status:'succeeded',amount_received:5800,metadata:{order_id:id}});
  if(url.includes('/v1/refunds/')){
   const refund=url.split('/').at(-1);
   return Response.json({id:refund,payment_intent:'pi_Purchase',livemode:false,currency:'eur',
    status:'succeeded',amount:refund==='re_First'?1200:4600,created});
  }
  assert.equal(new URL(url).pathname,'/api/web-orders/v1/refunds');
  const sent=JSON.parse(options.body),old=dispatches.get(sent.refund_id);
  if(old)assert.deepEqual(sent,old);
  dispatches.set(sent.refund_id,sent);
  if(fail){fail=false;return new Response(null,{status:503});}
  return Response.json({refund_id:sent.refund_id,order_id:23});
 }
 assert.equal((await signed('re_First')).status,204);
 await drainCajitaRefunds(env,provider,100);
 const economics=()=>({...db.prepare('SELECT captured,refunded,net_paid,payment_state FROM cajita_order_economics WHERE order_id=?').get(id)});
 assert.deepEqual(economics(),{captured:5800,refunded:1200,net_paid:4600,payment_state:'partially_refunded'});
 assert.equal(db.prepare("SELECT last_error FROM cajita_refunds WHERE refund_id='re_First'").get().last_error,'receiver_pending');
 await drainCajitaRefunds(env,provider,30100);
 for(const refund of ['re_First','re_Last','re_Last'])assert.equal((await signed(refund)).status,204);
 await drainCajitaRefunds(env,provider,30200);
 assert.deepEqual(economics(),{captured:5800,refunded:5800,net_paid:0,payment_state:'refunded'});
 assert.equal(dispatches.size,2);
 assert.equal(db.prepare('SELECT COUNT(*) AS n FROM cajita_refunds WHERE delivered_at IS NOT NULL').get().n,2);
 assert.equal(db.prepare('SELECT state FROM cajita_orders WHERE id=?').get(id).state,'paid');
});
