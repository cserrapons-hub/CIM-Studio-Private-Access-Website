const referralQuery = new URLSearchParams(location.search);
const inviteView = /^[a-f0-9]{24}$/.test(referralQuery.get('r') || '');
const privateCredential = new URLSearchParams(location.hash.slice(1)).get('acceso') || referralQuery.get('acceso');
document.documentElement.classList.toggle('referral-invite', inviteView);
if(inviteView)document.addEventListener('DOMContentLoaded',()=>document.getElementById('suscripcion').setAttribute('aria-labelledby','signup-title'));
document.documentElement.classList.toggle('referral-private', !inviteView && /^[a-f0-9]{48}$/.test(privateCredential || ''));

document.addEventListener('DOMContentLoaded', () => {
  for (const photo of document.querySelectorAll('.product-visual img[data-alt-ca]')) {
    const spanish = photo.alt;
    function updatePhotoAlt() {
      const lang = document.documentElement.lang;
      photo.alt = lang === 'ca' ? photo.dataset.altCa : lang === 'en' ? photo.dataset.altEn : spanish;
    }
    updatePhotoAlt();
    window.addEventListener('cim:locale', updatePhotoAlt);
  }

  if (document.documentElement.classList.contains('referral-invite')) return;

  const offerButton = document.getElementById('product-cta');
  const euros = cents => cents / 100 + ' €';
  const updateProductLink = () => { offerButton.href = '/cajita/?lang=' + document.documentElement.lang; };
  updateProductLink();
  addEventListener('cim:locale', updateProductLink);

  async function renderOffer() {
    try {
      const response = await fetch('/api/cajita/checkout', { cache: 'no-store' });
      if (!response.ok) return;
      const { price, coupon, maxCoupons, launch, standardPrice } = await response.json();
      if (!Number.isSafeInteger(price) || price <= 0 ||
          !Number.isSafeInteger(coupon) || coupon <= 0 ||
          !Number.isSafeInteger(maxCoupons) || maxCoupons < 1) return;
      if (launch && Number.isSafeInteger(standardPrice)) {
        for (const element of document.querySelectorAll('[data-standard-price]')) element.textContent = euros(standardPrice);
        for (const element of document.querySelectorAll('[data-current-price]')) element.textContent = euros(price);
        document.getElementById('launch-copy').hidden = false;
      }
      for (const total of document.querySelectorAll('[data-coupons]')) {
        const count = Number(total.dataset.coupons);
        if (count > maxCoupons || count * coupon > price) continue;
        total.querySelector('s').textContent = euros(price);
        total.querySelector('strong').textContent = euros(price - count * coupon);
        total.hidden = false;
      }
      document.getElementById('price-note').hidden = !launch;
    } catch {
      // The purchase page remains reachable if the price cannot be loaded.
    }
  }

  document.getElementById('consult-referrals').addEventListener('click', event => {
    event.preventDefault();
    const help = document.getElementById('access-help');
    help.hidden = !help.hidden;
    const button = document.getElementById('referral-submit');
    for (const label of button.querySelectorAll('[data-copy]')) label.hidden = !help.hidden;
    button.querySelector('.dashboard-submit-copy').hidden = help.hidden;
    document.getElementById('referral-email').focus();
  });

  if (!document.documentElement.classList.contains('referral-private')) renderOffer();
  else document.addEventListener('cim:referral-access-failed', renderOffer, { once: true });
});
