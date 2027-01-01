import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { allowMicrophone, expect, fakeHub, holdMicrophone, microphoneReleased, open, openArea, recorderGivesDataAtOnce, refuseMicrophone, smallTargets, test, go, showPart } from './fixtures';

// The meetings on the phone: Today names the coming ones of the shown areas (a meeting of a private area never reaches
// the page), one opens with Join where the hub let the address out, and a line of the minutes is written through the
// queue and shown once the engine wrote it (MOB-07).
test('Today names the coming meetings; one is opened, joined and a task is written into its minutes', async ({ page }) => {
  await open(page, '/', 'start');
  const block = page.getByTestId('meetings');
  await expect(block.locator('[data-meeting="kitchen/einkauf-planen"]')).toBeVisible();
  await expect(block.locator('[data-meeting="garden/zaun-besprechen"]')).toBeVisible();
  expect(await page.content()).not.toContain('SECRET-MARKER');

  await block.locator('[data-meeting="garden/zaun-besprechen"]').click();
  await expect(page.getByTestId('meeting-title')).toContainText('Zaun besprechen');
  await expect(page.getByTestId('join')).toHaveAttribute('href', 'https://meet.jit.si/zaun');
  await expect(page.getByTestId('join')).toHaveAttribute('rel', 'noopener noreferrer');

  await page.getByTestId('minutes-line').fill('Angebot einholen');
  await page.getByRole('button', { name: 'Task', exact: true }).click();
  await expect(page.getByTestId('minutes')).toContainText('Aufgabe: Angebot einholen');
  await expect(page.getByTestId('minutes-line')).toHaveValue('');

  const scan = await new AxeBuilder({ page }).analyze();
  expect(scan.violations).toEqual([]);
});

/** The smallest PNG: one pixel. */
const PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8cfc0f01f0005000201a5ad6f0b0000000049454e44ae426082',
  'hex',
);

type FakeUpload = { id: string; name: string; kind?: string };

async function openFence(page: import('@playwright/test').Page): Promise<void> {
  await open(page, '/', 'start');
  await page.getByTestId('meetings').locator('[data-meeting="garden/zaun-besprechen"]').click();
  await expect(page.getByTestId('meeting-title')).toContainText('Zaun besprechen');
}

// A photo from the camera and a voice note go into the minutes: the file to the meeting (as an image or an audio file),
// then the line that names it; the minutes show it by the name of its file once the engine wrote it (MOB-07).
test('a photo and a voice note of a meeting go into its minutes', async ({ page }) => {
  test.slow();
  await openFence(page);
  await expect(page.getByTestId('meeting-photo-input')).toHaveAttribute('capture', 'environment');
  await page.getByTestId('meeting-photo-input').setInputFiles({ name: 'IMG_0001.png', mimeType: 'image/png', buffer: PNG });
  await expect(page.getByTestId('minutes')).toContainText(/Photo: photo-\d{4}-\d{2}-\d{2}-\d{4}-[A-Za-z0-9]{6}\.png/);
  await page.getByTestId('meeting-voice').click();
  // Waited for is the recording itself, not a time: the microphone of a loaded machine can take seconds to answer.
  await expect(page.getByTestId('meeting-voice-stop')).toHaveAttribute('data-state', 'recording', { timeout: 60_000 });
  await expect(page.getByTestId('meeting-voice-stop')).toContainText('Stop recording (0:');
  // Another part: the microphone is still on, and it says so there.
  await showPart(page, 'meeting', 'people');
  await expect(page.getByTestId('meeting-voice-running')).toContainText('Stop recording (0:');
  await showPart(page, 'meeting', 'minutes');
  await expect(page.getByTestId('meeting-voice-running')).toHaveCount(0);
  await page.waitForTimeout(1200);
  await page.getByTestId('meeting-voice-stop').click();
  await expect(page.getByTestId('minutes')).toContainText(/Voice note: voice-.*\.webm/);
  const sent = await page.evaluate(() => (window as unknown as { __fakeHub: { uploads: FakeUpload[] } }).__fakeHub.uploads);
  expect(sent.map((u) => [u.id, u.kind])).toEqual([
    ['garden/zaun-besprechen', 'image'],
    ['garden/zaun-besprechen', 'audio'],
  ]);
  // The link to the file is the engine's: the page shows the name, never a path of the vault as a link.
  await expect(page.getByTestId('minutes').locator('a')).toHaveCount(0);
  const scan = await new AxeBuilder({ page }).analyze();
  expect(scan.violations).toEqual([]);
});

