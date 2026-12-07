import { allowMicrophone, expect, fakeHub, holdMicrophone, microphoneReleased, open, recorderGivesDataAtOnce, refuseMicrophone, test } from './fixtures';
import type { Page } from '@playwright/test';

// A capture with a photo or a voice note: shown before the task is made, kept with it offline, sent to the id the
// engine gave, and a file the hub refused waits visibly (the task stays).

/** The smallest PNG: one pixel. */
const PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8cfc0f01f0005000201a5ad6f0b0000000049454e44ae426082',
  'hex',
);

async function uploads(page: Page): Promise<{ id: string; name: string; type: string; size: number }[]> {
  return page.evaluate(() => (window as unknown as { __fakeHub: { uploads: { id: string; name: string; type: string; size: number }[] } }).__fakeHub.uploads);
}

async function newCapture(page: Page, title: string): Promise<void> {
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await page.getByLabel('Title').fill(title);
  await page.getByLabel('Area').selectOption('garden');
}

async function addPhoto(page: Page, name = 'IMG_0001.png', buffer = PNG): Promise<void> {
  await page.getByTestId('photo-input').setInputFiles({ name, mimeType: 'image/png', buffer });
}

test('a photo is shown before the task is made, and sent to the task the engine made', async ({ page }) => {
  await open(page);
  await newCapture(page, 'Photo of the fence');
  await addPhoto(page);
  await expect(page.getByTestId('attachments').locator('img')).toBeVisible();
  // The preview is a blob of the page, under the hub's policy.
  expect(await page.getByTestId('attachments').locator('img').getAttribute('src')).toMatch(/^blob:/);
  await page.getByRole('button', { name: 'Create' }).click();
  await expect(page.getByTestId('notice')).toContainText('Created: “Photo of the fence”');
  const sent = await uploads(page);
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({ id: 'garden/photo-of-the-fence', type: 'image/png', size: PNG.length });
  // The name is the page's own, not the phone's file name.
  expect(sent[0]!.name).toMatch(/^photo-\d{4}-\d{2}-\d{2}-\d{4}\.png$/);
  await expect(page.getByTestId('attachments')).toHaveCount(0);
});

test('a voice note is recorded only on the button, can be heard before, and is sent with the task (AND-01)', async ({ page }) => {
  // The microphone of a loaded machine can take over ten seconds to answer (the fake device of Chrome under load).
  test.slow();
  await page.addInitScript(() => {
    const md = navigator.mediaDevices;
    const original = md.getUserMedia.bind(md);
    const w = window as unknown as { __micAsked: number; __micAnswer: () => void };
    w.__micAsked = 0;
    // The microphone answers only when the test says so: the page must not wait for it to show the stop button.
    const answered = new Promise<void>((resolve) => (w.__micAnswer = resolve));
    md.getUserMedia = async (c) => {
      w.__micAsked += 1;
      await answered;
      return original(c);
    };
  });
  await open(page);
  await newCapture(page, 'Voice about the tap');
  expect(await page.evaluate(() => (window as unknown as { __micAsked: number }).__micAsked)).toBe(0);
  await page.getByTestId('voice-start').click();
  const stop = page.getByTestId('voice-stop');
  await expect(stop).toHaveAttribute('data-state', 'starting');
  await expect(stop).toContainText('Cancel (microphone starting)');
  await page.evaluate(() => (window as unknown as { __micAnswer: () => void }).__micAnswer());
  // Waited for is the recording itself, not a time: the clock shows once the microphone records.
  await expect(stop).toHaveAttribute('data-state', 'recording', { timeout: 60_000 });
  await expect(stop).toContainText('Stop recording (0:');
  await page.waitForTimeout(1500);
  await page.getByTestId('voice-stop').click();
  await expect(page.getByTestId('attachments').locator('audio')).toBeVisible();
  expect(await page.getByTestId('attachments').locator('audio').getAttribute('src')).toMatch(/^blob:/);
  expect(await page.evaluate(() => (window as unknown as { __micAsked: number }).__micAsked)).toBe(1);
  await page.getByRole('button', { name: 'Create' }).click();
  await expect(page.getByTestId('notice')).toContainText('Created');
  const sent = await uploads(page);
  expect(sent).toHaveLength(1);
  expect(sent[0]!.id).toBe('garden/voice-about-the-tap');
  expect(sent[0]!.name).toMatch(/^voice-.*\.webm$/);
  expect(sent[0]!.size).toBeGreaterThan(0);
});

