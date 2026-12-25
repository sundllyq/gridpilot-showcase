const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync, existsSync} = require('node:fs');
const {join} = require('node:path');
const {JSDOM} = require('jsdom');

const site = join(__dirname, '..');
const read = name => readFileSync(join(site, name), 'utf8');
const guide = 'gridpilot-guide.html';

function page(t, file = 'index.html', hash = '') {
  const dom = new JSDOM(read(file), {
    url: 'https://example.invalid/gridpilot-showcase/' + file + hash,
    runScripts: 'outside-only',
    pretendToBeVisual: true,
  });
  const {window} = dom;
  t.after(() => window.close());
  // jsdom has no native modal top layer. Only supply the missing open/close lifecycle.
  const dialog = window.HTMLDialogElement.prototype;
  dialog.showModal ??= function () { this.open = true; };
  dialog.close ??= function () { this.open = false; };
  for (const script of window.document.scripts) window.eval(read(script.getAttribute('src')));
  const get = selector => window.document.querySelector(selector);
  function type(selector, value) {
    get(selector).value = value;
    get(selector).dispatchEvent(new window.Event('input', {bubbles:true}));
  }
  return {window, get, type};
}

test('static pages and their local links, anchors, assets and icons resolve offline', () => {
  assert.equal(existsSync(join(site, 'gridpilot-version-update.html')), false);
  for (const name of ['index.html', guide]) {
    const dom = new JSDOM(read(name));
    const doc = dom.window.document;
    const ids = Array.from(doc.querySelectorAll('[id]'), node => node.id);
    assert.equal(new Set(ids).size, ids.length);
    for (const node of doc.querySelectorAll('[href],[src]')) {
      const ref = node.getAttribute('href') || node.getAttribute('src');
      const [file, id] = ref.split('#');
      assert.ok(!file || existsSync(join(site, file)), ref);
      if (id) {
        const other = file && file !== name ? new JSDOM(read(file)) : dom;
        assert.ok(other.window.document.getElementById(id), ref);
        if (other !== dom) other.window.close();
      }
      if (file.endsWith('.css')) {
        for (const [,image] of read(file).matchAll(/url\(([^)]+)\)/g)) {
          assert.ok(existsSync(join(site, 'assets', image)), image);
        }
      }
    }
    assert.doesNotMatch(read(name), /版本更新|starcharge\.com|gridpilot-version-update/);
    dom.window.close();
  }
});

test('desktop gallery has a single selected screenshot and supports direct guide links', t => {
  for (const [hash, id] of [['#demo','load'], ['#station','station'], ['#demand','load'], ['#pv','pv'], ['#review','review'], ['#profit','profit']]) {
    const {get, window} = page(t, 'index.html', hash);
    assert.equal(get('h1').textContent, '你的微网运营专家');
    assert.equal(window.document.querySelectorAll('figure:not([hidden])').length, 1);
    assert.equal(get('figure:not([hidden])').id, id);
    assert.equal(get('.choices [aria-pressed=true]').getAttribute('aria-controls'), id);
    assert.match(get('figure:not([hidden]) small').textContent, /示例问答与数据/);
    assert.equal(get('figure:not([hidden]) img').getAttribute('src'), 'assets/' + id + '.webp');
  }
});

test('previous, next, keys and a horizontal swipe switch only the selected slide', t => {
  const {get, window} = page(t);
  const active = () => get('figure:not([hidden])').id;
  get('.previous').click();
  assert.equal(active(), 'station');
  get('.previous').click();
  assert.equal(active(), 'profit');
  get('.next').click();
  get('.next').click();
  assert.equal(active(), 'load');
  get('[aria-controls=profit]').click();
  assert.equal(active(), 'profit');
  const choice = get('[aria-controls=load]');
  choice.click();
  assert.equal(active(), 'load');
  choice.dispatchEvent(new window.KeyboardEvent('keydown', {key:'ArrowRight',bubbles:true}));
  assert.equal(active(), 'pv');
  assert.equal(window.document.activeElement, get('[aria-controls=pv]'));
  get('.next').click();
  assert.equal(active(), 'review');
  function touch(type, x, y) {
    const event = new window.PointerEvent(type, {pointerId:1,pointerType:'touch',isPrimary:true,clientX:x,clientY:y,bubbles:true});
    get('figure:not([hidden]) img').dispatchEvent(event);
  }
  touch('pointerdown', 260, 20);
  touch('pointerup', 190, 220);
  assert.equal(active(), 'review');
  touch('pointerdown', 260, 20);
  touch('pointerup', 120, 30);
  assert.equal(active(), 'profit');
  assert.equal(get('dialog').open, false);
});

