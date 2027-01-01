import { readFileSync, readdirSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { test as base, type Page } from '@playwright/test';
import { PERMISSIONS, POLICY } from '../tools/csp.mjs';
import { expect, fakeHub, open, openArea } from './fixtures';

// "A new version is there": a hub that is updated while the page is open. The server of this file serves the built page
// and, from `update()` on, a newer one: its script has another name, its worker other bytes, and the script and the
// parts of the old page are gone (404), as after an update of the hub. The service worker is the real one.

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

class Hub {
  newer = false;
  down = false;
  /** The page itself still comes in its old version, only the look at it says there is a newer one. */
  stuck = false;
  /** The look at the page is answered only once this is done (`hold`). */
  private held: Promise<void> = Promise.resolve();
  /** How often the page asked for a newer version since it was loaded. */
  looks = 0;
  private server: Server;
  constructor() {
    this.server = createServer((request, response) => {
      if (this.down) {
        request.socket.destroy();
        return;
      }
      let path = new URL(request.url ?? '/', 'http://x').pathname;
      const asked = path;
      if (path === '/index.html') this.looks += 1;
      if (path === '/') {
        this.looks = 0;
        path = '/index.html';
      }
      const headers = { 'Content-Security-Policy': POLICY, 'Permissions-Policy': PERMISSIONS, 'Cache-Control': 'no-store', 'Content-Type': TYPES[extname(path)] ?? 'application/octet-stream' };
      try {
        const body = this.stuck && asked !== '/index.html' ? readFileSync(join('dist-fake', path)) : this.file(path);
        void (asked === '/index.html' ? this.held : Promise.resolve()).then(() => response.writeHead(200, headers).end(body));
      } catch {
        response.writeHead(404, headers).end();
      }
    });
  }
  /** The newer page: every built file has another name (`_N` at the end of its hash), in all that names it. */
  private file(path: string): Buffer | string {
    const read = (p: string) => readFileSync(join('dist-fake', p));
    if (!this.newer) return read(path);
    const old = readdirSync('dist-fake/assets');
    const renamed = (name: string) => name.replace(/..(\.\w+)$/, '_N$1');
    if (path === '/sw.js') return `${read(path).toString('utf8')}\n// newer\n`;
    if (path.startsWith('/assets/')) {
      const name = old.find((n) => path === `/assets/${renamed(n)}`);
      if (!name) throw new Error('gone');
      path = `/assets/${name}`;
    }
    if (!/\.(html|js)$/.test(path)) return read(path);
    return old.reduce((text, name) => text.replaceAll(name, renamed(name)), read(path).toString('utf8'));
  }
  /** Looks at the page wait for their answer from here on, until the returned function is called. */
  hold(): () => void {
    let answer = (): void => {};
    this.held = new Promise((done) => (answer = done));
    return answer;
  }
  async start(): Promise<string> {
    await new Promise<void>((done) => this.server.listen(0, '127.0.0.1', done));
    return `http://127.0.0.1:${(this.server.address() as AddressInfo).port}/`;
  }
  stop(): void {
    this.server.closeAllConnections();
    this.server.close();
  }
}

const test = base.extend<{ hub: Hub; url: string; problems: string[] }>({
  hub: async ({}, use) => {
    const hub = new Hub();
    await use(hub);
    hub.stop();
  },
  url: async ({ hub }, use) => use(await hub.start()),
  problems: async ({ page }, use) => {
    const problems: string[] = [];
    page.on('console', (m) => {
      if (m.type() === 'error' || m.type() === 'warning') problems.push(m.text());
    });
    page.on('pageerror', (e) => problems.push(e.message));
    await use(problems);
  },
});

/** The page is open, its worker runs it, and it has looked once (the same version: no notice). */
async function opened(page: Page, hub: Hub, url: string): Promise<void> {
  // Each page has looked before the next one is loaded: a look still on its way would count for the next.
  const looked = () => expect.poll(() => hub.looks).toBe(1);
  await page.clock.install();
  await open(page, url, 'start');
  await looked();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) await new Promise((done) => navigator.serviceWorker.addEventListener('controllerchange', done, { once: true }));
  });
  // From here on the page and its parts come through the worker. The parts loaded ahead are all there once this page has
  // the last of the list in App.svelte: none is fetched from here on. What is kept does not say so, the first page may
  // have put it there while this one still fetches a part that came before the worker did.
  let last = new Set<string>();
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) last = new Set();
  });
  page.on('requestfinished', (request) => {
    const part = /\/assets\/QueueLeft-[^/]*\.(js|css)$/.exec(request.url());
    if (part) last.add(part[1]!);
  });
  await open(page, url, 'start');
  await looked();
  await expect(page.getByTestId('update')).toBeEmpty();
  await expect.poll(() => last.size).toBe(2);
}

