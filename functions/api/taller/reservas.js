import {handleWorkshop} from '../../../server/workshop.js';
export const onRequest=({request,env})=>handleWorkshop(request,env);
