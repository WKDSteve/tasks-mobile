import AxeBuilder from '@axe-core/playwright';
import { expect, fakeHub, open, test } from './fixtures';

// The decisions of AI sessions on the phone: one at a time, the important one first; "Later" writes nothing, "Fits"
// confirms, another option is picked from those that are there, and an answer can be changed.

test('goes through the decisions one at a time and changes an answer', async ({ page }) => {
  await open(page);
  const way = page.getByTestId('open-decisions');
  await expect(way).toHaveText('Decisions (2)');
  await way.click();

  const card = page.getByTestId('decision');
  await expect(card).toContainText('Descale the boiler now');
  await expect(card.locator('p').first()).toHaveText('kitchen · Important');
  await expect(card).toContainText('The AI chose: Now');
  const intro = page.getByText('What an AI session decided by itself');
  await expect(intro).toBeVisible();
  // It can be seen that the reason unfolds.
  expect(await card.locator('summary').evaluate((s) => getComputedStyle(s, '::before').content)).toBe('"▸"');
  // No field to write into: a phone picks, it does not word an answer.
  await expect(page.locator('main textarea, main input[type="text"]')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  // Later writes nothing: it comes back when the view is opened again.
  await card.getByRole('button', { name: 'Later' }).click();
  await expect(card).toContainText('Washer for the tap');
  await card.getByRole('button', { name: 'Fits' }).click();
  await expect(page.getByTestId('decisions-left')).toHaveText('Nothing open.');
  await expect(intro).toHaveCount(0);
  await page.locator('nav.bottom').getByRole('button', { name: 'List', exact: true }).click();
  await expect(way).toHaveText('Decisions (1)');
  await way.click();

  await expect(card).toContainText('Descale the boiler now');
  await card.getByRole('button', { name: 'Something else' }).click();
  await card.getByRole('button', { name: 'In spring' }).click();
  await expect(page.getByTestId('decisions-left')).toHaveText('Nothing open.');

  const answered = page.getByTestId('decisions-answered');
  await answered.locator('summary').click();
  await answered.locator('li[data-id="kitchen/dec/2026-12-21_boiler"]').getByRole('button', { name: 'Change' }).click();
  await expect(card.getByTestId('decision-picked')).toContainText('In spring');
  await card.getByRole('button', { name: 'Now' }).click();
  await answered.locator('li[data-id="kitchen/dec/2026-12-21_boiler"]').getByRole('button', { name: 'Change' }).click();
  await expect(card.getByTestId('decision-picked')).toContainText('Now');
});

for (const [locale, width] of ['de-DE', 'en-US'].flatMap((l) => [320, 360, 390].map((w) => [l, w] as const))) {
  test(`at ${width} px no word of the answer buttons is broken (${locale})`, async ({ browser }) => {
    const context = await browser.newContext({ locale, viewport: { width, height: 760 } });
    const page = await context.newPage();
    await page.goto('/');
    await page.locator('nav.bottom').getByRole('button').nth(1).click();
    await page.getByTestId('open-decisions').click();
    const buttons = page.locator('.thumb button');
    await expect(buttons).toHaveCount(3);
    // A word that stands in one line has one box; a broken one has two.
    const broken = await buttons.evaluateAll((all) =>
      all.flatMap((button) => {
        const node = [...button.childNodes].find((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim())!;
        return [...node.textContent!.matchAll(/\S+/g)].flatMap((word) => {
          const range = document.createRange();
          range.setStart(node, word.index);
          range.setEnd(node, word.index + word[0].length);
          return range.getClientRects().length === 1 ? [] : [word[0]];
        });
      }),
    );
    expect(broken).toEqual([]);
    for (const box of await buttons.evaluateAll((all) => all.map((b) => b.getBoundingClientRect().right))) expect(box).toBeLessThanOrEqual(width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await context.close();
  });
}

test('answers with a sentence of one\'s own where the hub takes one', async ({ page }) => {
  await open(page);
  await page.getByTestId('open-decisions').click();
  const card = page.getByTestId('decision');
  await card.getByRole('button', { name: 'Something else' }).click();
  const send = card.getByRole('button', { name: 'Send answer' });
  const field = card.getByLabel('Your own answer, in one sentence');
  await field.fill('   ');
  await expect(send).toBeDisabled();
  await field.fill('  Do it on Friday.  ');
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await send.click();
  await expect(card).toContainText('Washer for the tap');
  await expect(page.getByTestId('decisions-left')).toHaveText('Still open: 1');
  // the next card is shown before the hub has written
  await expect.poll(() => page.evaluate(() => (window as unknown as { __fakeHub: { ownAnswers: string[] } }).__fakeHub.ownAnswers)).toEqual(['Do it on Friday.']);
});

test('offers no field of its own where the hub takes none', async ({ page }) => {
  await open(page);
  // The page learns what the hub can do when it asks again.
  await fakeHub(page, { decisionOther: false });
  await page.getByRole('button', { name: 'Reload' }).click();
  await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'live');
  await page.getByTestId('open-decisions').click();
  const card = page.getByTestId('decision');
  await card.getByRole('button', { name: 'Something else' }).click();
  await expect(card.getByRole('button', { name: 'In spring' })).toBeVisible();
  await expect(card.locator('textarea')).toHaveCount(0);
});

test('a sentence half written outlives the connection, waits in the queue and arrives later', async ({ page }) => {
  await open(page);
  await page.getByTestId('open-decisions').click();
  const card = page.getByTestId('decision');
  await card.getByRole('button', { name: 'Something else' }).click();
  const field = card.getByLabel('Your own answer, in one sentence');
  await field.fill('Ask the plumber first.');
  await fakeHub(page, { offline: true });
  await page.getByRole('button', { name: 'Reload' }).click();
  await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'offline');
  await expect(field).toHaveValue('Ask the plumber first.');
  await card.getByRole('button', { name: 'Send answer' }).click();
  await expect(page.getByTestId('queue-count')).toHaveText('1');
  await page.getByRole('button', { name: /Waiting/ }).click();
  await expect(page.getByTestId('queue')).toContainText('Ask the plumber first.');
  await fakeHub(page, { offline: false });
  await page.getByRole('button', { name: 'Reload' }).click();
  await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'live');
  await expect.poll(() => page.evaluate(() => (window as unknown as { __fakeHub: { ownAnswers: string[] } }).__fakeHub.ownAnswers)).toEqual(['Ask the plumber first.']);
});

