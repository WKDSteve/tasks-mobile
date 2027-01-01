import { describe, expect, it, vi } from 'vitest';
import { App, type AppDeps } from './app.svelte';
import { FakeMirror } from './fakeMirror';
import { FakeSource } from './fakeSource';
import { leaveMirror, sendMirror, setAlways, useMirror } from './mirror';
import { mirrorLine, mirrorTexts } from './mirrorTexts';
import { memoryStore, restoreView, type KeptView } from './storage';

// The words of the page follow the language of the machine; these tests read the English ones.
vi.stubGlobal('navigator', { languages: ['en'] });

const NOW = new Date();
let n = 0;

interface Phone {
  app: App;
  way: FakeMirror;
  vault: FakeSource;
  deps: AppDeps;
  prefs: Map<string, string>;
}

function phone(over: Partial<AppDeps> = {}): Phone {
  const vault = new FakeSource();
  const way = new FakeMirror(vault, () => NOW);
  const prefs = new Map<string, string>();
  const deps: AppDeps = {
    source: () => vault,
    device: { pair: async () => 'token', login: async () => ({ kind: 'session', token: 'token' }), forget: async () => {}, confirm: async () => 'ok', canConfirm: async () => true },
    fake: true,
    viewStore: memoryStore<KeptView>(),
    queueStore: memoryStore<unknown[]>(),
    now: () => NOW,
    newId: () => `00000000-0000-4000-8000-${String((n += 1)).padStart(12, '0')}`,
    prefs: { get: (k) => prefs.get(k) ?? null, set: (k, v) => void prefs.set(k, v) },
    mirrorWay: way,
    ...over,
  };
  return { app: new App(deps), way, vault, deps, prefs };
}

async function inUse(over: Partial<AppDeps> = {}): Promise<Phone> {
  const p = phone(over);
  await p.app.start(null);
  expect(await useMirror(p.app)).toBeNull();
  return p;
}

const TASK = 'garden/water-the-plants';
const draft = (title: string) => ({ area: 'garden', title, context: '' });
const task = (app: App) => app.view!.tasks.find((t) => t.id === TASK)!;
const states = (app: App) => app.pending.map((i) => i.state);

