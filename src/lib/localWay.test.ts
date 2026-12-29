import { describe, expect, it } from 'vitest';
import { App, type AppDeps } from './app.svelte';
import { FakeLocalWay } from './fakeLocalWay';
import { FakeSource } from './fakeSource';
import { asksToSend, localState, sendLocal, setUpLocal, type LocalState } from './localWay';
import { localWayTexts, statusLine } from './localWayTexts';
import { memoryStore } from './storage';
import type { KeptView } from './storage';

const AT = '2026-01-01T14:02:00.000Z';

describe('the state of the way "folder or repository on the phone"', () => {
  it('is taken only when it is whole', () => {
    expect(localState({ origin: 'github', at: AT, changes: 2 })).toEqual({ origin: 'github', at: AT, changes: 2 });
    expect(localState({ origin: 'folder', at: AT, changes: 0, more: 1 })).toEqual({ origin: 'folder', at: AT, changes: 0 });
    for (const bad of [null, 'github', {}, { origin: 'hub', at: AT, changes: 0 }, { origin: 'github', at: 'soon', changes: 0 }, { origin: 'github', at: AT, changes: -1 }, { origin: 'github', at: AT, changes: 1.5 }, { origin: 'github', at: AT, changes: '2' }]) {
      expect(localState(bad)).toBeNull();
    }
  });

  it('asks to send only with changes, a repository to send to, and a network', () => {
    const github: LocalState = { origin: 'github', at: AT, changes: 1 };
    expect(asksToSend(github, true)).toBe(true);
    expect(asksToSend(github, false)).toBe(false);
    expect(asksToSend({ ...github, changes: 0 }, true)).toBe(false);
    expect(asksToSend({ ...github, origin: 'folder' }, true)).toBe(false);
    expect(asksToSend(null, true)).toBe(false);
  });

  it('names the way, the origin, the time and what was not sent in the status line (MOB-06)', () => {
    const de = localWayTexts('de');
    expect(statusLine(de, 'github', '14:02', 0)).toBe('Ordner am Handy · GitHub · Stand 14:02');
    expect(statusLine(de, 'folder', '14:02', 0)).toBe('Ordner am Handy · nur am Handy · Stand 14:02');
    expect(statusLine(de, 'github', '14:02', 1)).toBe('Ordner am Handy · GitHub · Stand 14:02 · 1 Änderung nicht gesendet');
    expect(statusLine(localWayTexts('en'), 'github', '14:02', 3)).toBe('Folder on the phone · GitHub · as of 14:02 · 3 changes not sent');
  });
});

let n = 0;
function deps(fake: FakeSource, way: FakeLocalWay | undefined): AppDeps {
  const queue = memoryStore<unknown[]>();
  return {
    source: () => fake,
    device: { pair: async () => 'token', login: async () => ({ kind: 'session', token: 'token' }), forget: async () => {}, confirm: async () => 'ok', canConfirm: async () => true },
    fake: true,
    viewStore: memoryStore<KeptView>(),
    queueStore: { load: () => queue.load(), save: (v) => queue.save(v), clear: () => queue.clear() },
    now: () => new Date(AT),
    newId: () => `00000000-0000-4000-8000-${String((n += 1)).padStart(12, '0')}`,
    ...(way ? { localWay: way } : {}),
  };
}

async function started(origin: 'folder' | 'github' | null): Promise<{ app: App; way: FakeLocalWay; fake: FakeSource }> {
  const fake = new FakeSource();
  const way = new FakeLocalWay(fake, () => new Date(AT));
  const app = new App(deps(fake, way));
  await app.start(null);
  if (origin) expect(await setUpLocal(app, origin)).toBeNull();
  return { app, way, fake };
}

const draft = (title: string) => ({ area: 'garden', title, context: '' });

