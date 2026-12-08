import AxeBuilder from '@axe-core/playwright';
import { expect, open, test } from './fixtures';

// The plans a task plays into (`touches`), read only on the phone: by title, and never a plan of an area that stays on
// the PC (MOB-02), although the fake hub sends one (the page checks again what the hub cut).

test('a task names the plans it plays into by title, none of a hidden area', async ({ page }) => {
  await open(page);
  await page.locator('[data-id="garden/water-the-plants"]').click();
  await expect(page.getByTestId('task-touches')).toHaveText('Plays into: Irrigation');
  expect(await page.content()).not.toContain('SECRET-MARKER');
  expect(await page.content()).not.toContain('plan-hidden');
  // A task that plays into nothing says nothing of it.
  await page.getByRole('button', { name: '← Back' }).click();
  await page.locator('[data-id="kitchen/fix-the-tap"]').click();
  await expect(page.getByTestId('task-title')).toHaveText('Fix the tap');
  await expect(page.getByTestId('task-touches')).toHaveCount(0);
});

test('the plans a task plays into pass axe', async ({ page }) => {
  await open(page);
  await page.locator('[data-id="garden/water-the-plants"]').click();
  await expect(page.getByTestId('task-touches')).toBeVisible();
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
});