/** The person comes back to the app after a while. */
async function backToFront(page: Page): Promise<void> {
  await page.clock.fastForward(61_000);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
}

const script = (page: Page) => page.locator('script[src]').first().getAttribute('src');

test('says that a new version is there and reloads only on the button; what is typed stays', async ({ page, hub, url, problems }, info) => {
  await opened(page, hub, url);
  // A new task half filled in; a new contact half filled in follows below.
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await page.getByLabel('Title').fill('Half a thought');
  hub.newer = true;
  const before = await script(page);
  await backToFront(page);
  const notice = page.getByTestId('update');
  await expect(notice).toContainText('A new version of the app is there.');
  // Its own word: "Reload" is the button that reads the data again.
  await expect(notice.getByRole('button', { name: 'Update', exact: true })).toBeVisible();
  // The first time it also says that the app can do it by itself.
  await expect(page.getByTestId('update-hint')).toContainText('Update automatically');
  // Nothing reloads by itself, however long it stays.
  await page.clock.fastForward(3_600_000);
  expect(await script(page)).toBe(before);
  await expect(page.getByLabel('Title')).toHaveValue('Half a thought');

  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await page.screenshot({ path: info.outputPath(`update-${scheme}.png`) });
  }

  await page.getByRole('button', { name: 'Today', exact: true }).click();
  await page.getByTestId('open-contacts').click();
  await page.getByTestId('contact-new').click();
  await page.getByTestId('contact-field-name').fill('Cora Roth');

  // The new worker is installed and waits: it does not take over under the open page.
  const waiting = () => page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.waiting?.state ?? null);
  await expect.poll(waiting).toBe('installed');

  await page.getByTestId('update-reload').click();
  await expect.poll(() => script(page)).toMatch(/_N\.js$/);
  await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'live');
  await expect(notice).toBeEmpty();
  // The new worker took over with the reload, and none is left waiting.
  expect(await waiting()).toBeNull();

  // (the contacts were open: the area is still Office)
  await openArea(page, 'tasks');
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await expect(page.getByLabel('Title')).toHaveValue('Half a thought');
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  await page.getByTestId('open-contacts').click();
  await page.getByTestId('contact-new').click();
  await expect(page.getByTestId('contact-field-name')).toHaveValue('Cora Roth');
  expect(problems).toEqual([]);
});

test('an entry that waits is still there after the reload and is sent', async ({ page, hub, url, problems }) => {
  await opened(page, hub, url);
  hub.newer = true;
  await backToFront(page);
  await expect(page.getByTestId('update-reload')).toBeVisible();
  await fakeHub(page, { offline: true });
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await page.getByLabel('Title').fill('Waits for the PC');
  await page.getByRole('button', { name: 'Create' }).click();
  await expect(page.getByTestId('queue-count')).toHaveText('1');
  await page.getByTestId('update-reload').click();
  await expect.poll(() => script(page)).toMatch(/_N\.js$/);
  // The synthetic hub starts anew with the page: the task is there only because the entry outlived the reload.
  await page.getByRole('button', { name: 'List', exact: true }).click();
  await expect(page.getByText('Waits for the PC')).toBeVisible();
  expect(problems).toEqual([]);
});

test('"Later" hides it until the app comes back; the look keeps no half new page, so the old one still opens offline', async ({ page, hub, url }) => {
  await opened(page, hub, url);
  hub.newer = true;
  await backToFront(page);
  await page.getByTestId('update-later').click();
  await expect(page.getByTestId('update')).toBeEmpty();
  await backToFront(page);
  await expect(page.getByTestId('update-reload')).toBeVisible();
  await expect(page.getByTestId('update-hint')).toHaveCount(0); // said once, answered with "Later"

  const before = await script(page);
  hub.down = true;
  await page.reload();
  await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'live'); // the synthetic hub is in the page
  expect(await script(page)).toBe(before);
  await expect(page.getByTestId('update')).toBeEmpty();
});

