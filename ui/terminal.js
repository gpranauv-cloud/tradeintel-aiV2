'use strict';
const $ = (id) => document.getElementById(id),
  esc = (x) =>
    String(x ?? '—').replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    ),
  fmt = (x) => (x == null ? '—' : Number(x).toLocaleString(undefined, { maximumFractionDigits: 4 })),
  tone = (x) =>
    String(x).toLowerCase().includes('bull') ? 'green' : String(x).toLowerCase().includes('bear') ? 'red' : 'gold';
let boot73 = false;
let selected = { symbol: 'LAES', exchange: 'NASDAQ', interval: '1day' },
  epoch = 0,
  tab = 'overview',
  quoteData = null,
  daily = null,
  chartData = null,
  offset = 0,
  count = 70,
  discovery = null,
  installPrompt = null;
const tabs = {
  overview: 'Overview',
  charts: 'Chart analysis',
  news: 'News',
  alerts: 'Alerts',
  portfolio: 'Portfolio',
  discover: 'Discover',
  settings: 'Settings',
  resources: 'Resources',
  simulator: 'Simulator',
};
try {
  let s = JSON.parse(localStorage.getItem('tradeintel.selection'));
  if (s?.symbol) selected = { symbol: s.symbol, exchange: s.exchange || '', interval: '1day' };
} catch (_) {}
$('exchange').value = selected.exchange;
async function api(path, method = 'GET', body) {
  const r = await fetch(path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(boot73 ? { 'X-TradeIntel-Startup': '1' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (r.status === 401) {
    location.replace('/login');
    throw Error('Session expired');
  }
  let d = await r.json();
  if (!r.ok) throw Error(typeof d.detail === 'string' ? d.detail : 'Request failed; check inputs');
  return d;
}
const query = (interval = '1day') => ({ ...selected, interval });
const params = () => new URLSearchParams({ symbol: selected.symbol, exchange: selected.exchange });
const status = (id, msg) => ($(id).textContent = msg);
const tile = (label, value, cls = '', extra = '') =>
  `<div class="tile ${cls}"><div class="eyebrow">${esc(label)}</div><strong>${esc(value)}</strong>${extra}</div>`;
async function task(id, fn, button) {
  if (button) button.disabled = true;
  status(id, 'Working…');
  try {
    await fn();
    status(id, 'Updated.');
  } catch (e) {
    status(id, e.message);
  } finally {
    if (button) button.disabled = false;
  }
}
const icons = {
  simulator: '<rect x="4" y="7" width="16" height="13" rx="3"/><path d="M12 7V3M8 12h1m6 0h1M8 16h8"/>',
  resources: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
  overview: '<path d="M3 11 12 3l9 8v10h-6v-7H9v7H3Z"/>',
  charts: '<path d="M5 4v16M12 2v20M19 5v14"/><path d="M3 8h4v7H3zM10 5h4v8h-4zM17 10h4v5h-4z"/>',
  news: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 8h10M7 12h10M7 16h6"/>',
  alerts: '<path d="M4 17h16l-2-4V9a6 6 0 0 0-12 0v4zM10 21h4"/>',
  portfolio: '<rect x="3" y="7" width="18" height="14" rx="2"/><path d="M8 7V3h8v4M3 13h18"/>',
  discover: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><path d="m12 12 8-8"/>',
  settings:
    '<circle cx="12" cy="12" r="4"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/>',
};
function show(t) {
  if (!tabs[t]) return;
  tab = t;
  document.body.classList.toggle('admin76', ['resources', 'settings', 'simulator'].includes(t));
  document.body.classList.toggle('simView783', t === 'simulator');
  for (let id of Object.keys(tabs)) $(id).hidden = id !== t;
  document.querySelectorAll('#nav button').forEach((b) => {
    let active = b.dataset.tab === t;
    b.classList.toggle('active', active);
    b.setAttribute('aria-selected', String(active));
    if (active && matchMedia('(max-width:650px)').matches) {
      b.blur();
    }
  });
  if (t === 'charts' && !chartData) loadChart();
  if (t === 'alerts') loadAlerts().catch((e) => status('alertStatus', e.message));
  if (t === 'portfolio') loadHoldings().catch((e) => status('portfolioStatus', e.message));
  if (t === 'discover') loadDiscovery().catch((e) => status('discoverStatus', e.message));
  if (t === 'news') loadFinnNews();
  if (t === 'resources') loadResources73().catch((e) => status('armStatus', e.message));
  if (t === 'simulator') loadSim76();
  if (t === 'settings') loadSettings().catch((e) => status('settingsStatus', e.message));
  window.scrollTo(0, 0);
}
for (let [id, label] of Object.entries(tabs)) {
  let b = document.createElement('button');
  b.innerHTML = `<svg class="navicon" viewBox="0 0 24 24" aria-hidden="true">${icons[id]}</svg><span>${id === 'charts' ? 'Charts' : label}</span>`;
  b.setAttribute('role', 'tab');
  b.setAttribute('aria-controls', id);
  $(id).setAttribute('role', 'tabpanel');
  b.dataset.tab = id;
  b.onclick = () => show(id);
  $('nav').append(b);
}
document.querySelectorAll('[data-open]').forEach((b) => (b.onclick = () => show(b.dataset.open)));
for (let [v, l] of [
  ['15min', '15m'],
  ['1h', '1H'],
  ['1day', '1D'],
  ['1week', '1W'],
  ['1month', '1M'],
  ['1year', '1Y'],
]) {
  let b = document.createElement('button');
  b.textContent = l;
  b.dataset.interval = v;
  b.onclick = () => {
    $('interval').value = v;
    $('interval').onchange();
  };
  $('frameButtons').append(b);
}
function syncFrames() {
  document
    .querySelectorAll('#frameButtons button')
    .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.interval === $('interval').value)));
}
syncFrames();
async function loadQuote() {
  let e = epoch,
    q = query();
  try {
    let d = await api('/api/quote', 'POST', q);
    if (e !== epoch) return;
    quoteData = d;
    $('logo').textContent = (d.symbol || q.symbol).slice(0, 4);
    $('qname').textContent = d.name || q.symbol;
    $('qmeta').textContent = [
      d.symbol,
      d.exchange,
      d.is_market_open === true
        ? 'Market open'
        : d.is_market_open === false
          ? 'Market closed'
          : 'Market status unknown',
    ]
      .filter(Boolean)
      .join(' · ');
    $('price').textContent = fmt(d.price) + ' ' + (d.currency || '');
    $('change').textContent = fmt(d.change) + ' (' + fmt(d.percent_change) + '%)';
    $('change').className = d.change >= 0 ? 'green' : 'red';
    $('qtime').textContent =
      (d.provider || 'Twelve Data') +
      ' · Provider time: ' +
      (d.datetime ||
        (Number.isFinite(d.timestamp)
          ? new Date(d.timestamp * 1000).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST'
          : d.timestamp) ||
        'not supplied') +
      ' · ' +
      (d.cache_stale ? 'Cached / stale' : 'May be delayed');
    if (d.currency) $('currency').value = d.currency;
    if (daily && $('overviewPlan').dataset.currency !== (d.currency || '')) {
      $('overviewPlan').innerHTML = planHTML(daily.plan);
      $('overviewPlan').dataset.currency = d.currency || '';
    }
    if (chartData && $('chartPlan').dataset.currency !== (d.currency || '')) {
      $('chartPlan').innerHTML = planHTML(chartData.plan);
      $('chartPlan').dataset.currency = d.currency || '';
    }
    priceContext();
    if (chartData) draw();
    loadClock72();
  } catch (err) {
    if (e === epoch) {
      quoteData = null;
      $('price').textContent = '—';
      $('change').textContent = '';
      $('qtime').textContent = err.message;
      priceContext();
    }
  }
}
function priceFmt(v) {
  let currency = quoteData?.currency || '';
  if (v == null) return '—';
  return (
    Number(v).toLocaleString(undefined, {
      maximumFractionDigits: Math.abs(v) < 1 ? 4 : 2,
      minimumFractionDigits: 2,
    }) + (currency ? ' ' + currency : '')
  );
}
function planHTML(p) {
  if (!p) return '<p class="muted">Insufficient history for a volatility-adjusted trade plan.</p>';
  let card = (label, value, cls, icon, reason, extra = '') =>
    `<div class="tile ${cls}"><span class="levelicon" aria-hidden="true">${icon}</span><div class="eyebrow">${label}</div><strong>${esc(value)}</strong><details><summary>Why this level?</summary><p class="levelreason">${esc(reason)}</p>${extra}</details></div>`;
  return (
    card('Potential buy above', priceFmt(p.buy), 'buy', '↗', p.reasons.buy) +
    card(
      'Hold / watch zone',
      priceFmt(p.hold_low).replace(/ [A-Z]{3}$/, '') + ' – ' + priceFmt(p.hold_high),
      'hold',
      '◷',
      p.reasons.hold,
    ) +
    card('Potential exit below', priceFmt(p.exit), 'sell', '↘', p.reasons.exit) +
    card(
      'Illustrative target',
      priceFmt(p.target),
      'target',
      '◎',
      p.reasons.target,
      '<small>Risk ' + fmt(p.risk_pct) + '% · Reward ' + fmt(p.reward_pct) + '% · 1:2</small>',
    )
  );
}
function priceContext() {
  let box = $('priceContext'),
    p = daily?.plan,
    q = quoteData?.price;
  box.hidden = !(p && Number.isFinite(q));
  if (box.hidden) return;
  let text =
    q < p.exit
      ? 'Latest quote is below the hypothetical exit level. This proposed long setup is not active; do not treat its exit as a stop for an existing holding.'
      : q < p.buy
        ? 'Latest quote has not reached the proposed entry. Wait for confirmation before considering a new trade.'
        : 'Latest quote is at or above the proposed entry; a completed candle and volume confirmation are still required.';
  box.innerHTML = '<b>Where the stock stands now</b><p>' + esc(text) + '</p>';
}
async function loadDaily() {
  let e = epoch;
  try {
    let d = await api('/api/trade-plan', 'POST', query());
    if (e !== epoch) return;
    daily = d;
    $('verdict').textContent = (d.plan?.verdict || d.analysis.signal) + ' · ' + d.analysis.trend;
    $('verdictDetail').textContent = 'Closed candle ' + d.analysis.bar + ' · ' + d.analysis.explanation;
    $('overviewPlan').innerHTML = planHTML(d.plan);
    priceContext();
    if (tab === 'charts' && $('interval').value === '1day') {
      chartData = d;
      renderAnalysis();
    }
  } catch (err) {
    if (e === epoch) {
      $('verdict').textContent = 'Analysis unavailable';
      $('verdictDetail').textContent = err.message;
    }
  }
}
async function loadFrames() {
  let e = epoch;
  $('frames').replaceChildren();
  for (let [interval, label] of [
    ['1day', 'Daily'],
    ['1week', 'Weekly'],
    ['1month', 'Monthly'],
    ['1year', 'Yearly'],
  ]) {
    if (e !== epoch) return;
    let box = document.createElement('div');
    box.className = 'tile';
    box.textContent = label + ' · Loading…';
    $('frames').append(box);
    try {
      let d = interval === '1day' && daily ? daily : await api('/api/analyze', 'POST', query(interval));
      if (e !== epoch) return;
      let a = d.analysis;
      box.innerHTML = `<small>${label}</small><strong class="${tone(a.trend)}">${esc(a.trend)}</strong><small>${esc(a.bar)} · ${a.history} closed candles</small>`;
    } catch (err) {
      box.textContent = label + ' · ' + err.message;
    }
  }
}
async function loadChart() {
  syncFrames();
  let e = epoch,
    i = $('interval').value;
  status('chartStatus', 'Loading chart…');
  try {
    let d = i === '1day' && daily ? daily : await api('/api/trade-plan', 'POST', query(i));
    if (e !== epoch || i !== $('interval').value) return;
    chartData = d;
    offset = 0;
    count = 70;
    renderAnalysis();
    status('chartStatus', 'Completed candle: ' + d.analysis.bar);
  } catch (err) {
    if (e === epoch) status('chartStatus', err.message);
  }
}
function renderAnalysis() {
  let a = chartData.analysis;
  $('chartTrend').textContent = a.trend.toUpperCase() + ' · ' + a.signal;
  $('chartTrend').className = tone(a.trend);
  $('chartPlan').innerHTML = planHTML(chartData.plan);
  $('chartWhy').innerHTML = chartData.plan
    ? ['buy', 'hold', 'exit']
        .map(
          (k, i) =>
            `<article><b class="${['green', 'gold', 'red'][i]}">${['Why consider buying?', 'Why wait or hold?', 'Why consider exiting?'][i]}</b><p>${esc(chartData.plan.reasons[k])}</p></article>`,
        )
        .join('')
    : '';
  let v = a.strength || {},
    n = Object.values(v).reduce((s, x) => s + x, 0) || 1;
  $('evidence').innerHTML =
    '<p>' +
    esc(a.explanation) +
    '</p><div class="bar">' +
    [
      ['Bullish', '#00846b'],
      ['Mixed', '#e4b56c'],
      ['Bearish', '#f18097'],
    ]
      .map(([k, c]) => `<span style="width:${(100 * (v[k] || 0)) / n}%;background:${c}"></span>`)
      .join('') +
    '</div><div class="evidencecards">' +
    (a.evidence || []).map((x) => tile(x.name, x.direction, tone(x.direction))).join('') +
    '</div><small>Rule agreement, not probability</small><p>Patterns: ' +
    esc((a.patterns || []).join(', ') || 'None detected') +
    '</p>';
  $('metrics').innerHTML = [
    ['RSI', a.rsi],
    ['EMA 20', a.ema20],
    ['EMA 50', a.ema50],
    ['MACD', a.macd],
    ['Relative volume', a.relative_volume],
    ['Support', a.support],
    ['Resistance', a.resistance],
  ]
    .map(([k, x]) => tile(k, fmt(x)))
    .join('');
  draw();
  size();
}
let visible = [];
function draw() {
  if (!chartData) return;
  let a = chartData.analysis,
    rows = chartData.rows,
    end = Math.max(1, rows.length - offset);
  visible = rows.slice(Math.max(0, end - count), end);
  let lo = Math.min(...visible.map((r) => r.low)),
    hi = Math.max(...visible.map((r) => r.high));
  if ($('levels76').checked && quoteData?.price > 0 && offset === 0) {
    lo = Math.min(lo, quoteData.price);
    hi = Math.max(hi, quoteData.price);
  }
  let unused76 = 0,
    y = (p) => 20 + ((hi - p) / (hi - lo || 1)) * 220,
    dx = 590 / visible.length,
    max = Math.max(1, ...visible.map((r) => r.volume)),
    s = '';
  for (let j = 0; j < 5; j++) {
    let p = lo + ((hi - lo) * j) / 4;
    s += `<path d="M10 ${y(p)}H600" stroke="#73839d55" stroke-dasharray="4 4"/><text x="610" y="${y(p) + 4}" font-size="12" fill="currentColor">${fmt(p)}</text>`;
  }
  visible.forEach((r, i) => {
    let x = 10 + (i + 0.5) * dx,
      c = r.close >= r.open ? '#37c994' : '#ed7391',
      h = (40 * r.volume) / max;
    s += `<g opacity="${r === rows.at(-1) && $('interval').value !== '1year' ? 0.5 : 1}"><path d="M${x} ${y(r.high)}V${y(r.low)}" stroke="${c}"/><rect x="${x - dx * 0.3}" y="${Math.min(y(r.open), y(r.close))}" width="${dx * 0.6}" height="${Math.max(1, Math.abs(y(r.open) - y(r.close)))}" fill="${c}"/><rect x="${x - dx * 0.3}" y="${290 - h}" width="${dx * 0.6}" height="${h}" fill="${c}" opacity="${$('vol76').checked ? 0.4 : 0}"/></g>`;
    if (r.time === a.bar && a.patterns?.length)
      s += `<circle cx="${x}" cy="${Math.max(7, y(r.high) - 7)}" r="4" fill="#eac16d"/>`;
  });
  for (let [name, p, c] of [
    ['Support', a.support, '#00846b'],
    ['Resistance', a.resistance, '#ed7391'],
    ['Latest quote', offset === 0 ? quoteData?.price : null, '#73b7ff'],
    ['Buy trigger', chartData.plan?.buy, '#8c9cff'],
    ['Exit', chartData.plan?.exit, '#ed7391'],
    ['Target', chartData.plan?.target, '#00846b'],
  ])
    if ($('levels76').checked && Number.isFinite(p) && p >= lo && p <= hi)
      s += `<path d="M10 ${y(p)}H600" stroke="${c}" stroke-dasharray="${name === 'Latest quote' ? 'none' : '5 4'}"/><text x="12" y="${y(p) - 4}" fill="${c}" font-size="11">${name} ${fmt(p)}</text>`;
  if ($('ema76').checked) {
    let ema = rows[0].close,
      vals = rows.map((r) => (ema = ema + (2 / 21) * (r.close - ema)));
    let start = end - visible.length;
    s += `<polyline points="${visible.map((r, i) => 10 + (i + 0.5) * dx + ',' + y(vals[start + i])).join(' ')}" fill="none" stroke="#b59afa" stroke-width="1.5"/>`;
  }
  $('chart').innerHTML = s;
  $('candleRead').textContent =
    visible.length + ' candles · Latest forming candle faded · Out-of-view levels hidden';
}
$('chart').onpointermove = $('chart').onpointerdown = (e) => {
  if (!visible.length) return;
  let pt = $('chart').createSVGPoint();
  pt.x = e.clientX;
  pt.y = e.clientY;
  let x = pt.matrixTransform($('chart').getScreenCTM().inverse()).x;
  if (x < 10 || x > 600) return;
  let r = visible[Math.min(visible.length - 1, Math.floor(((x - 10) / 590) * visible.length))];
  $('candleRead').textContent =
    `${r.time} · O ${fmt(r.open)} · H ${fmt(r.high)} · L ${fmt(r.low)} · C ${fmt(r.close)} · V ${fmt(r.volume)}`;
};
$('zoomIn').onclick = () => {
  count = Math.max(8, Math.floor(count * 0.7));
  draw();
};
$('zoomOut').onclick = () => {
  count = Math.min(250, Math.ceil(count * 1.4));
  draw();
};
$('older').onclick = () => {
  if (chartData) offset = Math.min(chartData.rows.length - 1, offset + Math.floor(count / 2));
  draw();
};
$('newer').onclick = () => {
  offset = Math.max(0, offset - Math.floor(count / 2));
  draw();
};
function size() {
  let p = chartData?.plan,
    c = +$('capital').value,
    r = +$('risk').value;
  $('size').textContent =
    p && c > 0 && r > 0 && r <= 100
      ? 'Maximum whole units: ' +
        Math.floor(Math.min(c / p.buy, (c * r) / 100 / (p.buy - p.exit))) +
        ' before fees / slippage.'
      : 'Enter valid capital and risk; a valid trade plan is required.';
}
$('capital').oninput = $('risk').oninput = size;
function cleanNews(t) {
  return String(t || '')
    .replace(/\[([^\]]+)\]\(https?:\/\/[^)]+\)/g, '$1')
    .replace(/\*\*|`/g, '')
    .trim();
}
function newsRender(d) {
  $('newsTitle').textContent = selected.symbol + ' · News intelligence';
  if (!d) {
    $('newsBody').innerHTML =
      '<div class="newsbottom"><b>No saved research yet</b><p>Use Research news to request a sourced report. Opening this tab is free.</p></div>';
    $('newsOverview').textContent = 'No saved research.';
    return;
  }
  let t = d.text || '',
    sent = d.sentiment || 'UNKNOWN',
    normalized = t
      .replace(/\*\*/g, '')
      .replace(/^\s*[-#]+\s*(?=(HEADLINE|PUBLISHED|EVENT|IMPACT|SUMMARY|WHY|SOURCE|RISKS|CATALYSTS):)/gim, '');
  let parts = normalized.split(/^\s*HEADLINE:\s*/im),
    intro = parts.shift(),
    counts = { positive: 0, negative: 0, neutral: 0 },
    cards = [];
  for (let p of parts) {
    let lines = p.split(/\n/),
      title = lines.shift(),
      fields = {},
      key = '';
    for (let l of lines) {
      let m = l.match(/^\s*(PUBLISHED|EVENT|IMPACT|SUMMARY|WHY|SOURCE|RISKS|CATALYSTS):\s*(.*)/i);
      if (m) {
        key = m[1].toUpperCase();
        fields[key] = m[2];
      } else if (key && l.trim()) fields[key] += ' ' + l.trim();
    }
    let impact = (fields.IMPACT || 'UNKNOWN').trim().toLowerCase(),
      cl = ['positive', 'negative', 'neutral'].includes(impact) ? impact : 'unknown',
      url = (fields.SOURCE || '').trim(),
      source = (d.sources || []).find((s) => s.url === url);
    if (cl !== 'unknown') counts[cl]++;
    cards.push(
      `<article class="newsitem ${cl}"><div class="newshead"><span class="tag ${cl === 'positive' ? 'green' : cl === 'negative' ? 'red' : 'gold'}">${esc(impact.toUpperCase())}</span><small>${esc(fields.PUBLISHED || 'Date unknown')}</small></div><h3>${esc(cleanNews(title))}</h3><small>Event: ${esc(fields.EVENT || 'Unknown')}</small><p>${esc(cleanNews(fields.SUMMARY) || 'See full research')}</p><div class="impact"><b>Why it matters</b><p>${esc(cleanNews(fields.WHY) || 'See full research')}</p></div>${source && /^https?:\/\//i.test(url) ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">Read original source ↗</a>` : '<small>Source not matched to a citation; verify before acting.</small>'}</article>`,
    );
  }
  let bottom = cleanNews(intro)
      .replace(/^SENTIMENT:\s*\w+\s*/i, '')
      .trim(),
    legacy = !cards.length;
  let short = legacy
    ? 'Saved report uses an older or unstructured format. Open the full report below or request fresh research for individual story cards.'
    : bottom;
  let risk = normalized.match(/^RISKS:\s*(.*)/im)?.[1],
    catalyst = normalized.match(/^CATALYSTS:\s*(.*)/im)?.[1];
  $('newsOverview').innerHTML =
    `<b class="${tone(sent)}">${esc(sent)}</b><p>${esc(d.checked_at)}</p><p class="muted">${legacy ? 'Older report · See news tab' : esc(bottom.slice(0, 200))}</p>`;
  $('newsBody').innerHTML =
    `<div class="newsbottom"><div class="newshead"><div><div class="eyebrow">NEWS OUTLOOK</div><h2 class="${tone(sent)}">${esc(sent)}</h2></div><small>${esc(d.checked_at)}</small></div><p>${esc(short || 'No concise summary provided.')}</p></div>${legacy ? '' : `<div class="newsstat"><div><small>Positive</small><b class="green">${counts.positive}</b></div><div><small>Neutral</small><b class="gold">${counts.neutral}</b></div><div><small>Negative</small><b class="red">${counts.negative}</b></div></div><h3>Latest research stories</h3><div class="newsgrid">${cards.join('')}</div><small class="muted">Counts describe classified stories, not a probability of price movement.</small>`}${risk || catalyst ? `<div class="newsbottom"><h3>Risks & upcoming catalysts</h3>${risk ? '<p><b>Risks:</b> ' + esc(cleanNews(risk)) + '</p>' : ''}${catalyst ? '<p><b>Catalysts:</b> ' + esc(cleanNews(catalyst)) + '</p>' : ''}</div>` : ''}<details><summary>Read full research report</summary><pre>${esc(cleanNews(t))}</pre></details><h3>Retrieved sources</h3>${
      (d.sources || [])
        .filter((s) => /^https?:\/\//i.test(s.url))
        .map(
          (s) =>
            `<div class="item"><a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.title || s.url)} ↗</a></div>`,
        )
        .join('') || '<p>No source citations available.</p>'
    }`;
}
async function loadNews() {
  let e = epoch;
  try {
    let d = await api('/api/cached-news?' + params());
    if (e === epoch) newsRender(d);
  } catch (err) {
    if (e === epoch) status('newsStatus', err.message);
  }
}
$('research').onclick = () =>
  task(
    'newsStatus',
    async () => {
      let e = epoch,
        d = await api('/api/research', 'POST', query());
      if (e === epoch) newsRender(d);
    },
    $('research'),
  );
