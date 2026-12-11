import {verifyConsentEvidence} from './getresponse-controlled.js';
import {hash,json,readJson} from './forms.js';
import {ORIGIN,CAMPAIGN,referralTest} from './referral-environment.js';
import {readGetResponse,verifyNewsletter} from './getresponse-newsletter.js';
import {referralOwnerEmail} from './referrals.js';

const enabled=env=>env.NEWSLETTER_AUTO_UNSUBSCRIBE==='true';
const sealed=(env,kind,value)=>hash(env.AUDIT_HASH_SECRET,'newsletter-unsubscribe-v1:'+kind+':'+value);

export async function newsletterUnsubscribeLink(env,origin,owner,language){
 if(!enabled(env))return null;
 const token=await sealed(env,'link',owner);
 await env.FORMS_DB.prepare('INSERT OR IGNORE INTO newsletter_unsubscriptions(owner_hash,token_hash) VALUES(?,?)')
  .bind(owner,await sealed(env,'token',token)).run();
 const lang=['ca','es','en'].includes(language)?language:'es';
 return origin+'/baja/?lang='+lang+'#baja='+token;
}

export async function newsletterSuppressed(env,owner){
 if(!enabled(env))return false;
 return Boolean(await env.FORMS_DB.prepare('SELECT 1 FROM newsletter_unsubscriptions WHERE owner_hash=? AND withdrawn_at IS NOT NULL AND restored_at IS NULL').bind(owner).first());
}

async function lookupContacts(env,address,fetcher){
 const campaign=env.GETRESPONSE_CAMPAIGN_ID;
 const contacts=await readGetResponse(fetcher,env.GETRESPONSE_API_KEY,'/contacts?'+new URLSearchParams({
  'query[email]':address,'query[campaignId]':campaign,perPage:'100'
 }),'contacts');
 if(!Array.isArray(contacts)||contacts.length>=100||contacts.some(row=>typeof row?.email!=='string'||!row.campaign?.campaignId))throw Error('contact_lookup');
 return contacts.filter(row=>row.email.trim().toLowerCase()===address&&row.campaign.campaignId===campaign);
}

export async function activeContact(env,address,fetcher=fetch){
 const matches=await lookupContacts(env,address,fetcher),[match]=matches;
 if(matches.length!==1||!/^[a-zA-Z0-9_-]{1,120}$/.test(match.contactId||''))return null;
 const contact=await readGetResponse(fetcher,env.GETRESPONSE_API_KEY,'/contacts/'+encodeURIComponent(match.contactId),'contacts');
 return contact?.contactId===match.contactId&&contact.email?.trim().toLowerCase()===address&&
  contact.campaign?.campaignId===env.GETRESPONSE_CAMPAIGN_ID&&
  (contact.status===undefined||contact.status==='active')?contact:null;
}

export async function newsletterMarketingAllowed(env,owner,address,fetcher=fetch){
 if(!enabled(env))return false;
 if(await newsletterSuppressed(env,owner))return false;
 if(!await activeContact(env,address,fetcher))return false;
 // Recheck local consent after waiting on the provider.
 return !await newsletterSuppressed(env,owner);
}

async function unsubscribeProviders(env,address,preview,fetcher){
 await verifyNewsletter(env.GETRESPONSE_API_KEY,env.GETRESPONSE_CAMPAIGN_ID,fetcher,preview?.campaignName);
 for(const contact of await lookupContacts(env,address,fetcher)){
  if(!/^[a-zA-Z0-9_-]{1,120}$/.test(contact.contactId||''))throw Error('contact_reference');
  const response=await fetcher('https://api.getresponse.com/v3/contacts/'+encodeURIComponent(contact.contactId),{
   method:'DELETE',redirect:'manual',signal:AbortSignal.timeout(6000),
   headers:{'X-Auth-Token':'api-key '+env.GETRESPONSE_API_KEY}
  });
  await response.body?.cancel();
  if(!response.ok&&response.status!==404)throw Error('getresponse_unsubscribe');
 }
 if((await lookupContacts(env,address,fetcher)).length)throw Error('getresponse_pending');
}

function scope(env){
 if(!enabled(env)||!env.FORMS_DB||!env.GETRESPONSE_API_KEY)return null;
 const preview=referralTest(env);
 if(preview)return {origin:preview.origin,preview};
 return env.REFERRALS_TEST_MODE!=='true'&&env.CONTROLLED_TEST_MODE!=='true'&&
  env.GETRESPONSE_CAMPAIGN_ID===CAMPAIGN&&env.NEWSLETTER_ORIGIN===ORIGIN?{origin:ORIGIN}:null;
}

async function synchronize(env,owner,preview,fetcher){
 const db=env.FORMS_DB,now=Date.now();
 const claimed=await db.prepare(`UPDATE newsletter_unsubscriptions SET next_attempt=?
  WHERE owner_hash=? AND withdrawn_at IS NOT NULL AND synced_at IS NULL AND next_attempt<=?
  RETURNING owner_hash`).bind(now+120000,owner,now).first();
 if(!claimed)return;
 const address=await referralOwnerEmail(env,owner);
 if(!address||(preview&&!preview.emails.has(address)))throw Error('address_scope');
 await unsubscribeProviders(env,address,preview,fetcher);
 await db.prepare('UPDATE newsletter_unsubscriptions SET synced_at=? WHERE owner_hash=?')
  .bind(new Date().toISOString(),owner).run();
}

const consentSubject=(env,owner,withdrawal)=>sealed(env,'reconsent',owner+':'+withdrawal);

