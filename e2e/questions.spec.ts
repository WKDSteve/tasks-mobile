import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, fakeHub, open, openArea, smallTargets, test, showPart } from './fixtures';

// The question cards of the learning paths on the phone: what is due is the engine's word, the answer to compare with
// is not in the page before "Compare", what is typed never leaves it, and only "knew it" or not is sent, at once.

interface Hub {
  offline: boolean;
  questionAnswers: { op: string; id: string; key: string; known: boolean }[];
  writes: unknown[];
  withdraw(area: string): void;
}
const answers = (page: Page) => page.evaluate(() => (window as unknown as { __fakeHub: Hub }).__fakeHub.questionAnswers);
const card = (page: Page) => page.getByTestId('question-card');
const known = (page: Page) => page.getByTestId('question-known');
const missed = (page: Page) => page.getByTestId('question-missed');
/** The part of the question cards on Learn, where there is one. */
async function learn(page: Page, offered = true): Promise<void> {
  await openArea(page, 'learn');
  if (offered) await showPart(page, 'learn', 'questions');
}

/** An ISO day `n` days from today as the page writes it in English. */
const day = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return new Intl.DateTimeFormat('en', { dateStyle: 'medium' }).format(d);
};

async function openCards(page: Page): Promise<void> {
  await learn(page);
  await page.getByTestId('learn-questions-open').click();
  await expect(page.getByRole('heading', { name: 'Question cards', level: 2 })).toBeVisible();
}

