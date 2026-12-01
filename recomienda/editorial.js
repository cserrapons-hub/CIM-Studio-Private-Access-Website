document.documentElement.classList.toggle('referral-invite', /^[a-f0-9]{24}$/.test(new URLSearchParams(location.search).get('r') || ''));

document.addEventListener('DOMContentLoaded', () => {
  if (document.documentElement.classList.contains('referral-invite')) return;

  const offerButton = document.getElementById('product-cta');
  const formatPrice = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 });
  const euros = cents => formatPrice.format(cents / 100);

  async function renderOffer() {
    try {
      const response = await fetch('/api/cajita/checkout', { cache: 'no-store' });
      if (!response.ok) return;
      const { price, coupon, maxCoupons, launch, launchEndsOn, standardPrice } = await response.json();
      if (!Number.isSafeInteger(price) || price <= 0 ||
          !Number.isSafeInteger(coupon) || coupon <= 0 ||
          !Number.isSafeInteger(maxCoupons) || maxCoupons < 1) return;
      offerButton.textContent = 'Compra esta caja regalo por ' + euros(price) + '€';
      if (launch && Number.isSafeInteger(standardPrice)) {
        document.getElementById('standard-price').textContent = euros(standardPrice) + ' €';
        document.getElementById('launch-copy').hidden = false;
      }
      for (const total of document.querySelectorAll('[data-coupons]')) {
        const count = Number(total.dataset.coupons);
        if (count > maxCoupons || count * coupon > price) continue;
        total.querySelector('strong').textContent = euros(price - count * coupon) + ' €';
        total.hidden = false;
      }
      document.getElementById('price-note').textContent = launch && /^\d{4}-\d{2}-\d{2}$/.test(launchEndsOn)
        ? 'Sobre el precio de lanzamiento de ' + euros(price) + ' €, hasta el ' + launchEndsOn.split('-').reverse().join('/') + '. Envío no incluido.'
        : 'Sobre el precio vigente de ' + euros(price) + ' €. Envío no incluido.';
    } catch {
      // The purchase page remains reachable if the price cannot be loaded.
    }
  }

  document.getElementById('consult-referrals').addEventListener('click', event => {
    event.preventDefault();
    const dashboard = document.getElementById('dashboard');
    if (!dashboard.hidden) {
      dashboard.scrollIntoView({ block: 'nearest' });
      dashboard.querySelector('a').focus({ preventScroll: true });
      return;
    }
    const help = document.getElementById('access-help');
    help.hidden = !help.hidden;
    document.getElementById('referral-submit').textContent = help.hidden
      ? 'OBTENER MI ENLACE PERSONAL'
      : 'ENVIAR ACCESO AL PANEL PRIVADO';
    document.getElementById('referral-email').focus();
  });

  renderOffer();
});
