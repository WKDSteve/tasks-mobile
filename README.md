# tasks-mobile

The phone app of [tasks-desktop](https://github.com/WKDSteve/tasks-desktop): capture a task on the way and go through
the vault, as an installable web app (PWA). Android first; iOS later.

It is a client and nothing more. The rules of the tasks are the engine's ([tasks.nvim](https://github.com/WKDSteve/tasks.nvim)),
reached through the hub of tasks-desktop on your PC; this page shows what the hub sends and sends operations
(`tasks-export/1`, `tasks-ops/1`). There is no cloud and no second copy of the rules.

## State

The hub of tasks-desktop serves this page under `/m/` from its rolling build
[`latest`](https://github.com/WKDSteve/tasks-desktop/releases/tag/latest) on (the commit of tasks-mobile it carries is
pinned in its `mobile.lock`); the way in is an SSH tunnel to the PC or Tailscale Serve ([docs/USAGE.md](docs/USAGE.md)).
Tried on an Android phone over
USB; the SSH tunnel from the phone is not tried yet. What the hub does for the page (the class filter, devices and their levels,
Tailscale, Web Push) is in [docs/HUB.md](docs/HUB.md). For working on the page, `pnpm dev` runs it on a synthetic
vault in a browser.

What is there:

- **Today**, where the app starts: what the engine would take next, the tasks that wait for an answer, the tasks whose
  due or reminder day has come, and the engine's counts per status over the areas shown here (it says when areas are
  missing). Offline it shows the kept copy with its time.