// The participants of a public meeting are names only (no address); a tick goes through the queue and shows once the
// hub answered. The internal meeting gives none here (the PC did not release them).
test('a participant of a meeting is ticked present by name', async ({ page }) => {
  await openFence(page);
  // One part at a time: the minutes first, and a line begun there stays while another part is shown.
  const people = page.getByTestId('participants');
  await expect(people).toBeHidden();
  await page.getByTestId('minutes-line').fill('Angebot');
  await showPart(page, 'meeting', 'people');
  await expect(page.getByTestId('minutes-line')).toBeHidden();
  await expect(people).toContainText('Anna Berger');
  expect(await page.content()).not.toContain('anna@example.org');
  const anna = page.getByRole('checkbox', { name: 'Anna Berger present' });
  await expect(anna).not.toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'Ben Huber present' })).toBeChecked();
  // The box shows what the hub said, not the click: it is ticked once the engine wrote it.
  await anna.click();
  await expect(anna).toBeChecked();
  // The hub answered, the meeting was read again: the part is still this one.
  await expect(page.locator('#meeting-tab-people')).toHaveAttribute('aria-selected', 'true');
  await showPart(page, 'meeting', 'minutes');
  await expect(page.getByTestId('minutes-line')).toHaveValue('Angebot');
  const writes = await page.evaluate(() => (window as unknown as { __fakeHub: { writes: { op: unknown }[] } }).__fakeHub.writes.map((w) => w.op));
  expect(writes).toEqual([{ op: 'meeting_attend', id: 'garden/zaun-besprechen', name: 'Anna Berger', present: true }]);
  await page.getByRole('button', { name: '← Meetings' }).click();
  await page.locator('[data-meeting="kitchen/einkauf-planen"]').first().click();
  await expect(page.getByTestId('meeting-title')).toContainText('Einkauf planen');
  // Nothing in a part: it is not offered.
  await expect(page.getByTestId('participants')).toHaveCount(0);
  await expect(page.locator('#meeting-tab-people')).toHaveCount(0);
});

// A tapped notice of the scheduler (`meeting`, `meeting_end`) opens the page on the meeting, and the id leaves the
// address (PWA-06); an id that is no meeting of the page opens nothing.
test('a tapped notice of a meeting opens the meeting, and the id leaves the address', async ({ page }) => {
  await open(page, '/?meeting=garden%2Fzaun-besprechen', 'start');
  await expect(page.getByTestId('meeting-title')).toContainText('Zaun besprechen');
  expect(new URL(page.url()).search).toBe('');
  await open(page, '/?meeting=vault-secret%2Fgeheim', 'start');
  expect(new URL(page.url()).search).toBe('');
  await expect(page.getByTestId('notice')).toContainText('meeting of the notification');
  expect(await page.content()).not.toContain('SECRET-MARKER');
});

