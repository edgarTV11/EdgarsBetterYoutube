# EdgarsBetterYoutube

[English](README.md) | **Deutsch**

Ein kleiner Desktop-Browser für Windows mit einer **Seitenleiste für Webseiten**. Auf YouTube öffnet jedes angeklickte Video einen eigenen Tab, wird im Hintergrund mit [yt-dlp](https://github.com/yt-dlp/yt-dlp) heruntergeladen und dann in einem eigenen Player abgespielt. Jede Seite wird durch eine einfache Textdatei gesteuert, die festlegt, wo du landest und welche Adressen erlaubt sind. Alles andere (Werbe-Weiterleitungen, Pop-ups, fremde neue Tabs) wird blockiert.

> **Mit KI erstellt.** Dieses Projekt wurde mit Hilfe einer KI (Claude von Anthropic) entworfen und geschrieben, angeleitet vom Autor. Lies bitte den [KI-Hinweis](#ki-hinweis) und den [Haftungsausschluss](#haftungsausschluss), bevor du es benutzt.

<!-- Screenshots hier einfügen, z. B. ![Hauptfenster](docs/screenshot.png) -->

## Inhalt

- [Download](#download)
- [Was die App macht](#was-die-app-macht)
- [Funktionen](#funktionen)
- [Seitenleiste und erlaubte Seiten](#seitenleiste-und-erlaubte-seiten)
- [Player und Tastenkürzel](#player-und-tastenkürzel)
- [Anmelden](#anmelden)
- [Wo Dateien gespeichert werden](#wo-dateien-gespeichert-werden)
- [Updates](#updates)
- [Selbst bauen](#selbst-bauen)
- [Eine Version veröffentlichen](#eine-version-veröffentlichen)
- [Projektaufbau](#projektaufbau)
- [Bekannte Grenzen](#bekannte-grenzen)
- [KI-Hinweis](#ki-hinweis)
- [Haftungsausschluss](#haftungsausschluss)
- [Lizenz](#lizenz)

## Download

Den Installer findest du unter **[Releases](https://github.com/edgarTV11/EdgarsBetterYoutube/releases)**: `EdgarsBetterYoutube-Setup-x.y.z.exe`.

- Windows 10/11, 64 Bit.
- Alles Nötige (yt-dlp, ffmpeg, Deno) steckt im Installer. Für die Installation brauchst du kein Internet und nichts Zusätzliches. Die eine Datei kannst du auf einen anderen PC kopieren.
- Der Installer fragt, ob eine Desktop-Verknüpfung erstellt werden soll.
- Windows SmartScreen warnt eventuell vor einem unbekannten Herausgeber, weil der Installer nicht signiert ist. Wähle *Weitere Informationen → Trotzdem ausführen*.

## Was die App macht

1. Du surfst in der App auf YouTube (mit deinem Konto, wenn du dich anmeldest).
2. Du klickst ein Video an. Ein **neuer Tab** öffnet sich, und yt-dlp lädt das Video im Hintergrund herunter. Der Fortschritt steht im Tab-Titel (zum Beispiel `⬇ 45% Titel`), auch wenn du in einem anderen Tab arbeitest.
3. Ist der Download fertig, erscheint das Video in einem eigenen Player in diesem Tab. Es startet **pausiert**, bis du auf Start klickst. Wechselst du zu einem anderen Tab oder einer anderen Seite, wird das Video **automatisch pausiert**.
4. Schließt du den Tab, wird das heruntergeladene Video **gelöscht**.
5. Schließt du die App, bleiben Tabs und Downloads erhalten. Unfertige Downloads laufen beim nächsten Start weiter.

## Funktionen

**Browser und Tabs**
- Seitenleiste links mit einem Symbol pro Webseite (YouTube, der fest eingebaute **Browser** und Seiten, die du selbst hinzufügst).
- **Browser-Kategorie (🌐):** ein normaler Browser für **alle Webseiten**, ganz ohne die Download-Funktionen. Eingaben, die keine Adresse sind, werden mit Google gesucht. Anmelde-Popups funktionieren, und Seiten müssen vor Kamera, Mikrofon, Standort oder Benachrichtigungen fragen (du wirst einmal pro Seite gefragt, die Antwort wird in `permissions.json` gespeichert). Die Google-Anmeldung klappt über den Schloss-Knopf (über Edge oder Chrome, wie bei YouTube). Startseite und Regeln stehen in `Browser.txt`.
- **Tracking-Schutz (Browser und eigene Seiten, nicht YouTube):** sperrt bekannte Tracker- und Werbe-Anfragen (Google Analytics/Ads/DoubleClick, Meta/Facebook-Pixel, X, LinkedIn, TikTok, Microsoft Clarity und Bing-Werbung, Hotjar, Criteo, Taboola und rund 100 weitere), Klick-Pings (`<a ping>`, Beacons) und CSP-Meldungen und entfernt Tracking-Parameter (`utm_*`, `fbclid`, `gclid`, `msclkid`, ...) aus Adressen. Weiterleitungs-Wrapper von Google und Facebook (`google.com/url?q=...`) werden direkt geöffnet. Zusätzlich sendet die App *Do Not Track* und *Global Privacy Control*. Der Schild-Knopf in der Werkzeugleiste zeigt, wie viele Anfragen blockiert wurden; ein Klick schaltet den Schutz nur für die aktuelle Seite aus, falls sie einmal nicht richtig funktioniert.
- Jede Seite hat ihre eigenen Tabs und ihr eigenes Login.
- Ein Klick auf ein Video öffnet einen neuen Tab. Rechtsklick, Mittelklick oder Strg+Klick öffnet ihn **im Hintergrund**, du bleibst auf deiner Seite.
- Tabs und Downloads bleiben nach einem Neustart erhalten. Unterbrochene Downloads werden fortgesetzt.
- Echtes Vollbild: Geht ein Video in den Vollbildmodus, verschwinden Tab-Leiste und Adressleiste.

**Downloads**
- Mit yt-dlp, bis 1080p, mit ffmpeg zusammengefügt.
- **Download-Warteschlange (nur YouTube):** Es läuft immer ein Download gleichzeitig. Warten mehrere Videos, wird das **kleinste zuerst** geladen. Ein laufender Download wird nicht unterbrochen.
- **Tab-Farben (nur YouTube):** 🟢 grün = schon heruntergeladen, 🟡 gelb = lädt gerade, 🔴 rot = wartet in der Warteschlange. Wartende Tabs zeigen ihre Größe, zum Beispiel `⏳ 84 MB Titel`.
- **Pause-Knopf (nur YouTube):** Der Knopf in der Werkzeugleiste pausiert **alle Downloads** auf einmal. Laufende Downloads werden angehalten (die Teildatei bleibt) und machen beim erneuten Drücken dort weiter, wo sie aufgehört haben. Solange pausiert ist, warten neue Videos in der Warteschlange.
- **Download-Qualität (nur YouTube):** Ein Schalter in der Werkzeugleiste stellt die Qualität für neue Downloads ein: **Schlecht** (bis 360p), **Mittel** (bis 720p), **Gut** (bis 1080p, Standard), **Beste** (höchste verfügbare, die Dateien können sehr groß werden). Die Auswahl wird gespeichert. Laufende und fertige Downloads behalten ihre Qualität.
- **Priorität:** Rechtsklick auf einen Video-Tab in der Tab-Leiste und **★ Als Priorität herunterladen**. Dieser Tab wird als Erstes geladen. Ein laufender Download eines anderen Tabs wird angehalten und macht direkt danach weiter. Prioritäts-Tabs tragen ein ★ im Titel. Mit einem weiteren Rechtsklick entfernst du die Priorität.
- **Tabs verschieben:** Tabs lassen sich in der Tab-Leiste per Ziehen umsortieren. Die Reihenfolge bleibt gespeichert.
- **Fehlgeschlagene Downloads neu versuchen:** Scheitert ein Download an einem vorübergehenden Fehler (zum Beispiel *HTTP Error 503*), wird er nach **5 Minuten** automatisch neu versucht. Mit Neu laden (**F5**, **Strg+R**, Neu-laden-Knopf oder dem Knopf *Erneut versuchen* in der Fehleranzeige) startet er sofort neu.
- **QuickWatch (nur YouTube, standardmäßig aus):** Bei Videos über **50 Minuten**, deren kompletter Download länger als **1 Minute** dauern würde, wird das Video in Abschnitten geladen. Der erste Abschnitt ist so lang wie die geschätzte Download-Zeit des ganzen Videos (mindestens 2, höchstens 50 Minuten), danach folgen Abschnitte von je 50 Minuten, einer direkt nach dem anderen. Du kannst nach dem ersten Abschnitt losschauen, und der nächste Abschnitt ist fertig, bevor der vorige zu Ende ist, die Wiedergabe läuft also ohne Pause weiter. Springen kannst du nur im schon geladenen Teil. Einschalten mit dem Knopf **QuickWatch** in der Werkzeugleiste.
- Die Videos liegen im Ordner `Tabs` im Installationsordner und werden gelöscht, wenn ihr Tab geschlossen wird.
- Antwortet YouTube mit *„Sign in to confirm you're not a bot“*, wird der Download automatisch mit deinem Login aus der App wiederholt.

**Eigener Player**
- Titel oben links, der zusammen mit den Bedienelementen erscheint, wenn du die Maus bewegst.
- Zeitleiste mit Pufferanzeige, Lautstärke (wird gemerkt), Geschwindigkeit, Vollbild.
- Optionaler Info-Bereich: Beschreibung, Top-Kommentare und empfohlene Videos (mit dem Knopf ⓘ oder der Taste `i` ein- und ausschalten). Klick auf eine Empfehlung öffnet sie in einem neuen Tab, Rechtsklick im Hintergrund.

**Seiten mit Erlaubt-Listen**
- Jede Seite ist eine einfache `.txt`-Datei: Die erste Zeile ist die Hauptseite, die weiteren Zeilen sind erlaubte URL-Teile.
- Jede Navigation und jeder neue Tab, dessen Adresse keinen erlaubten Teil enthält, wird blockiert. Oben erscheint kurz *„Blockiert: …“*.

**Installer und Updates**
- Normaler Windows-Installer mit optionaler Desktop-Verknüpfung.
- Ein **Update-Knopf** oben links leuchtet blau, wenn auf der Releases-Seite eine neue Version liegt. Ein Klick lädt sie herunter, ersetzt die alte Version und startet die App neu.
- yt-dlp aktualisiert sich bei jedem Start selbst.

## Seitenleiste und erlaubte Seiten

Jede Seite in der Seitenleiste ist eine Textdatei in diesem Ordner:

```
%APPDATA%\EdgarsBetterYoutube\Seiten
```

Rechtsklick auf ein Symbol öffnet seine Textdatei. Der Stift unten in der Seitenleiste öffnet den Ordner.

Beispiel (`YouTube.txt`):

```
# Zeilen mit # sind Kommentare.

https://www.youtube.com        <- erste Zeile: Hauptseite (wird beim Klick auf das Symbol geöffnet)

youtube.com/watch              <- weitere Zeilen: erlaubte URL-Teile, eine pro Zeile
youtube.com/shorts
youtu.be
consent.google.com
```

Regeln:

- Die **erste Zeile ohne #** ist die Hauptseite. Ihre Adresse ist automatisch erlaubt.
- Jede weitere Zeile ist ein **erlaubter URL-Teil**. Eine Adresse wird nur geöffnet, wenn sie mindestens einen dieser Teile enthält.
- Geprüft werden nur Seitenname und Pfad, ohne `https://`, ohne `www.` und ohne `?Parameter`. `youtube.com/watch` erlaubt also `https://www.youtube.com/watch?v=abc`.
- Ein Teil wie `youtube.com` erlaubt alles auf YouTube. Genauere Teile sind strenger.
- Geprüft werden Links, Weiterleitungen, Pop-ups, neue Tabs und in die Adresszeile eingegebene Adressen.
- Der Dateiname ist der Name der Seite. **Für eine neue Seite legst du eine neue `.txt`-Datei** in den Ordner. Eine Datei ohne Hauptseite bleibt unsichtbar, deshalb liegen leere Vorlagen (`Seite3.txt`, `Seite4.txt`) als freie Plätze dabei.
- Änderungen gelten sofort, ein Neustart ist nicht nötig.
- Um eine Datei standardmäßig mitzuliefern, legst du sie in den Ordner `sites-default` des Projekts. Sie wird beim ersten Start einer frischen Installation in den Ordner oben kopiert.

> **Alle Webseiten in einer eigenen Kategorie:** Schreibe eine Zeile mit nur `*` in die Textdatei einer Seite. Das Sternchen erlaubt jede `http`/`https`-Adresse (nie `javascript:`, `data:` oder `file:`). Der fest eingebaute Browser funktioniert genau so.

> Streamingdienste mit Kopierschutz (DRM) brauchen Widevine, das in dieser App nicht enthalten ist. Solche Seiten öffnen sich, die Wiedergabe schlägt aber wahrscheinlich fehl.

## Player und Tastenkürzel

| Taste | Aktion |
|---|---|
| Leertaste / `k` | Wiedergabe / Pause |
| ← / → | 5 Sekunden zurück / vor |
| `j` / `l` | 10 Sekunden zurück / vor |
| ↑ / ↓ | Lauter / leiser |
| `m` | Stumm |
| `f` | Vollbild |
| `i` | Info-Bereich ein / aus |
| Strg+T / Strg+W | Neuer Tab / Tab schließen |
| Strg+L | In die Adresszeile springen |
| Strg + / Strg - / Strg 0 | Vergrößern / Verkleinern / Zurücksetzen (Web-Tabs) |
| F5 / Strg+R | Tab neu laden / fehlgeschlagenen Download neu starten |

Beim Wechsel zu einem anderen Tab oder einer anderen Seite wird das Video automatisch pausiert.

## Anmelden

Google blockiert die Anmeldung in eingebetteten Browsern. Deshalb meldet dich die App über einen echten Browser an:

1. Klicke auf das Schloss-Symbol (auf der YouTube-Seite und im Browser sichtbar) oder auf *Anmelden* bei YouTube.
2. Ein Fenster von Microsoft Edge (oder Google Chrome) öffnet sich. Melde dich dort normal an.
3. Die App erkennt die Anmeldung, übernimmt sie, schließt das Fenster und lädt YouTube neu.

Das ist nur einmal pro Computer nötig. Die Anmeldung ist optional: Downloads funktionieren auch ohne, nur Empfehlungen und Abos fehlen.

## Wo Dateien gespeichert werden

| Was | Wo |
|---|---|
| Heruntergeladene Videos | `<Installationsordner>\Tabs` (Ersatz im Datenordner der App, falls nicht beschreibbar) |
| Textdateien der Seiten | `%APPDATA%\EdgarsBetterYoutube\Seiten` |
| Offene Tabs / Sitzung | `%APPDATA%\EdgarsBetterYoutube\session.json` |
| Login und Cookies des Browsers | `%APPDATA%\EdgarsBetterYoutube` (Electron-Profil) |
| Kopien von yt-dlp / ffmpeg | `%APPDATA%\EdgarsBetterYoutube\bin` |

Cookies bekommt yt-dlp nur, wenn YouTube eine Anmeldung verlangt. Pro Download wird eine temporäre Kopie benutzt und danach gelöscht. Es wird nichts irgendwohin gesendet außer an YouTube/Google (zum Surfen und Herunterladen) und GitHub (für Updates).

## Updates

- **yt-dlp** wird bei jedem Start der App automatisch aktualisiert (Internet nötig).
- **Die App** fragt beim Start und alle paar Stunden die [GitHub-Releases](https://github.com/edgarTV11/EdgarsBetterYoutube/releases) nach der neuesten Version. Am Release muss nur die Datei `EdgarsBetterYoutube-Setup-x.y.z.exe` hängen, und sein Tag (zum Beispiel `v1.4.2`) muss höher sein als die installierte Version. Gibt es eine neuere Version, leuchtet der **Update-Knopf** oben links (über den Seitensymbolen) **blau**. Ein Klick lädt das Update herunter (der Knopf zeigt den Fortschritt). Ist es fertig, wird er **grün** und fragt nach dem Neustart: Die alte Version wird automatisch ersetzt, und die App startet mit deinen Tabs neu. Ohne Klick wird nichts heruntergeladen. Mit einem Klick auf den grauen Knopf kannst du jederzeit selbst nach Updates suchen.
- Updates behalten deinen Ordner `Tabs`, deine Seiten und dein Login.
- Der Knopf funktioniert nur in der installierten Version, nicht beim Start aus dem Quellcode.

## Selbst bauen

Voraussetzung: Windows 10/11 (64 Bit) und Internet. Node.js musst du **nicht** installieren.

1. Projekt herunterladen (*Code → Download ZIP*) und entpacken.
2. `BUILD.bat` doppelklicken. Es lädt ein portables Node.js, yt-dlp, ffmpeg und Deno und baut den Installer.
3. Der Installer liegt danach im Ordner `dist`.

Falls ein Fehler mit *symbolic link* erscheint: Entwicklermodus in Windows einschalten (Einstellungen → Für Entwickler).

### Entwickeln

Mit eigenem Node.js (Version 20 oder neuer):

```
npm install
npm run fetch     # lädt yt-dlp, ffmpeg und Deno nach ./bin
npm start         # App starten
npm run dist      # Installer nach ./dist bauen
```

## Eine Version veröffentlichen

1. `version` in `package.json` erhöhen (zum Beispiel `1.2.1`) und committen.
2. Auf GitHub ein Release mit dem passenden Tag `v1.2.1` anlegen (oder den Tag pushen).
3. GitHub Actions baut den Installer und hängt ihn ans Release. Der Tag muss zur Version in `package.json` passen.

Forks veröffentlichen mit demselben Workflow automatisch in ihrem eigenen Repository.

## Projektaufbau

| Datei / Ordner | Zweck |
|---|---|
| `main.js` | Hauptprozess: Tabs, Downloads, Sitzung, Anmeldung, Seiten und Blockieren, Updates |
| `ui/` | Seitenleiste, Tab-Leiste, Adressleiste |
| `player/` | Player-Seite (Steuerung, Beschreibung, Kommentare, Empfehlungen) |
| `web-preload.js` | Läuft in Web-Tabs (fängt Klicks auf Videos ab) |
| `player-preload.js`, `preload.js` | Brücken zwischen den Seiten und dem Hauptprozess |
| `sites-default/` | Standard-Textdateien für die Seitenleiste |
| `build/installer.nsh` | Installer-Zusatz (Frage nach der Desktop-Verknüpfung) |
| `fetch-binaries.ps1` | Lädt yt-dlp, ffmpeg und Deno |
| `scripts/set-repo.js`, `.github/workflows/release.yml` | Automatischer Release-Bau |

## Bekannte Grenzen

- Nur Windows (64 Bit).
- QuickWatch schneidet die Abschnitte an Keyframes, an der Naht zwischen zwei Abschnitten kann deshalb eine Sekunde oder zwei doppelt vorkommen oder fehlen. Bis ein echter Download gemessen wurde, nimmt es 4 MB/s an. Bei eingeschaltetem QuickWatch braucht jedes Video vor dem Start eine kurze Größenprüfung (ein paar Sekunden).
- Die Tracker-Liste ist fest eingebaut und wird nicht automatisch aktualisiert. Drittanbieter-Cookies und der Google Tag Manager werden bewusst **nicht** blockiert, weil viele Seiten sonst nicht mehr funktionieren. Auf YouTube gilt der Schutz nicht (sonst gingen Anmeldung und Downloads kaputt).
- Google kann die Anmeldung oder den Aufbau der Seiten jederzeit ändern. Empfehlungen und Kommentare werden aus der YouTube-Seite gelesen und können ausfallen, bis der Code angepasst ist. Kommentare brauchen eine zusätzliche yt-dlp-Anfrage und sind manchmal nicht verfügbar.
- Die Erlaubt-Liste blockiert Seitenwechsel und neue Tabs. Werbung, die direkt in eine Seite eingebettet ist, entfernt sie nicht.
- Dienste mit Kopierschutz (Widevine) werden nicht unterstützt.
- Der Installer ist nicht signiert, deshalb zeigt Windows eine SmartScreen-Warnung.

## KI-Hinweis

Dieses Projekt wurde mit Hilfe einer KI (**Claude** von Anthropic) erstellt. Die KI hat den Großteil des Codes, der Skripte und der Dokumentation nach Anweisungen des Autors geschrieben, der das Ergebnis auch getestet hat. KI-generierter Code kann Fehler, Sicherheitslücken oder unerwartetes Verhalten enthalten. Bitte prüfe den Code selbst, bevor du dich darauf verlässt, vor allem, bevor du ihn mit deinen eigenen Konten benutzt. Pull Requests und Fehlermeldungen sind willkommen.

## Haftungsausschluss

- **Rechtmäßige Nutzung.** Das Herunterladen von Videos von YouTube oder anderen Diensten kann gegen deren Nutzungsbedingungen verstoßen und das Urheberrecht verletzen. Lade nur Inhalte herunter, die du herunterladen darfst, zum Beispiel eigene Videos oder Inhalte unter einer Lizenz, die es erlaubt. Für die Nutzung dieser Software bist allein du verantwortlich.
- **Keine Verbindung.** Dieses Projekt steht in keiner Verbindung zu Google, YouTube oder anderen darin gezeigten Diensten und wird von ihnen weder unterstützt noch gefördert. Alle Namen und Marken gehören ihren jeweiligen Inhabern.
- **Konto-Risiko.** Die Nutzung deines Kontos mit automatisierten Werkzeugen wie yt-dlp kann in seltenen Fällen zu Einschränkungen des Kontos führen. Erwäge ein Zweitkonto.
- **Keine Gewährleistung.** Die Software wird „wie besehen“ ohne jede Gewährleistung bereitgestellt. Die Autoren haften nicht für Schäden, Datenverlust, Kontoprobleme oder rechtliche Folgen, die aus der Nutzung entstehen. Die Nutzung geschieht auf eigenes Risiko.
- **Software von Dritten.** Der veröffentlichte Installer enthält Electron, yt-dlp, ffmpeg und Deno. Sie behalten ihre eigenen Lizenzen, aufgelistet in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Lizenz

Dieses Projekt steht unter der **MIT-Lizenz**. Siehe [LICENSE](LICENSE). Der englische Lizenztext ist rechtlich maßgeblich.
