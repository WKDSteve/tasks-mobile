import AxeBuilder from './axe';
import { expect, fakeHub, hubBackAndSend, open, test, go, taskPart, device } from './fixtures';

test('shows only the areas that may leave the PC, says it is a part, and keeps nothing else (MOB-02, MUI-06)', async ({ page }) => {
  await open(page);
  await expect(page.getByTestId('fake-badge')).toBeVisible();
  await expect(page.getByTestId('task-list').getByRole('button')).toHaveCount(8);
  await expect(page.getByTestId('partial')).toContainText('2 areas stay on the PC');
  const html = await page.content();
  expect(html).not.toContain('SECRET-MARKER');
  expect(html).not.toContain('UNCLASSIFIED-MARKER');
  // What the phone keeps (IndexedDB) holds none of it either.
  const kept = await page.evaluate(async () => {
    const read = (name: string, store: string, key: string) =>
      new Promise<string>((resolve) => {
        const req = indexedDB.open(name, 1);
        req.onupgradeneeded = () => req.result.createObjectStore(store);
        req.onsuccess = () => {
          const get = req.result.transaction(store, 'readonly').objectStore(store).get(key);
          get.onsuccess = () => resolve(JSON.stringify(get.result ?? null));
          get.onerror = () => resolve('error');
        };
      });
    return read('tasks-mobile-view', 'view', 'last');
  });
  expect(kept).toContain('garden/water-the-plants');
  expect(kept).not.toContain('SECRET-MARKER');
});

test('shows hidden characters as marks and foreign markup as text (MSEC-05)', async ({ page }) => {
  await open(page);
  await expect(page.getByText('⟦U+202E⟧txt.exe⟦U+202C⟧')).toBeVisible();
  await page.locator('[data-id="kitchen/hidden-characters"]').click();
  await expect(page.getByTestId('task-body')).toHaveText('<img src=x onerror=alert(1)> stays text.');
  await expect(page.locator('img')).toHaveCount(0);
});

test('a link with a script scheme in a body is not a link', async ({ page }) => {
  await open(page);
  await page.locator('[data-id="garden/water-the-plants"]').click();
  await expect(page.getByTestId('task-body')).toContainText('javascript:alert(1)');
  await expect(page.getByTestId('task-body').locator('a')).toHaveCount(0);
});

test('captures a task; the list shows it after the engine said yes', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await page.getByLabel('Title').fill('Buy seeds');
  await page.getByLabel('Area').selectOption('garden');
  await page.getByRole('button', { name: 'Create' }).click();
  await expect(page.getByTestId('notice')).toContainText('Buy seeds');
  await go(page, 'list');
  await expect(page.locator('[data-id="garden/buy-seeds"]')).toBeVisible();
});

test('names the problems of a capture and creates nothing', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await page.getByRole('button', { name: 'Create' }).click();
  await expect(page.getByTestId('problems')).toContainText('The title is missing.');
  // Opened anew, the form starts without the problems of the last try.
  await go(page, 'list');
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await expect(page.getByTestId('problems')).toHaveCount(0);
});

test('keeps a capture offline, then sends it (MOB-08)', async ({ page }) => {
  await open(page);
  await fakeHub(page, { offline: true });
  await page.getByRole('button', { name: 'Reload' }).click();
  await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'offline');
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await page.getByLabel('Title').fill('Call the plumber');
  await page.getByRole('button', { name: 'Create' }).click();
  await expect(page.getByTestId('queue-count')).toHaveText('1');
  await page.getByRole('button', { name: /^\d+ waiting$/ }).click();
  await hubBackAndSend(page);
  await expect(page.getByText('Nothing waits.')).toBeVisible();
  await go(page, 'list');
  await expect(page.locator('[data-id="garden/call-the-plumber"]')).toBeVisible();
});

test('a conflict is shown and nothing is overwritten', async ({ page }) => {
  await open(page);
  await page.locator('[data-id="garden/water-the-plants"]').click();
  await fakeHub(page, { touch: 'garden/water-the-plants' });
  await page.getByLabel('Status').selectOption('doing');
  await page.getByRole('button', { name: 'Set status' }).click();
  // Said on the task page itself, and the choice is back on what is true now.
  await expect(page.getByTestId('notice')).toContainText('Changed on the PC: nothing was overwritten');
  await expect(page.getByLabel('Status')).not.toHaveValue('doing');
  await page.getByRole('button', { name: /^\d+ waiting$/ }).click();
  await expect(page.getByTestId('queue').locator('li')).toHaveAttribute('data-state', 'conflict');
  await expect(page.getByText('Nothing was overwritten.')).toBeVisible();
  // The engine's words (versions by hash) only when asked for.
  await expect(page.getByText('the file changed since it was read')).toBeHidden();
  await page.getByText('Message of the engine').click();
  await expect(page.getByText('the file changed since it was read')).toBeVisible();
});

