const form=document.querySelector('#checkout');
const status=document.querySelector('#status');
const button=form.querySelector('button');
const addressFields=document.querySelector('#shipping-address');
const fragment=new URLSearchParams(location.hash.slice(1));
const token=fragment.get('acceso'),historicalToken=fragment.get('beneficio');
if(/^[a-f0-9]{48}$/.test(token||'')||/^[a-f0-9]{64}$/.test(historicalToken||'')){
 const historical=/^[a-f0-9]{64}$/.test(historicalToken||'');
 const key=historical?'cajita-historical-access':'cajita-access',value=historical?historicalToken:token;
 if(value!==sessionStorage.getItem(key))sessionStorage.removeItem('cajita-attempt');
 sessionStorage.removeItem(historical?'cajita-access':'cajita-historical-access');
 sessionStorage.setItem(key,value);
 history.replaceState(null,'',location.pathname+location.search);
}
addEventListener('hashchange',()=>{
 const next=new URLSearchParams(location.hash.slice(1));
 if(/^[a-f0-9]{48}$/.test(next.get('acceso')||'')||/^[a-f0-9]{64}$/.test(next.get('beneficio')||''))location.reload();
});
const access=sessionStorage.getItem('cajita-access')||undefined;
const historicalAccess=sessionStorage.getItem('cajita-historical-access')||undefined;
const money=cents=>new Intl.NumberFormat('es-ES',{style:'currency',currency:'EUR'}).format(cents/100);
const endpoint='/api/cajita/checkout';

function historicalVerification(){
 const browserKey='cajita-historical-browser';
 const browser=sessionStorage.getItem(browserKey)??Array.from(crypto.getRandomValues(new Uint8Array(32)),byte=>byte.toString(16).padStart(2,'0')).join('');
 sessionStorage.setItem(browserKey,browser);
 const section=document.createElement('div'), label=document.createElement('label');
 const code=document.createElement('input'), send=document.createElement('button');
 const translations={
  ca:['Envia’m un codi','Codi de verificació','Revisa el correu vinculat al descompte.','No hem pogut enviar el codi. Torna-ho a provar.','Revisa el codi o demana’n un de nou.'],
  es:['Enviarme un código','Código de verificación','Revisa el correo vinculado al descuento.','No hemos podido enviar el código. Vuelve a intentarlo.','Revisa el código o solicita uno nuevo.'],
  en:['Send me a code','Verification code','Check the inbox linked to the discount.','We could not send the code. Try again.','Check the code or request a new one.'],
 };
 const copy=()=>translations[document.documentElement.lang]??translations.es;
 code.type='text';
 code.required=true;
 code.autocomplete='one-time-code';
 code.maxLength=24;
 send.type='button';
 const update=()=>{send.textContent=copy()[0];label.firstChild.textContent=copy()[1];};
 label.append(document.createTextNode(''),code);
 section.append(send,label);
 form.prepend(section);
 update();
 addEventListener('cim:locale',update);
 send.addEventListener('click',async()=>{
  send.disabled=true;
  try{
   const response=await fetch('/api/cajita/verify',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({access:historicalAccess,browser,language:document.documentElement.lang})});
   if(!response.ok)throw Error();
   status.textContent=copy()[2];
   code.focus();
  }catch{status.textContent=copy()[3];}
  finally{send.disabled=false;}
 });
 return {browser,code,invalid:()=>copy()[4]};
}

