# What the hub has to do for this page

The page is built here (`pnpm build` makes `dist/`); the hub of tasks-desktop serves it. These are the steps on the
hub's side, in the order they unlocked things on the phone. All of them are done in tasks-desktop; what is left is the
hand run on a real phone (collected in the task `abnahme-runde-tasks-desktop-am-echten-android-handy` of the tasks
vault).

## 1. Serve the page under `/m/` (makes the page usable over the SSH tunnel) — done

Done in tasks-desktop (its `mobile.lock`, `tools/build-mobile.py`, `crates/tasks-hub/build.rs`) on appkit v0.40.0
(`GuardRules::with_installable_page("/m", "tasks-mobile-worker")`). What it does:

- Embed `dist/` of a pinned commit of tasks-mobile in the binary (like the desktop page, SRV-20), served under `/m/`.
  The page uses relative addresses, so it works below `/m/` as built.
- The policy of `/m/` is the shell policy plus `manifest-src 'self'; worker-src 'self'` and the Trusted Types policy
  `tasks-mobile-worker` next to `svelte-trusted-html`. For the voice note (appkit v0.45.0,
  `GuardRules::with_installable_microphone`) also `media-src 'self' blob:` and `microphone=(self)` in the
  `Permissions-Policy`; every other page of the hub keeps `microphone=()`. The exact strings the page is tested under
  are in `tools/csp.mjs`. A hub without the microphone still takes photos; recording then says why it cannot.
- `manifest.webmanifest` as `application/manifest+json`, `sw.js` as `text/javascript`. The worker's scope is `/m/`;
  it does not need `Service-Worker-Allowed`.
- Cache and compression: the hub answers every file of the page, hashed ones too, with `Cache-Control: no-store`
  (tasks-desktop, `docs/PERFORMANCE.md`); a text file of the page goes out as its gzip version, made when the hub is
  built, to a request that accepts gzip (`Content-Encoding: gzip`, `Vary: Accept-Encoding`; an older hub sends
  the plain file). Over the tunnel this means the browser's own cache keeps nothing, so the service worker does: a file
  under `assets/` with the hash of its content in the name (`index-<hash>.js`) is taken from its cache first and asked
  of the network once (`public/sw.js`); the page, the manifest and the icons stay network first. The start of the page
  has a size budget (`BUDGET` in `tools/check-bundle-size.mjs`), because nothing but the worker's copy spares the
  tunnel its bytes.
- `index.html` below the page's path answers like the path itself: the open page asks it (`src/lib/update.ts`) whether
  the hub serves a newer version, past the service worker, which keeps no answer to it. A new worker waits until the
  person reloads for the new version or opens the app again.
