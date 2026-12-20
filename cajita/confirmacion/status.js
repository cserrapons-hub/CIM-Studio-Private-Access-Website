const title=document.querySelector('#purchase-title');
const status=document.querySelector('#purchase-status');
let reference;
try{
 reference=JSON.parse(sessionStorage.getItem('cajita-attempt')||'null')?.id||sessionStorage.getItem('cajita-receipt');
}catch{/* A missing checkout reference never confirms a purchase. */}
const validReference=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

async function verify(){
 try{
  const response=await fetch('/api/cajita/status',{headers:{'X-Cajita-Reference':reference},cache:'no-store'});
  if(response.status===404){unknown();return;}
  if(response.ok){
   const result=await response.json();
   if(result.state==='paid'&&result.reference===reference){
    title.textContent='Gracias por tu compra.';
    status.hidden=true;
    document.querySelector('#purchase-reference').textContent=reference;
    const pickup=document.querySelector('#purchase-pickup');
    if(Object.hasOwn(result,'pickupWindow')){
     pickup.textContent=result.pickupWindow?'Recogida en el taller de Sa Pobla: '+result.pickupWindow:
      'Te confirmaremos la fecha de recogida por correo electrónico.';
     pickup.hidden=false;
    }
    document.querySelector('#purchase-confirmed').hidden=false;
    sessionStorage.setItem('cajita-receipt',reference);
    sessionStorage.removeItem('cajita-attempt');
    return;
   }
   if(result.state==='expired'){
    title.textContent='La sesión de pago ha caducado';
    status.textContent='Si tienes un justificante de Stripe, escríbenos a pedidos@cimstudio.es.';
    return;
   }
  }
 }catch{/* Retry temporary connectivity failures. */}
 setTimeout(verify,3500);
}
function unknown(){
 title.textContent='No podemos verificar esta compra';
 status.textContent='Abre esta página en el navegador donde hiciste el pago o escríbenos a pedidos@cimstudio.es con tu justificante de Stripe.';
}
if(validReference.test(reference||''))verify();
else unknown();
