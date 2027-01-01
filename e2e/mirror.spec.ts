import AxeBuilder from './axe';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { expect, fakeHub, open, openArea, smallTargets, test, go, taskPart, showPart, device } from './fixtures';

// The way "Mirror", as far as the page goes today: the PC leaves the released areas at a place the phone reaches, the
// phone leaves its changes there as wishes, and only the PC's result ends one. The mirror is the fake one of the fake
// build (`src/lib/fakeMirror.ts`): nothing leaves the browser, and the synthetic vault plays the PC.

interface Controls {
  offline: boolean;
  failNextLeave: boolean;
  cancelNextSetUp: boolean;
  failNextSetUp: string | null;
  refuse: string[];
  exportOnly: boolean;
  over: Record<string, unknown> | null;
}

async function fakeMirror(page: Page, change: Partial<Controls>): Promise<void> {
  await page.evaluate((c) => Object.assign((window as unknown as { __fakeMirror: object }).__fakeMirror, c), change);
}
/** The PC looks at the mirror, and the page is told to read it again. */
async function pcWorks(page: Page): Promise<void> {
  await page.evaluate(() => (window as unknown as { __fakeMirror: { work(): Promise<void> } }).__fakeMirror.work());
  await page.getByRole('button', { name: 'Reload', exact: true }).click();
}
const left = (page: Page): Promise<string[]> => page.evaluate(() => (window as unknown as { __fakeMirror: { wishes: { op: { op: string } }[] } }).__fakeMirror.wishes.map((w) => w.op.op));

const nav = async (page: Page, name: 'Today' | 'List' | 'New' | RegExp) => {
  if (name === 'Today' || name === 'List') await go(page, name.toLowerCase());
  else await page.getByRole('button', { name: name === 'New' ? /^New$/ : /^\d+ waiting$/ }).click();
};
const status = (page: Page) => page.getByTestId('mirror-status');

/** The mirror in use, and the hub gone: what is shown and written from here on does not come from it. */
async function setUp(page: Page): Promise<void> {
  await open(page, '/', 'start');
  await device(page, 'mirror');
  await page.getByTestId('mirror-use').click();
  await expect(status(page)).toContainText('Mirror · as of');
  await expect(page.getByTestId('today-tiles')).toBeVisible();
}

async function capture(page: Page, title: string): Promise<void> {
  await nav(page, 'New');
  await page.getByLabel('Title').fill(title);
  await page.getByLabel('Area').selectOption('garden');
  await page.getByRole('button', { name: 'Create' }).click();
  await expect(page.getByTestId('notice')).toContainText(title);
}

async function openTask(page: Page, id = 'garden/water-the-plants'): Promise<void> {
  await nav(page, 'List');
  await page.getByTestId('task-list').locator(`[data-id="${id}"]`).click();
  await expect(page.getByTestId('task-title')).toBeVisible();
}

async function setStatus(page: Page, value: string): Promise<void> {
  await page.getByLabel('Status').selectOption(value);
  await page.getByRole('button', { name: 'Set status' }).click();
}

test('the mirror is the first of the ways without the PC, beside the others; set up, the page says from when the data is', async ({ page }) => {
  await open(page, '/', 'start');
  await expect(status(page)).toHaveCount(0);
  await device(page);
  const order = await page.locator('[data-device="mirror"], [data-device="export"], [data-device="local"]').evaluateAll((all) => all.map((e) => e.getAttribute('data-device')));
  expect(order).toEqual(['mirror', 'export', 'local']);
  await page.locator('[data-device="mirror"]').click();
  const card = page.getByTestId('mirror-way');
  await expect(card.getByRole('heading', { name: 'Mirror' })).toBeVisible();
  // The default: first of the ways, and the one with the button of the first choice.
  await expect(page.getByTestId('mirror-use')).toHaveClass(/primary/);
  await device(page, 'local');
  await expect(page.getByTestId('local-folder')).not.toHaveClass(/primary/);
  await device(page, 'mirror');
  await page.getByTestId('mirror-use').click();
  await expect(status(page)).toHaveText(/^◫ Mirror · as of .*[AP]M$/);
  await device(page);
  await expect(page.locator('[data-device="mirror"]')).toContainText('in use');
  await expect(page.locator('[data-device="local"]')).toHaveCount(0);
  await page.locator('[data-device="mirror"]').click();
  await expect(card).toHaveAttribute('data-used', 'true');
  await card.getByRole('button', { name: 'Back to the PC' }).click();
  await expect(page.getByText('● Connected')).toBeVisible();
  await expect(status(page)).toHaveCount(0);
});

