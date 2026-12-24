// The service worker (`public/sw.js`) is a plain script of the browser; it runs here in a sandbox with a fake `self`.
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { PUSH_KINDS } from '../src/lib/push';

/** The service worker in a sandbox: its listeners, and what it showed and opened. */
function worker(lang = 'de-AT', clients: { url: string; posted: unknown[]; focused: boolean }[] = []) {
  const listeners = new Map<string, (event: unknown) => void>();
  const shown: { title: string; options: Record<string, unknown> }[] = [];
  const opened: string[] = [];
  const self = {
    navigator: { language: lang },
    registration: {
      scope: 'https://pc.example.ts.net/m/',
      showNotification: async (title: string, options: Record<string, unknown>) => {
        shown.push({ title, options });
      },
    },
    clients: {
      claim: async () => {},
      matchAll: async () =>
        clients.map((c) => ({
          url: c.url,
          postMessage: (m: unknown) => c.posted.push(m),
          focus: async () => {
            c.focused = true;
          },
        })),
      openWindow: async (url: string) => {
        opened.push(url);
      },
    },
    addEventListener: (type: string, run: (event: unknown) => void) => listeners.set(type, run),
    skipWaiting: () => {},
  };
  runInNewContext(readFileSync('public/sw.js', 'utf8'), { self, URL, caches: {}, fetch, Request, Response });
  const waits: Promise<unknown>[] = [];
  const fire = async (type: string, event: Record<string, unknown>) => {
    listeners.get(type)!({ ...event, waitUntil: (p: Promise<unknown>) => waits.push(p) });
    await Promise.all(waits);
  };
  return { fire, shown, opened };
}

const pushEvent = (data: unknown) => ({ data: { json: () => (typeof data === 'string' ? JSON.parse(data) : data) } });

describe('the service worker shows a notice', () => {
  it('names only the kind, never a title of a task; one notice per task and kind', async () => {
    const w = worker();
    await w.fire('push', pushEvent({ kind: 'remind', id: 'garden/water-the-plants' }));
    expect(w.shown).toHaveLength(1);
    expect(w.shown[0]!.title).toBe('tasks');
    expect(w.shown[0]!.options).toMatchObject({ body: 'Eine Erinnerung ist fällig.', tag: 'remind:garden/water-the-plants', data: { id: 'garden/water-the-plants' } });
    const en = worker('en-GB');
    await en.fire('push', pushEvent({ kind: 'decision', id: null }));
    expect(en.shown[0]!.options['body']).toBe('A task waits for your decision.');
    // the notice of the day names no task: the reminders of today, plural
    const day = worker();
    await day.fire('push', pushEvent({ kind: 'remind', id: null }));
    expect(day.shown[0]!.options).toMatchObject({ body: 'Heute sind Erinnerungen fällig.', tag: 'remind:', data: { id: null } });
  });

  it('shows nothing for a notice that is not of this app', async () => {
    const w = worker();
    for (const bad of [{ kind: 'ci_red', id: null }, { kind: 'remind', id: '../../etc' }, { title: 'Secret' }, null])
      await w.fire('push', pushEvent(bad));
    await w.fire('push', { data: { json: () => { throw new SyntaxError('x'); } } });
    await w.fire('push', { data: null });
    expect(w.shown).toEqual([]);
  });

  it('a tap opens the page on the task, or tells an open page to show it', async () => {
    const w = worker();
    const close = { closed: false };
    const notification = (id: unknown) => ({ data: { id }, close: () => (close.closed = true) });
    await w.fire('notificationclick', { notification: notification('garden/water-the-plants') });
    expect(close.closed).toBe(true);
    expect(w.opened).toEqual(['https://pc.example.ts.net/m/?task=garden%2Fwater-the-plants']);
    const page = { url: 'https://pc.example.ts.net/m/', posted: [] as unknown[], focused: false };
    const open = worker('de', [page]);
    await open.fire('notificationclick', { notification: notification('garden/water-the-plants') });
    expect(page).toMatchObject({ posted: [{ open: 'garden/water-the-plants' }], focused: true });
    // A bad id opens the page without a task.
    const bad = worker();
    await bad.fire('notificationclick', { notification: notification('../x') });
    expect(bad.opened).toEqual(['https://pc.example.ts.net/m/']);
  });

  it('a notice of a meeting names only its kind, and a tap opens the meeting, not a task', async () => {
    const w = worker();
    await w.fire('push', pushEvent({ kind: 'meeting', id: 'garden/zaun-besprechen' }));
    await w.fire('push', pushEvent({ kind: 'meeting_end', id: 'garden/zaun-besprechen' }));
    expect(w.shown.map((s) => s.options['body'])).toEqual(['Ein Meeting beginnt bald.', 'Ein Meeting ist vorbei: Ergebnis eintragen oder abschließen?']);
    expect(w.shown[0]!.options).toMatchObject({ tag: 'meeting:garden/zaun-besprechen', data: { id: 'garden/zaun-besprechen', kind: 'meeting' } });
    const en = worker('en-US');
    await en.fire('push', pushEvent({ kind: 'meeting', id: 'garden/zaun-besprechen' }));
    expect(en.shown[0]!.options['body']).toBe('A meeting begins soon.');
    const notification = (kind: unknown, id: unknown) => ({ data: { kind, id }, close: () => {} });
    await w.fire('notificationclick', { notification: notification('meeting_end', 'garden/zaun-besprechen') });
    expect(w.opened).toEqual(['https://pc.example.ts.net/m/?meeting=garden%2Fzaun-besprechen']);
    const page = { url: 'https://pc.example.ts.net/m/', posted: [] as unknown[], focused: false };
    const open = worker('de', [page]);
    await open.fire('notificationclick', { notification: notification('meeting', 'garden/zaun-besprechen') });
    expect(page).toMatchObject({ posted: [{ meeting: 'garden/zaun-besprechen' }], focused: true });
    // A kind the worker does not know opens as a task (the id is checked the same), never as something else.
    const odd = worker();
    await odd.fire('notificationclick', { notification: notification('ci_red', 'garden/x') });
    expect(odd.opened).toEqual(['https://pc.example.ts.net/m/?task=garden%2Fx']);
  });

  it('a milestone reached names only its kind, and a tap opens the milestone', async () => {
    const w = worker();
    await w.fire('push', pushEvent({ kind: 'milestone', id: 'garden/release-1' }));
    expect(w.shown[0]!.options).toMatchObject({ body: 'Ein Meilenstein ist erreicht. Glückwunsch!', tag: 'milestone:garden/release-1', data: { id: 'garden/release-1', kind: 'milestone' } });
    const en = worker('en-US');
    await en.fire('push', pushEvent({ kind: 'milestone', id: 'garden/release-1' }));
    expect(en.shown[0]!.options['body']).toBe('A milestone is reached. Congratulations!');
    const notification = { data: { kind: 'milestone', id: 'garden/release-1' }, close: () => {} };
    await w.fire('notificationclick', { notification });
    expect(w.opened).toEqual(['https://pc.example.ts.net/m/?milestone=garden%2Frelease-1']);
    const page = { url: 'https://pc.example.ts.net/m/', posted: [] as unknown[], focused: false };
    const open = worker('de', [page]);
    await open.fire('notificationclick', { notification });
    expect(page).toMatchObject({ posted: [{ milestone: 'garden/release-1' }], focused: true });
  });

  it('the worker knows the same kinds as the page', () => {
    expect(readFileSync('public/sw.js', 'utf8')).toContain(`const KINDS = [${PUSH_KINDS.map((k) => `'${k}'`).join(', ')}];`);
  });
});

