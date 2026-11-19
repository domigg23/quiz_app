# Quiz – Client, Server und MySQL

## Aufbau
Die App hat drei getrennte Schichten:

1. Client: Vue im Browser (im Entwicklungsbetrieb Vite auf Port 5173).
2. Server: eigenständiger Node-HTTP-Server auf Port 3001.
3. Datenbank: vorhandener MySQL-Server auf Port 3306, Datenbank quiz_app.

Browser → fetch('/api/...') → Vue-Entwicklungsproxy → Node-API → MySQL.
Nur Node kennt die Zugangsdaten und führt SQL-Abfragen aus.
MySQL ist keine öffentliche Browser-Schnittstelle.
Im Produktivmodus liefert Node auch die gebaute Vue-App aus; der Entwicklungsproxy entfällt.

## Einrichten
Voraussetzungen: Node.js ab 24.14 und ein laufender MySQL-Server 8.
```powershell
npm ci
Copy-Item server/.env.example server/.env
```
Wenn server/.env bereits eingerichtet ist, nicht überschreiben.
Trage deine MySQL-Zugangsdaten in server/.env ein:
DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME.
Standard: 127.0.0.1, 3306, quiz_app als Datenbankname.
Passwörter gehören nur in die lokale .env und nicht nach GitHub.
Für Datenbankinitialisierung und Tests benötigt der konfigurierte Benutzer passende CREATE-Rechte.

## Starten
```powershell
npm run dev
```
Startet zwei getrennte Node-Prozesse: API und Vue-Entwicklungsserver.
Öffne die im Terminal angezeigte Vue-Adresse. Ist 5173 belegt, zeigt Vite den nächsten freien Port.
Strg+C beendet beide Prozesse.
Falls der Server nicht starten kann: MySQL-Dienst, Port und server/.env prüfen.

Alternativ zwei Terminals:
```powershell
npm run dev:server
npm run dev:client
```

Produktionsbetrieb:
```powershell
npm run build
npm start
```
Öffne http://127.0.0.1:3001.
Hier läuft nur der Node-Server, der sowohl dist als auch die API bereitstellt.
Die Datenbank muss ebenfalls laufen. Ein statischer Upload von dist allein reicht nicht.

## Tabellen und Fragenimport
- quizzes: Themen, Beschreibungen und Reihenfolge.
- questions: Fragen, Antworten, richtige Antwort, Erklärung und Schwierigkeit.
- rounds: gemischte Quizrunden, abgegebene Antworten und Ergebnisse.

server/database.js legt die MySQL-Tabellen an und importiert fehlende Fragen aus server/seed-quizzes.json.
Der Seed enthält 70 Fragen. Vorhandene MySQL-Einträge werden nicht überschrieben.
MySQL speichert Daten im Datenverzeichnis seines Dienstes, nicht als Datei im Git-Projekt.

## Funktionen
- Master-Detail-Auswahl mit Suche und Kategorienfilter.
- Schwierigkeit: Leicht, Mittel, Schwer oder alle Stufen.
- Fragen und Antworten werden für neue Runden gemischt.
- Antwortprüfung und Zeitlimit von 20 Sekunden auf dem Server.
- Richtige Lösung und Erklärung erst nach der Abgabe.
- „Nächste Frage“ lässt Zeit zum Lesen.
- Wiederholungsrunde für falsche oder unbeantwortete Fragen.
- Gespeichertes letztes Ergebnis und Bestwerte.

## Konten und Anmeldung
Die App erfordert eine Anmeldung. Unter „Registrieren“ kann ein Konto erstellt werden.
Benutzernamen: 3–30 Zeichen (a–z, Zahlen, Unterstrich), ohne Unterscheidung der Groß-/Kleinschreibung.
Passwörter: 10–128 Zeichen. Es werden keine Klartextpasswörter gespeichert.