test('going back sets nothing up; a failure and a document that may not be shown are said at the card', async ({ page }) => {
  await open(page, '/', 'start');
  await device(page, 'mirror');
  await fakeMirror(page, { cancelNextSetUp: true });
  await page.getByTestId('mirror-use').click();
  await expect(page.getByTestId('mirror-way')).toHaveAttribute('aria-busy', 'false');
  await expect(page.getByTestId('mirror-problem')).toHaveCount(0);
  await fakeMirror(page, { failNextSetUp: 'no way in' });
  await page.getByTestId('mirror-use').click();
  await expect(page.getByTestId('mirror-problem')).toHaveText('That could not be set up: no way in');
  // One private area in one of its parts: the whole document is refused, the page stays on the PC.
  await fakeMirror(page, { over: { documents: { contacts: { kind: 'tasks.contacts', items: [{ id: 'diary/x', area: 'diary', name: 'SECRET' }] } } } });
  await page.getByTestId('mirror-use').click();
  await expect(page.getByTestId('mirror-problem')).toContainText('The mirror holds areas that may not be on the phone.');
  await expect(status(page)).toHaveCount(0);
});

test('Today, the list, a task, the meetings, the contacts and the learning paths are read from the mirror', async ({ page }) => {
  await setUp(page);
  await fakeHub(page, { offline: true });
  await expect(page.getByTestId('today-next').getByRole('button').first()).toBeVisible();
  await expect(page.locator('body')).not.toContainText('SECRET-MARKER');
  await openTask(page);
  await expect(page.getByTestId('task-body')).toBeVisible();
  await nav(page, 'Today');
  await page.getByTestId('meetings').locator('[data-meeting="garden/zaun-besprechen"]').click();
  await expect(page.getByTestId('minutes-line')).toBeVisible();
  await nav(page, 'Today');
  await go(page, 'contacts');
  await page.locator('[data-contact="garden/anna-berger"]').click();
  await expect(page.getByTestId('contact-name')).toBeVisible();
  await expect(page.getByTestId('mailto').first()).toBeVisible();
  await openArea(page, 'learn');
  await expect(page.getByTestId('learn-steps')).toBeVisible();
  await showPart(page, 'learn', 'figures');
  await expect(page.getByTestId('learn-note')).toHaveText('This is not in the mirror.');
  await go(page, 'paths');
  await page.getByTestId('paths').getByRole('button').first().click();
  await expect(page.getByTestId('points')).toBeVisible();
});

test('what the mirror does not hold is said, not shown as empty', async ({ page }) => {
  await open(page, '/', 'start');
  await fakeMirror(page, { exportOnly: true });
  await device(page, 'mirror');
  await page.getByTestId('mirror-use').click();
  await expect(status(page)).toBeVisible();
  await openTask(page);
  await expect(page.getByTestId('notice')).toHaveText('The mirror has no more of this than the list shows.');
  await page.getByTestId('menu').click();
  await expect(page.locator('details[data-area="office"]')).toBeVisible();
  await expect(page.locator('details[data-area="learn"]')).toHaveCount(0);
  await page.keyboard.press('Escape');
});

