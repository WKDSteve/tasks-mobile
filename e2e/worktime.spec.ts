import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, fakeHub, open, openArea, test, go, showPart } from './fixtures';

// "Work from now" and "End now": the press counts with its time, with and without the PC, and the time that runs is in
// sight. The clock of the page stands still, so no test meets the end of a minute or of the day.

const at = (h: number, m: number) => new Date(2026, 11, 28, h, m);
const DAY = '2026-12-28';
const entries = (page: Page) =>
  page.evaluate(() => (window as unknown as { __fakeHub: { workEntries: { area: string; date: string; start: string; end?: string; open?: boolean }[] } }).__fakeHub.workEntries.map(({ area, date, start, end, open }) => ({ area, date, start, end, open })));

async function start(page: Page, h: number, m: number): Promise<void> {
  await page.clock.setFixedTime(at(h, m));
  await open(page, '/', 'start');
  await go(page, 'clock');
  await expect(page.getByTestId('worktime-now')).toBeVisible();
}

const begin = (page: Page) => page.getByRole('button', { name: 'Work from now' });
const end = (page: Page) => page.getByRole('button', { name: 'End now' });

async function connection(page: Page, offline: boolean): Promise<void> {
  await fakeHub(page, { offline });
  await page.getByRole('button', { name: 'Reload', exact: true }).click();
  await expect(page.getByTestId('connection')).toHaveAttribute('data-state', offline ? 'offline' : 'live');
}

test('begins work in the chosen area, shows the time that runs, and ends it', async ({ page }) => {
  await start(page, 8, 12);
  // Two areas and none used before: the page does not guess one.
  await expect(begin(page)).toBeDisabled();
  await page.getByLabel('Area', { exact: true }).selectOption('garden');
  await begin(page).click();
  await expect(page.getByTestId('worktime-now')).toContainText('Running since 08:12');
  await expect(page.getByTestId('worktime-length')).toHaveText('0:00');
  await expect(end(page)).toBeDisabled();
  await expect(page.getByTestId('worktime-now')).toContainText('Begun in this very minute');
  await expect.poll(() => entries(page)).toEqual([{ area: 'garden', date: DAY, start: '08:12', end: undefined, open: true }]);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await page.clock.setFixedTime(at(9, 45));
  // Back in front, the time is right at once.
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.getByTestId('worktime-length')).toHaveText('1:33');
  await end(page).click();
  await showPart(page, 'worktime', 'today');
  await expect(page.getByTestId('worktime-rows').getByRole('listitem')).toHaveText(/08:12 – 09:45.*garden.*1:33/s);
  await expect.poll(() => entries(page)).toEqual([{ area: 'garden', date: DAY, start: '08:12', end: '09:45', open: undefined }]);
  await expect(page.getByTestId('worktime-sum')).toHaveText('Together 1:33');
  await expect(page.getByText('Over the open areas only')).toBeVisible();
  // The area is the one used before now.
  await showPart(page, 'worktime', 'now');
  await expect(begin(page)).toBeEnabled();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  expect(await page.content()).not.toContain('SECRET-MARKER');
  expect(await page.evaluate(() => JSON.stringify({ ...localStorage }))).not.toContain('SECRET-MARKER');
});

test('both pressed without the PC arrive as one entry with the times of the presses', async ({ page }) => {
  await start(page, 8, 0);
  await page.getByLabel('Area', { exact: true }).selectOption('kitchen');
  await connection(page, true);
  await expect(page.getByTestId('worktime-offline')).toBeVisible();
  await begin(page).click();
  await expect(page.getByTestId('worktime-now')).toContainText('waits for the PC');
  await page.clock.setFixedTime(at(10, 30));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await end(page).click();
  await showPart(page, 'worktime', 'today');
  await expect(page.getByTestId('worktime-rows')).toContainText('08:00 – 10:30');
  await expect(page.getByTestId('queue-count')).toHaveText('1');
  await page.getByRole('button', { name: /^\d+ waiting$/ }).click();
  await expect(page.getByTestId('queue')).toContainText('08:00 to 10:30');
  expect(await entries(page)).toEqual([]);
  // It arrives later, with the times it was pressed at.
  await page.clock.setFixedTime(at(15, 0));
  await connection(page, false);
  await expect.poll(() => entries(page)).toEqual([{ area: 'kitchen', date: DAY, start: '08:00', end: '10:30', open: undefined }]);
});

