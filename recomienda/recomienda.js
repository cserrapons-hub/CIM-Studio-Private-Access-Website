(()=>{'use strict';
const form=document.getElementById('signup-form'),button=document.getElementById('submit'),feedback=document.getElementById('feedback');
const referralForm=document.getElementById('referral-form'),referralButton=document.getElementById('referral-submit'),referralFeedback=document.getElementById('referral-feedback');
const params=new URLSearchParams(location.search),accessParam=new URLSearchParams(location.hash.slice(1)).get('acceso')||params.get('acceso'),referralCode=/^[a-f0-9]{24}$/.test(params.get('r')||'')?params.get('r'):null,access=/^[a-f0-9]{48}$/.test(accessParam||'')?accessParam:null;
if(access){params.delete('acceso');history.replaceState(null,'',location.pathname+(params.size?'?'+params:''))}
let settings=null,widget=null,referralWidget=null,challengeToken='',referralToken='',requestId=null;
const say=(element,message)=>{element.textContent=message};
const sync=()=>{button.disabled=!(settings?.enabled?.subscribe&&challengeToken&&form.checkValidity());referralButton.disabled=!(settings?.referralsEnabled&&referralToken&&referralForm.checkValidity())};
form.addEventListener('input',sync);form.addEventListener('change',sync);referralForm.addEventListener('input',sync);
const waitTurnstile=()=>new Promise((resolve,reject)=>{let attempts=0;const interval=setInterval(()=>{if(window.turnstile){clearInterval(interval);resolve(window.turnstile)}else if(++attempts>40){clearInterval(interval);reject(Error('turnstile'))}},250)});
async function setup(){
 const status=referralCode?feedback:referralFeedback;
 try{
  const response=await fetch('/api/config',{headers:{Accept:'application/json'},cache:'no-store'});
  if(!response.ok)throw Error();
  settings=await response.json();
  if(!settings.siteKey||(referralCode?(!settings.enabled?.subscribe||!settings.legalVersion):!settings.referralsEnabled)){
   say(status,referralCode?'La suscripción no está disponible temporalmente. Puedes solicitar acceso desde la página principal.':'Los enlaces personales estarán disponibles próximamente.');
   return;
  }
  const turnstile=await waitTurnstile();
  if(referralCode){
   document.getElementById('referrer-field').hidden=!settings.referralsEnabled;
   widget=turnstile.render('#challenge',{sitekey:settings.siteKey,action:'subscribe',theme:'light',callback:token=>{challengeToken=token;sync()},'expired-callback':()=>{challengeToken='';sync()},'error-callback':()=>{challengeToken='';sync()}});
  }else{
   referralWidget=turnstile.render('#referral-challenge',{sitekey:settings.siteKey,action:'referral',theme:'light',callback:token=>{referralToken=token;sync()},'expired-callback':()=>{referralToken='';sync()},'error-callback':()=>{referralToken='';sync()}});
  }
 }catch{say(status,'No hemos podido cargar la comprobación de seguridad. Recarga la página.')}
}
form.addEventListener('submit',async event=>{
 event.preventDefault();
 if(button.disabled||!settings)return;
 button.disabled=true;
 say(feedback,'Enviando solicitud…');
 const email=form.elements.email.value.trim().toLowerCase();
 const referrerEmail=form.elements.referrerEmail.value.trim();
 const payload={
  email,consent:form.elements.consent.checked,language:'es',subscriberType:'profesional',
  website:form.elements.website.value,legalVersion:settings.legalVersion,token:challengeToken,
  requestId:requestId||crypto.randomUUID(),
  ...(settings.referralsEnabled?(referrerEmail?{referrerEmail}:{referralCode}):{})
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
  challengeToken='';
  if(widget!==null)try{window.turnstile.reset(widget)}catch{}
  sync();
 }
});
referralForm.addEventListener('submit',async e=>{e.preventDefault();if(referralButton.disabled)return;const dashboardRequest=!document.getElementById('access-help').hidden;referralButton.disabled=true;say(referralFeedback,'Preparando tu enlace…');try{const response=await fetch('/api/referrals/link',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:document.getElementById('referral-email').value,token:referralToken,purpose:dashboardRequest?'dashboard':'share'}),signal:AbortSignal.timeout(30000)}),data=await response.json();say(referralFeedback,response.ok&&data.ok?(dashboardRequest?'Te hemos enviado el acceso al panel privado. Revisa también la carpeta de spam.':'Te hemos enviado un correo con tu enlace personal. Revisa también la carpeta de spam.'):'No hemos podido enviar el enlace. Inténtalo más tarde.')}catch{say(referralFeedback,'No hemos podido confirmar el envío. Comprueba tu correo antes de repetirlo.')}finally{referralToken='';if(referralWidget!==null)try{window.turnstile.reset(referralWidget)}catch{}sync()}});
async function dashboard(){if(!access||referralCode)return;try{const response=await fetch('/api/referrals/dashboard',{headers:{Accept:'application/json','X-Referral-Access':access},cache:'no-store'}),data=await response.json();if(!response.ok||!data.ok)return;document.getElementById('dashboard').hidden=false;document.getElementById('shop-link').href='/cajita/#acceso='+access;document.getElementById('personal-link').href=data.url;document.getElementById('personal-link').textContent=data.url;document.getElementById('personal-whatsapp').href='https://wa.me/?text='+encodeURIComponent('Conoce CIM Studio, un estudio de cerámica artesanal en Mallorca: '+data.url);document.getElementById('referral-stats').textContent='Recomendaciones confirmadas: '+data.confirmed+' · Cupones de 5 € disponibles: '+data.availableCoupons;document.getElementById('copy-link').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(data.url);document.getElementById('copy-link').textContent='Enlace copiado'}catch{}});document.getElementById('mi-enlace').scrollIntoView({block:'start'})}catch{}}
setup();dashboard();
})();