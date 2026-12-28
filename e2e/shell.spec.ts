import type { Page } from '@playwright/test';
import { expect, smallTargets, test } from './fixtures';

// The build for the Tauri shell (`dist-shell/`), against a bridge the test stands in for the shell. It is served with
// `connect-src 'none'` (tools/csp.mjs), so a request the page made by itself would fail and show in the console.

const port = Number(process.env['E2E_PORT'] ?? '4317') + 1;
const SHELL = `http://127.0.0.1:${port}/`;
const LINK = 'https://pc.example.ts.net/#appkit-pair=1&app=tasks&code=00ff00ff00ff00ff00ff00ff00ff00ff';

/** The hub behind the shell: what each route of the app answers. */
const ROUTES: Record<string, unknown> = {
  '/api/tasks/hello': { instance: 'x', version: '9.9.9', engine: { ready: true, problem: null, capabilities: [] } },
  '/api/tasks/device': { kind: 'tasks.device', level: 'change' },
  '/api/tasks/areas': { kind: 'tasks.areas', areas: [{ name: 'garden', data_class: 'public' }] },
  '/api/tasks/snapshot': {
    kind: 'tasks.snapshot',
    rev: 'r1',
    areas: [{ name: 'garden', by_status: { open: 1 } }],
    tasks: [{ id: 'garden/shed', area: 'garden', title: 'Paint the shed', status: 'open', etag: 'e1' }],
  },
  '/api/tasks/next': { kind: 'tasks.next', task: null, alternatives: [] },
};

interface Call {
  cmd: string;
  args: { request?: { method?: string; path?: string; link?: string; name?: string; body?: string | null } } | null;
}

const HUB_A = 'a'.repeat(32);
const HUB_B = 'b'.repeat(32);

interface Stand {
  calls: Call[];
  /** How the hub is: `ok`, or the word `link_fetch` refuses with. */
  hub: 'ok' | 'unreachable' | 'unpaired';
  paired: boolean;
  /** The id of the hub the shell is paired with. */
  id: string;
  /** What the clipboard holds. */
  clipboard: string | null;
}

/** Puts the shell's `invoke` into the page; what it is asked is answered here and kept. */
async function standIn(page: Page, paired = false): Promise<Stand> {
  const stand: Stand = { calls: [], hub: 'ok', paired, id: HUB_A, clipboard: LINK };
  await page.exposeFunction('__shell', (cmd: string, args: Call['args']) => {
    stand.calls.push({ cmd, args });
    switch (cmd) {
      case 'phone_state':
        return { paired: stand.paired, confirm: false, hub: stand.paired ? stand.id : null };
      case 'clipboard_text':
        return stand.clipboard;
      case 'phone_scan':
        return LINK;
      case 'phone_pair':
        stand.paired = true;
        return { paired: true, confirm: false, hub: stand.id };
      case 'phone_forget':
        stand.paired = false;
        return { paired: false, confirm: false };
      case 'link_fetch': {
        if (stand.hub !== 'ok') return { refused: stand.hub };
        const path = (args?.request?.path ?? '').split('?')[0]!;
        const doc = ROUTES[path];
        return { status: doc === undefined ? 404 : 200, contentType: 'application/json', etag: null, body: JSON.stringify(doc ?? {}) };
      }
      default:
        return { refused: 'failed' };
    }
  });
  await page.addInitScript(() => {
    const ask = (window as unknown as { __shell: (cmd: string, args: unknown) => Promise<{ refused?: string }> }).__shell;
    (window as unknown as { __TAURI_INTERNALS__: unknown }).__TAURI_INTERNALS__ = {
      invoke: async (cmd: string, args?: unknown) => {
        const answer = await ask(cmd, args ?? null);
        if (answer && typeof answer === 'object' && answer.refused) throw { kind: answer.refused };
        return answer;
      },
    };
  });
  return stand;
}

/** Every address the page asked for. */
function addresses(page: Page): string[] {
  const seen: string[] = [];
  page.on('request', (request) => seen.push(request.url()));
  return seen;
}

test('pairs by scanning through the shell, reads over the bridge, and reaches the network for its own files only', async ({ page }) => {
  const stand = await standIn(page);
  const asked = addresses(page);
  await page.goto(SHELL);
  await page.getByTestId('pair-scan').click();
  await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'live');
  expect(stand.calls.find((c) => c.cmd === 'phone_pair')!.args!.request).toEqual({ link: LINK, name: 'Phone' });
  await page.getByRole('button', { name: 'List', exact: true }).click();
  await expect(page.getByText('Paint the shed')).toBeVisible();
  const paths = stand.calls.filter((c) => c.cmd === 'link_fetch').map((c) => c.args!.request!.path!);
  expect(paths).toContain('/api/tasks/snapshot');
  expect(paths.every((p) => p.startsWith('/api/'))).toBe(true);
  expect(asked.filter((url) => !url.startsWith(SHELL) || url.includes('/api/') || url.includes('/auth/'))).toEqual([]);
  expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(0);
  expect(await page.locator('link[rel="manifest"]').count()).toBe(0);
});

test('a pasted link pairs; a bare code is refused at the field and never reaches the shell', async ({ page }) => {
  const stand = await standIn(page);
  await page.goto(SHELL);
  await page.getByLabel('Pairing link').fill('00ff00ff00ff00ff00ff00ff00ff00ff');
  await page.getByRole('button', { name: 'Connect' }).click();
  await expect(page.locator('#pair-link-error')).toBeVisible();
  expect(stand.calls.some((c) => c.cmd === 'phone_pair')).toBe(false);
  await page.getByLabel('Pairing link').fill(LINK);
  await page.getByRole('button', { name: 'Connect' }).click();
  await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'live');
});

