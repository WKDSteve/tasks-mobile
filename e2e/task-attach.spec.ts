import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { allowMicrophone, expect, fakeHub, holdMicrophone, hubBackAndSend, microphoneReleased, open, test } from './fixtures';

// A photo and a voice note at a task that is there already: sent at once, kept without the PC and sent later, and never
// lost when the PC does not take them (the task finished meanwhile, its area not released any more).

/** The smallest PNG: one pixel. */
const PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8cfc0f01f0005000201a5ad6f0b0000000049454e44ae426082',
  'hex',
);
const PLANTS = 'garden/water-the-plants';

interface Hub {
  uploads: { id: string; name: string; type: string; size: number }[];
  offline: boolean;
  finish(id: string): void;
  withdraw(area: string): void;
}
// Right after a reload the fake hub may not be there yet: a poll has to see "nothing yet", not an error.
const uploads = (page: Page) => page.evaluate(() => (window as unknown as { __fakeHub?: Hub }).__fakeHub?.uploads ?? []);

async function openPlants(page: Page): Promise<void> {
  await page.locator(`[data-id="${PLANTS}"]`).click();
  await expect(page.getByTestId('task-attach')).toBeVisible();
}

async function pickPhoto(page: Page, buffer = PNG): Promise<void> {
  const chooser = page.waitForEvent('filechooser');
  await page.getByTestId('task-photo').click();
  await (await chooser).setFiles({ name: 'IMG_0001.png', mimeType: 'image/png', buffer });
}

/** The hub is away, and the page knows it, with the task open. */
async function withoutHub(page: Page): Promise<void> {
  await fakeHub(page, { offline: true });
  await page.getByRole('button', { name: 'Reload' }).click();
  await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'offline');
}

/** A picture for a person to look at, only when asked for. */
async function shot(page: Page, name: string): Promise<void> {
  if (process.env['TM_SHOTS']) await page.screenshot({ path: `${process.env['TM_SHOTS']}/${name}.png`, fullPage: true });
}

test('a photo and a voice note go to the opened task at once', async ({ page }) => {
  test.slow(); // the fake microphone of a loaded machine can take over ten seconds to answer
  await open(page);
  await openPlants(page);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await shot(page, 'light');
  await pickPhoto(page);
  await expect(page.getByTestId('notice')).toContainText('Attached to “Water the plants”');
  await page.getByTestId('task-voice').click();
  await expect(page.getByTestId('task-voice-stop')).toHaveAttribute('data-state', 'recording', { timeout: 30_000 });
  await expect(page.getByTestId('task-photo')).toBeDisabled();
  await expect(page.getByTestId('task-voice-stop')).toContainText('0:01', { timeout: 15_000 });
  await shot(page, 'recording');
  await page.getByTestId('task-voice-stop').click();
  await expect.poll(async () => (await uploads(page)).length).toBe(2);
  const sent = await uploads(page);
  expect(sent.map((u) => u.id)).toEqual([PLANTS, PLANTS]);
  expect(sent[0]!.name).toMatch(/^photo-\d{4}-\d{2}-\d{2}-\d{4}-[A-Za-z0-9]{6}\.png$/);
  expect(sent[1]!.name).toMatch(/^voice-.*\.webm$/);
  expect(sent[1]!.size).toBeGreaterThan(0);
  await expect(page.getByTestId('task-files')).toHaveCount(0);
});

test('without the PC the file waits at the task, outlives a reload and is sent later', async ({ page }) => {
  await open(page);
  await openPlants(page);
  await withoutHub(page);
  await pickPhoto(page);
  await expect(page.getByTestId('notice')).toContainText('The attachment waits for the PC: “Water the plants”');
  await expect(page.getByTestId('task-files').locator('li')).toContainText('waiting');
  expect(await uploads(page)).toEqual([]);
  await shot(page, 'waiting');
  await page.reload();
  await expect.poll(async () => (await uploads(page)).map((u) => u.id)).toEqual([PLANTS]);
});