test('a screen whose file the hub no longer has: the sentence, and the notice of the new version', async ({ page, hub, url, problems }) => {
  await opened(page, hub, url);
  hub.newer = true;
  await openArea(page, 'learn');
  await page.getByTestId('learn-pathmap').click();
  await expect(page.getByTestId('screen-load-failed')).toBeVisible();
  await expect(page.getByTestId('update')).toContainText('A new version of the app is there.');
  await page.getByTestId('update-reload').click();
  await expect.poll(() => script(page)).toMatch(/_N\.js$/);
  for (const p of problems) expect(p).toMatch(/Failed to load resource|dynamically imported module/);
});

test('a screen that could not be loaded without the hub: the notice comes as soon as the hub answers again', async ({ page, hub, url }) => {
  await opened(page, hub, url);
  hub.newer = true;
  await openArea(page, 'learn');
  await expect(page.getByTestId('learn-pathmap')).toBeVisible();
  await fakeHub(page, { offline: true });
  await page.getByRole('button', { name: 'Reload', exact: true }).click();
  await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'offline');
  await page.getByTestId('learn-pathmap').click();
  await expect(page.getByTestId('screen-load-failed')).toBeVisible();
  await expect(page.getByTestId('update')).toBeEmpty();
  await fakeHub(page, { offline: false });
  await page.getByRole('button', { name: 'Reload', exact: true }).click();
  await expect(page.getByTestId('update')).toContainText('A new version of the app is there.');
});

test('says first when a typed text would be lost, and reloads at the second tap', async ({ page, hub, url }) => {
  await opened(page, hub, url);
  await page.getByTestId('today-due').locator('[data-id="garden/water-the-plants"]').click();
  await page.locator('#remind-day').fill('2027-01-05');
  hub.newer = true;
  await backToFront(page);
  await page.locator('#remind-day').fill('2027-01-06');
  await page.getByTestId('update-reload').click();
  await expect(page.getByTestId('update')).toContainText('would be lost');
  await expect(page.getByTestId('update-reload')).toHaveText('Update anyway');
  expect(await script(page)).not.toMatch(/_N\.js$/);
  await page.getByTestId('update-reload').click();
  await expect.poll(() => script(page)).toMatch(/_N\.js$/);
});

/** The choice under Waiting, then back to Today. */
async function chooseAuto(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Waiting', exact: true }).click();
  await page.getByLabel('Update automatically').check();
  await page.getByRole('button', { name: 'Today', exact: true }).click();
}

/** The person leaves the app: the page is hidden. */
async function leave(page: Page): Promise<void> {
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
}

test('the choice "Update automatically" is off at first, is kept, and passes axe', async ({ page, hub, url }, info) => {
  await opened(page, hub, url);
  await page.getByRole('button', { name: 'Waiting', exact: true }).click();
  const box = page.getByLabel('Update automatically');
  await expect(box).not.toBeChecked();
  await box.check();
  await page.reload();
  await page.getByRole('button', { name: 'Waiting', exact: true }).click();
  await expect(box).toBeChecked();
  await box.scrollIntoViewIfNeeded();
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await page.screenshot({ path: info.outputPath(`auto-${scheme}.png`) });
  }
  await box.uncheck();
  await page.reload();
  await page.getByRole('button', { name: 'Waiting', exact: true }).click();
  await expect(box).not.toBeChecked();
});

test('with the choice a new version is taken also when it is found while the page asks for the hub again', async ({ page, hub, url }) => {
  await opened(page, hub, url);
  await chooseAuto(page);
  hub.newer = true;
  const answer = hub.hold();
  await backToFront(page);
  await expect.poll(() => hub.looks).toBe(2);
  // a hub over the network, asked again before the look at the page is answered
  await page.evaluate(() => {
    const fake = (window as unknown as { __fakeHub: { vault: () => Promise<unknown> } }).__fakeHub;
    const vault = fake.vault.bind(fake);
    fake.vault = async () => {
      await new Promise((done) => setTimeout(done, 1500));
      return vault();
    };
    window.dispatchEvent(new Event('online'));
  });
  await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'checking');
  answer();
  await expect.poll(() => script(page)).toMatch(/_N\.js$/);
  await expect(page.getByTestId('update-taken')).toHaveText('The app has updated itself.');
});

