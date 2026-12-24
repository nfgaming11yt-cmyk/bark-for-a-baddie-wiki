(() => {
  const $ = s => document.querySelector(s);
  const base = document.body.dataset.base;

  // A color dot in front of each rarity
  const colors = { Common: '#bec3cd', Uncommon: '#6ed778', Rare: '#50a0ff', 'Very Rare': '#3ce1e1', Epic: '#b45fff', Legendary: '#ffb92d', Mythical: '#ff5fc8', Ruby: '#eb2346', Emerald: '#14c86e', Secret: '#2d2d3c', Godly: '#fff5be' };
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

  // Friday 16:00 UTC in the reader's own time
  document.querySelectorAll('[data-local-friday]').forEach(el => {
    const d = new Date(); d.setUTCDate(d.getUTCDate() + (5 - d.getUTCDay() + 7) % 7); d.setUTCHours(16, 0, 0, 0);
    if (d.getTimezoneOffset()) el.textContent = ' (' + d.toLocaleString('en-GB', { weekday: 'long', ...time }) + ' your time)';
  });

  // Search
  const q = $('#q'), results = $('#results');
  let index;
  const load = () => index ||= fetch(base + '/search.json').then(r => r.json()).then(all => all.flatMap(p => {
    if (p.color) return [{ page: 'Baddies', title: p.title, url: p.url, text: p.text, color: p.color, img: p.img }];
    const doc = new DOMParser().parseFromString(p.html, 'text/html'), parts = [];
    doc.querySelectorAll('.answer').forEach(x => x.remove()); // no spoilers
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
    let hits, message = 'Nothing found. Try one word, such as "goth" or "raid".';
    try {
      hits = (await load()).map(s => {
        const t = s.title.toLowerCase(), all = t + ' ' + s.page.toLowerCase() + ' ' + s.text.toLowerCase();
        return { s, score: words.every(w => all.includes(w)) ? 1 + words.filter(w => t.includes(w)).length * 5 + (s.img ? 4 : 0) : 0 };
      }).filter(h => h.score).sort((a, b) => b.score - a.score).slice(0, 8);
    } catch { hits = []; message = 'Search did not load. Check your connection and type again.'; }
    if (!q.value.trim()) return;
    results.replaceChildren(...hits.map(({ s }) => {
      const li = document.createElement('li'), a = document.createElement('a'), b = document.createElement('b'), span = document.createElement('span');
      const at = Math.max(0, s.text.toLowerCase().indexOf(words[0]) - 30);
      a.href = s.url; b.textContent = s.img || s.title === s.page ? s.title : `${s.title} (${s.page})`;
      span.textContent = s.img ? s.text : (at ? '…' : '') + s.text.slice(at, at + 90).trim() + '…';
      const box = document.createElement('span'); box.append(b, span);
      if (s.img) { const i = new Image(); i.src = s.img; i.alt = ''; i.style.setProperty('--c', '#' + s.color); a.append(i); }
      a.append(box); li.append(a); return li;
    }));
    if (!hits.length) { const li = document.createElement('li'); li.className = 'none'; li.textContent = message; results.append(li); }
    results.hidden = false;
  };
  q.onkeydown = e => {
    if (e.key === 'Escape') { results.hidden = true; }
    if (e.key === 'Enter') results.querySelector('a')?.click();
  };
  document.addEventListener('click', e => { if (!e.target.closest('.search') || e.target.closest('#results a')) results.hidden = true; });

  // The bark bar on the How to play page
  const btn = $('#bark');
  if (btn) {
    const fill = $('#fill'), result = $('#result');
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
      result.textContent = pct >= 95 ? `${pct}%. Perfect bark! It goes to your furthest zone.` : `${pct}%. Your bark lands in zone ${Math.min(6, Math.floor(level / .95 * 6) + 1)}.`;
    };
    const cancel = () => { if (!start) return; cancelAnimationFrame(raf); start = 0; btn.classList.remove('on'); btn.textContent = 'Hold to bark'; fill.style.transform = 'scaleX(0)'; };
    btn.onpointerdown = e => { if (e.button) return; btn.setPointerCapture(e.pointerId); press(); };
    btn.onpointerup = release; btn.onpointercancel = cancel; btn.onblur = cancel;
    btn.oncontextmenu = e => e.preventDefault();
    btn.onkeydown = e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!e.repeat) press(); } };
    btn.onkeyup = e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); release(); } };
  }

  // Guides menu closes when you click elsewhere or press Escape
  const guides = $('.guides');
  document.addEventListener('click', e => { if (!e.target.closest('.guides')) guides.open = false; });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') guides.open = false; });

  // ---------- 3D ----------
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const viewer = () => import(base + '/assets/viewer.js');
  // A named baddie has two colors of her own
  const own = el => el.dataset.glow ? { named: [el.dataset.dark, el.dataset.glow], sparkle: el.dataset.glow } : {};
  const slugOf = n => n.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  // Runs a drawing loop only while the canvas is on screen
  const run = (stage, box, each) => {
    let on = false, last = 0;
    const tick = now => {
      if (!on) return;
      const dt = Math.min((now - last) / 1000, .05); last = now;
      stage.size(box.clientWidth, box.clientHeight); each?.(dt); stage.draw(now / 1000, dt);
      requestAnimationFrame(tick);
    };
    new IntersectionObserver(([e]) => { const was = on; on = e.isIntersecting; if (on && !was) { last = performance.now(); requestAnimationFrame(tick); } }).observe(box);
  };

  // Home: the limited baddie of this week, live on stage
  const card = $('#week');
  if (card) {
    const name = pick('baddie', week), tile = document.querySelector(`[data-slug="${slugOf(name)}"]`);
    if (tile) {
      card.hidden = false; card.href = tile.href; card.style.setProperty('--c', tile.style.getPropertyValue('--c'));
      const img = card.querySelector('img'); img.src = tile.querySelector('img').src;
      const clock = $('#clock'), left = () => {
        const s = Math.max(0, Math.floor((startOf(week + 1) - Date.now()) / 1000)), two = n => String(n).padStart(2, '0');
        clock.textContent = `${Math.floor(s / 86400)}d ${two(Math.floor(s / 3600) % 24)}h ${two(Math.floor(s / 60) % 60)}m ${two(s % 60)}s`;
      };
      left(); setInterval(left, 1000);
      viewer().then(async ({ Stage }) => {
        const box = card.querySelector('.week-stage'), st = new Stage(box.querySelector('canvas'), base);
        await st.show(tile.dataset.kind); st.dress(own(tile)); st.frame = 8.9;
        run(st, box, dt => { if (!calm) st.yaw += dt * .7; });
        requestAnimationFrame(() => requestAnimationFrame(() => { img.style.opacity = 0; }));
      }).catch(() => {});
    }
    for (const [n, slug] of [[name], [pick('boss', week)], [sched.seasons[month % 6].baddie]].map(([n]) => [n, slugOf(n)])) {
      const t = document.querySelector(`.grid [data-slug="${slug}"]`);
      if (t) t.append(Object.assign(document.createElement('span'), { className: 'out', textContent: 'Out now' }));
    }
  }

  // Baddie buttons: on hover the picture becomes the live model
  if (matchMedia('(hover: hover)').matches && !calm && $('.tile')) {
    let stage, canvas, current;
    const enter = async tile => {
      current = tile;
      try {
        const { Stage } = await viewer();
        if (!stage) { canvas = document.createElement('canvas'); stage = new Stage(canvas, base); run2(); }
        await stage.show(tile.dataset.kind);
        if (current !== tile) return;
        stage.dress(own(tile)); stage.frame = 8.7; stage.view = Math.max(8.7, stage.tall + 1);
        stage.yaw = Math.PI - .38; stage.cheer = 0; stage.wantCheer = 1;
        document.querySelectorAll('.live').forEach(x => x.classList.remove('live'));
        const who = tile.querySelector('.who'); who.append(canvas);
        stage.size(480, 640); stage.draw(performance.now() / 1000);
        tile.classList.add('live');
      } catch { /* the picture stays */ }
    };
    const run2 = () => { let last = 0; const tick = now => { const dt = Math.min((now - last) / 1000, .05); last = now; if (current && canvas.isConnected) { stage.yaw += dt * 1.1; stage.draw(now / 1000, dt); } requestAnimationFrame(tick); }; requestAnimationFrame(tick); };
    document.querySelectorAll('.tile').forEach(t => {
      t.addEventListener('pointerenter', () => enter(t));
      t.addEventListener('pointerleave', () => { if (current === t) current = null; t.classList.remove('live'); });
    });
  }

  // A baddie's own page
  const page = $('.baddie');
  if (page) {
    const { kind: type, group, name, glow } = page.dataset, form = $('#pick'), box = $('.stage'), canvas = box.querySelector('canvas');
    const when = $('[data-when]'), kind = { limited: 'baddie', boss: 'boss' }[group];
    let line = '';
    if (kind) {
      for (let i = 0; i < 40 && !line; i++) if (pick(kind, week + i) === name) line = i ? `Out from ${day(startOf(week + i))}` : `Out now, until ${day(startOf(week + 1), time)}`;
    } else if (group === 'season') {
      for (let i = 0; i < 6 && !line; i++) if (sched.seasons[(month + i) % 6].baddie === name) line = i ? `Out in ${new Date(Date.UTC(2000, (month + i) % 12, 15)).toLocaleString('en', { month: 'long' })}` : 'Out this month';
    }
    if (line) { when.textContent = line; when.hidden = false; }

    const tiers = [4, 12, 40, 200, 1200, 8e3, 5e4, 3e5, 2e6, 15e6, 1e8];
    const rgb = ['#bec3cd', '#6ed778', '#50a0ff', '#3ce1e1', '#b45fff', '#ffb92d', '#ff5fc8', '#eb2346', '#14c86e', '#2d2d3c', '#fff5be'];
    const finish = { 5: 'Legendary', 7: 'Ruby', 8: 'Emerald', 9: 'Secret', 10: 'Godly' };
    const shine = { Legendary: '#ffe169', Ruby: '#f00f28', Emerald: '#14d764', Secret: '#c3c3cd', Godly: '#ffffff', Golden: '#ffcd32', Rainbow: '#ff78dc', Galaxy: '#965aff', Lava: '#ff641e', Diamond: '#aaf0ff' };
    const money = n => {
      const [d, w] = n >= 1e21 ? [1e21, 'Sx'] : n >= 1e18 ? [1e18, 'Qi'] : n >= 1e15 ? [1e15, 'Qa'] : n >= 1e12 ? [1e12, ' trillion'] : n >= 1e9 ? [1e9, ' billion'] : n >= 1e6 ? [1e6, ' million'] : [1, ''];
      return '$' + (n / d).toLocaleString('en', { maximumFractionDigits: 2 }) + w;
    };
    let stage;
    const first = form.elements.tier[0].value;
    const roams = group === 'limited', normal = group === 'street';
    const read = () => {
      const f = new FormData(form), tier = +f.get('tier'), look = f.get('look') || '', level = +f.get('level');
      const size = group === 'season' ? (tier === 6 ? 3 : 1) : +f.get('size');
      const mult = +page.dataset.mult * (form.querySelector('[name=city]:checked')?.dataset.mult || 1) * (form.querySelector('[name=look]:checked')?.dataset.mult || 1);
      return { tier, look, level, size, money: tiers[tier] * mult * [.75, 1, 1.5, 3][size] * (1 + .2 * (level - 1)) };
    };
    const update = () => {
      // The other cities have nobody below Very Rare on the street
      if (roams) {
        const away = new FormData(form).get('city') > 1, all = [...form.elements.tier];
        all.forEach(i => { i.disabled = away && +i.value < 3; });
        if (all.find(i => i.checked)?.disabled) all[3].checked = true;
      }
      const s = read();
      $('#income').textContent = money(s.money) + ' per second'; $('#price').textContent = 'Sells for ' + money(s.money * 30); $('#lv').textContent = s.level;
      const look = normal ? finish[s.tier] || s.look || 'base' : 'base';
      document.querySelectorAll('.looks button').forEach(b => b.setAttribute('aria-pressed', b.dataset.look === look));
      if (!stage) return;
      // A special rarity keeps its look, so a ring shows the version
      const ring = normal && s.look && finish[s.tier] ? shine[s.look] : s.level >= 3 ? glow || rgb[s.tier] : null;
      stage.dress({ ...own(page), look, ring, level: s.level, scale: [.75, 1, 1.25, 1.6][s.size], sparkle: glow || shine[s.look] || shine[look] || (s.tier === 6 ? rgb[6] : null) });
      if (stage.rim) stage.rim.material.color.set(rgb[s.tier]);
    };
    form.oninput = update; form.onsubmit = e => e.preventDefault();
    const check = (n, v) => { const x = [...form.elements[n]].find(i => i.value === v); if (x) x.checked = true; };
    document.querySelectorAll('.looks button').forEach(b => b.onclick = () => {
      const l = b.dataset.look, t = Object.keys(finish).find(k => finish[k] === l);
      if (t || l === 'base' || !new FormData(form).get('tier')) check('tier', t || first); else if (finish[new FormData(form).get('tier')]) check('tier', first); check('look', t || l === 'base' ? '' : l); update();
      window.scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' });
    });
    update();

    const woof = $('.woof'); let calmDown;
    $('.bark').onclick = () => {
      woof.classList.remove('go'); void woof.offsetWidth; woof.classList.add('go');
      if (stage) { stage.wantCheer = 1; clearTimeout(calmDown); calmDown = setTimeout(() => { stage.wantCheer = 0; }, 1700); }
    };
    viewer().then(async ({ Stage }) => {
      const st = new Stage(canvas, base, { podium: '#ffd34d' });
      await st.show(type); st.frame = 10.4; st.view = 10.4;
      stage = st; update();
      let drag = null, speed = 0, idle = 0;
      canvas.onpointerdown = e => { drag = e.clientX; speed = 0; canvas.setPointerCapture(e.pointerId); };
      canvas.onpointermove = e => { if (drag === null) return; const d = (e.clientX - drag) * .011; drag = e.clientX; st.yaw += d; speed = d * 45; idle = 0; };
      canvas.onpointerup = canvas.onpointercancel = () => { drag = null; };
      run(st, box, dt => {
        if (drag !== null) return;
        idle += dt; st.yaw += speed * dt; speed *= Math.exp(-dt * 3);
        if (!calm && idle > .6) st.yaw += dt * .45;
      });
      requestAnimationFrame(() => requestAnimationFrame(() => box.classList.add('live')));
    }).catch(() => {});
  }
})();
