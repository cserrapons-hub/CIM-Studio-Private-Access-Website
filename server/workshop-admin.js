import {json,readJson,Rejection,hash} from './forms.js';
import {workshopContext,completeEdition} from './workshop.js';
import {decryptWorkshopContact} from './workshop-crypto.js';
const fields=['start1','end1','start2','end2','price_cents','capacity','location',...['terms','privacy','collection','attendance','gifting'].flatMap(k=>['ca','es','en'].map(l=>k+'_'+l))];
async function authorize(request,env){
 const auth=request.headers.get('X-Workshop-Admin')||'';
 if(env.TALLER_ADMIN_ENABLED!=='true'||!(env.TALLER_ADMIN_TOKEN?.length>=32)||auth.length>2048)return false;
 const a=await hash(env.TALLER_ADMIN_TOKEN,auth),b=await hash(env.TALLER_ADMIN_TOKEN,env.TALLER_ADMIN_TOKEN);
 let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);return diff===0;
}
export async function handleWorkshopAdmin(request,env){
 try{
  const url=new URL(request.url),context=workshopContext(env,url.origin);
  if(!context||!await authorize(request,env))return json({error:'not_found'},404);
  const {db}=context;
  if(request.headers.get('Sec-Fetch-Site')==='cross-site'||(request.headers.has('Origin')&&request.headers.get('Origin')!==url.origin))throw new Rejection('origin',403);
  if(request.method==='GET'){
   const id=url.searchParams.get('reservation');
   if(id){
    const row=await db.prepare('SELECT * FROM workshop_reservations WHERE id=?').bind(id).first();
    if(!row)return json({error:'not_found'},404);
    const contact=await decryptWorkshopContact(env,row.id,row.contact_cipher);
    const {contact_cipher,email_hash,fingerprint,...safe}=row;return json({...safe,...contact});
   }
   const editionId=url.searchParams.get('edition');
   if(editionId){
    const {results}=await db.prepare('SELECT id,state,quantity,accepted_at,price_cents,language FROM workshop_reservations WHERE edition_id=? ORDER BY accepted_at').bind(editionId).all();
    return json({reservations:results});
   }
   const {results}=await db.prepare("SELECT e.*,COALESCE((SELECT SUM(quantity) FROM workshop_reservations r WHERE r.edition_id=e.id AND r.state IN ('requested','confirmed')),0) AS used FROM workshop_editions e ORDER BY start1").all();
   return json({editions:results});
  }
  if(request.method!=='POST')return json({error:'method'},405,{Allow:'GET, POST'});
  const data=await readJson(request);
  if(data.action==='transition'){
   if(!['confirmed','cancelled'].includes(data.state)||typeof data.id!=='string')throw new Rejection('invalid');
   const row=await db.prepare("UPDATE workshop_reservations SET state=? WHERE id=? AND (state='requested' OR (state='confirmed' AND ?='cancelled')) RETURNING id,state").bind(data.state,data.id,data.state).first();
   return row?json(row):json({error:'conflict'},409);
  }
  if(data.action==='saveEdition'){
   if(!data.edition||typeof data.edition!=='object')throw new Rejection('invalid');
   const {id,publication,booking_state}=data.edition;
   if(!/^[a-z0-9-]{1,64}$/.test(id||'')||!['draft','published'].includes(publication)||!['open','closed'].includes(booking_state))throw new Rejection('invalid');
   const current=await db.prepare('SELECT * FROM workshop_editions WHERE id=?').bind(id).first();
   if((current?.revision??0)!==data.expectedRevision)throw new Rejection('changed',409);
   const e={id,publication,booking_state,revision:(current?.revision??0)+1};
   for(const f of fields){
    const v=data.edition[f]??null;
    if(v!==null&&(f==='price_cents'||f==='capacity'?(!Number.isSafeInteger(v)||v<1):typeof v!=='string'||v.length>8000))throw new Rejection('invalid');
    e[f]=v;
   }
   if((publication==='published'||booking_state==='open')&&!completeEdition(e))throw new Rejection('incomplete');
   if(booking_state==='open'&&publication!=='published')throw new Rejection('invalid');
   // After the first request, preserve all contracted details. Only status and capacity may change.
   const count=await db.prepare('SELECT count(*) n FROM workshop_reservations WHERE edition_id=?').bind(id).first();
   if(count.n&&fields.some(f=>f!=='capacity'&&e[f]!==current[f]))throw new Rejection('contracted',409);
   const columns=['id','revision','publication','booking_state',...fields];
   const statement='INSERT INTO workshop_editions('+columns.join(',')+') VALUES('+columns.map(()=>'?').join(',')+') ON CONFLICT(id) DO UPDATE SET '+columns.filter(c=>c!=='id').map(c=>c+'=excluded.'+c).join(',')+' WHERE workshop_editions.revision=? AND (NOT EXISTS (SELECT 1 FROM workshop_reservations WHERE edition_id=excluded.id) OR ('+fields.filter(f=>f!=='capacity').map(f=>'workshop_editions.'+f+' IS excluded.'+f).join(' AND ')+')) RETURNING id,revision';
   const row=await db.prepare(statement).bind(...columns.map(c=>e[c]),data.expectedRevision).first();
   return row?json(row):json({error:'changed'},409);
  }
  throw new Rejection('invalid');
 }catch(e){return json({error:e instanceof Rejection?e.code:'unavailable'},e instanceof Rejection?e.status:503);}
}
