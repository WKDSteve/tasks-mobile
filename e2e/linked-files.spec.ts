import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, fakeHub, open, openArea, smallTargets, test, go, unfold } from './fixtures';

// A book or a picture on the PC that a learning path or a task links to: a tap names it with its size and asks how to
// open it (GitHub, load, cancel); nothing is read before that. A loaded PDF opens at the page of the link, a picture is
// drawn where the text has it. A setting remembers the choice of this device.

const BOOK = 'The-Rust-Programming-Language_Klabnik-Nichols_2023_2ed.pdf';

async function openPath(page: Page): Promise<void> {
  await openArea(page, 'learn');
  await go(page, 'paths');
  await page.getByTestId('paths').getByRole('button', { name: /Rust lernen/ }).click();
  await expect(page.getByTestId('path-title')).toContainText('Rust lernen');
  await unfold(page, 'async');
}
async function choose(page: Page, way: string): Promise<void> {
  await page.getByRole('button', { name: /^\d+ waiting$/ }).click();
  await page.getByTestId('linked-setting').getByRole('radio', { name: way }).check();
}
const reads = (page: Page) => page.evaluate(() => (window as unknown as { __fakeHub: { linkedAsked: string[] } }).__fakeHub.linkedAsked);
const dialogOf = (page: Page) => page.getByTestId('linked-file');

test('a tap on a book names it with its size and asks; cancelled, nothing was read', async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await open(page);
  await openPath(page);
  const link = page.locator('li[data-point="async"]').getByRole('link', { name: 'Klabnik' });
  await link.click();
  const dialog = dialogOf(page);
  await expect(dialog.getByRole('heading', { level: 1 })).toHaveText(BOOK);
  await expect(dialog.getByTestId('linked-size')).toHaveText('4 kB, on your PC, page 68');
  await expect(dialog.getByTestId('linked-github')).toHaveAttribute('href', `https://github.com/example-garden/Literatur/blob/HEAD/02_Programming/Rust/${BOOK}`);
  await expect(dialog.getByTestId('linked-load')).toHaveText('Load from the PC (4 kB)');
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  expect(await dialog.evaluate((el) => el instanceof HTMLDialogElement && el.matches(':modal') && el.scrollWidth <= el.clientWidth)).toBe(true);
  expect(await smallTargets(page)).toEqual([]);
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    expect((await new AxeBuilder({ page }).analyze()).violations, colorScheme).toEqual([]);
  }
  await page.screenshot({ path: info.outputPath('book.png') });
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(link).toBeFocused();
  expect(await reads(page)).toEqual([]);
});

test('a loaded book opens at the page of the link, can be saved, and is not read twice', async ({ page }) => {
  await open(page);
  await openPath(page);
  const link = page.locator('li[data-point="async"]').getByRole('link', { name: 'Klabnik' });
  await link.click();
  await dialogOf(page).getByTestId('linked-load').click();
  const opened = dialogOf(page).getByTestId('linked-open');
  await expect(opened).toHaveAttribute('href', /^blob:.+#page=68$/);
  await expect(opened).toHaveAttribute('target', '_blank');
  const read = await reads(page);
  expect(read.map((r) => r.split(' ').at(-1))).toEqual(['bytes=0-', 'bytes=1024-', 'bytes=2048-', 'bytes=3072-']);
  expect(read[0]).toContain(`path ../../../../Literatur/02_Programming/Rust/${BOOK} `);
  const download = page.waitForEvent('download');
  await dialogOf(page).getByTestId('linked-save').click();
  expect((await download).suggestedFilename()).toBe(BOOK);
  await dialogOf(page).getByRole('button', { name: 'Close' }).click();
  await link.click();
  await expect(dialogOf(page).getByTestId('linked-open')).toBeVisible();
  expect(await reads(page)).toHaveLength(4);
});

test('a reading can be stopped', async ({ page }) => {
  await open(page);
  await openPath(page);
  await fakeHub(page, { linkedHeld: true });
  const link = page.locator('li[data-point="async"]').getByRole('link', { name: 'Klabnik' });
  await link.click();
  await dialogOf(page).getByTestId('linked-load').click();
  await expect(dialogOf(page).getByRole('progressbar', { name: 'Loading' })).toBeVisible();
  await expect(dialogOf(page).getByRole('button', { name: 'Cancel' })).toBeFocused();
  await dialogOf(page).getByRole('button', { name: 'Cancel' }).click();
  await expect(dialogOf(page)).toHaveCount(0);
  await fakeHub(page, { linkedHeld: false });
  await link.click();
  await expect(dialogOf(page).getByTestId('linked-load')).toBeVisible();
});

test('a picture of the text is drawn there once it is loaded', async ({ page }, info) => {
  await open(page);
  await openPath(page);
  const point = page.locator('li[data-point="async"]');
  await expect(point.getByRole('img')).toHaveCount(0);
  await point.getByRole('button', { name: 'Load the picture: Zustände' }).click();
  // No GitHub for it: only loading is offered.
  await expect(dialogOf(page).getByTestId('linked-github')).toHaveCount(0);
  await dialogOf(page).getByTestId('linked-load').click();
  await expect(dialogOf(page)).toHaveCount(0);
  const picture = point.getByRole('img', { name: 'Zustände' });
  await expect(picture).toBeVisible();
  expect(await picture.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBe(2048);
  // Its address opened in a tab is a picture, never a drawing that could run a script with what this app may read.
  const shown = page.waitForEvent('popup');
  await picture.evaluate((el) => window.open((el as HTMLImageElement).src));
  const tab = await shown;
  await tab.waitForLoadState();
  expect(await tab.evaluate(() => document.contentType)).toBe('image/png');
  await tab.close();
  // The path is read again after a tick: what is loaded stays.
  await unfold(page, 'book');
  await page.locator('li[data-point="book"]').getByRole('button', { name: 'Learned' }).click();
  await expect(page.locator('li[data-point="book"]')).toHaveAttribute('data-state', 'learned');
  await unfold(page, 'async');
  await expect(picture).toBeVisible();
  // Large, or to save: a drawing is never opened as a page of its own.
  await point.getByRole('button', { name: 'Open the picture: Zustände' }).click();
  await expect(dialogOf(page).getByRole('img', { name: 'states.svg' })).toBeVisible();
  await expect(dialogOf(page).getByTestId('linked-save')).toBeVisible();
  await expect(dialogOf(page).getByTestId('linked-open')).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('picture.png') });
});

