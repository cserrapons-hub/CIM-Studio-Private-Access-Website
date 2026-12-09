(() => {
  const key = 'cim-studio-language';
  let language = 'ca';
  try { const saved = localStorage.getItem(key); if (['es','en'].includes(saved)) language = saved; } catch {}
  const requested = new URLSearchParams(location.search).get('lang');
  if (['ca','es','en'].includes(requested)) language = requested;
  function apply(value) {
    document.documentElement.lang = value;
    document.querySelectorAll('[data-lang]').forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.lang === value));
    });
  }
  apply(language);
  document.addEventListener('DOMContentLoaded', () => apply(document.documentElement.lang));
  document.addEventListener('click', event => {
    const button = event.target.closest('[data-lang]');
    if (!button) return;
    const value = button.dataset.lang;
    try { localStorage.setItem(key, value); } catch {}
    apply(value);
    window.dispatchEvent(new Event('cim:locale'));
  });
})();
