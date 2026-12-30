// Effekt-Test Life Counter: Pulsieren bei Schaden/Heilung, Druckwelle, Herzschlag, Ausscheiden, Wiederbeleben.
// Ausführen: node test/life-fx.js   (Screenshots: SHOT_DIR=...)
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
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await ctx.route(/fonts\.(googleapis|gstatic)|scryfall|edhrec/, (r) => r.abort());
  await page.goto(base);
  await page.click('.tab-btn[data-tab="life"]');
  await page.click('#ls-start');
  await page.waitForSelector('#life:not(.hidden) .ptile');
  await page.waitForTimeout(1500);
  const T = (i) => `.ptile[data-p="${i}"]`;
  const life = (i) => page.$eval(`${T(i)} .plife:not(.ghost)`, (e) => +e.textContent);
  const has = (i, cls) => page.$eval(T(i), (e, c) => e.classList.contains(c), cls);
  const tap = async (i, d, n = 1) => { const z = await page.$(`${T(i)} .zone.${d}`); for (let k = 0; k < n; k++) await z.click({ force: true, delay: 10 }); };

  // Schaden in Folge: Pulsieren wird stärker
  await tap(0, 'minus', 2);
  const k1 = await page.$eval(T(0), (e) => +e.style.getPropertyValue('--k'));
  await tap(0, 'minus', 6);
  const k2 = await page.$eval(T(0), (e) => +e.style.getPropertyValue('--k'));
  check(await has(0, 'hurt'), 'Schaden: Kachel pulsiert rot');
  check(k2 > k1, `Pulsieren wird stärker mit mehr Schaden (Stärke ${k1} → ${k2})`);
  check((await page.$$(`${T(0)} .pfloat`)).length > 0, 'Schwebende −Zahlen an der Tippstelle');
  check((await page.$$(`${T(0)} .pshock, ${T(0)} .shards`)).length > 0, 'Ab 5 Schaden: Druckwelle + Splitter');
  if (SHOT) await page.screenshot({ path: `${SHOT}/fx-hurt.png` });

  // Heilen
  await tap(1, 'plus', 6);
  check(await has(1, 'heal'), 'Heilung: grünes Pulsieren');
  check((await page.$$(`${T(1)} .sparks i`)).length > 0, 'Heilung: aufsteigende Funken');
  await page.waitForTimeout(150);
  if (SHOT) await page.screenshot({ path: `${SHOT}/fx-heal.png` });
  await page.waitForTimeout(1800);
  check(!(await has(0, 'hurt')), 'Pulsieren endet, wenn die Änderung übernommen ist');

  // Gedrückt halten (−10er-Schritte), dann wenig Leben → schneller Herzschlag
  const z = await page.$(`${T(2)} .zone.minus`);
  const box = await z.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down(); await page.waitForTimeout(480 + 650 * 2 + 200); await page.mouse.up();
  await tap(2, 'minus', 6);
  await page.waitForTimeout(300);
  check(await has(2, 'low'), `Wenig Leben (${await life(2)}): Herzschlag aktiv, Tempo ${await page.$eval(T(2), (e) => e.style.getPropertyValue('--beat'))}`);

  // Ausscheiden
  await tap(2, 'minus', await life(2));
  await page.waitForTimeout(250);
  check((await has(2, 'dying')) && (await has(2, 'dead')), 'Leben 0: Ausscheide-Animation');
  if (SHOT) await page.screenshot({ path: `${SHOT}/fx-dead.png` });
  await page.waitForTimeout(1600);
  await tap(2, 'plus', 1);
  await page.waitForTimeout(120);
  check((await page.$$(`${T(2)} .pshock.gold`)).length > 0, 'Wiederbelebt: goldene Druckwelle');

  console.log('JS-Fehler:', errors.length ? errors : 'keine');
  await browser.close();
  server.close();
})();