describe('App in the way "folder or repository on the phone"', () => {
  it('offers nothing of the way where the page has none', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake, undefined));
    await app.start(null);
    expect(app.localWay).toBeUndefined();
    expect(await setUpLocal(app, 'github')).toBeNull();
    expect(app.local).toBeNull();
    await app.capture(draft('Buy seeds'));
    expect(app.sendAsk).toBeNull();
    expect(await sendLocal(app)).toBe(false);
  });

  it('sets the way up and goes to Today; going back or a failure sets nothing up', async () => {
    const { app, way } = await started(null);
    expect(app.localWay).toBe(way);
    app.screen = 'queue';
    way.cancelNextSetUp = true;
    expect(await setUpLocal(app, 'folder')).toBeNull();
    expect(app.local).toBeNull();
    expect(app.screen).toBe('queue');
    way.failNextSetUp = 'no folder';
    expect(await setUpLocal(app, 'folder')).toBe('no folder');
    expect(app.local).toBeNull();
    expect(await setUpLocal(app, 'github')).toBeNull();
    expect(app.local).toEqual({ origin: 'github', at: AT, changes: 0 });
    expect(app.screen).toBe('today');
  });

  it('asks "send now?" after a task was made, with the number of changes', async () => {
    const { app } = await started('github');
    expect(await app.capture(draft('Buy seeds'))).toBe(true);
    expect(app.sendAsk).toBe(1);
    expect(app.local?.changes).toBe(1);
    app.sendAsk = null;
    expect(app.sendAsk).toBeNull();
    expect(app.local?.changes).toBe(1);
    await app.capture(draft('Buy soil'));
    expect(app.sendAsk).toBe(2);
  });

  it('does not ask without a network, and counts the change all the same', async () => {
    const { app, way } = await started('github');
    way.offline = true;
    await app.capture(draft('Buy seeds'));
    expect(app.sendAsk).toBeNull();
    expect(app.local?.changes).toBe(1);
  });

  it('does not ask in a folder that is on the phone only', async () => {
    const { app } = await started('folder');
    await app.capture(draft('Buy seeds'));
    expect(app.sendAsk).toBeNull();
    expect(app.local?.changes).toBe(1);
  });

  it('does not ask for a task that was not made', async () => {
    const { app, fake } = await started('github');
    fake.offline = true;
    await app.capture(draft('Waits for the vault'));
    expect(app.pending).toHaveLength(1);
    expect(app.sendAsk).toBeNull();
    expect(app.local?.changes).toBe(0);
  });

  it('sends the changes; a send that did not go out keeps them and the question', async () => {
    const { app, way } = await started('github');
    await app.capture(draft('Buy seeds'));
    way.failNextSend = true;
    expect(await sendLocal(app)).toBe(false);
    expect(app.sendAsk).toBe(1);
    expect(app.local?.changes).toBe(1);
    expect(await sendLocal(app)).toBe(true);
    expect(app.sendAsk).toBeNull();
    expect(app.local?.changes).toBe(0);
  });

  it('forgets the way with the rest when the phone is disconnected', async () => {
    const { app, way } = await started('github');
    await app.capture(draft('Buy seeds'));
    await app.forget();
    expect(app.local).toBeNull();
    expect(app.sendAsk).toBeNull();
    expect(await way.current()).toBeNull();
  });

  it('makes the task also when the way cannot say whether there is a network: no question, no failed capture', async () => {
    const { app, way } = await started('github');
    way.networkUnknown = true;
    expect(await app.capture(draft('Buy seeds'))).toBe(true);
    expect(app.notice?.key).toBe('capture.created');
    expect(app.sendAsk).toBeNull();
    expect(app.local?.changes).toBe(1);
  });

  it('says so when the way could not delete its part, and keeps naming what is left', async () => {
    const { app, way } = await started('github');
    way.failNextForget = true;
    await app.forget();
    expect(app.notice).toEqual({ key: 'pair.forget_failed', tone: 'error' });
    expect(app.local?.origin).toBe('github');
    await app.forget();
    expect(app.local).toBeNull();
  });

  it('shows the way again after a restart of the page', async () => {
    const { way, fake } = await started('github');
    const again = new App(deps(fake, way));
    await again.start(null);
    expect(again.local?.origin).toBe('github');
  });
});
