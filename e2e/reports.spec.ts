import AxeBuilder from '@axe-core/playwright';
import { expect, fakeHub, open, test } from './fixtures';

// The reports on the phone: the list of the shown areas (a report of a private area never reaches the page), the reader
// with its table, the references the phone can open, and what the page says with an older hub.

test('lists the reports newest first, filters them, and reads one with its references', async ({ page }) => {
  await open(page, '/', 'start');
  await page.getByTestId('open-reports').click();
  const list = page.getByTestId('reports').locator('[data-report]');
  await expect(list).toHaveCount(3);
  await expect(list.first()).toHaveAttribute('data-report', 'kitchen/2026-12-01_oven');
  expect(await page.content()).not.toContain('SECRET-MARKER');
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

test('a place in a recording is a button that says the video is not on the phone', async ({ page }) => {
  await open(page, '/', 'start');
  await page.getByTestId('open-reports').click();
  await page.locator('[data-report="garden/2026-11-02_beds"]').click();
  const note = page.getByTestId('report-recording');
  await expect(note).toBeEmpty();
  await page.getByTestId('report-text').getByRole('button', { name: '05:12' }).click();
  await expect(note).toHaveText('The video walk.webm (05:12) is not on the phone. Open this report on the PC.');
  await expect(note).toBeInViewport();
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  }
  // Another report starts without the note of the one before.
  await page.getByTestId('report-text').locator('a.ref[data-ref-kind="report"]').click();
  await expect(note).toBeEmpty();
});

test('says when the hub gives the phone no reports', async ({ page }) => {
  await open(page, '/', 'start');
  await fakeHub(page, { reportRoute: false });
  await page.getByTestId('open-reports').click();
  await expect(page.getByTestId('reports-refused')).toBeVisible();
});

test('a read that fails when the phone reads again leaves what was read, and a refusal takes it away', async ({ page }) => {
  await open(page, '/', 'start');
  await page.getByTestId('open-reports').click();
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
