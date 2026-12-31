const enc=new TextEncoder(),dec=new TextDecoder();
const bytes=value=>Uint8Array.from(atob(value),c=>c.charCodeAt(0));
const b64=value=>btoa(String.fromCharCode(...new Uint8Array(value)));
export function workshopKeyReady(env){try{return bytes(env.TALLER_DATA_KEY).length===32;}catch{return false;}}
const key=env=>crypto.subtle.importKey('raw',bytes(env.TALLER_DATA_KEY),'AES-GCM',false,['encrypt','decrypt']);
export async function encryptWorkshopContact(env,id,value){
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode('workshop:'+id)},await key(env),enc.encode(JSON.stringify(value)));
 return b64(iv)+'.'+b64(cipher);
}
export async function decryptWorkshopContact(env,id,value){
 const [iv,cipher]=value.split('.');
 return JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(iv),additionalData:enc.encode('workshop:'+id)},await key(env),bytes(cipher))));
}
