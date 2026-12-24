import AxeBuilder from '@axe-core/playwright';
import { expect, fakeHub, open, test } from './fixtures';

// The lists on the phone: only the lists the hub releases are there (a private one, and one whose class is no known word,
// are in no part of the page), an entry is added and ticked at once, and the page is free of axe violations.
test('the lists: the released ones are shown, a private one and one with a broken class are nowhere', async ({ page }) => {
  await open(page, '/', 'start');
  await page.getByTestId('open-lists').click();
  const lists = page.getByTestId('lists');
  await expect(lists.locator('[data-list="_list-einkauf"]')).toBeVisible();
  await expect(lists.locator('[data-list="_list-ideen"]')).toBeVisible();
  await expect(lists.locator('[data-list]')).toHaveCount(2);
  const html = await page.content();
  for (const word of ['Nur fuer mich', 'Kaputte Klasse', '_list-aha', '_list-kaputt']) expect(html, word).not.toContain(word);
  const scan = await new AxeBuilder({ page }).analyze();
  expect(scan.violations).toEqual([]);
});

test('an entry is added, ticked and shown again from the hub', async ({ page }) => {
  await open(page, '/', 'start');
  await page.getByTestId('open-lists').click();
  await page.locator('[data-list="_list-einkauf"]').click();
  await expect(page.getByTestId('list-title')).toContainText('Einkauf');
  await page.getByTestId('list-line').fill('Eier');
  await page.getByTestId('list-add').click();
  const eier = page.locator('input[data-entry^="_list-einkauf/2"]').first();
  await expect(page.getByText('Eier')).toBeVisible();
  await expect(eier).not.toBeChecked();
  await eier.check();
  await expect(eier).toBeChecked();
  await expect(page.getByTestId('list-line')).toHaveValue('');
  const scan = await new AxeBuilder({ page }).analyze();
  expect(scan.violations).toEqual([]);
});

test('a tick stays while the list is read again, however slow the hub is', async ({ page }) => {
  await open(page, '/', 'start');
  await page.getByTestId('open-lists').click();
  await page.locator('[data-list="_list-einkauf"]').click();
  const box = page.locator('input[data-entry]:not(:checked)').first();
  const entry = await box.getAttribute('data-entry');
  // What the box shows in every frame from the tick on, until the slow list was read again.
  const seen = await page.evaluate(async (id) => {
    const hub = (window as unknown as { __fakeHub: { list(id: string): Promise<unknown> } }).__fakeHub;
    const read = hub.list.bind(hub);
    let done = false;
    hub.list = async (list) => {
      await new Promise((go) => setTimeout(go, 400));
      const answer = await read(list);
      setTimeout(() => (done = true), 100);
      return answer;
    };
    const input = () => document.querySelector<HTMLInputElement>(`input[data-entry="${id}"]`);
    input()!.click();
    const states = new Set<boolean>();
    while (!done) {
      await new Promise((go) => requestAnimationFrame(go));
      states.add(input()!.checked);
    }
    return [...states];
  }, entry);
  expect(seen).toEqual([true]);
});

test('without the PC an entry and a tick wait in sight and go out when it is back', async ({ page }) => {
  await open(page, '/', 'start');
  await page.getByTestId('open-lists').click();
  await page.locator('[data-list="_list-einkauf"]').click();
  await expect(page.getByTestId('list-title')).toContainText('Einkauf');
  await fakeHub(page, { offline: true });
  await page.getByTestId('list-line').fill('Eier');
  await page.getByTestId('list-add').click();
  const waiting = page.getByTestId('list-waiting');
  await expect(waiting).toContainText('Eier');
  await expect(page.getByTestId('list-line')).toHaveValue('');
  const milch = page.locator('input[data-entry="_list-einkauf/milch"]');
  await milch.check();
  await expect(milch).toBeChecked();
  await expect(waiting.locator('li')).toHaveCount(2);
  const scan = await new AxeBuilder({ page }).analyze();
  expect(scan.violations).toEqual([]);

  await fakeHub(page, { offline: false });
  await waiting.getByRole('button').click();
  await page.getByTestId('queue').locator('li').first().waitFor();
  await page.locator('main button.primary').first().click();
  await expect(page.getByTestId('queue')).toHaveCount(0);
});

