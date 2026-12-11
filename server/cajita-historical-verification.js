import {hash,json,readJson,Rejection} from './forms.js';
import {readGetResponse} from './getresponse-newsletter.js';
import {sendReferralAccessMail,throttle} from './referrals.js';
import {ORIGIN,referralTest} from './referral-environment.js';
import {historicalOffer} from './cajita-historical.js';
import {cajitaOffer} from './cajita-pricing.js';

const windowMs=15*60*1000;
const browserPattern=/^[a-f0-9]{64}$/;
const emailCopy={
 ca:['Confirma la teva compra amb descompte','Introdueix aquest codi a la pàgina de compra de CiM Studio.'],
 es:['Confirma tu compra con descuento','Introduce este código en la página de compra de CiM Studio.'],
 en:['Verify your discounted purchase','Enter this code on the CiM Studio checkout page.'],
};
async function proof(env,contact,access,browser,bucket){
 return (await hash(env.AUDIT_HASH_SECRET,JSON.stringify(['cajita-historical-email-v1',contact,access,browser,bucket]))).slice(0,24);
}
export async function assertHistoricalProof(env,grant,access,browser,code){
 if(typeof browser!=='string'||!browserPattern.test(browser)||typeof code!=='string'||!/^[a-f0-9]{24}$/.test(code))throw new Rejection('historical_verify',403);
 const bucket=Math.floor(Date.now()/windowMs);
 for(const slot of [bucket,bucket-1]){
  const expected=await proof(env,grant.contact_id,access,browser,slot);
  let difference=0;
  for(let i=0;i<expected.length;i++)difference|=expected.charCodeAt(i)^code.charCodeAt(i);
  if(difference===0)return;
 }
 throw new Rejection('historical_verify',403);
}
export async function handleHistoricalVerification(request,env){
 try{
  if(request.method!=='POST')throw new Rejection('method',405);
  const preview=referralTest(env),origin=preview?.origin??ORIGIN;
  if(new URL(request.url).origin!==origin||request.headers.get('Origin')!==origin||request.headers.get('Sec-Fetch-Site')==='cross-site')
   throw new Rejection('origin',403);
  const {access,browser,language}=await readJson(request);
  if(typeof browser!=='string'||!browserPattern.test(browser))throw new Rejection('invalid');
  await throttle(request,env,'historical-verification');
  const grant=await historicalOffer(env,access,cajitaOffer(Date.now()).launch);
  const contact=await readGetResponse(fetch,env.GETRESPONSE_API_KEY,'/contacts/'+encodeURIComponent(grant.contact_id),'contacts');
  const address=String(contact?.email||'').trim().toLowerCase();
  if(contact?.contactId!==grant.contact_id||contact?.campaign?.campaignId!==env.GETRESPONSE_CAMPAIGN_ID|| (contact.status!==undefined&&contact.status!=='active')||
   (preview&&!preview.emails.has(address))||await hash(env.AUDIT_HASH_SECRET,'referral-v1:owner:'+address)!==grant.owner_hash)
   throw new Rejection('historical_unavailable',409);
  const bucket=Math.floor(Date.now()/windowMs);
  const permit=await env.FORMS_DB.prepare('INSERT INTO form_rate_limits(id,count,expires_at) VALUES(?,1,?) ON CONFLICT(id) DO UPDATE SET count=count+1 RETURNING count')
   .bind(await hash(env.AUDIT_HASH_SECRET,'historical-mail:'+grant.contact_id+':'+bucket),(bucket+1)*windowMs).first();
  if(permit.count>3)throw new Rejection('rate',429);
  const [subject,intro]=emailCopy[language]??emailCopy.es;
  await sendReferralAccessMail(env,address,subject,intro+'\n\n'+await proof(env,grant.contact_id,access,browser,bucket));
  return json({ok:true},202);
 }catch(error){return json({error:error instanceof Rejection?error.code:'unavailable'},error instanceof Rejection?error.status:503);}
}
