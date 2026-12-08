import {controlledTestBoundary} from '../../../server/controlled-test.js';
import {referralTest} from '../../../server/referral-environment.js';
import {readGetResponse,verifyNewsletter} from '../../../server/getresponse-newsletter.js';

const headers={'Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; form-action 'self'; frame-ancestors 'none'"};
const variants=['minimal','language','language-and-type','complete','configured'];
export async function onRequest({request,env}){
 const sandbox=referralTest(env),url=new URL(request.url);
 if(sandbox?.origin!=='https://cim-referrals-test.pages.dev'||url.origin!==sandbox.origin)return new Response(null,{status:404});
 const blocked=await controlledTestBoundary(request,env);
 if(blocked)return blocked;
 if(request.method==='GET'){
  return new Response('<!doctype html><meta charset="utf-8"><title>Diagnóstico GetResponse Sandbox</title><h1>Diagnóstico GetResponse Sandbox</h1><form method="post"><label>Correo de prueba <input name="email" type="email" required></label> <label>Variante <select name="variant">'+variants.map(value=>'<option>'+value+'</option>').join('')+'</select></label> <button>Solicitar alta de prueba</button></form>',{headers:{...headers,'Content-Type':'text/html; charset=utf-8'}});
 }
 if(request.method!=='POST'||request.headers.get('Origin')!==sandbox.origin||request.headers.get('Sec-Fetch-Site')==='cross-site')return new Response(null,{status:403});
 const data=await request.formData();
 const email=String(data.get('email')??'').trim().toLowerCase(),variant=data.get('variant');
 if(!sandbox.emails.has(email)||!variants.includes(variant))return new Response(null,{status:403});
 const key=env.GETRESPONSE_API_KEY;
 const campaign=await verifyNewsletter(key,sandbox.campaign,fetch,sandbox.campaignName);
 const fields=await readGetResponse(fetch,key,'/custom-fields?perPage=100');
 const selected=Object.fromEntries(fields.filter(f=>['idioma','tipo_suscriptor','consentimiento'].includes(f.name))
  .map(f=>[f.name,{id:f.customFieldId,values:f.values?.filter(value=>['ca','es','en','particular','profesional','aceptado'].includes(value))}]));
 const parameters={email,campaign:{campaignId:campaign.campaignId}};
 if(variant!=='minimal'){
  const configured=variant==='configured';
  parameters.customFieldValues=[{customFieldId:configured?env.GR_LANGUAGE_FIELD_ID:selected.idioma?.id,value:['ca']}];
  if(['language-and-type','complete','configured'].includes(variant))parameters.customFieldValues.push({customFieldId:configured?env.GETRESPONSE_SUBSCRIBER_TYPE_FIELD_ID:selected.tipo_suscriptor?.id,value:['profesional']});
  if(['complete','configured'].includes(variant))parameters.customFieldValues.push({customFieldId:configured?'njH9fM':selected.consentimiento?.id,value:['aceptado']});
  if(parameters.customFieldValues.some(field=>!field.customFieldId))return Response.json({error:'missing field',selected},{headers});
 }
 const response=await fetch('https://api.getresponse.com/v3/contacts',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(12000),
  headers:{'X-Auth-Token':'api-key '+key,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(parameters)});
 const raw=response.status>=400?await response.json().catch(()=>({})):null;
 const redact=value=>typeof value==='string'?value.replaceAll(key,'[credencial]').replaceAll(email,'[correo]').replace(/[^\s"<>]+@[^\s"<>]+/g,'[correo]').replace(/https?:\/\/[^\s"<>]+/g,'[URL]').slice(0,2000):null;
 return Response.json({status:response.status,variant,campaign,fields:selected,
  configuredMatches:{idioma:selected.idioma?.id===env.GR_LANGUAGE_FIELD_ID,tipo:selected.tipo_suscriptor?.id===env.GETRESPONSE_SUBSCRIBER_TYPE_FIELD_ID,consent:selected.consentimiento?.id==='njH9fM'},
  error:raw&&{code:Number.isInteger(raw.code)?raw.code:null,message:redact(raw.message),context:Array.isArray(raw.context)?raw.context.map(redact):redact(raw.context)}},{headers});
}
