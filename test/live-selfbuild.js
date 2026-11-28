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
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => d.accept());
  await page.goto(base + '#build');
  const count = () => page.$eval('#sb-mtab-count', (e) => parseInt(e.textContent, 10));

  await page.click('#build-mode [data-mode="self"]');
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

  // Karten antippen
  for (let i = 0; i < 6; i++) await page.click(`#sb-grid .pcard >> nth=${i}`);
  check((await count()) === 6, `6 Karten angetippt → Mein Deck: ${await count()}`);
  await page.click('#sb-grid .pcard >> nth=0');
  check((await count()) === 5, 'Nochmal tippen entfernt die Karte wieder');
  if (SHOT) { await page.waitForTimeout(1500); await page.evaluate(() => document.querySelector('#sb-work').scrollIntoView()); await page.waitForTimeout(500); await page.screenshot({ path: `${SHOT}/sb-pool.png` }); }

  // Filter
  await page.click('#sb-roles [data-role="ramp"]');
  const shown = await page.$$eval('#sb-grid .pcard', (n) => n.length);
  check(shown > 0, `Filter „Rampe“: ${shown} Karten`);
  await page.click('#sb-prices [data-cap="1"]');
  const prices = await page.$$eval('#sb-grid .pc-price', (n) => n.map((x) => parseFloat(x.textContent.replace(/[^\d,]/g, '').replace(',', '.'))));
  check(prices.length > 0 && prices.every((p) => p <= 1), `Filter „≤ 1 €“: ${prices.length} Karten, alle ≤ 1 €`);
  await page.click('#sb-roles [data-role="all"]');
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

  // Mein Deck: auffüllen & Analyzer
  await page.click('.sb-mtabs [data-sbtab="deck"]');
  await page.click('#sb-deck [data-sb="fill"]');
  check((await count()) === 99, `Mit Standardländern aufgefüllt: ${await count()}/99`);
  const targets = await page.$$eval('#sb-deck .sbd-t', (n) => n.map((x) => x.textContent.replace(/\s+/g, ' ').trim()));
  check(targets.length === 5, `Zähler: ${targets.join(' | ')}`);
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
