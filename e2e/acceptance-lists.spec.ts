import AxeBuilder from '@axe-core/playwright';
import { expect, fakeHub, open, test, go } from './fixtures';

// The switch of the list "Hide acceptance lists": the tasks with the tag `needs-live-test` go from the list, and the
// list says how many it hid. Off unless chosen; kept on this device over a reload and offline (the kept copy knows
// which tasks are acceptance lists). Only the exact tag counts: `needs-live-test-ausblenden` stays.

const kettle = '[data-id="kitchen/descale-the-kettle"]';
const fence = '[data-id="garden/choose-a-fence"]';

test('hides the acceptance lists of the list, says how many, keeps the choice over a reload and offline', async ({ page }) => {
  await open(page);
  await page.getByTestId('list-filter-toggle').click();
  const toggle = page.getByLabel('Hide acceptance lists');
  await expect(toggle).not.toBeChecked();
  await expect(page.locator(kettle)).toBeVisible();
  await expect(page.getByTestId('list-acceptance-hidden')).toHaveCount(0);

  await toggle.check();
  await expect(page.locator(kettle)).toHaveCount(0);
  await expect(page.locator(fence)).toBeVisible();
  await expect(page.getByTestId('list-acceptance-hidden')).toContainText('Acceptance lists hidden: 1');

  // Kept on this device: after a reload the switch is still on.
  await page.reload();
  await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'live');
  await go(page, 'list');
  await page.getByTestId('list-filter-toggle').click();
  await expect(page.getByLabel('Hide acceptance lists')).toBeChecked();
  await expect(page.locator(kettle)).toHaveCount(0);

  // Without the hub the kept copy is shown: still without the acceptance list.
  await fakeHub(page, { offline: true });
  await page.getByRole('button', { name: 'Reload' }).click();
  await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'offline');
  await expect(page.locator(fence)).toBeVisible();
  await expect(page.locator(kettle)).toHaveCount(0);

  // The hint brings them back.
  await page.getByTestId('list-acceptance-hidden').getByRole('button', { name: 'Show' }).click();
  await expect(page.locator(kettle)).toBeVisible();
  await expect(page.getByLabel('Hide acceptance lists')).not.toBeChecked();
  await expect(page.getByTestId('list-acceptance-hidden')).toHaveCount(0);
});

test('the switch of the acceptance lists passes axe', async ({ page }) => {
  await open(page);
  await page.getByTestId('list-filter-toggle').click();
  await page.getByLabel('Hide acceptance lists').check();
  await expect(page.getByTestId('list-acceptance-hidden')).toBeVisible();
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
});
