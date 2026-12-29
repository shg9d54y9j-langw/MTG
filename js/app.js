/* UI-Logik */
(() => {
  const { data: D, cards: C, engine: E, api } = MTG;
  const PRECONS = window.MTG_PRECONS || [];
  const $ = (s, root = document) => root.querySelector(s);
  const $$ = (s, root = document) => [...root.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  const store = {
    get(k, d) { try { const v = localStorage.getItem('cw:' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem('cw:' + k, JSON.stringify(v)); } catch { /* ignorieren */ } },
  };

  const state = {
    cur: store.get('cur', 'eur'),
    anThemes: new Set(),
    wz: { colors: new Set(), bracket: 2, themes: new Set(), budget: 'mid' },
    pc: { query: '', colors: new Set(), sort: 'new', shown: 24, current: null, r: null },
    nc: { ready: false, cache: new Map(), cards: [], query: '', colors: new Set(), src: 'all', sort: 'new', loading: 0, shown: 96, truncated: false },
  };
  const fmt = (v, cur = state.cur) => E.fmt(v, cur);
  const capLabel = (v) => (isFinite(v) ? `≤ ${fmt(v)}` : 'Kein Limit');

  // ---------------- Tabs ----------------
  const indicator = $('.tab-indicator');
  function moveIndicator() {
    const a = $('.tab-btn.active');
    if (!a) return;
    indicator.style.width = a.offsetWidth + 'px';
    indicator.style.transform = `translateX(${a.offsetLeft}px)`;
  }
  function showTab(name) {
    $$('.tab-btn').forEach((x) => x.classList.toggle('active', x.dataset.tab === name));
    $$('.tab').forEach((t) => t.classList.toggle('active', t.id === 'tab-' + name));
    store.set('tab', name);
    moveIndicator();
    if (name === 'new' && state.nc.ready && !state.nc.cards.length) loadNew();
    // Precon-Raster (und seine Bilder) erst laden, wenn der Tab geöffnet wird
    if (name === 'precon' && state.pc.ready && !state.pc.rendered) { state.pc.rendered = true; renderPrecons(); }
  }
  $$('.tab-btn').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));
  addEventListener('resize', moveIndicator);
  document.fonts?.ready.then(moveIndicator);
  showTab(store.get('tab', 'home'));

  // ---------------- Währung ----------------
  const curSel = $('#currency');
  curSel.value = state.cur;
  curSel.addEventListener('change', () => {
    state.cur = curSel.value;
    store.set('cur', state.cur);
    fillCaps();
    renderBudgets();
  });

  // ---------------- Formular-Elemente ----------------
  $$('.bracket-select').forEach((sel) => {
    sel.innerHTML = D.BRACKETS.map((b) => `<option value="${b.n}">${b.n} – ${esc(b.name)}</option>`).join('');
    sel.value = sel.id === 'pc-bracket' ? '2' : '3';
  });
  function fillCaps() {
    $$('.cap-select').forEach((sel) => {
      const prev = sel.value || (sel.id === 'pc-cap' ? '3' : '0');
      sel.innerHTML = D.CARD_CAPS.map((v, i) => `<option value="${i}">${esc(capLabel(v))}</option>`).join('');
      sel.value = prev;
    });
  }
  fillCaps();

  function themeChips(container, set, typalInput, max) {
    container.innerHTML = D.THEMES.map((t) => `<button type="button" class="chip" data-id="${t.id}">${esc(t.name)}</button>`).join('');
    container.addEventListener('click', (ev) => {
      const b = ev.target.closest('.chip');
      if (!b) return;
      const id = b.dataset.id;
      if (set.has(id)) set.delete(id);
      else {
        if (max && set.size >= max) return flash(container, `Maximal ${max} Themes.`);
        set.add(id);
      }
      b.classList.toggle('on', set.has(id));
      typalInput.classList.toggle('hidden', !set.has('typal'));
    });
  }
  themeChips($('#an-themes'), state.anThemes, $('#an-typal'), 0);
  themeChips($('#wz-themes'), state.wz.themes, $('#wz-typal'), 3);

  function flash(el, msg) {
    const n = document.createElement('div');
    n.className = 'status error';
    n.textContent = msg;
    el.after(n);
    setTimeout(() => n.remove(), 1800);
  }

  // Farben (Assistent)
  const colorBox = $('#wz-colors');
  colorBox.innerHTML = D.COLORS.map((c) => `<button type="button" class="mana-btn ${c.k}" data-k="${c.k}">${c.k.toUpperCase()}<span>${esc(c.name)}</span></button>`).join('');
  colorBox.addEventListener('click', (ev) => {
    const b = ev.target.closest('.mana-btn');
    if (!b) return;
    const k = b.dataset.k;
    state.wz.colors.has(k) ? state.wz.colors.delete(k) : state.wz.colors.add(k);
    b.classList.toggle('on', state.wz.colors.has(k));
  });

  // Brackets (Assistent)
  const bBox = $('#wz-brackets');
  bBox.innerHTML = D.BRACKETS.map((b) => `<button type="button" class="option" data-n="${b.n}"><strong>${b.n} · ${esc(b.name)}</strong><small>${esc(b.desc)}</small></button>`).join('');
  const setBracket = (n) => { state.wz.bracket = n; $$('.option', bBox).forEach((o) => o.classList.toggle('on', +o.dataset.n === n)); };
  bBox.addEventListener('click', (ev) => { const o = ev.target.closest('.option'); if (o) setBracket(+o.dataset.n); });
  setBracket(2);

  // Budget (Assistent)
  const budBox = $('#wz-budget');
  function renderBudgets() {
    budBox.innerHTML = D.BUDGETS.map((b) => {
      const desc = isFinite(b.perCard) ? `≤ ${fmt(b.perCard)} pro Karte · ~${fmt(b.total)} gesamt` : b.desc;
      return `<button type="button" class="option ${state.wz.budget === b.id ? 'on' : ''}" data-id="${b.id}"><strong>${esc(b.name)}</strong><small>${esc(desc)}</small></button>`;
    }).join('');
  }
  budBox.addEventListener('click', (ev) => {
    const o = ev.target.closest('.option');
    if (!o) return;
    state.wz.budget = o.dataset.id;
    $$('.option', budBox).forEach((x) => x.classList.toggle('on', x === o));
  });
  renderBudgets();

  // Autocomplete
  function autocomplete(input, list) {
    let t;
    input.addEventListener('input', () => {
      clearTimeout(t);
      t = setTimeout(async () => {
        try {
          const names = await api.autocomplete(input.value.trim());
          list.innerHTML = names.map((n) => `<option value="${esc(n)}">`).join('');
        } catch { /* egal */ }
      }, 300);
    });
  }
  autocomplete($('#cmdr-input'), $('#cmdr-suggest'));
  autocomplete($('#qb-cmdr'), $('#qb-suggest'));

  const deckArea = $('#decklist');
  deckArea.value = store.get('decklist', '');
  deckArea.addEventListener('input', () => store.set('decklist', deckArea.value));

  // ---------------- Hover-Vorschau ----------------
  const preview = $('#card-preview');
  const canHover = matchMedia('(hover: hover)').matches;
  document.addEventListener('mouseover', (ev) => {
    const el = ev.target.closest('[data-img]');
    if (!canHover || !el || !el.dataset.img) return;
    preview.innerHTML = `<img src="${esc(el.dataset.img)}" alt="">`;
    preview.style.display = 'block';
  });
  document.addEventListener('mouseout', (ev) => { if (ev.target.closest('[data-img]')) preview.style.display = 'none'; });
  document.addEventListener('mousemove', (ev) => {
    if (preview.style.display !== 'block') return;
    const w = 265, h = 355;
    let x = ev.clientX + 22, y = ev.clientY - h / 2;
    if (x + w > innerWidth) x = ev.clientX - w - 12;
    y = Math.max(10, Math.min(innerHeight - h - 10, y));
    preview.style.left = x + 'px';
    preview.style.top = y + 'px';
  });

  // ---------------- Render-Helfer ----------------
  const pips = (id) => (id && id.length ? [...id] : ['c']).map((k) => `<span class="pip ${k}" title="${k.toUpperCase()}"></span>`).join('');
  const roleTags = (tags) => ['ramp', 'draw', 'removal', 'counter', 'wipe', 'tutor', 'theme']
    .filter((k) => tags && tags.has(k)).map((k) => `<span class="tag">${esc(D.CATEGORY_NAMES[k])}</span>`).join(' ');

  function cardItem(card, { cls = '', why = '', price, check, cur = state.cur } = {}) {
    const p = price !== undefined ? price : C.price(card, cur);
    const gc = C.isGameChanger(card) ? ' <span class="tag gc">Game Changer</span>' : '';
    const cb = check ? `<input type="checkbox" class="pick" data-kind="${check}" data-name="${esc(card.name)}" title="Für neue Liste übernehmen">` : '';
    return `<div class="citem ${cls}">
      <img loading="lazy" src="${esc(C.image(card, 'small'))}" alt="" data-img="${esc(C.image(card))}">
      <div class="meta">
        <a class="name" href="${esc(card.scryfall_uri || '#')}" target="_blank" rel="noopener" data-img="${esc(C.image(card))}">${esc(card.name)}</a>
        <div class="why">${why}${gc}</div>
      </div>
      <div class="price">${fmt(p, cur)}</div>
      ${cb}
    </div>`;
  }

  function setStatus(el, msg, kind) {
    el.textContent = msg || '';
    el.className = 'status' + (kind ? ' ' + kind : '');
  }

  function statBox(k, v, target, opts = {}) {
    let cls = '';
    let bar = '';
    if (target != null) {
      const lo = opts.lo ?? target - 1, hi = opts.hi ?? Infinity;
      cls = v >= lo && v <= hi ? 'good' : v >= target - 3 ? 'warn' : 'bad';
      bar = `<span class="bar" style="width:${Math.min(100, (v / target) * 100)}%"></span>`;
    }
    return `<div class="stat ${cls}"><div class="v">${esc(v)}</div><div class="k">${esc(k)}</div>${target != null ? `<div class="t">Richtwert ${target}</div>` : ''}${bar}</div>`;
  }

  function addWhy(c, themes) {
    const bits = [];
    if (c.edh) bits.push(`${Math.round(c.edh.inclusion * 100)} % der Decks` + (c.edh.synergy > 0.05 ? ` · +${Math.round(c.edh.synergy * 100)} % Synergie` : ''));
    const th = C.themeMatches(c.card, themes || []);
    if (th.length) bits.push('Theme: ' + th.map((t) => t.name).join(', '));
    return esc(bits.join(' · ')) + ' ' + roleTags(c.tags);
  }

  // ---------------- Analyse-Ansicht (wiederverwendbar) ----------------
  function analysisHeader(r, kicker) {
    const T = D.TARGETS;
    const id = E.identityOf(r.commanders);
    const maxCurve = Math.max(1, ...r.curve);
    const estName = D.BRACKETS.find((b) => b.n === r.bracketEstimate)?.name || '';
    const bracketCls = r.bracketEstimate > r.rules.n ? 'bad' : 'good';
    return `<section class="panel card-section">
      <div class="cmdr-head">
        ${r.commanders.map((c) => `<img src="${esc(C.image(c))}" alt="${esc(c.name)}" data-img="${esc(C.image(c, 'large'))}">`).join('')}
        <div class="info">
          ${kicker ? `<div class="kicker">${esc(kicker)}</div>` : ''}
          <h2>${r.commanders.map((c) => esc(c.name)).join(' & ')}</h2>
          <div class="tags">${pips(id)} <span class="tag">${r.deckSize} Karten</span> <span class="tag">Ø Manawert ${r.avgCmc.toFixed(2)}</span>
            <span class="tag ${bracketCls}">Bracket ≈ ${r.bracketEstimate} (${esc(estName)})</span>
            <span class="tag ${r.gcs.length > r.rules.maxGC ? 'bad' : 'gc'}">${r.gcs.length} Game Changer</span>
            ${r.themes.map((t) => `<span class="tag accent">${esc(t.name)}</span>`).join(' ')}
            ${r.edhrecUsed ? '<span class="tag good">EDHREC-Daten</span>' : '<span class="tag">nur Scryfall</span>'}</div>
          <div class="stats">
            ${statBox('Länder', r.counts.land, T.lands, { lo: 35, hi: 39 })}
            ${statBox('Rampe', r.counts.ramp, T.ramp)}
            ${statBox('Kartenvorteil', r.counts.draw, T.draw)}
            ${statBox('Interaktion', r.interaction, T.interaction)}
            ${statBox('Board Wipes', r.counts.wipe, T.wipe, { lo: 2 })}
            ${statBox('Kreaturen', r.counts.creature)}
            <div class="stat"><div class="v">${fmt(r.totalPrice, r.cur)}</div><div class="k">Deckpreis</div>${r.unknownPrices ? `<div class="t">${r.unknownPrices} ohne Preis</div>` : ''}</div>
          </div>
          ${r.issues.length ? `<ul class="issues">${r.issues.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>` : ''}
          ${r.gcs.length ? `<p class="sub" style="margin:12px 0 0">Game Changer: ${r.gcs.map(esc).join(', ')}</p>` : ''}
        </div>
      </div>
      <h3 style="margin-top:26px">Manakurve</h3>
      <div class="curve">${r.curve.map((n, i) => `<div class="bar"><span class="n">${n}</span><div class="fill" style="height:${(n / maxCurve) * 78}%;animation-delay:${i * 0.04}s"></div><span class="x">${i === 7 ? '7+' : i}</span></div>`).join('')}</div>
    </section>`;
  }

  function analysisBody(r) {
    const cur = r.cur;
    let html = `<section class="panel card-section">
      <h3>Empfohlene Cuts ${r.mustCut ? `<span class="tag bad">${r.mustCut} Karte(n) müssen raus</span>` : ''}</h3>
      <p class="sub">Sortiert nach Priorität – oben zuerst prüfen. Haken setzen, um die Karte aus der neuen Liste zu nehmen.</p>
      <div class="clist">${r.cuts.map((c) => cardItem(c.card, { cls: 'cut', check: 'cut', price: c.price, cur, why: esc(c.reasons.join(' · ')) })).join('')}</div>
    </section>`;

    html += `<section class="panel card-section"><h3>Empfohlene Adds</h3>`;
    r.deficitAdds.forEach((d) => {
      html += `<div class="deficit"><h4>${esc(d.label)} <span class="tag warn">${d.have} / ${d.target}</span></h4>
        <div class="clist">${d.cards.map((c) => cardItem(c.card, { cls: 'add', check: 'add', price: c.price, cur, why: addWhy(c, r.themes) })).join('') || '<p class="sub">Keine passenden Karten im Budget gefunden.</p>'}</div></div>`;
    });
    html += `<div class="deficit"><h4>Synergie &amp; Staples für deinen Commander</h4>
      <div class="clist">${r.synergyAdds.map((c) => cardItem(c.card, { cls: 'add', check: 'add', price: c.price, cur, why: addWhy(c, r.themes) })).join('') || '<p class="sub">Keine Vorschläge gefunden.</p>'}</div></div>
    </section>`;

    if (r.swaps.length) {
      html += `<section class="panel card-section"><h3>Budget-Alternativen</h3><p class="sub">Karten über deinem Preislimit und günstigere Ersatzkarten mit ähnlicher Rolle.</p>`;
      r.swaps.forEach((s) => {
        html += `<div class="swap">${cardItem(s.from.card, { cls: 'cut', price: s.from.price, cur, why: esc(D.CATEGORY_NAMES[s.role] || '') })}
          <span class="arrow">→</span>
          ${s.to ? cardItem(s.to.card, { cls: 'add', price: s.to.price, cur, why: addWhy(s.to, r.themes) }) : '<div class="citem"><span class="why">Keine günstige Alternative gefunden</span></div>'}</div>`;
      });
      html += `</section>`;
    }

    html += `<section class="panel card-section"><h3>Neue Liste erstellen</h3>
      <p class="sub">Hake oben Adds und Cuts an und exportiere die angepasste Liste.</p>
      <div class="export-row"><button type="button" class="btn primary" data-act="export">Angepasste Liste kopieren</button>
      <button type="button" class="btn" data-act="apply">Im Analyzer öffnen</button><span class="status" data-msg></span></div></section>`;
    return html;
  }

  function bindExport(out, r) {
    const msg = $('[data-msg]', out);
    $('[data-act="export"]', out)?.addEventListener('click', () => copyText(modifiedList(r, out), msg));
    $('[data-act="apply"]', out)?.addEventListener('click', () => {
      deckArea.value = modifiedList(r, out);
      store.set('decklist', deckArea.value);
      $('#cmdr-input').value = '';
      showTab('analyze');
      scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  function modifiedList(r, root) {
    const cuts = new Set($$('.pick[data-kind="cut"]:checked', root).map((x) => x.dataset.name));
    const adds = [...new Set($$('.pick[data-kind="add"]:checked', root).map((x) => x.dataset.name))];
    return listText(r.commanders, r.entries.filter((e) => !cuts.has(e.card.name)).map((e) => [e.card.name, e.qty]), adds);
  }

  function listText(commanders, entries, adds = []) {
    const lines = ['Commander', ...commanders.map((c) => `1 ${c.name || c}`), '', 'Deck'];
    entries.forEach(([n, q]) => lines.push(`${q} ${n}`));
    adds.forEach((n) => lines.push(`1 ${n}`));
    return lines.join('\n');
  }

  async function copyText(text, msgEl) {
    try {
      await navigator.clipboard.writeText(text);
      setStatus(msgEl, 'In die Zwischenablage kopiert ✓');
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); setStatus(msgEl, 'Kopiert ✓'); } catch { setStatus(msgEl, 'Kopieren nicht möglich', 'error'); }
      ta.remove();
    }
  }

  // =====================================================================
  //  ANALYSE
  // =====================================================================
  $('#analyze-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const btn = $('#analyze-btn');
    const st = $('#an-status');
    const out = $('#an-results');
    btn.disabled = true;
    try {
      const r = await E.analyze({
        text: deckArea.value,
        commanderName: $('#cmdr-input').value.trim(),
        bracket: +$('#an-bracket').value,
        cap: D.CARD_CAPS[+$('#an-cap').value],
        cur: state.cur,
        themeIds: [...state.anThemes],
        typal: $('#an-typal').value,
        autoThemes: true,
        status: (m) => setStatus(st, m, 'busy'),
      });
      out.innerHTML = analysisHeader(r) + analysisBody(r);
      bindExport(out, r);
      setStatus(st, r.edhrecUsed ? 'Fertig – mit EDHREC-Daten.' : 'Fertig – EDHREC nicht erreichbar, Empfehlungen basieren auf Scryfall-Daten.');
      if (innerWidth < 960) out.scrollIntoView({ behavior: 'smooth' });
    } catch (e) {
      console.error(e);
      setStatus(st, e.message || String(e), 'error');
    } finally {
      btn.disabled = false;
    }
  });

  $('#example-btn').addEventListener('click', () => {
    const p = PRECONS.find((x) => /Lathril/.test(x.c[0])) || PRECONS[0];
    deckArea.value = p ? preconText(p) : '';
    store.set('decklist', deckArea.value);
  });

  // =====================================================================
  //  PRECONS
  // =====================================================================
  const preconText = (p) => listText(p.c, p.k.map((x) => (Array.isArray(x) ? x : [x, 1])));
  const preconSize = (p) => p.c.length + p.k.reduce((s, x) => s + (Array.isArray(x) ? x[1] : 1), 0);

  const pcColors = $('#pc-colors');
  pcColors.innerHTML = ['w', 'u', 'b', 'r', 'g', 'c'].map((k) => `<button type="button" class="${k}" data-k="${k}" title="${k === 'c' ? 'Farblos' : D.COLORS.find((c) => c.k === k).name}">${k.toUpperCase()}</button>`).join('');
  pcColors.addEventListener('click', (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    const k = b.dataset.k;
    state.pc.colors.has(k) ? state.pc.colors.delete(k) : state.pc.colors.add(k);
    b.classList.toggle('on', state.pc.colors.has(k));
    state.pc.shown = 24;
    renderPrecons();
  });
  let searchT;
  $('#pc-search').addEventListener('input', (ev) => {
    clearTimeout(searchT);
    searchT = setTimeout(() => { state.pc.query = ev.target.value.trim().toLowerCase(); state.pc.shown = 24; renderPrecons(); }, 120);
  });
  $('#pc-sort').addEventListener('change', (ev) => { state.pc.sort = ev.target.value; renderPrecons(); });
  $('#pc-more').addEventListener('click', () => { state.pc.shown += 24; renderPrecons(true); });

  function filteredPrecons() {
    const q = state.pc.query;
    const cols = state.pc.colors;
    let list = PRECONS.filter((p) => {
      if (q && !`${p.n} ${p.c.join(' ')} ${p.sn} ${p.s}`.toLowerCase().includes(q)) return false;
      if (cols.size) {
        if (cols.has('c')) { if (p.ci) return false; } else if (![...cols].every((k) => p.ci.includes(k))) return false;
      }
      return true;
    });
    if (state.pc.sort === 'old') list = [...list].sort((a, b) => (a.d || '').localeCompare(b.d || ''));
    if (state.pc.sort === 'name') list = [...list].sort((a, b) => a.n.localeCompare(b.n));
    return list;
  }

  function renderPrecons(append) {
    const grid = $('#pc-grid');
    const list = filteredPrecons();
    const shown = list.slice(0, state.pc.shown);
    $('#pc-count').textContent = `${list.length} von ${PRECONS.length} Precons`;
    const start = append ? grid.children.length : 0;
    const html = shown.slice(start).map((p, i) => {
      const idx = PRECONS.indexOf(p);
      return `<button type="button" class="precon-tile" data-idx="${idx}" style="animation-delay:${Math.min(i, 12) * 0.03}s">
        <div class="art"><img alt="" data-cmdr="${esc(p.c[0])}"><span class="year">${esc((p.d || '').slice(0, 4))}</span></div>
        <div class="body">
          <div class="pn">${esc(p.n)}</div>
          <div class="pc">${p.c.map(esc).join(' & ')}</div>
          <div class="ps"><span>${esc(p.sn)}</span><span>${pips(p.ci)}</span></div>
        </div>
      </button>`;
    }).join('');
    if (append) grid.insertAdjacentHTML('beforeend', html);
    else grid.innerHTML = html || '<div class="empty" style="grid-column:1/-1">Keine Precons gefunden.</div>';
    $('#pc-more').classList.toggle('hidden', shown.length >= list.length);
    loadArts(shown.slice(start));
  }

  async function loadArts(list) {
    if (!list.length) return;
    try {
      const { cards } = await api.getCards(list.map((p) => p.c[0]));
      $$('#pc-grid img[data-cmdr]:not([src])').forEach((img) => {
        const c = cards.get(img.dataset.cmdr.toLowerCase());
        if (!c) return;
        img.onload = () => img.classList.add('loaded');
        img.src = C.image(c, 'art_crop');
      });
    } catch (e) { console.warn('Bilder konnten nicht geladen werden', e); }
  }

  $('#pc-grid').addEventListener('click', (ev) => {
    const t = ev.target.closest('.precon-tile');
    if (t) openPrecon(PRECONS[+t.dataset.idx]);
  });
  $('#pc-back').addEventListener('click', () => {
    $('#pc-detail').classList.add('hidden');
    $('#pc-browse').classList.remove('hidden');
    state.pc.current = null;
  });
  $('#pc-run').addEventListener('click', () => state.pc.current && runPrecon());

  function openPrecon(p) {
    state.pc.current = p;
    $('#pc-browse').classList.add('hidden');
    $('#pc-detail').classList.remove('hidden');
    $('#pc-head').innerHTML = '';
    $('#pc-results').innerHTML = '';
    scrollTo({ top: 0, behavior: 'smooth' });
    runPrecon();
  }

  let pcRun = 0;
  async function runPrecon() {
    const p = state.pc.current;
    const run = ++pcRun;
    const st = $('#pc-status');
    const out = $('#pc-results');
    const btn = $('#pc-run');
    btn.disabled = true;
    out.innerHTML = `<div class="empty"><div class="empty-icon">✦</div><p>Analysiere <strong>${esc(p.n)}</strong> …</p></div>`;
    try {
      const r = await E.analyze({
        text: preconText(p),
        bracket: +$('#pc-bracket').value,
        cap: D.CARD_CAPS[+$('#pc-cap').value],
        cur: state.cur,
        themeIds: [],
        autoThemes: true,
        status: (m) => setStatus(st, m, 'busy'),
      });
      if (run !== pcRun) return;
      state.pc.r = r;
      const kicker = `Precon · ${p.n} · ${p.sn} · ${(p.d || '').slice(0, 4)}`;
      out.innerHTML = analysisHeader(r, kicker) + upgradePackage(r) + analysisBody(r) +
        `<section class="panel card-section" id="pc-rebuild"><h3>Umbau-Ideen: anderer Commander</h3>
          <p class="sub">Commander, die mit möglichst vielen Karten dieses Precons funktionieren – ideal, wenn du mit wenig Aufwand etwas Neues bauen willst.</p>
          <div id="pc-ideas"><p class="status busy">Suche Alternativen …</p></div></section>
        <div id="pc-rebuild-result" class="results"></div>`;
      bindExport(out, r);
      bindUpgrade(out, r, p);
      setStatus(st, '');
      loadIdeas(r, p, run);
    } catch (e) {
      console.error(e);
      if (run === pcRun) { setStatus(st, e.message || String(e), 'error'); out.innerHTML = ''; }
    } finally {
      btn.disabled = false;
    }
  }

  function upgradePairs(r) {
    const n = +$('#pc-size').value;
    const seen = new Set();
    const adds = [...r.deficitAdds.filter((d) => d.key !== 'land').flatMap((d) => d.cards), ...r.synergyAdds]
      .filter((c) => !c.tags.has('land') && !seen.has(c.card.name) && seen.add(c.card.name));
    const cuts = r.cuts.filter((c) => !c.tags.has('land'));
    const len = Math.min(n, adds.length, cuts.length);
    return Array.from({ length: len }, (_, i) => ({ cut: cuts[i], add: adds[i] }));
  }

  function upgradePackage(r) {
    const pairs = upgradePairs(r);
    if (!pairs.length) return '';
    const cost = pairs.reduce((s, x) => s + (x.add.price || 0), 0);
    return `<section class="panel card-section" id="pc-upgrade">
      <h3>Schnelles Upgrade-Paket <span class="tag accent">${pairs.length} Tausche</span></h3>
      <p class="sub">Die wirkungsvollsten Tausche für dein Budget – schwächste Karte raus, stärkste passende Karte rein.</p>
      ${pairs.map((x) => `<div class="swap">
        ${cardItem(x.cut.card, { cls: 'cut', price: x.cut.price, cur: r.cur, why: esc(x.cut.reasons[0] || '') })}
        <span class="arrow">→</span>
        ${cardItem(x.add.card, { cls: 'add', price: x.add.price, cur: r.cur, why: addWhy(x.add, r.themes) })}
      </div>`).join('')}
      <div class="swap-total"><span>Kosten des Pakets: ${fmt(cost, r.cur)}</span>
        <span class="export-row" style="margin:0">
          <button type="button" class="btn small primary" data-up="list">Upgedatete Liste kopieren</button>
          <button type="button" class="btn small" data-up="buy">Einkaufsliste kopieren</button>
          <button type="button" class="btn small" data-up="open">Im Analyzer öffnen</button>
        </span></div>
      <p class="status" data-up-msg></p>
    </section>`;
  }

  function bindUpgrade(out, r, p) {
    const pairs = upgradePairs(r);
    const msg = $('[data-up-msg]', out);
    const text = () => {
      const cut = new Set(pairs.map((x) => x.cut.card.name));
      return listText(r.commanders, r.entries.filter((e) => !cut.has(e.card.name)).map((e) => [e.card.name, e.qty]), pairs.map((x) => x.add.card.name));
    };
    $('[data-up="list"]', out)?.addEventListener('click', () => copyText(text(), msg));
    $('[data-up="buy"]', out)?.addEventListener('click', () => copyText(pairs.map((x) => `1 ${x.add.card.name}`).join('\n'), msg));
    $('[data-up="open"]', out)?.addEventListener('click', () => {
      deckArea.value = text();
      store.set('decklist', deckArea.value);
      $('#cmdr-input').value = '';
      showTab('analyze');
      scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  async function loadIdeas(r, p, run) {
    const box = $('#pc-ideas');
    try {
      const ideas = await E.rebuildIdeas({
        commanders: r.commanders, entries: r.entries, themes: r.themes, cur: r.cur,
        status: (m) => { if (run === pcRun && box) box.innerHTML = `<p class="status busy">${esc(m)}</p>`; },
      });
      if (run !== pcRun) return;
      if (!ideas.length) { box.innerHTML = '<p class="sub">Keine passenden Alternativen gefunden.</p>'; return; }
      const nonland = r.entries.filter((e) => !e.tags.has('land')).length;
      box.innerHTML = `<div class="cmdr-grid">${ideas.map((e, i) => `<div class="cmdr-card">
        <img loading="lazy" draggable="false" src="${esc(C.image(e.card))}" alt="${esc(e.card.name)}" data-img="${esc(C.image(e.card, 'large'))}">
        <div class="nm">${esc(e.card.name)}</div>
        <div class="tags">${pips((e.card.color_identity || []).map((x) => x.toLowerCase()))} <span class="tag">${fmt(e.price, r.cur)}</span></div>
        <div class="themes">${[...e.sources].map((s) => `<span class="tag ${s === 'Schon im Deck' ? 'good' : 'accent'}">${esc(s)}</span>`).join('')}</div>
        <div class="facts">
          <b>${e.keep}</b> von ${nonland} Nichtländern bleiben spielbar${e.offColor ? ` · <b>${e.offColor}</b> fallen wegen Farben raus` : ''}<br>
          ${e.overlap != null ? `<b>${e.overlap}</b> Karten werden mit ihm/ihr oft gespielt<br>` : ''}
          ${e.tags && e.tags.length ? `Typische Themes: ${e.tags.map(esc).join(', ')}` : e.themes.length ? `Passt zu: ${e.themes.map(esc).join(', ')}` : ''}
        </div>
        <button type="button" class="btn small primary" data-i="${i}">Umbau planen</button>
      </div>`).join('')}</div>`;
      $$('.cmdr-card .btn', box).forEach((b) => b.addEventListener('click', () => planRebuild(r, p, ideas[+b.dataset.i].card, b)));
    } catch (e) {
      console.error(e);
      if (box) box.innerHTML = `<p class="status error">${esc(e.message || e)}</p>`;
    }
  }

  async function planRebuild(r, p, card, btn) {
    const out = $('#pc-rebuild-result');
    const st = $('#pc-status');
    $$('#pc-ideas .btn').forEach((b) => (b.disabled = true));
    try {
      // Alter Commander wandert in die 99, neuer Commander kommt raus
      const entries = r.entries.filter((e) => e.card.name !== card.name).map((e) => [e.card.name, e.qty]);
      r.commanders.forEach((c) => entries.push([c.name, 1]));
      const res = await E.analyze({
        text: listText([card], entries),
        commanderName: card.name,
        bracket: +$('#pc-bracket').value,
        cap: D.CARD_CAPS[+$('#pc-cap').value],
        cur: state.cur,
        themeIds: [],
        autoThemes: true,
        status: (m) => setStatus(st, m, 'busy'),
      });
      out.innerHTML = analysisHeader(res, `Umbau von „${p.n}“`) + analysisBody(res);
      bindExport(out, res);
      setStatus(st, '');
      out.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (e) {
      console.error(e);
      setStatus(st, e.message || String(e), 'error');
    } finally {
      $$('#pc-ideas .btn').forEach((b) => (b.disabled = false));
    }
  }

  state.pc.ready = true;
  if ($('#tab-precon').classList.contains('active')) { state.pc.rendered = true; renderPrecons(); }

  // =====================================================================
  //  NEUE COMMANDER
  // =====================================================================
  const today = new Date().toISOString().slice(0, 10);
  const deDate = (d) => (d ? new Date(d + 'T00:00:00').toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '');
  const ncSource = (c) => (c.set === 'sld' || /secret lair/i.test(c.set_name || '') ? 'sld' : c.set_type === 'commander' ? 'commander' : 'set');
  const SRC_NAMES = { sld: 'Secret Lair', commander: 'Commander-Precon', set: 'Set' };
  const NC_PAGES = { 30: 2, 90: 4, 180: 7, 365: 12 };
  const NC_STEP = 96;
  // Bei Filterwechsel wieder von vorne anzeigen
  const rerenderNew = () => { state.nc.shown = NC_STEP; renderNew(); };

  const ncColors = $('#nc-colors');
  ncColors.innerHTML = ['w', 'u', 'b', 'r', 'g', 'c'].map((k) => `<button type="button" class="${k}" data-k="${k}" title="${k === 'c' ? 'Farblos' : D.COLORS.find((c) => c.k === k).name}">${k.toUpperCase()}</button>`).join('');
  ncColors.addEventListener('click', (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    const k = b.dataset.k;
    state.nc.colors.has(k) ? state.nc.colors.delete(k) : state.nc.colors.add(k);
    b.classList.toggle('on', state.nc.colors.has(k));
    rerenderNew();
  });
  $('#nc-sources').addEventListener('click', (ev) => {
    const b = ev.target.closest('.chip');
    if (!b) return;
    state.nc.src = b.dataset.src;
    $$('#nc-sources .chip').forEach((x) => x.classList.toggle('on', x === b));
    rerenderNew();
  });
  let ncT;
  $('#nc-search').addEventListener('input', (ev) => {
    clearTimeout(ncT);
    ncT = setTimeout(() => { state.nc.query = ev.target.value.trim().toLowerCase(); rerenderNew(); }, 120);
  });
  $('#nc-sort').addEventListener('change', (ev) => { state.nc.sort = ev.target.value; rerenderNew(); });
  $('#nc-period').addEventListener('change', loadNew);
  $('#nc-more').addEventListener('click', () => { state.nc.shown += NC_STEP; renderNew(); });

  async function loadNew() {
    const days = +$('#nc-period').value;
    const st = $('#nc-status');
    const run = ++state.nc.loading;
    const from = new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);
    try {
      let entry = state.nc.cache.get(days);
      if (!entry) {
        setStatus(st, 'Lade neue Commander von Scryfall …', 'busy');
        $('#nc-list').innerHTML = '';
        const pages = NC_PAGES[days] || 4;
        // Angekündigte Karten separat laden: auch Nachdrucke in kommenden Produkten (ohne Promos)
        const upcoming = await api.search('is:commander date>today -is:digital game:paper -st:promo -st:memorabilia', { pages: 1, order: 'released', dir: 'asc' });
        const list = await api.search(`is:commander -is:reprint -is:digital game:paper date>=${from}`, { pages, order: 'released', dir: 'desc' });
        const seen = new Set();
        const cards = [...upcoming, ...list].filter((c) => {
          const id = c.oracle_id || c.name;
          if (seen.has(id)) return false;
          seen.add(id);
          return true;
        });
        entry = { cards, truncated: list.length >= pages * 175 };
        state.nc.cache.set(days, entry);
      }
      if (run !== state.nc.loading) return;
      state.nc.cards = entry.cards;
      state.nc.truncated = entry.truncated;
      state.nc.shown = NC_STEP;
      setStatus(st, '');
      renderNew();
    } catch (e) {
      console.error(e);
      if (run === state.nc.loading) setStatus(st, e.message || String(e), 'error');
    }
  }

  function filteredNew() {
    const { query: q, colors: cols, src } = state.nc;
    const list = state.nc.cards.filter((c) => {
      if (src === 'upcoming') { if (!(c.released_at > today)) return false; } else if (src !== 'all' && ncSource(c) !== src) return false;
      if (q && !`${c.name} ${C.typeLine(c)} ${c.set_name}`.toLowerCase().includes(q)) return false;
      const ci = (c.color_identity || []).map((x) => x.toLowerCase());
      if (cols.size) {
        if (cols.has('c')) { if (ci.length) return false; } else if (![...cols].every((k) => ci.includes(k))) return false;
      }
      return true;
    });
    const by = {
      new: (a, b) => (b.released_at || '').localeCompare(a.released_at || '') || (a.set_name || '').localeCompare(b.set_name || '') || a.name.localeCompare(b.name),
      pop: (a, b) => (a.edhrec_rank || 1e9) - (b.edhrec_rank || 1e9),
      price: (a, b) => (C.price(b, state.cur) || 0) - (C.price(a, state.cur) || 0),
      name: (a, b) => a.name.localeCompare(b.name),
    };
    return [...list].sort(by[state.nc.sort]);
  }

  function ncCard(c, i) {
    const upcoming = c.released_at > today;
    const src = ncSource(c);
    const ci = (c.color_identity || []).map((x) => x.toLowerCase());
    return `<div class="cmdr-card nc-card" style="animation-delay:${Math.min(i, 12) * 0.03}s">
      <span class="tag badge ${upcoming ? 'warn' : 'good'}">${upcoming ? 'Ab ' + deDate(c.released_at) : 'Neu'}</span>
      <img loading="lazy" src="${esc(C.image(c))}" alt="" data-img="${esc(C.image(c, 'large'))}">
      <div class="nm">${esc(c.name)}</div>
      <div class="meta-line">${esc(C.typeLine(c).split(' // ')[0])}</div>
      <div class="tags">${pips(ci)} <span class="tag ${src === 'sld' ? 'gc' : src === 'commander' ? 'accent' : ''}">${esc(SRC_NAMES[src])}</span> ${C.price(c, state.cur) != null ? `<span class="tag">${fmt(C.price(c, state.cur))}</span>` : ''}</div>
      <div class="meta-line">${esc(c.set_name)} · ${deDate(c.released_at)}</div>
      <div class="row-btns">
        <button type="button" class="btn small primary" data-build="${esc(c.name)}">Deck bauen</button>
        <a class="btn small" href="https://edhrec.com/commanders/${esc(api.slugify(c.name))}" target="_blank" rel="noopener">EDHREC</a>
      </div>
    </div>`;
  }

  function renderNew() {
    const out = $('#nc-list');
    const filtered = filteredNew();
    const total = state.nc.cards.length;
    const isUp = (c) => c.released_at > today;
    const upList = filtered.filter(isUp).sort((a, b) => (a.released_at || '').localeCompare(b.released_at || '') || a.name.localeCompare(b.name));
    const upTotal = state.nc.cards.filter(isUp).length;
    const trunc = state.nc.truncated;
    $('#nc-up-count').textContent = upTotal ? ` (${upTotal})` : '';
    $('#nc-count').textContent = total ? `${filtered.length} von ${total}${trunc ? '+' : ''} neuen Commandern${upList.length ? ` · ${upList.length} davon angekündigt` : ''}${trunc ? ' · Liste gekürzt – für alle den Zeitraum verkleinern' : ''}` : '';

    // „Demnächst“-Leiste immer ganz oben; die Liste darunter zeigt die bereits erschienenen
    const strip = state.nc.src !== 'upcoming' && upList.length
      ? `<section class="panel nc-upcoming-box"><div class="nc-group-head"><h3>Demnächst</h3><span>${upList.length} angekündigte Commander · nach Erscheinungsdatum</span></div>
          <div class="nc-upcoming">${upList.map(ncCard).join('')}</div></section>`
      : '';
    const all = strip ? filtered.filter((c) => !isUp(c)) : filtered;
    $('#nc-more').classList.toggle('hidden', all.length <= state.nc.shown);
    const list = all.slice(0, state.nc.shown);
    if (!list.length) { out.innerHTML = strip || (total ? '<div class="empty">Keine Commander für diesen Filter.</div>' : ''); return; }
    if (state.nc.sort !== 'new' || state.nc.src === 'upcoming') {
      out.innerHTML = `${strip}<div class="nc-grid">${list.map(ncCard).join('')}</div>`;
      return;
    }
    // Nach Set und Erscheinungsdatum gruppieren
    const groups = [];
    list.forEach((c) => {
      const key = c.set + '|' + c.released_at;
      let g = groups[groups.length - 1];
      if (!g || g.key !== key) groups.push((g = { key, name: c.set_name, date: c.released_at, cards: [] }));
      g.cards.push(c);
    });
    out.innerHTML = strip + groups.map((g) => `<section class="nc-group">
      <div class="nc-group-head"><h3>${esc(g.name)}</h3><span>${g.date > today ? 'erscheint ' : ''}${deDate(g.date)} · ${g.cards.length} Commander</span></div>
      <div class="nc-grid">${g.cards.map(ncCard).join('')}</div></section>`).join('');
  }

  $('#nc-list').addEventListener('click', async (ev) => {
    const b = ev.target.closest('[data-build]');
    if (!b) return;
    const card = state.nc.cards.find((c) => c.name === b.dataset.build);
    if (!card) return;
    $('#qb-cmdr').value = card.name;
    showQbCard(card);
    showTab('build');
    scrollTo({ top: 0 });
    await build(card, qbOpts(), $('#qb-status'), $('#qb-results'));
  });

  state.nc.ready = true;
  if ($('#tab-new').classList.contains('active')) loadNew();

  // =====================================================================
  //  ASSISTENT
  // =====================================================================
  function wizardOpts() {
    return {
      colors: ['w', 'u', 'b', 'r', 'g'].filter((k) => state.wz.colors.has(k)),
      exact: $('input[name="colormode"]:checked').value === 'exact',
      themeIds: [...state.wz.themes],
      typal: $('#wz-typal').value.trim(),
      bracket: state.wz.bracket,
      budget: D.BUDGETS.find((b) => b.id === state.wz.budget),
      cur: state.cur,
    };
  }

  $('#wizard-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const st = $('#wz-status');
    const out = $('#wz-results');
    const opts = wizardOpts();
    if (state.wz.themes.has('typal') && !opts.typal) return setStatus(st, 'Bitte einen Kreaturentyp für Typal angeben.', 'error');
    const btn = $('#wizard-form .btn.primary');
    btn.disabled = true;
    try {
      setStatus(st, 'Suche passende Commander …', 'busy');
      const list = await E.suggestCommanders(opts);
      if (!list.length) throw new Error('Keine Commander gefunden – probiere andere Farben oder Themes.');
      out.innerHTML = `<section class="panel card-section"><h3>Passende Commander</h3>
        <p class="sub">Sortiert nach Theme-Passung und Beliebtheit. Wähle einen, um ein Deck zu generieren.</p>
        <div class="cmdr-grid">${list.map((e, i) => `<div class="cmdr-card">
          <img loading="lazy" src="${esc(C.image(e.card))}" alt="${esc(e.card.name)}" data-img="${esc(C.image(e.card, 'large'))}">
          <div class="nm">${esc(e.card.name)}</div>
          <div class="tags">${pips((e.card.color_identity || []).map((x) => x.toLowerCase()))} <span class="tag">${fmt(e.price, opts.cur)}</span></div>
          <div class="themes">${[...e.themes].map((t) => `<span class="tag accent">${esc(t)}</span>`).join('')}</div>
          <button type="button" class="btn primary small" data-i="${i}">Deck bauen</button>
        </div>`).join('')}</div></section>`;
      $$('.cmdr-grid .btn', out).forEach((b) => b.addEventListener('click', () => build(list[+b.dataset.i].card, wizardOpts())));
      setStatus(st, `${list.length} Commander gefunden.`);
      out.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (e) {
      console.error(e);
      setStatus(st, e.message || String(e), 'error');
    } finally {
      btn.disabled = false;
    }
  });

  // ---------------- Schneller Deckbauer: Commander + Budget ----------------
  const QB_STEPS = [50, 75, 100, 150, 200, 300, 500, 750, 1000, 1500, Infinity];
  const qbTotal = () => QB_STEPS[+$('#qb-budget').value];
  const money = (v) => (state.cur === 'eur' ? `${v.toLocaleString('de-DE')} €` : `$${v.toLocaleString('en-US')}`);
  // Höchstpreis pro Karte wächst mit dem Budget (50 € → ~2 €, 150 € → ~7 €, 500 € → ~40 €)
  const perCardFor = (total) => Math.max(0.5, Math.round((total / (25 - Math.min(17, total / 40))) * 2) / 2);
  function qbOpts() {
    const total = qbTotal();
    const budget = isFinite(total)
      ? { id: 'custom', name: `Budget ≈ ${money(total)}`, total, perCard: perCardFor(total) }
      : { id: 'none', name: 'Ohne Preislimit', total: Infinity, perCard: Infinity };
    const must = MTG.cards.parseDecklist($('#qb-must').value);
    const mustInclude = [...must.commanders, ...must.cards.map((c) => c.name)];
    return { themeIds: [], typal: '', bracket: +$('#qb-bracket').value, budget, cur: state.cur, mustInclude };
  }
  function qbLabel() {
    const el = $('#qb-budget');
    const t = qbTotal();
    $('#qb-budget-val').textContent = isFinite(t) ? `≈ ${money(t)}` : 'Unbegrenzt';
    $('#qb-min').textContent = money(QB_STEPS[0]);
    el.style.setProperty('--p', `${(el.value / el.max) * 100}%`);
  }
  $('#qb-budget').addEventListener('input', qbLabel);
  const qbBracketInfo = () => { $('#qb-bracket-info').textContent = (D.BRACKETS.find((b) => b.n === +$('#qb-bracket').value) || {}).info || ''; };
  $('#qb-bracket').addEventListener('change', qbBracketInfo);
  qbBracketInfo();
  $('#qb-must').addEventListener('input', () => {
    const n = MTG.cards.parseDecklist($('#qb-must').value).cards.length;
    $('#qb-must-count').textContent = n ? `(${n})` : '';
  });
  curSel.addEventListener('change', qbLabel);
  qbLabel();

  let qbCard = null;
  let qbPartner = null;
  const isCommander = (c) => /Legendary/.test(C.typeLine(c).split(' // ')[0]) && (C.isCreature(c) || /can be your commander/i.test(C.oracle(c)));
  const isBackground = (c) => /\bBackground\b/.test(C.typeLine(c));
  function renderQbPreview() {
    const cards = [qbCard, qbPartner].filter(Boolean);
    const box = $('#qb-preview');
    if (!cards.length) { box.classList.remove('has-card', 'duo'); box.innerHTML = '<div class="qb-ph"><span>?</span>Commander wählen</div>'; return; }
    const ci = [...new Set(cards.flatMap((c) => (c.color_identity || []).map((x) => x.toLowerCase())))].sort((a, b) => 'wubrg'.indexOf(a) - 'wubrg'.indexOf(b));
    const price = cards.reduce((sum, c) => sum + (C.price(c, state.cur) || 0), 0);
    box.innerHTML = `<div class="qb-imgs">${cards.map((c) => `<img src="${esc(C.image(c))}" alt="${esc(c.name)}" data-img="${esc(C.image(c, 'large'))}">`).join('')}</div>
      <div class="qb-meta"><b>${cards.map((c) => esc(c.name)).join(' &amp; ')}</b><span>${pips(ci)} <span class="tag">${fmt(price)}</span></span></div>`;
    box.classList.add('has-card');
    box.classList.toggle('duo', cards.length > 1);
  }
  function showQbCard(card) {
    qbCard = card;
    renderQbPreview();
    updatePartnerUi();
  }
  async function qbLoad(name) {
    if (!name || name.length < 3) return null;
    try {
      const card = await api.getCard(name);
      if (card && $('#qb-cmdr').value.trim().toLowerCase() === name.toLowerCase()) showQbCard(card);
      return card;
    } catch { return null; }
  }
  // Vorschau, sobald ein Name aus den Vorschlägen gewählt wurde
  $('#qb-cmdr').addEventListener('change', (ev) => qbLoad(ev.target.value.trim()));
  $('#qb-cmdr').addEventListener('input', (ev) => {
    const v = ev.target.value.trim();
    if ([...$('#qb-suggest').options].some((o) => o.value === v)) qbLoad(v);
  });
  $('#qb-cmdr').addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); $('#qb-go').click(); } });
  $('#qb-random').addEventListener('click', async () => {
    const b = $('#qb-random');
    b.disabled = true;
    try {
      const c = await api.random('is:commander f:commander -is:digital');
      if (c) { $('#qb-cmdr').value = c.name; showQbCard(c); }
    } catch { setStatus($('#qb-status'), 'Keine Verbindung zu Scryfall.', 'error'); }
    b.disabled = false;
  });
  // ---------------- Partner / Background ----------------
  const PARTNER_QUERY = {
    partner: 'is:commander f:commander keyword:partner -o:"partner with" -o:"partner—"',
    background: 't:background f:commander',
    companion: 't:"time lord" t:doctor f:commander',
    doctor: 'o:"doctor\'s companion" f:commander',
    isBackground: 'is:commander f:commander o:"choose a background"',
  };
  const PARTNER_HINT = {
    partner: 'Kann mit jedem anderen Commander mit „Partner“ gespielt werden.',
    background: 'Wähle eine Background-Karte als zweiten Commander.',
    companion: 'Kann mit einem „Doctor“ gespielt werden.',
    doctor: 'Kann mit einem „Doctor\'s companion“ gespielt werden.',
    isBackground: 'Braucht einen Commander mit „Choose a Background“.',
    with: 'Hat einen festen Partner – wurde automatisch eingetragen.',
  };
  let partnerFor = null;
  async function updatePartnerUi() {
    const ab = qbCard ? E.partnerAbility(qbCard) : null;
    const btn = $('#qb-add-partner');
    btn.classList.toggle('can', !!ab);
    btn.querySelector('span').textContent = ab ? '✓' : '+';
    const variant = ab && ab.startsWith('variant:') ? ab.slice(8) : null;
    $('#qb-partner-hint').textContent = variant ? `Kann mit Commandern mit „Partner—${variant}“ gespielt werden.` : ab ? PARTNER_HINT[ab] : '';
    if (!qbCard || partnerFor === qbCard.name) return;
    partnerFor = qbCard.name;
    $('#qb-psuggest').innerHTML = '';
    if (ab === 'with') {
      const name = (C.oracle(qbCard).match(/Partner with ([^\n(]+)/i) || [])[1]?.trim().replace(/[.,]$/, '');
      if (name) {
        showPartnerRow(true);
        $('#qb-partner').value = name;
        loadPartner(name);
      }
      return;
    }
    const query = variant ? `is:commander f:commander o:"partner—${variant.replace(/"/g, '')}"` : PARTNER_QUERY[ab];
    if (ab && query) {
      try {
        const list = (await api.search(query, { order: 'edhrec' })).filter((c) => c.name !== qbCard.name).slice(0, 60);
        $('#qb-psuggest').innerHTML = list.map((c) => `<option value="${esc(c.name)}">`).join('');
      } catch { /* offline */ }
    }
  }
  function showPartnerRow(on) {
    $('#qb-partner-row').classList.toggle('hidden', !on);
    $('#qb-add-partner').classList.toggle('hidden', on);
    if (!on) { $('#qb-partner').value = ''; qbPartner = null; renderQbPreview(); }
  }
  async function loadPartner(name) {
    if (!name || name.length < 3) return null;
    try {
      const card = await api.getCard(name);
      if (card && $('#qb-partner').value.trim().toLowerCase() === name.toLowerCase()) { qbPartner = card; renderQbPreview(); }
      return card;
    } catch { return null; }
  }
  $('#qb-add-partner').addEventListener('click', () => { showPartnerRow(true); $('#qb-partner').focus(); });
  $('#qb-partner-x').addEventListener('click', () => showPartnerRow(false));
  $('#qb-partner').addEventListener('change', (ev) => loadPartner(ev.target.value.trim()));
  $('#qb-partner').addEventListener('input', (ev) => {
    const v = ev.target.value.trim();
    if ([...$('#qb-psuggest').options].some((o) => o.value === v)) loadPartner(v);
  });

  $('#qb-go').addEventListener('click', async () => {
    const st = $('#qb-status');
    const name = $('#qb-cmdr').value.trim();
    if (!name) { setStatus(st, 'Bitte zuerst einen Commander wählen.', 'error'); $('#qb-cmdr').focus(); return; }
    const btn = $('#qb-go');
    btn.disabled = true;
    try {
      setStatus(st, 'Lade Commander …', 'busy');
      const card = qbCard && qbCard.name.toLowerCase() === name.toLowerCase() ? qbCard : await qbLoad(name);
      if (!card) throw new Error(`„${name}“ nicht gefunden.`);
      if (!isCommander(card)) throw new Error(`${card.name} kann kein Commander sein (keine legendäre Kreatur).`);
      const opts = qbOpts();
      const pName = $('#qb-partner-row').classList.contains('hidden') ? '' : $('#qb-partner').value.trim();
      if (pName) {
        const partner = qbPartner && qbPartner.name.toLowerCase() === pName.toLowerCase() ? qbPartner : await loadPartner(pName);
        if (!partner) throw new Error(`Partner „${pName}“ nicht gefunden.`);
        if (!isCommander(partner) && !isBackground(partner)) throw new Error(`${partner.name} kann kein Commander sein.`);
        const err = E.partnerError(card, partner);
        if (err) throw new Error(err);
        opts.partner = partner;
      }
      await build(card, opts, st, $('#qb-results'));
    } catch (e) {
      setStatus(st, e.message || String(e), 'error');
    } finally {
      btn.disabled = false;
    }
  });

  async function build(card, opts, statusEl, outEl) {
    const st = statusEl || $('#wz-status');
    const out = outEl || $('#wz-results');
    out.querySelectorAll('.btn').forEach((b) => (b.disabled = true));
    try {
      const deck = await E.buildDeck({ commander: card, ...opts, status: (m) => setStatus(st, m, 'busy') });
      deck.out = out;
      renderDeck(deck);
      setStatus(st, deck.edhrecUsed ? 'Deck erstellt – mit EDHREC-Daten.' : 'Deck erstellt – EDHREC nicht erreichbar, Auswahl basiert auf Scryfall-Daten.');
      $('#deck-result')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (e) {
      console.error(e);
      setStatus(st, e.message || String(e), 'error');
    } finally {
      out.querySelectorAll('.btn').forEach((b) => (b.disabled = false));
    }
  }

  const GROUPS = [
    ['ramp', 'Rampe'], ['draw', 'Kartenvorteil'], ['interaction', 'Interaktion'], ['wipe', 'Board Wipes'],
    ['theme', 'Theme & Synergie'], ['land', 'Länder'],
  ];
  const ROLE_NAMES = Object.fromEntries(GROUPS);

  const deckText = (d) => listText(d.commanders || [d.commander], [...d.cards.map((c) => [c.card.name, 1]), ...d.basics.map((b) => [b.name, b.qty])]);
  let deckView = store.get('deckView', 'visual');
  let curDeck = null;

  function renderDeck(d) {
    curDeck = d;
    const out = d.out || $('#wz-results');
    const old = $('#deck-result');
    const id = d.identity || (d.commander.color_identity || []).map((x) => x.toLowerCase());
    const counts = {};
    d.cards.forEach((c) => (counts[c.role] = (counts[c.role] || 0) + 1));
    const total = d.cards.reduce((s, c) => s + (c.price || 0), 0); // ohne Commander
    d.totalPrice = total;
    const check = E.bracketCheck(d.cards, d.rules);
    const forcedN = d.cards.filter((c) => c.forced).length;

    const html = `<section class="panel card-section" id="deck-result">
      <div class="cmdr-head">
        ${(d.commanders || [d.commander]).map((c) => `<img src="${esc(C.image(c))}" alt="${esc(c.name)}" data-img="${esc(C.image(c, 'large'))}">`).join('')}
        <div class="info">
          <div class="kicker">Dein neues Deck</div>
          <h2>${(d.commanders || [d.commander]).map((c) => esc(c.name)).join(' &amp; ')}</h2>
          <div class="tags">${pips(id)} <span class="tag">${d.size} Karten</span> <span class="tag">Bracket ${d.rules.n} · ${esc(d.rules.name)}</span>
            ${forcedN ? `<span class="tag accent">📌 ${forcedN} Pflichtkarten</span>` : ''}
            ${d.themes.map((t) => `<span class="tag accent">${esc(t.name)}</span>`).join(' ')}
            ${d.edhrecUsed ? '<span class="tag good">EDHREC-Daten</span>' : '<span class="tag">nur Scryfall</span>'}</div>
          <div class="stats">
            ${statBox('Länder', d.landCount, null)}
            ${statBox('Rampe', counts.ramp || 0, null)}
            ${statBox('Kartenvorteil', counts.draw || 0, null)}
            ${statBox('Interaktion', counts.interaction || 0, null)}
            ${statBox('Board Wipes', counts.wipe || 0, null)}
            <div class="stat ${isFinite(d.budget.total) ? (total <= d.budget.total * 1.05 ? 'good' : 'warn') : ''}"><div class="v">${fmt(total, d.cur)}</div><div class="k">Deckpreis (${d.cards.length + d.basics.reduce((s, b) => s + b.qty, 0)} Karten)</div><div class="t">${esc(d.budget.name)}${d.commanderPrice ? ` · ${(d.commanders || []).length > 1 ? 'Commander-Paar' : 'Commander'} +${fmt(d.commanderPrice, d.cur)}` : ''}</div></div>
          </div>
          <div class="bcheck" aria-label="Bracket-Check">
            ${check.map((x) => `<span class="bc ${x.ok ? 'ok' : 'bad'}"><i>${x.ok ? '✓' : '!'}</i>${esc(x.label)}<b>${esc(x.value)}</b></span>`).join('')}
          </div>
          <p class="bsrc">Offizielle Commander-Brackets (Wizards of the Coast) · Game Changer live von Scryfall · Empfehlungen aus EDHREC-Spieldaten inkl. aktueller Trends</p>
          ${d.extraLands || d.forcedIssues?.length ? `<ul class="issues">
            ${d.extraLands ? `<li>Im gewählten Budget gab es zu wenige passende Karten – das Deck enthält daher ${d.landCount} Länder.</li>` : ''}
            ${(d.forcedIssues || []).map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
          <div class="export-row">
            <button type="button" class="btn primary" id="deck-copy">Liste kopieren</button>
            <button type="button" class="btn" id="deck-dl">Als .txt speichern</button>
            <button type="button" class="btn ghost" id="deck-analyze">Im Analyzer öffnen</button>
            <span id="deck-msg" class="status"></span>
          </div>
        </div>
      </div>
      <div class="deck-bar">
        <div class="view-toggle" role="tablist">
          <button type="button" data-view="visual" class="${deckView === 'visual' ? 'on' : ''}">Bilder</button>
          <button type="button" data-view="list" class="${deckView === 'list' ? 'on' : ''}">Liste</button>
        </div>
        <span class="deck-tip">Karte antippen → günstiger &amp; Upgrades</span>
      </div>
      <div class="deck-body"></div>
    </section>`;
    if (old && old.parentElement === out) { old.insertAdjacentHTML('afterend', html); old.remove(); }
    else { old?.remove(); out.insertAdjacentHTML('beforeend', html); }
    renderDeckBody(d);

    $('#deck-copy').addEventListener('click', () => copyText(deckText(d), $('#deck-msg')));
    $('#deck-dl').addEventListener('click', () => {
      const blob = new Blob([deckText(d)], { type: 'text/plain' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = api.slugify(d.commander.name) + '.txt';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
    $('#deck-analyze').addEventListener('click', () => {
      deckArea.value = deckText(d);
      store.set('decklist', deckArea.value);
      $('#an-bracket').value = String(d.rules.n);
      showTab('analyze');
      scrollTo({ top: 0 });
    });
  }

  function renderDeckBody(d) {
    const body = $('#deck-result .deck-body');
    if (!body) return;
    const groups = GROUPS.map(([role, name]) => {
      const items = d.cards.filter((c) => c.role === role).sort((a, b) => (a.card.cmc || 0) - (b.card.cmc || 0) || a.card.name.localeCompare(b.card.name));
      const basics = role === 'land' ? d.basics : [];
      const n = items.length + basics.reduce((s, b) => s + b.qty, 0);
      return { role, name, items, basics, n };
    }).filter((g) => g.n);

    if (deckView === 'visual') {
      body.innerHTML = groups.map((g) => `<div class="vgroup"><h4>${esc(g.name)} <span>${g.n}</span></h4><div class="vgrid">
        ${g.items.map((c) => `<button type="button" class="vcard${c.forced ? ' forced' : ''}" data-card="${esc(c.card.name)}" aria-label="${esc(c.card.name)} – Alternativen anzeigen">
          <img loading="lazy" src="${esc(C.image(c.card))}" alt="">
          ${c.forced ? '<span class="vpin" title="Pflichtkarte">📌</span>' : ''}${(c.trend || 0) > 1 ? '<span class="vtrend" title="Im Trend">🔥</span>' : ''}
          <span class="vprice">${c.price != null ? fmt(c.price, d.cur) : '–'}</span></button>`).join('')}
        ${g.basics.map((b) => `<div class="vcard basic">${b.card ? `<img loading="lazy" src="${esc(C.image(b.card))}" alt="">` : ''}<span class="vqty">${b.qty}×</span></div>`).join('')}
      </div></div>`).join('');
    } else {
      body.innerHTML = `<div class="deck-cols">${groups.map((g) => `<div class="deck-group"><h4>${esc(g.name)} · ${g.n}</h4>
        ${g.items.map((c) => `<button type="button" class="deck-line" data-card="${esc(c.card.name)}" data-img="${esc(C.image(c.card))}"><span class="dl-n">${c.forced ? '📌 ' : ''}${esc(c.card.name)}</span><span class="p">${c.price != null ? fmt(c.price, d.cur) : ''}</span></button>`).join('')}
        ${g.basics.map((b) => `<div class="deck-line"><span class="dl-n">${b.qty}× ${esc(b.name)}</span></div>`).join('')}</div>`).join('')}</div>`;
    }
  }

  const onDeckClick = (ev) => {
    const v = ev.target.closest('[data-view]');
    if (v && curDeck) {
      deckView = v.dataset.view;
      store.set('deckView', deckView);
      $$('#deck-result .view-toggle button').forEach((b) => b.classList.toggle('on', b === v));
      renderDeckBody(curDeck);
      return;
    }
    const c = ev.target.closest('[data-card]');
    if (c && curDeck) openSheet(c.dataset.card);
  };
  $('#wz-results').addEventListener('click', onDeckClick);
  $('#qb-results').addEventListener('click', onDeckClick);

  // ---------------- Kartenfenster: günstigere Alternativen & Upgrades ----------------
  const sheet = document.createElement('div');
  sheet.className = 'sheet hidden';
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');
  document.body.appendChild(sheet);
  let sheetAlts = new Map();
  let sheetRef = null;

  function closeSheet() {
    sheet.classList.add('hidden');
    document.documentElement.classList.remove('sheet-open');
    sheetRef = null;
  }
  sheet.addEventListener('click', (ev) => {
    if (ev.target === sheet || ev.target.closest('[data-sx]')) return closeSheet();
    const s = ev.target.closest('[data-swap]');
    if (s) swapCard(s.dataset.swap);
  });
  addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && !sheet.classList.contains('hidden')) closeSheet(); });

  function altItem(c, ref, d) {
    const delta = (c.price ?? 0) - (ref.price ?? 0);
    const tags = ['ramp', 'draw', 'removal', 'counter', 'wipe', 'tutor', 'theme'].filter((k) => c.tags.has(k)).slice(0, 2)
      .map((k) => `<span class="tag">${esc(D.CATEGORY_NAMES[k])}</span>`).join('');
    return `<div class="alt">
      <img loading="lazy" src="${esc(C.image(c.card, 'small'))}" alt="" data-img="${esc(C.image(c.card))}">
      <div class="alt-meta"><a href="${esc(c.card.scryfall_uri || '#')}" target="_blank" rel="noopener" data-img="${esc(C.image(c.card))}">${esc(c.card.name)}</a>
        <span class="alt-tags">${(c.trend || 0) > 1 ? '<span class="tag warn">🔥 Im Trend</span>' : ''}${C.isGameChanger(c.card) ? '<span class="tag gc">Game Changer</span>' : ''}${tags}</span></div>
      <div class="alt-price">${c.price != null ? fmt(c.price, d.cur) : '–'}<small class="${delta < 0 ? 'down' : 'up'}">${delta < 0 ? '−' : '+'}${fmt(Math.abs(delta), d.cur)}</small></div>
      <button type="button" class="btn small primary" data-swap="${esc(c.card.name)}">Tauschen</button>
    </div>`;
  }

  async function openSheet(name) {
    const d = curDeck;
    const ref = d.cards.find((c) => c.card.name === name);
    if (!ref) return;
    sheetRef = ref;
    sheetAlts = new Map();
    sheet.classList.remove('hidden');
    document.documentElement.classList.add('sheet-open');
    const loading = '<div class="pwall-loading"><span></span><span></span><span></span></div>';
    sheet.innerHTML = `<div class="sheet-card">
      <button type="button" class="sheet-x" data-sx aria-label="Schließen">✕</button>
      <div class="sheet-top">
        <img src="${esc(C.image(ref.card))}" alt="${esc(ref.card.name)}">
        <div class="sheet-info">
          <div class="kicker">${esc(ROLE_NAMES[ref.role] || '')}</div>
          <h3>${esc(ref.card.name)}</h3>
          <div class="tags"><span class="tag">${ref.price != null ? fmt(ref.price, d.cur) : 'ohne Preis'}</span>
            ${ref.forced ? '<span class="tag accent">📌 Pflichtkarte</span>' : ''}
            ${(ref.trend || 0) > 1 ? '<span class="tag warn">🔥 Im Trend</span>' : ''}
            ${C.isGameChanger(ref.card) ? '<span class="tag gc">Game Changer</span>' : ''}</div>
          <p class="sheet-text">${esc(C.typeLine(ref.card))}</p>
          <a href="${esc(ref.card.scryfall_uri || '#')}" target="_blank" rel="noopener">Auf Scryfall ansehen ↗</a>
        </div>
      </div>
      <div class="sheet-sec"><h4>💰 Günstiger <small>gleiche Rolle, weniger Geld</small></h4><div class="alt-list" data-alt="cheaper">${loading}</div></div>
      <div class="sheet-sec"><h4>⬆️ Upgrades <small>stärker laut Spieldaten</small></h4><div class="alt-list" data-alt="upgrades">${loading}</div></div>
    </div>`;
    try {
      const res = await E.alternatives(d, ref);
      if (sheetRef !== ref) return;
      [...res.cheaper, ...res.upgrades].forEach((c) => sheetAlts.set(c.card.name, c));
      const fill = (key, list, empty) => {
        $(`[data-alt="${key}"]`, sheet).innerHTML = list.length ? list.map((c) => altItem(c, ref, d)).join('') : `<p class="sub" style="margin:4px 0">${empty}</p>`;
      };
      fill('cheaper', res.cheaper, ref.price != null && ref.price < 0.3 ? 'Diese Karte ist schon sehr günstig.' : 'Keine günstigere Karte mit ähnlicher Funktion gefunden.');
      fill('upgrades', res.upgrades, 'Diese Karte gehört bereits zu den besten Optionen.');
    } catch {
      $$('.alt-list', sheet).forEach((x) => (x.innerHTML = '<p class="sub">Keine Verbindung – Alternativen brauchen Internet.</p>'));
    }
  }

  function swapCard(name) {
    const d = curDeck;
    const ref = sheetRef;
    const cand = sheetAlts.get(name);
    if (!d || !ref || !cand) return;
    const i = d.cards.indexOf(ref);
    if (i < 0) return;
    d.cards[i] = { ...cand, role: ref.role };
    closeSheet();
    renderDeck(d);
    const card = $(`#deck-result [data-card="${CSS.escape(cand.card.name)}"]`);
    if (card) {
      card.scrollIntoView({ behavior: 'smooth', block: 'center' });
      card.classList.add('swapped');
    }
    setStatus($('#deck-msg'), `${ref.card.name} → ${cand.card.name} getauscht ✓`);
  }

  // =====================================================================
  //  DECK BAUEN: Modus „Selbst bauen“ (Farben → Commander → Karten wählen)
  // =====================================================================
  const COMBOS = {
    '': 'Farblos', w: 'Mono-Weiß', u: 'Mono-Blau', b: 'Mono-Schwarz', r: 'Mono-Rot', g: 'Mono-Grün',
    wu: 'Azorius', ub: 'Dimir', br: 'Rakdos', rg: 'Gruul', wg: 'Selesnya', wb: 'Orzhov', ur: 'Izzet', bg: 'Golgari', wr: 'Boros', ug: 'Simic',
    wub: 'Esper', ubr: 'Grixis', brg: 'Jund', wrg: 'Naya', wug: 'Bant', wbg: 'Abzan', wur: 'Jeskai', ubg: 'Sultai', wbr: 'Mardu', urg: 'Temur',
    wubr: 'Vier Farben ohne Grün', ubrg: 'Vier Farben ohne Weiß', wbrg: 'Vier Farben ohne Blau', wurg: 'Vier Farben ohne Schwarz', wubg: 'Vier Farben ohne Rot',
    wubrg: 'Alle fünf Farben',
  };
  const SB_TARGETS = [['land', 'Länder', 36], ['ramp', 'Rampe', 10], ['draw', 'Kartenvorteil', 10], ['interaction', 'Interaktion', 9], ['wipe', 'Board Wipes', 3]];
  const SB_PRICES = [[Infinity, 'Jeder Preis'], [1, '≤ 1 €'], [5, '≤ 5 €'], [20, '≤ 20 €']];
  const sb = {
    colors: new Set(), exact: true, cmdrs: [], cmdrShown: 36,
    commander: null, pool: null, entryFor: null, deck: new Map(), basics: {},
    cap: Infinity, q: '', shown: 60, loadRun: 0,
    steps: [], step: 0, themeFn: null, themeCards: {},
  };
  const firstFace = (c) => C.typeLine(c).split(' // ')[0];
  // Feste Bauschritte; die Themes des Commanders kommen nach den Artefakten dazu
  const SB_BASE = {
    land: { id: 'land', name: 'Landbase', icon: '⛰', target: 36, tip: 'Das Fundament: 36–38 Länder. Wähle passende Dual-, Fetch- und Utility-Länder und ergänze unten die Standardländer.', test: (e) => e.role === 'land' },
    artifacts: { id: 'artifacts', name: 'Artefakte', icon: '⚙', target: 8, tip: 'Manasteine und nützliche Artefakte – sie beschleunigen dein Spiel und halten dich im Rennen.', test: (e) => e.role !== 'land' && /Artifact/.test(firstFace(e.card)) },
    top: { id: 'top', name: 'Top Cards', icon: '★', target: 10, tip: 'Die meistgespielten Karten mit diesem Commander laut EDHREC – sortiert nach Spielquote.', test: (e) => e.role !== 'land' && (e.inclusion || 0) >= 0.2, sort: (a, b) => (b.inclusion || 0) - (a.inclusion || 0) },
    synergy: { id: 'synergy', name: 'High Synergy', icon: '⚡', target: 10, tip: 'Karten, die mit diesem Commander deutlich häufiger gespielt werden als sonst – sortiert nach Synergie (EDHREC).', test: (e) => e.role !== 'land' && ((e.synergy || 0) >= 0.15 || e.lists.some((l) => /synergy|lift/i.test(l))), sort: (a, b) => (b.synergy || 0) - (a.synergy || 0) },
    ramp: { id: 'ramp', name: 'Rampe', icon: '⤴', target: 10, tip: 'Mehr Mana: Land-Suche, Treasure, Mana-Kreaturen. Zusammen mit den Manasteinen etwa 10 Karten.', test: (e) => e.role !== 'land' && e.tags.has('ramp') },
    draw: { id: 'draw', name: 'Kartenvorteil', icon: '✋', target: 10, tip: 'Damit dir nie die Karten ausgehen – etwa 10 Karten, die ziehen oder Vorteil erzeugen.', test: (e) => e.tags.has('draw') },
    interaction: { id: 'interaction', name: 'Interaktion', icon: '⚔', target: 9, tip: 'Removal und Counter gegen Bedrohungen der Gegner – etwa 8–10 Karten.', test: (e) => e.tags.has('removal') || e.tags.has('counter') },
    wipe: { id: 'wipe', name: 'Board Wipes', icon: '💥', target: 3, tip: 'Notbremsen, wenn das Spielfeld kippt – 2–4 Karten.', test: (e) => e.tags.has('wipe') },
    all: { id: 'all', name: 'Alle Karten', icon: '☰', target: 99, tip: 'Alle Vorschläge auf einen Blick – fülle die letzten Plätze.', test: () => true },
  };
  function buildSteps(tagLinks, commander) {
    let themes = (tagLinks || []).slice(0, 5).map((t) => ({
      id: 't:' + t.slug, name: t.name, icon: '✦', target: 10, theme: t.slug,
      tip: `Ein Kernthema von ${commander.name} laut EDHREC${t.count ? ` (${t.count.toLocaleString('de-DE')} Decks)` : ''}. Die Karten stammen aus EDHRECs Themenseite für genau diesen Commander.`,
    }));
    if (!themes.length) {
      // Ohne EDHREC: Themes aus dem Text des Commanders ableiten
      themes = D.THEMES.filter((t) => t.rx && t.rx.test(C.oracle(commander) + ' ' + C.typeLine(commander))).slice(0, 4).map((t) => ({
        id: 't:' + t.id, name: t.name, icon: '✦', target: 10, tip: `Passt zum Text von ${commander.name}.`, test: (e) => C.themeMatches(e.card, [t]).length > 0,
      }));
    }
    const B = SB_BASE;
    const edhLists = sb.pool && sb.pool.some((e) => e.inclusion != null) ? [B.top, B.synergy] : [];
    return [B.land, B.artifacts, ...themes, ...edhLists, B.ramp, B.draw, B.interaction, B.wipe, B.all];
  }
  const curStep = () => sb.steps[sb.step] || SB_BASE.all;
  const inStep = (step, e) => (step.theme ? (sb.themeCards[step.theme] || []).includes(e) : step.test(e));
  function stepCount(step) {
    let n = 0;
    sb.deck.forEach((e) => { if (inStep(step, e)) n++; });
    if (step.id === 'land' || step.id === 'all') n += Object.values(sb.basics).reduce((x, y) => x + y, 0);
    return n;
  }
  const sbKey = () => ['w', 'u', 'b', 'r', 'g'].filter((k) => sb.colors.has(k)).join('');

  // Moduswahl
  $('#build-mode').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-mode]');
    if (!b) return;
    $$('#build-mode button').forEach((x) => x.classList.toggle('on', x === b));
    $('#mode-auto').classList.toggle('hidden', b.dataset.mode !== 'auto');
    $('#mode-self').classList.toggle('hidden', b.dataset.mode !== 'self');
    store.set('buildMode', b.dataset.mode);
    if (b.dataset.mode === 'self') sbUpdateResume();
  });
  if (store.get('buildMode', 'auto') === 'self') $('#build-mode [data-mode="self"]').click();

  // Schritt 1: Farben
  $('#sb-mana').innerHTML = D.COLORS.map((c) => `<button type="button" class="mana-btn ${c.k}" data-k="${c.k}">${c.k.toUpperCase()}<span>${esc(c.name)}</span></button>`).join('');
  const sbCombo = () => { $('#sb-combo-name').textContent = COMBOS[sbKey()] || sbKey().toUpperCase(); };
  $('#sb-mana').addEventListener('click', (ev) => {
    const b = ev.target.closest('.mana-btn');
    if (!b) return;
    const k = b.dataset.k;
    sb.colors.has(k) ? sb.colors.delete(k) : sb.colors.add(k);
    b.classList.toggle('on', sb.colors.has(k));
    sbCombo();

  });
  sbCombo();

  // Commander direkt suchen
  const sbMsg = document.createElement('p');
  sbMsg.className = 'status';
  $('.sb-direct').after(sbMsg);
  let sbAcT;
  $('#sb-cmdr-q').addEventListener('input', (ev) => {
    clearTimeout(sbAcT);
    const v = ev.target.value.trim();
    if ([...$('#sb-cmdr-qlist').options].some((o) => o.value === v)) return sbDirect();
    sbAcT = setTimeout(async () => {
      try { $('#sb-cmdr-qlist').innerHTML = (await api.autocomplete(v)).map((n) => `<option value="${esc(n)}">`).join(''); } catch { /* offline */ }
    }, 250);
  });
  async function sbDirect() {
    const name = $('#sb-cmdr-q').value.trim();
    if (!name) return setStatus(sbMsg, 'Bitte einen Commander eingeben.', 'error');
    const btn = $('#sb-cmdr-go');
    btn.disabled = true;
    setStatus(sbMsg, 'Suche Commander …', 'busy');
    try {
      const card = await api.getCard(name);
      if (!card) throw new Error(`„${name}“ nicht gefunden.`);
      if (!isCommander(card)) throw new Error(`${card.name} kann kein Commander sein (keine legendäre Kreatur).`);
      setStatus(sbMsg, '');
      startWork(card, []);
    } catch (e) {
      setStatus(sbMsg, e.message || String(e), 'error');
    } finally {
      btn.disabled = false;
    }
  }
  $('#sb-cmdr-go').addEventListener('click', sbDirect);
  $('#sb-cmdr-q').addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); sbDirect(); } });

  // Schritt 2: Commander der Farbkombi
  $('#sb-find').addEventListener('click', async () => {
    const btn = $('#sb-find');
    btn.disabled = true;
    const key = sbKey() || 'c';
    sb.exact = $('#sb-exact').checked;
    const step = $('#sb-step-cmdr');
    step.classList.remove('hidden');
    $('#sb-cmdr-grid').innerHTML = '<div class="pwall-loading"><span></span><span></span><span></span></div>';
    try {
      sb.cmdrs = await api.search(`is:commander f:commander -is:digital id${sb.exact ? '=' : '<='}${key}`, { pages: 2, order: 'edhrec' });
      sb.cmdrShown = 36;
      $('#sb-cmdr-filter').value = '';
      renderSbCmdrs();
      step.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (e) {
      $('#sb-cmdr-grid').innerHTML = `<p class="status error">${esc(e.message || e)}</p>`;
    } finally {
      btn.disabled = false;
    }
  });
  function renderSbCmdrs() {
    const q = $('#sb-cmdr-filter').value.trim().toLowerCase();
    const list = sb.cmdrs.filter((c) => !q || `${c.name} ${C.typeLine(c)}`.toLowerCase().includes(q));
    $('#sb-cmdr-count').textContent = `${list.length} Commander · ${COMBOS[sbKey()] || ''}`;
    $('#sb-cmdr-grid').innerHTML = list.slice(0, sb.cmdrShown).map((c, i) => `<button type="button" class="sb-cmdr" data-pick="${esc(c.name)}" style="animation-delay:${Math.min(i, 12) * 0.03}s">
      <img loading="lazy" src="${esc(C.image(c))}" alt="" data-img="${esc(C.image(c, 'large'))}">
      <span class="nm">${esc(c.name)}</span>
      <span class="tags">${pips((c.color_identity || []).map((x) => x.toLowerCase()))}${C.price(c, state.cur) != null ? ` <span class="tag">${fmt(C.price(c, state.cur))}</span>` : ''}</span>
    </button>`).join('') || '<p class="sub">Keine Commander gefunden.</p>';
    $('#sb-cmdr-more').classList.toggle('hidden', list.length <= sb.cmdrShown);
  }
  $('#sb-cmdr-filter').addEventListener('input', () => { sb.cmdrShown = 36; renderSbCmdrs(); });
  $('#sb-cmdr-more').addEventListener('click', () => { sb.cmdrShown += 36; renderSbCmdrs(); });
  $('#sb-cmdr-grid').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-pick]');
    if (!b) return;
    const card = sb.cmdrs.find((c) => c.name === b.dataset.pick);
    if (card) startWork(card, []);
  });

  // Schritt 3: Arbeitsbereich
  async function startWork(card, restore) {
    sb.commander = card;
    sb.deck = new Map();
    sb.basics = {};
    sb.cap = Infinity; sb.q = ''; sb.shown = 60;
    sb.steps = buildSteps([], card); sb.step = 0; sb.themeFn = null; sb.themeCards = {};
    $('#sb-q').value = '';
    $('#sb-step-colors').classList.add('hidden');
    $('#sb-step-cmdr').classList.add('hidden');
    $('#sb-work').classList.remove('hidden');
    $('#sb-cmdr-img').src = C.image(card);
    $('#sb-cmdr-img').dataset.img = C.image(card, 'large');
    $('#sb-cmdr-name').textContent = card.name;
    const ci = (card.color_identity || []).map((x) => x.toLowerCase());
    $('#sb-cmdr-tags').innerHTML = `${pips(ci)} <span class="tag">${esc(COMBOS[['w', 'u', 'b', 'r', 'g'].filter((k) => ci.includes(k)).join('')] || '')}</span>`;
    renderSbTools();
    renderSbSteps();
    renderSbStepHead();
    renderSbDeck();
    $('#sb-work').scrollIntoView({ behavior: 'smooth', block: 'start' });
    const run = ++sb.loadRun;
    $('#sb-grid').innerHTML = '';
    setStatus($('#sb-status'), 'Lade Vorschläge …', 'busy');
    try {
      const res = await E.suggestions({ commanders: [card], cur: state.cur, status: (m) => run === sb.loadRun && setStatus($('#sb-status'), m, 'busy') });
      if (run !== sb.loadRun) return;
      sb.pool = res.entries;
      sb.entryFor = res.entryFor;
      sb.themeFn = res.themeCards;
      sb.steps = buildSteps(res.tagLinks, card);
      setStatus($('#sb-status'), `${res.entries.length} Vorschläge${res.edhrecUsed ? ' · mit EDHREC-Spieldaten' : ''}`);
      // gespeichertes Deck wiederherstellen
      if (restore && restore.length) {
        const names = restore.filter(([n]) => !D.BASICS_SET.has(n)).map(([n]) => n);
        const { cards } = await api.getCards(names);
        restore.forEach(([n, q]) => {
          if (D.BASICS_SET.has(n)) { sb.basics[n] = q; return; }
          const c = cards.get(n.toLowerCase());
          if (c) sb.deck.set(c.name, sb.pool.find((e) => e.card.name === c.name) || sb.entryFor(c));
        });
      }
      renderSbSteps();
      goStep(0);
      renderSbDeck();
    } catch (e) {
      setStatus($('#sb-status'), e.message || String(e), 'error');
    }
  }
  $('#sb-change').addEventListener('click', () => {
    $('#sb-work').classList.add('hidden');
    $('#sb-step-colors').classList.remove('hidden');
    if (sb.cmdrs.length) $('#sb-step-cmdr').classList.remove('hidden');
    sbUpdateResume();
    $('#sb-step-colors').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  sb.view = store.get('sbView', 'list');
  function renderSbView() {
    $('#sb-grid').classList.toggle('dense', sb.view === 'dense');
    $('#sb-grid').classList.toggle('as-list', sb.view === 'list');
    $$('#sb-view [data-view]').forEach((b) => b.classList.toggle('on', b.dataset.view === sb.view));
  }
  renderSbView();
  $('#sb-view').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-view]');
    if (!b) return;
    sb.view = b.dataset.view;
    store.set('sbView', sb.view);
    sb.shown = sb.view === 'dense' ? 120 : sb.view === 'list' ? 40 : 60;
    renderSbView();
    renderSbGrid();
  });
  function renderSbTools() {
    $('#sb-prices').innerHTML = SB_PRICES.map(([v, n], i) => `<button type="button" class="chip${sb.cap === v ? ' on' : ''}" data-cap="${i}">${n}</button>`).join('');
  }
  // ---------------- Bauschritte ----------------
  function renderSbSteps() {
    $('#sb-steps').innerHTML = sb.steps.map((st, i) => {
      const n = stepCount(st);
      const done = st.id !== 'all' && n >= st.target;
      return `<button type="button" class="sb-stepbtn${i === sb.step ? ' on' : ''}${done ? ' done' : ''}${st.theme ? ' theme' : ''}" data-step="${i}" role="tab" aria-selected="${i === sb.step}">
        <span class="si">${done ? '✓' : st.icon}</span><span class="sn">${esc(st.name)}</span><span class="sc">${n}${st.id === 'all' ? '' : '/' + st.target}</span></button>`;
    }).join('');
    const on = $('#sb-steps .sb-stepbtn.on');
    const bar = $('#sb-steps');
    if (on) bar.scrollTo({ left: on.offsetLeft - (bar.clientWidth - on.offsetWidth) / 2, behavior: motion() ? 'smooth' : 'auto' });
  }
  function renderSbStepHead() {
    const st = curStep();
    const n = stepCount(st);
    const ci = sb.commander ? (sb.commander.color_identity || []).map((x) => x.toLowerCase()) : [];
    const basics = st.id === 'land' ? `<div class="sbd-basics"><span>Standardländer</span>${(ci.length ? ci : ['c']).map((k) => {
      const name = D.BASICS[k];
      return `<div class="sbd-basic"><i class="pip ${k}"></i><button type="button" data-basic="${name}" data-d="-1" aria-label="${name} weniger">−</button><b>${sb.basics[name] || 0}</b><button type="button" data-basic="${name}" data-d="1" aria-label="${name} mehr">+</button></div>`;
    }).join('')}<button type="button" class="btn small" data-sb="landfill">Länder auf 36 auffüllen</button></div>` : '';
    $('#sb-stephead').innerHTML = `<div class="sh-top"><span class="sh-icon">${st.icon}</span>
        <div class="sh-text"><div class="kicker">Schritt ${sb.step + 1} von ${sb.steps.length}</div><h3>${esc(st.name)}</h3></div>
        <div class="sh-count"><b>${n}</b>${st.id === 'all' ? ' / 99' : ` / ${st.target}`}</div></div>
      <div class="sbd-bar"><span style="width:${Math.min(100, (n / st.target) * 100)}%"></span></div>
      <p class="sh-tip">${esc(st.tip)}</p>${basics}`;
    const next = sb.steps[sb.step + 1];
    $('#sb-next').textContent = next ? `Weiter: ${next.name} →` : 'Fertig – Deck ansehen';
    $('#sb-prev').disabled = sb.step === 0;
  }
  async function goStep(i) {
    sb.step = Math.max(0, Math.min(sb.steps.length - 1, i));
    sb.shown = 60;
    renderSbSteps();
    renderSbStepHead();
    const st = curStep();
    if (st.theme && !sb.themeCards[st.theme] && sb.themeFn) {
      $('#sb-grid').innerHTML = '';
      setStatus($('#sb-status'), `Lade „${st.name}“-Karten von EDHREC …`, 'busy');
      try {
        sb.themeCards[st.theme] = await sb.themeFn(st.theme);
        setStatus($('#sb-status'), `${sb.themeCards[st.theme].length} Karten für „${st.name}“`);
      } catch {
        sb.themeCards[st.theme] = [];
        setStatus($('#sb-status'), 'Themenseite nicht erreichbar.', 'error');
      }
      if (curStep() !== st) return;
      renderSbSteps();
      renderSbStepHead();
    }
    renderSbGrid();
    if (!st.theme || sb.themeCards[st.theme].length) setStatus($('#sb-status'), `${sbFiltered().length} Karten für „${st.name}“`);
  }
  $('#sb-steps').addEventListener('click', (ev) => { const b = ev.target.closest('[data-step]'); if (b) goStep(+b.dataset.step); });
  $('#sb-prev').addEventListener('click', () => { goStep(sb.step - 1); $('#sb-steps').scrollIntoView({ behavior: 'smooth', block: 'start' }); });
  $('#sb-next').addEventListener('click', () => {
    if (sb.step >= sb.steps.length - 1) {
      $('[data-sbtab="deck"]').click();
      return $('#sb-deck').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    goStep(sb.step + 1);
    $('#sb-steps').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  $('#sb-stephead').addEventListener('click', (ev) => {
    const bb = ev.target.closest('[data-basic]');
    if (bb) {
      const n = bb.dataset.basic;
      sb.basics[n] = Math.max(0, (sb.basics[n] || 0) + +bb.dataset.d);
      return refreshSb();
    }
    if (ev.target.closest('[data-sb="landfill"]')) fillLands(Math.max(0, 36 - stepCount(SB_BASE.land)));
  });
  function refreshSb() { renderSbSteps(); renderSbStepHead(); renderSbDeck(); }

  // ---------------- Bauplan-Coach: Deck ausbalancieren ----------------
  const COLOR_NAMES = { w: 'Weiß', u: 'Blau', b: 'Schwarz', r: 'Rot', g: 'Grün' };
  function sbBalance() {
    const cards = [...sb.deck.values()];
    const nonland = cards.filter((e) => e.role !== 'land');
    const basicsN = Object.values(sb.basics).reduce((x, y) => x + y, 0);
    const lands = cards.length - nonland.length + basicsN;
    const avg = nonland.length ? nonland.reduce((s, e) => s + (e.card.cmc || 0), 0) / nonland.length : 0;
    const landT = nonland.length >= 20 ? (avg >= 3.6 ? 38 : avg <= 2.6 ? 34 : avg <= 3 ? 35 : 36) : 36;
    const B = SB_BASE;
    const cnt = (st) => cards.filter((e) => st.test(e)).length;
    const core = (e) => B.ramp.test(e) || B.draw.test(e) || B.interaction.test(e) || B.wipe.test(e);
    const cats = [
      { id: 'land', name: 'Länder', n: lands, t: landT, max: landT + 2, why: `Bei Ø Manawert ${avg ? avg.toFixed(1).replace('.', ',') : '–'} sind ${landT} Länder ideal – so kommst du zuverlässig auf deine Drops.` },
      { id: 'ramp', name: 'Rampe', n: cnt(B.ramp), t: 10, max: 15, why: 'Mana-Beschleunigung, damit Commander und große Zauber früh kommen.' },
      { id: 'draw', name: 'Kartenvorteil', n: cnt(B.draw), t: 10, max: 16, why: 'Damit dir im Mittel- und Endspiel nie die Karten ausgehen.' },
      { id: 'interaction', name: 'Interaktion', n: cnt(B.interaction), t: 9, max: 14, why: 'Removal & Counter: gezielte Antworten auf die gefährlichsten Karten der Gegner.' },
      { id: 'wipe', name: 'Board Wipes', n: cnt(B.wipe), t: 3, max: 5, why: 'Notbremse, wenn ein Gegner davonzieht.' },
    ];
    const coreT = 10 + 10 + 9 + 3;
    cats.push({ id: 'top', name: 'Synergie', n: nonland.filter((e) => !core(e)).length, t: 99 - landT - coreT, max: 99, why: 'Deine Strategie: Karten, die mit dem Commander zusammenspielen und Spiele gewinnen.' });
    cats.forEach((c) => { c.state = c.n >= c.t * 0.9 && c.n <= c.max ? 'ok' : c.n > c.max ? 'high' : 'low'; c.miss = Math.max(0, c.t - c.n); });
    const score = Math.round((cats.reduce((s, c) => s + Math.min(1, c.n / c.t) * (c.n > c.max ? 0.8 : 1), 0) / cats.length) * 100);
    // Kurve & Farben
    const tips = [];
    const early = nonland.filter((e) => (e.card.cmc || 0) <= 2).length;
    const heavy = nonland.filter((e) => (e.card.cmc || 0) >= 6).length;
    if (nonland.length >= 15) {
      if (avg > 3.6) tips.push(['warn', `Kurve sehr hoch (Ø ${avg.toFixed(2).replace('.', ',')}). Tausche teure Karten gegen günstige – Ziel: Ø 2,8–3,4.`]);
      else if (avg >= 2.6) tips.push(['ok', `Manakurve passt (Ø ${avg.toFixed(2).replace('.', ',')}).`]);
      if (early < nonland.length * 0.3) tips.push(['warn', `Nur ${early} Karten mit Manawert ≤ 2 – nimm mehr frühe Spielzüge für einen flüssigen Start.`]);
      if (heavy > Math.max(6, nonland.length * 0.15)) tips.push(['warn', `${heavy} Karten mit Manawert 6+ – das macht die Hand oft unspielbar. Ziel: höchstens 6–8.`]);
    }
    const ci = (sb.commander.color_identity || []).map((x) => x.toLowerCase());
    if (ci.length >= 2 && lands >= 12) {
      const pips = Object.fromEntries(ci.map((k) => [k, 0]));
      nonland.forEach((e) => { const p = C.pips(e.card); ci.forEach((k) => (pips[k] += p[k] || 0)); });
      const totalP = Object.values(pips).reduce((x, y) => x + y, 0) || 1;
      const src = Object.fromEntries(ci.map((k) => [k, sb.basics[D.BASICS[k]] || 0]));
      cards.filter((e) => e.role === 'land').forEach((e) => (e.card.produced_mana || []).forEach((m) => { const k = m.toLowerCase(); if (k in src) src[k]++; }));
      ci.forEach((k) => {
        const need = Math.round(lands * (pips[k] / totalP) * 0.9 + 3);
        if (pips[k] > 0 && src[k] < need * 0.75) tips.push(['warn', `Zu wenige ${COLOR_NAMES[k]}-Quellen: ${src[k]} Länder, empfohlen ~${need}.`]);
      });
    }
    // Was als Nächstes? Größte Lücke (Länder zählen weniger, die füllt man am Ende leicht auf)
    const next = cats.filter((c) => c.miss > 0).sort((a, b) => (b.miss / b.t) * (b.id === 'land' ? 0.55 : 1) - (a.miss / a.t) * (a.id === 'land' ? 0.55 : 1))[0] || null;
    return { cats, score, tips, next, avg, total: sbTotal().cards };
  }
  function sbSuggest(catId, n) {
    const st = SB_BASE[catId];
    const B = SB_BASE;
    const core = (e) => B.ramp.test(e) || B.draw.test(e) || B.interaction.test(e) || B.wipe.test(e);
    let list = (sb.pool || []).filter((e) => !sb.deck.has(e.card.name) && (!isFinite(sb.cap) || (e.price != null && e.price <= sb.cap)));
    list = catId === 'top' ? list.filter((e) => e.role !== 'land' && !core(e)).sort((a, b) => (b.inclusion || 0) + Math.max(0, b.synergy || 0) - (a.inclusion || 0) - Math.max(0, a.synergy || 0)) : list.filter((e) => st.test(e));
    return list.slice(0, n);
  }
  function sbGoTo(id) {
    const i = sb.steps.findIndex((s) => s.id === id);
    if (i < 0) return;
    $('[data-sbtab="pool"]').click();
    goStep(i);
    $('#sb-steps').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function renderSbCoach() {
    const el = $('#sb-coach');
    if (!sb.commander || !sb.pool) { el.innerHTML = ''; return; }
    const b = sbBalance();
    if (b.total >= 99 && !b.next) {
      el.innerHTML = `<div class="co-head"><span class="co-icon">🏆</span><div><div class="kicker">Bauplan</div><h3>Dein Deck ist ausgewogen und vollständig!</h3></div><div class="co-score"><b>${b.score}</b>%</div></div>`;
      return;
    }
    if (!b.next) { el.innerHTML = `<div class="co-head"><span class="co-icon">⚖</span><div><div class="kicker">Bauplan</div><h3>Alle Bereiche erfüllt – fülle die letzten Plätze mit Lieblingskarten.</h3></div><div class="co-score"><b>${b.score}</b>%</div></div>`; return; }
    const c = b.next;
    const sugg = c.id === 'land' ? sbSuggest('land', 4) : sbSuggest(c.id, 4);
    el.innerHTML = `<div class="co-head"><span class="co-icon">⚖</span>
        <div><div class="kicker">Als Nächstes · Ausgewogenheit ${b.score} %</div><h3>${c.n === 0 ? '' : 'Noch '}${c.miss} × ${esc(c.name)}${c.n ? '' : ' fehlen'}</h3><p>${esc(c.why)}</p></div>
        <div class="co-score"><b>${c.n}</b>/${c.t}</div></div>
      ${sugg.length ? `<div class="co-cards">${sugg.map((e) => `<button type="button" class="co-card" data-toggle="${esc(e.card.name)}" title="Antippen oder ins Deck ziehen">
          <img loading="lazy" draggable="false" src="${esc(C.image(e.card))}" alt="${esc(e.card.name)}"><span>${esc(e.card.name)}</span><i>+</i></button>`).join('')}</div>` : ''}
      <button type="button" class="btn small" data-gostep="${c.id}">Alle ${esc(c.name)}-Karten zeigen →</button>`;
  }
  $('#sb-prices').addEventListener('click', (ev) => { const b = ev.target.closest('[data-cap]'); if (!b) return; sb.cap = SB_PRICES[+b.dataset.cap][0]; sb.shown = 60; renderSbTools(); renderSbGrid(); });
  $('#sb-more').addEventListener('click', () => { sb.shown += 60; renderSbGrid(); });

  // Suche: filtert die Vorschläge; Enter fügt eine beliebige Karte hinzu
  let sbT;
  $('#sb-q').addEventListener('input', (ev) => {
    clearTimeout(sbT);
    sbT = setTimeout(async () => {
      sb.q = ev.target.value.trim().toLowerCase();
      sb.shown = 60;
      renderSbGrid();
      try { $('#sb-q-list').innerHTML = (await api.autocomplete(sb.q)).map((n) => `<option value="${esc(n)}">`).join(''); } catch { /* offline */ }
    }, 220);
  });
  $('#sb-q').addEventListener('keydown', async (ev) => {
    if (ev.key !== 'Enter') return;
    ev.preventDefault();
    const name = ev.target.value.trim();
    if (!name) return;
    const inPool = sb.pool?.find((e) => e.card.name.toLowerCase() === name.toLowerCase());
    if (inPool) return toggleSb(inPool.card.name, true);
    const card = await api.getCard(name).catch(() => null);
    if (!card) return setStatus($('#sb-status'), `„${name}“ nicht gefunden.`, 'error');
    const ci = (sb.commander.color_identity || []).map((x) => x.toLowerCase());
    if (!C.withinIdentity(card, ci)) return setStatus($('#sb-status'), `${card.name} passt nicht zur Farbidentität deines Commanders.`, 'error');
    if (card.legalities?.commander === 'banned') return setStatus($('#sb-status'), `${card.name} ist im Commander gebannt.`, 'error');
    const entry = sb.entryFor ? sb.entryFor(card) : { card, tags: C.classify(card), role: E.roleOf(C.classify(card)), price: C.price(card, state.cur) };
    sb.deck.set(card.name, entry);
    ev.target.value = '';
    sb.q = '';
    setStatus($('#sb-status'), `${card.name} hinzugefügt ✓`);
    renderSbGrid();
    refreshSb();
  });

  function sbFiltered() {
    if (!sb.pool) return [];
    const st = curStep();
    let base = st.theme ? (sb.themeCards[st.theme] || []) : sb.pool.filter((e) => st.test(e));
    if (st.sort) base = base.slice().sort(st.sort);
    return base.filter((e) => true
      && (!isFinite(sb.cap) || (e.price != null && e.price <= sb.cap))
      && (!sb.q || e.card.name.toLowerCase().includes(sb.q) || C.typeLine(e.card).toLowerCase().includes(sb.q)));
  }

  function renderSbGrid() {
    const list = sbFiltered();
    const synStep = curStep().id === 'synergy';
    $('#sb-grid').innerHTML = list.slice(0, sb.shown).map((e) => {
      const on = sb.deck.has(e.card.name);
      if (sb.view === 'list') return sbRow(e, on, synStep);
      return `<button type="button" class="pcard${on ? ' on' : ''}" data-toggle="${esc(e.card.name)}" aria-pressed="${on}" title="${on ? 'Aus dem Deck entfernen' : 'Ins Deck nehmen'}">
        <img loading="lazy" src="${esc(C.image(e.card))}" alt="${esc(e.card.name)}" data-img="${esc(C.image(e.card, 'large'))}">
        ${synStep && e.synergy != null ? `<span class="pc-incl" title="Synergie laut EDHREC">+${Math.round(e.synergy * 100)} % Syn.</span>` : e.inclusion != null ? `<span class="pc-incl" title="Spielquote laut EDHREC">${Math.round(e.inclusion * 100)} %</span>` : ''}
        ${(e.trend || 0) > 1 ? '<span class="pc-trend" title="Im Trend">🔥</span>' : ''}
        <span class="pc-price">${e.price != null ? fmt(e.price) : '–'}</span>
        <span class="pc-check" aria-hidden="true">${on ? '✓' : '+'}</span>
      </button>`;
    }).join('') || (sb.pool ? '<p class="sub">Keine Karten für diesen Filter. Mit Enter kannst du jede Karte direkt hinzufügen.</p>' : '');
    $('#sb-more').classList.toggle('hidden', list.length <= sb.shown);
  }

  // Mana-Symbole als kleine Kreise
  const manaHtml = (cost) => (cost || '').replace(/\{([^}]+)\}/g, (m, k) => {
    const key = k.toLowerCase().replace('/', '');
    const cls = /^[wubrg]$/.test(key) ? key : /^[wubrg]{2}$/.test(key) ? 'hy' : 'n';
    return `<i class="ms ms-${cls}">${esc(k.replace('/', ''))}</i>`;
  });
  const oracleHtml = (c) => {
    const faces = c.card_faces && !c.oracle_text ? c.card_faces : [c];
    return faces.map((f) => manaHtml(esc(f.oracle_text || '')).replace(/\n/g, '<br>')).join('<hr>');
  };
  function sbRow(e, on, synStep) {
    const c = e.card;
    const cost = c.mana_cost || (c.card_faces || [])[0]?.mana_cost || '';
    const stat = synStep && e.synergy != null ? `<span class="pr-stat" title="Synergie laut EDHREC">+${Math.round(e.synergy * 100)} % Synergie</span>`
      : e.inclusion != null ? `<span class="pr-stat" title="So viele Decks mit diesem Commander spielen die Karte (EDHREC)">in ${Math.round(e.inclusion * 100)} % der Decks</span>` : '';
    return `<div class="sbrow${on ? ' on' : ''}" role="button" tabindex="0" data-toggle="${esc(c.name)}" aria-pressed="${on}" title="${on ? 'Aus dem Deck entfernen' : 'Antippen oder ins Deck ziehen'}">
      <img loading="lazy" draggable="false" src="${esc(C.image(c))}" alt="${esc(c.name)}" data-img="${esc(C.image(c, 'large'))}">
      <div class="pr-body">
        <div class="pr-top"><b>${esc(c.name)}</b><span class="pr-cost">${manaHtml(cost)}</span></div>
        <div class="pr-type">${esc(C.typeLine(c))}</div>
        <p class="pr-text">${oracleHtml(c)}</p>
        <div class="pr-meta"><span class="tag role-${e.role}">${esc(ROLE_NAMES[e.role] || 'Sonstiges')}</span>${stat}${(e.trend || 0) > 1 ? '<span class="pr-stat">🔥 im Trend</span>' : ''}<span class="pr-price">${e.price != null ? fmt(e.price) : '–'}</span></div>
      </div>
      <span class="pc-check" aria-hidden="true">${on ? '✓' : '+'}</span>
    </div>`;
  }

  function toggleSb(name, forceAdd) {
    const entry = sb.pool?.find((e) => e.card.name === name) || sb.deck.get(name);
    if (!entry) return;
    if (sb.deck.has(name) && !forceAdd) sb.deck.delete(name);
    else sb.deck.set(name, entry);
    const tile = $(`#sb-grid [data-toggle="${CSS.escape(name)}"]`);
    if (tile) {
      const on = sb.deck.has(name);
      tile.classList.toggle('on', on);
      tile.setAttribute('aria-pressed', on);
      $('.pc-check', tile).textContent = on ? '✓' : '+';
      if (motion()) tile.animate([{ transform: 'scale(.94)' }, { transform: 'scale(1)' }], { duration: 220, easing: 'cubic-bezier(.2,.9,.3,1.4)' });
    }
    refreshSb();
  }
  const motion = () => !matchMedia('(prefers-reduced-motion: reduce)').matches;
  $('#sb-grid').addEventListener('click', (ev) => { const b = ev.target.closest('[data-toggle]'); if (b) toggleSb(b.dataset.toggle); });
  $('#sb-grid').addEventListener('keydown', (ev) => { const b = ev.target.closest('.sbrow'); if (b && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); toggleSb(b.dataset.toggle); } });
  $('#sb-coach').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-toggle]');
    if (b) return toggleSb(b.dataset.toggle);
    const g = ev.target.closest('[data-gostep]');
    if (g) sbGoTo(g.dataset.gostep);
  });

  // ---------------- Drag & Drop: Karten ins Deck ziehen ----------------
  // Maus: sofort ziehen · Touch: kurz gedrückt halten, dann ziehen (normales Wischen scrollt weiter)
  const dock = document.createElement('div');
  dock.className = 'sb-dock';
  dock.setAttribute('aria-hidden', 'true');
  document.body.append(dock);
  const dg = { p: null, active: false, ghost: null, over: null, suppress: false, timer: 0 };
  function dropTargetAt(x, y, kind) {
    const el = document.elementFromPoint(x, y);
    if (!el) return null;
    if (kind === 'add') return el.closest('[data-drop="deck"], .sb-mtabs [data-sbtab="deck"]');
    return el.closest('[data-drop="out"], #sb-pool');
  }
  function dragBegin() {
    const p = dg.p;
    dg.active = true;
    clearTimeout(dg.timer);
    const r = p.el.getBoundingClientRect();
    const g = document.createElement('div');
    g.className = 'sb-ghost' + (p.kind === 'out' ? ' line' : '');
    g.innerHTML = p.img ? `<img src="${esc(p.img)}" alt="">` : `<span>${esc(p.name)}</span>`;
    g.style.width = (p.img ? Math.min(r.width, 150) : Math.min(r.width, 260)) + 'px';
    document.body.append(g);
    dg.ghost = g;
    dg.offX = Math.min(r.width, 150) / 2; dg.offY = p.img ? 40 : 18;
    p.el.classList.add('dragging');
    dock.dataset.drop = p.kind === 'add' ? 'deck' : 'out';
    dock.innerHTML = p.kind === 'add' ? `<b>⬇</b> Hier ablegen – ins Deck <small>${esc(p.name)}</small>` : '<b>✕</b> Hier ablegen – entfernen';
    dock.classList.add('show');
    document.body.classList.add('sb-dragging', p.kind === 'add' ? 'drag-add' : 'drag-out');
    if (navigator.vibrate) try { navigator.vibrate(12); } catch { /* egal */ }
    dragMove(p.x, p.y);
  }
  function dragMove(x, y) {
    dg.ghost.style.transform = `translate(${x - dg.offX}px, ${y - dg.offY}px) rotate(-4deg)`;
    const t = dropTargetAt(x, y, dg.p.kind === 'add' ? 'add' : 'out');
    if (t !== dg.over) {
      if (dg.over) dg.over.classList.remove('drop-over');
      if (t) t.classList.add('drop-over');
      dg.over = t;
    }
  }
  function dragEnd(drop) {
    const p = dg.p;
    clearTimeout(dg.timer);
    dg.p = null;
    if (!dg.active) return;
    dg.active = false;
    dg.suppress = true;
    setTimeout(() => (dg.suppress = false), 60);
    const target = drop ? dg.over : null;
    if (dg.over) dg.over.classList.remove('drop-over');
    dg.over = null;
    p.el.classList.remove('dragging');
    dock.classList.remove('show');
    document.body.classList.remove('sb-dragging', 'drag-add', 'drag-out');
    const g = dg.ghost;
    dg.ghost = null;
    if (target) {
      if (p.kind === 'add' && !sb.deck.has(p.name)) toggleSb(p.name);
      if (p.kind === 'out' && sb.deck.has(p.name)) toggleSb(p.name);
      const dest = p.kind === 'add' ? ($('#sb-deck').offsetParent ? $('#sb-deck .sbd-count') : $('#sb-mtab-count')) : null;
      if (dest && motion()) {
        const d = dest.getBoundingClientRect();
        g.animate([{ opacity: 1 }, { transform: `translate(${d.left}px, ${d.top}px) scale(.15)`, opacity: 0.2 }], { duration: 320, easing: 'cubic-bezier(.5,0,.8,.4)' }).onfinish = () => g.remove();
        const bump = $('#sb-mtab-count');
        if (bump) bump.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.35)' }, { transform: 'scale(1)' }], { duration: 380, delay: 220 });
      } else g.remove();
    } else if (motion()) {
      g.animate([{ opacity: 1 }, { opacity: 0, transform: g.style.transform + ' scale(.6)' }], { duration: 180 }).onfinish = () => g.remove();
    } else g.remove();
  }
  function onDragDown(ev) {
    if (ev.button > 0 || !sb.commander) return;
    const card = ev.target.closest('#sb-grid [data-toggle], #sb-coach [data-toggle]');
    const line = !card && ev.target.closest('#sb-deck [data-drag-out]');
    if (!card && !line) return;
    if (line && ev.target.closest('button, a')) {
      // Links/Knöpfe in der Deckliste: nur per Maus ziehbar
      if (ev.pointerType !== 'mouse' || ev.target.closest('button')) return;
    }
    const name = card ? card.dataset.toggle : line.dataset.dragOut;
    if (card && sb.deck.has(name)) return; // schon im Deck: Tippen entfernt sie
    const img = card ? card.querySelector('img')?.src : '';
    dg.p = { el: card || line, kind: card ? 'add' : 'out', name, img, x: ev.clientX, y: ev.clientY, sx: ev.clientX, sy: ev.clientY, id: ev.pointerId, type: ev.pointerType };
    if (ev.pointerType !== 'mouse') dg.timer = setTimeout(() => dg.p && dragBegin(), 260);
  }
  document.addEventListener('pointerdown', onDragDown);
  document.addEventListener('pointermove', (ev) => {
    const p = dg.p;
    if (!p || ev.pointerId !== p.id) return;
    p.x = ev.clientX; p.y = ev.clientY;
    const dist = Math.hypot(p.x - p.sx, p.y - p.sy);
    if (!dg.active) {
      if (p.type === 'mouse' && dist > 6) dragBegin();
      else if (p.type !== 'mouse' && dist > 10) { clearTimeout(dg.timer); dg.p = null; } // Wischen = scrollen
      return;
    }
    ev.preventDefault();
    dragMove(p.x, p.y);
  });
  document.addEventListener('pointerup', (ev) => { if (dg.p && ev.pointerId === dg.p.id) dragEnd(true); });
  document.addEventListener('pointercancel', (ev) => { if (dg.p && ev.pointerId === dg.p.id) dragEnd(false); });
  document.addEventListener('touchmove', (ev) => { if (dg.active) ev.preventDefault(); }, { passive: false });
  document.addEventListener('click', (ev) => { if (dg.suppress) { ev.preventDefault(); ev.stopPropagation(); } }, true);
  document.addEventListener('contextmenu', (ev) => { if (dg.p || ev.target.closest('#sb-grid .pcard')) ev.preventDefault(); });
  document.addEventListener('dragstart', (ev) => { if (ev.target.closest && ev.target.closest('#sb-grid, #sb-deck')) ev.preventDefault(); });

  function sbTotal() {
    const basics = Object.values(sb.basics).reduce((s, n) => s + n, 0);
    return { cards: sb.deck.size + basics, basics, price: [...sb.deck.values()].reduce((s, e) => s + (e.price || 0), 0) };
  }

  function renderSbDeck() {
    if (!sb.commander) return;
    const t = sbTotal();
    const counts = {};
    sb.deck.forEach((e) => (counts[e.role] = (counts[e.role] || 0) + 1));
    counts.land = (counts.land || 0) + t.basics;
    const ci = (sb.commander.color_identity || []).map((x) => x.toLowerCase());
    const basicKeys = ci.length ? ci : ['c'];
    const groups = GROUPS.map(([role, name]) => ({ role, name, items: [...sb.deck.values()].filter((e) => e.role === role).sort((a, b) => (a.card.cmc || 0) - (b.card.cmc || 0)) })).filter((g) => g.items.length);
    const curve = [0, 0, 0, 0, 0, 0, 0, 0];
    sb.deck.forEach((e) => { if (e.role !== 'land') curve[Math.min(7, Math.floor(e.card.cmc || 0))]++; });
    const maxC = Math.max(1, ...curve);
    $('#sb-mtab-count').textContent = `${t.cards}/99`;
    $('#sb-deck').innerHTML = `
      <div class="sbd-head"><div><div class="kicker">Mein Deck</div><div class="sbd-count"><b>${t.cards}</b> / 99 <small>+ Commander</small></div></div>
        <div class="sbd-price">${fmt(t.price)}</div></div>
      <div class="sbd-bar"><span style="width:${Math.min(100, (t.cards / 99) * 100)}%"></span></div>
      ${(() => {
        const bal = sbBalance();
        return `<div class="sbd-plan"><div class="sbd-plan-head"><span>Bauplan</span><b class="${bal.score >= 90 ? 'ok' : bal.score >= 60 ? 'mid' : ''}">${bal.score} % ausgewogen</b></div>
        ${bal.cats.map((c) => `<button type="button" class="sbd-t ${c.state === 'ok' ? 'ok' : c.state === 'high' ? 'high' : c.n >= c.t * 0.6 ? 'mid' : ''}" data-gostep="${c.id}" title="${esc(c.why)}">
          <span>${c.state === 'ok' ? '✓ ' : c.state === 'high' ? '▲ ' : ''}${esc(c.name)}</span><b>${c.n}<small>/${c.t}</small></b><i style="width:${Math.min(100, (c.n / c.t) * 100)}%"></i></button>`).join('')}
        ${bal.tips.length ? `<ul class="sbd-tips">${bal.tips.map(([k, t]) => `<li class="${k}">${esc(t)}</li>`).join('')}</ul>` : ''}</div>`;
      })()}
      <div class="sbd-curve">${curve.map((n, i) => `<div><span style="height:${(n / maxC) * 100}%"></span><small>${i === 7 ? '7+' : i}</small></div>`).join('')}</div>
      <div class="sbd-basics"><span>Standardländer</span>${basicKeys.map((k) => {
        const name = D.BASICS[k];
        return `<div class="sbd-basic"><i class="pip ${k}"></i><button type="button" data-basic="${name}" data-d="-1" aria-label="${name} weniger">−</button><b>${sb.basics[name] || 0}</b><button type="button" data-basic="${name}" data-d="1" aria-label="${name} mehr">+</button></div>`;
      }).join('')}</div>
      <div class="sbd-actions">
        <button type="button" class="btn small" data-sb="fill">Mit Ländern auf 99 auffüllen</button>
        <button type="button" class="btn small primary" data-sb="copy">Liste kopieren</button>
        <button type="button" class="btn small" data-sb="analyze">Im Analyzer prüfen</button>
        <button type="button" class="btn small ghost" data-sb="clear">Leeren</button>
      </div>
      <p class="status" id="sb-msg"></p>
      ${groups.length ? groups.map((g) => `<div class="sbd-group"><h4>${esc(g.name)} <span>${g.items.length}</span></h4>
        ${g.items.map((e) => `<div class="sbd-line" data-drag-out="${esc(e.card.name)}"><a href="${esc(e.card.scryfall_uri || '#')}" target="_blank" rel="noopener" data-img="${esc(C.image(e.card))}">${esc(e.card.name)}</a><span>${e.price != null ? fmt(e.price) : ''}</span><button type="button" data-remove="${esc(e.card.name)}" aria-label="${esc(e.card.name)} entfernen">−</button></div>`).join('')}</div>`).join('')
        : '<div class="sbd-empty sbd-dropzone">Karten hierher ziehen<br><small>oder in den Vorschlägen antippen</small></div>'}`;
    renderSbCoach();
    saveSb();
  }

  $('#sb-deck').addEventListener('click', (ev) => {
    const gs = ev.target.closest('[data-gostep]');
    if (gs) return sbGoTo(gs.dataset.gostep);
    const r = ev.target.closest('[data-remove]');
    if (r) return toggleSb(r.dataset.remove);
    const bb = ev.target.closest('[data-basic]');
    if (bb) {
      const n = bb.dataset.basic;
      sb.basics[n] = Math.max(0, (sb.basics[n] || 0) + +bb.dataset.d);
      return refreshSb();
    }
    const a = ev.target.closest('[data-sb]');
    if (!a) return;
    const act = a.dataset.sb;
    if (act === 'fill') {
      const free = 99 - sbTotal().cards;
      if (free <= 0) return setStatus($('#sb-msg'), 'Das Deck ist schon voll.');
      if (free > 45 && !confirm(`Es fehlen noch ${free} Karten. Wirklich alles mit Standardländern auffüllen?`)) return;
      return fillLands(free);
    }
    if (act === 'copy') return copyText(sbText(), $('#sb-msg'));
    if (act === 'analyze') {
      deckArea.value = sbText();
      store.set('decklist', deckArea.value);
      $('#cmdr-input').value = '';
      showTab('analyze');
      return scrollTo({ top: 0 });
    }
    if (act === 'clear') {
      if (!confirm('Alle Karten aus dem Deck entfernen?')) return;
      sb.deck.clear();
      sb.basics = {};
      renderSbGrid();
      refreshSb();
    }
  });

  function fillLands(free) {
    if (free <= 0) return setStatus($('#sb-status'), 'Die Landbase ist schon vollständig.');
    const ci = (sb.commander.color_identity || []).map((x) => x.toLowerCase());
    const keys = ci.length ? ci : ['c'];
    const pipsSum = Object.fromEntries(keys.map((k) => [k, 1]));
    sb.deck.forEach((e) => { const pp = C.pips(e.card); keys.forEach((k) => (pipsSum[k] += pp[k] || 0)); });
    const totalPips = Object.values(pipsSum).reduce((x, y) => x + y, 0);
    let left = free;
    keys.forEach((k, i) => {
      const n = i === keys.length - 1 ? left : Math.round((free * pipsSum[k]) / totalPips);
      sb.basics[D.BASICS[k]] = (sb.basics[D.BASICS[k]] || 0) + n;
      left -= n;
    });
    refreshSb();
    setStatus($('#sb-msg'), `${free} Standardländer ergänzt ✓`);
    setStatus($('#sb-status'), `${free} Standardländer ergänzt ✓`);
  }

  const sbText = () => listText([sb.commander], [...[...sb.deck.values()].map((e) => [e.card.name, 1]), ...Object.entries(sb.basics).filter(([, n]) => n > 0)]);

  // Speichern & Fortsetzen
  function saveSb() {
    if (!sb.commander) return;
    store.set('selfbuild', { commander: sb.commander.name, cards: [...[...sb.deck.keys()].map((n) => [n, 1]), ...Object.entries(sb.basics).filter(([, n]) => n > 0)] });
  }
  function sbUpdateResume() {
    const saved = store.get('selfbuild', null);
    const btn = $('#sb-resume');
    btn.classList.toggle('hidden', !saved || !saved.commander);
    if (saved && saved.commander) btn.textContent = `Weiterbauen: ${saved.commander} (${saved.cards.reduce((s, [, q]) => s + q, 0)} Karten)`;
  }
  $('#sb-resume').addEventListener('click', async () => {
    const saved = store.get('selfbuild', null);
    if (!saved) return;
    const card = await api.getCard(saved.commander).catch(() => null);
    if (card) startWork(card, saved.cards);
  });

  // Mobile Tabs: Vorschläge / Mein Deck
  $('#sb-work').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-sbtab]');
    if (!b) return;
    $$('[data-sbtab]').forEach((x) => x.classList.toggle('on', x === b));
    $('#sb-work').classList.toggle('show-deck', b.dataset.sbtab === 'deck');
  });

  // =====================================================================
  //  LIFE COUNTER (Startseite) & APP-FUNKTIONEN
  // =====================================================================
  const lifeSel = { n: 4, l: 40 };
  const lifeChips = (id, key) => $(id).addEventListener('click', (ev) => {
    const b = ev.target.closest('.chip');
    if (!b) return;
    lifeSel[key] = +b.dataset.v;
    $$(`${id} .chip`).forEach((x) => x.classList.toggle('on', x === b));
  });
  lifeChips('#ls-n', 'n');
  lifeChips('#ls-l', 'l');
  const updateResume = () => $('#ls-resume').classList.toggle('hidden', !MTG.life.hasGame());
  updateResume();
  addEventListener('life:closed', updateResume);
  $('#ls-start').addEventListener('click', () => MTG.life.open({ n: lifeSel.n, life: lifeSel.l }));
  $('#ls-resume').addEventListener('click', () => MTG.life.open({ resume: true }));

  // Direktaufruf über Adresse/App-Verknüpfung: #life, #new, #precon …
  const hash = location.hash.slice(1);
  if (hash === 'life') { showTab('life'); MTG.life.open({ resume: true }); }
  else if (['home', 'build', 'analyze', 'precon', 'new', 'wizard'].includes(hash)) showTab(hash);
  // Links wie …#build auch bei bereits geöffneter App
  addEventListener('hashchange', () => {
    const h = location.hash.slice(1);
    if (['home', 'build', 'analyze', 'precon', 'new', 'wizard'].includes(h)) showTab(h);
  });

  // Startseite: Kacheln öffnen die Bereiche
  $('#tab-home').addEventListener('click', (ev) => {
    const t = ev.target.closest('[data-go]');
    if (!t) return;
    showTab(t.dataset.go);
    scrollTo({ top: 0, behavior: 'smooth' });
  });

  // Kartenkunst für Startkacheln und Seiten-Banner (einmal laden, offline durch den Service Worker)
  const ART = {
    build: 'Kaalia of the Vast',
    analyze: "Atraxa, Praetors' Voice",
    precon: 'Lathril, Blade of the Elves',
    new: 'Kenrith, the Returned King',
    wizard: 'The Ur-Dragon',
    life: 'Edgar Markov',
  };
  (async () => {
    try {
      const { cards } = await api.getCards(Object.values(ART));
      Object.entries(ART).forEach(([key, name]) => {
        const c = cards.get(name.toLowerCase());
        const url = c && C.image(c, 'art_crop');
        if (!url) return;
        const img = new Image();
        img.onload = () => $$(`[data-art-for="${key}"]`).forEach((el) => {
          el.style.setProperty('--art', `url("${url}")`);
          el.classList.add('has-art');
        });
        img.src = url;
      });
    } catch { /* offline: Farbverläufe bleiben */ }
  })();

  // Installieren (Chrome/Edge/Android)
  let installPrompt = null;
  addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installPrompt = e;
    $('#install-btn').classList.remove('hidden');
  });
  $('#install-btn').addEventListener('click', async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    await installPrompt.userChoice.catch(() => null);
    installPrompt = null;
    $('#install-btn').classList.add('hidden');
  });
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  if (standalone) $('#install-box').classList.add('hidden');
  addEventListener('appinstalled', () => { $('#install-btn').classList.add('hidden'); $('#install-box').classList.add('hidden'); });

  // Offline-Fähigkeit
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch((e) => console.warn('Service Worker:', e)));
  }
})();