// A day of the meetings as a grid by the time of day: the two of today that overlap stand side by side, the all-day one
// stands above the grid, day after, today and back work, and a tap opens a meeting whose "back" returns to the day.
test('a day of meetings as a grid by the time of day', async ({ page }) => {
  await open(page, '/', 'start');
  await go(page, 'day');
  const day = page.getByTestId('meeting-day');
  await showPart(page, 'meetday', 'grid');
  const shopping = day.locator('li:has(> [data-meeting="kitchen/einkauf-planen"])');
  const dishes = day.locator('li:has(> [data-meeting="kitchen/abwasch-absprechen"])');
  await expect(shopping).toContainText('18:00–19:00');
  await expect(shopping).toHaveAttribute('data-cols', '2');
  await expect(dishes).toHaveAttribute('data-col', '1');
  const a = (await shopping.boundingBox())!;
  const b = (await dishes.boundingBox())!;
  // side by side: the later one begins lower, beside the first, and both are readable
  expect(b.x).toBeGreaterThanOrEqual(a.x + a.width - 1);
  expect(b.y).toBeGreaterThan(a.y);
  expect(b.y).toBeLessThan(a.y + a.height);
  expect(a.width).toBeGreaterThan(100);
  expect(await page.content()).not.toContain('SECRET-MARKER');
  const scan = await new AxeBuilder({ page }).analyze();
  expect(scan.violations).toEqual([]);

  const first = await day.getAttribute('data-day');
  for (let i = 0; i < 3; i++) await page.getByTestId('meetday-next').click();
  await expect(day).not.toHaveAttribute('data-day', first!);
  await expect(page.getByTestId('meetday-all-day')).toContainText('Gartentag');
  await expect(day.locator('.blocks li')).toHaveCount(0);
  await page.getByTestId('meetday-prev').click();
  await expect(page.getByTestId('meetday-all-day')).toHaveCount(0);
  await expect(day.locator('[data-meeting="garden/zaun-besprechen"]')).toContainText('10:00–11:00');
  await page.getByTestId('meetday-today').click();
  await expect(day).toHaveAttribute('data-day', first!);

  await dishes.getByRole('button').click();
  await expect(page.getByTestId('meeting-title')).toContainText('Abwasch absprechen');
  await page.getByTestId('meeting-back').click();
  await expect(day).toHaveAttribute('data-day', first!);
});

// The day as a list, the way it opens: by beginning with time, title and place, the meeting going on marked (and said in
// words), a tap reads it; offline the last read stands there with its age.
test('the meetings of a day as a list, the one going on marked, kept offline with its age', async ({ page }) => {
  // before, then within the first meeting; the clock never goes back, or the kept copy would be one from the future
  const at = (hours: number, minutes: number) => new Date().setHours(hours, minutes, 0, 0);
  await page.clock.setFixedTime(at(17, 0));
  await open(page, '/', 'start');
  await go(page, 'day');
  const list = page.getByTestId('meetday-list');
  await expect(list.locator('li:has([data-meeting])').first()).toContainText('18:00–19:00');
  await expect(list.locator('li:has([data-meeting])').first()).toContainText('Küche');
  await expect(page.getByTestId('meetday-grid')).toHaveCount(0);
  const title = (await list.locator('li:has([data-meeting])').first().locator('.title').innerText()).trim();
  await list.locator('li:has([data-meeting])').first().getByRole('button').click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await page.getByRole('button', { name: /Back|←/ }).first().click();
  await expect(list).toBeVisible();
  await expect(list.locator('[aria-current="time"]')).toHaveCount(0);
  await page.clock.setFixedTime(at(18, 15));
  await page.getByTestId('meetday-next').click();
  await page.getByTestId('meetday-prev').click();
  await showPart(page, 'meetday', 'grid');
  await showPart(page, 'meetday', 'list');
  await expect(list.locator('[aria-current="time"]').first()).toContainText('now');
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await fakeHub(page, { offline: true });
  await page.getByRole('button', { name: 'Reload', exact: true }).click();
  await expect(page.getByTestId('meetday-as-of')).toContainText('without a connection');
  await expect(list.locator('li:has([data-meeting])').first()).toContainText('18:00–19:00');

  // started anew without the PC: the day is still there, as last read
  await page.addInitScript(() => {
    let hub: { offline: boolean } | undefined;
    Object.defineProperty(window, '__fakeHub', {
      get: () => hub,
      set: (made: { offline: boolean }) => {
        made.offline = true;
        hub = made;
      },
    });
  });
  await page.goto('/');
  // (the area used last, Office, opens with its day)
  await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'offline');
  await expect(page.getByTestId('meetday-as-of')).toContainText('without a connection');
  await expect(list.locator('li:has([data-meeting])').first()).toContainText('18:00–19:00');
});