test('work begun on the PC is ended without a connection, on the version that was read', async ({ page }) => {
  await start(page, 9, 0);
  await page.getByLabel('Area', { exact: true }).selectOption('garden');
  await begin(page).click();
  await expect(page.getByTestId('worktime-now')).toContainText('Running since 09:00');
  // Arrived and read again, not only pressed: a beginning still on its way would be ended in the queue.
  await expect.poll(() => entries(page)).toHaveLength(1);
  await expect(page.getByTestId('worktime-now')).not.toContainText('waits for the PC');
  await expect(page.getByTestId('worktime-now')).toContainText('Running since 09:00');
  await connection(page, true);
  await page.clock.setFixedTime(at(11, 0));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await end(page).click();
  await showPart(page, 'worktime', 'today');
  await expect(page.getByTestId('worktime-rows')).toContainText('09:00 – 11:00');
  await expect(page.getByTestId('worktime-rows')).toContainText('waits for the PC');
  await connection(page, false);
  await expect.poll(() => entries(page)).toEqual([{ area: 'garden', date: DAY, start: '09:00', end: '11:00', open: undefined }]);
  await expect(page.getByTestId('worktime-rows')).not.toContainText('waits for the PC');
});

test('a day changed on the PC meanwhile is not overwritten: the end stays under Waiting and is said', async ({ page }) => {
  await start(page, 9, 0);
  await page.getByLabel('Area', { exact: true }).selectOption('garden');
  await begin(page).click();
  await expect(page.getByTestId('worktime-now')).toContainText('Running since 09:00');
  // Arrived and read again, not only pressed: a beginning still on its way would be ended in the queue.
  await expect.poll(() => entries(page)).toHaveLength(1);
  await expect(page.getByTestId('worktime-now')).not.toContainText('waits for the PC');
  await expect(page.getByTestId('worktime-now')).toContainText('Running since 09:00');
  await connection(page, true);
  await page.evaluate(() => ((window as unknown as { __fakeHub: { workEntries: { etag: string }[] } }).__fakeHub.workEntries[0]!.etag = 'other'));
  await page.clock.setFixedTime(at(11, 0));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await end(page).click();
  await connection(page, false);
  await expect(page.getByTestId('worktime-stuck')).toBeVisible();
  await expect(page.getByTestId('worktime-now')).toContainText('Running since 09:00');
  await page.getByRole('button', { name: 'Look under "Waiting"' }).click();
  await expect(page.getByTestId('queue')).toContainText('ended at 11:00');
});

test('a beginning that arrived while the day cannot be read again is never told as no work', async ({ page }) => {
  await start(page, 9, 0);
  await page.getByLabel('Area', { exact: true }).selectOption('garden');
  await expect(page.getByTestId('worktime-now')).toContainText('No work is running.');
  await page.evaluate(() => {
    (window as unknown as { __fakeHub: { worktime: () => Promise<unknown> } }).__fakeHub.worktime = async () => ({ kind: 'nothing' });
  });
  await begin(page).click();
  await expect.poll(() => entries(page)).toHaveLength(1);
  await expect(page.getByTestId('worktime-now')).toContainText('not read here yet');
  await expect(page.getByTestId('worktime-now')).not.toContainText('No work is running.');
});

test('a beginning that arrived while the view was closed is not told as no work when the PC is gone again', async ({ page }) => {
  await start(page, 9, 0);
  await page.getByLabel('Area', { exact: true }).selectOption('garden');
  await expect(page.getByTestId('worktime-now')).toContainText('No work is running.');
  await connection(page, true);
  await begin(page).click();
  await expect(page.getByTestId('worktime-now')).toContainText('Running since 09:00');
  await openArea(page, 'tasks');
  await connection(page, false);
  await expect.poll(() => entries(page)).toHaveLength(1);
  await expect(page.getByTestId('queue-count')).toHaveCount(0);
  await connection(page, true);
  await go(page, 'clock');
  await expect(page.getByTestId('worktime-now')).toContainText('not read here yet');
});

test('an older hub: the page says so and offers nothing', async ({ page }) => {
  await page.clock.setFixedTime(at(9, 0));
  await open(page, '/', 'start');
  await page.evaluate(() => ((window as unknown as { __fakeHub: { worktimeRoute: boolean } }).__fakeHub.worktimeRoute = false));
  await go(page, 'clock');
  await expect(page.getByTestId('worktime-refused')).toBeVisible();
  await expect(begin(page)).toHaveCount(0);
});

test('a phone that may only read sees the time and gets no button to press', async ({ page }) => {
  await page.clock.setFixedTime(at(9, 0));
  await open(page, '/', 'start');
  await fakeHub(page, { deviceLevel: 'read' });
  await page.getByRole('button', { name: 'Reload', exact: true }).click();
  await go(page, 'clock');
  await expect(page.getByTestId('worktime-now')).toContainText('may not begin work');
  await expect(begin(page)).toBeDisabled();
});