test('a new task: "Send now?", sent is not done, and done only once the PC answered', async ({ page }) => {
  await setUp(page);
  await capture(page, 'Buy seeds');
  const ask = page.getByTestId('send-now');
  await expect(ask.getByRole('heading', { name: 'Saved. Send now?' })).toBeVisible();
  await expect(ask).toContainText('1 change is on this phone only.');
  expect(await left(page)).toEqual([]);
  await page.getByTestId('send-go').click();
  await expect(ask).toHaveCount(0);
  expect(await left(page)).toEqual(['new']);
  await expect(status(page)).toContainText('1 sent, no answer yet');
  await expect(status(page)).not.toContainText('not sent');
  await expect(page.getByTestId('notice')).toHaveText('Waiting for the PC: “Buy seeds”');
  await nav(page, /^Waiting/);
  await expect(page.getByTestId('queue').locator('li')).toHaveAttribute('data-state', 'sent');
  await expect(page.getByTestId('queue')).toContainText('sent, no answer of the PC yet');
  await expect(page.getByTestId('item-sent')).toContainText('the PC may still carry it out');
  await expect(page.getByRole('button', { name: 'Send again' })).toHaveCount(0);
  await nav(page, 'List');
  await expect(page.getByTestId('task-list')).not.toContainText('Buy seeds');
  await pcWorks(page);
  await expect(page.getByTestId('notice')).toHaveText('Created: “Buy seeds”');
  await expect(page.getByTestId('task-list')).toContainText('Buy seeds');
  await expect(status(page)).toHaveAttribute('data-sent', '0');
  await expect(page.getByTestId('queue-count')).toHaveCount(0);
});

test('Later keeps the wish; the button on Today sends all, and says when it could not', async ({ page }) => {
  await setUp(page);
  await capture(page, 'Buy seeds');
  await page.getByTestId('send-later').click();
  await expect(status(page)).toContainText('1 not sent');
  // Reading again sends nothing: Later is later.
  await page.getByRole('button', { name: 'Reload', exact: true }).click();
  await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'live');
  expect(await left(page)).toEqual([]);
  await nav(page, 'Today');
  await expect(page.getByTestId('mirror-send')).toHaveText('Send 1 wish');
  await openTask(page);
  await setStatus(page, 'doing');
  await expect(page.getByTestId('notice')).toContainText('it is done only once the PC carried it out');
  // Only something new asks; a change waits for the button.
  await expect(page.getByTestId('send-now')).toHaveCount(0);
  await nav(page, 'Today');
  await expect(page.getByTestId('mirror-send')).toHaveText('Send 2 wishes');
  await fakeMirror(page, { failNextLeave: true });
  await page.getByTestId('mirror-send').click();
  await expect(page.getByTestId('mirror-send-state')).toHaveText('Sending did not work. The changes stay on the phone and are not lost.');
  await expect(status(page)).toContainText('2 not sent');
  await page.getByTestId('mirror-send').click();
  await expect(page.getByTestId('mirror-send')).toHaveCount(0);
  await expect(status(page)).toContainText('2 sent, no answer yet');
  expect(await left(page)).toEqual(['new', 'set']);
});

test('a send from the question that did not go out is said there, and nothing is lost', async ({ page }) => {
  await setUp(page);
  await capture(page, 'Buy seeds');
  await fakeMirror(page, { failNextLeave: true });
  await page.getByTestId('send-go').click();
  await expect(page.getByTestId('send-now-state')).toHaveText('Sending did not work. The changes stay on the phone and are not lost.');
  await page.getByTestId('send-go').click();
  await expect(page.getByTestId('send-now')).toHaveCount(0);
  await expect(status(page)).toHaveAttribute('data-sent', '1');
});

test('without a network there is no question, and the wish waits', async ({ page }) => {
  await setUp(page);
  await fakeMirror(page, { offline: true });
  await capture(page, 'Buy seeds');
  await expect(status(page)).toContainText('1 not sent');
  await expect(page.getByTestId('send-now')).toHaveCount(0);
});

test('"always send at once" sends without a question, and holds over a restart like the way itself', async ({ page }) => {
  await setUp(page);
  await device(page, 'mirror');
  await page.getByTestId('mirror-always').check();
  await capture(page, 'Buy seeds');
  await expect(status(page)).toContainText('1 sent, no answer yet');
  await expect(page.getByTestId('send-now')).toHaveCount(0);
  expect(await left(page)).toEqual(['new']);
  await page.reload();
  await expect(status(page)).toContainText('Mirror · as of');
  await expect(status(page)).toHaveAttribute('data-sent', '1');
  await device(page, 'mirror');
  await expect(page.getByTestId('mirror-always')).toBeChecked();
});

