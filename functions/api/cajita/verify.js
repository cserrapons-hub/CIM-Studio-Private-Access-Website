import {handleHistoricalVerification} from '../../../server/cajita-historical-verification.js';
export const onRequest=({request,env})=>handleHistoricalVerification(request,env);