test('a detail that arrives late does not undo the status the user picked', async ({ page }) => {
  await open(page);
  await fakeHub(page, { holdTasks: true });
  await page.locator('[data-id="kitchen/fix-the-tap"]').click();
  await page.getByLabel('Status').selectOption('blocked');
  await fakeHub(page, { releaseTasks: true });
  await expect(page.getByTestId('task-body')).toBeVisible();
  await expect(page.getByLabel('Status')).toHaveValue('blocked');
  await expect(page.getByRole('button', { name: 'Set status' })).toBeEnabled();
});

test('finishing shows what it sets off and needs a yes (MUI-01)', async ({ page }) => {
  await open(page);
  await page.locator('[data-id="kitchen/fix-the-tap"]').click();
  await page.getByRole('button', { name: 'Finish …' }).click();
  await expect(page.getByTestId('done-preview')).toContainText('Frees 1 waiting tasks.');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByTestId('done-preview')).toHaveCount(0);
  await page.getByRole('button', { name: 'Finish …' }).click();
  await page.getByRole('button', { name: 'Yes, finish' }).click();
  // Back on the list by itself, with a word on what was done and no refusal (the engine serves no finished task).
  await expect(page.getByTestId('notice')).toContainText('Done: “Fix the tap”');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.locator('[data-id="kitchen/fix-the-tap"]')).toHaveCount(0);
});

test('a routine of a ladder says its round, the last round says the finish ends it (repeat_steps)', async ({ page }) => {
  await open(page);
  await page.locator('[data-id="kitchen/descale-the-kettle"]').click();
  await expect(page.getByTestId('routine')).toHaveText('Round 2 of 3 (1w, 4w, 12w)');
  await expect(page.getByTestId('routine-waits')).toHaveCount(0);
  await page.getByRole('button', { name: 'Finish …' }).click();
  await expect(page.getByTestId('done-preview')).toContainText('Next round due on');
  await expect(page.getByTestId('done-ends-routine')).toHaveCount(0);
  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: /Back/ }).click();
  await page.locator('[data-id="kitchen/descale-the-boiler"]').click();
  await expect(page.getByTestId('routine')).toHaveText('Round 2 of 2 (1w, 4w)');
  await page.getByRole('button', { name: 'Finish …' }).click();
  await expect(page.getByTestId('done-ends-routine')).toHaveText('The last round of the routine (1w, 4w): it ends, no further round comes.');
  await expect(page.getByTestId('done-preview')).not.toContainText('Next round due on');
});

test('a routine that waits for a finish names it, and the finish says when the routine is due (routines_started)', async ({ page }) => {
  await open(page);
  await page.locator('[data-id="kitchen/check-the-seals"]').click();
  await expect(page.getByTestId('routine')).toHaveText('Repeats: 2w');
  await expect(page.getByTestId('routine-waits')).toHaveText('Routine waits for: kitchen/fix-the-tap');
  await page.getByRole('button', { name: /Back/ }).click();
  await page.locator('[data-id="kitchen/fix-the-tap"]').click();
  await page.getByRole('button', { name: 'Finish …' }).click();
  await page.getByRole('button', { name: 'Yes, finish' }).click();
  await expect(page.getByTestId('notice')).toContainText('A routine starts: kitchen/check-the-seals, due ');
  // It waits no more: with its due date it runs like any routine.
  await page.locator('[data-id="kitchen/check-the-seals"]').click();
  await expect(page.getByTestId('routine-waits')).toHaveCount(0);
});

test('answers an open question', async ({ page }) => {
  await open(page);
  await page.locator('[data-id="garden/choose-a-fence"]').click();
  // How many are open stands at the tab; an answered one is counted no more.
  await expect(page.locator('#task-tab-questions')).toHaveText(/^Questions\s*1$/);
  await taskPart(page, 'questions');
  await page.getByRole('button', { name: /Wood/ }).click();
  await expect(page.getByText('answered')).toBeVisible();
  await expect(page.locator('#task-tab-questions')).toHaveText('Questions');
});

