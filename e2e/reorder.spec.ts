import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, open, test } from './fixtures';

// Moving a task in the working order: by buttons and by the grip, taken back at once; an order the PC changed wins; many
// written files are named first; without the PC nothing is moved.

/** The fake hub of the page, to play the PC. */
interface Hub { orders: Map<string, string[]>; moves: unknown[]; orderWrites: number; orderRefusal: { key: string; task: string } | null }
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

test('says why the engine refuses a place', async ({ page }) => {
  const before = await arrange(page);
  await page.evaluate((task) => ((window as unknown as Win).__fakeHub.orderRefusal = { key: 'waits_for', task }), before[0]!);
  await rows(page).nth(1).getByRole('button', { name: /one up$/ }).click();
  await expect(said(page)).toContainText('cannot go before it');
  expect(await ids(page)).toEqual(before);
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

  // A move of many files is taken back as a whole: the order is the one from before.
  await page.getByTestId('order-undo').click();
  await expect(said(page)).toHaveText('Put back.');
  expect(await ids(page)).toEqual(before);
});

for (const [locale, width] of ['de-DE', 'en-US'].flatMap((l) => [360, 390].map((w) => [l, w] as const))) {
  test(`at ${width} px three tasks are in sight while arranging, one line each, and no choice is cut (${locale})`, async ({ browser }) => {
    const context = await browser.newContext({ locale, viewport: { width, height: 760 } });
    const page = await context.newPage();
    await page.goto('/');
    await page.locator('nav.bottom').getByRole('button').nth(1).click();
    await page.getByTestId('open-order').click();
    await page.locator('#order-area').selectOption('kitchen');
    // The chosen words of each choice fit into it.
    for (const id of ['#order-area', '#order-variant']) {
      const room = await page.locator(id).evaluate((select: HTMLSelectElement) => {
        const css = getComputedStyle(select);
        const ctx = document.createElement('canvas').getContext('2d')!;
        ctx.font = css.font;
        const words = Math.max(...[...select.options].map((o) => ctx.measureText(o.text).width));
        return select.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight) - 20 - words;
      });
      expect(room, `${id}: nothing cut`).toBeGreaterThanOrEqual(0);
    }
    const arrange = page.getByTestId('order-arrange');
    await arrange.click();
    await expect(arrange).toHaveText(locale === 'de-DE' ? 'Fertig' : 'Done');
    const bar = (await page.locator('nav.bottom').boundingBox())!;
    for (const i of [0, 1, 2]) {
      const row = (await rows(page).nth(i).boundingBox())!;
      expect(row.y + row.height, `task ${i + 1} is in sight`).toBeLessThanOrEqual(bar.y);
    }
    const buttons = await rows(page).nth(1).getByRole('button').evaluateAll((all) => all.map((b) => b.getBoundingClientRect()).map((b) => ({ top: b.top, w: b.width, h: b.height, right: b.right })));
    expect(buttons).toHaveLength(3);
    for (const b of buttons) expect(Math.min(b.w, b.h)).toBeGreaterThanOrEqual(48);
    expect(new Set(buttons.map((b) => Math.round(b.top))).size, 'one line').toBe(1);
    expect(Math.max(...buttons.map((b) => b.right))).toBeLessThanOrEqual(width);
    // Message, way back and Done share their line.
    await rows(page).nth(1).getByRole('button').first().click();
    const undo = (await page.getByTestId('order-undo').boundingBox())!;
    const done = (await arrange.boundingBox())!;
    expect(Math.abs(undo.y - done.y)).toBeLessThan(8);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await context.close();
  });
}