describe('the way "Mirror"', () => {
  it('is not there where the page has none', async () => {
    const { app } = phone({ mirrorWay: undefined });
    await app.start(null);
    expect(app.mirrorWay).toBeUndefined();
    expect(await useMirror(app)).toBeNull();
    expect(app.mirror).toBeNull();
  });

  it('is used once its document was read and checked; else nothing changes and the card says why', async () => {
    const { app, way } = phone();
    await app.start(null);
    const before = app.viewAt;
    way.cancelNextSetUp = true;
    expect(await useMirror(app)).toBeNull();
    expect(app.mirror).toBeNull();
    way.failNextSetUp = 'no way in';
    expect(await useMirror(app)).toBe('no way in');
    way.offline = true;
    expect(await useMirror(app)).toBe('the mirror cannot be reached right now');
    way.offline = false;
    way.over = { areas: [{ name: 'garden', data_class: 'private' }] };
    expect(await useMirror(app)).toContain('may not be on the phone');
    way.over = { schema: 9 };
    expect(await useMirror(app)).toContain('cannot read');
    way.over = { exported_at: new Date(NOW.getTime() + 3_600_000).toISOString() };
    expect(await useMirror(app)).toContain('later time');
    expect(app.mirror).toBeNull();
    expect(app.viewAt).toBe(before);
    way.over = null;
    expect(await useMirror(app)).toBeNull();
    expect(app.mirror).toEqual({ always: false });
  });

  it('shows the time the PC wrote it, however old, and keeps when it was read', async () => {
    const { app, way, deps } = await inUse();
    expect(app.viewAt).toBe(new Date(NOW.getTime() - 5 * 60_000).toISOString());
    way.publish(40 * 24 * 60);
    await app.refresh();
    const old = new Date(NOW.getTime() - 40 * 24 * 3_600_000).toISOString();
    expect(app.viewAt).toBe(old);
    expect(app.connection).toBe('live');
    // After a restart without a network the copy is still there: the 14 days count from the reading.
    way.offline = true;
    const again = new App({ ...deps });
    await again.start(null);
    expect(again.mirror).toEqual({ always: false });
    expect(again.connection).toBe('offline');
    expect(again.viewAt).toBe(old);
    expect(again.view?.tasks.length).toBeGreaterThan(0);
  });

  it('keeps the time of the reading through the storage of the phone', async () => {
    const { deps } = await inUse();
    const kept = await deps.viewStore.load();
    expect(kept?.readAt).toBe(NOW.toISOString());
    expect(restoreView(JSON.parse(JSON.stringify(kept)))?.readAt).toBe(NOW.toISOString());
    expect(restoreView({ ...kept, readAt: 5 })?.readAt).toBeUndefined();
  });

  it('keeps showing the last good state when a later document may not be shown', async () => {
    const { app, way } = await inUse();
    const good = app.viewAt;
    way.over = { areas: [{ name: 'garden', data_class: 'private' }] };
    await app.refresh();
    expect(app.connection).toBe('offline');
    expect(app.viewAt).toBe(good);
    expect(app.notice?.params?.['text']).toContain('may not be on the phone');
    way.over = null;
    await app.refresh();
    expect(app.connection).toBe('live');
    expect(app.notice).toBeNull();
  });

  it('reads the task, the meetings, the contacts and the learning paths out of the document, not from the hub', async () => {
    const { app, vault } = await inUse();
    vault.offline = true;
    await app.openTask(task(app));
    expect(app.detail?.body).not.toBe('');
    await app.openContacts();
    expect(app.contacts?.length).toBeGreaterThan(0);
    await app.openContact(app.contacts![0]!);
    expect(app.contactView).not.toBeNull();
    expect(app.meetings?.length).toBeGreaterThan(0);
    await app.openMeeting(app.meetings![0]!);
    expect(app.meetingView).not.toBeNull();
    await app.openLearn();
    expect(app.learnSteps?.length).toBeGreaterThan(0);
    await app.openPath(app.paths![0]!);
    expect(app.pathView?.points.length).toBeGreaterThan(0);
  });

  it('says what the mirror does not hold instead of showing it empty', async () => {
    const { app, way } = phone();
    way.exportOnly = true;
    await app.start(null);
    expect(await useMirror(app)).toBeNull();
    expect(app.view?.tasks.length).toBeGreaterThan(0);
    await app.openTask(task(app));
    expect(app.detail).toBeNull();
    expect(app.notice?.params?.['text']).toBe('The mirror has no more of this than the list shows.');
    expect(app.hasPaths).toBe(false);
    expect(app.meetings).toBeNull();
    await app.openContacts();
    expect(app.contactsRefused).toBe(true);
  });

  it('leaves the mirror for the hub, and pairing does the same', async () => {
    const { app, vault, prefs } = await inUse();
    vault.touch(TASK);
    await leaveMirror(app);
    expect(app.mirror).toBeNull();
    expect(app.source).toBe(vault);
    expect(app.viewAt).toBe(NOW.toISOString());
    expect(prefs.get('tasks-mobile.mirror')).toBe('');
    await useMirror(app);
    await app.pair('a'.repeat(32), '');
    expect(app.mirror).toBeNull();
    expect(app.source).toBe(vault);
  });

  it('drops an answer of the hub that comes after the switch', async () => {
    const { app, vault, deps } = await inUse();
    await leaveMirror(app);
    const hello = vault.hello.bind(vault);
    let go = (): void => {};
    vault.hello = async () => {
      await new Promise<void>((resolve) => (go = resolve));
      return hello();
    };
    const slow = app.refresh();
    const switched = useMirror(app);
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(app.mirror).not.toBeNull();
    const save = deps.viewStore.save.bind(deps.viewStore);
    const saved: (string | undefined)[] = [];
    deps.viewStore.save = async (kept) => {
      saved.push(kept.readAt);
      await save(kept);
    };
    go();
    await Promise.all([slow, switched]);
    // every copy written after the switch is one of the mirror
    expect(saved.length).toBeGreaterThan(0);
    expect(saved.every((at) => at !== undefined)).toBe(true);
    expect(app.viewAt).not.toBe(NOW.toISOString());
  });

  it('asks no hub for a session while it is in use, and asks for one on the way back', async () => {
    let logins = 0;
    const device = { pair: async () => 'token', login: async () => ((logins += 1), { kind: 'unpaired' as const }), forget: async () => {}, confirm: async () => 'ok', canConfirm: async () => true };
    const { app } = phone({ fake: false, device });
    await app.start(null);
    expect(app.screen).toBe('pair');
    await useMirror(app);
    expect(app.screen).toBe('today');
    expect(app.canRetry).toBe(true);
    expect(logins).toBe(1);
    await leaveMirror(app);
    expect(logins).toBe(2);
    expect(app.screen).toBe('pair');
  });

  it('goes with the disconnecting of the phone; what could not be deleted is said', async () => {
    const { app, way, prefs } = await inUse();
    way.failNextForget = true;
    await app.forget();
    expect(app.mirror).toBeNull();
    expect(app.view).toBeNull();
    expect(prefs.get('tasks-mobile.mirror')).toBe('');
    expect(app.notice?.key).toBe('pair.forget_failed');
  });
});

