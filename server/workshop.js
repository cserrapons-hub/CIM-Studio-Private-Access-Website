import {json,readJson,Rejection,hash} from './forms.js';
import {encryptWorkshopContact,workshopKeyReady} from './workshop-crypto.js';

const locales=['ca','es','en'];
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const iso=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const keys=['terms','privacy','collection','attendance','gifting'];
export const workshopContext=(env,origin)=>{
 const live=origin==='https://cimstudio.es'&&env.SITE_LIVE==='true'&&env.CONTROLLED_TEST_MODE!=='true'&&env.TALLER_TEST_MODE!=='true'&&env.TALLER_DB;
 const test=origin===env.TALLER_TEST_ORIGIN&&/^https:\/\/[a-z0-9-]+\.pages\.dev$/.test(origin)&&env.TALLER_TEST_MODE==='true'&&env.CONTROLLED_TEST_MODE==='true'&&env.CONTROLLED_TEST_ORIGIN===origin&&env.SITE_LIVE!=='true'&&env.TALLER_TEST_DB&&env.TALLER_TEST_DB!==env.TALLER_DB;
 const db=live?env.TALLER_DB:test?env.TALLER_TEST_DB:null;
 if(!db||!workshopKeyReady(env)||!(env.AUDIT_HASH_SECRET?.length>=32))return null;
 return {db,test:Boolean(test),siteKey:env.TALLER_TURNSTILE_SITE_KEY};
};
const configured=(env,origin)=>{
 const context=workshopContext(env,origin);
 if(!context||env.TALLER_BOOKINGS_ENABLED!=='true'||env.TALLER_BOOKINGS_VERIFIED!=='true'||!env.TALLER_TURNSTILE_SITE_KEY||!env.TALLER_TURNSTILE_SECRET_KEY)return null;
 return context;
};
function validDate(v){return typeof v==='string'&&iso.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;}
export function completeEdition(e){
 return e&&/^[a-z0-9-]{1,64}$/.test(e.id)&&Number.isSafeInteger(e.revision)&&e.revision>0 &&
  [e.start1,e.end1,e.start2,e.end2].every(validDate)&&e.start1<e.end1&&e.end1<e.start2&&e.start2<e.end2&&
  Number.isSafeInteger(e.price_cents)&&e.price_cents>0&&Number.isSafeInteger(e.capacity)&&e.capacity>0&&
  typeof e.location==='string'&&!!e.location.trim()&&
  keys.every(k=>locales.every(l=>typeof e[k+'_'+l]==='string'&&!!e[k+'_'+l].trim()));
}
function publicEdition(e){
 const content=Object.fromEntries(keys.map(k=>[k,Object.fromEntries(locales.map(l=>[l,e[k+'_'+l]]))]));
 return {id:e.id,revision:e.revision,start1:e.start1,end1:e.end1,start2:e.start2,end2:e.end2,priceCents:e.price_cents,
  capacity:e.capacity,available:Math.max(0,e.capacity-e.used),location:e.location,
  state:e.booking_state==='closed'?'closed':e.used>=e.capacity?'full':'open',...content};
}
const selectEdition="SELECT e.*,COALESCE((SELECT SUM(quantity) FROM workshop_reservations r WHERE r.edition_id=e.id AND r.state IN ('requested','confirmed')),0) AS used FROM workshop_editions e";
const str=(v,max,optional=false)=>{
 if(typeof v!=='string')throw new Rejection('invalid');
 v=v.trim();if((!optional&&!v)||v.length>max||/[\x00-\x1f\x7f]/.test(v))throw new Rejection('invalid');return v;
};
function validate(d){
 if(typeof d.id!=='string'||!uuid.test(d.id)||!locales.includes(d.language)||!Number.isSafeInteger(d.quantity)||d.quantity<1||
  !Number.isSafeInteger(d.revision)||!Number.isSafeInteger(d.priceCents)||d.acceptTerms!==true||d.acceptPrivacy!==true||d.website)throw new Rejection('invalid');
 const email=str(d.email,254).toLowerCase(),phone=str(d.phone,40);
 if(!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)||!/^[+()0-9 .-]{6,40}$/.test(phone)||phone.replace(/\D/g,'').length<6)throw new Rejection('invalid');
 return {id:d.id,editionId:str(d.editionId,64),revision:d.revision,priceCents:d.priceCents,quantity:d.quantity,
  name:str(d.name,120),email,phone,notes:str(d.notes??'',1000,true),language:d.language,
  source:['instagram','direct','other'].includes(d.source)?d.source:'other',token:str(d.token,2048)};
}
async function throttle(db,request,env,now){
 const ip=request.headers.get('CF-Connecting-IP');if(!ip)throw new Rejection('unavailable',503);
 const bucket=Math.floor(now/3600000),id=await hash(env.AUDIT_HASH_SECRET,'workshop-rate:'+ip+':'+bucket);
 const rate=await db.prepare("INSERT INTO workshop_rate_limits(id,count,expires_at) VALUES(?,1,?) ON CONFLICT(id) DO UPDATE SET count=count+1 RETURNING count").bind(id,(bucket+1)*3600000).first();
 if(rate.count>8)throw new Rejection('rate',429);
 await db.prepare('DELETE FROM workshop_rate_limits WHERE expires_at<?').bind(now).run();
}
async function verify(d,env,url,fetcher){
 const response=await fetcher('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),body:new URLSearchParams({secret:env.TALLER_TURNSTILE_SECRET_KEY,response:d.token})});
 if(!response.ok)throw new Rejection('unavailable',503);
 const proof=await response.json();
 if(!proof.success||proof.hostname!==url.hostname||proof.action!=='workshop')throw new Rejection('challenge',403);
}
function receipt(r){return json({ok:true,id:r.id,state:r.state},202);}
export async function handleWorkshop(request,env,{fetcher=fetch,now=Date.now()}={}){
 try{
  const url=new URL(request.url),mode=configured(env,url.origin);
  if(!['GET','POST'].includes(request.method))return json({error:'method'},405,{Allow:'GET, POST'});
  if(!mode)return request.method==='GET'?json({enabled:false,editions:[]}):json({error:'unavailable'},503);
  const {db}=mode;
  if(request.method==='GET'){
   const {results}=await db.prepare(selectEdition+" WHERE publication='published' AND start1>? ORDER BY start1").bind(new Date(now).toISOString()).all();
   return json({enabled:true,siteKey:mode.siteKey,editions:results.filter(completeEdition).map(publicEdition)});
  }
  if(request.headers.get('Origin')!==url.origin||request.headers.get('Sec-Fetch-Site')==='cross-site')throw new Rejection('origin',403);
  const d=validate(await readJson(request));await throttle(db,request,env,now);
  const {token,...record}=d;
  const fingerprint=await hash(env.AUDIT_HASH_SECRET,'workshop-request:'+JSON.stringify(record));
  const emailHash=await hash(env.AUDIT_HASH_SECRET,'workshop-email:'+d.email);
  let prior=await db.prepare('SELECT id,state,fingerprint FROM workshop_reservations WHERE id=?').bind(d.id).first();
  if(prior){if(prior.fingerprint===fingerprint)return receipt(prior);throw new Rejection('conflict',409);}
  await verify(d,env,url,fetcher);
  const edition=await db.prepare(selectEdition+' WHERE e.id=?').bind(d.editionId).first();
  const at=new Date(now).toISOString();
  if(!completeEdition(edition)||edition.publication!=='published'||edition.booking_state!=='open'||edition.start1<=at)throw new Rejection('unavailable',409);
  if(edition.revision!==d.revision||edition.price_cents!==d.priceCents)throw new Rejection('changed',409);
  const contact=await encryptWorkshopContact(env,d.id,{name:d.name,email:d.email,phone:d.phone,notes:d.notes});
  // One SQLite write: capacity check and insert execute under the same writer lock.
  const result=await db.prepare(`INSERT OR IGNORE INTO workshop_reservations
    (id,edition_id,edition_revision,fingerprint,email_hash,contact_cipher,quantity,language,source,price_cents,start1,end1,start2,end2,location,accepted_terms,accepted_privacy,accepted_at)
    SELECT ?,e.id,e.revision,?,?,?,?,?,?,e.price_cents,e.start1,e.end1,e.start2,e.end2,e.location,
    CASE ? WHEN 'ca' THEN e.terms_ca WHEN 'es' THEN e.terms_es ELSE e.terms_en END,
    CASE ? WHEN 'ca' THEN e.privacy_ca WHEN 'es' THEN e.privacy_es ELSE e.privacy_en END,?
    FROM workshop_editions e WHERE e.id=? AND e.revision=? AND e.price_cents=? AND e.publication='published'
    AND e.booking_state='open' AND e.start1>? AND e.capacity>=?+COALESCE((SELECT SUM(quantity)
    FROM workshop_reservations r WHERE r.edition_id=e.id AND r.state IN ('requested','confirmed')),0)
    RETURNING id,state`).bind(d.id,fingerprint,emailHash,contact,d.quantity,d.language,d.source,d.language,d.language,at,d.editionId,d.revision,d.priceCents,at,d.quantity).first();
  if(result)return receipt(result);
  prior=await db.prepare('SELECT id,state,fingerprint FROM workshop_reservations WHERE id=?').bind(d.id).first();
  if(prior&&prior.fingerprint===fingerprint)return receipt(prior);
  throw new Rejection('unavailable',409);
 }catch(e){return json({error:e instanceof Rejection?e.code:'unavailable'},e instanceof Rejection?e.status:503);}
}
