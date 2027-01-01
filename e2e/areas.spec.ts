import { expect, go, open, openArea, smallTargets, test } from './fixtures';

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

  await page.getByRole('button', { name: 'Waiting', exact: true }).click();
  await expect(page.locator(title)).toHaveText('Waiting');

  await page.goto('about:blank');
  await open(page, '/', 'start');
  await expect(page.locator(title)).toHaveText('Day');
});

test('an address opens its area and target: at the start, after a reload, and while the page is open', async ({ page }) => {
  await open(page, '/#area=learn&view=map', 'start');
  await expect(page.getByRole('heading', { name: 'Competence map' })).toBeVisible();
  await expect(page.getByTestId('pathmap-mode-list')).toBeVisible();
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
  const box = (await drawer.boundingBox())!;
  expect([box.x, box.y, box.height]).toEqual([0, 0, 568]);
  for (let i = 0; i < 30; i++) await page.keyboard.press('Tab');
  expect(await page.evaluate(() => document.activeElement === document.body || !!document.activeElement?.closest('dialog'))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(drawer).toHaveCount(0);
  await expect(page.locator(title)).toHaveText('Home');
  await expect(page.getByTestId('menu')).toBeFocused();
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
