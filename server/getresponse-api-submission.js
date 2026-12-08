// Server-only v3 contract. No request is sent by this builder.
import {subscriberType,segmentationReady} from './newsletter-segmentation.js';
import {NEWSLETTER_CONSENT} from './getresponse-controlled.js';
import {CAMPAIGN,referralTest} from './referral-environment.js';
export const NEWSLETTER_API_CONTRACT='getresponse-api-v3-request-v1';
export function prepareNewsletterApi(env,email,type,language,{startTimeout=true}={}){
 if(!segmentationReady(env))throw Error('segmentation_configuration');
 type=subscriberType(type);
 if(!['ca','es','en'].includes(language))throw Error('invalid_subscription_language');
 const campaign=referralTest(env)?.campaign??CAMPAIGN;
 if(env.GETRESPONSE_CAMPAIGN_ID!==campaign||typeof env.GETRESPONSE_API_KEY!=='string'||!env.GETRESPONSE_API_KEY.trim())throw Error('api_configuration');
 const options={method:'POST',redirect:'manual',...(startTimeout?{signal:AbortSignal.timeout(12000)}:{}),headers:{'Content-Type':'application/json',Accept:'application/json','X-Auth-Token':'api-key '+env.GETRESPONSE_API_KEY},body:JSON.stringify({email,campaign:{campaignId:campaign},customFieldValues:[{customFieldId:NEWSLETTER_CONSENT.customFieldId,value:[NEWSLETTER_CONSENT.value]},{customFieldId:env.GETRESPONSE_SUBSCRIBER_TYPE_FIELD_ID,value:[type]},{customFieldId:env.GR_LANGUAGE_FIELD_ID,value:[language]}]})};
 const url='https://api.getresponse.com/v3/contacts';new Request(url,options);return {url,options};
}
