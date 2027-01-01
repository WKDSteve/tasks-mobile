import type { Page } from '@playwright/test';
import AxeBuilder from './axe';
import { atRest, expect, go, open, test } from './fixtures';

// The look: each area has a colour, and with it always a symbol and a word; a button shows how much it matters; what
// opens moves in for a moment, unless the person wants no movement.

const PLACES = [
  ['start', 'today', 'Home'],
  ['tasks', 'list', 'List'],
  ['lists', 'checklists', 'Lists'],
  ['office', 'contacts', 'Contacts'],
  ['learn', 'paths', 'Paths'],
] as const;

async function toMenu(page: Page, tone: string, nav: string): Promise<void> {
  await page.getByTestId('menu').click();
  const drawer = page.getByTestId('menu-drawer');
  const group = drawer.locator(`details[data-area="${tone}"]`);
  if ((await group.count()) > 0 && !(await group.evaluate((d: HTMLDetailsElement) => d.open))) await group.locator('summary').click();
  await drawer.locator(`[data-nav="${nav}"]`).click();
}

for (const colorScheme of ['light', 'dark'] as const) {
  test(`every area has its own colour, a symbol and a word with it, and can be read (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await open(page, '/', 'start');
    const seen = new Set<string>();
    for (const [tone, nav, word] of PLACES) {
      await toMenu(page, tone, nav);
      const title = page.locator('header h1');
      await expect(title).toHaveText(word);
      await expect(page.locator('header .sign svg')).toBeVisible();
      await expect(page.locator('main')).toHaveAttribute('data-tone', tone);
      seen.add(await title.evaluate((el) => getComputedStyle(el).color));
      expect((await new AxeBuilder({ page }).analyze()).violations, `${tone}, ${colorScheme}`).toEqual([]);
    }
    expect(seen.size).toBe(PLACES.length);
  });
}

test('the menu marks where you are by weight, too, and every area by its symbol', async ({ page }) => {
  await open(page, '/', 'start');
  await page.getByTestId('menu').click();
  const drawer = page.getByTestId('menu-drawer');
  await expect(drawer.locator('.sign svg')).toHaveCount(6);
  const weight = (sel: string) => drawer.locator(sel).evaluate((el) => Number(getComputedStyle(el).fontWeight));
  expect(await weight('[aria-current="page"]')).toBeGreaterThan(await weight('[data-nav="checklists"]'));
});

test('one button of a task matters most: finishing it, and while another status is chosen, setting that', async ({ page }) => {
  await open(page);
  await go(page, 'list');
  await page.getByTestId('task-list').getByRole('button', { name: /Fix the tap/ }).click();
  const finish = page.locator('.finish');
  const filled = () => finish.evaluate((el) => getComputedStyle(el).backgroundColor === getComputedStyle(document.querySelector('.fab')!).backgroundColor);
  expect(await filled()).toBe(true);
  await page.locator('#task-status').selectOption('blocked');
  await expect(page.locator('.status .primary')).toHaveCount(1);
  expect(await filled()).toBe(false);
});

test('what cannot be taken back looks neither like the main button nor like the others', async ({ page }) => {
  await open(page);
  await toMenu(page, 'plain', 'device');
  await page.locator('main button.danger').click();
  const dialog = page.getByTestId('forget-confirm');
  const ground = (name: string) => dialog.getByRole('button', { name }).evaluate((el) => getComputedStyle(el).backgroundColor);
  await expect(dialog.locator('.primary')).toHaveCount(0);
  expect(await ground('Cancel')).not.toBe(await dialog.locator('.danger').evaluate((el) => getComputedStyle(el).backgroundColor));
});

test('a strip of tabs fades at its end only while something stands beyond it', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await open(page);
  await go(page, 'list');
  await page.getByTestId('task-list').getByRole('button', { name: /Choose a fence/ }).click();
  const tabs = page.getByRole('tablist');
  await expect(tabs).toHaveClass(/more/);
  await tabs.getByRole('tab').last().click();
  await expect(tabs).not.toHaveClass(/more/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test(`what opens moves in and stands still after it (${reducedMotion})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion });
    await open(page, '/', 'start');
    const moves = reducedMotion === 'no-preference';
    const name = (sel: string) => page.locator(sel).first().evaluate((el) => getComputedStyle(el).animationName);
    expect((await name('main > *')) !== 'none').toBe(moves);
    await page.getByTestId('menu').click();
    const drawer = page.getByTestId('menu-drawer');
    expect((await name('dialog.drawer')) !== 'none').toBe(moves);
    await atRest(page);
    expect(await drawer.evaluate((el) => [getComputedStyle(el).opacity, el.getBoundingClientRect().x])).toEqual(['1', 0]);
  });
}
