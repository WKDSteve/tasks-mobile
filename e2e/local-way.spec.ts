import AxeBuilder from '@axe-core/playwright';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { expect, open, test } from './fixtures';

// The way "folder or repository on the phone", as far as the page goes today: its card beside pairing and the export
// file, the status line that names the way, and the question "send now?" after a task was made. The folder is the fake
// one of the fake build (`src/lib/fakeLocalWay.ts`): nothing is read from the phone and nothing reaches GitHub.

async function fakeLocal(page: Page, change: { offline?: boolean; failNextSend?: boolean; cancelNextSetUp?: boolean; failNextSetUp?: string | null }): Promise<void> {
  await page.evaluate((c) => Object.assign((window as unknown as { __fakeLocal: object }).__fakeLocal, c), change);
}

async function setUp(page: Page, origin: 'folder' | 'github'): Promise<void> {
  await open(page, '/', 'start');
  await page.getByRole('button', { name: 'Waiting', exact: true }).click();
  await page.getByTestId(`local-${origin}`).click();
  await expect(page.getByTestId('local-status')).toHaveAttribute('data-origin', origin);
}

async function capture(page: Page, title: string): Promise<void> {
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await page.getByLabel('Title').fill(title);
  await page.getByLabel('Area').selectOption('garden');
  await page.getByRole('button', { name: 'Create' }).click();
  await expect(page.getByTestId('notice')).toContainText(title);
}

