import AxeBuilder from '@axe-core/playwright';
import { expect, open, openArea, test, go, showPart, unfold } from './fixtures';

// The learning paths on the phone: the list of the shown areas (a path of a private area never reaches the page), one
// path as a tree, a point ticked as learned and another as looked at with a reason; the tree shows it once the engine
// said yes (MOB-07).
test('lists the learning paths, opens one and ticks its points', async ({ page }) => {
  await open(page);
  await openArea(page, 'learn');
  await go(page, 'paths');
  const list = page.getByTestId('paths');
  await expect(list.getByRole('button')).toHaveCount(1);
  await expect(list).toContainText('Rust lernen');
  await expect(list).toContainText('0 of 4 points');
  expect(await page.content()).not.toContain('SECRET-MARKER');
  await list.getByRole('button', { name: /Rust lernen/ }).click();

  await expect(page.getByTestId('path-title')).toContainText('Rust lernen');
  const book = page.locator('[data-point="book"]');
  // folded: a line with its name, and no row of buttons
  await expect(book.getByRole('button')).toHaveCount(1);
  await expect(page.locator('[data-point="basics"]')).toContainText('0 of 2');
  await unfold(page, 'book');
  await expect(book.getByRole('link', { name: 'The Book lesen' })).toHaveAttribute('rel', 'noopener noreferrer');
  await expect(book).toContainText('Kapitel 1 bis 4');
  await book.getByRole('button', { name: 'Learned' }).click();
  await expect(book).toHaveAttribute('data-state', 'learned');

  const rustlings = page.locator('[data-point="rustlings"]');
  await unfold(page, 'rustlings');
  // one at a time
  await expect(book.getByTestId('point-line')).toHaveAttribute('aria-expanded', 'false');
  await expect(book.getByRole('button')).toHaveCount(1);
  await rustlings.getByTestId('point-more').click();
  await expect(rustlings.getByRole('button', { name: 'Looked at' })).toBeFocused();
  await rustlings.getByRole('button', { name: 'Looked at' }).click();
  const save = rustlings.getByRole('button', { name: 'Save' });
  // Sent without a reason: said at the field, the focus there, the point not changed, the button still usable.
  await save.click();
  await expect(rustlings.getByTestId('point-reason')).toHaveAttribute('aria-invalid', 'true');
  await expect(rustlings.getByTestId('point-reason')).toBeFocused();
  await expect(rustlings).not.toHaveAttribute('data-state', 'seen');
  await expect(save).toBeEnabled();
  await rustlings.getByTestId('point-reason').fill('kenne ich schon');
  // another part, and the point folded and unfolded: what was typed is still there
  await showPart(page, 'path', 'about');
  await expect(page.getByTestId('points')).toBeHidden();
  await expect(page.getByTestId('path-body')).toBeVisible();
  await showPart(page, 'path', 'points');
  await unfold(page, 'book');
  await unfold(page, 'rustlings');
  await expect(rustlings.getByTestId('point-reason')).toHaveValue('kenne ich schon');
  await save.click();
  await expect(rustlings).toHaveAttribute('data-state', 'seen');
  await expect(rustlings).toContainText('kenne ich schon');
  // Both leaves below "Grundlagen" are closed: so is the point above them.
  await expect(page.locator('[data-point="basics"]')).toHaveAttribute('data-state', 'learned');
  await expect(page.locator('[data-point="basics"]')).toContainText('2 of 2');

  const scan = await new AxeBuilder({ page }).analyze();
  expect(scan.violations).toEqual([]);
});