export async function newsletterReconsentSubject(env,owner){
 if(!enabled(env))return null;
 const row=await env.FORMS_DB.prepare('SELECT withdrawn_at,synced_at FROM newsletter_unsubscriptions WHERE owner_hash=? AND withdrawn_at IS NOT NULL AND restored_at IS NULL').bind(owner).first();
 if(!row)return null;
 return row.synced_at?consentSubject(env,owner,row.withdrawn_at):false;
}

async function restoreConsents(env,preview,fetcher){
 const db=env.FORMS_DB;
 // Due requests share the existing consent outbox and the normal DOI proof.
 const {results}=await db.prepare('SELECT owner_hash,withdrawn_at FROM newsletter_unsubscriptions WHERE withdrawn_at IS NOT NULL AND synced_at IS NOT NULL AND restored_at IS NULL AND next_attempt<=? ORDER BY next_attempt LIMIT 10').bind(Date.now()).all();
 for(const row of results){
  try{
   const next=Date.now();
   const claim=await db.prepare('UPDATE newsletter_unsubscriptions SET next_attempt=? WHERE owner_hash=? AND withdrawn_at=? AND restored_at IS NULL AND next_attempt<=? RETURNING owner_hash')
    .bind(next+120000,row.owner_hash,row.withdrawn_at,next).first();
   if(!claim)continue;
   const subject=await consentSubject(env,row.owner_hash,row.withdrawn_at);
   const evidence=await db.prepare('SELECT c.*,r.accepted_at AS receipt_at,r.contract_version,r.evidence_mac AS receipt_mac FROM newsletter_html_deliveries h JOIN newsletter_consent_requests c USING(request_id) JOIN newsletter_http_receipts r USING(request_id) WHERE h.subject_hash=? AND h.started_at>?')
    .bind(subject,row.withdrawn_at).first();
   if(!evidence||!await verifyConsentEvidence(evidence,env.AUDIT_HASH_SECRET))continue;
   const receipt=await hash(env.AUDIT_HASH_SECRET,'newsletter-http-v1:'+JSON.stringify([evidence.request_id,evidence.receipt_at,evidence.contract_version]));
   if(receipt!==evidence.receipt_mac)continue;
   const address=await referralOwnerEmail(env,row.owner_hash);
   if(!address||(preview&&!preview.emails.has(address)))continue;
   await verifyNewsletter(env.GETRESPONSE_API_KEY,env.GETRESPONSE_CAMPAIGN_ID,fetcher,preview?.campaignName);
   const contact=await activeContact(env,address,fetcher);
   const created=Date.parse(contact?.createdOn);
   if(!Number.isFinite(created)||created<=Date.parse(row.withdrawn_at)||created<Date.parse(evidence.receipt_at)-60000)continue;
   const at=new Date().toISOString();
   await db.batch([
    db.prepare('INSERT OR IGNORE INTO newsletter_reconsents(request_id,owner_hash,withdrawn_at,restored_at) VALUES(?,?,?,?)')
     .bind(evidence.request_id,row.owner_hash,row.withdrawn_at,at),
    db.prepare('UPDATE newsletter_unsubscriptions SET restored_at=? WHERE owner_hash=? AND withdrawn_at=?')
     .bind(at,row.owner_hash,row.withdrawn_at),
   ]);
  }catch{console.warn('newsletter_reconsent_pending');}
 }
}

export async function drainNewsletterUnsubscriptions(env,fetcher=fetch){
 const config=scope(env);
 if(!config)return;
 const {results}=await env.FORMS_DB.prepare(`SELECT owner_hash FROM newsletter_unsubscriptions
  WHERE withdrawn_at IS NOT NULL AND synced_at IS NULL AND next_attempt<=? ORDER BY next_attempt LIMIT 3`).bind(Date.now()).all();
 for(const row of results){
  try{await synchronize(env,row.owner_hash,config.preview,fetcher);}
  catch{console.warn('newsletter_unsubscribe_pending');}
 }
 await restoreConsents(env,config.preview,fetcher);
}

export async function handleNewsletterUnsubscribe(request,env,fetcher=fetch){
 try{
  if(request.method!=='POST')return json({error:'method'},405);
  const config=scope(env);
  if(!config)return json({error:'unavailable'},503);
  if(new URL(request.url).origin!==config.origin||request.headers.get('Origin')!==config.origin||
     request.headers.get('Sec-Fetch-Site')==='cross-site')return json({error:'invalid'},403);
  const data=await readJson(request);
  if(!/^[a-f0-9]{64}$/.test(data.token||'')||data.confirm!==true)return json({error:'invalid'},400);
  const db=env.FORMS_DB;
  const row=await db.prepare('SELECT owner_hash, synced_at, restored_at FROM newsletter_unsubscriptions WHERE token_hash=?')
   .bind(await sealed(env,'token',data.token)).first();
  if(!row)return json({error:'invalid'},404);
  if(!row.synced_at||row.restored_at){
   const address=await referralOwnerEmail(env,row.owner_hash);
   if(!address||(config.preview&&!config.preview.emails.has(address)))return json({error:'invalid'},403);
   await db.prepare('UPDATE newsletter_unsubscriptions SET withdrawn_at=?, synced_at=NULL, restored_at=NULL, next_attempt=0 WHERE owner_hash=? AND (withdrawn_at IS NULL OR restored_at IS NOT NULL)')
    .bind(new Date().toISOString(),row.owner_hash).run();
   try{await synchronize(env,row.owner_hash,config.preview,fetcher);}
   catch{console.warn('newsletter_unsubscribe_pending');}
  }
  const confirmed=await db.prepare('SELECT synced_at FROM newsletter_unsubscriptions WHERE owner_hash=?').bind(row.owner_hash).first();
  return json({state:confirmed?.synced_at?'unsubscribed':'pending'},confirmed?.synced_at?200:202);
 }catch{return json({error:'unavailable'},503);}
}
