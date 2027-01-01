import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, fakeHub, open, smallTargets, test, go } from './fixtures';

// The reports on the phone: the list of the shown areas (a report of a private area never reaches the page), the reader
// with its table, the references the phone can open, and what the page says with an older hub.

test('lists the reports newest first, filters them, and reads one with its references', async ({ page }) => {
  await open(page, '/', 'start');
  await go(page, 'read');
  const list = page.getByTestId('reports').locator('[data-report]');
  await expect(list).toHaveCount(3);
  await expect(list.first()).toHaveAttribute('data-report', 'kitchen/2026-12-01_oven');
  expect(await page.content()).not.toContain('SECRET-MARKER');
  // Area and kind stand behind the symbol.
  await expect(page.getByTestId('reports-kind')).toBeHidden();
  await page.getByTestId('reports-filter').click();
  await page.getByTestId('reports-kind').selectOption('reference');
  await expect(list).toHaveCount(1);
  await page.getByTestId('reports-kind').selectOption('');
  await page.getByTestId('reports-area').selectOption('garden');
  await page.getByTestId('reports-search').fill('beds');
  await expect(list).toHaveCount(1);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await list.first().click();
  await expect(page.getByTestId('report-title')).toHaveText('The beds in autumn');
  const text = page.getByTestId('report-text');
  await expect(text.getByRole('cell', { name: '12' })).toBeVisible();
  // Markup in the text stays text; a finished task and one of a private area are no links.
  await expect(text).toContainText('<img src=x onerror=alert(1)>');
  await expect(text.locator('a.ref')).toHaveCount(2);
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  }

  // Another report opens in the reader, and Back leads to the one before.
  await text.locator('a.ref[data-ref-kind="report"]').click();
  await expect(page.getByTestId('report-title')).toHaveText('Soils');
  await page.getByTestId('reports-back').click();
  await expect(page.getByTestId('report-title')).toHaveText('The beds in autumn');

  // A task opens as the phone's task, and its back button leads to the report again.
  await text.locator('a.ref[data-ref-kind="task"]').click();
  await expect(page.getByTestId('task-title')).toHaveText('Water the plants');
  await page.getByRole('button', { name: /^←/ }).click();
  await expect(page.getByTestId('report-title')).toHaveText('The beds in autumn');

  // The list is as it was left.
  await page.getByTestId('reports-list').click();
  await expect(page.getByTestId('reports-search')).toHaveValue('beds');
  await expect(list).toHaveCount(1);
});

async function openBeds(page: Page): Promise<void> {
  await open(page, '/', 'start');
  await go(page, 'read');
  await page.locator('[data-report="garden/2026-11-02_beds"]').click();
}
const placeAt = (page: Page, at: string) => page.getByTestId('report-text').getByRole('button', { name: at });
const secondOf = (page: Page) => page.locator('video').evaluate((v: HTMLVideoElement) => Math.floor(v.currentTime));

