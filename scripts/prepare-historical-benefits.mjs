import {createHash,randomBytes} from 'node:crypto';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';

const [rosterPath,privateDirectory,origin='https://cimstudio.es']=process.argv.slice(2);
const limits=new Map([['https://cimstudio.es',6],['https://cim-referrals-test.pages.dev',1]]);
if(!rosterPath||!privateDirectory||!limits.has(origin)){
 console.error('Uso: node scripts/prepare-historical-benefits.mjs <listado privado JSON> <directorio privado nuevo> [origen]');
 process.exit(1);
}

const roster=JSON.parse(readFileSync(rosterPath,'utf8'));
const valid=row=>row&&typeof row.contactId==='string'&&/^[A-Za-z0-9_-]+$/.test(row.contactId)&&
 typeof row.address==='string'&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.address)&&
 typeof row.stripeCustomerId==='string'&&/^cus_[a-zA-Z0-9]+$/.test(row.stripeCustomerId);
if(!Array.isArray(roster)||roster.length!==limits.get(origin)||!roster.every(valid)||
 ['contactId','stripeCustomerId','address'].some(key=>new Set(roster.map(row=>row[key])).size!==roster.length)){
 console.error('El listado privado contiene entradas inválidas o duplicadas.');
 process.exit(1);
}

const links=[],manifest=[];
for(const {contactId,stripeCustomerId,address} of roster){
 const token=randomBytes(32).toString('hex');
 const accessHash=createHash('sha256').update(token).digest('hex');
 manifest.push({address:address.toLowerCase(),stripeCustomerId,accessHash});
 links.push({contactId,url:origin+'/cajita/#beneficio='+token});
}

mkdirSync(privateDirectory,{mode:0o700});
const write=(name,body)=>writeFileSync(join(privateDirectory,name),JSON.stringify(body,null,2)+'\n',{mode:0o600,flag:'wx'});
write('cloudflare-manifest.json',manifest);
write('getresponse-personal-links.json',links);
console.log(`Enlaces preparados localmente: ${links.length}.`);
