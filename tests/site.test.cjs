const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync, existsSync} = require('node:fs');
const {join} = require('node:path');
const {JSDOM} = require('jsdom');

const site = join(__dirname, '..');
const read = name => readFileSync(join(site, name), 'utf8');
const guide = 'gridpilot-guide.html';
const rows = name => read('assets/' + name + '.csv').trim().split('\n').slice(1).map(line => line.split(','));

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
  const screens = ['station', 'load', 'pv', 'access', 'strategy', 'schedule', 'review', 'profit'];
  for (const hash of ['#demo', '#demand', ...screens.map(id => '#' + id)]) {
    const id = screens.includes(hash.slice(1)) ? hash.slice(1) : 'load';
    const {get, window} = page(t, 'index.html', hash);
    assert.equal(get('h1').textContent, '你的微网运营专家');
    assert.equal(window.document.querySelectorAll('figure:not([hidden])').length, 1);
    assert.equal(get('figure:not([hidden])').id, id);
    assert.equal(get('.choices [aria-pressed=true]').getAttribute('aria-controls'), id);
    assert.match(get('figure:not([hidden]) small').textContent, /虚构站点与模拟数据/);
    assert.equal(get('figure:not([hidden]) img').getAttribute('src'), 'assets/' + id + '.webp');
  }
});

