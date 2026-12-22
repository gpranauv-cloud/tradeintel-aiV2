'use strict';
(() => {
  const el = (tag, cls, html = '') => {
    const n = document.createElement(tag);
    n.className = cls;
    n.innerHTML = html;
    return n;
  };
  const svg = (path) => '<svg aria-hidden="true" viewBox="0 0 24 24">' + path + '</svg>';
  const bell = svg(icons.alerts),
    heart = svg('<path d="M12 21C7 17 2 14 2 8a5.5 5.5 0 0 1 10-3 5.5 5.5 0 0 1 10 3c0 6-5 9-10 13Z"/>');
  const menu = $('menu'),
    editor = $('editor'),
    field = $('symbol'),
    exchange = $('exchange');
  // Keep focused controls and already-rendered charts in the DOM across clock ticks.
  const fragments = new WeakMap();
  function updateHTML(id, html) {
    const node = $(id);
    if (fragments.get(node) === html) return;
    fragments.set(node, html);
    node.innerHTML = html;
  }
  const same = (x) => x.symbol === selected.symbol && (x.exchange || '').toUpperCase() === selected.exchange;
  const cash = (value, currency = '') =>
    Number.isFinite(value)
      ? (currency === 'USD' ? '$' : currency === 'INR' ? '₹' : '') +
        value.toLocaleString(undefined, {
          minimumFractionDigits: 2,
          maximumFractionDigits: Math.abs(value) < 10 ? 4 : 2,
        }) +
        (!currency || ['USD', 'INR'].includes(currency) ? '' : ' ' + currency)
      : '—';
  const percent = (v) => (!Number.isFinite(v) ? '—' : (v > 0 ? '+' : '') + v.toFixed(2) + '%');
  const colour = (v) => (v > 0 ? 'green' : v < 0 ? 'red' : 'muted');
  const when = (t) =>
    Number.isFinite(t)
      ? new Date(t * 1000).toLocaleString(undefined, {
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })
      : '';
  const notice = (t) => {
    $('globalStatus').textContent = t;
  };
  const valid = (s) => /^[A-Z0-9./_-]{1,24}$/.test(s);
  function openDialog(dialog, from) {
    if (dialog.open) return;
    const r = from?.getBoundingClientRect();
    dialog.showModal();
    if (r) {
      const b = dialog.getBoundingClientRect();
      dialog.style.setProperty('--source', r.x + r.width / 2 - b.x + 'px ' + (r.y + r.height / 2 - b.y) + 'px');
    }
  }
  for (let d of [menu, editor])
    d.onclick = (e) => {
      if (e.target === d || e.target.closest('[data-close]')) d.close();
    };
  function edit(title, html, from) {
    $('editorTitle').textContent = title;
    $('editorBody').innerHTML = html;
    openDialog(editor, from);
  }
  const mobileMore = el('button', 'more', svg('<path d="M4 12h1m6 0h1m6 0h1" stroke-width="3"/>') + 'More');
  mobileMore.onclick = () => openDialog(menu, mobileMore);
  $('nav').append(mobileMore);
  $('nav').querySelector('[data-tab="overview"] span').innerHTML =
    '<span class="desktop">Overview</span><span class="phone">Home</span>';
  $('profile').onclick = () => openDialog(menu, $('profile'));
  $('topBell').innerHTML = bell;
  $('theme').onclick = () => {
    show('settings');
    $('settings').querySelector('.subnav76 button').click();
  };
  $('theme76').onclick = $('theme').onclick;
  for (const name of ['alerts', 'discover', 'simulator', 'settings', 'resources']) {
    const button = el('button', 'menuLink', svg(icons[name]) + tabs[name]);
    button.dataset.view = name;
    button.onclick = () => {
      menu.close();
      show(name);
    };
    $('menuLinks').append(button);
  }
  $('profile').title = 'Settings, resources and account';
  $('stockPicker').onclick = $('stockSearch').onclick = () => {
    show('overview');
    field.focus();
    field.select();
  };
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let prefs = { accent: 0, density: 'Comfortable', radius: 23, mini: true, motion: true, soft: false };
  try {
    const old = JSON.parse(localStorage.getItem('tradeintel.appearance.v77') || '{}');
    Object.assign(
      prefs,
      { density: old.density || 'Comfortable', mini: old.mini !== false, motion: old.motion !== false },
      JSON.parse(localStorage.getItem('tradeintel.pearl') || '{}'),
    );
  } catch {}
  const apply = () => {
    const b = document.body;
    b.classList.toggle('blue', prefs.accent === 1);
    b.classList.toggle('quiet', motion.matches || !prefs.motion);
    b.classList.toggle('soft', !!prefs.soft);
    b.classList.toggle('noMini', !prefs.mini);
    b.style.setProperty('--radius', Math.max(6, Math.min(28, Number(prefs.radius) || 23)) + 'px');
    b.style.setProperty('--pad', { Compact: 14, Cozy: 18, Comfortable: 25 }[prefs.density] + 'px');
    for (let x of document.querySelectorAll('[data-accent]'))
      x.setAttribute('aria-pressed', String(+x.dataset.accent === prefs.accent));
    for (let x of document.querySelectorAll('[data-check]'))
      x.setAttribute('aria-checked', String(!!prefs[x.dataset.check]));
    try {
      localStorage.setItem('tradeintel.pearl', JSON.stringify(prefs));
    } catch {}
  };
  const toggle = (key, label) =>
    '<div class="row switchRow">' +
    label +
    '<button class="switch" role="switch" aria-label="' +
    label +
    '" data-check="' +
    key +
    '"></button></div>';
  appearanceNode77.innerHTML =
    '<div class="panel"><h2>Appearance</h2><div class="seg"><i></i><button data-accent="0">Lagoon teal</button><button data-accent="1">Iris blue</button></div>' +
    toggle('motion', 'Motion effects') +
    toggle('mini', 'Mini charts') +
    toggle('soft', 'Translucent panels') +
    '<div class="form"><label>Spacing<select id="spacing"><option>Comfortable</option><option>Cozy</option><option>Compact</option></select></label><label>Corner radius<input type="range" min="6" max="28" id="radius"></label></div><small>Saved on this device. Your system’s reduced motion setting takes priority.</small></div>';
  $('spacing').value = prefs.density;
  $('radius').value = prefs.radius;
  $('spacing').onchange = (e) => {
    prefs.density = e.target.value;
    apply();
  };
  $('radius').oninput = (e) => {
    prefs.radius = +e.target.value;
    apply();
  };
  appearanceNode77.onclick = (e) => {
    let x = e.target.closest('button');
    if (!x) return;
    if (x.dataset.check) prefs[x.dataset.check] = !prefs[x.dataset.check];
    else prefs.accent = +x.dataset.accent;
    apply();
  };
  motion.addEventListener('change', apply);
  apply();
  const main = $('overview');
  main.querySelector('.refinedHeading786').remove();
  const hero = el(
    'div',
    'pearlHero',
    '<div class="intro"><button id="session" aria-label="Market session details"></button><h1><span id="greeting"></span> <em>Pranauv.</em></h1><p id="summary"></p></div><article class="feature panel"><div class="row"><h2 id="watchTitle">Breakout watch</h2><button class="heart" id="favorite" aria-label="Add to watchlist">' +
      heart +
      '</button></div><div id="observation"><div class="row"><button id="instrument" title="View chart"></button><div class="priceSide"><strong id="spot"></strong><b id="movement"></b></div></div><div id="trace"></div></div><div id="watchNote"></div><button id="setAlert" class="primary">' +
      bell +
      'Set alert</button></article>',
  );
  main.prepend(hero);
  hero.querySelector('.intro').append($('searchSlot'), $('globalStatus'));
  const watch = el(
    'article',
    'panel pearlWatch',
    '<div class="row"><h2>My watchlist</h2><button class="link" id="addTicker">＋ Add stock</button></div><div id="watchTable"></div><div id="watchMessage" role="status"></div>',
  );
  hero.after(watch);
  const extras = main.querySelector('.signatureLower8');
  $('watchMini8').remove();
  const research = main.querySelector('details.details786');
  research.prepend($('ribbon8'));
  const summary = research.querySelector('summary');
  research.prepend(summary);
  summary.textContent = 'Market context, price levels & monitoring';
  const stockTabs = el(
    'div',
    'stockTabs',
    '<h2 id="selectedHeading"></h2><div class="controls" id="sections"></div>',
  );
  watch.after(stockTabs);
  const panes = [$('precisionOverview786'), $('priceChart786'), $('ticket8')];
  function openPane(i, scroll = false) {
    panes.forEach((p, n) => {
      p.hidden = n !== i;
      $('sections').children[n].classList.toggle('active', i === n);
    });
    if (i === 1) window.workspace.paintOverviewChart();
    if (scroll)
      stockTabs.scrollIntoView({
        block: 'start',
        behavior: document.body.classList.contains('quiet') ? 'instant' : 'smooth',
      });
  }
  for (const [i, label] of ['Analysis', 'Price action', 'Paper trade'].entries()) {
    const b = el('button', '', label);
    b.onclick = () => openPane(i);
    $('sections').append(b);
  }
  openPane(0);
  extras.after(research);
  $('monitor').closest('.panel').id = 'monitorPanel';
  $('session').onclick = () => {
    research.open = true;
    research.scrollIntoView({ block: 'start' });
  };
  $('instrument').onclick = () => show('charts');
  const baseShow = show;
  show = function (t) {
    if (!Object.hasOwn(tabs, t)) return;
    if (menu.open) menu.close();
    if (editor.open) editor.close();
    closeSuggest72();
    document.body.dataset.tab = t;
    $('stockBar').hidden = ['overview', 'settings', 'simulator'].includes(t);
    mobileMore.classList.toggle('chosen', !['overview', 'charts', 'news', 'portfolio'].includes(t));
    baseShow(t);
    document.title = 'TradeIntel AI · ' + tabs[t];
    if (t === 'overview') {
      paintHero();
      pearlAlertsChanged();
    }
  };
  const hour = () => new Date().getHours();
  function sessionView() {
    const d = clockData72;
    const place = window.workspace.US() ? 'US market' : selected.exchange || 'Market';
    const state = d?.state,
      live = state === 'open' || state === 'continuous';
    $('session').classList.toggle('open', live);
    const tail = state === 'open' ? 'Closes in ' : state === 'closed' ? 'Opens in ' : '';
    $('session').textContent =
      place +
      (tail
        ? '  ·  ' + tail + $('clockDigits').textContent
        : state === 'continuous'
          ? '  ·  24/7'
          : '  ·  Session info');
    $('greeting').textContent = 'Good ' + (hour() < 12 ? 'morning' : hour() < 17 ? 'afternoon' : 'evening') + ',';
  }
  let watchRows = [],
    alerts = [],
    watchReady = false,
    deviceBusy = false,
    analysisSeq = 0;
  function graph(vals, level) {
    const points = (vals || []).filter(Number.isFinite);
    if (points.length < 2) return '';
    const show = Number.isFinite(level) && level > 0;
    const min = Math.min(...points, show ? level : Infinity),
      max = Math.max(...points, show ? level : -Infinity);
    const y = (v) => (max === min ? 46 : 79 - ((v - min) * 63) / (max - min));
    const coords = points.map((v, i) => [3 + (394 * i) / (points.length - 1), y(v)].join(',')).join(' ');
    const color = points.at(-1) >= points[0] ? '#009d81' : '#d84661';
    return (
      '<svg viewBox="0 0 400 92" preserveAspectRatio="none" role="img" aria-label="Price history">' +
      (show
        ? '<path d="M0 ' +
          y(level) +
          'H400" stroke="#78869a" stroke-dasharray="4 5" vector-effect="non-scaling-stroke"/>'
        : '') +
      '<polyline points="' +
      coords +
      '" stroke="' +
      color +
      '" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round" stroke-width="2.3" fill="none"/></svg>'
    );
  }
  function snapshot() {
    const d = window.tradePrecision786;
    const plan = window.workspace.canShowLevels(d) ? d.selected : null;
    const fresh =
      liveState78 === 'receiving' &&
      liveTick78?.symbol === selected.symbol &&
      Date.now() / 1000 - liveTick78.timestamp <= 30;
    const price = fresh ? liveTick78.price : quoteData?.price;
    const currency = fresh
      ? 'USD'
      : quoteData?.currency || daily?.meta?.currency || (window.workspace.US() ? 'USD' : '');
    const closes = (d?.chart?.length ? d.chart : daily?.rows || []).map((r) => r.close).slice(-48);
    const level = plan ? (plan.kind === 'dip' ? plan.watch_price : plan.trigger) : daily?.plan?.buy;
    const delta = !fresh ? quoteData?.percent_change : null;
    return { plan, price, currency, closes, level, delta, fresh, frame: d?.chart?.length ? d.interval : 'Daily' };
  }
  function paintHero() {
    const { plan, price, currency, closes, level, delta, fresh, frame } = snapshot();
    const s = selected.symbol,
      ex = selected.exchange;
    const name = quoteData?.name || daily?.meta?.name;
    const label = name && name !== s ? name : ex || 'Select exchange';
    const shown = cash(price, currency);
    $('stockLabel').textContent = [s, ex].filter(Boolean).join(' · ');
    $('barPrice').textContent = shown;
    $('selectedHeading').textContent = s + ' workspace';
    if (tab !== 'overview') return;
    sessionView();
    // A foreground trade can be newer than the last watchlist snapshot.
    // Update only that row, without replacing the user's focused controls.
    const idx = watchRows.findIndex(same);
    const saved = watchRows[idx],
      fav = $('favorite');
    if (
      watchReady &&
      saved &&
      fresh &&
      (!saved.quote || saved.quote.cached || saved.quote.timestamp <= liveTick78.timestamp)
    ) {
      const row = $('watchTable')
        .querySelector('[data-row="' + idx + '"]')
        ?.closest('.watchRow');
      if (row) {
        const last = row.querySelector('.last'),
          pct = row.querySelector('.pct');
        const stamp = when(liveTick78.timestamp);
        last.title = liveProvider7812;
        const key = shown + '|' + stamp;
        if (last.dataset.tick !== key) {
          last.dataset.tick = key;
          last.innerHTML = esc(shown) + '<small>Live · ' + esc(stamp) + '</small>';
          pct.textContent = '—';
          pct.className = 'pct muted';
          fragments.delete($('watchTable'));
        }
      }
    }
    for (const n of $('watchTable').querySelectorAll('[data-tick]')) {
      const row = n.closest('.watchRow');
      if (!fresh || Number(row.querySelector('[data-row]').dataset.row) !== idx) {
        n.querySelector('small').textContent = n
          .querySelector('small')
          .textContent.replace(/^Live /, 'Last trade ');
        delete n.dataset.tick;
      }
    }
    fav.setAttribute('aria-label', saved ? 'Remove from watchlist' : 'Add to watchlist');
    fav.setAttribute('aria-pressed', String(!!saved));
    fav.disabled = deviceBusy || !watchReady;
    updateHTML('instrument', '<strong>' + esc(s) + '</strong><small>' + esc(label) + '</small>');
    $('watchTitle').textContent =
      plan?.kind === 'dip' ? 'Pullback watch' : level ? 'Breakout watch' : 'Price watch';
    $('spot').textContent = shown;
    $('movement').textContent = fresh
      ? 'Live trade'
      : Number.isFinite(delta)
        ? percent(delta)
        : price
          ? 'Quote'
          : 'No quote';
    $('movement').className = colour(delta);
    const source = fresh
      ? liveProvider7812 + ' · ' + when(liveTick78.timestamp)
      : quoteData
        ? (quoteData.cache_stale ? 'Stale · ' : '') +
          quoteData.provider +
          ' · ' +
          (when(quoteData.timestamp) || quoteData.datetime || 'May be delayed')
        : '';
    $('spot').title = source;
    const line = graph(closes, level);
    const type = plan?.kind === 'dip' ? 'Support' : plan ? 'Trigger' : 'Daily trigger';
    const trace = line
      ? line + '<div class="row"><small>' + esc(frame) + ' closes</small><small>' + esc(source) + '</small></div>'
      : '<div class="empty">' + esc(source || 'Open Resources to check market data access.') + '</div>';
    updateHTML('trace', trace);
    updateHTML(
      'watchNote',
      Number.isFinite(level)
        ? esc(type) +
            ' <b>' +
            esc(cash(level, currency)) +
            '</b> · ' +
            (plan ? 'Conditional setup' : 'Research level')
        : price
          ? 'Choose a price level for ' + esc(s) + '.'
          : '<button class="link" id="checkData">Check data settings</button>',
    );
    if ($('checkData')) $('checkData').onclick = () => show('resources');
    const count = alerts.length;
    $('summary').textContent = count
      ? count + ' saved price alert' + (count === 1 ? '' : 's') + ' across your stocks.'
      : watchRows.length
        ? watchRows.length + ' stock' + (watchRows.length === 1 ? '' : 's') + ' on your watchlist.'
        : 'Search a stock to explore its price and trade plan.';
  }
  window.pearlAlertsChanged = async () => {
    try {
      alerts = await api('/api/price-alerts');
      paintHero();
    } catch {}
  };
  const tickerLogo = (s, i) =>
    '<span class="tickerLogo tone' + (s.charCodeAt(0) % 5) + '">' + esc(s.slice(0, 2)) + '</span>';
  window.paintPearlWatch = (rows) => {
    watchReady = true;
    watchRows = rows;
    window.deskWatch82=rows;
    window.desk82?.changed();
    updateHTML(
      'watchTable',
      rows.length
        ? '<div class="watchRow labels"><span>Symbol</span><span>Company</span><span>Daily closes</span><span>Last price</span><span>Change</span><span>Alert</span></div>' +
            rows
              .map((x, i) => {
                const q = x.quote,
                  age = q
                    ? q.historical
                      ? 'Daily cache'
                      : q.cached
                        ? 'Cached'
                        : Date.now() / 1000 - q.timestamp < 30
                          ? 'Live'
                          : 'Last trade'
                    : 'No quote';
                return (
                  '<div class="watchRow"><button class="stockName" data-row="' +
                  i +
                  '">' +
                  tickerLogo(x.symbol, i) +
                  '<span>' +
                  esc(x.symbol) +
                  '<small>' +
                  esc(x.exchange || 'Auto') +
                  '</small></span></button><span class="company">' +
                  esc((x.name !== x.symbol && x.name) || x.exchange || '—') +
                  '</span><div class="miniGraph" title="Cached daily closes">' +
                  (graph(x.closes) || '—') +
                  '</div><span class="last" title="' +
                  esc(q?.provider || '') +
                  '">' +
                  esc(cash(q?.price, x.currency)) +
                  '<small>' +
                  esc(age + (q?.timestamp ? ' · ' + when(q.timestamp) : '')) +
                  '</small></span><b class="pct ' +
                  colour(x.percent_change) +
                  '">' +
                  percent(x.percent_change) +
                  '</b><button class="bell" aria-label="Set alert for ' +
                  esc(x.symbol) +
                  '" data-bell="' +
                  i +
                  '">' +
                  bell +
                  '</button></div>'
                );
              })
              .join('')
        : '<p class="empty">Save the selected stock with the heart or add a ticker to start your list.</p>',
    );
    paintHero();
  };
  window.pearlWatchError = (err) => {
    watchReady = false;
    fragments.delete($('watchTable'));
    $('watchTable').textContent = 'Watchlist unavailable. ' + err.message;
    paintHero();
  };
  async function favorite(s, ex, remove = false) {
    if (deviceBusy) return;
    deviceBusy = true;
    $('favorite').disabled = true;
    try {
      if (remove)
        await api(
          '/api/favorites/' + encodeURIComponent(s) + '?' + new URLSearchParams({ exchange: ex }),
          'DELETE',
        );
      else await api('/api/favorites', 'POST', { symbol: s, exchange: ex });
      if (editor.open) editor.close();
      await Promise.all([
        workspace.refreshMini8(true),
        loadWatch().catch((err) => status('monitorStatus', err.message)),
      ]);
      $('watchMessage').textContent = remove
        ? s + ' removed.'
        : s + ' saved. Select the ticker to load its latest available data.';
    } catch (err) {
      const out = editor.open ? $('addError') : $('watchMessage');
      if (out) out.textContent = err.message;
    } finally {
      deviceBusy = false;
      paintHero();
    }
  }
  $('favorite').onclick = () => {
    const row = watchRows.find(same);
    if (row?.enabled) {
      research.open = true;
      $('monitorPanel').scrollIntoView({ block: 'center' });
      $('monitorStatus').textContent = 'Turn off automatic monitoring before removing this stock.';
      return;
    }
    favorite(selected.symbol, selected.exchange, !!row);
  };
  $('addTicker').onclick = (e) => {
    edit(
      'Add stock',
      '<form id="addForm"><label>Ticker or company<input id="addSymbol" maxlength="80" required placeholder="Search stocks" autocomplete="off"></label><div id="choices"></div><label>Exchange<input id="addExchange" maxlength="40" placeholder="e.g. NASDAQ"></label><p id="addError" role="status"></p><button class="primary">Add to watchlist</button></form>',
      e.currentTarget,
    );
    const input = $('addSymbol'),
      venue = $('addExchange'),
      list = $('choices'),
      error = $('addError');
    let timer,
      seq = 0;
    input.focus();
    input.oninput = () => {
      const q = input.value.trim(),
        n = ++seq;
      clearTimeout(timer);
      list.replaceChildren();
      error.textContent = '';
      venue.value = '';
      if (q.length < 2) return;
      timer = setTimeout(async () => {
        if (!editor.open) return;
        try {
          let rows = await api('/api/symbol-search?' + new URLSearchParams({ q, market: 'All' }));
          if (n !== seq) return;
          for (let r of rows) {
            const b = el(
              'button',
              'choice',
              esc(r.symbol) + ' · ' + esc(r.name) + '<small>' + esc(r.exchange) + '</small>',
            );
            b.type = 'button';
            b.onclick = () => {
              input.value = r.symbol;
              venue.value = r.exchange;
              list.replaceChildren();
              seq++;
            };
            list.append(b);
          }
        } catch (err) {
          if (n === seq) error.textContent = err.message;
        }
      }, 450);
    };
    $('addForm').onsubmit = (ev) => {
      ev.preventDefault();
      const s = input.value.trim().toUpperCase();
      if (!valid(s)) {
        error.textContent = 'Choose a search result or type a ticker.';
        return;
      }
      seq++;
      clearTimeout(timer);
      favorite(s, venue.value.trim().toUpperCase());
    };
  };
  function setAlert(auto) {
    const { level, plan } = snapshot();
    show('alerts');
    $('direction').value = auto && plan?.kind === 'dip' ? 'at_below' : 'at_above';
    $('target').value = auto && Number.isFinite(level) ? Number(level.toPrecision(7)) : '';
    $('alertForm').scrollIntoView({ block: 'center' });
    $('target').focus({ preventScroll: true });
  }
  $('setAlert').onclick = () => setAlert(true);
  $('watchTable').onclick = (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    const x = watchRows[+(btn.dataset.row ?? btn.dataset.bell)];
    if (!x) return;
    if (btn.hasAttribute('data-bell')) {
      if (!same(x)) selectStock(x.symbol, x.exchange);
      setAlert(false);
    } else {
      selectStock(x.symbol, x.exchange);
      scrollTo(0, 0);
    }
  };
  const origSelect = selectStock;
  selectStock = function (s, ex = '') {
    const before = epoch;
    const result = origSelect(s, ex);
    if (before === epoch) return result;
    analysisSeq++;
    $('analyze').disabled = false;
    hero.classList.remove('busy');
    $('analyze').textContent = 'Analyze';
    for (const key of ['planEntry8', 'planStop8', 'planTarget8', 'paperLimit8']) $(key).value = '';
    $('planEntry8').dispatchEvent(new Event('input', { bubbles: true }));
    $('paperQty8').value = '1';
    $('paperTrade8').open = false;
    field.value = '';
    exchange.value = '';
    $('alertStatus').textContent = '';
    $('alertForm').closest('.panel').querySelector('h2').textContent = 'Price alerts · ' + selected.symbol;
    $('ticket8').querySelector('h2').textContent = selected.symbol + ' · Trade ticket';
    openPane(0);
    paintHero();
    return result;
  };
  window.pearlAnalyze = async (s, ex) => {
    s = s.trim().toUpperCase();
    if (!valid(s)) {
      notice('Select a company from the list or enter its ticker.');
      return;
    }
    closeSuggest72();
    field.blur();
    selectStock(s, ex);
    const seq = analysisSeq;
    const b = $('analyze');
    b.disabled = true;
    b.textContent = 'Analyzing…';
    hero.classList.add('busy');
    try {
      if (workspace.mode !== 'Desk 5m') await window.selectionReady;
      if (seq !== analysisSeq) return;
      // Only an explicit request prepares the multi-timeframe setup; never fan out on a list refresh.
      if (workspace.US() && tab === 'overview' && (daily || workspace.mode==='Desk 5m')) await workspace.analyzePrecision();
    } finally {
      if (seq === analysisSeq) {
        b.disabled = false;
        b.textContent = 'Analyze';
        hero.classList.remove('busy');
        paintHero();
        if (tab === 'overview') {
          openPane(0, workspace.US());
          if (!workspace.US()) {
            research.open = true;
            research.scrollIntoView({ block: 'start' });
          }
        }
      }
    }
  };
  $('search').onsubmit = (e) => {
    e.preventDefault();
    const s = field.value.trim().toUpperCase(),
      ex = exchange.value.trim().toUpperCase();
    const exact = suggestions72.filter((x) => x.symbol.toUpperCase() === s);
    if (!ex && exact.length > 1) {
      notice('Choose the correct exchange from the matches.');
      return;
    }
    window.pearlAnalyze(
      s || selected.symbol,
      ex ||
        exact[0]?.exchange ||
        (!s || s === selected.symbol ? selected.exchange : watchRows.find((x) => x.symbol === s)?.exchange || ''),
    );
  };
  field.required = false;
  field.oninput = () => {
    exchange.value = '';
    notice('');
  };
  field.onkeydown = (e) => {
    if (e.key === 'Escape') field.blur();
  };
  document.addEventListener('focusin', (e) => {
    if (!$('search').contains(e.target)) closeSuggest72();
  });
  $('search').addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeSuggest72();
  });
  // The live connection and periodic cache readers belong to the original terminal.
  const quoteReader = loadQuote,
    historyReader = loadDaily;
  loadQuote = async () => {
    await quoteReader();
    paintHero();
  };
  loadDaily = async () => {
    await historyReader();
    paintHero();
  };
  setInterval(() => {
    if (!document.hidden) paintHero();
  }, 1000);
  // Destructive actions require a continuous press. Keyboard and assistive activation
  // can also confirm in a dialog, including when motion is reduced.
  let hold;
  function cancelHold() {
    if (!hold) return;
    clearTimeout(hold.timer);
    hold.el.classList.remove('pressing');
    hold = null;
  }
  function beginHold(e) {
    const button = e.target.closest('.holdRemove');
    if (!button || button.disabled || e.repeat || e.button > 0) return;
    cancelHold();
    if (e.pointerId !== undefined) button.setPointerCapture(e.pointerId);
    button.classList.add('pressing');
    const old = epoch;
    hold = {
      el: button,
      timer: setTimeout(() => {
        const ok = button.isConnected && !button.disabled && epoch === old && tab === 'alerts' && !document.hidden;
        cancelHold();
        if (ok) button.onconfirm?.();
      }, 850),
    };
  }
  document.addEventListener('pointerdown', beginHold);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') cancelHold();
    if (['Enter', ' '].includes(e.key) && e.target.closest('.holdRemove')) {
      e.preventDefault();
      beginHold(e);
    }
  });
  document.addEventListener('click', (e) => {
    const b = e.target.closest('.holdRemove');
    if (b && e.detail === 0 && !hold && confirm('Remove this price alert?')) b.onconfirm?.();
  });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture', 'keyup', 'visibilitychange'])
    document.addEventListener(ev, cancelHold);
  window.addEventListener('blur', cancelHold);
  const box = hero.querySelector('.feature'),
    action = $('analyze');
  let reset;
  document.addEventListener('pointermove', (e) => {
    if (hold) {
      const r = hold.el.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) cancelHold();
    }
    if (document.body.classList.contains('quiet') || e.pointerType !== 'mouse' || tab !== 'overview') return;
    const b = action.getBoundingClientRect(),
      x = e.clientX - b.left - b.width / 2,
      y = e.clientY - b.top - b.height / 2;
    action.style.transform =
      Math.abs(x) < b.width / 2 + 14 && Math.abs(y) < 36
        ? 'translate(' + x * 0.065 + 'px,' + y * 0.12 + 'px)'
        : '';
    if (box.contains(e.target)) {
      const v = (a) => Math.max(-1.8, Math.min(1.8, a * 0.1));
      box.style.transform =
        'perspective(950px) rotateX(' + v(-e.movementY) + 'deg) rotateY(' + v(e.movementX) + 'deg)';
      clearTimeout(reset);
      reset = setTimeout(() => (box.style.transform = ''), 140);
    }
  });
  // Keep the same API consumers, move admin actions into their proper workspace.
  const settings = $('settings').querySelectorAll('.group76'),
    resources = $('resources').querySelectorAll('.group76');
  settings[1].append($('precisionSettings786'));
  resources[0].append($('precisionDiagnostics786'));
  $('alerts').firstElementChild.after($('alertForm').closest('.panel'));
  $('alerts')
    .querySelector('#alertForm')
    .closest('.panel')
    .prepend(el('div', 'eyebrow', 'Price alerts use observed quotes. A crossing needs an earlier quote.'));
  $('simWorkspace783').querySelector('.row').append($('simState783'));
  $('simulator').querySelector('.simStatusHero786')?.remove();
  $('theme').title = 'Appearance & preferences';
  $('nav').setAttribute('aria-label', 'Screens');
  show('overview');
  boot73 = true;
  selectStock(selected.symbol, selected.exchange);
  boot73 = false;
})();