async function loadWatch() {
  let e = epoch,
    rows = await api('/api/watch');
  if (e !== epoch) return;
  let w = rows.find(
    (x) => x.symbol === selected.symbol && x.exchange.toUpperCase() === selected.exchange.toUpperCase(),
  );
  $('monitor').checked = !!w?.enabled;
  $('monitorStatus').textContent = rows.filter((x) => x.enabled).length + ' active monitors';
  $('watch').innerHTML = rows
    .map(
      (x) =>
        `<div class="item row"><span>${esc(x.symbol)} ${esc(x.exchange)} · ${x.enabled ? 'On' : 'Off'}</span><button data-s="${esc(x.symbol)}" data-e="${esc(x.exchange)}">Open</button></div>`,
    )
    .join('');
  $('watch')
    .querySelectorAll('button')
    .forEach((b) => (b.onclick = () => selectStock(b.dataset.s, b.dataset.e)));
}
$('monitor').onchange = async () => {
  let e = epoch,
    b = $('monitor'),
    value = b.checked;
  b.disabled = true;
  try {
    await api('/api/watch', 'POST', { ...query(), enabled: value });
    await loadWatch();
    window.workspace?.refreshMini8(true);
  } catch (err) {
    if (e === epoch) {
      b.checked = !value;
      status('monitorStatus', err.message);
    }
  } finally {
    b.disabled = false;
  }
};
async function loadAlerts() {
  let e = epoch,
    rows = await api('/api/price-alerts');
  if (e !== epoch || $('alertRows').querySelector('.pressing')) return;
  $('alertRows').innerHTML =
    rows
      .filter((a) => a.symbol === selected.symbol && a.exchange.toUpperCase() === selected.exchange.toUpperCase())
      .map(
        (a) =>
          `<div class="item"><div class="row"><b>${esc(a.symbol)} ${esc({ above: 'crosses above', below: 'crosses below', at_above: 'at or above', at_below: 'at or below' }[a.direction] || a.direction)} ${fmt(a.target)}</b><span class="tag">${esc(a.monitor_state || (a.enabled ? 'Saved' : 'Off'))}</span></div><p class="muted">${esc(a.purpose)} · ${a.repeat ? 'Recurring' : 'Once'} · Fired ${a.fired} · Last observed ${fmt(a.last_price)} · ${esc(a.checked || 'Awaiting first quote')} UTC</p><p class="muted">${esc(a.monitor_reason || '')}</p>${a.delivery ? `<p class="muted">Notification: ${esc(a.delivery.state)} · ${esc(a.delivery.detail)}</p>` : ''}${a.error ? '<p class="red">' + esc(a.error) + '</p>' : ''}<div class="controls"><button data-toggle="${a.id}" data-on="${a.enabled ? 'false' : 'true'}">${a.enabled ? 'Disable' : 'Enable'}</button><button data-delete="${a.id}" class="holdRemove" title="Hold for 0.85 seconds to remove">Hold to remove</button></div></div>`,
      )
      .join('') || '<p>No custom alerts for selected stock.</p>';
  $('alertRows')
    .querySelectorAll('[data-toggle]')
    .forEach(
      (b) =>
        (b.onclick = () =>
          task(
            'alertStatus',
            async () => {
              await api('/api/price-alerts/' + b.dataset.toggle, 'PATCH', { enabled: b.dataset.on === 'true' });
              await loadAlerts();
              window.pearlAlertsChanged?.();
            },
            b,
          )),
    );
  $('alertRows')
    .querySelectorAll('[data-delete]')
    .forEach(
      (b) =>
        (b.onconfirm = () =>
          task(
            'alertStatus',
            async () => {
              await api('/api/price-alerts/' + b.dataset.delete, 'DELETE');
              await loadAlerts();
              window.pearlAlertsChanged?.();
            },
            b,
          )),
    );
  let [events, health] = await Promise.all([api('/api/events'), api('/api/scan-status')]);
  if (e !== epoch) return;
  alertData76 = events;
  renderAlerts76();
  $('health').innerHTML =
    health
      .map(
        (x) =>
          `<div class="item"><b>${esc(x.symbol)} · ${esc(x.state)}</b><p>${esc(x.detail)}</p><small>${esc(x.stamp)} UTC</small></div>`,
      )
      .join('') || 'No scans recorded.';
}
$('alertForm').onsubmit = (e) => {
  e.preventDefault();
  task(
    'alertStatus',
    async () => {
      await api('/api/price-alerts', 'POST', {
        ...query(),
        direction: $('direction').value,
        target: +$('target').value,
        purpose: $('purpose').value,
        repeat: $('repeat').value === 'true',
        enable_live: $('alertEnableLive').checked,
      });
      await loadAlerts();
      rtRefresh(true);
      window.pearlAlertsChanged?.();
    },
    e.submitter,
  );
};
async function loadHoldings(value = false) {
  let rows = await api('/api/portfolio'),
    totals = {};
  $('holdings').replaceChildren();
  $('portfolioTotals').replaceChildren();
  for (let h of rows) {
    let box = document.createElement('div');
    box.className = 'item';
    let label = document.createElement('b');
    label.textContent = `${h.symbol} ${h.exchange} · ${h.quantity} units @ ${h.cost} ${h.currency}`;
    let p = document.createElement('p');
    p.textContent = 'Quote not requested';
    let del = document.createElement('button');
    del.textContent = 'Remove';
    del.onclick = () =>
      task(
        'portfolioStatus',
        async () => {
          await api('/api/portfolio/' + h.id, 'DELETE');
          await loadHoldings();
        },
        del,
      );
    box.append(label, p, del);
    $('holdings').append(box);
    if (value) {
      let t = (totals[h.currency] ??= { cost: 0, value: 0, missing: 0 });
      t.cost += h.quantity * h.cost;
      try {
        let d = await api('/api/quote', 'POST', h);
        if (d.currency !== h.currency || d.price == null) throw Error('Currency mismatch or unavailable quote');
        let v = d.price * h.quantity;
        t.value += v;
        p.textContent = 'Value ' + fmt(v) + ' · P/L ' + fmt(v - h.quantity * h.cost) + ' ' + h.currency;
        p.className = v >= h.quantity * h.cost ? 'green' : 'red';
      } catch (e) {
        t.missing++;
        p.textContent = e.message;
      }
    }
  }
  if (value)
    $('portfolioTotals').innerHTML = Object.entries(totals)
      .map(
        ([c, t]) =>
          tile(c + ' invested', fmt(t.cost)) +
          tile(c + ' value', t.missing ? 'Partial: ' + fmt(t.value) : fmt(t.value)) +
          tile(c + ' P/L', t.missing ? 'Incomplete' : fmt(t.value - t.cost)),
      )
      .join('');
  if (!rows.length) $('holdings').textContent = 'No holdings.';
}
$('holdingForm').onsubmit = (e) => {
  e.preventDefault();
  task(
    'portfolioStatus',
    async () => {
      await api('/api/portfolio', 'POST', {
        ...query(),
        quantity: +$('qty').value,
        cost: +$('cost').value,
        currency: $('currency').value.toUpperCase(),
      });
      await loadHoldings();
    },
    e.submitter,
  );
};
$('valueHoldings').onclick = () => task('portfolioStatus', () => loadHoldings(true), $('valueHoldings'));
async function loadDiscovery() {
  discovery = await api('/api/discovery');
  $('scanToggle').textContent = discovery.enabled ? 'Disable automatic discovery' : 'Enable automatic discovery';
  renderDiscovery();
}
function renderDiscovery() {
  if (!discovery) return;
  let market = $('market').value,
    max = +$('maxPrice').value,
    rows = discovery.rows.filter(
      (x) =>
        (market === 'all' || (market === 'crypto' ? x.symbol.includes('/') : x.exchange === market)) &&
        (!max || (x.close != null && x.close <= max)),
    );
  let rank = (x) => (x.signal === 'BUY WATCH' ? 0 : x.trend === 'Bullish' ? 1 : x.signal === 'WAIT' ? 2 : 3);
  rows.sort((a, b) => rank(a) - rank(b) || (b.relative_volume || 0) - (a.relative_volume || 0));
  $('discoverRows').innerHTML =
    rows
      .map(
        (x) =>
          `<div class="item"><div class="row"><b>${esc(x.symbol)} · ${esc(x.exchange)}</b><b class="${tone(x.trend)}">${esc(x.signal)}</b></div><p>Closed price ${fmt(x.close)} ${esc(x.currency)} · RSI ${fmt(x.rsi)} · Relative volume ${fmt(x.relative_volume)}</p>${sparkline76(x.sparkline)}<small>${esc(x.stamp)} UTC · News not verified</small><div><button data-s="${esc(x.symbol)}" data-e="${esc(x.exchange)}">Analyze selected stock →</button></div></div>`,
      )
      .join('') || '<p>No matching scans yet. Enable discovery; it scans one candidate per background cycle.</p>';
  $('discoverRows')
    .querySelectorAll('button')
    .forEach(
      (b) =>
        (b.onclick = () => {
          show('overview');
          selectStock(b.dataset.s, b.dataset.e);
        }),
    );
}
$('scanToggle').onclick = () =>
  task(
    'discoverStatus',
    async () => {
      await api('/api/discovery', 'POST', { enabled: !discovery?.enabled });
      await loadDiscovery();
    },
    $('scanToggle'),
  );
$('scanRefresh').onclick = () => task('discoverStatus', loadDiscovery, $('scanRefresh'));
$('market').onchange = $('maxPrice').oninput = renderDiscovery;
async function loadSettings() {
  let [p, m] = await Promise.all([api('/api/preferences'), api('/api/monitor')]);
  $('mode').value = p.mode;
  $('limit').value = p.daily_limit;
  $('limit').max = p.server_limit;
  $('usage').innerHTML =
    tile('AI attempts today', m.used + ' / ' + m.limit) +
    tile('Technical scan', Math.round(m.scan_seconds / 60) + ' min') +
    tile('Price alert cycle', Math.round(p.price_interval / 60) + ' min');
  $('settingsStatus').textContent =
    'Server daily cap: ' + p.server_limit + ' · Quote cycles may take longer for multiple tickers.';
}
$('settingsForm').onsubmit = (e) => {
  e.preventDefault();
  task(
    'settingsStatus',
    async () => {
      await api('/api/preferences', 'POST', { mode: $('mode').value, daily_limit: +$('limit').value });
      await loadSettings();
    },
    e.submitter,
  );
};
async function reg() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window))
    throw Error('Push unsupported; use compatible installed web app');
  await navigator.serviceWorker.register('/sw.js');
  return navigator.serviceWorker.ready;
}
$('pushOn').onclick = () =>
  task(
    'pushStatus',
    async () => {
      if (!('Notification' in window)) throw Error('Notifications unsupported');
      if ((await Notification.requestPermission()) !== 'granted') throw Error('Permission not granted');
      let r = await reg(),
        k = (await api('/api/push-key')).key,
        raw = Uint8Array.from(
          atob(k.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (k.length % 4)) % 4)),
          (c) => c.charCodeAt(0),
        ),
        s =
          (await r.pushManager.getSubscription()) ||
          (await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: raw }));
      await api('/api/push-subscribe', 'POST', s.toJSON());
    },
    $('pushOn'),
  );
$('pushOff').onclick = () =>
  task(
    'pushStatus',
    async () => {
      let r = await reg(),
        s = await r.pushManager.getSubscription();
      if (s) {
        await api('/api/push-unsubscribe', 'POST', s.toJSON());
        await s.unsubscribe();
      }
    },
    $('pushOff'),
  );
$('testPush').onclick = () =>
  task(
    'pushStatus',
    async () => {
      await api('/api/test-alert', 'POST');
      await loadAlerts();
    },
    $('testPush'),
  );
function selectStock(s, e) {
  s = s.trim().toUpperCase();
  e = e.trim().toUpperCase();
  if (!/^[A-Z0-9./_-]{1,24}$/.test(s)) {
    status('globalStatus', 'Invalid ticker');
    return;
  }
  epoch++;
  nearData72 = null;
  selected = { symbol: s, exchange: e, interval: '1day' };
  $('symbol').value = s;
  $('exchange').value = e;
  try {
    localStorage.setItem('tradeintel.selection', JSON.stringify(selected));
  } catch (_) {}
  quoteData = daily = chartData = null;
  visible = [];
  $('qname').textContent = s;
  $('logo').textContent = s.slice(0, 4);
  $('price').textContent = '—';
  $('change').textContent = $('qmeta').textContent = '';
  $('qtime').textContent = 'Loading…';
  $('verdict').textContent = 'Analyzing ' + s + '…';
  $('verdictDetail').textContent = '';
  for (let id of ['overviewPlan', 'frames', 'chartPlan', 'chart', 'metrics', 'evidence', 'chartWhy', 'alertRows'])
    $(id).replaceChildren();
  $('chartTrend').textContent = 'Awaiting analysis';
  $('newsStatus').textContent = '';
  $('target').value = '';
  $('currency').value = '';
  $('monitor').checked = false;
  $('priceContext').hidden = true;
  newsRender(null);
  $('finnNewsBody').replaceChildren();
  $('finnNewsStatus').textContent = '';
  if (tab === 'news') loadFinnNews();
  status('globalStatus', '');
  clockData72 = null;
  $('clockState').textContent = 'Loading session…';
  tickClock72();
  loadClock72();
  if (boot73) {
    nearData72 = null;
    nearRender72('Use Refresh to analyze current price.');
  } else {
    nearData72 = null;
    nearRender72();
  }
  const observations = Promise.all([loadQuote(), loadDaily()]);
  if (!boot73)
    observations.then(() => {
      if (selected.symbol === s && selected.exchange === e && !(window.workspace?.mode==='Desk 5m' && workspace.US())) loadNear72();
    });
  window.selectionReady = observations;
  loadNews();
  loadWatch().catch((err) => status('monitorStatus', err.message));
  if (tab === 'charts') loadChart();
  if (tab === 'alerts') loadAlerts().catch((err) => status('alertStatus', err.message));
}
$('quoteRefresh').onclick = async () => {
  await loadQuote();
  await loadNear72();
};
$('allframes').onclick = loadFrames;
$('chartRun').onclick = loadChart;
$('interval').onchange = () => {
  chartData = null;
  visible = [];
  for (let id of ['chart', 'chartPlan', 'metrics', 'evidence', 'chartWhy']) $(id).replaceChildren();
  $('chartTrend').textContent = 'Awaiting analysis';
  loadChart();
};
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt = e;
});
$('install').onclick = async () => {
  if (installPrompt) {
    await installPrompt.prompt();
    installPrompt = null;
  } else
    $('installHelp').textContent =
      'iPhone: Safari Share → Add to Home Screen. Android/Desktop: browser menu → Install app.';
};
if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) $('install').hidden = true;
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
let searchSeq72 = 0,
  searchTimer72,
  searchMarket72 = 'All',
  suggestions72 = [],
  suggestIndex72 = -1,
  nearSeq72 = 0,
  nearData72 = null,
  horizon72 = 'swing',
  clockData72 = null,
  clockSeq72 = 0;
const horizons72 = [
  ['intraday', 'Intraday · 15 min'],
  ['swing', '5-day swing · hourly'],
  ['month', '1 month · daily'],
  ['long', 'Long term · weekly'],
];
function closeSuggest72() {
  clearTimeout(searchTimer72);
  searchSeq72++;
  $('suggest72').hidden = true;
  $('symbol').setAttribute('aria-expanded', 'false');
  $('symbol').removeAttribute('aria-activedescendant');
  suggestions72 = [];
  suggestIndex72 = -1;
}
function choose72(d) {
  closeSuggest72();
  window.pearlAnalyze(d.symbol, d.exchange || '');
}
function queueSearch72() {
  clearTimeout(searchTimer72);
  let q = $('symbol').value.trim(),
    seq = ++searchSeq72;
  $('suggest72').hidden = false;
  $('symbol').setAttribute('aria-expanded', 'true');
  $('suggestList72').replaceChildren();
  suggestions72 = [];
  suggestIndex72 = -1;
  $('suggestStatus72').textContent = q.length < 2 ? 'Type at least 2 characters' : 'Searching instruments…';
  if (q.length < 2) return;
  searchTimer72 = setTimeout(async () => {
    try {
      let rows = await api('/api/symbol-search?' + new URLSearchParams({ q, market: searchMarket72 }));
      if (seq !== searchSeq72) return;
      suggestions72 = rows;
      $('suggestStatus72').textContent = rows.length
        ? '↑ ↓ to navigate · Enter to select'
        : 'No matches. Try another name or ticker.';
      $('suggestList72').innerHTML = rows
        .map(
          (d, i) =>
            `<button type="button" role="option" id="suggest72_${i}" data-index="${i}" aria-selected="false"><span class="slogo72">${esc(d.symbol.slice(0, 4))}</span><span><b>${esc(d.symbol)}</b><small>${esc(d.name)}</small></span><span style="text-align:right"><b>${esc(d.exchange)}</b><small>${esc(d.type)} · ${esc(d.currency)}</small></span></button>`,
        )
        .join('');
      $('suggestList72')
        .querySelectorAll('button')
        .forEach((b) => (b.onclick = () => choose72(rows[+b.dataset.index])));
    } catch (e) {
      if (seq === searchSeq72) $('suggestStatus72').textContent = e.message;
    }
  }, 450);
}
for (let [v, l] of [
  ['All', 'All'],
  ['US', 'US stocks'],
  ['India', 'India'],
  ['Crypto', 'Crypto'],
  ['ETF', 'ETFs'],
]) {
  let b = document.createElement('button');
  b.type = 'button';
  b.textContent = l;
  b.className = v === 'All' ? 'active' : '';
  b.onclick = () => {
    searchMarket72 = v;
    $('searchFilters72')
      .querySelectorAll('button')
      .forEach((x) => x.classList.toggle('active', x === b));
    queueSearch72();
  };
  $('searchFilters72').append(b);
}
$('symbol').addEventListener('input', queueSearch72);
$('symbol').addEventListener('focus', queueSearch72);
$('symbol').addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    closeSuggest72();
    return;
  }
  if ($('suggest72').hidden || !suggestions72.length) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    suggestIndex72 =
      e.key === 'ArrowDown'
        ? (suggestIndex72 + 1) % suggestions72.length
        : suggestIndex72 <= 0
          ? suggestions72.length - 1
          : suggestIndex72 - 1;
    $('suggestList72')
      .querySelectorAll('button')
      .forEach((b, i) => {
        b.classList.toggle('active', i === suggestIndex72);
        b.setAttribute('aria-selected', String(i === suggestIndex72));
        if (i === suggestIndex72) b.scrollIntoView({ block: 'nearest' });
      });
    $('symbol').setAttribute('aria-activedescendant', 'suggest72_' + suggestIndex72);
  }
  if (e.key === 'Enter' && suggestIndex72 >= 0) {
    e.preventDefault();
    choose72(suggestions72[Math.max(0, suggestIndex72)]);
  }
});
document.addEventListener('click', (e) => {
  if (!e.target.closest('.searchwrap72')) closeSuggest72();
});
function tickClock72() {
  let d = clockData72;
  $('clockProgress').style.width = '0%';
  if (!d) {
    $('clockDigits').textContent = '—';
    return;
  }
  $('clockExchange').textContent = (d.exchange || 'MARKET') + ' · REGULAR SESSION';
  $('clockState').textContent =
    d.state === 'open'
      ? '● REGULAR SESSION OPEN'
      : d.state === 'closed'
        ? '● REGULAR SESSION CLOSED'
        : d.state === 'continuous'
          ? '● 24/7 MARKET'
          : 'SESSION UNKNOWN';
  $('clockState').style.color = d.state === 'open' || d.state === 'continuous' ? 'var(--green)' : 'var(--gold)';
  $('clockLabel').textContent =
    d.state === 'open' ? 'Closes in' : d.state === 'closed' ? 'Opens in' : 'Regular session';
  if (d.state === 'continuous') {
    $('clockDigits').textContent = '24 / 7';
    $('clockNote').textContent = 'Continuous market; venue interruptions possible.';
    return;
  }
  if (!d.boundary) {
    $('clockDigits').textContent = '—';
    $('clockNote').textContent = d.reason || 'Calendar unavailable.';
    return;
  }
  let diff = Math.max(0, Math.ceil((Date.parse(d.boundary) - Date.now()) / 1000));
  $('clockDigits').textContent = [Math.floor(diff / 3600), Math.floor((diff % 3600) / 60), diff % 60]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');
  $('clockNote').textContent =
    'Scheduled ' +
    (d.state === 'open' ? 'close' : 'open') +
    ' · ' +
    new Date(d.boundary).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) +
    ' IST · Not a halt feed';
  let x = d.extended_session;
  if (x) {
    let active = Date.now() >= Date.parse(x.start) && Date.now() < Date.parse(x.end);
    $('clockNote').textContent +=
      ' · Nasdaq ' +
      x.session +
      (active ? ' scheduled active until ' : ' next scheduled start ') +
      new Date(active ? x.end : x.start).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) +
      ' IST · Extended feed unverified; background monitoring regular only';
  }
  if (d.state === 'open')
    $('clockProgress').style.width =
      Math.max(
        0,
        Math.min(100, (100 * (Date.now() - Date.parse(d.start))) / (Date.parse(d.end) - Date.parse(d.start))),
      ) + '%';
  if (diff === 0) {
    clockData72 = null;
    loadClock72();
  }
}
async function loadClock72() {
  let seq = ++clockSeq72,
    e = epoch;
  try {
    let d = await api(
      '/api/market-clock?' +
        new URLSearchParams({ exchange: quoteData?.exchange || selected.exchange, symbol: selected.symbol }),
    );
    if (seq !== clockSeq72 || e !== epoch) return;
    clockData72 = d;
    tickClock72();
  } catch (_) {
    if (e === epoch) {
      clockData72 = null;
      $('clockState').textContent = 'Session unavailable';
      tickClock72();
    }
  }
}
function visual75(d) {
  const r = d.roadmap;
  if (!r)
    return '<div class="v75box"><h3>Visual price roadmap</h3><p>Not enough completed candles or valid price data.</p></div>';
  const fmt75 = (v) =>
      esc(
        Number(v).toLocaleString(undefined, {
          maximumFractionDigits: Math.abs(v) < 1 ? 4 : 2,
          minimumFractionDigits: 2,
        }) + (d.currency ? ' ' + d.currency : ''),
      ),
    zone = (z) => fmt75(z.low) + (z.high !== z.low ? ' – ' + fmt75(z.high) : ''),
    line = (z, label, side) =>
      `<div class="v75line ${side}"><div><strong>${zone(z)}</strong><span>${esc(label)}</span></div><button type="button" data-quick72="${side === 'support' ? 'risk' : 'buy'}" data-value72="${side === 'support' ? z.low : z.high}">Set alert</button></div>`;
  let rows =
    r.resistance
      .slice()
      .reverse()
      .map((z, i) =>
        line(
          z,
          i === r.resistance.length - 1 ? 'Nearest resistance / recovery confirmation' : 'Higher resistance zone',
          'resistance',
        ),
      )
      .join('') +
    `<div class="v75line current"><div><strong>${fmt75(r.price)}</strong><span>Current reference price</span></div></div>` +
    r.support.map((z, i) => line(z, i === 0 ? 'Nearest support' : 'Lower support zone', 'support')).join('');
  const points = [...r.bull, ...r.bear],
    lo = Math.min(...points),
    hi = Math.max(...points),
    span = hi - lo || r.price * 0.01,
    y = (p) => 28 + ((hi - p) / span) * 126;
  const path = (a, c) =>
    a.length < 2
      ? ''
      : `<polyline points="${a.map((p, i) => `${25 + i * 125},${y(p)}`).join(' ')}" fill="none" stroke="${c}" stroke-width="2.5" stroke-dasharray="6 4"/>${a
          .slice(1)
          .map((p, i) => `<circle cx="${150 + i * 125}" cy="${y(p)}" r="4" fill="${c}"/>`)
          .join('')}`;
  const scenario = (a, side) => (a.length < 2 ? 'No observed level on this side' : a.map(fmt75).join(' → '));
  return `<div class="v75grid"><div class="v75box"><div class="eyebrow">OBSERVED PRICE ZONES</div><h3>Support &amp; resistance roadmap</h3>${rows}<small>Confirmed pivots and recent extremes · schematic spacing · ${r.lookback} completed candles. Zones are not guaranteed barriers.</small></div><div class="v75box"><div class="eyebrow">CONDITIONAL SCENARIOS</div><h3>Market direction outlook</h3><h2 class="${r.bias === 'Bullish' ? 'green' : r.bias === 'Bearish' ? 'red' : 'gold'}">${esc(r.bias)}${r.bias === 'Neutral' ? ' — direction unclear' : ' bias'}</h2><p>${esc(r.reason)}</p><svg viewBox="0 0 310 183" width="100%" role="img" aria-label="Conditional bullish and bearish price paths, not a time forecast"><path d="M25 28V154M25 ${y(r.price)}H300" stroke="currentColor" opacity=".25" stroke-dasharray="3 4"/>${path(r.bull, '#65dcb0')}${path(r.bear, '#ff8097')}<circle cx="25" cy="${y(r.price)}" r="5" fill="#79b4ff"/><text x="25" y="174" fill="currentColor" font-size="11">Reference</text><text x="299" y="174" text-anchor="end" fill="currentColor" font-size="11">Possible levels</text></svg><div class="v75scenario"><b class="red">↘ Bearish ${r.bias === 'Bearish' ? '— favoured' : 'alternative'}</b><strong>${scenario(r.bear, 'bear')}</strong><p>Requires selling pressure and a confirmed break of support before a lower zone becomes relevant.</p></div><div class="v75scenario"><b class="green">↗ Bullish ${r.bias === 'Bullish' ? '— favoured' : 'alternative'}</b><strong>${scenario(r.bull, 'bull')}</strong><p>Requires recovery through resistance with confirmation before a higher zone becomes relevant.</p></div>${r.evidence.map((x) => `<small class="v75evidence">${esc(x.name)}: ${esc(x.direction)}</small>`).join('')}<p class="muted">Not a forecast of timing or probability. Uses the same quote and candles as the current-price plan; no extra provider request.</p></div></div>`;
}
function nearRender72(message = '') {
  for (let id of ['nearOverview', 'nearCharts']) {
    let d = nearData72;
    let html = `<div class="row"><h3>Current-price trading intelligence</h3><select aria-label="Trading duration" data-horizon72>${horizons72.map(([v, l]) => `<option value="${v}" ${v === horizon72 ? 'selected' : ''}>${l}</option>`).join('')}</select></div>`;
    if (!d) {
      html += `<p class="muted" style="margin-top:10px">${esc(message || 'Loading local price analysis…')}</p>`;
    } else {
      let card = (title, value, reason, cls) =>
        `<div class="tile"><div class="eyebrow">${title}</div><strong class="${cls}">${esc(value)}</strong><p>${esc(reason || 'Not available')}</p></div>`;
      let lv = (title, x, cls, kind) =>
        `<div class="tile ${cls}"><div class="eyebrow">${title}</div><strong>${x ? esc(priceFmt(x.price)) : 'Not found'}</strong><p>${x ? esc(x.basis + ' · ' + (x.distance_pct >= 0 ? '+' : '') + x.distance_pct.toFixed(2) + '% from quote') : 'No supported nearby level within the volatility limit.'}</p>${x ? `<button type="button" data-quick72="${kind}" data-value72="${x.price}">Set price alert</button>` : ''}</div>`;
      html += `<p class="muted" style="margin-top:10px">Reference ${esc(priceFmt(d.price))} · ${esc(d.quote_time || 'timestamp unavailable')} · ${esc(d.interval)} completed candle ${esc(d.bar || '—')} · quotes may be delayed.</p><div class="now72">${card('Should I buy now?', d.buy_now, d.reason, d.buy_now === 'BUY WATCH' ? 'green' : 'gold')}${card('Should I sell now?', d.sell_now, d.sell_reason || d.reason, d.sell_now === 'REASSESS' ? 'red' : 'gold')}</div><div class="grid tradelevels">${lv('Closest buy trigger', d.entry || d.buy, 'buy', 'buy')}${lv('Closest downside exit', d.risk, 'sell', 'risk')}${lv('Potential profit exit', d.profit, 'target', 'profit')}${card('Reward / risk', d.rr == null ? 'Unconfirmed' : '1 : ' + d.rr.toFixed(2), d.rr != null && d.rr < (d.min_rr || 2) ? 'Below required reward/risk threshold. Wait.' : 'Based on observed levels, not a price forecast.', 'gold')}</div><small class="muted">Conditional research only. Sell assessment is not personalized to your purchase price. No forced nearby targets.</small>`;
      html += strategyCards784(d);
      html += visual75(d);
    }
    $(id).innerHTML = html;
    $(id).querySelector('[data-horizon72]').onchange = (e) => {
      horizon72 = e.target.value;
      loadNear72();
    };
    $(id)
      .querySelectorAll('[data-quick72]')
      .forEach(
        (b) =>
          (b.onclick = () => {
            show('alerts');
            $('target').value = b.dataset.value72;
            $('direction').value = b.dataset.quick72 === 'risk' ? 'below' : 'above';
            $('purpose').value =
              b.dataset.quick72 === 'risk'
                ? 'Stop loss'
                : b.dataset.quick72 === 'profit'
                  ? 'Take profit'
                  : 'Buy opportunity';
            status('alertStatus', 'Review the price and click Create alert to save.');
          }),
      );
  }
}
async function loadNear72() {
  let seq = ++nearSeq72,
    e = epoch;
  nearData72 = null;
  nearRender72();
  try {
    let d = await api('/api/nearby-plan', 'POST', { ...query(), horizon: horizon72 });
    if (seq !== nearSeq72 || e !== epoch) return;
    nearData72 = d;
    nearRender72();
  } catch (err) {
    if (seq === nearSeq72 && e === epoch) nearRender72(err.message);
  }
}
async function loadResources73() {
  let d = await api('/api/resources'),
    c = d.config;
  renderFinn(d.finnhub, c.mode);
  $('armState').textContent =
    c.mode === 'development'
      ? 'External data and AI paused'
      : c.mode.toUpperCase() + ' · budget protection active';
  $('armMode').value = c.mode;
  $('armBudget').value = c.budget;
  $('armMinute').value = c.minute;
  for (let [id, k] of [
    ['armScan', 'scan'],
    ['armAlerts', 'alerts'],
    ['armDiscover', 'discover'],
    ['armClosed', 'closed'],
  ])
    $(id).checked = c[k];
  $('armMetrics').innerHTML =
    tile('Reserved credits', d.used + ' / ' + c.budget) +
    tile('Remaining', Math.max(0, c.budget - d.used)) +
    tile('Rolling minute', d.minute + ' / ' + c.minute) +
    tile('Cached datasets', d.cached) +
    tile('Cache hits', d.counts.cache || 0) +
    tile('Provider cooldown', d.paused_until > Date.now() / 1000 ? 'Until quota reset' : 'Ready');
  $('armGroups').innerHTML =
    d.groups
      .map(
        (r) =>
          `<div class="item"><b>${esc(r.feature)}</b> · ${esc(r.credits)} credits / ${esc(r.events)} events</div>`,
      )
      .join('') || 'No activity today';
  $('armAudit').innerHTML =
    d.recent
      .map(
        (r) =>
          `<div class="item"><b>${esc(r.feature)} · ${esc(r.symbol)}</b><p>${esc(r.endpoint)} · ${esc(r.result)} · ${esc(r.credits)} credits</p><small>${esc(new Date(r.stamp * 1000).toLocaleString())}</small></div>`,
      )
      .join('') || 'No activity yet';
}
$('armReload').onclick = () => task('armStatus', loadResources73);
$('armMode').onchange = () => {
  $('armBudget').value = { development: 0, manual: 100, economy: 250, active: 750 }[$('armMode').value];
};
$('armForm').onsubmit = (e) => {
  e.preventDefault();
  task('armStatus', async () => {
    await api('/api/resources', 'POST', {
      mode: $('armMode').value,
      budget: Number($('armBudget').value),
      minute: Number($('armMinute').value),
      scan: $('armScan').checked,
      alerts: $('armAlerts').checked,
      discover: $('armDiscover').checked,
      closed: $('armClosed').checked,
    });
    await loadResources73();
  });
};
$('armPause').onclick = () =>
  task('armStatus', async () => {
    await api('/api/resources', 'POST', {
      mode: 'development',
      budget: 0,
      minute: 7,
      scan: false,
      alerts: false,
      discover: false,
      closed: true,
    });
    await loadResources73();
  });
