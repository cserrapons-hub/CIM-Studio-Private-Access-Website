(()=>{'use strict';
const form=document.getElementById('signup-form'),button=document.getElementById('submit'),feedback=document.getElementById('feedback');
const referralForm=document.getElementById('referral-form'),referralButton=document.getElementById('referral-submit'),referralFeedback=document.getElementById('referral-feedback');
const params=new URLSearchParams(location.search),accessParam=new URLSearchParams(location.hash.slice(1)).get('acceso')||params.get('acceso'),referralCode=/^[a-f0-9]{24}$/.test(params.get('r')||'')?params.get('r'):null,access=/^[a-f0-9]{48}$/.test(accessParam||'')?accessParam:null;
if(access){params.delete('acceso');history.replaceState(null,'',location.pathname+(params.size?'?'+params:''))}
addEventListener('hashchange',()=>{
 if(/^[a-f0-9]{48}$/.test(new URLSearchParams(location.hash.slice(1)).get('acceso')||''))location.reload();
});
let activeForm=referralCode?form:referralForm;
let activeButton=referralCode?button:referralButton;
let security=document.getElementById(referralCode?'signup-security':'referral-security');
const verificationStatus=document.createElement('p');
verificationStatus.className='cim-small cim-secondary';
verificationStatus.setAttribute('role','status');
verificationStatus.hidden=true;
const retry=document.createElement('button');
retry.type='button';
retry.className='primary cim-action';
retry.textContent='Reintentar verificación';
retry.hidden=true;
security.append(verificationStatus,retry);

let settings=null,widget=null,token='',requestId=null,slowNotice,deadline,attempt=0,submitting=false;
const say=(element,message)=>{element.textContent=message};
const sync=()=>{activeButton.disabled=submitting||!token||!activeForm.checkValidity()};
for(const candidate of [form,referralForm]){
 candidate.addEventListener('input',sync);
 candidate.addEventListener('change',sync);
 candidate.addEventListener('focusin',()=>{
  if(activeForm===candidate||submitting||referralCode)return;
  activeButton.disabled=true;
  activeForm=candidate;
  activeButton=candidate===form?button:referralButton;
  security=document.getElementById(candidate===form?'signup-security':'referral-security');
  security.append(verificationStatus,retry);
  setup();
 });
}
if(referralCode)form.elements.subscriberType.disabled=true;

function verification(message='',canRetry=false){
 say(verificationStatus,message);
 verificationStatus.hidden=!message;
 retry.hidden=!canRetry;
}

function loadTurnstile(reload){
 if(typeof window.turnstile?.render==='function')return Promise.resolve(window.turnstile);
 const previous=document.getElementById('turnstile-api');
 const script=reload?document.createElement('script'):previous;
 if(reload){script.id=previous.id;script.src=previous.src;script.async=true;}
 return new Promise((resolve,reject)=>{
  const complete=error=>{
   clearTimeout(timer);
   script.removeEventListener('load',loaded);
   script.removeEventListener('error',failed);
   if(error)reject(error);
   else resolve(window.turnstile);
  };
  const failed=()=>complete(Error('turnstile load'));
  const loaded=()=>typeof window.turnstile?.render==='function'?complete():failed();
  const timer=setTimeout(failed,8000);
  script.addEventListener('load',loaded,{once:true});
  script.addEventListener('error',failed,{once:true});
  if(reload)previous.replaceWith(script);
 });
}

function clearVerificationTimers(){
 clearTimeout(slowNotice);
 clearTimeout(deadline);
}

function watchVerification(){
 clearVerificationTimers();
 performance.mark('cim-turnstile-wait');
 slowNotice=setTimeout(()=>{
  if(!token)verification('La verificación está tardando más de lo habitual. Puedes volver a intentarlo.',true);
 },15000);
 deadline=setTimeout(()=>{
  if(token)return;
  ++attempt;
  if(widget!==null){
   try{window.turnstile.remove(widget);}catch{}
   widget=null;
  }
  verification('Se agotó el tiempo de la verificación. Vuelve a intentarlo.',true);
 },45000);
}

function resetVerification(){
 token='';
 sync();
 if(widget===null)return;
 watchVerification();
 try{window.turnstile.reset(widget);}
 catch{
  clearVerificationTimers();
  verification('No hemos podido reiniciar la verificación.',true);
 }
}

async function setup(reload=false){
 const current=++attempt;
 token='';
 clearVerificationTimers();
 sync();
 verification();
 try{
  const [config,turnstile]=await Promise.all([
   settings||fetch('/api/config',{headers:{Accept:'application/json'},cache:'no-store',signal:AbortSignal.timeout(8000)}).then(response=>{
    if(!response.ok)throw Error('configuration');
    return response.json();
   }),
   loadTurnstile(reload)
  ]);
  if(current!==attempt)return;
  settings=config;
  if(!settings.siteKey||(activeForm===form?(!settings.enabled?.subscribe||!settings.legalVersion):!settings.referralsEnabled)){
   verification(referralCode?'La suscripción no está disponible temporalmente. Puedes solicitar acceso desde la página principal.':'Los enlaces personales estarán disponibles próximamente.');
   return;
  }
  if(widget!==null){turnstile.remove(widget);widget=null;}
  const failed=()=>{
   if(attempt!==current)return;
   token='';
   sync();
   verification('No hemos podido completar la verificación de seguridad.',true);
  };
  watchVerification();
  widget=turnstile.render('#'+security.firstElementChild.id,{
   sitekey:settings.siteKey,action:activeForm===form?'subscribe':'referral',theme:'light',
   appearance:'interaction-only',
   callback:proof=>{
    if(attempt!==current)return;
    clearVerificationTimers();
    performance.measure('cim-turnstile-token','cim-turnstile-wait');
    token=proof;
    verification();
    sync();
   },
   'expired-callback':()=>{
    if(attempt!==current)return;
    token='';
    sync();
    watchVerification();
   },
   'error-callback':failed,'timeout-callback':failed,'unsupported-callback':failed
  });
 }catch{
  clearVerificationTimers();
  verification('No hemos podido cargar la comprobación de seguridad.',true);
 }
}
retry.addEventListener('click',()=>{if(!submitting)setup(true)});
form.addEventListener('submit',async event=>{
 event.preventDefault();
 if(activeForm!==form||button.disabled||!settings)return;
 submitting=true;
 sync();
 say(feedback,'Enviando solicitud…');
 const email=form.elements.email.value.trim().toLowerCase();
 const payload={
  email,consent:form.elements.consent.checked,language:document.documentElement.lang,consentSource:'referral-form',subscriberType:referralCode?'profesional':form.elements.subscriberType.value,
  website:form.elements.website.value,legalVersion:settings.legalVersion,token,
  requestId:requestId||crypto.randomUUID(),
  ...(settings.referralsEnabled&&referralCode?{referralCode}:{})
 };
 requestId=payload.requestId;
 try{
  const response=await fetch('/api/subscribe',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(45000)});
  const result=await response.json();
  if(response.ok&&result.ok===true){
   if(result.subscription==='confirmation_required'&&result.referralConfirmation===true){
    try{
     sessionStorage.setItem('cim-referral-confirmation',String(Date.now()+15*60*1000));
     location.assign('/recomienda/confirmacion/');
     return;
    }catch{/* Keep the existing inline confirmation when navigation storage is unavailable. */}
   }
   say(feedback,result.subscription==='request_recorded'?'Ya tenemos registrada una solicitud para este correo.':'Solicitud recibida. Revisa tu correo y confirma tu suscripción.');
   form.reset();
   requestId=null;
  }else if(result.error==='pending'){
   say(feedback,'La solicitud está pendiente. No es necesario repetirla.');
  }else{
   say(feedback,'No hemos podido completar la solicitud. Puedes intentarlo más tarde.');
  }
 }catch{
  say(feedback,'No hemos podido confirmar el envío. Comprueba tu correo antes de volver a intentarlo.');
 }finally{
  submitting=false;
  resetVerification();
 }
});
referralForm.addEventListener('submit',async e=>{e.preventDefault();if(referralCode||referralButton.disabled)return;const dashboardRequest=!document.getElementById('access-help').hidden;submitting=true;sync();say(referralFeedback,'Preparando tu enlace…');try{const response=await fetch('/api/referrals/link',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:document.getElementById('referral-email').value,token,purpose:dashboardRequest?'dashboard':'share'}),signal:AbortSignal.timeout(30000)}),data=await response.json();say(referralFeedback,response.ok&&data.ok?(dashboardRequest?'Te hemos enviado el acceso al panel privado. Revisa también la carpeta de spam.':'Te hemos enviado un correo con tu enlace personal. Revisa también la carpeta de spam.'):'No hemos podido enviar el enlace. Inténtalo más tarde.')}catch{say(referralFeedback,'No hemos podido confirmar el envío. Comprueba tu correo antes de repetirlo.')}finally{submitting=false;resetVerification()}});
async function dashboard(){
 try{
  const response=await fetch('/api/referrals/dashboard',{
   headers:{Accept:'application/json','X-Referral-Access':access},cache:'no-store',signal:AbortSignal.timeout(8000)
  });
  const data=await response.json();
  if(!response.ok||!data.ok)return false;
  const personalLink=document.getElementById('personal-link');
  personalLink.href=data.url;
  personalLink.textContent=data.url;
  const shopLink=document.getElementById('shop-link');
  const updateShopLink=()=>{shopLink.href='/cajita/?lang='+document.documentElement.lang+'#acceso='+access;};
  updateShopLink();
  addEventListener('cim:locale',updateShopLink);
  document.getElementById('personal-whatsapp').href='https://wa.me/?text='+encodeURIComponent('Conoce CIM Studio, un estudio de cerámica artesanal en Mallorca: '+data.url);
  document.getElementById('referral-stats').textContent='Recomendaciones confirmadas: '+data.confirmed+
   ' · Cupones disponibles: '+data.availableCoupons+' · Cupones utilizados: '+(data.usedCoupons??0);
  const copy=document.getElementById('copy-link');
  copy.addEventListener('click',async()=>{
   try{await navigator.clipboard.writeText(data.url);copy.textContent='Enlace copiado';}catch{}
  });
  document.getElementById('dashboard').hidden=false;
  return true;
 }catch{return false;}
}

if(access&&!referralCode){
 dashboard().then(valid=>{
  if(valid)return;
  document.documentElement.classList.remove('referral-private');
  document.dispatchEvent(new Event('cim:referral-access-failed'));
  setup();
 });
}else setup();
})();
