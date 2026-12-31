import {decryptWorkshopContact,workshopKeyReady} from './workshop-crypto.js';
const mailbox='pedidos@cimstudio.es';
const language={
 ca:{request:'Hem rebut la teva sol·licitud de reserva',confirmed:'La teva reserva està confirmada',pending:'Això no és una reserva confirmada. Ens posarem en contacte amb tu per confirmar-la. No s’ha fet cap cobrament.',confirmedBody:'La teva plaça per a les dues sessions està confirmada.',date1:'Sessió 1 — Donar forma',date2:'Sessió 2 — Esmaltar',seats:'Places',reference:'Referència',location:'Lloc',total:'Import total, IVA inclòs'},
 es:{request:'Hemos recibido tu solicitud de reserva',confirmed:'Tu reserva está confirmada',pending:'Esto no es una reserva confirmada. Nos pondremos en contacto contigo para confirmarla. No se ha realizado ningún cobro.',confirmedBody:'Tu plaza para las dos sesiones está confirmada.',date1:'Sesión 1 — Dar forma',date2:'Sesión 2 — Esmaltar',seats:'Plazas',reference:'Referencia',location:'Lugar',total:'Importe total, IVA incluido'},
 en:{request:'We have received your booking request',confirmed:'Your booking is confirmed',pending:'This is not a confirmed booking. We will contact you to confirm it. No payment has been taken.',confirmedBody:'Your place for both sessions is confirmed.',date1:'Session 1 — Shape',date2:'Session 2 — Glaze',seats:'Places',reference:'Reference',location:'Location',total:'Total, including VAT'}
};
const locales={ca:'ca-ES',es:'es-ES',en:'en-GB'};
export function workshopMessage(row,kind){
 const l=kind==='studio'?'es':row.language,t=language[l],fmt=new Intl.DateTimeFormat(locales[l],{timeZone:'Europe/Madrid',dateStyle:'full',timeStyle:'short'});
 const hour=new Intl.DateTimeFormat(locales[l],{timeZone:'Europe/Madrid',timeStyle:'short'});
 const money=new Intl.NumberFormat(locales[l],{style:'currency',currency:'EUR'}).format(row.price_cents*row.quantity/100);
 const summary=[t.reference+': '+row.id,t.seats+': '+row.quantity,t.date1+': '+fmt.format(new Date(row.start1))+' – '+hour.format(new Date(row.end1)),t.date2+': '+fmt.format(new Date(row.start2))+' – '+hour.format(new Date(row.end2)),t.location+': '+row.location,t.total+': '+money].join('\n');
 if(kind==='studio')return {to:[mailbox],subject:'Nueva solicitud de taller — '+row.id,text:'Solicitud pendiente de confirmación. No se ha realizado ningún cobro.\n\n'+summary+'\n\nConsulta los datos de contacto en el registro privado de reservas.'};
 const confirmed=kind==='confirmation';
 return {to:[row.email],subject:'CIM Studio — '+(confirmed?t.confirmed:t.request),text:(confirmed?t.confirmedBody:t.pending)+'\n\n'+summary+'\n\n'+mailbox};
}
export async function deliverWorkshopMail(env,{fetcher=fetch,now=Date.now()}={}){
 // No production transport is available in preview. A distinct explicit approval is required.
 if(env.TALLER_MAIL_ENABLED!=='true'||env.TALLER_BOOKINGS_ENABLED!=='true'||env.TALLER_BOOKINGS_VERIFIED!=='true'||
 env.SITE_LIVE!=='true'||env.TALLER_TEST_MODE==='true'||env.CONTROLLED_TEST_MODE==='true'||!env.TALLER_DB||!workshopKeyReady(env)||!env.RESEND_API_KEY||!env.MAIL_FROM)return {sent:0};
 const db=env.TALLER_DB;
 const {results}=await db.prepare("SELECT m.reservation_id,m.kind FROM workshop_mail m JOIN workshop_reservations r ON r.id=m.reservation_id WHERE r.state<>'cancelled' AND (m.state='queued' OR (m.state='sending' AND m.lease_until<?)) LIMIT 20").bind(now).all();
 let sent=0;
 for(const {reservation_id:id,kind} of results){
  // Resend's idempotency window is 24h. Stop automatically after 23h and review.
  const claim=await db.prepare("UPDATE workshop_mail SET state='sending',first_attempt=COALESCE(first_attempt,?),lease_until=? WHERE reservation_id=? AND kind=? AND (state='queued' OR (state='sending' AND lease_until<?)) AND (first_attempt IS NULL OR first_attempt>?) RETURNING first_attempt").bind(now,now+120000,id,kind,now,now-23*3600000).first();
  if(!claim){await db.prepare("UPDATE workshop_mail SET state='review' WHERE reservation_id=? AND kind=? AND state='sending' AND first_attempt<=? AND lease_until<?").bind(id,kind,now-23*3600000,now).run();continue;}
  const row=await db.prepare('SELECT * FROM workshop_reservations WHERE id=?').bind(id).first();
  if(!row||row.state==='cancelled') {await db.prepare("UPDATE workshop_mail SET state='review' WHERE reservation_id=? AND kind=?").bind(id,kind).run();continue;}
  try{
   const contact=await decryptWorkshopContact(env,id,row.contact_cipher);
   const payload=workshopMessage({...row,...contact},kind);
   const response=await fetcher('https://api.resend.com/emails',{method:'POST',redirect:'error',signal:AbortSignal.timeout(12000),headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':'workshop/'+id+'/'+kind},body:JSON.stringify({from:env.MAIL_FROM,...payload})});
   await response.body?.cancel();
   if(!response.ok)continue;
   await db.prepare("UPDATE workshop_mail SET state='sent',accepted_at=? WHERE reservation_id=? AND kind=?").bind(new Date(now).toISOString(),id,kind).run();sent++;
  }catch{/* Retry using stable idempotency key and lease. Never log PII. */}
 }
 return {sent};
}
