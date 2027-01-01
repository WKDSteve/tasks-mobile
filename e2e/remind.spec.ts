import AxeBuilder from '@axe-core/playwright';
import { expect, fakeHub, open, test, taskPart } from './fixtures';

// The reminder of a task, set on the phone: a day, and a time only with a day (the engine refuses a time alone).

async function writes(page: import('@playwright/test').Page): Promise<unknown[]> {
  return page.evaluate(() => (window as unknown as { __fakeHub: { writes: { op: unknown }[] } }).__fakeHub.writes.map((w) => w.op));
}

test('shows the reminder of a task with its day and time', async ({ page }) => {
  await open(page);
  await page.locator('[data-id="garden/water-the-plants"]').click();
  await taskPart(page, 'remind');
  await expect(page.getByTestId('remind-now')).toHaveText('Reminds on Jun 1, 2099 at 09:30.');
  await expect(page.getByLabel('Day', { exact: true })).toHaveValue('2099-06-01');
  await expect(page.getByLabel('Time (optional)')).toHaveValue('09:30');
});

test('a task shows one part at a time; the keys go through its tabs, and another task starts with its text', async ({ page }) => {
  await open(page);
  await page.locator('[data-id="garden/water-the-plants"]').click();
  const shown = page.locator('article [role="tabpanel"]:visible');
  await expect(shown).toHaveCount(1);
  await expect(page.getByTestId('task-body')).toBeVisible();
  await expect(page.getByTestId('remind')).toBeHidden();

  await page.locator('#task-tab-text').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#task-tab-remind')).toBeFocused();
  await expect(page.getByTestId('remind')).toBeVisible();
  await expect(shown).toHaveCount(1);
  // The last tab is beyond the edge of the strip: it is brought into view, and the page itself does not move sideways.
  await page.keyboard.press('End');
  const last = (await page.locator('#task-tab-sheets').boundingBox())!;
  expect(last.x + last.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await page.getByRole('button', { name: '← Back' }).click();
  await page.locator('[data-id="kitchen/fix-the-tap"]').click();
  await expect(page.locator('#task-tab-text')).toHaveAttribute('aria-selected', 'true');
});

test('offers a time only with a day, then sets, changes and removes the reminder', async ({ page }) => {
  await open(page);
  await page.locator('[data-id="kitchen/fix-the-tap"]').click();
  await taskPart(page, 'remind');
  await expect(page.getByTestId('remind-now')).toHaveText('No reminder.');
  // No day: no time to pick, and nothing to remove.
  await expect(page.getByLabel('Time (optional)')).toHaveCount(0);
  await expect(page.getByTestId('remind-remove')).toHaveCount(0);

  await page.getByLabel('Day', { exact: true }).fill('2026-12-24');
  await page.getByLabel('Time (optional)').fill('07:05');
  await page.getByRole('button', { name: 'Save reminder' }).click();
  await expect(page.getByTestId('remind-now')).toHaveText('Reminds on Dec 24, 2026 at 07:05.');
  expect(await writes(page)).toEqual([{ op: 'set', id: 'kitchen/fix-the-tap', patch: { remind: '2026-12-24', remind_at: '07:05' }, if_match: 'e1' }]);

  // Only the time changes: only the time is sent.
  await page.getByLabel('Time (optional)').fill('18:00');
  await page.getByRole('button', { name: 'Save reminder' }).click();
  await expect(page.getByTestId('remind-now')).toHaveText('Reminds on Dec 24, 2026 at 18:00.');
  expect((await writes(page))[1]).toEqual({ op: 'set', id: 'kitchen/fix-the-tap', patch: { remind_at: '18:00' }, if_match: 'e2' });

  // The time emptied: the summary of the day.
  await page.getByLabel('Time (optional)').fill('');
  await page.getByRole('button', { name: 'Save reminder' }).click();
  await expect(page.getByTestId('remind-now')).toHaveText('Reminds on Dec 24, 2026 (the summary of the day).');

  await page.getByTestId('remind-remove').click();
  await expect(page.getByTestId('remind-now')).toHaveText('No reminder.');
  await expect(page.getByLabel('Day', { exact: true })).toHaveValue('');
  await expect(page.getByLabel('Time (optional)')).toHaveCount(0);
  expect((await writes(page))[3]).toEqual({ op: 'set', id: 'kitchen/fix-the-tap', patch: { remind: null }, if_match: 'e4' });
});

test('a hub that takes only the status from a phone: said in words, the form goes back, the write waits to be dropped', async ({ page }) => {
  await open(page);
  await page.locator('[data-id="kitchen/fix-the-tap"]').click();
  await taskPart(page, 'remind');
  await fakeHub(page, { statusOnlyHub: true });
  await page.getByLabel('Day', { exact: true }).fill('2026-12-24');
  await page.getByRole('button', { name: 'Save reminder' }).click();
  await expect(page.getByTestId('notice')).toContainText('does not take reminders from the phone yet');
  await expect(page.getByTestId('remind-now')).toHaveText('No reminder.');
  await expect(page.getByLabel('Day', { exact: true })).toHaveValue('');
  await page.getByRole('button', { name: /^\d+ waiting$/ }).click();
  await expect(page.getByTestId('queue').locator('li')).toHaveAttribute('data-state', 'refused');
  await expect(page.getByTestId('queue')).toContainText('Fix the tap: reminder on Dec 24, 2026');
});

test('the reminder works with thumb and screen reader: 48 px, labels, axe', async ({ page }) => {
  await open(page);
  await page.locator('[data-id="garden/water-the-plants"]').click();
  await taskPart(page, 'remind');
  const small = await page.evaluate(() =>
    [...document.querySelectorAll('[data-testid="remind"] button, [data-testid="remind"] input')]
      .map((el) => ({ el: el.outerHTML.slice(0, 60), r: el.getBoundingClientRect() }))
      .filter(({ r }) => r.height < 47.5 || r.width < 47.5)
      .map(({ el }) => el),
  );
  expect(small).toEqual([]);
  await expect(page.getByRole('form', { name: 'Reminder' })).toBeVisible();
  // The hint is read with each field.
  await expect(page.getByLabel('Time (optional)')).toHaveAccessibleDescription(/A time needs a day/);
  const result = await new AxeBuilder({ page }).include('[data-testid="remind"]').analyze();
  expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
});