function renderFinn(f, mode) {
  if (!f) return;
  let c = f.config,
    cap = Math.min(c.budget, { development: 0, manual: 100, economy: 300, active: 3000 }[mode] || 0);
  $('finnState').textContent = !f.key_present
    ? 'Key missing'
    : !c.enabled
      ? 'Disabled'
      : mode === 'development'
        ? 'Paused'
        : 'Configured · not live-tested';
  $('finnEnabled').checked = Boolean(c.enabled);
  $('finnBudget').value = c.budget;
  $('finnMinute').value = c.minute;
  $('finnMetrics').innerHTML =
    tile('Calls today', f.used + ' / ' + cap) +
    tile('Rolling minute', f.minute + ' / ' + c.minute) +
    tile('Cached datasets', f.cached) +
    tile('Cooldown', f.paused_until > Date.now() / 1000 ? 'Paused' : 'Ready');
  $('finnAudit').innerHTML =
    f.recent
      .map(
        (r) =>
          `<div class="item"><b>${esc(r.feature)} · ${esc(r.symbol)}</b><p>${esc(r.endpoint)} · ${esc(r.result)} · ${esc(r.calls)} calls</p><small>${esc(new Date(r.stamp * 1000).toLocaleString())}</small></div>`,
      )
      .join('') || 'No activity yet';
}
$('finnForm').onsubmit = (e) => {
  e.preventDefault();
  task('finnStatus', async () => {
    await api('/api/providers/finnhub', 'POST', {
      enabled: $('finnEnabled').checked,
      budget: Number($('finnBudget').value),
      minute: Number($('finnMinute').value),
    });
    await loadResources73();
  });
};
async function loadFinnNews(fresh = false) {
  let e = epoch;
  try {
    let d = await (fresh ? api('/api/company-news', 'POST', query()) : api('/api/company-news?' + params()));
    if (e !== epoch) return;
    $('finnNewsBody').innerHTML = d
      ? `<p class="muted">Fetched ${esc(new Date(d._arm_received * 1000).toLocaleString())}${d._arm_stale ? ' · Cached / stale' : ''}</p><div class="newsgrid">${d.items.map((a) => `<article class="newsitem"><div class="newshead"><span class="tag">FINNHUB · UNASSESSED</span><small>${esc(new Date(a.published).toLocaleString())}</small></div><h3>${esc(a.title)}</h3><p>${esc(a.summary)}</p><small>${esc(a.source)}</small>${/^https?:\/\//i.test(a.url) ? `<p><a href="${esc(a.url)}" target="_blank" rel="noopener noreferrer">Read source ↗</a></p>` : ''}</article>`).join('')}</div>${d.items.length ? '' : '<p>No articles returned.</p>'}`
      : '<p class="muted">No cached headlines. Fetch when needed.</p>';
    $('finnNewsStatus').textContent = '';
  } catch (err) {
    if (e === epoch) $('finnNewsStatus').textContent = err.message;
  }
}
$('finnNewsRefresh').onclick = async () => {
  let b = $('finnNewsRefresh');
  b.disabled = true;
  try {
    await loadFinnNews(true);
  } finally {
    b.disabled = false;
  }
};
// V7.6 layout enhancements on existing endpoints.
for (let id of ['levels76', 'ema76', 'vol76']) $(id).onchange = draw;
function group76(section, groups) {
  let root = $(section),
    nav = document.createElement('div');
  nav.className = 'subnav76';
  let panels = [];
  for (let [name, nodes] of groups) {
    let wrap = document.createElement('div');
    wrap.className = 'group76';
    for (let node of nodes) if (node) wrap.append(node);
    root.append(wrap);
    let b = document.createElement('button');
    b.textContent = name;
    b.type = 'button';
    nav.append(b);
    panels.push([b, wrap]);
    b.onclick = () =>
      panels.forEach(([btn, p]) => {
        p.hidden = btn !== b;
        btn.classList.toggle('active', btn === b);
      });
  }
  root.prepend(nav);
  panels[0][0].click();
}
let resourcePanels = [...$('resources').children],
  aiPanel76 = document.createElement('div'),
  finnAudit76 = document.createElement('div');
aiPanel76.className = finnAudit76.className = 'panel';
aiPanel76.innerHTML =
  '<h2>OpenAI · optional AI research</h2><div id="aiResource76">Loading local counters…</div><button type="button" id="aiConfig76">Configure AI research</button>';
finnAudit76.innerHTML = '<h2>Finnhub request audit</h2>';
let oldDetails76 = $('finnAudit').parentElement;
finnAudit76.append($('finnAudit'));
oldDetails76.remove();
group76('resources', [
  ['Providers', [resourcePanels[1], resourcePanels[2], resourcePanels[3], aiPanel76]],
  ['Configuration', [resourcePanels[4], resourcePanels[0]]],
  ['Audit history', [resourcePanels[5], resourcePanels[6], finnAudit76]],
]);
let emergency76 = document.createElement('button');
emergency76.type = 'button';
emergency76.textContent = '⏻ Emergency pause all external APIs';
emergency76.className = 'red';
emergency76.onclick = () => {
  if (confirm('Pause new market data and AI requests, including Simulator?')) $('armPause').click();
};
$('resources').append(emergency76);
$('aiConfig76').onclick = () => {
  show('settings');
  [...$('settings').querySelectorAll('.subnav76 button')].find((b) => b.textContent === 'AI research')?.click();
};
// Provide the configuration controls with descriptive operating-mode choices.
let modes76 = document.createElement('div');
modes76.className = 'modegrid76';
let md76 = [
  ['development', 'Development', 'No external requests'],
  ['manual', 'Manual', 'On demand · up to 100 credits'],
  ['economy', 'Economy', 'Limited background work · up to 250'],
  ['active', 'Active', 'Higher monitoring budget · up to 750'],
];
for (let [v, l, d] of md76) {
  let b = document.createElement('button');
  b.type = 'button';
  b.className = 'mode76';
  b.dataset.mode = v;
  b.innerHTML = `<b>${l}</b><small>${d}</small>`;
  b.onclick = () => {
    $('armMode').value = v;
    $('armMode').dispatchEvent(new Event('change'));
    paintModes76();
  };
  modes76.append(b);
}
$('armForm').before(modes76);
function paintModes76() {
  modes76
    .querySelectorAll('button')
    .forEach((b) => b.classList.toggle('active', b.dataset.mode === $('armMode').value));
}
$('armMode').addEventListener('change', paintModes76);
let origResources76 = loadResources73;
loadResources73 = async function () {
  await origResources76();
  paintModes76();
  try {
    let [p, m] = await Promise.all([api('/api/preferences'), api('/api/monitor')]);
    let used = m.used,
      cap = p.daily_limit,
      ratio = cap ? Math.round((100 * used) / cap) : 0;
    $('aiResource76').innerHTML =
      `<div class="usage76"><div class="ring76" style="--pct:${Math.min(100, ratio)}%"><b>${cap ? ratio + '%' : '—'}</b></div><div><b>${esc(p.mode)} mode</b><p class="muted">${esc(used)} / ${esc(cap)} local research attempts · not a spending cap</p></div></div>`;
  } catch (e) {
    $('aiResource76').textContent = 'Local AI statistics unavailable';
  }
  for (let id of ['armMetrics', 'finnMetrics']) {
    let first = $(id).querySelector('.tile strong');
    if (!first) continue;
    let [n, d] = first.textContent.split('/').map(Number),
      ratio = d ? Math.round((100 * n) / d) : 0;
    let el = document.createElement('div');
    el.className = 'usage76';
    el.innerHTML = `<div class="ring76" style="--pct:${Math.min(100, ratio)}%"><b>${d ? ratio + '%' : '—'}</b></div><div><b>Local budget usage</b><p class="muted">${esc(first.textContent)} · not account-wide</p></div>`;
    $(id).before(el);
    let prev = el.previousElementSibling;
    if (prev?.classList.contains('usage76')) prev.remove();
  }
};
// Settings: only expose real existing backend settings and navigation, not inert controls.
let settingsPanel76 = $('settings').firstElementChild;
let gen76 = document.createElement('div');
gen76.className = 'panel';
gen76.innerHTML =
  '<h2>General & appearance</h2><p class="muted">Choose a colour scheme or open your profile to install the app.</p><button type="button" id="theme76">Appearance</button>';
let monitoring76 = document.createElement('div');
monitoring76.className = 'panel';
monitoring76.innerHTML =
  '<h2>Monitoring</h2><p>Operating mode, background services and API protection are managed in Resources. Scan intervals are controlled by Railway variables; existing settings show the effective interval.</p><button type="button" id="monitor76">Open Resources</button>';
let notifications76 = document.createElement('div');
notifications76.className = 'panel';
notifications76.innerHTML =
  '<h2>Notifications</h2><p>Manage price alerts, mobile push and test notifications in Alerts.</p><button type="button" id="notifications76">Open Alerts</button>';
let system76 = document.createElement('div');
system76.className = 'panel';
system76.innerHTML =
  '<h2>System information</h2><p>Pearl 8.2.0 · Python / FastAPI · SQLite · Railway</p><p class="muted">Database path is configured by DB_PATH. Back up the persistent volume before upgrades.</p>';
let appearanceNode77 = document.createElement('div');
appearanceNode77.className = 'appearance77';
group76('settings', [
  ['Appearance', [appearanceNode77]],
  ['General', [gen76]],
  ['Monitoring', [monitoring76]],
  ['Notifications', [notifications76]],
  ['AI research', [settingsPanel76]],
  ['System', [system76]],
]);
$('theme76').onclick = () => $('theme').click();
$('monitor76').onclick = () => show('resources');
$('notifications76').onclick = () => show('alerts');
// Discover graphical relative-volume bars; no invented price sparkline.
new MutationObserver(() => {
  for (let el of $('discoverRows').querySelectorAll('.item')) {
    if (el.querySelector('.mini76')) continue;
    let p = el.querySelector('p'),
      m = p?.textContent.match(/Relative volume ([\d.]+)/);
    if (!m) continue;
    let n = Number(m[1]);
    let bar = document.createElement('div');
    bar.className = 'mini76';
    bar.title = 'Relative volume: ' + n + '× (scale 0–3×)';
    bar.innerHTML = `<i style="width:${Math.min(100, (n / 3) * 100)}%"></i>`;
    p.after(bar);
  }
}).observe($('discoverRows'), { childList: true });
// Simulator client: all actions are authenticated local API calls.
let alertData76 = [],
  alertFilter76 = 'All';
let alertNav76 = document.createElement('div');
alertNav76.className = 'subnav76';
for (let name of ['All', 'Trading', 'Tests']) {
  let b = document.createElement('button');
  b.type = 'button';
  b.textContent = name;
  b.onclick = () => {
    alertFilter76 = name;
    renderAlerts76();
  };
  alertNav76.append(b);
}
$('events').before(alertNav76);
function renderAlerts76() {
  [...alertNav76.children].forEach((b) => b.classList.toggle('active', b.textContent === alertFilter76));
  let a = alertData76.filter(
    (x) => alertFilter76 === 'All' || /test notification/i.test(x.message) === (alertFilter76 === 'Tests'),
  );
  $('events').innerHTML =
    a
      .map((x) => {
        let lines = String(x.message || '').split('\n');
        let test = /test notification/i.test(x.message),
          cls = test
            ? 'muted'
            : /EXIT|SELL|STOP/i.test(lines[0])
              ? 'red'
              : /BUY|ENTRY/i.test(lines[0])
                ? 'green'
                : 'gold';
        return `<div class="item"><div class="row"><b class="${cls}">● ${esc(lines[0])}</b><small>${esc(x.stamp)} UTC</small></div>${lines.length > 1 ? `<details><summary>Review alert evidence</summary><pre>${esc(lines.slice(1).join('\n'))}</pre></details>` : ''}${!test && x.symbol ? `<button type="button" data-alertsymbol="${esc(x.symbol)}">Review stock →</button>` : ''}</div>`;
      })
      .join('') || '<p class="muted">No matching alerts.</p>';
  $('events')
    .querySelectorAll('[data-alertsymbol]')
    .forEach(
      (b) =>
        (b.onclick = () => {
          let sym = b.dataset.alertsymbol,
            match = alertData76.find((x) => x.symbol === sym),
            ex = (String(match?.message || '').match(/\b(NASDAQ|NYSE|NSE|BSE)\b/) || [])[0] || '';
          selectStock(sym, ex);
          show('charts');
        }),
    );
}
function sparkline76(values) {
  if (!Array.isArray(values) || values.length < 2 || values.some((x) => !Number.isFinite(x))) return '';
  let lo = Math.min(...values),
    hi = Math.max(...values),
    pts = values
      .map((v, i) => `${(i * 160) / (values.length - 1)},${35 - ((v - lo) * 30) / (hi - lo || 1)}`)
      .join(' ');
  return `<div class="row"><small>Cached completed closes</small><svg viewBox="0 0 160 40" width="125" aria-label="Cached closing-price trend"><polyline points="${pts}" fill="none" stroke="${values.at(-1) >= values[0] ? '#00846b' : '#cd3854'}" stroke-width="2"/></svg></div>`;
}
let simData76 = null,
  simJournal76 = 'Trades',
  simBusy76 = false,
  simId76 = null;
$('simStocks').innerHTML = ['LAES', 'NVDA', 'SLNH', 'SOFI', 'AAPL']
  .map(
    (s, i) =>
      `<div class="simstock76"><label>Stock ${i + 1}<input id="simTicker${i}" value="${s}" maxlength="24" placeholder="Optional ticker"></label><label>Exchange<select id="simExchange${i}"><option>NASDAQ</option><option>NYSE</option><option>NYSE ARCA</option></select></label></div>`,
  )
  .join('');
function estimate76() {
  let n = Array.from({ length: 5 }, (_, i) => $('simTicker' + i).value.trim()).filter(Boolean).length;
  let calls = n * Math.ceil(390 / +$('simInterval').value);
  $('simEstimate').textContent =
    `Up to ${calls} scheduled analyses per US session; live quotes reuse shared subscriptions and history uses the profile candle timeframe, existing cache and budgets.`;
}
$('simInterval').onchange = estimate76;
$('simStocks').oninput = estimate76;
estimate76();
function usd76(x) {
  return x == null ? '—' : '$' + Number(x).toFixed(2);
}
function simPrice783(x) {
  return x == null ? '—' : '$' + Number(x).toFixed(Math.abs(x) < 1 ? 4 : 2);
}
function stamp76(x) {
  return x ? new Date(x * 1000).toLocaleString() : '—';
}
async function loadSim76() {
  if (simBusy76) return;
  simBusy76 = true;
  try {
    simData76 = await api('/api/simulator' + (simId76 ? '?session_id=' + simId76 : ''));
    renderSim76();
  } catch (e) {
    status('simStatus', e.message);
  } finally {
    simBusy76 = false;
  }
}
function renderSim76() {
  let d = simData76,
    s = d.session;
  $('simSession').innerHTML =
    d.sessions
      .map(
        (x) =>
          `<option value="${x.id}" ${s?.id === x.id ? 'selected' : ''}>#${x.id} · ${esc(x.state)} · ${esc(stamp76(x.created))}</option>`,
      )
      .join('') || '<option>No sessions</option>';
  $('simSetup').hidden = d.sessions.some((x) => x.state !== 'finished');
  $('simControls').replaceChildren();
  $('simSummary').replaceChildren();
  $('simValidation').replaceChildren();
  $('simByStock').replaceChildren();
  $('simJournal').replaceChildren();
  $('simCurve').replaceChildren();
  $('simUniverse').replaceChildren();
  $('simAccuracyRing').replaceChildren();
  $('simNote').textContent = '';
  if (!s) {
    renderSim783(d);
    return;
  }
  let m = d.metrics,
    c = m.counts;
  $('simNote').textContent =
    s.note +
    ' · ' +
    (s.config.deadline ? 'Scheduled end ' + stamp76(s.config.deadline) + ' · ' : '') +
    'Last marks may be delayed; finishing does not liquidate positions. Hold comparison uses first and last observed prices, equal weights, no costs.';
  for (let [action, label] of [
    ['start', s.state === 'paused' ? 'Start / resume' : 'Running'],
    ['pause', 'Pause'],
    ['finish', 'Finish session'],
  ]) {
    let b = document.createElement('button');
    b.textContent = label;
    b.disabled =
      s.state === 'finished' ||
      (action === 'start' && s.state === 'running') ||
      (action === 'pause' && s.state === 'paused');
    b.className = action === 'start' ? 'primary' : '';
    b.onclick = async () => {
      if (action === 'finish' && !confirm('Finish session? Remaining positions will be marked, not liquidated.'))
        return;
      await task(
        'simStatus',
        async () => {
          await api('/api/simulator/' + s.id, 'POST', { action });
          await loadSim76();
        },
        b,
      );
    };
    $('simControls').append(b);
  }
  $('simSummary').innerHTML =
    tile('Virtual equity', usd76(m.equity)) +
    tile('Cash', usd76(s.cash)) +
    tile('Total P/L', usd76(m.pnl), m.pnl >= 0 ? 'green' : 'red') +
    tile('Realized P/L', usd76(m.realized)) +
    tile('Open positions', d.positions.length) +
    tile('Return', fmt((m.pnl / s.capital) * 100) + '%') +
    tile('Gross hold comparison', m.benchmark == null ? 'Awaiting data' : fmt(m.benchmark) + '%') +
    tile('Unrealized P/L', usd76(m.pnl - m.realized));
  $('simUniverse').innerHTML =
    (d.universe || [])
      .map(
        (x) =>
          `<div class="item"><div class="row"><b>${esc(x.symbol)} · ${esc(x.exchange)}</b><b>${usd76(x.last_price)}</b></div><p>${esc(x.decision?.action || 'Awaiting observation')} · ${esc(x.decision?.reason || 'No decision recorded yet')}</p><small>Quote time: ${esc(stamp76(x.stamp))}</small></div>`,
      )
      .join('') || '<p class="muted">Awaiting observations.</p>';
  let total = c.Correct + c.Incorrect + c.Inconclusive;
  let cp = total ? (100 * c.Correct) / total : 0,
    wp = total ? (100 * c.Incorrect) / total : 0;
  $('simAccuracyRing').innerHTML =
    `<div class="usage76"><div class="ring76"><b>${m.accuracy == null ? '—' : m.accuracy.toFixed(0) + '%'}</b></div><div><b>Direction accuracy</b><p class="muted">${c.Correct} correct · ${c.Incorrect} incorrect · ${c.Inconclusive} inconclusive</p></div></div>`;
  let curve = d.curve,
    lo = Math.min(...curve.map((x) => x.equity), s.capital * 0.99),
    hi = Math.max(...curve.map((x) => x.equity), s.capital * 1.01),
    points = curve
      .map(
        (x, i) =>
          `${12 + (i * 576) / Math.max(1, curve.length - 1)},${150 - ((x.equity - lo) * 130) / (hi - lo || 1)}`,
      )
      .join(' ');
  $('simCurve').innerHTML =
    `<path d="M12 20H588M12 85H588M12 150H588" stroke="#56647b55" stroke-dasharray="4 5"/><polyline points="${points}" fill="none" stroke="#038768" stroke-width="2.5"/>`;
  $('simValidation').innerHTML =
    tile('Gross hold comparison', m.benchmark == null ? 'Awaiting data' : fmt(m.benchmark) + '%') +
    tile('Unrealised P/L', usd76(m.pnl - m.realized)) +
    tile('Direction accuracy', m.accuracy == null ? '—' : fmt(m.accuracy) + '%') +
    tile('Trade win rate', m.win_rate == null ? '—' : fmt(m.win_rate) + '%') +
    tile('Max drawdown', fmt(m.drawdown) + '%') +
    tile('Profit factor', fmt(m.profit_factor)) +
    tile('Target exits', m.target_exits ?? '—') +
    tile('Stop exits', m.stop_exits ?? '—') +
    Object.entries(c)
      .map(([k, v]) => tile(k, v))
      .join('');
  $('simByStock').innerHTML = (d.by_stock || [])
    .map((x) => {
      let n = x.correct + x.incorrect,
        r = n ? Math.round((x.correct / n) * 100) : 0;
      return `<div class="item"><div class="row"><b>${esc(x.symbol)}</b><small>${n ? r + '% · ' + x.correct + '/' + n : 'Not established'}</small></div><div class="mini76"><i style="width:${r}%"></i></div></div>`;
    })
    .join('');
  $('simJournalTabs').innerHTML = ['Trades', 'Positions', 'Decisions', 'Predictions']
    .map(
      (x) =>
        `<button type="button" data-journal="${x}" class="${x === simJournal76 ? 'primary' : ''}">${x}</button>`,
    )
    .join('');
  $('simJournalTabs')
    .querySelectorAll('button')
    .forEach(
      (b) =>
        (b.onclick = () => {
          simJournal76 = b.dataset.journal;
          renderJournal76();
        }),
    );
  renderJournal76();
  renderSim783(d);
}
function renderJournal76() {
  let d = simData76;
  if (!d?.session) return;
  let rows = d[simJournal76 === 'Trades' ? 'orders' : simJournal76.toLowerCase()] || [],
    root = $('simJournal');
  root.innerHTML =
    rows
      .slice(0, 200)
      .map(
        (x) =>
          `<article class="item"><div class="row"><b>${esc(x.symbol)} · <span class="${x.side === 'BUY' ? 'green' : x.side === 'SELL' ? 'red' : ''}">${esc(x.side || x.action || x.direction || 'Position')}</span></b><small>${esc(stamp76(x.stamp))}</small></div>${x.reason ? `<p>${esc(x.reason)}</p>` : ''}${x.side ? `<p>${fmt(x.qty)} shares · observed ${simPrice783(x.quote)} · estimated fill ${simPrice783(x.fill)} · fee ${usd76(x.fee)}${x.pnl == null ? '' : ' · P/L ' + usd76(x.pnl)}</p>` : ''}${x.entry != null ? `<p>${fmt(x.qty)} shares · entry ${simPrice783(x.entry)} · last mark ${simPrice783(x.mark)} · stop ${simPrice783(x.stop)} · target ${simPrice783(x.target)}</p>` : ''}${x.outcome ? `<p>${esc(x.outcome)} · reference ${simPrice783(x.price)} · due ${esc(stamp76(x.due))} · observed ${simPrice783(x.actual)}</p>` : ''}${x.evidence ? `<details><summary>Original evidence / strategy version</summary><pre>${esc(JSON.stringify(JSON.parse(x.evidence), null, 2))}</pre></details>` : ''}</article>`,
      )
      .join('') || '<p class="muted">No records yet.</p>';
  if ((d.totals?.[simJournal76 === 'Trades' ? 'orders' : simJournal76.toLowerCase()] || rows.length) > rows.length)
    root.insertAdjacentHTML(
      'beforeend',
      '<p class="muted">Recent records shown; export full session for the complete journal.</p>',
    );
}
$('simSession').onchange = () => {
  simId76 = +$('simSession').value || null;
  loadSim76();
};
$('simRefresh').onclick = loadSim76;
$('simForm').onsubmit = (e) => {
  e.preventDefault();
  task(
    'simStatus',
    async () => {
      let stocks = Array.from({ length: 5 }, (_, i) => ({
        symbol: $('simTicker' + i).value.trim(),
        exchange: $('simExchange' + i).value,
      })).filter((x) => x.symbol);
      let d = await api('/api/simulator', 'POST', {
        stocks,
        capital: +$('simCapital').value,
        interval: +$('simInterval').value,
        days: +$('simDays').value,
        allocation_pct: +$('simAllocation').value,
        risk_pct: +$('simRisk').value,
        fee: +$('simFee').value,
        slippage_bps: +$('simSlip').value,
        daily_loss_pct: +$('simDaily').value,
        profile: $('simProfile784').value,
        strategies: Array.from(document.querySelectorAll('#simStrategies784 input:checked'), (x) => x.value),
        adaptive: $('simAdaptive784').checked,
        arena: $('simArena785').checked,
        arena_benchmark: $('simBenchmark785').checked,
        validation: $('simForecast785').checked,
        exploration: !!$('simExplore8')?.checked,
        precision: !!$('simPrecision786')?.checked && !$('simExplore8')?.checked,
        precision_mode: $('simPrecisionMode786')?.value || 'Intraday',
      });
      simId76 = d.id;
      await loadSim76();
    },
    e.submitter,
  );
};
$('simExport').onclick = () =>
  task('simStatus', async () => {
    if (!simData76?.session) return;
    let id = simData76.session.id,
      full = await api('/api/simulator?session_id=' + id + '&full=true');
    let u = URL.createObjectURL(new Blob([JSON.stringify(full, null, 2)], { type: 'application/json' }));
    let a = document.createElement('a');
    a.href = u;
    a.download = 'tradeintel-simulation-' + id + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(u), 1000);
  });
setInterval(() => {
  if (tab === 'simulator' && !document.hidden) loadSim76();
}, 5000);
function glyph77(name) {
  return `<span class="glyph77"><svg viewBox="0 0 24 24" aria-hidden="true">${icons[name] || icons.settings}</svg></span>`;
}
// Real cached overview summaries; never fetch extra provider data for decorations.
let extras77 = document.createElement('div');
extras77.className = 'overviewExtras77';
extras77.innerHTML = `<div class="panel"><div class="row"><div class="head77">${glyph77('alerts')}<div><h2>Alerts</h2><p class="muted">Recent notifications</p></div></div><button type="button" id="overviewAlertsLink77">View all →</button></div><div id="overviewAlerts77" class="feed77"><p class="muted">Loading saved alerts…</p></div></div><div class="panel"><div class="row"><div class="head77">${glyph77('discover')}<div><h2>Discover</h2><p class="muted">Saved scan results</p></div></div><button type="button" id="overviewDiscoverLink77">View all →</button></div><div id="overviewDiscover77" class="feed77"><p class="muted">Loading saved opportunities…</p></div></div><div class="panel"><div class="head77">${glyph77('resources')}<div><h2>Resources</h2><p class="muted">Twelve Data · Finnhub · OpenAI</p></div></div><div id="overviewUsage77" class="grid" style="margin:8px 0"><small>Loading local usage…</small></div><button type="button" id="overviewRes77">Manage API budgets →</button></div>`;
$('overview').append(extras77);
for (let [id, t] of [
  ['overviewAlertsLink77', 'alerts'],
  ['overviewDiscoverLink77', 'discover'],
  ['overviewRes77', 'resources'],
])
  $(id).onclick = () => show(t);
