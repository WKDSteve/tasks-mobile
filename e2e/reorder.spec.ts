import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, open, test } from './fixtures';

// Moving a task in the working order: by buttons and by the grip, taken back at once; an order the PC changed wins; many
// written files are named first; without the PC nothing is moved.

/** The fake hub of the page, to play the PC. */
interface Hub { orders: Map<string, string[]>; moves: unknown[]; orderWrites: number }
type Win = { __fakeHub: Hub };

const rows = (page: Page) => page.getByTestId('order-list').locator('li');
const ids = (page: Page) => rows(page).evaluateAll((all) => all.map((li) => li.getAttribute('data-id')));
const said = (page: Page) => page.getByTestId('order-said');

async function arrange(page: Page): Promise<string[]> {
  await open(page);
  await page.getByTestId('open-order').click();
  await page.getByLabel('Area', { exact: true }).selectOption('kitchen');
  await page.getByTestId('order-arrange').click();
  return (await ids(page)) as string[];
}

test('moves a task by the buttons and takes the move back', async ({ page }) => {
  const before = await arrange(page);
  expect(before.length).toBeGreaterThan(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await rows(page).nth(1).getByRole('button', { name: /one up$/ }).click();
  await expect(said(page)).toHaveText('Moved.');
  expect(await ids(page)).toEqual([before[1], before[0], ...before.slice(2)]);
  await page.getByTestId('order-undo').click();
  await expect(said(page)).toHaveText('Put back.');
  expect(await ids(page)).toEqual(before);
  await expect(page.getByTestId('order-undo')).toHaveCount(0);

  // Far down a list the way back is still in sight.
  await page.setViewportSize({ width: 390, height: 480 });
  await rows(page).last().getByRole('button', { name: /to the top$/ }).click();
  await expect(said(page)).toHaveText('Moved.');
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(page.getByTestId('order-undo')).toBeInViewport();
  expect((await ids(page))[0]).toBe(before.at(-1));
});

test('moves a task by its grip', async ({ page }) => {
  const before = await arrange(page);
  const from = (await rows(page).nth(1).getByTestId('order-grip').boundingBox())!;
  const to = (await rows(page).nth(0).boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + 10, { steps: 5 });
  await page.mouse.up();
  await expect(said(page)).toHaveText('Moved.');
  expect((await ids(page)).slice(0, 2)).toEqual([before[1], before[0]]);
});

test('an order the PC changed meanwhile wins and is said', async ({ page }) => {
  const before = await arrange(page);
  const pc = [before[2]!, before[0]!, before[1]!, ...before.slice(3)];
  await page.evaluate((order) => (window as unknown as Win).__fakeHub.orders.set('kitchen', order), pc);
  await rows(page).nth(1).getByRole('button', { name: /one up$/ }).click();
  await expect(said(page)).toContainText('nothing was moved');
  expect(await ids(page)).toEqual(pc);
  expect(await page.evaluate(() => (window as unknown as Win).__fakeHub.moves.length)).toBe(0);
});

test('names many written files first', async ({ page }) => {
  const before = await arrange(page);
  await page.evaluate(() => ((window as unknown as Win).__fakeHub.orderWrites = 9));
  await rows(page).nth(1).getByRole('button', { name: /one up$/ }).click();
  const dialog = page.getByTestId('order-confirm');
  await expect(dialog).toContainText('This writes 9 files.');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  expect(await ids(page)).toEqual(before);
  expect(await page.evaluate(() => (window as unknown as Win).__fakeHub.moves.length)).toBe(0);
  await rows(page).nth(1).getByRole('button', { name: /one up$/ }).click();
  await dialog.getByRole('button', { name: 'Move' }).click();
  await expect(said(page)).toHaveText('Moved.');
  expect((await ids(page))[0]).toBe(before[1]);
});
