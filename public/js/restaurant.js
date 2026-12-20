// Ռեստորանի էջ՝ տվյալներ և ամրագրում քայլերով (օր → հյուրեր/ժամ → սեղան սխեմայում → կոնտակտ)։
// Երեք ռեժիմ՝
//   new   — սովորական նոր ամրագրում
//   edit  — ?edit=ID՝ գոյություն ունեցող ամրագրման փոփոխություն
//   staff — ?staff=1՝ ադմինիստրատորը/տերը ամրագրում է հյուրի անունից (անմիջապես հաստատված)

(function () {
  'use strict';

  const h = TB.h;
  const $ = function (id) { return document.getElementById(id); };

  const match = location.pathname.match(/^\/restaurants\/(\d+)\/?$/);
  const restaurantId = match ? Number(match[1]) : 0;
  const query = new URLSearchParams(location.search);

  const state = {
    user: null,
    restaurant: null,
    mode: 'new',
    editing: null,
    date: TB.todayString(),
    time: '',
    guests: 2,
    tableId: null,
    slots: {},
    busy: [],
    availability: 'waiting', // waiting, loading, ready, error
    request: 0
  };

  let floor = null;

  // ---------- Hero ----------
  function renderHero(r) {
    document.title = r.name + ' — TableBook';
    $('r-media').replaceChildren(TB.cover(r, 'r-cover-hero'));
    $('r-media').firstChild.style.position = 'absolute';
    $('r-media').firstChild.style.inset = '0';

    $('r-name').replaceChildren(document.createTextNode(r.name));
    const eyebrow = h('span', { class: 'eyebrow fade-up', style: { '--delay': '0.1s' } },
      (r.cuisine || 'Ռեստորան') + ' · ', TB.priceTag(r.priceLevel));
    $('r-name').before(h('div', { style: { marginTop: '18px' } }, eyebrow));

    const facts = $('r-facts');
    const place = [r.address, r.district, r.city].filter(Boolean).join(', ');
    if (place) facts.appendChild(h('span', null, TB.icon('pin'), place));
    facts.appendChild(h('span', null, TB.icon('clock'), TB.hoursText(r)));
    if (r.phone) facts.appendChild(h('span', null, TB.icon('phone'), h('a', { href: 'tel:' + r.phone.replace(/[^\d+]/g, ''), text: r.phone })));
    facts.appendChild(h('span', null, TB.icon('table'), r.tables.length + ' սեղան'));
    facts.classList.add('fade-up');

    $('r-desc').textContent = r.description;
    const features = $('r-features');
    r.features.forEach(function (f) {
      features.appendChild(h('span', { class: 'chip', style: { cursor: 'default' } }, TB.icon(f), TB.FEATURES[f]));
    });
    $('s-name').textContent = r.name;
  }

  // ---------- Օր ----------
  function renderDates() {
    const strip = $('date-strip');
    strip.replaceChildren();
    const days = [];
    for (let i = 0; i < 14; i++) days.push(TB.todayString(i));
    if (!days.includes(state.date)) days.unshift(state.date);

    days.forEach(function (d) {
      const offset = Math.round((TB.parseDate(d) - TB.parseDate(TB.todayString())) / 86400000);
      const top = offset === 0 ? 'Այսօր' : offset === 1 ? 'Վաղը' : TB.weekday(d);
      strip.appendChild(h('button', {
        type: 'button', class: 'date-pill', 'aria-pressed': String(d === state.date),
        'aria-label': TB.formatDate(d, true),
        onClick: function () { setDate(d); }
      }, h('small', { text: top }), h('strong', { text: String(TB.parseDate(d).getDate()) }),
      h('small', { text: TB.formatDate(d).split(' ')[1].slice(0, 3) })));
    });

    // Այլ օր՝ օրացույցից
    const other = h('input', { type: 'date', 'aria-label': 'Ընտրել այլ օր' });
    if (!(state.mode !== 'new' && isStaff())) other.min = TB.todayString();
    other.addEventListener('change', function () { if (other.value) setDate(other.value); });
    strip.appendChild(h('label', { class: 'date-pill other' }, h('small', { text: 'Այլ' }), TB.icon('calendar'), other));

    const active = strip.querySelector('[aria-pressed="true"]');
    if (active) active.scrollIntoView({ block: 'nearest', inline: 'center' });
  }

  function setDate(d) {
    state.date = d;
    state.tableId = null;
    renderDates();
    loadAvailability();
  }

  // ---------- Հյուրեր ----------
  function setGuests(n) {
    state.guests = Math.min(20, Math.max(1, n));
    $('g-value').textContent = state.guests;
    loadAvailability();
  }

  // ---------- Ժամ ----------
  function renderTimes() {
    const grid = $('time-grid');
    grid.replaceChildren();
    state.restaurant.slots.forEach(function (time) {
      const free = state.slots[time];
      const isOwn = state.editing && state.editing.date === state.date && state.editing.time === time;
      const disabled = state.availability === 'ready' && free === 0 && !isOwn;
      grid.appendChild(h('button', {
        type: 'button', class: 'chip', 'aria-pressed': String(time === state.time), disabled: disabled,
        onClick: function () {
          state.time = time;
          state.tableId = null;
          loadAvailability();
        }
      }, h('strong', { text: time }),
      h('small', { text: state.availability !== 'ready' ? '…' : disabled ? 'զբաղված' : free + ' ազատ' })));
    });
  }

  // ---------- Սեղաններ ----------
  function tableState(t) {
    if (!state.time || state.availability !== 'ready') return 'waiting';
    if (state.busy.includes(t.id)) return 'busy';
    if (state.guests > t.seats) return 'small';
    return 'free';
  }

  function renderTables() {
    // Եթե ընտրված սեղանն այլևս հասանելի չէ, ընտրությունը չեղարկում ենք
    if (state.tableId !== null && (state.availability === 'ready' || !state.time)) {
      const t = state.restaurant.tables.find(function (x) { return x.id === state.tableId; });
      if (!t || tableState(t) !== 'free') state.tableId = null;
    }
    floor.setSelected(state.tableId);
    floor.setStates(tableState);

    const hint = $('floor-hint');
    if (!state.time) hint.textContent = 'Նախ ընտրեք օրը և ժամը, որ տեսնեք ազատ սեղանները։';
    else if (state.availability === 'loading') hint.textContent = 'Ստուգում ենք ազատ սեղանները…';
    else if (state.availability === 'error') hint.textContent = 'Չհաջողվեց ստուգել ազատ սեղանները, փորձեք նորից։';
    else if (state.tableId) hint.textContent = 'Հիանալի ընտրություն։';
    else hint.textContent = 'Սեղմեք ազատ սեղանի վրա սխեմայում։';
  }

  async function loadAvailability() {
    const id = ++state.request;
    state.availability = 'loading';
    renderTimes();
    renderTables();
    renderSummary();

    const p = new URLSearchParams({ date: state.date, guests: String(state.guests) });
    if (state.time) p.set('time', state.time);
    if (state.editing) p.set('except', state.editing.id);
    try {
      const data = await TB.api('GET', '/api/restaurants/' + restaurantId + '/availability?' + p.toString());
      if (id !== state.request) return;
      state.slots = data.slots;
      state.busy = data.busy;
      state.availability = 'ready';
      // Ընտրված ժամն այլևս ազատ չէ (կամ անցել է)
      const isOwn = state.editing && state.editing.date === state.date && state.editing.time === state.time;
      if (state.time && !state.slots[state.time] && !isOwn) state.time = '';
    } catch (err) {
      if (id !== state.request) return;
      state.availability = 'error';
    }
    renderTimes();
    renderTables();
    renderSummary();
  }

  // ---------- Ամփոփում ----------
  function summaryValue(id, value) {
    const el = $(id);
    el.textContent = value || 'ընտրված չէ';
    el.classList.toggle('placeholder', !value);
  }

  function renderSummary() {
    summaryValue('s-date', TB.weekday(state.date) + ', ' + TB.formatDate(state.date, true));
    summaryValue('s-time', state.time);
    summaryValue('s-guests', state.guests + ' հյուր');
    const t = state.restaurant && state.restaurant.tables.find(function (x) { return x.id === state.tableId; });
    summaryValue('s-table', t ? t.label + ' · ' + t.seats + ' տեղ' : '');
  }

  // ---------- Ուղարկում ----------
  function validate() {
    const name = $('c-name').value.trim();
    const phone = $('c-phone').value.trim();
    const digits = phone.replace(/\D/g, '').length;
    if (!state.time) return 'Ընտրեք ժամը։';
    if (!state.tableId) return 'Ընտրեք սեղանը սխեմայում։';
    if (name.length < 2) return state.mode === 'staff' ? 'Գրեք հյուրի անունը։' : 'Գրեք ձեր անունը։';
    if (!/^[+0-9\s()-]+$/.test(phone) || digits < 8 || digits > 15) {
      return 'Գրեք ճիշտ հեռախոսահամար (օրինակ՝ +374 91 123456)։';
    }
    return '';
  }

  async function submit() {
    const errorEl = $('form-error');
    if (!state.user) {
      window.location.href = '/login?next=' + encodeURIComponent(location.pathname + location.search);
      return;
    }
    const error = validate();
    if (error) {
      errorEl.textContent = '';
      void errorEl.offsetWidth; // որ «թափահարման» անիմացիան նորից խաղա
      errorEl.textContent = error;
      return;
    }
    errorEl.textContent = '';

    const payload = {
      restaurantId: restaurantId,
      tableId: state.tableId,
      name: $('c-name').value.trim(),
      phone: $('c-phone').value.trim(),
      date: state.date,
      time: state.time,
      guests: state.guests
    };

    const btn = $('submit-btn');
    const label = btn.textContent;
    btn.disabled = true;
    btn.replaceChildren(h('span', { class: 'spinner' }), 'Պահպանում ենք…');
    try {
      let booking;
      if (state.mode === 'edit') {
        booking = (await TB.api('PATCH', '/api/bookings/' + state.editing.id, payload)).booking;
      } else {
        if (state.mode === 'staff') payload.staff = true;
        booking = (await TB.api('POST', '/api/bookings', payload)).booking;
      }
      await showSuccess(booking);
    } catch (err) {
      errorEl.textContent = err.message;
      if (err.status === 409) loadAvailability();
    } finally {
      btn.disabled = false;
      btn.textContent = label;
    }
  }

  async function showSuccess(b) {
    const mark = document.createElement('template');
    mark.innerHTML = '<svg class="success-mark" viewBox="0 0 76 76" aria-hidden="true"><circle cx="38" cy="38" r="36"/><path d="M24 39l10 10 19-21"/></svg>';

    const title = state.mode === 'edit' ? 'Փոփոխությունները պահպանված են'
      : state.mode === 'staff' ? 'Ամրագրումն ավելացված է' : 'Շնորհակալություն';
    const text = b.status === 'confirmed'
      ? 'Ամրագրումը հաստատված է։'
      : 'Ամրագրումն ընդունված է և սպասում է ռեստորանի հաստատմանը։';

    const body = h('div', { style: { textAlign: 'center' } },
      mark.content.firstChild,
      h('p', { text: text, style: { marginBottom: '14px' } }),
      h('p', { class: 'muted' },
        b.restaurant.name + ' · ' + TB.formatDate(b.date, true) + ' · ' + b.time + ' · սեղան ' + b.table + ' · ' + b.guests + ' հյուր'));

    const back = state.mode === 'staff' || (state.mode === 'edit' && !state.editing.mine) ? '/admin' : '/my';
    const choice = await TB.modal({
      title: title,
      body: body,
      actions: [
        { text: 'Փակել', value: 'stay' },
        { text: back === '/admin' ? 'Վահանակ' : 'Իմ ամրագրումները', class: 'btn-gold', value: 'go' }
      ]
    });
    if (choice === 'go' || state.mode === 'edit') {
      window.location.href = back;
      return;
    }
    // Նոր ամրագրման համար մաքրում ենք սեղանը և թարմացնում տվյալները
    state.tableId = null;
    if (state.mode === 'staff') {
      $('c-name').value = '';
      $('c-phone').value = '';
    }
    loadAvailability();
    loadMyBookings();
  }

  // ---------- Իմ ամրագրումները այս ռեստորանում ----------
  async function loadMyBookings() {
    const box = $('my-here');
    box.replaceChildren();
    if (!state.user || state.mode !== 'new') return;
    try {
      const data = await TB.api('GET', '/api/bookings?scope=mine&restaurant=' + restaurantId + '&from=' + TB.todayString());
      const upcoming = data.bookings.filter(function (b) { return b.status !== 'cancelled'; }).slice(0, 3);
      if (!upcoming.length) return;
      box.appendChild(h('span', { class: 'label', text: 'Ձեր ամրագրումներն այստեղ' }));
      upcoming.forEach(function (b) {
        box.appendChild(h('div', { class: 'notice' + (b.status === 'confirmed' ? ' success' : b.status === 'rejected' ? ' error' : ''), style: { marginTop: '10px' } },
          h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '10px', alignItems: 'center' } },
            h('span', { text: TB.formatDate(b.date) + ', ' + b.time + ' · սեղան ' + b.table }),
            TB.statusBadge(b.status))));
      });
    } catch (e) { /* ոչ կարևոր բաժին */ }
  }

  // ---------- Ռեժիմներ ----------
  function isStaff() {
    return Boolean(state.restaurant && state.restaurant.canManage);
  }

  async function findEditing(id) {
    const scopes = ['mine'];
    if (TB.isStaff(state.user)) scopes.push('managed');
    for (const scope of scopes) {
      try {
        const data = await TB.api('GET', '/api/bookings?scope=' + scope + '&restaurant=' + restaurantId);
        const b = data.bookings.find(function (x) { return x.id === id; });
        if (b) return b;
      } catch (e) { /* շարունակում ենք */ }
    }
    return null;
  }

  function showModeNotice(text, kind) {
    const n = $('mode-notice');
    n.className = 'notice' + (kind ? ' ' + kind : '');
    n.textContent = text;
    n.hidden = false;
  }

  async function setupMode() {
    const editId = Number(query.get('edit'));
    if (state.user && editId) {
      const b = await findEditing(editId);
      if (b && b.canEdit) {
        state.mode = 'edit';
        state.editing = b;
        state.date = b.date;
        state.time = b.time;
        state.guests = b.guests;
        state.tableId = b.tableId;
        $('c-name').value = b.name;
        $('c-phone').value = b.phone;
        $('submit-btn').textContent = 'Պահպանել փոփոխությունները';
        $('cancel-edit').hidden = false;
        $('s-hint').textContent = b.canManage
          ? 'Փոփոխությունը չի փոխի ամրագրման կարգավիճակը։'
          : 'Փոփոխելուց հետո ամրագրումը նորից կսպասի ռեստորանի հաստատմանը։';
        showModeNotice('Դուք փոխում եք ամրագրումը՝ ' + TB.formatDate(b.date, true) + ', ' + b.time + ', սեղան ' + b.table + '։');
        return;
      }
      showModeNotice('Այս ամրագրումը հնարավոր չէ փոխել։', 'error');
    }

    if (query.get('staff') === '1' && isStaff()) {
      state.mode = 'staff';
      $('contact-title').textContent = 'Հյուրի տվյալներ';
      $('submit-btn').textContent = 'Ավելացնել ամրագրումը';
      $('s-hint').textContent = 'Աշխատակցի ավելացրած ամրագրումը անմիջապես հաստատվում է։';
      showModeNotice('Դուք ամրագրում եք հյուրի անունից (օրինակ՝ հեռախոսազանգով)։');
      return;
    }

    // Նոր ամրագրում․ անունն ու հեռախոսը՝ պրոֆիլից
    if (state.user) {
      $('c-name').value = state.user.firstName + ' ' + state.user.lastName;
      $('c-phone').value = state.user.telephone;
    }
  }

  function applyQueryDefaults() {
    const d = query.get('date');
    if (d && /^\d{4}-\d{2}-\d{2}$/.test(d) && d >= TB.todayString()) state.date = d;
    const t = query.get('time');
    if (t && state.restaurant.slots.includes(t)) state.time = t;
    const g = Number(query.get('guests'));
    if (Number.isInteger(g) && g >= 1 && g <= 20) state.guests = g;
  }

  // ---------- Մեկնարկ ----------
  async function init() {
    state.user = await TB.boot();

    let data;
    try {
      data = await TB.api('GET', '/api/restaurants/' + restaurantId);
    } catch (err) {
      $('main').replaceChildren(h('div', { class: 'container page' },
        h('div', { class: 'empty' },
          h('span', { class: 'ornament', text: '✦' }),
          h('h3', { text: 'Ռեստորանը չի գտնվել' }),
          h('p', { text: err.status === 404 ? 'Հնարավոր է՝ այն այլևս ամրագրումներ չի ընդունում։' : err.message }),
          h('a', { class: 'btn btn-sm', href: '/#restaurants', text: 'Բոլոր ռեստորանները' }))));
      return;
    }
    state.restaurant = data.restaurant;
    renderHero(state.restaurant);

    applyQueryDefaults();
    await setupMode();

    if (!state.user) {
      $('login-notice').hidden = false;
      $('contact-fields').hidden = true;
      $('login-link').href = '/login?next=' + encodeURIComponent(location.pathname + location.search);
      $('submit-btn').textContent = 'Մուտք գործել և ամրագրել';
    }
    if (state.mode === 'edit' && state.editing && !state.editing.mine) {
      $('back-link').href = '/admin';
    }

    floor = TB.FloorPlan($('floor'), {
      mode: 'view',
      tables: state.restaurant.tables,
      onSelect: function (t) {
        state.tableId = t ? t.id : null;
        $('form-error').textContent = '';
        renderTables();
        renderSummary();
      }
    });

    $('g-value').textContent = state.guests;
    $('g-minus').addEventListener('click', function () { setGuests(state.guests - 1); });
    $('g-plus').addEventListener('click', function () { setGuests(state.guests + 1); });
    $('submit-btn').addEventListener('click', submit);
    $('cancel-edit').addEventListener('click', function () {
      window.location.href = state.editing && !state.editing.mine ? '/admin' : '/my';
    });

    renderDates();
    loadAvailability();
    loadMyBookings();
    TB.reveal();
  }

  init();
})();