async function overviewLocal77() {
  try {
    let a = await api('/api/events');
    $('overviewAlerts77').innerHTML =
      a
        .slice(0, 20)
        .map(
          (x) =>
            `<div class="item"><b>${esc(String(x.message || '').split('\n')[0])}</b><p class="muted">${esc(x.stamp)} UTC</p></div>`,
        )
        .join('') || '<p class="muted">No saved alerts yet.</p>';
  } catch (_) {
    $('overviewAlerts77').textContent = 'Saved alerts unavailable.';
  }
  try {
    let d = await api('/api/discovery');
    $('overviewDiscover77').innerHTML =
      d.rows
        .slice(0, 20)
        .map(
          (x) =>
            `<div class="item"><div class="row"><b>${esc(x.symbol)} · ${esc(x.exchange)}</b><b class="${tone(x.trend)}">${esc(x.signal)}</b></div><p class="muted">${fmt(x.close)} ${esc(x.currency)} · ${esc(x.stamp)} UTC</p><div class="optional77">${sparkline76(x.sparkline)}</div></div>`,
        )
        .join('') || '<p class="muted">No saved scans yet. Open Discover to configure scanning.</p>';
  } catch (_) {
    $('overviewDiscover77').textContent = 'Saved opportunities unavailable.';
  }
}
async function overviewUsage77() {
  try {
    let d = await api('/api/resources'),
      f = d.finnhub,
      c = d.config,
      cap = Math.min(f.config.budget, { development: 0, manual: 100, economy: 300, active: 3000 }[c.mode] || 0);
    $('overviewUsage77').innerHTML =
      tile('Twelve Data', d.used + ' / ' + c.budget) +
      tile('Finnhub', f.used + ' / ' + cap) +
      tile('Mode', c.mode);
  } catch (_) {
    $('overviewUsage77').textContent = 'Local usage unavailable.';
  }
}
let oldShow77 = show;
show = function (t) {
  oldShow77(t);
  if (t === 'overview') {
    overviewLocal77();
    overviewUsage77();
  }
};
// V7.8 foreground stream: separate trade tape from historical analysis.
let liveInterval781 = 900,
  liveBars781 = [],
  liveSeries781 = {};
let liveSource78 = null,
  liveGeneration78 = 0,
  liveTick78 = null,
  liveState78 = 'paused',
  livePaused78 = false,
  liveDiag78 = {},
  liveConn78 = {},
  liveProvider7812 = null;
let livePanel78 = document.createElement('div');
livePanel78.className = 'panel';
livePanel78.id = 'livePanel78';
livePanel78.innerHTML =
  '<div class="row"><div><h3>Live market price</h3><small id="liveState78">Waiting for connection</small></div><button id="liveToggle78" type="button">Pause stream</button></div><div class="row"><strong id="livePrice78" style="font-size:32px">—</strong><span id="liveMove78"></span></div><small id="liveStamp78">No streamed trades received</small><p class="muted"><span id="liveProvider7812">Provider not selected</span> · coverage may vary. Historical analysis below is separate.</p>';
document.querySelector('.quote').after(livePanel78);
let liveRes78 = document.createElement('div');
liveRes78.className = 'panel';
liveRes78.innerHTML =
  '<h2>Live stream</h2><p id="liveResStatus78">Not connected</p><p id="liveDiag78" style="white-space:pre-wrap;overflow-wrap:anywhere" class="muted"></p><small>Selected symbol diagnostics · counts since process start/cache entry · subscription sent is not provider acknowledgement. Shared upstream connection · no per-tick REST calls · foreground only.</small>';
$('resources').querySelector('.group76').append(liveRes78);
let liveChart781 = document.createElement('div');
liveChart781.className = 'panel';
liveChart781.innerHTML =
  '<div class="row"><div><h2>Live candlesticks</h2><small id="liveChartState781">Waiting for trades</small></div><select id="liveInterval781" aria-label="Live candle interval"><option value="60">1 minute</option><option value="300">5 minutes</option><option value="900" selected>15 minutes</option><option value="1800">30 minutes</option><option value="3600">1 hour</option></select></div><svg id="liveSvg781" viewBox="0 0 700 310" style="width:100%;display:block;min-height:140px" role="img" aria-label="Observed live candles and feed volume"></svg><p id="liveOhlc781" class="muted"></p><small>Observed active-provider trades only · cached across reconnects and stock changes · delayed trades may revise candles · partial candles possible · gaps not filled (long gaps visually compressed) · volume is feed-specific, not total exchange volume. Historical analysis below remains separate.</small>';
$('charts').prepend(liveChart781);
$('liveInterval781').onchange = () => {
  liveInterval781 = Number($('liveInterval781').value);
  liveBars781 = liveSeries781[String(liveInterval781)] || [];
  paintCandles781();
};
function paintCandles781() {
  if (liveChart781.style.display === 'none') return;
  let b = liveBars781.slice(-60),
    svg = $('liveSvg781'),
    fresh = liveState78 === 'receiving' && liveTick78 && Date.now() / 1000 - liveTick78.timestamp <= 30;
  $('liveChartState781').textContent =
    selected.symbol +
    ' · ' +
    (liveProvider7812 || 'No provider') +
    ' · ' +
    (fresh ? 'Receiving trades' : liveState78 === 'receiving' ? 'Stale' : liveState78) +
    ' · ' +
    b.length +
    ' observed candles';
  if (!b.length) {
    svg.innerHTML =
      '<text x="350" y="145" text-anchor="middle" fill="currentColor" font-size="15">Awaiting observed trades</text>';
    $('liveOhlc781').textContent = '';
    return;
  }
  let low = Math.min(...b.map((x) => x.low)),
    high = Math.max(...b.map((x) => x.high)),
    pad = Math.max((high - low) * 0.08, high * 0.001);
  low -= pad;
  high += pad;
  let y = (p) => 12 + ((high - p) / (high - low)) * 205,
    positions = b.map(() => 0),
    span =
      (b.forEach((a, i) => {
        if (i)
          positions[i] = positions[i - 1] + Math.min(3, Math.max(1, (a.start - b[i - 1].start) / liveInterval781));
      }),
      positions.at(-1) + 1),
    slots = Math.max(12, span),
    dx = 610 / slots,
    vol = Math.max(1, ...b.map((x) => x.volume)),
    out = '';
  for (let i = 0; i < 5; i++) {
    let p = high - ((high - low) * i) / 4;
    out += `<path d="M12 ${y(p)}H630" stroke="currentColor" opacity=".13" stroke-dasharray="4 4"/><text x="636" y="${y(p) + 4}" fill="currentColor" font-size="11">${fmt(p)}</text>`;
  }
  for (let [i, a] of b.entries()) {
    let x = 16 + positions[i] * dx + dx / 2,
      w = Math.min(18, dx * 0.7),
      c = a.close >= a.open ? '#00846b' : '#cb3e59',
      h = Math.max(1.5, Math.abs(y(a.open) - y(a.close)));
    out += `<line x1="${x}" x2="${x}" y1="${y(a.high)}" y2="${y(a.low)}" stroke="${c}"/><rect x="${x - w / 2}" y="${Math.min(y(a.open), y(a.close))}" width="${w}" height="${h}" fill="${c}" ${a.forming ? 'stroke="white" stroke-dasharray="2 2"' : ''}/><rect x="${x - w / 2}" y="${277 - (a.volume / vol) * 48}" width="${w}" height="${(a.volume / vol) * 48}" fill="${c}" opacity=".45"/>`;
  }
  let a = b.at(-1);
  out += `<path d="M12 ${y(a.close)}H630" stroke="#76b3ff" stroke-dasharray="3 4"/><text x="12" y="300" fill="currentColor" font-size="11">${new Date(b[0].start * 1000).toLocaleTimeString()}</text><text x="630" y="300" text-anchor="end" fill="currentColor" font-size="11">${new Date(a.start * 1000).toLocaleTimeString()}</text>`;
  svg.innerHTML = out;
  $('liveOhlc781').textContent =
    `${a.forming ? 'Forming' : 'Elapsed'} · O ${fmt(a.open)} H ${fmt(a.high)} L ${fmt(a.low)} C ${fmt(a.close)} · Observed volume ${fmt(a.volume)} · ${a.events} events`;
}
function livePaint78() {
  paintCandles781();
  let d = liveDiag78,
    c = liveConn78,
    ts = (x) => (x ? new Date(x * 1000).toLocaleString() : '—');
  $('liveDiag78').textContent = [
    `Provider: ${liveProvider7812 || '—'} · Subscription sent: ${d.subscription_sent ? 'Yes' : 'No / not yet'} · last sent ${ts(d.subscription_sent_at)}${liveProvider7812 === 'Alpaca' ? ' · acknowledged: ' + (d.subscription_acknowledged ? 'Yes' : 'No / not yet') : ''}`,
    `Raw trades: ${d.raw ?? 0} · accepted: ${d.accepted ?? 0} · rejected: ${d.rejected ?? 0}`,
    `Delayed (>30s): ${d.delayed ?? 0} · out of order: ${d.out_of_order ?? 0} · invalid volume: ${d.invalid_volume ?? 0}`,
    `Last trade: ${ts(d.last_trade)} · last delivery delay: ${d.delay_seconds ?? '—'} s`,
    `Rejection reasons: ${
      Object.entries(d.reasons || {})
        .map(([k, v]) => k + ': ' + v)
        .join(', ') || 'None'
    }`,
    `Connection messages: ${c.messages ?? 0} · malformed: ${c.malformed ?? 0} · unmatched: ${c.unmatched ?? 0}`,
    `Reconnects: ${c.reconnects ?? 0} · cached symbols: ${c.cached_symbols ?? 0}`,
    `Last upstream message: ${ts(c.last_message)}${liveProvider7812 === 'Alpaca' ? ' · unapplied corrections/cancels: ' + (c.corrections_unapplied ?? 0) : ''}`,
    `Last connection/provider error: ${c.last_error || 'None'} (${ts(c.last_error_at)})`,
  ].join('\n');
  let age = liveTick78 ? Math.max(0, Date.now() / 1000 - liveTick78.timestamp) : null;
  let state = liveState78 === 'receiving' && age > 30 ? 'stale' : liveState78;
  let labels = {
    receiving: 'Receiving trades',
    awaiting_trade: 'Connected · awaiting trades',
    stale: 'Last trade older than 30 seconds',
    connecting: 'Connecting',
    reconnecting: 'Reconnecting · last price not live',
    disabled: 'Disabled by resource policy',
    paused: 'Paused',
    unsupported: 'Select a supported US exchange',
    capacity: 'Subscription capacity reached',
    idle: 'Idle',
    error: 'Connection unavailable · check Resources',
  };
  $('liveState78').textContent = labels[state] || state;
  $('liveState78').className = state === 'receiving' ? 'green' : 'gold';
  $('liveResStatus78').textContent = selected.symbol + ' · ' + (labels[state] || state);
  $('livePrice78').textContent = liveTick78 ? fmt(liveTick78.price) + ' USD' : '—';
  $('liveStamp78').textContent = liveTick78
    ? (state === 'receiving' ? 'Trade time: ' : 'Last known trade (not live): ') +
      new Date(liveTick78.timestamp * 1000).toLocaleString() +
      ' · ' +
      Math.floor(age) +
      's old'
    : 'No streamed trades received';
}
function liveStop78(state = 'paused', clear = false) {
  liveGeneration78++;
  if (liveSource78) liveSource78.close();
  liveSource78 = null;
  liveState78 = state;
  if (clear) {
    liveDiag78 = {};
    liveConn78 = {};
    liveProvider7812 = null;
    $('liveProvider7812').textContent = 'Provider not selected';
    liveSeries781 = {};
    liveBars781 = [];
    liveTick78 = null;
    $('liveMove78').textContent = '';
    $('livePrice78').className = '';
  }
  livePaint78();
}
async function liveStart78() {
  liveStop78('connecting', true);
  let gen = liveGeneration78;
  if (livePaused78 || document.hidden) {
    liveStop78();
    return;
  }
  if (!['NASDAQ', 'NYSE', 'NYSE ARCA', 'AMEX', 'NYSE AMERICAN'].includes(selected.exchange)) {
    liveStop78('unsupported');
    return;
  }
  try {
    let d = await api('/api/live/status');
    if (gen !== liveGeneration78) return;
    if (!d.enabled) {
      liveStop78('disabled');
      return;
    }
  } catch (_) {
    if (gen === liveGeneration78) liveStop78('error');
    return;
  }
  let es = new EventSource('/api/live/quotes?' + params() + '&interval=' + liveInterval781);
  liveSource78 = es;
  es.onmessage = (e) => {
    if (gen !== liveGeneration78) return;
    let d;
    try {
      d = JSON.parse(e.data);
    } catch (_) {
      return;
    }
    if (liveProvider7812 !== d.provider) {
      liveTick78 = null;
      liveProvider7812 = d.provider;
      $('liveMove78').textContent = '';
      $('livePrice78').className = '';
    }
    $('liveProvider7812').textContent = d.provider ? d.provider + ' · ' + d.feed : 'Provider unavailable';
    liveState78 = d.state;
    liveDiag78 = d.diagnostics || {};
    liveConn78 = d.connection || {};
    if (!d.tick) {
      liveTick78 = null;
      $('liveMove78').textContent = '';
      $('livePrice78').className = '';
    }
    liveSeries781 = d.series || {};
    liveBars781 = liveSeries781[String(liveInterval781)] || [];
    if (d.tick && d.tick.symbol === selected.symbol && d.tick.sequence !== liveTick78?.sequence) {
      let old = liveTick78?.price;
      liveTick78 = d.tick;
      let move = old == null ? 0 : d.tick.price - old;
      $('livePrice78').className = move > 0 ? 'green' : move < 0 ? 'red' : '';
      $('liveMove78').textContent = move ? (move > 0 ? '+' : '') + fmt(move) + ' last tick' : '';
    }
    livePaint78();
    if (['disabled', 'capacity'].includes(d.state)) {
      es.close();
      liveSource78 = null;
    }
  };
  es.onerror = () => {
    if (gen !== liveGeneration78) return;
    liveState78 = 'reconnecting';
    livePaint78();
  };
}
let selectBefore78 = selectStock;
selectStock = function (...args) {
  let before = epoch;
  let result = selectBefore78(...args);
  if (epoch !== before) liveStart78();
  return result;
};
$('liveToggle78').onclick = () => {
  livePaused78 = !livePaused78;
  $('liveToggle78').textContent = livePaused78 ? 'Resume stream' : 'Pause stream';
  if (livePaused78) liveStop78();
  else liveStart78();
};
document.addEventListener('visibilitychange', () => {
  if (document.hidden) liveStop78();
  else if (!livePaused78) liveStart78();
});
window.addEventListener('pagehide', () => liveStop78());
setInterval(livePaint78, 1000);
function simCheck783(label, value, cls = '') {
  return `<div class="simcheck783"><span>${esc(label)}</span><span class="${cls}">${esc(value)}</span></div>`;
}
function simEvidence783(x) {
  try {
    return JSON.parse(x?.decision?.evidence || '{}');
  } catch {
    return {};
  }
}
function renderSimChecks783(d) {
  let x = (d?.universe || []).find((x) => x.symbol === $('simInspect783').value),
    a = simEvidence783(x).analysis || {},
    q = x?.live?.quote,
    active = x?.live?.state === 'receiving',
    checks = a.checklist || {},
    s = d?.session,
    r = d?.daily_risk;
  let out = simCheck783('Fresh streamed price', active ? 'PASS' : 'WAIT', active ? 'green' : 'gold');
  for (let key of Object.keys(checks).length ? Object.keys(checks) : ['Strategy evaluation pending'])
    out += simCheck783(
      key,
      checks[key] === true ? 'PASS' : checks[key] === false ? 'FAIL' : 'WAIT',
      checks[key] === true ? 'green' : checks[key] === false ? 'red' : 'gold',
    );
  out += simCheck783(
    'Available capital',
    s && s.cash > s.config.fee ? 'Available' : 'WAIT',
    s && s.cash > s.config.fee ? 'green' : 'gold',
  );
  out += simCheck783(
    'Daily risk limit',
    r?.halted ? 'HALTED' : r ? 'Available' : 'Awaiting baseline',
    r?.halted ? 'red' : 'gold',
  );
  $('simChecks783').innerHTML = out;
  $('simReason783').textContent =
    (x?.decision?.action || 'WAIT') +
    ' — ' +
    (x?.decision?.reason || 'Awaiting eligible entry analysis') +
    (x?.decision ? ' · ' + stamp76(x.decision.stamp) : '');
}
function simCurve783(d) {
  let s = d.session,
    capital = s?.capital || Number($('simCapital').value) || 1000,
    curve = d.curve || [],
    a = curve.map((x) => x.equity);
  if (!a.length) a = [capital];
  if (d.metrics && a.at(-1) !== d.metrics.equity) a.push(d.metrics.equity);
  let hi = Math.max(...a, capital * 1.002),
    lo = Math.min(...a, capital * 0.998),
    y = (v) => 15 + ((hi - v) * 126) / (hi - lo || 1),
    x = (i) => 12 + (i * 515) / Math.max(1, a.length - 1);
  let lines = '';
  for (let i = 0; i < 4; i++) {
    let v = hi - ((hi - lo) * i) / 3;
    lines += `<path d="M12 ${y(v)}H530" stroke="currentColor" opacity=".13" stroke-dasharray="4 4"/><text x="538" y="${y(v) + 3}" font-size="10" fill="currentColor" opacity=".7">${esc(v.toFixed(2))}</text>`;
  }
  let points = a.map((v, i) => `${x(i)},${y(v)}`).join(' ');
  $('simCurve').innerHTML =
    lines +
    `<path d="M12 ${y(capital)}H530" stroke="currentColor" opacity=".35" stroke-dasharray="4 4"/><polyline points="${points}" fill="none" stroke="var(${a.at(-1) >= capital ? '--green' : '--red'})" stroke-width="2.2"/><circle cx="${x(a.length - 1)}" cy="${y(a.at(-1))}" r="3" fill="var(--purple)"/><text x="12" y="165" font-size="10" fill="currentColor" opacity=".7">Session start</text><text x="530" y="165" text-anchor="end" font-size="10" fill="currentColor" opacity=".7">Latest mark</text>`;
}
function renderSim783(d) {
  window.desk82?.sim(d);
  let s = d.session,
    m = d.metrics,
    cfg = s?.config || {},
    r = d.daily_risk;
  let inspect = $('simInspect783'),
    prior = inspect.value;
  inspect.innerHTML = (d.universe || []).map((x) => `<option>${esc(x.symbol)}</option>`).join('');
  if ((d.universe || []).some((x) => x.symbol === prior)) inspect.value = prior;
  $('simConfig783').innerHTML = s
    ? tile('Starting capital', usd76(s.capital)) +
      tile('Risk / trade', cfg.risk_pct + '%') +
      tile('Analysis interval', cfg.interval + ' min') +
      tile('Testing period', cfg.days + ' sessions')
    : '';
  simCurve783(d);
  $('simState783').textContent = s
    ? `${s.state} · ${cfg.exploration ? 'Exploration · paper' : cfg.precision ? cfg.precision_mode+' · paper' : cfg.execution_mode === 'live' ? 'Live' : 'Legacy scheduled'}`
    : 'Ready';
  $('simEquityNote783').textContent = s ? 'Session #' + s.id : 'Session start';
  if (d.live_health?.simulator_error || d.live_health?.dropped)
    $('simNote').textContent +=
      ' · Feed processing warning: ' + (d.live_health.simulator_error || 'Some queued market events were dropped');
  if (!s)
    $('simSummary').innerHTML =
      tile('Account equity', usd76(+$('simCapital').value || 1000)) +
      tile('Available cash', usd76(+$('simCapital').value || 1000)) +
      tile('Total return', '0.00%') +
      tile('Open positions', 0);
  else
    $('simSummary').innerHTML =
      tile('Account equity', usd76(m.equity)) +
      tile('Available cash', usd76(s.cash)) +
      tile('Total return', fmt((m.pnl / s.capital) * 100) + '%', m.pnl >= 0 ? 'green' : 'red') +
      tile('Open positions', d.positions.length);
  $('simUniverse').innerHTML =
    `<table><thead><tr><th>Stock</th><th>Price</th><th>Feed status</th><th>Decision</th></tr></thead><tbody>${
      (d.universe || [])
        .map((x) => {
          let q = x.live?.quote,
            state = x.live?.state || 'Not streaming',
            action = x.decision?.action || 'WAIT';
          return `<tr><td><b>${esc(x.symbol)}</b><br><small>${esc(x.exchange)}</small></td><td>${simPrice783(q?.price ?? x.last_price)}<br><small>${esc(stamp76(q?.timestamp ?? x.stamp))}</small></td><td><span class="${state === 'receiving' ? 'green' : 'gold'}">${esc(state)}</span><br><small>${esc(q?.provider || '—')}</small></td><td class="${action === 'BUY' ? 'green' : action === 'SELL' ? 'red' : 'gold'}">${esc(action)}<br><small>${esc(stamp76(x.decision?.stamp))}</small></td></tr>`;
        })
        .join('') || '<tr><td colspan="4">Awaiting virtual session.</td></tr>'
    }</tbody></table>`;
  $('simRisk783').innerHTML =
    simCheck783('Max. allocation / stock', (cfg.allocation_pct ?? 20) + '%') +
    simCheck783('Risk per trade', (cfg.risk_pct ?? 1) + '%') +
    simCheck783(
      'Minimum reward / risk',
      ({ Conservative: 2, Balanced: 1.5, Aggressive: 1.2 }[cfg.profile] || 2) + ':1',
    ) +
    simCheck783('Trading profile', cfg.profile || 'Legacy breakout') +
    simCheck783(
      'Analysis candles',
      { Conservative: '1 hour', Balanced: '15 minutes', Aggressive: '5 minutes' }[cfg.profile] || '1 hour',
    ) +
    simCheck783(
      'Daily loss limit',
      cfg.execution_mode === 'live' ? (cfg.daily_loss_pct ?? 3) + '%' : 'Legacy / not applied',
    ) +
    simCheck783(
      'Daily risk status',
      r?.halted
        ? 'New entries blocked'
        : r
          ? 'Baseline ' + usd76(r.baseline) + ' · ' + r.day
          : 'Awaiting baseline',
      r?.halted ? 'red' : 'gold',
    ) +
    simCheck783(
      'Stop and target monitoring',
      cfg.execution_mode === 'live' ? 'Live eligible trades' : 'Scheduled / awaiting session',
    ) +
    simCheck783('Real-money execution', 'Disabled', 'green');
  $('simPositions783').innerHTML =
    `<table><thead><tr><th>Stock</th><th>Quantity</th><th>Entry</th><th>Stop</th><th>Target</th><th>Last mark</th><th>Unrealised P&L</th></tr></thead><tbody>${
      (d.positions || [])
        .map((h) => {
          let pnl = h.mark * h.qty - h.cost;
          return `<tr><td>${esc(h.symbol)}</td><td>${fmt(h.qty)}</td><td>${simPrice783(h.entry)}</td><td class="red">${simPrice783(h.stop)}</td><td class="green">${simPrice783(h.target)}</td><td>${simPrice783(h.mark)}<br><small>${esc(stamp76(h.stamp))}${s?.state === 'running' && Date.now() / 1000 - h.stamp > 30 ? ' · stale' : ''}</small></td><td class="${pnl >= 0 ? 'green' : 'red'}">${usd76(pnl)}</td></tr>`;
        })
        .join('') || '<tr><td colspan="7">No open positions.</td></tr>'
    }</tbody></table>`;
  $('simPerformance783').innerHTML =
    tile('Closed trades', m?.closed_trades ?? 0) +
    tile('Win rate', m?.win_rate == null ? '—' : fmt(m.win_rate) + '%') +
    tile('Realised P&L', usd76(m?.realized ?? 0), (m?.realized ?? 0) >= 0 ? 'green' : 'red') +
    tile('Max drawdown', fmt(m?.drawdown ?? 0) + '%');
  renderSimChecks783(d);
  renderStrategy784(d);
  renderArena785(d);
}
$('simInspect783').onchange = () => renderSimChecks783(simData76);
$('simCapital').addEventListener('input', () => {
  if (simData76 && !simData76.session) renderSim783(simData76);
});
// V8.2.0: opt-in data provider controls and bounded live evaluation.
let enginePanel = document.createElement('div');
enginePanel.className = 'panel';
enginePanel.innerHTML = `<h2>Unified data engine</h2><p class="muted">US feed routing · Twelve Data historical analysis retained; new simulator sessions share the live engine. Alpaca Basic: IEX only. No brokerage orders.</p><p id="engineStatus">Loading…</p><label><input type="checkbox" id="engineEnabled"> Enable Alpaca</label><label>Preferred US stream <select id="enginePreference"><option>Finnhub</option><option>Alpaca</option><option>Automatic</option></select></label><label><input type="checkbox" id="engineFallback"> Controlled fallback (two feeds while enabled; Automatic also compares both)</label><label><input type="checkbox" id="engineHistory"> Enable separate IEX historical evaluation</label><div class="grid"><label>Alpaca symbol cap<input type="number" id="engineCap" min="1" max="10"></label><label>REST daily cap<input type="number" id="engineDaily" min="0" max="1000"></label><label>REST rolling minute cap<input type="number" id="engineMinute" min="1" max="100"></label></div><button id="engineSave">Save & reconnect</button> <button id="engineReload">Refresh</button><p id="engineMessage" class="muted"></p><h3>Provider evaluation · selected US stock</h3><p class="muted">60-second comparison of observed trades; one concurrent test, shares existing connections. Results are not consolidated market coverage.</p><button id="engineCompare">Start comparison</button> <button id="engineCancel">Stop</button><pre id="engineResults" style="white-space:pre-wrap;overflow-wrap:anywhere"></pre><h3>IEX historical sample</h3><select id="engineTf"><option>15min</option><option>1h</option><option selected>1day</option><option>1week</option><option>1month</option></select> <button id="engineHistoryTest">Fetch sample</button><p id="engineHistoryResult" class="muted"></p>`;
$('resources').querySelector('.group76').append(enginePanel);
let compare7812 = null;
async function loadEngine7812() {
  let d = await api('/api/data-engine'),
    c = d.config;
  $('engineEnabled').checked = c.enabled;
  $('enginePreference').value = c.preference;
  $('engineFallback').checked = c.fallback;
  $('engineHistory').checked = c.historical;
  $('engineCap').value = c.cap;
  $('engineDaily').value = c.daily;
  $('engineMinute').value = c.minute;
  $('engineStatus').textContent =
    `Alpaca credentials: ${d.key_present ? 'configured' : 'missing'} · ${d.alpaca_allowed ? 'available' : 'disabled'} · IEX · REST ${d.used}/${c.daily} today · ${d.minute}/${c.minute} rolling minute`;
}
$('engineReload').onclick = () => loadEngine7812().catch((e) => status('engineMessage', e.message));
$('engineSave').onclick = async () => {
  try {
    let enabled = $('engineEnabled').checked;
    await api('/api/data-engine', 'POST', {
      enabled,
      preference: enabled ? $('enginePreference').value : 'Finnhub',
      fallback: enabled && $('engineFallback').checked,
      historical: enabled && $('engineHistory').checked,
      cap: +$('engineCap').value,
      daily: +$('engineDaily').value,
      minute: +$('engineMinute').value,
    });
    await loadEngine7812();
    liveStart78();
    status('engineMessage', 'Saved. Live stream reconnected.');
  } catch (e) {
    status('engineMessage', e.message);
  }
};
function stopCompare7812() {
  if (compare7812) compare7812.close();
  compare7812 = null;
  $('engineCompare').disabled = false;
}
$('engineCancel').onclick = stopCompare7812;
$('engineCompare').onclick = () => {
  stopCompare7812();
  $('engineCompare').disabled = true;
  $('engineResults').textContent = 'Collecting ' + selected.symbol + '…';
  let symbol = selected.symbol,
    es = new EventSource('/api/data-engine/compare?' + params());
  compare7812 = es;
  es.onmessage = (e) => {
    if (compare7812 !== es) return;
    let d = JSON.parse(e.data);
    if (d.error) {
      $('engineResults').textContent = d.error;
      stopCompare7812();
      return;
    }
    $('engineResults').textContent =
      symbol +
      ' · ' +
      d.elapsed +
      's\n' +
      Object.entries(d.providers)
        .map(
          ([n, p]) =>
            `${n}: ${p.state} | raw ${p.raw} | accepted ${p.accepted} | rejected ${p.rejected}\nFirst observed: ${p.first_observed_seconds ?? '—'}s | last delivery delay: ${p.last_delivery_delay ?? '—'}s | fresh samples: ${p.fresh_sample_pct}%\nLast price: ${p.tick?.price ?? '—'} | error: ${p.last_error ?? 'none'}`,
        )
        .join('\n\n');
    if (d.done) stopCompare7812();
  };
  es.onerror = () => {
    $('engineResults').textContent += '\nEvaluation connection ended; verify providers and credentials.';
    stopCompare7812();
  };
};
$('engineHistoryTest').onclick = async () => {
  let b = $('engineHistoryTest');
  b.disabled = true;
  try {
    let d = await api('/api/data-engine/history', 'POST', query($('engineTf').value));
    let last = d.rows.at(-1);
    $('engineHistoryResult').textContent =
      `${d.meta.symbol} · ${d.meta.provider} ${d.meta.feed} · ${d.rows.length} bars · Latest ${last.time} · close ${last.close} USD · sample only, no change to active technical analysis`;
    await loadEngine7812();
  } catch (e) {
    status('engineHistoryResult', e.message);
  } finally {
    b.disabled = false;
  }
};
let showBefore7812 = show;
show = function (t) {
  showBefore7812(t);
  if (t === 'resources') loadEngine7812().catch((e) => status('engineMessage', e.message));
  else stopCompare7812();
};
window.addEventListener('pagehide', stopCompare7812);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopCompare7812();
});
// V8.2.0: one chart workspace; separate, non-overlapping source segments.
const proAPI = window.TradeProChart;
const proPanel = document.createElement('div');
proPanel.id = 'proPanel7813';
proPanel.className = 'panel';
proPanel.hidden = true;
proPanel.innerHTML = `<div class="row"><div><div class="eyebrow">PROFESSIONAL CHARTING</div><h2 id="proSymbol">Chart workspace</h2><strong id="proPrice" style="font-size:30px">—</strong><div id="proSource" class="muted">Awaiting data</div></div><div class="controls" id="proHeaderActions"><button id="proExpand" type="button">Expand chart</button><button id="proReload" type="button">Reload history</button><button id="proRefreshQuote" type="button">Refresh analysis</button></div></div><div class="controls" id="proFrames"></div><div class="controls" id="proFeedControls"><label>History source <select id="proHistorySource"><option value="Twelve Data">Twelve Data</option><option value="Alpaca">Alpaca IEX (opt-in)</option></select></label><label>Live preference <select id="proLivePref" disabled><option>Finnhub</option><option>Alpaca</option><option>Automatic</option></select></label><button id="proResources" type="button">Provider settings</button><button id="proPause" type="button">Pause stream</button></div><div class="muted" id="proPrefStatus"></div><div class="controls" id="proIndicators"><label><input type="checkbox" data-pro="ema" checked> EMA 9/21</label><label><input type="checkbox" data-pro="long"> EMA 50/200</label><label><input type="checkbox" data-pro="volume" checked> Volume</label><label><input type="checkbox" data-pro="sr" checked> S/R</label><label><input type="checkbox" data-pro="rsi"> RSI</label><label><input type="checkbox" data-pro="macd"> MACD</label><label><input type="checkbox" data-pro="levels" checked> Trade levels</label></div><div id="proOhlc"></div><div id="proRead" class="muted">Move across a candle to inspect OHLCV.</div><div id="proChartHost" aria-label="Interactive price chart"></div><div class="controls"><button id="proZoomOut" type="button">Zoom −</button><button id="proZoomIn" type="button">Zoom +</button><button id="proLatest" type="button">Latest →</button><button id="proFit" type="button">Fit history</button><button id="proLevel" type="button">Draw level</button><button id="proTrendline" type="button">Draw trendline</button><button id="proClear" type="button">Clear drawings</button></div><p class="muted" id="proStatus"></p><p class="muted" id="proTimer"></p><div id="proHealth"></div><small>Historical bars and observed live trades are separate source segments. Unobserved intervals are not filled; time spacing can compress gaps. Live volume is feed-specific; gaps and partial candles are possible. Times: UTC. Analysis and trading decisions below remain based on existing completed historical candles.</small><p id="proAttribution"></p>`;
$('charts').prepend(proPanel);
const legacyChartPanel = $('chart').closest('.panel');
const proFallback = document.createElement('p');
proFallback.className = 'muted';
proFallback.textContent = 'Professional renderer unavailable; original charts remain available.';
proFallback.hidden = true;
legacyChartPanel.prepend(proFallback);
let proChart = null,
  proEngine = null,
  proSeries = {},
  proStored = {},
  proHistory = null,
  proToken = 0,
  proKey = '',
  proFlags = { ema: true, long: false, volume: true, sr: true, rsi: false, macd: false, levels: true },
  proLines = [],
  proDrawings = [],
  proMode = '',
  proPoints = [],
  proLastLevels = '',
  proStyle = '',
  proQuoteLine = null,
  proQuoteSignature = '',
  proCross = false,
  proLoading = false;
