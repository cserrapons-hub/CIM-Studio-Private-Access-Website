import {verifyConsentEvidence} from './getresponse-controlled.js';
import {json,readJson,hash,Rejection} from './forms.js';
import {readGetResponse,verifyNewsletter} from './getresponse-newsletter.js';
import {ORIGIN,CAMPAIGN,referralTest} from './referral-environment.js';
import {referralTurnstileTest,validReferralTurnstileProof} from './referral-turnstile.js';
import {COUPON_CENTS,LEGACY_COUPON_CENTS,MAX_REFERRAL_REWARDS} from './cajita-pricing.js';
import {availableCoupon} from './referral-coupon-availability.js';
import {referralWelcome} from './referral-welcome.js';
import {drainNewsletterUnsubscriptions,newsletterMarketingAllowed,newsletterUnsubscribeLink} from './newsletter-unsubscribe.js';
export {ORIGIN} from './referral-environment.js';
const validEmail=e=>typeof e==='string'&&e.length<=254&&/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(e.trim());
const email=e=>e.trim().toLowerCase();
const codeOk=c=>typeof c==='string'&&/^[a-f0-9]{24}$/.test(c);
const tokenOk=t=>typeof t==='string'&&/^[a-f0-9]{48}$/.test(t);
const random=n=>Array.from(crypto.getRandomValues(new Uint8Array(n)),b=>b.toString(16).padStart(2,'0')).join('');
const digest=(env,kind,v)=>hash(env.AUDIT_HASH_SECRET,'referral-v1:'+kind+':'+v);
const now=()=>new Date().toISOString();
const ACCESS_LIFETIME_MS=7*86400000;
const database=env=>env.FORMS_DB;
const historicalMembershipEnabled=env=>env.CAJITA_HISTORICAL_MEMBERS_ENABLED==='true';
const historicalMember=async(env,owner)=>historicalMembershipEnabled(env)&&Boolean(await database(env)
 .prepare('SELECT 1 FROM cajita_historical_members WHERE owner_hash=?').bind(owner).first());
function referralWelcomeStart(env,preview){
 if(!preview&&env.REFERRAL_WELCOME_ENABLED!=='true')return null;
 const timestamp=Date.parse(env.REFERRAL_WELCOME_START);
 return Number.isFinite(timestamp)?new Date(timestamp).toISOString():null;
}
const enabled=env=>env.REFERRALS_ENABLED==='true'&&env.FORMS_DB&&env.AUDIT_HASH_SECRET?.length>=32&&env.RESEND_API_KEY&&env.MAIL_FROM&&env.GETRESPONSE_API_KEY&&env.TURNSTILE_SECRET_KEY&&env.NEWSLETTER_DATA_KEY&&(env.REFERRALS_TEST_MODE==='true'?Boolean(referralTest(env)):env.GETRESPONSE_CAMPAIGN_ID===CAMPAIGN&&env.NEWSLETTER_ORIGIN===ORIGIN);
export const referralAutomationReady=env=>Boolean(enabled(env)&&env.REFERRALS_AUTOMATION_ENABLED==='true'&&env.GETRESPONSE_SUBSCRIBER_TYPE_FIELD_ID);
const checkOrigin=(request,origin)=>{const u=new URL(request.url);if(u.origin!==origin||request.headers.get('Origin')!==origin||request.headers.get('Sec-Fetch-Site')==='cross-site')throw new Rejection('origin',403)};
async function challenge(request,env,token,action){if(typeof token!=='string'||token.length>2048)throw new Rejection('challenge');const url=new URL(request.url),test=referralTurnstileTest(env,url.origin);const r=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',body:new URLSearchParams({secret:test?.secretKey??env.TURNSTILE_SECRET_KEY,response:token}),signal:AbortSignal.timeout(12000)});if(!r.ok)throw new Rejection('unavailable',503);const v=await r.json();if(!validReferralTurnstileProof(v,{test,token,hostname:url.hostname,action}))throw new Rejection('challenge',403)}
export async function throttle(request,env,purpose){const ip=request.headers.get('CF-Connecting-IP');if(!ip)throw new Rejection('unavailable',503);const bucket=Math.floor(Date.now()/3600000),key=await digest(env,'rate',purpose+':'+ip+':'+bucket);const row=await database(env).prepare('INSERT INTO form_rate_limits(id,count,expires_at) VALUES(?,1,?) ON CONFLICT(id) DO UPDATE SET count=count+1 RETURNING count').bind(key,(bucket+1)*3600000).first();if(row.count>5)throw new Rejection('rate',429)}
async function encrypt(env,value,context){const key=await crypto.subtle.importKey('raw',Uint8Array.from(atob(env.NEWSLETTER_DATA_KEY),c=>c.charCodeAt(0)),'AES-GCM',false,['encrypt']);const iv=crypto.getRandomValues(new Uint8Array(12));const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:new TextEncoder().encode(context)},key,new TextEncoder().encode(value));return btoa(String.fromCharCode(...iv))+'.'+btoa(String.fromCharCode(...new Uint8Array(data)))}
async function decrypt(env,value,context){const [a,b]=value.split('.'),key=await crypto.subtle.importKey('raw',Uint8Array.from(atob(env.NEWSLETTER_DATA_KEY),c=>c.charCodeAt(0)),'AES-GCM',false,['decrypt']);const iv=Uint8Array.from(atob(a),c=>c.charCodeAt(0)),cipher=Uint8Array.from(atob(b),c=>c.charCodeAt(0));return new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:new TextEncoder().encode(context)},key,cipher))}
export async function referralOwnerEmail(env,owner){
 const row=await database(env).prepare('SELECT email_cipher FROM referral_owners WHERE owner_hash=?').bind(owner).first();
 return row ? decrypt(env,row.email_cipher,owner) : null;
}
export async function sendReferralAccessMail(env,to,subject,text){
 const response=await fetch('https://api.resend.com/emails',{
  method:'POST',headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json'},
  body:JSON.stringify({from:env.MAIL_FROM,to:[to],subject,text}),signal:AbortSignal.timeout(12000)
 });
 if(!response.ok)throw new Rejection('unavailable',503);
 await response.body?.cancel();
}

