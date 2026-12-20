for (const link of document.querySelectorAll('.header-scroll,.editorial-scroll')) {
  link.addEventListener('click', event => {
    const section = document.querySelector(link.hash);
    if (!section) return;
    event.preventDefault();
    section.focus({preventScroll:true});
    section.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'instant':'smooth'});
  });
}