test('offline the file waits with the task and is sent after it (MOB-08)', async ({ page }) => {
  await open(page);
  await fakeHub(page, { offline: true });
  await page.getByRole('button', { name: 'Reload' }).click();
  await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'offline');
  await newCapture(page, 'Seeds offline');
  await addPhoto(page);
  await page.getByRole('button', { name: 'Create' }).click();
  await expect(page.getByTestId('queue-count')).toHaveText('1');
  await page.getByRole('button', { name: /Waiting/ }).click();
  await expect(page.getByTestId('queue')).toContainText('New: Seeds offline, with 1 attachments');
  expect(await uploads(page)).toEqual([]);
  await fakeHub(page, { offline: false });
  await page.getByRole('button', { name: 'Send now' }).click();
  await expect(page.getByText('Nothing waits.')).toBeVisible();
  expect((await uploads(page)).map((u) => u.id)).toEqual(['garden/seeds-offline']);
  // The file is gone from the phone once it was taken.
  const kept = await page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        const req = indexedDB.open('tasks-mobile-files', 1);
        req.onupgradeneeded = () => req.result.createObjectStore('files');
        req.onsuccess = () => {
          const count = req.result.transaction('files', 'readonly').objectStore('files').count();
          count.onsuccess = () => resolve(count.result);
        };
      }),
  );
  expect(kept).toBe(0);
});

test('a file the hub refused waits visibly; the task stays and the file can be sent again', async ({ page }) => {
  await open(page);
  await page.evaluate(() => ((window as unknown as { __fakeHub: { refuseNextUpload: boolean } }).__fakeHub.refuseNextUpload = true));
  await newCapture(page, 'Refused photo');
  await addPhoto(page);
  await page.getByRole('button', { name: 'Create' }).click();
  await expect(page.getByTestId('notice')).toContainText('An attachment has not reached the PC yet');
  await page.getByRole('button', { name: 'List' }).click();
  await expect(page.locator('[data-id="garden/refused-photo"]')).toBeVisible();
  await page.getByRole('button', { name: /Waiting/ }).click();
  await expect(page.getByTestId('queue').locator('li[data-state="refused"]')).toContainText('Refused photo: attachment photo-');
  await page.getByRole('button', { name: 'Send again' }).click();
  await expect(page.getByText('Nothing waits.')).toBeVisible();
  expect((await uploads(page)).map((u) => u.id)).toEqual(['garden/refused-photo']);
});