test('a list gone meanwhile: the words are shown and can be copied, and what does not read back is said', async ({ page }) => {
  await open(page, '/', 'start');
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open('tasks-mobile-queue');
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    const base = { scope: '_list-fort', label: 'Fort', queuedAt: '2026-01-01', state: 'waiting' };
    const tx = db.transaction('queue', 'readwrite');
    tx.objectStore('queue').put(
      [
        { ...base, clientOpId: 'abcdefgh-1', op: { op: 'entry_add', list: '_list-fort', id: '_list-fort/20260101-000000-0123456789abcdef0123456789abcdef', title: 'Geschenk' } },
        { ...base, clientOpId: 'abcdefgh-2', op: { op: 'entry_later', title: 'Geheim' } },
      ],
      'items',
    );
    await new Promise((resolve) => (tx.oncomplete = resolve));
    db.close();
  });
  await page.reload();
  await page.getByRole('button', { name: /Wartet|Waiting/ }).first().click();
  const row = page.getByTestId('queue').locator('li');
  await expect(row).toHaveCount(1);
  await expect(row).toHaveAttribute('data-state', 'conflict');
  await expect(row).toContainText('Geschenk');
  await expect(row.getByRole('button')).toHaveCount(2); // copy and drop, no "send again"
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await row.getByRole('button').first().click();
  await expect(row.getByRole('status')).toHaveText(/Kopiert|Copied/);
  const unread = page.getByTestId('queue-unread');
  await expect(unread).toContainText('1');
  expect(await page.content()).not.toContain('Geheim');
  const scan = await new AxeBuilder({ page }).analyze();
  expect(scan.violations).toEqual([]);
  await unread.getByRole('button').click();
  await expect(unread).toHaveCount(0);
});

test('after a restart without the PC the titles of the lists are there, and an entry can be written', async ({ page }) => {
  // The PC is away from the start of the page on.
  await page.addInitScript(() => {
    let hub: { offline: boolean };
    Object.defineProperty(window, '__fakeHub', {
      get: () => hub,
      set: (made: { offline: boolean }) => {
        hub = made;
        hub.offline = sessionStorage.getItem('away') === '1';
      },
    });
  });
  await open(page, '/', 'start');
  await page.getByTestId('open-lists').click();
  await expect(page.locator('[data-list="_list-einkauf"]')).toBeVisible();
  // The list is shown before its copy is written: the restart comes after that.
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          new Promise<string>((resolve) => {
            const open = indexedDB.open('tasks-mobile-lists', 1);
            open.onupgradeneeded = () => open.result.createObjectStore('lists');
            open.onsuccess = () => {
              const get = open.result.transaction('lists', 'readonly').objectStore('lists').get('last');
              get.onsuccess = () => {
                open.result.close();
                resolve(JSON.stringify(get.result ?? null));
              };
            };
          }),
      ),
    )
    .toContain('_list-einkauf');
  await page.evaluate(() => sessionStorage.setItem('away', '1'));
  await page.reload();
  await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'offline');
  await page.getByTestId('open-lists').click();
  await page.locator('[data-list="_list-einkauf"]').click();
  await page.getByTestId('list-line').fill('Eier');
  await page.getByTestId('list-add').click();
  await expect(page.getByTestId('list-waiting')).toContainText('Eier');
  expect(await page.content()).not.toContain('Milch');
  const scan = await new AxeBuilder({ page }).analyze();
  expect(scan.violations).toEqual([]);
});

test('an older hub that takes no id: the entry stays with its reason, its words can be copied, and it can be sent again', async ({ page }) => {
  await open(page, '/', 'start');
  await page.getByTestId('open-lists').click();
  await page.locator('[data-list="_list-einkauf"]').click();
  await page.evaluate(() => {
    (window as unknown as { __fakeHub: { noEntryIds: boolean } }).__fakeHub.noEntryIds = true;
  });
  await page.getByTestId('list-line').fill('Eier');
  await page.getByTestId('list-add').click();
  await page.getByTestId('list-waiting').getByRole('button').click();
  const row = page.getByTestId('queue').locator('li');
  await expect(row).toHaveAttribute('data-state', 'refused');
  await expect(row).toContainText('Eier');
  await expect(row).toContainText(/älter|older/);
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await row.getByRole('button', { name: /kopieren|copy/i }).click();
  await expect(row.getByRole('status')).toHaveText(/Kopiert|Copied/);
  await page.evaluate(() => {
    (window as unknown as { __fakeHub: { noEntryIds: boolean } }).__fakeHub.noEntryIds = false;
  });
  await row.getByRole('button', { name: /erneut|again/i }).click();
  await expect(page.getByTestId('queue')).toHaveCount(0);
});
