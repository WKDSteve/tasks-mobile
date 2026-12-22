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

test('says when the hub gives the phone no reports', async ({ page }) => {
  await open(page, '/', 'start');
  await fakeHub(page, { reportRoute: false });
  await page.getByTestId('open-reports').click();
  await expect(page.getByTestId('reports-refused')).toBeVisible();
});
