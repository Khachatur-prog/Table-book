// Պարզ SVG գրաֆիկներ վիճակագրության համար (առանց գրադարանների)՝
//   stackedBars — ամրագրումներ ըստ օրերի (հաստատված / սպասող / այլ)
//   bars        — ամրագրումներ ըստ ժամերի
// Յուրաքանչյուր սյունակ ունի hover/focus հուշում, իսկ տվյալները հասանելի են նաև աղյուսակով

(function () {
  'use strict';

  const NS = 'http://www.w3.org/2000/svg';
  const h = TB.h;

  function s(tag, attrs) {
    const el = document.createElementNS(NS, tag);
    Object.keys(attrs || {}).forEach(function (k) { el.setAttribute(k, attrs[k]); });
    return el;
  }

  let tip = null;
  function showTip(evt, lines) {
    if (!tip) {
      tip = h('div', { class: 'chart-tip', role: 'tooltip' });
      document.body.appendChild(tip);
    }
    tip.replaceChildren();
    lines.forEach(function (line, i) {
      tip.appendChild(h('div', { style: i === 0 ? { fontWeight: '500', marginBottom: '2px' } : null }, line));
    });
    const rect = evt.currentTarget.getBoundingClientRect();
    const x = evt.clientX || rect.left + rect.width / 2;
    const y = evt.clientY || rect.top;
    tip.style.left = Math.min(window.innerWidth - 180, x + 14) + 'px';
    tip.style.top = Math.max(8, y - 56) + 'px';
    tip.classList.add('show');
  }
  function hideTip() { if (tip) tip.classList.remove('show'); }

  // «Կլոր» ծայրով սյունակ (վերևի անկյունները՝ 4px, հիմքը՝ ուղիղ)
  function roundedTop(x, y, w, hgt, r) {
    const rr = Math.min(r, w / 2, hgt);
    return 'M' + x + ',' + (y + hgt) + 'V' + (y + rr) + 'Q' + x + ',' + y + ' ' + (x + rr) + ',' + y +
      'H' + (x + w - rr) + 'Q' + (x + w) + ',' + y + ' ' + (x + w) + ',' + (y + rr) + 'V' + (y + hgt) + 'Z';
  }

  function niceMax(v) {
    if (v <= 4) return 4;
    const step = Math.pow(10, Math.floor(Math.log10(v)));
    return Math.ceil(v / step) * step;
  }

  // series: [{ key, label, color }], rows: [{ label, sub?, highlight?, [key]: n }]
  function stackedBars(container, rows, series, options) {
    const W = 640;
    const H = 240;
    const pad = { l: 30, r: 8, t: 14, b: 40 };
    const iw = W - pad.l - pad.r;
    const ih = H - pad.t - pad.b;
    const totals = rows.map(function (r) { return series.reduce(function (sum, se) { return sum + (r[se.key] || 0); }, 0); });
    const max = niceMax(Math.max.apply(null, totals.concat([1])));
    const band = iw / rows.length;
    const bw = Math.min(26, band * 0.56);

    const svg = s('svg', { class: 'chart', viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': options.label });

    // Ցանց և y առանցք (4 գիծ)
    for (let i = 0; i <= 4; i++) {
      const y = pad.t + ih - (ih * i) / 4;
      svg.appendChild(s('line', { class: 'grid-line', x1: pad.l, x2: W - pad.r, y1: y, y2: y }));
      const t = s('text', { x: pad.l - 8, y: y + 4, 'text-anchor': 'end' });
      t.textContent = String(Math.round((max * i) / 4));
      svg.appendChild(t);
    }

    rows.forEach(function (row, i) {
      const cx = pad.l + band * i + band / 2;
      const x = cx - bw / 2;
      let y = pad.t + ih;
      const group = s('g', { class: 'bar-group' });

      if (row.highlight) {
        svg.appendChild(s('line', { class: 'today-mark', x1: cx, x2: cx, y1: pad.t, y2: pad.t + ih }));
      }

      // Շերտերը ներքևից վերև, 2px բացով
      const visible = series.filter(function (se) { return (row[se.key] || 0) > 0; });
      visible.forEach(function (se, j) {
        const value = row[se.key];
        const hh = (ih * value) / max;
        const top = j === visible.length - 1;
        const gap = j > 0 ? 2 : 0;
        const rectH = Math.max(hh - gap, 1);
        y -= hh;
        const path = s('path', {
          class: 'bar',
          d: top ? roundedTop(x, y, bw, rectH, 4) : 'M' + x + ',' + (y + rectH) + 'V' + y + 'H' + (x + bw) + 'V' + (y + rectH) + 'Z',
          fill: 'var(' + se.color + ')',
          style: 'animation-delay:' + (i * 0.04) + 's'
        });
        if (gap) path.setAttribute('transform', 'translate(0,' + gap + ')');
        group.appendChild(path);
      });

      const label = s('text', { x: cx, y: H - pad.b + 18, 'text-anchor': 'middle' });
      label.textContent = row.label;
      if (row.highlight) label.setAttribute('style', 'fill: var(--gold); font-weight: 600');
      svg.appendChild(label);
      if (row.sub) {
        const sub = s('text', { x: cx, y: H - pad.b + 32, 'text-anchor': 'middle', style: 'font-size:9px' });
        sub.textContent = row.sub;
        svg.appendChild(sub);
      }

      // Hover-ի տարածքը ավելի մեծ է, քան սյունակը
      const hit = s('rect', { class: 'hit', x: pad.l + band * i, y: pad.t, width: band, height: ih, tabindex: '0' });
      const lines = [options.tipTitle(row)].concat(series.map(function (se) { return se.label + '՝ ' + (row[se.key] || 0); }));
      hit.addEventListener('mousemove', function (e) { showTip(e, lines); });
      hit.addEventListener('focus', function (e) { showTip(e, lines); });
      hit.addEventListener('mouseleave', hideTip);
      hit.addEventListener('blur', hideTip);
      svg.appendChild(group);
      svg.appendChild(hit);
    });

    const legend = h('div', { class: 'chart-legend' });
    series.forEach(function (se) {
      legend.appendChild(h('span', null, h('i', { style: { background: 'var(' + se.color + ')' } }), se.label));
    });

    const parts = [svg];
    if (series.length > 1) parts.push(legend);
    parts.push(table(rows, series, options));
    container.replaceChildren.apply(container, parts);
  }

  // Տվյալները աղյուսակով (հասանելիության համար)
  function table(rows, series, options) {
    const tbl = h('table', { class: 'data-table' },
      h('thead', null, h('tr', null, h('th', { text: options.firstColumn }),
        series.map(function (se) { return h('th', { text: se.label }); }))),
      h('tbody', null, rows.map(function (r) {
        return h('tr', null, h('td', { 'data-label': options.firstColumn, text: options.tipTitle(r) }),
          series.map(function (se) { return h('td', { 'data-label': se.label, text: String(r[se.key] || 0) }); }));
      })));
    return h('details', { class: 'chart-table' }, h('summary', { text: 'Ցույց տալ աղյուսակով' }), h('div', { class: 'table-wrap' }, tbl));
  }

  function bars(container, rows, options) {
    stackedBars(container, rows, [{ key: 'count', label: options.seriesLabel, color: '--c-confirmed' }], options);
  }

  TB.charts = { stackedBars: stackedBars, bars: bars };
})();