export async function handleReferralLink(request,env){
 try{
  if(request.method!=='POST')return json({error:'method'},405);
  if(!enabled(env))return json({error:'unavailable'},503);
  const preview=referralTest(env),origin=preview?.origin??ORIGIN;
  checkOrigin(request,origin);
  const data=await readJson(request);
  const purpose=data.purpose??'share';
  if(!validEmail(data.email)||data.website||!['share','dashboard'].includes(purpose))throw new Rejection('invalid');
  if(preview&&!preview.emails.has(email(data.email)))throw new Rejection('invalid',403);
  await throttle(request,env,'link');
  await challenge(request,env,data.token,'referral');
  const normalized=email(data.email),owner=await digest(env,'owner',normalized),db=database(env);
  if(await historicalMember(env,owner))return json({ok:true,message:'Si la dirección es válida, recibirás un enlace por correo.'},202);
  let row=await db.prepare('SELECT code FROM referral_owners WHERE owner_hash=?').bind(owner).first();
  if(!row){
   await db.prepare('INSERT OR IGNORE INTO referral_owners(owner_hash,code,email_cipher,created_at) VALUES(?,?,?,?)').bind(owner,random(12),await encrypt(env,normalized,owner),now()).run();
   row=await db.prepare('SELECT code FROM referral_owners WHERE owner_hash=?').bind(owner).first();
  }
  if(purpose==='dashboard'){
   const token=random(24),tokenHash=await digest(env,'token',token);
   await db.prepare('INSERT INTO referral_access(token_hash,owner_hash,expires_at,created_at) VALUES(?,?,?,?)').bind(tokenHash,owner,Date.now()+ACCESS_LIFETIME_MS,now()).run();
   await sendReferralAccessMail(env,normalized,'Tu acceso privado a las recomendaciones de CIM Studio',
    'Consulta tus recomendaciones y descuentos desde este enlace privado:\n\n'+origin+'/recomienda/#acceso='+token+'\n\nSi no lo has solicitado, ignora este mensaje.');
  }else{
   const link=origin+'/recomienda/?r='+row.code;
   await sendReferralAccessMail(env,normalized,'Tu enlace personal para recomendar CIM Studio',
    'Gracias por ayudar a dar a conocer CIM Studio.\n\nAqui tienes tu enlace personal:\n\n'+link+'\n\nCompartelo con interioristas, arquitectos o profesionales del sector.\nAsí ambos podréis disfrutar de vuestro descuento de '+COUPON_CENTS/100+' € en la compra del set de dos tazas de cortado.');
  }
  return json({ok:true,message:'Si la dirección es válida, recibirás un enlace por correo.'},202);
 }catch(e){
  return json({error:e instanceof Rejection?e.code:'unavailable'},e instanceof Rejection?e.status:503);
 }
}
export async function ownerForToken(env,token){if(!tokenOk(token))throw new Rejection('invalid');const tokenHash=await digest(env,'token',token),row=await database(env).prepare('SELECT owner_hash FROM referral_access WHERE token_hash=? AND expires_at>?').bind(tokenHash,Date.now()).first();if(!row)throw new Rejection('invalid',403);return row.owner_hash}
async function verifiedSubscriber(env,item){
 const address=await decrypt(env,item.email_cipher,item.subject_hash);
 const contacts=await readGetResponse(fetch,env.GETRESPONSE_API_KEY,'/contacts?'+new URLSearchParams({
  'query[email]':address,'query[campaignId]':env.GETRESPONSE_CAMPAIGN_ID,additionalFlags:'exactMatch',perPage:'100'
 }),'contacts');
 if(!Array.isArray(contacts)||contacts.length>=100)throw new Rejection('unavailable',503);
 const matches=contacts.filter(contact=>contact?.email?.trim().toLowerCase()===address&&
  contact.campaign?.campaignId===env.GETRESPONSE_CAMPAIGN_ID);
 const [match]=matches;
 if(matches.length!==1||typeof match.contactId!=='string'||!/^[a-zA-Z0-9_-]{1,120}$/.test(match.contactId))return false;
 // The contact detail endpoint supplies the active contact and its custom fields.
 const contact=await readGetResponse(fetch,env.GETRESPONSE_API_KEY,'/contacts/'+encodeURIComponent(match.contactId),'contacts');
 return contact?.contactId===match.contactId&&contact.email?.trim().toLowerCase()===address&&
  contact.campaign?.campaignId===env.GETRESPONSE_CAMPAIGN_ID&&
  (contact.status===undefined||contact.status==='active')&&
  Date.parse(contact.createdOn)>=Math.floor(Date.parse(item.accepted_at)/1000)*1000-60000&&
  Array.isArray(contact.customFieldValues)&&contact.customFieldValues.some(field=>
   field.customFieldId===env.GETRESPONSE_SUBSCRIBER_TYPE_FIELD_ID&&Array.isArray(field.value)&&(field.value.includes('profesional')||(!item.owner_hash&&field.value.includes('particular'))));
}

