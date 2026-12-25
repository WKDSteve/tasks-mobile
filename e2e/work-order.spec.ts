import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, fakeHub, open, test } from './fixtures';

// The working order on the phone: the tasks of an area in the engine's order with its reasons, apart what cannot be
// started, and without the PC the order as last read. A task of an area that stays on the PC never shows (MOB-02).

const area = (page: Page) => page.getByLabel('Area', { exact: true });
const rows = (page: Page) => page.getByTestId('order-list').locator('li');

async function openOrder(page: Page, name: string): Promise<void> {
  await page.getByTestId('open-order').click();
  await expect(page.getByRole('heading', { name: 'Working order' })).toBeVisible();
  await area(page).selectOption(name);
}

test('shows the order of an area with the reasons, apart what cannot be started, and opens a task', async ({ page }) => {
  await open(page);
  await openOrder(page, 'kitchen');
  await expect(rows(page).first()).toHaveAttribute('data-id', 'kitchen/fix-the-tap');
  await expect(rows(page).first()).toContainText('prio 3, in work');
  const last = await rows(page).last().getAttribute('data-id');

  const held = page.getByTestId('order-held');
  await expect(held.locator('li[data-id="kitchen/check-the-seals"]')).toContainText('Waits for another task.');
  await expect(held.locator('li[data-id="kitchen/check-the-seals"]')).toContainText('Waits for: Fix the tap');
  // What it waits for in an area that stays on the PC is said without its name.
  await expect(held.locator('li[data-id="kitchen/descale-the-boiler"]')).toContainText('Waits for a task of another area.');
  await expect(held.locator('li[data-id="kitchen/overlong-title"]')).toContainText('Parked.');
  // A long title ends after three lines: the box that cuts it has no padding a fourth line could show in.
  const cut = await held.locator('li[data-id="kitchen/overlong-title"] .title').evaluate((title) =>
    [title, ...title.querySelectorAll('*')].map((e) => getComputedStyle(e)).filter((css) => css.webkitLineClamp === '3').map((css) => css.paddingBottom),
  );
  expect(cut).toEqual(['0px']);
  const html = await page.content();
  for (const word of ['SECRET-MARKER', 'vault-secret', 'must-not-show', 'UNCLASSIFIED-MARKER']) expect(html).not.toContain(word);

  // Nothing on this page writes, and nothing is wider than the phone.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    const scan = await new AxeBuilder({ page }).analyze();
    expect(scan.violations, scheme).toEqual([]);
  }

  await page.getByLabel('First', { exact: true }).selectOption({ label: 'quick wins' });
  await expect(rows(page).first()).toHaveAttribute('data-id', last ?? '');

  // Back from a task: the same area and variant.
  await rows(page).locator('button', { hasText: 'Fix the tap' }).click();
  await expect(page.getByTestId('task-title')).toContainText('Fix the tap');
  await page.getByRole('button', { name: '← Back' }).click();
  await expect(area(page)).toHaveValue('kitchen');
  await expect(page.getByLabel('First', { exact: true })).toHaveValue('quick');
});

test('without the PC it shows the order as last read and says so; one never read has none', async ({ page }) => {
  await open(page);
  await openOrder(page, 'kitchen');
  await expect(rows(page).first()).toBeVisible();
  await fakeHub(page, { offline: true });
  await page.getByRole('button', { name: 'Reload' }).click();
  await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'offline');
  await expect(page.getByTestId('order-old')).toContainText('As of');
  await expect(rows(page).first()).toHaveAttribute('data-id', 'kitchen/fix-the-tap');
  await expect(page.getByTestId('order-retry')).toHaveCount(0);

  // the quick variant was never asked for
  await page.getByLabel('First', { exact: true }).selectOption('quick');
  await expect(page.getByTestId('order-offline')).toBeVisible();
  await expect(rows(page)).toHaveCount(0);
});

test('a read that fails leaves the last order with a way to try again; a hub that refuses takes it away', async ({ page }) => {
  await open(page);
  await openOrder(page, 'kitchen');
  await expect(rows(page).first()).toBeVisible();
  await area(page).selectOption('garden');
  await expect(rows(page).first()).toHaveAttribute('data-id', 'garden/water-the-plants');

  await fakeHub(page, { orderFails: true });
  await area(page).selectOption('kitchen');
  await expect(page.getByTestId('order-old')).toContainText('reading it again failed');
  await expect(rows(page).first()).toHaveAttribute('data-id', 'kitchen/fix-the-tap');

  await fakeHub(page, { orderFails: false });
  await page.getByTestId('order-retry').click();
  await expect(page.getByTestId('order-old')).toHaveCount(0);

  await fakeHub(page, { orderRoute: false });
  await area(page).selectOption('garden');
  await expect(page.getByTestId('order-refused')).toBeVisible();
  await expect(rows(page)).toHaveCount(0);
});
