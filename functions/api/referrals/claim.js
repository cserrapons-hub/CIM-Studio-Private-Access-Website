import {handlePhaseOneClaim} from '../../../server/referrals.js';
export const onRequestPost=({request,env})=>handlePhaseOneClaim(request,env);
