// TableBook — ընդհանուր օգնականներ բոլոր էջերի համար՝
// սերվերի հարցումներ, թեմա, վերնագիր/ներքևի մաս, toast, մոդալ, scroll-reveal, պատկերակներ։
// Օգտատիրոջ տվյալները էջում միշտ գրվում են textContent-ով (ոչ innerHTML), որ HTML չմեկնաբանվի։

(function () {
  'use strict';

  // ---------- Թեմա ----------
  // Թեման կիրառվում է <head>-ի փոքր սկրիպտով դեռ էջի նկարվելուց առաջ, այստեղ միայն փոխում ենք
  function getTheme() {
    return document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
  }

  function setTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    try { localStorage.setItem('tb-theme', theme); } catch (e) { /* մասնավոր ռեժիմ */ }
    document.querySelectorAll('.theme-toggle').forEach(updateThemeButton);
  }

  function updateThemeButton(btn) {
    const light = getTheme() === 'light';
    btn.replaceChildren(icon(light ? 'moon' : 'sun'));
    btn.setAttribute('aria-label', light ? 'Միացնել մուգ թեման' : 'Միացնել բաց թեման');
    btn.title = btn.getAttribute('aria-label');
  }

  function themeButton() {
    const btn = h('button', { type: 'button', class: 'icon-btn theme-toggle' });
    updateThemeButton(btn);
    btn.addEventListener('click', function () { setTheme(getTheme() === 'light' ? 'dark' : 'light'); });
    return btn;
  }

  // ---------- DOM օգնական ----------
  // h('a', { class: 'x', href: '/', text: 'Տեքստ', onClick: fn }, child1, child2)
  function h(tag, attrs) {
    const el = document.createElement(tag);
    const props = attrs || {};
    Object.keys(props).forEach(function (key) {
      const value = props[key];
      if (value === undefined || value === null || value === false) return;
      if (key === 'text') el.textContent = value;
      else if (key === 'class') el.className = value;
      else if (key === 'style' && typeof value === 'object') {
        // CSS փոփոխականները (--x) դրվում են միայն setProperty-ով
        Object.keys(value).forEach(function (prop) {
          if (prop.startsWith('--')) el.style.setProperty(prop, value[prop]);
          else el.style[prop] = value[prop];
        });
      }
      else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2).toLowerCase(), value);
      else if (key === 'dataset') Object.assign(el.dataset, value);
      else if (value === true) el.setAttribute(key, '');
      else el.setAttribute(key, value);
    });
    for (let i = 2; i < arguments.length; i++) append(el, arguments[i]);
    return el;
  }

  function append(el, child) {
    if (child === null || child === undefined || child === false) return;
    if (Array.isArray(child)) child.forEach(function (c) { append(el, c); });
    else if (child instanceof Node) el.appendChild(child);
    else el.appendChild(document.createTextNode(String(child)));
  }

  // ---------- Պատկերակներ (հաստատուն SVG-ներ) ----------
  const ICONS = {
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
    filter: '<path d="M4 6h16M7 12h10M10 18h4"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
    alert: '<path d="M12 3l10 18H2L12 3z"/><path d="M12 10v5M12 18v.5"/>',
    pin: '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.8c1.8.7 3 2.4 3.5 5.2"/>',
    phone: '<path d="M5 3.5h3.5l1.8 4.5-2.3 1.4a11 11 0 0 0 6.6 6.6l1.4-2.3 4.5 1.8V19a2 2 0 0 1-2 2A16.5 16.5 0 0 1 3 5.5a2 2 0 0 1 2-2z"/>',
    table: '<ellipse cx="12" cy="9" rx="9" ry="3.5"/><path d="M12 12.5V20M8 20h8"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/>',
    trash: '<path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13"/>',
    arrowLeft: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
    arrowRight: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4.2 4.2-6.5 8-6.5s7 2.3 8 6.5"/>',
    book: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3V4z"/><path d="M5 17a3 3 0 0 1 3-3h11"/>',
    dashboard: '<rect x="3.5" y="3.5" width="7" height="9" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="5" rx="1.5"/><rect x="13.5" y="11.5" width="7" height="9" rx="1.5"/><rect x="3.5" y="15.5" width="7" height="5" rx="1.5"/>',
    logout: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3"/><path d="M10 16l-4-4 4-4M6 12h10"/>',
    image: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M20.5 16l-5-5-9 8.5"/>',
    star: '<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8L3.5 9.7l5.9-.8L12 3.5z"/>',
    terrace: '<path d="M12 3c-5 0-9 3.5-9 7h18c0-3.5-4-7-9-7zM12 10v11M8 21h8"/>',
    wifi: '<path d="M2.5 9a14 14 0 0 1 19 0M5.5 12.5a9.5 9.5 0 0 1 13 0M8.5 16a5 5 0 0 1 7 0"/><circle cx="12" cy="19.2" r=".8"/>',
    parking: '<rect x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="M9.5 17V7.5h3.5a3 3 0 0 1 0 6H9.5"/>',
    kids: '<circle cx="12" cy="6" r="2.5"/><path d="M12 9.5v5M8 12l4-1.5 4 1.5M9.5 21l2.5-6.5 2.5 6.5"/>',
    live_music: '<path d="M9 18V5l11-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
    vegan: '<path d="M5 19C5 10 11 5 20 4c-1 9-6 15-15 15z"/><path d="M5 19c3-4 6-7 10-9"/>'
  };

  function icon(name) {
    const tpl = document.createElement('template');
    tpl.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[name] || '') + '</svg>';
    return tpl.content.firstChild;
  }

  // ---------- Բառարաններ ----------
  const FEATURES = {
    terrace: 'Տեռաս',
    wifi: 'Wi‑Fi',
    parking: 'Կայանատեղի',
    kids: 'Երեխաների համար',
    live_music: 'Կենդանի երաժշտություն',
    vegan: 'Վեգան մենյու'
  };

  const STATUS_TEXT = {
    pending: 'Սպասում է',
    confirmed: 'Հաստատված',
    rejected: 'Մերժված',
    cancelled: 'Չեղարկված'
  };

  const ROLE_TEXT = { admin: 'Ադմինիստրատոր', owner: 'Ռեստորանի տեր', user: 'Հյուր' };

  const WEEKDAYS = ['Կիր', 'Երկ', 'Երք', 'Չրք', 'Հնգ', 'Ուրբ', 'Շբթ'];
  const MONTHS = ['հունվարի', 'փետրվարի', 'մարտի', 'ապրիլի', 'մայիսի', 'հունիսի',
    'հուլիսի', 'օգոստոսի', 'սեպտեմբերի', 'հոկտեմբերի', 'նոյեմբերի', 'դեկտեմբերի'];

  // ---------- Ամսաթվեր ----------
  function pad2(n) { return String(n).padStart(2, '0'); }

  function toDateString(d) {
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function todayString(offset) {
    const d = new Date();
    if (offset) d.setDate(d.getDate() + offset);
    return toDateString(d);
  }

  function parseDate(value) {
    const p = value.split('-').map(Number);
    return new Date(p[0], p[1] - 1, p[2]);
  }

  // «2026-12-20» → «20 դեկտեմբերի»
  function formatDate(value, withYear) {
    const d = parseDate(value);
    return d.getDate() + ' ' + MONTHS[d.getMonth()] + (withYear ? ' ' + d.getFullYear() : '');
  }

  function weekday(value) { return WEEKDAYS[parseDate(value).getDay()]; }

  function isPast(date, time) {
    const now = new Date();
    const nowTime = pad2(now.getHours()) + ':' + pad2(now.getMinutes());
    const today = toDateString(now);
    return date < today || (date === today && time <= nowTime);
  }

  // ---------- Սերվերի հարցումներ ----------
  // Սխալի դեպքում «նետում է» Error՝ սերվերի հայերեն հաղորդագրությամբ (err.status-ով)
  async function api(method, url, body, options) {
    const opts = { method: method, credentials: 'same-origin', cache: 'no-store', headers: {} };
    if (options && options.raw) {
      opts.headers['Content-Type'] = options.contentType;
      opts.body = body;
    } else if (method !== 'GET') {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body || {});
    }

    let response;
    try {
      response = await fetch(url, opts);
    } catch (e) {
      throw new Error('Սերվերի հետ կապ չկա, փորձեք նորից։');
    }

    let data = {};
    try { data = await response.json(); } catch (e) { data = {}; }

    if (!response.ok) {
      const errors = data.errors || {};
      const message = errors.form || Object.values(errors)[0] || 'Սերվերի սխալ, փորձեք մի փոքր ուշ։';
      const error = new Error(message);
      error.status = response.status;
      error.errors = errors;
      throw error;
    }
    return data;
  }

  // ---------- Օգտատեր ----------
  let currentUser = null;
  let userPromise = null;

  function loadUser(force) {
    if (!userPromise || force) {
      userPromise = api('GET', '/api/me').then(function (data) {
        currentUser = data.loggedIn && data.user ? data.user : null;
        return currentUser;
      }).catch(function () {
        currentUser = null;
        return null;
      });
    }
    return userPromise;
  }

  function isStaff(user) { return Boolean(user) && (user.role === 'admin' || user.role === 'owner'); }

  function initials(user) {
    const first = Array.from(user.firstName || '')[0] || '';
    const last = Array.from(user.lastName || '')[0] || '';
    return (first + last).toLocaleUpperCase('hy');
  }

  async function logout() {
    try {
      await api('POST', '/api/logout');
      window.location.replace('/');
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  // ---------- Վերնագիր և ներքևի մաս ----------
  function logo() {
    return h('a', { class: 'logo', href: '/', 'aria-label': 'TableBook — գլխավոր էջ' },
      h('span', { class: 'logo-mark', text: 'T' }),
      h('span', null, 'Table', h('span', { class: 'light', text: 'Book' })));
  }

  function renderHeader(user) {
    const header = document.getElementById('site-header');
    if (!header) return;
    header.className = 'site-header';
    const path = location.pathname;

    function link(href, text, extra) {
      const active = href === path;
      return h('a', { class: 'nav-link' + (active ? ' active' : '') + (extra ? ' ' + extra : ''), href: href, text: text });
    }

    const nav = h('nav', { class: 'nav', 'aria-label': 'Գլխավոր ընտրացանկ' },
      link('/#restaurants', 'Ռեստորաններ'),
      user ? link('/my', 'Իմ ամրագրումները') : null,
      isStaff(user) ? link('/admin', 'Վահանակ') : null);

    const actions = h('div', { class: 'header-actions' }, themeButton());

    if (user) {
      const panel = h('div', { class: 'menu-panel', role: 'menu' },
        h('div', { class: 'menu-head' },
          h('strong', { text: user.firstName + ' ' + user.lastName }),
          h('span', { text: user.email }),
          h('div', null, h('span', { class: 'role-badge', text: ROLE_TEXT[user.role] || '' }))),
        h('a', { class: 'menu-item', href: '/profile', role: 'menuitem' }, icon('user'), 'Իմ պրոֆիլը'),
        h('a', { class: 'menu-item', href: '/my', role: 'menuitem' }, icon('book'), 'Իմ ամրագրումները'),
        isStaff(user) ? h('a', { class: 'menu-item', href: '/admin', role: 'menuitem' }, icon('dashboard'), 'Կառավարման վահանակ') : null,
        h('button', { class: 'menu-item', type: 'button', role: 'menuitem', onClick: logout }, icon('logout'), 'Դուրս գալ'));

      const avatarBtn = h('button', {
        class: 'avatar', type: 'button', 'aria-haspopup': 'menu', 'aria-expanded': 'false',
        'aria-label': 'Հաշվի ընտրացանկ՝ ' + user.firstName + ' ' + user.lastName, text: initials(user)
      });
      const menu = h('div', { class: 'menu' }, avatarBtn, panel);

      avatarBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        const open = !menu.classList.contains('open');
        menu.classList.toggle('open', open);
        avatarBtn.setAttribute('aria-expanded', String(open));
      });
      document.addEventListener('click', function (e) {
        if (!menu.contains(e.target)) {
          menu.classList.remove('open');
          avatarBtn.setAttribute('aria-expanded', 'false');
        }
      });
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && menu.classList.contains('open')) {
          menu.classList.remove('open');
          avatarBtn.setAttribute('aria-expanded', 'false');
          avatarBtn.focus();
        }
      });
      actions.appendChild(menu);
    } else {
      actions.append(
        h('a', { class: 'nav-link hide-sm', href: '/login', text: 'Մուտք' }),
        h('a', { class: 'btn btn-sm', href: '/register', text: 'Գրանցվել' }));
    }

    header.replaceChildren(h('div', { class: 'container' }, logo(), nav, actions));
  }

  function renderFooter() {
    const footer = document.getElementById('site-footer');
    if (!footer) return;
    footer.className = 'site-footer';
    footer.replaceChildren(h('div', { class: 'container' },
      logo(),
      h('span', { text: 'Սեղանի ամրագրում՝ նրբաճաշակ ռեստորաններում' }),
      h('span', { text: '© ' + new Date().getFullYear() + ' TableBook' })));
  }

  // Ոլորելիս վերնագիրը ստանում է կիսաթափանցիկ ֆոն
  function watchScroll() {
    const header = document.getElementById('site-header');
    if (!header) return;
    const update = function () { header.classList.toggle('scrolled', window.scrollY > 12); };
    update();
    window.addEventListener('scroll', update, { passive: true });
  }

  // ---------- Toast ----------
  function toast(message, type) {
    let box = document.querySelector('.toasts');
    if (!box) {
      box = h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' });
      document.body.appendChild(box);
    }
    const kind = type || 'info';
    const item = h('div', { class: 'toast ' + kind },
      icon(kind === 'success' ? 'check' : kind === 'error' ? 'alert' : 'info'),
      h('span', { text: message }));
    box.appendChild(item);
    setTimeout(function () {
      item.classList.add('out');
      item.addEventListener('animationend', function () { item.remove(); }, { once: true });
    }, kind === 'error' ? 6000 : 4000);
  }

  // ---------- Մոդալ ----------
  // modal({ title, body: Node, actions: [{ text, class, value }], wide }) → Promise<value | null>
  function modal(options) {
    return new Promise(function (resolve) {
      const dialog = h('dialog', { class: 'modal' + (options.wide ? ' wide' : ''), 'aria-label': options.title });
      let result = null;

      function close(value) {
        result = value === undefined ? null : value;
        dialog.classList.add('closing');
        setTimeout(function () { dialog.close(); }, 220);
      }

      const closeBtn = h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Փակել', onClick: function () { close(null); } }, icon('close'));
      const foot = h('div', { class: 'modal-foot' });
      (options.actions || []).forEach(function (a) {
        foot.appendChild(h('button', {
          class: 'btn ' + (a.class || ''), type: 'button', text: a.text,
          onClick: function () {
            if (a.onClick) {
              a.onClick(close);
            } else {
              close(a.value);
            }
          }
        }));
      });

      dialog.append(
        h('div', { class: 'modal-head' }, h('h3', { text: options.title }), closeBtn),
        h('div', { class: 'modal-body' }, options.body || null),
        options.actions && options.actions.length ? foot : null);

      dialog.addEventListener('cancel', function (e) { e.preventDefault(); close(null); });
      dialog.addEventListener('click', function (e) { if (e.target === dialog) close(null); });
      dialog.addEventListener('close', function () {
        dialog.remove();
        resolve(result);
      });
      document.body.appendChild(dialog);
      dialog.showModal();
      if (options.onOpen) options.onOpen(dialog, close);
    });
  }

  // Հաստատման պատուհան՝ window.confirm()-ի փոխարեն
  function confirmDialog(title, text, okText, danger) {
    return modal({
      title: title,
      body: h('p', { text: text }),
      actions: [
        { text: 'Ոչ', value: false },
        { text: okText || 'Այո', class: danger ? 'btn-danger' : 'btn-gold', value: true }
      ]
    }).then(function (v) { return v === true; });
  }

  // ---------- Scroll-reveal և թվերի անիմացիա ----------
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let observer = null;

  function reveal(root) {
    const items = (root || document).querySelectorAll('[data-reveal]:not(.in)');
    if (reducedMotion || !('IntersectionObserver' in window)) {
      items.forEach(function (el) { el.classList.add('in'); });
      return;
    }
    if (!observer) {
      observer = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add('in');
            observer.unobserve(entry.target);
          }
        });
      }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
    }
    items.forEach(function (el) { observer.observe(el); });
  }

  function countUp(el, target, suffix) {
    const end = Number(target) || 0;
    const tail = suffix || '';
    if (reducedMotion || end === 0) {
      el.textContent = end + tail;
      return;
    }
    const duration = 1400;
    const start = performance.now();
    function frame(now) {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 4);
      el.textContent = Math.round(end * eased) + tail;
      if (p < 1) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  // Վերնագրի բառերը բաժանում ենք <span>-երի, որ հայտնվեն հերթով։ <em>-ը պահպանվում է
  function splitWords(el) {
    let index = 0;
    const nodes = Array.from(el.childNodes);
    el.textContent = '';
    nodes.forEach(function (node) {
      const isEm = node.nodeType === 1 && node.tagName === 'EM';
      const words = node.textContent.split(/\s+/).filter(Boolean);
      words.forEach(function (word) {
        const inner = h('span', { style: { '--i': index++ } }, isEm ? h('em', { text: word }) : word);
        el.append(h('span', { class: 'split-word' }, inner), ' ');
      });
    });
  }

  // ---------- Ռեստորանի օգնականներ ----------
  function priceTag(level) {
    const el = h('span', { class: 'price', 'aria-label': 'Գնային մակարդակ՝ ' + level + ' / 3' });
    for (let i = 1; i <= 3; i++) el.appendChild(h('span', { class: i <= level ? '' : 'off', text: '֏' }));
    return el;
  }

  // Ռեստորանի նկարը կամ ոսկե մոնոգրամը
  function cover(restaurant, className) {
    const box = h('div', { class: className || 'r-cover' });
    if (restaurant.image) {
      box.appendChild(h('img', { src: restaurant.image, alt: restaurant.name, loading: 'lazy', decoding: 'async' }));
    } else if (window.TB.art) {
      // Լուսանկարի փոխարեն՝ խոհանոցին համապատասխան ոսկե նկարազարդում
      box.appendChild(TB.art.cover(restaurant));
    } else {
      const letter = Array.from(restaurant.name || '?')[0].toLocaleUpperCase('hy');
      box.appendChild(h('div', { class: 'monogram', 'aria-hidden': 'true' }, h('span', { text: letter })));
    }
    return box;
  }

  function featureIcons(features, max) {
    const box = h('div', { class: 'feature-icons' });
    features.slice(0, max || 4).forEach(function (f) {
      box.appendChild(h('span', { title: FEATURES[f], 'aria-label': FEATURES[f] }, icon(f)));
    });
    return box;
  }

  function statusBadge(status) {
    return h('span', { class: 'status ' + status, text: STATUS_TEXT[status] });
  }

  function hoursText(r) { return r.openTime + ' – ' + r.closeTime; }

  // ---------- Էջի մեկնարկ ----------
  // Ամեն էջ կանչում է TB.boot()-ը․ վերադարձնում է մուտք գործած օգտատիրոջը (կամ null)
  async function boot() {
    renderFooter();
    watchScroll();
    const user = await loadUser();
    renderHeader(user);
    reveal();
    return user;
  }

  // «Հետ» կոճակով վերադառնալիս (օր.՝ դուրս գալուց հետո) վերբեռնում ենք էջը, որ տվյալները թարմ լինեն
  window.addEventListener('pageshow', function (event) {
    if (event.persisted) window.location.reload();
  });

  window.TB = {
    api: api, h: h, icon: icon, toast: toast, modal: modal, confirm: confirmDialog,
    reveal: reveal, countUp: countUp, splitWords: splitWords, themeButton: themeButton,
    boot: boot, loadUser: loadUser, isStaff: isStaff, initials: initials, logout: logout,
    priceTag: priceTag, cover: cover, featureIcons: featureIcons, statusBadge: statusBadge, hoursText: hoursText,
    todayString: todayString, toDateString: toDateString, parseDate: parseDate, formatDate: formatDate,
    weekday: weekday, isPast: isPast, pad2: pad2,
    FEATURES: FEATURES, STATUS_TEXT: STATUS_TEXT, ROLE_TEXT: ROLE_TEXT, reducedMotion: reducedMotion,
    get user() { return currentUser; }
  };
})();
