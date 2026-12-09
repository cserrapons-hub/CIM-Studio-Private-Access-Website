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
 try{return Response.json(await drainCajitaOrders(env),{headers:{'Cache-Control':'no-store'}});}
 catch{return new Response(null,{status:503});}
}
