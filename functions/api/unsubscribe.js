import {handleNewsletterUnsubscribe} from '../../server/newsletter-unsubscribe.js';
export const onRequest=({request,env})=>handleNewsletterUnsubscribe(request,env);
