import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, open, test } from './fixtures';

// A task somebody works on now (a claim) shows as "doing" in the list, in the counts and when it is opened; its file
// keeps its status, and that is what the page writes.

const claimTap = (page: Page, claim: Record<string, unknown> | null) =>
  page.evaluate((c) => (window as unknown as { __fakeHub: { claim(id: string, claim: unknown): void } }).__fakeHub.claim('garden/water-the-plants', c), claim);

const held = () => ({ by: 'cdx', since: new Date(Date.now() - 3_600_000).toISOString(), until: new Date(Date.now() + 3 * 3_600_000).toISOString(), expired: false });

test('a claimed task shows as doing and says who works on it; the status it writes stays the one of its file', async ({ page }, info) => {
  await open(page, '/', 'start');
  const count = (status: string) => page.getByTestId('today-counts').locator(`[data-status="${status}"] dd`);
  await expect(count('open')).toHaveText('5');
  await expect(count('doing')).toHaveText('1');
  await claimTap(page, { ...held(), host: 'box1', role: 'private', where: { repo: 'shed', branch: 'paint' }, session: { title: 'Paint the shed' } });
  await page.getByRole('button', { name: 'Reload' }).click();
  await expect(count('open')).toHaveText('4');
  await expect(count('doing')).toHaveText('2');

  await page.getByRole('button', { name: 'List', exact: true }).click();
  const row = page.getByTestId('task-list').locator('[data-id="garden/water-the-plants"]');
  await expect(row).toContainText(/garden\s*· doing/);
  const shot = async (name: string) => {
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
      await page.screenshot({ path: info.outputPath(`claim-${name}-${scheme}.png`) });
    }
  };
  await shot('list');

  await row.click();
  await expect(page.getByTestId('task-claim')).toContainText('cdx · box1 (private) · shed, paint · chat Paint the shed · until');
  await expect(page.getByText(/^garden\s*· doing$/)).toBeVisible();
  // The choice of the status is the one of the file: `doing` can still be set, `open` is there already.
  await expect(page.getByLabel('Status')).toHaveValue('open');
  await expect(page.getByRole('button', { name: 'Set status', exact: true })).toBeDisabled();
  await shot('task');
});

test('a claim that ran out is none', async ({ page }) => {
  await open(page, '/', 'start');
  await claimTap(page, { ...held(), expired: true });
  await page.getByRole('button', { name: 'Reload' }).click();
  await page.getByRole('button', { name: 'List', exact: true }).click();
  const row = page.getByTestId('task-list').locator('[data-id="garden/water-the-plants"]');
  await expect(row).toContainText(/garden\s*· open/);
  await row.click();
  await expect(page.getByTestId('task-body')).toBeVisible();
  await expect(page.getByTestId('task-claim')).toHaveCount(0);
});
