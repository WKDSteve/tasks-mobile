import AxeBuilder from '@axe-core/playwright';
import { expect, open, test, taskPart } from './fixtures';

// The places in code a task names (its section "Betrifft"), read only on the phone: by repo, with the repository and
// the file on GitHub in a new tab, the mark "outdated" where the docmap map no longer knows the place; an address that
// is not GitHub's is never drawn, and nothing opens the docmap page (that is the PC's).
test('the places in code of a task by repo, with GitHub only; axe', async ({ page }) => {
  await open(page);
  await page.locator('[data-id="garden/water-the-plants"]').click();
  await taskPart(page, 'code');
  const section = page.getByTestId('code-places');
  await expect(section.locator('[data-code-repo]')).toHaveCount(3);
  const garden = section.locator('[data-code-repo="garden"]');
  await expect(garden.locator('[data-code-github]')).toHaveAttribute('href', 'https://github.com/example-garden/garden');
  await expect(garden.locator('[data-code-github]')).toHaveAttribute('target', '_blank');
  await expect(garden.locator('[data-code-place="src/pump.rs#start"] code')).toHaveText('src/pump.rs#start');
  await expect(garden.locator('[data-code-place="src/pump.rs#start"] [data-code-file]')).toHaveAttribute(
    'href',
    'https://github.com/example-garden/garden/blob/HEAD/src/pump.rs',
  );
  await expect(garden.locator('[data-code-place="src/old_valve.rs"] [data-code-stale]')).toBeVisible();
  // what "outdated" means stands as text (a phone has no hover), and every link is a target of 44 px at least
  await expect(section.locator('[data-code-stale-note]')).toContainText('no longer knows this place');
  for (const link of await section.locator('a').all()) {
    const box = await link.boundingBox();
    expect(box && box.width >= 44 && box.height >= 44, `${await link.textContent()}: ${JSON.stringify(box)}`).toBe(true);
  }
  await expect(section.locator('[data-code-repo="sensors"] a')).toHaveCount(0);
  await expect(section.locator('[data-code-repo="evil"] a')).toHaveCount(0);
  await expect(section.locator('button')).toHaveCount(0);
  const result = await new AxeBuilder({ page }).include('[data-testid="code-places"]').analyze();
  expect(result.violations).toEqual([]);
});

test('a task without places has no such section', async ({ page }) => {
  await open(page);
  await page.locator('[data-id="kitchen/fix-the-tap"]').click();
  await expect(page.getByTestId('task-title')).toBeVisible();
  await expect(page.getByTestId('code-places')).toHaveCount(0);
});
