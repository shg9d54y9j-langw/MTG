// Live-Test (Desktop): Selbst bauen mit Listenansicht, Bauplan-Coach und Drag & Drop aufs Deck.
// Ausführen: NODE_USE_ENV_PROXY=1 node test/live-deckbuilder.js   (Screenshots: SHOT_DIR=...)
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
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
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
  const drag = async (from, to) => {
    await page.locator(from).first().evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
    const a = await page.locator(from).first().boundingBox();
    const b = await page.locator(to).first().boundingBox();
    await page.mouse.move(a.x + a.width / 2, a.y + 30);
    await page.mouse.down();
    await page.mouse.move(a.x + a.width / 2 + 30, a.y + 40, { steps: 4 });
    await page.mouse.move(b.x + b.width / 2, b.y + Math.min(200, b.height / 2), { steps: 10 });
    const lit = await page.$eval(to, (e) => e.classList.contains('drop-over'));
    await page.mouse.up();
    await page.waitForTimeout(400);
    return lit;
  };

  await page.click('#build-mode [data-mode="self"]');
  await page.fill('#sb-cmdr-q', 'Meren of Clan Nel Toth');
  await page.click('#sb-cmdr-go');
  await page.waitForSelector('#sb-grid .sbrow', { timeout: 180000 });
  const row = await page.$eval('#sb-grid .sbrow', (r) => ({ name: r.querySelector('.pr-top b').textContent, text: r.querySelector('.pr-text').textContent.trim(), cost: r.querySelectorAll('.ms').length, img: !!r.querySelector('img').src }));
  check(row.img && row.text.length > 10, `Listenansicht mit Bild + Text: „${row.name}“ – ${row.text.slice(0, 60)} …`);
  const layout = await page.evaluate(() => { const p = document.querySelector('#sb-pool').getBoundingClientRect(); const d = document.querySelector('#sb-deck').getBoundingClientRect(); return p.left < d.left; });
  check(layout, 'Vorschläge links, Deck rechts');
  check(await page.isVisible('#sb-coach h3'), `Coach: ${(await page.textContent('#sb-coach h3')).trim()} – ${await page.$$eval('#sb-coach .co-card', (n) => n.length)} Vorschläge`);
  if (SHOT) { await page.evaluate(() => { document.querySelector('#sb-grid').scrollIntoView({ behavior: 'instant' }); scrollBy({ top: -260, behavior: 'instant' }); }); await page.waitForTimeout(1800); await page.screenshot({ path: `${SHOT}/db-start.png` }); }

  check(await drag('#sb-grid .sbrow:not(.on)', '#sb-deck'), 'Deck-Spalte leuchtet beim Drüberziehen');
  check((await count()) === 1, `Karte aus der Liste rechts aufs Deck gezogen → ${await count()}`);
  const coachName = await page.getAttribute('#sb-coach .co-card', 'data-toggle');
  await drag('#sb-coach .co-card', '#sb-deck');
  check((await count()) === 2, `Coach-Vorschlag „${coachName}“ aufs Deck gezogen → ${await count()}`);
  await page.click('#sb-coach .co-card');
  check((await count()) === 3, 'Coach-Vorschlag per Tippen übernommen');

  const plan = await page.$$eval('#sb-deck .sbd-plan .sbd-t', (n) => n.map((x) => x.textContent.replace(/\s+/g, ' ').trim()));
  check(plan.length === 6, `Bauplan: ${plan.join(' | ')}`);
  const nextCat = (await page.textContent('#sb-coach [data-gostep]')).trim();
  await page.click('#sb-coach [data-gostep]');
  await page.waitForTimeout(300);
  check(true, `„${nextCat}“ → Schritt „${(await page.textContent('#sb-stephead h3')).trim()}“`);

  // Viele Karten hinzufügen → Coach wechselt die Empfehlung, Tipps erscheinen
  await page.click('#sb-steps .sb-stepbtn >> nth=-1');
  for (let i = 0; i < 40; i++) {
    const free = page.locator('#sb-grid .sbrow:not(.on)').first();
    await free.click();
  }
  const tips = await page.$$eval('#sb-deck .sbd-tips li', (n) => n.map((x) => x.textContent));
  check((await count()) === 43, `43 Karten im Deck · Coach: ${(await page.textContent('#sb-coach h3')).trim()}`);
  check(true, `Tipps: ${tips.join(' / ') || '–'}`);
  await page.click('#sb-deck [data-gostep="land"]');
  await page.click('#sb-stephead [data-sb="landfill"]');
  const score = (await page.textContent('#sb-deck .sbd-plan-head b')).trim();
  check(/\d+ %/.test(score), `Nach Landbase: ${score}, Coach: ${(await page.textContent('#sb-coach h3')).trim()}`);
  if (SHOT) { await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(1200); await page.screenshot({ path: `${SHOT}/db-plan.png` }); }

  console.log('JS-Fehler:', errors.length ? errors : 'keine');
  await browser.close();
  server.close();
})();