test('an answer, a status, a reminder, a line of the minutes and a learning point go as wishes and are done with the result', async ({ page }) => {
  await setUp(page);
  await nav(page, 'Today');
  await page.getByTestId('today-questions').getByRole('button').first().click();
  await taskPart(page, 'questions');
  await page.locator('fieldset .option').first().click();
  await expect(page.getByTestId('notice')).toContainText('Kept on this phone');
  await openTask(page);
  await taskPart(page, 'remind');
  await page.getByLabel('Day', { exact: true }).fill('2031-03-04');
  await page.getByRole('button', { name: 'Save reminder' }).click();
  await expect(page.getByTestId('notice')).toContainText('Kept on this phone');
  await openTask(page, 'kitchen/fix-the-tap');
  await setStatus(page, 'blocked');
  await nav(page, 'Today');
  await page.getByTestId('meetings').locator('[data-meeting="garden/zaun-besprechen"]').click();
  await page.getByTestId('minutes-line').fill('The fence stays');
  await page.getByRole('button', { name: 'Decision', exact: true }).click();
  await expect(status(page)).toContainText('4 not sent');
  await openArea(page, 'learn');
  await page.getByTestId('learn-steps').getByRole('button', { name: /learned/i }).first().click();
  await expect(status(page)).toContainText('5 not sent');
  await nav(page, 'Today');
  await page.getByTestId('mirror-send').click();
  await expect(status(page)).toContainText('5 sent, no answer yet');
  expect((await left(page)).sort()).toEqual(['answer', 'meeting_capture', 'node_set', 'set', 'set']);
  await openTask(page);
  await expect(page.getByTestId('remind-now')).not.toContainText('2031');
  await pcWorks(page);
  await expect(status(page)).toHaveAttribute('data-sent', '0');
  await expect(page.getByTestId('queue-count')).toHaveCount(0);
  await openTask(page);
  await expect(page.getByTestId('remind-now')).toContainText('2031');
});

test("a conflict shows the PC's state and is not sent again", async ({ page }) => {
  await setUp(page);
  await openTask(page);
  await setStatus(page, 'blocked');
  await expect(status(page)).toContainText('1 not sent');
  await fakeHub(page, { touch: 'garden/water-the-plants' });
  await nav(page, 'Today');
  await page.getByTestId('mirror-send').click();
  await expect(status(page)).toContainText('1 sent');
  await pcWorks(page);
  await nav(page, /^Waiting/);
  const item = page.getByTestId('queue').locator('li');
  await expect(item).toHaveAttribute('data-state', 'conflict');
  await expect(page.getByTestId('pc-now')).toContainText('On the PC now (as of');
  await expect(page.getByTestId('pc-now')).toContainText('Water the plants');
  await expect(page.getByTestId('pc-now')).toContainText('Status: open');
  await expect(item.getByRole('button', { name: 'Send again' })).toHaveCount(0);
  await item.getByRole('button', { name: 'Drop' }).click();
  await expect(page.getByTestId('queue')).toHaveCount(0);
});

test('a refusal of the PC is said, never "created"', async ({ page }) => {
  await setUp(page);
  await fakeMirror(page, { refuse: ['new'] });
  await capture(page, 'Buy seeds');
  await page.getByTestId('send-go').click();
  await expect(status(page)).toHaveAttribute('data-sent', '1');
  await pcWorks(page);
  await expect(page.getByTestId('notice')).toHaveText('Not created: “Buy seeds”. Waiting says why.');
  await nav(page, /^Waiting/);
  await expect(page.getByTestId('queue')).toContainText('refused: not allowed');
});

