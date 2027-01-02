# Using tasks-mobile on a phone

> Needs a tasks-desktop from its rolling build `latest` on (it serves this page under `/m/`). Tried on an Android phone
> (Chrome, installed as an app) over USB; the SSH tunnel of Termux is not tried yet: tell what does not work as written
> here.

## 1. The tunnel

The hub on the PC listens on `127.0.0.1` only. The phone reaches it through an SSH tunnel with the **same port on both
ends** (the hub checks `Host` and `Origin`, and both name the port). On Android, for example in Termux:

```
ssh -N -L 17615:127.0.0.1:17615 user@your-pc
```

`17615` is the hub's usual port; `tasks-hub open` on the PC prints the one it runs on. Do not forward the port with
`-g`: whoever can use the local port on the phone can reach the pairing page.

Over a USB cable instead, with USB debugging on and `adb` on the PC: `adb reverse tcp:17615 tcp:17615`. A cable that
comes loose takes the forward with it; set it again.

`http://127.0.0.1` counts as a secure origin in Chrome, so the app can be installed and works offline over this tunnel
without a certificate.

**Through Tailscale instead of a tunnel** (phone and PC in the same tailnet): on the PC `tailscale serve --bg 17615`
forwards `https://<pc>.<tailnet>.ts.net` to the hub, which still listens on loopback only. Start the hub with
`TASKS_DESKTOP_TAILNET=<pc>.<tailnet>.ts.net` in its environment (the plain host name: lower case, no `https://`, no
port). The page is then `https://<pc>.<tailnet>.ts.net/m/`; over that address the hub answers paired phones only. Not
tried on a phone yet.

**A vault cloned on the phone** (the third way of the mobile basis of appkit) is not open to this page: a page in the
browser cannot read a folder of the phone. The Android app (below) does not offer it yet either.

