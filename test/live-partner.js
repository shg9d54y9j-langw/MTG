// Live-Test: Deck bauen mit Partner-Commandern.
// Ausführen: NODE_USE_ENV_PROXY=1 node test/live-partner.js   (Screenshots: SHOT_DIR=...)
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
  await page.goto(base + '#build');

  // Thrasios + Tymna
  await page.fill('#qb-cmdr', 'Thrasios, Triton Hero');
  await page.dispatchEvent('#qb-cmdr', 'change');
  await page.waitForSelector('#qb-preview.has-card');
  await page.waitForFunction(() => document.querySelector('#qb-add-partner').classList.contains('can'), null, { timeout: 20000 });
  check(true, `Partner-Knopf hebt sich hervor: „${(await page.textContent('#qb-partner-hint')).trim()}“`);
  await page.click('#qb-add-partner');
  await page.waitForFunction(() => document.querySelectorAll('#qb-psuggest option').length > 5, null, { timeout: 20000 });
  const sugg = await page.$$eval('#qb-psuggest option', (o) => o.slice(0, 5).map((x) => x.value));
  check(sugg.length > 0, `Partner-Vorschläge: ${sugg.join(', ')}`);
  await page.fill('#qb-partner', 'Tymna the Weaver');
  await page.dispatchEvent('#qb-partner', 'change');
  await page.waitForSelector('#qb-preview.duo', { timeout: 20000 });
  check(true, 'Doppel-Vorschau beider Commander');
  if (SHOT) { await page.evaluate(() => document.querySelector('#qb').scrollIntoView()); await page.waitForTimeout(700); await page.screenshot({ path: `${SHOT}/partner-form.png` }); }
  await page.click('#qb-go');
  await page.waitForSelector('#deck-result .vcard', { timeout: 180000 });
  const title = await page.textContent('#deck-result h2');
  const size = await page.$eval('#deck-result .tags', (e) => (e.textContent.match(/(\d+) Karten/) || [])[1]);
  const pips = await page.$$eval('#deck-result .cmdr-head .tags .pip', (n) => n.map((x) => x.className.replace('pip ', '')).join(''));
  const text = await page.evaluate(() => { const d = document.querySelector('#deck-result .k'); return document.querySelector('#deck-result').textContent; });
  check(/Thrasios/.test(title) && /Tymna/.test(title), `Deck-Titel: ${title}`);
  check(+size === 100, `${size} Karten (98 + 2 Commander)`);
  check(pips === 'wubg', `Farbidentität beider Commander: ${pips}`);
  check(/Commander-Paar/.test(text), 'Preis des Commander-Paars wird separat ausgewiesen');
  if (SHOT) { await page.$eval('#deck-result', (e) => e.scrollIntoView()); await page.waitForTimeout(800); await page.screenshot({ path: `${SHOT}/partner-deck.png` }); }

  // Pir → Toothy automatisch
  await page.click('#qb-partner-x');
  await page.fill('#qb-cmdr', 'Pir, Imaginative Rascal');
  await page.dispatchEvent('#qb-cmdr', 'change');
  await page.waitForFunction(() => document.querySelector('#qb-partner').value.toLowerCase().includes('toothy'), null, { timeout: 20000 });
  check(true, `„Partner with“ automatisch eingetragen: ${await page.inputValue('#qb-partner')}`);

  // Verbotenes Paar
  await page.fill('#qb-partner', 'Tymna the Weaver');
  await page.dispatchEvent('#qb-partner', 'change');
  await page.click('#qb-go');
  await page.waitForFunction(() => document.querySelector('#qb-status').classList.contains('error'), null, { timeout: 30000 });
  check(/bestimmten Partner/.test(await page.textContent('#qb-status')), `Verbotenes Paar abgelehnt: ${(await page.textContent('#qb-status')).trim()}`);

  console.log('JS-Fehler:', errors.length ? errors : 'keine');
  await browser.close();
  server.close();
})();
