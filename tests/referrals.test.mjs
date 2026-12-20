import {handleNewsletterUnsubscribe,drainNewsletterUnsubscriptions,newsletterMarketingAllowed} from '../server/newsletter-unsubscribe.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHmac} from 'node:crypto';
import {handleReferralLink,handleReferralDashboard,handlePhaseOneClaim,recordDirectSignup,recordReferralSignup,reconcileReferrals} from '../server/referrals.js';
import {hash} from '../server/forms.js';
import {handlePublicNewsletter} from '../server/newsletter-public.js';
import {pickupWindow} from '../server/cajita-pricing.js';
import {cajitaPrice,handleCajita,handleStripeWebhook} from '../server/cajita.js';
import {fixture,policy} from './helpers/launch-fixture.mjs';
import {controlledTestBoundary} from '../server/controlled-test.js';
import {onRequest as reconcileTestRequest} from '../functions/api/referrals/reconcile-test.js';
import {onRequest as reconcileProductionRequest} from '../functions/api/referrals/reconcile.js';
import {publicSettings} from '../server/settings.js';
import {referralTurnstileTest,validReferralTurnstileProof} from '../server/referral-turnstile.js';
const page=readFileSync(new URL('../recomienda/index.html',import.meta.url),'utf8');
const client=readFileSync(new URL('../recomienda/recomienda.js',import.meta.url),'utf8');
const migration=readFileSync(new URL('../referrals-migration.sql',import.meta.url),'utf8');
test('Cajita price changes at midnight in Mallorca',()=>{
 assert.equal(cajitaPrice(Date.parse('2026-12-31T22:59:59.999Z')),5800);
 assert.equal(cajitaPrice(Date.parse('2026-12-31T23:00:00.000Z')),7000);
});
test('referral landing includes its forms and dashboard without an unavailable video',()=>{assert.match(page,/id="referral-form"/);assert.match(page,/id="dashboard"/);assert.match(page,/id="signup-form"/);assert.doesNotMatch(page,/id="video-frame"/)});
test('the personal invitation sends only code attribution',()=>{assert.match(client,/referralCode/);assert.doesNotMatch(client,/referrerEmail/);assert.match(client,/\/api\/subscribe/);assert.match(client,/\/api\/referrals\/link/);assert.match(client,/\/api\/referrals\/dashboard/)});
test('D1 schema separates pending signups and unused coupons',()=>{assert.match(migration,/referral_signups/);assert.match(migration,/referral_coupons/);assert.match(migration,/redeemed_at/);assert.match(migration,/UNIQUE\(source_subject_hash,kind\)/)});
test('disabled referral service fails closed',async()=>{const req=new Request('https://cimstudio.es/api/referrals/link',{method:'POST'});const result=await handleReferralLink(req,{});assert.equal(result.status,503);const dashboard=await handleReferralDashboard(new Request('https://cimstudio.es/api/referrals/dashboard'),{});assert.equal(dashboard.status,503);await recordReferralSignup({}, {email:'person@example.com',referralCode:'a'.repeat(24),requestId:'test'})});

test('historical members cannot enter referrals again or open the private referrals panel',async t=>{
 const s=await fixture();
 t.after(()=>s.close());
 const db=s.forms.sqlite;
 db.exec(migration);
 db.exec('CREATE TABLE cajita_historical_members(owner_hash TEXT PRIMARY KEY, contact_id TEXT UNIQUE NOT NULL)');
 const origin='https://cimstudio.es',address='historical@example.test',access='a'.repeat(48),code='b'.repeat(24);
 const env=Object.assign(s.env,{REFERRALS_ENABLED:'true',REFERRALS_AUTOMATION_ENABLED:'true',
  REFERRAL_WELCOME_ENABLED:'true',REFERRAL_WELCOME_START:'2000-01-01T00:00:00Z',
  REFERRAL_PHASE_ONE_CLAIMS_ENABLED:'true',CAJITA_HISTORICAL_MEMBERS_ENABLED:'true',
  NEWSLETTER_ORIGIN:origin,GETRESPONSE_CAMPAIGN_ID:'PL6jh'});
 const owner=await hash(env.AUDIT_HASH_SECRET,'referral-v1:owner:'+address);
 const token=await hash(env.AUDIT_HASH_SECRET,'referral-v1:token:'+access);
 db.prepare('INSERT INTO cajita_historical_members VALUES(?,?)').run(owner,'historical-contact');
 db.prepare('INSERT INTO referral_owners VALUES(?,?,?,?)').run(owner,code,'existing',new Date().toISOString());
 db.prepare('INSERT INTO referral_access VALUES(?,?,?,?)').run(token,owner,Date.now()+60000,new Date().toISOString());
 await recordDirectSignup(env,address,'new-opt-in');
 await recordReferralSignup(env,{email:'new@example.test',referralCode:code,requestId:'referred-by-historical'});
 assert.equal(db.prepare('SELECT count(*) AS total FROM referral_signups').get().total,0);
 const response=await handleReferralDashboard(new Request(origin+'/api/referrals/dashboard',{headers:{'X-Referral-Access':access}}),env);
 assert.equal(response.status,403);
 const claim=await handlePhaseOneClaim(new Request(origin+'/api/referrals/claim',{method:'POST'}),env);
 assert.equal(claim.status,503);
 assert.equal(db.prepare('SELECT count(*) AS total FROM referral_owners').get().total,1);
});

