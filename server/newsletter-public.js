import {subscriberType} from './newsletter-segmentation.js';
// Public relay: approved contract and legal policy do not bypass runtime or security gates.
import {json,readJson,validate,hash,Rejection} from './forms.js';
import {legal,legalReady,consent} from './settings.js';
import {recordNewsletterConsent,verifyConsentEvidence} from './getresponse-controlled.js';
import {newsletterPublicReady,newsletterRelease,acceptedNewsletterResponse} from './newsletter-release.js';
import {prepareNewsletterApi,NEWSLETTER_API_CONTRACT} from './getresponse-api-submission.js';
import {verifyNewsletter,readGetResponse,NewsletterVerificationError} from './getresponse-newsletter.js';
import {recordDirectSignup,recordReferralSignup,referralAutomationReady} from './referrals.js';
import {referralTest} from './referral-environment.js';
import {referralTurnstileTest,validReferralTurnstileProof} from './referral-turnstile.js';
import {newsletterReconsentSubject} from './newsletter-unsubscribe.js';
const verificationCodes=new Set(['campaign','contacts'].flatMap(prefix=>['request','timeout','network','redirect','http','response','configuration','identity','optin'].map(suffix=>prefix+'_'+suffix)));
const rejectionCodes=new Set(['method','origin','invalid','consent','challenge','subscriber_type','rate','conflict','pending']);
const referralConsent = {
 ca:'Accept rebre novetats de sa col·lecció per correu electrònic i he llegit sa política de privacitat (apartat «Privacitat» de sa pàgina principal).',
 es:'Acepto recibir novedades de la colección por email y he leído la política de privacidad (apartado «Privacidad» de la página principal).',
 en:'I agree to receive collection news by email and have read the privacy policy (under Privacy on the home page).'
};
function publicPolicy(){return {approved:legalReady(),version:legal.version,ca:{consent:consent.ca.subscribe},es:{consent:consent.es.subscribe},en:{consent:consent.en.subscribe}};}
export async function handlePublicNewsletter(request,env,{fetcher=fetch,policy=publicPolicy(),profile=newsletterRelease,now=new Date(),logger=entry=>console.error(JSON.stringify(entry))}={}){
 // This correlation ID is generated here, never copied from visitor input or D1.
 const diagnosticId=crypto.randomUUID();
 let owned=null,stage='configuration',code='configuration_unavailable',providerStatus=null,providerCode=null,providerField=null,preview=null;
 const step=(name,errorCode,status=null)=>{stage=name;code=errorCode;providerStatus=status;};
 const report=error=>{
  let safeCode=error instanceof Rejection&&rejectionCodes.has(error.code)?error.code:code;
  let status=providerStatus;
  if(error instanceof NewsletterVerificationError&&verificationCodes.has(error.code)){safeCode=error.code;status=error.providerStatus;}
  if((stage==='turnstile'||stage==='getresponse_send')&&(error?.name==='TimeoutError'||error?.name==='AbortError'))safeCode='provider_timeout';
  try{logger({stage,code:safeCode,providerStatus:Number.isInteger(status)&&status>=100&&status<=599?status:null,requestId:diagnosticId});}catch{/* Diagnostics must not alter the public result. */}
 };
 try{
  if(request.method!=='POST'){step('validation','method');report();return json({error:'method'},405,{Allow:'POST'});}
  if(!newsletterPublicReady(env,policy.approved,profile)){report();return json({error:'unavailable'},503);}
  step('validation','validation_failed');
  const url=new URL(request.url);
  if(url.origin!==env.NEWSLETTER_ORIGIN||request.headers.get('Origin')!==url.origin||request.headers.get('Sec-Fetch-Site')==='cross-site')throw new Rejection('origin',403);
  const raw=await readJson(request),data=validate(raw,'subscribe');data.subscriberType=subscriberType(raw.subscriberType);if(raw.legalVersion!==policy.version)throw new Rejection('consent');
  preview=referralTest(env);
  const campaign=env.GETRESPONSE_CAMPAIGN_ID;
  if(preview&&!preview.emails.has(data.email))throw new Rejection('invalid',403);
  step('d1_rate_limits','rate_limit_storage');
  const db=env.FORMS_DB,ip=request.headers.get('CF-Connecting-IP');code='client_ip_missing';if(!ip)throw new Rejection('unavailable',503);
  code='audit_hmac';
  const owner=await hash(env.AUDIT_HASH_SECRET,'referral-v1:owner:'+data.email);
  const reconsent=await newsletterReconsentSubject(env,owner);
  const subject=reconsent||await hash(env.AUDIT_HASH_SECRET,'newsletter-consent:'+data.email),bucket=Math.floor(now.getTime()/3600000);
  code='rate_limit_storage';
  for(const [label,limit] of [['ip:'+ip,8],['all',100],['email:'+owner,4]]){
   const key=await hash(env.AUDIT_HASH_SECRET,'public-newsletter-rate:'+label+':'+bucket);
   const row=await db.prepare('INSERT INTO form_rate_limits(id,count,expires_at) VALUES(?,1,?) ON CONFLICT(id) DO UPDATE SET count=count+1 RETURNING count').bind(key,(bucket+1)*3600000).first();if(row.count>limit)throw new Rejection('rate',429);
  }
  await db.prepare('DELETE FROM form_rate_limits WHERE expires_at<?').bind(now.getTime()).run();
  step('turnstile','provider_transport');
  const test=referralTurnstileTest(env,url.origin);
  const verify=await fetcher('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(12000),body:new URLSearchParams({secret:test?.secretKey??env.TURNSTILE_SECRET_KEY,response:raw.token})});
  code='provider_http';providerStatus=verify.status;
  if(!verify.ok)throw new Rejection('unavailable',503);code='provider_response';const proof=await verify.json();
  code='challenge_invalid';
  if(!validReferralTurnstileProof(proof,{test,token:raw.token,hostname:url.hostname,action:'subscribe'}))throw new Rejection('challenge',403);
  step('d1_deduplication','deduplication_storage');
  const byId=await db.prepare('SELECT * FROM newsletter_html_deliveries WHERE request_id=?').bind(raw.requestId).first();
  if(byId&&byId.subject_hash!==subject)throw new Rejection('conflict',409);
  if(reconsent===false)throw new Rejection('pending',409);
  const prior=byId||await db.prepare('SELECT * FROM newsletter_html_deliveries WHERE subject_hash=?').bind(subject).first();
  if(prior){
   const row=await db.prepare('SELECT * FROM newsletter_consent_requests WHERE request_id=?').bind(prior.request_id).first();
   if(!row||!await verifyConsentEvidence(row,env.AUDIT_HASH_SECRET))throw new Rejection('unavailable',503);
   if(byId&&(row.policy_version!==policy.version||row.language!==data.language))throw new Rejection('conflict',409);
   const receipt=await db.prepare('SELECT * FROM newsletter_http_receipts WHERE request_id=?').bind(prior.request_id).first();
   if(receipt&&await hash(env.AUDIT_HASH_SECRET,'newsletter-http-v1:'+JSON.stringify([prior.request_id,receipt.accepted_at,receipt.contract_version]))===receipt.evidence_mac)return json({ok:true,subscription:'request_recorded'},202);
   throw new Rejection('pending',409);
  }
  step('getresponse_prepare','request_configuration');
  const prepared=prepareNewsletterApi(env,data.email,data.subscriberType,data.language,{startTimeout:false});
  step('getresponse_campaign','campaign_verification');
  await verifyNewsletter(env.GETRESPONSE_API_KEY,campaign,fetcher,preview?.campaignName);
  step('getresponse_contacts','contacts_verification');
  const contacts=await readGetResponse(fetcher,env.GETRESPONSE_API_KEY,'/contacts?'+new URLSearchParams({'query[email]':data.email,'query[campaignId]':campaign,perPage:'100'}),'contacts');
  if(!Array.isArray(contacts)||contacts.length>=100||contacts.some(c=>!c||typeof c.email!=='string'||!c.campaign?.campaignId))throw new Rejection('unavailable',503);
  if(contacts.some(c=>c.email.trim().toLowerCase()===data.email&&c.campaign.campaignId===campaign))throw new Rejection('pending',409);
  step('consent_persistence','consent_storage');
  const evidencePolicy = raw.consentSource==='referral-form' && policy[data.language]?.consent
   ? {...policy,[data.language]:{...policy[data.language],consent:referralConsent[data.language]}} : policy;
  await recordNewsletterConsent(env,{...data,requestId:raw.requestId,legalVersion:raw.legalVersion},now,evidencePolicy);
  step('d1_delivery_claim','delivery_claim_storage');
  const claim=await db.prepare("INSERT OR IGNORE INTO newsletter_html_deliveries(request_id,subject_hash,state,started_at,updated_at,lease_until) VALUES(?,?,'sending',?,?,?) RETURNING request_id").bind(raw.requestId,subject,now.toISOString(),now.toISOString(),Math.floor(now.getTime()/1000)+30).first();
  if(!claim)throw new Rejection('pending',409);owned=raw.requestId;
  let attributed=false;
  if(!reconsent&&data.subscriberType==='profesional'&&(raw.referralCode||raw.referrerEmail)){
   try{
    attributed=await recordReferralSignup(env,{email:data.email,referralCode:raw.referralCode,referrerEmail:raw.referrerEmail,requestId:owned});
   }catch{console.error('referral_attribution_storage');}
  }
  if(!attributed&&!reconsent)await recordDirectSignup(env,data.email,owned);
  step('d1_api_delivery','api_delivery_storage');
  await db.prepare("INSERT INTO newsletter_api_deliveries(request_id,contract_version,state,updated_at) VALUES(?,?,'sending',?)").bind(owned,NEWSLETTER_API_CONTRACT,now.toISOString()).run();
  step('getresponse_send','provider_transport');
  const response=await fetcher(prepared.url,{...prepared.options,signal:AbortSignal.timeout(12000)});
  code='provider_response';providerStatus=response.status;
  const accepted=acceptedNewsletterResponse(response,profile),status=response.status;
  try{
   if(preview&&status===400){
    const error=await response.json();
    if(Number.isInteger(error.code)&&error.code>=1000&&error.code<=1099)providerCode=error.code;
    const invalidIds=(Array.isArray(error.context)?error.context:[])
     .flatMap(item=>typeof item==='string'?[...item.matchAll(/\bID:\s*([a-zA-Z0-9_-]+)\b/g)].map(match=>match[1]):[]);
    providerField=Object.entries({language:env.GR_LANGUAGE_FIELD_ID,subscriberType:env.GETRESPONSE_SUBSCRIBER_TYPE_FIELD_ID,consent:'njH9fM'})
     .find(([,id])=>invalidIds.includes(id))?.[0]??null;
   }else await response.body?.cancel();
  }catch{}
  step('d1_delivery_result','delivery_result_storage',status);
  await db.prepare('UPDATE newsletter_html_deliveries SET state=?,provider_http_status=?,updated_at=? WHERE request_id=?').bind([400,401,403,404,405,413,415,422,429].includes(status)?'rejected':status>=500?'unknown':'unverified',status,new Date().toISOString(),owned).run();
  await db.prepare('UPDATE newsletter_api_deliveries SET state=?,provider_http_status=?,updated_at=? WHERE request_id=?').bind([400,401,403,404,405,413,415,422,429].includes(status)?'rejected':accepted?'accepted':'unknown',status,new Date().toISOString(),owned).run();
  step('getresponse_send','provider_rejected',status);
  if([400,401,403,404,405,413,415,422,429].includes(status))throw new Rejection(status===429?'rate':'unavailable',status===429?429:502);
  code='provider_uncertain';
  if(!accepted)throw new Rejection('pending',409);
  step('d1_http_receipt','receipt_storage',status);
  const at=new Date().toISOString(),mac=await hash(env.AUDIT_HASH_SECRET,'newsletter-http-v1:'+JSON.stringify([owned,at,profile.version]));
  await db.prepare('INSERT INTO newsletter_http_receipts(request_id,accepted_at,contract_version,evidence_mac) VALUES(?,?,?,?)').bind(owned,at,profile.version,mac).run();
  // Provider request acceptance is not DOI confirmation and never grants Founders.
  return json({ok:true,subscription:'confirmation_required',...(attributed&&referralAutomationReady(env)?{referralConfirmation:true}:{})},202);
 }catch(error){
  report(error);
  if(owned&&!(error instanceof Rejection)){try{await env.FORMS_DB.prepare("UPDATE newsletter_html_deliveries SET state='unknown' WHERE request_id=?").bind(owned).run();await env.FORMS_DB.prepare("UPDATE newsletter_api_deliveries SET state='unknown' WHERE request_id=?").bind(owned).run();}catch{}}
  return json({error:error instanceof Rejection?error.code:owned?'pending':'unavailable',...(providerCode?{providerCode,providerField}:{})},error instanceof Rejection?error.status:owned?409:503);
 }
}
