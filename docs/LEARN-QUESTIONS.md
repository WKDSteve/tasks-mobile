# Konzept: Fragen am Handy beantworten

Stand: 2026-12-30. Option A ist entschieden und in ihrer ersten Fassung gebaut, im Hub und in dieser Seite (siehe
[Was gebaut ist](#was-gebaut-ist)). Das Konzept klärt, wer die Fragen stellt, wo der Fortschritt liegt und was sich in der
Engine (tasks.nvim), im Hub (tasks-desktop) und in dieser Seite ändern muss.

## Was gebaut ist

- **Hub:** `learn_questions` für Geräte (Stufe `read`, nur freigegebene Areas, Feld für Feld), `question_answer` (Stufe `change`,
  nur `id`, `key`, `known`) und `question` im Ergebnis.
- **Seite:** die Zeile auf **Lernen** und die Fragekarten (`src/views/Questions.svelte`, `src/lib/questions.ts`), bedient wie in
  [USAGE.md](USAGE.md#question-cards) beschrieben. Die Prüfung der Antwort des Hubs steht in `questions.ts` statt in
  `parse.ts`, weil sie mit der Ansicht nachgeladen wird.
- **Noch offen:** die beiden Zusätze der Engine (unten). Bis dahin führt der Abschluss nur in den Pfad, und ohne Verbindung
  wird nichts beantwortet.

Die Abschnitte darunter sind das Konzept, wie es entschieden wurde.

## Was es vorher gab

- **Eine mobile Learn-CLI gibt es nicht.** Das Neovim-Plugin `learn-cli.nvim` hat eigene Übungen und einen eigenen Stand,
  aber keine Verbindung zu den Lernpfaden, zum Hub oder zum Handy. Für Fragen am Handy wird es nicht gebraucht.
- **Die Engine stellt Fragen schon einzeln** (Fähigkeit `learn_questions`,
  [CONTRACT.md](https://github.com/WKDSteve/tasks.nvim/blob/main/docs/CONTRACT.md)). Quelle ist der Abschnitt
  `## Selbstcheck` eines Lernpfads.
  - Lesen: `tasks.learn_questions` nennt je Frage `text`, `answer` (falls im Pfad notiert), `state` (`due`, `later`, `new`),
    `streak` und `due`, dazu je Pfad die Zähler. Abgeschlossene Pfade gehören dazu.
  - Schreiben: `question_answer` mit `id`, `key`, `known`. Die Engine legt die Antwort in einer eigenen Reihe im Vault ab;
    die Datei des Pfads bleibt unverändert.
  - Wiederholung: nicht gewusst = am nächsten Tag; gewusst = nach 1, 4 und dann alle 12 Wochen.
- **tasks-desktop hat dafür Fragekarten:** Frage sehen, selbst antworten, vergleichen, „saß“ oder „saß nicht“.
- **Das Handy darf beides noch nicht.** Der Hub gibt weder die Leseroute noch die Operation für Geräte frei.
- **Übungspunkte gehen am Handy schon** ([USAGE.md, Abschnitt 9](USAGE.md#9-learning-paths-and-their-exercises)): Aufgabe
  lesen, Ergebnis eintragen, Punkt gelernt (`node_set` mit `result`).

## Optionen

| | A: Fragekarten der Engine | B: Fragen als Übungspunkte | C: eigene Learn-App |
| --- | --- | --- | --- |
| Wer fragt | Engine wählt, Seite zeigt | der Pfad, Punkt für Punkt | eine neue App mit eigenen Übungen |
| Wo der Stand liegt | Antwortreihe der Engine im Vault | Haken und Ergebnis im Pfad | eigener Speicher, Abgleich nötig |
| Wiederholung | ja, je Frage | nein, einmal gelernt ist gelernt | müsste neu gebaut werden |
| Gleicher Stand am PC | ja | ja | erst nach einem Abgleich |
| Aufwand | klein bis mittel: Freigabe im Hub, eine Ansicht | fast keiner, aber jeder Pfad ist umzuschreiben | groß |
| Haken | ohne notierte Antwort fehlt der Vergleich | bläht den Pfad auf | zweite Regelquelle, gegen „die Seite rechnet keine Regeln“ |

## Empfehlung: A

Das Handy zeigt dieselben Fragekarten wie der PC. Die Engine bestimmt, was fällig ist und wann eine Frage wiederkommt; die
Seite zeigt sie und schickt nur „saß“ oder „saß nicht“ (`known`). Übungspunkte bleiben, wie sie sind.

### Ablauf am Handy

1. **Lernen** zeigt „n Fragen fällig“. Ein Pfad mit noch nie beantworteten Fragen bietet „Neue Fragen beginnen“ an.
2. Die Karte zeigt nur die Frage und ein freies Feld für die eigene Antwort. Das Feld bleibt am Handy und wird nicht gesendet.
3. „Vergleichen“ zeigt die notierte Antwort. Fehlt sie, sagt die Karte das und verlinkt den Pfad.
4. „Saß“ oder „Saß nicht“ schickt `question_answer`. Danach steht da, wann die Frage wiederkommt.
5. Eine falsch gedrückte Antwort lässt sich am selben Tag ändern; die Engine ersetzt sie.

### Wie der Fortschritt in den Lernpunkt kommt

Der Stand je Frage und der Haken am Lernpunkt sind zweierlei. `question_answer` setzt keinen Haken, gibt keine XP und
zählt nicht als Lerntag. Vorschlag: Sind alle Fragen eines Pfads beantwortet, bietet die Seite an, den Punkt für den
Selbstcheck als gelernt zu markieren (`node_set`, wie heute). Der Mensch bestätigt, nichts wird von selbst abgehakt.
Welcher Punkt das ist, muss die Engine sagen. Bis dahin führt der Abschluss nur in den Pfad, und man hakt dort ab.

### Ohne Verbindung

`question_answer` trägt keinen Tag: Die Engine zählt die Antwort am Tag der Ankunft. Eine alte Antwort aus **Waiting** könnte
so eine neuere vom PC ersetzen. Die erste Fassung sendet darum sofort und merkt nichts vor. Geht die Rückmeldung verloren,
liest die Seite die Fragen des Pfads neu und zeigt, ob die Antwort angekommen ist (`answered`, `known`), statt blind zu
wiederholen.

## Was zu ändern ist

**Engine (tasks.nvim):** für die erste Fassung nichts. Später, beides additiv:

- je Pfad in `tasks.learn_questions` der Schlüssel und Zustand des Punkts, der für den Selbstcheck steht
- `question_answer` mit dem Zeitpunkt der Antwort, damit Antworten ohne Verbindung warten dürfen

**Hub (tasks-desktop):** muss zuerst kommen.

- `learn_questions` für Geräte freigeben (Stufe `read`), die Engine nur nach freigegebenen Areas fragen und die Antwort Feld für
  Feld zuschneiden, wie bei `learn_history`
- `question_answer` für Geräte freigeben (Stufe `change`, nur `id`, `key`, `known`)
- im Ergebnis das Feld `question` durchlassen; heute fällt es für Geräte weg, und das Handy wüsste den nächsten Termin nicht
- `docs/SECURITY.md` und die Tests der Gerätefreigabe mitziehen

**Seite (tasks-mobile):**

- Leseweg in `source.ts`, `hubSource.ts`, `fakeSource.ts`; Prüfung in `parse.ts` (Klasse der Area, Längen, Schlüssel)
- `question_answer` als sofort gesendete Operation, wie `reorder`; angeboten nur mit dem Recht `change`
- neue Ansicht, per `import()` nachgeladen, damit das Größenbudget des Starts hält
- Frage und Antwort sind fremder Text: nur über `LearnText`; die Antwort kommt erst nach „Vergleichen“ ins DOM
- nur sichtbar, wenn `hello` die Fähigkeit `learn_questions` nennt; lehnt der Hub mit `not_for_devices` ab, sagt die Seite das
- Tests: Einheit und e2e (Karte, Ändern am selben Tag, verlorene Rückmeldung, alter Hub, nicht freigegebene Area); `USAGE.md`
  und `HUB.md`

Zu beachten: Notierte Antworten stehen schon heute im Text des Pfads, den das Handy zeigt. Die Karte verdeckt sie, die
Pfadansicht nicht.

## Entschieden

Alle sechs Punkte wie empfohlen.

1. **Option A?** Damit entfällt eine eigene Learn-App. *Empfehlung: ja.*
2. **Neue Rechte fürs Handy:** Fragen samt Antworten freigegebener Areas lesen, „saß“ oder „saß nicht“ schreiben. *Empfehlung: ja, Schreiben
   auf Stufe `change`.*
3. **Was heißt „Fortschritt fließt zurück“?** (a) der Stand je Frage genügt, (b) dazu das Angebot, den Punkt abzuhaken, (c) der
   Haken fällt von selbst. *Empfehlung: b; bis die Engine den Punkt nennt, mit dem Weg über den Pfad.*
4. **Eigene Antwort speichern?** *Empfehlung: nein, wie am PC. Speichern hieße ein neues Feld im Vertrag und mehr Text im Vault.*
5. **Antworten ohne Verbindung?** *Empfehlung: zuerst nicht; erst mit dem Zeitpunkt in der Engine.*
6. **Woher kommen die Antworten zum Vergleichen?** Sie stehen eingerückt unter der Frage, nach einer Leerzeile oder
   als Unterliste. Ohne sie bleibt nur die Selbsteinschätzung. *Empfehlung: beim Start eines Pfads ergänzen, nicht für alle vorab.*

## Reihenfolge

Entscheidungen 1 bis 3, dann Freigabe im Hub, dann die Ansicht hier, dann `mobile.lock` in tasks-desktop heben. Die beiden
Zusätze der Engine sind eigene, spätere Aufgaben.