test('a share fills the form, never writes by itself, and leaves the address (MSEC-07)', async ({ page }) => {
  const params = new URLSearchParams({
    share_title: 'An article',
    share_text: 'Read later',
    share_url: 'javascript:alert(1)',
  });
  await page.goto(`/?${params.toString()}`);
  await expect(page.getByTestId('from-share')).toBeVisible();
  await expect(page.getByLabel('Title')).toHaveValue('An article');
  await expect(page.getByLabel('One sentence of context (optional)')).toHaveValue('Read later');
  expect(new URL(page.url()).search).toBe('');
  const writes = await page.evaluate(() => (window as unknown as { __fakeHub: { writes: unknown[] } }).__fakeHub.writes.length);
  expect(writes).toBe(0);
});

test('disconnecting asks first, then deletes the kept list and what waits (MSEC-12)', async ({ page }) => {
  await open(page);
  await fakeHub(page, { offline: true });
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await page.getByLabel('Title').fill('Will be dropped');
  await page.getByRole('button', { name: 'Create' }).click();
  await device(page);
  await page.getByRole('button', { name: 'Disconnect and delete the data' }).click();
  await expect(page.getByTestId('forget-confirm')).toBeVisible();
  await expect(page.getByTestId('queue-count')).toHaveText('1');
  await page.getByTestId('forget-confirm').getByRole('button', { name: 'Disconnect and delete the data' }).click();
  await expect(page.getByTestId('queue-count')).toHaveCount(0);
  const kept = await page.evaluate(
    () =>
      new Promise<string>((resolve) => {
        const req = indexedDB.open('tasks-mobile-view', 1);
        req.onupgradeneeded = () => req.result.createObjectStore('view');
        req.onsuccess = () => {
          const get = req.result.transaction('view', 'readonly').objectStore('view').get('last');
          get.onsuccess = () => resolve(JSON.stringify(get.result ?? null));
        };
      }),
  );
  expect(kept).toBe('null');
});

test('every control is at least 48 px (MUI-02)', async ({ page }) => {
  await open(page);
  for (const screen of ['List', 'New']) {
    if (screen === 'List') await go(page, 'list');
    else await page.getByRole('button', { name: screen, exact: true }).click();
    const small = await page.evaluate(() =>
      [...document.querySelectorAll('button, select, input, textarea')]
        .filter((el) => (el as HTMLElement).offsetParent !== null)
        .map((el) => ({ el: el.outerHTML.slice(0, 60), r: el.getBoundingClientRect() }))
        .filter(({ r }) => r.height < 47.5 || r.width < 47.5)
        .map(({ el }) => el),
    );
    expect(small, screen).toEqual([]);
  }
});

test('the main views pass axe', async ({ page }) => {
  await open(page);
  for (const step of [
    async () => {},
    async () => go(page, 'today'),
    async () => page.getByRole('button', { name: 'New', exact: true }).click(),
    async () => page.getByRole('button', { name: /^\d+ waiting$/ }).click(),
    async () => {
      await go(page, 'list');
      await page.locator('[data-id="garden/choose-a-fence"]').click();
    },
  ]) {
    await step();
    const result = await new AxeBuilder({ page }).analyze();
    expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
  }
});

test('the icons and colors of the manifest are those of the app-icons tool, and every icon is served (PWA-07)', async ({ page }) => {
  await open(page);
  const manifest = await page.evaluate(async () => (await fetch('./manifest.webmanifest')).json());
  // Android needs an icon of 192 and of 512 px for each purpose; the colors are the dark ground of the tasks palette.
  for (const purpose of ['any', 'maskable', 'monochrome']) {
    const sizes = manifest.icons.filter((i: { purpose: string }) => i.purpose === purpose).map((i: { sizes: string }) => i.sizes);
    expect(sizes, purpose).toEqual(expect.arrayContaining(['any', '192x192', '512x512']));
  }
  expect(manifest.theme_color).toBe('#101513');
  expect(manifest.background_color).toBe('#101513');
  const links = await page.evaluate(() =>
    [...document.querySelectorAll('link[rel="icon"], link[rel="apple-touch-icon"]')].map((l) => l.getAttribute('href')),
  );
  for (const src of [...manifest.icons.map((i: { src: string }) => i.src), ...links]) {
    const served = await page.evaluate(async (s) => {
      const r = await fetch(s);
      return { ok: r.ok, type: r.headers.get('content-type') };
    }, src);
    expect(served.ok, src).toBe(true);
    expect(served.type, src).toBe(src.endsWith('.png') ? 'image/png' : 'image/svg+xml');
  }
  // The page's colors come from the palette: the accent is the green of the icon, not the kit's blue.
  const accent = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim());
  await page.emulateMedia({ colorScheme: 'light' });
  expect(await accent()).toBe('#0f6e56');
  await page.emulateMedia({ colorScheme: 'dark' });
  expect(await accent()).toBe('#5dcaa5');
});

