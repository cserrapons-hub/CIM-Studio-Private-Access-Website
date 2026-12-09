const form=document.querySelector('#checkout');
const status=document.querySelector('#status');
const button=form.querySelector('button');
const addressFields=document.querySelector('#shipping-address');
const token=new URLSearchParams(location.hash.slice(1)).get('acceso');
if(/^[a-f0-9]{48}$/.test(token||'')){
 if(token!==sessionStorage.getItem('cajita-access'))sessionStorage.removeItem('cajita-attempt');
 sessionStorage.setItem('cajita-access',token);
 history.replaceState(null,'',location.pathname+location.search);
}
addEventListener('hashchange',()=>{
 if(/^[a-f0-9]{48}$/.test(new URLSearchParams(location.hash.slice(1)).get('acceso')||''))location.reload();
});
const access=sessionStorage.getItem('cajita-access')||undefined;
const money=cents=>new Intl.NumberFormat('es-ES',{style:'currency',currency:'EUR'}).format(cents/100);
const endpoint='/api/cajita/checkout';

async function setup(){
 const response=await fetch(endpoint),offer=await response.json();
 if(!response.ok)throw Error();
 const updatePrice=()=>{
  const lang=document.documentElement.lang;
  document.querySelector('#price').textContent=lang==='en'?'€'+offer.price/100:offer.price/100+' €';
 };
 updatePrice();
 addEventListener('cim:locale',updatePrice);
 document.querySelector('#price-tax').hidden=false;
 document.querySelector('#price-launch').hidden=!offer.launch;
 if(!offer.available){status.textContent='La compra aún no está disponible.';return;}
 if(offer.test)status.textContent='Modo de prueba de Stripe.';
 document.querySelector('#invoice-guidance').hidden=!offer.businessTaxDetails;
 const couponValues=[];
 if(access){
  const panel=await fetch('/api/referrals/dashboard',{headers:{'X-Referral-Access':access}});
  if(panel.ok){
   const panelData=await panel.json();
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
  const discount=couponValues.slice(0,count).reduce((sum,value)=>sum+value,0),shipping=delivery==='shipping'?offer.shipping*quantity:0;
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
   if(previous.quote && access && count>0 && count<=offer.maxCoupons*quantity){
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
  const id=previous?.selection===selection?previous.id:crypto.randomUUID();
  const fields=form.elements;
  const shipTo=selections.delivery==='shipping'?{
   country:'ES',postal_code:fields.postal.value,name:fields.recipient.value,
   city:fields.city.value,line1:fields.address.value,
  }:undefined;
  const quote=summary(selections);
  sessionStorage.setItem('cajita-attempt',JSON.stringify({selection,id,quote}));
  try{
   const result=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({id,...selections,language:document.documentElement.lang,total:quote.total,pickupWindow:quote.pickupWindow,shipTo,access})});
   const reply=await result.json();
   if(result.status===409)sessionStorage.removeItem('cajita-attempt');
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
