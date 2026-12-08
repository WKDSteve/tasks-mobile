import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, fakeHub, open, test } from './fixtures';

// The task calendar on the phone: every task of the shown areas on the day of a chosen date, one list per day, open
// ones as buttons that open the task, finished ones with a check mark. The finished tasks come from the hub's
// `tasks.finished`; a task of an area that stays on the PC never shows, open or finished (MOB-02).

async function openCalendar(page: Page): Promise<void> {
  await page.getByTestId('open-calendar').click();
  await expect(page.getByRole('heading', { name: 'Task calendar' })).toBeVisible();
}

async function choose(page: Page, field: string, span: string): Promise<void> {
  await page.getByLabel('Date', { exact: true }).selectOption({ label: field });
  await page.getByLabel('Period', { exact: true }).selectOption({ label: span });
}

const today = (page: Page) => page.locator('[data-testid="cal-days"] section.day').first();

test('lists the tasks of a day by the chosen date, open and finished, and opens an open one', async ({ page }) => {
  await open(page);
  await openCalendar(page);

  // Start, by day: the open tasks that start today, none of an area that stays on the PC.
  await choose(page, 'start', 'Day');
  await expect(page.getByTestId('cal-today')).toBeDisabled();
  const day = today(page);
  await expect(day.locator('li[data-id="garden/water-the-plants"][data-done="false"]')).toBeVisible();
  await expect(day.locator('li[data-id="kitchen/fix-the-tap"]')).toHaveCount(0);
  expect(await page.content()).not.toContain('SECRET-MARKER');

  // The next day has the tap; back to today.
  await page.getByTestId('cal-next').click();
  await expect(today(page).locator('li[data-id="kitchen/fix-the-tap"]')).toBeVisible();
  await page.getByTestId('cal-today').click();

  // Finished, by day: the finished ones of today with their mark, none of a hidden area or an area without class.
  await choose(page, 'finished', 'Day');
  const done = today(page).locator('li[data-id="kitchen/clean-the-oven"][data-done="true"]');
  await expect(done).toBeVisible();
  await expect(done).toContainText('✓');
  await expect(done.getByRole('button')).toHaveCount(0);
  await expect(page.locator('li[data-id="garden/water-the-plants"]')).toHaveCount(0);
  expect(await page.content()).not.toContain('SECRET-MARKER');
  expect(await page.content()).not.toContain('UNCLASSIFIED-MARKER');
  await page.getByTestId('cal-prev').click();
  await expect(today(page).locator('li[data-id="garden/mow-the-lawn"][data-done="true"]')).toBeVisible();
  await page.getByTestId('cal-today').click();

  // Due, by month: a finished task carries its due day too (finished_dates); hiding the finished leaves only open ones.
  await choose(page, 'due', 'Month');
  await expect(page.locator('li[data-id="garden/mow-the-lawn"][data-done="true"]')).toBeVisible();
  await page.getByRole('checkbox', { name: 'Show finished' }).uncheck();
  await expect(page.locator('li[data-id="garden/mow-the-lawn"]')).toHaveCount(0);
  await page.getByRole('checkbox', { name: 'Show finished' }).check();

  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    const scan = await new AxeBuilder({ page }).analyze();
    expect(scan.violations, scheme).toEqual([]);
  }

  // A tap on an open task opens it; back returns to the calendar as it was.
  await choose(page, 'start', 'Week');
  await page.locator('li[data-id="garden/water-the-plants"] button').click();
  await expect(page.getByTestId('task-title')).toContainText('Water the plants');
  await page.getByRole('button', { name: '← Back' }).click();
  await expect(page.getByRole('heading', { name: 'Task calendar' })).toBeVisible();
  await expect(page.getByLabel('Date', { exact: true })).toHaveValue('start');
  await expect(page.getByLabel('Period', { exact: true })).toHaveValue('week');
});

