import {welcomeCopy} from './referral-welcome-copy.js';

const escape = value => value.replace(/[&<>"']/g, char => ({
 '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;',
})[char]);

export function referralWelcome(language, origin, token, personalUnsubscribeUrl){
 const lang = Object.hasOwn(welcomeCopy, language) ? language : 'es';
 const {subject, paragraphs} = welcomeCopy[lang];
 const links = [
  origin+'/cajita/?lang='+lang+'#acceso='+token,
  origin+'/recomienda/?lang='+lang+'#acceso='+token,
  origin+'/?mostres=1&lang='+lang,
 ];
 const unsubscribe = {ca:'Sol·licita la baixa',es:'Solicita la baja',en:'Request to unsubscribe'}[lang];
 const unsubscribeUrl = personalUnsubscribeUrl ?? 'mailto:admin@cimstudio.es?subject='+encodeURIComponent(unsubscribe);
 const text = [], html = [];
 let linkIndex = 0;
 for(const paragraph of paragraphs){
  if(paragraph.startsWith('**') && paragraph.endsWith('**')){
   const label = paragraph.slice(2,-2), href = links[linkIndex++];
   text.push(label+' '+href);
   html.push('<p><a style="color:inherit;text-decoration:underline" href="'+escape(href)+'">'+escape(label)+'</a></p>');
  }else{
   text.push(paragraph.replaceAll('**',''));
   html.push('<p>'+escape(paragraph).replace(/\*\*(.*?)\*\*/g,'<strong>$1</strong>')+'</p>');
  }
 }
 text.push('CIM STUDIO ESPJ · Sa Pobla, Mallorca\n'+unsubscribe+': '+unsubscribeUrl);
 html.push('<p style="font-size:13px">CIM STUDIO ESPJ · Sa Pobla, Mallorca<br><a style="color:inherit;text-decoration:underline" href="'+escape(unsubscribeUrl)+'">'+unsubscribe+'</a></p>');
 return {subject,text:text.join('\n\n'),html:'<div lang="'+lang+'" style="max-width:620px;margin:auto;padding:20px;background:#fff;color:#292a26;font:16px/1.6 Arial,sans-serif;text-align:left">'+html.join('')+'</div>'};
}
