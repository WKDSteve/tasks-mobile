import type { Page } from '@playwright/test';
import { expect, fakeHub, open, openArea, smallTargets as small, test, go, showPart, unfold, device } from './fixtures';

// MUI-02: every control of every screen is at least 44 px high and wide, and nothing is offered by hover or key only.
// A link inside a sentence is not a target of its own (WCAG 2.5.8, inline); a tick or a radio counts with its label.

const found: Record<string, string[]> = {};

/** The screen named is there (its marker), and what is too small on it is noted. */
async function look(page: Page, name: string, marker?: string): Promise<void> {
  if (marker) await expect(page.locator(marker).first()).toBeVisible();
  const list = await small(page);
  if (list.length > 0) found[name] = [...new Set(list)];
}

const home = async (page: Page, name: 'Today' | 'List' | 'New' | 'Learn') => {
  if (name === 'Learn') await openArea(page, 'learn');
  else if (name === 'New') await page.getByRole('button', { name, exact: true }).click();
  else await go(page, name.toLowerCase());
};

test('every target of every screen is at least 44 px', async ({ page }) => {
  await open(page, '/', 'start');
  await look(page, 'today', '[data-testid="today-tiles"]');

  // the short report of the PC, where the hub offers it
  await page.evaluate(() => ((window as unknown as { __fakeHub: { briefOn: boolean } }).__fakeHub.briefOn = true));
  await page.getByRole('button', { name: 'Reload', exact: true }).click();
  await go(page, 'brief');
  await look(page, 'brief', 'h2');
  await home(page, 'Today');

  await go(page, 'contacts');
  await look(page, 'contacts', '[data-testid="contacts"]');
  await page.locator('[data-contact="garden/anna-berger"]').click();
  await look(page, 'contact', '[data-testid="contact-name"]');
  await page.getByTestId('contact-edit').click();
  await look(page, 'contactform', '[data-testid="contact-save"]');

  await home(page, 'Today');
  await go(page, 'clock');
  await look(page, 'worktime', '[data-testid="worktime-now"]');

  await home(page, 'Today');
  await go(page, 'checklists');
  await look(page, 'checklists', '[data-list]');
  await page.locator('[data-list="_list-einkauf"]').click();
  await look(page, 'checklist', '[data-testid="list-add"]');

  await home(page, 'Today');
  await page.getByTestId('meetings').locator('[data-meeting="garden/zaun-besprechen"]').click();
  await look(page, 'meeting', '[data-testid="meeting-back"]');
  await showPart(page, 'meeting', 'people');
  await look(page, 'meeting-people', '[data-testid="participants"]');
  await page.getByTestId('meeting-back').click();
  await home(page, 'Today');
  await page.getByTestId('meetings').locator('[data-meeting-day]').first().click();
  await look(page, 'meetingday', '[data-testid="meeting-day"]');
  await showPart(page, 'meetday', 'grid');
  await look(page, 'meetingday-grid', '[data-testid="meetday-grid"]');
  await go(page, 'meetings');
  await look(page, 'meetings');

  await home(page, 'Today');
  await go(page, 'read');
  await page.getByTestId('reports-filter').click();
  await look(page, 'reports', '[data-testid="reports-kind"]');
  await page.getByTestId('reports').locator('[data-report]').first().click();
  await look(page, 'report', '[data-testid="report-title"]');

  await home(page, 'List');
  await look(page, 'list', '[data-id]');
  await go(page, 'taskcalendar');
  await look(page, 'taskcalendar', '[data-testid="cal-today"]');
  await home(page, 'List');
  await go(page, 'workorder');
  await look(page, 'workorder', '[data-testid="order-list"]');
  await page.getByLabel('Area', { exact: true }).selectOption('kitchen');
  await page.getByTestId('order-arrange').click();
  await look(page, 'workorder-arrange', '[data-testid="order-grip"]');
  await home(page, 'List');
  await go(page, 'decide');
  await look(page, 'decisions', '[data-testid="decisions-left"]');
  await home(page, 'List');
  await page.locator('[data-id="garden/water-the-plants"]').click();
  await look(page, 'task', '[data-testid="task-title"]');
  await page.getByRole('button', { name: 'Finish …' }).click();
  await look(page, 'finish-dialog', '[data-testid="done-preview"]');
  await page.getByRole('button', { name: 'Cancel' }).click();

  await home(page, 'New');
  await look(page, 'capture', 'textarea, input');

  await home(page, 'Learn');
  await look(page, 'learn', '[data-testid="learn-steps"]');
  await showPart(page, 'learn', 'figures');
  await look(page, 'learn-figures', '[data-testid="learn-live"]');
  await showPart(page, 'learn', 'questions');
  await look(page, 'learn-questions', '[data-testid="learn-questions-open"]');
  await page.getByTestId('learn-questions-open').click();
  await look(page, 'questions', '[data-testid="questions-start"]');
  await page.getByTestId('questions-start').click();
  await page.getByTestId('question-compare').click();
  await look(page, 'question-card', '[data-testid="question-known"]');
  await home(page, 'Learn');
  await go(page, 'paths');
  await look(page, 'paths', '[data-testid="paths"]');
  await page.getByTestId('paths').getByRole('button', { name: /Rust lernen/ }).click();
  await look(page, 'path', '[data-testid="path-title"]');
  for (const point of ['book', 'async', 'rustlings']) {
    await unfold(page, point);
    await look(page, `path-${point}`);
  }
  await page.getByTestId('point-more').click();
  await look(page, 'path-more');
  await home(page, 'Learn');
  await go(page, 'map');
  await look(page, 'pathmap', '[data-boxitem]');
  await showPart(page, 'pathmap', 'list');
  await look(page, 'pathmap-list');

  await fakeHub(page, { offline: true });
  await home(page, 'New');
  await page.getByLabel('Title').fill('waits');
  await page.getByRole('button', { name: 'Create' }).click();
  await page.getByRole('button', { name: /^\d+ waiting$/ }).click();
  await look(page, 'queue', '[data-testid="queue-count"], [data-testid="queue"]');
  await device(page);
  await look(page, 'device', '[data-device="push"]');
  for (const one of ['push', 'update', 'linked', 'mirror', 'export', 'local'] as const) {
    await device(page, one);
    await look(page, `device-${one}`, '[data-testid="device-back"]');
  }
  await device(page);
  await page.getByRole('button', { name: 'Disconnect and delete the data' }).click();
  await look(page, 'forget-dialog', '[data-testid="forget-confirm"]');

  await page.goto('/?milestone=garden%2Frelease-1');
  await look(page, 'milestone', '[data-testid="milestone-title"]');

  expect(found).toEqual({});
});