test('the card sets the way up from a folder, and the status line names it', async ({ page }) => {
  await open(page, '/', 'start');
  await expect(page.getByTestId('local-status')).toHaveCount(0);
  await page.getByRole('button', { name: 'Waiting', exact: true }).click();
  const card = page.getByTestId('local-way');
  await expect(card.getByRole('heading', { name: 'Folder or repository on the phone' })).toBeVisible();
  // The ways there were stay: the export file is still offered beside the card.
  await expect(page.getByTestId('export-file')).toBeAttached();
  await card.getByRole('button', { name: 'Choose a folder' }).click();
  await expect(page.getByTestId('local-status')).toContainText('Folder on the phone · on the phone only · as of');
  // Set up: the page is on Today, and the card is not offered a second time.
  await expect(page.getByRole('button', { name: 'Waiting', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Waiting', exact: true }).click();
  await expect(page.getByTestId('local-way')).toHaveCount(0);
});

test('going back out of the choice sets nothing up, and a failure is said at the card', async ({ page }) => {
  await open(page, '/', 'start');
  await page.getByRole('button', { name: 'Waiting', exact: true }).click();
  await fakeLocal(page, { cancelNextSetUp: true });
  await page.getByTestId('local-github').click();
  await expect(page.getByTestId('local-way')).toHaveAttribute('aria-busy', 'false');
  await expect(page.getByTestId('local-status')).toHaveCount(0);
  await expect(page.getByTestId('local-way-problem')).toHaveCount(0);
  await fakeLocal(page, { failNextSetUp: 'the token is not taken' });
  await page.getByTestId('local-github').click();
  await expect(page.getByTestId('local-way-problem')).toHaveText('That could not be set up: the token is not taken');
  await expect(page.getByTestId('local-status')).toHaveCount(0);
});

test('after a task was made the page asks "send now?"; Send sends, and the status line has nothing left', async ({ page }) => {
  await setUp(page, 'github');
  await expect(page.getByTestId('local-status')).toContainText('Folder on the phone · GitHub · as of');
  await capture(page, 'Buy seeds');
  const ask = page.getByTestId('send-now');
  await expect(ask).toBeVisible();
  await expect(ask.getByRole('heading', { name: 'Saved. Send now?' })).toBeVisible();
  await expect(ask).toContainText('1 change is on this phone only.');
  // A modal of the browser: the page behind it cannot be reached.
  expect(await ask.evaluate((d) => d.matches(':modal'))).toBe(true);
  await page.getByTestId('send-go').click();
  await expect(ask).toHaveCount(0);
  await expect(page.getByTestId('local-status')).toHaveAttribute('data-changes', '0');
  await expect(page.getByTestId('local-status')).not.toContainText('not sent');
});

test('Later and a close request keep the changes counted in the status line', async ({ page }) => {
  await setUp(page, 'github');
  await capture(page, 'Buy seeds');
  await page.getByTestId('send-later').click();
  await expect(page.getByTestId('send-now')).toHaveCount(0);
  await expect(page.getByTestId('local-status')).toContainText('1 change not sent');
  await capture(page, 'Buy soil');
  await expect(page.getByTestId('send-now')).toContainText('2 changes are on this phone only.');
  // Esc and the back gesture of Android are the same close request: "Later".
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('send-now')).toHaveCount(0);
  await expect(page.getByTestId('local-status')).toContainText('2 changes not sent');
});

test('a send that did not go out is said in the question, which stays; the changes are not lost', async ({ page }) => {
  await setUp(page, 'github');
  await capture(page, 'Buy seeds');
  await fakeLocal(page, { failNextSend: true });
  await page.getByTestId('send-go').click();
  await expect(page.getByTestId('send-now-state')).toHaveText('Sending did not work. The changes stay on the phone and are not lost.');
  await expect(page.getByTestId('send-now')).toBeVisible();
  await expect(page.getByTestId('local-status')).toHaveAttribute('data-changes', '1');
  await page.getByTestId('send-go').click();
  await expect(page.getByTestId('send-now')).toHaveCount(0);
  await expect(page.getByTestId('local-status')).toHaveAttribute('data-changes', '0');
});

test('without a network there is no question, and a folder on the phone only has none either', async ({ page }) => {
  await setUp(page, 'github');
  await fakeLocal(page, { offline: true });
  await capture(page, 'Buy seeds');
  await expect(page.getByTestId('local-status')).toContainText('1 change not sent');
  await expect(page.getByTestId('send-now')).toHaveCount(0);
});

test('a folder that is on the phone only asks nothing', async ({ page }) => {
  await setUp(page, 'folder');
  await capture(page, 'Buy seeds');
  await expect(page.getByTestId('local-status')).toHaveAttribute('data-changes', '1');
  await expect(page.getByTestId('send-now')).toHaveCount(0);
});

test('disconnecting takes the way with it: the status line is the old one, the card is offered again', async ({ page }) => {
  await setUp(page, 'github');
  await page.getByRole('button', { name: /Waiting/ }).click();
  await page.getByRole('button', { name: 'Disconnect and delete the data' }).click();
  await page.getByTestId('forget-confirm').getByRole('button', { name: 'Disconnect and delete the data' }).click();
  await expect(page.getByTestId('local-status')).toHaveCount(0);
  await page.getByRole('button', { name: /Waiting/ }).click();
  await expect(page.getByTestId('local-way')).toBeVisible();
});

test('the card, the status line and the question fit 320 px, light and dark, and pass axe', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await open(page, '/', 'start');
    await page.getByRole('button', { name: 'Waiting', exact: true }).click();
    await expect(page.getByTestId('local-way')).toBeVisible();
    expect((await new AxeBuilder({ page }).analyze()).violations, `card, ${scheme}`).toEqual([]);
    for (const id of ['local-folder', 'local-github']) {
      const box = await page.getByTestId(id).boundingBox();
      expect(box!.height, `${id} is a touch target`).toBeGreaterThanOrEqual(44);
    }
    await page.getByTestId('local-github').click();
    await capture(page, `Buy seeds ${scheme}`);
    await expect(page.getByTestId('send-now')).toBeVisible();
    expect((await new AxeBuilder({ page }).analyze()).violations, `question, ${scheme}`).toEqual([]);
    for (const id of ['send-later', 'send-go']) {
      const box = await page.getByTestId(id).boundingBox();
      expect(box!.height, `${id} is a touch target`).toBeGreaterThanOrEqual(44);
    }
    await page.getByTestId('send-later').click();
    expect((await new AxeBuilder({ page }).analyze()).violations, `status line, ${scheme}`).toEqual([]);
    // Nothing is wider than the phone.
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  }
});

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

test('the build a phone gets has no fake folder in it and offers nothing of the way', () => {
  const scripts = files('dist').filter((f) => f.endsWith('.js')).map((f) => readFileSync(f, 'utf8'));
  expect(scripts.length).toBeGreaterThan(2);
  for (const content of scripts) expect(content).not.toContain('__fakeLocal');
});
