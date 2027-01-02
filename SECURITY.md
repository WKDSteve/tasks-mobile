# Security of tasks-mobile

What the page protects, how, and what it does not protect. Rules: `rulesets/mobile` of rules-vault (IDs in brackets).

## The way to the vault

The hub of tasks-desktop binds `127.0.0.1` only and stays that way (MOB-01). The phone reaches it through a tunnel:
an SSH tunnel with the same port on both ends, so the phone's browser speaks to `http://127.0.0.1:PORT`, which is the
origin the hub allows; or Tailscale Serve, for which the hub is told the tailnet name (`TASKS_DESKTOP_TAILNET`) and
answers paired devices only ([docs/USAGE.md](docs/USAGE.md)).

## Device key and session (MOB-04, PWA-03)

- Pairing happens once, with the one-time code of `tasks-hub open` (`#pair=<code>`, in the fragment, taken out of the
  address at once; or pasted into the field). The page makes an ECDSA P-256 key pair that WebCrypto keeps
  non-extractable and sends the public half with the code and a name (`appkit-ui/device`, hub side `devices.rs` of
  appkit). It keeps the device id and the key pair in IndexedDB of its origin: a script of the page can sign with the
  key, nobody can read it out or copy it.
- Every start signs a challenge of the hub together with the origin and gets a fresh session; a hub that restarted is
  answered the same way, without the pairing screen. The session token lives in memory only, never in storage, a
  cookie, the address or a log.
- The PC revokes a device (control secret); the page then shows the pairing screen and says the device was
  disconnected. "Disconnect and delete the data" on the phone (under "Waiting", behind a question) is its way to sign
  out: the hub ends the session at once (`POST /api/session/logout`), and the key and the data on the phone go whether
  the hub answers or not. The PC keeps the device in its list until it is revoked there.
- A session has no idle limit: it ends with that sign-out, when the device is revoked, or when the hub restarts.
- A hub that does not know devices yet takes the code the old way (`/auth/exchange`): the session then ends with the
  page.
- Every request carries the token as a bearer header; no cookie, no cache, no referrer.

## A vault from GitHub (the Android app)

- The app asks `api.github.com` with a token the person makes for it (GitHub's page is prefilled for reading the
  contents of chosen repositories). The shell keeps the token, sealed by a key of the Android Keystore; the page gets
  it for a request and never stores it. The policy of the shell lets the page reach no other address.
- The classes come before the download: what `areas.json` does not release, and without that file what the person did
  not tick, is not fetched. An `areas.json` that cannot be read releases nothing. Every *Get from GitHub* judges them
  again; an area that is closed since is deleted from the phone.
- What speaks to GitHub and answers for the copy is a part of the shell (`vault/`, built in tasks-desktop). The page
  loads it from its own origin, and only while the phone is not paired. The copy lies unencrypted in the app's private
  storage, as the kept list does.
- Nothing is written to GitHub: the part has no such request, and refuses every write of the page.

## Data classes (MOB-02, MSEC-12)

- The page shows and keeps only areas whose class is `public` or `internal`. An area without a class, an unknown class
  word and `private` are left out (fail closed); a task that claims a shown area but whose id belongs to another one is
  dropped.
- The hub cuts what a paired device gets to those areas (tasks-desktop, `device_cut.rs`); the page drops the rest a
  second time.
- What is kept on the phone: the last list (shown areas only), the ids and titles of the released checklists (14 days),
  the working orders last read, of shown areas only (task ids, the engine's words for their place and why one waits; 14 days),
  the queue of writes with the files that wait, and the draft of the capture form (its text and files, until it is
  created or discarded), in IndexedDB of the page's origin; view choices in `localStorage`, and there the last short
  report read with the decisions of its time (14 days; gone as soon as the PC does not give the report any more), the work entries last read of a day (area and times), and the events last read
  of the calendars released on the PC (name of the calendar, day, times, title, `https` link; 14 days; replaced by every
  reading, gone when the PC gives none or takes the pairing back). What is kept
  is read back as untrusted and checked field by field (MSEC-13). "Disconnect and delete the data" removes the device
  key, the list, the checklist titles, the working orders, the short report, the work entries, the events of the released calendars, the queue with its files and the draft.
- The service worker keeps the page itself (HTML, script, style, icons), never a route of the hub (PWA-02).
- Notifications (Web Push from the hub): the message carries the kind (`remind`, `decision`, `meeting`, `meeting_end`,
  `milestone`) and at most the id of a task, meeting or milestone of a released area, never a title or text (PWA-06);
  the push service of the browser is somebody else's server. The worker shows only a fixed sentence per kind and drops
  anything else that arrives; a tap opens the page with `?task=<id>`, `?meeting=<id>` or `?milestone=<id>`, checked
  like any id and taken out of the address. Unpairing unsubscribes.

## Text from the vault and from other apps

- Text of a task is shown as text only, never as HTML; hidden characters (bidi controls, zero width) are shown as
  `⟦U+XXXX⟧` (MSEC-05). Links in a body are not made clickable.
- A share from another app only fills the form: controls and hidden characters are dropped, lengths are cut, a link
  is taken only as `http:`/`https:` without user info, and the parameters leave the address at once (MSEC-07).

## Writes

- One operation per request with its own `client_op_id`; a change carries the version it was made on (`if_match`).
  A conflict is shown, never overwritten (MOB-07).
- A write whose answer was lost is never sent again by itself (a second `new` would make a second task); the page
  asks (MOB-09).
- The level of a device (`read`, `create`, `change`, `trigger`; a new phone is at `change`) is set on the PC and held
  by the hub per request (MOB-03); the page only offers what the level allows. `trigger` is for one thing, asking the
  PC to run the test sheets of a task, and each such request is also signed by the phone.

## The page

- Served under the hub's policy: `default-src 'none'`, scripts and styles from the origin only, no inline, Trusted
  Types required. Under `/m/` only, the hub adds three things for this page (appkit's
  `GuardRules::with_installable_page`): `manifest-src 'self'`, `worker-src 'self'`, and the Trusted Types policy
  `tasks-mobile-worker`, which turns exactly one string into a script URL, the address of the service worker
  (`src/lib/worker.ts`). The desktop page keeps its policy. See [docs/HUB.md](docs/HUB.md).
- The browser tests run the page under exactly that policy and fail on any console error or warning (MTST-06).
- No tracking, no analytics, no third-party SDK, no request to any other host (MSEC-09).

## Reporting

Open an issue at https://github.com/WKDSteve/tasks-mobile/issues; for something that should not be public, say so in
the issue without details and ask for a private channel.