function phaseOneWindow(env){
 if(historicalMembershipEnabled(env)||env.REFERRAL_PHASE_ONE_CLAIMS_ENABLED!=='true')return null;
 const from=Date.parse(env.REFERRAL_PHASE_ONE_START), until=Date.parse(env.REFERRAL_WELCOME_START);
 if(!Number.isFinite(from)||!Number.isFinite(until)||from>=until||until>Date.now())return null;
 return [new Date(from).toISOString(),new Date(until).toISOString()];
}

export async function handlePhaseOneClaim(request,env){
 try{
  const window=phaseOneWindow(env),preview=referralTest(env),origin=preview?.origin??ORIGIN;
  if(!window||!referralAutomationReady(env))return json({error:'unavailable'},503);
  checkOrigin(request,origin);
  const owner=await ownerForToken(env,request.headers.get('X-Referral-Access'));
  await throttle(request,env,'phase-one-claim');
  const db=database(env), address=await referralOwnerEmail(env,owner);
  if(!address||(preview&&!preview.emails.has(address)))throw new Rejection('invalid',403);
  const existing=await db.prepare("SELECT 1 FROM referral_coupons WHERE owner_hash=? AND kind='referred'").bind(owner).first();
  if(existing)return json({ok:true});
  const subject=await hash(env.AUDIT_HASH_SECRET,'newsletter-consent:'+address);
  const evidence=await db.prepare(
   'SELECT c.*,r.accepted_at AS receipt_at,r.contract_version,r.evidence_mac AS receipt_mac '+
   'FROM newsletter_consent_requests c JOIN newsletter_http_receipts r USING(request_id) '+
   'WHERE c.subject_hash=? AND c.accepted_at>=? AND c.accepted_at<? ORDER BY c.accepted_at DESC LIMIT 1'
  ).bind(subject,...window).first();
  if(!evidence||!await verifyConsentEvidence(evidence,env.AUDIT_HASH_SECRET)||
   await hash(env.AUDIT_HASH_SECRET,'newsletter-http-v1:'+JSON.stringify([evidence.request_id,evidence.receipt_at,evidence.contract_version]))!==evidence.receipt_mac)
   return json({error:'ineligible'},409);
  await verifyNewsletter(env.GETRESPONSE_API_KEY,env.GETRESPONSE_CAMPAIGN_ID,fetch,preview?.campaignName);
  const cipher=await encrypt(env,address,owner);
  if(!await verifiedSubscriber(env,{subject_hash:owner,email_cipher:cipher,accepted_at:evidence.receipt_at}))
   return json({error:'ineligible'},409);
  const at=now();
  await db.batch([
   db.prepare("INSERT OR IGNORE INTO referral_signups(subject_hash,email_cipher,request_id,status,created_at,confirmed_at) VALUES(?,?,?,'confirmed',?,?)")
    .bind(owner,cipher,evidence.request_id,evidence.accepted_at,at),
   db.prepare("INSERT OR IGNORE INTO referral_coupons(coupon_id,owner_hash,source_subject_hash,kind,created_at,value_cents) "+
    "SELECT ?,subject_hash,subject_hash,'referred',?,? FROM referral_signups WHERE subject_hash=? AND status='confirmed'")
    .bind(random(16),at,COUPON_CENTS,owner)
  ]);
  const granted=await db.prepare("SELECT 1 FROM referral_coupons WHERE owner_hash=? AND kind='referred'").bind(owner).first();
  return granted?json({ok:true}):json({error:'pending'},409);
 }catch(e){
  return json({error:e instanceof Rejection?e.code:'unavailable'},e instanceof Rejection?e.status:503);
 }
}

