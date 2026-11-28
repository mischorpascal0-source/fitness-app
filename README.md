# fitness-app
Fitness-App für Cardio, Krafttraining und Ernährungstracking

## Lokal starten

Starte den lokalen Server mit Node.js 24 oder neuer. Eine Paketinstallation ist nicht erforderlich.

```powershell
node --env-file-if-exists=.env server.cjs
```

Falls `node` in deiner PowerShell fehlt, kannst du aus dem Repository-Ordner die mit Codex gelieferte Version starten.

```powershell
& "$env:USERPROFILE\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe" --env-file-if-exists=.env server.cjs
```

Öffne danach die [lokale App](http://127.0.0.1:3000). Beim ersten Aufruf erscheint die Anmeldung. Eine gültige Sitzung öffnet die App direkt.

Das Dashboard zeigt deine erfassten Tageswerte und die heute geplante Einheit aus deinem aktuellen Trainingsplan. Tageswerte, Ernährungstagebuch und absolvierte Trainings werden pro Konto im Browser zwischengespeichert und mit dem Server synchronisiert (siehe [Gerätesynchronisierung](#gerätesynchronisierung)). Die persönlichen Trainingspläne werden über den Server gespeichert.

Unter **Training** findest du den Wochenkalender und die zum gewählten Tag passende Krafttrainingseinheit. **Cardio** hat einen eigenen Navigationspunkt. Die Übungsbibliothek ist über den Trainingsplan erreichbar und bietet Suche und Filter für Muskelgruppe und Gerätetyp. Jede Übungsdetailansicht zeigt eine schematische Beispielposition mit Gerät oder Zubehör. Die Übungsdaten liegen in `exercises.js`, die Bildzuordnungen in `exercise-scenes.js`.

## Onboarding für neue Nutzer

Nach der ersten Anmeldung führt die App neue Konten in vier Schritten durch den Einstieg: Willkommen, Hauptziel und Trainingserfahrung, Tagesziele für Schritte und Kalorien, danach der Sprung in den Trainingsplan-Assistenten mit vorausgewähltem Ziel. Das Ergebnis liegt im synchronisierten Tagebuch (`profile.onboardedAt`), deshalb erscheint das Onboarding pro Konto nur einmal und auf keinem weiteren Gerät. Bestehende Konten mit Plänen oder Einträgen sehen es nicht. Unter **Konto und Einstellungen → Einführung ansehen** lässt es sich erneut öffnen. Der Code liegt in `onboarding.js`.

## Lebensmittel suchen und scannen

Unter **Ernährung → + Eintragen** suchst du nach Name, Marke oder Barcode. **Barcode scannen** öffnet die Kamera und liest EAN- und UPC-Barcodes sowie Produkt-QR-Codes mit GTIN. Dafür braucht der Browser Zugriff auf die Kamera und eine HTTPS-Adresse oder `localhost`.

Die App merkt sich den erfolgreichen Kamerazugriff in diesem Browser auf dem Gerät. Wie lange die Freigabe gilt, bestimmt der Browser. In Chrome auf dem iPhone wählst du in der Kameraabfrage **Beim Besuch der Website zulassen**. [Kamera-Einstellungen in Chrome](https://support.google.com/chrome/answer/2693767?co=GENIE.Platform%3DiOS&hl=de)

Tippe im Ernährungstagebuch direkt auf **Frühstück**, **Mittagessen**, **Abendessen** oder **Snacks**, um eine Portion für diese Mahlzeit am gewählten Kalendertag einzutragen. Nach dem Speichern öffnet **Weitere hinzufügen** die Eingabe für dieselbe Mahlzeit und dasselbe Datum. Mit **Fertig** kehrst du zum Tagebuch zurück.

Über **Vortag** siehst du die Lebensmittel der Mahlzeit vom vorherigen Kalendertag. Im Vorschaufenster kannst du auch ein früheres Datum wählen. **Mahlzeit übernehmen** fügt die angezeigten Lebensmittel mit ihren Nährwerten zum ausgewählten Zieldatum hinzu. Bereits aus dieser Quelle übernommene Einträge werden beim erneuten Öffnen erkannt.

Die App prüft zuerst deine eigenen Lebensmittel und den Katalog in Supabase. Bei einem unbekannten Barcode fragt der Server zusätzlich Open Food Facts ab. Gibt es keinen Treffer, erfasst du den Produktnamen und die Nährwerte pro 100 g oder 100 ml. Im Dialog **Eigenes Lebensmittel** wird der Barcode deinem Konto zugeordnet. Administratoren speichern über **Für alle speichern** im gemeinsamen Katalog. Alle angemeldeten Nutzer finden diese Produkte über die Suche und den Barcode. Danach kannst du die gegessene Menge auswählen und die Portion separat zum Tagebuch hinzufügen.

### Katalog und Datenquelle

Die Migration `supabase/migrations/20261109000200_fitness_food_catalog.sql` legt den Suchindex und die getrennten Tabellen für öffentliche Produktdaten und private Lebensmittel an. Die Produktsuche benötigt ein Supabase-Konto. Eigene Lebensmittel sind über Row Level Security ausschließlich für das zugehörige Konto zugänglich.

Die Migration `supabase/migrations/20261109000300_fitness_shared_foods.sql` ergänzt den gemeinsamen Katalog und die Admin-Freigabe. Die Freigabe wird in Supabase in `fitness_accounts_private.app_admins` über die ID des jeweiligen bestätigten Kontos erteilt. Sie erlaubt das Anlegen von Produkten im gemeinsamen Katalog.

Der Katalog enthält die aufbereiteten, für Deutschland gelisteten Produkte aus dem offiziellen Export vom 7. November 2026. Die Daten stammen von Open Food Facts und stehen unter der Open Database License (ODbL 1.0). [Katalog herunterladen](https://raw.githubusercontent.com/mischorpascal0-source/fitness-app/main/catalog/open-food-facts-de.csv.gz) · [Originalexport](https://static.openfoodfacts.org/data/en.openfoodfacts.org.products.csv.gz) · [Lizenz](https://opendatacommons.org/licenses/odbl/1-0/)

`node scripts/prepare-food-catalog.cjs <export.tsv.gz> <catalog.csv>` erstellt die Importdatei aus dem offiziellen Export. Der Export behält pro Barcode einen Produktnamen, Marke, Packungsgröße, Bezugseinheit, Energie und Makronährstoffe. Die fertige CSV lässt sich nach Anwendung der Migration per PostgreSQL `\copy` in eine leere `public.fitness_food_catalog` laden. Beim Aktualisieren kann sie über eine temporäre Tabelle nach Barcode eingefügt und aktualisiert werden. [Supabase-Datenimport](https://supabase.com/docs/guides/database/import-data)

## Trainingsplan

Öffne **Training → Wöchentliche Trainingstage ändern**. Wähle Split, Einheiten pro Woche, feste Wochentage, verfügbare Zeit, Ziel, Erfahrung und Equipment. Der Generator wählt Übungen lokal aus der Bibliothek und variiert die Auswahl bei erneuter Erstellung. Mit **Eigenen Plan erstellen** startest du mit einem leeren Plan und legst deine Einheiten selbst an.

Jede Einheit wiederholt sich an ihrem eingestellten Wochentag, beispielsweise Oberkörper am Donnerstag und Unterkörper am Sonntag. Im Editor lässt sich der Trainingstag pro Einheit nachträglich ändern. Einheiten ohne festen Tag bleiben im Plan erhalten und lassen sich dort einem Wochentag zuordnen. Freie Kalendertage zeigen einen Ruhetag.

Wähle im Kalender einen früheren Tag, um die dafür geplante Einheit nachzuholen. Das abgeschlossene Training wird diesem Kalendertag zugeordnet, einschließlich Wochenstatistik und Kalender-Markierung. Der tatsächliche Startzeitpunkt wird separat gespeichert und bestimmt den Trainingstimer. Über **Heute** gelangst du zum aktuellen Tag zurück. Eine begonnene Einheit bleibt über **Training läuft** erreichbar, auch wenn du den Kalendertag oder Bereich wechselst.

**Training starten** öffnet eine bildschirmfüllende Trainingsübersicht mit allen Übungen, Bildern, Vorgaben und Fortschritt. Die normale App-Navigation ist währenddessen verdeckt und inaktiv. Tippe eine Übung an und wähle in der Übungsmaske **Übung starten**. Begonnene Übungen öffnen direkt ihre gespeicherten Satzeingaben. Trage für jeden erledigten Satz das tatsächliche Gewicht (ohne Zusatzlast: 0 kg) und die Wiederholungen ein. Nach dem Abhaken startet eine beendbare Erholungspause von drei Minuten. **Zur Liste** behält deine Eingaben; **Übung überspringen** lässt offene Sätze unerledigt.

In der Übungsmaske kannst du Satzanzahl, Zielwiederholungen und den Bereich **5–8**, **8–12** oder **12–20** anpassen. Bereits erledigte Sätze und tatsächlich eingegebene Werte bleiben erhalten. **Übung austauschen** öffnet im selben Popup die Bibliothek mit vorgewählter Muskelgruppe, Suche und Equipment-Filter. Bestätige den Austausch erst nach dem Hinweis zu offenen Sätzen. Bereits absolvierte Sätze bleiben unter der ursprünglichen Übung im Protokoll; die Ersatzübung erhält leere Sätze. Ziehe Übungen in der Übersicht am Griff oder verwende dort die Pfeiltasten. Eine Positionsauswahl im Übungs-Popup gibt es nicht mehr. Reihenfolge und Werte gehören zu stabilen Übungsinstanzen.

Vor einer neuen Einheit beantwortest du den Check-in zu Muskelkater und getrennt dazu zu ungewöhnlichen Schmerzen oder Schwellung. Die Muskelgruppen sind nach Oberkörper, Körpermitte sowie Beinen und Hüfte geordnet. Alle Slider einer neuen Bewertung starten bei **0**; passe betroffene Gruppen von 0 bis 10 an. Der aktuelle Zahlenwert ist direkt am jeweiligen Regler sichtbar. **Alle auf 0 zurücksetzen** setzt die Bewertung zurück. Über **Muskelkater & Beschwerden** änderst du gespeicherte Angaben später; dabei wird die Einheit pausiert. Beim Fortsetzen bleibt der Check-in erhalten.

Die Übungsmaske zeigt einen Basisvorschlag aus vergleichbaren Arbeitssätzen und den Tagesvorschlag nach dem Check-in. **Vorschlag für offene Sätze übernehmen** füllt nur unbearbeitete Felder; erst das Abhaken zählt als absolvierter Satz. Aufwärmsätze lassen sich kennzeichnen und werden für die Vorschläge nicht verwendet. Unter **Gewichtsangabe und Gerät einstellen** legst du Gewichtsschritt, Gewichtsart und Gerätekennung fest. Maschinengewichte werden erst mit passender Gerätekennung verglichen. Die Näherungen, Progressionsregeln, Muskelgruppen-Zuordnung und Grenzen stehen in [TRAINING-GUIDANCE.md](TRAINING-GUIDANCE.md).

**Pausieren** stoppt Trainingsdauer und Erholungstimer. **Verlassen** pausiert die Einheit und speichert sie für dein Konto. Über die Tageskachel oder **Training pausiert** setzt du sie auch nach Neuladen fort. Die Zusammenfassung zeigt tatsächliche Sätze und vollständig erledigte Übungen. Für einen unvollständigen Abschluss ist eine Bestätigung nötig; übersprungene Sätze zählen nicht in den Statistiken.

Die Einheit ist zunächst eine eigene Kopie. Nach dem Abschluss entscheidest du bei Planänderungen zwischen **Nur für dieses Training** und **Für zukünftige Trainings übernehmen**. Nur Übungsauswahl, Reihenfolge und Zielvorgaben werden nach Bestätigung in die ursprüngliche Planeinheit übernommen. Tatsächliche Gewichte, tatsächliche Wiederholungen und Erledigt-Markierungen bleiben im Trainingsprotokoll. Geänderte oder gelöschte Ausgangspläne werden erkannt; andere Trainingstage werden nicht überschrieben. Ein fehlgeschlagenes Speichern des Plans lässt Training und Entscheidung für einen erneuten Versuch erhalten. Offene Entscheidungen erreichst du über **Planänderungen prüfen**. Trainingseinträge und laufende Einheiten werden mit deinem Konto synchronisiert.

Die Regeln für Vorschläge, Fortschritt, Pausenzeit und einmaligen Abschluss werden mit `node --test` geprüft. Den Build prüfst du mit `node build-vercel.cjs`.

Im Editor kannst du Einheiten und Übungen hinzufügen, verschieben und entfernen. Zum Hinzufügen stehen Namenssuche und Filter für Muskelgruppe und Equipment bereit. Eigene Übungen lassen sich ebenfalls eintragen.

### Persönliche Pläne mit Supabase

Supabase Auth übernimmt die Anmeldung mit E-Mail und Passwort. Trainingspläne liegen in Postgres und gehören über die Auth-Nutzer-ID genau einem Konto. Dieselbe Instanz der App kann auf mehreren Geräten verwendet werden.

1. Erstelle oder öffne dein Supabase-Projekt. Kopiere aus **Connect** die Projekt-URL und den **Publishable key**. Trage beide Werte in die lokale `.env` ein.

   ```dotenv
   SUPABASE_URL=https://dein-projekt.supabase.co
   SUPABASE_PUBLISHABLE_KEY=sb_publishable_dein_key
   ```

2. Wende die Migration in `supabase/migrations/20261104000100_fitness_training_plans.sql` im Projekt an. Mit der Supabase CLI initialisierst du bei Bedarf die Konfiguration mit `supabase init` und nutzt dann `supabase link --project-ref <project-ref>` und `supabase db push --remote`. Für die Einrichtung über das Dashboard kannst du das Skript einmalig im **SQL Editor** ausführen. Falls du danach auf die CLI wechselst, markiere die bereits ausgeführte Migration mit `supabase migration repair --status applied 20261104000100 --remote`. [Supabase-Migrationsworkflow](https://supabase.com/docs/guides/deployment/database-migrations)
3. Aktiviere im Projekt die E-Mail-Anmeldung mit E-Mail-Bestätigung. Erlaube unter **Authentication → URL Configuration → Redirect URLs** die Adresse `http://127.0.0.1:3000/auth/confirm`. Starte danach den App-Server neu und lege unter **Mein Konto** ein Konto an. Nach dem Bestätigungslink meldest du dich mit E-Mail und Passwort an.

Der Server schickt Datenbankanfragen mit dem jeweiligen Nutzertoken. Row Level Security prüft bei jeder Abfrage, ob der Plan zu diesem Konto gehört. Der App-Server verwaltet die Supabase-Sitzungstokens in HttpOnly-Cookies. Für die App-Konfiguration genügt der [Publishable key](https://supabase.com/docs/guides/getting-started/api-keys).

Wenn Node.js unter Windows die Zertifikatskette der Supabase-Verbindung nicht verifizieren kann, ergänze beim Start `--use-system-ca`.

### Vorhandene lokale Konten und Entwürfe

Ohne die beiden Supabase-Einstellungen verwendet der lokale Server weiterhin Nutzername und Passwort und speichert Konten und Pläne in `.data/fitness.sqlite`. Für den Wechsel exportierst du deine SQLite-Pläne vorab über **Plan exportieren**. Registriere dich anschließend mit deiner E-Mail-Adresse im Supabase-Modus und importiere die Dateien über **Exportierten Plan übernehmen**. Die lokalen Konten und ihre Passwort-Hashes verbleiben in SQLite.

Mit **Lokalen Entwurf übernehmen** kopierst du nach der Anmeldung einen vorhandenen Entwurf in dein Konto. Wenn du einen Entwurf in einer direkt geöffneten `index.html` gespeichert hast, öffne sie erneut und wähle **Lokalen Entwurf exportieren**. Importiere die Datei anschließend im Konto über **Exportierten Plan übernehmen**.

### Gerätesynchronisierung

Wende einmalig `supabase/migrations/20261128000100_fitness_account_documents.sql` in Supabase an. Danach speichert die App das Ernährungstagebuch mit Tageswerten (Schritte, Gewicht, Cardio, Mobilität) und das Trainingsprotokoll (absolvierte und laufende Einheiten, Krafttests, Gewichtsstufen) zusätzlich in deinem Konto. Handy und PC zeigen so denselben Stand. Im lokalen SQLite-Modus legt der Server die Tabelle selbst an.

So funktioniert es: Jede Änderung wird sofort im Browser gespeichert und etwa 1,5 Sekunden später an den Server geschickt. Beim Öffnen der App, beim Zurückkehren in den Tab, nach einem Verbindungsabbruch und alle zwei Minuten holt die App den aktuellen Stand. Jeder gespeicherte Stand hat eine Revisionsnummer. Hat ein anderes Gerät inzwischen gespeichert, lehnt der Server ab (HTTP 409) und die App führt beide Stände zusammen (`account-sync.js`):

- Einträge, die nur auf einem Gerät neu sind, werden übernommen. Einträge werden über ihre `id` erkannt.
- Ein auf einem Gerät gelöschter Eintrag bleibt gelöscht. Eine abgeschlossene Einheit wird nicht durch eine ältere laufende Kopie wiederhergestellt.
- Ändern beide Geräte denselben Wert, gewinnt das Gerät, das gerade speichert.

Beim ersten Anmelden nach dem Update lädt jedes Gerät seine bisherigen Browserdaten hoch, und die Daten aller Geräte werden zusammengeführt. Pro Konto und Bereich sind bis zu 4 MB möglich. Den Garmin-Laufdaten-Cache lädt jedes Gerät weiterhin selbst von Garmin.

### Social

Wende für Social einmalig `supabase/migrations/20261109000100_fitness_social.sql` in Supabase an. Die App verwendet dieselbe Anmeldung und dieselben Supabase-Einstellungen wie für Trainingspläne. Der SQL Editor im Dashboard kann die Migration direkt ausführen. Bei einem späteren Wechsel zur CLI markiere eine bereits im SQL Editor ausgeführte Migration als angewendet. [Supabase-Migrationsworkflow](https://supabase.com/docs/guides/deployment/database-migrations)

Social startet ausgeschaltet. Nach dem Anlegen des Nutzernamens bleiben Krafttraining, Cardio und Ernährung zunächst privat. Die Wochenübersicht verwendet die aktuelle Kalenderwoche von Montag bis Sonntag und kombiniert Zusammenfassungen der angemeldeten Browser. Einzelne Trainings werden nach Auswahl der Empfänger separat freigegeben. Das Abschalten einer Kategorie entfernt ihre veröffentlichten Zusammenfassungen. Wird Krafttraining privat, werden auch die daraus geteilten Trainings zurückgezogen.

### Gemeinsamer Zugriff von Handy und PC

Das Repository ist für Vercel eingerichtet. Dort liefert Vercel die Browserdateien aus und leitet die Konto- und Plananfragen an eine Node.js-Funktion weiter. Supabase speichert die Konten und Pläne.

1. Verbinde das GitHub-Repository unter **Settings → Git** mit dem Vercel-Projekt. Pushes auf den Produktionsbranch `main` lösen ein Deployment aus. [Vercel-Git-Integration](https://vercel.com/docs/git)
2. Setze in Vercel für die Produktionsumgebung `SUPABASE_URL` und `SUPABASE_PUBLISHABLE_KEY` aus dem Supabase-Projekt. Lass die Vercel-Systemvariablen verfügbar. Bei einer eigenen Domain kannst du zusätzlich `FITNESS_PUBLIC_ORIGIN` auf deren HTTPS-Adresse setzen. [Vercel-Umgebungsvariablen](https://vercel.com/docs/environment-variables)
3. Hinterlege nach dem Deployment die öffentliche HTTPS-Adresse als **Site URL** in Supabase und erlaube unter **Redirect URLs** zusätzlich diese Adresse mit dem Pfad `/auth/confirm`. [Supabase-Weiterleitungen](https://supabase.com/docs/guides/auth/redirect-urls)
4. **Pflicht, sobald Freunde sich registrieren sollen:** Richte unter **Authentication → Emails → SMTP Settings** einen eigenen SMTP-Versand ein (zum Beispiel Resend, Brevo oder das Postfach eurer Domain). Der Standardversand von Supabase schickt Bestätigungsmails nur an Mitglieder des Supabase-Teams und ist stark begrenzt. Ohne eigenen Versand zeigt die App bei der Registrierung den Hinweis, dass noch keine Bestätigungs-E-Mail verschickt werden kann. [Supabase-Mailversand](https://supabase.com/docs/guides/auth/auth-smtp)
5. Setze `FITNESS_GARMIN_COOKIE_KEY` einmalig (32 zufällige Bytes als Hex, zum Beispiel `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`) und ändere ihn danach **nie** mehr. Mit einem neuen Wert lassen sich alle gespeicherten Garmin-Verbindungen nicht mehr entschlüsseln, und jeder Nutzer muss Garmin neu verbinden. Bewahre den Wert zusätzlich sicher außerhalb von Vercel auf.

Der lokale Vercel-Build lässt sich mit `node build-vercel.cjs` prüfen. Für einen eigenen HTTPS-Reverse-Proxy kannst du weiterhin `server.cjs` verwenden und `FITNESS_PUBLIC_ORIGIN` auf die öffentliche HTTPS-Adresse setzen.

### Änderungen gemeinsam veröffentlichen

Commits auf `main` werden automatisch von Vercel gebaut und nach erfolgreichem Build unter [der App-Adresse](https://fitness-app-two-ruddy.vercel.app) veröffentlicht. `vercel.json` aktiviert Git-Deployments ausdrücklich. Für die tägliche Arbeit genügen Commit und Push nach GitHub; ein zusätzlicher Upload zu Vercel entfällt.

Für parallele Arbeit könnt ihr eigene Branches verwenden und fertige Änderungen per Pull Request nach `main` übernehmen. Vercel veröffentlicht dann den zusammengeführten Stand. GitHub Actions (`.github/workflows/ci.yml`) führt bei jedem Push und Pull Request alle Tests mit `node --test` und den Vercel-Build aus. Ein roter Haken am Pull Request zeigt, dass vor dem Zusammenführen etwas repariert werden muss. Löscht Branches nach dem Zusammenführen, damit klar bleibt, woran gerade gearbeitet wird. Den Build-Status findet ihr beim jeweiligen Commit auf GitHub und im Vercel-Projekt unter **Deployments**.
