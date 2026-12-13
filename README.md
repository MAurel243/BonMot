# BonMot – Französisch-Vokabeltrainer

Lokale Web-App zum Lernen der rund 1200 wichtigsten französischen Wörter mit Spaced Repetition.

**Starten:** `index.html` per Doppelklick im Browser öffnen. Kein Server, keine Installation.

## Dateien
- `index.html`, `style.css`, `app.js`: die App
- `words.js`: die Vokabeln (reine Daten, getrennt vom App-Code, automatisch erzeugt)
- `tools/data/*.txt`: Quelle der Vokabeln, eine Datei pro Thema (Teilblöcke wie „Essen & Trinken 1/2“ gehören zum selben Thema) (Format siehe Kopf von `tools/build_words.py`)
- `tools/irregular.py`: einzeln geprüfte unregelmäßige Verben, Plurale, Adjektiv- und Begleiterformen
- `tools/build_words.py`: erzeugt `words.js` inkl. Konjugationen und Formentabellen (`python3 tools/build_words.py`)
- `tools/report_irregular.txt`: Liste aller eingetragenen unregelmäßigen Formen zum Prüfen
- `tools/lexique_freq.py` → `tools/freq_lexique.tsv`: Häufigkeit jedes Worts laut Lexique 3.83 (pro Million Wörter, Mittel aus Filmuntertiteln und Büchern; New & Pallier, lexique.org, CC BY-SA 4.0). Moderne Wörter, die Lexique unterschätzt (internet, e-mail …), haben Schätzwerte; Mehrwortausdrücke ohne eigenen Eintrag: seltenstes Teilwort × 0,2
- `manifest.webmanifest`, `sw.js`, `icon*.png/svg`: damit die App auf dem Handy installierbar ist und offline läuft (nur wenn sie unter einer https-Adresse liegt)

## Funktionen
- Karteikarten DE → FR / FR → DE mit einem gemeinsamen Fortschritt (die Richtung bestimmt nur die Anzeige)
- Neue Karten kommen nach Themen sortiert (Reihenfolge der Dateien in `tools/data/`), innerhalb eines Themas nach Lexique-Häufigkeit (Zahlen und Kalender in natürlicher Reihenfolge); Wiederholungen bleiben gemischt
- Aussprache: 🔊 bei Wort und Beispielsatz (Sprachausgabe des Browsers), optional automatisch beim Aufdecken
- Lernmethoden (DE → FR, Auswahl in der Übersicht): Karteikarte, Lückentext oder Gemischt (zufällig je Karte). Alle zählen voll für die Wiederholungs-Intervalle; beim Lückentext schlägt die App die Bewertung vor (Enter übernimmt). Beim Lückentext zeigen neue Wörter den Anfangsbuchstaben als Hilfe, bei „Gemischt“ kommen sie zuerst als Karteikarte
- Tagesziel und Kalender der letzten 18 Wochen in der Übersicht
- Eigene Wörter im Tab „Wörter“ hinzufügen (werden als Erstes gelernt, können wieder gelöscht werden)
- Konjugationstabellen (Verben) und Formentabellen (Nomen, Adjektive, Begleiter), jede Form einzeln anhörbar (🔊)
- Zurück-Taste beim Lernen: nimmt die letzte Bewertung zurück, falls man sich verklickt hat (Taste Z)
- Favoriten: Stern ☆ auf der Karte (Taste F) und in der Wortliste, Filter „Nur Favoriten“ und Übungsrunde in der Übersicht (ändert keine Intervalle)
- Extra-Training in der Übersicht (ändert keine Intervalle, je eigene Statistik):
  - Formen: Genus/Numerus bestimmen, Formen bilden
  - Konjugation: Zeit + Person vorgegeben, Verbform eintippen (mit oder ohne Pronomen)
- Wortwahl im Satz (Extra-Training): Beispielsatz mit Lücke und 4 ähnlichen Wörtern zur Auswahl (gleiches Thema und gleiche Wortart, passend gebeugt, plus typische Verwechslungen wie savoir/connaître, an/année, regarder/voir); danach Bedeutung aller Optionen
- Problemwörter in der Übersicht (oft „Gar nicht“/„Nicht ganz“) mit Extra-Runde, die keine Intervalle ändert

Warum `words.js` statt `words.json`? Browser blockieren `fetch()` auf lokale Dateien (file://). Eine Skriptdatei mit den Daten lädt dagegen überall.

## Lernlogik (SM-2-Variante)
- **Sehr leicht:** mindestens 1 Monat (bei Wiederholungen „Wusste ich“-Abstand × 1,3, falls länger)
- **Wusste ich:** neue Karte 3 Tage, nach einem Fehler 1 Tag, danach × Leichtigkeitsfaktor (Start 2,5)
- **Nicht ganz:** neue Karte in ca. 10 Min. (später in der Sitzung) nochmal; bei Wiederholungen etwas länger als bisher (×1,2), Faktor sinkt
- **Gar nicht:** Karte kommt in derselben Sitzung nach 3 Karten wieder, Faktor sinkt
- **Gelernt:** 3× hintereinander „Wusste ich“ (einstellbar)
- 20 neue Karten pro Tag (einstellbar)
- Tastatur: Leertaste = aufdecken, 1–4 = bewerten, Z = zurück, F = Favorit

Der Fortschritt liegt in `localStorage` des Browsers. Unter „Einstellungen“ lässt er sich als Datei exportieren und importieren. Beim Import werden beide Stände zusammengeführt (pro Karte gilt der zuletzt gelernte Stand), so kann man zwischen Laptop und Handy wechseln.

## Auf dem Handy nutzen (GitHub Pages, kostenlos)
1. Auf github.com ein neues **öffentliches** Repository anlegen, z. B. `vokabel-app` (Pages für private Repositories braucht GitHub Pro, für Studierende kostenlos über das Student Developer Pack).
2. „Add file → Upload files“: alle Dateien aus diesem Ordner hochladen (der Ordner `tools` ist optional).
3. Settings → Pages → Source „Deploy from a branch“, Branch `main`, Ordner `/ (root)` → Save.
4. Nach ca. 1 Minute läuft die App unter `https://<dein-name>.github.io/vokabel-app/`.
5. Am Handy öffnen und „Zum Home-Bildschirm“ wählen (iPhone: Safari → Teilen; Android: Chrome → ⋮ → App installieren). Danach läuft sie auch offline.

Im Repository liegen nur App und Vokabeln, der Lernfortschritt bleibt auf dem Gerät.

**Updates:** In `index.html` hängen an `style.css`, `words.js` und `app.js` Versionsnummern (`?v=…`). Sie werden bei jeder Änderung erhöht, damit Browser nie alte und neue Dateien mischen.
