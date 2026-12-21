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
