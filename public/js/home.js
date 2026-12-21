// Գլխավոր էջ՝ hero, ռեստորանների ցուցակ ֆիլտրերով և նախագծի հնարավորությունները

(function () {
  'use strict';

  const h = TB.h;
  const $ = function (id) { return document.getElementById(id); };

  const el = {
    form: $('filters'),
    q: $('f-q'),
    cuisine: $('f-cuisine'),
    city: $('f-city'),
    district: $('f-district'),
    guests: $('f-guests'),
    date: $('f-date'),
    time: $('f-time'),
    price: $('f-price'),
    features: $('f-features'),
    more: $('f-more'),
    moreCount: $('f-more-count'),
    grid: $('r-grid'),
    count: $('results-count'),
    active: $('active-filters'),
    error: $('r-error')
  };

  const PRICE_TEXT = { 1: '֏ Մատչելի', 2: '֏֏ Միջին', 3: '֏֏֏ Պրեմիում' };

  let filterData = { cuisines: [], cities: [], features: [] };
  const state = { price: new Set(), features: new Set() };
  let requestId = 0;
  let firstLoad = true;

  // ---------- Ֆիլտրերի կառուցում ----------
  function option(value, text) {
    return h('option', { value: value, text: text });
  }

  function fillSelect(select, values, placeholder) {
    const current = select.value;
    select.replaceChildren(option('', placeholder));
    values.forEach(function (v) { select.appendChild(option(v, v)); });
    if (values.includes(current)) select.value = current;
  }

  function fillDistricts() {
    const city = filterData.cities.find(function (c) { return c.name === el.city.value; });
    const districts = city ? city.districts : Array.from(new Set(
      filterData.cities.flatMap(function (c) { return c.districts; })
    )).sort(new Intl.Collator('hy').compare);
    fillSelect(el.district, districts, 'Բոլորը');
  }

  function chip(text, pressed, onClick, iconName) {
    const btn = h('button', { type: 'button', class: 'chip', 'aria-pressed': String(pressed), onClick: onClick },
      iconName ? TB.icon(iconName) : null, text);
    return btn;
  }

  function buildStaticFilters() {
    for (let i = 1; i <= 20; i++) el.guests.appendChild(option(String(i), i + ' հյուր'));
    for (let hr = 8; hr <= 23; hr++) el.time.appendChild(option(TB.pad2(hr) + ':00', TB.pad2(hr) + ':00'));
    el.date.min = TB.todayString();

    [1, 2, 3].forEach(function (level) {
      const btn = chip(PRICE_TEXT[level], false, function () {
        toggleSet(state.price, level, btn);
      });
      btn.dataset.value = level;
      el.price.appendChild(btn);
    });
  }

  function buildFeatureChips() {
    el.features.replaceChildren();
    filterData.features.forEach(function (f) {
      const btn = chip(TB.FEATURES[f], state.features.has(f), function () {
        toggleSet(state.features, f, btn);
      }, f);
      btn.dataset.value = f;
      el.features.appendChild(btn);
    });
  }

  function toggleSet(set, value, btn) {
    if (set.has(value)) set.delete(value); else set.add(value);
    btn.setAttribute('aria-pressed', String(set.has(value)));
    load();
  }

  // ---------- URL-ի հետ համաժամեցում (ֆիլտրերով հղումը կարելի է կիսել) ----------
  function readUrl() {
    const p = new URLSearchParams(location.search);
    el.q.value = p.get('q') || '';
    el.guests.value = p.get('guests') || '';
    el.date.value = p.get('date') || '';
    el.time.value = p.get('time') || '';
    (p.get('price') || '').split(',').filter(Boolean).forEach(function (v) { state.price.add(Number(v)); });
    (p.get('features') || '').split(',').filter(Boolean).forEach(function (v) { state.features.add(v); });
    return p;
  }

  function params() {
    const p = new URLSearchParams();
    const q = el.q.value.trim();
    if (q) p.set('q', q);
    if (el.cuisine.value) p.set('cuisine', el.cuisine.value);
    if (el.city.value) p.set('city', el.city.value);
    if (el.district.value) p.set('district', el.district.value);
    if (el.guests.value) p.set('guests', el.guests.value);
    if (el.date.value) p.set('date', el.date.value);
    if (el.date.value && el.time.value) p.set('time', el.time.value);
    if (state.price.size) p.set('price', Array.from(state.price).sort().join(','));
    if (state.features.size) p.set('features', Array.from(state.features).join(','));
    return p;
  }

  // ---------- Ակտիվ ֆիլտրերի պիտակներ ----------
  function renderActive() {
    const items = [];
    function add(text, clear) { items.push({ text: text, clear: clear }); }

    if (el.q.value.trim()) add('«' + el.q.value.trim() + '»', function () { el.q.value = ''; });
    if (el.cuisine.value) add(el.cuisine.value, function () { el.cuisine.value = ''; });
    if (el.city.value) add(el.city.value, function () { el.city.value = ''; fillDistricts(); });
    if (el.district.value) add(el.district.value, function () { el.district.value = ''; });
    if (el.guests.value) add(el.guests.value + ' հյուր', function () { el.guests.value = ''; });
    if (el.date.value) {
      add(TB.formatDate(el.date.value) + (el.time.value ? ', ' + el.time.value : ''), function () {
        el.date.value = '';
        el.time.value = '';
      });
    }
    state.price.forEach(function (v) { add(PRICE_TEXT[v], function () { state.price.delete(v); syncChips(); }); });
    state.features.forEach(function (v) { add(TB.FEATURES[v], function () { state.features.delete(v); syncChips(); }); });

    el.active.replaceChildren();
    items.forEach(function (item) {
      el.active.appendChild(h('button', {
        type: 'button', class: 'chip', 'aria-label': 'Հանել ֆիլտրը՝ ' + item.text,
        onClick: function () { item.clear(); load(); }
      }, item.text, TB.icon('close')));
    });
    if (items.length > 1) {
      el.active.appendChild(h('button', { type: 'button', class: 'btn-link', text: 'Մաքրել բոլորը', onClick: resetAll }));
    }

    // «Ավելին» կոճակի վրա՝ թաքնված ֆիլտրերի քանակը
    const hiddenCount = (el.date.value ? 1 : 0) + state.price.size + state.features.size;
    el.moreCount.hidden = hiddenCount === 0;
    el.moreCount.textContent = hiddenCount;
  }

  function syncChips() {
    el.price.querySelectorAll('.chip').forEach(function (b) {
      b.setAttribute('aria-pressed', String(state.price.has(Number(b.dataset.value))));
    });
    el.features.querySelectorAll('.chip').forEach(function (b) {
      b.setAttribute('aria-pressed', String(state.features.has(b.dataset.value)));
    });
  }

  function resetAll() {
    el.form.reset();
    state.price.clear();
    state.features.clear();
    syncChips();
    fillDistricts();
    load();
  }

  // ---------- Քարտեր ----------
  function skeletons() {
    el.grid.replaceChildren();
    for (let i = 0; i < 6; i++) el.grid.appendChild(h('div', { class: 'skeleton sk-card' }));
  }

  function card(r, index, query) {
    const link = '/restaurants/' + r.id + (query ? '?' + query : '');
    const cover = TB.cover(r);
    const badges = h('div', { class: 'r-badges' },
      h('span', { class: 'glass gold' }, TB.priceTag(r.priceLevel)),
      r.freeTables !== null && r.freeTables !== undefined
        ? h('span', { class: 'glass free', text: el.time.value ? r.freeTables + ' ազատ սեղան' : 'Կան ազատ սեղաններ' })
        : h('span', { class: 'glass', text: TB.hoursText(r) }));
    cover.appendChild(badges);

    return h('article', { class: 'r-card', 'data-reveal': true, style: { '--delay': (index % 3) * 0.08 + 's' } },
      cover,
      h('div', { class: 'r-body' },
        h('div', { class: 'r-meta' }, h('span', { text: r.cuisine || 'Ռեստորան' })),
        h('h3', { class: 'r-name' }, h('a', { class: 'stretched', href: link, text: r.name })),
        h('p', { class: 'r-desc', text: r.description }),
        h('div', { class: 'r-foot' },
          h('span', { class: 'r-place' }, TB.icon('pin'), [r.district, r.city].filter(Boolean).join(', ') || '—'),
          TB.featureIcons(r.features))));
  }

  function render(list, query) {
    el.grid.replaceChildren();
    if (list.length === 0) {
      el.grid.appendChild(h('div', { class: 'empty', style: { gridColumn: '1 / -1' } },
        TB.art.ornament(),
        h('h3', { text: 'Ոչինչ չգտնվեց' }),
        h('p', { text: 'Փորձեք փոխել կամ մաքրել ֆիլտրերը։' }),
        h('button', { type: 'button', class: 'btn btn-sm', text: 'Մաքրել ֆիլտրերը', onClick: resetAll })));
    } else {
      list.forEach(function (r, i) { el.grid.appendChild(card(r, i, query)); });
    }
    el.count.replaceChildren(h('strong', { text: String(list.length) }), ' ռեստորան');
    TB.reveal(el.grid);
  }

  // ---------- Բեռնում ----------
  async function load() {
    renderActive();
    const p = params();
    const query = p.toString();
    history.replaceState(null, '', query ? '/?' + query + location.hash : '/' + location.hash);

    const id = ++requestId;
    if (firstLoad) skeletons();
    el.error.textContent = '';
    try {
      const data = await TB.api('GET', '/api/restaurants?' + query);
      if (id !== requestId) return;
      // Ամրագրման էջին փոխանցում ենք միայն օրը, ժամը և հյուրերը
      const pass = new URLSearchParams();
      ['date', 'time', 'guests'].forEach(function (k) { if (p.get(k)) pass.set(k, p.get(k)); });
      render(data.restaurants, pass.toString());
      if (firstLoad) updateHeroStats(data.restaurants, !query);
      firstLoad = false;
    } catch (err) {
      if (id !== requestId) return;
      el.grid.replaceChildren();
      el.error.textContent = err.message;
    }
  }

  // Hero-ի թվերը՝ միայն առանց ֆիլտրերի ցուցակից
  async function updateHeroStats(list, complete) {
    let all = list;
    if (!complete) {
      try { all = (await TB.api('GET', '/api/restaurants')).restaurants; } catch (e) { return; }
    }
    const cities = new Set(all.map(function (r) { return r.city; }).filter(Boolean));
    const tables = all.reduce(function (s, r) { return s + (r.tableCount || 0); }, 0);
    TB.countUp($('stat-restaurants'), all.length);
    TB.countUp($('stat-cities'), cities.size);
    TB.countUp($('stat-tables'), tables);
    fillMarquee(all);
  }

  // ---------- Ձևավորում ----------
  const SVG_NS = 'http://www.w3.org/2000/svg';
  function svgEl(tag, attrs) {
    const node = document.createElementNS(SVG_NS, tag);
    Object.keys(attrs).forEach(function (k) { node.setAttribute(k, attrs[k]); });
    return node;
  }

  // Hero-ի սրահի մանրակերտը (դեկորատիվ)
  function buildShowcase() {
    const box = $('show-plan-svg');
    if (!box) return;
    const svg = svgEl('svg', { viewBox: '0 0 320 210' });
    const grid = svgEl('g', { class: 'grid' });
    for (let x = 20; x < 320; x += 20) grid.appendChild(svgEl('line', { x1: x, y1: 0, x2: x, y2: 210 }));
    for (let y = 20; y < 210; y += 20) grid.appendChild(svgEl('line', { x1: 0, y1: y, x2: 320, y2: y }));
    svg.appendChild(grid);

    // [պիտակ, ձև, x, y, վիճակ]
    const tables = [
      ['A1', 'round', 52, 46, ''], ['A2', 'round', 122, 46, 'busy'], ['A3', 'round', 192, 46, ''],
      ['C1', 'rect', 276, 70, ''], ['B1', 'square', 66, 130, 'busy'], ['B2', 'square', 150, 130, 'sel'],
      ['D1', 'round', 236, 162, ''], ['D2', 'round', 40, 186, '']
    ];
    tables.forEach(function (t, i) {
      const x = t[2];
      const y = t[3];
      const chairs = t[1] === 'rect'
        ? [[-24, -22], [-24, 0], [-24, 22], [24, -22], [24, 0], [24, 22]]
        : [[0, -25], [0, 25], [-25, 0], [25, 0]];
      chairs.forEach(function (c) {
        const ch = svgEl('circle', { class: 'chair', cx: x + c[0], cy: y + c[1], r: 3.4 });
        ch.style.setProperty('--i', i);
        svg.appendChild(ch);
      });
      const cls = 't' + (t[4] ? ' ' + t[4] : '');
      const shape = t[1] === 'round'
        ? svgEl('circle', { class: cls, cx: x, cy: y, r: 16 })
        : t[1] === 'square'
          ? svgEl('rect', { class: cls, x: x - 17, y: y - 17, width: 34, height: 34, rx: 6 })
          : svgEl('rect', { class: cls, x: x - 15, y: y - 36, width: 30, height: 72, rx: 7 });
      shape.style.setProperty('--i', i);
      svg.appendChild(shape);
      const label = svgEl('text', { class: 'lbl' + (t[4] === 'sel' ? ' on-gold' : ''), x: x, y: y });
      label.textContent = t[0];
      label.style.setProperty('--i', i);
      svg.appendChild(label);
    });
    box.appendChild(svg);
    $('tk-ok').prepend(TB.icon('check'));

    // Փոքր parallax՝ մկնիկի շարժմանը համապատասխան
    const show = $('hero-show');
    const hero = show.closest('.hero');
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let frame = 0;
    hero.addEventListener('pointermove', function (e) {
      if (frame) return;
      frame = requestAnimationFrame(function () {
        frame = 0;
        const r = hero.getBoundingClientRect();
        show.style.setProperty('--px', ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
        show.style.setProperty('--py', ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
      });
    });
    hero.addEventListener('pointerleave', function () {
      show.style.setProperty('--px', 0);
      show.style.setProperty('--py', 0);
    });
  }

  // Ռեստորանների անունների անվերջ ժապավեն
  function fillMarquee(all) {
    const box = $('marquee');
    const track = $('marquee-track');
    if (!box || track.childElementCount || all.length < 3) return;
    const items = all.map(function (r) {
      return h('a', { class: 'marquee-item', href: '/restaurants/' + r.id, tabindex: '-1' },
        r.name, h('small', { text: r.cuisine || r.city || '' }));
    });
    // Երկու անգամ՝ անընդհատ պտույտի համար
    items.concat(items.map(function (n) { return n.cloneNode(true); })).forEach(function (n) { track.appendChild(n); });
    track.style.animationDuration = Math.max(30, all.length * 6) + 's';
    box.hidden = false;
  }

  // Քարտերի եռաչափ թեքում և լույսի փայլ
  function enableTilt() {
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    el.grid.addEventListener('pointermove', function (e) {
      const card = e.target.closest('.r-card');
      if (!card) return;
      const r = card.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width;
      const y = (e.clientY - r.top) / r.height;
      card.style.setProperty('--ry', ((x - 0.5) * 7).toFixed(2) + 'deg');
      card.style.setProperty('--rx', ((0.5 - y) * 7).toFixed(2) + 'deg');
      card.style.setProperty('--mx', (x * 100).toFixed(1) + '%');
      card.style.setProperty('--my', (y * 100).toFixed(1) + '%');
    });
    el.grid.addEventListener('pointerout', function (e) {
      const card = e.target.closest('.r-card');
      if (!card || card.contains(e.relatedTarget)) return;
      card.style.setProperty('--rx', '0deg');
      card.style.setProperty('--ry', '0deg');
    });
  }

  // ---------- Իրադարձություններ ----------
  let typingTimer = null;
  el.q.addEventListener('input', function () {
    clearTimeout(typingTimer);
    typingTimer = setTimeout(load, 300);
  });
  el.city.addEventListener('change', function () { fillDistricts(); load(); });
  [el.cuisine, el.district, el.guests, el.date, el.time].forEach(function (s) {
    s.addEventListener('change', load);
  });
  el.form.addEventListener('submit', function (e) { e.preventDefault(); load(); });

  el.more.addEventListener('click', function () {
    const open = !el.form.classList.contains('expanded');
    el.form.classList.toggle('expanded', open);
    el.more.setAttribute('aria-expanded', String(open));
  });

  // ---------- Նախագծի հնարավորությունները ----------
  const FEATURE_LIST = [
    { name: 'Ամրագրման ձև', description: 'Հյուրն ընտրում է օրը, ժամը և հյուրերի քանակը', done: true },
    { name: 'Ամրագրումների ցուցակ', description: 'Ռեստորանը տեսնում է բոլոր նոր ամրագրումները', done: true },
    { name: 'Սեղանների ընտրություն', description: 'Հյուրը տեսնում է ազատ սեղանները և ընտրում իրեն հարմարը', done: true },
    { name: 'Կառավարման վահանակ', description: 'Մեկ էջում՝ բոլոր ամրագրումները, ռեստորանները և վիճակագրությունը', done: true },
    { name: 'Հաստատման հաղորդագրություն', description: 'Հյուրը տեսնում է, երբ ամրագրումը հաստատվում է', done: true },
    { name: 'Ամրագրման փոփոխություն', description: 'Հյուրը կարող է փոխել իր ամրագրման օրը, ժամը, սեղանը և այլ տվյալներ', done: true },
    { name: 'Ամրագրման չեղարկում', description: 'Հյուրը կարող է չեղարկել իր ամրագրումը', done: true },
    { name: 'Իմ ամրագրումները', description: 'Ամեն օգտատեր տեսնում է իր ամրագրումների պատմությունը', done: true },
    { name: 'Որոնում և ֆիլտրեր', description: 'Ռեստորաններ՝ ըստ խոհանոցի, թաղամասի, գնի և ազատ սեղանների', done: true },
    { name: 'Դերեր', description: 'Հյուր, ռեստորանի տեր և ադմինիստրատոր՝ յուրաքանչյուրն իր իրավունքներով', done: true },
    { name: 'Շատ ռեստորաններ', description: 'Ադմինիստրատորը ավելացնում և կառավարում է ռեստորանները', done: true },
    { name: 'Սրահի ինտերակտիվ սխեմա', description: 'Սեղանները սխեմայում՝ ընտրության և խմբագրման համար', done: true },
    { name: 'Վիճակագրություն', description: 'Զբաղվածություն, ամրագրումներ ըստ օրերի և ժամերի', done: true },
    { name: 'Նոր դիզայն', description: 'Noir & Champagne՝ մուգ և բաց թեմաներով, անիմացիաներով', done: true }
  ];

  function renderFeatures() {
    const list = $('features-list');
    FEATURE_LIST.forEach(function (f, i) {
      list.appendChild(h('li', { 'data-reveal': true, style: { '--delay': (i % 2) * 0.08 + 's' } },
        h('span', { class: 'mark' + (f.done ? ' done' : ''), text: f.done ? '✓' : '○' }),
        h('span', null, h('strong', { text: f.name }), h('span', { class: 'desc', text: f.description }))));
    });
    const done = FEATURE_LIST.filter(function (f) { return f.done; }).length;
    $('features-summary').textContent = 'Պատրաստ է ' + done + ' հնարավորություն ' + FEATURE_LIST.length + '-ից';
    const bar = $('features-progress');
    const io = 'IntersectionObserver' in window ? new IntersectionObserver(function (entries) {
      if (entries[0].isIntersecting) {
        bar.style.transform = 'scaleX(' + done / FEATURE_LIST.length + ')';
        io.disconnect();
      }
    }) : null;
    if (io) io.observe(bar); else bar.style.transform = 'scaleX(' + done / FEATURE_LIST.length + ')';
  }

  // ---------- Մեկնարկ ----------
  async function init() {
    TB.splitWords($('hero-title'));
    buildShowcase();
    enableTilt();
    buildStaticFilters();
    renderFeatures();
    const urlParams = readUrl();
    if (el.date.value || state.price.size || state.features.size) {
      el.form.classList.add('expanded');
      el.more.setAttribute('aria-expanded', 'true');
    }

    TB.boot();

    try {
      filterData = await TB.api('GET', '/api/restaurants/filters');
    } catch (e) { /* ֆիլտրերը կմնան դատարկ */ }
    fillSelect(el.cuisine, filterData.cuisines, 'Բոլորը');
    fillSelect(el.city, filterData.cities.map(function (c) { return c.name; }), 'Բոլորը');
    el.cuisine.value = urlParams.get('cuisine') || '';
    el.city.value = urlParams.get('city') || '';
    fillDistricts();
    el.district.value = urlParams.get('district') || '';
    buildFeatureChips();
    syncChips();
    load();
  }

  init();
})();
