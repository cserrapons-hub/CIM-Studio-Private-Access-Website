const copy = {
 ca: {
  title: 'Baixa de ses novetats',
  intro: 'Confirma que vols deixar de rebre ses novetats de CIM Studio. Continuaràs rebent es missatges necessaris sobre ses teves comandes.',
  confirm: 'Confirmar sa baixa',
  done: 'Hem tramitat sa teva baixa. Ja no rebràs ses novetats de CIM Studio.',
  pending: 'Hem registrat sa teva baixa i l’estam tramitant. No cal que facis res més.',
  invalid: 'Aquest enllaç de baixa no és vàlid.',
  retry: 'No hem pogut tramitar sa baixa. Torna-ho a provar.',
 },
 es: {
  title: 'Baja de novedades',
  intro: 'Confirma que quieres dejar de recibir las novedades de CIM Studio. Seguirás recibiendo los mensajes necesarios sobre tus pedidos.',
  confirm: 'Confirmar la baja',
  done: 'Hemos tramitado tu baja. Ya no recibirás las novedades de CIM Studio.',
  pending: 'Hemos registrado tu baja y la estamos tramitando. No necesitas hacer nada más.',
  invalid: 'Este enlace de baja no es válido.',
  retry: 'No hemos podido tramitar la baja. Inténtalo de nuevo.',
 },
 en: {
  title: 'Unsubscribe from news',
  intro: 'Please confirm that you want to stop receiving CIM Studio news. You’ll still receive essential messages about your orders.',
  confirm: 'Confirm unsubscribe',
  done: 'You’ve been unsubscribed from CIM Studio news.',
  pending: 'We’ve recorded your request and are processing it. You don’t need to do anything else.',
  invalid: 'This unsubscribe link is invalid.',
  retry: 'We couldn’t process your request. Please try again.',
 },
};
const language = new URLSearchParams(location.search).get('lang');
const lang = Object.hasOwn(copy, language) ? language : 'es';
const strings = copy[lang];
const token = new URLSearchParams(location.hash.slice(1)).get('baja');
if (location.hash) history.replaceState(null, '', location.pathname + location.search);
const status = document.getElementById('unsubscribe-status');
const form = document.getElementById('unsubscribe-form');
const button = document.getElementById('unsubscribe-button');
document.documentElement.lang = lang;
document.title = strings.title + ' · CIM Studio';
document.getElementById('unsubscribe-title').textContent = strings.title;
button.textContent = strings.confirm;
const valid = /^[a-f0-9]{64}$/.test(token || '');
status.textContent = valid ? strings.intro : strings.invalid;
form.hidden = !valid;
form.addEventListener('submit', async event => {
 event.preventDefault();
 if (!valid || button.disabled) return;
 button.disabled = true;
 try {
  const response = await fetch('/api/unsubscribe', {
   method: 'POST',
   headers: {'Content-Type':'application/json'},
   body: JSON.stringify({token, confirm:true}),
   signal: AbortSignal.timeout(45000),
  });
  const result = await response.json();
  if (result.state === 'unsubscribed' || result.state === 'pending') {
   status.textContent = result.state === 'unsubscribed' ? strings.done : strings.pending;
   form.hidden = true;
  } else if (result.error === 'invalid') {
   status.textContent = strings.invalid;
   form.hidden = true;
  } else {
   status.textContent = strings.retry;
  }
 } catch {
  status.textContent = strings.retry;
 } finally {
  button.disabled = false;
 }
});

