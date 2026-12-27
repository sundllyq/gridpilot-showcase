(() => {
  const gallery = document.querySelector('#demo');
  const controls = gallery.querySelector('.controls');
  const choices = [...controls.querySelectorAll('.choices button')];
  const figures = choices.map(button => document.getElementById(button.getAttribute('aria-controls')));
  const dialog = document.querySelector('dialog');
  const enlarged = dialog.querySelector('.enlarged');
  let current = choices.findIndex(button => button.getAttribute('aria-pressed') === 'true');

  function show(index) {
    current = (index + figures.length) % figures.length;
    figures.forEach((figure, i) => {
      figure.hidden = i !== current;
      choices[i].setAttribute('aria-pressed', String(i === current));
    });
  }

  // Resolve guide links before the browser scrolls to the selected figure.
  function followLink(hash) {
    const index = figures.findIndex(figure => '#' + figure.id === hash);
    if (index !== -1) show(index);
  }
  show(current);
  followLink(location.hash);
  window.addEventListener('hashchange', () => followLink(location.hash));
  // Reveal a hidden target before native anchor scrolling, even on a repeated hash.
  document.addEventListener('click', event => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const link = event.target.closest('a[href^="#"]');
    if (link) followLink(link.hash);
  });
  controls.hidden = false;

  choices.forEach((button, index) => button.addEventListener('click', () => show(index)));
  controls.querySelector('.previous').addEventListener('click', () => show(current - 1));
  controls.querySelector('.next').addEventListener('click', () => show(current + 1));
  gallery.addEventListener('keydown', event => {
    if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
    if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    show(current + (event.key === 'ArrowLeft' ? -1 : 1));
    if (event.target.closest('.choices')) choices[current].focus({preventScroll:true});
    if (event.target.closest('figure')) figures[current].querySelector('.screen').focus({preventScroll:true});
  });

  let start;
  let swiped = false;
  const screens = gallery.querySelector('.screens');
  screens.addEventListener('pointerdown', event => {
    swiped = false;
    start = event.pointerType === 'touch' && event.isPrimary ? event : null;
  });
  screens.addEventListener('pointercancel', () => { start = null; });
  screens.addEventListener('pointerup', event => {
    if (!start || start.pointerId !== event.pointerId) return;
    const dx = event.clientX - start.clientX;
    const dy = event.clientY - start.clientY;
    start = null;
    if (Math.abs(dx) < 45 || Math.abs(dx) < 1.5 * Math.abs(dy)) return;
    swiped = true;
    show(current + (dx < 0 ? 1 : -1));
  });

  if (dialog.showModal) {
    for (const button of screens.querySelectorAll('.zoom')) button.hidden = false;
  }
  // Leave the original image link usable without dialog support or with a modifier key.
  screens.addEventListener('click', event => {
    const link = event.target.closest('.zoom') ? figures[current].querySelector('.screen') : event.target.closest('.screen');
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    if (swiped && event.detail) {
      event.preventDefault();
      return;
    }
    if (!dialog.showModal) return;
    event.preventDefault();
    dialog.querySelector('strong').textContent = choices[current].textContent + ' · 示例数据';
    dialog.querySelector('a').href = link.href;
    enlarged.replaceChildren(link.querySelector('img').cloneNode());
    dialog.showModal();
    enlarged.scrollTop = 0;
    // On phones, frame the selected station, the strategy beside the open panel,
    // or the three net amounts at the right of the revenue card.
    const id = figures[current].id;
    const {scrollWidth, clientWidth} = enlarged;
    const center = (scrollWidth - clientWidth) / 2;
    const focus = {station: .29, profit: .76}[id];
    const start = id === 'strategy' ? .21 : .29;
    enlarged.scrollLeft = focus
      ? Math.max(0, Math.min(scrollWidth - clientWidth, scrollWidth * focus - clientWidth / 2))
      : Math.min(center, scrollWidth * start);
  });
  dialog.querySelector('button').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => {
    if (event.target === dialog) dialog.close();
  });
})();
