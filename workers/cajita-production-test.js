export default {
 async scheduled(_event,env){
  if(!env.CAJITA_SYNC_CRON_SECRET)throw Error('Missing Cajita reconciliation secret');
  const response=await fetch('https://cim-referrals-test.pages.dev/api/cajita/reconcile-test',{
   method:'POST',redirect:'manual',headers:{Authorization:'Bearer '+env.CAJITA_SYNC_CRON_SECRET},
  });
  await response.body?.cancel();
  if(!response.ok)throw Error('Cajita reconciliation returned '+response.status);
 },
};
