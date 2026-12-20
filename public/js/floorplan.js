// Սրահի ինտերակտիվ սխեմա՝ երկու ռեժիմով.
//   view — հյուրը տեսնում է ազատ/զբաղված սեղանները և ընտրում մեկը
//   edit — ադմինիստրատորը/տերը ավելացնում, տեղափոխում (drag) և փոխում է սեղանները
// Սեղանի դիրքը (x, y) պահվում է տոկոսներով, իսկ չափը կախված է տեղերի քանակից և ձևից։

(function () {
  'use strict';

  const h = TB.h;

  // Սեղանի չափը՝ սխեմայի լայնության տոկոսով (cqi)
  function tableSize(t) {
    const base = 6.6 + Math.min(t.seats, 20) * 0.7;
    if (t.shape === 'rect') {
      const long = base * 1.55;
      const short = Math.max(base * 0.72, 5.5);
      return t.rotation === 90 ? { w: short, h: long } : { w: long, h: short };
    }
    return { w: base, h: base };
  }

  // Աթոռների դիրքերը՝ սեղանի տուփի նկատմամբ տոկոսներով
  function chairPositions(t, size) {
    const n = Math.min(t.seats, 20);
    const out = [];
    const gap = 18; // որքան դուրս՝ սեղանի եզրից (%)
    if (t.shape === 'round') {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 - Math.PI / 2;
        out.push([50 + Math.cos(a) * (50 + gap), 50 + Math.sin(a) * (50 + gap)]);
      }
      return out;
    }

    // Ամեն կողմին՝ աթոռների քանակ
    const sides = { top: 0, right: 0, bottom: 0, left: 0 };
    const horizontal = size.w >= size.h;
    if (t.shape === 'square') {
      const order = ['top', 'bottom', 'left', 'right'];
      for (let i = 0; i < n; i++) sides[order[i % 4]] += 1;
    } else {
      let rest = n;
      if (n >= 6) {
        if (horizontal) { sides.left = 1; sides.right = 1; } else { sides.top = 1; sides.bottom = 1; }
        rest -= 2;
      }
      const a = Math.ceil(rest / 2);
      const b = rest - a;
      if (horizontal) { sides.top += a; sides.bottom += b; } else { sides.left += a; sides.right += b; }
    }

    function spread(k, fn) {
      for (let i = 0; i < k; i++) out.push(fn(((i + 1) / (k + 1)) * 100));
    }
    spread(sides.top, function (p) { return [p, -gap]; });
    spread(sides.bottom, function (p) { return [p, 100 + gap]; });
    spread(sides.left, function (p) { return [-gap * (size.h / size.w), p]; });
    spread(sides.right, function (p) { return [100 + gap * (size.h / size.w), p]; });
    return out;
  }

  function FloorPlan(container, options) {
    const opts = options || {};
    const mode = opts.mode || 'view';
    const floor = h('div', { class: 'floor' + (mode === 'edit' ? ' editing' : ''), role: 'group', 'aria-label': 'Սրահի սխեմա' });
    container.replaceChildren(h('div', { class: 'floor-wrap' }, floor));

    let tables = (opts.tables || []).map(function (t) { return Object.assign({}, t); });
    let stateOf = function () { return 'free'; };
    let selected = null;   // view՝ ընտրված սեղանի id, edit՝ խմբագրվող սեղանի key
    let tempKey = 0;
    let animate = true;

    tables.forEach(function (t) { t._key = t.id ? 'id' + t.id : 'n' + (++tempKey); });

    function stateText(state) {
      return { free: 'ազատ', busy: 'զբաղված', small: 'փոքր է ձեր խմբի համար', selected: 'ընտրված', waiting: 'ընտրեք օրը և ժամը' }[state] || '';
    }

    function render() {
      floor.replaceChildren();
      tables.forEach(function (t, i) {
        const size = tableSize(t);
        let state = 'free';
        let disabled = false;
        if (mode === 'view') {
          state = selected === t.id ? 'selected' : stateOf(t);
          disabled = state !== 'free' && state !== 'selected';
        }

        const btn = h('button', {
          type: 'button',
          class: 'f-table ' + t.shape + ' ' + (mode === 'view' ? state : '') + (mode === 'edit' && selected === t._key ? ' active' : ''),
          style: {
            left: t.x + '%',
            top: t.y + '%',
            '--w': size.w + 'cqi',
            '--h': size.h + 'cqi',
            '--i': animate ? i : 0,
            animationDuration: animate ? '' : '0s'
          },
          'aria-pressed': mode === 'view' ? String(state === 'selected') : String(selected === t._key),
          'aria-label': 'Սեղան ' + t.label + ', ' + t.seats + ' տեղ' + (mode === 'view' ? ', ' + stateText(state) : ''),
          disabled: disabled
        });
        btn.dataset.key = t._key;

        chairPositions(t, size).forEach(function (p) {
          btn.appendChild(h('i', { class: 'f-chair', style: { left: p[0] + '%', top: p[1] + '%', transform: 'translate(-50%, -50%)' } }));
        });
        btn.appendChild(h('span', { class: 'f-inner' },
          h('span', { class: 'f-label', text: t.label }),
          h('span', { class: 'f-seats', text: t.seats + ' տեղ' })));

        if (mode === 'view') {
          btn.addEventListener('click', function () {
            if (disabled) return;
            selected = selected === t.id ? null : t.id;
            animate = false;
            render();
            if (opts.onSelect) opts.onSelect(selected === null ? null : t);
          });
        } else {
          attachDrag(btn, t);
        }
        floor.appendChild(btn);
      });
    }

    // ---------- Խմբագրում ----------
    function attachDrag(btn, t) {
      let start = null;
      btn.addEventListener('pointerdown', function (e) {
        if (e.button !== 0) return;
        const rect = floor.getBoundingClientRect();
        start = { px: e.clientX, py: e.clientY, x: t.x, y: t.y, rect: rect, moved: false };
        btn.setPointerCapture(e.pointerId);
      });
      btn.addEventListener('pointermove', function (e) {
        if (!start) return;
        const dx = ((e.clientX - start.px) / start.rect.width) * 100;
        const dy = ((e.clientY - start.py) / start.rect.height) * 100;
        if (!start.moved && Math.abs(dx) + Math.abs(dy) < 0.6) return;
        start.moved = true;
        btn.classList.add('dragging');
        t.x = clamp(snap(start.x + dx));
        t.y = clamp(snap(start.y + dy));
        btn.style.left = t.x + '%';
        btn.style.top = t.y + '%';
      });
      function end() {
        if (!start) return;
        const moved = start.moved;
        start = null;
        btn.classList.remove('dragging');
        if (moved && opts.onChange) opts.onChange();
        select(t._key);
      }
      btn.addEventListener('pointerup', end);
      btn.addEventListener('pointercancel', end);

      // Սլաքներով տեղափոխում (Shift՝ ավելի մեծ քայլով)
      btn.addEventListener('keydown', function (e) {
        const step = e.shiftKey ? 5 : 1;
        const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
        if (e.key === 'Delete' || e.key === 'Backspace') {
          e.preventDefault();
          if (opts.onDeleteKey) opts.onDeleteKey(t);
          return;
        }
        if (!moves[e.key]) return;
        e.preventDefault();
        t.x = clamp(t.x + moves[e.key][0]);
        t.y = clamp(t.y + moves[e.key][1]);
        btn.style.left = t.x + '%';
        btn.style.top = t.y + '%';
        if (opts.onChange) opts.onChange();
      });
    }

    function snap(v) { return Math.round(v * 2) / 2; }
    function clamp(v) { return Math.min(96, Math.max(4, Math.round(v * 10) / 10)); }

    function select(key) {
      selected = key;
      animate = false;
      render();
      const btn = floor.querySelector('[data-key="' + key + '"]');
      if (btn) btn.focus({ preventScroll: true });
      if (opts.onEditSelect) opts.onEditSelect(find(key));
    }

    function find(key) {
      return tables.find(function (t) { return t._key === key; }) || null;
    }

    // Նոր սեղանի ազատ անուն (1, 2, 3 …)
    function nextLabel() {
      const used = new Set(tables.map(function (t) { return t.label.toLocaleLowerCase('hy'); }));
      let n = tables.length + 1;
      for (let i = 1; i <= tables.length + 1; i++) {
        if (!used.has(String(i))) { n = i; break; }
      }
      return String(n);
    }

    render();

    return {
      element: floor,
      // view ռեժիմ
      setStates: function (fn) { stateOf = fn; animate = false; render(); },
      setSelected: function (id) { selected = id; animate = false; render(); },
      setTables: function (list) {
        tables = list.map(function (t) { return Object.assign({ _key: 'id' + t.id }, t); });
        animate = true;
        render();
      },
      // edit ռեժիմ
      getTables: function () {
        return tables.map(function (t) {
          return { id: t.id || null, label: t.label, seats: t.seats, shape: t.shape, x: t.x, y: t.y, rotation: t.rotation || 0 };
        });
      },
      add: function (seats, shape) {
        const t = { id: null, label: nextLabel(), seats: seats, shape: shape, x: 50, y: 50, rotation: 0, _key: 'n' + (++tempKey) };
        tables.push(t);
        animate = false;
        select(t._key);
        if (opts.onChange) opts.onChange();
        return t;
      },
      update: function (key, props) {
        const t = find(key);
        if (!t) return;
        Object.assign(t, props);
        animate = false;
        render();
        if (opts.onChange) opts.onChange();
      },
      remove: function (key) {
        tables = tables.filter(function (t) { return t._key !== key; });
        selected = null;
        animate = false;
        render();
        if (opts.onEditSelect) opts.onEditSelect(null);
        if (opts.onChange) opts.onChange();
      },
      select: select,
      selectedKey: function () { return selected; },
      getSelected: function () { return find(selected); }
    };
  }

  TB.FloorPlan = FloorPlan;
})();
