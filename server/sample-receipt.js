import {receiptParagraph as p,receiptEmail} from './receipt-email-layout.js';
// Sample acknowledgement only. No network, persistence or external assets.
const website='https://cimstudio.es/';
const clean=value=>typeof value==='string'?value.trim():'';
const escape=value=>value.replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
export function sampleReceipt(data={},language='es',includeNewsletter=true){
 const en=language==='en';
 const address=[clean(data.shippingAddress),[clean(data.postalCode),clean(data.city)].filter(Boolean).join(' '),[clean(data.province),clean(data.country)].filter(Boolean).join(' · ')].filter(Boolean);
 const c=language==='ca'?{
  subject:'CIM Studio | Hem rebut la teva sol·licitud de mostres',hello:'Hola,',thanks:'Gràcies pel teu interès en CIM Studio.',received:'Hem rebut la teva sol·licitud de mostres.',process:'Per preparar-la, necessitam que ens confirmis les dades d’enviament:',address:'Adreça d’enviament',confirm:'Pots respondre aquest correu amb «Dades correctes».',mallorca:'Si ets a Mallorca',visit:'també et podem dur les mostres en persona. Ens agradarà conèixer-te i mostrar-te la nostra feina.',prefer:'Si prefereixes que et visitem, digues-nos-ho responent aquest correu.',thankyou:'Moltes gràcies,',signoff:'Una abraçada,'
 }:en?{
  subject:'CIM Studio | We have received your sample request',hello:'Hello,',thanks:'Thank you for your interest in CIM Studio.',received:'We have received your sample request.',process:'To process your request, we need you to confirm your shipping details:',address:'Shipping address',confirm:'You can do this by replying to this email with “Details correct”.',mallorca:'If you are in Mallorca',visit:'we can also deliver the samples in person. It would be a lovely opportunity to meet you and introduce you to our work.',prefer:'If you would prefer a visit rather than postal delivery, please let us know by replying to this email.',thankyou:'Thank you very much,',signoff:'Warm regards,'
 }:{
  subject:'CIM Studio | Hemos recibido tu solicitud de muestras',hello:'Hola,',thanks:'Gracias por tu interés en CIM Studio.',received:'Hemos recibido tu solicitud de muestras correctamente.',process:'Para procesar tu solicitud necesitamos que nos confirmes tus datos de envío:',address:'Dirección de envío',confirm:'Puedes hacerlo respondiendo a este email diciendo «Datos correctos».',mallorca:'Si estás en Mallorca',visit:'también podemos entregarte las muestras personalmente. Será una buena ocasión para conocernos y presentarte nuestro trabajo.',prefer:'Si prefieres nuestra visita al envío postal, responde también a este email.',thankyou:'Muchas gracias,',signoff:'Un abrazo,'
 };
 const newsletter=language==='ca'?{
  title:'Encara no reps les nostres novetats?',first:'Durant el nostre primer any no tindrem botiga en línia.',story:'Volem presentar cada peça d’una manera més personal i compartir-la primer amb qui ens acompanya des del començament.',join:'Per apuntar-t’hi, visita ',steps:', prem «Entrar a sa llista de correus» i completa el formulari.'
 }:en?{
  title:"Haven’t joined our newsletter yet?",
  first:"During our first year, we won’t have an online shop.",
  story:"We want to introduce each new piece in a more personal way, sharing it first with those who have been with us from the beginning.",
  join:'To join, simply visit ',steps:', select “Join our mailing list” and complete the subscription form.'
 }:{
  title:'¿Aún no estás en nuestra newsletter?',
  first:'Durante nuestro primer año no vamos a tener tienda online.',
  story:'Queremos presentar cada nueva pieza de una forma más personal, compartiéndola primero con quienes nos acompañáis desde el principio.',
  join:'Para unirte, solo tienes que entrar en ',steps:', pulsar «Entrar en la lista de correo» y completar el formulario de suscripción.'
 };
 const newsletterText=[newsletter.title,newsletter.first,newsletter.story,newsletter.join+'cimstudio.es ('+website+')'+newsletter.steps].join('\n\n');
 const text=[c.hello,c.thanks+'\n'+c.received,c.process,[c.address,...(address.length?['',...address]:[])].join('\n'),c.confirm,c.mallorca+', '+c.visit,c.prefer,...(includeNewsletter?[newsletterText]:[]),c.thankyou,c.signoff+'\nCIM Studio\nwww.cimstudio.es'].join('\n\n');
 const newsletterHtml=p('<strong>'+newsletter.title+'</strong>')+p(newsletter.first)+p(newsletter.story)+p(newsletter.join+'<strong><a href="'+website+'" style="color:#292923;text-decoration:underline">cimstudio.es</a></strong>'+newsletter.steps);
 const addressHtml=address.length?p('<strong>'+c.address+'</strong>')+p(address.map(escape).join('<br>')):'';
 const html=receiptEmail(c.subject,language,p(c.hello)+p(c.thanks+'<br>'+c.received)+p(c.process)+addressHtml+p(c.confirm)+p('<strong>'+c.mallorca+'</strong>, '+c.visit)+p(c.prefer)+(includeNewsletter?newsletterHtml:'')+p(c.thankyou)+'<p style="margin:0">'+c.signoff+'<br><strong>CIM Studio</strong><br><a href="'+website+'" style="color:#292923;text-decoration:underline">www.cimstudio.es</a></p>');
 return {subject:c.subject,text,html};
}
