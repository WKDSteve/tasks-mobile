import { atRest, expect, go, open, openArea, smallTargets, test } from './fixtures';

// The menu holds every place of the app, the areas as groups that fold; the header names the place that is shown.

const title = 'header h1';

test('the menu leads to each area and place; the area is remembered', async ({ page }) => {
  await open(page, '/', 'start');
  await expect(page.locator(title)).toHaveText('Home');

  await openArea(page, 'office');
  await expect(page.locator(title)).toHaveText('Day');
  await expect(page.getByTestId('menu')).toBeFocused();
  await expect(page).toHaveURL(/#area=office&view=day$/);
  await go(page, 'contacts');
  await expect(page.getByTestId('contacts')).toBeVisible();
  await expect(page).toHaveURL(/#area=office&view=contacts$/);

  await page.getByRole('button', { name: /^\d+ waiting$/ }).click();
  await expect(page.locator(title)).toHaveText('Waiting');

  await page.goto('about:blank');
  await open(page, '/', 'start');
  await expect(page.locator(title)).toHaveText('Day');
});

test('an address opens its area and target: at the start, after a reload, and while the page is open', async ({ page }) => {
  await open(page, '/#area=learn&view=map', 'start');
  await expect(page.getByRole('heading', { name: 'Competence map' })).toBeVisible();
  await expect(page.locator('#pathmap-tab-list')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Competence map' })).toBeVisible();
  await expect(page).toHaveURL(/#area=learn&view=map$/);
  await page.evaluate(() => (location.hash = '#area=office&view=meetings'));
  await expect(page.locator(title)).toHaveText('Meetings');
});

test('the drawer closes without a change, its choices fit a finger, and the focus stays in it', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await open(page, '/', 'start');
  await page.getByTestId('menu').click();
  const drawer = page.getByTestId('menu-drawer');
  await expect(drawer.locator('[aria-current="page"]')).toHaveText('Home');
  expect(await smallTargets(page)).toEqual([]);
  await atRest(page);
  const box = (await drawer.boundingBox())!;
  expect([box.x, box.y, box.height]).toEqual([0, 0, 568]);
  for (let i = 0; i < 30; i++) await page.keyboard.press('Tab');
  expect(await page.evaluate(() => document.activeElement === document.body || !!document.activeElement?.closest('dialog'))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(drawer).toHaveCount(0);
  await expect(page.locator(title)).toHaveText('Home');
  await expect(page.getByTestId('menu')).toBeFocused();
});

test('a group the person opened in the menu stays open when the number of decisions arrives late', async ({ page }) => {
  // The hub of the test data answers how much is to be decided only when the test lets it.
  await page.addInitScript(() => {
    const w = window as unknown as { __fakeHub: { decisions: (...a: unknown[]) => Promise<unknown> }; __answer: () => void };
    const gate = new Promise<void>((resolve) => (w.__answer = resolve));
    let hub: typeof w.__fakeHub;
    Object.defineProperty(w, '__fakeHub', {
      configurable: true,
      get: () => hub,
      set: (made: typeof hub) => {
        const real = made.decisions.bind(made);
        made.decisions = async (...a) => {
          await gate;
          return real(...a);
        };
        hub = made;
      },
    });
  });
  await open(page, '/', 'start');
  await page.getByTestId('menu').click();
  const drawer = page.getByTestId('menu-drawer');
  await drawer.locator('details[data-area="tasks"] summary').click();
  await drawer.locator('details[data-area="learn"] summary').click();
  await expect(drawer.locator('[data-nav="map"]')).toBeVisible();
  await expect(drawer.locator('[data-nav="decide"]')).toHaveCount(0);

  await page.evaluate(() => (window as unknown as { __answer: () => void }).__answer());
  await expect(drawer.locator('[data-nav="decide"]')).toHaveText(/\d+$/);
  await expect(drawer.locator('[data-nav="map"]')).toBeVisible();
  await expect(drawer.locator('details[data-area="tasks"]')).not.toHaveAttribute('open');
});

test('an area is loaded when it is opened, not before', async ({ page }) => {
  const asked: string[] = [];
  page.on('request', (r) => asked.push(new URL(r.url()).pathname));
  // Held back: the page fetches the other areas ahead once it is at rest, for a start without a connection.
  await page.addInitScript(() => Object.defineProperty(window, 'requestIdleCallback', { value: () => 0 }));
  await open(page, '/', 'start');
  const loaded = (name: string) => asked.some((p) => p.includes(`/${name}-`));
  expect(loaded('TasksArea')).toBe(true);
  expect([loaded('OfficeArea'), loaded('LearnArea')]).toEqual([false, false]);
  await openArea(page, 'office');
  await expect.poll(() => loaded('OfficeArea')).toBe(true);
  expect(loaded('LearnArea')).toBe(false);
});
