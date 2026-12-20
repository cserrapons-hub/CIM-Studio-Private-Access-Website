import {hash} from '../server/forms.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,createHmac} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {handleCajita,handleStripeWebhook} from '../server/cajita.js';
import {fixture} from './helpers/launch-fixture.mjs';

test('historical checkout locks the private offer to one customer and consumes it only on payment',async t=>{
 const s=await fixture();
 t.after(()=>s.close());
 const db=s.forms.sqlite;
 for(const path of ['referrals-migration.sql','migrations/0013_cajita_commercial_amounts.sql',
  'migrations/0014_cajita_pickup_window.sql','migrations/0016_cajita_quantity.sql','migrations/0021_cajita_historical_offers.sql'])
  db.exec(readFileSync(path,'utf8'));
 const origin='https://cim-referrals-test.pages.dev';
 const env={...s.env,CAJITA_TEST_ENABLED:'true',CAJITA_TEST_ORIGIN:origin,STRIPE_SECRET_KEY:'sk_test_example',
  STRIPE_WEBHOOK_SECRET:'whsec_example',CAJITA_HISTORICAL_PROMOTION_ENABLED:'true'};
 const token='a'.repeat(64),contact='sandbox-member',customer='cus_SandboxMember';
 db.prepare('INSERT INTO cajita_historical_members VALUES(?,?)').run('b'.repeat(64),contact);
 db.prepare('INSERT INTO cajita_historical_offers(contact_id,stripe_customer_id,access_hash) VALUES(?,?,?)')
  .run(contact,customer,createHash('sha256').update(token).digest('hex'));
 let now=Date.parse('2026-12-10T12:00Z');
 t.mock.method(Date,'now',()=>now);
 const quote=access=>handleCajita(new Request(origin+'/api/cajita/checkout',{headers:{'X-Historical-Access':access}}),env);
 const browser='d'.repeat(64);
 const open=async(id,extra={})=>handleCajita(new Request(origin+'/api/cajita/checkout',{
  method:'POST',headers:{Origin:origin,'Content-Type':'application/json','CF-Connecting-IP':'192.0.2.1'},
  body:JSON.stringify({id,count:0,delivery:'pickup',total:3700,historicalAccess:token,historicalBrowser:browser,historicalCode:(await hash(env.AUDIT_HASH_SECRET,JSON.stringify(['cajita-historical-email-v1',contact,token,browser,Math.floor(now/900000)]))).slice(0,24),...extra}),
 }),env);
 const grant=()=>db.prepare('SELECT order_id FROM cajita_historical_offers').get().order_id;
 const sessions=new Map();
 let productPrice='3700';
 t.mock.method(globalThis,'fetch',async(url,{method,body})=>{
  if(method==='GET')return Response.json(sessions.get(url.split('/').at(-1)));
  assert.equal(body.get('customer'),customer);
  assert.equal(body.has('customer_email'),false);
  assert.equal(body.get('line_items[0][price_data][unit_amount]'),productPrice);
  const orderId=body.get('metadata[order_id]');
  const id='cs_test_'+orderId;
  const session={id,livemode:false,url:'https://checkout.stripe.com/c/pay/'+id,metadata:{order_id:orderId},customer};
  sessions.set(id,session);
  return Response.json(session);
 });
 const webhook=(type,id,more)=>{
  const raw=JSON.stringify({type,livemode:false,data:{object:{...sessions.get('cs_test_'+id),...more}}});
  const timestamp=Math.floor(now/1000);
  const signature=createHmac('sha256',env.STRIPE_WEBHOOK_SECRET).update(timestamp+'.'+raw).digest('hex');
  return handleStripeWebhook(new Request(origin+'/api/cajita/webhook',{
   method:'POST',headers:{'Stripe-Signature':'t='+timestamp+',v1='+signature},body:raw,
  }),env);
 };
 assert.equal((await quote('c'.repeat(64))).status,409);
 const offer=await (await quote(token)).json();
 assert.equal(offer.price-offer.historicalDiscount,3700);
 assert.equal(grant(),null);
 const first=crypto.randomUUID(),second=crypto.randomUUID();
 assert.equal((await open(first,{historicalCode:undefined})).status,403);
 assert.equal((await open(first,{historicalBrowser:'e'.repeat(64)})).status,403);
 assert.equal(grant(),null);
 assert.equal((await open(first,{count:1,total:3000})).status,409);
 assert.equal((await open(first,{quantity:2,total:9500})).status,409);
 assert.equal((await open(first)).status,200);
 assert.equal((await open(first)).status,200);
 assert.equal((await open(second)).status,409);
 assert.equal(grant(),first);
 assert.equal((await webhook('checkout.session.expired',first,{status:'expired'})).status,204);
 assert.equal(grant(),null);
 assert.equal((await open(second)).status,200);
 const payment={payment_status:'paid',currency:'eur',amount_total:3700};
 assert.equal((await webhook('checkout.session.completed',second,{...payment,customer:'cus_Other'})).status,409);
 assert.equal((await webhook('checkout.session.completed',second,payment)).status,204);
 assert.equal((await webhook('checkout.session.completed',second,payment)).status,204);
 assert.equal(grant(),second);
 assert.equal((await quote(token)).status,409);
 const paid=db.prepare("SELECT count(*) AS quantity FROM cajita_orders WHERE state='paid' AND discount_cents=2100").get();
 assert.equal(paid.quantity,1);
 now=Date.parse('2026-12-31T23:00Z');
 assert.equal((await quote(token)).status,409);
 const member='b'.repeat(64),at='2026-12-10T12:00:00Z';
 db.exec(readFileSync('migrations/0017_direct_welcome.sql','utf8'));
 db.prepare('INSERT INTO referral_owners VALUES(?,?,?,?)').run(member,'a'.repeat(24),'unused',at);
 db.prepare("INSERT INTO referral_signups(subject_hash,owner_hash,email_cipher,request_id,status,created_at,confirmed_at) VALUES(?,?,?,?,'confirmed',?,?)")
  .run('subject',member,'unused','legacy-request',at,at);
 db.prepare("INSERT INTO referral_coupons(coupon_id,owner_hash,source_subject_hash,kind,created_at,value_cents) VALUES(?,?,?,'referrer',?,500)")
  .run('legacy-coupon',member,'subject',at);
 const fallback=await quote(token);
 assert.equal(fallback.headers.get('Cache-Control'),'no-store');
 assert.deepEqual((await fallback.json()).couponValues,[500]);
 productPrice='6500';
 const legacy=crypto.randomUUID();
 assert.equal((await open(legacy,{count:1,total:6500})).status,200);
 assert.equal((await webhook('checkout.session.completed',legacy,{...payment,amount_total:6500})).status,204);
 assert.ok(db.prepare("SELECT redeemed_at FROM referral_coupons WHERE coupon_id='legacy-coupon'").get().redeemed_at);
 assert.equal(grant(),second);
});

