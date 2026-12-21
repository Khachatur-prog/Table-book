// Ոսկե գծային նկարազարդումներ (ըստ խոհանոցի), art-deco ֆոններ և ձևավորման տարրեր։
// Օգտագործվում են ռեստորանի նկարի բացակայության դեպքում, դատարկ վիճակներում և մուտքի էջում։
// Ամեն ինչ SVG է՝ առանց արտաքին ֆայլերի. գծերը «գծվում» են, երբ տարրը հայտնվում է էկրանին։

(function () {
  'use strict';

  const NS = 'http://www.w3.org/2000/svg';
  let uid = 0;

  function s(tag, attrs) {
    const el = document.createElementNS(NS, tag);
    Object.keys(attrs || {}).forEach(function (k) { el.setAttribute(k, attrs[k]); });
    return el;
  }

  // Նշաձև տերև/թերթիկ՝ (x, y) կետից angle անկյան ուղղությամբ
  function leaf(x, y, angle, len, w) {
    const d = 'M0 0 C ' + len * 0.3 + ' ' + -w + ', ' + len * 0.7 + ' ' + -w + ', ' + len + ' 0 ' +
      'C ' + len * 0.7 + ' ' + w + ', ' + len * 0.3 + ' ' + w + ', 0 0 Z';
    return ['path', { d: d, transform: 'translate(' + x + ' ' + y + ') rotate(' + angle + ')' }];
  }

  function petals(x, y, count, len, w, start) {
    const out = [];
    for (let i = 0; i < count; i++) out.push(leaf(x, y, (start || 0) + (360 / count) * i, len, w));
    return out;
  }

  function p(d) { return ['path', { d: d }]; }
  function c(cx, cy, r) { return ['circle', { cx: cx, cy: cy, r: r }]; }

  // Նկարազարդումները՝ 200×200 դաշտում
  const DRAWINGS = {
    // Նուռ
    armenian: function () {
      return [
        p('M100 64 C 133 64 152 90 150 120 C 148 151 124 170 100 170 C 76 170 52 151 50 120 C 48 90 67 64 100 64 Z'),
        p('M88 66 L85 49 L94 57 L100 45 L106 57 L115 49 L112 66'),
        leaf(114, 58, -38, 46, 9),
        p('M118 55 C 131 47 142 40 150 30'),
        p('M70 104 C 76 90 88 82 102 82'),
        c(90, 128, 4.5), c(106, 122, 4.5), c(100, 140, 4.5), c(117, 138, 4.5), c(84, 145, 4.5), c(122, 152, 3.5)
      ];
    },
    // Գինու բաժակ
    french: function () {
      return [
        p('M74 40 L126 40 C 128 78 117 102 100 106 C 83 102 72 78 74 40 Z'),
        p('M77 68 C 90 73 110 64 123 68'),
        p('M100 106 L100 152'),
        p('M76 158 C 85 151 115 151 124 158'),
        c(140, 62, 3), c(148, 82, 2.2), c(137, 94, 2.6),
        p('M152 34 L152 48 M145 41 L159 41'),
        p('M48 120 L48 130 M43 125 L53 125')
      ];
    },
    // Ձիթենու ճյուղ
    italian: function () {
      return [
        p('M46 158 C 78 126 118 84 160 46'),
        leaf(70, 134, -110, 30, 7), leaf(76, 128, 10, 30, 7),
        leaf(96, 110, -115, 32, 7), leaf(102, 104, 5, 32, 7),
        leaf(122, 86, -120, 30, 7), leaf(128, 80, 0, 30, 7),
        leaf(146, 62, -100, 24, 6),
        ['ellipse', { cx: 112, cy: 120, rx: 8, ry: 11, transform: 'rotate(-30 112 120)' }],
        ['ellipse', { cx: 138, cy: 100, rx: 7, ry: 10, transform: 'rotate(-30 138 100)' }],
        p('M112 109 L110 100 M138 90 L136 82')
      ];
    },
    // Ամանով բրինձ, փայտիկներ և սակուրա
    japanese: function () {
      return [
        p('M46 106 L154 106 C 152 141 128 160 100 160 C 72 160 48 141 46 106 Z'),
        p('M84 160 L86 168 L114 168 L116 160'),
        p('M56 106 C 64 86 136 86 144 106'),
        p('M58 56 L150 96'),
        p('M68 44 L156 86')
      ].concat(petals(150, 150, 5, 15, 6, -90), [c(150, 150, 2.4)], petals(46, 60, 5, 9, 4, -60));
    },
    // Սուրճի բաժակ
    cafe: function () {
      return [
        p('M62 94 L138 94 L132 140 C 130 152 120 158 110 158 L90 158 C 80 158 70 152 68 140 Z'),
        p('M136 106 C 157 104 158 132 133 131'),
        p('M40 166 C 60 176 140 176 160 166'),
        p('M86 82 C 78 70 94 62 86 48'),
        p('M100 80 C 92 66 108 58 100 42'),
        p('M114 82 C 106 70 122 62 114 48'),
        ['ellipse', { cx: 160, cy: 64, rx: 7, ry: 10, transform: 'rotate(30 160 64)' }],
        p('M156 56 C 162 62 158 68 164 72')
      ];
    },
    // Ապուրի աման, տաք պղպեղ և բադյան
    asian: function () {
      return [
        p('M44 104 L156 104 C 154 136 130 156 100 156 C 70 156 46 136 44 104 Z'),
        p('M56 116 C 80 122 120 110 144 116'),
        p('M84 92 C 76 80 92 72 84 58'),
        p('M100 90 C 92 76 108 68 100 52'),
        p('M116 92 C 108 80 124 72 116 58'),
        p('M140 170 C 156 170 170 158 172 138 C 164 150 152 158 138 160 Z'),
        p('M172 138 C 174 131 170 127 165 126')
      ].concat(petals(42, 54, 8, 13, 4, 0), [c(42, 54, 2.5)]);
    },
    // Կափարիչով մատուցում (cloche)
    cloche: function () {
      return [
        p('M48 132 C 48 92 72 70 100 70 C 128 70 152 92 152 132'),
        p('M34 132 L166 132'),
        p('M44 141 L156 141'),
        c(100, 62, 7),
        p('M66 116 C 68 100 78 88 92 82'),
        p('M158 52 L158 66 M151 59 L165 59'),
        p('M42 70 L42 78 M38 74 L46 74')
      ];
    },
    // Սպասք՝ պատառաքաղ, ափսե, դանակ (մուտքի էջի համար)
    setting: function () {
      return [
        c(100, 104, 52), c(100, 104, 38),
        p('M82 92 C 86 80 96 72 108 72'),
        p('M30 46 L30 166'), p('M23 46 L23 70 C 23 80 37 80 37 70 L37 46'),
        p('M170 166 L170 46 C 182 58 182 92 170 100'),
        p('M100 16 L100 26 M95 21 L105 21')
      ];
    }
  };

  // Խոհանոցի անվանումից՝ նկարազարդում և երանգ
  const MATCH = [
    [/հայկ|armen/i, 'armenian'],
    [/ֆրանս|franc|french|գին|wine/i, 'french'],
    [/իտալ|ital|պիցց|pizza/i, 'italian'],
    [/ճապոն|japan|սուշի|sushi/i, 'japanese'],
    [/սրճ|սուրճ|կոֆե|coffee|cafe|café|հացատուն|bakery/i, 'cafe'],
    [/ասիա|asia|հնդկ|india|չին|china|թայ|thai|կորե|korea/i, 'asian']
  ];

  // Ֆոնի գույնը մնում է «noir», փոխվում է միայն լույսի երանգը
  const TINTS = {
    armenian: ['#22120f', 'rgba(176, 72, 74, 0.30)'],
    french: ['#1f1a12', 'rgba(201, 169, 110, 0.32)'],
    italian: ['#161a11', 'rgba(140, 156, 86, 0.26)'],
    japanese: ['#211418', 'rgba(206, 128, 148, 0.26)'],
    cafe: ['#20170f', 'rgba(176, 124, 72, 0.32)'],
    asian: ['#22140f', 'rgba(206, 110, 58, 0.28)'],
    cloche: ['#121820', 'rgba(104, 140, 162, 0.26)']
  };

  function kindFor(cuisine) {
    const text = String(cuisine || '');
    for (let i = 0; i < MATCH.length; i++) if (MATCH[i][0].test(text)) return MATCH[i][1];
    return 'cloche';
  }

  // Գծային նկարազարդում։ Ամեն գիծ ունի pathLength=1, որպեսզի CSS-ով «գծվի»
  function drawing(kind) {
    const svg = s('svg', { class: 'art', viewBox: '0 0 200 200', 'aria-hidden': 'true', focusable: 'false' });
    const parts = (DRAWINGS[kind] || DRAWINGS.cloche)();
    parts.forEach(function (part, i) {
      const attrs = Object.assign({ pathLength: 1 }, part[1]);
      const el = s(part[0], attrs);
      el.style.setProperty('--d', (i * 0.09).toFixed(2) + 's');
      svg.appendChild(el);
    });
    return svg;
  }

  // Art-deco ֆոն՝ 4 տարբերակ (ռեստորանի id-ով, որպեսզի քարտերը իրարից տարբերվեն)
  function pattern(variant) {
    const svg = s('svg', { class: 'art-pattern', viewBox: '0 0 400 300', preserveAspectRatio: 'xMidYMid slice', 'aria-hidden': 'true' });
    const v = Math.abs(variant || 0) % 4;
    if (v === 0) {
      // Կամարներ
      for (let r = 50; r <= 420; r += 34) svg.appendChild(s('circle', { cx: 200, cy: 330, r: r }));
    } else if (v === 1) {
      // Արևի ճառագայթներ
      for (let i = 0; i <= 28; i++) {
        const a = Math.PI + (Math.PI * i) / 28;
        svg.appendChild(s('line', { x1: 200, y1: 320, x2: 200 + Math.cos(a) * 520, y2: 320 + Math.sin(a) * 520 }));
      }
      svg.appendChild(s('circle', { cx: 200, cy: 320, r: 90 }));
    } else if (v === 2) {
      // Շեղանկյուն ցանց
      const id = 'tb-lattice-' + (++uid);
      const pat = s('pattern', { id: id, width: 36, height: 36, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' });
      pat.appendChild(s('rect', { x: 0, y: 0, width: 36, height: 36, fill: 'none' }));
      const defs = s('defs');
      defs.appendChild(pat);
      svg.appendChild(defs);
      svg.appendChild(s('rect', { x: 0, y: 0, width: 400, height: 300, fill: 'url(#' + id + ')' }));
    } else {
      // Համակենտրոն շրջանագծեր
      for (let r = 30; r <= 340; r += 30) svg.appendChild(s('circle', { cx: 300, cy: 70, r: r }));
    }
    return svg;
  }

  // Ռեստորանի «շապիկ» առանց լուսանկարի
  function cover(restaurant) {
    const kind = kindFor(restaurant.cuisine);
    const tint = TINTS[kind];
    const box = document.createElement('div');
    box.className = 'art-cover';
    box.dataset.kind = kind;
    box.style.setProperty('--tint-bg', tint[0]);
    box.style.setProperty('--tint-glow', tint[1]);
    box.appendChild(pattern(restaurant.id));
    box.appendChild(drawing(kind));
    return box;
  }

  // Փոքր զարդ դատարկ վիճակների համար
  function ornament(kind) {
    const box = document.createElement('span');
    box.className = 'ornament-art';
    box.appendChild(drawing(kind || 'cloche'));
    return box;
  }

  // Գծերը սկսում են գծվել միայն երբ տեսանելի են
  let observer = null;
  function watch(root) {
    const items = (root || document).querySelectorAll('.art:not(.drawn)');
    if (!('IntersectionObserver' in window) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      items.forEach(function (el) { el.classList.add('drawn'); });
      return;
    }
    if (!observer) {
      observer = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          entry.target.classList.add('drawn');
          observer.unobserve(entry.target);
        });
      }, { threshold: 0.2 });
    }
    items.forEach(function (el) { observer.observe(el); });
  }

  // Էջի ցանկացած [data-art="kind"] տարր լրացվում է ավտոմատ
  function fillStatic() {
    document.querySelectorAll('[data-art]').forEach(function (el) {
      if (!el.querySelector('.art')) el.appendChild(drawing(el.dataset.art));
    });
    watch();
  }

  // Նոր ավելացված նկարազարդումները նույնպես հետևվում են
  if ('MutationObserver' in window) {
    let queued = false;
    new MutationObserver(function () {
      if (queued) return;
      queued = true;
      requestAnimationFrame(function () { queued = false; watch(); });
    }).observe(document.documentElement, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fillStatic);
  else fillStatic();

  window.TB = window.TB || {};
  window.TB.art = { cover: cover, drawing: drawing, ornament: ornament, kindFor: kindFor, watch: watch };
})();