test('a sentence never goes to the next decision when the PC answers this one meanwhile', async ({ page }) => {
  await open(page);
  await page.getByTestId('open-decisions').click();
  const card = page.getByTestId('decision');
  const id = await card.getAttribute('data-id');
  await card.getByRole('button', { name: 'Something else' }).click();
  const field = card.getByLabel('Your own answer, in one sentence');
  await field.fill('Only for this one.');
  await page.evaluate((which) => {
    const hub = (window as unknown as { __fakeHub: { decided: { id: string; answer: number | null; version: number }[]; touch(id: string): void } }).__fakeHub;
    const d = hub.decided.find((x) => x.id === which)!;
    d.answer = 1;
    d.version += 1;
    hub.touch('garden/water-the-plants');
  }, id);
  await page.getByRole('button', { name: 'Reload' }).click();
  // Said on the card: it is answered already. The words and the card stay together.
  await expect(card.getByTestId('decision-picked')).toBeVisible();
  await expect(card).toHaveAttribute('data-id', id!);
  await expect(field).toHaveValue('Only for this one.');
  await card.getByRole('button', { name: 'Back' }).click();
  await expect(card).not.toHaveAttribute('data-id', id!);
  await card.getByRole('button', { name: 'Something else' }).click();
  await expect(field).toHaveValue('');
});