/** The worker with a cache and a network of its own, to see what a `fetch` event answers from where. */
function shellWorker() {
  const listeners = new Map<string, (event: unknown) => void>();
  const kept = new Map<string, Response>();
  const network: string[] = [];
  const caches = {
    match: async (req: Request) => kept.get(req.url)?.clone(),
    open: async () => ({
      put: async (req: Request, res: Response) => void kept.set(req.url, res),
    }),
  };
  const fetched = async (req: Request) => {
    network.push(new URL(req.url).pathname);
    const response = new Response('from the network');
    // A made-up response has the type `default`; the worker keeps only what came from its own origin (`basic`).
    Object.defineProperty(response, 'type', { value: 'basic' });
    return response;
  };
  const self = {
    navigator: { language: 'de' },
    registration: { scope: 'https://pc.example.ts.net/m/' },
    addEventListener: (type: string, run: (event: unknown) => void) => listeners.set(type, run),
    skipWaiting: () => {},
  };
  runInNewContext(readFileSync('public/sw.js', 'utf8'), { self, URL, caches, fetch: fetched, Request, Response });
  const get = async (path: string): Promise<{ text: string }> => {
    const request = new Request(`https://pc.example.ts.net${path}`);
    let answer: Promise<Response> | undefined;
    listeners.get('fetch')!({ request, respondWith: (p: Promise<Response>) => (answer = p) });
    const response = await answer!;
    // The copy is stored after the answer went out: let it settle.
    await new Promise((resolve) => setTimeout(resolve, 0));
    return { text: await response.text() };
  };
  return { get, network, kept };
}

describe('the service worker answers files of the page', () => {
  it('takes a file with a hash in its name from the cache once it is kept, and asks the network only the first time', async () => {
    const w = shellWorker();
    await w.get('/m/assets/index-D3f9kQ2x.js');
    await w.get('/m/assets/index-D3f9kQ2x.js');
    await w.get('/m/assets/index-D3f9kQ2x.js');
    expect(w.network).toEqual(['/m/assets/index-D3f9kQ2x.js']);
  });

  it('asks the network first for the page and for a file without a hash, as before', async () => {
    const w = shellWorker();
    await w.get('/m/');
    await w.get('/m/');
    await w.get('/m/icon-192.png');
    await w.get('/m/icon-192.png');
    expect(w.network).toEqual(['/m/', '/m/', '/m/icon-192.png', '/m/icon-192.png']);
  });
});

describe('a new service worker (PWA-04)', () => {
  /** The worker with a `skipWaiting` that is counted, and what it answers. */
  function fresh() {
    const listeners = new Map<string, (event: unknown) => void>();
    const seen = { skipped: 0 };
    const self = {
      navigator: { language: 'de' },
      registration: { scope: 'https://pc.example.ts.net/m/' },
      addEventListener: (type: string, run: (event: unknown) => void) => listeners.set(type, run),
      skipWaiting: () => (seen.skipped += 1),
    };
    runInNewContext(readFileSync('public/sw.js', 'utf8'), { self, URL, caches: {}, fetch, Request, Response });
    return { seen, fire: (type: string, event: unknown) => listeners.get(type)?.(event) };
  }

  it('waits after its install and takes over only when the page says so', () => {
    const w = fresh();
    w.fire('install', {});
    expect(w.seen.skipped).toBe(0);
    w.fire('message', { data: { open: 'garden/x' } });
    expect(w.seen.skipped).toBe(0);
    w.fire('message', { data: 'take' });
    expect(w.seen.skipped).toBe(1);
  });

  it('lets the look for a newer version pass: it neither answers nor keeps it', () => {
    const w = fresh();
    let answered = false;
    const request = new Request('https://pc.example.ts.net/m/index.html', { cache: 'no-store' });
    w.fire('fetch', { request, respondWith: () => (answered = true) });
    expect(answered).toBe(false);
  });
});
