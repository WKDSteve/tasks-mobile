import AxeBuilder from '@axe-core/playwright';
import { expect, open, openArea, test, go, showPart } from './fixtures';

// The page Lernen on the phone (synthetic vault): the tile My learning with its period by radios (kept on the device),
// the figures against as many days of the period before in words with a mark, and the next step of the running path,
// ticked on the way: learned at once, seen with a reason, an exercise through its sheet in the path; the tile counts it
// once the engine said yes (MOB-07). A path of a private area never reaches the page. axe in both themes.
test('the page Lernen: the period, the figures in words, a step ticked learned and one seen with a reason', async ({ page }) => {
  await open(page);
  await openArea(page, 'learn');
  await expect(page.getByRole('heading', { name: 'Learn', level: 1 })).toBeVisible();
  // one part at a time: the next step first, the figures when asked for
  await expect(page.getByTestId('learn-steps')).toBeVisible();
  await expect(page.getByTestId('learn-live')).toBeHidden();
  await showPart(page, 'learn', 'figures');
  await expect(page.getByTestId('learn-steps')).toBeHidden();
  const mine = page.getByRole('tabpanel', { name: 'Figures' });
  const period = mine.getByRole('group', { name: 'Period' });
  await expect(period.getByRole('radio')).toHaveCount(5);
  await expect(period.getByRole('radio', { name: 'Week' })).toBeChecked();
  expect(await page.content()).not.toContain('SECRET-MARKER');

  await period.getByRole('radio', { name: 'Today' }).check();
  const learned = mine.locator('[data-fig="learned"]');
  await expect(learned.locator('dd.big')).toHaveText('0');
  await expect(learned.locator('dd.cmp')).toContainText('same as yesterday');

  await showPart(page, 'learn', 'next');
  const steps = page.getByTestId('learn-steps');
  const step = steps.locator('li[data-step="garden/lernpfad-rust"]');
  await expect(step).toContainText('The Book lesen');
  await expect(step.getByRole('link', { name: 'The Book lesen' })).toHaveAttribute('rel', 'noopener noreferrer');
  await step.getByRole('button', { name: 'Learned: The Book lesen' }).click();
  // the next point of the path is next, and today counts the one ticked
  await expect(step).toContainText('Rustlings');
  await showPart(page, 'learn', 'figures');
  await expect(learned.locator('dd.big')).toHaveText('1');
  await expect(learned.locator('dd.cmp')).toHaveText(/▲\s+\+1 vs yesterday/);
  await expect(learned.locator('dd.cmp [aria-hidden="true"]')).toHaveText('▲');

  await showPart(page, 'learn', 'next');
  await step.getByRole('button', { name: 'Seen: Rustlings' }).click();
  const save = step.getByRole('button', { name: 'Save' });
  await expect(save).toBeDisabled();
  await step.getByLabel('Why only seen?').fill('kenne ich schon');
  // another part and back: what was typed is still there
  await showPart(page, 'learn', 'figures');
  await showPart(page, 'learn', 'next');
  await expect(step.getByLabel('Why only seen?')).toHaveValue('kenne ich schon');
  await save.click();
  await expect(step).toContainText('Async verstehen');

  // a point under {safety}: a yes first, then the reason; Cancel leaves it open
  await expect(step).toContainText('Safety: confirm first');
  await step.getByRole('button', { name: 'Learned: Async verstehen' }).click();
  await expect(step.getByRole('group', { name: 'This point concerns safety. Mark it learned?' })).toBeVisible();
  await step.getByRole('button', { name: 'Cancel' }).click();
  await step.getByRole('button', { name: 'Seen: Async verstehen' }).click();
  await step.getByRole('button', { name: 'Yes, mark it' }).click();
  await step.getByLabel('Why only seen?').fill('nur gelesen');
  await step.getByRole('button', { name: 'Save' }).click();
  // the exercise point of the path is next: the engine learns it only with its result (`needs_result`), so the page
  // offers no plain tick but leads to its sheet in the path (exercise.spec.ts), where the result is written
  await expect(step).toContainText('Übung: Leihen');
  await expect(step.getByRole('button', { name: 'Learned: Übung: Leihen' })).toHaveCount(0);
  await step.getByRole('button', { name: 'Enter the result: Übung: Leihen' }).click();
  await expect(page.getByTestId('path-title')).toContainText('Rust lernen');
  const sheet = page.getByTestId('exercise');
  await expect(sheet.getByRole('heading', { level: 1 })).toHaveText('Task: Übung: Leihen');
  await sheet.getByTestId('exercise-result').fill('https://example.org/commit/2');
  await sheet.getByRole('button', { name: 'Save with the result as learned' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.locator('li[data-point="borrow"]')).toHaveAttribute('data-state', 'learned');
  // back on the page Lernen: no step is left
  await openArea(page, 'learn');
  await expect(page.getByTestId('learn-steps-none')).toBeVisible();
  // the figures stand in one live region that stays
  await showPart(page, 'learn', 'figures');
  await expect(mine.getByTestId('learn-live')).toHaveAttribute('aria-live', 'polite');

  // kept on the device
  await page.reload();
  await openArea(page, 'learn');
  await showPart(page, 'learn', 'figures');
  await expect(mine.getByRole('radio', { name: 'Today' })).toBeChecked();

  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.emulateMedia({ colorScheme: 'dark' });
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  // the paths stand in the menu
  await go(page, 'paths');
  await expect(page.getByTestId('paths')).toContainText('Rust lernen');
});

test('"Open in the path" shows the point unfolded, and back on Learn the part is the one that was left', async ({ page }) => {
  await open(page);
  await openArea(page, 'learn');
  await page.getByRole('button', { name: 'Open in the path: The Book lesen' }).click();
  await expect(page.locator('li[data-point="book"]').getByTestId('point-line')).toHaveAttribute('aria-expanded', 'true');
  await openArea(page, 'learn');
  await showPart(page, 'learn', 'questions');
  await expect(page.locator('#learn-tab-questions')).toHaveText(/2$/);
  await page.getByTestId('learn-questions-open').click();
  await openArea(page, 'learn');
  await expect(page.locator('#learn-tab-questions')).toHaveAttribute('aria-selected', 'true');
  // the data read again leaves the part as it is
  await page.getByRole('button', { name: 'Reload', exact: true }).click();
  await expect(page.getByTestId('learn-questions-open')).toBeVisible();
});