- A menu behind the symbol at the top holds every place, with **Tasks**, **Office** and **Learn** as groups that fold;
  connection and what waits sit in a line at the foot, and **+** starts a new task. The page opens with the area used
  last, and every target has an address
  ([docs/USAGE.md](docs/USAGE.md#the-three-areas)).
- **List** of the open tasks of the areas that may be shown on a phone, with a filter by area and words, and the
  switch **Hide acceptance lists** (tasks tagged `needs-live-test`; off unless chosen, kept on the phone).
- **Task calendar** (from the list): every task of the shown areas on the day of a date it carries (made, finished,
  due, start, changed, reminder), over a day, a week or a month, one list per day; open ones (○) open on a tap,
  finished ones carry ✓. The open tasks come from the snapshot (offline too, from the kept copy), the finished ones
  from the hub's `tasks.finished` while it can be reached and where it gives them to a phone; otherwise a sentence
  says why only the open ones stand there. Read only; the placing is the PC's (`ui/src/lib/taskCalendar.ts` of
  tasks-desktop), the year and a range of one's own stay on the PC.
- **Working order** (from the list): the open tasks of an area in the order the engine gives, each with its reason, and
  apart what cannot be started yet. **Change the order** moves a task (one up, one down, to the top, or by its grip) and
  takes the last move back; an order the PC changed meanwhile wins. Without the PC it shows the order as last read, with
  its time, and moves nothing.
- **Decisions** (from the list, with the number of open ones; a hub that gives them to a phone): what AI sessions decided
  by themselves, one at a time, the important ones first. **Fits** confirms it, **Something else** picks one of the other
  options that are there or takes a sentence of your own (where the hub accepts one), **Later** writes nothing; an answered one can be changed. Read
  live: without the PC there is no view.
- **Work time** (from Today; a hub that takes it from a phone): **Work from now** and **End now**, the time that runs, and
  the times of today with their sum. A press counts with its time, without the PC too.
- **Capture**: title, area, one sentence of context, and up to three attachments: a **photo** (camera or gallery) or a
  **voice note** (recorded in the app, heard before it is sent; up to 25 MB each). The files are sent to the task once
  the engine made it. Also as a **share target** on Android: share a link or a text from another app to tasks, and the
  form is filled (it never creates a task by itself).
- **Shortcuts of the icon**: a long press on the icon of the installed app offers New, Day (the meetings of today) and
  Next, where the browser can; each is one tap away in the page too.
- **A task**: its text, a photo or a voice note to attach (sent later without the PC), the plans it plays into (read only, by title, only plans of shown areas), its status (set it), its reminder (a day, and a time only with a day: set, change or remove
  it, [docs/USAGE.md](docs/USAGE.md#setting-a-reminder)), its open questions (answer them), and finishing it after the
  engine said what that sets off (a plan it closes, tasks it frees).
- **Meetings**: Today names the coming meetings of the next two weeks; one shows its time, place, agenda, minutes and
  follow-ups, Join where the PC lets the address out (a public area, or an internal one it allows), and takes a line of
  the minutes: a note, a task, a decision or a question, or a photo from the camera or a voice note. Where the PC lets
  the participants out (a public area, or an internal one it allows), they are ticked present by name. A notice before
  a meeting begins or after it ended opens it. A day of the list opens as the meetings of that day, the one going on
  marked, offline as last read with its age; one button shows the same day as a grid by the time of day: the all-day
  meetings above, overlapping ones side by side, day before and after. A meeting written in the time of another zone
  shows in the phone's time with its own beside it ("14:00 (08:00 New York)"); a zone the phone does not know is named
  as written, its time not moved. The events of calendars of other programs that are released on the PC (*On paired
  phones* in its dialog *Other calendars*) stand in the day too, read only, with the name of their calendar
  ([docs/USAGE.md](docs/USAGE.md#14-calendars-of-other-programs)). Read only while the PC can be reached; what is
  written waits in the queue like any change.
- **Contacts**: Today opens the contacts of the shown areas by name, with a search. A contact shows who the person is;
  where the PC lets the data out (a public area, or an internal one it allows with the same setting as the people of a
  meeting) its numbers are `tel:` links and its addresses `mailto:` links, with its notes and meetings. The form makes a
  new contact and changes one (never deletes): only where the data is released, only the fields of the form. A contact
  of a private or unclassified area is not there. No address and no number is put into a notice or a problem.
- **Lists**: Today opens the lists (checklists) the PC gives the phone. The class of each list (`public`, `internal`, `private`;
  the engine says `internal` for a list without one) is the PC's to judge; the hub gives the phone the lists of the first two
  words only and does not pass the class on. A `private` list, or one whose class is no known word, is not there, and the PC
  answers for it as for a list that does not exist. A new line, a tick and a photo for an entry
  (`entry_add` at `create`, `entry_set` at `change`, the photo as `kind=image`) wait in the queue without the PC, and the
  list shows what waits. A new entry gets its id on the phone and keeps it, so one sent twice is there once. For writing
  after a restart without the PC the phone keeps the ids and titles of the lists (14 days, gone when it is disconnected),
  never their entries and never a private list. The phone never writes the class of a list.
- **Reports**: Today opens the reports and reference works of the shown areas, newest first, with a search and filters by
  area and kind. The reader shows the text with its tables; an open task it names opens in the page, another report in
  the reader, everything else is text. Shown only when the engine has the reports; read only while the PC can be
  reached, and their files stay on the PC, but for recordings: a place in one (`05:12`) opens a player at the
  lower edge that begins at that second and lists the chapters. The recording is read when the place is tapped (256 MB
  at most) and held only while the player is open. With a hub that gives a phone no recordings the player says so.
- **Report** (experimental; a button on **Today**, only when the PC gives it to this phone): what happened in a span (one hour
  to a week, or a range of your own up to 32 days): the commits, features, fixes and tasks as figures, the decisions of
  that time, each with the way to its task, and the texts of the short reports by hour. Read only. Without the PC it
  shows the last report read, with its time.
- **Learn**: first the tile **My learning** with a period (Today, Week, Month, Quarter, Year; kept on this phone) and
  its figures from the series of the learning figures (points learned, XP, learning time, learning days, the streak),
  each against as many days of the period before in words with ▲/▼, and the next step of each running path, ticked on
  the way: learned at once, seen with a reason, a point under `{safety}` after a yes, an exercise that needs its result
  through its sheet in the path. **All learning paths** lists the
  paths of the released areas with their progress; one path as a tree of its points, each opened as a link (web
  addresses only) and ticked as learned, or as looked at or not needed with a reason. Shown only when the engine has
  the learning paths; read only while the PC can be reached; a tick waits in the queue like any change. A hub without
  the next steps or the series says so and shows today's state. A **book or picture on the PC** that a path or a task
  links to opens after a question: on GitHub, or loaded from the PC ([USAGE.md](docs/USAGE.md#9-learning-paths-and-their-exercises)).
  **Question cards** ask the questions of the self checks
  that are due: answer for yourself, compare, say whether you knew it ([USAGE.md](docs/USAGE.md#question-cards)).
- **Offline**: the last list stays readable; what you create or change offline waits in a queue and is sent when the
  hub is reached again. Nothing is shown as done before the engine said so; a change the file moved on from is a
  conflict you see, never an overwrite. The queue is the one of appkit (`appkit-ui/queue`); only the files of a new
  task, sent after the engine made it, are added here (`src/lib/queue.ts`).
- **An export file** instead of a connection: `tasks-hub phone export <file>` on the PC writes the released areas to a
  file; the page opens it read only, refuses it whole when it holds an area of another class than `public` or
  `internal` (`phoneExport` in `src/lib/parse.ts`), and says that creating and changing need the PC.
- **A mirror** (prepared, **not offered by the real build yet**): the PC leaves the released areas at a place the phone
  reaches too, and the phone leaves its changes there as wishes. The page has everything of it but the way there and
  back: it speaks to a narrow interface (`src/lib/mirrorWay.ts`), and only the fake build has an implementation. The
  interface carries no key: whoever does the transport keeps it out of the page. The document is read like the export
  file (`src/lib/mirrorDoc.ts`, refused whole at the first area of another class); a wish is *sent* until the PC's
  result says that it is done, refused, or a conflict ([USAGE.md](docs/USAGE.md#a-mirror-instead-of-a-file)).
- **Notifications** (turned on under Waiting): a reminder that is due, a task that waits for your decision, a meeting
  that begins soon or has just ended, and a milestone reached. The notification names only its kind, never a title or
  text; tapping it opens the task, meeting or milestone, which loads over the paired way then. The browser asks for the
  permission only on the button. Needs a hub that sends Web Push (`appkit-hub::push`, kinds `remind`, `decision`,
  `meeting`, `meeting_end`, `milestone`).

What is not there (on purpose): editing the body, plans, anything with AI, deleting.

## Data classes

Only areas of the class `public` or `internal` (from the vault's `areas.json`, as the hub reads it) are shown on the
phone or kept on it. An area without a class, or `private`, stays on the PC; the page says how many areas it leaves
out. See [SECURITY.md](SECURITY.md).

## Use it (once the hub serves it)

[docs/USAGE.md](docs/USAGE.md): the SSH tunnel from the phone to the PC, pairing, installing the app on Android.

## Build and test

Needs Node 24 or newer, pnpm 10, and Chrome for the browser tests.

```
pnpm install --frozen-lockfile
pnpm check            # svelte-check and tsc
pnpm test             # unit tests (vitest)
pnpm e2e              # all three builds, then the page in Chrome with a phone's screen, under a CSP
python tools/check-control-chars.py
```

- `pnpm build` makes `dist/`, the page the hub will serve. It speaks to the hub only.
- `pnpm build:fake` / `pnpm dev` make the same page on a synthetic vault in memory (`src/lib/fakeSource.ts`), marked
  "Test data" on the page. It is never served to a phone; `e2e/bundle.spec.ts` checks that `dist/` holds none of it.
- `pnpm build:shell` makes `dist-shell/`, the page inside the Android app (a Tauri shell, `mobile/` of
  [tasks-desktop](https://github.com/WKDSteve/tasks-desktop/blob/main/docs/MOBILE.md)). It never reaches the network
  itself: every request and the pairing go over the shell's commands (`src/lib/shellBridge.ts`: `phone_state`,
  `phone_scan`, `phone_pair`, `phone_forget`, `link_fetch`, `link_trigger`). It has no service worker, no notices and no
  photos or voice notes (the bridge carries no bytes yet). `e2e/shell.spec.ts` runs it against a stand-in shell.

Rules: the ruleset `mobile` of [rules-vault](https://github.com/WKDSteve/rules-vault) (`rulesets/mobile`), together
with the web rules of `native`.

## License

MIT, see [LICENSE](LICENSE).

<!-- connections:begin (written by the app-icons tool of the workshop; change integrations.json there, not this block) -->
## Connections

![tasks-mobile: what it uses and what uses it](assets/graphs/tasks-mobile.png)

**Uses**

- [appkit](https://github.com/WKDSteve/appkit): The phone page of tasks-mobile uses the page kit of appkit (`appkit-ui`): its tokens, the hub client and the pairing code. ([picture](assets/graphs/pair/tasks-mobile--appkit.png))

**Used by**

- [tasks-desktop](https://github.com/WKDSteve/tasks-desktop): The hub of tasks-desktop serves the phone page of tasks-mobile under `/m/`; `mobile.lock` pins the commit that is built into it. ([picture](assets/graphs/pair/tasks-desktop--tasks-mobile.png))
<!-- connections:end -->
