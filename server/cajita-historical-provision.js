import {hash} from './forms.js';
import {activeContact} from './newsletter-unsubscribe.js';
import {referralTest} from './referral-environment.js';

const cutoff=Date.parse('2026-12-10T12:10:37Z');

// The manifest contains the approved addresses, dedicated Stripe IDs and
// digests of the purchase links. Provider and HMAC secrets stay in Pages.
export async function provisionHistoricalOffers(env){
 if(!env.CAJITA_HISTORICAL_MANIFEST)return;
 const preview=referralTest(env),manifest=JSON.parse(env.CAJITA_HISTORICAL_MANIFEST);
 if(!Array.isArray(manifest)||manifest.length!==(preview?1:6)||
   !manifest.every(row=>typeof row.address==='string'&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.address)&&
    /^cus_[a-zA-Z0-9]+$/.test(row.stripeCustomerId||'')&&/^[a-f0-9]{64}$/.test(row.accessHash||'')))
  throw Error('historical manifest');
 const db=env.FORMS_DB;
 const provisioned=await db.prepare('SELECT contact_id,stripe_customer_id,access_hash FROM cajita_historical_offers').all();
 if(manifest.every(row=>provisioned.results.some(value=>
  value.stripe_customer_id===row.stripeCustomerId&&value.access_hash===row.accessHash)))return;
 const changes=[];
 for(const row of manifest){
  const address=row.address.trim().toLowerCase();
  const contact=await activeContact(env,address);
  if(!contact)throw Error('historical contact');
  if(preview?!preview.emails.has(address):!(Date.parse(contact.createdOn)<cutoff))throw Error('historical eligibility');
  const owner=await hash(env.AUDIT_HASH_SECRET,'referral-v1:owner:'+address);
  changes.push(db.prepare('INSERT INTO cajita_historical_members(owner_hash,contact_id) VALUES(?,?)').bind(owner,contact.contactId),
   db.prepare('INSERT INTO cajita_historical_offers(contact_id,stripe_customer_id,access_hash) VALUES(?,?,?)')
    .bind(contact.contactId,row.stripeCustomerId,row.accessHash));
 }
 await db.batch(changes);
}
