import {orderDiscount,cajitaProductName} from './cajita-pricing.js';
import {referralTest} from './referral-environment.js';
import {referralOwnerEmail} from './referrals.js';

const ordersMailbox='pedidos@cimstudio.es';
const money=cents=>new Intl.NumberFormat('es-ES',{style:'currency',currency:'EUR'}).format(cents/100);
const parts=(...values)=>[...new Set(values.map(value=>value?.trim()).filter(Boolean))].join(' · ');
const address=a=>a?parts(a.line1,a.line2,parts(a.postal_code,a.city).replace(' · ',' '),a.state,a.country):'';

export async function sendCajitaOrderEmails(env,order,session,{kind:only,orderUrl,shipping,fetcher=fetch}={}){
 const customer=session.customer_details?.email?.trim().toLowerCase();
 const preview=order.live===0?referralTest(env):null;
 if(order.live===0&&!preview)return;

 const delivery=order.shipping?'Envío a domicilio':'Recogida en el taller de Sa Pobla';
 const discount=orderDiscount(order);
 const buyer=session.customer_details??{};
 const name=parts(buyer.business_name,buyer.individual_name,buyer.business_name?null:buyer.name);
 const destination=shipping??session.collected_information?.shipping_details??session.shipping_details;
 const total=order.subtotal+order.shipping;
 const deliveryAddress=order.shipping?address(destination?.address):'';
 const billing=address(buyer.address);
 const summary=[
  `Pedido ${order.id}`,
  name&&`Cliente: ${name}`,
  customer&&`Correo electrónico: ${customer}`,
  buyer.phone?.trim()&&`Teléfono: ${buyer.phone.trim()}`,
  buyer.tax_ids?.[0]?.value&&`NIF: ${buyer.tax_ids[0].value}`,
  billing&&billing!==deliveryAddress&&`Dirección de facturación: ${billing}`,
  `Producto: ${order.quantity??1} × ${cajitaProductName(order.language)} — ${money(order.subtotal+discount)}`,
  order.historical_contact_id?`Descuento: ${money(discount)}`:
   `Descuento (${order.coupon_count} ${order.coupon_count===1?'cupón':'cupones'}): ${money(discount)}`,
  `Transporte: ${money(order.shipping)}`,
  `Total pagado (IVA incluido): ${money(total)}`,
  `Entrega: ${delivery}`,
  !order.shipping&&(order.pickup_window?`Recogida: ${order.pickup_window}`:'Fecha de recogida pendiente de confirmación por correo electrónico.'),
  deliveryAddress&&`Dirección de envío: ${parts(destination.name===buyer.name||destination.name===buyer.individual_name?null:destination.name,deliveryAddress)}`,
 ].filter(Boolean).join('\n');
 const prefix=preview?'[Sandbox] ':'';
 const notifications=[
  ['studio',ordersMailbox,orderUrl?`Nuevo pedido web — ${cajitaProductName('es')} — ${order.id}`:'Nuevo pedido pagado de CIM Studio',orderUrl?`${summary}\n\nPedido en CIM Production: ${orderUrl}`:`${summary}\n\nSesión de Stripe: ${session.id}`],
  ['customer',customer,'Confirmación de compra de CIM Studio',`Gracias por tu compra.\n\n${summary}\n\nPara consultar tu pedido, coordinar la recogida o solicitar una devolución, escribe a ${ordersMailbox} indicando su referencia.\nCondiciones de compra y privacidad: ${order.origin}/cajita/#condiciones`],
 ];
 const db=env.FORMS_DB;
 for(const [kind,address,subject,body] of notifications){
  if(only&&only!==kind)continue;
  const sent=await db.prepare('SELECT 1 FROM cajita_order_mail WHERE order_id=? AND kind=?').bind(order.id,kind).first();
  if(sent)continue;
  let to=address;
  const designated=env.CAJITA_SANDBOX_TEST_BUYER?.trim().toLowerCase();
  if(preview&&kind==='customer'&&order.coupon_count>0&&order.owner_hash&&
   !preview.emails.has(to)&&!(designated&&to===designated)){
   // Sandbox Checkout can supply an autofilled billing email. Keep the receipt
   // inside the allowlist by using the authenticated coupon account.
   const ownerEmail=await referralOwnerEmail(env,order.owner_hash);
   if(preview.emails.has(ownerEmail))to=ownerEmail;
  }
  if(!to||to.length>254||!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(to)||
   (preview&&!preview.emails.has(to)&&!(kind==='customer'&&to===designated)))throw Error('cajita_mail_recipient');
  const response=await fetcher('https://api.resend.com/emails',{
   method:'POST',redirect:'manual',signal:AbortSignal.timeout(12000),
   headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':'cajita-order/'+order.id+'/'+kind},
   body:JSON.stringify({from:env.MAIL_FROM,to:[to],subject:prefix+subject,text:body}),
  });
  await response.body?.cancel();
  if(!response.ok)throw Error('cajita_mail_provider');
  await db.prepare('INSERT OR IGNORE INTO cajita_order_mail(order_id,kind,accepted_at) VALUES(?,?,?)').bind(order.id,kind,new Date().toISOString()).run();
 }
}

export async function sendCajitaSyncAlert(env,order,fetcher=fetch){
 const preview=referralTest(env);
 if(!preview?.emails.has(ordersMailbox))throw Error('cajita_mail_recipient');
 const response=await fetcher('https://api.resend.com/emails',{
  method:'POST',redirect:'manual',signal:AbortSignal.timeout(6000),
  headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':'cajita-order/'+order.id+'/sync-alert'},
  body:JSON.stringify({from:env.MAIL_FROM,to:[ordersMailbox],subject:'[Sandbox] Pedido web pendiente de sincronización',
   text:'El pedido '+order.id+' sigue pendiente de sincronización o aviso. La cola de D1 conserva el pedido y seguirá reintentando.'}),
 });
 await response.body?.cancel();
 if(!response.ok)throw Error('cajita_mail_provider');
}