for(const preview of [false,true]){
test('referral, newsletter acceptance, DOI, email, test payment and coupon settlement ('+(preview?'private preview':'canonical signup')+')',async t=>{
 const s=await fixture();
 t.after(()=>s.close());
 s.forms.sqlite.exec(migration);
 s.forms.sqlite.exec(readFileSync('migrations/0013_cajita_commercial_amounts.sql','utf8'));
 s.forms.sqlite.exec(readFileSync('migrations/0014_cajita_pickup_window.sql','utf8'));
 s.forms.sqlite.exec(readFileSync('migrations/0016_cajita_quantity.sql','utf8'));
 s.forms.sqlite.exec(readFileSync('migrations/0017_direct_welcome.sql','utf8'));
 s.forms.sqlite.exec(readFileSync('migrations/0019_newsletter_unsubscriptions.sql','utf8'));
 s.forms.sqlite.exec(readFileSync('migrations/0020_newsletter_reconsent.sql','utf8'));
 const rows=table=>s.forms.sqlite.prepare('SELECT * FROM '+table).all();
 const origin=preview?'https://cim-referrals-test.pages.dev':'https://cimstudio.es';
 const shop=preview?origin:'https://checkout.example.test';
 const owner='owner@example.test',referred='professional@example.test',other='another@example.test',third='third@example.test',fourth='fourth@example.test';
 const campaign=preview?'preview-list':'PL6jh';
 const env=Object.assign(s.env,{
  REFERRALS_ENABLED:'true',REFERRALS_AUTOMATION_ENABLED:'true',NEWSLETTER_ENABLED:'true',
  NEWSLETTER_PUBLIC_ENABLED:'true',NEWSLETTER_PROVIDER:'getresponse-api-v3',
  NEWSLETTER_EVIDENCE_REVIEWED:'true',NEWSLETTER_VERIFIED:'true',NEWSLETTER_ORIGIN:origin,GETRESPONSE_CAMPAIGN_ID:campaign,
  CAJITA_TEST_ENABLED:'true',CAJITA_TEST_ORIGIN:shop,STRIPE_SECRET_KEY:'sk_test_simulated',
  STRIPE_WEBHOOK_SECRET:'whsec_simulated',
 });
 if(preview)Object.assign(env,{REFERRALS_TEST_MODE:'true',CONTROLLED_TEST_ORIGIN:origin,
  REFERRALS_TEST_EMAILS:[owner,referred,other,third,fourth,'direct@example.test','pedidos@cimstudio.es'].join(','),REFERRALS_TURNSTILE_TEST:'true',CAJITA_ORDER_EMAILS_ENABLED:'true'});
 const siteverify=referralTurnstileTest(env,origin);
 const token=action=>preview?'XXXX.DUMMY.TOKEN.XXXX':action;
 const post=(base,path,data)=>new Request(base+path,{
  method:'POST',headers:{Origin:base,'Content-Type':'application/json','CF-Connecting-IP':'192.0.2.1'},
  body:JSON.stringify(data),
 });
 const mail=[],sessions=new Map(),confirmed=new Set(),stripeCalls=[],contactDetails=new Map(),acceptedNotices=new Map();
 let retryCoupon=true,failedCoupon=null;
 let retryOrderConfirmation=preview;
 const fetcher=async(url,options)=>{
  if(url.includes('siteverify')){
   if(preview){
    assert.equal(options.body.get('secret'),siteverify.secretKey);
    assert.equal(options.body.get('response'),token());
    return Response.json({success:true,hostname:'example.com'});
   }
   return Response.json({success:true,hostname:new URL(origin).hostname,action:options.body.get('response')});
  }
  if(url.includes('/campaigns/'))return Response.json({campaignId:campaign,name:preview?'cim_studio_referral_test':'cim_studio_newsletter',optinTypes:{api:'double'}});
  if(url.includes('/contacts?')){
   const email=new URL(url).searchParams.get('query[email]');
   if(!confirmed.has(email))return Response.json([]);
   const contactId='simulation_'+[...confirmed].indexOf(email);
   const summary={contactId,email,campaign:{campaignId:campaign},createdOn:new Date().toISOString()};
   contactDetails.set(contactId,{...summary,customFieldValues:[{customFieldId:env.GETRESPONSE_SUBSCRIBER_TYPE_FIELD_ID,value:[email==='direct@example.test'?'particular':'profesional']}]});
   return Response.json([summary]);
  }
  if(url.includes('/contacts/'))return Response.json(contactDetails.get(url.split('/').at(-1)));
  if(url==='https://api.getresponse.com/v3/contacts'){
   assert.equal(JSON.parse(options.body).campaign.campaignId,campaign);
   return new Response(null,{status:202});
  }
  if(url==='https://api.resend.com/emails'){
   const message=JSON.parse(options.body);
   const key=options.headers['Idempotency-Key'];
   if(retryCoupon&&key?.startsWith('referral-coupon/')){
    retryCoupon=false;
    failedCoupon={key,message};
    return new Response(null,{status:503});
   }
   if(failedCoupon&&failedCoupon.key===key)assert.deepEqual(message,failedCoupon.message);
   if(retryOrderConfirmation&&message.subject.includes('Confirmación de compra')){
    retryOrderConfirmation=false;
    return new Response(null,{status:503});
   }
   if(key?.startsWith('referral-coupon/')){
    if(acceptedNotices.has(key)){
     assert.deepEqual(message,acceptedNotices.get(key));
     return Response.json({id:'simulated-replayed-notice'});
    }
    acceptedNotices.set(key,message);
   }
   mail.push(message);
   return Response.json({id:'simulation-'+mail.length});
  }
  if(options.method==='GET'){
   const session=[...sessions.values()].find(value=>url==='https://api.stripe.com/v1/checkout/sessions/'+value.id);
   assert.ok(session);
   return Response.json(session);
  }
  assert.equal(url,'https://api.stripe.com/v1/checkout/sessions');
  assert.equal(options.body.get('line_items[0][price_data][product_data][name]'),'Set de dos tazas de cortado');
  assert.equal(options.headers['Stripe-Version'],'2026-11-18.endive');
  assert.equal(options.body.get('allowed_payment_method_types[0]'),'card');
  assert.equal(options.body.has('payment_method_types[0]'),false);
  stripeCalls.push(options.body);
  const orderId=options.body.get('metadata[order_id]');
  const id='cs_test_'+orderId;
  const session={id,livemode:false,url:'https://checkout.stripe.com/c/pay/'+id,metadata:{order_id:orderId}};
  const total=[0,1,2].reduce((sum,i)=>sum+
   Number(options.body.get('line_items['+i+'][price_data][unit_amount]'))*Number(options.body.get('line_items['+i+'][quantity]')),0);
  sessions.set(orderId,{...session,amount_total:total,currency:'eur'});
  return Response.json(session);
 };
 t.mock.method(globalThis,'fetch',fetcher);
 if(!preview){
  const secret='production-simulation-only-at-least-32-characters';
  const production={...env,SITE_LIVE:'true',CONTROLLED_TEST_MODE:'false',REFERRALS_CRON_SECRET:secret};
  const request=(credential,host=origin)=>new Request(host+'/api/referrals/reconcile',{
   method:'POST',headers:{Authorization:'Bearer '+credential},
  });
  assert.equal((await reconcileProductionRequest({request:request(secret),env:production})).status,204);
  assert.equal((await reconcileProductionRequest({request:request(secret+'x'),env:production})).status,403);
  assert.equal((await reconcileProductionRequest({request:request(secret,shop),env:production})).status,404);
  assert.equal((await reconcileProductionRequest({request:request(secret),env:{...production,CONTROLLED_TEST_MODE:'true'}})).status,404);
  assert.equal((await reconcileProductionRequest({request:request(secret),env:{...production,RESEND_API_KEY:''}})).status,503);
 }
 if(preview){
  const protectedRequest=await controlledTestBoundary(new Request(origin+'/recomienda/'),env);
  assert.equal(protectedRequest.status,401);
  assert.equal(await controlledTestBoundary(post(origin,'/api/webhooks/stripe',{}),env),null);
  const cronRequest=secret=>new Request(origin+'/api/referrals/reconcile-test',{
   method:'POST',headers:{Authorization:'Bearer '+secret},
  });
  const cronSecret='simulation-only-secret-at-least-32-characters';
  env.REFERRALS_TEST_CRON_SECRET=cronSecret;
  assert.equal(await controlledTestBoundary(cronRequest('wrong'),env),null);
  assert.equal((await reconcileTestRequest({request:cronRequest('wrong'),env})).status,403);
  assert.equal((await reconcileTestRequest({request:cronRequest(cronSecret),env})).status,204);
  assert.equal((await reconcileTestRequest({request:cronRequest(cronSecret),env:{...env,REFERRALS_TEST_MODE:'false'}})).status,404);
  assert.equal(publicSettings(env,new URL(origin)).enabled.subscribe,true);
  assert.equal(publicSettings(env,new URL(origin)).siteKey,siteverify.siteKey);
  assert.equal(publicSettings(env,new URL('https://cimstudio.es')).enabled.subscribe,false);
  assert.equal(referralTurnstileTest(env,'https://cimstudio.es'),null);
  assert.equal(referralTurnstileTest({...env,CONTROLLED_TEST_MODE:'false'},origin),null);
  assert.equal(validReferralTurnstileProof({success:true,hostname:'example.com'},{test:null,token:token(),hostname:'cimstudio.es',action:'subscribe'}),false);
  assert.equal(validReferralTurnstileProof({success:true,hostname:'example.com'},{test:siteverify,token:'different'}),false);
  const blocked=await handlePublicNewsletter(post(origin,'/api/subscribe',{...s.data,email:'excluded@example.test'}),env,{policy,fetcher,logger:()=>{}});
  assert.equal(blocked.status,403);
 }
 assert.equal((await handleReferralLink(post(origin,'/api/referrals/link',{email:owner,token:token('referral')}),env)).status,202);
 const referralCode=rows('referral_owners')[0].code;
 const personalUrl=origin+'/recomienda/?r='+referralCode;
 assert.deepEqual(mail[0],{from:env.MAIL_FROM,to:[owner],subject:'Tu enlace personal para recomendar CIM Studio',text:
  'Gracias por ayudar a dar a conocer CIM Studio.\n\nAqui tienes tu enlace personal:\n\n'+personalUrl+'\n\nCompartelo con interioristas, arquitectos o profesionales del sector.\nAsí ambos podréis disfrutar de vuestro descuento de 7 € en la compra del set de dos tazas de cortado.'});
 assert.equal(rows('referral_access').length,0);
 assert.equal((await handleReferralLink(post(origin,'/api/referrals/link',{email:owner,token:token('referral'),purpose:'dashboard'}),env)).status,202);
 const access=mail[1].text.match(/#acceso=([a-f0-9]{48})/)[1];
 const dashboard=(credential=access)=>handleReferralDashboard(new Request(origin+'/api/referrals/dashboard',{headers:{'X-Referral-Access':credential}}),env);
 const {url}=await (await dashboard()).json();
 assert.equal(url,personalUrl);
 for(const [email,attribution] of [[referred,{referralCode:new URL(url).searchParams.get('r'),referrerEmail:other}],[other,{referrerEmail:owner}]]){
  const signup=await handlePublicNewsletter(post(origin,'/api/subscribe',{
   ...s.data,email,subscriberType:'profesional',token:token('subscribe'),requestId:crypto.randomUUID(),...attribution,
  }),env,{policy,fetcher});
  assert.equal(signup.status,202);
  assert.deepEqual(await signup.json(),{ok:true,subscription:'confirmation_required',referralConfirmation:true});
 }
 const duplicate=await handlePublicNewsletter(post(origin,'/api/subscribe',{
  ...s.data,email:referred,subscriberType:'profesional',token:token('subscribe'),
  requestId:crypto.randomUUID(),referralCode,
 }),env,{policy,fetcher});
 assert.deepEqual(await duplicate.json(),{ok:true,subscription:'request_recorded'});
 assert.equal(await recordReferralSignup(env,{email:owner,referralCode,requestId:crypto.randomUUID()}),undefined);
 assert.equal(await recordReferralSignup(env,{email:owner,referralCode:'f'.repeat(24),requestId:crypto.randomUUID()}),undefined);
 for(const invalidCode of ['',null,'malformed','f'.repeat(24)]){
  assert.equal(await recordReferralSignup(env,{
   email:'unattributed@example.com',referralCode:invalidCode,referrerEmail:owner,requestId:crypto.randomUUID(),
  }),undefined);
 }
 await reconcileReferrals(env);
 assert.equal(rows('referral_coupons').length,0);
 assert.equal(mail.length,2);
 confirmed.add(referred);
 s.forms.sqlite.exec('UPDATE referral_poll SET next_at=0');
 await reconcileReferrals(env);
 assert.equal(rows('referral_coupons').length,2);
 assert.equal(mail.length,3);
 await reconcileReferrals(env);
 assert.equal(mail.length,4);
 const couponLinks=new Map();
 for(const message of mail.slice(2,4)){
  const [recipient]=message.to;
  assert.equal(message.subject,'Ya tienes 7 € de descuento en CIM STUDIO');
  const links=[...message.html.matchAll(/href="([^"]+)"/g)].map(match=>new URL(match[1]));
  const [panelUrl,shopUrl]=links;
  const credential=panelUrl.hash.slice('#acceso='.length);
  assert.match(credential,/^[a-f0-9]{48}$/);
  const expectedLinks=[origin+'/recomienda/#acceso='+credential,origin+'/cajita/#acceso='+credential];
  if(recipient===referred)expectedLinks.push(origin+'/recomienda/#mi-enlace');
  assert.deepEqual(links.map(link=>link.href),expectedLinks);
  const next=recipient===referred
   ?'¿Quieres conseguir más descuentos?\n\nObtén tu propio enlace personal y recomienda CIM Studio a otros profesionales del sector.\n\nObtener mi enlace personal: '+expectedLinks[2]
   :'Puedes conseguir hasta dos cupones de 7 € recomendando CIM Studio a otros profesionales.';
  assert.equal(message.text,'Ya tienes 7 € de descuento acumulados en esta dirección de correo electrónico.\n\nAhora puedes:\n\n- Consultar mis descuentos: '+
   panelUrl.href+'\n- Comprar el set de dos tazas de cortado: '+shopUrl.href+'\n\n'+next+'\n\nGracias por formar parte,\n\nUn abrazo,\n\nMagda y Cati');
  const balance=await (await dashboard(credential)).json();
  assert.equal(balance.availableCoupons,1);
  assert.equal(balance.usedCoupons,0);
  assert.equal(balance.url===personalUrl,recipient===owner);
  couponLinks.set(recipient,credential);
 }
 assert.equal(couponLinks.size,2);
 assert.notEqual(couponLinks.get(owner),couponLinks.get(referred));
 const invalidToken=couponLinks.get(owner).replace(/^./,digit=>digit==='a'?'b':'a');
 assert.equal((await dashboard(invalidToken)).status,403);
 confirmed.add(other);
 s.forms.sqlite.exec('UPDATE referral_poll SET next_at=0');
 await reconcileReferrals(env);
 await reconcileReferrals(env);
 assert.equal(rows('referral_coupons').length,4);
 assert.equal(rows('referral_coupon_delivery').length,4);
 assert.equal(mail.length,6);
 assert.equal((await (await dashboard()).json()).availableCoupons,2);

 const {price,shipping}=await (await handleCajita(new Request(shop+'/api/cajita/checkout'),env)).json();
 assert.equal(shipping,1040);
 const address={country:'ES',postal_code:'07420',name:'CIM Test',city:'Sa Pobla',line1:'Carrer de prova 1'};
 const start=(id,count=2,envOverride=env,delivery='pickup',extras={})=>handleCajita(post(shop,'/api/cajita/checkout',{
  id,count,delivery,access,total:price-700*count+(delivery==='shipping'?shipping:0),
  shipTo:delivery==='shipping'?address:undefined,...extras,
 }),envOverride);
 const first=crypto.randomUUID();
 assert.equal((await start(first,2,{...env,STRIPE_SECRET_KEY:'sk_live_simulated'})).status,503);
 const stalePrice=await start(first,2,env,'pickup',{total:1});
 assert.equal((await stalePrice.json()).error,'price_changed');
 assert.equal((await start(first,4)).status,400);
 for(const postal_code of ['35001','38001','51001','52001','00000','75001','7420','28A01']){
  const rejected=await start(crypto.randomUUID(),2,env,'shipping',{shipTo:{...address,postal_code}});
  assert.equal(rejected.status,422);
  assert.equal((await rejected.json()).error,'shipping_zone');
 }
 const foreign=await start(first,2,env,'shipping',{shipTo:{...address,country:'FR'}});
 assert.equal(foreign.status,422);
 assert.equal(stripeCalls.length,0);
 assert.equal(rows('cajita_orders').length,0);
 assert.equal((await start(crypto.randomUUID(),2,env,'pickup',{access:couponLinks.get(referred)})).status,409);
 assert.equal(stripeCalls.length,0);
 assert.equal((await start(first)).status,200);
 assert.equal(sessions.get(first).amount_total,price-1400);
 assert.equal((await (await dashboard()).json()).usedCoupons,0);
 assert.equal((await start(crypto.randomUUID(),1)).status,409);
 assert.equal((await start(first)).status,200);
 const webhook=(id,type,session,valid=true)=>{
  const raw=JSON.stringify({livemode:false,type:'checkout.session.'+type,data:{object:{...sessions.get(id),...session}}});
  const time=String(Math.floor(Date.now()/1000));
  const mac=createHmac('sha256',valid?env.STRIPE_WEBHOOK_SECRET:'wrong').update(time+'.'+raw).digest('hex');
  return handleStripeWebhook(new Request(shop+'/api/webhooks/stripe',{method:'POST',headers:{'Stripe-Signature':'t='+time+',v1='+mac},body:raw}),env);
 };
 assert.equal((await webhook(first,'expired',{status:'expired'},false)).status,400);
 assert.equal((await webhook(first,'expired',{status:'expired'})).status,204);
 assert.equal((await (await dashboard()).json()).availableCoupons,2);
 const second=crypto.randomUUID();
 assert.equal((await start(second,2,env,'shipping')).status,200);
 assert.equal(sessions.get(second).amount_total,price-1400+1040);
 const stripeShipping=stripeCalls.at(-1);
 assert.equal(stripeShipping.get('line_items[0][price_data][unit_amount]'),String(price-1400));
 assert.equal(stripeShipping.get('line_items[1][price_data][unit_amount]'),'1040');
 assert.equal(stripeShipping.get('payment_intent_data[shipping][address][postal_code]'),'07420');
 assert.equal(stripeShipping.get('payment_intent_data[shipping][address][country]'),'ES');
 assert.equal(stripeShipping.has('shipping_address_collection[allowed_countries][0]'),false);
 assert.equal((await webhook(second,'completed',{payment_status:'paid',amount_total:1})).status,409);
 const payment={payment_status:'paid',customer_details:{email:referred}};
 if(preview){
  assert.equal((await webhook(second,'completed',payment)).status,503);
  assert.equal(rows('cajita_order_mail').length,1);
  assert.equal(rows('cajita_orders').find(order=>order.id===second).state,'paid');
 }
 for(let i=0;i<2;i++)assert.equal((await webhook(second,'completed',payment)).status,204);
 if(preview){
  assert.equal(rows('cajita_order_mail').length,2);
  assert.deepEqual(mail.slice(-2).map(message=>message.to),[['pedidos@cimstudio.es'],[referred]]);
  assert.match(mail.at(-1).text,/Transporte: 10,40/);
 }
 assert.equal(rows('referral_coupons').filter(coupon=>coupon.redeemed_at).length,2);
 assert.equal((await (await dashboard()).json()).availableCoupons,0);
 assert.equal((await (await dashboard(couponLinks.get(owner))).json()).usedCoupons,2);
 assert.equal((await (await dashboard(couponLinks.get(referred))).json()).availableCoupons,1);

 // Redeemed rewards still count toward the lifetime limit. Referred subscribers
 // continue to receive their personal coupon after their referrer reaches it.
 const referrerHash=rows('referral_owners').find(row=>row.code===referralCode).owner_hash;
 for(const address of [third,fourth]){
  const signup=post(origin,'/api/subscribe',{
   ...s.data,email:address,subscriberType:'profesional',token:token('subscribe'),requestId:crypto.randomUUID(),referralCode,
  });
  signup.headers.set('CF-Connecting-IP',address===third?'192.0.2.3':'192.0.2.4');
  assert.equal((await handlePublicNewsletter(signup,env,{policy,fetcher})).status,202);
  confirmed.add(address);
  s.forms.sqlite.exec('UPDATE referral_poll SET next_at=0');
  await reconcileReferrals(env);
 }
 const earned=rows('referral_coupons').filter(c=>c.kind==='referrer'&&c.owner_hash===referrerHash);
 assert.equal(earned.length,2);
 assert.deepEqual(earned.map(c=>c.value_cents),[700,700]);
 await reconcileReferrals(env);
 assert.equal(rows('referral_coupons').filter(c=>c.kind==='referrer'&&c.owner_hash===referrerHash).length,2);
 assert.equal(rows('referral_coupons').filter(c=>c.kind==='referred').length,4);
 // The old coupon examples below use a separate redemption state.
 s.forms.sqlite.prepare("UPDATE referral_coupons SET redeemed_at=? WHERE owner_hash=? AND kind='referrer' AND redeemed_at IS NULL")
  .run(new Date().toISOString(),referrerHash);

 // Build up a new balance while two earlier coupons remain redeemed.
 const issuedOwner=rows('referral_owners').find(row=>row.code===referralCode).owner_hash;
 const seedCoupon=(expired=false,denomination=500)=>{
  const subject=crypto.randomUUID(),id=crypto.randomUUID(),at=new Date().toISOString();
  const db=s.forms.sqlite;
  db.prepare("INSERT INTO referral_signups(subject_hash,owner_hash,email_cipher,request_id,status,created_at,confirmed_at) VALUES(?,?,?,?,'confirmed',?,?)")
   .run(subject,issuedOwner,'unused',crypto.randomUUID(),at,at);
  const insert=db.prepare('INSERT INTO referral_coupons(coupon_id,owner_hash,source_subject_hash,kind,created_at,value_cents) VALUES(?,?,?,?,?,?)');
  insert.run(id,issuedOwner,subject,'referrer',at,denomination);
  const referredId=crypto.randomUUID();
  insert.run(referredId,subject,subject,'referred',at,denomination);
  const delivered=db.prepare('INSERT INTO referral_coupon_delivery(coupon_id,delivered_at) VALUES(?,?)');
  delivered.run(referredId,at);
  if(expired){
   db.prepare('INSERT INTO referral_coupon_state(coupon_id,expires_at) VALUES(?,?)').run(id,Date.now()-60000);
   delivered.run(id,at);
  }
 };
 seedCoupon(true);
 for(const [total,denomination] of [[7,700],[14,700],[21,700],[26,500],[31,500]]){
  seedCoupon(false,denomination);
  await reconcileReferrals(env);
  const notice=mail.at(-1);
  assert.equal(notice.subject,'Ya tienes '+total+' € de descuento en CIM STUDIO');
  assert.ok(notice.text.startsWith('Ya tienes '+total+' € de descuento acumulados en esta dirección de correo electrónico.'));
 }
 assert.equal((await (await dashboard()).json()).availableCoupons,5);
 const emailsBeforeBatch=mail.length,deliveryBeforeBatch=rows('referral_coupon_delivery').length;
 seedCoupon();
 seedCoupon();
 retryCoupon=true;
 await reconcileReferrals(env);
 assert.equal(mail.length,emailsBeforeBatch);
 const grouped=rows('referral_coupon_notice_members').filter(row=>row.notice_id===failedCoupon.key.split('/')[1]);
 assert.equal(grouped.length,2);
 await Promise.all([reconcileReferrals(env),reconcileReferrals(env)]);
 await reconcileReferrals(env);
 assert.equal(mail.length,emailsBeforeBatch+1);
 assert.equal(mail.at(-1).subject,'Ya tienes 41 € de descuento en CIM STUDIO');
 assert.equal(rows('referral_coupon_delivery').length,deliveryBeforeBatch+4);
 assert.equal((await (await dashboard()).json()).availableCoupons,7);
 const referredAccess=couponLinks.get(referred);
 const before=await (await dashboard(referredAccess)).json();
 const ownersBefore=rows('referral_owners').length,couponsBefore=rows('referral_coupons').length;
 for(let i=0;i<2;i++){
  assert.equal((await handleReferralLink(post(origin,'/api/referrals/link',{email:referred,token:token('referral')}),env)).status,202);
  assert.ok(mail.at(-1).text.includes('\n\n'+before.url+'\n\n'));
 }
 assert.equal(rows('referral_owners').length,ownersBefore);
 assert.equal(rows('referral_coupons').length,couponsBefore);
 assert.deepEqual(await (await dashboard(referredAccess)).json(),before);
 env.NEWSLETTER_AUTO_UNSUBSCRIBE='true';
 const direct='direct@example.test';
 env.REFERRAL_WELCOME_START=new Date().toISOString();
 if(!preview)env.REFERRAL_WELCOME_ENABLED='true';
 const signupDirect=extra=>handlePublicNewsletter(post(origin,'/api/subscribe',{
  ...s.data,email:direct,subscriberType:'particular',token:token('subscribe'),requestId:crypto.randomUUID(),...extra
 }),env,{policy,fetcher});
 assert.equal((await signupDirect({})).status,202);
 const directRow=rows('referral_signups').find(row=>row.owner_hash===null);
 assert.ok(directRow);
 const personal=()=>rows('referral_coupons').filter(c=>c.source_subject_hash===directRow.subject_hash);
 await reconcileReferrals(env);assert.equal(personal().length,0);
 confirmed.add(direct);
 s.forms.sqlite.exec('UPDATE referral_poll SET next_at=0');
 await reconcileReferrals(env);
 await signupDirect({subscriberType:'profesional',referralCode});
 await reconcileReferrals(env);
 assert.deepEqual(personal().map(c=>[c.kind,c.value_cents]),[['referred',700]]);
 const directMessages=mail.filter(m=>m.to.includes(direct));
 assert.equal(directMessages.length,1);
 {
  assert.equal(directMessages[0].subject,'Ya formas parte de CiM Studio');
  assert.match(directMessages[0].text,/\/cajita\/\?lang=es#acceso=[a-f0-9]{48}/);
  assert.match(directMessages[0].html,/\/\?mostres=1&amp;lang=es/);
  const key=directMessages[0].text.match(/\/baja\/\?lang=es#baja=([a-f0-9]{64})/)[1];
  assert.ok(directMessages[0].html.includes('/baja/?lang=es#baja='+key));
  assert.doesNotMatch(directMessages[0].text,/mailto:/);
  const couponsBeforeWithdrawal=rows('referral_coupons');
  const getResponseContact={email:direct,contactId:'direct-contact',campaign:{campaignId:campaign}};
  let listed=true,operations=0,failVerification=true;
  const unsubscribeFetch=async(input,options)=>{
   const url=new URL(input);
   if(url.pathname.endsWith('/campaigns/'+campaign))return fetcher(input,options);
   if(url.hostname==='api.getresponse.com'&&url.pathname.endsWith('/contacts')){
    assert.equal(url.searchParams.get('query[campaignId]'),campaign);
    assert.equal(url.searchParams.get('query[email]'),direct);
    if(!listed&&failVerification)return new Response(null,{status:503});
    return Response.json([
     ...(listed?[getResponseContact]:[]),
     {...getResponseContact,contactId:'different-list',campaign:{campaignId:'elsewhere'}},
    ]);
   }
   if(url.hostname==='api.getresponse.com'){
    assert.equal(url.pathname,'/v3/contacts/direct-contact');
    if(options.method==='GET')return Response.json({...getResponseContact,status:'active',createdOn:new Date().toISOString()});
    assert.equal(options.method,'DELETE');
    listed=false; confirmed.delete(direct);
    operations++;
    return new Response(null,{status:204});
   }
   throw Error('Unexpected non-GetResponse request');
  };
  const path='/api/unsubscribe';
  const withdrawEnv=preview?env:{...env,CONTROLLED_TEST_MODE:'false'};
  const withdraw=(token,confirm)=>handleNewsletterUnsubscribe(post(origin,path,{token,confirm}),withdrawEnv,unsubscribeFetch);
  assert.equal((await handleNewsletterUnsubscribe(new Request(origin+path),withdrawEnv,unsubscribeFetch)).status,405);
  assert.equal((await withdraw(key,false)).status,400);
  assert.equal((await withdraw('f'.repeat(64),true)).status,404);
  assert.equal(operations,0);
  assert.deepEqual(await (await withdraw(key,true)).json(),{state:'pending'});
  assert.equal(listed,false);
  assert.equal(await newsletterMarketingAllowed(withdrawEnv,directRow.subject_hash,direct,unsubscribeFetch),false);
  assert.equal((await signupDirect({})).status,409);
  failVerification=false;
  s.forms.sqlite.exec('UPDATE newsletter_unsubscriptions SET next_attempt=0');
  await drainNewsletterUnsubscriptions(withdrawEnv,unsubscribeFetch);
  assert.deepEqual(await (await withdraw(key,true)).json(),{state:'unsubscribed'});
  assert.equal(operations,1);
  assert.equal(await newsletterMarketingAllowed(withdrawEnv,directRow.subject_hash,direct,unsubscribeFetch),false);
  assert.deepEqual(rows('referral_coupons'),couponsBeforeWithdrawal);
  assert.equal((await signupDirect({})).status,202);
  s.forms.sqlite.exec('UPDATE newsletter_unsubscriptions SET next_attempt=0');
  await drainNewsletterUnsubscriptions(withdrawEnv,unsubscribeFetch);
  assert.equal(rows('newsletter_reconsents').length,0);
  assert.equal(await newsletterMarketingAllowed(withdrawEnv,directRow.subject_hash,direct,unsubscribeFetch),false);
  listed=true;
  s.forms.sqlite.exec('UPDATE newsletter_unsubscriptions SET next_attempt=0');
  await drainNewsletterUnsubscriptions(withdrawEnv,unsubscribeFetch);
  assert.equal(rows('newsletter_reconsents').length,1);
  assert.equal(await newsletterMarketingAllowed(withdrawEnv,directRow.subject_hash,direct,unsubscribeFetch),true);
  assert.deepEqual(rows('referral_coupons'),couponsBeforeWithdrawal);
  assert.equal(mail.filter(m=>m.to.includes(direct)).length,1);

 }
 if(!preview){
  const historical='phase-one@example.test';
  delete env.REFERRAL_WELCOME_ENABLED;
  s.forms.sqlite.exec('DELETE FROM form_rate_limits');
  assert.equal((await signupDirect({email:historical})).status,202);
  s.forms.sqlite.exec('DELETE FROM form_rate_limits');
  assert.equal((await handleReferralLink(post(origin,'/api/referrals/link',{
   email:historical,token:token('referral'),purpose:'dashboard',
  }),env)).status,202);
  const historicalAccess=mail.find(m=>m.to.includes(historical)).text.match(/#acceso=([a-f0-9]{48})/)[1];
  const claim=(key=historicalAccess)=>handlePhaseOneClaim(new Request(origin+'/api/referrals/claim',{
   method:'POST',headers:{Origin:origin,'CF-Connecting-IP':'192.0.2.1','X-Referral-Access':key},
  }),env);
  assert.equal((await claim()).status,503);
  Object.assign(env,{REFERRAL_PHASE_ONE_CLAIMS_ENABLED:'true',
   REFERRAL_PHASE_ONE_START:new Date(Date.now()-60000).toISOString(),
   REFERRAL_WELCOME_START:new Date().toISOString()});
  assert.equal((await claim('a'.repeat(48))).status,403);
  assert.equal((await claim()).status,409);
  confirmed.add(historical);
  assert.deepEqual((await Promise.all([claim(),claim()])).map(result=>result.status),[200,200]);
  const historicalPanel=await (await dashboard(historicalAccess)).json();
  assert.deepEqual(historicalPanel.couponValues,[700]);
  assert.equal(mail.filter(m=>m.to.includes(historical)).length,1);
 }
 for(const quantity of [2,3]){
  s.forms.sqlite.exec('DELETE FROM form_rate_limits');
  const id=crypto.randomUUID(),count=quantity===2?0:1;
  const total=quantity*(price+1040)-count*700;
  const response=await start(id,count,env,'shipping',{quantity,total});
  assert.equal(response.status,200);
  assert.equal(sessions.get(id).amount_total,total);
  assert.equal(rows('cajita_orders').find(o=>o.id===id).quantity,quantity);
 }

});
}

test('Shipping eligibility accepts other Balearic islands and mainland provinces',async t=>{
 const s=await fixture();
 t.after(()=>s.close());
 s.forms.sqlite.exec(migration);
 s.forms.sqlite.exec(readFileSync('migrations/0013_cajita_commercial_amounts.sql','utf8'));
 s.forms.sqlite.exec(readFileSync('migrations/0014_cajita_pickup_window.sql','utf8'));
 s.forms.sqlite.exec(readFileSync('migrations/0016_cajita_quantity.sql','utf8'));
 s.forms.sqlite.exec(readFileSync('migrations/0017_direct_welcome.sql','utf8'));
 const origin='https://checkout.example.test';
 Object.assign(s.env,{CAJITA_TEST_ENABLED:'true',CAJITA_TEST_ORIGIN:origin,STRIPE_SECRET_KEY:'sk_test_simulated',STRIPE_WEBHOOK_SECRET:'whsec_simulated'});
 t.mock.method(globalThis,'fetch',async(_url,{body})=>Response.json({
  livemode:false,id:'cs_test_'+body.get('metadata[order_id]'),url:'https://checkout.stripe.com/c/pay/simulation',
 }));
 for(const [postal_code,city] of [['07701','Maó'],['07800','Eivissa'],['28001','Madrid'],['50001','Zaragoza']]){
  const response=await handleCajita(new Request(origin+'/api/cajita/checkout',{
   method:'POST',headers:{Origin:origin,'CF-Connecting-IP':'192.0.2.1','Content-Type':'application/json'},
   body:JSON.stringify({id:crypto.randomUUID(),count:0,total:cajitaPrice()+1040,delivery:'shipping',
    shipTo:{country:'ES',postal_code,city,name:'CIM Test',line1:'Calle de prueba 1'}}),
  }),s.env);
  assert.equal(response.status,200);
 }
});

test('checkout preserves the December quote when payment settles after midnight in Mallorca',async t=>{
 const s=await fixture();
 t.after(()=>s.close());
 s.forms.sqlite.exec(migration);
 s.forms.sqlite.exec(readFileSync('migrations/0013_cajita_commercial_amounts.sql','utf8'));
 s.forms.sqlite.exec(readFileSync('migrations/0014_cajita_pickup_window.sql','utf8'));
 s.forms.sqlite.exec(readFileSync('migrations/0016_cajita_quantity.sql','utf8'));
 s.forms.sqlite.exec(readFileSync('migrations/0017_direct_welcome.sql','utf8'));
 const origin='https://checkout.example.test',endpoint=origin+'/api/cajita/checkout';
 Object.assign(s.env,{CAJITA_TEST_ENABLED:'true',CAJITA_TEST_ORIGIN:origin,STRIPE_SECRET_KEY:'sk_test_simulated',STRIPE_WEBHOOK_SECRET:'whsec_simulated'});
 let at=Date.parse('2026-12-31T22:59:59Z');
 t.mock.method(Date,'now',()=>at);
 const amounts=[];
 t.mock.method(globalThis,'fetch',async(url,{body,method})=>{
  if(method==='GET')return Response.json({livemode:false,id:url.split('/').at(-1),url:'https://checkout.stripe.com/c/pay/simulation'});
  amounts.push(Number(body.get('line_items[0][price_data][unit_amount]')));
  return Response.json({livemode:false,id:'cs_test_'+body.get('metadata[order_id]'),url:'https://checkout.stripe.com/c/pay/simulation'});
 });
 const start=(id,total)=>handleCajita(new Request(endpoint,{
  method:'POST',headers:{Origin:origin,'CF-Connecting-IP':'192.0.2.1','Content-Type':'application/json'},
  body:JSON.stringify({id,count:0,total,delivery:'pickup'}),
 }),s.env);
 const december=crypto.randomUUID();
 assert.equal((await start(december,5800)).status,200);
 at=Date.parse('2026-12-31T23:00:00Z');
 assert.equal((await start(december,5800)).status,200);
 assert.equal((await start(crypto.randomUUID(),5800)).status,409);
 assert.equal((await start(crypto.randomUUID(),7000)).status,200);
 assert.deepEqual(amounts,[5800,7000]);
 const raw=JSON.stringify({livemode:false,type:'checkout.session.completed',data:{object:{
  livemode:false,id:'cs_test_'+december,metadata:{order_id:december},payment_status:'paid',currency:'eur',amount_total:5800,
 }}});
 const time=String(at/1000);
 const signature=createHmac('sha256',s.env.STRIPE_WEBHOOK_SECRET).update(time+'.'+raw).digest('hex');
 const payment=await handleStripeWebhook(new Request(origin+'/api/webhooks/stripe',{
  method:'POST',headers:{'Stripe-Signature':'t='+time+',v1='+signature},body:raw,
 }),s.env);
 assert.equal(payment.status,204);
 const row=s.forms.sqlite.prepare('SELECT subtotal,state FROM cajita_orders WHERE id=?').get(december);
 assert.deepEqual({...row},{subtotal:5800,state:'paid'});
});

test('campaign pickup dates use Madrid midnight throughout 16, 17 and 31 December',()=>{
 const first='24 de diciembre de 2026, de 15:00 a 18:00 h';
 const second='4 de enero de 2027, de 15:00 a 18:00 h';
 for(const [iso,expected] of [
  ['2026-12-15T23:00:00Z',first],['2026-12-16T22:59:59.999Z',first],
  ['2026-12-16T23:00:00Z',second],['2026-12-17T22:59:59Z',second],
  ['2026-12-31T22:59:59.999Z',second],['2026-12-31T23:00:00Z',null],
 ]) assert.equal(pickupWindow(Date.parse(iso)),expected,iso);
});