// A meeting written in the time of Tokyo, on a phone in UTC: the list, the grid of its day and the meeting show 09:00,
// the original time beside it.
test.describe('a phone in UTC', () => {
  test.use({ timezoneId: 'UTC' });

  test('a meeting with a zone shows in the time of the phone, the original time beside it', async ({ page }) => {
    await open(page, '/', 'start');
    await page.getByRole('button', { name: 'All meetings' }).click();
    const row = page.getByTestId('meetings').locator('[data-meeting="garden/abstimmung-tokio"]');
    await expect(row.locator('.when')).toHaveText('09:00');
    await expect(row.getByTestId('original-time')).toHaveText('(18:00 Tokyo)');

    await page.getByTestId('meetings').locator('h3:has(+ ul [data-meeting="garden/abstimmung-tokio"]) button').click();
    const block = page.getByTestId('meeting-day').locator('[data-meeting="garden/abstimmung-tokio"]');
    await expect(block.locator('.when')).toContainText('09:00–10:00');
    await expect(block.getByTestId('original-time')).toHaveText('(18:00 Tokyo)');
    const scan = await new AxeBuilder({ page }).analyze();
    expect(scan.violations).toEqual([]);

    await block.click();
    await expect(page.getByTestId('meeting-title')).toContainText('Abstimmung Tokio');
    await expect(page.locator('main, body').getByText('09:00–10:00').first()).toBeVisible();
    await expect(page.getByTestId('original-time')).toHaveText('(18:00 Tokyo)');
  });
});

// Seen from the meeting: a microphone refused after the meeting was left sends nothing and says nothing was sent; one
// refused after a stop still says why.
test('a meeting left while the microphone starts, which is then refused, says no note goes into the minutes', async ({ page }) => {
  await holdMicrophone(page);
  await openFence(page);
  await page.getByTestId('meeting-voice').click();
  await expect(page.getByTestId('meeting-voice-stop')).toHaveAttribute('data-state', 'starting');
  await page.getByTestId('meeting-back').click();
  await refuseMicrophone(page);
  await page.getByTestId('meetings').locator('[data-meeting="garden/zaun-besprechen"]').click();
  await expect(page.getByTestId('meeting-voice')).toBeVisible();
  await expect(page.getByTestId('notice')).toHaveCount(0);
  const sent = await page.evaluate(() => (window as unknown as { __fakeHub: { uploads: FakeUpload[] } }).__fakeHub.uploads);
  expect(sent).toEqual([]);
});

test('a meeting recording stopped while the microphone starts still says why the microphone was refused', async ({ page }) => {
  await holdMicrophone(page);
  await openFence(page);
  await page.getByTestId('meeting-voice').click();
  await expect(page.getByTestId('meeting-voice-stop')).toHaveAttribute('data-state', 'starting');
  await page.getByTestId('meeting-voice-stop').click();
  await expect(page.getByTestId('meeting-voice')).toBeVisible();
  await refuseMicrophone(page);
  await expect(page.getByTestId('mic-problem')).toContainText('Cannot record: Permission denied');
});

test('a microphone refused while another part is shown: the minutes come back with the reason', async ({ page }) => {
  await holdMicrophone(page);
  await openFence(page);
  await page.getByTestId('meeting-voice').click();
  await showPart(page, 'meeting', 'people');
  await expect(page.getByTestId('meeting-voice-running')).toContainText('Cancel (microphone starting)');
  await refuseMicrophone(page);
  await expect(page.getByTestId('mic-problem')).toBeVisible();
  await expect(page.locator('#meeting-tab-minutes')).toHaveAttribute('aria-selected', 'true');
});

test('a meeting recording stopped while the microphone starts is cancelled: nothing goes into the minutes', async ({ page }) => {
  test.slow();
  await holdMicrophone(page);
  await recorderGivesDataAtOnce(page);
  await openFence(page);
  await page.getByTestId('meeting-voice').click();
  await expect(page.getByTestId('meeting-voice-stop')).toContainText('Cancel (microphone starting)');
  await page.getByTestId('meeting-voice-stop').click();
  await allowMicrophone(page);
  await expect.poll(() => microphoneReleased(page), { timeout: 60_000 }).toBe(true);
  // A real note afterwards is the only one sent (a kept note of the cancel would be a second one).
  await page.getByTestId('meeting-voice').click();
  await expect(page.getByTestId('meeting-voice-stop')).toHaveAttribute('data-state', 'recording', { timeout: 60_000 });
  await page.waitForTimeout(1200);
  await page.getByTestId('meeting-voice-stop').click();
  await expect(page.getByTestId('minutes')).toContainText(/Voice note: voice-.*\.webm/);
  await page.waitForTimeout(500);
  const sent = await page.evaluate(() => (window as unknown as { __fakeHub: { uploads: FakeUpload[] } }).__fakeHub.uploads);
  expect(sent.filter((u) => u.kind === 'audio')).toHaveLength(1);
});