test('with the choice the app takes a new version by itself when it is opened again, and says so once', async ({ page, hub, url, problems }, info) => {
  await opened(page, hub, url);
  await chooseAuto(page);
  hub.newer = true;
  await backToFront(page);
  await expect.poll(() => script(page)).toMatch(/_N\.js$/);
  await expect(page.getByTestId('update-taken')).toHaveText('The app has updated itself.');
  await page.screenshot({ path: info.outputPath('auto-taken.png') });
  await page.getByRole('button', { name: 'OK', exact: true }).click();
  await expect(page.getByTestId('update')).toBeEmpty();
  await page.reload();
  await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'live');
  await expect.poll(() => hub.looks).toBe(1);
  await expect(page.getByTestId('update')).toBeEmpty();
  expect(problems).toEqual([]);
});

test('with the choice nothing is taken in the middle of something: not on another view, not over a typed text; leaving Today does it', async ({ page, hub, url }) => {
  await opened(page, hub, url);
  await chooseAuto(page);
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await page.getByLabel('Title').fill('Half a thought');
  hub.newer = true;
  const before = await script(page);
  await backToFront(page);
  await expect(page.getByTestId('update-reload')).toBeVisible();
  // On Today, but the new task is half filled in.
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  await leave(page);
  await page.clock.fastForward(5_000);
  expect(await script(page)).toBe(before);
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await page.getByLabel('Title').fill('');
  // Nothing is typed any more, but this is not Today.
  await leave(page);
  await page.clock.fastForward(5_000);
  expect(await script(page)).toBe(before);
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  // A tap does not reload; leaving the app does.
  await page.clock.fastForward(5_000);
  expect(await script(page)).toBe(before);
  await leave(page);
  await expect.poll(() => script(page)).toMatch(/_N\.js$/);
});

test('with the choice a tap before the answer of the hub keeps the page: the bar asks', async ({ page, hub, url }) => {
  await opened(page, hub, url);
  await chooseAuto(page);
  hub.newer = true;
  const answer = hub.hold();
  const before = await script(page);
  await backToFront(page);
  // The hub was asked, and does not answer before the tap.
  await expect.poll(() => hub.looks).toBe(2);
  await page.getByRole('heading', { level: 1 }).click();
  answer();
  await expect(page.getByTestId('update-reload')).toBeVisible();
  await page.clock.fastForward(5_000);
  expect(await script(page)).toBe(before);
});

test('with the choice a text begun while the new worker takes over is not lost', async ({ page, hub, url }) => {
  await opened(page, hub, url);
  await chooseAuto(page);
  // A worker that waits and takes its time: the page asks it, and goes on after a while without its answer.
  await page.evaluate(() => {
    const slow = { waiting: { postMessage: () => document.body.setAttribute('data-asked', '') }, update: () => Promise.resolve() };
    Object.defineProperty(navigator.serviceWorker, 'getRegistration', { value: () => Promise.resolve(slow) });
  });
  hub.newer = true;
  const before = await script(page);
  await backToFront(page);
  await expect(page.locator('body[data-asked]')).toBeAttached();
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await page.getByLabel('Title').fill('Half a thought');
  await page.clock.fastForward(5_000);
  await expect(page.getByTestId('update-reload')).toBeEnabled();
  expect(await script(page)).toBe(before);
  await expect(page.getByLabel('Title')).toHaveValue('Half a thought');
});

test('a new version that does not arrive is tried once by itself, then the bar asks', async ({ page, hub, url }) => {
  await opened(page, hub, url);
  await chooseAuto(page);
  hub.newer = true;
  hub.stuck = true;
  let loads = 0;
  page.on('load', () => (loads += 1));
  await backToFront(page);
  await expect.poll(() => loads).toBe(1);
  await expect(page.getByTestId('update-reload')).toBeVisible();
  await backToFront(page);
  await page.clock.fastForward(5_000);
  await expect(page.getByTestId('update-reload')).toBeVisible();
  expect(loads).toBe(1);
});
