(() => {
  // Hidden tabs can suspend the animation clock indefinitely. Keep their first frame readable.
  function enableMotion() {
    if (document.hidden) return;
    document.documentElement.classList.add('can-animate');
    document.removeEventListener('visibilitychange', enableMotion);
  }
  document.addEventListener('visibilitychange', enableMotion);
  enableMotion();
  const menu = document.querySelector('.menu');
  const nav = document.querySelector('#navigation');
  function showNav(open) {
    menu.setAttribute('aria-expanded', String(open));
    nav.classList.toggle('expanded', open);
  }
  menu.hidden = false;
  menu.addEventListener('click', () => showNav(!nav.classList.contains('expanded')));
  document.addEventListener('click', event => {
    if (!menu.contains(event.target)) showNav(false);
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && nav.classList.contains('expanded')) {
      showNav(false);
      menu.focus();
    }
  });
  document.querySelector('.site-header').addEventListener('focusout', event => {
    if (!event.currentTarget.contains(event.relatedTarget)) showNav(false);
  });
})();

// Start each section's entrance on first sight, even when following a deep link.
(() => {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  if (!('IntersectionObserver' in window) || !Element.prototype.animate) return;
  const entrance = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entrance.unobserve(entry.target);
      if (reduced.matches || document.hidden) continue;
      const items = entry.target.querySelectorAll(':scope > h2, :scope > p, :scope > a, .questions button, :scope > .steps li');
      items.forEach((item, i) => {
        item.animate([{opacity:0, transform:'translateY(20px)'}, {opacity:1, transform:'none'}],
          {duration:530, delay:i * 60, easing:'cubic-bezier(.2,.78,.2,1)', fill:'backwards'});
      });
      if (entry.target.classList.contains('window')) {
        entry.target.animate([{transform:'translateY(28px) scale(.97)', opacity:.35}, {transform:'none', opacity:1}],
          {duration:640, easing:'cubic-bezier(.2,.78,.2,1)'});
        entry.target.querySelectorAll('.track i').forEach((bar, index) => {
          bar.animate([{transform:'scaleX(0)'}, {transform:'scaleX(1)'}],
            {duration:790, delay:220 + index * 95, easing:'cubic-bezier(.2,.78,.2,1)', fill:'backwards'});
        });
      }
    }
  }, {rootMargin:'0px 0px -4%'});
  document.querySelectorAll('.case-intro, .window, .invitation, .chapters section').forEach(el => entrance.observe(el));
})();