const proFrames = [
  ['1min', '1m'],
  ['5min', '5m'],
  ['15min', '15m'],
  ['30min', '30m'],
  ['1h', '1H'],
  ['4h', '4H'],
  ['1day', '1D'],
  ['1week', '1W'],
  ['1month', '1M'],
  ['1year', '1Y'],
];
for (const [v, l] of proFrames) {
  if (![...$('interval').options].some((o) => o.value === v)) $('interval').add(new Option(l, v));
  let b = document.createElement('button');
  b.type = 'button';
  b.textContent = l;
  b.dataset.frame = v;
  b.onclick = () => {
    $('interval').value = v;
    $('interval').onchange();
  };
  $('proFrames').append(b);
}
function proCard(id, values) {
  let html = values.map(([k, v]) => tile(k, v)).join('');
  let el = $(id);
  if (el.dataset.html !== html) {
    el.innerHTML = html;
    el.dataset.html = html;
  }
}
function proOHLC(b) {
  proCard('proOhlc', [
    ['Open', fmt(b?.open)],
    ['High', fmt(b?.high)],
    ['Low', fmt(b?.low)],
    ['Close', fmt(b?.close)],
  ]);
}
function proTheme() {
  let c = getComputedStyle(document.body);
  return { bg: '#ffffff', text: c.color || '#e5e7ef', grid: '#8993ad25' };
}
function proInit() {
  if (proChart) return true;
  const L = window.LightweightCharts || window.TradeNativeChart;
  if (!L || !proAPI) {
    proFallback.hidden = false;
    return false;
  }
  try {
    proEngine = L;
    proPanel.hidden = false;
    let t = proTheme();
    proChart = L.createChart($('proChartHost'), {
      autoSize: true,
      layout: { background: { type: 'solid', color: t.bg }, textColor: t.text, attributionLogo: true },
      grid: { vertLines: { color: t.grid }, horzLines: { color: t.grid } },
      timeScale: { timeVisible: true, secondsVisible: false, rightOffset: 4 },
      rightPriceScale: { borderVisible: false },
      crosshair: { mode: 0 },
    });
    for (const n of ['history', 'live']) {
      proSeries[n] = proChart.addSeries(L.CandlestickSeries, {
        upColor: n === 'live' ? '#45d6b0' : '#299e8b',
        downColor: n === 'live' ? '#ff92a9' : '#db6f80',
        borderVisible: false,
        wickUpColor: '#41bda6',
        wickDownColor: '#e77b90',
        priceFormat: { type: 'price', precision: 4, minMove: 0.0001 },
        lastValueVisible: n === 'live',
        priceLineVisible: false,
      });
      proSeries[n + 'Vol'] = proChart.addSeries(L.HistogramSeries, {
        priceScaleId: 'volume',
        priceFormat: { type: 'volume' },
        lastValueVisible: false,
        priceLineVisible: false,
      });
      proSeries[n + 'Vol'].priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
      for (const period of [9, 21, 50, 200])
        proSeries[n + 'E' + period] = proChart.addSeries(L.LineSeries, {
          color: { 9: '#e2ba61', 21: '#b397ed', 50: '#77afd8', 200: '#e39fca' }[period],
          lineWidth: 1,
          priceLineVisible: false,
          lastValueVisible: false,
          crosshairMarkerVisible: false,
        });
    }
    proChart.subscribeCrosshairMove((p) => {
      proCross = !!p.time;
      let b = p.seriesData?.get(proSeries.live),
        n = 'Observed live';
      if (!b) {
        b = p.seriesData?.get(proSeries.history);
        n = 'Historical';
      }
      if (b && b.open != null) {
        proOHLC(b);
        const v = p.seriesData.get(proSeries[n === 'Historical' ? 'historyVol' : 'liveVol']);
        $('proRead').textContent =
          `${n} · ${new Date(Number(p.time) * 1000).toISOString().slice(0, 16).replace('T', ' ')} UTC · O ${fmt(b.open)} H ${fmt(b.high)} L ${fmt(b.low)} C ${fmt(b.close)} V ${fmt(v?.value)}`;
      } else if (!proCross) $('proRead').textContent = 'Move across a candle to inspect OHLCV.';
    });
    proChart.subscribeClick((p) => {
      if (!proMode || !p.point || !p.time) return;
      let price = proSeries.history.coordinateToPrice(p.point.y);
      if (!Number.isFinite(price) || price <= 0) return;
      if (proMode === 'level') {
        proDrawings.push({
          line: proSeries.history.createPriceLine({
            price,
            color: '#b89bea',
            lineWidth: 1,
            lineStyle: 2,
            axisLabelVisible: true,
            title: 'Manual',
          }),
        });
        proMode = '';
      } else {
        proPoints.push({ time: p.time, value: price });
        if (proPoints.length === 2) {
          let points = proPoints.sort((a, b) => a.time - b.time);
          if (points[0].time !== points[1].time) {
            let s = proChart.addSeries(L.LineSeries, {
              color: '#b89bea',
              lineWidth: 2,
              lastValueVisible: false,
              priceLineVisible: false,
            });
            s.setData(points);
            proDrawings.push({ series: s });
          }
          proPoints = [];
          proMode = '';
        }
      }
      $('proStatus').textContent = proMode ? 'Select second point' : 'Drawing added';
    });
    proPanel.hidden = false;
    $('charts').classList.add('proActive7813');
    document.body.classList.add('proChartsActive');
    livePanel78.style.display = 'none';
    $('proAttribution').innerHTML =
      L === window.LightweightCharts
        ? '<a href="https://www.tradingview.com/" target="_blank" rel="noopener noreferrer">TradingView Lightweight Charts™</a> · Copyright © 2025 TradingView, Inc. · <a href="/assets/chart-license" target="_blank" rel="noopener noreferrer">Apache 2.0 license</a>'
        : 'Native professional chart · TradingView library unavailable';
    liveChart781.style.display = 'none';
    for (let id of [
      'chart',
      'charttoggle76',
      'levels76',
      'ema76',
      'vol76',
      'zoomIn',
      'zoomOut',
      'older',
      'newer',
      'candleRead',
      'frameButtons',
      'interval',
      'chartRun',
    ]) {
      let el = $(id);
      if (el) el.style.display = 'none';
    }
    legacyChartPanel.querySelector('.charttoggle76')?.style.setProperty('display', 'none');
    return true;
  } catch (e) {
    try {
      proChart?.remove();
    } catch (_) {}
    proChart = null;
    proPanel.hidden = true;
    proFallback.hidden = false;
    console.warn('Professional chart fallback', e);
    return false;
  }
}
function proClearDrawings() {
  if (!proChart) return;
  for (const d of proDrawings) {
    if (d.series) proChart.removeSeries(d.series);
    else proSeries.history.removePriceLine(d.line);
  }
  proDrawings = [];
  proMode = '';
  proPoints = [];
}
function proSet(n, rows) {
  proStored[n] = proAPI.sync(proSeries[n], proStored[n] || [], rows);
}
function proOscillators() {
  const L = proEngine;
  for (const n of ['rsiH', 'rsiL', 'macdH', 'macdL'])
    if (proSeries[n]) {
      proChart.removeSeries(proSeries[n]);
      delete proSeries[n];
      delete proStored[n];
    }
  let pane = 1;
  if (proFlags.rsi) {
    for (const n of ['rsiH', 'rsiL'])
      proSeries[n] = proChart.addSeries(
        L.LineSeries,
        {
          title: 'RSI',
          color: n === 'rsiH' ? '#b79bea' : '#55d9b0',
          lastValueVisible: false,
          priceLineVisible: false,
        },
        pane,
      );
    pane++;
  }
  if (proFlags.macd) {
    for (const n of ['macdH', 'macdL'])
      proSeries[n] = proChart.addSeries(
        L.HistogramSeries,
        { title: 'MACD histogram', lastValueVisible: false, priceLineVisible: false },
        pane,
      );
  }
}
function proPaintUnsafe(force = false) {
  if (tab !== 'charts' || !proInit()) return;
  let frame = $('interval').value,
    key = selected.symbol + '@' + selected.exchange + '|' + frame + '|' + $('proHistorySource').value;
  if (proKey !== key) {
    proKey = key;
    proLastLevels = '';
    proClearDrawings();
    force = true;
  }
  let hist =
    $('proHistorySource').value === 'Alpaca'
      ? proHistory?.key === key
        ? proHistory.data.chart_rows
        : []
      : chartData?.chart_rows || [];
  let sec = proAPI.seconds[frame],
    obs = sec ? liveSeries781[String(sec)] || [] : [];
  let segments = proAPI.compose(hist, obs, frame, Date.now() / 1000);
  for (const n of ['history', 'live']) {
    let rows = segments[n];
    proSet(
      n,
      rows.map(({ time, open, high, low, close }) => ({ time, open, high, low, close })),
    );
    proSet(
      n + 'Vol',
      proFlags.volume
        ? rows.map((b) => ({
            time: b.time,
            value: b.volume,
            color: b.close >= b.open ? '#2ab69d66' : '#e5788866',
          }))
        : [],
    );
    for (const p of [9, 21, 50, 200])
      proSet(n + 'E' + p, (p < 50 ? proFlags.ema : proFlags.long) ? proAPI.ema(rows, p).slice(p - 1) : []);
  }
  for (const [n, rows] of [
    ['rsiH', segments.history],
    ['rsiL', segments.live],
    ['macdH', segments.history],
    ['macdL', segments.live],
  ])
    if (proSeries[n]) proSet(n, n.startsWith('rsi') ? proAPI.rsi(rows) : proAPI.macd(rows));
  let a = chartData?.analysis,
    p = chartData?.plan,
    levels = [];
  if (proFlags.sr && a) levels.push(['Support', a.support, '#078d72'], ['Resistance', a.resistance, '#eb8198']);
  let precisionD = window.tradePrecision786,
    precisionR = precisionD?.selected,
    precisionValid =
      precisionD?.symbol === selected.symbol &&
      precisionD?.exchange === selected.exchange &&
      precisionD?.expires > Date.now() / 1000 &&
      ['BUY NOW', 'BUY ON DIP', 'BUY ON BREAKOUT'].includes(precisionD?.decision);
  if (proFlags.levels && precisionValid && precisionR) {
    levels.push(
      ['Entry floor', precisionR.entry_floor, '#aa90ea'],
      ['Entry ceiling', precisionR.entry_ceiling, '#aa90ea'],
      ['Protective stop', precisionR.stop, '#eb8198'],
      ['Target 1', precisionR.target, '#078d72'],
      ['Target 2', precisionR.target2, '#078d72'],
    );
    if (Number.isFinite(precisionD.vwap)) levels.push(['VWAP ref.', precisionD.vwap, '#a76109']);
  } else if (proFlags.levels && p)
    levels.push(
      ['Research entry', p.buy, '#aa90ea'],
      ['Research exit', p.exit, '#eb8198'],
      ['Research target', p.target, '#078d72'],
    );
  let signature = JSON.stringify(levels);
  if (signature !== proLastLevels) {
    for (const l of proLines) proSeries.history.removePriceLine(l);
    proLines = [];
    for (const [title, price, color] of levels)
      if (Number.isFinite(price) && price > 0)
        proLines.push(
          proSeries.history.createPriceLine({
            price,
            color,
            lineWidth: 1,
            lineStyle: 2,
            axisLabelVisible: true,
            title: title + ' · analysis',
          }),
        );
    proLastLevels = signature;
  }
  let t = proTheme(),
    style = JSON.stringify(t);
  if (style !== proStyle) {
    proChart.applyOptions({ layout: { background: { type: 'solid', color: t.bg }, textColor: t.text } });
    proStyle = style;
  }
  if (force && (segments.history.length || segments.live.length)) {
    let n = segments.history.length + segments.live.length;
    proChart.timeScale().setVisibleLogicalRange({ from: Math.max(0, n - 70), to: n + 3 });
  }
  $('proSymbol').textContent = selected.symbol + ' · ' + (selected.exchange || 'Exchange not selected');
  let fresh = liveTick78 && liveState78 === 'receiving' && Date.now() / 1000 - liveTick78.timestamp <= 30;
  let last = segments.live.at(-1) || segments.history.at(-1);
  let qs = fresh && sec ? String(liveTick78.price) + '|' + liveProvider7812 : '';
  if (qs !== proQuoteSignature) {
    if (proQuoteLine) proSeries.history.removePriceLine(proQuoteLine);
    proQuoteLine = qs
      ? proSeries.history.createPriceLine({
          price: liveTick78.price,
          color: '#4bd8b6',
          lineWidth: 1,
          lineStyle: 2,
          axisLabelVisible: true,
          title: (liveProvider7812 || 'Live') + ' trade',
        })
      : null;
    proQuoteSignature = qs;
  }
  if (!proCross) proOHLC(last);
  proCard('proHealth', [
    ['Live provider', liveProvider7812 || '—'],
    ['Chart bars', segments.history.length + segments.live.length],
    ['Accepted trades', liveDiag78.accepted ?? 0],
    ['Delivery delay', liveDiag78.delay_seconds == null ? '—' : liveDiag78.delay_seconds + 's'],
  ]);
  let displayPrice = liveTick78?.price ?? last?.close,
    currency = liveTick78 ? 'USD' : chartData?.meta?.currency || quoteData?.currency || '';
  $('proPrice').textContent =
    displayPrice == null
      ? '—'
      : (currency === 'USD' ? '$' : '') +
        fmt(displayPrice) +
        (currency && currency !== 'USD' ? ' ' + currency : '');
  $('proSource').textContent = liveTick78
    ? (liveProvider7812 || 'Unknown') +
      ' · ' +
      (fresh ? 'Live observed trade' : 'Last known trade (not live)') +
      ' · ' +
      new Date(liveTick78.timestamp * 1000).toLocaleTimeString()
    : last
      ? 'Last chart close · not a live quote'
      : 'Awaiting data';
  $('proStatus').textContent =
    (proLoading ? 'Loading historical data… · ' : '') +
    `${$('proHistorySource').value}: ${segments.history.length} historical bars | ${liveProvider7812 || 'No live provider'}: ${segments.live.length} non-overlapping observed bars` +
    (segments.omitted ? ' · overlapping provisional historical candle omitted' : '') +
    (obs.length > segments.live.length ? ' · overlapping observed bars excluded' : '') +
    (sec ? '' : ' · historical timeframe only') +
    (proHistory?.key === key && proHistory.error ? ' · ' + proHistory.error : '') +
    ($('proHistorySource').value === 'Twelve Data' && !chartData ? ' · ' + $('chartStatus').textContent : '');
  let b = segments.live.at(-1),
    remaining = b && sec ? Math.max(0, Math.ceil(b.time + sec - Date.now() / 1000)) : 0;
  $('proTimer').textContent =
    remaining && fresh
      ? `Observed forming candle: ${Math.floor(remaining / 60)}m ${remaining % 60}s remaining`
      : 'No fresh forming candle';
  $('proPause').textContent = livePaused78 ? 'Resume stream' : 'Pause stream';
  for (const x of $('proFrames').children) x.setAttribute('aria-pressed', String(x.dataset.frame === frame));
}
function proPaint(force = false) {
  try {
    proPaintUnsafe(force);
  } catch (e) {
    console.warn('Professional chart rendering failed', e);
    try {
      proChart?.remove();
    } catch (_) {}
    proChart = null;
    proStored = {};
    proSeries = {};
    proLines = [];
    proDrawings = [];
    proPanel.hidden = true;
    document.body.classList.remove('proChartsActive');
    $('charts').classList.remove('proActive7813');
    livePanel78.style.display = '';
    liveChart781.style.display = '';
    for (let id of [
      'chart',
      'levels76',
      'ema76',
      'vol76',
      'zoomIn',
      'zoomOut',
      'older',
      'newer',
      'candleRead',
      'frameButtons',
      'interval',
      'chartRun',
    ])
      $(id).style.display = '';
    legacyChartPanel.querySelector('.charttoggle76').style.display = '';
    proFallback.hidden = false;
    proFallback.textContent = 'Professional chart rendering failed; original charts remain available.';
    proInit = () => false;
    paintCandles781();
  }
}
async function proLoadHistory() {
  if (tab !== 'charts' || !proInit()) return;
  let key =
      selected.symbol + '@' + selected.exchange + '|' + $('interval').value + '|' + $('proHistorySource').value,
    token = ++proToken;
  if ($('proHistorySource').value !== 'Alpaca') {
    proLoading = false;
    proHistory = null;
    proPaint(true);
    return;
  }
  proLoading = true;
  proHistory = null;
  proPaint();
  try {
    let data = await api('/api/data-engine/history', 'POST', query($('interval').value));
    if (token !== proToken) return;
    proHistory = { key, data };
  } catch (e) {
    if (token !== proToken) return;
    proHistory = { key, error: e.message, data: { chart_rows: [] } };
  } finally {
    if (token === proToken) {
      proLoading = false;
      proPaint(true);
    }
  }
}
async function proPrefs() {
  try {
    let d = await api('/api/data-engine'),
      sel = $('proLivePref');
    sel.value = d.config.preference;
    for (let o of sel.options) o.disabled = o.value !== 'Finnhub' && (!d.config.enabled || !d.key_present);
    sel.disabled = false;
    $('proPrefStatus').textContent = 'Live preference applies to the shared US stream.';
  } catch (e) {
    $('proLivePref').disabled = true;
    $('proPrefStatus').textContent = 'Change the live provider in Resources.';
  }
}
$('proLivePref').onchange = async () => {
  let sel = $('proLivePref'),
    want = sel.value;
  sel.disabled = true;
  try {
    let d = await api('/api/data-engine');
    if (want !== 'Finnhub' && (!d.config.enabled || !d.key_present))
      throw Error('Enable Alpaca in Resources first');
    await api('/api/data-engine', 'POST', { ...d.config, preference: want });
    if (!livePaused78) liveStart78();
    await proPrefs();
  } catch (e) {
    await proPrefs();
    $('proPrefStatus').textContent = e.message;
  }
};
$('proHistorySource').onchange = proLoadHistory;
$('proRefreshQuote').onclick = () => $('quoteRefresh').click();
$('proReload').onclick = () => {
  if ($('proHistorySource').value === 'Alpaca') proLoadHistory();
  else {
    if ($('interval').value === '1day') daily = null;
    loadChart();
  }
};
$('proResources').onclick = () => show('resources');
$('proPause').onclick = () => $('liveToggle78').click();
$('proExpand').onclick = () => {
  let expanded = proPanel.classList.toggle('proExpanded');
  $('proExpand').textContent = expanded ? 'Close expanded chart' : 'Expand chart';
};
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && proPanel.classList.contains('proExpanded')) $('proExpand').click();
});
$('proFit').onclick = () => proChart?.timeScale().fitContent();
$('proLatest').onclick = () => proChart?.timeScale().scrollToRealTime();
function proZoom(mult) {
  let t = proChart?.timeScale(),
    r = t?.getVisibleLogicalRange();
  if (r) {
    let center = (r.from + r.to) / 2,
      width = (r.to - r.from) * mult;
    t.setVisibleLogicalRange({ from: center - width / 2, to: center + width / 2 });
  }
}
$('proZoomIn').onclick = () => proZoom(0.75);
$('proZoomOut').onclick = () => proZoom(1.33);
$('proLevel').onclick = () => {
  proMode = 'level';
  proPoints = [];
  $('proRead').textContent = 'Select a price on the chart';
};
$('proTrendline').onclick = () => {
  proMode = 'trend';
  proPoints = [];
  $('proRead').textContent = 'Select two chart points';
};
$('proClear').onclick = proClearDrawings;
$('proIndicators').onchange = (e) => {
  let n = e.target.dataset.pro;
  if (!n) return;
  proFlags[n] = e.target.checked;
  if (n === 'rsi' || n === 'macd') proOscillators();
  proPaint();
};
let proDrawBefore = draw;
draw = function () {
  proDrawBefore();
  if (tab === 'charts') proPaint(true);
};
let proLiveBefore = livePaint78;
livePaint78 = function () {
  proLiveBefore();
  if (tab === 'charts') proPaint();
};
let proFrameBefore = $('interval').onchange;
$('interval').onchange = function () {
  ++proToken;
  proLoading = false;
  proHistory = null;
  proFrameBefore();
  if (tab === 'charts' && $('proHistorySource').value === 'Alpaca') proLoadHistory();
  else proPaint(true);
};
let proSelectBefore = selectStock;
selectStock = function (...args) {
  let old = epoch;
  proToken++;
  proLoading = false;
  proHistory = null;
  let v = proSelectBefore(...args);
  if (epoch !== old && tab === 'charts') {
    proPaint(true);
    if ($('proHistorySource').value === 'Alpaca') proLoadHistory();
  }
  return v;
};
let proShowBefore = show;
show = function (t) {
  proShowBefore(t);
  if (t === 'charts') {
    proPaint(true);
    if (proChart) proPrefs();
    if (proChart) {
      document.body.classList.add('proChartsActive');
      livePanel78.style.display = 'none';
    }
    if ($('proHistorySource').value === 'Alpaca' && !proHistory) proLoadHistory();
  } else {
    document.body.classList.remove('proChartsActive');
    livePanel78.style.display = '';
    if (proPanel.classList.contains('proExpanded')) $('proExpand').click();
  }
};
// V8.2.0: cache-only UI refresh; never makes upstream price requests.
let rtBusy = false,
  rtInit = false,
  rtLastForm = null,
  rtSeenEvents = 0;
