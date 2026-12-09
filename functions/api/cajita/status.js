import {json} from '../../../server/forms.js';

export async function onRequest({request,env}){
 if(request.method!=='GET')return json({error:'method'},405);
 const reference=request.headers.get('X-Cajita-Reference')||'';
 if(!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(reference))
  return json({error:'not_found'},404);
 if(!env.FORMS_DB)return json({error:'unavailable'},503);
 const origin=new URL(request.url).origin;
 const order=await env.FORMS_DB.prepare('SELECT state,pickup_window,shipping FROM cajita_orders WHERE id=? AND origin=?').bind(reference,origin).first();
 return order?json({state:order.state,reference,...(order.state==='paid'&&order.shipping===0?{pickupWindow:order.pickup_window}:{})}):json({error:'not_found'},404);
}
