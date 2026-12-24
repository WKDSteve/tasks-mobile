// The service worker of tasks-mobile: keeps the page itself (HTML, script, style, icons), so the app opens offline.
// Nothing of the vault (PWA-02): the hub's routes (`/api/`, `/auth/`) are never answered from here and never stored.
// Network first, the kept file is the fallback; a file with its hash in the name never changes: cache first.
// This file is sent as it is written, comments too (tools/check-bundle-size.mjs): keep them short.

const CACHE = 'tasks-mobile-shell-v1';

/** `assets/<name>-<hash>.<ext>`. */
const HASHED = /\/assets\/[^/]+-[A-Za-z0-9_-]{8}\.[a-z0-9]+$/;

/** @param {URL} url */
function isShell(url) {
  const scope = new URL(self.registration.scope);
  if (url.origin !== scope.origin) return false;
  if (!url.pathname.startsWith(scope.pathname)) return false;
  return !/\/(api|auth)\//.test(url.pathname);
}

// A new worker waits until the app is opened again, or the person reloads for the new version ('take',
// src/lib/update.ts): never under a running page (PWA-04).
self.addEventListener('message', (event) => {
  if (event.data === 'take') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Notices of the hub (Web Push): the kind and at most an id, never a title or text (PWA-06). Anything else that arrives
// is not shown. Same checks as `readNotice` in `src/lib/push.ts`.
const KINDS = ['remind', 'decision', 'meeting', 'meeting_end', 'milestone'];
// The kinds whose id is a meeting.
const MEETING_KINDS = ['meeting', 'meeting_end'];
const TASK_ID = /^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/;
const WORDS = {
  de: {
    remind: 'Eine Erinnerung ist fällig.',
    // the hub's notice of the day (tasks-desktop b171dff): no id, the page opens on Today
    remind_day: 'Heute sind Erinnerungen fällig.',
    decision: 'Eine Task wartet auf deine Entscheidung.',
    meeting: 'Ein Meeting beginnt bald.',
    meeting_end: 'Ein Meeting ist vorbei: Ergebnis eintragen oder abschließen?',
    milestone: 'Ein Meilenstein ist erreicht. Glückwunsch!',
  },
  en: {
    remind: 'A reminder is due.',
    remind_day: 'Reminders are due today.',
    decision: 'A task waits for your decision.',
    meeting: 'A meeting begins soon.',
    meeting_end: 'A meeting has ended: enter the result or finish it?',
    milestone: 'A milestone is reached. Congratulations!',
  },
};

/** @param {unknown} data */
function readNotice(data) {
  if (typeof data !== 'object' || data === null) return null;
  const kind = /** @type {{kind?: unknown}} */ (data).kind;
  const id = /** @type {{id?: unknown}} */ (data).id;
  if (typeof kind !== 'string' || !KINDS.includes(kind)) return null;
  if (id !== null && id !== undefined) {
    if (typeof id !== 'string' || id.length > 200 || !TASK_ID.test(id) || id.split('/').includes('..')) return null;
  }
  return { kind, id: typeof id === 'string' ? id : null };
}

self.addEventListener('push', (event) => {
  let data = null;
  try {
    data = event.data ? event.data.json() : null;
  } catch {
    data = null;
  }
  const notice = readNotice(data);
  if (!notice) return;
  const lang = (self.navigator.language || 'en').toLowerCase().startsWith('de') ? 'de' : 'en';
  event.waitUntil(
    self.registration.showNotification('tasks', {
      body: WORDS[lang][notice.kind === 'remind' && notice.id === null ? 'remind_day' : notice.kind],
      icon: new URL('icons/icon-192.png', self.registration.scope).href,
      badge: new URL('icons/icon-monochrome-192.png', self.registration.scope).href,
      // One notice per task and kind: a second one replaces the first.
      tag: `${notice.kind}:${notice.id ?? ''}`,
      data: { id: notice.id, kind: notice.kind },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  // Read again like a notice that arrives: a kind of this app and the id of a task or meeting, nothing else.
  const notice = readNotice({ kind: KINDS.includes(data.kind) ? data.kind : KINDS[0], id: data.id });
  const id = notice?.id ?? null;
  const meeting = notice !== null && MEETING_KINDS.includes(notice.kind);
  // A milestone (`<area>/ROADMAP/milestones/<slug>.md`): a tap opens it with its congratulation.
  const milestone = notice !== null && notice.kind === 'milestone';
  const param = meeting ? 'meeting' : milestone ? 'milestone' : 'task';
  const target = new URL(self.registration.scope);
  if (id !== null) target.searchParams.set(param, id);
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const open = list.find((c) => c.url.startsWith(self.registration.scope));
      if (open) {
        if (id !== null) open.postMessage(meeting ? { meeting: id } : milestone ? { milestone: id } : { open: id });
        return open.focus();
      }
      return self.clients.openWindow(target.href);
    }),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  // `no-store` is the page's look for a newer version: kept, it would open offline without its scripts.
  if (request.method !== 'GET' || request.cache === 'no-store') return;
  const url = new URL(request.url);
  if (!isShell(url)) return;
  // The share target opens the page with the shared text in the query: the page is the same, the query is not kept.
  const key = new Request(url.origin + url.pathname);
  if (HASHED.test(url.pathname)) {
    event.respondWith(
      caches.match(key).then(
        (hit) =>
          hit ??
          fetch(request).then((response) => {
            if (response.ok && response.type === 'basic') {
              const copy = response.clone();
              caches.open(CACHE).then((cache) => cache.put(key, copy));
            }
            return response;
          }),
      ),
    );
    return;
  }
  event.respondWith(
    fetch(request, { cache: 'no-store' })
      .then((response) => {
        if (response.ok && response.type === 'basic') {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(key, copy));
        }
        return response;
      })
      .catch(() => caches.match(key).then((hit) => hit ?? Response.error())),
  );
});