test('installable: manifest with a share target, a service worker that keeps no route of the hub (PWA-02, PWA-07)', async ({ page }) => {
  await open(page);
  const manifest = await page.evaluate(async () => (await fetch('./manifest.webmanifest')).json());
  expect(manifest.display).toBe('standalone');
  expect(manifest.lang).toBe('en');
  expect(manifest.scope).toBe('./');
  expect(manifest.share_target.params).toEqual({ title: 'share_title', text: 'share_text', url: 'share_url' });
  await page.waitForFunction(async () => (await navigator.serviceWorker.getRegistration()) !== undefined);
  await page.waitForFunction(async () => (await navigator.serviceWorker.ready).active !== null);
  await page.reload();
  await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'live');
  const cached = await page.evaluate(async () => {
    const keys: string[] = [];
    for (const name of await caches.keys()) for (const r of await (await caches.open(name)).keys()) keys.push(new URL(r.url).pathname);
    return keys;
  });
  expect(cached.length).toBeGreaterThan(0);
  expect(cached.filter((p) => /\/(api|auth)\//.test(p))).toEqual([]);
});

test('starts on Today: the engine picks, open questions, what is due and the counts of the shown areas', async ({ page }) => {
  await open(page, '/', 'start');
  await expect(page.locator('header h1')).toHaveText('Home');
  // The engine's first pick is in the area that stays on the PC: the page drops it.
  await expect(page.getByTestId('today-next').getByRole('button').first()).toHaveAttribute('data-id', 'garden/water-the-plants');
  await expect(page.getByTestId('today-questions').locator('[data-id="garden/choose-a-fence"]')).toBeVisible();
  await expect(page.getByTestId('today-due').locator('[data-id="garden/water-the-plants"]')).toContainText('due Jan 10, 2026');
  await expect(page.getByTestId('today-counts').locator('[data-status="open"] dd')).toHaveText('5');
  await expect(page.getByTestId('today-counts').locator('[data-status="doing"] dd')).toHaveText('1');
  await expect(page.getByTestId('today-counts-part')).toContainText('2 areas stay on the PC');
  const html = await page.content();
  expect(html).not.toContain('SECRET-MARKER');
  expect(html).not.toContain('UNCLASSIFIED-MARKER');
});

test('a pick of Today opens the task, and back leads to Today', async ({ page }) => {
  await open(page, '/', 'start');
  await page.getByTestId('today-questions').locator('[data-id="garden/choose-a-fence"]').click();
  await expect(page.getByTestId('task-body')).toContainText('Two offers came in.');
  await page.getByRole('button', { name: /Back/ }).click();
  await expect(page.getByTestId('today-next')).toBeVisible();
});

test('Today offline shows the kept copy and says how old it is (MOB-08)', async ({ page }) => {
  await open(page, '/', 'start');
  await fakeHub(page, { offline: true });
  await page.getByRole('button', { name: 'Reload' }).click();
  await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'offline');
  await expect(page.getByTestId('today-as-of')).toContainText('As of');
  await expect(page.getByTestId('today-next').getByRole('button').first()).toHaveAttribute('data-id', 'garden/water-the-plants');
  await expect(page.getByTestId('today-counts').locator('[data-status="open"] dd')).toHaveText('5');
});

test('each shortcut of the manifest opens its place, and leaves the address', async ({ page }) => {
  await open(page);
  const manifest = await page.evaluate(async () => (await fetch('./manifest.webmanifest')).json());
  const urls = Object.fromEntries(manifest.shortcuts.map((s: { short_name: string; url: string }) => [s.short_name, s.url]));
  const places: Record<string, () => Promise<void>> = {
    New: () => expect(page.getByLabel('Title')).toBeVisible(),
    Day: () => expect(page.getByTestId('meeting-day')).toContainText('Today'),
    Next: () => expect(page.getByTestId('today-next')).toBeVisible(),
  };
  expect(Object.keys(urls)).toEqual(Object.keys(places));
  for (const [name, there] of Object.entries(places)) {
    await open(page, urls[name], 'start');
    await there();
    expect(new URL(page.url()).search, name).toBe('');
  }
  await open(page, '/?go=elsewhere', 'start');
  await expect(page.getByTestId('today-next')).toBeVisible();
  expect(new URL(page.url()).search).toBe('');
});

