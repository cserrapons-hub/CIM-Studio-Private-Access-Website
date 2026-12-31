import {deliverWorkshopMail} from '../server/workshop-mail.js';
export default {scheduled(_event,env,ctx){ctx.waitUntil(deliverWorkshopMail(env));}};
