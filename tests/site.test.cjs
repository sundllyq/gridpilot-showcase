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
  window.matchMedia = () => ({matches:true, addEventListener() {}});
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

test('timebar respects reduced motion and switches exactly at the charging boundaries', t => {
  const {get, type} = page(t);
  assert.equal(get('#playback').getAttribute('aria-label'), '播放时间轴');
  get('#playback').click();
  assert.equal(get('#playback').getAttribute('aria-label'), '暂停时间轴');
  for (const [minute, action, scene] of [
    [0, '充电中', 'night'], [329, '充电中', 'sunset'], [330, '待机', 'sunset'],
    [720, '待机', 'day'], [959, '待机', 'sunset'], [960, '放电中', 'sunset'],
    [1259, '放电中', 'night'], [1260, '待机', 'night'], [1440, '待机', 'night'],
  ]) {
    type('#scrub', minute);
    assert.equal(get('#state').textContent, action);
    assert.equal(get('.hero').dataset.scene, scene);
    assert.equal(get('#playback').getAttribute('aria-label'), '播放时间轴');
  }
  assert.equal(get('#clock').textContent, '24:00');
});

test('the flagged half hour opens the evidence and links to matching revenue and demand CSV', async t => {
  const {get, window} = page(t);
  let download;
  let filename;
  window.URL.createObjectURL = blob => { download = blob; return 'blob:example'; };
  window.URL.revokeObjectURL = () => {};
  window.HTMLAnchorElement.prototype.click = function () { filename = this.download; };
  async function csv() {
    get('#download').click();
    assert.match(filename, /^云岭微网-模拟数据-.*\.csv$/);
    const rows = await download.text();
    return rows.split('\r\n');
  }
  get('#steps summary').click();
  assert.equal(get('#steps').open, true);
  assert.match((await csv())[2], /05:30–06:00,充电,待机,0/);
  get('.deviation').click();
  assert.equal(get('#steps').open, false);
  assert.match(get('#answer').textContent, /82%.*90%/);
  assert.equal((await csv())[1], '05:30,200,0,82%,90%');
  get('#next-case').click();
  assert.match(get('#answer').textContent, /717.20/);
  const [,income, cost, profit] = (await csv()).map(row => row.split(','));
  for (const row of [income,cost]) assert.equal((Number(row[1]) * Number(row[2])).toFixed(2), row[3]);
  assert.equal((Number(income[3]) - Number(cost[3])).toFixed(2), profit[3]);
  get('#next-case').click();
  const readings = (await csv()).slice(1).map(row => row.split(','));
  assert.equal(readings.length, 96);
  assert.equal(Math.max(...readings.map(row => Number(row[1]))), 970);
  assert.deepEqual(readings[41], ['10:15', '970', '1000']);
  assert.match(get('#answer').textContent, /10:15–10:30/);
  get('#next-case').click();
  assert.equal(get('[aria-pressed="true"]').dataset.case, 'review');
  get('[data-case=demand]').click();
  assert.match(get('#question').textContent, /需量/);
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
  type('#search', '5 分钟点');
  get('#search').dispatchEvent(new window.KeyboardEvent('keydown', {key:'Enter',bubbles:true}));
  assert.equal(get('#demand').open, true);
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