test('historical verification mails only the matching contact and binds the code to the requesting browser',async t=>{
 const {handleHistoricalVerification,assertHistoricalProof}=await import('../server/cajita-historical-verification.js');
 const s=await fixture();
 t.after(()=>s.close());
 const db=s.forms.sqlite;
 for(const path of ['referrals-migration.sql','migrations/0013_cajita_commercial_amounts.sql',
  'migrations/0014_cajita_pickup_window.sql','migrations/0016_cajita_quantity.sql','migrations/0021_cajita_historical_offers.sql'])
  db.exec(readFileSync(path,'utf8'));
 const env={...s.env,CAJITA_HISTORICAL_PROMOTION_ENABLED:'true',GETRESPONSE_CAMPAIGN_ID:'official'};
 const access='a'.repeat(64),browser='b'.repeat(64),address='member@example.test',contact='historicalMember';
 const owner=await hash(env.AUDIT_HASH_SECRET,'referral-v1:owner:'+address);
 db.prepare('INSERT INTO cajita_historical_members VALUES(?,?)').run(owner,contact);
 db.prepare('INSERT INTO cajita_historical_offers(contact_id,stripe_customer_id,access_hash) VALUES(?,?,?)')
  .run(contact,'cus_Test',createHash('sha256').update(access).digest('hex'));
 let lookupAddress='unrelated@example.test';
 let sent;
 t.mock.method(globalThis,'fetch',async(url,{body})=>{
  if(url==='https://api.getresponse.com/v3/contacts/'+contact)
   return Response.json({contactId:contact,campaign:{campaignId:'official'},email:lookupAddress});
  assert.equal(url,'https://api.resend.com/emails');
  sent=JSON.parse(body);
  return Response.json({id:'test'});
 });
 const request=()=>new Request('https://cimstudio.es/api/cajita/verify',{method:'POST',
  headers:{Origin:'https://cimstudio.es','CF-Connecting-IP':'192.0.2.1','Content-Type':'application/json'},
  body:JSON.stringify({access,browser,language:'en',email:'attacker@example.test'})});
 assert.equal((await handleHistoricalVerification(request(),env)).status,409);
 assert.equal(sent,undefined);
 lookupAddress=address;
 assert.equal((await handleHistoricalVerification(request(),env)).status,202);
 assert.deepEqual(sent.to,[address]);
 const code=sent.text.split('\n').at(-1);
 await assertHistoricalProof(env,{contact_id:contact},access,browser,code);
 await assert.rejects(assertHistoricalProof(env,{contact_id:contact},access,'c'.repeat(64),code),{status:403});
});

