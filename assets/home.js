(() => {
  const find = selector => document.querySelector(selector);
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const hero = find('.hero');
  const scrub = find('#scrub');
  const playback = find('#playback');
  const clock = find('#clock');

  // Times are minutes since midnight. The timeline, comparison and CSV share one example.
  const day = 1440;
  const charge = {start: 0, end: 330, plannedEnd: 360, power: 200, price: 0.32};
  const discharge = {start: 960, end: 1260, power: 198, price: 1.08};
  const energy = segment => (segment.end - segment.start) / 60 * segment.power;
  const purchased = energy(charge);
  const supplied = energy(discharge);
  const cost = purchased * charge.price;
  const income = supplied * discharge.price;
  const early = charge.plannedEnd - charge.end;
  const time = minutes => [Math.floor(minutes / 60), minutes % 60]
    .map(value => String(value).padStart(2, '0')).join(':');
  const pct = minutes => (minutes / day * 100) + '%';

  let playing = !motion.matches;
  let minutes = Number(scrub.value);
  let onScreen = true;
  let timer;
  function seek(value) {
    minutes = value;
    const state = minutes < charge.end ? '充电中' :
      minutes >= discharge.start && minutes < discharge.end ? '放电中' : '待机';
    const scene = minutes < 315 || minutes >= 1170 ? 'night' :
      minutes >= 450 && minutes < 945 ? 'day' : 'sunset';
    if (hero.dataset.scene !== scene) hero.dataset.scene = scene;
    if (hero.dataset.action !== state) {
      hero.dataset.action = state;
      find('#state').textContent = state;
    }
    const label = time(minutes);
    clock.textContent = label;
    clock.dateTime = minutes === day ? '00:00' : label;
    scrub.value = minutes;
    scrub.setAttribute('aria-valuetext', label + '，' + state);
    find('.ruler').style.setProperty('--progress', pct(minutes));
  }
  function syncPlayback(wait = 0) {
    clearTimeout(timer);
    const running = playing && onScreen && !document.hidden;
    hero.classList.toggle('still', !running);
    playback.classList.toggle('playing', playing);
    playback.setAttribute('aria-label', playing ? '暂停时间轴' : '播放时间轴');
    if (!running) return;
    function tick() {
      seek((minutes + 1) % day);
      timer = setTimeout(tick, 90);
    }
    timer = setTimeout(tick, wait || 90);
  }
  function pause() {
    playing = false;
    syncPlayback();
  }
  playback.addEventListener('click', () => {
    playing = !playing;
    syncPlayback();
  });
  scrub.addEventListener('pointerdown', pause);
  scrub.addEventListener('input', () => {
    pause();
    seek(Number(scrub.value));
  });
  motion.addEventListener('change', () => { if (motion.matches) pause(); });
  document.addEventListener('visibilitychange', () => syncPlayback());
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      if (onScreen === entry.isIntersecting) return;
      onScreen = entry.isIntersecting;
      syncPlayback();
    }).observe(hero);
  }
  playback.hidden = false;
  scrub.disabled = false;
  seek(minutes);
  syncPlayback(6000);

  // Synthetic quarter-hour average grid import. The peak belongs to 10:15–10:30.
  const line = 1000;
  const readings = Array.from({length: 96}, (_, i) => {
    const load = i < 22 ? 690 : i < 32 ? 500 : i < 48 ? 835 : i < 64 ? 740 : i < 84 ? 575 : 460;
    return i === 41 ? 970 : Math.round(load + 53 * Math.sin(i / 2) + 31 * Math.cos(i * 2.6));
  });
  const peak = Math.max(...readings);
  const peakTime = readings.indexOf(peak) * 15;
  const peakSpan = time(peakTime) + '–' + time(peakTime + 15);
  const scale = '<div class="scale"><span>00</span><span>06</span><span>12</span><span>18</span><span>24</span></div>';
  const track = (label, end) => `
    <span>${label}</span><div class="track">
      <i class="charge" style="width:${pct(end)}" title="充电 00:00–${time(end)}">充电</i>
      ${end === charge.end ? `<button class="deviation" style="width:${pct(early)}" title="05:30–06:00 提前停止，追问原因" aria-label="05:30 至 06:00 提前停止充电，分析偏差原因"></button>` : ''}
      <i class="discharge" style="margin-left:${pct(discharge.start - charge.plannedEnd)};width:${pct(discharge.end - discharge.start)}" title="放电 16:00–21:00">放电</i>
    </div>`;
  const schedule = [
    ['时段', '计划', '实际', '实际储能功率（kW，正充负放）'],
    ['00:00–05:30', '充电', '充电', charge.power], ['05:30–06:00', '充电', '待机', 0],
    ['06:00–16:00', '待机', '待机', 0], ['16:00–21:00', '放电', '放电', -discharge.power],
    ['21:00–24:00', '待机', '待机', 0],
  ];
  const cases = {
    review: {
      question: '昨天按计划充电了吗？',
      steps: ['查询排程计划 · 当日最终版', '读取储能运行数据', '计算计划与实际对比'],
      conclusion: `凌晨充电提前了 ${early} 分钟结束，其他时段按计划执行。`,
      stats: [['充电量', purchased.toLocaleString('zh-CN'), 'kWh'], ['放电量', supplied, 'kWh'], ['', '1 段需关注']],
      visual: `<figure class="bands" aria-label="计划零点充到六点，实际充到五点半。16 点至 21 点按计划放电。">
        ${track('计划', charge.plannedEnd)}${track('实际', charge.end)}${scale}</figure>`,
      next: ['cause', '分析偏差原因'],
      csv: schedule,
    },
    cause: {
      question: '为什么 05:30 就停了？',
      steps: ['读取微网档案', '读取储能运行数据', '计算计划与实际对比'],
      conclusion: '停充时电量为 82%，还没到 90% 的上限。',
      stats: [['计划停止', time(charge.plannedEnd)], ['实际停止', time(charge.end)], ['提前', early, '分钟']],
      visual: '<p class="evidence">05:30 起，充电功率从 200 kW 降到 0。可以排除电池已充到上限。仅凭这段记录还无法判断是否有设备故障，建议核对当时的控制指令和设备告警。</p>',
      next: ['profit', '看当天收益'],
      csv: [['停充时刻', '停充前功率（kW）', '停充后功率（kW）', '停充时电量', '电量上限'], [time(charge.end), charge.power, 0, '82%', '90%']],
    },
    profit: {
      question: '昨天实际赚了多少？',
      steps: ['读取储能运行数据', '查询电价', '计算收益'],
      conclusion: `按实际充放电量和分时电价，昨天的净收益为 ${(income - cost).toFixed(2)} 元。`,
      stats: [['放电收入', income.toFixed(2), '元'], ['充电成本', cost.toFixed(2), '元'], ['净收益', (income - cost).toFixed(2), '元']],
      visual: `<div class="math"><div>放电收入<span style="background:var(--teal)"></span></div><div>充电成本<span style="background:var(--accent);width:${cost / income * 100}%"></span></div></div>
        <p class="evidence">放电 ${supplied} 度，每度 ${discharge.price} 元。扣掉充电 ${purchased.toLocaleString('zh-CN')} 度、每度 ${charge.price} 元的成本。这里算的是充放电价差收益，未计其他费用。</p>`,
      next: ['demand', '检查需量'],
      csv: [['项目', '电量（kWh）', '电价（元/度）', '金额（元）'], ['放电收入', supplied, discharge.price, income.toFixed(2)], ['充电成本', purchased, charge.price, cost.toFixed(2)], ['净收益', '', '', (income - cost).toFixed(2)]],
    },
    demand: {
      question: '昨天的需量超了吗？',
      steps: ['查询需量', '读取储能运行数据', '计算运行复盘'],
      conclusion: `没有超过需量线。最接近上限的是 ${peakSpan}。`,
      stats: [['最高均值', peak, 'kW'], ['需量线', line.toLocaleString('zh-CN'), 'kW'], ['余量', line - peak, 'kW']],
      visual: `<figure class="demand" aria-label="全天 15 分钟平均下网功率曲线，橙色虚线是需量线">
        <svg viewBox="0 0 600 110" preserveAspectRatio="none" aria-hidden="true">
          <line x1="0" x2="600" y1="5" y2="5"/>
          <polyline pathLength="1" points="${readings.map((kw, i) => [i * 600 / 95, 5 + (line - kw) * .16].join(',')).join(' ')}"/>
        </svg><figcaption><span>00:00</span><span>12:00</span><span>24:00</span></figcaption>
        </figure><p class="evidence">绿线是每 15 分钟从电网取电的平均功率，橙色虚线是需量线。短时尖峰不代表需量超限，电费结算以电表为准。</p>`,
      next: ['review', '回看排程'],
      csv: [['起始时刻', '15 分钟平均下网功率（kW）', '需量线（kW）'], ...readings.map((kw, i) => [time(i * 15), kw, line])],
    },
  };

  const tabs = document.querySelectorAll('[data-case]');
  const answer = find('#answer');
  const conversation = find('.conversation');
  const followUp = find('#next-case');
  let current;
  function render(key, animate = true) {
    current = cases[key];
    tabs.forEach(button => button.setAttribute('aria-pressed', String(key === button.dataset.case)));
    find('#question').textContent = current.question;
    find('#steps').open = false;
    find('#steps summary span').textContent = `已完成 ${current.steps.length} 个步骤`;
    find('#steps ol').innerHTML = current.steps.map(step => `<li>${step}</li>`).join('');
    const stats = current.stats.map(([name, value, unit = ''], index) =>
      `<div class="${index === 2 ? 'focus' : ''}"><dt>${name}</dt><dd><b>${value}</b> ${unit}</dd></div>`).join('');
    answer.innerHTML = `<p>${current.conclusion}</p><dl class="stats">${stats}</dl>${current.visual}`;
    find('#next-case span').textContent = current.next[1];
    if (animate && !motion.matches && conversation.animate) {
      conversation.animate([{opacity:.35, transform:'translateY(9px)'}, {opacity:1, transform:'none'}], {duration:350, easing:'ease-out'});
    }
  }
  tabs.forEach(button => button.addEventListener('click', () => render(button.dataset.case)));
  followUp.addEventListener('click', () => render(current.next[0]));
  answer.addEventListener('click', event => {
    if (event.target.closest('.deviation')) {
      render('cause');
      followUp.focus({preventScroll:true});
    }
  });
  find('#download').addEventListener('click', () => {
    const rows = current.csv.map(row => row.join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['\uFEFF' + rows], {type:'text/csv;charset=utf-8'}));
    const link = document.createElement('a');
    link.download = '云岭微网-模拟数据-' + find('[aria-pressed="true"]').textContent.trim().slice(2) + '.csv';
    link.href = url;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  find('.conversation-actions').hidden = false;
  render('review', false);
})();