test('a hub that does not give the finished tasks to a phone: the open ones, and a sentence why', async ({ page }) => {
  await open(page);
  await fakeHub(page, { finishedRoute: false });
  await openCalendar(page);
  await choose(page, 'start', 'Day');
  await expect(page.getByTestId('cal-no-finished')).toBeVisible();
  await expect(today(page).locator('li[data-id="garden/water-the-plants"][data-done="false"]')).toBeVisible();
  await choose(page, 'finished', 'Day');
  await expect(page.getByTestId('cal-no-finished')).toBeVisible();
  await expect(page.locator('li[data-done="true"]')).toHaveCount(0);
  await expect(page.getByTestId('cal-empty')).toBeVisible();
});

test('a session the hub forgot while reading the finished ones: a new session, and the finished ones read again', async ({ page }) => {
  await open(page);
  await openCalendar(page);
  await choose(page, 'finished', 'Day');
  await expect(today(page).locator('li[data-id="kitchen/clean-the-oven"][data-done="true"]')).toBeVisible();
  // The read of the day before meets a session the hub forgot: the page opens a new session by itself, and the
  // calendar asks that same question again, without a switch of the view. Whether the view sees the connection leave
  // `live` in between is a matter of timing; the rule that does not depend on it is `FinishedAsked` (unit-tested).
  await fakeHub(page, { forgetSessionOnFinished: true });
  await page.getByTestId('cal-prev').click();
  await expect(today(page).locator('li[data-id="garden/mow-the-lawn"][data-done="true"]')).toBeVisible();
  await expect(page.getByTestId('cal-finished-failed')).toHaveCount(0);
  await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'live');
  // The hub did forget the session on that read (the switch is used up), so this was the new session's read.
  expect(await page.evaluate(() => (window as unknown as { __fakeHub: { forgetSessionOnFinished: boolean } }).__fakeHub.forgetSessionOnFinished)).toBe(false);
});

test('offline it shows the open tasks of the kept list and says the finished ones need the PC', async ({ page }) => {
  await open(page);
  await openCalendar(page);
  await page.getByRole('button', { name: '← List' }).click();
  await fakeHub(page, { offline: true });
  await page.getByRole('button', { name: 'Reload' }).click();
  await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'offline');
  await openCalendar(page);
  await choose(page, 'start', 'Day');
  await expect(page.getByTestId('cal-finished-offline')).toBeVisible();
  await expect(today(page).locator('li[data-id="garden/water-the-plants"]')).toBeVisible();
});

test('says that older finished tasks are missing when the hub read only the newest (partial)', async ({ page }) => {
  await open(page);
  await openCalendar(page);
  await fakeHub(page, { finishedPartial: true });
  await choose(page, 'finished', 'Day');
  await expect(today(page).locator('li[data-id="kitchen/clean-the-oven"][data-done="true"]')).toBeVisible();
  await expect(page.getByTestId('cal-finished-cut')).toBeVisible();
  await expect(page.getByTestId('cal-finished-failed')).toHaveCount(0);
});

test('asks a busy hub once more after a moment, and says the finished ones failed when it stays busy', async ({ page }) => {
  await open(page);
  await openCalendar(page);
  // The day is chosen first, with the hub not busy: a question the choice passed over is not asked again later.
  await choose(page, 'finished', 'Day');
  await expect(today(page).locator('li[data-id="kitchen/clean-the-oven"][data-done="true"]')).toBeVisible();
  // Busy once for the day before: the second question is answered, nothing is said.
  await fakeHub(page, { busyOnFinished: 1 });
  await page.getByTestId('cal-prev').click();
  await expect(today(page).locator('li[data-id="garden/mow-the-lawn"][data-done="true"]')).toBeVisible();
  await expect(page.getByTestId('cal-finished-failed')).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __fakeHub: { busyOnFinished: number } }).__fakeHub.busyOnFinished)).toBe(0);
  // Busy twice for the day before that: the calendar says it as any failed read.
  await fakeHub(page, { busyOnFinished: 2 });
  await page.getByTestId('cal-prev').click();
  await expect(page.getByTestId('cal-finished-failed')).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __fakeHub: { busyOnFinished: number } }).__fakeHub.busyOnFinished)).toBe(0);
});