test('historical provisioning writes the closed cohort atomically and leaves keys inside Pages',async t=>{
 const {provisionHistoricalOffers}=await import('../server/cajita-historical-provision.js');
 const s=await fixture();
 t.after(()=>s.close());
 const db=s.forms.sqlite;
 for(const path of ['referrals-migration.sql','migrations/0013_cajita_commercial_amounts.sql',
  'migrations/0014_cajita_pickup_window.sql','migrations/0016_cajita_quantity.sql','migrations/0021_cajita_historical_offers.sql'])
  db.exec(readFileSync(path,'utf8'));
 const rows=Array.from({length:6},(_,i)=>({address:'test'+i+'@example.test',stripeCustomerId:'cus_Test'+i,accessHash:String(i).repeat(64)}));
 const env={...s.env,GETRESPONSE_CAMPAIGN_ID:'official',CAJITA_HISTORICAL_MANIFEST:JSON.stringify(rows)};
 let eligible=false,requests=0;
 t.mock.method(globalThis,'fetch',async url=>{
  requests++;
  const provider=new URL(url),query=provider.searchParams.get('query[email]');
  const contactId=query?query.split('@')[0]:provider.pathname.split('/').at(-1);
  const result={contactId,email:contactId+'@example.test',campaign:{campaignId:'official'},
   createdOn:contactId==='test5'&&!eligible?'2026-12-11T00:00:00Z':'2026-11-11T00:00:00Z'};
  return Response.json(query?[result]:result);
 });
 await assert.rejects(provisionHistoricalOffers(env),/historical eligibility/);
 assert.equal(db.prepare('SELECT count(*) AS count FROM cajita_historical_members').get().count,0);
 eligible=true;
 await provisionHistoricalOffers(env);
 assert.equal(db.prepare('SELECT count(*) AS count FROM cajita_historical_offers').get().count,6);
 assert.equal(db.prepare('SELECT owner_hash FROM cajita_historical_members WHERE contact_id=?').get('test0').owner_hash,
  await hash(env.AUDIT_HASH_SECRET,'referral-v1:owner:test0@example.test'));
 await provisionHistoricalOffers(env);
 assert.equal(requests,24);
});
