// Partner-Regeln mit echten Kartendaten prüfen (lädt die Karten einmalig von Scryfall).
// Ausführen: NODE_USE_ENV_PROXY=1 node test/partner.test.js
global.window = global;
require('../js/data.js'); require('../js/api.js'); require('../js/cards.js'); require('../js/engine.js');

const NAMES = ['Thrasios, Triton Hero', 'Tymna the Weaver', 'Pir, Imaginative Rascal', 'Toothy, Imaginary Friend',
  'Wilson, Refined Grizzly', 'Raised by Giants', 'Edgar Markov', 'The Fourth Doctor', 'Sarah Jane Smith',
  'Bjorna, Nightfall Alchemist', 'Cecily, Haunted Mage'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const cards = {};
  for (const n of NAMES) {
    const res = await fetch('https://api.scryfall.com/cards/named?exact=' + encodeURIComponent(n), { headers: { 'User-Agent': 'CommanderWerkstatt-Test/1.0', Accept: 'application/json' } });
    cards[n] = await res.json();
    await sleep(120);
  }
  const E = MTG.engine;
  let fail = 0;
  const pair = (a, b, ok) => {
    const err = E.partnerError(cards[a], cards[b]);
    const pass = ok ? err === null : err !== null;
    if (!pass) fail++;
    console.log(`${pass ? '✓' : '✗'} ${a} + ${b}: ${err === null ? 'erlaubt' : 'nicht erlaubt (' + err + ')'}`);
  };
  pair('Thrasios, Triton Hero', 'Tymna the Weaver', true);
  pair('Pir, Imaginative Rascal', 'Toothy, Imaginary Friend', true);
  pair('Pir, Imaginative Rascal', 'Thrasios, Triton Hero', false);
  pair('Wilson, Refined Grizzly', 'Raised by Giants', true);
  pair('Tymna the Weaver', 'Raised by Giants', false);
  pair('The Fourth Doctor', 'Sarah Jane Smith', true);
  pair('Bjorna, Nightfall Alchemist', 'Cecily, Haunted Mage', true);
  pair('Bjorna, Nightfall Alchemist', 'Thrasios, Triton Hero', false);
  pair('Edgar Markov', 'Tymna the Weaver', false);
  console.log(NAMES.map((n) => `${n.split(',')[0]}: ${E.partnerAbility(cards[n])}`).join(' | '));
  process.exit(fail ? 1 : 0);
})();