- server/auth.js: Passwort-Hashing, Anmeldung, Sitzungen und Abmeldung.
- users: Benutzername, ID, Passwort-Hash und Erstellungszeit.
- auth_sessions: SHA-256-Hash eines zufälligen Sitzungstokens, Benutzer-ID und Ablaufzeit.
- Passwörter: scrypt mit zufälligem 16-Byte-Salt, N=32768, r=8, p=3; Parameter und Salt stehen zusammen mit dem Hash in password_hash.
- Sitzung: zufälliges 32-Byte-Token im HttpOnly-Cookie, SameSite=Strict, Laufzeit 7 Tage.
- Das Token selbst steht nicht in der Datenbank und nicht im localStorage.
- COOKIE_SECURE=true aktiviert das Secure-Attribut für einen HTTPS-Betrieb.
- Eine Begrenzung der Anmeldeversuche und gleichzeitig laufenden Hash-Berechnungen schützt den lokalen Server.
- Abmelden löscht die Sitzung in MySQL und das Cookie.
- SQL-Abfragen prüfen owner_id; fremde Runden und private Quizze werden nicht gefunden (404).
- Die 70 mitgelieferten Fragen sind gemeinsam sichtbar. Eigene Quizze und Ergänzungen zu bestehenden Themen sind nur für ihr Konto sichtbar.
- Das erste registrierte Konto übernimmt bisherige kontolose Runden und eigene Inhalte. Später registrierte Konten starten ohne diese persönlichen Daten.
- Browserspeicher für Ergebnisverweis und Bestwerte wird nach Konto-ID getrennt.
- Bestehende Runden werden bei der Umstellung nicht gelöscht.

Die lokale App läuft über HTTP auf dem eigenen Rechner. Für eine Veröffentlichung mit echten Konten muss der Server über HTTPS erreichbar sein und COOKIE_SECURE=true gesetzt werden.
Passwort-Zurücksetzen per E-Mail und Kontolöschung sind noch nicht Bestandteil der App.

Grundlagen: https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html
und https://nodejs.org/api/crypto.html#cryptoscryptpassword-salt-keylen-options-callback

## Ergebnisverlauf
Der Navigationspunkt „Ergebnisverlauf“ lädt abgeschlossene Runden direkt aus MySQL.
GET /api/history?page=1 liefert bis zu 20 Zusammenfassungen pro Seite, neueste zuerst.
Unfertige Runden erscheinen nicht; Lösungen werden nicht im Verlauf ausgeliefert.
„Ergebnis ansehen“ öffnet /ergebnis/:runId. Auch nach gelöschtem Browserspeicher bleibt der Verlauf verfügbar.
Das Ansehen eines älteren Ergebnisses überschreibt nicht den Verweis auf „Letztes Ergebnis“.
Eine Wiederholung aus einem älteren Ergebnis verwendet genau diese ursprüngliche Runde.
Der Verlauf zeigt ausschließlich die Runden des angemeldeten Kontos.

## Eigene Quizze und Fragen
Öffne „Quiz erstellen“.
Für ein neues Quiz: Titel, Kategorie und Beschreibung eingeben, mindestens eine Frage ausfüllen.
Jede Frage benötigt vier unterschiedliche Antworten, die Markierung der richtigen Antwort,
eine Schwierigkeit und eine Erklärung. „Weitere Frage hinzufügen“ ergänzt weitere Fragen.
Bis zu 50 Fragen lassen sich gemeinsam speichern.
Alternativ „Fragen zu einem bestehenden Quiz“ wählen und das Zielquiz auswählen.
Die Speicherung erfolgt per fetch in einer MySQL-Transaktion: entweder alle Einträge oder keiner.
Die Inhalte sind sofort in neuen Runden spielbar und bleiben nach dem Serverneustart erhalten.
Schreibzugriffe sind für die lokale App vorgesehen und werden auf lokale Verbindungen begrenzt.
Die normalen Lese-Endpunkte geben weiterhin keine vorzeitigen Lösungen aus.
Bestehende Fragen können über die Oberfläche nicht geändert oder gelöscht werden.