export async function reconcileReferrals(env){
 await drainNewsletterUnsubscriptions(env);
 if(!referralAutomationReady(env))return;
 const preview=referralTest(env),origin=preview?.origin??ORIGIN;
 await verifyNewsletter(env.GETRESPONSE_API_KEY,env.GETRESPONSE_CAMPAIGN_ID,fetch,preview?.campaignName);
 const db=database(env),timestamp=Date.now();
 const welcomeStart=referralWelcomeStart(env,preview);
 const excludeHistorical=(owner)=>historicalMembershipEnabled(env)?
  ` AND NOT EXISTS(SELECT 1 FROM cajita_historical_members hm WHERE hm.owner_hash=${owner})`:'';
 const pending=(await db.prepare(
  "SELECT s.*,r.accepted_at FROM referral_signups s JOIN newsletter_http_receipts r USING(request_id) "+
  "LEFT JOIN referral_poll p USING(subject_hash) WHERE s.status='pending' AND COALESCE(p.next_at,0)<=? "+
  "AND (s.owner_hash IS NOT NULL OR ?=1 OR s.created_at>=?)"+excludeHistorical('s.subject_hash')+
  ' ORDER BY COALESCE(p.next_at,0),s.created_at LIMIT 10'
 ).bind(timestamp,Number(Boolean(preview)),welcomeStart).all()).results;
 for(const item of pending){
  const claim=await db.prepare(
   'INSERT INTO referral_poll(subject_hash,next_at) VALUES(?,?) ON CONFLICT(subject_hash) DO UPDATE SET next_at=excluded.next_at WHERE next_at<=? RETURNING subject_hash'
  ).bind(item.subject_hash,timestamp+900000,timestamp).first();
  if(!claim)continue;
  try{
   if(!await verifiedSubscriber(env,item))continue;
  }catch{
   console.error('referral_confirmation_retry');
   continue;
  }
  const at=now();
  const referrer=item.owner_hash&&!await historicalMember(env,item.owner_hash)?item.owner_hash:null;
  await db.batch([
   db.prepare("UPDATE referral_signups SET status='confirmed',confirmed_at=? WHERE subject_hash=? AND status='pending'").bind(at,item.subject_hash),
   ...[[referrer,'referrer'],[item.subject_hash,'referred']].filter(([owner])=>owner).map(([owner,kind])=>
    db.prepare('INSERT OR IGNORE INTO referral_coupons(coupon_id,owner_hash,source_subject_hash,kind,created_at,value_cents) '+
     "SELECT ?,?,?,?,?,? WHERE ?='referred' OR (SELECT COUNT(*) FROM referral_coupons WHERE owner_hash=? AND kind='referrer')<?")
     .bind(random(16),owner,item.subject_hash,kind,at,COUPON_CENTS,kind,owner,MAX_REFERRAL_REWARDS)),
  ]);
 }
 // Recover any pre-existing confirmed referrals whose coupon inserts were interrupted.
 await db.batch(['referrer','referred'].map(kind=>db.prepare(
  `WITH missing AS (
    SELECT s.*, ROW_NUMBER() OVER (PARTITION BY s.owner_hash ORDER BY s.confirmed_at,s.subject_hash) AS position
    FROM referral_signups s WHERE s.status='confirmed' AND (s.owner_hash IS NOT NULL OR '${kind}'='referred')
    ${excludeHistorical('s.subject_hash')}${kind==='referrer'?excludeHistorical('s.owner_hash'):''}
    AND NOT EXISTS(SELECT 1 FROM referral_coupons c WHERE c.source_subject_hash=s.subject_hash AND c.kind=?)
   )
   INSERT OR IGNORE INTO referral_coupons(coupon_id,owner_hash,source_subject_hash,kind,created_at,value_cents)
   SELECT lower(hex(randomblob(16))), ${kind==='referrer'?'s.owner_hash':'s.subject_hash'}, s.subject_hash, ?, s.confirmed_at,
    COALESCE((SELECT value_cents FROM referral_coupons WHERE source_subject_hash=s.subject_hash LIMIT 1), ?)
   FROM missing s WHERE ?='referred' OR s.position+(SELECT COUNT(*) FROM referral_coupons
      WHERE owner_hash=s.owner_hash AND kind='referrer')<=? ORDER BY s.confirmed_at,s.subject_hash LIMIT 20`
 ).bind(kind,kind,COUPON_CENTS,kind,MAX_REFERRAL_REWARDS)));
 const outstanding=(await db.prepare(
  'SELECT c.coupon_id,c.owner_hash,c.kind,consent.language,CASE WHEN c.kind=\'referrer\' THEN o.email_cipher ELSE s.email_cipher END AS email_cipher,'+
  "(c.kind='referred' AND c.value_cents=? AND s.created_at>=? AND n.notice_id IS NULL) AS welcome "+
  'FROM referral_coupons c JOIN referral_signups s ON s.subject_hash=c.source_subject_hash '+
  'LEFT JOIN referral_signups recipient ON recipient.subject_hash=c.owner_hash LEFT JOIN newsletter_consent_requests consent ON consent.request_id=recipient.request_id '+
  'LEFT JOIN referral_owners o ON o.owner_hash=s.owner_hash LEFT JOIN referral_coupon_delivery d USING(coupon_id) '+
  'LEFT JOIN referral_coupon_notice_members n USING(coupon_id) '+
  'WHERE d.coupon_id IS NULL AND (n.notice_id IS NULL OR n.notice_id=c.coupon_id) '+
  excludeHistorical('c.owner_hash')+' '+
  (env.NEWSLETTER_AUTO_UNSUBSCRIBE==='true'?'AND c.redeemed_at IS NULL AND NOT EXISTS(SELECT 1 FROM newsletter_unsubscriptions u WHERE u.owner_hash=c.owner_hash AND u.withdrawn_at IS NOT NULL AND u.restored_at IS NULL) ':'')+
  'ORDER BY c.created_at,c.coupon_id LIMIT 10'
 ).bind(COUPON_CENTS,welcomeStart).all()).results;
 for(const coupon of outstanding){
  try{
   const to=await decrypt(env,coupon.email_cipher,coupon.owner_hash);
   if(preview&&!preview.emails.has(to))continue;
   // Freeze one notice for the recipient's pending coupons. Keep in-flight
   // notices on their original Resend keys and payloads during retries.
   const token=(await digest(env,'coupon-mail-access',coupon.coupon_id+':'+coupon.owner_hash)).slice(0,48);
   const tokenHash=await digest(env,'token',token),createdAt=now();
   await db.batch([
    ...(!coupon.welcome?[db.prepare(`INSERT OR IGNORE INTO referral_coupon_notice_members(coupon_id,notice_id)
     SELECT c.coupon_id,? FROM referral_coupons c WHERE c.owner_hash=?
     AND NOT EXISTS(SELECT 1 FROM referral_signups origin WHERE origin.subject_hash=c.source_subject_hash
      AND origin.created_at>=? AND c.kind='referred' AND c.value_cents=?)
     AND NOT EXISTS(SELECT 1 FROM referral_coupon_delivery d WHERE d.coupon_id IN (c.coupon_id,?))
     AND NOT EXISTS(SELECT 1 FROM referral_coupon_notice_members n WHERE n.coupon_id IN (c.coupon_id,?))
     AND NOT EXISTS(SELECT 1 FROM referral_coupon_state s WHERE s.coupon_id IN (c.coupon_id,?) AND s.notice_balance IS NOT NULL)`)
     .bind(coupon.coupon_id,coupon.owner_hash,welcomeStart,COUPON_CENTS,coupon.coupon_id,coupon.coupon_id,coupon.coupon_id)]:[]),
    db.prepare('INSERT OR IGNORE INTO referral_owners(owner_hash,code,email_cipher,created_at) VALUES(?,?,?,?)')
     .bind(coupon.owner_hash,random(12),coupon.email_cipher,createdAt),
    db.prepare('INSERT INTO referral_access(token_hash,owner_hash,expires_at,created_at) VALUES(?,?,?,?) '+
     'ON CONFLICT(token_hash) DO UPDATE SET expires_at=MAX(expires_at,excluded.expires_at)')
     .bind(tokenHash,coupon.owner_hash,Date.now()+ACCESS_LIFETIME_MS,createdAt),
    db.prepare('INSERT INTO referral_coupon_state(coupon_id,notice_balance,notice_cents) SELECT ?,COUNT(*),COALESCE(SUM(c.value_cents),0) FROM referral_coupons c WHERE c.owner_hash=? AND '+availableCoupon+
     ' HAVING NOT EXISTS(SELECT 1 FROM referral_coupon_notice_members WHERE coupon_id=? AND notice_id<>?)'+
     ' ON CONFLICT(coupon_id) DO UPDATE SET notice_balance=COALESCE(notice_balance,excluded.notice_balance),notice_cents=CASE WHEN notice_balance IS NULL THEN excluded.notice_cents ELSE notice_cents END')
     .bind(coupon.coupon_id,coupon.owner_hash,coupon.coupon_id,coupon.coupon_id),
   ]);
   const snapshot=await db.prepare(`SELECT notice_balance,notice_cents FROM referral_coupon_state s WHERE s.coupon_id=?
    AND NOT EXISTS(SELECT 1 FROM referral_coupon_delivery d WHERE d.coupon_id=s.coupon_id)
    AND NOT EXISTS(SELECT 1 FROM referral_coupon_notice_members n WHERE n.coupon_id=s.coupon_id AND n.notice_id<>s.coupon_id)`)
    .bind(coupon.coupon_id).first();
   if(!snapshot||env.NEWSLETTER_AUTO_UNSUBSCRIBE==='true'&&snapshot.notice_cents===0)continue;
   const balance=new Intl.NumberFormat('es-ES').format((snapshot.notice_cents??snapshot.notice_balance*LEGACY_COUPON_CENTS)/100);
   const panel=origin+'/recomienda/#acceso='+token,shop=origin+'/cajita/#acceso='+token;
   const invite=origin+'/recomienda/#mi-enlace';
   const copy={
    es:{intro:`Ya tienes ${balance} € de descuento acumulados en esta dirección de correo electrónico.`,reminder:'Puedes conseguir hasta dos cupones de 7 € recomendando CIM Studio a otros profesionales.',question:'¿Quieres conseguir más descuentos?',invitation:'Obtén tu propio enlace personal y recomienda CIM Studio a otros profesionales del sector.',link:'Obtener mi enlace personal',subject:`Ya tienes ${balance} € de descuento en `,actions:'Ahora puedes:',panel:'Consultar mis descuentos',buy:'Comprar el set de dos tazas de cortado',thanks:'Gracias por formar parte,',closing:'Un abrazo,',names:'Magda y Cati'},
    ca:{intro:`Ja tens ${balance} € de descompte acumulats en aquesta adreça electrònica.`,reminder:'Pots aconseguir fins a dos cupons de 7 € si recomanes CIM Studio a altres professionals.',question:'Vols aconseguir més descomptes?',invitation:'Aconsegueix el teu enllaç personal i recomana CIM Studio a altres professionals del sector.',link:'Obtenir el meu enllaç personal',subject:`Ja tens ${balance} € de descompte a `,actions:'Ara pots:',panel:'Consultar els meus descomptes',buy:'Comprar es set de dues tasses',thanks:'Gràcies per formar-ne part,',closing:'Una abraçada,',names:'Magda i Cati'},
    en:{intro:`You have €${balance} in discounts linked to this email address.`,reminder:'You can earn up to two €7 vouchers by recommending CIM Studio to other professionals.',question:'Would you like to earn more discounts?',invitation:'Get your personal link and share CIM Studio with other professionals.',link:'Get my personal link',subject:`You have €${balance} off at `,actions:'You can now:',panel:'View my discounts',buy:'Buy the set of two cortado cups',thanks:'Thank you for being part of our community.',closing:'Warm wishes,',names:'Magda and Cati'}
   }[coupon.language||'es'];
   const nextText=coupon.kind==='referred'?`${copy.question}\n\n${copy.invitation}\n\n${copy.link}: ${invite}`:copy.reminder;
   const nextHtml=coupon.kind==='referred'?`<p>${copy.question}</p><p>${copy.invitation}</p><p><a href="${invite}">${copy.link}</a></p>`:`<p>${copy.reminder}</p>`;
   const unsubscribe=coupon.welcome?await newsletterUnsubscribeLink(env,origin,coupon.owner_hash,coupon.language):null;
   const message=coupon.welcome?referralWelcome(coupon.language,origin,token,unsubscribe):{
    subject:copy.subject+(snapshot.notice_cents===null?'CIM Studio':'CIM STUDIO'),
    text:`${copy.intro}\n\n${copy.actions}\n\n- ${copy.panel}: ${panel}\n- ${copy.buy}: ${shop}\n\n${nextText}\n\n${copy.thanks}\n\n${copy.closing}\n\n${copy.names}`,
    html:`<p>${copy.intro}</p><p>${copy.actions}</p><ul><li><a href="${panel}">${copy.panel}</a></li><li><a href="${shop}">${copy.buy}</a></li></ul>${nextHtml}<p>${copy.thanks}</p><p>${copy.closing}</p><p>${copy.names}</p>`,
   };
   if(env.NEWSLETTER_AUTO_UNSUBSCRIBE==='true'&&!await newsletterMarketingAllowed(env,coupon.owner_hash,to))continue;
   const response=await fetch('https://api.resend.com/emails',{
    method:'POST',redirect:'manual',signal:AbortSignal.timeout(12000),
    headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':'referral-coupon/'+coupon.coupon_id},
    body:JSON.stringify({from:env.MAIL_FROM,to:[to],...message}),
   });
   await response.body?.cancel();
   if(response.ok)await db.prepare(`INSERT OR IGNORE INTO referral_coupon_delivery(coupon_id,delivered_at)
    SELECT coupon_id,? FROM referral_coupons WHERE coupon_id=?
    OR coupon_id IN (SELECT coupon_id FROM referral_coupon_notice_members WHERE notice_id=?)`)
    .bind(now(),coupon.coupon_id,coupon.coupon_id).run();
  }catch{console.error('referral_coupon_delivery_retry');}
 }
}
export async function handleReferralDashboard(request,env){
 try{
  if(request.method!=='GET')return json({error:'method'},405);
  if(!enabled(env))return json({error:'unavailable'},503);
  const origin=referralTest(env)?.origin??ORIGIN;
  if(new URL(request.url).origin!==origin)throw new Rejection('origin',403);
  const token=request.headers.get('X-Referral-Access')??request.headers.get('Authorization')?.match(/^Bearer ([a-f0-9]{48})$/)?.[1];
  const owner=await ownerForToken(env,token),db=database(env);
  if(await historicalMember(env,owner))throw new Rejection('invalid',403);
  const row=await db.prepare('SELECT code FROM referral_owners WHERE owner_hash=?').bind(owner).first();
  if(!row)throw new Rejection('invalid',403);
  const counts=await db.prepare("SELECT COUNT(CASE WHEN status='confirmed' THEN 1 END) AS confirmed,COUNT(CASE WHEN status='pending' THEN 1 END) AS pending FROM referral_signups WHERE owner_hash=?").bind(owner).first();
  const coupons=await db.prepare('SELECT COUNT(CASE WHEN '+availableCoupon+' THEN 1 END) AS availableCoupons,'+
   'COUNT(redeemed_at) AS usedCoupons FROM referral_coupons c WHERE owner_hash=?').bind(owner).first();
  const {results}=await db.prepare('SELECT c.value_cents FROM referral_coupons c WHERE c.owner_hash=? AND '+availableCoupon+
   ' ORDER BY c.value_cents DESC,c.coupon_id').bind(owner).all();
  return json({ok:true,url:origin+'/recomienda/?r='+row.code,...counts,...coupons,couponValues:results.map(c=>c.value_cents),...(phaseOneWindow(env)?{phaseOneClaim:true}:{})});
 }catch(e){return json({error:e instanceof Rejection?e.code:'unavailable'},e instanceof Rejection?e.status:503);}
}
export async function recordDirectSignup(env,address,requestId){
 if(!enabled(env))return;
 const normalized=email(address),preview=referralTest(env);
 const start=referralWelcomeStart(env,preview);
 if(!preview&&(!start||now()<start))return;
 if(preview&&!preview.emails.has(normalized))return;
 const subject=await digest(env,'owner',normalized);
 if(await historicalMember(env,subject))return;
 const cipher=await encrypt(env,normalized,subject);
 await database(env).prepare("INSERT INTO referral_signups(subject_hash,email_cipher,request_id,status,created_at) VALUES(?,?,?,'pending',?) ON CONFLICT(subject_hash) DO NOTHING")
  .bind(subject,cipher,requestId,now()).run();
}
export async function recordReferralSignup(env,{email:address,referralCode,referrerEmail,requestId}){
 const viaLink=referralCode!==undefined;
 if(!enabled(env)||(viaLink?!codeOk(referralCode):!validEmail(referrerEmail)))return;
 const preview=referralTest(env);
 if(preview&&(!preview.emails.has(email(address))||(!viaLink&&!preview.emails.has(email(referrerEmail)))))return;
 const db=database(env);
 const owner=viaLink
  ?await db.prepare('SELECT owner_hash FROM referral_owners WHERE code=?').bind(referralCode).first()
  :{owner_hash:await digest(env,'owner',email(referrerEmail))};
 if(!owner)return;
 const subject=await digest(env,'owner',email(address));
 if(subject===owner.owner_hash||await historicalMember(env,subject)||await historicalMember(env,owner.owner_hash))return;
 if(!viaLink){
  await db.prepare('INSERT OR IGNORE INTO referral_owners(owner_hash,code,email_cipher,created_at) VALUES(?,?,?,?)')
   .bind(owner.owner_hash,random(12),await encrypt(env,email(referrerEmail),owner.owner_hash),now()).run();
 }
 const cipher=await encrypt(env,email(address),subject);
 return Boolean(await db.prepare("INSERT OR IGNORE INTO referral_signups(subject_hash,owner_hash,email_cipher,request_id,status,created_at) VALUES(?,?,?,?,'pending',?) RETURNING request_id")
  .bind(subject,owner.owner_hash,cipher,requestId,now()).first());
}