async function setup(){
 const response=await fetch(endpoint,historicalAccess?{headers:{'X-Historical-Access':historicalAccess}}:undefined),offer=await response.json();
 if(offer.error==='historical_unavailable'){
  sessionStorage.removeItem('cajita-historical-access');
  sessionStorage.removeItem('cajita-attempt');
  status.textContent={
   ca:'Aquest enllaç personal de compra ja no està disponible.',
   es:'Este enlace personal de compra ya no está disponible.',
   en:'This personal purchase link is no longer available.',
  }[document.documentElement.lang];
  return;
 }
 if(!response.ok)throw Error();
 const verification=historicalAccess?historicalVerification():null;
 const updatePrice=()=>{
  const lang=document.documentElement.lang;
  const price=(offer.price-(offer.historicalDiscount??0))/100;
  document.querySelector('#price').textContent=lang==='en'?'€'+price:price+' €';
 };
 updatePrice();
 addEventListener('cim:locale',updatePrice);
 document.querySelector('#price-tax').hidden=false;
 document.querySelector('#price-launch').hidden=!offer.launch;
 if(!offer.available){status.textContent='La compra aún no está disponible.';return;}
 if(offer.test)status.textContent='Modo de prueba de Stripe.';
 document.querySelector('#invoice-guidance').hidden=!offer.businessTaxDetails;
 const couponValues=[];
 if(offer.historicalDiscount){
  form.elements.quantity.value='1';
  form.elements.quantity.readOnly=true;
  form.elements.count.options[0].textContent='−'+money(offer.historicalDiscount);
  form.elements.count.disabled=true;
 }else if(access||historicalAccess){
  const panel=access?await fetch(endpoint,{headers:{'X-Referral-Access':access}}):response;
  if(panel.ok){
   const panelData=access?await panel.json():offer;
   couponValues.push(...panelData.couponValues);
   const applicable=Math.min(couponValues.length,offer.maxCoupons);
   for(let n=1;n<=applicable;n++)form.elements.count.add(new Option(n+' · −'+money(couponValues.slice(0,n).reduce((sum,value)=>sum+value,0)),n));
   form.elements.count.value=String(applicable);
  }
 }
 const data=()=>({quantity:form.elements.quantity.valueAsNumber,count:Number(form.elements.count.value),delivery:form.elements.delivery.value});
 const quoteFor=selection=>{
  const previous=JSON.parse(sessionStorage.getItem('cajita-attempt')||'null');
  return previous?.selection===JSON.stringify(selection)?previous.quote:null;
 };
 const summary=selection=>{
  const frozen=quoteFor(selection);
  if(frozen)return frozen;
  const {count,delivery,quantity}=selection;
  const discount=offer.historicalDiscount??couponValues.slice(0,count).reduce((sum,value)=>sum+value,0),shipping=delivery==='shipping'?offer.shipping*quantity:0;
  const subtotal=offer.price*quantity-discount;
  return {price:offer.price,discount,shipping,subtotal,total:subtotal+shipping,pickupWindow:delivery==='pickup'?offer.pickupWindow:null};
 };
 const refresh=()=>{
  const selection=data(),{price,discount,shipping,subtotal,total,pickupWindow}=summary(selection);
  addressFields.disabled=addressFields.hidden=selection.delivery!=='shipping';
  const pickup=document.querySelector('#pickup-summary');
  document.querySelector('#pickup-label').hidden=pickup.hidden=selection.delivery!=='pickup';
  const notice={
   ca:'Et confirmarem la data de recollida per correu electrònic.',
   es:'Te confirmaremos la fecha de recogida por correo electrónico.',
   en:'We’ll confirm your pickup date by email.',
  };
  pickup.textContent=pickupWindow||(notice[document.documentElement.lang]||notice.es);
  document.querySelector('#quantity-summary').textContent=String(selection.quantity);
  document.querySelector('#product-price').textContent=money(price);
  document.querySelector('#discount').textContent=(discount?'−':'')+money(discount);
  document.querySelector('#subtotal').textContent=money(subtotal);
  document.querySelector('#shipping-price').textContent=money(shipping);
  document.querySelector('#total').textContent=money(total);
 };
 function couponOptions(){
  const select=form.elements.count,previous=Number(select.value);
  const limit=Math.min(couponValues.length,offer.maxCoupons*(form.elements.quantity.valueAsNumber||0));
  while(select.options.length>1)select.remove(1);
  let savings=0;
  for(let n=1;n<=limit;n++){savings+=couponValues[n-1];select.add(new Option(n+' · −'+money(savings),n));}
  select.value=String(Math.min(previous,limit));
 }
 const updateSelection=event=>{
  if(!['quantity','count','delivery'].includes(event.target.name))return;
  if(!form.elements.quantity.validity.valid){
   for(const id of ['quantity-summary','subtotal','discount','shipping-price','total'])document.getElementById(id).textContent='—';
   return;
  }
  if(event.target.name==='quantity')couponOptions();
  refresh();
 };
 form.addEventListener('input',updateSelection);
 form.addEventListener('change',updateSelection);
 const outcome=new URLSearchParams(location.search).get('resultado');
 if(outcome==='recibido'){
  location.replace('/cajita/confirmacion/');
  return;
 }
 if(outcome==='cancelado'){
  const previous=JSON.parse(sessionStorage.getItem('cajita-attempt')||'null');
  if(previous){
   const {count,delivery,quantity=1}=JSON.parse(previous.selection);
   form.elements.quantity.value=String(quantity);couponOptions();
   if(previous.quote && (access||historicalAccess) && count>0 && count<=offer.maxCoupons*quantity){
    if(!Array.from(form.elements.count.options).some(option=>Number(option.value)===count))
     form.elements.count.add(new Option(count+' (reservados)',count));
    form.elements.count.value=String(count);
   }
   form.elements.delivery.value=delivery;
  }
  status.textContent='El pago quedó sin completar. La sesión de Stripe sigue siendo válida hasta que expire.';
 }
 form.addEventListener('submit',async event=>{
  event.preventDefault();
  button.disabled=true;
  const selections=data(),selection=JSON.stringify(selections);
  const previous=JSON.parse(sessionStorage.getItem('cajita-attempt')||'null');
  const id=previous?.selection===selection?previous.id:offer.historicalOrder??crypto.randomUUID();
  const fields=form.elements;
  const shipTo=selections.delivery==='shipping'?{
   country:'ES',postal_code:fields.postal.value,name:fields.recipient.value,
   city:fields.city.value,line1:fields.address.value,
  }:undefined;
  const quote=summary(selections);
  sessionStorage.setItem('cajita-attempt',JSON.stringify({selection,id,quote}));
  try{
   const result=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({id,...selections,language:document.documentElement.lang,total:quote.total,pickupWindow:quote.pickupWindow,shipTo,access,historicalAccess,historicalBrowser:verification?.browser,historicalCode:verification?.code.value.trim().toLowerCase()})});
   const reply=await result.json();
   if(result.status===409)sessionStorage.removeItem('cajita-attempt');
   if(reply.error==='historical_verify'&&verification){status.textContent=verification.invalid();verification.code.focus();return;}
   if(reply.error==='shipping_zone'){status.textContent='El envío está disponible para códigos postales de Baleares y Península.';return;}
   if(reply.error==='shipping_address'){status.textContent='Revisa el nombre y la dirección de envío.';return;}
   if(reply.error==='pickup_changed'){status.textContent='Ha cambiado la fecha de recogida. Recarga la página para consultar la fecha actualizada.';return;}
   if(reply.error==='price_changed'){status.textContent='El precio ha cambiado. Recarga la página para consultar el total actualizado.';return;}
   if(!result.ok)throw Error();
   location.assign(reply.url);
  }catch{status.textContent='No hemos podido iniciar el pago. Revisa los descuentos disponibles y vuelve a intentarlo.';}
  finally{button.disabled=false;}
 });
 refresh();
 addEventListener('cim:locale',refresh);
 form.hidden=false;
}
setup().catch(()=>{status.textContent='No hemos podido consultar la disponibilidad de el set de dos tazas de cortado.';});
