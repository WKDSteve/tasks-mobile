import AxeBuilder from '@axe-core/playwright';
import { expect, open, test } from './fixtures';

// The lists on the phone: only the lists the hub releases are there (a private one, and one whose class is no known word,
// are in no part of the page), an entry is added and ticked at once, and the page is free of axe violations.
test('the lists: the released ones are shown, a private one and one with a broken class are nowhere', async ({ page }) => {
  await open(page, '/', 'start');
  await page.getByTestId('open-lists').click();
  const lists = page.getByTestId('lists');
  await expect(lists.locator('[data-list="_list-einkauf"]')).toBeVisible();
  await expect(lists.locator('[data-list="_list-ideen"]')).toBeVisible();
  await expect(lists.locator('[data-list]')).toHaveCount(2);
  const html = await page.content();
  for (const word of ['Nur fuer mich', 'Kaputte Klasse', '_list-aha', '_list-kaputt']) expect(html, word).not.toContain(word);
  const scan = await new AxeBuilder({ page }).analyze();
  expect(scan.violations).toEqual([]);
});

test('an entry is added, ticked and shown again from the hub', async ({ page }) => {
  await open(page, '/', 'start');
  await page.getByTestId('open-lists').click();
  await page.locator('[data-list="_list-einkauf"]').click();
  await expect(page.getByTestId('list-title')).toContainText('Einkauf');
  await page.getByTestId('list-line').fill('Eier');
  await page.getByTestId('list-add').click();
  const eier = page.locator('input[data-entry^="_list-einkauf/n"]').first();
  await expect(page.getByText('Eier')).toBeVisible();
  await expect(eier).not.toBeChecked();
  await eier.check();
  await expect(eier).toBeChecked();
  await expect(page.getByTestId('list-line')).toHaveValue('');
  const scan = await new AxeBuilder({ page }).analyze();
  expect(scan.violations).toEqual([]);
});