test('a paired app signs in by itself, offers no file and no push, and goes back to pairing when the PC lets it go', async ({ page }) => {
  const stand = await standIn(page, true);
  await page.goto(SHELL);
  await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'live');
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await expect(page.getByTestId('no-files')).toBeVisible();
  expect(await page.locator('input[type="file"]').count()).toBe(0);
  await page.getByRole('button', { name: /Waiting/ }).click();
  await expect(page.getByTestId('file-pair')).toHaveCount(0);
  await expect(page.getByTestId('push')).toHaveCount(0);
  stand.hub = 'unpaired';
  stand.paired = false;
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.getByTestId('pair-scan')).toBeVisible();
});

test('the button beside scanning pastes the link and pairs; an empty clipboard is said at the field', async ({ page }) => {
  const stand = await standIn(page);
  stand.clipboard = null;
  await page.goto(SHELL);
  await page.getByTestId('pair-paste').click();
  await expect(page.locator('#pair-link-error')).toBeVisible();
  expect(stand.calls.some((c) => c.cmd === 'phone_pair')).toBe(false);
  stand.clipboard = `  ${LINK}\n`;
  await page.getByTestId('pair-paste').click();
  await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'live');
  expect(stand.calls.find((c) => c.cmd === 'phone_pair')!.args!.request!.link).toBe(LINK);
});

test('what waits for one PC is never sent to another, is named there, and goes to its own PC again', async ({ page }) => {
  const stand = await standIn(page, true);
  const posts = () => stand.calls.filter((c) => c.cmd === 'link_fetch' && c.args!.request!.method === 'POST');
  await page.goto(SHELL);
  await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'live');
  stand.hub = 'unreachable';
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await page.getByLabel('Title').fill('For the first PC');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await expect(page.getByRole('button', { name: /Waiting/ })).toContainText('1');
  const before = posts().length;

  // The first PC lets the phone go; it is paired with another one.
  stand.hub = 'unpaired';
  stand.paired = false;
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.getByTestId('pair-scan')).toBeVisible();
  stand.id = HUB_B;
  stand.hub = 'ok';
  await page.getByTestId('pair-scan').click();
  await expect(page.getByTestId('elsewhere')).toContainText('For the first PC');
  await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'live');
  await page.getByRole('button', { name: /Waiting/ }).click();
  await expect(page.getByRole('main').getByText('For the first PC')).toHaveCount(1);
  expect(posts().length).toBe(before);

  // Back with the first PC: it waits there still, and is sent.
  stand.id = HUB_A;
  await page.reload();
  await expect.poll(() => posts().length).toBeGreaterThan(before);
  expect(posts().at(-1)!.args!.request!.body).toContain('For the first PC');
  await expect(page.getByTestId('elsewhere')).toHaveCount(0);
});

/** The databases of the first hub that are still there. */
const keptForFirst = (page: Page) =>
  page.evaluate(async (hub) => (await indexedDB.databases()).map((d) => d.name ?? '').filter((n) => n.endsWith(`@${hub}`)).sort(), HUB_A);

/** A write waits for the first PC, and the phone is then paired with another. */
async function changeHub(page: Page, stand: Stand): Promise<void> {
  await page.goto(SHELL);
  await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'live');
  stand.hub = 'unreachable';
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await page.getByLabel('Title').fill('For the first PC');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await expect(page.getByRole('button', { name: /Waiting/ })).toContainText('1');
  stand.hub = 'unpaired';
  stand.paired = false;
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.getByTestId('pair-scan')).toBeVisible();
  stand.id = HUB_B;
  stand.hub = 'ok';
  await page.getByTestId('pair-scan').click();
  await expect(page.getByTestId('elsewhere')).toContainText('For the first PC');
  await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'live');
}

test('discarding, asked twice, deletes what waited for the other PC', async ({ page }) => {
  const stand = await standIn(page, true);
  await changeHub(page, stand);
  expect(await keptForFirst(page)).not.toEqual([]);
  await page.getByTestId('elsewhere-discard').click();
  expect(await keptForFirst(page)).not.toEqual([]);
  await page.getByTestId('elsewhere-discard-sure').click();
  await expect(page.getByTestId('elsewhere')).toHaveCount(0);
  await expect.poll(() => keptForFirst(page)).toEqual([]);
});

test('disconnecting deletes what waited for every PC, and names none of it any more', async ({ page }) => {
  const stand = await standIn(page, true);
  await changeHub(page, stand);
  await page.getByRole('button', { name: /Waiting/ }).click();
  await page.getByRole('button', { name: 'Disconnect and delete the data' }).click();
  await page.getByTestId('forget-confirm').getByRole('button', { name: 'Disconnect and delete the data' }).click();
  await expect(page.getByTestId('pair-scan')).toBeVisible();
  await expect(page.getByTestId('elsewhere')).toHaveCount(0);
  await expect.poll(() => keptForFirst(page)).toEqual([]);
});

// The shell's own first screen, which the page in a browser never shows (MUI-02).
test('every target of the pairing screen is at least 44 px', async ({ page }) => {
  await standIn(page);
  await page.goto(SHELL);
  await expect(page.getByTestId('pair-scan')).toBeVisible();
  expect(await smallTargets(page)).toEqual([]);
});
