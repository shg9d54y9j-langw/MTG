// Live-Test: Schneller Deckbauer (Commander + Budget) mit echten Scryfall-/EDHREC-Daten.
// Ausführen: NODE_USE_ENV_PROXY=1 node test/live-qb.js   (Screenshots: SHOT_DIR=...)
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
const STEPS = [50, 75, 100, 150, 200, 300, 500, 750, 1000, 1500, Infinity];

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
  await page.goto(base + '#wizard');

  // Commander eingeben → Vorschau
  await page.fill('#qb-cmdr', 'Edgar Markov');
  await page.dispatchEvent('#qb-cmdr', 'change');
  await page.waitForSelector('#qb-preview.has-card img', { timeout: 20000 });
  check(true, 'Kartenvorschau von Edgar Markov erscheint');
  if (SHOT) { await page.evaluate(() => document.querySelector('#qb').scrollIntoView()); await page.waitForTimeout(600); await page.screenshot({ path: `${SHOT}/qb-form.png` }); }

  // Kein Commander → Fehlermeldung
  for (const idx of [0, 3, 6]) {
    await page.$eval('#qb-budget', (el, v) => { el.value = v; el.dispatchEvent(new Event('input')); }, idx);
    const label = await page.textContent('#qb-budget-val');
    await page.click('#qb-go');
    await page.waitForFunction(() => /Deck erstellt/.test(document.querySelector('#qb-status').textContent) || document.querySelector('#qb-status').classList.contains('error'), null, { timeout: 180000 });
    const status = await page.textContent('#qb-status');
    const size = await page.$eval('#deck-result .tags', (e) => (e.textContent.match(/(\d+) Karten/) || [])[1]);
    const priceText = await page.$eval('#deck-result .stats .stat:last-child .v', (e) => e.textContent);
    const lands = await page.$eval('#deck-result .stats .stat:first-child .v', (e) => e.textContent);
    const price = parseFloat(priceText.replace(/[^\d,]/g, '').replace(',', '.'));
    const ok = price <= STEPS[idx] * 1.05;
    check(+size === 100 && ok, `Budget ${label}: ${size} Karten, ${lands} Länder, 99 Karten für ${priceText}`);
    if (SHOT && idx === 3) { await page.$eval('#deck-result', (e) => e.scrollIntoView()); await page.waitForTimeout(600); await page.screenshot({ path: `${SHOT}/qb-deck.png` }); }
  }

  // Ungültiger Commander
  await page.fill('#qb-cmdr', 'Sol Ring');
  await page.click('#qb-go');
  await page.waitForFunction(() => document.querySelector('#qb-status').classList.contains('error'), null, { timeout: 20000 });
  check(/kein Commander/.test(await page.textContent('#qb-status')), `Ungültiger Commander wird abgelehnt: ${(await page.textContent('#qb-status')).trim()}`);

  // Zufall
  await page.fill('#qb-cmdr', '');
  await page.click('#qb-random');
  await page.waitForFunction(() => document.querySelector('#qb-cmdr').value && document.querySelector('#qb-cmdr').value !== 'Sol Ring', null, { timeout: 20000 });
  check(true, `Zufälliger Commander: ${await page.inputValue('#qb-cmdr')}`);

  console.log('JS-Fehler:', errors.length ? errors : 'keine');
  await browser.close();
  server.close();
})();