test('files are not offered, with a sentence why: in the form, at a task and in a meeting', async ({ page }) => {
  await setUp(page);
  const why = 'Photos and voice notes need a connection to the PC: the mirror takes no files.';
  await nav(page, 'New');
  await expect(page.getByTestId('no-files')).toHaveText(why);
  await expect(page.getByTestId('photo-input')).toHaveCount(0);
  await expect(page.getByTestId('voice-start')).toHaveCount(0);
  await openTask(page);
  await expect(page.getByTestId('no-files')).toHaveText(why);
  await expect(page.locator('main input[type="file"]')).toHaveCount(0);
  await nav(page, 'Today');
  await page.getByTestId('meetings').locator('[data-meeting="garden/zaun-besprechen"]').click();
  await expect(page.getByTestId('no-files')).toHaveText(why);
  await expect(page.getByTestId('meeting-photo')).toHaveCount(0);
  await expect(page.getByTestId('meeting-voice')).toHaveCount(0);
});

test('disconnecting takes the mirror with it', async ({ page }) => {
  await setUp(page);
  await device(page);
  await page.getByRole('button', { name: 'Disconnect and delete the data' }).click();
  await page.getByTestId('forget-confirm').getByRole('button', { name: 'Disconnect and delete the data' }).click();
  await expect(status(page)).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'live');
  await expect(status(page)).toHaveCount(0);
});

test('every part of the way fits 320 px, light and dark, has targets of 44 px, and passes axe', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const look = async (name: string): Promise<void> => {
    expect((await new AxeBuilder({ page }).analyze()).violations, name).toEqual([]);
    expect(await smallTargets(page), name).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), name).toBeLessThanOrEqual(320);
  };
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await open(page, '/', 'start');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await device(page, 'mirror');
    await expect(page.getByTestId('mirror-use')).toBeVisible();
    await look(`card, ${scheme}`);
    await page.getByTestId('mirror-use').click();
    await expect(status(page)).toBeVisible();
    await capture(page, `Buy seeds ${scheme}`);
    await expect(page.getByTestId('send-now')).toBeVisible();
    await look(`question, ${scheme}`);
    await page.getByTestId('send-later').click();
    await openTask(page);
    await setStatus(page, 'blocked');
    await fakeHub(page, { touch: 'garden/water-the-plants' });
    await nav(page, 'Today');
    await expect(page.getByTestId('mirror-send')).toBeVisible();
    await look(`Today, ${scheme}`);
    await page.getByTestId('mirror-send').click();
    await expect(page.getByTestId('mirror-send')).toHaveCount(0);
    await nav(page, /^Waiting/);
    await expect(page.getByTestId('item-sent').first()).toBeVisible();
    await look(`sent, ${scheme}`);
    await device(page, 'mirror');
    await expect(page.getByTestId('mirror-always')).toBeVisible();
    await look(`the setting, ${scheme}`);
    await nav(page, /^Waiting/);
    await pcWorks(page);
    await expect(page.getByTestId('pc-now')).toBeVisible();
    await look(`conflict, ${scheme}`);
    await page.getByRole('button', { name: 'Drop' }).first().click();
    // Gone from the store, too: else the second round starts with this conflict still waiting.
    await expect(page.getByTestId('pc-now')).toHaveCount(0);
  }
});

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

test('neither build a phone gets has a fake mirror, an address or a key of one, and the page speaks of none', () => {
  const built = ['dist', 'dist-shell'].flatMap(files).filter((f) => /\.(html|js|css|webmanifest)$/.test(f)).map((f) => ({ f, text: readFileSync(f, 'utf8') }));
  expect(built.length).toBeGreaterThan(2);
  for (const { f, text } of built) {
    expect(text, f).not.toContain('__fakeMirror');
    // Only the fake one writes such a document; the page only reads them.
    expect(text, f).not.toMatch(/failNextLeave|exportOnly/);
    // Keys of GitHub in all their forms, a key block, and the address a transport in the page would need.
    expect(text, f).not.toMatch(/\bgh[pousr]_[A-Za-z0-9]|github_pat_|BEGIN [A-Z ]*PRIVATE KEY|api\.github\.com/);
  }
  // What the page has of the way speaks of no key at all: whoever carries the wishes keeps it to itself.
  const way = built.filter(({ f, text }) => /mirror/i.test(f) || text.includes('tasks-mobile.mirror'));
  expect(way.length).toBeGreaterThan(2);
  for (const { f, text } of way) expect(text, f).not.toMatch(/token|bearer|authorization|secret/i);
});