**The Android app instead of the browser**: the same page in a small shell of its own, which starts without the hub and
holds the keys of the phone in the Android Keystore. It is a development build: the hub's repository describes how it is
built, installed and paired
([docs/MOBILE.md of tasks-desktop](https://github.com/WKDSteve/tasks-desktop/blob/main/docs/MOBILE.md)). It takes no
photos or voice notes and gives no notices yet, and it has no share target. It is a device of its own: send what waits in
the browser's page first, a pairing and a queue do not move over. Not tried on a phone yet.

## 2. Pairing

On the PC:

```
tasks-hub open
```

It prints `http://127.0.0.1:PORT/#pair=<code>` (with `TASKS_DESKTOP_TAILNET` set, also the link through Tailscale,
`https://<pc>.<tailnet>.ts.net/m/#pair=<code>`; the code is good once, for whichever link is opened first). Over the
tunnel, open the same address on the phone with `/m/` in front of the `#`:

```
http://127.0.0.1:PORT/m/#pair=<code>
```

or open `http://127.0.0.1:PORT/m/` and paste the link into the field. The code works once and for a short time.

Through Tailscale, `tasks-hub open --phone` shows the phone's link as a QR code (in the terminal and as a picture in
a window): scan it with the camera of the phone and open the link in the browser there.

This is needed **once**: the phone keeps a key of its own and signs in by itself on every start, also after the
PC or the hub restarted. Give the device a name in the field below the code; the PC lists devices by it. When the PC
revokes the device, the app shows the pairing screen again.

What the device may do is set on the PC (`tasks-hub devices level <id> read|create|change|trigger`; a new phone is at
`change`, `trigger` is for [running test sheets](#6-test-sheets-of-a-task)). The app asks for it at each load and offers only that: at `read` no status, no finishing and no new task,
at `create` new tasks and answers but no photos or voice notes; it says why where a button is missing.

A task somebody works on right now (a claim: a session, an agent, a person) shows as "doing" in the list and in the
counts. Opened, it says who, on which machine, where and until when. Its own status stays what it was, and that is the
one you change here.

## 3. Install

In Chrome on Android: menu > **Install app** (or **Add to home screen**). The app then appears among the targets when
you share a link or a text from another app.

### The three areas

The page has three areas. The symbol at the top left opens a menu from the side: **Home**, the areas as groups that
fold, **Lists** and **Options and device**. It closes with the back gesture, Esc or **Close**. The line at the foot says
how the connection is, reloads (↻) and opens what waits (**Waiting**); the round **+** starts a new task, and the search
symbol opens the list.

| Area | Targets | Address |
|---|---|---|
| **Tasks** | Today, List, New, Decide | `#area=tasks&view=` `today`, `list`, `new`, `decide` |
| **Office** | Day, Meetings, Clock, Contacts | `#area=office&view=` `day`, `meetings`, `clock`, `contacts` |
| **Learn** | Next, Paths, Map, Read (the reports) | `#area=learn&view=` `next`, `paths`, `map`, `read` |

- The area used last is kept on this phone; the page opens at its first target. Choosing the area that is shown leads
  back to its first target.
- The address names the area and the target that are shown, so a copied or shared link and a shortcut on the home screen
  open them: `https://<your-pc>/m/#area=office&view=contacts`. `#area=office` alone is the first target. What a
  notice or a shortcut of the app opens goes before the area used last. The Android app has no address; it keeps the area.
- What the PC does not have is not offered: without learning paths there is no **Learn**, without the work time no
  **Clock**. An address that names such a target opens the first one of its area, else **Home**.

A view shows one part at a time. Where it has several, they stand as tabs under its title, each with the number of what
is open in it: **Learn** (Next, Questions, Figures), a learning path (Points, About the path), a task, a meeting
(Minutes, Agenda, People, Follow-ups), a contact (Notes, Meetings), the day (List, Hours), the clock (Now, Today) and
the map (Map, List). A part with nothing in it has no tab. What you typed stays when you show another part.
**Options and device** is a list instead: a line for each option with its state, and a tap opens that one alone.

## 4. Offline

Without the tunnel the app shows the last list it read, with the time it is from. What you create or change waits under
**Waiting** and is sent when the hub is reached again (when the app comes to the front, when the phone is online again,
or with **Send now**).

- **waiting**: not sent yet.
- **not known whether it arrived**: it was sent, the answer was lost. Look in the list; drop it if it is there, send it
  again if not.
- **conflict**: the task changed on the PC after you read it. Nothing was overwritten; open the task and change it
  again on the new version.
- **refused**: the hub or the engine said no, with its words.

Attachments of a new task wait with it and are sent after it, to the task the engine made. A file that did not
arrive (refused, or its answer lost) stays under **Waiting** on its own as "attachment ..."; the task is there
already. The phone keeps a file only until the PC took it, and deletes every file when it is disconnected.

**Attach a photo or a voice note** at an open task sends a file to that task (level `change`). A voice note goes out when
you stop it, also when you leave the task or the app meanwhile. Without the PC the file waits at the task and under
**Waiting**, also after the app was ended. If the task was finished on the PC meanwhile, or its area is no longer released
for this phone, the file stays under **Waiting** with that reason: save it there or drop it. Once the area is not released
any more, the app forgets the title of the task at its next start and keeps only the file.

What you type under **New** (and the photos and voice notes there) stays when you look at another view, and also when
Android ends the app in the background: it is back on the next start, until you create the task or **Discard** it.

**A new version**: when the PC serves a newer page than the one that is open, a bar above the navigation says so. The app
looks when it comes to the front, when the PC answers again, every half hour while it stays open, and when a view cannot
be loaded; without the PC it stays quiet. It does not reload by itself unless you chose that: **Update** does, **Later** hides the bar until you
come back to the app. What waits, the new task, a new contact and the line for a list, a meeting or a learning point are
kept over the reload (open the form again to see them). Where something else is typed and not sent, such as a changed
contact, a reminder or a running voice note, the bar says that it would be lost and asks once more.

**Update automatically** (under **Options and device** › **Updates**, off at first; the bar names it once) lets the app take the newer page without
a tap: when you open it, come back to it or leave it, only on **Home**, and only while nothing is typed, sent or
recorded and no dialog is open. Otherwise the bar asks as before. Afterwards the app says that it has updated itself. Each
version is tried once: if it does not arrive, the bar asks. The choice is kept on this phone. It takes what the PC serves; the
hub on the PC is updated there.

**Versions …** (under **Options and device**) says what the page is made of: its version and commit, the kit it is built with, the
system of the phone, and the version of tasks-desktop that answered on the PC. **Copy** puts it on the clipboard for a
report.

The microphone is asked for only when you press **Voice note**, and a recording stops when the app goes to the
background or after five minutes.

**Lists** can be written without the PC too: a new entry, a tick and a photo wait in sight in the list and under
**Waiting**, and go out when the hub is reached. After a restart without the PC only the titles of the lists are there,
not their entries; a new entry can still be written. If a list or an entry is gone meanwhile (or the list became
private), what you wrote stays under **Waiting**, to copy the text or save the photo. "Send again" adds no second entry,
with one exception: an entry that had arrived and was deleted on the PC before you sent it again is made again. All
photos and files that wait may take 100 MB together; a file that does not fit is refused when you pick it.

**Hide acceptance lists** (behind the filter symbol of **List**, there while a task carries the tag `needs-live-test`) hides those tasks; the
list then says how many it hid, and **Show** brings them back. The choice is kept on this phone, offline too; off unless
chosen. Only the tag counts, as the hub sent it: the page computes no rule of the tasks.

## 5. Notifications

Under **Options and device** › **Notifications**, **Turn notifications on** asks Chrome for the permission (only then, never at the start) and tells
the hub to send this phone a notification when a task's `remind:` day has come (once a day per task), when a task
starts to wait for your decision, when a meeting is about to begin or has just ended, and when a milestone is reached
(below). A notification says only its kind, never a title or text; tapping it opens the task, meeting or milestone,
which loads over the paired way then. Only those of areas of the class `public` or `internal` are ever named.

When a milestone is reached (`<area>/ROADMAP/milestones/<slug>.md` on the PC, once per milestone), the notification
says just that; tapping it opens the milestone with a small congratulation, the day it was reached and its parts (a part
of an area this phone may not see is said, not named). Offline, or with a hub that does not give the milestone to a
phone yet, the congratulation comes without the details and says where they are. A milestone opened again on the PC
since says so instead of cheering.

Notifications come through the push service of Chrome (Google's servers carry the encrypted message), so the phone needs
the internet for them, not the tunnel; the task itself still loads over the tunnel or Tailscale. Chrome blocked for the
site: allow notifications in its site settings, then turn them on here. **Turn notifications off** stops them, and so
does disconnecting.

### Setting a reminder

On an open task, the tab **Reminder** shows the reminder it has (`Reminds on 24 Dec 2026 at 09:30`, or `No reminder.`) and
sets it:

- **Day**: the day of the reminder (the date picker of the phone). With a day alone the reminder comes in the one
  summary notification of that day (from 08:00 on the hub, `reminders.send_at`).
- **Time (optional)**: shown only once a day is there; the reminder then comes at that minute, in the time zone of the
  PC that runs the hub, not of the phone. Emptying the field takes the time away, the day stays.
- **Save reminder** sends only what changed; **Remove reminder** takes the day away, and the engine takes the time
  with it.

The write is the one of the status (`set` with the version the page read, `if_match`): offline it waits under
**Waiting**, a task changed on the PC meanwhile is a conflict, never overwritten. Whether a reminder holds is the
engine's to say; a refusal is said on the page with the engine's words, the form goes back to what the task has, and
the write stays under **Waiting** to be dropped. A hub that takes only the status from a phone (from before this) says
so: then set the reminder on the PC.

The format, the same on the phone and on the PC (tasks.nvim `docs/CONTRACT.md`, operation `set`):

| Key | Value | Removed by |
|---|---|---|
| `remind` | the day, `YYYY-MM-DD` (`2026-12-24`) | `null`; takes `remind_at` (and `remind_to`) with it |
| `remind_at` | the time of day, `HH:MM`, 24 hours, `00:00` to `23:59` (`09:30`); only with a `remind` day, a time alone is refused (`remind_at needs a remind day`) | `null` |

The page sends the values as the native inputs give them (`<input type="date">`, `<input type="time" step="60">`) and
checks only their form (`src/lib/remind.ts`); the rules are the engine's.

## 6. Test sheets of a task

A task that a test sheet names shows **Test sheets** with their names. To run them on the PC, the PC must be paired
with testing once (`tasks-hub testing link`, see the README of tasks-desktop) and this device must be at `trigger`
(`tasks-hub devices level <id> trigger`). **Run on the PC** asks first; only then the device signs that one request,
and the PC runs the sheets through testing. The page then shows *Running on the PC* and the result (green, red,
refused, failed, stopped); **Reload state** asks again. A device paired before it had a confirmation key says so: pair
it again to start runs. Nothing of a run of another area is shown, only that another run is under way.

## 7. Without a connection: an export file

When neither a tunnel nor Tailscale is at hand, the PC can write what this phone would be given to a file:

```
tasks-hub phone export tasks-export.json
```

It holds the areas of the class `public` or `internal` only (a private area, or one without a class, is not in it at
all), the tasks and what the engine would take next, and the time it was written. Copy the file to the phone (a synced
folder, a cable, a cloned repository) and open it under **Options and device** › **Export file** (or on the pairing screen): **Open an export file**.
The page refuses a file that holds anything of another class, or that is older than 14 days. It shows *Home* and the
list with "From a file: as of ...", read only: creating, changing and finishing say that they need the PC. Once the
phone is paired and reaches the hub, the hub's list takes the place of the file.

### A mirror instead of a file

**Not offered yet**: neither the page the hub serves nor the Android app shows this way, because the parts outside the
page (the transport, and what carries the wishes out on the PC) are not there. It can be tried with synthetic data in
the fake build (`pnpm build:fake`). What it does there:

**Set up the mirror** under **Options and device** › **Mirror** (or on the pairing screen) makes the page read the last state the PC left at a
place both reach. The status bar says from when it is, however old. *Home*, the list, a task, meetings, contacts and
learning paths come from it; what it does not hold is said, not shown as empty. The page refuses the whole document when
any part of it names an area of another class.

A new task, an answer, a status, a reminder, a line of the minutes, a contact and a learning point are kept on the phone as
wishes. After something new the page asks **Saved. Send now?** (**Send** or **Later**; no question without a network);
**Send n wishes** on *Home* sends the rest, and **Always send at once** under **Options and device** › **Mirror** does it without asking.
*Sent* is not done: the wish stays under **Waiting** until the PC answered. A conflict shows what the PC has now and
overwrites nothing. Two changes of the same task before the PC answered: the second is likely a conflict, and the page
says so. Dropping a sent wish takes it off the list only; the PC may still carry it out.

Files (photos, voice notes), finishing a task, lists, work time, the work order and test runs need a connection to the PC.
**Back to the PC** ends the use of the mirror, **Disconnect and delete the data** deletes what it keeps on the phone.

### A vault from GitHub

Only in the Android app, and only while it is not paired with a PC. The app loads a vault out of a repository of yours
onto the phone and shows it without the PC. It **reads only**: it changes nothing on GitHub, and there is no way to
create or change a task yet.

1. On the pairing screen tap **Load from GitHub**. The first time the app asks for a token: the link opens GitHub's page
   with everything filled in for reading; choose the repository there, make the token, paste it.
2. Choose the repository: type a part of its name to search those of your account, or an address
   (`https://github.com/account/repository` or `account/repository`). Then its branch, and **Load**.
3. Choose the areas. If the repository has an `areas.json`, only what it gives the class `public` or `internal` is
   offered. Without one nothing is ticked, and only what you tick is loaded. Closed areas are not downloaded.

The status bar then says from when the vault is. Under **Options and device** › **Folder or repository on the phone**,
**Get from GitHub** loads what changed (an area that was closed on GitHub since goes from the phone), and **Disconnect
and delete** removes the copy and the token from the phone. Revoke the token on GitHub as well if you do not need it
any more. To load other areas or another repository, or to pair with a PC, disconnect first.

Meetings, contacts and lists are not loaded. A vault of the work (`tricentis-vault`) is refused.

## 8. Disconnect

**Disconnect and delete the data** (the last line of **Options and device**, after a question) removes the device key, the kept list
and checklist titles, what still waits with its files, the draft under **New**, and the notifications.

## 9. Learning paths and their exercises

**Learn** shows the next step of each running path, the questions that are due and the figures of your learning, each
behind its tab; **Paths** in the menu lists the paths of the released areas (read while the PC is reachable). A path opens
as a tree of lines. A tap on a point unfolds it, with its note and its link, and folds the one before; there a leaf can be
marked **Learned**, or behind **More …** **Looked at** or **Not needed** (these two with a reason), or opened again. Every tick waits in
**Waiting** while the PC is out of reach and is sent from there, like any other change.

An exercise point (its note holds the block `**Aufgabe:**`, `**Fertig, wenn:**`, `**Nachweis:**`, `**Ergebnis:**`, see
the [learning-path workflow](https://github.com/WKDSteve/tasks.nvim/blob/main/docs/LEARNING-PATH-WORKFLOW.md)) shows its
title and a **Task** button instead of the raw note. The button opens a sheet with the task, "done when" and the proof
asked for, each named, code shown as code. Below them is the field **Result**: **Save with the result as learned** writes
your proof into the point's note and marks it learned in one step. A point that asks for a proof is learned only with
it: **Learned** in the list opens the sheet, and an empty field says that the proof is missing. What you typed stays when
the sheet is closed (Back) and opened again. The field is there only when the engine on the PC writes results; an older
PC says to tick the point off there. A point already learned shows its result in the sheet.

The introduction of a path, the note of a point and the parts of an exercise are drawn as formatted text (headings, lists,
tables, code; JSON, YAML, TOML and Lua in colour). A task that is open or another learning path named in them, by its id or as a link to its
file, is a link: a tap opens it; `#key` leads to the point of the same path with that key, and Back leads from the task to the path.

A tap on a link to a file on the PC, such as a book, shows its name and size and asks how to open it:

- **Open on GitHub**: where the file lies in a repository of GitHub. A private one wants you signed in there, and GitHub
  shows no large PDF (measured on 2027-01-01: one of 11 MB is shown, one of 18 MB and larger ones are not): load those.
- **Load from the PC**: read in parts over the connection you have, 256 MB at most, with a way to stop. Then **Open** (a PDF at the
  page of the link, as far as your browser does that) or **Save on the phone**. What is loaded stays in the memory of the app
  only while the text is open.
- **Cancel**: nothing is loaded.

Only the ways that work are offered, and a file that is not on the PC is said to be missing. A picture of the text has a
button **Load the picture** below it and then stands in its place. The text of a task is shown as it is written; its files are
listed below it. **Options and device** › **Linked files** remembers a choice for this phone: always ask, GitHub, or load.

The PC gives only files such a text really links to, in the released areas and in your repositories, and no document of the
vault. For any other, and with an older PC, the words stay and **Opens only on the PC** names the file and the page; in the
question cards it is always so.

The next step on **Learn** carries no note: an exercise point that asks for a proof is learned in its path, not from the
step. Where the engine on the PC says so (`needs_result`), such a step has no **Learned** but **Enter the result**,
which opens its path with the sheet of the exercise; an older PC shows **Learned**, and the tick is refused there.

### Question cards

Where the engine on the PC asks the questions of a self check one by one (`## Selbstcheck` of a path), the tab **Questions** of **Learn** says
how many are due today, and **To the question cards** opens them:

- **Answer the due questions** goes through them card by card. **Begin new questions** starts the ones of a path that were
  never answered; they are not due before that.
- A card shows the question and the field **Your answer**. What you type is only for you: it is not sent and not saved, and
  is gone when the app is closed or updated.
- **Compare** shows the answer noted in the path. Without one the card says so and leads to the path; the way back returns
  to the card as you left it. (The path itself shows its questions with their answers uncovered.)
- **Knew it** or **Did not know it** tells the PC, and the card says on which day the question comes again. A wrong tap can be
  changed on the same day, on the card or under **Answered today**.
- Once all questions of a path are answered, the page leads to the path. Nothing is ticked by itself: tick the point of the
  self check there.

It needs the PC: nothing is answered without it and nothing waits in **Waiting**, because the PC counts an answer on the day
it arrives. When the PC's confirmation is lost, the page reads the questions again and says whether the answer arrived; it
never sends it a second time by itself. A device of the level `read` can compare but not say whether it knew. A PC with an
older tasks-desktop does not give the questions to a phone, and **Learn** says so.

### The competence map

**Learn** › **Map** in the menu shows which path builds on which (`requires:` in the path's file), drawn or as a list
(the tabs **Map** and **List**; the choice is kept on this phone, drawn unless chosen).

**Map** draws every path as a box and every requirement as an arrow down to the path that builds on it: a row per
step of the longest chain, the paths a path builds on in the rows above it. An arrow is solid for a **hard** and dashed
for a **soft** requirement, grey when it is met and amber while it is open; the arrows of a circle of requirements and
the frames of its paths are red; a path that requires itself has a loop at its side. A box shows the title, the stage
(below) and a `!` for an open soft requirement. A requirement without a box of its own is a dashed box right above
the path that needs it, named by its kind as in the list: `?` and `not released` for one of an area this phone may not
see (never its title or id), `unknown requirement` for one that names nothing, another vault or a broken entry,
`Project` under a required project and `Learning path` under a path that is not on the map.

- One finger moves the map, two fingers zoom it (a mouse wheel or a trackpad too, by how far it turns; scrolling
  sideways does not zoom); **−**, **+** and **Show all** do the same with a tap or a key.
- A tap on a path's box opens the path; its back button returns to the map where it stood. Opened anew later (from
  **Learn**), the map shows all of it again.
- Without pointing: after the map comes the list **Boxes of the map**, out of sight until a key reaches it (Tab), each
  path a button with its name and stage and, below it, what the drawing shows of it: what it needs (`hard`/`soft`,
  `met`/`open`, one not released said as such), what it is required for, an open soft requirement, a circle. A screen
  reader reads it as it is.

**List** shows one group per project, the paths without a project after them, and the paths of a circle of
requirements last, in a dashed red group that says to resolve it in the files. Each path shows

- its stage, a symbol and a word: `✓ finished`, `◐ running`, `🔒 waiting on <title>` (an open **hard** requirement, also
  one of its project), `○ not started`, `‖ paused`;
- a `!` when a **soft** requirement is still open (a hint only: the path keeps its stage);
- its progress (`18 of 40`);
- **Needs**: each requirement with `hard`/`soft` and `met`/`open`; one of an area this phone may not see is said as
  `not released`, never named, one that names nothing or is broken as `unknown requirement`, a project as
  `Project: <title>`;
- **Required for**: the paths that build on it.

In the list a tap opens the path; its back button returns to the map. **Hide finished** hides the finished paths (in
both, with their arrows) and is kept on this phone. The map only reads: requirements are set in the files on the PC. Every stage and every "met" is the
engine's; the page computes none of them. A hub that does not send them to a phone yet lists the paths without them
and says so (the map then draws the boxes without arrows). The PC (tasks-desktop, **Competence map**) draws the same
map with frames per project; the phone only reads.

## 10. The task calendar

The menu, **Tasks** › **Task calendar**, places every task of the shown areas on the day of a date it carries: **Date** chooses
made, finished, due, start, changed or reminder, **Period** a day, a week (Monday to Sunday) or a month, and **Back**,
**Today** and **Next** move through the periods. Each day with a task is a list: open tasks first (○, a tap opens the
task, back returns to the calendar as it was), then the finished ones (✓, read only). Tasks without the chosen date
are counted under the list. **Show finished** hides or shows the finished ones.

The finished tasks are read from the PC each time, so offline only the open ones of the kept list stand there, and a
sentence says so; a PC whose hub does not give the finished tasks to a phone yet says that instead. When the hub read
only the newest finished tasks (a very large vault), a sentence says that older ones are missing. The calendar is a
part of the page loaded on its own: the list fetches it in the background, so once the list was open with the PC
reachable, the calendar opens offline too.

## 11. The working order

The menu, **Tasks** › **Working order**, shows the open tasks of one area in the order they are due to be worked on, each with the
reason of its place in the words of tasks.nvim (always English). **Area** chooses the area, **First** what goes first:
the most important tasks, or quick wins. Under the list stand the tasks that cannot be started yet, with the reason; a
task it waits for in an area that stays on the PC is not named. A tap opens the task, back returns to the order.

The order is reckoned on the PC. Without it the page shows the order as last read on this phone and says from when it
is (at most 14 days old); an area never read has none, and nothing is moved.

**Change the order** (with the PC there, in "the most important", at the level *change*) puts buttons under each task:
one up, one down, **To the top**, and a grip to drag it by. **Undo** puts the last move back. If the PC changed the order
meanwhile, nothing is moved and the page shows what the PC has. A move that writes more than five files asks first. Undo
restores the place; numbers the move gave to other tasks stay.

## 12. Decisions of AI sessions

The menu, **Tasks** › **Decide**, shows what AI sessions decided by themselves and nobody has looked at, one at a time, the
important ones first: the question, what the session did, and under **Why** its reason. **Fits** confirms it.
**Something else** lists the options; picking another one undoes nothing, it leaves a follow-up task or a note on the PC.
Where the PC takes it, a sentence of your own can be sent below the options. **Later** writes nothing, and so does
leaving the view. An answered one can be changed under **Answered**. The way to the view is there only while the PC can be
reached and gives the phone the decisions; answering needs the level *change*.

## 13. Work time

The menu, **Office** › **Clock**, has two parts. Under **Now**, **Work from now** begins an entry of the chosen area at the time of the press;
the time that runs then stands there large, and **End now** ends it. Under **Today** are the times of the day and what they come to together (a time two
entries share counts once; areas that stay on the PC are not in it). The entry is in the
work time of the PC like one made there.

Without the PC a press counts all the same: it waits with its time under **Waiting** and arrives with that time, not with
the time it was sent. Beginning and end may both be pressed on the way. Work begun on the PC can be ended without a
connection too, if this view was opened while it ran; if the day was changed on the PC meanwhile, the end stays under
**Waiting** as a conflict and is entered on the PC. Work that ran past midnight is ended on the PC.

The phone sees the times of the entries of the type work in the released areas, nothing else of them: no title, tag or
note. Beginning needs the level *create*, ending *change*.

## 14. Calendars of other programs

A calendar added on the PC under *Other calendars* (Outlook, for example) is shown on the phone once **On paired phones** is
switched on for it there. Its events then stand in the day of the meetings by their time, in a dashed frame with the name
of their calendar, for today and the next 13 days. A tap shows the time and the link; nothing of them can be changed here.
The phone sends no notice for them: the program they belong to reminds you.

Without the PC the day shows the events as last read, with the time of that reading, for at most 14 days. They are read
when the day of the meetings is opened. Switched off on the PC, a calendar goes from the phone the next time the day is
opened with the PC in reach; disconnecting the phone deletes all of them.