test('a place in a recording plays it from its second, with its chapters', async ({ page }) => {
  await openBeds(page);
  const player = page.locator('[data-video-float]');
  await expect(player).toBeHidden();
  await fakeHub(page, { mediaHeld: true });
  await placeAt(page, '05:12').click();
  await expect(player.getByRole('heading', { name: 'walk.webm' })).toBeVisible();
  await expect(player.locator('[data-video-loading]')).toContainText(/Reading the recording: \d+ %/);
  await fakeHub(page, { mediaHeld: false });
  await expect.poll(() => secondOf(page)).toBeGreaterThanOrEqual(312);
  await expect(player.locator('video')).toHaveAttribute('src', /^blob:/);

  const chapters = player.getByRole('list', { name: 'Chapters' }).getByRole('button');
  await expect(chapters).toHaveText([/00:00\s*The south beds/, /05:00\s*The north bed/]);
  await expect(chapters.nth(1)).toHaveAttribute('aria-current', 'true');
  // What only a screen reader is told takes no room on the screen.
  const told = player.locator('[data-video-now]');
  await expect(told).toHaveText('Chapter: The north bed');
  expect((await told.boundingBox())!.height).toBeLessThanOrEqual(1);
  await chapters.first().click();
  await expect.poll(() => secondOf(page)).toBeLessThan(60);
  // The same place again leads there again, and reads nothing a second time.
  const asked = () => page.evaluate(() => (window as unknown as { __fakeHub: { mediaAsked: string[] } }).__fakeHub.mediaAsked);
  const parts = await asked();
  expect(parts.length).toBeGreaterThan(1);
  await placeAt(page, '05:12').click();
  await expect.poll(() => secondOf(page)).toBeGreaterThanOrEqual(312);
  expect(await asked()).toEqual(parts);

  // A place stands in a sentence of the report, like a link; what the player brings is a target of its own.
  expect((await smallTargets(page)).filter((t) => !t.startsWith('button.recording '))).toEqual([]);
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  }
  await page.setViewportSize({ width: 320, height: 640 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);

  // Closed, the address of the recording goes back to the browser, and its bytes with it.
  const url = (await player.locator('video').getAttribute('src'))!;
  await page.evaluate(() => {
    const given: string[] = [];
    (window as unknown as { __revoked: string[] }).__revoked = given;
    const revoke = URL.revokeObjectURL.bind(URL);
    URL.revokeObjectURL = (u) => (given.push(u), revoke(u));
  });
  await player.getByRole('button', { name: 'Close the player' }).click();
  await expect(player).toBeHidden();
  // The dialog is hidden at once, its `close` event, which gives the address back, comes a task later.
  await expect.poll(() => page.evaluate(() => (window as unknown as { __revoked: string[] }).__revoked)).toEqual([url]);
});

test('says why a recording cannot be played, and another report starts without the player', async ({ page }) => {
  await openBeds(page);
  const player = page.locator('[data-video-float]');
  const problem = player.getByRole('alert');
  await placeAt(page, '00:20').click();
  await expect(problem).toHaveText('This recording is no longer on the PC.');
  // A hub that releases none for a phone (every one before the release).
  await fakeHub(page, { mediaRoute: false });
  await placeAt(page, '05:12').click();
  await expect(problem).toHaveText('Your PC gives this phone no recordings. Open this report on the PC, the place is 05:12.');
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  // Asked again after a refusal, it is read again.
  await fakeHub(page, { mediaRoute: true });
  await placeAt(page, '05:12').click();
  await expect(player.locator('video')).toBeVisible();
  await page.getByTestId('report-text').locator('a.ref[data-ref-kind="report"]').click();
  await expect(page.getByTestId('report-title')).toHaveText('Soils');
  await expect(player).toBeHidden();
});

test('says when the hub gives the phone no reports', async ({ page }) => {
  await open(page, '/', 'start');
  await fakeHub(page, { reportRoute: false });
  await go(page, 'read');
  await expect(page.getByTestId('reports-refused')).toBeVisible();
});

test('a read that fails when the phone reads again leaves what was read, and a refusal takes it away', async ({ page }) => {
  await open(page, '/', 'start');
  await go(page, 'read');
  const list = page.getByTestId('reports').locator('[data-report]');
  await expect(list).toHaveCount(3);
  await page.getByTestId('reports-search').fill('beds');
  await list.first().click();
  await expect(page.getByTestId('report-title')).toHaveText('The beds in autumn');

  // The hub is busy when the connection comes back: the report that was read stays, and so does the list behind it.
  await fakeHub(page, { reportFails: true, offline: true });
  await page.getByRole('button', { name: 'Reload' }).click();
  await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'offline');
  await fakeHub(page, { offline: false });
  await page.getByRole('button', { name: 'Reload' }).click();
  await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'live');
  await expect(page.getByTestId('reports-failed')).toHaveCount(0);
  await expect(page.getByTestId('report-title')).toHaveText('The beds in autumn');
  await page.getByTestId('reports-list').click();
  await expect(list).toHaveCount(1);
  await expect(page.getByTestId('reports-failed')).toHaveCount(0);

  // What the hub no longer releases is not kept: a refusal replaces the list.
  await fakeHub(page, { reportFails: false, reportRoute: false, offline: true });
  await page.getByRole('button', { name: 'Reload' }).click();
  await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'offline');
  await fakeHub(page, { offline: false });
  await page.getByRole('button', { name: 'Reload' }).click();
  await expect(page.getByTestId('reports-refused')).toBeVisible();
  await expect(list).toHaveCount(0);
});
