export default {
 async scheduled(_event,env){
  const secret=env.CAJITA_SYNC_CRON_SECRET;
  if(!secret||secret.length<32)throw Error('Missing Cajita reconciliation secret');
  const response=await fetch('https://cimstudio.es/api/cajita/reconcile',{
   method:'POST',redirect:'manual',headers:{Authorization:'Bearer '+secret},
  });
  await response.body?.cancel();
  if(!response.ok)throw Error('Cajita reconciliation returned '+response.status);
 },
};