test('sent later, the notice says so', async ({ page }) => {
  await open(page);
  await openPlants(page);
  await withoutHub(page);
  await pickPhoto(page);
  await page.getByTestId('task-files-look').click();
  await expect(page.getByTestId('queue')).toContainText('Water the plants: attachment photo-');
  await hubBackAndSend(page);
  await expect(page.getByTestId('notice')).toContainText('Attached to “Water the plants”');
  expect((await uploads(page)).map((u) => u.id)).toEqual([PLANTS]);
});

for (const [why, change] of [
  ['the task was finished on the PC meanwhile', (id: string) => (window as unknown as { __fakeHub: Hub }).__fakeHub.finish(id)],
  ['the area is no longer released', (id: string) => (window as unknown as { __fakeHub: Hub }).__fakeHub.withdraw(id.split('/')[0]!)],
] as const) {
  test(`${why}: the file stays, the reason is there, and it can be saved`, async ({ page }) => {
    await open(page);
    await openPlants(page);
    await withoutHub(page);
    await pickPhoto(page);
    await expect(page.getByTestId('task-files')).toBeVisible();
    await page.evaluate(change, PLANTS);
    await page.getByTestId('task-files-look').click();
    await hubBackAndSend(page);
    await expect(page.getByTestId('notice')).toContainText('Not confirmed: attachment to “Water the plants”');
    const left = page.getByTestId('queue').locator('li[data-state="refused"]');
    await expect(left.getByTestId('file-left')).toContainText('The task was finished on the PC meanwhile, or its area is no longer released');
    await shot(page, `left-${why.split(' ')[1]}`);
    const download = page.waitForEvent('download');
    await left.getByRole('link', { name: 'Save the photo' }).click();
    expect((await download).suggestedFilename()).toMatch(/^photo-.*\.png$/);
    expect(await uploads(page)).toEqual([]);
    await left.getByRole('button', { name: 'Drop' }).click();
    await expect(page.getByText('Nothing waits.')).toBeVisible();
  });
}

test('a file over 25 MB is refused at the button, and nothing waits', async ({ page }) => {
  await open(page);
  await openPlants(page);
  await pickPhoto(page, Buffer.alloc(25 * 1024 * 1024 + 1, 1));
  await expect(page.getByTestId('file-problem')).toContainText('The file is too large (at most 25 MB).');
  await shot(page, 'too-large');
  await expect(page.getByTestId('task-files')).toHaveCount(0);
  expect(await uploads(page)).toEqual([]);
  // The next file that fits takes the word away.
  await pickPhoto(page);
  await expect(page.getByTestId('notice')).toContainText('Attached to');
  await expect(page.getByTestId('file-problem')).toHaveCount(0);
});

test('a recording running when the task is left goes to that task', async ({ page }) => {
  test.slow();
  await holdMicrophone(page);
  await open(page);
  await openPlants(page);
  await page.getByTestId('task-voice').click();
  await allowMicrophone(page);
  await expect(page.getByTestId('task-voice-stop')).toHaveAttribute('data-state', 'recording', { timeout: 30_000 });
  await expect(page.getByTestId('task-voice-stop')).toContainText('0:01', { timeout: 15_000 });
  await page.getByRole('button', { name: 'List', exact: true }).click();
  await expect(page.getByTestId('notice')).toContainText('Attached to “Water the plants”');
  expect((await uploads(page)).map((u) => u.id)).toEqual([PLANTS]);
  await expect.poll(() => microphoneReleased(page)).toBe(true);
});

test('a device that may not change a task gets no buttons', async ({ page }) => {
  await open(page);
  await fakeHub(page, { deviceLevel: 'create' });
  await page.getByRole('button', { name: 'Reload' }).click();
  await page.locator(`[data-id="${PLANTS}"]`).click();
  await expect(page.getByTestId('no-change')).toBeVisible();
  await expect(page.getByTestId('task-attach')).toHaveCount(0);
});

test('dark, German and narrow: nothing runs over the edge', async ({ browser }) => {
  for (const [name, colorScheme, width] of [['dark', 'dark', 412], ['narrow', 'light', 320]] as const) {
    const context = await browser.newContext({ colorScheme, locale: 'de-DE', viewport: { width, height: 800 } });
    const page = await context.newPage();
    await page.goto('/');
    await page.getByRole('button', { name: 'Liste', exact: true }).click();
    await openPlants(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await shot(page, name);
    await context.close();
  }
});
