# Commander Werkstatt

Statische Website für MTG-Commander-Decks – ohne Server, ohne Build-Schritt.

## Funktionen

**Deck analysieren**
- Deckliste einfügen (Moxfield-, Archidekt-, MTGA- und MTGO-Format, Commander per `Commander`-Abschnitt oder `*CMDR*`)
- Statistiken: Länder, Rampe, Kartenvorteil, Interaktion, Board Wipes, Manakurve, Deckpreis
- Bracket-Einschätzung (Game Changer, Extra-Züge, Massen-Landzerstörung, Tutoren) gegen dein Ziel-Bracket
- Regelprüfung: Deckgröße, Farbidentität, Bannliste, Singleton
- **Cuts** mit Begründung (wenig gespielt, hohe Manakosten, passt nicht zum Theme, über Bracket/Budget …)
- **Adds** nach fehlenden Kategorien plus Synergie-Karten für deinen Commander
- **Budget**: Preisgrenze pro Karte und günstigere Alternativen für teure Karten
- Adds/Cuts abhaken → angepasste Liste kopieren oder übernehmen

**Precons**
- Alle 200 Commander-Precons (MTGJSON) durchsuchen – nach Name, Commander, Set und Farben
- Pro Precon: Statistiken, Bracket, automatisch erkannte Themes, Cuts & Adds
- **Schnelles Upgrade-Paket**: 5/10/15 Tausche im gewählten Budget inkl. Gesamtkosten, Einkaufsliste und upgedateter Liste
- **Umbau-Ideen**: alternative Commander (aus dem Deck selbst, ähnliche laut EDHREC, passend zu den Themes) mit Angabe, wie viele Karten spielbar bleiben – per Klick als Umbau analysieren

**Neue Commander**
- Alle neu gedruckten Commander (keine Reprints) live von Scryfall – aus Sets, Commander-Precons und **Secret Lair** Drops, inklusive bereits angekündigter Karten
- Zeitraum 30 Tage bis 1 Jahr, gruppiert nach Set und Erscheinungsdatum
- Filter: Quelle (Secret Lair / Precons / Sets / nur angekündigt), Farben, Textsuche; Sortierung nach Erscheinen, Beliebtheit, Preis oder Name
- Pro Commander: „Deck bauen“ (direkt im Deck-Assistenten) und Link zu EDHREC

**Life Counter**
- 2–6 Spieler, Startleben 20/30/40; jedes Feld zum Spieler am Tisch gedreht (Hoch- und Querformat)
- Tippen ±1, gedrückt halten ±10, Delta-Pille der letzten Änderung
- **Commander-Hintergründe**: jeder Commander als randloses Wallpaper mit langsamer Kamerafahrt – Suche, beliebte Commander, Zufall und Auswahl aller Artworks; das Auswahlfenster öffnet sich zum jeweiligen Spieler gedreht
- **Animationen**: Einflug + Hochzählen beim Start, rollende Zahlen, Tipp-Wellen, grüner/roter Blitz, pulsierende Warnung bei wenig Leben, Sieg mit Krone und Konfetti, W20 mit Kritisch/Patzer; abschaltbar (respektiert „Bewegung reduzieren“)
- **Zahlenschriften**: Kantig (Big Shoulders Display), Rund (Unbounded), Episch (Cinzel), Clean (Inter) – lokal eingebunden, offline verfügbar
- **Commander-Schaden-Modus**: Angreifer tippt ⚔, alle Gegner zeigen den Schaden dieses Commanders und werden per ±1 getippt (zieht Leben ab, 21 = raus); Partner-Commander werden getrennt gezählt
- Pro Spieler: Commander-Schaden je Gegner auch im Menü, Gift, Commander-Steuer, Energie, Erfahrung, Name, Farbe
- Menü: Spielzeit, W20/W6/Münze, zufälliger Startspieler, Verlauf, Neustart, Vollbild
- Bildschirm bleibt an, Spielstand wird automatisch gespeichert; direkt aufrufbar über `#life`

**Als App (PWA)**
- Installierbar auf iPhone/Android/PC (Manifest, Icons, Service Worker), startet im Vollbild
- Offline nutzbar: App-Dateien, Precon-Listen, Schriften und geladene Kartenbilder werden zwischengespeichert
- Bei Änderungen an App-Dateien `VERSION` in `sw.js` und die `?v=`-Parameter in `index.html` erhöhen