test('a due question: answered first, compared, its choice sent alone and changed the same day', async ({ page }) => {
  await open(page);
  await learn(page);
  const tile = page.getByRole('tabpanel', { name: /^Questions/ });
  await expect(tile).toContainText('2 questions are due today.');
  await tile.getByRole('button').click();
  await page.getByTestId('questions-start').click();

  await expect(card(page).getByRole('heading', { name: 'Question 1 of 2' })).toBeFocused();
  // Untrusted text: Markdown, no HTML.
  await expect(page.getByTestId('question-text').locator('strong')).toHaveText('Ownership');
  await expect(page.getByTestId('question-text').locator('img')).toHaveCount(0);
  await expect(known(page)).toHaveCount(0);
  expect(await page.content()).not.toContain('ANSWER-ONE');

  await page.getByLabel('Your answer').fill('MY-OWN-WORDS');
  await page.getByTestId('question-compare').click();
  await expect(page.getByRole('heading', { name: 'To compare with' })).toBeFocused();
  await expect(page.getByTestId('question-answer')).toContainText('ANSWER-ONE');
  await expect(page.getByLabel('Your answer')).toHaveValue('MY-OWN-WORDS');

  await known(page).click();
  await expect(known(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('question-state')).toContainText(`It comes again on ${day(7)}.`);
  await missed(page).click();
  await expect(missed(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(known(page)).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByTestId('question-state')).toContainText(`It comes again on ${day(1)}.`);
  const op = { op: 'question_answer', id: 'garden/lernpfad-rust', key: '00000000000000a1' };
  expect(await answers(page)).toEqual([{ ...op, known: true }, { ...op, known: false }]);

  // What was typed is nowhere but in the field: not sent, not queued, not stored.
  const kept = await page.evaluate(async () => {
    const hub = (window as unknown as { __fakeHub: Hub }).__fakeHub;
    const all: unknown[] = [hub.writes, hub.questionAnswers, { ...localStorage }, { ...sessionStorage }];
    for (const { name, version } of await indexedDB.databases()) {
      const db = await new Promise<IDBDatabase>((done, fail) => {
        const r = indexedDB.open(name!, version);
        r.onsuccess = () => done(r.result);
        r.onerror = () => fail(r.error);
      });
      for (const store of db.objectStoreNames) {
        all.push(await new Promise((done, fail) => {
          const r = db.transaction(store).objectStore(store).getAll();
          r.onsuccess = () => done(r.result);
          r.onerror = () => fail(r.error);
        }));
      }
      db.close();
    }
    return JSON.stringify(all);
  });
  expect(kept).not.toContain('MY-OWN-WORDS');
  expect(kept).not.toContain('ANSWER-ONE');
});

test('without a noted answer it says so and leads to the path, and back to the card as it was; then only a pointer to the path', async ({ page }) => {
  await open(page);
  await openCards(page);
  await page.getByTestId('questions-start').click();
  await page.getByTestId('question-compare').click();
  await known(page).click();
  await expect(page.getByTestId('question-state')).toContainText('It comes again');
  await page.getByTestId('question-next').click();

  await page.getByLabel('Your answer').fill('nur eine zur Zeit');
  await page.getByTestId('question-compare').click();
  await expect(page.getByTestId('question-no-answer')).toBeVisible();
  await page.getByTestId('question-path').click();
  await expect(page.getByTestId('path-title')).toContainText('Rust lernen');
  await page.getByTestId('path-back-questions').click();
  await expect(card(page).getByRole('heading', { name: 'Question 2 of 2' })).toBeVisible();
  await expect(page.getByLabel('Your answer')).toHaveValue('nur eine zur Zeit');

  await known(page).click();
  await expect(page.getByTestId('question-state')).toContainText(`It comes again on ${day(28)}.`);
  await page.getByTestId('question-next').click();
  await expect(page.getByTestId('questions-summary')).toHaveText('Run ended: 2 known, 0 not known, 0 open.');
  await expect(page.getByTestId('questions-summary')).toBeFocused();
  // All answered: a way to the path, and no tick of its own.
  const done = page.getByTestId('questions-path-done');
  await expect(done).toContainText('Nothing is ticked by itself');
  expect(await page.evaluate(() => (window as unknown as { __fakeHub: Hub }).__fakeHub.writes.length)).toBe(0);
  await done.getByRole('button', { name: /Rust lernen/ }).click();
  await expect(page.getByTestId('path-title')).toContainText('Rust lernen');
});

test('a path never answered is begun by hand; the answer of today can be changed from the list', async ({ page }) => {
  await open(page);
  await openCards(page);
  await expect(page.getByTestId('questions-new').locator('li')).toHaveCount(1);
  await page.getByRole('button', { name: 'Begin new questions: Brot backen' }).click();
  await expect(card(page)).toContainText('Wie lange geht der Teig?');
  await page.getByTestId('question-compare').click();
  await missed(page).click();
  await expect(page.getByTestId('question-state')).toContainText(day(1));
  await page.getByTestId('question-stop').click();
  await expect(page.getByTestId('questions-summary')).toHaveText('Run ended: 0 known, 1 not known, 1 open.');
  await expect(page.getByTestId('questions-path-done')).toHaveCount(0);
  await expect(page.getByTestId('questions-new')).toContainText('1 new question');

  await page.getByRole('button', { name: 'Change: Wie lange geht der Teig?' }).click();
  await expect(missed(page)).toHaveAttribute('aria-pressed', 'true');
  await known(page).click();
  await expect(page.getByTestId('question-state')).toContainText(day(7));
  expect((await answers(page)).map((a) => a.known)).toEqual([false, true]);
});

test('a lost confirmation is looked up, never sent again by itself', async ({ page }) => {
  await open(page);
  await openCards(page);
  await page.getByTestId('questions-start').click();
  await page.getByTestId('question-compare').click();

  // It arrived: the card shows what the engine holds.
  await fakeHub(page, { loseNextAnswer: true });
  await known(page).click();
  await expect(known(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('question-state')).toContainText(day(7));
  expect(await answers(page)).toHaveLength(1);

  // It did not: said so, and the person chooses again.
  await fakeHub(page, { dropNextAnswer: true });
  await missed(page).click();
  await expect(page.getByTestId('question-state')).toContainText('The answer did not arrive.');
  await expect(known(page)).toHaveAttribute('aria-pressed', 'true');
  expect(await answers(page)).toHaveLength(1);
  await missed(page).click();
  await expect(missed(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('question-state')).not.toContainText('did not arrive');
  expect(await answers(page)).toHaveLength(2);
});

test('without the PC the part of the questions says that they need it, never nothing', async ({ page }) => {
  await open(page);
  await learn(page);
  await expect(page.getByTestId('learn-questions-open')).toBeVisible();
  await fakeHub(page, { offline: true });
  await page.getByRole('button', { name: 'Reload', exact: true }).click();
  await expect(page.getByTestId('learn-questions-offline')).toContainText('only while the PC can be reached');
});

test('without the PC a card can be compared but nothing is answered or kept for later', async ({ page }) => {
  await open(page);
  await openCards(page);
  await page.getByTestId('questions-start').click();
  await fakeHub(page, { offline: true });
  await page.getByRole('button', { name: 'Reload', exact: true }).click();
  await expect(page.getByTestId('questions-offline')).toContainText('You can compare');
  await page.getByTestId('question-compare').click();
  await expect(page.getByTestId('question-answer')).toBeVisible();
  await expect(known(page)).toBeDisabled();
  await expect(page.getByTestId('queue-count')).toHaveCount(0);
  await fakeHub(page, { offline: false });
  await page.getByRole('button', { name: 'Reload', exact: true }).click();
  await expect(known(page)).toBeEnabled();

  // The hub goes between the last look and the tap: said, not queued.
  await fakeHub(page, { offline: true });
  await known(page).click();
  await expect(page.getByTestId('questions-problem')).toContainText('Not sent');
  await expect(page.getByTestId('queue-count')).toHaveCount(0);
  expect(await answers(page)).toEqual([]);
});

test('a phone that may only read compares, and is offered no choice', async ({ page }) => {
  await open(page);
  await fakeHub(page, { deviceLevel: 'read' });
  await page.getByRole('button', { name: 'Reload', exact: true }).click();
  await openCards(page);
  await page.getByTestId('questions-start').click();
  await page.getByTestId('question-compare').click();
  await expect(page.getByTestId('question-read-only')).toBeVisible();
  await expect(known(page)).toHaveCount(0);
  await expect(page.getByTestId('question-next')).toHaveText('Next question');
});

test('an engine without questions shows nothing of them; a hub that keeps them on the PC is said', async ({ page }) => {
  await open(page);
  await fakeHub(page, { questionRoute: false });
  await learn(page);
  await expect(page.getByTestId('learn-questions')).toContainText('This PC does not give the questions to the phone.');
  await expect(page.getByTestId('learn-questions-open')).toHaveCount(0);

  // Taken back while the cards are open: the run goes, and the page says why.
  await fakeHub(page, { questionRoute: true });
  await openArea(page, 'tasks');
  await openCards(page);
  await page.getByTestId('questions-start').click();
  await page.getByTestId('question-compare').click();
  await fakeHub(page, { questionRoute: false });
  await known(page).click();
  await expect(page.getByTestId('questions-problem')).toContainText('takes no answers from the phone');
  await expect(page.getByTestId('questions-refused')).toBeVisible();
  await expect(card(page)).toHaveCount(0);

  await fakeHub(page, { questionEngine: false });
  await page.getByRole('button', { name: 'Reload', exact: true }).click();
  await learn(page, false);
  await expect(page.locator('#learn-tab-next')).toBeVisible();
  await expect(page.locator('#learn-tab-questions')).toHaveCount(0);
  await expect(page.getByTestId('learn-questions')).toHaveCount(0);
});

test('a reading that fails can be tried again, on Learn and on the page of the cards', async ({ page }) => {
  await open(page);
  await fakeHub(page, { questionsFail: true });
  await learn(page);
  const tile = page.getByTestId('learn-questions');
  await expect(tile).toContainText('The questions could not be read.');
  await fakeHub(page, { questionsFail: false });
  await tile.getByRole('button', { name: 'Read again' }).click();
  await expect(tile).toContainText('2 questions are due today.');
  await fakeHub(page, { questionsFail: true });
  await page.getByTestId('learn-questions-open').click();
  await expect(page.getByTestId('questions-failed')).toBeVisible();
  await fakeHub(page, { questionsFail: false });
  await page.getByRole('button', { name: 'Read again' }).click();
  await expect(page.getByTestId('questions-start')).toBeVisible();
});

test('nothing of an area that stays on the PC shows, and a card goes when its area is taken back (MOB-02)', async ({ page }) => {
  await open(page);
  await openCards(page);
  await expect(page.getByTestId('questions-due')).toContainText('2 questions');
  expect(await page.content()).not.toContain('SECRET-MARKER');
  await page.getByRole('button', { name: 'Begin new questions: Brot backen' }).click();
  await expect(card(page)).toContainText('Brot backen');
  await page.evaluate(() => (window as unknown as { __fakeHub: Hub }).__fakeHub.withdraw('kitchen'));
  await page.getByRole('button', { name: 'Reload', exact: true }).click();
  await expect(card(page)).toHaveCount(0);
  await expect(page.getByTestId('questions-due')).toBeVisible();
  expect(await page.content()).not.toContain('Brot backen');
});

test('a list the engine cut is read whole for the paths that are needed', async ({ page }) => {
  await open(page);
  await fakeHub(page, { questionLimit: 1 });
  await openCards(page);
  await page.getByTestId('questions-start').click();
  await expect(card(page).getByRole('heading', { name: 'Question 1 of 2' })).toBeVisible();
  await page.getByTestId('question-stop').click();
  await page.getByRole('button', { name: 'Begin new questions: Brot backen' }).click();
  await expect(card(page).getByRole('heading', { name: 'Question 1 of 2' })).toBeVisible();
});

test('the overview, a card and its answer are accessible in both themes, with targets for a thumb and no wider than the phone', async ({ page }) => {
  await open(page);
  await openCards(page);
  const look = async (): Promise<void> => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect(await smallTargets(page)).toEqual([]);
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      const scan = await new AxeBuilder({ page }).analyze();
      expect(scan.violations, scheme).toEqual([]);
    }
  };
  await expect(page.getByTestId('questions-start')).toBeVisible();
  await look();
  await page.getByTestId('questions-start').click();
  await expect(page.getByTestId('question-compare')).toBeVisible();
  await look();
  await page.getByTestId('question-compare').click();
  await known(page).click();
  await expect(page.getByTestId('question-state')).toContainText('It comes again');
  await look();
});

test.describe('in German', () => {
  test.use({ locale: 'de-DE' });
  test('the card speaks German', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'live');
    await learn(page);
    await expect(page.getByTestId('learn-questions')).toContainText('Heute sind 2 Fragen fällig.');
    await page.getByTestId('learn-questions-open').click();
    await page.getByRole('button', { name: 'Fällige Fragen beantworten' }).click();
    await page.getByRole('button', { name: 'Vergleichen' }).click();
    await page.getByRole('button', { name: 'Saß nicht' }).click();
    await expect(page.getByTestId('question-state')).toContainText('wieder. Heute kannst du deine Wahl noch ändern.');
  });
});
