(() => {
 'use strict';
 const $=id=>document.getElementById(id);
 const copy={
  ca:{title:'Taller de ceràmica · CIM Studio',pending:'Properament publicarem les dates i el preu.',choose:'Tria una edició',closed:'Reserves tancades',full:'Places exhaurides',open:'Places disponibles',places:'places',minutes:'min',perPerson:'per persona',unknown:'Per confirmar',policy:'La informació es publicarà amb les dates de l’experiència.',loading:'Consultant les edicions disponibles…',error:'No hem pogut consultar les edicions. Torna-ho a provar més tard.',challenge:'Completa la verificació de seguretat.',busy:'Enviant la sol·licitud…',requested:'Hem rebut la teva sol·licitud. La reserva està pendent de confirmació. No s’ha fet cap cobrament. Referència:',confirmed:'La reserva està confirmada. Referència:',cancelled:'La reserva està cancel·lada. Referència:',changed:'Les condicions o les places han canviat. Revisa l’edició abans de continuar.',invalid:'Revisa les dades i les acceptacions.',retry:'No hem pogut completar la sol·licitud. Torna-ho a provar; no es duplicarà si mantens les mateixes dades.',rate:'Has fet massa intents. Torna-ho a provar més tard.'},
  es:{title:'Taller de cerámica · CIM Studio',pending:'Próximamente publicaremos las fechas y el precio.',choose:'Elige una edición',closed:'Reservas cerradas',full:'Plazas agotadas',open:'Plazas disponibles',places:'plazas',minutes:'min',perPerson:'por persona',unknown:'Por confirmar',policy:'La información se publicará junto con las fechas de la experiencia.',loading:'Consultando las ediciones disponibles…',error:'No hemos podido consultar las ediciones. Inténtalo más tarde.',challenge:'Completa la verificación de seguridad.',busy:'Enviando la solicitud…',requested:'Hemos recibido tu solicitud. La reserva está pendiente de confirmación. No se ha realizado ningún cobro. Referencia:',confirmed:'La reserva está confirmada. Referencia:',cancelled:'La reserva está cancelada. Referencia:',changed:'Las condiciones o las plazas han cambiado. Revisa la edición antes de continuar.',invalid:'Revisa los datos y las aceptaciones.',retry:'No hemos podido completar la solicitud. Puedes volver a intentarlo; no se duplicará si mantienes los mismos datos.',rate:'Has realizado demasiados intentos. Inténtalo más tarde.'},
  en:{title:'Ceramics workshop · CIM Studio',pending:'Dates and price will be announced soon.',choose:'Choose an edition',closed:'Bookings closed',full:'Fully booked',open:'Places available',places:'places',minutes:'min',perPerson:'per person',unknown:'To be confirmed',policy:'This information will be published with the workshop dates.',loading:'Checking available editions…',error:'Unable to check editions. Please try again later.',challenge:'Complete the security check.',busy:'Submitting your request…',requested:'We have received your request. Your booking is pending confirmation. No payment has been taken. Reference:',confirmed:'Your booking is confirmed. Reference:',cancelled:'Your booking has been cancelled. Reference:',changed:'The terms or availability have changed. Please review the edition before continuing.',invalid:'Check your details and acceptances.',retry:'Unable to complete the request. You can try again without duplicating it if your details remain unchanged.',rate:'Too many attempts. Please try again later.'}
 };
 const locales={ca:'ca-ES',es:'es-ES',en:'en-GB'};
 const lang=()=>['ca','es','en'].includes(document.documentElement.lang)?document.documentElement.lang:'ca';
 const tr=()=>copy[lang()];
 const current=()=>editions.find(e=>e.id===$('edition').value);
 const money=cents=>new Intl.NumberFormat(locales[lang()],{style:'currency',currency:'EUR'}).format(cents/100);
 const date=(start,end)=>{
  const fmt=new Intl.DateTimeFormat(locales[lang()],{dateStyle:'full',timeStyle:'short',timeZone:'Europe/Madrid'});
  const time=new Intl.DateTimeFormat(locales[lang()],{timeStyle:'short',timeZone:'Europe/Madrid'});
  const duration=(Date.parse(end)-Date.parse(start))/60000;
  return fmt.format(new Date(start))+' – '+time.format(new Date(end))+' ('+duration+' '+tr().minutes+')';
 };
 let editions=[],siteKey=null,widget=null,challengeToken='',busy=false,requestId=null,lastPayload='',result=null,loadState='loading',statusKey=null;
 let scriptPromise=null;
 const source=()=>{const s=(new URL(location.href).searchParams.get('utm_source')||'').toLowerCase();return ['ig','instagram','instagram_reel','instagram_story'].includes(s)?'instagram':s?'other':'direct';};
 function setStatus(key){statusKey=key;$('booking-status').textContent=key?tr()[key]:'';}
 function refreshButton(){ $('submit').disabled=busy||!challengeToken||!current()||current().state!=='open'||!current().available;}
 function resetChallenge(){
  challengeToken='';refreshButton();
  if(widget!==null&&window.turnstile)window.turnstile.reset(widget);
 }
 function loadTurnstile(){
  if(window.turnstile)return Promise.resolve();
  if(scriptPromise)return scriptPromise;
  scriptPromise=new Promise((resolve,reject)=>{
   const s=document.createElement('script');s.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';s.async=true;
   s.onload=()=>resolve();s.onerror=()=>{s.remove();scriptPromise=null;reject(new Error('challenge'));};document.head.append(s);
  });
  return scriptPromise;
 }
 async function ensureChallenge(){
  if(widget!==null||!siteKey||$('booking').hidden)return;
  try{
   await loadTurnstile();
   if(widget!==null||$('booking').hidden)return;
   widget=window.turnstile.render('#challenge',{sitekey:siteKey,action:'workshop',language:lang(),callback:token=>{challengeToken=token;refreshButton();},
    'expired-callback':()=>{challengeToken='';refreshButton();},'error-callback':()=>{challengeToken='';refreshButton();setStatus('challenge');}});
  }catch{setStatus('challenge');}
 }
 function updateTotal(){
  const e=current(),n=Number($('quantity').value);$('total').textContent=e&&Number.isInteger(n)&&n>=1&&n<=e.available?money(e.priceCents*n):'—';
 }
 function renderSelection(){
  const t=tr(),e=current(),show=Boolean(e&&e.state==='open'&&e.available>0&&!result);
  $('edition-status').textContent=editions.length?(e?t[e.state]:''):t[loadState]||t.pending;
  $('edition-info').hidden=false;
  $('conditions').hidden=!e;$('privacy').hidden=!e;
  for(const [id,value] of Object.entries({price:e?money(e.priceCents)+' '+t.perPerson:t.unknown,
   session1:e?date(e.start1,e.end1):t.unknown,session2:e?date(e.start2,e.end2):t.unknown,
   location:e?e.location:t.unknown,capacity:e?e.capacity+' '+t.places:t.unknown,available:e?e.available+' '+t.places:t.unknown}))$(id).textContent=value;
  $('terms-text').textContent=e?.terms[lang()]||'';$('privacy-text').textContent=e?.privacy[lang()]||'';
  document.querySelectorAll('[data-faq]').forEach(node=>{node.textContent=e?.[node.dataset.faq]?.[lang()]||t.policy;});
  $('booking').hidden=!show;
  if(e){$('quantity').max=e.available;if(Number($('quantity').value)>e.available)$('quantity').value=Math.max(1,e.available);}
  updateTotal();refreshButton();if(show)ensureChallenge();
 }
 function render(){
  const locale=lang(),t=tr(),old=$('edition').value;
  document.title=t.title;
  document.querySelectorAll('[data-alt-ca]').forEach(img=>img.alt=img.getAttribute('data-alt-'+locale));
  $('edition').replaceChildren();
  const choice=document.createElement('option');choice.value='';choice.textContent=t.choose;$('edition').append(choice);
  for(const e of editions){const opt=document.createElement('option');opt.value=e.id;opt.textContent=date(e.start1,e.end1)+' · '+t[e.state];$('edition').append(opt);}
  $('edition').value=editions.some(e=>e.id===old)?old:editions.find(e=>e.state==='open')?.id||editions[0]?.id||'';
  $('edition-select').hidden=editions.length===0;
  renderSelection();
  if(result)$('booking-status').textContent=t[result.state]+' '+result.id;
  else if(statusKey)$('booking-status').textContent=t[statusKey];
 }
 async function refresh(){
  try{
   const response=await fetch('/api/taller/reservas',{cache:'no-store',credentials:'same-origin'});
   if(!response.ok)throw Error('response');
   const data=await response.json();editions=Array.isArray(data.editions)?data.editions:[];siteKey=data.siteKey||null;loadState='pending';
  }catch{editions=[];siteKey=null;loadState='pending';}
  render();
 }
 $('edition').addEventListener('change',()=>{result=null;requestId=null;lastPayload='';$('accept-terms').checked=false;$('accept-privacy').checked=false;setStatus(null);renderSelection();resetChallenge();});
 $('quantity').addEventListener('input',updateTotal);
 document.addEventListener('click',event=>{const link=event.target.closest('[data-open-detail]');if(link)$(link.dataset.openDetail).open=true;});
 window.addEventListener('cim:locale',()=>{ $('accept-terms').checked=false;$('accept-privacy').checked=false;render();if(widget!==null&&window.turnstile){window.turnstile.remove(widget);widget=null;challengeToken='';ensureChallenge();}});
 $('booking').addEventListener('submit',async event=>{
  event.preventDefault();const e=current();
  if(busy||!e||!event.target.reportValidity())return;
  if(!challengeToken){setStatus('challenge');return;}
  const payload={editionId:e.id,revision:e.revision,priceCents:e.priceCents,quantity:Number($('quantity').value),language:lang(),
   name:$('name').value.trim(),email:$('email').value.trim(),phone:$('phone').value.trim(),notes:$('notes').value.trim().replace(/\s+/g,' '),source:source(),
   acceptTerms:$('accept-terms').checked,acceptPrivacy:$('accept-privacy').checked,website:$('website').value};
  const snapshot=JSON.stringify(payload);if(!requestId||lastPayload!==snapshot){requestId=crypto.randomUUID();lastPayload=snapshot;}
  busy=true;refreshButton();setStatus('busy');
  try{
   const response=await fetch('/api/taller/reservas',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({...payload,id:requestId,token:challengeToken})});
   const data=await response.json();
   if(response.ok&&data.ok&&['requested','confirmed','cancelled'].includes(data.state)){
    result=data;event.target.reset();setStatus(null);renderSelection();$('booking-status').textContent=tr()[data.state]+' '+data.id;
    $('booking-status').setAttribute('tabindex','-1');$('booking-status').focus();return;
   }
   if(response.status===409){setStatus('changed');$('accept-terms').checked=false;$('accept-privacy').checked=false;await refresh();}
   else setStatus(response.status===429?'rate':data.error==='challenge'?'challenge':response.status===400?'invalid':'retry');
  }catch{setStatus('retry');}
  finally{busy=false;resetChallenge();}
 });
 render();refresh();
})();