describe('a write through the mirror', () => {
  it('waits until it is sent, is sent until the PC answered, and only then it is done', async () => {
    const { app, way } = await inUse();
    await app.capture(draft('Buy seeds'));
    expect(states(app)).toEqual(['waiting']);
    expect(way.wishes).toHaveLength(0);
    expect(app.sendAsk).toBe(1);
    // A refresh sends nothing: "Later" is later.
    await app.refresh();
    expect(states(app)).toEqual(['waiting']);
    expect(await sendMirror(app)).toBe(true);
    expect(states(app)).toEqual(['sent']);
    expect(app.sendAsk).toBeNull();
    expect(way.wishes).toEqual([{ id: app.pending[0]!.clientOpId, at: app.pending[0]!.queuedAt, op: expect.objectContaining({ op: 'new', area: 'garden', title: 'Buy seeds' }) }]);
    expect(app.notice?.key).toBe('capture.queued');
    await app.refresh();
    expect(states(app)).toEqual(['sent']);
    expect(app.view?.tasks.some((t) => t.title === 'Buy seeds')).toBe(false);
    await way.work();
    await app.refresh();
    expect(app.pending).toHaveLength(0);
    expect(app.view?.tasks.some((t) => t.title === 'Buy seeds')).toBe(true);
    expect(app.notice?.key).toBe('capture.created');
  });

  it('carries no file name, no key and nothing of the phone but the wish', async () => {
    const { app, way } = await inUse();
    await app.setStatus(task(app), 'parked');
    await sendMirror(app);
    expect(Object.keys(way.wishes[0]!).sort()).toEqual(['at', 'id', 'op']);
    expect(way.wishes[0]!.op).toEqual({ op: 'set', id: TASK, patch: { status: 'parked' }, if_match: expect.any(String) });
  });

  it('stays on the phone when it could not be left, and is left once although it is sent again', async () => {
    const { app, way } = await inUse();
    await app.capture(draft('Buy seeds'));
    way.failNextLeave = true;
    expect(await sendMirror(app)).toBe(false);
    expect(states(app)).toEqual(['waiting']);
    expect(app.sendAsk).toBe(1);
    way.offline = true;
    expect(await sendMirror(app)).toBe(false);
    expect(states(app)).toEqual(['waiting']);
    way.offline = false;
    expect(await sendMirror(app)).toBe(true);
    await app.sendNow();
    expect(way.wishes).toHaveLength(1);
  });

  it('does not ask without a network', async () => {
    const { app, way } = await inUse();
    way.offline = true;
    await app.capture(draft('Buy seeds'));
    expect(states(app)).toEqual(['waiting']);
    expect(app.sendAsk).toBeNull();
  });

  it('goes out at once, without a question, when the person chose that', async () => {
    const { app, way, prefs } = await inUse();
    await app.setStatus(task(app), 'parked');
    expect(way.wishes).toHaveLength(0);
    expect(app.sendAsk).toBeNull();
    expect(await setAlways(app, true)).toBe(true);
    // what waited goes with the choice
    expect(way.wishes).toHaveLength(1);
    await app.capture(draft('Buy seeds'));
    expect(app.sendAsk).toBeNull();
    expect(states(app)).toEqual(['sent', 'sent']);
    expect(app.notice?.key).toBe('capture.queued');
    expect(prefs.get('tasks-mobile.mirror')).toBe('always');
    await app.setRemind(app.view!.tasks.find((t) => t.id === 'kitchen/fix-the-tap')!, { remind: '2031-01-02' });
    expect(app.notice?.params?.['text']).toContain('Sent');
    await way.work();
    await app.refresh();
    expect(app.notice).toBeNull();
    expect(states(app)).toEqual([]);
    // sent without a network, it goes out with the next reading
    way.offline = true;
    await app.capture(draft('Buy soil'));
    expect(states(app)).toEqual(['waiting']);
    way.offline = false;
    await app.refresh();
    expect(states(app)).toEqual(['sent']);
  });

  it('says when a second change of the same task will likely conflict', async () => {
    const { app } = await inUse();
    await app.setStatus(task(app), 'parked');
    expect(app.notice?.params?.['text']).not.toContain('earlier change');
    await app.setRemind(task(app), { remind: '2030-01-02' });
    expect(app.notice?.params?.['text']).toContain('An earlier change of it still waits.');
  });

  it("shows the PC's state for a conflict and never sends it again", async () => {
    const { app, way, vault } = await inUse();
    await app.setStatus(task(app), 'parked');
    expect(app.notice?.params?.['text']).toContain('Kept on this phone');
    vault.touch(TASK);
    await sendMirror(app);
    expect(app.notice).toBeNull();
    await way.work();
    await app.refresh();
    expect(app.pending[0]).toMatchObject({ state: 'conflict', current: { title: task(app).title, status: task(app).status, at: NOW.toISOString() } });
    await app.sendNow();
    expect(way.wishes).toHaveLength(1);
  });

  it('refused by the PC is not said to be created, and tried again it is another wish', async () => {
    const { app, way } = await inUse();
    way.refuse = ['new'];
    await app.capture(draft('Buy seeds'));
    await sendMirror(app);
    await way.work();
    await app.refresh();
    expect(app.pending[0]).toMatchObject({ state: 'refused', code: 'forbidden' });
    expect(app.notice?.key).toBe('capture.not_taken');
    way.refuse = [];
    await app.retry(app.pending[0]!.clientOpId);
    expect(way.wishes).toHaveLength(2);
    expect(way.wishes[1]!.id).not.toBe(way.wishes[0]!.id);
    await way.work();
    await app.refresh();
    expect(app.pending).toHaveLength(0);
  });

  it('sent before a restart is settled after it', async () => {
    const { app, way, deps } = await inUse();
    await app.setStatus(task(app), 'parked');
    await sendMirror(app);
    const again = new App({ ...deps });
    await way.work();
    await again.start(null);
    expect(again.pending).toHaveLength(0);
    expect(task(again).status).toBe('parked');
  });

  it('that needs the PC is not queued: finishing, files, the lists', async () => {
    const { app, way } = await inUse();
    await app.askFinish(task(app));
    expect(app.preview).toBeNull();
    expect(app.notice?.params?.['text']).toContain('This needs the PC.');
    app.notice = null;
    expect(await app.enqueue({ op: 'entry_set', id: '_list-einkauf/milk', done: true, if_match: 'e1' }, '_list-einkauf', 'Milk')).toBeNull();
    expect(app.notice).not.toBeNull();
    expect(await app.capture(draft('With a photo'), [{ blob: new Blob(['x'], { type: 'image/png' }), kind: 'photo' }])).toBe(false);
    expect(app.notice).toMatchObject({ params: { text: expect.stringContaining('Files do not go through the mirror') } });
    expect(app.pending).toHaveLength(0);
    expect(way.wishes).toHaveLength(0);
  });

  it('queued for the hub before and not for the mirror is refused there with its reason, and goes to the hub again', async () => {
    const { app, vault } = phone();
    await app.start(null);
    vault.offline = true;
    await app.refresh();
    const add = { op: 'time_add', area: 'garden', date: '2026-12-01', entry: { type: 'work', start: '09:00', end: '10:00' } } as const;
    await app.enqueue(add, 'garden', 'garden');
    await app.setStatus(task(app), 'parked');
    vault.offline = false;
    await useMirror(app);
    await sendMirror(app);
    expect(app.pending.map((i) => [i.op.op, i.state])).toEqual([['time_add', 'refused'], ['set', 'sent']]);
    expect(app.pending[0]!.message).toContain('This needs the PC.');
    await leaveMirror(app);
    await app.retry(app.pending[0]!.clientOpId);
    expect(app.pending.map((i) => i.state)).toEqual(['sent']);
  });

  it('a ticked step is not offered again while its wish has no answer', async () => {
    const { app, way } = await inUse();
    await app.openLearn();
    const step = app.learnSteps!.find((s) => !s.safety && !s.needsResult)!;
    await app.tickStep(step, 'learned');
    await app.openLearn();
    expect(app.learnTicked.has(step.path)).toBe(true);
    await sendMirror(app);
    await app.openLearn();
    expect(app.learnTicked.has(step.path)).toBe(true);
    await way.work();
    await app.refresh();
    await app.openLearn();
    expect(app.learnTicked.has(step.path)).toBe(false);
  });
});

it('the status line names the way, the time, and what is not sent apart from what has no answer', () => {
  const de = mirrorTexts('de');
  expect(mirrorLine(de, '14:02', false, 0, 0)).toBe('Spiegel · Stand 14:02');
  expect(mirrorLine(de, '14:02', true, 2, 1)).toBe('Spiegel · Stand 14:02 · gerade nicht erreichbar · 2 nicht gesendet · 1 gesendet, noch keine Antwort');
  expect(mirrorLine(mirrorTexts('en'), null, false, 1, 0)).toBe('Mirror · nothing kept on this device yet · 1 not sent');
});