test('in-page links follow the same station from strategy to revenue, even on a repeated hash', t => {
  const {get} = page(t, 'index.html', '#strategy');
  get('[aria-controls=load]').click();
  for (const id of ['strategy', 'schedule', 'review', 'profit']) {
    get('figure:not([hidden]) a[href="#' + id + '"]').click();
    assert.equal(get('figure:not([hidden])').id, id);
    assert.equal(get('.choices [aria-pressed=true]').getAttribute('aria-controls'), id);
  }
  assert.equal(get('#profit [href="assets/prices.csv"]').hasAttribute('download'), true);
  get('#scenes a[href="#strategy"]').click();
  assert.equal(get('figure:not([hidden])').id, 'strategy');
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
  for (const id of ['access', 'strategy', 'schedule', 'review']) {
    get('.next').click();
    assert.equal(active(), id);
  }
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

test('phone viewer opens at the strategy name or the three net amounts', t => {
  const {get} = page(t);
  const viewer = get('.enlarged');
  Object.defineProperties(viewer, {scrollWidth: {value: 1040}, clientWidth: {value: 356}});
  for (const [id, left, right] of [['strategy', .22, .40], ['profit', .72, .83]]) {
    get('[aria-controls=' + id + ']').click();
    get('#' + id + ' .zoom').click();
    assert.ok(viewer.scrollLeft <= viewer.scrollWidth * left);
    assert.ok(viewer.scrollLeft + viewer.clientWidth >= viewer.scrollWidth * right);
    get('dialog button').click();
  }
});

test('sample CSVs reconcile to the forecast cards and the same station’s operation review', () => {
  const loads = rows('load');
  assert.equal(loads.length, 96);
  for (const row of loads) assert.equal(row[2] - row[3], Number(row[4]));
  assert.equal((loads.reduce((total, row) => total + Math.abs(row[4]), 0) / loads.length).toFixed(1), '32.3');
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
  const midday = row => row[0] >= '11:00' && row[0] < '14:00';
  const solarKwh = solar.filter(midday).reduce((total, row) => total + row[2] / 4, 0);
  assert.equal(solarKwh.toFixed(2), '414.65');
  const power = rows('review');
  assert.equal(power.length, 288);
  assert.ok(power.filter(midday).every(row => row[3] === '0'));
  for (const [time,,planned] of power) {
    const kw = time < '06:00' ? 200 : time >= '16:00' && time < '21:00' ? -198 : 0;
    assert.equal(Number(planned), kw, time);
  }
  assert.deepEqual([power[65][1], ...power[65].slice(2).map(Number)], ['05:30',200,200,82]);
  assert.deepEqual(power.filter(r => r[2] !== r[3]).map(r => r[0]), ['05:30','05:35','05:40','05:45','05:50','05:55']);
});

test('quarter-hour metered energy and three prices reproduce every published revenue figure', () => {
  const power = rows('review');
  const prices = rows('prices');
  const totals = rows('profit');
  assert.equal(prices.length, 96);
  prices.forEach(([start, end, charge, discharge], i) => {
    const points = power.slice(i * 3, i * 3 + 3);
    assert.equal(start, points[0][0]);
    assert.equal(end, points[2][1]);
    const kwh = sign => points.reduce((sum, row) => sum + Math.max(0, sign * row[3]), 0) / 12;
    assert.equal(Number(charge), kwh(1));
    assert.equal(Number(discharge), kwh(-1));
  });
  assert.deepEqual(totals.map(row => row[0]), ['行政分时','现货实际（不含附加费）','现货预期（不含附加费）']);
  totals.forEach(([, charged, discharged, cost, income, net], i) => {
    const sum = (column, priced) => prices.reduce((total, row) =>
      total + Number(row[column]) * (priced ? Number(row[i + 4]) : 1), 0);
    assert.equal(sum(2, false), Number(charged));
    assert.equal(sum(3, false), Number(discharged));
    assert.equal(sum(2, true).toFixed(2), cost);
    assert.equal(sum(3, true).toFixed(2), income);
    assert.equal((sum(3, true) - sum(2, true)).toFixed(2), net);
    for (const file of ['index.html', guide]) assert.ok(read(file).includes(net + ' 元'), file + ': ' + net);
  });
});

test('published examples contain data columns only and screenshots have no metadata', t => {
  const {window} = page(t);
  const doc = window.document;
  for (const link of doc.querySelectorAll('[download]')) {
    const lines = read(link.getAttribute('href')).trim().split('\n');
    const columns = lines.shift().split(',').length;
    for (const line of lines) {
      const fields = line.split(',');
      assert.equal(fields.length, columns);
      if (link.getAttribute('href') === 'assets/profit.csv') fields.shift(); // Labels checked above.
      for (const value of fields) assert.match(value, /^(?:\d{2}:\d{2}|-?\d{1,4}(?:\.\d{1,3})?)$/);
    }
  }
  for (const img of doc.querySelectorAll('.screen img')) {
    const buf = readFileSync(join(site, img.getAttribute('src')));
    assert.equal(buf.toString('ascii', 8, 12), 'WEBP');
    // Only the lossless pixel chunk is allowed, without EXIF, XMP or profile data.
    assert.equal(buf.toString('ascii', 12, 16), 'VP8L');
    const length = buf.readUInt32LE(16);
    assert.equal(buf.length, 20 + length + length % 2);
    const dimensions = buf.readUInt32LE(21);
    assert.equal((dimensions & 0x3fff) + 1, img.width);
    assert.equal(((dimensions >>> 14) & 0x3fff) + 1, img.height);
  }
});

test('guide surfaces the four replay questions and explains settlement and missing data', t => {
  const {get, window, type} = page(t, guide, '#spot-profit');
  assert.equal(get('#spot-profit').open, true);
  assert.match(get('#spot-profit').textContent, /实际充放电量.*15 分钟.*不含附加费/);
  assert.doesNotMatch(read(guide), /收益仍按分时电价核算/);
  const prompts = Array.from(window.document.querySelectorAll('.prompts li')).slice(0, 4);
  assert.deepEqual(prompts.map(p => p.id), ['strategy-question','schedule-question','review-question','revenue-question']);
  for (const prompt of prompts) assert.ok(prompt.querySelector('button[aria-label]'));
  type('#search', '查不到策略');
  get('#matches a').click();
  assert.equal(get('#strategy-missing').open, true);
  assert.equal(get('#scheduling a').getAttribute('href'), 'index.html#access');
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
