/* API-Zugriff: Scryfall (Pflicht) und EDHREC (optional) */
window.MTG = window.MTG || {};

MTG.api = (() => {
  const SF = 'https://api.scryfall.com';
  const EDH = 'https://json.edhrec.com/pages';
  const cardCache = new Map(); // lowercase Name -> Karte
  let nextSlot = 0;

  // Scryfall: Such-/Collection-/Named-Endpunkte max. ~2 Requests/s, sonst ~10/s
  async function throttle(path) {
    const gap = /^\/cards\/(search|named|collection|random)/.test(path) ? 520 : 110;
    const now = Date.now();
    const start = Math.max(now, nextSlot);
    nextSlot = start + gap;
    if (start > now) await new Promise((r) => setTimeout(r, start - now));
  }

  async function sf(path, body, attempt = 0) {
    await throttle(path);
    const opts = { headers: { Accept: 'application/json' } };
    if (body) {
      opts.method = 'POST';
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }
    let res;
    try {
      res = await fetch(SF + path, opts);
    } catch (e) {
      throw new Error('Scryfall ist nicht erreichbar. Bitte Internetverbindung prüfen.');
    }
    const json = await res.json().catch(() => null);
    if (res.status === 404) return null; // z.B. Suche ohne Treffer
    if (res.status === 429 && attempt < 4) {
      nextSlot = Date.now() + 2000 * (attempt + 1); // alle folgenden Requests mitbremsen
      return sf(path, body, attempt + 1);
    }
    if (!res.ok) throw new Error((json && json.details) || `Scryfall-Fehler ${res.status}`);
    return json;
  }

  function remember(card) {
    cardCache.set(card.name.toLowerCase(), card);
    if (card.card_faces && card.name.includes(' // ')) {
      cardCache.set(card.card_faces[0].name.toLowerCase(), card);
    }
    return card;
  }

  /** Scryfall-Suche; liefert Array von Karten (max. pages * 175). */
  async function search(query, { pages = 1, order = 'edhrec', dir = 'auto', unique = 'cards' } = {}) {
    const out = [];
    let url = `/cards/search?q=${encodeURIComponent(query)}&order=${order}&dir=${dir}&unique=${unique}`;
    for (let p = 0; p < pages && url; p++) {
      const json = await sf(url);
      if (!json || !json.data) break;
      // Einzelne Drucke (unique=art/prints) nicht in den Namens-Cache legen
      json.data.forEach((c) => out.push(unique === 'cards' ? remember(c) : c));
      url = json.has_more && json.next_page ? json.next_page.replace(SF, '') : null;
    }
    return out;
  }

  /** Zufällige Karte zu einer Suchanfrage. */
  async function random(query) {
    const json = await sf(`/cards/random?q=${encodeURIComponent(query)}`);
    return json && json.object === 'card' ? json : null;
  }

  /** Karten per Name laden (gecacht, gebündelt zu je 75). */
  async function getCards(names) {
    const unique = [...new Set(names.map((n) => n.trim()).filter(Boolean))];
    const missing = unique.filter((n) => !cardCache.has(n.toLowerCase()));
    const notFound = [];
    for (let i = 0; i < missing.length; i += 75) {
      const chunk = missing.slice(i, i + 75);
      const json = await sf('/cards/collection', { identifiers: chunk.map((name) => ({ name })) });
      (json?.data || []).forEach(remember);
      (json?.not_found || []).forEach((nf) => nf.name && notFound.push(nf.name));
    }
    // Zweiter Versuch über Fuzzy-Suche (Tippfehler, Vorderseiten von DFCs, etc.)
    const unresolved = [];
    for (const name of notFound.slice(0, 25)) {
      const card = await sf(`/cards/named?fuzzy=${encodeURIComponent(name)}`);
      if (card && card.object === 'card') {
        remember(card);
        cardCache.set(name.toLowerCase(), card);
      } else unresolved.push(name);
    }
    unresolved.push(...notFound.slice(25));
    const result = new Map();
    unique.forEach((n) => {
      const c = cardCache.get(n.toLowerCase());
      if (c) result.set(n.toLowerCase(), c);
    });
    return { cards: result, notFound: unresolved };
  }

  async function getCard(name) {
    const { cards } = await getCards([name]);
    return cards.get(name.toLowerCase()) || null;
  }

  async function autocomplete(q) {
    if (!q || q.length < 2) return [];
    const json = await sf(`/cards/autocomplete?q=${encodeURIComponent(q)}`);
    return json?.data || [];
  }

  // ---------- EDHREC (optional, kein offizielles API) ----------
  function slugify(name) {
    return name
      .split(' // ')[0]
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9\s-]/g, '')
      .trim()
      .replace(/\s+/g, '-');
  }

  function commanderSlug(commanders) {
    return commanders.map((c) => slugify(c.name)).sort().join('-');
  }

  const edhCache = new Map();
  let edhrecDown = false;

  /** Liefert Map name->{inclusion, synergy, list} oder null. */
  async function edhrec(commanders, sub) {
    if (edhrecDown) return null;
    const path = `/commanders/${commanderSlug(commanders)}${sub ? '/' + sub : ''}.json`;
    if (edhCache.has(path)) return edhCache.get(path);
    let json = null;
    try {
      let res = await fetch(EDH + path);
      if (!res.ok) throw new Error(res.status);
      json = await res.json();
      if (json && json.redirect) {
        res = await fetch(EDH + json.redirect + '.json');
        json = res.ok ? await res.json() : null;
      }
    } catch (e) {
      // TypeError = Netzwerk/CORS -> EDHREC für diese Sitzung deaktivieren
      if (e instanceof TypeError) edhrecDown = true;
      edhCache.set(path, null);
      return null;
    }
    const lists = json?.container?.json_dict?.cardlists || [];
    const map = new Map();
    lists.forEach((list) => {
      (list.cardviews || []).forEach((cv) => {
        const potential = cv.potential_decks || json.num_decks_avg || 0;
        const inclusion = potential ? (cv.num_decks || cv.inclusion || 0) / potential : (cv.inclusion || 0) / 100;
        const entry = {
          name: cv.name,
          inclusion: Math.max(0, Math.min(1, inclusion)),
          synergy: typeof cv.synergy === 'number' ? cv.synergy : 0,
          // Trend: wie stark die Karte zuletzt häufiger gespielt wird (EDHREC trend_zscore)
          trend: typeof cv.trend_zscore === 'number' ? cv.trend_zscore : 0,
          list: list.header || list.tag || '',
        };
        const key = cv.name.toLowerCase();
        const prev = map.get(key);
        // In welchen EDHREC-Listen die Karte steht (z. B. „Top Cards“, „High Synergy Cards“)
        entry.lists = [...new Set([...(prev?.lists || []), list.tag || list.header || ''].filter(Boolean))];
        if (!prev || prev.inclusion < entry.inclusion) map.set(key, entry);
        else prev.lists = entry.lists;
      });
    });
    const result = map.size ? map : null;
    if (result) {
      result.similar = Array.isArray(json.similar) ? json.similar.filter((x) => typeof x === 'string') : [];
      result.tags = (json.panels?.taglinks || []).slice(0, 8).map((t) => t.value);
      result.tagLinks = (json.panels?.taglinks || []).filter((t) => t && t.slug && t.value).slice(0, 10).map((t) => ({ name: t.value, slug: t.slug, count: t.count || 0 }));
      result.numDecks = json.container?.json_dict?.card?.num_decks || 0;
    }
    edhCache.set(path, result);
    return result;
  }

  return { search, random, getCards, getCard, autocomplete, edhrec, slugify, isEdhrecDown: () => edhrecDown };
})();
