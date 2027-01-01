# tasks-mobile (PWA zu tasks-desktop)

Handy-Client von tasks-desktop: Svelte 5, TypeScript, Vite, pnpm. Die Seite rechnet keine Regeln der Tasks
(MOB-05); sie zeigt, was der Hub schickt, und schickt Operationen. Regelwerk: `rules-vault/rulesets/mobile`
(`regeln/MOBILE.md`, `regeln/ANDROID.md`, Gate `gates/REVIEW.md`) plus die WEB-Regeln aus `rulesets/native`.
Backlog und Plan: `tasks-vault/tasks-desktop` (Plan `tasks-mobil-unterwegs-erfassen-und-durchgehen`).

## Bauen und prüfen (vor "fertig")

```
pnpm install --frozen-lockfile
pnpm check && pnpm test && pnpm e2e
python tools/check-control-chars.py
node --check public/sw.js
node tools/check-bundle-size.mjs dist   # nach pnpm build: html, css und Skripte des Starts in ihrem Budget (gemessen + 10 %)
```

- Das Größenbudget des Starts steht in `tools/check-bundle-size.mjs` (`--measure` zeigt die Größen); wer es hebt, nennt den Grund im Commit. Gezählt wird, was `index.html` lädt (samt statischer Importe) und `sw.js`; ein Bildschirm, der per `import()` nachlädt (die Kompetenzkarte, `PathMap.svelte` mit `pathMapTexts.ts`; der Tasks-Kalender, `TaskCalendar.svelte` mit `taskCalendarTexts.ts`; die Fragekarten, `Questions.svelte` mit `questions.ts` und `questionsTexts.ts`; Kontakt und Kontaktformular; der Weg „Spiegel“, `MirrorParts.svelte` mit `mirror.ts`, `mirrorDoc.ts` und `mirrorTexts.ts`), zählt nicht zum Start. Aber: Helfer der Svelte-Laufzeit, die nur ein nachgeladener Bildschirm braucht, landen trotzdem im Start (die Laufzeit ist ein geteiltes Modul), etwa der SVG-Vorlagenhelfer der gezeichneten Karte (gut 500 B) oder der von `bind:clientWidth` (darum misst `PathMapDrawn.svelte` mit einem eigenen `ResizeObserver`). Vorher/nachher mit `--measure` vergleichen.
- `pnpm e2e` baut beide Varianten (`dist/` für den Hub, `dist-fake/` mit synthetischem Vault) und testet die
  Fake-Seite in Chrome (Handy-Viewport) unter der CSP aus `tools/csp.mjs`. Jede Konsolen-Meldung (Fehler oder
  Warnung) lässt einen Test scheitern.
- Ein Fix ohne Test, der ohne den Fix rot wird, gilt nicht als fertig.

## Fallen

- **Unsichtbare Zeichen in der Quelle.** Das Schreibwerkzeug macht aus `\u200B` usw. in einem geschriebenen Text
  echte Zeichen. Nach jedem Schreiben von Regex/Strings mit solchen Escapes `python tools/check-control-chars.py`
  laufen lassen; Escapes mit `python tools/escape-hidden.py <datei>` wiederherstellen.
- **Trusted Types.** Jede Script-URL-Senke (`serviceWorker.register`, `new Worker`) braucht die Policy
  `tasks-mobile-worker` aus `src/lib/worker.ts`; eine neue Senke heißt: Policy bewusst erweitern, CSP in
  `tools/csp.mjs` und `docs/HUB.md` mitziehen.
- **Datenklassen.** Nur `public`/`internal` wird gezeigt oder gespeichert. Neuer Lesepfad = durch `parse.ts`
  (`shownClass`), neuer Speicher = beim Zurücklesen prüfen (`restore*`).
- Svelte-5-Fallen (`$effect` trackt alles, was gelesen wird; Unit-Tests sehen keine `$effect`): siehe
  Web-Vorlage der nvim-Config.

## Web platform

- Browser Support: Baseline Widely available (`.mwgrc`, `browserslist` in `package.json`). Zielgerät ist Android
  Chrome bzw. System WebView (installierte PWA). Neuere Features nur hinter Feature-Detection mit Fallback;
  Polyfills, wo noch genutzte Browser sie brauchen (lieber einer zu viel), laufen nur nach der Prüfung: dynamisch per `import()`, in einer `file://`-Seite mitgebündelt. `build.target` in `vite.config.ts` (es2022) bleibt davon unberührt.
- Vor dem Schreiben oder Ändern von HTML, CSS oder Client-JS (`src/`, `public/`, `index.html`) den Skill
  `modern-web-guidance` nutzen (`search` → `retrieve` → prüfen). Nicht für Build-Config, CI oder `tools/`.
- Für offene Modernisierung: `npx -y modern-web-guidance@latest legacy-scan src --json`, jeden Fund gegen
  `keepWhen`/`dropWhen` prüfen. Neues muss unter der CSP aus `tools/csp.mjs` und Trusted Types laufen
  (siehe Fallen).
- Farben je Bereich (`data-tone`), Ecken, Karten und Bewegung stehen nur in `src/look.css`, keine Zahl davon in einer Ansicht; `tools/look.test.ts`
  rechnet den Kontrast nach. Ein Test, der einen Ort oder eine Farbe misst, wartet mit `atRest` (`e2e/fixtures.ts`); axe kommt aus `e2e/axe.ts`.
- Regeln: das private Regelwerk des Maintainers für Web und PWA (hier nicht mit Namen oder ID genannt).
- Bestätigungen sind native `<dialog>`: `use:modal` aus `src/lib/modal.ts` (`showModal()`, `closedby` nie `any`), der Zustand
  folgt dem `close`-Event; keine eigene Fokusfalle, keine eigene Esc-Logik. Auch die Rückfrage zum Trennen (`forget-confirm` in
  `Queue.svelte`) ist ein solcher Dialog, `e2e/dialogs.spec.ts` prüft alle drei.
- `pnpm lint:legacy` ist ein Gate der CI: der Scan des gepinnten Scanners (exakte devDependency, es gilt die Quarantäne aus
  `pnpm-workspace.yaml`) findet nichts außer dem, was in `lint/legacy-scan.baseline.json` steht. Ein neuer Fund wird behoben
  oder kommt mit Grund dorthin; eine neue Version des Scanners erneuert die Datei im selben Commit.
  `.claude/settings.json` schaltet die Telemetrie ab und erlaubt nur `npx -y modern-web-guidance@latest *`.
- Git: In einer Cloud-Sitzung (`CLAUDE_CODE_REMOTE` gesetzt) nie auf `main` pushen, nur auf den eigenen Branch `claude/…`; gelandet wird lokal per Rebase, der Geräteschlüssel signiert dabei (`GIT-09`). Das „auf main pushen“ (`GIT-01`) gilt nur lokal.
