// Կառավարման վահանակ (ադմինիստրատոր և ռեստորանի տեր)՝
// վիճակագրություն, ամրագրումներ, ռեստորաններ և սրահի սխեմայի խմբագիր։
// Իրավունքները ստուգում է սերվերը. տերը այստեղ տեսնում է միայն իր ռեստորանները

(function () {
  'use strict';

  const h = TB.h;
  const $ = function (id) { return document.getElementById(id); };

  const state = {
    user: null,
    admin: false,
    restaurants: [],
    tab: 'stats',
    bookingsRequest: 0,
    floor: null,
    floorRestaurant: null,
    floorDirty: false,
    floorSnapshot: null
  };

  const HOURS = [];
  for (let i = 0; i <= 24; i++) HOURS.push(TB.pad2(i) + ':00');

  // ================= Ներդիրներ =================
  const TABS = ['stats', 'bookings', 'restaurants', 'floor'];

  function moveInk() {
    const active = $('tab-' + state.tab);
    const ink = $('tab-ink');
    ink.style.left = active.offsetLeft + 'px';
    ink.style.width = active.offsetWidth + 'px';
  }

  async function showTab(name, focus) {
    if (state.tab === 'floor' && name !== 'floor' && state.floorDirty) {
      const leave = await TB.confirm('Չպահպանված փոփոխություններ', 'Սրահի սխեմայի փոփոխությունները չեն պահպանվել։ Դուրս գա՞լ առանց պահպանելու։', 'Դուրս գալ', true);
      if (!leave) {
        history.replaceState(null, '', '#floor');
        return;
      }
      state.floorDirty = false;
    }
    state.tab = name;
    TABS.forEach(function (t) {
      const selected = t === name;
      $('tab-' + t).setAttribute('aria-selected', String(selected));
      $('tab-' + t).tabIndex = selected ? 0 : -1;
      const panel = $('panel-' + t);
      panel.hidden = !selected;
      if (selected) {
        // Անիմացիան նորից խաղացնելու համար
        panel.style.animation = 'none';
        void panel.offsetWidth;
        panel.style.animation = '';
      }
    });
    if (focus) $('tab-' + name).focus();
    moveInk();
    history.replaceState(null, '', '#' + name);
    if (name === 'stats') loadStats();
    if (name === 'bookings') loadBookings();
    if (name === 'restaurants') renderRestaurants();
    if (name === 'floor') openFloor();
  }

  TABS.forEach(function (t, i) {
    const btn = $('tab-' + t);
    btn.addEventListener('click', function () { showTab(t); });
    btn.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      e.preventDefault();
      const next = TABS[(i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length];
      showTab(next, true);
    });
  });
  window.addEventListener('resize', moveInk);

  // ================= Ռեստորանների ընտրիչ =================
  function selectedRestaurantId() {
    return Number($('r-filter').value) || 0;
  }

  function fillRestaurantFilter() {
    const select = $('r-filter');
    const current = select.value;
    select.replaceChildren();
    if (state.admin || state.restaurants.length !== 1) {
      select.appendChild(h('option', { value: '', text: state.admin ? 'Բոլոր ռեստորանները' : 'Իմ բոլոր ռեստորանները' }));
    }
    state.restaurants.forEach(function (r) {
      select.appendChild(h('option', { value: String(r.id), text: r.name + (r.isActive ? '' : ' (ոչ ակտիվ)') }));
    });
    if (Array.from(select.options).some(function (o) { return o.value === current; })) select.value = current;
  }

  $('r-filter').addEventListener('change', function () {
    if (state.tab === 'stats') loadStats();
    if (state.tab === 'bookings') loadBookings();
    if (state.tab === 'floor') openFloor();
  });

  async function loadRestaurants() {
    const data = await TB.api('GET', '/api/restaurants?manage=1');
    state.restaurants = data.restaurants;
    fillRestaurantFilter();
  }

  // ================= Վիճակագրություն =================
  function kpi(label, value, note, suffix, index) {
    const strong = h('strong', { text: '0' });
    const card = h('div', { class: 'kpi', 'data-reveal': true, style: { '--delay': index * 0.07 + 's' } },
      h('span', { class: 'label', text: label }), strong, h('small', { text: note }));
    TB.countUp(strong, value, suffix);
    return card;
  }

  function hbars(container, items, emptyText) {
    container.replaceChildren();
    if (!items.length) {
      container.appendChild(h('p', { class: 'muted', text: emptyText }));
      return;
    }
    const max = Math.max.apply(null, items.map(function (i) { return i.value; }).concat([1]));
    items.forEach(function (item, i) {
      container.appendChild(h('div', { class: 'hbar-row' },
        h('span', { text: item.label }),
        h('strong', { text: String(item.value), style: { fontWeight: '500' } }),
        h('div', { class: 'track' },
          h('div', { class: 'fill', style: { width: (item.value / max) * 100 + '%', animationDelay: i * 0.08 + 's' } }))));
    });
  }

  async function loadStats() {
    const id = selectedRestaurantId();
    let data;
    try {
      data = await TB.api('GET', '/api/stats' + (id ? '?restaurant=' + id : ''));
    } catch (err) {
      TB.toast(err.message, 'error');
      return;
    }
    const k = data.kpis;
    $('kpis').replaceChildren(
      kpi('Այսօր', k.today, 'ակտիվ ամրագրում', '', 0),
      kpi('Հյուրեր այսօր', k.guestsToday, 'սպասվող հյուրեր', '', 1),
      kpi('Սպասում են', k.pending, 'հաստատման կարիք ունեն', '', 2),
      kpi('Զբաղվածություն', k.occupancyToday, 'այսօրվա սեղան-ժամերից', '%', 3));
    TB.reveal($('kpis'));

    const today = TB.todayString();
    TB.charts.stackedBars($('chart-days'), data.days.map(function (d) {
      return {
        label: String(TB.parseDate(d.date).getDate()),
        sub: TB.weekday(d.date),
        highlight: d.date === today,
        date: d.date,
        confirmed: d.confirmed, pending: d.pending, other: d.other
      };
    }), [
      { key: 'confirmed', label: 'Հաստատված', color: '--c-confirmed' },
      { key: 'pending', label: 'Սպասում է', color: '--c-pending' },
      { key: 'other', label: 'Մերժված / չեղարկված', color: '--c-other' }
    ], {
      label: 'Ամրագրումներ ըստ օրերի',
      firstColumn: 'Օր',
      tipTitle: function (r) { return TB.weekday(r.date) + ', ' + TB.formatDate(r.date) + (r.highlight ? ' (այսօր)' : ''); }
    });

    if (data.hours.length) {
      TB.charts.bars($('chart-hours'), data.hours.map(function (x) {
        return { label: x.time.slice(0, 2), time: x.time, count: x.count };
      }), {
        label: 'Ամրագրումներ ըստ ժամերի', seriesLabel: 'Ամրագրումներ', firstColumn: 'Ժամ',
        tipTitle: function (r) { return r.time; }
      });
    } else {
      $('chart-hours').replaceChildren(h('p', { class: 'muted', text: 'Այս ժամանակահատվածում ակտիվ ամրագրումներ չկան։' }));
    }

    $('top-card').hidden = !state.admin || Boolean(id);
    hbars($('chart-top'), data.top.map(function (t) { return { label: t.name, value: t.count }; }), 'Դեռ ամրագրումներ չկան։');
    hbars($('chart-status'), Object.keys(TB.STATUS_TEXT).map(function (s) {
      return { label: TB.STATUS_TEXT[s], value: data.statuses[s] || 0 };
    }).filter(function (x) { return x.value > 0; }), 'Դեռ ամրագրումներ չկան։');

    const badge = $('pending-badge');
    badge.className = k.pending ? 'count-badge' : '';
    badge.textContent = k.pending ? String(k.pending) : '';
    badge.style.cssText = k.pending ? 'display:inline-grid;place-items:center;min-width:20px;height:20px;padding:0 6px;border-radius:999px;background:var(--busy);color:#fff;font-size:11px;margin-left:4px' : '';
  }

  // ================= Ամրագրումներ =================
  function actionBtn(text, cls, disabled, onClick) {
    return h('button', { type: 'button', class: 'btn btn-xs ' + (cls || ''), text: text, disabled: disabled, onClick: onClick });
  }

  async function runAction(promiseFn, successText) {
    try {
      await promiseFn();
      if (successText) TB.toast(successText, 'success');
    } catch (err) {
      TB.toast(err.message, 'error');
    }
    loadBookings();
    loadStatsQuiet();
  }

  function loadStatsQuiet() {
    // Թարմացնում ենք միայն «սպասող» նշանը
    TB.api('GET', '/api/stats' + (selectedRestaurantId() ? '?restaurant=' + selectedRestaurantId() : '')).then(function (d) {
      const badge = $('pending-badge');
      badge.textContent = d.kpis.pending ? String(d.kpis.pending) : '';
      if (!d.kpis.pending) badge.style.cssText = '';
    }).catch(function () {});
  }

  function bookingRow(b, i) {
    const guest = h('div', null,
      h('span', { text: b.name }),
      h('span', { class: 'sub', text: b.phone }),
      b.ownerEmail ? h('span', { class: 'sub', text: b.source === 'staff' ? 'Ավելացրել է՝ ' + b.ownerEmail : b.ownerEmail }) : null);

    function cell(label, content, cls) {
      return h('td', { 'data-label': label, class: cls || null }, content);
    }

    const actions = h('div', { class: 'actions' },
      actionBtn('Հաստատել', 'btn-success', b.status === 'confirmed' || b.status === 'cancelled', function () {
        runAction(function () { return TB.api('POST', '/api/bookings/' + b.id + '/status', { status: 'confirmed' }); }, 'Ամրագրումը հաստատված է');
      }),
      actionBtn('Մերժել', 'btn-danger', b.status === 'rejected' || b.status === 'cancelled', function () {
        runAction(function () { return TB.api('POST', '/api/bookings/' + b.id + '/status', { status: 'rejected' }); }, 'Ամրագրումը մերժված է');
      }),
      actionBtn('Փոխել', '', !b.canEdit, function () {
        window.location.href = '/restaurants/' + b.restaurant.id + '?edit=' + b.id;
      }),
      actionBtn('Ջնջել', 'btn-danger', false, async function () {
        const ok = await TB.confirm('Ջնջե՞լ ամրագրումը',
          b.name + ' · ' + TB.formatDate(b.date) + ', ' + b.time + ' · սեղան ' + b.table + '։ Այս գործողությունը հնարավոր չէ հետարկել։',
          'Ջնջել', true);
        if (ok) runAction(function () { return TB.api('DELETE', '/api/bookings/' + b.id); }, 'Ամրագրումը ջնջված է');
      }));

    return h('tr', { style: { animationDelay: Math.min(i, 12) * 0.03 + 's' } },
      cell('Հյուր', guest),
      cell('Ռեստորան', b.restaurant.name),
      cell('Օր', TB.weekday(b.date) + ', ' + TB.formatDate(b.date), 'nowrap'),
      cell('Ժամ', b.time),
      cell('Հյուրեր', String(b.guests)),
      cell('Սեղան', b.table),
      cell('Կարգավիճակ', TB.statusBadge(b.status)),
      h('td', { class: 'actions-cell' }, actions));
  }

  async function loadBookings() {
    const p = new URLSearchParams({ scope: 'managed' });
    const rid = selectedRestaurantId();
    if (rid) p.set('restaurant', rid);
    const q = $('b-search').value.trim();
    if (q) p.set('q', q);
    if ($('b-date').value) p.set('date', $('b-date').value);
    else if ($('b-upcoming').checked) p.set('from', TB.todayString());
    if ($('b-status').value) p.set('status', $('b-status').value);

    const id = ++state.bookingsRequest;
    let data;
    try {
      data = await TB.api('GET', '/api/bookings?' + p.toString());
    } catch (err) {
      if (id === state.bookingsRequest) TB.toast(err.message, 'error');
      return;
    }
    if (id !== state.bookingsRequest) return;

    const body = $('b-body');
    body.replaceChildren();
    data.bookings.forEach(function (b, i) { body.appendChild(bookingRow(b, i)); });

    const empty = $('b-empty');
    empty.hidden = data.bookings.length > 0;
    empty.replaceChildren(h('div', { class: 'empty', style: { border: 'none' } },
      h('span', { class: 'ornament', text: '✦' }),
      h('p', { text: p.has('q') || p.has('date') || p.has('status') ? 'Ըստ ընտրված ֆիլտրերի ամրագրումներ չգտնվեցին։' : 'Ամրագրումներ դեռ չկան։' })));

    const c = data.counts;
    $('b-stats').textContent = 'Ընդամենը՝ ' + c.total + ' · Սպասում է՝ ' + c.pending + ' · Հաստատված՝ ' + c.confirmed +
      ' · Մերժված՝ ' + c.rejected + ' · Չեղարկված՝ ' + c.cancelled + ' · Ցուցադրված՝ ' + data.bookings.length;
  }

  let searchTimer = null;
  $('b-search').addEventListener('input', function () {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(loadBookings, 300);
  });
  ['b-date', 'b-status', 'b-upcoming'].forEach(function (id) { $(id).addEventListener('change', loadBookings); });
  $('b-clear').addEventListener('click', function () {
    $('b-search').value = '';
    $('b-date').value = '';
    $('b-status').value = '';
    $('b-upcoming').checked = true;
    loadBookings();
  });

  // Նոր ամրագրում՝ հյուրի անունից․ ընտրում ենք ռեստորանը և անցնում նրա էջ
  $('new-booking-btn').addEventListener('click', async function () {
    const active = state.restaurants.filter(function (r) { return r.isActive; });
    if (!active.length) {
      TB.toast('Ակտիվ ռեստորաններ չկան։', 'error');
      return;
    }
    const current = selectedRestaurantId();
    if (current && active.some(function (r) { return r.id === current; })) {
      window.location.href = '/restaurants/' + current + '?staff=1';
      return;
    }
    const select = h('select', { class: 'select', id: 'nb-restaurant' },
      active.map(function (r) { return h('option', { value: String(r.id), text: r.name }); }));
    const choice = await TB.modal({
      title: 'Նոր ամրագրում',
      body: h('div', { class: 'field' }, h('label', { for: 'nb-restaurant', text: 'Ռեստորան' }), select),
      actions: [{ text: 'Չեղարկել', value: null }, { text: 'Շարունակել', class: 'btn-gold', onClick: function (close) { close(select.value); } }]
    });
    if (choice) window.location.href = '/restaurants/' + choice + '?staff=1';
  });

  // ================= Ռեստորաններ =================
  function renderRestaurants() {
    const list = $('r-list');
    list.replaceChildren();
    $('r-count').textContent = state.restaurants.length + ' ռեստորան';
    $('add-restaurant-btn').hidden = !state.admin;

    if (!state.restaurants.length) {
      list.appendChild(h('div', { class: 'empty', style: { gridColumn: '1 / -1' } },
        h('span', { class: 'ornament', text: '✦' }),
        h('h3', { text: state.admin ? 'Ռեստորաններ դեռ չկան' : 'Ձեզ դեռ ռեստորան չի նշանակվել' }),
        h('p', { text: state.admin ? 'Ավելացրեք առաջին ռեստորանը։' : 'Դիմեք ադմինիստրատորին։' })));
      return;
    }

    state.restaurants.forEach(function (r, i) {
      const cover = TB.cover(r);
      cover.appendChild(h('div', { class: 'r-badges' },
        h('span', { class: 'glass gold' }, TB.priceTag(r.priceLevel)),
        h('span', { class: 'glass', text: r.isActive ? 'Ակտիվ' : 'Ոչ ակտիվ' })));

      const buttons = h('div', { class: 'actions', style: { marginTop: '12px' } },
        actionBtn('Խմբագրել', '', false, function () { openRestaurantForm(r); }),
        actionBtn('Սխեմա', '', false, function () {
          $('r-filter').value = String(r.id);
          showTab('floor');
        }),
        h('a', { class: 'btn btn-xs', href: '/restaurants/' + r.id, text: 'Էջը' }),
        state.admin ? actionBtn(r.isActive ? 'Հեռացնել' : 'Ակտիվացնել', r.isActive ? 'btn-danger' : 'btn-success', false, function () {
          if (r.isActive) removeRestaurant(r); else setActive(r, true);
        }) : null);

      list.appendChild(h('article', { class: 'admin-r-card' + (r.isActive ? '' : ' inactive'), 'data-reveal': true, style: { '--delay': (i % 3) * 0.06 + 's' } },
        cover,
        h('div', { class: 'r-body' },
          h('div', { class: 'r-meta' }, h('span', { text: r.cuisine || 'Ռեստորան' }), h('span', { class: 'muted', text: TB.hoursText(r) })),
          h('h3', { class: 'r-name', text: r.name }),
          h('span', { class: 'r-place' }, TB.icon('pin'), [r.district, r.city].filter(Boolean).join(', ') || '—'),
          h('span', { class: 'r-place' }, TB.icon('table'), r.tableCount + ' սեղան'),
          state.admin ? h('span', { class: 'r-place' }, TB.icon('user'), r.ownerEmail || 'Տեր նշանակված չէ') : null,
          buttons)));
    });
    TB.reveal(list);
  }

  async function removeRestaurant(r) {
    const ok = await TB.confirm('Հեռացնե՞լ «' + r.name + '»-ը',
      'Եթե ռեստորանն արդեն ունի ամրագրումներ, այն միայն կապաակտիվացվի (կթաքնվի հյուրերից), իսկ տվյալները կպահպանվեն։', 'Հեռացնել', true);
    if (!ok) return;
    try {
      const res = await TB.api('DELETE', '/api/restaurants/' + r.id);
      TB.toast(res.deactivated ? 'Ռեստորանն ապաակտիվացված է' : 'Ռեստորանը ջնջված է', 'success');
      await loadRestaurants();
      renderRestaurants();
    } catch (err) {
      TB.toast(err.message, 'error');
    }
  }

  async function setActive(r, active) {
    try {
      await TB.api('PATCH', '/api/restaurants/' + r.id, restaurantPayload(r, { isActive: active }));
      TB.toast(active ? 'Ռեստորանն ակտիվացված է' : 'Ռեստորանն ապաակտիվացված է', 'success');
      await loadRestaurants();
      renderRestaurants();
    } catch (err) {
      TB.toast(err.message, 'error');
    }
  }

  function restaurantPayload(r, extra) {
    return Object.assign({
      name: r.name, description: r.description, cuisine: r.cuisine, city: r.city, district: r.district,
      address: r.address, phone: r.phone, priceLevel: r.priceLevel, openTime: r.openTime, closeTime: r.closeTime,
      features: r.features
    }, extra || {});
  }

  $('add-restaurant-btn').addEventListener('click', function () { openRestaurantForm(null); });

  // Ռեստորանի ավելացման/խմբագրման ձևը՝ մոդալ պատուհանում
  function openRestaurantForm(r) {
    const isNew = !r;
    const data = r || {
      name: '', description: '', cuisine: '', city: 'Երևան', district: '', address: '', phone: '',
      priceLevel: 2, openTime: '12:00', closeTime: '23:00', features: [], isActive: true, ownerEmail: '', image: null
    };
    const features = new Set(data.features);
    let imageFile = null;
    let removeImage = false;

    function input(id, label, value, attrs) {
      return h('div', { class: 'field' + (attrs && attrs.span ? ' span-2' : '') },
        h('label', { for: id, text: label }),
        h('input', Object.assign({ class: 'input', id: id, value: value || '' }, attrs && attrs.input)));
    }

    function hourSelect(id, value, from, to) {
      return h('select', { class: 'select', id: id },
        HOURS.slice(from, to).map(function (hr) { return h('option', { value: hr, text: hr, selected: hr === value }); }));
    }

    // Նկար
    const preview = h('div', { class: 'image-drop' });
    const fileInput = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', 'aria-label': 'Ընտրել նկար' });
    function renderPreview(src) {
      preview.replaceChildren();
      if (src) preview.appendChild(h('img', { src: src, alt: '' }));
      else preview.appendChild(h('div', null, TB.icon('image'), h('div', { text: 'Քաշեք նկարը այստեղ կամ սեղմեք՝ ընտրելու համար' }), h('small', { class: 'muted', text: 'JPEG, PNG կամ WebP, մինչև 3 ՄԲ' })));
      preview.appendChild(fileInput);
    }
    renderPreview(data.image);
    function takeFile(file) {
      if (!file) return;
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
        TB.toast('Նկարը պետք է լինի JPEG, PNG կամ WebP։', 'error');
        return;
      }
      if (file.size > 3 * 1024 * 1024) {
        TB.toast('Նկարը չպետք է գերազանցի 3 ՄԲ-ը։', 'error');
        return;
      }
      imageFile = file;
      removeImage = false;
      renderPreview(URL.createObjectURL(file));
    }
    fileInput.addEventListener('change', function () { takeFile(fileInput.files[0]); });
    preview.addEventListener('dragover', function (e) { e.preventDefault(); preview.classList.add('over'); });
    preview.addEventListener('dragleave', function () { preview.classList.remove('over'); });
    preview.addEventListener('drop', function (e) {
      e.preventDefault();
      preview.classList.remove('over');
      takeFile(e.dataTransfer.files[0]);
    });
    const removeImageBtn = !isNew && data.image ? h('button', {
      type: 'button', class: 'btn-link', text: 'Հեռացնել նկարը', style: { fontSize: '13px', justifySelf: 'start' },
      onClick: function () { imageFile = null; removeImage = true; renderPreview(null); }
    }) : null;

    // Հարմարություններ
    const featureChips = h('div', { class: 'chips' }, Object.keys(TB.FEATURES).map(function (f) {
      const btn = h('button', { type: 'button', class: 'chip', 'aria-pressed': String(features.has(f)) }, TB.icon(f), TB.FEATURES[f]);
      btn.addEventListener('click', function () {
        if (features.has(f)) features.delete(f); else features.add(f);
        btn.setAttribute('aria-pressed', String(features.has(f)));
      });
      return btn;
    }));

    const price = h('select', { class: 'select', id: 'rf-price' },
      [[1, '֏ Մատչելի'], [2, '֏֏ Միջին'], [3, '֏֏֏ Պրեմիում']].map(function (p) {
        return h('option', { value: String(p[0]), text: p[1], selected: p[0] === data.priceLevel });
      }));

    const activeSwitch = state.admin ? h('label', { class: 'switch' },
      h('input', { type: 'checkbox', id: 'rf-active', checked: data.isActive }), h('span', { class: 'track' }), 'Ակտիվ (երևում է հյուրերին)') : null;

    const errorBox = h('p', { class: 'form-error', role: 'alert' });

    const body = h('div', { class: 'form-grid' },
      h('div', { class: 'field span-2' }, h('span', { class: 'label', text: 'Նկար' }), preview, removeImageBtn),
      input('rf-name', 'Անուն', data.name, { span: true, input: { maxlength: '80', required: true } }),
      input('rf-cuisine', 'Խոհանոց', data.cuisine, { input: { maxlength: '40', placeholder: 'օր.՝ Հայկական' } }),
      h('div', { class: 'field' }, h('label', { for: 'rf-price', text: 'Գին' }), price),
      input('rf-city', 'Քաղաք', data.city, { input: { maxlength: '40' } }),
      input('rf-district', 'Թաղամաս', data.district, { input: { maxlength: '40' } }),
      input('rf-address', 'Հասցե', data.address, { input: { maxlength: '120' } }),
      input('rf-phone', 'Հեռախոս', data.phone, { input: { maxlength: '20', type: 'tel', placeholder: '+374 10 123456' } }),
      h('div', { class: 'field' }, h('label', { for: 'rf-open', text: 'Բացվում է' }), hourSelect('rf-open', data.openTime, 0, 24)),
      h('div', { class: 'field' }, h('label', { for: 'rf-close', text: 'Փակվում է' }), hourSelect('rf-close', data.closeTime, 1, 25)),
      h('div', { class: 'field span-2' }, h('label', { for: 'rf-desc', text: 'Նկարագրություն' }),
        h('textarea', { class: 'textarea', id: 'rf-desc', maxlength: '600', text: data.description })),
      h('div', { class: 'field span-2' }, h('span', { class: 'label', text: 'Հարմարություններ' }), featureChips),
      state.admin && !isNew ? input('rf-owner', 'Ռեստորանի տեր (էլ. փոստ)', data.ownerEmail, {
        span: true, input: { type: 'email', maxlength: '254', placeholder: 'Դատարկ՝ առանց տիրոջ' }
      }) : null,
      activeSwitch ? h('div', { class: 'span-2' }, activeSwitch) : null,
      h('div', { class: 'span-2' }, errorBox));

    function val(id) { return body.querySelector('#' + id).value; }

    async function save(close) {
      const payload = {
        name: val('rf-name').trim(),
        description: val('rf-desc').trim(),
        cuisine: val('rf-cuisine').trim(),
        city: val('rf-city').trim(),
        district: val('rf-district').trim(),
        address: val('rf-address').trim(),
        phone: val('rf-phone').trim(),
        priceLevel: Number(val('rf-price')),
        openTime: val('rf-open'),
        closeTime: val('rf-close'),
        features: Array.from(features)
      };
      if (state.admin) payload.isActive = body.querySelector('#rf-active').checked;
      if (payload.name.length < 2) {
        errorBox.textContent = 'Գրեք ռեստորանի անունը։';
        return;
      }
      if (parseInt(payload.closeTime, 10) <= parseInt(payload.openTime, 10)) {
        errorBox.textContent = 'Փակվելու ժամը պետք է լինի բացվելուց ուշ։';
        return;
      }
      errorBox.textContent = '';

      try {
        let saved = isNew
          ? (await TB.api('POST', '/api/restaurants', payload)).restaurant
          : (await TB.api('PATCH', '/api/restaurants/' + data.id, payload)).restaurant;
        if (imageFile) {
          saved = (await TB.api('PUT', '/api/restaurants/' + saved.id + '/image', imageFile, { raw: true, contentType: imageFile.type })).restaurant;
        } else if (removeImage) {
          saved = (await TB.api('DELETE', '/api/restaurants/' + saved.id + '/image')).restaurant;
        }
        const ownerInput = body.querySelector('#rf-owner');
        if (ownerInput && ownerInput.value.trim().toLowerCase() !== (data.ownerEmail || '').toLowerCase()) {
          await TB.api('PATCH', '/api/restaurants/' + saved.id + '/owner', { email: ownerInput.value.trim() });
        }
        TB.toast(isNew ? 'Ռեստորանն ավելացված է։ Հիմա ստեղծեք սրահի սխեման։' : 'Փոփոխությունները պահպանված են', 'success');
        close(saved);
      } catch (err) {
        errorBox.textContent = err.message;
      }
    }

    TB.modal({
      title: isNew ? 'Նոր ռեստորան' : data.name,
      body: body,
      wide: true,
      actions: [
        { text: 'Չեղարկել', value: null },
        { text: isNew ? 'Ավելացնել' : 'Պահպանել', class: 'btn-gold', onClick: save }
      ]
    }).then(async function (saved) {
      if (!saved) return;
      await loadRestaurants();
      if (isNew) {
        $('r-filter').value = String(saved.id);
        showTab('floor');
      } else {
        renderRestaurants();
      }
    });
  }

  // ================= Սրահի սխեմայի խմբագիր =================
  let newShape = 'round';

  function setPressed(group, shape) {
    group.querySelectorAll('button').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.dataset.shape === shape));
    });
  }

  $('new-shape').addEventListener('click', function (e) {
    const btn = e.target.closest('button');
    if (!btn) return;
    newShape = btn.dataset.shape;
    setPressed($('new-shape'), newShape);
  });

  function markDirty() {
    state.floorDirty = true;
    $('save-floor-btn').disabled = false;
    $('reset-floor-btn').disabled = false;
  }

  function showSelected(t) {
    const card = $('sel-card');
    card.hidden = !t;
    if (!t) return;
    $('sel-label').value = t.label;
    $('sel-seats').value = t.seats;
    setPressed($('sel-shape'), t.shape);
  }

  async function openFloor() {
    const panel = $('editor-floor');
    $('floor-error').textContent = '';
    let id = selectedRestaurantId();
    if (!id && state.restaurants.length) {
      id = state.restaurants[0].id;
      $('r-filter').value = String(id);
    }
    if (!id) {
      panel.replaceChildren(h('div', { class: 'empty' }, h('span', { class: 'ornament', text: '✦' }), h('p', { text: 'Ռեստորաններ չկան։' })));
      return;
    }

    let restaurant;
    try {
      restaurant = (await TB.api('GET', '/api/restaurants/' + id)).restaurant;
    } catch (err) {
      TB.toast(err.message, 'error');
      return;
    }
    state.floorRestaurant = restaurant;
    state.floorSnapshot = JSON.stringify(restaurant.tables);
    state.floorDirty = false;
    $('save-floor-btn').disabled = true;
    $('reset-floor-btn').disabled = true;
    showSelected(null);

    state.floor = TB.FloorPlan(panel, {
      mode: 'edit',
      tables: restaurant.tables,
      onChange: markDirty,
      onEditSelect: showSelected,
      onDeleteKey: function (t) { state.floor.remove(t._key); }
    });
  }

  $('add-table-btn').addEventListener('click', function () {
    if (!state.floor) return;
    const seats = Math.min(20, Math.max(1, Number($('new-seats').value) || 2));
    state.floor.add(seats, newShape);
  });

  $('sel-label').addEventListener('change', function () {
    const v = this.value.trim();
    if (v) state.floor.update(state.floor.selectedKey(), { label: v.slice(0, 10) });
  });
  $('sel-seats').addEventListener('change', function () {
    const n = Math.min(20, Math.max(1, Number(this.value) || 1));
    this.value = n;
    state.floor.update(state.floor.selectedKey(), { seats: n });
  });
  $('sel-shape').addEventListener('click', function (e) {
    const btn = e.target.closest('button');
    if (!btn) return;
    setPressed($('sel-shape'), btn.dataset.shape);
    state.floor.update(state.floor.selectedKey(), { shape: btn.dataset.shape });
  });
  $('sel-rotate').addEventListener('click', function () {
    const t = state.floor.getSelected();
    if (t) state.floor.update(t._key, { rotation: t.rotation === 90 ? 0 : 90 });
  });
  $('sel-delete').addEventListener('click', function () {
    state.floor.remove(state.floor.selectedKey());
  });

  $('reset-floor-btn').addEventListener('click', function () {
    state.floorDirty = false;
    openFloor();
  });

  $('save-floor-btn').addEventListener('click', async function () {
    const btn = this;
    btn.disabled = true;
    $('floor-error').textContent = '';
    try {
      await TB.api('PUT', '/api/restaurants/' + state.floorRestaurant.id + '/tables', { tables: state.floor.getTables() });
      state.floorDirty = false;
      TB.toast('Սրահի սխեման պահպանված է', 'success');
      await loadRestaurants();
      openFloor();
    } catch (err) {
      $('floor-error').textContent = err.message;
      btn.disabled = false;
    }
  });

  window.addEventListener('beforeunload', function (e) {
    if (state.floorDirty) {
      e.preventDefault();
      e.returnValue = '';
    }
  });

  // ================= Մեկնարկ =================
  async function init() {
    state.user = await TB.boot();
    if (!TB.isStaff(state.user)) {
      window.location.replace('/');
      return;
    }
    state.admin = state.user.role === 'admin';
    $('role-eyebrow').textContent = TB.ROLE_TEXT[state.user.role];

    try {
      await loadRestaurants();
    } catch (err) {
      TB.toast(err.message, 'error');
    }

    const fromHash = location.hash.slice(1);
    showTab(TABS.includes(fromHash) ? fromHash : 'stats');
    // Հղումներով կամ «Հետ» կոճակով hash-ը փոխվելիս
    window.addEventListener('hashchange', function () {
      const name = location.hash.slice(1);
      if (TABS.includes(name) && name !== state.tab) showTab(name);
    });
    // Տառատեսակները բեռնվելուց հետո ներդիրների չափերը փոխվում են
    if (document.fonts) document.fonts.ready.then(moveInk);
  }

  init();
})();
