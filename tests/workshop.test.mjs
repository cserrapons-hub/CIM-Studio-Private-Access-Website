import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {handleWorkshop,completeEdition} from '../server/workshop.js';
import {handleWorkshopAdmin} from '../server/workshop-admin.js';
import {deliverWorkshopMail} from '../server/workshop-mail.js';
import {decryptWorkshopContact} from '../server/workshop-crypto.js';

const origin='https://cimstudio.es',now=Date.parse('2026-12-31T12:00:00.000Z');
function fixture(t){
 const sql=new DatabaseSync(':memory:');t.after(()=>sql.close());
 sql.exec(readFileSync('migrations/taller/0001_workshops.sql','utf8'));
 const db={prepare(query){let values=[];return {bind(...v){values=v;return this;},async first(){return sql.prepare(query).get(...values)||null;},async all(){return {results:sql.prepare(query).all(...values)};},async run(){return {meta:{changes:sql.prepare(query).run(...values).changes}};}};}};
 const env={SITE_LIVE:'true',TALLER_BOOKINGS_ENABLED:'true',TALLER_BOOKINGS_VERIFIED:'true',TALLER_DB:db,
  TALLER_TURNSTILE_SITE_KEY:'simulation-site',TALLER_TURNSTILE_SECRET_KEY:'simulation-secret',AUDIT_HASH_SECRET:'demo-only-secret'.repeat(3),TALLER_DATA_KEY:btoa('x'.repeat(32)),TALLER_ADMIN_ENABLED:'true',TALLER_ADMIN_TOKEN:'simulation-admin'.repeat(4)};
 const edition={id:'simulation',revision:1,publication:'published',booking_state:'open',start1:'2027-01-15T16:00:00.000Z',end1:'2027-01-15T18:00:00.000Z',start2:'2027-02-01T16:00:00.000Z',end2:'2027-02-01T17:00:00.000Z',price_cents:8000,capacity:3,location:'Simulation only'};
 for(const k of ['terms','privacy','collection','attendance','gifting'])for(const l of ['ca','es','en'])edition[k+'_'+l]='Simulation '+k+' '+l;
 const data={id:crypto.randomUUID(),editionId:edition.id,revision:1,priceCents:8000,quantity:2,name:'Test person',email:'test@example.test',phone:'+34000000000',notes:'No real data',language:'es',source:'instagram',acceptTerms:true,acceptPrivacy:true,token:'simulation-token',website:''};
 const insert=(e=edition)=>sql.prepare('INSERT INTO workshop_editions('+Object.keys(e).join(',')+') VALUES('+Object.keys(e).map(()=>'?').join(',')+')').run(...Object.values(e));insert();
 const fetcher=async()=>Response.json({success:true,hostname:'cimstudio.es',action:'workshop'});
 const handle=(d=data,options={})=>handleWorkshop(new Request(origin+'/api/taller/reservas',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','CF-Connecting-IP':'192.0.2.1',...options.headers},body:JSON.stringify(d)}),options.env??env,{now,fetcher:options.fetcher??fetcher});
 const get=(e=env,url=origin)=>handleWorkshop(new Request(url+'/api/taller/reservas'),e,{now,fetcher});
 const admin=(data=null,query='',token=env.TALLER_ADMIN_TOKEN)=>handleWorkshopAdmin(new Request(origin+'/api/taller/admin'+query,{method:data?'POST':'GET',headers:{'X-Workshop-Admin':token,'Content-Type':'application/json'},...(data?{body:JSON.stringify(data)}:{})}),env);
 return {sql,db,env,edition,data,handle,get,insert,admin};
}
test('disabled by default, previews cannot use production DB or reveal editions',async t=>{
 const s=fixture(t);
 assert.deepEqual(await (await s.get({})).json(),{enabled:false,editions:[]});
 assert.equal((await s.handle(s.data,{env:{...s.env,TALLER_BOOKINGS_ENABLED:'false'}})).status,503);
 assert.deepEqual(await (await s.get(s.env,'https://branch.pages.dev')).json(),{enabled:false,editions:[]});
 assert.equal(s.sql.prepare('SELECT count(*) n FROM workshop_reservations').get().n,0);
});
test('edition completeness, published only, no private data in GET, local times and both sessions supplied',async t=>{
 const s=fixture(t);
 s.insert({...s.edition,id:'incomplete',privacy_en:null});
 s.insert({...s.edition,id:'draft',publication:'draft'});
 assert.equal(completeEdition({...s.edition,start2:s.edition.start1}),false);
 const {editions}=await (await s.get()).json();
 assert.equal(editions.length,1);assert.equal(editions[0].available,3);assert.equal(editions[0].priceCents,8000);assert.equal(editions[0].start2,s.edition.start2);
 assert.equal(editions[0].terms.ca,'Simulation terms ca');
});
test('valid request encrypts contact, records consent snapshots, idempotency and queue',async t=>{
 const s=fixture(t);
 const first=await s.handle();assert.equal(first.status,202);assert.deepEqual(await first.json(),{ok:true,id:s.data.id,state:'requested'});
 const row=s.sql.prepare('SELECT * FROM workshop_reservations').get();
 assert.equal(row.accepted_privacy,s.edition.privacy_es);assert.equal(row.accepted_terms,s.edition.terms_es);
 assert.equal(row.contact_cipher.includes(s.data.email),false);assert.equal((await decryptWorkshopContact(s.env,row.id,row.contact_cipher)).email,s.data.email);
 assert.equal((await s.handle()).status,202);
 assert.equal((await s.handle({...s.data,quantity:1})).status,409);
 assert.equal((await s.handle({...s.data,id:crypto.randomUUID(),quantity:1})).status,409);
 assert.equal(s.sql.prepare('SELECT count(*) n FROM workshop_mail').get().n,2);
 assert.equal((await (await s.get()).json()).editions[0].available,1);
});
test('simultaneous booking requests cannot exceed capacity',async t=>{
 const s=fixture(t);
 const d={...s.data,id:crypto.randomUUID(),email:'other@example.test'};
 const outcomes=await Promise.all([s.handle(),s.handle(d)]);
 assert.deepEqual(outcomes.map(r=>r.status).sort(),[202,409]);
 assert.equal(s.sql.prepare('SELECT SUM(quantity) n FROM workshop_reservations').get().n,2);
});
test('server validation rejects absent consent, price tampering, foreign origin and challenge failure',async t=>{
 const s=fixture(t);
 assert.equal((await s.handle({...s.data,acceptPrivacy:false})).status,400);
 assert.equal((await s.handle({...s.data,priceCents:1})).status,409);
 assert.equal((await s.handle(s.data,{headers:{Origin:'https://external.test'}})).status,403);
 assert.equal((await s.handle(s.data,{fetcher:async()=>Response.json({success:true,hostname:'external.test',action:'workshop'})})).status,403);
 assert.equal(s.sql.prepare('SELECT count(*) n FROM workshop_reservations').get().n,0);
});
test('admin private, edition revision enforced, cannot modify contracted dates, cancellation releases seats',async t=>{
 const s=fixture(t);
 assert.equal((await s.admin(null,'','bad')).status,404);
 assert.equal((await s.admin({action:'saveEdition',expectedRevision:0,edition:{...s.edition,id:'new-edition',publication:'draft',booking_state:'closed'}})).status,200);
 assert.equal((await s.admin({action:'saveEdition',expectedRevision:1,edition:{...s.edition,capacity:4}})).status,200);
 assert.equal((await s.handle({...s.data,revision:2})).status,202);
 assert.equal((await s.admin({action:'saveEdition',expectedRevision:2,edition:{...s.edition,location:'Different location'}})).status,409);
 assert.equal((await s.admin(null,'?reservation='+s.data.id)).status,200);
 assert.equal((await s.admin({action:'transition',id:s.data.id,state:'confirmed'})).status,200);
 assert.equal((await s.admin({action:'transition',id:s.data.id,state:'cancelled'})).status,200);
 assert.equal((await s.admin({action:'transition',id:s.data.id,state:'confirmed'})).status,409);
 assert.equal((await (await s.get()).json()).editions.find(e=>e.id===s.edition.id).available,4);
});
test('mail transport explicitly gated, both sessions and request state in notifications, no duplicates',async t=>{
 const s=fixture(t);assert.equal((await s.handle()).status,202);
 const sent=[];
 const fetcher=async(url,options)=>{sent.push({url,headers:options.headers,payload:JSON.parse(options.body)});return new Response(null,{status:200});};
 const env={...s.env,RESEND_API_KEY:'fake',MAIL_FROM:'CIM <test@example.test>'};
 assert.deepEqual(await deliverWorkshopMail(env,{fetcher,now}),{sent:0});assert.equal(sent.length,0);
 env.TALLER_MAIL_ENABLED='true';
 assert.deepEqual(await deliverWorkshopMail(env,{fetcher,now}),{sent:2});
 assert.deepEqual(await deliverWorkshopMail(env,{fetcher,now:now+1000}),{sent:0});
 assert.equal(sent.length,2);
 for(const m of sent){assert.match(m.payload.text,/15 de enero/);assert.match(m.payload.text,/1 de febrero/);assert.match(m.payload.text,/cobro/);}
 assert.ok(sent.some(m=>m.payload.to[0]==='pedidos@cimstudio.es'));
 assert.equal((await s.admin({action:'transition',id:s.data.id,state:'confirmed'})).status,200);
 assert.deepEqual(await deliverWorkshopMail(env,{fetcher,now:now+2000}),{sent:1});
 assert.match(sent[2].payload.subject,/confirmada/);
});