test('a tapped notice opens its task, and the id leaves the address (PWA-06)', async ({ page }) => {
  await open(page, '/?task=garden%2Fwater-the-plants', 'start');
  await expect(page.getByRole('heading', { name: 'Water the plants' })).toBeVisible();
  expect(new URL(page.url()).search).toBe('');
  // An id that is not a task id opens nothing.
  await open(page, '/?task=..%2Fsecret', 'start');
  expect(new URL(page.url()).search).toBe('');
  await expect(page.locator('header h1')).toHaveText('Home');
});

test('notices are offered under "Options and device" with what the browser says about them', async ({ page }) => {
  await open(page, '/', 'start');
  await device(page, 'push');
  const push = page.getByTestId('push');
  await expect(push.getByRole('heading', { name: 'Notifications' })).toBeVisible();
  // Headless Chrome answers `denied` without asking; a phone answers `default` until the button is pressed.
  const permission = await page.evaluate(() => Notification.permission);
  await expect(page.getByTestId('push-state')).toContainText(permission === 'denied' ? 'Blocked in the browser' : 'Off.');
  await expect(push.getByRole('button', { name: 'Turn notifications on' })).toHaveCount(permission === 'denied' ? 0 : 1);
});

test('the start page: three numbers, sections that fold and stay so', async ({ page }) => {
  await open(page);
  await go(page, 'today');
  await expect(page.locator('[data-tile="due"] strong')).toHaveText('3');
  const next = page.locator('details[data-sec="next"]');
  const counts = page.locator('details[data-sec="counts"]');
  // A heading inside a summary is dropped by screen readers: none there, on the start page and in the list.
  await expect(page.locator('summary :is(h1, h2, h3)')).toHaveCount(0);
  await expect(next).toHaveAttribute('open', '');
  await expect(counts).not.toHaveAttribute('open', '');
  await next.locator('summary').click();
  await counts.locator('summary').click();
  // The browser tells the page of a fold in a task of its own (`toggle`): reloaded before it, the page kept the old one.
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('tasks-mobile.home-folds') ?? '{}') as unknown)).toMatchObject({ next: false, counts: true });
  await page.reload();
  await expect(page.getByTestId('today-tiles')).toBeVisible();
  await expect(next).not.toHaveAttribute('open', '');
  await expect(counts).toHaveAttribute('open', '');
});

for (const [screen, first, second, pref] of [
  ['today', '[data-sec="next"]', '[data-sec="counts"]', 'tasks-mobile.home-folds'],
  ['list', '[data-prio-group="p1"]', '[data-prio-group="p2"]', 'tasks-mobile.list-folds'],
] as const) {
  test(`two sections folded in quick succession both stay so (${screen})`, async ({ page }) => {
    await open(page);
    await go(page, screen);
    const two = page.locator(`details:is(${first}, ${second})`);
    await expect(two).toHaveCount(2);
    const states = () => two.evaluateAll((all) => all.map((d) => (d as HTMLDetailsElement).open));
    const before = await states();
    // The second tap falls between the word of the browser about the first one and what the page does with it.
    await page.evaluate(([a, b]) => {
      const summary = (sel: string) => document.querySelector<HTMLElement>(`details${sel} summary`)!;
      document.querySelector(`details${a}`)!.addEventListener('toggle', () => summary(b).click(), { once: true, capture: true });
      summary(a).click();
    }, [first, second] as const);
    await expect.poll(() => page.evaluate((key) => Object.keys(JSON.parse(localStorage.getItem(key) ?? '{}') as object).length, pref)).toBe(2);
    expect(await states()).toEqual(before.map((open) => !open));
  });
}

test('the groups of the list carry no heading inside their summary', async ({ page }) => {
  await open(page);
  await expect(page.locator('details[data-prio-group]').first()).toBeVisible();
  await expect(page.locator('summary :is(h1, h2, h3)')).toHaveCount(0);
});

test('scrolled to the end, the button for a new task covers no row; the line of the connection names the age', async ({ page }) => {
  await open(page);
  await expect(page.getByTestId('connection')).toContainText(/ago/);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const last = await page.getByTestId('partial').boundingBox();
  const button = await page.getByRole('button', { name: 'New', exact: true }).boundingBox();
  expect(last!.y + last!.height).toBeLessThanOrEqual(button!.y);
});
