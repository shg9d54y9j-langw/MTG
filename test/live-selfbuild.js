// Live-Test: Deck bauen → Selbst bauen (Farben → Commander → Karten wählen).
// Ausführen: NODE_USE_ENV_PROXY=1 node test/live-selfbuild.js   (Screenshots: SHOT_DIR=...)
const { chromium, devices } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');
const SHOT = process.env.SHOT_DIR;
const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(req.url.split('?')[0]);
  const file = path.join(ROOT, p === '/' ? 'index.html' : p);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
const check = (cond, msg) => { console.log((cond ? '✓ ' : '✗ ') + msg); if (!cond) process.exitCode = 1; };

(async () => {
  await new Promise((r) => server.listen(0, r));
  const base = `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block' });
  await ctx.route(/^https:\/\/(api\.scryfall\.com|cards\.scryfall\.io|json\.edhrec\.com)\//, async (route) => {
    const req = route.request();
    try {
      const res = await fetch(req.url(), { method: req.method(), headers: { Accept: '*/*', 'Content-Type': 'application/json', 'User-Agent': 'CommanderWerkstatt-Test/1.0' }, body: req.method() === 'POST' ? req.postData() : undefined });
      await route.fulfill({ status: res.status, body: Buffer.from(await res.arrayBuffer()), headers: { 'content-type': res.headers.get('content-type') || '', 'access-control-allow-origin': '*' } });
    } catch { await route.abort(); }
  });
  const page = await ctx.newPage();
  await page.addInitScript(() => { if (!sessionStorage.getItem('init')) { localStorage.setItem('cw:sbView', '"big"'); sessionStorage.setItem('init', '1'); } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => d.accept());
  await page.goto(base + '#build');
  const count = () => page.$eval('#sb-mtab-count', (e) => parseInt(e.textContent, 10));

  await page.click('#build-mode [data-mode="self"]');
  // Direktsuche: kein Commander → Fehlermeldung
  await page.fill('#sb-cmdr-q', 'Sol Ring');
  await page.click('#sb-cmdr-go');
  await page.waitForFunction(() => /kein Commander/.test(document.querySelector('.sb-direct + .status').textContent), null, { timeout: 15000 });
  check(true, `Direktsuche lehnt Nicht-Commander ab: ${(await page.textContent('.sb-direct + .status')).trim()}`);
  await page.click('#sb-mana .mana-btn.b');
  await page.click('#sb-mana .mana-btn.g');
  check((await page.textContent('#sb-combo-name')) === 'Golgari', 'Farbkombi Schwarz+Grün = „Golgari“');
  await page.click('#sb-find');
  await page.waitForSelector('#sb-cmdr-grid .sb-cmdr', { timeout: 30000 });
  const cmdrs = await page.$$eval('#sb-cmdr-grid .sb-cmdr .nm', (n) => n.slice(0, 4).map((x) => x.textContent));
  check(cmdrs.length > 0, `${await page.textContent('#sb-cmdr-count')}: ${cmdrs.join(', ')} …`);
  if (SHOT) { await page.waitForTimeout(1200); await page.screenshot({ path: `${SHOT}/sb-cmdrs.png` }); }
  await page.fill('#sb-cmdr-filter', 'meren');
  await page.click('#sb-cmdr-grid .sb-cmdr >> nth=0');
  await page.waitForSelector('#sb-grid .pcard', { timeout: 180000 });
  check(true, `Commander: ${await page.textContent('#sb-cmdr-name')} · ${(await page.textContent('#sb-status')).trim()}`);
  const steps = await page.$$eval('#sb-steps .sb-stepbtn .sn', (n) => n.map((x) => x.textContent));
  check(steps[0] === 'Landbase' && steps[1] === 'Artefakte' && steps.length >= 8, `Schritte: ${steps.join(' → ')}`);
  check(/Landbase/.test(await page.textContent('#sb-stephead h3')), 'Start im Schritt „Landbase“');
  const landTypes = await page.$$eval('#sb-grid .pcard img', (n) => n.length);
  check(landTypes > 0, `${landTypes} Länder-Vorschläge`);

  // Karten antippen
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Kein horizontales Überlaufen auf dem Handy');
  for (let i = 0; i < 6; i++) await page.click(`#sb-grid .pcard >> nth=${i}`);
  check((await count()) === 6, `6 Karten angetippt → Mein Deck: ${await count()}`);
  await page.click('#sb-grid .pcard >> nth=0');
  check((await count()) === 5, 'Nochmal tippen entfernt die Karte wieder');
  if (SHOT) { await page.waitForTimeout(1500); await page.evaluate(() => document.querySelector('#sb-work').scrollIntoView()); await page.waitForTimeout(500); await page.screenshot({ path: `${SHOT}/sb-pool.png` }); }

  // Drag & Drop: Maus
  const center = async (sel) => { await page.locator(sel).first().evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' })); await page.waitForTimeout(150); const r = await page.locator(sel).first().boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
  const freeCard = '#sb-grid .pcard:not(.on)';
  let [x, y] = await center(freeCard);
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 20, y + 10, { steps: 3 });
  check(await page.isVisible('.sb-dock.show'), 'Beim Ziehen erscheint die Ablagefläche');
  let [dx, dy] = await center('.sb-dock');
  await page.mouse.move(dx, dy, { steps: 8 });
  check(await page.$eval('.sb-dock', (e) => e.classList.contains('drop-over')), 'Ablagefläche leuchtet beim Drüberziehen');
  await page.mouse.up();
  await page.waitForTimeout(400);
  check((await count()) === 6, `Karte per Maus ins Deck gezogen → ${await count()}`);
  // Drag & Drop: Finger (lang drücken, dann ziehen)
  const cdp = await ctx.newCDPSession(page);
  [x, y] = await center(freeCard);
  const touch = (type, px, py) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: px, y: py }] });
  await touch('touchStart', x, y);
  await page.waitForTimeout(380);
  for (let i = 1; i <= 8; i++) await touch('touchMove', x + ((dx - x) * i) / 8, y + ((dy - y) * i) / 8);
  await touch('touchEnd');
  await page.waitForTimeout(400);
  check((await count()) === 7, `Karte per Finger (gedrückt halten) ins Deck gezogen → ${await count()}`);
  // Kurzes Wischen darf nicht ziehen
  [x, y] = await center(freeCard);
  await touch('touchStart', x, y);
  for (let i = 1; i <= 5; i++) await touch('touchMove', x, y - i * 12);
  await touch('touchEnd');
  await page.waitForTimeout(300);
  check((await count()) === 7 && !(await page.isVisible('.sb-dock.show')), 'Schnelles Wischen scrollt nur (kein Ziehen)');
  // Kompakte Ansicht
  await page.click('#sb-view [data-view="dense"]');
  const cols = await page.$eval('#sb-grid', (g) => getComputedStyle(g).gridTemplateColumns.split(' ').length);
  check(cols === 4, `Kompakte Ansicht: ${cols} Spalten am Handy`);
  if (SHOT) { await page.evaluate(() => document.querySelector('#sb-grid').scrollIntoView()); await page.waitForTimeout(1200); await page.screenshot({ path: `${SHOT}/sb-dense.png` }); }
  await page.click('#sb-view [data-view="big"]');
  // Wieder auf 5 zurück (Rest des Tests erwartet 5 + Sol Ring)
  await page.click('#sb-grid .pcard.on >> nth=0');
  await page.click('#sb-grid .pcard.on >> nth=0');

  // Schritte durchgehen: Artefakte → erstes Theme
  await page.click('#sb-next');
  check(/Artefakte/.test(await page.textContent('#sb-stephead h3')), 'Weiter → „Artefakte“');
  const arts = await page.$$eval('#sb-grid .pcard', (n) => n.length);
  check(arts > 0, `Artefakte: ${arts} Karten`);
  if (SHOT) { await page.evaluate(() => document.querySelector('#sb-steps').scrollIntoView()); await page.waitForTimeout(1200); await page.screenshot({ path: `${SHOT}/sb-steps.png` }); }
  await page.click('#sb-next');
  const themeName = (await page.textContent('#sb-stephead h3')).trim();
  await page.waitForFunction(() => document.querySelectorAll('#sb-grid .pcard').length > 0 || /nicht erreichbar/.test(document.querySelector('#sb-status').textContent), null, { timeout: 60000 });
  const themeCount = await page.$$eval('#sb-grid .pcard', (n) => n.length);
  check(themeCount > 0, `Theme „${themeName}“: ${themeCount} Karten (${(await page.textContent('#sb-status')).trim()})`);
  if (SHOT) { await page.waitForTimeout(1200); await page.screenshot({ path: `${SHOT}/sb-theme.png` }); }
  const stepIdx = (n) => page.$$eval('#sb-steps .sb-stepbtn .sn', (els, n) => els.findIndex((x) => x.textContent === n), n);
  await page.click(`#sb-steps [data-step="${await stepIdx('Top Cards')}"]`);
  const topIncl = await page.$$eval('#sb-grid .pc-incl', (n) => n.slice(0, 8).map((x) => parseInt(x.textContent, 10)));
  check(topIncl.length > 0 && topIncl.every((v, i) => !i || v <= topIncl[i - 1]), `Top Cards nach Spielquote: ${topIncl.join(', ')} %`);
  await page.click('#sb-next');
  check(/High Synergy/.test(await page.textContent('#sb-stephead h3')), `High Synergy: ${await page.$$eval('#sb-grid .pcard', (n) => n.length)} Karten, z. B. ${await page.$$eval('#sb-grid .pcard', (n) => n.slice(0, 3).map((x) => x.dataset.toggle).join(', '))}`);
  if (SHOT) { await page.waitForTimeout(1200); await page.screenshot({ path: `${SHOT}/sb-syn.png` }); }
  const rampIdx = await page.$$eval('#sb-steps .sb-stepbtn .sn', (n) => n.findIndex((x) => x.textContent === 'Rampe'));
  await page.click(`#sb-steps [data-step="${rampIdx}"]`);
  const shown = await page.$$eval('#sb-grid .pcard', (n) => n.length);
  check(shown > 0, `Schritt „Rampe“: ${shown} Karten`);
  await page.click('#sb-prices [data-cap="1"]');
  const prices = await page.$$eval('#sb-grid .pc-price', (n) => n.map((x) => parseFloat(x.textContent.replace(/[^\d,]/g, '').replace(',', '.'))));
  check(prices.length > 0 && prices.every((p) => p <= 1), `Filter „≤ 1 €“: ${prices.length} Karten, alle ≤ 1 €`);
  await page.click('#sb-steps .sb-stepbtn >> nth=-1');
  await page.click('#sb-prices [data-cap="0"]');

  // Suche: beliebige Karte hinzufügen
  await page.fill('#sb-q', 'Sol Ring');
  await page.press('#sb-q', 'Enter');
  await page.waitForTimeout(800);
  check((await count()) === 6, 'Sol Ring per Suche hinzugefügt');
  await page.fill('#sb-q', 'Counterspell');
  await page.press('#sb-q', 'Enter');
  await page.waitForFunction(() => /Farbidentität/.test(document.querySelector('#sb-status').textContent), null, { timeout: 15000 });
  check(true, `Falschfarbige Karte abgelehnt: ${(await page.textContent('#sb-status')).trim()}`);

  // Landbase: Standardländer im Schritt
  await page.click('#sb-steps [data-step="0"]');
  const before = await count();
  await page.click('#sb-stephead [data-basic="Swamp"][data-d="1"]');
  check((await count()) === before + 1, 'Sumpf im Landbase-Schritt hinzugefügt');
  await page.click('#sb-stephead [data-sb="landfill"]');
  const landN = parseInt(await page.textContent('#sb-stephead .sh-count b'), 10);
  check(landN === 36, `Landbase auf 36 aufgefüllt (${landN})`);

  // Mein Deck: auffüllen & Analyzer
  await page.click('.sb-mtabs [data-sbtab="deck"]');
  // Aus dem Deck herausziehen
  {
    const before = await count();
    const removed = await page.getAttribute('#sb-deck .sbd-line', 'data-drag-out');
    await page.evaluate(() => { document.querySelector('#sb-deck .sbd-line').scrollIntoView({ block: 'start', behavior: 'instant' }); scrollBy({ top: -220, behavior: 'instant' }); });
    await page.waitForTimeout(150);
    const lb = await page.locator('#sb-deck .sbd-line').first().boundingBox();
    const [lx, ly] = [lb.x + lb.width / 2, lb.y + lb.height / 2];
    await page.mouse.move(lx - 60, ly); await page.mouse.down(); await page.mouse.move(lx - 40, ly + 10, { steps: 3 });
    const [ox, oy] = await center('.sb-dock');
    await page.mouse.move(ox, oy, { steps: 8 }); await page.mouse.up();
    await page.waitForTimeout(300);
    check((await count()) === before - 1, `Karte aus dem Deck gezogen → ${await count()}`);
    await page.click('.sb-mtabs [data-sbtab="pool"]');
    await page.fill('#sb-q', removed); await page.press('#sb-q', 'Enter'); await page.waitForTimeout(1200);
    await page.fill('#sb-q', '');
    check((await count()) === before, `„${removed}“ wieder hinzugefügt`);
    await page.click('.sb-mtabs [data-sbtab="deck"]');
  }
  await page.click('#sb-deck [data-sb="fill"]');
  check((await count()) === 99, `Mit Standardländern aufgefüllt: ${await count()}/99`);
  const targets = await page.$$eval('#sb-deck .sbd-t', (n) => n.map((x) => x.textContent.replace(/\s+/g, ' ').trim()));
  check(targets.length === 6, `Zähler: ${targets.join(' | ')}`);
  if (SHOT) { await page.evaluate(() => scrollTo(0, document.querySelector('#sb-deck').getBoundingClientRect().top + scrollY - 70)); await page.waitForTimeout(600); await page.screenshot({ path: `${SHOT}/sb-deck.png` }); }
  await page.click('#sb-deck [data-sb="analyze"]');
  const list = await page.inputValue('#decklist');
  check(/Commander\n1 Meren/.test(list) && /Sol Ring/.test(list), 'Deck im Analyzer übernommen');

  // Fortsetzen nach Neuladen
  await page.goto(base + '#build');
  await page.reload();
  await page.waitForSelector('#sb-resume:not(.hidden)', { timeout: 10000 });
  check(true, `Fortsetzen-Knopf: „${(await page.textContent('#sb-resume')).trim()}“`);
  await page.click('#sb-resume');
  await page.waitForFunction(() => parseInt(document.querySelector('#sb-mtab-count').textContent, 10) === 99, null, { timeout: 180000 });
  check(true, 'Gespeichertes Deck vollständig wiederhergestellt (99/99)');

  console.log('JS-Fehler:', errors.length ? errors : 'keine');
  await browser.close();
  server.close();
})();