function rtRow(r) {
  let q = r.quote;
  return `<div class="item"><div class="row"><b>${esc(r.symbol)} · ${esc(r.exchange)}</b><span class="tag">${esc(r.state)}</span></div><p>${q ? fmt(q.price) + ' USD · ' + esc(q.provider) + ' · ' + esc(new Date(q.timestamp * 1000).toLocaleTimeString()) : 'No observed price'}</p><small>${esc((r.consumers || []).join(' · '))}${r.actual_consumers ? ' · Subscribed: ' + esc(r.actual_consumers.join(' · ') || 'none') : ''}</small></div>`;
}
async function rtRefresh(force = false) {
  if (rtBusy || document.hidden || !['resources', 'portfolio', 'discover', 'alerts'].includes(tab)) return;
  rtBusy = true;
  let view = tab;
  try {
    let d = await api('/api/realtime');
    if (view !== tab) return;
    if (view === 'resources') {
      let k = JSON.stringify(d.config);
      if (!rtInit || force || k !== rtLastForm) {
        $('rtEnabled').checked = d.config.enabled;
        $('rtPortfolio').checked = d.config.portfolio;
        $('rtDiscover').checked = d.config.discover;
        $('rtCap').value = d.config.cap;
        rtInit = true;
        rtLastForm = k;
      }
      $('rtMetrics').innerHTML =
        tile('Monitored symbols', d.rows.filter((r) => r.providers.length && r.state !== 'disabled').length) +
        tile('Processed events', d.processed) +
        tile('Queue drops', d.dropped) +
        tile('Notification drops', d.notification_drops);
      $('rtRows').innerHTML =
        d.rows.map(rtRow).join('') || '<p class="muted">No active background subscriptions.</p>';
      $('rtStatus').textContent =
        d.error || `${d.config.enabled ? 'Enabled' : 'Disabled'} · ${d.mode} · US regular session only`;
    }
    if (view === 'discover')
      $('rtDiscoverRows').innerHTML =
        d.rows
          .filter((r) => r.consumers.includes('Discover'))
          .map(rtRow)
          .join('') || '<p class="muted">No live candidates monitored.</p>';
    if (view === 'alerts') {
      $('rtAlertRows').innerHTML =
        d.rows
          .filter((r) => r.consumers.includes('Alerts'))
          .map(rtRow)
          .join('') || '<p class="muted">No live alert subscriptions. Check monitoring settings and capacity.</p>';
      rtSeenEvents = d.processed;
      await loadAlerts();
    }
    if (view === 'portfolio') {
      let p = await api('/api/realtime/portfolio');
      if (tab !== view) return;
      $('rtPortfolioTotals').innerHTML = Object.entries(p.totals)
        .map(
          ([c, t]) =>
            tile(c + ' invested', fmt(t.cost)) +
            tile(c + ' live value', t.missing ? 'Partial: ' + fmt(t.value) : fmt(t.value)) +
            tile(c + ' unrealised P/L', t.missing ? 'Incomplete' : fmt(t.value - t.cost)),
        )
        .join('');
      $('rtPortfolioRows').innerHTML =
        p.rows
          .map(
            (h) =>
              `<div class="item"><div class="row"><b>${esc(h.symbol)} · ${esc(h.exchange)}</b><span class="tag">${esc(h.state)}</span></div><p>${h.value == null ? 'Fresh valuation unavailable' : fmt(h.value) + ' ' + esc(h.currency) + ' · P/L ' + fmt(h.pnl)}</p><small>${h.quote ? esc(h.quote.provider) + ' · ' + esc(new Date(h.quote.timestamp * 1000).toLocaleTimeString()) : 'No streamed quote'}</small></div>`,
          )
          .join('') || '<p>No holdings.</p>';
    }
  } catch (e) {
    let id = {
      resources: 'rtStatus',
      alerts: 'rtAlertRows',
      portfolio: 'rtPortfolioRows',
      discover: 'rtDiscoverRows',
    }[view];
    if (tab === view && $(id)) $(id).textContent = 'Monitoring unavailable: ' + e.message;
  } finally {
    rtBusy = false;
  }
}
$('enableLiveAlerts').onclick = async () => {
  try {
    await api('/api/price-alerts/enable-live', 'POST', {});
    $('liveAlertEnableStatus').textContent = 'Enabled. Waiting for subscription and fresh trade.';
    await rtRefresh(true);
    await loadAlerts();
  } catch (e) {
    $('liveAlertEnableStatus').textContent = e.message;
  }
};
$('rtForm').onsubmit = async (e) => {
  e.preventDefault();
  try {
    await api('/api/realtime', 'POST', {
      enabled: $('rtEnabled').checked,
      portfolio: $('rtPortfolio').checked,
      discover: $('rtDiscover').checked,
      cap: Number($('rtCap').value),
    });
    rtInit = false;
    await rtRefresh(true);
  } catch (e) {
    $('rtStatus').textContent = e.message;
  }
};
let rtOverviewBefore = livePaint78;
livePaint78 = function () {
  rtOverviewBefore();
  let q = liveTick78;
  let fresh = liveState78 === 'receiving' && q && Date.now() / 1000 - q.timestamp <= 30;
  $('rtOverviewState').textContent = fresh ? 'Live observed trade' : liveState78;
  $('rtOverviewPrice').textContent = q ? fmt(q.price) + ' USD' : '—';
  $('rtOverviewSource').textContent = q
    ? (fresh ? 'Observed ' : 'Last known (not live) ') +
      (liveProvider7812 || '') +
      ' · ' +
      new Date(q.timestamp * 1000).toLocaleTimeString()
    : 'Historical quote and analysis remain separate.';
};
let rtShowBefore = show;
show = function (t) {
  rtShowBefore(t);
  rtRefresh();
};
setInterval(rtRefresh, 3000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) rtRefresh();
});
setInterval(tickClock72, 1000);
setInterval(() => {
  if (!document.hidden) loadClock72();
}, 60000);
setInterval(() => {
  if (!document.hidden) {
    loadWatch().catch(() => {});
    if (tab === 'news' || tab === 'overview') loadNews();
    if (tab === 'alerts') loadAlerts().catch(() => {});
    if (tab === 'discover') loadDiscovery().catch(() => {});
  }
}, 300000);
function strategyCards784(d) {
  if (!d?.strategy_results?.length) return '';
  return `<div class="panel"><h3>Adaptive strategy evaluation · ${esc(d.profile || 'Balanced')}</h3><p class="muted">Observed levels only. Checklist scores are not profit probabilities.</p>${d.strategy_results.map((x) => `<div class="row" style="padding:8px 0;align-items:center"><b>${esc(x.strategy)}</b><span class="${x.eligible ? 'green' : 'gold'}">${x.eligible ? 'Eligible' : 'WAIT'} · ${x.score}%</span></div><small class="muted">${esc(x.failed?.join(' · ') || 'All strategy checks passed')}</small>`).join('')}</div>`;
}
function renderStrategy784(d) {
  $('simStrategyStats784').innerHTML = d.strategy_stats?.length
    ? `<table><thead><tr><th>Strategy</th><th>Entries</th><th>Closed</th><th>Wins</th><th>Realised</th></tr></thead><tbody>${d.strategy_stats.map((x) => `<tr><td>${esc(x.strategy)}</td><td>${x.entries}</td><td>${x.closed}</td><td>${x.wins}</td><td>${usd76(x.pnl)}</td></tr>`).join('')}</tbody></table>`
    : '<p class="muted">No strategy orders yet.</p>';
  $('simRejections784').innerHTML = d.rejection_stats?.length
    ? d.rejection_stats
        .map(
          (x) =>
            `<div class="row" style="justify-content:space-between;padding:6px 0"><small>${esc(x.reason)}</small><b>${x.count}</b></div>`,
        )
        .join('')
    : '<p class="muted">No recorded WAIT decisions yet.</p>';
  $('simMonitor784').innerHTML =
    (d.universe || [])
      .map((x) => {
        let a = simEvidence783(x).analysis || {};
        return `<details style="padding:8px 0"><summary><b>${esc(x.symbol)}</b> · ${esc(a.strategy || 'Awaiting strategy evaluation')} · ${esc(x.decision?.action || 'WAIT')}</summary>${strategyCards784(a) || '<p class="muted">No adaptive strategy evaluation available.</p>'}</details>`;
      })
      .join('') || '<p class="muted">Create a new session to monitor strategies.</p>';
}
function profile784() {
  let p = $('simProfile784').value,
    c = { Conservative: ['1 hour', 2, 0.5], Balanced: ['15 minutes', 1.5, 1], Aggressive: ['5 minutes', 1.2, 2] }[
      p
    ];
  $('simProfileInfo784').textContent =
    `${c[0]} completed candles · minimum net reward/risk ${c[1]}:1 · suggested virtual risk ${c[2]}%. Entry check interval is separate.`;
  estimate76();
}
$('simProfile784').onchange = () => {
  let p = $('simProfile784').value;
  $('simRisk').value = { Conservative: 0.5, Balanced: 1, Aggressive: 2 }[p];
  profile784();
};
profile784();
// V8.2.0: cache-only competition and prospective forecast display.
const arenaPalette785 = ['#6448b7', '#4ed3a9', '#70b5f2', '#e2b76b', '#e88ba2'];
function arenaEstimate785() {
  let n = document.querySelectorAll('#simStrategies784 input:checked').length,
    accounts = $('simArena785').checked ? n + 1 : 1,
    cap = Math.max(0, Number($('simCapital').value) || 0);
  $('simBenchmark785').disabled = !$('simArena785').checked;
  $('simArenaEstimate785').textContent =
    `${accounts} virtual account${accounts === 1 ? '' : 's'} · ${usd76(cap)} each · ${usd76(cap * accounts)} total virtual capital · $0 real money.`;
}
for (let id of ['simArena785', 'simCapital', 'simBenchmark785', 'simForecast785'])
  $(id).addEventListener('input', arenaEstimate785);
