// Live-Test: Pflichtkarten, Bildansicht, Alternativen & Tausch, Bracket-Check.
// Ausführen: NODE_USE_ENV_PROXY=1 node test/live-deckview.js   (Screenshots: SHOT_DIR=...)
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
  await page.goto(base + '#wizard');

  await page.fill('#qb-cmdr', 'Edgar Markov');
  await page.dispatchEvent('#qb-cmdr', 'change');
  await page.$eval('#qb-budget', (el) => { el.value = 3; el.dispatchEvent(new Event('input')); }); // 150 €
  check(/Game Changer/.test(await page.textContent('#qb-bracket-info')), `Bracket-Info: „${(await page.textContent('#qb-bracket-info')).slice(0, 60)}…“`);
  await page.click('.qb-must summary');
  await page.fill('#qb-must', 'Sol Ring\nBloodline Keeper\nVampire Nocturnus\nCounterspell\nGibtsNichtKarte XYZ');
  await page.dispatchEvent('#qb-must', 'input');
  if (SHOT) { await page.evaluate(() => document.querySelector('.qb-must').scrollIntoView({ block: 'center' })); await page.waitForTimeout(300); await page.screenshot({ path: `${SHOT}/dv-must.png` }); }
  await page.click('#qb-go');
  await page.waitForSelector('#deck-result .vcard', { timeout: 180000 });
  const pins = await page.$$eval('#deck-result .vcard.forced', (n) => n.length);
  check(pins === 3, `3 Pflichtkarten im Deck markiert (📌): ${pins}`);
  const issues = await page.$eval('#deck-result', (e) => e.querySelector('.issues')?.textContent || '');
  check(/Counterspell passt nicht zur Farbidentität/.test(issues), 'Falschfarbige Pflichtkarte wird gemeldet');
  check(/nicht gefunden/.test(issues), 'Unbekannte Pflichtkarte wird gemeldet');
  const size = await page.$eval('#deck-result .tags', (e) => (e.textContent.match(/(\d+) Karten/) || [])[1]);
  check(+size === 100, `Deck hat ${size} Karten`);
  const bc = await page.$$eval('#deck-result .bc', (n) => n.map((x) => x.textContent.replace(/\s+/g, ' ').trim()));
  check(bc.length === 4, `Bracket-Check: ${bc.join(' | ')}`);
  if (SHOT) { await page.$eval('#deck-result .deck-bar', (e) => e.scrollIntoView()); await page.waitForTimeout(1500); await page.screenshot({ path: `${SHOT}/dv-visual.png` }); }

  // Karte antippen → Alternativen
  const target = await page.$eval('#deck-result .vgroup:first-child .vcard:not(.forced)', (e) => e.dataset.card);
  await page.click(`#deck-result .vcard[data-card="${target}"]`);
  await page.waitForSelector('.sheet:not(.hidden) .sheet-card');
  await page.waitForFunction(() => !document.querySelector('.sheet .pwall-loading'), null, { timeout: 30000 });
  const cheaper = await page.$$eval('.sheet [data-alt="cheaper"] .alt', (n) => n.map((x) => x.querySelector('a').textContent));
  const upgrades = await page.$$eval('.sheet [data-alt="upgrades"] .alt', (n) => n.map((x) => x.querySelector('a').textContent + ' ' + x.querySelector('.alt-price').textContent.replace(/\s+/g, ' ')));
  check(cheaper.length + upgrades.length > 0, `„${target}“ → günstiger: ${cheaper.slice(0, 3).join(', ') || '–'} | Upgrades: ${upgrades.slice(0, 3).join(', ') || '–'}`);
  await page.waitForTimeout(500);
  if (SHOT) await page.screenshot({ path: `${SHOT}/dv-sheet.png` });

  // Tauschen
  const btn = (await page.$('.sheet [data-alt="upgrades"] [data-swap]')) || (await page.$('.sheet [data-swap]'));
  const newName = await btn.getAttribute('data-swap');
  await btn.click();
  await page.waitForTimeout(400);
  const names = await page.$$eval('#deck-result .vcard[data-card]', (n) => n.map((x) => x.dataset.card));
  check(names.includes(newName) && !names.includes(target), `Getauscht: ${target} → ${newName}`);
  check(/getauscht/.test(await page.textContent('#deck-msg')), 'Bestätigung angezeigt');

  // Listenansicht
  await page.click('#deck-result [data-view="list"]');
  check((await page.$$('#deck-result .deck-line')).length > 30, 'Listenansicht zeigt die Karten');
  await page.click('#deck-result [data-view="visual"]');
  console.log('JS-Fehler:', errors.length ? errors : 'keine');
  await browser.close();
  server.close();
})();