test('names the limits of the files and takes none beyond them', async ({ page }) => {
  await open(page);
  await newCapture(page, 'Too much');
  await addPhoto(page, 'big.png', Buffer.alloc(25 * 1024 * 1024 + 1, 1));
  await expect(page.getByTestId('file-problem')).toContainText('The file is too large (at most 25 MB).');
  await expect(page.getByTestId('attachments')).toHaveCount(0);
  await page.getByTestId('photo-input').setInputFiles({ name: 'page.html', mimeType: 'text/html', buffer: Buffer.from('<b>x</b>') });
  await expect(page.getByTestId('file-problem')).toContainText('Photos and voice notes only.');
  for (let i = 0; i < 3; i += 1) await addPhoto(page, `p${i}.png`);
  await expect(page.getByTestId('attachments').locator('li')).toHaveCount(3);
  await expect(page.getByRole('button', { name: 'Photo', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Remove attachment' }).first().click();
  await expect(page.getByTestId('attachments').locator('li')).toHaveCount(2);
});

test('a recording running when another view is opened is kept as a voice note, with what was typed', async ({ page }) => {
  test.slow();
  await open(page);
  await newCapture(page, 'Do not lose me');
  await page.getByLabel('One sentence of context (optional)').fill('typed before');
  await page.getByTestId('voice-start').click();
  await expect(page.getByTestId('voice-stop')).toHaveAttribute('data-state', 'recording', { timeout: 60_000 });
  await page.waitForTimeout(1200);
  await page.getByRole('button', { name: 'List', exact: true }).click();
  await expect(page.getByTestId('notice')).toContainText('waits as a voice note in the form');
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await expect(page.getByLabel('Title')).toHaveValue('Do not lose me');
  await expect(page.getByLabel('One sentence of context (optional)')).toHaveValue('typed before');
  await expect(page.getByTestId('attachments').locator('audio')).toHaveCount(1);
  // Discarding empties the form; nothing was sent.
  await page.getByTestId('capture-discard').click();
  await expect(page.getByLabel('Title')).toHaveValue('');
  await expect(page.getByTestId('attachments')).toHaveCount(0);
  await expect(page.getByTestId('capture-discard')).toHaveCount(0);
  expect(await uploads(page)).toEqual([]);
});

test('a form left while the microphone starts, which is then refused, says no voice note was kept', async ({ page }) => {
  await holdMicrophone(page);
  await open(page);
  await newCapture(page, 'Refused after leaving');
  await page.getByTestId('voice-start').click();
  await expect(page.getByTestId('voice-stop')).toHaveAttribute('data-state', 'starting');
  await page.getByRole('button', { name: 'List', exact: true }).click();
  await refuseMicrophone(page);
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await expect(page.getByLabel('Title')).toHaveValue('Refused after leaving');
  await expect(page.getByTestId('voice-start')).toBeVisible();
  // No voice note came, so none is said to wait in the form.
  await expect(page.getByTestId('attachments')).toHaveCount(0);
  await expect(page.getByTestId('notice')).toHaveCount(0);
});

test('a recording stopped while the microphone starts still says why the microphone was refused', async ({ page }) => {
  await holdMicrophone(page);
  await open(page);
  await newCapture(page, 'Stopped while starting');
  await page.getByTestId('voice-start').click();
  await expect(page.getByTestId('voice-stop')).toHaveAttribute('data-state', 'starting');
  await page.getByTestId('voice-stop').click();
  await expect(page.getByTestId('voice-start')).toBeVisible();
  await refuseMicrophone(page);
  await expect(page.getByTestId('mic-problem')).toContainText('Cannot record: Permission denied');
});

test('a stop while the microphone starts cancels: the microphone is let go and no note of 0 s is kept', async ({ page }) => {
  test.slow();
  await holdMicrophone(page);
  await recorderGivesDataAtOnce(page);
  await open(page);
  await newCapture(page, 'Cancelled while starting');
  await page.getByTestId('voice-start').click();
  await expect(page.getByTestId('voice-stop')).toContainText('Cancel (microphone starting)');
  await page.getByTestId('voice-stop').click();
  await allowMicrophone(page);
  // The microphone answered after the cancel: it is let go at once.
  await expect.poll(() => microphoneReleased(page), { timeout: 60_000 }).toBe(true);
  // A real recording afterwards is the only note in the form (a kept note of the cancel would be a second one).
  await page.getByTestId('voice-start').click();
  await expect(page.getByTestId('voice-stop')).toHaveAttribute('data-state', 'recording', { timeout: 60_000 });
  await page.waitForTimeout(1200);
  await page.getByTestId('voice-stop').click();
  await expect(page.getByTestId('attachments').locator('audio')).toHaveCount(1);
  await page.waitForTimeout(500);
  await expect(page.getByTestId('attachments').locator('audio')).toHaveCount(1);
});

test('a chosen photo stays in the form while Today is looked at, and is sent with the task', async ({ page }) => {
  await open(page);
  await newCapture(page, 'Photo kept');
  await addPhoto(page);
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await expect(page.getByTestId('attachments').locator('img')).toHaveCount(1);
  await page.getByRole('button', { name: 'Create' }).click();
  await expect(page.getByTestId('notice')).toContainText('Created');
  expect(await uploads(page)).toHaveLength(1);
  // After creating, the form is empty again, the area stays.
  await expect(page.getByLabel('Title')).toHaveValue('');
  await expect(page.getByLabel('Area')).toHaveValue('garden');
});

test('a file whose answer was lost can be sent again and arrives once', async ({ page }) => {
  await open(page);
  await fakeHub(page, { loseNextUploadAnswer: true });
  await newCapture(page, 'Lost file answer');
  await addPhoto(page);
  await page.getByRole('button', { name: 'Create' }).click();
  await page.getByRole('button', { name: /^Waiting/ }).click();
  await expect(page.getByTestId('unknown-upload-help')).toContainText('Sending it again is safe');
  await page.getByRole('button', { name: 'Send again' }).click();
  await expect(page.getByTestId('queue')).toHaveCount(0);
  expect(await uploads(page)).toHaveLength(1);
});

test('a draft outlives an end of the app: title, context and photo are back after a reload', async ({ page }) => {
  await open(page);
  await newCapture(page, 'Survives the reload');
  await page.getByLabel('One sentence of context (optional)').fill('typed before the end');
  await addPhoto(page);
  await expect(page.getByTestId('attachments').locator('img')).toHaveCount(1);
  // The text is kept a moment after the last key; the page then goes away as an ended app does.
  await page.waitForTimeout(800);
  await page.reload();
  await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'live');
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await expect(page.getByLabel('Title')).toHaveValue('Survives the reload');
  await expect(page.getByLabel('One sentence of context (optional)')).toHaveValue('typed before the end');
  await expect(page.getByTestId('attachments').locator('img')).toHaveCount(1);
  // Created, the draft is gone: a reload brings an empty form.
  await page.getByRole('button', { name: 'Create' }).click();
  await expect(page.getByTestId('notice')).toContainText('Created');
  await page.waitForTimeout(300);
  await page.reload();
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await expect(page.getByLabel('Title')).toHaveValue('');
  await expect(page.getByTestId('attachments')).toHaveCount(0);
});
