// Public newsletter UI, using intercepted requests and simulated providers only.
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {fixture,policy as fixturePolicy} from '../tests/helpers/launch-fixture.mjs';
import {handlePublicNewsletter} from '../server/newsletter-public.js';
import {consent} from '../server/settings.js';
import legal from '../legal/content.js';
import {newsletterRelease} from '../server/newsletter-release.js';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright'),root=fileURLToPath(new URL('../',import.meta.url));
const approvals=[legal.approved,newsletterRelease.approved],origin='https://cimstudio.es';
const policy={...fixturePolicy,ca:{consent:consent.ca.subscribe}};
const profile={approved:true,version:'SIMULATION-ONLY',provider:'getresponse-api-v3',acceptedResponse:{status:202}};
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox']});
const dimensions=new Map();let count=0;
try{
 for(const width of [1440,768,390])for(const lang of ['ca','es','en'])for(const scenario of lang==='ca'||width===768?['accepted','repeated']:['accepted','repeated','existing','generic','unknown','rejected','unavailable','network','challenge','rate']){
  const s=await fixture(),context=await browser.newContext({viewport:{width,height:900},isMobile:width<500,hasTouch:width<500}),errors=[];let sends=0,posts=0;
  s.forms.sqlite.exec(readFileSync(root+'migrations/0015_consent_languages.sql','utf8'));
  Object.assign(s.env,{GETRESPONSE_CAMPAIGN_ID:'PL6jh',NEWSLETTER_ENABLED:'true',NEWSLETTER_PUBLIC_ENABLED:'true',NEWSLETTER_PROVIDER:'getresponse-api-v3',NEWSLETTER_EVIDENCE_REVIEWED:'true',NEWSLETTER_VERIFIED:'true',NEWSLETTER_ORIGIN:origin});
  const fetcher=async(target,options)=>{
   if(target.includes('siteverify'))return Response.json({success:scenario!=='challenge',hostname:'cimstudio.es',action:'subscribe'});
   if(target.includes('/campaigns/'))return Response.json({campaignId:'PL6jh',name:'cim_studio_newsletter',optinTypes:{api:'double'}});
   if(target.includes('/contacts?'))return Response.json(scenario==='existing'?[{email:'owner@example.test',campaign:{campaignId:'PL6jh'}}]:[]);
   assert.equal(target,'https://api.getresponse.com/v3/contacts');sends++;
   const fields=JSON.parse(options.body).customFieldValues;
   assert.equal(fields.find(field=>field.customFieldId===s.env.GETRESPONSE_SUBSCRIBER_TYPE_FIELD_ID).value[0],lang==='en'?'profesional':'particular');
   assert.equal(fields.find(field=>field.customFieldId===s.env.GR_LANGUAGE_FIELD_ID).value[0],lang);
   return new Response('SIMULATED ONLY',{status:scenario==='rejected'?422:scenario==='unknown'?302:202});
  };
  try{
   if(scenario==='repeated'){
    const prior=new Request(origin+'/api/subscribe',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','CF-Connecting-IP':'192.0.2.1'},body:JSON.stringify({...s.data,language:lang,subscriberType:lang==='en'?'profesional':'particular'})});
    assert.equal((await handlePublicNewsletter(prior,s.env,{policy,profile,fetcher,logger:()=>{}})).status,202);assert.equal(sends,1);sends=0;
   }
   await context.route('**/*',async route=>{
    const r=route.request(),url=new URL(r.url());
    if(url.hostname==='challenges.cloudflare.com')return route.fulfill({contentType:'application/javascript',body:"window.turnstile={render:()=>1,getResponse:()=> 'simulation-token',remove:()=>{},reset:()=>{}};window.cimTurnstileReady();"});
    assert.equal(url.origin,origin,'Unexpected external request');
    if(url.pathname==='/api/config')return route.fulfill({json:{enabled:{subscribe:true,samples:false,careers:false},siteKey:'simulation-site',verified:false,siteLive:false,legalVersion:policy.version,legal:null}});
    if(url.pathname==='/api/subscribe'){
     posts++;
     if(scenario==='network')return route.abort('failed');
     if(scenario==='generic')return route.fulfill({status:202,json:{ok:true,subscription:'request_recorded'}});
     if(scenario==='unavailable'||scenario==='rate')return route.fulfill({status:scenario==='rate'?429:503,json:{error:scenario==='rate'?'rate':'unavailable'}});
     const request=new Request(r.url(),{method:'POST',headers:{...r.headers(),'CF-Connecting-IP':'192.0.2.1'},body:r.postData()});
     const response=await handlePublicNewsletter(request,s.env,{policy,profile,fetcher,logger:()=>{}});
     return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
    }
    const relative=url.pathname==='/'?'index.html':url.pathname.replace(/^\//,'');
    if(['script.js','integrations.js'].includes(relative))assert.equal(url.searchParams.get('v'),createHash('sha256').update(readFileSync(root+'public/'+relative)).digest('hex').slice(0,12),'request current content version instead of a cached unversioned script');
    return route.fulfill({contentType:relative.endsWith('.js')?'application/javascript':relative.endsWith('.css')?'text/css':relative.endsWith('.html')?'text/html':'application/octet-stream',body:readFileSync(root+'public/'+relative)});
   });
   const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
   const direct=scenario==='accepted'||scenario==='repeated';
   if(!direct||scenario==='repeated'){
    await page.goto(origin+'/');
    if(scenario==='repeated')assert.equal(await page.locator('html').getAttribute('lang'),'ca');
    await page.locator('[data-lang='+(direct?(lang==='en'?'es':'en'):lang)+']').click();
   }
   if(direct)await page.goto(origin+'/?subscripcio=1&lang='+lang);
   await page.waitForFunction(()=>window.cimFormSettings);
   assert.equal(await page.locator('html').getAttribute('lang'),lang);
   if(width===390){const positions=await page.evaluate(()=>{const b=document.querySelector('.studio-story').getBoundingClientRect();return [...document.querySelectorAll('.studio-story h1,.studio-story > .primary')].map(e=>{const r=e.getBoundingClientRect();return Math.abs(r.x+r.width/2-(b.x+b.width/2));});});for(const offset of positions)assert.ok(offset<1,'Mobile title and CTA centred');assert.equal(await page.locator('.studio-story > p').first().evaluate(e=>getComputedStyle(e).textAlign),'left');}
   if(!direct)await page.locator('.studio-story [data-open=subscribe-dialog]').click();
   await page.locator('#subscribe-dialog[open]').waitFor();
   assert.equal(await page.locator('#samples-dialog[open]').count(),0);
   await page.waitForFunction(()=>window.turnstile);
   assert.equal(await page.locator('#subscriber-type').inputValue(),'');await page.locator('#email').fill('owner@example.test');await page.locator('[name=marketing_consent]').check();await page.locator('#subscribe-dialog [type=submit]').click();assert.equal(posts,0,'Audience is mandatory');await page.locator('[name=marketing_consent]').uncheck();
   await page.selectOption('#subscriber-type',lang==='en'?'profesional':'particular');await page.locator('#subscribe-dialog [type=submit]').click();assert.equal(posts,0,'Consent stays mandatory and unchecked');
   await page.locator('[name=marketing_consent]').check();await page.locator('#subscribe-dialog [type=submit]').click();
   const modal=['accepted','repeated','existing','generic','unknown'].includes(scenario);
   const responseDialog=page.locator('#subscription-pending-dialog');
   if(modal){
    await page.waitForFunction(()=>document.getElementById('subscription-pending-dialog').open);
    assert.equal(await page.locator('#subscribe-dialog').evaluate(e=>e.open),false);
    const mode=scenario==='accepted'?'confirmation':'generic',panel=responseDialog.locator('[data-newsletter-response='+mode+']');
    assert.equal(await panel.getAttribute('aria-hidden'),'false');assert.equal(await panel.evaluate(e=>e.inert),false);
    const other=responseDialog.locator('[data-newsletter-response='+(mode==='confirmation'?'generic':'confirmation')+']');assert.equal(await other.getAttribute('aria-hidden'),'true');assert.equal(await other.evaluate(e=>e.inert),true);assert.equal(await other.isVisible(),false);
    assert.equal(await panel.locator('h2').textContent(),mode==='confirmation'?({ca:'Encara no et podem donar accés',es:'Aún no podemos darte acceso',en:"We can't give you access yet"})[lang]:({ca:'Gràcies pel teu interès en CIM Studio.',es:'Gracias por tu interés en CIM Studio.',en:'Thank you for your interest in CIM Studio.'})[lang]);
    assert.equal(await responseDialog.getAttribute('aria-labelledby'),await panel.locator('h2').getAttribute('id'));
    if(mode==='confirmation'){
     assert.equal(await panel.locator('#subscription-pending-help a').getAttribute('href'),'mailto:newsletter@cimstudio.es');
     assert.equal(await panel.locator('#subscription-pending-help').textContent(),lang!=='en'?'Puede que esté en spam o en la bandeja de notificaciones, en ese caso añade la dirección newsletter@cimstudio.es a tu lista de contactos.':'It may be in your spam or notifications folder. If so, add newsletter@cimstudio.es to your contacts.');
     assert.equal(await panel.locator('#subscription-pending-intro').textContent(),({ca:'Necessitem que confirmis el teu correu electrònic.',es:'Necesitamos que confirmes tu correo electrónico.',en:'We need you to confirm your email address.'})[lang]);
     assert.equal(await panel.locator('#subscription-pending-instructions').textContent(),lang!=='en'?'Abre tu bandeja de entrada. Te hemos enviado un correo con el asunto «Confirma tu suscripción a CIM Studio». Ábrelo y pulsa en el enlace de confirmación.':'Open your inbox. We have sent you an email with the subject “Confirma tu suscripción a CIM Studio”. Open it and click the confirmation link.');
     assert.ok((await responseDialog.getAttribute('aria-describedby')).includes('subscription-pending-instructions'));
     assert.equal(await responseDialog.locator('[data-confirmation-close]').innerText(),({ca:'Entesos',es:'Entendido',en:'Got it'})[lang]);
    }
    if(mode==='generic'){
     assert.equal(await panel.locator('a').getAttribute('href'),'mailto:admin@cimstudio.es');
     assert.equal(await panel.locator('.dialog-intro').first().textContent(),lang!=='en'?'Si todavía no has confirmado tu suscripción, revisa tu correo electrónico. Si ya formas parte de nuestra lista, no necesitas realizar ninguna otra acción.':"If you haven't confirmed your subscription yet, please check your email. If you are already on our mailing list, you don't need to take any further action.");
    }
    assert.ok(!(await responseDialog.innerText()).includes('owner@example.test'));
    const box=await responseDialog.boundingBox(),key=width+lang;if(!dimensions.has(key))dimensions.set(key,box);else for(const dimension of ['width','height'])assert.ok(Math.abs(box[dimension]-dimensions.get(key)[dimension])<1,'both messages share dialog dimensions');
    assert.equal(await responseDialog.evaluate(e=>e.scrollWidth>e.clientWidth),false);
    if(scenario==='existing')await page.keyboard.press('Escape');else if(scenario==='repeated')await responseDialog.locator('[data-close]').click();else await responseDialog.locator('[data-confirmation-close]').click();
    await page.waitForFunction(()=>!document.getElementById('subscription-pending-dialog').open&&document.activeElement.dataset.open==='subscribe-dialog');
    if(scenario==='unknown'||scenario==='existing')assert.equal(await page.locator('#email').inputValue(),'owner@example.test','uncertain/pending responses preserve form data');
   }else{
    const expected=scenario==='network'?'pending':scenario==='challenge'?'challenge':scenario==='rate'?'rate':'unavailable';
    await page.waitForFunction(key=>document.querySelector('#subscribe-dialog .status').dataset.message===key,expected);
    assert.equal(await responseDialog.evaluate(e=>e.open),false);
    assert.equal(await page.locator('#email').inputValue(),'owner@example.test');assert.equal(await page.locator('#subscriber-type').inputValue(),lang==='en'?'profesional':'particular');assert.equal(await page.locator('[name=marketing_consent]').isChecked(),true);
   }
   assert.equal(posts,1);assert.equal(sends,['accepted','unknown','rejected'].includes(scenario)?1:0,'no duplicate sends');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.deepEqual(errors,[]);assert.deepEqual([legal.approved,newsletterRelease.approved],approvals);count++;
  }finally{await context.close();s.close();}
 }
 console.log('PASS '+count+' CA/ES/EN desktop/tablet/mobile cases including direct links, confirmation, replay, existing contacts, errors, focus restoration and mandatory consent. No real requests.');
}finally{await browser.close();}