## Fragen direkt in MySQL verwalten
Fragen werden direkt in MySQL bearbeitet, zum Beispiel mit MySQL Workbench.
Die Tabelle questions enthält question, answers_json, correct_index, explanation und difficulty.
correct_index beginnt bei 0; answers_json ist eine JSON-Liste mit Antworttexten.
Neue Fragen benötigen eine gültige quiz_id. Die id kann MySQL automatisch vergeben.
Änderungen gelten für neue Quizrunden. Laufende Runden behalten ihren Snapshot.
Der Seed bleibt für die Ersteinrichtung und das Ergänzen fehlender IDs erhalten.
Eigene MySQL-Änderungen werden nicht automatisch über Git verteilt.

## Wichtige Dateien
- src/: Vue-Client, Views, Komponenten, Router, ref/reactive.
- src/views/HistoryView.vue: Ergebnisverlauf aus MySQL.
- src/views/CreateView.vue: eigene Quizze und Fragen anlegen.
- src/api.js: fetch-Helfer.
- src/stores/quiz.js: Katalog und Ergebniszustand.
- server/index.js: eigenständiger HTTP-Server, Konfiguration und statische Dateien.
- server/api.js: Endpunkte und Quizlogik.
- server/database.js: eine einzelne MySQL-Verbindung über mysql2, ohne Verbindungspool.
- server/seed-quizzes.json: mitgelieferter Fragenbestand.
- server/.env.example: Konfigurationsvorlage ohne Zugangsdaten.
- scripts/dev.js: startet Client und Server als getrennte Prozesse.
- vite.config.js: Vue und API-Weiterleitung an Port 3001.

## API
POST /api/auth/register: Konto anlegen und anmelden.
POST /api/auth/login: anmelden.
POST /api/auth/logout: abmelden.
GET /api/auth/me: aktuelle Sitzung prüfen.
Alle übrigen API-Endpunkte verlangen eine gültige Sitzung.
GET /api/quizzes: Themen und Frage-IDs, ohne Lösungen.
POST /api/quizzes: vollständiges neues Quiz mit Fragen erstellen.
POST /api/quizzes/:id/questions: Fragen zu einem Quiz ergänzen.
GET /api/history?page=1: paginierter Ergebnisverlauf aus MySQL.
POST /api/runs: Runde erstellen.
GET /api/runs/:id: aktuellen Stand lesen.
POST /api/runs/:id/answer: Antwort abgeben.
POST /api/runs/:id/next: weiter oder abschließen.
GET /api/runs/:id/result: abgeschlossenes Ergebnis.

## Zuverlässigkeit
SQL-Werte werden als Parameter übergeben.
Die Datenbank verwendet eine einzelne Verbindung ohne Pool. Eine kleine Warteschlange führt Datenbankvorgänge nacheinander aus.
InnoDB-Transaktionen und SELECT FOR UPDATE sperren eine Runde während der Auswertung.
So verändern gleichzeitige Anfragen nicht gegenseitig den Punktestand.
Frage-IDs werden von MySQL mit AUTO_INCREMENT vergeben.
Runden sind über zufällige UUIDs erreichbar. Die App hat keine öffentliche Benutzerverwaltung.

## Testen
```powershell
npm test
npm run build
```
Die Integrationstests benötigen den MySQL-Zugang aus server/.env.
Sie erstellen getrennte Datenbanken mit zufälligen Namen quiz_app_test_* und entfernen nur diese wieder.
Die Anwendungsdatenbank quiz_app wird von Tests nicht gelöscht.

## Schulanforderungen
Master-Detail: Themenliste und Details.
ref/reactive: Auswahl, Timer, Katalog, Ergebnis.
fetch: Daten lesen, Antworten abgeben.
Vue Router: /anmelden, /, /quiz/:id, /ergebnis, /ergebnis/:runId, /verlauf und /erstellen.

Repository: https://github.com/domigg23/quiz_app

Technische Grundlagen:
- https://sidorares.github.io/node-mysql2/docs/documentation/promise-wrapper
- https://dev.mysql.com/doc/refman/8.0/en/innodb-locks-set.html
