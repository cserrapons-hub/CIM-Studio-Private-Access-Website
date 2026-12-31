import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {join,extname} from 'node:path';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.webp':'image/webp','.jpg':'image/jpeg','.png':'image/png','.woff2':'font/woff2'};
const server=createServer(async(req,res)=>{
 try{let p=new URL(req.url,'http://localhost').pathname;if(p.endsWith('/'))p+='index.html';
 const data=await readFile(join('public',p));res.writeHead(200,{'Content-Type':mime[extname(p)]||'application/octet-stream'});res.end(data);}
 catch{res.writeHead(404);res.end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,headless:true,args:['--no-sandbox']});
try{
 const page=await browser.newPage({viewport:{width:1440,height:1000}});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 let enabled=false,posts=[];
 const langs={ca:'Text de simulació',es:'Texto de simulación',en:'Simulation text'};
 const e={id:'simulation',revision:1,start1:'2027-01-15T16:00:00.000Z',end1:'2027-01-15T18:00:00.000Z',start2:'2027-02-01T16:00:00.000Z',end2:'2027-02-01T17:00:00.000Z',priceCents:8000,capacity:3,available:3,location:'Simulation',state:'open',terms:langs,privacy:langs,attendance:langs,collection:langs,gifting:langs};
 await page.route('**/api/taller/reservas',async route=>{
  if(route.request().method()==='GET')return route.fulfill({json:enabled?{enabled:true,siteKey:'simulation',editions:[e]}:{enabled:false,editions:[]}});
  const data=route.request().postDataJSON();posts.push(data);
  return route.fulfill({status:202,json:{ok:true,id:data.id,state:'requested'}});
 });
 await page.route('https://challenges.cloudflare.com/**',r=>r.fulfill({contentType:'application/javascript',body:'window.turnstile={render:(a,o)=>{o.callback("simulation-token");return 1},reset:()=>{},remove:()=>{}};'}));
 await page.goto(base+'/taller/?lang=es&utm_source=instagram');
 assert.equal(await page.locator('#booking').isVisible(),false);
 for(const [language,heading] of [['ca','De les teves mans, una peça única.'],['en','From your hands, a unique piece.'],['es','De tus manos, una pieza única.']]){
  await page.locator('[data-lang='+language+']').click();
  assert.equal(await page.locator('h1 [data-copy]:visible').innerText(),heading);
  assert.equal(await page.locator('html').getAttribute('lang'),language);
 }
 for(const width of [320,390,768,1024,1440]){
  await page.setViewportSize({width,height:900});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'Horizontal overflow at '+width);
  assert.ok(await page.locator('.taller-hero img').evaluate(img=>img.complete&&img.naturalWidth>0));
  if(process.env.WORKSHOP_SCREENSHOTS&&[390,1440].includes(width))await page.screenshot({path:process.env.WORKSHOP_SCREENSHOTS+'/taller-'+width+'.png',fullPage:true});
 }
 await page.setViewportSize({width:390,height:900});
 enabled=true;await page.reload();await page.locator('#booking').waitFor();
 await page.locator('#quantity').fill('2');
 assert.match(await page.locator('#total').innerText(),/160/);
 await page.locator('#name').fill('Simulated client');await page.locator('#email').fill('example@example.test');await page.locator('#phone').fill('+34000000000');
 await page.locator('#accept-terms').check();await page.locator('#accept-privacy').check();
 await page.locator('#submit').click();await page.waitForFunction(()=>document.querySelector('#booking-status').textContent.includes('pendiente de confirmación'));
 assert.match(await page.locator('#booking-status').innerText(),/pendiente de confirmación/);
 assert.equal(posts.length,1);assert.equal(posts[0].quantity,2);assert.equal(posts[0].source,'instagram');assert.ok(posts[0].acceptPrivacy);
 assert.equal(await page.locator('#booking').isVisible(),false);
 assert.deepEqual(errors,[]);
 console.log('PASS 3 languages, 5 viewport sizes, closed editions, quantity totals, consent and simulated request.');
}finally{await browser.close();await new Promise(r=>server.close(r));}