// The calendars of other programs the person released on the PC: among the meetings by their time, told apart by the name
// of their calendar, read only; kept for the time without the PC, gone when the PC gives them no more.
interface FakeCalendars {
  __fakeHub: { calendars: { name: string; ok: boolean; events: { title: string }[] }[] | null };
}
const reload = async (page: Page, offline: boolean): Promise<void> => {
  await fakeHub(page, { offline });
  await page.getByRole('button', { name: 'Reload', exact: true }).click();
  await expect(page.getByTestId('connection')).toHaveAttribute('data-state', offline ? 'offline' : 'live');
};
const stored = (page: Page) => page.evaluate(() => JSON.stringify({ ...localStorage }));

test('events of the released calendars stand in the day by their time, with their calendar and link', async ({ page }) => {
  await open(page, '/', 'start');
  await go(page, 'day');
  const list = page.getByTestId('meetday-list');
  await expect(list.locator('li')).toHaveText([/08:30–09:00.*Standup.*from Team calendar/s, /Einkauf planen/, /Abwasch absprechen/, /20:00–21:00.*Late call/s]);
  const standup = list.locator('[data-foreign="cal-1/a"]');
  await expect(standup.getByRole('link')).toBeHidden();
  await standup.locator('summary').click();
  await expect(standup.getByRole('link', { name: 'Open at meet.example.com' })).toHaveAttribute('href', 'https://meet.example.com/standup');
  await list.locator('[data-foreign="cal-1/b"] summary').click();
  await expect(list.locator('[data-foreign="cal-1/b"]')).toContainText('No link in the calendar.');
  expect(await smallTargets(page)).toEqual([]);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  expect(await page.content()).not.toContain('SECRET-MARKER');
  expect(await stored(page)).not.toContain('SECRET-MARKER');

  // The grid keeps to the meetings; the others stand below it.
  await showPart(page, 'meetday', 'grid');
  await expect(page.getByTestId('meetday-others').locator('li')).toHaveCount(2);
  await showPart(page, 'meetday', 'list');
  await page.getByTestId('meetday-next').click();
  await expect(page.getByTestId('meetday-all-day')).toContainText('Company day');
  await page.getByTestId('meetday-prev').click();
  await page.getByTestId('meetday-prev').click();
  await expect(page.getByTestId('meetday-calendars')).toContainText('today and the next 13 days only');
});

test('without the PC the released calendars show the last reading with its age, and go when the PC gives none', async ({ page }) => {
  await open(page, '/', 'start');
  await go(page, 'day');
  const standup = page.locator('[data-foreign="cal-1/a"]');
  await expect(standup).toBeVisible();
  await expect(page.getByTestId('meetday-calendars')).not.toContainText('as of');
  await reload(page, true);
  await openArea(page, 'tasks');
  await go(page, 'day');
  await expect(standup).toBeVisible();
  await expect(page.getByTestId('meetday-calendars')).toContainText('Other calendars: as of');

  // One the PC cannot read is said by name.
  await page.evaluate(() => {
    const calendar = (window as unknown as FakeCalendars).__fakeHub.calendars![0]!;
    calendar.ok = false;
    calendar.events = [];
  });
  await reload(page, false);
  await expect(page.getByTestId('meetday-calendars')).toContainText('Team calendar: not readable on the PC right now.');

  await page.evaluate(() => ((window as unknown as FakeCalendars).__fakeHub.calendars = null));
  await page.getByRole('button', { name: 'Reload', exact: true }).click();
  await expect(page.getByTestId('meetday-calendars')).toHaveText('');
  expect(await stored(page)).not.toContain('Team calendar');
});
