import {handleWorkshopAdmin} from '../../../server/workshop-admin.js';
export const onRequest=({request,env})=>handleWorkshopAdmin(request,env);
