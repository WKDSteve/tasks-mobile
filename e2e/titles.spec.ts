import type { Page } from '@playwright/test';
import { expect, go, open, openArea, showPart, test } from './fixtures';

// The header names the view that is shown, by the name its menu entry or its heading has, in the colour of its area;
// the head of a day names its date once.

const LANGS = [
  { locale: 'en-US', decide: 'Decisions', order: 'Working order', calendar: 'Task calendar', brief: 'Report', questions: 'Question cards', day: /^Today, \w{3}, \w{3} \d{1,2}, \d{4}$/ },
  { locale: 'de-DE', decide: 'Entscheidungen', order: 'Arbeitsreihenfolge', calendar: 'Tasks-Kalender', brief: 'Bericht', questions: 'Fragekarten', day: /^Heute, \w{2}, \d{2}\.\d{2}\.\d{4}$/ },
] as const;

async function titled(page: Page, name: string, tone: string): Promise<void> {
  await expect(page.locator('header h1')).toHaveText(name);
  await expect(page.locator('header')).toHaveAttribute('data-tone', tone);
  await expect(page.locator('header .sign svg')).toBeVisible();
}

for (const words of LANGS) {
  test.describe(words.locale, () => {
    test.use({ locale: words.locale });

    test('the header names the view, and a day has its date once', async ({ page }) => {
      await open(page, '/', 'start');
      await page.evaluate(() => ((window as unknown as { __fakeHub: { briefOn: boolean } }).__fakeHub.briefOn = true));
      await page.locator('footer .again').click();
      await go(page, 'brief');
      await titled(page, words.brief, 'tasks');
      await go(page, 'decide');
      await titled(page, words.decide, 'tasks');
      await go(page, 'workorder');
      await titled(page, words.order, 'tasks');
      await go(page, 'taskcalendar');
      await titled(page, words.calendar, 'tasks');

      await openArea(page, 'learn');
      await showPart(page, 'learn', 'questions');
      await page.getByTestId('learn-questions-open').click();
      await titled(page, words.questions, 'learn');

      await openArea(page, 'office');
      await expect(page.locator('#meetday-title')).toHaveText(words.day);
    });
  });
}
