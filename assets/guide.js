(() => {
  const find = selector => document.querySelector(selector);
  const all = selector => [...document.querySelectorAll(selector)];
  const sections = all('.chapters section');
  const links = all('#contents a');
  const toggle = find('.contents-toggle');
  const input = find('#search');
  const results = find('#matches');
  const platforms = all('.platforms button');

  function selectPlatform(id) {
    for (const button of platforms) {
      const panel = document.getElementById(button.getAttribute('aria-controls'));
      panel.hidden = panel.id !== id;
      button.setAttribute('aria-pressed', String(!panel.hidden));
    }
  }
  platforms.forEach(button => button.addEventListener('click', () => {
    selectPlatform(button.getAttribute('aria-controls'));
  }));
  find('.platforms').hidden = false;
  selectPlatform(location.hash === '#windows' ? 'windows' : 'mac');

  toggle.hidden = false;
  function showContents(open) {
    toggle.setAttribute('aria-expanded', String(open));
  }
  toggle.addEventListener('click', () => showContents(toggle.getAttribute('aria-expanded') !== 'true'));
  find('#contents').addEventListener('click', () => showContents(false));
  document.addEventListener('click', event => {
    if (!event.target.closest('aside')) showContents(false);
    if (!event.target.closest('.search')) results.hidden = true;
  });
  function syncContents() {
    const atBottom = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
    const current = atBottom ? sections.at(-1) :
      sections.filter(section => section.getBoundingClientRect().top <= 115).at(-1) || sections[0];
    const active = links[sections.indexOf(current)];
    if (active.getAttribute('aria-current') && toggle.querySelector('span').textContent) return;
    links.forEach(link => link.removeAttribute('aria-current'));
    active.setAttribute('aria-current', 'location');
    toggle.querySelector('span').textContent = active.textContent;
  }
  syncContents();
  window.addEventListener('scroll', syncContents, {passive:true});
  window.addEventListener('resize', syncContents);

  // Index actual guide text, including collapsed answers and both platform instructions.
  const normalize = text => text.toLowerCase().replace(/\s+/g, '');
  const entries = all('.steps li, .prompts li, #faq details').map((node, index) => {
    const section = node.closest('section');
    const platform = node.closest('.platform');
    const chapter = section.querySelector('h2').textContent;
    const title = node.querySelector('strong,summary').textContent;
    const label = platform ? platform.querySelector('h3').textContent + ' · ' + title : title;
    if (!node.id) node.id = section.id + '-' + index;
    return {node, chapter, label, text:normalize(chapter + label + node.textContent)};
  });

  function reveal(node) {
    const platform = node.closest('.platform');
    if (platform) selectPlatform(platform.id);
    if (node.tagName === 'DETAILS') node.open = true;
  }
  function openHash() {
    const node = document.getElementById(location.hash.slice(1));
    if (node && node.closest('.chapters')) reveal(node);
  }
  openHash();
  window.addEventListener('hashchange', openHash);

  function search() {
    const query = normalize(input.value);
    const matches = query ? entries.filter(entry => entry.text.includes(query)) : [];
    results.replaceChildren();
    results.hidden = !query;
    find('#search-status').textContent = query ? `找到 ${matches.length} 项` : '';
    if (!query) return;
    if (matches.length === 0) {
      const empty = document.createElement('p');
      empty.textContent = '没有找到相关内容。试试“收益”“密钥”或“飞书”。';
      results.append(empty);
    }
    for (const entry of matches) {
      const link = document.createElement('a');
      link.href = '#' + entry.node.id;
      const chapter = document.createElement('small');
      chapter.textContent = entry.chapter;
      link.append(chapter, entry.label);
      link.addEventListener('click', () => {
        results.hidden = true;
        reveal(entry.node);
        entry.node.tabIndex = -1;
        entry.node.focus({preventScroll:true});
      });
      results.append(link);
    }
  }
  find('.search').hidden = false;
  input.addEventListener('input', search);
  input.addEventListener('focus', search);
  input.addEventListener('click', search);
  find('.search').addEventListener('focusout', event => {
    if (!event.currentTarget.contains(event.relatedTarget)) results.hidden = true;
  });
  document.addEventListener('keydown', event => {
    if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === '/' && event.target !== input) {
      event.preventDefault();
      input.focus();
      input.select();
      input.scrollIntoView({block:'center'});
    }
    if (event.key === 'Escape') {
      if (!results.hidden) {
        input.focus();
        results.hidden = true;
      }
      if (toggle.getAttribute('aria-expanded') === 'true') {
        showContents(false);
        toggle.focus();
      }
    }
    if (results.hidden) return;
    if (event.target === input && event.key === 'Enter') {
      event.preventDefault();
      results.querySelector('a')?.click();
    }
    if (event.target.closest('.search') && ['ArrowDown', 'ArrowUp'].includes(event.key)) {
      event.preventDefault();
      const targets = [input, ...results.querySelectorAll('a')];
      const delta = event.key === 'ArrowDown' ? 1 : -1;
      targets[(targets.indexOf(event.target) + delta + targets.length) % targets.length].focus();
    }
  });

  const status = find('.copy-status');
  for (const item of all('.prompts li')) {
    const button = document.createElement('button');
    button.textContent = '复制';
    button.setAttribute('aria-label', '复制' + item.querySelector('strong').textContent + '问题');
    const question = item.querySelector('p');
    item.append(button);
    let reset;
    button.addEventListener('click', async () => {
      clearTimeout(reset);
      try {
        await navigator.clipboard.writeText(question.textContent);
        button.textContent = '已复制';
        status.textContent = '已复制，可以粘贴到 GridPilot。';
      } catch {
        const range = document.createRange();
        range.selectNodeContents(question);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        button.textContent = '已选中';
        status.textContent = '浏览器未允许复制。问题已选中，请使用系统复制功能。';
      }
      reset = setTimeout(() => {
        button.textContent = '复制';
        status.textContent = '';
      }, 3200);
    });
  }
})();
