import AxeBuilder from '@axe-core/playwright';
import { expect, fakeHub, test } from './fixtures';

// A tapped notice of a milestone reached opens the page with `?milestone=<id>` (public/sw.js): a small congratulation,
// the milestone with its day and its parts; a part of a private area is said, never named; the id leaves the address.
test('a tapped notice of a milestone opens it with a congratulation', async ({ page }) => {
  await page.goto('/?milestone=garden%2Frelease-1');
  await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'live');
  const cheer = page.getByTestId('milestone-cheer');
  await expect(cheer.getByRole('heading')).toHaveText('Well done! Milestone reached');
  await expect(page.getByTestId('milestone-title')).toHaveText('Garten fertig');
  await expect(page.getByText('3 of 3 parts finished')).toBeVisible();
  const members = page.getByTestId('milestone-members');
  await expect(members).toContainText('Zaun aussuchen');
  await expect(members).toContainText('Rust lernen');
  await expect(members).toContainText('a part that is not released here');
  expect(await page.content()).not.toContain('SECRET-MARKER');
  expect(new URL(page.url()).search).toBe('');

  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    const scan = await new AxeBuilder({ page }).analyze();
    expect(scan.violations, scheme).toEqual([]);
  }

  await page.getByRole('button', { name: '← Today' }).click();
  await expect(page.getByTestId('milestone-cheer')).toHaveCount(0);
});

// A hub that does not give a phone the milestone yet: the congratulation stays (the notice said it was reached), and
// the page says where the details are. Opened as a tap on a notice reaches an open page: the worker's message.
test('without the route of the hub the congratulation stays and says the details are on the PC', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'live');
  await fakeHub(page, { milestoneRoute: false });
  await page.evaluate(() => navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { milestone: 'garden/release-1' } })));
  await expect(page.getByTestId('milestone-cheer').getByRole('heading')).toHaveText('Well done! Milestone reached');
  await expect(page.getByTestId('milestone-missing')).toHaveText('The details are on the PC: this phone is not given them (an older hub, or the milestone is no longer there).');
  await expect(page.getByTestId('milestone-title')).toHaveCount(0);
  const scan = await new AxeBuilder({ page }).analyze();
  expect(scan.violations).toEqual([]);
});

test('a notice tapped while the page still starts opens its milestone', async ({ page }) => {
  // the meetings are read last, after the page said that it is connected
  await page.addInitScript(() => {
    let hub: { meetings: (since: string, until: string) => Promise<unknown> } | undefined;
    Object.defineProperty(window, '__fakeHub', {
      get: () => hub,
      set: (made: NonNullable<typeof hub>) => {
        const meetings = made.meetings.bind(made);
        made.meetings = async (since, until) => {
          await new Promise((done) => setTimeout(done, 1500));
          return meetings(since, until);
        };
        hub = made;
      },
    });
  });
  await page.goto('/');
  await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'live');
  await page.evaluate(() => navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { milestone: 'garden/release-1' } })));
  await expect(page.getByTestId('milestone-cheer').getByRole('heading')).toHaveText('Well done! Milestone reached');
});