- The routes the page uses: `GET /api/tasks/hello`, `/api/tasks/areas`, `/api/tasks/snapshot`, `/api/tasks/next`,
  `/api/tasks/task`, `/api/tasks/done_preview`, `/api/tasks/device` (the level of this device now; a hub without it
  leaves the page at read, create and change), `/api/tasks/testing_sheets`, `/api/tasks/testing_run`,
  `/api/tasks/code` (the places in code of a task that names some, its section "Betrifft", read only: by repo, with
  the repository and the file on GitHub; an address that is not `https://github.com/` is not shown, and a hub without the
  route leaves the section out),
  the `claim` of a task in the snapshot and in `task` (who works on it now, capability `claims`; `by`, `until`, `expired`,
  `host`, `role`, `on`, `where`, the title of the chat; a hub whose cut leaves it out shows the status of the file),
  `/api/tasks/paths`, `/api/tasks/path` (the learning paths, cut by the hub; the competence map asks `paths` with
  `include_done=1` where `hello` names the capability `requires`, and reads `stage`, `project`, `requires`,
  `waiting_on` of each path and `requires_cycles`, `done_projects` of the list, each id only of a released area; a hub
  whose cut leaves them out gets the list without stages and a sentence why; a point is ticked with `node_set`, an exercise point
  learned with its `result` in the same `node_set` where `hello` names the capability `node_result`),
  `/api/tasks/learn_next`, `/api/tasks/learn_history` (the page Lernen: the next steps and the series by day, asked of
  the engine for the released areas alone and cut by the hub; a next point with `needs_result`, capability
  `learn_next_needs_result`, leads to its sheet in the path instead of a tick),
  `/api/tasks/learn_questions?all=1[&path=]` (the questions of the self checks, offered where `hello` names the capability
  `learn_questions`: asked of the engine for the released areas alone and cut by the hub; of a question the page reads
  `path`, `area`, `title`, `path_done`, `index`, `key`, `text`, `answer`, `state`, `answered`, `known`, `due`, of a path its
  counts and `next_due`, checks the areas again and keeps nothing on the phone. A list with `truncated` is read whole path
  by path. An answer is `question_answer` of `ops` with `id`, `key` and `known`, at the level `change`, nothing of what was
  typed; it is sent at once and never queued, and `question` of its result says the day the question comes again. A hub that
  does not release the route answers `not_for_devices`, and the page says so),
  `/api/tasks/meetings`, `/api/tasks/meeting` (the meetings, cut by the class of their area; a line of the minutes is
  written with `meeting_capture`, a participant ticked by name with `meeting_attend` where the hub gave the
  participants);
  `/api/tasks/contacts`, `/api/tasks/contact` (the contacts, cut by the class of their area; the addresses, numbers and
  notes only where the hub released them; written with `contact_new` at `create` and `contact_set` at `change`, in a
  released area only, and never deleted);
  `/api/tasks/checklists`, `/api/tasks/checklist` (the lists whose class the PC releases, the entries of one; written
  with `entry_add` at `create` and `entry_set` at `change`, a photo as an `image` upload to the entry; a list of another
  class answers `not_found`). An `entry_add` names the `id` the phone chose:
  `<list>/<yyyymmdd>-<hhmmss>-<32 lower-case hex digits>`, no other form; a taken one answers `exists`, and the page takes
  that for its own entry only when the entry there has the same title. The hub must know this `id`: an older one
  refuses the write (`not_for_devices`), the page says so, keeps the entry with its words, and it can be sent again once
  the hub is updated. The `#words` of a line become `tags` on the phone,
  because the engine does not split the title of an entry that comes with its id (`src/lib/entryTags.cases.json`, the
  same cases as in tasks-desktop);
  `/api/tasks/finished` (the task calendar: the finished tasks of the period, `since`, `until` and `window` as the PC
  asks them, 100 a page over `next_offset`, at most 10 pages; the page keeps only tasks of the areas of the snapshot.
  Released for devices since tasks-desktop@52aa2b1: the hub gives only the finished tasks of released areas, field by
  field, and counts `total` and `next_offset` after its cut; a hub before that answers `not_for_devices`, and the
  calendar then shows the open tasks and says why. `partial: true` (the hub stopped its walk over the engine's pages)
  is said as "older ones are missing"; `503 busy` (the finished tasks moved while the hub read them) is asked once more
  after a second, and a second busy is shown like any failed read);
  `/api/tasks/reports`, `/api/tasks/report?id=` (the reports and reference works, offered where `hello` names the
  capability `reports`: the hub cuts the list to the released areas and the references of one report to the tasks and
  reports of released areas; the page checks both again against the areas of the snapshot. A hub that does not release
  the routes for a phone answers `not_for_devices`, and the view says so);
  `/api/tasks/media?kind=report&id=&file=` and `/api/tasks/chapters?kind=report&id=` (a recording a report links to, and
  the chapters of its recordings; a hub that does not release them for a phone answers `403`, and the player then says
  that the PC gives this phone no recordings; tasks-desktop releases the recordings alone, its engine knows no chapters
  of a report). What the page expects: `id` is the id of the report (`<area>/<name>`,
  `<area>/ref/<name>`, its `/` plain: the hub refuses an escaped one), `file` the path as the report writes it (`assets/...`, relative to the folder of the report, each
  part percent-encoded); only a report of a released area, and only a file its text links to, anything else
  `404`. Parts by `Range` with `206`, `Content-Range`, `ETag` and `If-Range`, or a small file whole with `200`; `403`
  for a phone that gets none, `404` for a file that is gone. The page asks on until it has the whole file, takes at
  most 256 MB, and plays it from a `blob:` address (`media-src`), which it gives back when the player closes; nothing
  of it is stored. The chapters are the engine's document `tasks.chapters`; without them the recording plays all the
  same. The app of the Tauri shell asks neither: its bridge carries no bytes;
  `linked_files` of `/api/tasks/task` and `/api/tasks/path`, and `/api/tasks/linked_file?kind=task|path&id=&link=` (the
  files on the PC the text links to: `link` as the text has it without its place, `size` absent where the file is not on
  the PC, `github` absent where there is none; a point whose label links to one has that link as its `link`). The page
  asks for the bytes only after a tap, in parts like a recording, `link` with each part percent-encoded; `404` for a file the
  text does not link to. It holds them in `blob:` addresses until the text is left and opens as a page only what runs no script
  (PDF, plain text, pixel pictures); an SVG is drawn as a PNG made of it. A hub that sends no `linked_files` has none:
  the page then names the files as before. The Tauri shell loads none (its bridge carries no bytes), it offers GitHub;
  `/api/tasks/brief?since=&until=` (the short report of a span, in seconds since 1970, at most 32 days; offered where
  `/api/tasks/device` says `brief: true`. A hub that does not give it answers `404 brief_off`, and the page deletes the
  report it kept);
  `/api/tasks/work_order?area=&variant=` (the working order of one shown area, offered where `hello` names the
  capability `work_order`: the hub gives the tasks of released areas, for one that cannot be started the code of the
  reason and what it waits for, and only `hidden` for a task the phone may not know; the page checks the areas again
  and keeps the last read orders, at most 20 and 14 days, for the time without the PC. A hub that does not release the
  route answers `not_for_devices`: the view says so and the kept copy goes. A task is moved with `reorder` of `ops`
  (basis `work_order`, its own area, `if_match`; offered where `hello` names `reorder_area`), sent at once and never
  queued: the page reads the order again before it sends, and a dry run tells how many files would be written. A refused
  move answers with `details` `{"key", "task"}` where the hub knows them (`waits_for`, `after`, `before`: which rule,
  and which task of a released area), never with the engine's text. The `inverse` of the answer is the way back: a hub
  that still holds the last move of this phone gives every written file its old number back when exactly that operation
  comes, otherwise it moves the task back to its place and the numbers stay);
  `/api/tasks/decisions` (the decisions of AI sessions in released areas, cut by the hub: no session, machine, file or
  references; asked only where `hello` names the capability `decisions`, never kept on the phone. An answer is
  `decision_answer` of `ops` with `{"ok": true}` or `{"option": n}` and `if_match`, at the level `change`; where
  `hello` names `decision_other`, also `{"other": "<sentence, up to 2000 characters>"}`);
  `/api/tasks/worktime?date=` (the work entries of a day in released areas: `id`, `area`, `date`, `start`, `end` or
  `open`, `etag`, nothing else; the way to it is there where `hello` names `time_open_entries`, and the last reading is
  kept on the phone. "Work from now" is `time_add` of `ops` with `area`, `date` and `entry` `{"type": "work", "start":
  "HH:MM", "open": true}`, or `"end"` in the place of `open` when both were pressed without the PC, at the level
  `create`; "End now" is `time_set` with `patch` `{"end": "HH:MM"}` and `if_match`, at the level `change`);
  `/api/tasks/calendar_released?from=&to=&tz=` (`hub.calendar_released`: the calendars of other programs released to phones,
  of each `id`, `name`, `ok` and `events` with `key`, `date`, `all_day`, `start`, `end`, `title`, `link`; the page asks for
  today and the next 13 days when the day of the meetings is open, waits up to 60 s, and keeps the last reading. A hub
  that answers `403 not_for_devices` or `404` gives none, and the page deletes what it kept);
  `POST /api/tasks/ops` (one operation per request), `POST /api/tasks/testing_start` (with `x-device-confirm`, the
  device's confirmation of that very request), `POST /api/tasks/upload?id=` (a file of a captured task, after the
  `new`, or of an open task; the body is the file, `X-Upload-Name` its name; with `kind=image` or `kind=audio` a photo or a voice note of a
  meeting, followed by its `meeting_capture` with `photo` or `audio` and the asset `assets/images/<name>` or
  `assets/audio/<name>`), `POST /api/push/subscribe` (kinds `remind`, `decision`, `meeting`, `meeting_end`, `milestone`; a notice of
  a meeting opens the page with `?meeting=<id>`, one of a milestone reached with `?milestone=<id>`), `GET
  /api/tasks/milestone?id=` (the milestone of such a notice, cut by the hub: its head, and its members with the id and
  title only of a released area; a hub without the route leaves the page at the congratulation without details), `POST /auth/exchange`.

## 2. Filter by class for the phone (MOB-02) — done

The hub sends a device only areas of `public` and `internal`, in the snapshot, the task, and every list: the hub cuts,
never the phone (`crates/tasks-hub/src/server/device_cut.rs` in tasks-desktop). A task is copied field by field from
a list of fields that carry nothing of another task; a snapshot gets a `rev` of its own over what the phone is given.
The page still drops what is not of a released class (the tasks and areas, the picks of `next`, the counts) as a
second wall, and the export file (`tasks-hub phone export`) is cut by the same code.

The page can also read such a document from a mirror (`src/lib/mirrorWay.ts`; no build but the fake one offers it, and
the hub writes and answers nothing of the kind yet). The shape the page reads is provisional: the export file with an
optional `documents` beside it (the answers of `paths`, `learn_next`, `meetings`, `contacts`, and per id `task`, `path`,
`meeting`, `contact`), and per wish one result `{ kind: "tasks.wish_result", schema: 1, id, outcome: "applied" |
"conflict" | "refused", code?, message?, current? }`. Every id and area in `documents` must be of a released area: the
page refuses the whole document at the first that is not, so the hub has to cut references too.

## 3. Devices (MOB-03, MOB-04) — done

A key per paired phone (made by the page, not extractable), listed and revocable one by one on the PC
(`tasks-hub devices`, `devices revoke <id>`, `devices level <id> read|create|change|trigger`); the level is enforced by
the hub per request and read again at each call, so a change reaches the open sessions at once. A new phone starts at
`change`. `trigger` is only for asking the hub to run a task's test sheets (`testing_start`), each time with the
phone's confirmation key over that very request (appkit-ui `confirmHeader`, appkit v0.49.0).

## 4. Tailscale Serve (second way in) — done

With `TASKS_DESKTOP_TAILNET=<pc>.<tailnet>.ts.net` the guard allows that origin for device sessions only, with `Host`
checked exactly; `tasks-hub open` then also prints the link `https://<pc>.<tailnet>.ts.net/m/#pair=<code>`, and
`tasks-hub open --phone` shows it as a QR code. How to set it up: [USAGE.md](USAGE.md).

## 5. Web Push (reminders and decisions) — done

The page subscribes a paired device with `appkit-hub::push` (`GET /api/push/key`, `POST /api/push/subscribe` with the
kinds `remind`, `decision`, `meeting`, `meeting_end` and `milestone`, `POST /api/push/unsubscribe`). The hub
(`crates/tasks-hub/src/notices.rs`, the meeting ones in `schedule.rs`) sends `remind` when the `remind:` day of a task
comes, `decision` when a task starts to wait for the author's decision, `meeting` and `meeting_end` around a meeting and
`milestone` when one is reached. Only the kind and the id go out (PWA-06); the id only when the class of its area is
released for devices.

Setting a reminder on the phone (`docs/USAGE.md`, "Setting a reminder") sends `set` with a patch of `remind` and/or
`remind_at` (each a value or `null`, with `if_match`). The hub has to release both keys of a `set` to devices
(`DEVICE_PATCH_FIELDS` in `crates/tasks-hub/src/server/routes.rs`) and send `remind_at` in the task entries of a device
(`TASK_FIELDS` in `device_cut.rs`); a hub that releases only `status` refuses the write with `not_for_devices`, which
the page says in words.