test('only the way there is is offered: a book that is not on the PC', async ({ page }) => {
  await open(page);
  await openPath(page);
  await unfold(page, 'rustlings');
  await page.locator('li[data-point="rustlings"]').getByTestId('point-file').click();
  await expect(dialogOf(page).getByTestId('linked-no')).toHaveText('This file is not on the PC (any more).');
  await expect(dialogOf(page).getByTestId('linked-github')).toBeVisible();
  await expect(dialogOf(page).getByTestId('linked-load')).toHaveCount(0);
});

test('a task lists the files its text links to; a page with a script is only saved, never opened', async ({ page }) => {
  await open(page);
  await page.locator('[data-id="kitchen/fix-the-tap"]').click();
  const files = page.getByTestId('linked-files');
  await expect(files.getByRole('button')).toHaveText(['washer.html (1 kB)', 'lost.pdf', 'film.pdf (900 MB)']);
  await files.getByRole('button', { name: 'film.pdf' }).click();
  await expect(dialogOf(page).getByTestId('linked-no')).toHaveText('The file is too large to load onto the phone.');
  await dialogOf(page).getByRole('button', { name: 'Close' }).click();
  await files.getByRole('button', { name: 'washer.html' }).click();
  await dialogOf(page).getByTestId('linked-load').click();
  // The hub gives it as plain text: its source is shown, nothing of it runs.
  const shown = page.waitForEvent('popup');
  await dialogOf(page).getByTestId('linked-open').click();
  const tab = await shown;
  await expect(tab.locator('body')).toContainText('<script>document.title = "ran"</script>');
  expect(await tab.title()).not.toBe('ran');
});

test('the remembered choice: load at once, GitHub at once, and the question where the way is not there', async ({ page, context }) => {
  await context.route('https://github.com/**', (route) => route.fulfill({ contentType: 'text/html', body: 'github' }));
  await open(page);
  await expect(page.getByTestId('linked-setting')).toHaveCount(0);
  await choose(page, 'Load from the PC');
  await openPath(page);
  const link = page.locator('li[data-point="async"]').getByRole('link', { name: 'Klabnik' });
  await link.click();
  await expect(dialogOf(page).getByTestId('linked-open')).toBeVisible();
  await dialogOf(page).getByRole('button', { name: 'Close' }).click();

  await choose(page, 'Open on GitHub');
  await openPath(page);
  const before = (await reads(page)).length;
  const popup = context.waitForEvent('page');
  await link.click();
  expect((await popup).url()).toContain('https://github.com/example-garden/Literatur/');
  await expect(dialogOf(page)).toHaveCount(0);
  await page.locator('li[data-point="async"]').getByRole('button', { name: /Zustände/ }).click();
  await expect(dialogOf(page).getByTestId('linked-load')).toBeVisible();
  expect(await reads(page)).toHaveLength(before);
});
