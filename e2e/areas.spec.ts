import { expect, open, openArea, smallTargets, test } from './fixtures';

const bar = '[data-testid="area"]';

test('the switcher changes the area and its bar; the area is remembered', async ({ page }) => {
  await open(page, '/', 'start');
  const names = () => page.locator('nav.bottom').getByRole('button').allInnerTexts();
  await expect(page.locator(bar)).toContainText('Tasks');
  // All five from the start: nothing moves in once the list was open.
  await expect.poll(names).toEqual(['Today', 'List', 'New', 'Decide', 'Waiting']);

  await openArea(page, 'office');
  await expect(page.locator(bar)).toContainText('Office');
  await expect(page.locator(bar)).toBeFocused();
  await expect(page.locator('nav.bottom [aria-current="page"]')).toHaveText('Day');
  await expect(page).toHaveURL(/#area=office&view=day$/);
  await page.locator('nav.bottom').getByRole('button', { name: 'Contacts' }).click();
  await expect(page.getByTestId('contacts')).toBeVisible();
  await expect(page).toHaveURL(/#area=office&view=contacts$/);

  // The queue belongs to no area: the bar stays, and the area chosen again leads back to its first target.
  await page.locator('nav.bottom').getByRole('button', { name: 'Waiting' }).click();
  await expect(page.locator(bar)).toContainText('Office');
  await openArea(page, 'office');
  await expect(page.locator('nav.bottom [aria-current="page"]')).toHaveText('Day');

  await page.goto('about:blank');
  await open(page, '/', 'start');
  await expect(page.locator(bar)).toContainText('Office');
  await expect(page.locator('nav.bottom [aria-current="page"]')).toHaveText('Day');
});

test('an address opens its area and target: at the start, after a reload, and while the page is open', async ({ page }) => {
  await open(page, '/#area=learn&view=map', 'start');
  await expect(page.getByRole('heading', { name: 'Competence map' })).toBeVisible();
  await expect(page.getByTestId('pathmap-mode-list')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Competence map' })).toBeVisible();
  await expect(page).toHaveURL(/#area=learn&view=map$/);
  await page.evaluate(() => (location.hash = '#area=office&view=meetings'));
  await expect(page.locator('nav.bottom [aria-current="page"]')).toHaveText('Meetings');
});

test('the sheet closes without a change, and its choices fit a finger', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await open(page, '/', 'start');
  await page.locator(bar).click();
  const sheet = page.getByTestId('area-sheet');
  await expect(sheet.locator('[aria-current="true"]')).toContainText('Tasks');
  expect(await smallTargets(page)).toEqual([]);
  const box = (await sheet.boundingBox())!;
  expect(box.y + box.height).toBeCloseTo(568, 0);
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(page.locator(bar)).toContainText('Tasks');
  await expect(page.locator(bar)).toBeFocused();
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
