(() => {
  const $ = s => document.querySelector(s);
  const base = document.body.dataset.base;
  document.body.classList.add('js');

  // Menu on small screens
  const menu = $('.menu'), nav = $('#nav'), bar = $('.bar');
  const setMenu = open => {
    document.body.style.setProperty('--barh', bar.offsetHeight + 'px');
    nav.classList.toggle('open', open);
    menu.setAttribute('aria-expanded', open);
    menu.textContent = open ? 'Close' : 'Menu';
  };
  menu.onclick = () => setMenu(!nav.classList.contains('open'));
  nav.addEventListener('click', e => { if (e.target.closest('a')) setMenu(false); });

  // Links to the parts of this page, under its name in the menu
  const here = $('nav [aria-current]');
  const heads = document.querySelectorAll('main.text h2[id]');
  if (here && heads.length) {
    const ul = document.createElement('ul');
    heads.forEach(h => {
      const a = Object.assign(document.createElement('a'), { href: '#' + h.id, textContent: h.textContent });
      const li = document.createElement('li'); li.append(a); ul.append(li);
    });
    here.after(ul);
  }

  // A color dot in front of each rarity
  const colors = { Common: '#fff', Uncommon: '#7ad79a', Rare: '#6f9bff', 'Very Rare': '#5fdce6', Epic: '#a567f0', Legendary: '#ffb52e', Mythical: '#ff6fc0', Ruby: '#e0223f', Emerald: '#0f9a55', Secret: '#211d33', Godly: '#fff27a' };
  document.querySelectorAll('td').forEach(td => {
    const c = colors[td.textContent.trim()];
    if (!c) return;
    const i = document.createElement('i'); i.className = 'dot'; i.style.setProperty('--d', c); td.prepend(i); td.style.whiteSpace = 'nowrap';
  });

  // Limited baddie, raid boss and season, by the same rule as the game
  const sched = JSON.parse($('#schedule').textContent), WEEK = 604800e3, SHIFT = 144000e3;
  const weekOf = ms => Math.floor((ms - SHIFT) / WEEK), startOf = w => w * WEEK + SHIFT;
  const pick = (kind, w) => {
    const s = sched.special.find(s => weekOf(Date.parse(s.from + 'T16:00:00Z')) === w), list = sched[kind === 'boss' ? 'bosses' : 'baddies'];
    return s?.[kind] || list[w % list.length];
  };
  const now = new Date(), week = weekOf(now), month = now.getUTCFullYear() * 12 + now.getUTCMonth();
  const day = (ms, o) => new Date(ms).toLocaleString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', ...o });
  const time = { hour: '2-digit', minute: '2-digit' };
  document.querySelectorAll('[data-now]').forEach(el => {
    const k = el.dataset.now;
    el.textContent = k === 'season' ? sched.seasons[month % 6].theme : pick(k, week);
  });
  document.querySelectorAll('[data-until]').forEach(el => {
    el.textContent = 'until ' + day(el.dataset.until === 'week' ? startOf(week + 1) : Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1), time);
  });
  document.querySelectorAll('[data-weeks]').forEach(el => {
    const kind = el.dataset.weeks;
    el.className = 'table';
    el.innerHTML = `<table><thead><tr><th>From</th><th>${kind === 'boss' ? 'Boss' : 'Limited baddie'}</th></tr></thead><tbody>` +
      [0, 1, 2, 3, 4].map(i => `<tr><td>${i ? day(startOf(week + i)) : 'Now'}</td><td>${pick(kind, week + i)}</td></tr>`).join('') + '</tbody></table>';
  });
  if ($('#week')) $('#week').hidden = false;

  // Friday 16:00 UTC in the reader's own time
  document.querySelectorAll('[data-local-friday]').forEach(el => {
    const d = new Date(); d.setUTCDate(d.getUTCDate() + (5 - d.getUTCDay() + 7) % 7); d.setUTCHours(16, 0, 0, 0);
    if (d.getTimezoneOffset()) el.textContent = ' (' + d.toLocaleString('en-GB', { weekday: 'long', ...time }) + ' your time)';
  });

  // Calculator, fed by the tables on the baddies page
  const calc = $('#calc');
  if (calc) {
    const num = s => parseFloat(s.replace(/[^\d.]/g, '')) * (/million/.test(s) ? 1e6 : 1);
    const table = (id, col) => {
      let el = document.getElementById(id);
      while (el && !(el.matches('.table'))) el = el.nextElementSibling;
      return [...el.querySelectorAll('tbody tr')].map(r => [r.cells[0].textContent.trim(), num(r.cells[col].textContent)]);
    };
    const sets = { Rarity: table('rarities', 1), Version: [['Normal', 1], ...table('special-versions', 2)], Size: table('sizes', 2), Level: Array.from({ length: 10 }, (_, i) => [i + 1, 1 + i * .2]) };
    const form = document.createElement('form'), out = document.createElement('output');
    for (const [name, rows] of Object.entries(sets)) {
      const label = document.createElement('label'), sel = document.createElement('select');
      sel.name = name; rows.forEach(([t, v]) => sel.add(new Option(t, v)));
      label.append(name, sel); form.append(label);
    }
    form.Size.selectedIndex = 1;
    const money = n => {
      const [d, w] = n >= 1e9 ? [1e9, ' billion'] : n >= 1e6 ? [1e6, ' million'] : [1, ''];
      return '$' + (n / d).toLocaleString('en', { maximumFractionDigits: 2 }) + w;
    };
    const show = () => {
      const v = form.Rarity.value * form.Version.value * form.Size.value * form.Level.value;
      out.innerHTML = `<b>${money(v)} per second</b>Sells for ${money(v * 30)}`;
    };
    form.oninput = show; form.onsubmit = e => e.preventDefault();
    calc.append(form, out); show();
  }

  // Search
  const q = $('#q'), results = $('#results');
  let index;
  const load = () => index ||= fetch(base + '/search.json').then(r => r.json()).then(pages => pages.flatMap(p => {
    const doc = new DOMParser().parseFromString(p.html, 'text/html'), parts = [];
    let cur = { page: p.title, title: p.title, url: p.url, text: '' };
    for (const el of doc.body.children) {
      if (el.tagName === 'H2') { parts.push(cur); cur = { page: p.title, title: el.textContent, url: p.url + '#' + el.id, text: '' }; }
      else cur.text += ' ' + [...(el.tagName === 'TABLE' ? el.rows : [el])].map(r => r.cells ? [...r.cells].map(c => c.textContent).filter(Boolean).join(', ') : r.textContent).join('. ');
    }
    return [...parts, cur];
  })).catch(e => { index = null; throw e; });
  q.onfocus = () => load().catch(() => {});
  q.oninput = async () => {
    const words = q.value.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) { results.hidden = true; return; }
    let hits, message = 'Nothing found. Try one word, such as "raid" or "Galaxy".';
    try {
      hits = (await load()).map(s => {
        const t = s.title.toLowerCase(), all = t + ' ' + s.page.toLowerCase() + ' ' + s.text.toLowerCase();
        return { s, score: words.every(w => all.includes(w)) ? 1 + words.filter(w => t.includes(w)).length * 5 : 0 };
      }).filter(h => h.score).sort((a, b) => b.score - a.score).slice(0, 8);
    } catch { hits = []; message = 'Search did not load. Check your connection and type again.'; }
    if (!q.value.trim()) return;
    results.replaceChildren(...hits.map(({ s }) => {
      const li = document.createElement('li'), a = document.createElement('a'), b = document.createElement('b'), span = document.createElement('span');
      const at = Math.max(0, s.text.toLowerCase().indexOf(words[0]) - 30);
      a.href = s.url; b.textContent = s.title === s.page ? s.title : `${s.title} (${s.page})`;
      span.textContent = (at ? '…' : '') + s.text.slice(at, at + 90).trim() + '…';
      a.append(b, span); li.append(a); return li;
    }));
    if (!hits.length) { const li = document.createElement('li'); li.className = 'none'; li.textContent = message; results.append(li); }
    results.hidden = false;
  };
  q.onkeydown = e => {
    if (e.key === 'Escape') { results.hidden = true; }
    if (e.key === 'Enter') results.querySelector('a')?.click();
  };
  document.addEventListener('click', e => { if (!e.target.closest('.search') || e.target.closest('#results a')) results.hidden = true; });

  // The bark button on the home page
  const btn = $('#bark');
  if (btn) {
    const fill = $('#fill'), dog = $('#dog'), woof = $('#woof'), result = $('#result');
    let start = 0, level = 0, raf;
    const tick = now => {
      const t = ((now - start) / 1800) % 2;
      level = Math.max(0, t < 1 ? t : 2 - t);
      fill.style.transform = `scaleX(${level})`;
      raf = requestAnimationFrame(tick);
    };
    const press = () => { if (start) return; start = performance.now(); level = 0; btn.classList.add('on'); btn.textContent = 'Let go!'; raf = requestAnimationFrame(tick); };
    const release = () => {
      if (!start) return;
      cancelAnimationFrame(raf); start = 0; btn.classList.remove('on'); btn.textContent = 'Hold to bark';
      const pct = Math.floor(level * 100);
      result.textContent = pct >= 95 ? `${pct}%. Perfect bark!` : pct >= 70 ? `${pct}%. Loud! A perfect bark is 95% or more.` : `${pct}%. Let go closer to the green end.`;
      for (const el of [dog, woof]) { el.style.setProperty('--p', level); el.classList.remove('go'); void el.offsetWidth; el.classList.add('go'); }
    };
    const cancel = () => { if (!start) return; cancelAnimationFrame(raf); start = 0; btn.classList.remove('on'); btn.textContent = 'Hold to bark'; fill.style.transform = 'scaleX(0)'; };
    btn.onpointerdown = e => { if (e.button) return; btn.setPointerCapture(e.pointerId); press(); };
    btn.onpointerup = release; btn.onpointercancel = cancel; btn.onblur = cancel;
    btn.oncontextmenu = e => e.preventDefault();
    btn.onkeydown = e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!e.repeat) press(); } };
    btn.onkeyup = e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); release(); } };
  }
})();