test('full-size viewer follows the displayed screenshot and leaves downloads alone', t => {
  const {get} = page(t, 'index.html', '#review');
  for (const [id, control] of [['review','.screen img'], ['profit','.zoom']]) {
    get('[aria-controls=' + id + ']').click();
    get('#' + id + ' ' + control).click();
    assert.equal(get('dialog').open, true);
    assert.equal(get('dialog img').src, get('#' + id + ' img').src);
    assert.equal(get('dialog a').href, get('dialog img').src);
    assert.match(get('dialog strong').textContent, /示例数据/);
    get('dialog button').click();
    assert.equal(get('dialog').open, false);
    assert.equal(get('#' + id + ' [download]').getAttribute('href'), 'assets/' + id + '.csv');
  }
});

test('sample CSVs reconcile to the load, schedule and revenue shown on the desktop', () => {
  const rows = name => read('assets/' + name + '.csv').trim().split('\n').slice(1).map(line => line.split(','));
  const loads = rows('load');
  assert.equal(loads.length, 96);
  for (const row of loads) assert.equal(row[2] - row[3], Number(row[4]));
  const worst = loads.sort((a,b) => Math.abs(b[4]) - Math.abs(a[4]))[0];
  assert.deepEqual(worst, ['16:45','17:00','675','813','-138']);
  const solar = rows('pv');
  assert.equal(solar.length, 96);
  for (const row of solar) assert.equal((row[2] - row[3]).toFixed(1), Number(row[4]).toFixed(1));
  assert.deepEqual([...solar].sort((a,b) => Math.abs(b[4]) - Math.abs(a[4]))[0], ['13:30','13:45','82.7','153.6','-70.9']);
  const energy = column => solar.reduce((total, row) => total + Number(row[column]), 0) / 4;
  assert.equal(energy(2).toFixed(1), '1142.0');
  assert.equal(energy(3).toFixed(1), '1222.3');
  assert.equal((energy(3) - energy(2)).toFixed(1), '80.3');
  const power = rows('review');
  assert.equal(power.length, 288);
  assert.deepEqual([power[65][1], ...power[65].slice(2).map(Number)], ['05:30',200,200,82]);
  assert.deepEqual(power.filter(r => r[2] !== r[3]).map(r => r[0]), ['05:30','05:35','05:40','05:45','05:50','05:55']);
  const [income,cost,profit] = rows('profit');
  const sum = values => values.reduce((a,b) => a+b, 0);
  const readings = power.map(r => Number(r[3]));
  assert.equal(sum(readings.filter(n => n > 0)) / 12, Number(cost[1]));
  assert.equal(-sum(readings.filter(n => n < 0)) / 12, Number(income[1]));
  for (const row of [income,cost]) assert.equal((row[1] * row[2]).toFixed(2), row[3]);
  assert.equal((income[3] - cost[3]).toFixed(2), profit[3]);
  assert.equal(profit[3], '717.20');
});

test('guide opens deep links, searches both platforms and reveals collapsed answers', t => {
  const {get, type, window} = page(t, guide, '#windows');
  assert.equal(get('#windows').hidden, false);
  get('[aria-controls=mac]').click();
  assert.equal(get('#windows').hidden, true);
  type('#search', '.EXE');
  get('#matches a').click();
  assert.equal(get('#mac').hidden, true);
  assert.equal(get('#windows').hidden, false);
  type('#search', '机器人');
  get('#search').dispatchEvent(new window.KeyboardEvent('keydown', {key:'Enter',bubbles:true}));
  assert.equal(get('#feishu').open, true);
  assert.equal(get('#matches').hidden, true);
  type('#search', '<not-a-result>');
  assert.match(get('#matches').textContent, /没有找到/);
  type('#search', '');
  assert.equal(get('#matches').hidden, true);
});

test('copy uses only the question text and falls back to an actual text selection', async t => {
  const {get, window} = page(t, guide);
  const text = get('.prompts p').textContent;
  let clipboard;
  window.navigator.clipboard = {writeText: async value => { clipboard = value; }};
  get('.prompts button').click();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(clipboard, text);
  assert.equal(get('.prompts button').textContent, '已复制');
  delete window.navigator.clipboard;
  get('.prompts button').click();
  assert.equal(window.getSelection().toString(), text);
});

test('menu opens and closes by Escape or navigation', t => {
  const {get,window} = page(t);
  const menu = get('.menu');
  menu.click();
  assert.equal(menu.getAttribute('aria-expanded'), 'true');
  window.document.dispatchEvent(new window.KeyboardEvent('keydown', {key:'Escape'}));
  assert.equal(menu.getAttribute('aria-expanded'), 'false');
  menu.click();
  get('nav a[href="#demo"]').click();
  assert.equal(menu.getAttribute('aria-expanded'), 'false');
});
