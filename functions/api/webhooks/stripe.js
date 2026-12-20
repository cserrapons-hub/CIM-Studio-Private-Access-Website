import {handleStripeWebhook} from '../../../server/cajita.js';

export const onRequest=({request,env,waitUntil})=>handleStripeWebhook(request,env,waitUntil);
