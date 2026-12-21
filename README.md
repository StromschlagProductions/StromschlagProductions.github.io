# StromschlagProductions.github.io
## Plugin-Bundle

Die Erstellung, automatische Erkennung neuer Plugins, Sicherheitsprüfungen und Veröffentlichung sind in [docs/BUNDLE.md](docs/BUNDLE.md) beschrieben.

## Live-Series

Der eigene Bereich [Live-Series – Zero-Latency-Plugins](https://larseickstaedt.de/#live-series) steht zwischen den acht Hörspiel-Plugins und den Spezial-Plugins. Stromclip, Stromvoice, Stromfinal und Stromspacer bleiben ausdrücklich außerhalb des Hörspiel-Bundles; ihre Gruppe heißt `live` in `scripts/plugin_groups.json`.

`scripts/live_series_cards.py` prüft alle vier veröffentlichten Releases, öffentlichen Windows-/Source-Downloads, SHA256, ZIP-Integrität, VST3-Architektur/Identität, vollständige Source-/JUCE-/Lizenzinhalte sowie die abgeschlossenen nativen Prüfläufe, bevor der HTML-Bereich und `assets/live-series.json` geschrieben werden. Reproduzierbar mit `python scripts/live_series_cards.py --cache /tmp/stromschlag-release-cache`.

`assets/plugin-releases.js` hält Version, Windows-/Source-/Prüfsummenlinks und Screenshot der Live-Karten gemeinsam aktuell. Unvollständige Releases, Drafts, Prereleases oder API-Fehler behalten die verifizierten statischen Links. Die bisherige Versionspflege der anderen Produktkarten bleibt erhalten. Die heuristische Kartenentdeckung ordnet keine Live-Produkte den Hörspiel-Karten zu; explizite Abschnittsmarker halten Hörspiel- und Spezialkarten getrennt.

Prüfungen: `python -m unittest discover -s tests -v` und `node tests/test_release_links.js`.

## Schrift der Homepage

Die Homepage verwendet bevorzugt **Segoe UI**. In `index.html` steht `'Segoe UI'` im `body`-Font-Stack deshalb vor `system-ui` und `-apple-system`. Diese Reihenfolge bei künftigen Änderungen beibehalten, sofern keine ausdrückliche neue Gestaltungsvorgabe vorliegt. Größen, Abstände und Schriftschnitte der bestehenden Gestaltung bleiben davon unabhängig.

Auf Geräten ohne installierte Segoe UI wird die jeweilige Systemschrift als Ersatz verwendet. Die Seite lädt dafür keine externe Schriftdatei.
