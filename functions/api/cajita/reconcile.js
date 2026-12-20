import {provisionHistoricalOffers} from '../../../server/cajita-historical-provision.js';
import {drainCajitaRefunds} from '../../../server/cajita-refunds.js';
import {ORIGIN} from '../../../server/referral-environment.js';
import {drainCajitaOrders,productionSyncEnabled} from '../../../server/cajita-production.js';

export async function onRequest({request,env}){
 if(request.method!=='POST'||new URL(request.url).origin!==ORIGIN||!productionSyncEnabled(env,ORIGIN))
  return new Response(null,{status:404});
 const expected='Bearer '+env.CAJITA_SYNC_CRON_SECRET;
 const actual=request.headers.get('Authorization')||'';
 if(actual.length!==expected.length)return new Response(null,{status:403});
 let difference=0;
 for(let i=0;i<expected.length;i++)difference|=expected.charCodeAt(i)^actual.charCodeAt(i);
 if(difference)return new Response(null,{status:403});
 try{
  const orders=await drainCajitaOrders(env);
  await drainCajitaRefunds(env);
  await provisionHistoricalOffers(env).catch(error=>{
   const reason=['historical manifest','historical contact','historical inactive','historical eligibility'].includes(error?.message)?error.message:error?.name==='NewsletterVerificationError'?'GetResponse '+error.providerStatus:'unavailable';
   console.warn('historical provisioning:',reason);
  });
  return Response.json(orders,{headers:{'Cache-Control':'no-store'}});
 }
 catch{return new Response(null,{status:503});}
}