**Deck bauen** (eigener Bereich, Knopf „Bauen“)
- **Commander + Budget → Deck**: Commander suchen (mit Vorschau oder Zufall), Deckpreis per Schieberegler (50 € bis unbegrenzt) und Bracket wählen – fertige 100-Karten-Liste, die das Budget für die 99 Karten einhält (Commander separat ausgewiesen)
- **Partner / Background**: zweiter Commander (Partner, Partner with – wird automatisch eingetragen, Partner-Varianten wie Friends forever, Choose a Background, Doctor's companion); Regeln werden geprüft, passende Partner vorgeschlagen
- **Pflichtkarten**: Karten, die unbedingt rein sollen (Farbidentität und Bannliste werden geprüft)
- **Bildansicht wie bei Moxfield** (oder Liste): Karte antippen → günstigere Alternativen und Upgrades mit gleicher Rolle, inkl. Preisunterschied und Trend-Markierung, per Klick tauschen
- **Bracket-Check** nach den offiziellen Commander-Brackets (Game Changer live von Scryfall, Extra-Züge, Massen-Landzerstörung, Tutoren); Empfehlungen aus EDHREC-Spieldaten inkl. Trend-Wert
**Deck bauen → Selbst bauen**
- Farbe oder Farbkombi wählen (mit Namen wie Golgari, Esper …), dann aus allen passenden Commandern wählen
- Alle Vorschläge (EDHREC + Scryfall) als Kartenbilder mit Spielquote, Preis und Trend; Antippen nimmt eine Karte ins Deck oder heraus
- Filter nach Rolle und Preis, Suche fügt jede beliebige Karte hinzu (Farbidentität/Bannliste geprüft)
- „Mein Deck“: Kartenzahl, Preis, Rollen-Zähler mit Richtwerten, Manakurve, Standardländer, Auffüllen, Export, Analyzer; wird automatisch gespeichert

**Assistent** (Commander finden per Fragebogen):
1. Lieblingsfarben (genau oder als Obergrenze)
2. Bracket 1–5
3. Deckziel / Themes (Mill, Voltron, Tokens, Aristocrats, +1/+1-Marken, Spellslinger, Reanimator, Landfall, Artefakte, Enchantress, Lebenspunkte, Blink, Superfriends, Wheels, Group Hug, Stax, Burn, Kontrolle, Typal …)
4. Budget-Stufe
5. Optional: eigener Commander

→ Commander-Vorschläge → komplettes 100-Karten-Deck (Rampe/Draw/Interaktion/Wipes/Theme/Länder, Basics nach Farbsymbolen verteilt), als Text kopierbar oder als `.txt` speicherbar.

## Datenquellen

- [Scryfall API](https://scryfall.com/docs/api) – Kartendaten, Preise (EUR/USD), Popularität (`edhrec_rank`), Game-Changer-Flag
- [MTGJSON](https://mtgjson.com) – Precon-Decklisten, gebündelt in `data/precons.js` (aktualisieren: `NODE_USE_ENV_PROXY=1 node tools/build-precons.js`)
- [EDHREC](https://edhrec.com) JSON – Spielhäufigkeit und Synergie pro Commander. Das ist **keine offizielle API**; ist sie nicht erreichbar (z. B. wegen CORS), arbeitet die Seite automatisch nur mit Scryfall-Daten weiter.

## Starten

`index.html` direkt im Browser öffnen – oder lokal servieren:

```bash
python3 -m http.server 8000
# http://localhost:8000
```

Zum Veröffentlichen eignet sich GitHub Pages (Settings → Pages → Branch wählen, Ordner `/`).

## Tests

```bash
node test/parser.test.js          # Parser & Kartenkategorien
node test/smoke.js                # UI-Durchlauf mit gemockten APIs (Playwright)
node test/smoke.js --edhrec       # dasselbe mit gemockten EDHREC-Daten
node test/live.js                 # kompletter Durchlauf gegen die echten APIs (Netz nötig)
node test/live-new.js             # Tab „Neue Commander“ gegen Scryfall
node test/live-qb.js              # Commander + Budget → Deck (Netz nötig)
node test/live-deckview.js        # Pflichtkarten, Bildansicht, Alternativen & Tausch (Netz nötig)
node test/partner.test.js         # Partner-Regeln mit echten Karten (Netz nötig)
node test/live-partner.js         # Deck bauen mit Partner-Commandern (Netz nötig)
node test/live-selfbuild.js       # Selbst bauen: Farben → Commander → Karten (Netz nötig)
node test/life.js                 # Life Counter + App/Offline (lokaler Server)
node test/live-life.js            # Commander-Hintergründe, Schriften, Animationen (Netz nötig)
```

## Struktur

```
index.html
css/style.css
data/precons.js  Precon-Listen (generiert)
tools/build-precons.js
js/data.js     Themes, Brackets, Budgets, Richtwerte
js/api.js      Scryfall- & EDHREC-Zugriff (Rate-Limit, Cache)
js/cards.js    Parser, Kategorien, Preise
js/engine.js   Analyse, Adds/Cuts, Commander-Vorschläge, Deck-Generator
js/app.js      Oberfläche
js/life.js     Life Counter
sw.js          Service Worker (Offline/App)
manifest.webmanifest, icons/  App-Manifest und Icons (tools/make-icons.js)
fonts/         Lokale Schriften (SIL OFL, siehe fonts/LICENSE.md)
```

Inoffizielles Fan-Projekt, nicht mit Wizards of the Coast verbunden.
