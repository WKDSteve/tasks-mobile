import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import { expect, open, test } from './fixtures';

// The competence map drawn on the phone (Pixel 7 viewport, touch): the paths as boxes, an arrow per requirement, a
// requirement of a private area as a neutral box without title or id. One finger moves it, two fingers zoom it, a tap
// on a box opens the path and back returns to the same place; without pointing, the list of boxes (shown when a key
// reaches it) opens a path too.

async function openMap(page: Page): Promise<void> {
  await open(page, '/', 'start');
  await page.getByRole('button', { name: 'Learn' }).click();
  await page.getByTestId('learn-pathmap').click();
  await expect(page.getByRole('heading', { name: 'Competence map' })).toBeVisible();
}

const scale = async (canvas: Locator) => Number(await canvas.getAttribute('data-k'));
const transform = (page: Page) => page.locator('[data-testid="pathmap-canvas"] svg > g').getAttribute('transform');

async function centre(box: Locator): Promise<{ x: number; y: number }> {
  const b = (await box.boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

/** Touches on the screen as Chrome gets them from a finger (CDP), `points` per step. */
async function touch(page: Page, steps: { x: number; y: number }[][]): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  const [first, ...rest] = steps;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: first!.map((p, id) => ({ ...p, id })) });
  for (const points of rest) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points.map((p, id) => ({ ...p, id })) });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

test('draws the paths as boxes with arrows, and a requirement not released as a neutral box', async ({ page }) => {
  await openMap(page);
  await expect(page.getByRole('button', { name: 'As map' })).toHaveAttribute('aria-pressed', 'true');
  const canvas = page.getByTestId('pathmap-canvas');
  await expect(canvas).toHaveAccessibleName('Drawn competence map');
  await expect(canvas.locator('[data-box="p:garden/lernpfad-rust"]')).toContainText('Rust lernen');
  await expect(canvas.locator('[data-box="p:garden/lernpfad-rust"]')).toContainText('not started !');
  await expect(canvas.locator('[data-box="p:garden/lernpfad-c"]')).toContainText('finished');
  const hidden = canvas.locator('[data-kind="hidden"]');
  await expect(hidden).toHaveCount(1);
  await expect(hidden).toHaveText('?');
  await expect(canvas.locator('[data-edge]')).toHaveCount(2);
  await expect(canvas.locator('path.edge.met:not(.soft)')).toHaveCount(1);
  await expect(canvas.locator('path.edge.open.soft')).toHaveCount(1);
  // The box of C stands above the one of Rust (Rust builds on it).
  const [c, rust] = [await centre(canvas.locator('[data-box="p:garden/lernpfad-c"]')), await centre(canvas.locator('[data-box="p:garden/lernpfad-rust"]'))];
  expect(c.y).toBeLessThan(rust.y);
  expect(await page.content()).not.toContain('SECRET-MARKER');
  expect(await page.content()).not.toContain('lernpfad-geheim');
  // The page itself never scrolls sideways on the phone.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    const scan = await new AxeBuilder({ page }).analyze();
    expect(scan.violations, scheme).toEqual([]);
  }

  // Finished paths hidden: no box, no arrow to it.
  await page.getByRole('checkbox', { name: 'Hide finished' }).check();
  await expect(canvas.locator('[data-box="p:garden/lernpfad-c"]')).toHaveCount(0);
  await expect(canvas.locator('[data-edge]')).toHaveCount(1);
  await page.getByRole('checkbox', { name: 'Hide finished' }).uncheck();
});

test('moves with one finger, zooms with two and the buttons, and a tap opens the path', async ({ page }) => {
  await openMap(page);
  const canvas = page.getByTestId('pathmap-canvas');
  await expect(canvas.locator('[data-box="p:garden/lernpfad-rust"]')).toBeVisible();
  const k0 = await scale(canvas);

  // One finger: moved, the same size.
  // In the middle of the screen: the bar of the page lies over its lower edge.
  await canvas.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const before = await transform(page);
  const at = await centre(canvas);
  await touch(page, [[at], [{ x: at.x + 20, y: at.y + 10 }], [{ x: at.x + 60, y: at.y + 40 }]]);
  await expect.poll(() => transform(page)).not.toBe(before);
  expect(await scale(canvas)).toBe(k0);
  await expect(page.getByRole('heading', { name: 'Competence map' })).toBeVisible();

  // Two fingers apart: larger.
  await touch(page, [
    [
      { x: at.x - 30, y: at.y },
      { x: at.x + 30, y: at.y },
    ],
    [
      { x: at.x - 60, y: at.y },
      { x: at.x + 60, y: at.y },
    ],
    [
      { x: at.x - 90, y: at.y },
      { x: at.x + 90, y: at.y },
    ],
  ]);
  await expect.poll(() => scale(canvas)).toBeGreaterThan(k0 * 2);

  // The buttons zoom too; "Show all" brings the whole map back.
  const k1 = await scale(canvas);
  await page.getByRole('button', { name: 'Zoom out' }).click();
  await expect.poll(() => scale(canvas)).toBeLessThan(k1);
  await page.getByRole('button', { name: 'Show all' }).click();
  await expect.poll(() => scale(canvas)).toBe(k0);

  // A tap on the box of Rust opens the path; back returns to the map where it stood.
  await page.getByRole('button', { name: 'Zoom in' }).click();
  const placed = await transform(page);
  await canvas.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const rust = await centre(canvas.locator('[data-box="p:garden/lernpfad-rust"] .frame'));
  await page.touchscreen.tap(rust.x, rust.y);
  await expect(page.getByTestId('path-title')).toContainText('Rust lernen');
  await page.getByRole('button', { name: '← Competence map' }).click();
  await expect(page.getByTestId('pathmap-canvas')).toBeVisible();
  await expect.poll(() => transform(page)).toBe(placed);

  // A tap on the neutral box opens nothing.
  await canvas.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const ghost = await centre(canvas.locator('[data-kind="hidden"] .frame'));
  await page.touchscreen.tap(ghost.x, ghost.y);
  await expect(page.getByRole('heading', { name: 'Competence map' })).toBeVisible();
});

test('without pointing: the list of boxes opens a path, and the choice of list or map is kept', async ({ page }) => {
  await openMap(page);
  const boxes = page.getByRole('region', { name: 'Boxes of the map' });
  await expect(boxes.getByRole('listitem')).toHaveCount(3);
  await expect(boxes).toContainText('requirement not released');
  const item = boxes.getByRole('button', { name: 'Rust lernen, not started' });
  await item.focus();
  await expect(item).toBeInViewport();
  const scan = await new AxeBuilder({ page }).analyze();
  expect(scan.violations).toEqual([]);
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('path-title')).toContainText('Rust lernen');
  await page.getByRole('button', { name: '← Competence map' }).click();

  await page.getByRole('button', { name: 'As list' }).click();
  await expect(page.locator('[data-path="garden/lernpfad-rust"]')).toBeVisible();
  await expect(page.getByTestId('pathmap-canvas')).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'live');
  await page.getByRole('button', { name: 'Learn' }).click();
  await page.getByTestId('learn-pathmap').click();
  await expect(page.getByRole('button', { name: 'As list' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('pathmap-canvas')).toHaveCount(0);
});