$('simStrategies784').addEventListener('change', arenaEstimate785);
arenaEstimate785();
function arenaPct785(x) {
  return x == null ? '—' : fmt(x) + '%';
}
function arenaNum785(x) {
  return x == null ? '—' : fmt(x);
}
function arenaSpark785(a, color) {
  let pts = a.curve || [],
    vals = pts.map((x) => x.equity);
  if (!vals.length) return '';
  let lo = Math.min(...vals, a.capital * 0.998),
    hi = Math.max(...vals, a.capital * 1.002),
    x = (i) => 4 + (i * 142) / Math.max(1, vals.length - 1),
    y = (v) => 4 + (33 * (hi - v)) / (hi - lo);
  return `<svg viewBox="0 0 150 41" aria-hidden="true"><path d="M4 ${y(a.capital)}H146" stroke="currentColor" opacity=".2" stroke-dasharray="4 3"/><polyline points="${vals.map((v, i) => `${x(i)},${y(v)}`).join(' ')}" stroke="${color}" stroke-width="1.8" fill="none"/></svg>`;
}
function arenaCurve785(d) {
  let a = d.arena || [],
    series = a.map((x, i) => ({
      name: x.name,
      c: arenaPalette785[i % 5],
      p: (x.curve || []).map((v) => ({ t: v.stamp, r: (v.equity / x.capital - 1) * 100 })),
    }));
  let bench = d.arena_benchmark || [],
    cap = d.session?.capital;
  if (bench.length && cap)
    series.push({
      name: 'Buy & hold',
      c: '#a5a9b9',
      p: bench.map((v) => ({ t: v.stamp, r: (v.equity / cap - 1) * 100 })),
      dash: true,
    });
  let pts = series.flatMap((x) => x.p);
  if (!pts.length) return;
  let t0 = Math.min(...pts.map((p) => p.t)),
    t1 = Math.max(...pts.map((p) => p.t)),
    lo = Math.min(-0.1, ...pts.map((p) => p.r)),
    hi = Math.max(0.1, ...pts.map((p) => p.r)),
    x = (t) => 12 + (555 * (t - t0)) / Math.max(0.001, t1 - t0),
    y = (v) => 12 + (175 * (hi - v)) / (hi - lo);
  let lines = '';
  for (let i = 0; i < 5; i++) {
    let v = hi - ((hi - lo) * i) / 4;
    lines += `<path d="M12 ${y(v)}H567" stroke="currentColor" opacity=".13"/><text x="575" y="${y(v) + 4}" font-size="10" fill="currentColor" opacity=".75">${v.toFixed(2)}%</text>`;
  }
  lines += `<path d="M12 ${y(0)}H567" stroke="currentColor" opacity=".35" stroke-dasharray="4 4"/>`;
  for (let ss of series) {
    if (!ss.p.length) continue;
    lines += `<polyline points="${ss.p.map((p) => `${x(p.t)},${y(p.r)}`).join(' ')}" stroke="${ss.c}" ${ss.dash ? 'stroke-dasharray="4 3"' : ''} stroke-width="2.1" fill="none"/><circle cx="${x(ss.p.at(-1).t)}" cy="${y(ss.p.at(-1).r)}" r="2.5" fill="${ss.c}"/>`;
  }
  $('simArenaCurve785').innerHTML =
    lines +
    `<text x="12" y="211" font-size="10" fill="currentColor">${esc(stamp76(t0))}</text><text x="567" y="211" font-size="10" text-anchor="end" fill="currentColor">${esc(stamp76(t1))}</text>`;
  $('simArenaLegend785').innerHTML = series
    .map(
      (ss) =>
        `<small class="arenaLegend785"><i class="arenaSwatch785" style="background:${ss.c}"></i>${esc(ss.name)}</small>`,
    )
    .join('');
}
function forecastTable785(rows, key) {
  return rows?.length
    ? `<table><thead><tr><th>${key === 'symbol' ? 'Stock' : 'Horizon'}</th><th>Accuracy</th><th>Decisive</th><th>Missed</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${esc(r[key])}</td><td>${arenaPct785(r.directional_accuracy)}</td><td>${r.decisive}</td><td>${r.counts.Missed}</td></tr>`).join('')}</tbody></table>`
    : '<p class="muted">Awaiting resolved observations.</p>';
}
function renderArena785(d) {
  let a = d.arena || [],
    v = d.validation;
  $('simArenaCurveWrap785').hidden = !a.length;
  $('simArenaCards785').innerHTML = a.length
    ? a
        .map((r, i) => {
          let m = r.metrics,
            c = arenaPalette785[i % 5];
          return `<div class="arenaCard785"><b style="color:${c}">${esc(r.name)}</b><div class="muted">Virtual account equity</div><div class="arenaValue785">${usd76(m.equity)}</div><b class="${r.return_pct >= 0 ? 'green' : 'red'}">${r.return_pct >= 0 ? '+' : ''}${arenaPct785(r.return_pct)}</b>${arenaSpark785(r, c)}<div class="arenaMeta785"><span class="muted">Win rate</span><b>${arenaPct785(m.win_rate)}</b></div><div class="arenaMeta785"><span class="muted">Closed trades</span><b>${m.closed_trades}</b></div><div class="arenaMeta785"><span class="muted">Open positions</span><b>${r.open_positions}${r.stale_positions ? ' · ' + r.stale_positions + ' stale' : ''}</b></div></div>`;
        })
        .join('')
    : '<p class="muted">Enable the Strategy Arena when creating a new simulation. Existing sessions are unchanged.</p>';
  $('simArenaStats785').innerHTML = a.length
    ? `<table><thead><tr><th>Strategy</th><th>Return</th><th>Realised P&amp;L</th><th>Drawdown</th><th>Profit factor</th><th>Avg win</th><th>Avg loss</th><th>Avg hold (min)</th><th>Return / drawdown</th></tr></thead><tbody>${[
        ...a,
      ]
        .sort((x, y) => y.return_pct - x.return_pct)
        .map(
          (r) =>
            `<tr><td>${esc(r.name)}</td><td>${arenaPct785(r.return_pct)}</td><td>${usd76(r.metrics.realized)}</td><td>${arenaPct785(r.metrics.drawdown)}</td><td>${arenaNum785(r.metrics.profit_factor)}</td><td>${r.avg_win == null ? '—' : usd76(r.avg_win)}</td><td>${r.avg_loss == null ? '—' : usd76(r.avg_loss)}</td><td>${arenaNum785(r.avg_hold_minutes)}</td><td>${arenaNum785(r.return_over_drawdown)}</td></tr>`,
        )
        .join('')}</tbody></table>`
    : '';
  $('simArenaRejections785').innerHTML = a.length
    ? a
        .map(
          (r) =>
            `<details style="margin-top:8px"><summary>${esc(r.name)} · rejection statistics (${r.observations} decisions)</summary>${(r.rejection_stats || []).map((x) => `<div class="arenaForecastRow785 row" style="justify-content:space-between"><small>${esc(x.reason)}</small><b>${x.count}</b></div>`).join('') || '<p class="muted">No recorded rejections.</p>'}</details>`,
        )
        .join('')
    : '';
  if (a.length) arenaCurve785(d);
  else {
    $('simArenaCurve785').replaceChildren();
    $('simArenaLegend785').replaceChildren();
  }
  $('simArenaReview785').innerHTML = a.length
    ? `<h3>Review notes &amp; entry trend performance</h3><p class="muted">Review thresholds are diagnostic only. A sample of 20 trades is a review prompt, not statistical proof. No strategy rules are changed automatically.</p>${a.map((r) => `<details style="margin-top:8px"><summary>${esc(r.name)} · ${r.metrics.closed_trades < 20 ? 'Limited closed-trade sample' : 'Review observed outcomes'}</summary><p class="muted">${r.metrics.closed_trades < 20 ? 'Collect more closed trades before interpreting rankings.' : 'Compare costs, drawdown and market conditions; validate any revised rule on unseen data.'} ${r.rejection_stats?.length ? 'Most frequent recorded WAIT: ' + esc(r.rejection_stats[0].reason) + '.' : ''}</p>${r.by_entry_trend?.length ? `<div class="simtable783"><table><thead><tr><th>Entry trend</th><th>Closed</th><th>Wins</th><th>Net P&amp;L</th></tr></thead><tbody>${r.by_entry_trend.map((x) => `<tr><td>${esc(x.trend)}</td><td>${x.closed}</td><td>${x.wins}</td><td>${usd76(x.pnl)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Awaiting completed trades with entry evidence.</p>'}</details>`).join('')}`
    : '';
  $('simForecastSummary785').innerHTML = v
    ? tile('Directional accuracy', arenaPct785(v.directional_accuracy)) +
      tile('Decisive directions', v.decisive) +
      tile('Correct directions', v.directional_correct) +
      tile('Incorrect directions', v.directional_incorrect) +
      tile('All pending', v.counts.Pending) +
      tile('All missed', v.counts.Missed) +
      tile('All inconclusive', v.counts.Inconclusive) +
      tile('Total forecasts', v.total)
    : '<p class="muted">Prospective validation is available for new sessions with recording enabled.</p>';
  $('simForecastHorizon785').innerHTML = forecastTable785(v?.by_horizon, 'horizon');
  $('simForecastStock785').innerHTML = forecastTable785(v?.by_symbol, 'symbol');
  $('simForecastJournal785').innerHTML = v?.journal?.length
    ? v.journal
        .map(
          (r) =>
            `<article class="item"><div class="row"><b>${esc(r.symbol)} · ${esc(r.horizon)} · ${esc(r.direction)}</b><span class="${r.outcome === 'Correct' ? 'green' : r.outcome === 'Incorrect' ? 'red' : 'gold'}">${esc(r.outcome)}</span></div><p>Issued ${esc(stamp76(r.issued))} · due ${esc(stamp76(r.due))}</p><p>Reference ${simPrice783(r.price)} · observed ${simPrice783(r.actual)} · ${esc(r.provider)}</p>${r.reason ? `<small>${esc(r.reason)}</small>` : ''}</article>`,
        )
        .join('')
    : '<p class="muted">No forecasts recorded yet.</p>';
}
// V8.2.0 — decision-first workspace. The original application controls and handlers remain in place.
(() => {
  'use strict';
  const modes = ['Desk 5m', 'Scalping', 'Intraday', 'Swing', 'Positional'],
    profiles = ['Conservative', 'Balanced', 'Aggressive'];
  let mode786 = 'Desk 5m',
    profile786 = 'Balanced',
    prepared786 = null,
    precisionBusy = false,
    seq786 = 0,
    simView = 'Session',
    signalBusy = false,
    discoverBusy = false;
  try {
    const p = JSON.parse(localStorage.getItem('tradeintel.precision.preferences') || '{}');
    if (modes.includes(p.mode)) mode786 = p.mode;
    if (profiles.includes(p.profile)) profile786 = p.profile;
  } catch (_) {}
  const stamp = (t) => (Number.isFinite(t) ? new Date(t * 1000).toLocaleString() : '—');
  const usd = (p) =>
    Number.isFinite(p)
      ? '$' + p.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: p < 1 ? 5 : 4 })
      : '—';
  const statusTone = (d) =>
    d === 'BUY NOW' || d === 'HOLD'
      ? 'green'
      : d === 'AVOID' || d === 'EXIT NOW'
        ? 'red'
        : d?.startsWith('BUY ON') || d === 'BOOK PROFIT'
          ? 'gold'
          : '';
  const options = (arr, val) =>
    arr.map((v) => `<option ${v === val ? 'selected' : ''}>${esc(v)}</option>`).join('');
  const US = () => ['NASDAQ', 'NYSE', 'NYSE ARCA', 'AMEX', 'NYSE AMERICAN'].includes(selected.exchange);
  const details = (title, nodes, cls = 'compactDetails786') => {
    let x = document.createElement('details');
    x.className = cls;
    let label = document.createElement('summary');
    label.textContent = title;
    x.append(label);
    let inner = document.createElement('div');
    inner.className = 'detailInner786';
    for (let n of nodes) if (n) (x.append(inner), inner.append(n));
    return x;
  };
  const heading = (title, desc) => {
    let e = document.createElement('div');
    e.className = 'refinedHeading786';
    e.innerHTML = `<h1>${esc(title)}</h1><p>${esc(desc)}</p>`;
    return e;
  };
  const panel = (id, html) => {
    let e = document.createElement('div');
    e.id = id;
    e.className = 'panel';
    e.innerHTML = html;
    return e;
  };
  // Main price header: one compact group, not three independent live price cards.
  const quote = document.querySelector('main>.quote'),
    quoteRow = document.createElement('div');
  quoteRow.id = 'quoteRow786';
  quote.before(quoteRow);
  quoteRow.append(quote, livePanel78);
  // Reorder the original overview panels and tuck legacy research under a single disclosure.
  const overview = $('overview'),
    oldOverview = [...overview.children];
  const overviewDetails = details('Research, market context & monitoring', oldOverview, 'panel details786');
  overviewDetails.id = 'overviewDetails786';
  overview.append(overviewDetails);
  overview.prepend(heading('Overview', 'One clear decision, the price levels, and the evidence behind it.'));
  function makeDecision(id) {
    let e = panel(
      id,
      `<div class="precisionHeader786"><div><h2>Trading decision</h2><small class="precisionSymbol786"></small></div><div class="controls"><select class="precisionMode786" aria-label="Trading mode">${options(modes, mode786)}</select><button type="button" class="primary precisionRun786">Analyze setup</button></div></div><div class="decision786" data-tone=""><div class="eyebrow">ENTRY ASSESSMENT</div><div class="signal786">DATA UNAVAILABLE</div><p class="precisionReason786 muted">Prepare a fresh setup to begin.</p></div><div class="levels786"><div><small>Entry zone</small><strong class="precisionEntry786">—</strong></div><div><small>Protective stop</small><strong class="precisionStop786 red">—</strong></div><div><small>First target</small><strong class="precisionTarget786 green">—</strong></div></div><div class="precisionMeta786"><small class="precisionMetaText786">No live setup prepared</small><div class="controls"><button type="button" class="precisionAlert786" disabled>Arm entry signal</button><button type="button" class="precisionChart786">${id === 'precisionOverview786' ? 'Open chart' : 'Overview'}</button></div></div><p class="precisionStatus786" role="status" aria-live="polite"></p><details class="precisionEvidence786"><summary>Why this decision? · technical evidence</summary><div class="precisionEvidenceBody786 muted"></div></details><details><summary>Trade plan & position sizing</summary><div class="precisionPlanBody786 muted"></div><div class="form"><label>Available capital (USD)<input class="precisionCapital786" type="number" min="0" value="100" step="any"></label><label>Risk budget (%)<input class="precisionRisk786" type="number" min="0.1" max="5" value="1" step="0.1"></label><label>Allocation cap (%)<input class="precisionAlloc786" type="number" min="1" max="100" value="20" step="1"></label></div><p class="precisionSize786 muted">Prepare a valid setup for position sizing.</p></details><small class="muted" style="display:block;margin-top:12px">Rule-based research, not a guaranteed fill. Bid/ask and full-market liquidity are not verified. No brokerage orders.</small>`,
    );
    e.classList.add('precisionPanel786');
    return e;
  }
  const mainDecision = makeDecision('precisionOverview786');
  overview.children[0].after(mainDecision);
  const overviewChart = panel(
    'priceChart786',
    `<div class="row"><div><h2>Price action</h2><small id="overviewChartSource786">Historical candles</small></div><button type="button" id="overviewChartOpen786">Professional chart →</button></div><div id="overviewChartBody786" class="chartEmpty786">Waiting for market data.</div><small id="overviewChartNote786" class="muted"></small>`,
  );
  mainDecision.after(overviewChart);
  const charts = $('charts');
  const chartDecision = makeDecision('precisionCharts786');
  charts.prepend(heading('Charts', 'Price action, execution levels and professional indicators.'));
  charts.append(chartDecision);
  // Existing professional chart remains fully functional, including indicator and provider controls.
  const providerControls = $('proFeedControls'),
    prefStatus = $('proPrefStatus'),
    indicatorControls = $('proIndicators');
  if (providerControls && prefStatus && indicatorControls) {
    let d = details('Indicators & data source', [providerControls, prefStatus, indicatorControls]);
    $('proFrames').after(d);
  }
  const legacyEvidence = $('evidence'),
    legacyMetrics = $('metrics');
  if (legacyEvidence && legacyMetrics) {
    let d = details('Detailed technical indicators', [legacyEvidence, legacyMetrics]);
    $('candleRead').after(d);
  }
  // The old near-term panel is a research reference, no longer a competing primary recommendation.
  const oldNearCharts = $('nearCharts');
  if (oldNearCharts) {
    const d = details('Research reference · alternate horizon', [oldNearCharts], 'panel details786');
    d.id = 'chartDetails786';
    chartDecision.after(d);
  }
  // Give secondary pages concise headings without discarding the actual forms and results.
  for (const [id, title, desc] of [
    ['news', 'News', 'Company headlines, catalysts and saved source-backed research.'],
    ['alerts', 'Alerts', 'Manage signal watches, protective levels and notification history.'],
    ['portfolio', 'Portfolio', 'Track holdings, live value and your own exit plans.'],
    ['discover', 'Discover', 'Review prepared opportunities and the existing screening universe.'],
    ['settings', 'Settings', 'Trading preferences, appearance and system controls.'],
    ['resources', 'Resources', 'Data quality, provider capacity and API consumption.'],
    ['simulator', 'Simulator', 'Validate the engine with virtual capital and prospective predictions.'],
  ])
    $(id).prepend(heading(title, desc));
  // Move duplicate decorative hero copy into existing headings; retain state and data IDs.
  for (const id of ['news', 'discover']) {
    let hero = $(id).querySelector(':scope > .hero');
    if (hero) {
      let summary = hero.querySelector('small');
      if (summary) {
        let p = document.createElement('p');
        p.className = 'muted';
        p.style.fontSize = '12px';
        p.textContent = summary.textContent;
        $(id).firstElementChild.append(p);
      }
      hero.remove();
    }
  }
  // Alerts and portfolio use durable signal watches, not dummy UI actions.
  const signalsPanel = panel(
    'precisionSignals786',
    '<div class="row"><div><h2>Precision signals</h2><small>Prepared entry plans and tracked exits</small></div><button type="button" id="signalRefresh786">Refresh</button></div><div id="signalRows786"><p class="muted">No signal watches loaded.</p></div><p id="signalStatus786" class="precisionStatus786" role="status"></p>',
  );
  $('alerts').firstElementChild.after(signalsPanel);
  const exitPanel = panel(
    'precisionExitPanel786',
    `<h2>Position exit intelligence</h2><p class="muted">Set an actual holding's protective stop and target. Trailing protection is optional. These are one-time alerts, never orders.</p><div id="exitRows786"></div><details><summary>Track a holding</summary><form id="exitForm786" class="form"><label>USD holding<select id="exitHolding786" required><option value="">Select a holding</option></select></label><label>Protective stop (USD)<input id="exitStop786" type="number" min="0.000001" step="any" required></label><label>Profit target (USD)<input id="exitTarget786" type="number" min="0.000001" step="any" required></label><label>Trailing stop (%) · 0 = off<input id="exitTrail786" type="number" min="0" max="20" step="0.1" value="0"></label><button class="primary">Arm exit watch</button></form><small>Requires Economy/Active, automatic price alerts and background monitoring. Regular US sessions only.</small></details><p id="exitStatus786" class="precisionStatus786" role="status"></p>`,
  );
  $('portfolio').firstElementChild.after(exitPanel);
  const opportunities = panel(
    'precisionDiscover786',
    `<div class="row"><div><h2>Prepared opportunities</h2><small>Only previously analyzed setups; no full-market claims.</small></div><button type="button" id="opportunityRefresh786">Refresh</button></div><div class="controls" id="opportunityFilters786"><button type="button" data-filter786="All" class="active">All</button><button type="button" data-filter786="Eligible">Eligible</button><button type="button" data-filter786="Conditional">Conditional</button></div><div id="opportunityRows786"><p class="muted">Analyze stocks from Overview or the saved discovery results.</p></div>`,
  );
  $('discover').firstElementChild.after(opportunities);
  const pref = panel(
    'precisionSettings786',
    `<h2>Trading preferences</h2><p class="muted">Default precision mode and experimental strategy profile. These preferences are local to this device.</p><div class="form"><label>Trading mode<select class="precisionMode786" aria-label="Default precision mode">${options(modes, mode786)}</select></label><label>Signal profile<select id="precisionProfile786">${options(profiles, profile786)}</select></label></div><p class="muted" id="precisionPrefsNote786">Conservative uses stricter R and confirmation. All profiles require fresh trade observations.</p>`,
  );
  $('settings').firstElementChild.after(pref);
  const diag = panel(
    'precisionDiagnostics786',
    `<h2>Precision data readiness</h2><p class="muted">No extra market-data request is made by this diagnostic view.</p><div class="grid" id="precisionDiagGrid786"></div><small>Historical candles: Twelve Data · live trades: selected Finnhub/Alpaca feed. Bid/ask, full-market depth, halts and automated catalyst gating are not integrated.</small><p id="precisionDiagStatus786" class="precisionStatus786"></p>`,
  );
  $('resources').firstElementChild.after(diag);
  // Progressive disclosure on secondary pages. Keep primary data and actual editable controls.
  const alertsSections = [...$('alerts').children];
  for (const x of alertsSections) {
    if (x.classList.contains('cols')) {
      const d = details('Notification delivery & technical scan health', [x], 'panel details786');
      $('alerts').append(d);
    }
  }
  const portfolioChildren = [...$('portfolio').children];
  const manualHoldings = $('holdingForm')?.closest('.panel');
  if (manualHoldings) {
    let add = details('Add or manage holdings', [$('holdingForm')]);
    manualHoldings.prepend(add);
  }
  // Simulator: four internal views. Never replace the real simulation report with a mock.
  const sim = $('simulator'),
    simHero = sim.querySelector(':scope > .hero');
  if (simHero) {
    simHero.classList.add('simStatusHero786');
    let h = simHero.querySelector('h2');
    if (h) h.textContent = 'Simulation session';
    let e = simHero.querySelector('.eyebrow');
    if (e) e.textContent = 'VIRTUAL CAPITAL ONLY';
  }
  const simNav = document.createElement('div');
  simNav.id = 'simViewNav786';
  simNav.setAttribute('aria-label', 'Simulator views');
  simNav.innerHTML = ['Session', 'Strategy Arena', 'Predictions', 'Journal']
    .map(
      (v) =>
        `<button type="button" data-sim-view786="${v}" class="${v === simView ? 'active' : ''}">${v}</button>`,
    )
    .join('');
  sim.firstElementChild.after(simNav);
  for (const el of [...sim.children]) {
    if (el === simNav || el.classList.contains('refinedHeading786')) continue;
    let v = 'Session';
    if (el.id === 'simArenaPanel785' || el.querySelector('#simStrategyStats784')) v = 'Strategy Arena';
    if (el.id === 'simForecastPanel785' || el.querySelector('#simAccuracyRing')) v = 'Predictions';
    if (el.querySelector('#simJournal') || el.querySelector('#simMonitor784')) v = 'Journal';
    el.dataset.simViews786 = v;
  }
  function setSimView(v) {
    simView = v;
    for (let e of sim.querySelectorAll(':scope > [data-sim-views786]'))
      e.classList.toggle('simHidden786', e.dataset.simViews786 !== v);
    for (let b of simNav.querySelectorAll('button')) {
      b.classList.toggle('active', b.dataset.simView786 === v);
      b.setAttribute('aria-pressed', String(b.dataset.simView786 === v));
    }
  }
  simNav.addEventListener('click', (e) => {
    let b = e.target.closest('button[data-sim-view786]');
    if (b) setSimView(b.dataset.simView786);
  });
  setSimView('Session');
  const simPrecision = document.createElement('div');
  simPrecision.className = 'compactDetails786';
  simPrecision.innerHTML = `<h3>Entry engine</h3><label><input type="checkbox" id="simExplore8"> Exploration — experimental paper trades</label><p>Five-minute momentum or recovery; 1:1 minimum net reward/risk. Maximum 2% risk and 30% allocation. Arena disabled in this mode.</p><label><input type="checkbox" id="simPrecision786" checked> Use shared precision engine (experimental)</label><label style="display:block;margin-top:8px">Precision mode <select id="simPrecisionMode786"><option>Desk 5m</option><option>Intraday</option><option>Scalping</option></select></label><p class="muted">Desk 5m uses the intraday desk rules. Entry still depends on fees, slippage and available capital.</p>`;
  $('simProfile784').closest('label').after(simPrecision);
  if (![...$('simInterval').options].some((o) => o.value === '1'))
    $('simInterval').prepend(new Option('1 minute · precision only', '1'));
  function estimatePrecision786() {
    let enabled = $('simPrecision786').checked,
      n = Array.from({ length: 5 }, (_, i) => $('simTicker' + i).value.trim()).filter(Boolean).length,
      cycles = Math.ceil(390 / Math.max(1, +$('simInterval').value));
    if (!enabled && +$('simInterval').value < 5) $('simInterval').value = '5';
    const desk=enabled && $('simPrecisionMode786').value==='Desk 5m';
    if(desk) {
      $('simInterval').value='5';
      const profile=$('simProfile784').value;
      $('simProfileInfo784').textContent='5 minutes · minimum net reward/risk '+({Conservative:2,Balanced:1.5,Aggressive:1.2}[profile])+':1 · confirmed close and fresh trade';
    }else profile784();
    $('simInterval').disabled=desk;
    $('simPrecisionMode786').disabled = !enabled;
    $('simInterval').querySelector('option[value="1"]').disabled = !enabled;
    let old = $('simEstimate');
    old.textContent = desk ? `Desk 5m · up to ${n*78} scheduled checks per session. One history request per cache miss.` : enabled
      ? `Up to ${n * cycles} setup evaluations per regular session; up to five history datasets per uncached setup. Cache and API budgets apply; one-minute cadence can exhaust free quotas.`
      : `Up to ${n * Math.ceil(390 / +$('simInterval').value)} scheduled legacy evaluations per session; shared live subscriptions and cached history.`;
  }
  for (let e of [
    $('simPrecision786'),
    $('simPrecisionMode786'),
    $('simInterval'),
    $('simStocks'),
    $('simProfile784'),
  ])
    e.addEventListener('change', estimatePrecision786);
  $('simStocks').addEventListener('input', estimatePrecision786);
  estimatePrecision786();
  // Trading mode is separate from chart timeframe, and syncs across the workspace.
  function persistPrefs() {
    try {
      localStorage.setItem(
        'tradeintel.precision.preferences',
        JSON.stringify({ mode: mode786, profile: profile786 }),
      );
    } catch (_) {}
    for (let x of document.querySelectorAll('.precisionMode786')) x.value = mode786;
    $('precisionProfile786').value = profile786;
  }
  function precisionPath() {
    return (
      '/api/precision?' +
      new URLSearchParams({
        symbol: selected.symbol,
        exchange: selected.exchange,
        mode: mode786,
        profile: profile786,
      })
    );
  }
  function canShowLevels(d) {
    return !!(
      d?.selected &&
      ['BUY NOW', 'BUY ON BREAKOUT', 'BUY ON DIP'].includes(d.decision) &&
      d.prepared &&
      d.expires > Date.now() / 1000
    );
  }
  function displayPrecision(d) {
    prepared786 = d;
    window.tradePrecision786 = d;
    window.desk82?.render();
    for (let root of [mainDecision, chartDecision]) {
      let get = (c) => root.querySelector('.' + c),
        r = d?.selected || {},
        shown = canShowLevels(d),
        decision = d?.decision || 'DATA UNAVAILABLE',
        cls = statusTone(decision);
      get('precisionSymbol786').textContent =
        `${selected.symbol} · ${selected.exchange || 'Choose exchange'} · ${mode786}`;
      get('precisionMode786').value = mode786;
      get('decision786').dataset.tone = cls;
      get('signal786').textContent = decision;
      get('signal786').className = 'signal786 ' + cls;
      get('precisionReason786').textContent = d?.reason || 'Prepare a fresh setup to begin.';
      get('precisionEntry786').textContent = shown ? `${usd(r.entry_floor)}–${usd(r.entry_ceiling)}` : '—';
      get('precisionStop786').textContent = shown ? usd(r.stop) : '—';
      get('precisionTarget786').textContent = shown ? usd(r.target) : '—';
      get('precisionMetaText786').textContent = d?.prepared
        ? `${d.provider ? d.provider + ' · observed ' + usd(d.price) + ' · ' + stamp(d.quote_time) : 'No fresh observed trade'} · ${d.interval || ''} · expires ${stamp(d.expires)}`
        : 'No valid prepared setup';
      get('precisionAlert786').disabled = !(
        d?.prepared &&
        d.expires > Date.now() / 1000 &&
        d.strategy_results?.some((a) => a.ready)
      );
      get('precisionRun786').disabled = precisionBusy || !US();
      get('precisionRun786').textContent = precisionBusy ? 'Analyzing…' : 'Analyze setup';
      const frames = Object.entries(d?.timeframes || {});
      get('precisionEvidenceBody786').innerHTML = frames.length
        ? `<div class="frameGrid786">${frames.map(([k, v]) => `<div><small>${esc(k)} · completed</small><b class="${tone(v.trend)}">${esc(v.trend)}</b><small>${esc(stamp(v.last_bar))}</small></div>`).join('')}</div><p class="muted">${esc(d.vwap_note || '')} ${Number.isFinite(d.vwap) ? '· ' + usd(d.vwap) : ''} · ${esc(d.spread_status || '')}</p>${(
            d.strategy_results || []
          )
            .map(
              (a) =>
                `<details><summary>${esc(a.strategy)} · ${a.eligible ? 'Eligible' : a.ready ? 'Armed condition' : 'Not eligible'} · ${esc(a.score)}% checks</summary>${Object.entries(
                  a.checklist || {},
                )
                  .map(
                    ([k, v]) =>
                      `<div class="evidenceRow786"><span>${esc(k)}</span><b class="${v ? 'green' : 'gold'}">${v ? 'PASS' : 'FAIL'}</b></div>`,
                  )
                  .join('')}</details>`,
            )
            .join('')}<small>Checklist completion is not the probability of profit.</small>`
        : '<p>Analysis requires completed historical candles and a fresh supported stream.</p>';
      get('precisionPlanBody786').innerHTML = shown
        ? `<div class="evidenceRow786"><span>Strategy</span><b>${esc(r.strategy)}</b></div><div class="evidenceRow786"><span>Trigger / support watch</span><b>${usd(r.kind === 'dip' ? r.watch_price : r.trigger)}</b></div><div class="evidenceRow786"><span>Second observed target</span><b>${usd(r.target2)}</b></div><div class="evidenceRow786"><span>R/R at worst zone entry (before costs)</span><b>${Number.isFinite(r.rr_at_ceiling) ? r.rr_at_ceiling.toFixed(2) + ':1' : '—'}</b></div><p>${esc(r.target_basis || 'No supported target')}. Entry and exit levels are conditional.</p>`
        : '<p>No actionable current entry plan.</p>';
      sizePrecision(root);
    }
    paintOverviewChart();
    paintPrecisionDiag();
    if (tab === 'charts' && typeof proPaint === 'function') proPaint();
  }
  function sizePrecision(root) {
    let out = root.querySelector('.precisionSize786'),
      r = prepared786?.selected;
    if (
      !canShowLevels(prepared786) ||
      !r ||
      !(r.stop > 0 && r.entry_ceiling > r.stop && r.target > r.entry_ceiling)
    ) {
      out.textContent = 'No current valid trade plan.';
      return;
    }
    let cap = +root.querySelector('.precisionCapital786').value,
      risk = +root.querySelector('.precisionRisk786').value,
      alloc = +root.querySelector('.precisionAlloc786').value;
    if (!(cap > 0 && risk > 0 && risk <= 5 && alloc > 0 && alloc <= 100)) {
      out.textContent = 'Enter positive capital and valid risk/allocation limits.';
      return;
    }
    let entry = r.entry_ceiling,
      q = Math.floor(Math.min((cap * alloc) / 100 / entry, (cap * risk) / 100 / (entry - r.stop)));
    out.textContent = `${q} whole shares · ${usd(q * entry)} allocation · ${usd(q * (entry - r.stop))} estimated stop loss · ${usd(q * (r.target - entry))} potential target gain. Before spread, fees and slippage; losses can exceed estimate.`;
  }
  function setDecisionStatus(text) {
    for (let root of [mainDecision, chartDecision])
      root.querySelector('.precisionStatus786').textContent = text || '';
    if ($('notice82')) $('notice82').textContent=text || '';
  }
  async function pollPrecision(force = false) {
    if (precisionBusy || (!force && !['overview', 'charts'].includes(tab)) || (!force && document.hidden)) return;
    if (!US()) {
      displayPrecision({
        decision: 'DATA UNAVAILABLE',
        reason:
          'Choose an explicit supported US exchange in stock search. Historical research remains available below.',
      });
      return;
    }
    if (!force && !prepared786?.prepared) return;
    let e = epoch,
      seq = ++seq786;
    try {
      let d = await api(precisionPath());
      if (e === epoch && seq === seq786 && !precisionBusy) displayPrecision(d);
    } catch (err) {
      if (e === epoch && seq === seq786 && !precisionBusy)
        displayPrecision({ decision: 'DATA UNAVAILABLE', reason: err.message });
    }
  }
  async function analyzePrecision() {
    if (precisionBusy || !US()) return;
    precisionBusy = true;
    let e = epoch,
      seq = ++seq786;
    setDecisionStatus('');
    displayPrecision({ decision: 'DATA UNAVAILABLE', reason: 'Preparing the selected setup…' });
    try {
      let d = await api('/api/precision', 'POST', { ...query(), mode: mode786, profile: profile786 });
      if (e === epoch && seq === seq786) {
        precisionBusy = false;
        displayPrecision(d);
        setDecisionStatus('');
      }
    } catch (err) {
      if (e === epoch && seq === seq786) {
        precisionBusy = false;
        displayPrecision({ decision: 'DATA UNAVAILABLE', reason: err.message });
        setDecisionStatus('Check Resources for quota, history and stream availability.');
      }
    } finally {
      if (e === epoch && seq === seq786) {
        precisionBusy = false;
        for (let r of [mainDecision, chartDecision]) {
          r.querySelector('.precisionRun786').disabled = !US();
          r.querySelector('.precisionRun786').textContent = 'Analyze setup';
        }
      }
    }
  }
  async function armEntry() {
    let e = epoch;
    try {
      let d = await api('/api/precision/signals', 'POST', { ...query(), mode: mode786, profile: profile786 });
      if (e === epoch)
        setDecisionStatus(
          'Entry watch saved until ' +
            stamp(d.expires) +
            '. Check Alerts for subscription state. No automatic refresh or order.',
        );
    } catch (err) {
      if (e === epoch) setDecisionStatus(err.message);
    }
  }
  function openChart() {
    show('charts');
    let frame = prepared786?.interval;
    if (frame && [...$('interval').options].some((o) => o.value === frame)) {
      $('interval').value = frame;
      $('interval').onchange();
    } else if (!chartData) loadChart();
  }
  for (let root of [mainDecision, chartDecision]) {
    root.querySelector('.precisionRun786').onclick = analyzePrecision;
    root.querySelector('.precisionAlert786').onclick = armEntry;
    root.querySelector('.precisionChart786').onclick = () =>
      root === mainDecision ? openChart() : show('overview');
    root.addEventListener('input', (e) => {
      if (e.target.matches('.precisionCapital786,.precisionRisk786,.precisionAlloc786')) sizePrecision(root);
    });
  }
  $('overviewChartOpen786').onclick = openChart;
  function onPrefs() {
    seq786++;
    precisionBusy = false;
    prepared786 = null;
    window.tradePrecision786 = null;
    persistPrefs();
    setDecisionStatus('');
    displayPrecision(null);
    pollPrecision(true);
    if (tab === 'discover') loadOpportunities();
  }
  for (let x of document.querySelectorAll('.precisionMode786'))
    x.onchange = () => {
      mode786 = x.value;
      onPrefs();
    };
  $('precisionProfile786').onchange = (e) => {
    profile786 = e.target.value;
    onPrefs();
  };
  // Actual completed candles, no generated price history. The professional chart uses the same levels.
  let overviewFrame8 = 'Auto',
    overviewHistory8 = null,
    overviewReq8 = 0;
  function paintOverviewChart() {
    const axisPrice = (x) => (quoteData?.currency === 'USD' || US() ? usd(x) : fmt(x));
    let d = prepared786,
      source =
        overviewFrame8 === 'Auto'
          ? d?.chart?.length
            ? d.chart
            : daily?.chart_rows || []
          : overviewHistory8?.chart_rows || [],
      rows = source
        .filter((a) => [a.open, a.high, a.low, a.close].every(Number.isFinite) && a.low > 0 && a.high >= a.low)
        .slice(-55),
      host = $('overviewChartBody786');
    if (!rows.length) {
      host.className = 'chartEmpty786';
      host.textContent = 'No historical candles loaded. Analyze a setup or refresh the selected stock.';
      $('overviewChartSource786').textContent = 'No historical data';
      $('overviewChartNote786').textContent = '';
      return;
    }
    const r = d?.selected || {},
      showLevels = canShowLevels(d),
      levels = showLevels
        ? [
            [r.entry_floor, 'Entry', '#008774'],
            [r.entry_ceiling, 'Zone ceiling', '#008774'],
            [r.stop, 'Stop', '#cf475d'],
            [r.target, 'Target', '#008774'],
            [d.vwap, 'VWAP ref.', '#a76109'],
          ].filter((x) => Number.isFinite(x[0]) && x[0] > 0)
        : [];
    let lo = Math.min(...rows.map((a) => a.low), ...levels.map((x) => x[0])),
      hi = Math.max(...rows.map((a) => a.high), ...levels.map((x) => x[0])),
      pad = Math.max((hi - lo) * 0.1, hi * 0.001);
    lo -= pad;
    hi += pad;
    const W = 800,
      H = 390,
      right = 710,
      top = 16,
      bottom = 313,
      x = (i) => 12 + ((i + 0.5) * 690) / rows.length,
      y = (p) => top + ((hi - p) / (hi - lo)) * (bottom - top),
      w = Math.min(15, (690 / rows.length) * 0.63);
    let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Actual historical candlesticks with conditional trading levels">`;
    for (let i = 0; i < 5; i++) {
      let p = hi - ((hi - lo) * i) / 4;
      svg += `<path d="M10 ${y(p)}H${right}" stroke="currentColor" opacity=".12" stroke-dasharray="4 4"/><text x="${right + 7}" y="${y(p) + 4}" font-size="11" fill="currentColor" opacity=".7">${esc(axisPrice(p))}</text>`;
    }
    if (showLevels && Number.isFinite(r.entry_floor) && Number.isFinite(r.entry_ceiling))
      svg += `<rect x="10" y="${y(r.entry_ceiling)}" width="700" height="${Math.max(2, y(r.entry_floor) - y(r.entry_ceiling))}" fill="#ae98f4" opacity=".11"/>`;
    let vmax = Math.max(1, ...rows.map((a) => (Number.isFinite(a.volume) ? a.volume : 0)));
    let em = rows[0].close,
      emaPath = [];
    for (let [i, a] of rows.entries()) {
      em += (a.close - em) * 0.2;
      emaPath.push(`${x(i)} ${y(em)}`);
      let col = a.close >= a.open ? '#008774' : '#cf475d';
      svg += `<path d="M${x(i)} ${y(a.high)}V${y(a.low)}" stroke="${col}"/><rect x="${x(i) - w / 2}" y="${Math.min(y(a.open), y(a.close))}" width="${w}" height="${Math.max(1.5, Math.abs(y(a.open) - y(a.close)))}" rx=".8" fill="${col}"><title>${esc('O ' + axisPrice(a.open) + ' H ' + axisPrice(a.high) + ' L ' + axisPrice(a.low) + ' C ' + axisPrice(a.close))}</title></rect>${Number.isFinite(a.volume) ? `<rect x="${x(i) - w / 2}" y="${352 - (a.volume / vmax) * 28}" width="${w}" height="${(a.volume / vmax) * 28}" fill="${col}" opacity=".32"/>` : ''}`;
    }
    svg += `<path d="M${emaPath.join(' L')}" fill="none" stroke="#9caec0" stroke-width="1.5" opacity=".8"/>`;
    for (let [v, label, color] of levels) {
      svg += `<path d="M10 ${y(v)}H${right}" stroke="${color}" stroke-dasharray="5 4" opacity=".8"/><text x="14" y="${Math.max(11, y(v) - 4)}" font-size="10" fill="${color}">${label}</text>`;
    }
    for (let i of [...new Set([0, Math.floor(rows.length / 2), rows.length - 1])]) {
      let t = rows[i].time,
        label = Number.isFinite(t)
          ? new Date(t * 1000).toLocaleString(undefined, {
              month: 'short',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            })
          : String(t || '').slice(0, 16);
      svg += `<text x="${i === 0 ? 10 : i === rows.length - 1 ? right : x(i)}" y="375" text-anchor="${i === 0 ? 'start' : i === rows.length - 1 ? 'end' : 'middle'}" fill="currentColor" opacity=".7" font-size="11">${esc(label)}</text>`;
    }
    svg += '</svg>';
    host.className = '';
    host.innerHTML = svg;
    $('overviewChartSource786').textContent =
      overviewFrame8 !== 'Auto'
        ? overviewFrame8 + ' historical candles · Twelve Data'
        : d?.chart?.length
          ? `${d.interval} completed candles · ${d.history_source || 'Twelve Data'}`
          : 'Daily historical candles · Twelve Data';
    $('overviewChartNote786').textContent =
      'Historical candles only; live trades are shown separately. Gaps are visually compressed. ' +
      (showLevels
        ? 'Dashed lines are conditional levels, not a predicted path.'
        : 'Open the professional chart for live candle segments.');
  }
  // Watchlists and prepared opportunity ranking are cache-only.
  function watchMarkup(row) {
    let isEntry = row.kind === 'entry',
      p = row.position_status,
      cls = statusTone(p?.decision || '');
    return `<div class="item"><div class="row"><b>${esc(row.symbol)} · ${isEntry ? 'Entry signal' : 'Position exit'}</b><span class="${cls || 'muted'}">${esc(p?.decision || row.state)}</span></div>${isEntry ? `<p class="muted">${esc(row.mode)} · expires ${esc(stamp(row.expires))}</p>${(row.setups || []).map((a) => `<small>${esc(a.strategy)} · ${usd(a.entry_floor)}–${usd(a.entry_ceiling)} · stop ${usd(a.stop)} · target ${usd(a.target)}</small>`).join('<br>')}` : `<p>${esc(row.quantity)} units @ ${usd(row.entry)} · stop ${usd(p?.effective_stop || row.stop)} · target ${usd(row.target)}</p><small>${esc(p?.reason || '')}${row.trail_pct ? ' · ' + esc(row.trail_pct) + '% trailing' : ''}</small>`}${row.outcome ? `<p>${esc(row.outcome)}</p>` : ''}${row.state === 'armed' ? `<p class="muted">${esc(row.monitoring || 'Awaiting subscription')}</p><button type="button" data-cancel786="${row.id}">Cancel watch</button>` : ''}</div>`;
  }
  async function refreshSignals() {
    if (signalBusy || document.hidden || !['alerts', 'portfolio'].includes(tab)) return;
    signalBusy = true;
    let view = tab;
    try {
      let rows = await api('/api/precision/signals');
      if (tab !== view) return;
      $('signalRows786').innerHTML = rows.length
        ? rows.slice(0, 40).map(watchMarkup).join('')
        : '<p class="muted">No saved precision watches.</p>';
      $('exitRows786').innerHTML =
        rows
          .filter((x) => x.kind === 'exit')
          .slice(0, 20)
          .map(watchMarkup)
          .join('') || '<p class="muted">No tracked exit plans.</p>';
      for (let b of document.querySelectorAll('[data-cancel786]'))
        b.onclick = async () => {
          b.disabled = true;
          try {
            await api('/api/precision/signals/' + b.dataset.cancel786, 'DELETE');
            await refreshSignals();
          } catch (e) {
            $('signalStatus786').textContent = e.message;
            $('exitStatus786').textContent = e.message;
            b.disabled = false;
          }
        };
    } catch (e) {
      if (view === tab) {
        $('signalStatus786').textContent = e.message;
        $('exitStatus786').textContent = e.message;
      }
    } finally {
      signalBusy = false;
    }
  }
  async function loadExitHoldings() {
    if (tab !== 'portfolio') return;
    try {
      let rows = await api('/api/portfolio'),
        el = $('exitHolding786'),
        old = el.value;
      el.innerHTML =
        '<option value="">Select a USD holding</option>' +
        rows
          .filter(
            (x) =>
              x.currency === 'USD' &&
              ['NASDAQ', 'NYSE', 'NYSE ARCA', 'AMEX', 'NYSE AMERICAN'].includes(x.exchange),
          )
          .map((x) => `<option value="${x.id}">${esc(x.symbol)} · ${esc(x.quantity)} @ ${usd(x.cost)}</option>`)
          .join('');
      if ([...el.options].some((x) => x.value === old)) el.value = old;
    } catch (e) {
      $('exitStatus786').textContent = e.message;
    }
  }
  $('exitForm786').onsubmit = async (e) => {
    e.preventDefault();
    let b = e.submitter;
    b.disabled = true;
    try {
      await api('/api/precision/positions', 'POST', {
        holding_id: +$('exitHolding786').value,
        stop: +$('exitStop786').value,
        target: +$('exitTarget786').value,
        trail_pct: +$('exitTrail786').value,
      });
      $('exitStatus786').textContent = 'Exit watch saved. Confirm live monitoring status; no order is placed.';
      await refreshSignals();
    } catch (err) {
      $('exitStatus786').textContent = err.message;
    } finally {
      b.disabled = false;
    }
  };
  $('signalRefresh786').onclick = refreshSignals;
  let opportunityRows = [],
    filter786 = 'All';
  function renderOpportunities() {
    let rows = opportunityRows.filter(
      (a) =>
        filter786 === 'All' ||
        (filter786 === 'Eligible' ? a.decision === 'BUY NOW' : (a.decision?.startsWith('BUY ON') || a.decision==='WATCH CLOSE')),
    );
    $('opportunityRows786').innerHTML =
      rows
        .map(
          (a) =>
            `<div class="item"><div class="row"><div><b>${esc(a.symbol)} · ${esc(a.exchange)}</b><div class="muted">${esc(a.strategy || 'No valid setup')}</div></div><span class="${statusTone(a.decision)}">${esc(a.decision)}</span><button type="button" data-open-symbol786="${esc(a.symbol)}" data-open-exchange786="${esc(a.exchange)}">Open setup</button></div><p class="muted">${esc(a.reason)}</p></div>`,
        )
        .join('') ||
      '<p class="muted">No matching prepared opportunities. Open a stock and analyze its setup.</p>';
    for (let b of $('opportunityRows786').querySelectorAll('button'))
      b.onclick = () => {
        show('overview');
        selectStock(b.dataset.openSymbol786, b.dataset.openExchange786);
      };
  }
  async function loadOpportunities() {
    if (discoverBusy || tab !== 'discover' || document.hidden) return;
    discoverBusy = true;
    try {
      let d = await api(
        '/api/precision/opportunities?' + new URLSearchParams({ mode: mode786, profile: profile786 }),
      );
      opportunityRows = d.rows || [];
      if (tab === 'discover') renderOpportunities();
    } catch (e) {
      $('opportunityRows786').textContent = e.message;
    } finally {
      discoverBusy = false;
    }
  }
  $('opportunityRefresh786').onclick = loadOpportunities;
  $('opportunityFilters786').onclick = (e) => {
    let b = e.target.closest('[data-filter786]');
    if (b) {
      filter786 = b.dataset.filter786;
      for (let x of $('opportunityFilters786').querySelectorAll('button')) x.classList.toggle('active', x === b);
      renderOpportunities();
    }
  };
  function paintPrecisionDiag() {
    let d = prepared786;
    $('precisionDiagGrid786').innerHTML =
      tile('Trading mode', mode786) +
      tile(
        'Prepared setup',
        d?.prepared && d.expires > Date.now() / 1000 ? 'Valid window' : 'Not prepared / expired',
      ) +
      tile('Observed quote', d?.fresh ? 'Fresh' : 'Unavailable') +
      tile('Bid/ask spread', 'Not verified') +
      tile('Trigger timeframe', d?.interval || '—') +
      tile('Session VWAP', Number.isFinite(d?.vwap) ? usd(d.vwap) : 'Unavailable');
    $('precisionDiagStatus786').textContent =
      d?.reason || 'Select a stock and prepare a setup to inspect its data quality.';
  }
  // Preserve all original selection/render handlers; invalidate stale decisions when changing stocks.
  const priorSelect = selectStock;
  selectStock = function (...args) {
    let old = epoch;
    let v = priorSelect(...args);
    if (epoch !== old) {
      seq786++;
      precisionBusy = false;
      prepared786 = null;
      window.tradePrecision786 = null;
      setDecisionStatus('');
      displayPrecision(null);
      pollPrecision(true);
    }
    return v;
  };
  const priorShow = show;
  show = function (t) {
    priorShow(t);
    if (t === 'overview' || t === 'charts') {
      paintOverviewChart();
      pollPrecision(true);
    }
    if (t === 'alerts' || t === 'portfolio') refreshSignals();
    if (t === 'portfolio') loadExitHoldings();
    if (t === 'discover') loadOpportunities();
    if (t === 'resources') paintPrecisionDiag();
    if (t === 'simulator') setSimView(simView);
  };
  const priorDaily = loadDaily;
  loadDaily = async function (...args) {
    let v = await priorDaily(...args);
    paintOverviewChart();
    return v;
  };
  const priorHoldings = loadHoldings;
  loadHoldings = async function (...args) {
    let v = await priorHoldings(...args);
    if (tab === 'portfolio') loadExitHoldings();
    return v;
  };
  setInterval(() => {
    if (!document.hidden) {
      if (['overview', 'charts'].includes(tab) && prepared786?.prepared) pollPrecision();
      if (['alerts', 'portfolio'].includes(tab)) refreshSignals();
      if (tab === 'discover') loadOpportunities();
    }
  }, 3000);
  // Keep an expired signal from remaining green while a network request is pending.
  setInterval(() => {
    if (
      prepared786?.prepared &&
      (prepared786.expires <= Date.now() / 1000 || (prepared786.fresh && Date.now()/1000-prepared786.quote_time>30)) &&
      prepared786.decision !== 'DATA UNAVAILABLE' &&
      prepared786.decision !== 'AVOID'
    )
      displayPrecision({
        ...prepared786,
        decision: 'DATA UNAVAILABLE',
        reason: prepared786.expires <= Date.now()/1000 ? 'Setup expired. Analyze again to refresh completed candles.' : 'Last trade is over 30 seconds old.',
        fresh: false,
      });
    if (tab === 'overview' && !prepared786?.chart?.length) paintOverviewChart();
  }, 1000);
  // The old quote mini-chart is not visible here; the overview uses actual historical OHLC.
  persistPrefs();
  displayPrecision(null);
  // Opt-in renewal, only while the selected workspace is visible; bounded by ARM.
  let renewLast = 0,
    renewKey8 = null;
  const renewal = document.createElement('label');
  renewal.className = 'muted';
  renewal.innerHTML = '<input type="checkbox" id="autoRenew8"> Auto-renew selected setup';
  mainDecision.querySelector('.precisionHeader786').append(renewal);
  const originalAnalyze8 = analyzePrecision;
  analyzePrecision = async function () {
    renewKey8 = epoch + '|' + mode786 + '|' + profile786;
    renewLast = Date.now();
    return originalAnalyze8();
  };
  for (const x of [mainDecision, chartDecision]) x.querySelector('.precisionRun786').onclick = analyzePrecision;
  setInterval(() => {
    if (
      $('autoRenew8').checked &&
      !document.hidden &&
      ['overview', 'charts'].includes(tab) &&
      !precisionBusy &&
      US() &&
      renewKey8 === epoch + '|' + mode786 + '|' + profile786 &&
      (!prepared786?.prepared || prepared786.expires <= Date.now() / 1000) &&
      Date.now() - renewLast > (prepared786?.prepared ? 60000 : 120000)
    ) {
      renewLast = Date.now();
      analyzePrecision();
    }
  }, 5000);
  const explore = $('simExplore8');
  function syncExplore() {
    if (explore.checked) {
      $('simPrecision786').checked = false;
      $('simArena785').checked = false;
      $('simForecast785').checked = false;
      $('simRisk').value = 2;
      $('simAllocation').value = 30;
      $('simProfile784').value = 'Aggressive';
      $('simInterval').value = '5';
    }
    estimatePrecision786();
  }
  explore.onchange = syncExplore;
  $('simPrecision786').addEventListener('change', () => {
    if ($('simPrecision786').checked) explore.checked = false;
  });
  syncExplore();
  // Signature overview: primary three-column workspace and secondary editorial row.
  // Compact quote ribbon and stock search; no duplicated full-width headers.
  const ribbon8 = document.createElement('div');
  ribbon8.id = 'ribbon8';
  quoteRow.before(ribbon8);
  ribbon8.append(document.querySelector('.marketclock'), quoteRow);
  const top8 = document.createElement('div');
  top8.className = 'signatureGrid8';
  mainDecision.before(top8);
  top8.append(mainDecision, overviewChart);
  const chartControls8 = document.createElement('div');
  chartControls8.className = 'controls overviewFrames8';
  chartControls8.innerHTML = [
    ['Auto', 'Auto'],
    ['1min', '1m'],
    ['5min', '5m'],
    ['15min', '15m'],
    ['1h', '1H'],
    ['1day', '1D'],
  ]
    .map(([v, t]) => `<button data-overframe8="${v}" class="${v === 'Auto' ? 'active' : ''}">${t}</button>`)
    .join('');
  overviewChart.querySelector('.row').after(chartControls8);
  const chartStatus8 = document.createElement('small');
  chartStatus8.className = 'muted';
  chartStatus8.id = 'overviewFrameStatus8';
  chartControls8.after(chartStatus8);
  chartControls8.onclick = async (e) => {
    let b = e.target.closest('[data-overframe8]');
    if (!b) return;
    let v = b.dataset.overframe8,
      req = ++overviewReq8,
      ep = epoch;
    overviewFrame8 = v;
    overviewHistory8 = null;
    for (let x of chartControls8.children) x.classList.toggle('active', x === b);
    if (v === 'Auto') {
      chartStatus8.textContent = '';
      paintOverviewChart();
      return;
    }
    chartStatus8.textContent = 'Loading historical candles…';
    try {
      let h = v === '1day' && daily ? daily : await api('/api/trade-plan', 'POST', query(v));
      if (req !== overviewReq8 || ep !== epoch) return;
      overviewHistory8 = h;
      chartStatus8.textContent = '';
      paintOverviewChart();
    } catch (err) {
      if (req === overviewReq8 && ep === epoch) {
        chartStatus8.textContent = err.message;
        paintOverviewChart();
      }
    }
  };
  const setupScore8 = document.createElement('div');
  setupScore8.id = 'setupScore8';
  setupScore8.innerHTML =
    '<div class="row"><small>Setup quality · checks passed</small><b>—</b></div><div class="scoreTrack8"><i></i></div>';
  mainDecision.querySelector('.levels786').after(setupScore8);
  const priorDisplay8 = displayPrecision;
  displayPrecision = function (d) {
    priorDisplay8(d);
    let v = d?.selected?.score;
    let valid = d?.prepared && d.expires > Date.now() / 1000 && Number.isFinite(v);
    setupScore8.querySelector('b').textContent = valid ? v + '/100' : '—';
    setupScore8.querySelector('i').style.width = valid ? Math.max(0, Math.min(100, v)) + '%' : '0%';
  };
  displayPrecision(prepared786);
  const ticket = panel(
    'ticket8',
    `<h2>Trade ticket</h2><small>Manual paper account · no brokerage orders</small><div class="signatureFields8"><label>Capital (USD)<input id="planCapital8" type="number" min="0" value="200"></label><label>Risk (%)<input id="planRisk8" type="number" min="0" max="5" step=".5" value="1"></label><label>Allocation (%)<input id="planAlloc8" type="number" min="0" max="100" value="20"></label><label>Entry<input id="planEntry8" type="number" min="0" step="any"></label><label>Stop<input id="planStop8" type="number" min="0" step="any"></label><label>Target<input id="planTarget8" type="number" min="0" step="any"></label></div><div id="planResult8" class="signatureResult8">Enter a valid trade plan.</div><button id="copyPlan8">Use selected setup</button><details id="paperTrade8" class="paperTrade8"><summary>Paper buy / sell</summary><div class="row"><button id="paperBuySide8" class="active">Buy</button><button id="paperSellSide8">Sell</button></div><small id="paperCash8">Manual paper account · $1,000 initial capital</small><div class="signatureFields8"><label>Shares<input id="paperQty8" type="number" min="1" step="1" value="1"></label><label>Order type<select id="paperType8"><option>Market</option><option>Limit</option></select></label><label id="paperLimitLabel8" hidden>Limit price<input id="paperLimit8" type="number" min="0" step="any"></label></div><button id="paperSize8">Use calculated size</button><button id="paperSubmit8" class="primary">Paper buy</button><p class="muted" id="paperResult8" role="status"></p><small>Fresh observed trades only. Estimated fills, $0.05 fee and 10 bps slippage per side. Limit orders do not queue.</small></details>`,
  );
  top8.append(ticket);
  let plannedQty8 = 0;
  function planCalc8() {
    let c = +$('planCapital8').value,
      r = +$('planRisk8').value,
      alloc = +$('planAlloc8').value,
      e = +$('planEntry8').value,
      st = +$('planStop8').value,
      t = +$('planTarget8').value;
    let valid = c > 0 && r > 0 && r <= 5 && alloc > 0 && alloc <= 100 && e > st && st > 0 && t > e;
    let q = valid ? Math.floor(Math.min((c * alloc) / 100 / e, (c * r) / 100 / (e - st))) : 0;
    plannedQty8 = q;
    $('planResult8').innerHTML = valid
      ? `<small>Maximum whole shares</small><h2>${q}</h2><p>Value ${usd(q * e)}</p><p class="red">Risk ${usd(q * (e - st))}</p><p class="green">Reward ${usd(q * (t - e))}</p><small>Before costs; actual losses may exceed stop.</small>`
      : '<small>Enter capital, entry, stop and target.</small>';
  }
  ticket.addEventListener('input', planCalc8);
  $('copyPlan8').onclick = () => {
    let d = prepared786;
    if (!canShowLevels(d) || !d.selected) {
      $('planResult8').textContent = 'No current valid setup to copy.';
      return;
    }
    let a = d.selected;
    $('planEntry8').value = a.entry_floor;
    $('planStop8').value = a.stop;
    $('planTarget8').value = a.target;
    planCalc8();
  };
  let paperSide8 = 'Buy',
    paperBusy8 = false,
    paperRequest8 = null;
  const manualPanel8 = panel(
    'manualPortfolio8',
    '<h2>Manual paper account</h2><small>Separate from the autonomous simulator and real tracked holdings</small><div id="manualBody8" class="muted">No report loaded.</div>',
  );
  $('portfolio').firstElementChild.after(manualPanel8);
  function drawPaper8(a) {
    if (!a) return;
    $('paperCash8').textContent = 'Virtual cash ' + usd(a.cash);
    let value = (a.positions || []).reduce((sum, h) => sum + h.qty * h.mark, 0),
      ratio = a.marked_equity ? value / a.marked_equity : 0;
    $('manualBody8').innerHTML =
      `<div class="manualSummary8"><svg viewBox="0 0 100 100" width="100" role="img" aria-label="Allocation at last simulated fills"><circle cx="50" cy="50" r="37" fill="none" stroke="var(--line)" stroke-width="10"/><circle cx="50" cy="50" r="37" fill="none" stroke="var(--accent77)" stroke-width="10" stroke-dasharray="${Math.max(0, Math.min(1, ratio)) * 232.48} 232.48" transform="rotate(-90 50 50)"/><text x="50" y="54" text-anchor="middle" fill="currentColor" font-size="13">${Math.round(ratio * 100)}%</text></svg><div><small>Equity at last fills</small><h2>${usd(a.marked_equity)}</h2><small>Cash ${usd(a.cash)} · Realised ${usd(a.realized)}</small></div></div>${(a.positions || []).map((h) => `<div class="item row"><b>${esc(h.symbol)} · ${esc(h.exchange)}</b><small>${esc(h.qty)} shares · basis ${usd(h.cost / h.qty)}</small></div>`).join('') || '<p>No open manual positions.</p>'}<details><summary>Recent manual paper orders</summary>${(a.orders || []).map((o) => `<div class="item row"><b>${esc(o.side)} ${esc(o.symbol)}</b><small>${esc(o.qty)} @ ${usd(o.fill)} · ${esc(stamp(o.stamp))}</small></div>`).join('') || '<small>No orders recorded.</small>'}</details><small>${esc(a.valuation || 'Last simulated fills; not a live valuation.')}</small>`;
  }
  async function loadPaper8() {
    try {
      drawPaper8(await api('/api/paper-ticket'));
    } catch (e) {
      $('paperCash8').textContent = 'Manual account unavailable';
      $('manualBody8').textContent = e.message;
    }
  }
  for (const side of ['Buy', 'Sell'])
    $('paper' + side + 'Side8').onclick = () => {
      paperSide8 = side;
      $('paperBuySide8').classList.toggle('active', side === 'Buy');
      $('paperSellSide8').classList.toggle('active', side === 'Sell');
      $('paperSubmit8').textContent = 'Paper ' + side.toLowerCase();
      paperRequest8 = null;
    };
  $('paperType8').onchange = () => {
    $('paperLimitLabel8').hidden = $('paperType8').value !== 'Limit';
    paperRequest8 = null;
  };
  $('paperQty8').oninput = $('paperLimit8').oninput = () => (paperRequest8 = null);
  $('paperSize8').onclick = () => {
    if (plannedQty8 > 0) {
      $('paperQty8').value = plannedQty8;
      paperRequest8 = null;
    } else $('paperResult8').textContent = 'Enter a valid trade plan first.';
  };
  $('paperTrade8').ontoggle = () => {
    if ($('paperTrade8').open) loadPaper8();
  };
  $('paperSubmit8').onclick = async () => {
    if (paperBusy8) return;
    let q = +$('paperQty8').value,
      order_type = $('paperType8').value,
      limit = order_type === 'Limit' ? +$('paperLimit8').value : null;
    if (!Number.isInteger(q) || q <= 0 || (order_type === 'Limit' && !(limit > 0))) {
      $('paperResult8').textContent = 'Enter whole shares and a valid limit price.';
      return;
    }
    if (!US()) {
      $('paperResult8').textContent = 'Select an explicit supported US exchange first.';
      return;
    }
    let ep = epoch;
    if (
      !confirm(
        `Record a virtual ${paperSide8.toLowerCase()} of ${q} ${selected.symbol} share(s)? No real order will be placed.`,
      )
    )
      return;
    paperBusy8 = true;
    $('paperSubmit8').disabled = true;
    paperRequest8 =
      paperRequest8 ||
      window.crypto?.randomUUID?.() ||
      String(Date.now()) + '-' + Math.random().toString(36).slice(2);
    try {
      let d = await api('/api/paper-ticket', 'POST', {
        symbol: selected.symbol,
        exchange: selected.exchange,
        side: paperSide8,
        quantity: q,
        order_type,
        limit,
        request_id: paperRequest8,
      });
      drawPaper8(d.account);
      if (ep === epoch)
        $('paperResult8').textContent =
          `Virtual fill: ${d.order.qty} @ ${usd(d.order.fill)} · fee ${usd(d.order.fee)}`;
      paperRequest8 = null;
    } catch (err) {
      if (ep === epoch) $('paperResult8').textContent = err.message;
    } finally {
      paperBusy8 = false;
      $('paperSubmit8').disabled = false;
    }
  };
  const lower = document.createElement('div');
  lower.className = 'signatureLower8';
  top8.after(lower);
  const newsMini = panel(
    'newsMini8',
    '<div class="row"><h2>Market news</h2><button id="openNews8">View all</button></div><div id="miniStories8"><p class="muted">No cached headlines for this stock.</p></div>',
  );
  const watchMini = panel(
    'watchMini8',
    '<div class="row"><h2>Watchlist</h2><button id="openDiscover8">View all</button></div><div id="miniWatch8" class="muted">No saved watchlist loaded.</div>',
  );
  const simMini = panel(
    'simMini8',
    '<h2>Simulator</h2><div id="miniSim8" class="muted">No session loaded.</div><button id="openSim8">Open workspace →</button><hr><h3>Market events</h3><small>Verified event calendar not connected.</small>',
  );
  lower.append(newsMini, watchMini, simMini);
  $('openNews8').onclick = () => show('news');
  $('openDiscover8').onclick = () => show('discover');
  $('openSim8').onclick = () => show('simulator');
  const legacyCharts = [...charts.children].filter(
    (x) => x !== chartDecision && !x.classList.contains('refinedHeading786') && x.id !== 'proPanel7813',
  );
  const foldChart8 = details('Additional chart research and tools', legacyCharts, 'panel details786');
  charts.append(foldChart8);
  const chartGrid8 = document.createElement('div');
  chartGrid8.className = 'signatureChartScreen8';
  charts.children[0].after(chartGrid8);
  chartGrid8.append($('proPanel7813'), chartDecision);
  const beforeChartShow8 = show;
  show = function (t) {
    beforeChartShow8(t);
    if (t === 'charts' && !proFallback.hidden) foldChart8.open = true;
  };
  // Cached news, original timestamps and publisher links. No invented sentiment scores.
  const feedPanel = $('finnNewsBody').closest('.panel'),
    researchPanel = $('newsBody').closest('.panel');
  $('news').firstElementChild.after(feedPanel);
  feedPanel.querySelector('h2').textContent = 'Latest company headlines';
  const researchFold = details('Saved AI research and source analysis', [researchPanel], 'panel details786');
  $('news').append(researchFold);
  let stories8 = [],
    filter8 = 'All',
    savedNews8 = [];
  try {
    savedNews8 = JSON.parse(localStorage.getItem('tradeintel.news.saved8') || '[]');
    if (!Array.isArray(savedNews8)) savedNews8 = [];
  } catch (_) {}
  const feature8 = document.createElement('div');
  feature8.id = 'newsFeature8';
  feedPanel.insertBefore(feature8, $('finnNewsBody'));
  const controls = document.createElement('div');
  controls.className = 'controls';
  controls.innerHTML =
    '<button data-news8="All" class="active">All</button><button data-news8="Earnings">Earnings</button><button data-news8="Financing">Financing</button><button data-news8="Partnerships">Partnerships</button><button data-news8="Saved">Saved</button>';
  feedPanel.insertBefore(controls, $('finnNewsBody'));
  function category8(a) {
    let t = a.title.toLowerCase();
    return /offering|financing|dilution|warrant|issuance|capital raise|debt/.test(t)
      ? 'Financing'
      : /earnings|results|revenue|guidance/.test(t)
        ? 'Earnings'
        : /partner|contract|agreement/.test(t)
          ? 'Partnerships'
          : 'Company news';
  }
  function article8(a, compact = false) {
    let cat = category8(a),
      safe = /^https?:\/\//i.test(a.url);
    return `<article class="editorial8"><div class="newsIcon8" aria-hidden="true">${/^https:\/\//i.test(a.image || '') ? `<img src="${esc(a.image)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : cat === 'Financing' ? '$' : cat === 'Earnings' ? '↗' : cat === 'Partnerships' ? '↔' : '▤'}</div><div><small>${esc(a.source || 'Publisher unavailable')} · ${esc(new Date(a.published).toLocaleString())}</small><h3>${safe ? `<a href="${esc(a.url)}" target="_blank" rel="noopener noreferrer">${esc(a.title)}</a>` : esc(a.title)}</h3><small>${esc(cat)} · Unassessed impact</small>${compact ? '' : `<p>${esc(a.summary || 'No provider summary')}</p><button class="saveStory8" data-save-news8="${esc(a.url)}">${savedNews8.some((v) => v.url === a.url) ? 'Saved ✓' : 'Save article'}</button><details><summary>What to check</summary><small>${cat === 'Financing' ? 'Review financing terms, shares issued and potential dilution.' : cat === 'Earnings' ? 'Compare results and guidance against expectations.' : cat === 'Partnerships' ? 'Check contract value, obligations and timing.' : 'Verify the event and whether it affects the company financially.'} Category is headline-based, not a directional prediction.</small></details>`}</div></article>`;
  }
  function paintStories8() {
    let rows =
      filter8 === 'Saved' ? savedNews8 : stories8.filter((a) => filter8 === 'All' || category8(a) === filter8);
    feature8.innerHTML =
      filter8 === 'All' && rows.length
        ? `<div class="featuredStory8"><small>LATEST HEADLINE · ${esc(category8(rows[0]))}</small><h2>${esc(rows[0].title)}</h2><p>${esc(rows[0].summary || 'No provider summary available.')}</p><small>${esc(rows[0].source)} · ${esc(new Date(rows[0].published).toLocaleString())}</small> ${/^https?:\/\//i.test(rows[0].url) ? `<a href="${esc(rows[0].url)}" target="_blank" rel="noopener noreferrer">Read original ↗</a>` : ''}</div>`
        : '';
    $('finnNewsBody').innerHTML =
      rows.map((a) => article8(a)).join('') ||
      '<p class="muted">No matching cached headlines. Fetch headlines to update.</p>';
    $('miniStories8').innerHTML =
      stories8
        .slice(0, 3)
        .map((a) => article8(a, true))
        .join('') || '<p class="muted">No cached headlines.</p>';
  }
  $('finnNewsBody').onclick = (e) => {
    let b = e.target.closest('[data-save-news8]');
    if (!b) return;
    let url = b.dataset.saveNews8,
      a = stories8.find((v) => v.url === url) || savedNews8.find((v) => v.url === url);
    if (!a) return;
    savedNews8 = savedNews8.some((v) => v.url === url)
      ? savedNews8.filter((v) => v.url !== url)
      : [a, ...savedNews8].slice(0, 100);
    try {
      localStorage.setItem('tradeintel.news.saved8', JSON.stringify(savedNews8));
    } catch (_) {}
    paintStories8();
  };
  controls.onclick = (e) => {
    let b = e.target.closest('[data-news8]');
    if (b) {
      filter8 = b.dataset.news8;
      for (let x of controls.children) x.classList.toggle('active', x === b);
      paintStories8();
    }
  };
  loadFinnNews = async function (fresh = false) {
    let e = epoch;
    try {
      let x = await (fresh ? api('/api/company-news', 'POST', query()) : api('/api/company-news?' + params()));
      if (e !== epoch) return;
      stories8 = x?.items || [];
      paintStories8();
      $('finnNewsStatus').textContent = x
        ? `Cached ${stamp(x._arm_received)}${x._arm_stale || Date.now() / 1000 - x._arm_received > 14400 ? ' · older than four hours' : ''}`
        : 'No cached articles';
    } catch (err) {
      if (e === epoch) $('finnNewsStatus').textContent = err.message;
    }
  };
  $('finnNewsRefresh').onclick = () => loadFinnNews(true);
  let miniPending8 = null;
  async function refreshMini8(force = false) {
    if (miniPending8) {
      if (force !== true) return miniPending8;
      await miniPending8;
    }
    if (tab !== 'overview' || document.hidden) return;
    if (miniPending8) return miniPending8;
    miniPending8 = readSummary8();
    try {
      await miniPending8;
    } finally {
      miniPending8 = null;
    }
  }
  async function readSummary8() {
    try {
      let d = await api('/api/signature/summary');
      window.paintPearlWatch?.(d.watch || []);
      let x = d.simulator;
      $('miniSim8').innerHTML = x
        ? `<small>${esc(x.state)} · virtual equity</small><h2>${usd(x.equity)}</h2><small>Cash ${usd(x.cash)} · ${esc(x.positions)} positions</small><div class="row"><small>Net P&L</small><b class="${x.pnl >= 0 ? 'green' : 'red'}">${usd(x.pnl)}</b></div><small>${esc(x.orders)} recorded orders</small>`
        : '<small>No session created.</small>';
    } catch (err) {
      window.pearlWatchError?.(err);
      $('miniSim8').textContent = 'Session summary unavailable';
    }
  }
  const select8 = selectStock;
  selectStock = function (...args) {
    overviewReq8++;
    overviewFrame8 = 'Auto';
    overviewHistory8 = null;
    let v = select8(...args);
    for (let b of chartControls8.children) b.classList.toggle('active', b.dataset.overframe8 === 'Auto');
    chartStatus8.textContent = '';
    paperRequest8 = null;
    $('paperResult8').textContent = '';
    stories8 = [];
    paintStories8();
    loadFinnNews();
    refreshMini8();
    return v;
  };
  const showPaper8 = show;
  show = function (t) {
    showPaper8(t);
    if (t === 'portfolio') loadPaper8();
    if (t === 'overview') refreshMini8();
    window.desk82?.navigate();
  };
  loadPaper8();
  setInterval(refreshMini8, 15000);
  window.workspace = { get mode(){return mode786}, get profile(){return profile786},
    get busy(){return precisionBusy}, armEntry, loadOpportunities, pollPrecision, refreshMini8, analyzePrecision, canShowLevels, paintOverviewChart, US };
})();
