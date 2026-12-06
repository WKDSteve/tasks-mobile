import AxeBuilder from '@axe-core/playwright';
import { test as base } from '@playwright/test';
import { expect, fakeHub, open, test } from './fixtures';

// The competence map on the phone as the list: grouped by project, each path with its stage in symbol and word, its
// progress, what it needs and what it is required for. A requirement of a private area is said as "not released",
// never named; finished paths can be hidden (kept on the device); a tap opens the path, and back returns to the map.
test('lists the paths by project with stage and chain, hides the finished ones and opens a path', async ({ page }) => {
  await open(page, '/', 'start');
  await page.getByRole('button', { name: 'Learn' }).click();
  await page.getByTestId('learn-pathmap').click();
  await expect(page.getByRole('heading', { name: 'Competence map' })).toBeVisible();
  await page.getByRole('button', { name: 'As list' }).click();

  const group = page.getByRole('region', { name: 'Programmieren' });
  const rust = group.locator('[data-path="garden/lernpfad-rust"]');
  const c = group.locator('[data-path="garden/lernpfad-c"]');
  await expect(rust).toContainText('not started');
  await expect(rust).toContainText('Needs: C lernen (hard, met); not released (soft, open)');
  await expect(rust).toContainText('A soft requirement is still open.');
  await expect(c).toContainText('finished');
  await expect(c).toContainText('Required for: Rust lernen (hard)');
  await expect(c).toContainText('3 of 3');
  expect(await page.content()).not.toContain('SECRET-MARKER');
  expect(await page.content()).not.toContain('lernpfad-geheim');

  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    const scan = await new AxeBuilder({ page }).analyze();
    expect(scan.violations, scheme).toEqual([]);
  }

  // Hide the finished ones: kept on this device over a reload.
  await page.getByRole('checkbox', { name: 'Hide finished' }).check();
  await expect(c).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'live');
  await page.getByRole('button', { name: 'Learn' }).click();
  await page.getByTestId('learn-pathmap').click();
  await expect(page.getByRole('checkbox', { name: 'Hide finished' })).toBeChecked();
  await expect(page.locator('[data-path="garden/lernpfad-c"]')).toHaveCount(0);
  await page.getByRole('checkbox', { name: 'Hide finished' }).uncheck();
  await expect(page.locator('[data-path="garden/lernpfad-c"]')).toHaveCount(1);

  // A tap opens the path; back returns to the map.
  await page.locator('[data-path="garden/lernpfad-rust"]').click();
  await expect(page.getByTestId('path-title')).toContainText('Rust lernen');
  await page.getByRole('button', { name: '← Competence map' }).click();
  await expect(page.getByRole('heading', { name: 'Competence map' })).toBeVisible();
});

// The map is a part of the page loaded when it is first opened: when that fails (no network, not kept yet), a sentence
// says so instead of an empty screen. The failed load is the one console error this test expects (the fixture of the
// other tests fails on any), and the service worker is blocked so that the request reaches the route.
base.describe(() => {
  base.use({ serviceWorkers: 'block' });
  base('says so when the part of the map cannot be loaded', async ({ page }) => {
    const problems: string[] = [];
    page.on('console', (m) => {
      if (m.type() === 'error' || m.type() === 'warning') problems.push(m.text());
    });
    page.on('pageerror', (e) => problems.push(e.message));
    await page.route('**/assets/PathMap-*.js', (route) => route.abort());
    await open(page, '/', 'start');
    await page.getByRole('button', { name: 'Learn' }).click();
    await page.getByTestId('learn-pathmap').click();
    await expect(page.getByTestId('screen-load-failed')).toHaveText('This part of the page could not be loaded. Open it again while the PC can be reached.');
    expect(problems.length).toBeGreaterThan(0);
    for (const p of problems) expect(p).toMatch(/Failed to load resource|dynamically imported module|Service Worker registration blocked by Playwright/);
  });
});

// A hub that cuts the stages and requirements away (before the map reached the phone): the paths without them, and a
// sentence why, no switch for the finished ones.
test('says when the hub sends no requirements yet and still lists the paths', async ({ page }) => {
  await open(page, '/', 'start');
  await fakeHub(page, { requiresCut: true });
  await page.getByRole('button', { name: 'Learn' }).click();
  await page.getByTestId('learn-pathmap').click();
  await expect(page.getByTestId('pathmap-no-requires')).toBeVisible();
  await expect(page.getByRole('checkbox', { name: 'Hide finished' })).toHaveCount(0);
  await page.getByRole('button', { name: 'As list' }).click();
  await expect(page.getByRole('region', { name: 'Without a project' }).locator('[data-path="garden/lernpfad-rust"]')).toContainText('0 of 4');
  const scan = await new AxeBuilder({ page }).analyze();
  expect(scan.violations).toEqual([]);
});
