// «Իմ ամրագրումները»՝ օգտատիրոջ ամրագրումների պատմությունը ֆիլտրերով, փոփոխում և չեղարկում

(function () {
  'use strict';

  const h = TB.h;
  const $ = function (id) { return document.getElementById(id); };
  let requestId = 0;

  function hasFilters() {
    return Boolean($('m-search').value.trim() || $('m-date').value || $('m-status').value);
  }

  function card(b, i) {
    const meta = h('div', { class: 'meta' },
      h('span', null, TB.icon('calendar'), TB.weekday(b.date) + ', ' + TB.formatDate(b.date, true)),
      h('span', null, TB.icon('clock'), b.time),
      h('span', null, TB.icon('users'), b.guests + ' հյուր'),
      h('span', null, TB.icon('table'), 'Սեղան ' + b.table));

    const actions = h('div', { class: 'actions' },
      b.canEdit ? h('a', { class: 'btn btn-xs', href: '/restaurants/' + b.restaurant.id + '?edit=' + b.id, text: 'Փոխել' }) : null,
      b.canCancel ? h('button', {
        type: 'button', class: 'btn btn-xs btn-danger', text: 'Չեղարկել',
        onClick: function () { cancel(b); }
      }) : null);

    return h('article', { class: 'booking-card', style: { animationDelay: Math.min(i, 10) * 0.05 + 's' } },
      h('a', { href: '/restaurants/' + b.restaurant.id, 'aria-label': b.restaurant.name }, TB.cover(b.restaurant)),
      h('div', null,
        h('h3', null, h('a', { href: '/restaurants/' + b.restaurant.id, text: b.restaurant.name })),
        meta,
        h('div', { class: 'muted', style: { fontSize: '13px', marginTop: '6px' }, text: b.name + ' · ' + b.phone })),
      h('div', { class: 'side' }, TB.statusBadge(b.status), actions));
  }

  async function cancel(b) {
    const ok = await TB.confirm('Չեղարկե՞լ ամրագրումը',
      b.restaurant.name + ' · ' + TB.formatDate(b.date) + ', ' + b.time + ' · սեղան ' + b.table + '։', 'Չեղարկել', true);
    if (!ok) return;
    try {
      await TB.api('POST', '/api/bookings/' + b.id + '/cancel');
      TB.toast('Ամրագրումը չեղարկված է', 'success');
    } catch (err) {
      TB.toast(err.message, 'error');
    }
    load();
  }

  async function load() {
    const p = new URLSearchParams({ scope: 'mine' });
    const q = $('m-search').value.trim();
    if (q) p.set('q', q);
    if ($('m-date').value) p.set('date', $('m-date').value);
    if ($('m-status').value) p.set('status', $('m-status').value);

    const id = ++requestId;
    let data;
    try {
      data = await TB.api('GET', '/api/bookings?' + p.toString());
    } catch (err) {
      if (id !== requestId) return;
      if (err.status === 401) window.location.replace('/login?next=/my');
      TB.toast(err.message, 'error');
      return;
    }
    if (id !== requestId) return;

    const list = $('m-list');
    list.replaceChildren();
    if (!data.bookings.length) {
      list.appendChild(h('div', { class: 'empty' },
        h('span', { class: 'ornament', text: '✦' }),
        h('h3', { text: hasFilters() ? 'Ոչինչ չգտնվեց' : 'Դեռ ամրագրումներ չունեք' }),
        h('p', { text: hasFilters() ? 'Փորձեք փոխել ֆիլտրերը։' : 'Ընտրեք ռեստորան և ամրագրեք ձեր առաջին սեղանը։' }),
        hasFilters() ? null : h('a', { class: 'btn btn-gold btn-sm', href: '/#restaurants', text: 'Դիտել ռեստորանները' })));
    }
    data.bookings.forEach(function (b, i) { list.appendChild(card(b, i)); });

    const c = data.counts;
    $('m-stats').textContent = 'Ընդամենը՝ ' + c.total + ' · Սպասում է՝ ' + c.pending + ' · Հաստատված՝ ' + c.confirmed +
      ' · Մերժված՝ ' + c.rejected + ' · Չեղարկված՝ ' + c.cancelled + (hasFilters() ? ' · Գտնվել է՝ ' + data.bookings.length : '');
  }

  let timer = null;
  $('m-search').addEventListener('input', function () {
    clearTimeout(timer);
    timer = setTimeout(load, 300);
  });
  $('m-date').addEventListener('change', load);
  $('m-status').addEventListener('change', load);
  $('m-clear').addEventListener('click', function () {
    $('m-search').value = '';
    $('m-date').value = '';
    $('m-status').value = '';
    load();
  });

  TB.boot().then(function (user) {
    if (!user) {
      window.location.replace('/login?next=/my');
      return;
    }
    load();
  });
})();
