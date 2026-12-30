import { describe, expect, it, vi } from 'vitest';
import { App, pairingCodeOf, type AppDeps, type DeviceAccess, type DeviceLogin } from './app.svelte';
import { FakeSource } from './fakeSource';
import { pointResult } from './typed.svelte';
import { MAX_FILE_BYTES, MAX_WAITING_BYTES, memoryFileStore } from './attach';
import { restoreDraft, type KeptDraft } from './capture';
import { memoryStore, restoreLists } from './storage';
import type { KeptLists, KeptOrders, KeptView } from './storage';
import { keepOrder, workOrder, type WorkOrder } from './workOrder';
import { AnswerLost, HubBusy, HubRefused, Unpaired, Unreachable, type DataSource, NotStarted, Blocked } from './source';
import type { PushAccess } from './push';
import type { DeviceRecord } from 'appkit-ui/device';
import { loginAt } from './device';
import { attachToTask, filesFor } from './attachTask';
import { addEntry, entryPhoto, pendingTick, tickEntry, waitingFor } from './listWrites';
import { GONE } from './queue';
import { listDetail, listList, meetingList } from './parse';

const GOOD_CODE = 'b'.repeat(32);

/** A device as appkit-ui/device is to the page: paired once, a session for every login, refused when revoked. */
interface FakeDevice extends DeviceAccess {
  paired: boolean;
  revoked: boolean;
  offline: boolean;
  /** The hub has too many logins right now (429). */
  busy: boolean;
  logins: number;
  names: string[];
}

function fakeDevice(paired = false): FakeDevice {
  const d: FakeDevice = {
    paired,
    revoked: false,
    offline: false,
    busy: false,
    logins: 0,
    names: [],
    async pair(code, name) {
      if (code !== GOOD_CODE) throw new Error('code expired');
      d.paired = true;
      d.names.push(name);
      return 'p'.repeat(64);
    },
    async login(): Promise<DeviceLogin> {
      if (d.offline) throw new TypeError('Failed to fetch');
      if (d.busy) return { kind: 'busy' };
      d.logins += 1;
      if (!d.paired) return { kind: 'unpaired' };
      if (d.revoked) {
        d.paired = false;
        return { kind: 'refused' };
      }
      return { kind: 'session', token: String(d.logins).padStart(64, '0') };
    },
    async forget() {
      d.paired = false;
    },
    confirm: async (method, path, body) => `confirmed:${method} ${path} ${body}`,
    canConfirm: async () => d.paired,
  };
  return d;
}

/** The fake hub behind a session token: a token in `dead` is refused (the hub restarted). */
function sourceFor(fake: FakeSource, dead: Set<string | null>): (token: string | null) => DataSource {
  return (token) => {
    const gate = <T>(work: () => Promise<T>): Promise<T> => (dead.has(token) ? Promise.reject(new Unpaired()) : work());
    return {
      kind: 'hub',
      hello: () => gate(() => fake.hello()),
      level: () => gate(() => fake.level()),
      testingSheets: (id) => gate(() => fake.testingSheets(id)),
      codePlaces: (id) => gate(() => fake.codePlaces(id)),
      testingRun: () => gate(() => fake.testingRun()),
      testingStart: (id, confirm) => gate(() => fake.testingStart(id, confirm)),
      vault: () => gate(() => fake.vault()),
      task: (id) => gate(() => fake.task(id)),
      paths: () => gate(() => fake.paths()),
      pathMap: (includeDone: boolean) => gate(() => fake.pathMap(includeDone)),
      milestone: (id: string) => gate(() => fake.milestone(id)),
      meetings: (since, until) => gate(() => fake.meetings(since, until)),
      meeting: (id) => gate(() => fake.meeting(id)),
      contacts: () => gate(() => fake.contacts()),
      finished: (q) => gate(() => fake.finished(q)),
      reports: (id) => gate(() => fake.reports(id)),
      workOrder: (area, variant) => gate(() => fake.workOrder(area, variant)),
      decisions: () => gate(() => fake.decisions()),
      worktime: (date) => gate(() => fake.worktime(date)),
      released: (query) => gate(() => fake.released(query)),
      reorder: (id, op, dry) => gate(() => fake.reorder(id, op, dry)),
      questions: (path) => gate(() => fake.questions(path)),
      answerQuestion: (id, op) => gate(() => fake.answerQuestion(id, op)),
      contact: (id) => gate(() => fake.contact(id)),
      lists: () => gate(() => fake.lists()),
      list: (id) => gate(() => fake.list(id)),
      path: (id) => gate(() => fake.path(id)),
      learnNext: () => gate(() => fake.learnNext()),
      learnHistory: (since, until) => gate(() => fake.learnHistory(since, until)),
      write: (id, op) => gate(() => fake.write(id, op)),
      donePreview: (id) => gate(() => fake.donePreview(id)),
      upload: (id, file, name, kind) => gate(() => fake.upload(id, file, name, kind)),
      pushKey: () => gate(() => fake.pushKey()),
      pushSubscribe: (body) => gate(() => fake.pushSubscribe(body)),
      pushUnsubscribe: () => gate(() => fake.pushUnsubscribe()),
      signOut: () => gate(() => fake.signOut()),
    };
  };
}

let n = 0;
function deps(fake: FakeSource, over: Partial<AppDeps> = {}): AppDeps & { views: ReturnType<typeof memoryStore<KeptView>> } {
  const views = memoryStore<KeptView>();
  const queue = memoryStore<unknown[]>();
  return {
    source: () => fake,
    device: fakeDevice(),
    fake: true,
    viewStore: views,
    queueStore: { load: () => queue.load(), save: (v) => queue.save(v), clear: () => queue.clear() },
    now: () => new Date('2026-01-01T00:00:00Z'),
    newId: () => `00000000-0000-4000-8000-${String((n += 1)).padStart(12, '0')}`,
    views,
    ...over,
  };
}

describe('App on the synthetic vault', () => {
  it('shows only the areas that may leave the PC, and says that it is a part (MOB-02, MUI-06)', async () => {
    const fake = new FakeSource();
    const d = deps(fake);
    const app = new App(d);
    await app.start(null);
    expect(app.connection).toBe('live');
    expect(app.view?.areas.map((a) => a.name)).toEqual(['garden', 'kitchen']);
    expect(app.view?.hiddenAreas).toBe(2);
    expect(JSON.stringify(app.view)).not.toContain('SECRET-MARKER');
    expect(JSON.stringify(app.view)).not.toContain('UNCLASSIFIED-MARKER');
    // What is kept on the phone holds none of it either.
    expect(JSON.stringify(d.views.value)).not.toContain('SECRET-MARKER');
  });

  it('starts on Today with the engine picks and counts of the shown areas, and keeps them for offline', async () => {
    const fake = new FakeSource();
    const d = deps(fake);
    const app = new App(d);
    await app.start(null);
    expect(app.screen).toBe('today');
    // The fake engine names the task of the area that stays on the PC first: it is not there.
    expect(app.view?.next[0]?.id).toBe('garden/water-the-plants');
    expect(app.view?.next.some((p) => p.area === 'vault-secret')).toBe(false);
    expect(app.view?.counts).toEqual({ open: 5, decision: 1, doing: 1, parked: 1 });
    expect(d.views.value?.view.counts).toEqual(app.view?.counts);
    expect(d.views.value?.view.next).toEqual(app.view?.next);
  });

  it('creates a task through the queue, and the list shows it only after the engine said yes (MOB-07)', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake));
    await app.start(null);
    expect(await app.capture({ area: 'garden', title: 'Buy seeds', context: '' })).toBe(true);
    expect(app.view?.tasks.some((t) => t.id === 'garden/buy-seeds')).toBe(true);
    expect(app.pending).toEqual([]);
    expect(fake.writes).toHaveLength(1);
  });

  it('keeps a capture offline and sends it on the next refresh (MOB-08)', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake));
    await app.start(null);
    fake.offline = true;
    await app.refresh();
    expect(app.connection).toBe('offline');
    await app.capture({ area: 'kitchen', title: 'Call the plumber', context: 'tomorrow' });
    expect(app.pending.map((p) => p.state)).toEqual(['waiting']);
    expect(app.view?.tasks.some((t) => t.title === 'Call the plumber')).toBe(false);
    fake.offline = false;
    await app.refresh();
    expect(app.pending).toEqual([]);
    expect(app.view?.tasks.some((t) => t.title === 'Call the plumber')).toBe(true);
  });

  it('shows a conflict instead of overwriting a newer version (definition of done of the plan)', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake));
    await app.start(null);
    const task = app.view!.tasks.find((t) => t.id === 'garden/water-the-plants')!;
    fake.touch(task.id);
    await app.setStatus(task, 'doing');
    expect(app.pending[0]).toMatchObject({ state: 'conflict' });
    const now = await fake.task(task.id);
    expect(now.task.status).toBe('open');
  });

  it('sets a status with the version it read', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake));
    await app.start(null);
    const task = app.view!.tasks.find((t) => t.id === 'kitchen/fix-the-tap')!;
    await app.openTask(task);
    await app.setStatus(task, 'blocked');
    expect(fake.writes[0]?.op).toEqual({ op: 'set', id: task.id, patch: { status: 'blocked' }, if_match: 'e1' });
    expect(app.detail?.task.status).toBe('blocked');
  });

  it('learns an exercise point with its result in one node_set, which the engine writes first (node_result)', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake));
    await app.start(null);
    expect(app.hasResults).toBe(true);
    await app.openPaths();
    await app.openPath(app.paths![0]!);
    const borrow = app.pathView!.points.find((p) => p.key === 'borrow')!;
    expect(await app.tickPoint(borrow, 'learned', undefined, '  https://example.org/commit/1  ')).toBe(true);
    expect(fake.writes[0]?.op).toEqual({
      op: 'node_set',
      id: 'garden/lernpfad-rust',
      point: 'borrow',
      state: 'learned',
      result: 'https://example.org/commit/1',
      if_match: 'e1',
    });
    const now = app.pathView!.points.find((p) => p.key === 'borrow')!;
    expect(now.state).toBe('learned');
    expect(now.note).toContain('**Ergebnis:** https://example.org/commit/1');
  });

  it('sends a result of several lines as one line, joined with `; `: the engine refuses a line break', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake));
    await app.start(null);
    await app.openPaths();
    await app.openPath(app.paths![0]!);
    const borrow = app.pathView!.points.find((p) => p.key === 'borrow')!;
    const lf = String.fromCharCode(10);
    expect(await app.tickPoint(borrow, 'learned', undefined, `cargo test grün${lf}${lf}**Nachweis:** Link`)).toBe(true);
    expect(fake.writes[0]?.op).toMatchObject({ point: 'borrow', state: 'learned', result: 'cargo test grün; **Nachweis:** Link' });
    expect(app.pathView!.points.find((p) => p.key === 'borrow')!.state).toBe('learned');
  });

  it('a hub whose engine does not write results gets no result: the field is not offered and nothing is sent with it', async () => {
    const fake = new FakeSource();
    fake.nodeResult = false;
    const app = new App(deps(fake));
    await app.start(null);
    expect(app.hasResults).toBe(false);
    await app.openPaths();
    await app.openPath(app.paths![0]!);
    const borrow = app.pathView!.points.find((p) => p.key === 'borrow')!;
    await app.tickPoint(borrow, 'learned', undefined, 'a proof');
    expect(fake.writes[0]?.op).not.toHaveProperty('result');
    // A hub that does not say what its engine can: no field either.
    app.capabilities = null;
    expect(app.hasResults).toBe(false);
  });

  it('keeps the result of an exercise point offline in the queue and sends it with its tick later (MOB-07, MOB-08)', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake));
    await app.start(null);
    await app.openPaths();
    await app.openPath(app.paths![0]!);
    const borrow = app.pathView!.points.find((p) => p.key === 'borrow')!;
    fake.offline = true;
    await app.refresh();
    expect(await app.tickPoint(borrow, 'learned', undefined, 'cargo test grün')).toBe(true);
    expect(app.pending.map((p) => [p.state, p.op.op === 'node_set' ? p.op.result : null])).toEqual([['waiting', 'cargo test grün']]);
    expect(fake.writes).toEqual([]);
    fake.offline = false;
    await app.refresh();
    expect(app.pending).toEqual([]);
    expect(fake.writes[0]?.op).toMatchObject({ point: 'borrow', state: 'learned', result: 'cargo test grün' });
  });

  it('a tick of an exercise point without its proof is refused by the engine and changes nothing', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake));
    await app.start(null);
    await app.openPaths();
    await app.openPath(app.paths![0]!);
    const borrow = app.pathView!.points.find((p) => p.key === 'borrow')!;
    await app.tickPoint(borrow, 'learned', undefined, '   ');
    expect(fake.writes[0]?.op).not.toHaveProperty('result');
    expect(app.pending[0]).toMatchObject({ state: 'refused', code: 'invalid_argument' });
    expect(app.pathView!.points.find((p) => p.key === 'borrow')?.state).toBe('open');
  });

  it('lists the learning paths of the shown areas and ticks a point with the version it read', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake));
    await app.start(null);
    await app.openPaths();
    expect(app.screen).toBe('paths');
    expect(app.paths?.map((p) => p.id)).toEqual(['garden/lernpfad-rust']);
    await app.openPath(app.paths![0]!);
    expect(app.pathView?.points.map((p) => p.key)).toEqual(['basics', 'book', 'rustlings', 'async', 'borrow']);
    const book = app.pathView!.points[1]!;
    await app.tickPoint(book, 'learned');
    expect(fake.writes[0]?.op).toEqual({ op: 'node_set', id: 'garden/lernpfad-rust', point: 'book', state: 'learned', if_match: 'e1' });
    expect(app.pathView?.points[1]?.state).toBe('learned');
    await app.tickPoint(app.pathView!.points[2]!, 'seen', '  kenne ich  ');
    expect(fake.writes[1]?.op).toEqual({
      op: 'node_set',
      id: 'garden/lernpfad-rust',
      point: 'rustlings',
      state: 'seen',
      reason: 'kenne ich',
      if_match: 'e2',
    });
    // Both leaves below Grundlagen are closed: the engine's state of the point above follows.
    expect(app.pathView?.points[0]?.derived).toBe('learned');
  });

  it('stays live when the meetings do not come in time: they are an optional signal (MOB-09)', async () => {
    const fake = new FakeSource();
    fake.meetings = async () => {
      throw new Unreachable(new Error('timeout'));
    };
    const app = new App(deps(fake));
    await app.start(null);
    expect(app.connection).toBe('live');
    expect(app.view?.tasks.length).toBeGreaterThan(0);
    expect(app.meetings).toBeNull();
  });

  it('reads the coming meetings with the list and writes a line of the minutes with the time of the phone', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake));
    await app.start(null);
    expect(app.meetings?.map((m) => m.id)).toEqual(['kitchen/einkauf-planen', 'kitchen/abwasch-absprechen', 'garden/zaun-besprechen', 'garden/gartentag', 'garden/abstimmung-tokio']);
    await app.openMeeting(app.meetings![0]!);
    expect(app.screen).toBe('meeting');
    expect(app.meetingView?.agenda.map((a) => a.text)).toEqual(['Vorräte', 'Wochenplan']);
    expect(await app.captureLine('task', '  Milch\nkaufen ')).toBe(true);
    const op = fake.writes[0]?.op as { op: string; id: string; entry: { kind: string; text: string; at: string } };
    expect(op.op).toBe('meeting_capture');
    expect(op.id).toBe('kitchen/einkauf-planen');
    expect(op.entry.kind).toBe('task');
    expect(op.entry.text).toBe('Milch kaufen');
    expect(op.entry.at).toMatch(/^\d{2}:\d{2}$/);
    expect(app.meetingView?.minutes.map((m) => m.text)).toContain('Aufgabe: Milch kaufen');
    expect(await app.captureLine('text', '   ')).toBe(false);
    expect(fake.writes).toHaveLength(1);
  });

  it('reads the contacts of the shown areas: the data of a public one only, and writes them through the queue', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake));
    await app.start(null);
    expect(app.contacts).toBeNull();
    await app.openContacts();
    expect(app.screen).toBe('contacts');
    // The private area is not there; the internal one is there by name, without address and number.
    expect(app.contacts?.map((c) => c.id)).toEqual(['garden/anna-berger', 'kitchen/ben-huber']);
    const ben = app.contacts![1]!;
    expect([ben.data, ben.emails, ben.phones]).toEqual([false, [], []]);
    await app.openContact(app.contacts![0]!);
    expect(app.contactView?.contact.emails).toEqual(['anna@example.org']);
    expect(app.contactView?.notes).toBe('Liefert Holz.');
    // A change names the version it saw, and the contact reads back with it.
    app.openContactForm(app.contactView!.contact);
    const done = await app.saveContact({ area: 'garden', name: 'Anna Berger', org: 'Berger GmbH', role: 'Chefin', emails: 'anna@example.org', phones: '+49 170 1234567', tags: 'zaun' });
    expect(done).toEqual({ ok: true });
    expect(fake.writes.map((w) => w.op)).toEqual([{ op: 'contact_set', id: 'garden/anna-berger', patch: { org: 'Berger GmbH' }, if_match: 'c1' }]);
    expect(app.contactView?.contact.org).toBe('Berger GmbH');
    // A new one.
    app.openContactForm(null);
    expect(await app.saveContact({ area: 'garden', name: 'Cora Roth', org: '', role: '', emails: 'cora@example.org', phones: '', tags: '' })).toEqual({ ok: true });
    expect(app.screen).toBe('contacts');
    expect(app.contacts?.map((c) => c.name)).toContain('Cora Roth');
    // A bad address is a problem of the field, nothing is queued, and no text of it is said.
    app.openContactForm(null);
    const bad = await app.saveContact({ area: 'garden', name: 'X', org: '', role: '', emails: 'not-an-address', phones: '', tags: '' });
    expect(bad).toEqual({ ok: false, problems: ['email'] });
    expect(fake.writes).toHaveLength(2);
  });

  it('a phone below `create` or `change` writes no contact', async () => {
    const fake = new FakeSource();
    fake.deviceLevel = 'read';
    const app = new App(deps(fake));
    await app.start(null);
    await app.openContacts();
    app.openContactForm(null);
    expect(await app.saveContact({ area: 'garden', name: 'Cora', org: '', role: '', emails: '', phones: '', tags: '' })).toEqual({ ok: false, problems: [] });
    expect(app.notice?.key).toBe('task.not_allowed');
    expect(fake.writes).toHaveLength(0);
  });

  it('a hub that gives the phone no contacts says so and shows none', async () => {
    const fake = new FakeSource();
    fake.contacts = () => Promise.reject(new HubRefused(403, 'not_for_devices', 'this route is not released for devices'));
    const app = new App(deps(fake));
    await app.start(null);
    await app.openContacts();
    expect(app.contactsRefused).toBe(true);
    expect(app.contacts).toBeNull();
    expect(app.notice).toBeNull();
  });

  it('a photo goes into the minutes of the meeting: the file to the meeting, then its line', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake, { fileStore: memoryFileStore() }));
    await app.start(null);
    await app.openMeeting(app.meetings!.find((m) => m.id === 'garden/zaun-besprechen')!);
    const photo = new Blob(['jpeg'], { type: 'image/jpeg' });
    expect(await app.captureMedia({ blob: photo, kind: 'photo' })).toBe(true);
    // The name is made from the local time of the phone.
    const name = fake.uploads[0]?.name ?? '';
    expect(name).toMatch(/^photo-2026-01-01-[0-9]{4}-[A-Za-z0-9]{6}[.]jpg$/);
    expect(fake.uploads).toEqual([{ id: 'garden/zaun-besprechen', name, type: 'image/jpeg', size: 4, kind: 'image' }]);
    const op = fake.writes[0]?.op;
    expect(op).toMatchObject({ op: 'meeting_capture', id: 'garden/zaun-besprechen', entry: { kind: 'photo', asset: `assets/images/${name}` } });
    expect(app.pending).toEqual([]);
    expect(app.meetingView?.minutes.at(-1)?.text).toBe(`![${name}](assets/images/${name})`);
  });

  it('two photos of one minute are two files, each with its own line (none is taken for the other sent again)', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake, { fileStore: memoryFileStore() }));
    await app.start(null);
    await app.openMeeting(app.meetings!.find((m) => m.id === 'garden/zaun-besprechen')!);
    expect(await app.captureMedia({ blob: new Blob(['one'], { type: 'image/jpeg' }), kind: 'photo' })).toBe(true);
    expect(await app.captureMedia({ blob: new Blob(['two'], { type: 'image/jpeg' }), kind: 'photo' })).toBe(true);
    const names = fake.uploads.map((u) => u.name);
    expect(names).toHaveLength(2);
    expect(new Set(names).size).toBe(2);
    const assets = fake.writes.map((w) => (w.op as { entry: { asset?: string } }).entry.asset);
    expect(assets).toEqual(names.map((n) => `assets/images/${n}`));
    expect(app.pending).toEqual([]);
  });

  it('a voice note goes into the minutes as audio; a file that is no photo is refused before anything is sent', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake, { fileStore: memoryFileStore() }));
    await app.start(null);
    await app.openMeeting(app.meetings![0]!);
    expect(await app.captureMedia({ blob: new Blob(['<b>'], { type: 'text/html' }), kind: 'photo' })).toBe(false);
    expect(app.fileProblem).toBe('wrong_type');
    expect(await app.captureMedia({ blob: new Blob(['ogg'], { type: 'audio/webm' }), kind: 'voice' })).toBe(true);
    expect(fake.uploads[0]).toMatchObject({ id: 'kitchen/einkauf-planen', kind: 'audio' });
    expect(fake.writes[0]?.op).toMatchObject({ entry: { kind: 'audio', asset: `assets/audio/${fake.uploads[0]?.name ?? ''}` } });
  });

  it('a device that may not change sends no file of a meeting', async () => {
    const fake = new FakeSource();
    fake.deviceLevel = 'create';
    const app = new App(deps(fake, { fileStore: memoryFileStore() }));
    await app.start(null);
    await app.openMeeting(app.meetings![0]!);
    expect(await app.captureMedia({ blob: new Blob(['jpeg'], { type: 'image/jpeg' }), kind: 'photo' })).toBe(false);
    expect(app.notice).toMatchObject({ key: 'task.not_allowed' });
    expect(fake.uploads).toEqual([]);
  });

  it('ticks a participant the hub gave by name, and only one it gave', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake));
    await app.start(null);
    await app.openMeeting(app.meetings!.find((m) => m.id === 'garden/zaun-besprechen')!);
    expect(app.meetingView?.participants).toEqual([
      { n: 1, name: 'Anna Berger', present: false },
      { n: 2, name: 'Ben Huber', present: true },
    ]);
    expect(await app.attend('Anna Berger', true)).toBe(true);
    expect(fake.writes[0]?.op).toEqual({ op: 'meeting_attend', id: 'garden/zaun-besprechen', name: 'Anna Berger', present: true });
    expect(app.meetingView?.participants[0]?.present).toBe(true);
    expect(await app.attend('Someone Else', true)).toBe(false);
    expect(fake.writes).toHaveLength(1);
    // The internal meeting of the kitchen has no participants on the phone: nothing to tick.
    await app.openMeeting(app.meetings!.find((m) => m.id === 'kitchen/einkauf-planen')!);
    expect(app.meetingView?.participants).toEqual([]);
  });

  it('leaves out of the coming meetings one that, in the phone time, ended before today', async () => {
    const fake = new FakeSource();
    const read = fake.meetings.bind(fake);
    let today = '';
    fake.meetings = async (since, until) => {
      today = since;
      const got = await read(since, until);
      // 07:00 at UTC+14 is the day before in every zone west of UTC+7, the phone's too
      const far = meetingList(
        { kind: 'tasks.meetings', items: [{ id: 'garden/kiritimati', area: 'garden', title: 'Far', date: since, time: '07:00', starts_at: `${since}T07:00`, ends_at: `${since}T08:00`, tz: 'Pacific/Kiritimati' }] },
        new Map([['garden', 'public' as const]]),
      ).meetings;
      return { meetings: [...far, ...got.meetings], partial: got.partial };
    };
    const app = new App(deps(fake));
    await app.start(null);
    expect(today).toBe(app.day);
    expect(app.meetings?.map((m) => m.id)).not.toContain('garden/kiritimati');
    expect(app.meetings?.length).toBeGreaterThan(0);
  });

  it('opens a day of meetings: the coming ones at once, then that day and the days beside it from the hub', async () => {
    const fake = new FakeSource();
    const asked: string[][] = [];
    const read = fake.meetings.bind(fake);
    fake.meetings = async (since, until) => {
      asked.push([since, until]);
      return read(since, until);
    };
    const app = new App(deps(fake));
    await app.start(null);
    asked.length = 0;
    await app.openMeetingDay('2026-03-29');
    expect(app.screen).toBe('meetingday');
    expect(app.meetingDay).toBe('2026-03-29');
    expect(asked).toEqual([['2026-03-28', '2026-03-30']]);
    expect(app.dayMeetings?.map((m) => m.id)).toEqual(app.meetings?.map((m) => m.id));
    // A meeting opened from the day goes back to the day; one from the list to the list.
    await app.openMeeting(app.dayMeetings![0]!, 'meetingday');
    expect(app.meetingReturn).toBe('meetingday');
    await app.openMeeting(app.meetings![0]!);
    expect(app.meetingReturn).toBe('meetings');

    // Offline: a day among the coming ones shows what was read; a day outside them is unread, never empty (MOB-09).
    app.connection = 'offline';
    await app.openMeetingDay(app.day);
    expect(app.dayMeetings).toEqual(app.meetings);
    await app.openMeetingDay('2027-06-01');
    expect(app.dayMeetings).toBeNull();
    expect(asked).toHaveLength(1);
  });

  it('a day whose meetings do not come stays as read, and a late answer for another day is dropped', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake));
    await app.start(null);
    fake.meetings = async () => {
      throw new Unreachable(new Error('timeout'));
    };
    await app.openMeetingDay(app.day);
    expect(app.dayMeetings).toEqual(app.meetings);
    expect(app.connection).toBe('live');

    let release: (() => void) | null = null;
    const read = new FakeSource();
    fake.meetings = (since, until) => new Promise((done) => (release = () => done(read.meetings(since, until)))).then((r) => r as never);
    const late = app.openMeetingDay('2026-05-01');
    await vi.waitFor(() => expect(release).not.toBeNull());
    app.meetingDay = '2026-05-02';
    release!();
    await late;
    expect(app.dayMeetings).toBeNull();
  });

  it('a screen opened while the page asks whether the hub answers is read once that is known', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake));
    await app.start(null);
    const read = fake.vault.bind(fake);
    let answer: (() => void) | null = null;
    const hold = (): void => {
      answer = null;
      fake.vault = () => new Promise<void>((go) => (answer = go)).then(read);
    };
    const open: [string, () => Promise<void>, () => unknown][] = [
      ['contacts', () => app.openContacts(), () => app.contacts],
      ['learn', () => app.openLearn(), () => app.paths],
      ['meeting day', () => app.openMeetingDay('2026-05-01'), () => app.dayMeetings],
      ['task', () => app.openTask(app.view!.tasks.find((t) => t.id === 'garden/water-the-plants')!), () => app.sheets],
    ];
    for (const [name, go, seen] of open) {
      hold();
      const asking = app.refresh();
      await vi.waitFor(() => expect(answer).not.toBeNull());
      expect(app.connection).toBe('checking');
      const opened = go();
      expect(seen(), name).toBeNull();
      answer!();
      await Promise.all([asking, opened]);
      expect(seen(), name).not.toBeNull();
    }
    // An action does not wait: it would happen later than the tap, or twice.
    hold();
    const again = app.refresh();
    await vi.waitFor(() => expect(answer).not.toBeNull());
    await app.startRun(app.opened!);
    expect(app.notice?.key).toBe('testing.offline');
    await app.askFinish(app.opened!);
    expect(app.notice?.key).toBe('task.done_offline');
    answer!();
    await again;
    expect(fake.testingStarts).toHaveLength(0);
    expect(app.preview).toBeNull();
    // Known to be away: nothing waits for ever.
    hold();
    app.contacts = null;
    const asking = app.refresh();
    await vi.waitFor(() => expect(answer).not.toBeNull());
    const opened = app.openContacts();
    fake.offline = true;
    answer!();
    await Promise.all([asking, opened]);
    expect(app.connection).toBe('offline');
    expect(app.contacts).toBeNull();
  });

  it('a tapped notice of a meeting opens the meeting; one the hub does not give is said', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake));
    await app.start(null);
    await app.openMeetingById('garden/zaun-besprechen');
    expect(app.screen).toBe('meeting');
    expect(app.meetingView?.meeting.id).toBe('garden/zaun-besprechen');
    // Not in the list of the coming days: read from the hub.
    app.meetings = [];
    app.screen = 'today';
    await app.openMeetingById('kitchen/einkauf-planen');
    expect(app.screen).toBe('meeting');
    expect(app.meetingView?.meeting.title).toBe('Einkauf planen');
    app.screen = 'today';
    await app.openMeetingById('vault-secret/geheim');
    expect(app.screen).toBe('today');
    expect(app.notice).toMatchObject({ key: 'push.meeting_gone' });
  });

  it('sends no change of a task whose version it does not know, and says so (MOB-08)', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake));
    await app.start(null);
    const task = { ...app.view!.tasks.find((t) => t.id === 'kitchen/fix-the-tap')!, etag: null };
    await app.openTask(task);
    await app.setStatus(task, 'blocked');
    expect(fake.writes).toEqual([]);
    expect(app.queue.items).toEqual([]);
    expect(app.notice).toMatchObject({ key: 'task.no_version', tone: 'error' });
  });

  it('answers a question', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake));
    await app.start(null);
    const task = app.view!.tasks.find((t) => t.id === 'garden/choose-a-fence')!;
    await app.openTask(task);
    await app.answer(task, 'q1', 1);
    expect(app.detail?.questions[0]?.answered).toBe(true);
    expect(app.view?.tasks.find((t) => t.id === task.id)?.openQuestions).toBe(0);
  });

  it('finishes only after the preview, with its confirm word, and not offline', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake));
    await app.start(null);
    const task = app.view!.tasks.find((t) => t.id === 'kitchen/fix-the-tap')!;
    await app.finish(task);
    expect(fake.writes).toEqual([]);
    await app.askFinish(task);
    expect(app.preview?.freed).toEqual(['garden/water-the-plants']);
    await app.finish(task);
    expect(fake.writes[0]?.op).toEqual({ op: 'done', id: task.id, confirm: 'done:kitchen/fix-the-tap:e1' });
    expect(app.view?.tasks.some((t) => t.id === task.id)).toBe(false);

    fake.offline = true;
    await app.refresh();
    await app.askFinish(app.view!.tasks[0]!);
    expect(app.preview).toBeNull();
    expect(app.notice?.key).toBe('task.done_offline');
  });

  it('goes back to the list after finishing and says so, without asking the engine for the finished task', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake));
    await app.start(null);
    const task = app.view!.tasks.find((t) => t.id === 'garden/water-the-plants')!;
    app.screen = 'list';
    await app.openTask(task);
    await app.askFinish(task);
    await app.finish(task);
    expect(app.notice).toEqual({ key: 'task.done_ok', params: { title: task.title }, tone: 'info' });
    expect(app.screen).toBe('list');
    expect(app.opened).toBeNull();
  });

  it('says when the routine is due that a finish started (routines_started), and not after a finish that started none', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake));
    await app.start(null);
    const seals = app.view!.tasks.find((t) => t.id === 'kitchen/check-the-seals')!;
    // A routine that waits for a finish: no due date, and it names what it waits for.
    expect(seals).toMatchObject({ repeat: '2w', repeatAfter: 'kitchen/fix-the-tap', due: null });
    const tap = app.view!.tasks.find((t) => t.id === 'kitchen/fix-the-tap')!;
    await app.openTask(tap);
    await app.askFinish(tap);
    await app.finish(tap);
    expect(app.notice).toMatchObject({
      key: 'task.done_ok_routine',
      params: { title: tap.title, id: 'kitchen/check-the-seals', day: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) },
    });
    // The finish gave the routine its first due date: it waits no more.
    expect(app.view!.tasks.find((t) => t.id === 'kitchen/check-the-seals')?.due).not.toBeNull();
  });

  it('shows in the preview whether the finish starts a next round or ends the ladder', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake));
    await app.start(null);
    const kettle = app.view!.tasks.find((t) => t.id === 'kitchen/descale-the-kettle')!;
    expect(kettle).toMatchObject({ repeat: '1w,4w,12w', repeatStep: 2 });
    await app.askFinish(kettle);
    expect(app.preview).toMatchObject({ endsRoutine: false, nextDue: expect.any(String) });
    const boiler = app.view!.tasks.find((t) => t.id === 'kitchen/descale-the-boiler')!;
    await app.askFinish(boiler);
    expect(app.preview).toMatchObject({ endsRoutine: true, nextDue: null });
  });

  it('goes back to Today after finishing a task opened there', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake));
    await app.start(null);
    const task = app.view!.tasks.find((t) => t.id === 'kitchen/fix-the-tap')!;
    await app.openTask(task);
    await app.askFinish(task);
    await app.finish(task);
    expect(app.screen).toBe('today');
  });

  it('never sends a write again by itself when its answer was lost', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake));
    await app.start(null);
    fake.loseNextAnswer = true;
    await app.capture({ area: 'garden', title: 'Once only', context: '' });
    expect(app.pending[0]?.state).toBe('unknown');
    await app.refresh();
    await app.refresh();
    expect(fake.writes).toHaveLength(1);
  });

  it('says what became of a capture: created, waiting, or not taken', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake));
    await app.start(null);
    await app.capture({ area: 'garden', title: 'Taken at once', context: '' });
    expect(app.notice).toMatchObject({ key: 'capture.created', tone: 'info' });
    fake.offline = true;
    await app.refresh();
    await app.capture({ area: 'garden', title: 'Offline', context: '' });
    expect(app.notice).toMatchObject({ key: 'capture.queued', tone: 'info' });
    fake.offline = false;
    await app.refresh();
    fake.loseNextAnswer = true;
    await app.capture({ area: 'garden', title: 'Lost', context: '' });
    expect(app.notice).toMatchObject({ key: 'capture.not_taken', tone: 'error' });
  });

  it('"waiting for the PC" turns into "created" once the write is sent', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake));
    await app.start(null);
    fake.offline = true;
    await app.refresh();
    await app.capture({ area: 'garden', title: 'Sent later', context: '' });
    expect(app.notice).toMatchObject({ key: 'capture.queued' });
    fake.offline = false;
    await app.refresh();
    expect(app.pending).toHaveLength(0);
    expect(app.notice).toMatchObject({ key: 'capture.created', params: { title: 'Sent later' }, tone: 'info' });
  });

  it('"waiting for the PC" goes with the write when it is dropped or the phone is unpaired', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake));
    await app.start(null);
    fake.offline = true;
    await app.refresh();
    await app.capture({ area: 'garden', title: 'Dropped', context: '' });
    await app.drop(app.pending[0]!.clientOpId);
    expect(app.pending).toHaveLength(0);
    expect(app.notice).toBeNull();
    await app.capture({ area: 'garden', title: 'Unpaired', context: '' });
    expect(app.notice).toMatchObject({ key: 'capture.queued' });
    await app.forget();
    expect(app.notice).toBeNull();
  });

  it('forgets what is kept here even when the shell could not delete its part, and says so', async () => {
    const fake = new FakeSource();
    const device = fakeDevice(true);
    device.forget = async () => {
      throw new Error('failed');
    };
    const app = new App(deps(fake, { device }));
    await app.start(null);
    fake.offline = true;
    await app.refresh();
    await app.capture({ area: 'garden', title: 'Waits', context: '' });
    await app.forget();
    expect(app.pending).toHaveLength(0);
    expect(app.view).toBeNull();
    expect(app.notice).toMatchObject({ key: 'pair.forget_failed' });
  });

  it('another notice is not touched when the queue changes', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake));
    await app.start(null);
    fake.offline = true;
    await app.refresh();
    await app.capture({ area: 'garden', title: 'Waits', context: '' });
    app.notice = { key: 'task.done_offline', tone: 'info' };
    fake.offline = false;
    await app.refresh();
    expect(app.notice).toMatchObject({ key: 'task.done_offline' });
  });

  it('clears an error once the hub answered in full', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake));
    await app.start(null);
    await app.capture({ area: 'garden', title: 'x', context: '' });
    await app.answer(app.view!.tasks.find((t) => t.id === 'garden/choose-a-fence')!, 'q1', 1);
    app.notice = { key: 'error.shape', tone: 'error' };
    await app.refresh();
    expect(app.notice).toBeNull();
    app.notice = { key: 'capture.created', params: { title: 'x' }, tone: 'info' };
    await app.refresh();
    expect(app.notice?.key).toBe('capture.created');
  });

  it('refuses a capture with problems, and names them', async () => {
    const app = new App(deps(new FakeSource()));
    await app.start(null);
    expect(await app.capture({ area: 'vault-secret', title: '', context: '' })).toBe(false);
    expect(app.problems).toEqual(['title_empty', 'area_unknown']);
  });

  it('forgets the copy, the queue and the session when unpaired (MSEC-12)', async () => {
    const fake = new FakeSource();
    const d = deps(fake);
    const app = new App(d);
    await app.start(null);
    fake.offline = true;
    await app.capture({ area: 'garden', title: 'Pending', context: '' });
    await app.forget();
    expect(d.views.value).toBeNull();
    expect(app.pending).toEqual([]);
    expect(app.view).toBeNull();
  });
});

describe('the capture form lives in the app, not in the view', () => {
  const note = { id: 1, blob: new Blob(['abc'], { type: 'audio/webm' }), kind: 'voice' as const, url: 'blob:x' };

  it('keeps what was typed and chosen while another view is shown', async () => {
    const app = new App(deps(new FakeSource()));
    await app.start(null);
    app.screen = 'capture';
    app.form.title = 'Half typed';
    app.form.files = [note];
    app.screen = 'list';
    app.screen = 'capture';
    expect(app.form).toMatchObject({ title: 'Half typed', files: [{ id: 1, kind: 'voice' }] });
  });

  it('a share fills the form and takes nothing away that was typed', async () => {
    const app = new App(deps(new FakeSource()));
    await app.start(null);
    app.takeShare({ title: 'An article', context: 'https://example.org/a' });
    expect(app.screen).toBe('capture');
    expect(app.form).toMatchObject({ title: 'An article', context: 'https://example.org/a', fromShare: true });
    app.form.title = 'Mine';
    app.form.context = 'my words';
    app.takeShare({ title: 'Second', context: 'more' });
    expect(app.form).toMatchObject({ title: 'Mine', context: 'my words\nSecond\nmore' });
  });

  it('discarding empties the form; unpairing does too (MSEC-12)', async () => {
    const app = new App(deps(new FakeSource()));
    await app.start(null);
    app.form.title = 'Gone';
    app.form.files = [note];
    app.discardForm();
    expect(app.form).toEqual({ area: '', title: '', context: '', fromShare: false, files: [] });
    app.form.files = [note];
    await app.forget();
    expect(app.form.files).toEqual([]);
  });
});

describe('the kept list (MOB-08)', () => {
  it('shows a kept list offline, with its time, while it is young enough', async () => {
    const fake = new FakeSource();
    fake.offline = true;
    const d = deps(fake);
    d.views.value = { at: '2025-12-25T00:00:00Z', view: { rev: 'r', tasks: [], areas: [{ name: 'garden', dataClass: 'public' }], hiddenAreas: 0, counts: {}, next: [] } };
    const app = new App(d);
    await app.start(null);
    expect(app.connection).toBe('offline');
    expect(app.viewAt).toBe('2025-12-25T00:00:00Z');
    expect(app.view?.areas).toHaveLength(1);
  });

  it('keeps the coming meetings with the list, so a start without the PC shows the day; gone when unpaired', async () => {
    const fake = new FakeSource();
    const zoned = { id: 'garden/tokio', area: 'garden', title: 'Tokio', status: 'planned', date: '2026-01-02', time: '09:00', end: null, allDay: false, startsAt: '2026-01-02T09:00', endsAt: null, tz: 'Asia/Tokyo', zoned: { startsAt: '2026-01-02T17:00', tz: 'Asia/Tokyo' }, location: 'Shed', online: 'https://meet.example/x', onlineService: 'x', icon: null };
    fake.meetings = async () => ({ meetings: [zoned], partial: false });
    const d = deps(fake);
    await new App(d).start(null);
    // as IndexedDB copies it; that no proxy of the state gets that far is seen only in a browser (e2e/meetings.spec.ts)
    const stored = structuredClone(d.views.value)!;
    expect(stored.meetings).toEqual([{ ...zoned, online: null, onlineService: null }]);

    const off = new FakeSource();
    off.offline = true;
    const again = deps(off);
    again.views.value = stored;
    const app = new App(again);
    await app.start(null);
    expect(app.connection).toBe('offline');
    await app.openMeetingDay('2026-01-02');
    expect(app.dayMeetings?.map((m) => m.id)).toEqual(['garden/tokio']);
    await app.forget();
    expect(app.meetings).toBeNull();
    expect(app.dayMeetings).toBeNull();
    expect(again.views.value).toBeNull();
  });

  it('says whether an answer to a decision was queued, so that its words are not lost with a full queue', async () => {
    const app = new App(deps(new FakeSource()));
    await app.start(null);
    const decision = { id: 'garden/dec/x', area: 'garden', title: 'x', etag: 'd1' };
    expect(await app.answerDecision(decision, { other: 'words' })).toBe(true);
    for (let i = app.pending.length; i < 200; i += 1) await app.queue.add({ op: 'new', area: 'garden', title: `t${i}` }, 'garden', 't');
    expect(await app.answerDecision(decision, { other: 'words' })).toBe(false);
    expect(app.notice?.key).toBe('queue.full');
  });

  it('offers the work time without the PC once a day was read, and forgets the day with the pairing', async () => {
    const kept = new Map<string, string>();
    const prefs = { get: (k: string) => kept.get(k) ?? null, set: (k: string, v: string) => void kept.set(k, v) };
    const off = new FakeSource();
    off.offline = true;
    const app = new App(deps(off, { prefs }));
    await app.start(null);
    expect(app.hasWorktime).toBe(false);
    app.keepWork('day', '{"items":[]}');
    app.keepWork('area', 'garden');
    expect(app.hasWorktime).toBe(true);
    await app.forget();
    expect([app.keptWork('day'), app.keptWork('area'), app.hasWorktime]).toEqual([null, null, false]);
  });

  it('keeps nothing of an answer that arrives after the phone was unpaired', async () => {
    for (const late of ['vault', 'meetings'] as const) {
      const fake = new FakeSource();
      const d = deps(fake);
      const app = new App(d);
      await app.start(null);
      const answer = await fake[late]('2026-01-01', '2026-01-15');
      let give = (): void => {};
      let asked = (): void => {};
      const reached = new Promise<void>((resolve) => (asked = resolve));
      (fake as unknown as Record<string, () => Promise<unknown>>)[late] = () => {
        asked();
        return new Promise((resolve) => (give = () => resolve(answer)));
      };
      const reading = app.refresh();
      await reached;
      await app.forget();
      give();
      await reading;
      expect(d.views.value, late).toBeNull();
      expect(app.view, late).toBeNull();
      expect(app.meetings, late).toBeNull();
    }
  });

  it('deletes a kept list that is too old, or from the future, instead of showing it', async () => {
    for (const at of ['2025-12-01T00:00:00Z', '2026-02-01T00:00:00Z', 'yesterday']) {
      const fake = new FakeSource();
      fake.offline = true;
      const d = deps(fake);
      d.views.value = { at, view: { rev: 'r', tasks: [], areas: [], hiddenAreas: 0, counts: {}, next: [] } };
      const app = new App(d);
      await app.start(null);
      expect(app.view, at).toBeNull();
      expect(d.views.value, at).toBeNull();
    }
  });
});

describe('pairing', () => {
  it('reads the code from a link or as it is', () => {
    const code = 'a'.repeat(32);
    expect(pairingCodeOf(code)).toBe(code);
    expect(pairingCodeOf(`http://127.0.0.1:7777/m/#pair=${code}`)).toBe(code);
    expect(pairingCodeOf(`  http://127.0.0.1:7777/m/#x=1&pair=${code}  `)).toBe(code);
    expect(pairingCodeOf('pair=xyz')).toBeNull();
    expect(pairingCodeOf(`#pair=${code}zz`)).toBeNull();
  });

  it('asks for pairing once; after that a start signs in by itself, without a code', async () => {
    const device = fakeDevice();
    const fake = new FakeSource();
    const first = new App(deps(fake, { fake: false, device }));
    await first.start(null);
    expect(first.screen).toBe('pair');
    expect(await first.pair(GOOD_CODE, '  Fairphone  ')).toBe(true);
    expect(device.names).toEqual(['Fairphone']);
    expect(first.screen).toBe('today');
    expect(first.connection).toBe('live');
    // The app is closed and opened again: no pairing screen, a session from the device key.
    const again = new App(deps(fake, { fake: false, device }));
    await again.start(null);
    expect(again.screen).toBe('today');
    expect(again.connection).toBe('live');
    expect(device.logins).toBe(2);
  });

  it('pairs under a default name when none is given', async () => {
    const device = fakeDevice();
    const app = new App(deps(new FakeSource(), { fake: false, device }));
    await app.pair(GOOD_CODE, '   ');
    expect(device.names).toEqual(['Phone']);
  });

  it('asks for pairing again, and says why, when the PC revoked the device', async () => {
    const device = fakeDevice(true);
    device.revoked = true;
    const app = new App(deps(new FakeSource(), { fake: false, device }));
    await app.start(null);
    expect(app.screen).toBe('pair');
    expect(app.notice).toMatchObject({ key: 'pair.revoked' });
  });

  it('starts offline with the kept list when the hub is not there, and signs in on the next refresh', async () => {
    const device = fakeDevice(true);
    device.offline = true;
    const d = deps(new FakeSource(), { fake: false, device });
    d.views.value = { at: '2025-12-31T00:00:00Z', view: { rev: 'r', tasks: [], areas: [{ name: 'garden', dataClass: 'public' }], hiddenAreas: 0, counts: {}, next: [] } };
    const app = new App(d);
    await app.start(null);
    expect(app.screen).toBe('today');
    expect(app.connection).toBe('offline');
    expect(app.view?.areas).toHaveLength(1);
    device.offline = false;
    await app.refresh();
    expect(app.connection).toBe('live');
  });

  it('opens a new session by itself when the hub restarted (its session is gone), without the pairing screen', async () => {
    const device = fakeDevice(true);
    const dead = new Set<string | null>();
    const fake = new FakeSource();
    const app = new App(deps(fake, { fake: false, device, source: sourceFor(fake, dead) }));
    await app.start(null);
    expect(app.connection).toBe('live');
    dead.add(String(device.logins).padStart(64, '0'));
    await app.refresh();
    expect(app.screen).toBe('today');
    expect(app.connection).toBe('live');
    expect(device.logins).toBe(2);
  });

  it('asks for pairing when the hub refuses the session and the device too', async () => {
    const device = fakeDevice(true);
    const dead = new Set<string | null>();
    const fake = new FakeSource();
    const app = new App(deps(fake, { fake: false, device, source: sourceFor(fake, dead) }));
    await app.start(null);
    dead.add(String(device.logins).padStart(64, '0'));
    device.revoked = true;
    await app.refresh();
    expect(app.screen).toBe('pair');
    expect(app.notice).toMatchObject({ key: 'pair.revoked' });
  });

  it('asks for pairing when the task calendar reads the finished tasks of a revoked device, like any other read', async () => {
    const device = fakeDevice(true);
    const dead = new Set<string | null>();
    const fake = new FakeSource();
    const app = new App(deps(fake, { fake: false, device, source: sourceFor(fake, dead) }));
    await app.start(null);
    dead.add(String(device.logins).padStart(64, '0'));
    device.revoked = true;
    await expect(app.finished('since=2026-01-01')).rejects.toBeInstanceOf(Unpaired);
    await vi.waitFor(() => expect(app.screen).toBe('pair'));
    expect(app.notice).toMatchObject({ key: 'pair.revoked' });
  });

  it('opens a new session when the finished tasks meet a session the restarted hub forgot', async () => {
    const device = fakeDevice(true);
    const dead = new Set<string | null>();
    const fake = new FakeSource();
    const app = new App(deps(fake, { fake: false, device, source: sourceFor(fake, dead) }));
    await app.start(null);
    dead.add(String(device.logins).padStart(64, '0'));
    await expect(app.finished('since=2026-01-01')).rejects.toBeInstanceOf(Unpaired);
    await vi.waitFor(() => expect(device.logins).toBe(2));
    await vi.waitFor(() => expect(app.connection).toBe('live'));
    expect(app.screen).toBe('today');
  });

  it('opens a new session when the reports meet a forgotten one, and asks nothing without the hub', async () => {
    const device = fakeDevice(true);
    const dead = new Set<string | null>();
    const fake = new FakeSource();
    const app = new App(deps(fake, { fake: false, device, source: sourceFor(fake, dead) }));
    await app.start(null);
    dead.add(String(device.logins).padStart(64, '0'));
    await expect(app.reports()).rejects.toBeInstanceOf(Unpaired);
    await vi.waitFor(() => expect(device.logins).toBe(2));
    await vi.waitFor(() => expect(app.connection).toBe('live'));
    await expect(app.reports('garden/ref/soils')).resolves.toMatchObject({ kind: 'tasks.report' });
    fake.offline = true;
    await app.refresh();
    await expect(app.reports()).rejects.toBeInstanceOf(Unreachable);
  });

  it('goes back to the reports from a task opened there', async () => {
    const app = new App(deps(new FakeSource()));
    await app.start(null);
    app.screen = 'reports';
    await app.openTask(app.view!.tasks[0]!);
    expect(app.screen).toBe('task');
    expect(app.returnTo).toBe('reports');
  });

  it('says that the hub has too many logins when pairing gets 429, not that the code was refused', async () => {
    const device = fakeDevice();
    device.pair = async () => {
      throw new HubBusy();
    };
    const app = new App(deps(new FakeSource(), { fake: false, device }));
    await app.start(GOOD_CODE);
    expect(app.screen).toBe('pair');
    expect(app.notice).toMatchObject({ key: 'pair.busy', tone: 'error' });
  });

  it('says that a code was refused', async () => {
    const app = new App(deps(new FakeSource(), { fake: false, device: fakeDevice() }));
    await app.start('c'.repeat(32));
    expect(app.screen).toBe('pair');
    expect(app.notice).toMatchObject({ key: 'pair.failed', params: { message: 'code expired' } });
  });

  it('forgets the device key on this phone when it is disconnected', async () => {
    const device = fakeDevice(true);
    const app = new App(deps(new FakeSource(), { fake: false, device }));
    await app.start(null);
    await app.forget();
    expect(device.paired).toBe(false);
    expect(app.screen).toBe('pair');
  });

  it('ends the session at the hub when it is disconnected', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake, { fake: false, device: fakeDevice(true) }));
    await app.start(null);
    expect(fake.signedOut).toBe(0);
    await app.forget();
    expect(fake.signedOut).toBe(1);
  });

  it('deletes everything on this phone without waiting for a hub that does not answer the sign-out', async () => {
    for (const answer of [() => new Promise<void>(() => {}), () => Promise.reject(new Unreachable(null))]) {
      const fake = new FakeSource();
      fake.signOut = answer;
      const device = fakeDevice(true);
      const d = deps(fake, { fake: false, device });
      const app = new App(d);
      await app.start(null);
      await app.forget();
      expect(device.paired).toBe(false);
      expect(d.views.value).toBeNull();
      expect(app.screen).toBe('pair');
    }
  });
});

/** Timers by hand: what is set waits until the test runs it. */
function manualTimer() {
  const set: { run: () => void; ms: number; handle: number }[] = [];
  let next = 0;
  return {
    set,
    timer: {
      set(run: () => void, ms: number) {
        next += 1;
        set.push({ run, ms, handle: next });
        return next;
      },
      clear(handle: unknown) {
        const i = set.findIndex((s) => s.handle === handle);
        if (i >= 0) set.splice(i, 1);
      },
    },
    /** Runs the one timer that is set, and the refresh it starts. */
    async fire(app: App): Promise<number> {
      expect(set).toHaveLength(1);
      const { run, ms } = set.shift()!;
      run();
      await app.refresh();
      return ms;
    },
  };
}

describe('a conflict on the task page', () => {
  it('is said on the page, with the new state loaded and the choices set back', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake));
    await app.start(null);
    const brief = app.view!.tasks.find((t) => t.id === 'garden/water-the-plants')!;
    await app.openTask(brief);
    fake.touch('garden/water-the-plants');
    await app.setStatus(brief, 'doing');
    expect(app.notice).toMatchObject({ key: 'task.conflict', tone: 'error' });
    expect(app.conflicts).toBe(1);
    expect(app.pending[0]?.state).toBe('conflict');
    expect(app.detail?.task.status).toBe(brief.status);
  });

  it('a write that is taken says nothing of a conflict', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake));
    await app.start(null);
    const brief = app.view!.tasks.find((t) => t.id === 'garden/water-the-plants')!;
    await app.openTask(brief);
    await app.setStatus(brief, 'doing');
    expect(app.notice?.key).not.toBe('task.conflict');
    expect(app.conflicts).toBe(0);
  });
});

describe('tries again while offline in front', () => {
  it('asks again with growing waits and becomes live without a change of view', async () => {
    const fake = new FakeSource();
    const clock = manualTimer();
    const app = new App(deps(fake, { timer: clock.timer, visible: () => true }));
    await app.start(null);
    expect(clock.set).toHaveLength(0);
    fake.offline = true;
    await app.refresh();
    expect(app.connection).toBe('offline');
    expect(await clock.fire(app)).toBe(5_000);
    expect(await clock.fire(app)).toBe(15_000);
    expect(await clock.fire(app)).toBe(60_000);
    expect(await clock.fire(app)).toBe(60_000);
    fake.offline = false;
    expect(await clock.fire(app)).toBe(60_000);
    expect(app.connection).toBe('live');
    expect(clock.set).toHaveLength(0);
    // Offline again later: the waits start over.
    fake.offline = true;
    await app.refresh();
    expect(clock.set.map((s) => s.ms)).toEqual([5_000]);
  });

  it('sets one try at a time, also when several runs end offline', async () => {
    const fake = new FakeSource();
    const clock = manualTimer();
    const app = new App(deps(fake, { timer: clock.timer, visible: () => true }));
    await app.start(null);
    fake.offline = true;
    await app.refresh();
    await app.refresh();
    await app.refresh();
    expect(clock.set).toHaveLength(1);
  });

  it('asks nothing in the background, and plans again when the page is back', async () => {
    const fake = new FakeSource();
    const clock = manualTimer();
    let shown = true;
    const app = new App(deps(fake, { timer: clock.timer, visible: () => shown }));
    await app.start(null);
    fake.offline = true;
    await app.refresh();
    expect(clock.set).toHaveLength(1);
    shown = false;
    app.pause();
    expect(clock.set).toHaveLength(0);
    await app.refresh();
    expect(clock.set).toHaveLength(0);
    shown = true;
    await app.refresh();
    expect(clock.set).toHaveLength(1);
  });

  it('a phone that started offline (login still to make) tries too, and offers the button', async () => {
    const fake = new FakeSource();
    const clock = manualTimer();
    const device = fakeDevice(true);
    device.offline = true;
    const app = new App(deps(fake, { fake: false, device, source: sourceFor(fake, new Set()), timer: clock.timer, visible: () => true }));
    await app.start(null);
    expect(app.connection).toBe('offline');
    expect(app.paired).toBe(false);
    expect(app.canRetry).toBe(true);
    expect(clock.set).toHaveLength(1);
    device.offline = false;
    await clock.fire(app);
    expect(app.connection).toBe('live');
  });

  it('a hub with too many logins at the start (429 on the challenge) is said as such, and asked again by itself', async () => {
    const fake = new FakeSource();
    const clock = manualTimer();
    const device = fakeDevice(true);
    // The first login goes through appkit-ui/device to a hub that answers the challenge with 429.
    const real = device.login;
    const asked: string[] = [];
    const hub = {
      fetchFn: (async (input: RequestInfo | URL) => {
        asked.push(String(input));
        return new Response(JSON.stringify({ error: { code: 'rate_limited', message: 'too many attempts' } }), { status: 429 });
      }) as typeof fetch,
      subtle: globalThis.crypto.subtle,
      store: { load: async () => ({ id: 'd'.repeat(32), keys: {} as CryptoKeyPair }) as DeviceRecord, save: async () => undefined, clear: async () => undefined },
      origin: 'https://phone.test',
    };
    device.login = () => (asked.length === 0 ? loginAt(hub) : real());
    const d = deps(fake, { fake: false, device, source: sourceFor(fake, new Set()), timer: clock.timer, visible: () => true });
    d.views.value = { at: '2025-12-31T00:00:00Z', view: { rev: 'r', tasks: [], areas: [{ name: 'garden', dataClass: 'public' }], hiddenAreas: 0, counts: {}, next: [] } };
    const app = new App(d);
    await app.start(null);
    expect(asked).toEqual(['/auth/device/challenge']);
    expect(app.screen).toBe('today');
    expect(app.connection).toBe('offline');
    expect(app.loginBusy).toBe(true);
    expect(app.notice).toBeNull();
    expect(app.view?.areas).toHaveLength(1);
    expect(app.canRetry).toBe(true);
    expect(clock.set).toHaveLength(1);
    await clock.fire(app);
    expect(app.connection).toBe('live');
    expect(app.loginBusy).toBe(false);
  });

  it('a hub that restarted and then has too many logins keeps the phone off the pairing screen, and asks again', async () => {
    const fake = new FakeSource();
    const clock = manualTimer();
    const device = fakeDevice(true);
    const dead = new Set<string | null>();
    const app = new App(deps(fake, { fake: false, device, source: sourceFor(fake, dead), timer: clock.timer, visible: () => true }));
    await app.start(null);
    expect(app.connection).toBe('live');
    dead.add(String(device.logins).padStart(64, '0'));
    device.busy = true;
    await app.refresh();
    expect(app.screen).toBe('today');
    expect(app.connection).toBe('offline');
    expect(app.loginBusy).toBe(true);
    expect(app.notice).toBeNull();
    expect(clock.set).toHaveLength(1);
    device.busy = false;
    await clock.fire(app);
    expect(app.connection).toBe('live');
    expect(app.loginBusy).toBe(false);
  });

  it('a phone disconnected while the hub had too many logins neither says so nor tries again', async () => {
    const fake = new FakeSource();
    const clock = manualTimer();
    const device = fakeDevice(true);
    device.busy = true;
    const app = new App(deps(fake, { fake: false, device, source: sourceFor(fake, new Set()), timer: clock.timer, visible: () => true }));
    await app.start(null);
    expect(app.loginBusy).toBe(true);
    await app.forget();
    expect(app.screen).toBe('pair');
    expect(app.loginBusy).toBe(false);
    expect(app.canRetry).toBe(false);
  });

  it('a device forgotten while its login was under way is not brought back by the answer of that login', async () => {
    const fake = new FakeSource();
    const clock = manualTimer();
    const device = fakeDevice(true);
    device.offline = true;
    const app = new App(deps(fake, { fake: false, device, source: sourceFor(fake, new Set()), timer: clock.timer, visible: () => true }));
    await app.start(null);
    // The next try asks the hub; its answer (too many logins) comes only after the person disconnected the phone.
    let answer: (login: DeviceLogin) => void = () => undefined;
    device.login = () => new Promise<DeviceLogin>((resolve) => (answer = resolve));
    const run = app.refresh();
    await app.forget();
    answer({ kind: 'busy' });
    await run;
    expect(app.screen).toBe('pair');
    expect(app.loginBusy).toBe(false);
    expect(app.canRetry).toBe(false);
    expect(clock.set).toHaveLength(0);
  });

  it('no tries on the pairing screen', async () => {
    const fake = new FakeSource();
    const clock = manualTimer();
    const app = new App(deps(fake, { fake: false, device: fakeDevice(false), source: sourceFor(fake, new Set()), timer: clock.timer, visible: () => true }));
    await app.start(null);
    expect(app.screen).toBe('pair');
    await app.refresh();
    expect(clock.set).toHaveLength(0);
    expect(app.canRetry).toBe(false);
  });
});

describe('capture with files', () => {
  const photo = () => new Blob(['png!'], { type: 'image/png' });

  it('makes the task, then sends the file to it, and keeps no file after', async () => {
    const fake = new FakeSource();
    const files = memoryFileStore();
    const app = new App(deps(fake, { fileStore: files }));
    await app.start(null);
    expect(await app.capture({ area: 'garden', title: 'With photo', context: '' }, [{ blob: photo(), kind: 'photo' }])).toBe(true);
    expect(fake.writes.map((w) => w.op.op)).toEqual(['new']);
    expect(fake.uploads).toEqual([{ id: 'garden/with-photo', name: expect.stringMatching(/^photo-\d{4}-\d{2}-\d{2}-\d{4}\.png$/), type: 'image/png', size: 4 }]);
    expect(app.notice).toMatchObject({ key: 'capture.created' });
    expect(files.files.size).toBe(0);
  });

  it('says so when the task is made but a file waits', async () => {
    const fake = new FakeSource();
    fake.refuseNextUpload = true;
    const app = new App(deps(fake, { fileStore: memoryFileStore() }));
    await app.start(null);
    await app.capture({ area: 'garden', title: 'Refused file', context: '' }, [{ blob: photo(), kind: 'photo' }]);
    expect(app.notice).toMatchObject({ key: 'capture.files_wait', tone: 'error' });
    expect(app.pending.map((p) => [p.op.op, p.state])).toEqual([['upload', 'refused']]);
    expect(app.view?.tasks.some((t) => t.id === 'garden/refused-file')).toBe(true);
  });

  it('captured offline: once the task is made but its file is refused, the notice says so, not "created" (MOB-09)', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake, { fileStore: memoryFileStore() }));
    await app.start(null);
    fake.offline = true;
    await app.refresh();
    await app.capture({ area: 'garden', title: 'Later file', context: '' }, [{ blob: photo(), kind: 'photo' }]);
    expect(app.notice).toMatchObject({ key: 'capture.queued' });
    fake.offline = false;
    fake.refuseNextUpload = true;
    await app.refresh();
    expect(app.notice).toMatchObject({ key: 'capture.files_wait', tone: 'error' });
    // Sent again and taken: now it is created.
    await app.retry(app.pending[0]!.clientOpId);
    expect(app.pending).toEqual([]);
  });

  it('a file sent again after a lost answer arrives once: the engine says exists, the phone counts it as arrived', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake, { fileStore: memoryFileStore() }));
    await app.start(null);
    fake.loseNextUploadAnswer = true;
    await app.capture({ area: 'garden', title: 'Twice', context: '' }, [{ blob: photo(), kind: 'photo' }]);
    expect(app.pending.map((p) => [p.op.op, p.state])).toEqual([['upload', 'unknown']]);
    await app.retry(app.pending[0]!.clientOpId);
    expect(app.pending).toEqual([]);
    expect(fake.uploads).toHaveLength(1);
  });

  it('captured offline with a file that is taken: the notice ends on "created"', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake, { fileStore: memoryFileStore() }));
    await app.start(null);
    fake.offline = true;
    await app.refresh();
    await app.capture({ area: 'garden', title: 'Fine file', context: '' }, [{ blob: photo(), kind: 'photo' }]);
    fake.offline = false;
    await app.refresh();
    expect(app.notice).toMatchObject({ key: 'capture.created' });
    expect(fake.uploads.map((u) => u.id)).toEqual(['garden/fine-file']);
  });

  it('creates nothing when a file cannot be kept on the phone (storage full)', async () => {
    const fake = new FakeSource();
    const files = memoryFileStore();
    files.put = async () => {
      throw new Error('QuotaExceededError');
    };
    const app = new App(deps(fake, { fileStore: files }));
    await app.start(null);
    expect(await app.capture({ area: 'garden', title: 'No room', context: '' }, [{ blob: photo(), kind: 'photo' }])).toBe(false);
    expect(app.fileProblem).toBe('store');
    expect(fake.writes).toEqual([]);
    expect(app.pending).toEqual([]);
  });

  it('refuses a file beyond the limits before anything is kept', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake, { fileStore: memoryFileStore() }));
    await app.start(null);
    const html = new Blob(['<b>'], { type: 'text/html' });
    expect(await app.capture({ area: 'garden', title: 'Bad file', context: '' }, [{ blob: html, kind: 'photo' }])).toBe(false);
    expect(app.fileProblem).toBe('wrong_type');
    expect(fake.writes).toEqual([]);
  });
});

describe('notices of the hub', () => {
  function browser(over: Partial<{ supported: boolean; permission: NotificationPermission; grant: boolean }> = {}) {
    const state = { subscribed: false, permission: over.permission ?? ('default' as NotificationPermission), asked: 0 };
    const push: PushAccess = {
      supported: () => over.supported ?? true,
      permission: () => state.permission,
      subscribed: async () => state.subscribed,
      subscribe: async () => {
        state.asked += 1;
        state.permission = over.grant === false ? 'denied' : 'granted';
        if (over.grant === false) return null;
        state.subscribed = true;
        return { endpoint: 'https://push.example.org/x', p256dh: 'p', auth: 'a' };
      },
      unsubscribe: async () => {
        state.subscribed = false;
      },
    };
    return { push, state };
  }

  it('asks nothing at the start, and subscribes for reminders and decisions on the button', async () => {
    const fake = new FakeSource();
    const b = browser();
    const app = new App(deps(fake, { push: b.push }));
    await app.start(null);
    expect(app.pushState).toBe('off');
    expect(b.state.asked).toBe(0);
    await app.enablePush();
    expect(app.pushState).toBe('on');
    expect(fake.pushed).toEqual({ endpoint: 'https://push.example.org/x', p256dh: 'p', auth: 'a', kinds: ['remind', 'decision', 'meeting', 'meeting_end', 'milestone'] });
    await app.disablePush();
    expect(app.pushState).toBe('off');
    expect(fake.pushed).toBeNull();
    expect(b.state.subscribed).toBe(false);
  });

  it('notices that are on get the kinds of the meetings told to the hub once, without asking', async () => {
    const fake = new FakeSource();
    const b = browser();
    b.state.subscribed = true;
    b.state.permission = 'granted';
    const push: PushAccess = { ...b.push, current: async () => ({ endpoint: 'https://push.example.org/old', p256dh: 'p', auth: 'a' }) };
    const app = new App(deps(fake, { push }));
    await app.start(null);
    expect(app.pushState).toBe('on');
    expect(b.state.asked).toBe(0);
    expect(fake.pushed).toEqual({ endpoint: 'https://push.example.org/old', p256dh: 'p', auth: 'a', kinds: ['remind', 'decision', 'meeting', 'meeting_end', 'milestone'] });
    fake.pushed = null;
    await app.refresh();
    expect(fake.pushed).toBeNull();
  });

  it('a refused permission turns nothing on, and the hub keeps nothing', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake, { push: browser({ grant: false }).push }));
    await app.start(null);
    await app.enablePush();
    expect(app.pushState).toBe('denied');
    expect(app.notice).toMatchObject({ key: 'push.refused' });
    expect(fake.pushed).toBeNull();
  });

  it('a hub that sends no notices: said, and no subscription of the browser is left behind', async () => {
    const fake = new FakeSource();
    fake.pushSubscribe = async () => {
      throw new HubRefused(404, 'no_devices', 'this hub keeps no devices');
    };
    const b = browser();
    const app = new App(deps(fake, { push: b.push }));
    await app.start(null);
    await app.enablePush();
    expect(app.notice).toMatchObject({ key: 'push.hub_none' });
    expect(app.pushState).toBe('off');
    expect(b.state.subscribed).toBe(false);
  });

  it('offers nothing where the browser cannot, and turning on needs the PC', async () => {
    const none = new App(deps(new FakeSource(), { push: browser({ supported: false }).push }));
    await none.start(null);
    expect(none.pushState).toBe('unsupported');
    const fake = new FakeSource();
    const app = new App(deps(fake, { push: browser().push }));
    await app.start(null);
    fake.offline = true;
    await app.refresh();
    await app.enablePush();
    expect(app.notice).toMatchObject({ key: 'push.offline' });
    expect(app.pushState).toBe('off');
  });

  it('unpairing turns notices off (MSEC-12)', async () => {
    const fake = new FakeSource();
    const b = browser();
    const app = new App(deps(fake, { push: b.push }));
    await app.start(null);
    await app.enablePush();
    await app.forget();
    expect(b.state.subscribed).toBe(false);
    expect(fake.pushed).toBeNull();
  });

  it('a tapped notice opens its task; a task not in the list is said', async () => {
    const app = new App(deps(new FakeSource()));
    await app.start(null);
    await app.openById('garden/water-the-plants');
    expect(app.screen).toBe('task');
    expect(app.opened?.id).toBe('garden/water-the-plants');
    app.screen = 'today';
    await app.openById('garden/gone-long-ago');
    expect(app.screen).toBe('today');
    expect(app.notice).toMatchObject({ key: 'push.task_gone' });
  });
});

describe('notices do not hold up the start', () => {
  it('a browser that never says whether it is subscribed: the start goes on, notices count as off', async () => {
    const push: PushAccess = {
      supported: () => true,
      permission: () => 'default',
      subscribed: () => new Promise<boolean>(() => {}),
      subscribe: async () => null,
      unsubscribe: async () => {},
    };
    const app = new App(deps(new FakeSource(), { push }));
    await app.start(null);
    expect(app.pushState).toBe('off');
    expect(app.view).not.toBeNull();
  }, 5_000);
});

describe('the draft of the form outlives an end of the app', () => {
  function stores() {
    return { draftStore: memoryStore<KeptDraft>(), draftFiles: memoryFileStore() };
  }
  const blob = () => new Blob(['abc'], { type: 'image/png' });

  it('keeps text and files, and brings them back in a new start', async () => {
    const kept = stores();
    const first = new App(deps(new FakeSource(), kept));
    await first.start(null);
    first.form.title = 'Half typed';
    first.form.context = 'and a line';
    first.form.files = [{ id: 1, blob: blob(), kind: 'photo', url: 'blob:x' }];
    await first.keepForm();
    expect(kept.draftFiles.files.size).toBe(1);
    const second = new App(deps(new FakeSource(), kept));
    await second.start(null);
    expect(second.form).toMatchObject({ title: 'Half typed', context: 'and a line', files: [{ kind: 'photo' }] });
    expect(second.form.files[0]!.blob.size).toBe(3);
  });

  it('a share of the new start is laid over the draft, nothing typed is lost', async () => {
    const kept = stores();
    const first = new App(deps(new FakeSource(), kept));
    await first.start(null);
    first.form.title = 'Mine';
    await first.keepForm();
    const second = new App(deps(new FakeSource(), kept));
    second.takeShare({ title: 'An article', context: 'https://example.org/a' });
    await second.start(null);
    expect(second.form).toMatchObject({ title: 'Mine', context: 'An article\nhttps://example.org/a', fromShare: true });
  });

  it('creating, discarding and unpairing take the kept draft away (MSEC-12)', async () => {
    const kept = stores();
    const app = new App(deps(new FakeSource(), kept));
    await app.start(null);
    app.form.title = 'Gone soon';
    app.form.files = [{ id: 1, blob: blob(), kind: 'photo', url: 'blob:x' }];
    await app.keepForm();
    app.discardForm();
    await app.kept;
    expect(kept.draftStore.value).toBeNull();
    expect(kept.draftFiles.files.size).toBe(0);
    app.form.title = 'Again';
    await app.keepForm();
    await app.forget();
    await app.kept;
    expect(kept.draftStore.value).toBeNull();
  });

  it('a removed file leaves the kept draft too', async () => {
    const kept = stores();
    const app = new App(deps(new FakeSource(), kept));
    await app.start(null);
    app.form.title = 'Two files';
    app.form.files = [
      { id: 1, blob: blob(), kind: 'photo', url: 'blob:a' },
      { id: 2, blob: blob(), kind: 'voice', url: 'blob:b' },
    ];
    await app.keepForm();
    app.form.files = app.form.files.slice(1);
    await app.keepForm();
    expect(kept.draftFiles.files.size).toBe(1);
    expect(kept.draftStore.value?.files).toEqual([{ key: app.form.files[0]!.key, kind: 'voice' }]);
  });

  it('reads a kept draft back only as the form takes it (MSEC-13)', () => {
    expect(restoreDraft(null)).toBeNull();
    expect(restoreDraft({ title: 1, context: '', area: '' })).toBeNull();
    const d = restoreDraft({
      title: 'x'.repeat(500),
      context: '',
      area: '../secret',
      fromShare: 'yes',
      files: [{ key: 'k', kind: 'photo' }, { key: 'good-key-1', kind: 'video' }, { key: 'good-key-2', kind: 'voice' }],
    });
    expect(d).toEqual({ title: 'x'.repeat(400), context: '', area: '', fromShare: false, files: [{ key: 'good-key-2', kind: 'voice' }] });
  });
});

describe('a refusal without words', () => {
  it('passes the code on, so the page can say it in its own words', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake));
    await app.start(null);
    fake.task = async () => {
      throw new HubRefused(404, 'not_found', '');
    };
    await app.openTask(app.view!.tasks[0]!);
    expect(app.notice).toMatchObject({ key: 'error.refused', params: { message: '', code: 'not_found' } });
  });
});

describe('an export file (the third way, read only)', () => {
  function exportFile(over: Record<string, unknown> = {}): Blob {
    const doc = {
      kind: 'tasks.phone_export',
      schema: 1,
      classes_asked: true,
      exported_at: '2025-12-30T10:00:00Z',
      areas: [{ name: 'garden', data_class: 'public' }],
      snapshot: { kind: 'tasks.snapshot', rev: 'sha256:1', areas: [{ name: 'garden' }], tasks: [{ id: 'garden/a', area: 'garden', title: 'A', status: 'open' }] },
      next: { kind: 'tasks.next', task: { id: 'garden/a', title: 'A' } },
      ...over,
    };
    return new Blob([JSON.stringify(doc)], { type: 'application/json' });
  }

  it('shows the file on an unpaired phone with its time, keeps it, and refuses to create or change', async () => {
    const d = deps(new FakeSource(), { fake: false, device: fakeDevice() });
    const app = new App(d);
    await app.start(null);
    expect(app.screen).toBe('pair');
    expect(await app.openExport(exportFile())).toBe(true);
    expect(app.screen).toBe('today');
    expect(app.fromFile).toBe(true);
    expect(app.viewAt).toBe('2025-12-30T10:00:00.000Z');
    expect(app.view?.tasks.map((t) => t.id)).toEqual(['garden/a']);
    expect(d.views.value?.from).toBe('file');
    expect(await app.capture({ area: 'garden', title: 'New', context: '' })).toBe(false);
    expect(app.notice?.key).toBe('file.read_only');
    expect(app.pending).toHaveLength(0);
    app.notice = null;
    await app.askFinish(app.view!.tasks[0]!);
    expect((app.notice as { key: string } | null)?.key).toBe('file.read_only');
    expect(app.preview).toBeNull();
  });

  it('starts again on the kept file, not on the pairing screen', async () => {
    const d = deps(new FakeSource(), { fake: false, device: fakeDevice() });
    await new App(d).openExport(exportFile());
    const again = new App({ ...d, device: fakeDevice() });
    await again.start(null);
    expect(again.screen).toBe('today');
    expect(again.fromFile).toBe(true);
    expect(again.view?.tasks).toHaveLength(1);
  });

  it('refuses a file of another class, no export, a file too old, and keeps what was shown', async () => {
    const d = deps(new FakeSource(), { fake: false, device: fakeDevice() });
    const app = new App(d);
    await app.start(null);
    const cases: [Blob, string][] = [
      [exportFile({ areas: [{ name: 'garden', data_class: 'private' }] }), 'file.classes'],
      [exportFile({ classes_asked: false }), 'file.classes'],
      [new Blob(['not json']), 'file.bad'],
      [exportFile({ kind: 'tasks.snapshot' }), 'file.bad'],
      [exportFile({ exported_at: '2025-11-01T00:00:00Z' }), 'file.old'],
      [exportFile({ exported_at: '2026-01-01T01:00:00Z' }), 'file.future'],
    ];
    for (const [file, key] of cases) {
      expect(await app.openExport(file), key).toBe(false);
      expect(app.notice?.key).toBe(key);
      expect(app.view).toBeNull();
      expect(app.fromFile).toBe(false);
      expect(d.views.value).toBeNull();
    }
  });

  it('gives way to the hub: its next answer replaces the file', async () => {
    const app = new App(deps(new FakeSource()));
    await app.start(null);
    expect(await app.openExport(exportFile())).toBe(true);
    expect(app.fromFile).toBe(true);
    await app.refresh();
    expect(app.fromFile).toBe(false);
    expect(app.view?.tasks.length).toBeGreaterThan(1);
  });
});

describe('the level of this device', () => {
  it('is read on every load and offers only what it allows', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake));
    await app.start(null);
    expect(app.level).toBe('change');
    expect(app.may('change')).toBe(true);
    fake.deviceLevel = 'create';
    await app.refresh();
    expect(app.level).toBe('create');
    expect(app.may('change')).toBe(false);
    expect(app.may('create')).toBe(true);
    // A status is not even queued; a new task with a file neither (the file is an upload, `change`).
    await app.setStatus(app.view!.tasks[0]!, 'doing');
    expect(app.notice?.key).toBe('task.not_allowed');
    const photo = { blob: new Blob(['x'], { type: 'image/png' }), kind: 'photo' as const };
    expect(await app.capture({ area: 'garden', title: 'With a photo', context: '' }, [photo])).toBe(false);
    expect(app.pending).toHaveLength(0);
    expect(fake.writes).toHaveLength(0);
    // Without the file the task is made.
    expect(await app.capture({ area: 'garden', title: 'Without', context: '' })).toBe(true);
    expect(fake.writes).toHaveLength(1);
  });

  it('keeps what it had with a hub that does not tell the level', async () => {
    const fake = new FakeSource();
    fake.deviceLevel = null;
    const app = new App(deps(fake));
    await app.start(null);
    expect(app.connection).toBe('live');
    expect(app.level).toBeNull();
    expect(app.may('change')).toBe(true);
  });
});

describe('the test sheets of a task, run on the PC', () => {
  const ID = 'garden/water-the-plants';

  async function opened(over: { level?: 'change' | 'trigger'; confirmable?: boolean; linked?: boolean } = {}) {
    const fake = new FakeSource();
    fake.deviceLevel = over.level ?? 'trigger';
    fake.testingLinked = over.linked ?? true;
    const device = fakeDevice(over.confirmable ?? true);
    const app = new App(deps(fake, { device }));
    await app.start(null);
    await app.openTask(app.view!.tasks.find((t) => t.id === ID)!);
    return { app, fake };
  }

  it('reads the places in code of a task that names some, and none for one that does not', async () => {
    const { app, fake } = await opened();
    expect(app.codePlaces?.map((p) => [p.place, p.docmap, p.github ?? null])).toEqual([
      ['src/pump.rs#start', 'found', 'https://github.com/example-garden/garden'],
      ['src/old_valve.rs', 'stale', 'https://github.com/example-garden/garden'],
      ['sensors:lib/moisture.c', 'no_map', null],
      ['evil:x', 'no_map', null],
    ]);
    const asked: string[] = [];
    const codePlaces = fake.codePlaces.bind(fake);
    fake.codePlaces = async (id: string) => {
      asked.push(id);
      return codePlaces(id);
    };
    await app.openTask(app.view!.tasks.find((t) => t.id !== ID)!);
    expect(asked, 'a task without places asks nothing').toEqual([]);
    expect(app.codePlaces).toBeNull();
  });

  it('a late read of a task opened before decides nothing for the task opened after it', async () => {
    const fake = new FakeSource();
    fake.deviceLevel = 'trigger';
    const app = new App(deps(fake, { device: fakeDevice(true) }));
    await app.start(null);
    const read = fake.task.bind(fake);
    let release: () => void = () => {};
    const held = new Promise<void>((r) => (release = r));
    const OTHER = 'kitchen/fix-the-tap';
    fake.task = async (id: string) => {
      if (id === OTHER) await held;
      return read(id);
    };
    // The task without places is opened first, its read held back; the task with places is opened after it.
    const first = app.openTask(app.view!.tasks.find((t) => t.id === OTHER)!);
    await app.openTask(app.view!.tasks.find((t) => t.id === ID)!);
    release();
    await first;
    expect(app.opened?.id).toBe(ID);
    expect(app.detail?.task.id, 'the late read keeps no detail').toBe(ID);
    expect(app.codePlaces?.[0]?.place).toBe('src/pump.rs#start');
  });

  it('the places do not wait for the test sheets', async () => {
    const fake = new FakeSource();
    fake.deviceLevel = 'trigger';
    fake.testingLinked = true;
    const app = new App(deps(fake, { device: fakeDevice(true) }));
    await app.start(null);
    fake.testingSheets = () => new Promise(() => {});
    void app.openTask(app.view!.tasks.find((t) => t.id === ID)!);
    await vi.waitFor(() => expect(app.codePlaces?.length).toBe(4));
  });

  it('reads the places again when the task is read again (a change of its status)', async () => {
    const { app, fake } = await opened();
    const asked: string[] = [];
    const codePlaces = fake.codePlaces.bind(fake);
    fake.codePlaces = async (id: string) => {
      asked.push(id);
      return codePlaces(id);
    };
    await app.setStatus(app.opened!, 'doing');
    expect(asked).toEqual([ID]);
    expect(app.codePlaces?.length).toBe(4);
  });

  it('shows the sheets, starts them with the confirmation of exactly that request, and follows the run', async () => {
    const { app, fake } = await opened();
    expect(app.sheets).toEqual(['watering.sheet.lua', 'hoses.sheet.lua']);
    await app.startRun(app.opened!);
    expect(fake.testingStarts).toEqual([{ id: ID, confirm: `confirmed:POST /api/tasks/testing_start {"id":"${ID}"}` }]);
    expect(app.testing?.run).toMatchObject({ what: 'task', task: ID, running: true });
    await app.refreshRun();
    expect(app.testing?.run).toMatchObject({ running: false, verdict: 'green' });
  });

  it('says that an update is needed or the sign-in refused, not only that the PC is away', async () => {
    const texts = { app_too_old: 'error.app_too_old', hub_too_old: 'error.hub_too_old', refused: 'error.login_refused' } as const;
    for (const [why, key] of Object.entries(texts)) {
      const fake = new FakeSource();
      const app = new App(deps(fake));
      await app.start(null);
      const hello = fake.hello.bind(fake);
      fake.hello = async () => {
        throw new Unreachable(new Blocked(why as keyof typeof texts));
      };
      await app.refresh();
      expect(app.notice, why).toMatchObject({ key });
      expect(app.connection).toBe('offline');
      fake.hello = hello;
      await app.refresh();
      expect(app.notice, why).toBeNull();
    }
  });

  it('says a start stopped on the phone started nothing, not that the PC refused it', async () => {
    const { app, fake } = await opened();
    fake.testingStart = async () => {
      throw new NotStarted('cancelled');
    };
    await app.startRun(app.opened!);
    expect(app.notice).toMatchObject({ key: 'testing.not_started' });
  });

  it('takes the look at a run up again when the page comes back to the front', async () => {
    const fake = new FakeSource();
    fake.deviceLevel = 'trigger';
    fake.testingLinked = true;
    const clock = manualTimer();
    let shown = true;
    const app = new App(deps(fake, { device: fakeDevice(true), timer: clock.timer, visible: () => shown }));
    await app.start(null);
    await app.openTask(app.view!.tasks.find((t) => t.id === ID)!);
    await app.startRun(app.opened!);
    expect(app.testing?.run).toMatchObject({ running: true });
    expect(clock.set).toHaveLength(1);

    // The page goes to the background: the look that falls due then gives up and sets no new one.
    shown = false;
    clock.set.shift()!.run();
    await Promise.resolve();
    expect(clock.set).toHaveLength(0);
    expect(app.testing?.run).toMatchObject({ running: true });

    // Back in front: one look at once (the run ended meanwhile).
    shown = true;
    await app.refresh();
    await vi.waitFor(() => expect(app.testing?.run).toMatchObject({ running: false, verdict: 'green' }));
  });

  it('tells a run that wrote no task as its own verdict, with the block, and reads the task again after a written block', async () => {
    const { app, fake } = await opened();
    fake.runEnd = { verdict: 'not_written', exit: 1, sheets_red: false, block: { written: false, outcome: 'missing' } };
    await app.startRun(app.opened!);
    const reads = fake.taskReads.length;
    await app.refreshRun();
    expect(app.testing?.run).toMatchObject({ running: false, verdict: 'not_written', word: null, sheetsRed: false, block: { written: false, outcome: 'missing' } });
    expect(fake.taskReads.length).toBe(reads);

    fake.runEnd = { verdict: 'green', exit: 0, sheets_red: false, block: { written: true, outcome: 'changed' } };
    await app.startRun(app.opened!);
    await app.refreshRun();
    expect(app.testing?.run).toMatchObject({ verdict: 'green', block: { written: true, outcome: 'changed' } });
    expect(fake.taskReads.slice(reads)).toEqual([ID]);
    // Looked at again after it ended: nothing more to read.
    await app.refreshRun();
    expect(fake.taskReads.slice(reads)).toEqual([ID]);
  });

  it('a read of the task after a run does not put its detail over another task opened meanwhile', async () => {
    const { app, fake } = await opened();
    fake.runEnd = { verdict: 'green', exit: 0, block: { written: true, outcome: 'changed' } };
    await app.startRun(app.opened!);
    fake.holdTasks = true;
    const looked = app.refreshRun();
    // The button and the timer at once: one look, one read.
    const again = app.refreshRun();
    await vi.waitFor(() => expect(fake.taskReads.at(-1)).toBe(ID));
    const reads = fake.taskReads.length;
    fake.holdTasks = false;
    const other = app.view!.tasks.find((t) => t.id !== ID)!;
    await app.openTask(other);
    fake.releaseTasks();
    await Promise.all([looked, again]);
    expect(fake.taskReads.slice(reads)).toEqual([other.id]);
    expect(app.opened?.id).toBe(other.id);
    expect(app.detail?.task.id).toBe(other.id);
  });

  it('never shows a verdict it does not know as green: the word is kept', async () => {
    const { app, fake } = await opened();
    fake.runEnd = { verdict: 'partly', exit: 3 };
    await app.startRun(app.opened!);
    await app.refreshRun();
    expect(app.testing?.run).toMatchObject({ verdict: null, word: 'partly', block: null, sheetsRed: null });
  });

  it('starts nothing below trigger, or on a device that cannot confirm', async () => {
    for (const over of [{ level: 'change' as const }, { confirmable: false }]) {
      const { app, fake } = await opened(over);
      await app.startRun(app.opened!);
      expect(app.notice?.key).toBe('task.not_allowed');
      expect(fake.testingStarts).toHaveLength(0);
    }
  });

  it('shows nothing when the PC is not paired with testing (the usual case), and a refusal by its code', async () => {
    const { app } = await opened({ linked: false });
    expect(app.sheets).toBeNull();
    expect(app.sheetsProblem).toBeNull();
    const busy = await opened();
    await busy.app.startRun(busy.app.opened!);
    await busy.app.startRun(busy.app.opened!);
    expect(busy.app.notice).toMatchObject({ key: 'testing.refused', params: { code: 'busy' } });
    expect(busy.fake.testingStarts).toHaveLength(1);
  });

  it('forgets the sheets and the run when the device is unpaired', async () => {
    const { app } = await opened();
    await app.startRun(app.opened!);
    await app.forget();
    expect(app.sheets).toBeNull();
    expect(app.testing).toBeNull();
    expect(app.confirmable).toBe(false);
  });
});

describe('App, the page Lernen', () => {
  const realNow = () => new Date();
  const prefs = () => {
    const kept = new Map<string, string>();
    return { kept, get: (k: string) => kept.get(k) ?? null, set: (k: string, v: string) => void kept.set(k, v) };
  };

  it('reads the paths, the next steps and the series of the period; the period is kept on the device', async () => {
    const fake = new FakeSource();
    const p = prefs();
    p.kept.set('tasks-mobile.learn-period', 'month');
    const app = new App(deps(fake, { now: realNow, prefs: p }));
    await app.start(null);
    expect(app.hasPaths).toBe(true);
    await app.openLearn();
    expect(app.screen).toBe('learn');
    expect(app.learnPeriod).toBe('month');
    expect(app.learnSteps?.map((s) => [s.path, s.key])).toEqual([['garden/lernpfad-rust', 'book']]);
    expect(JSON.stringify(app.learnSteps)).not.toContain('SECRET-MARKER');
    expect(app.learnShown?.first).not.toBeNull();
    await app.setLearnPeriod('year');
    expect(p.kept.get('tasks-mobile.learn-period')).toBe('year');
    expect(app.learnShown?.days.length).toBeGreaterThan(0);
  });

  it('keeps the switch "hide acceptance lists" of the list on this device; the tasks say which are acceptance lists', async () => {
    const fake = new FakeSource();
    const p = prefs();
    const first = new App(deps(fake, { now: realNow, prefs: p }));
    await first.start(null);
    expect(first.hideAcceptanceLists).toBe(false);
    expect(first.view!.tasks.filter((t) => t.acceptanceList).map((t) => t.id)).toEqual(['kitchen/descale-the-kettle']);
    first.setHideAcceptanceLists(true);
    expect(p.kept.get('tasks-mobile.list-hide-acceptance')).toBe('1');
    expect(new App(deps(fake, { now: realNow, prefs: p })).hideAcceptanceLists).toBe(true);
    first.setHideAcceptanceLists(false);
    expect(p.kept.get('tasks-mobile.list-hide-acceptance')).toBe('0');
    expect(new App(deps(fake, { now: realNow, prefs: p })).hideAcceptanceLists).toBe(false);
  });

  it('reads the competence map with the finished paths, keeps "hide finished" and opens a path with the way back', async () => {
    const fake = new FakeSource();
    const p = prefs();
    p.kept.set('tasks-mobile.pathmap-hide-done', '1');
    const app = new App(deps(fake, { now: realNow, prefs: p }));
    await app.start(null);
    expect(app.hasRequires).toBe(true);
    await app.openPathMap();
    expect(app.screen).toBe('pathmap');
    expect(app.pathMapHideDone).toBe(true);
    expect(app.pathMapAsList).toBe(false);
    app.setPathMapAsList(true);
    expect(p.kept.get('tasks-mobile.pathmap-list')).toBe('1');
    expect(app.pathMap?.paths.map((x) => [x.id, x.stage])).toEqual([
      ['garden/lernpfad-rust', 'idle'],
      ['garden/lernpfad-c', 'done'],
    ]);
    expect(JSON.stringify(app.pathMap)).not.toContain('SECRET-MARKER');
    expect(app.view?.projects).toEqual([{ id: 'garden/projekt-programmieren', title: 'Programmieren' }]);
    app.setPathMapHideDone(false);
    expect(p.kept.get('tasks-mobile.pathmap-hide-done')).toBe('0');
    await app.openPath(app.pathMap!.paths[0]!, 'pathmap');
    expect(app.pathFrom).toBe('pathmap');
    await app.openPaths();
    await app.openPath(app.paths![0]!);
    expect(app.pathFrom).toBe('paths');
  });

  it('opens the competence map as the list when that was chosen on this device', async () => {
    const p = prefs();
    p.kept.set('tasks-mobile.pathmap-list', '1');
    const app = new App(deps(new FakeSource(), { now: realNow, prefs: p }));
    await app.start(null);
    await app.openPathMap();
    expect(app.pathMapAsList).toBe(true);
  });

  it('opens the milestone of a tapped notice; without the route or the PC it says why', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake, { now: realNow }));
    await app.start(null);
    await app.openMilestoneById('garden/release-1');
    expect(app.screen).toBe('milestone');
    expect(app.milestoneView?.title).toBe('Garten fertig');
    expect(app.milestoneView?.members.map((m) => m.title)).toEqual(['Zaun aussuchen', 'Rust lernen', null]);
    expect(app.milestoneMissing).toBeNull();
    fake.milestoneRoute = false;
    await app.openMilestoneById('garden/release-1');
    expect(app.milestoneView).toBeNull();
    expect(app.milestoneMissing).toBe('not_here');
    fake.milestoneRoute = true;
    fake.offline = true;
    await app.openMilestoneById('garden/release-1');
    expect(app.milestoneMissing).toBe('offline');
  });

  it('asks the map without the finished paths when the engine has no requirements', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake, { now: realNow }));
    await app.start(null);
    app.capabilities = ['paths', 'path'];
    await app.openPathMap();
    expect(app.pathMap?.paths.map((x) => x.id)).toEqual(['garden/lernpfad-rust']);
  });

  it('ticks the next step with the version of its path; the step after it is next and today counts it', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake, { now: realNow }));
    await app.start(null);
    await app.setLearnPeriod('day');
    await app.openLearn();
    const step = app.learnSteps![0]!;
    await app.tickStep(step, 'learned');
    expect(fake.writes[0]?.op).toEqual({ op: 'node_set', id: 'garden/lernpfad-rust', point: 'book', state: 'learned', if_match: 'e1' });
    expect(app.learnSteps?.[0]?.key).toBe('rustlings');
    expect(app.learnShown?.days.at(-1)?.learned).toBe(1);
    await app.tickStep(app.learnSteps![0]!, 'seen', '  kenne ich  ');
    expect(fake.writes[1]?.op).toEqual({ op: 'node_set', id: 'garden/lernpfad-rust', point: 'rustlings', state: 'seen', reason: 'kenne ich', if_match: 'e2' });
  });

  it('offers the question cards only where the engine asks them, and sends an answer at once, never through the queue', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake, { now: realNow }));
    await app.start(null);
    expect(app.hasQuestions).toBe(true);
    const op = { op: 'question_answer', id: 'garden/lernpfad-rust', key: '00000000000000a1', known: true } as const;
    await app.answerQuestion(op);
    expect(fake.questionAnswers).toEqual([op]);
    fake.offline = true;
    await expect(app.answerQuestion(op)).rejects.toThrow();
    expect(app.pending).toEqual([]);
    app.capabilities = ['paths'];
    expect(app.hasQuestions).toBe(false);
    app.capabilities = null;
    expect(app.hasQuestions).toBe(false);
  });

  it('forgets the run through the cards, with what was typed, when the phone is disconnected', async () => {
    const app = new App(deps(new FakeSource(), { now: realNow }));
    await app.start(null);
    app.cards = { today: '2026-01-01', cards: [], at: 0 };
    await app.forget();
    expect(app.cards).toBeNull();
  });

  it('without the reads of the hub: the paths and a word, no error', async () => {
    const fake = new FakeSource();
    fake.learnRoutes = false;
    const app = new App(deps(fake, { now: realNow }));
    await app.start(null);
    await app.openLearn();
    expect(app.learnNoSteps).toBe(true);
    expect(app.learnNoSeries).toBe(true);
    expect(app.paths?.length).toBe(1);
    expect(app.notice).toBeNull();
  });

  it('ticks a point under {safety} only confirmed, and then with the engine\'s ack', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake, { now: realNow }));
    await app.start(null);
    await app.openLearn();
    await app.tickStep(app.learnSteps![0]!, 'learned');
    await app.tickStep(app.learnSteps![0]!, 'learned');
    const safety = app.learnSteps![0]!;
    expect([safety.key, safety.safety]).toEqual(['async', true]);
    await app.tickStep(safety, 'learned');
    expect(fake.writes).toHaveLength(2);
    await app.tickStep(safety, 'seen', 'nur gelesen', true);
    expect(fake.writes[2]?.op).toEqual({ op: 'node_set', id: 'garden/lernpfad-rust', point: 'async', state: 'seen', reason: 'nur gelesen', ack: true, if_match: 'e3' });
    // The exercise point is next.
    expect(app.learnSteps?.map((s) => s.key)).toEqual(['borrow']);
  });

  it('a step the engine learns only with its result is not ticked but leads to its sheet in the path', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake, { now: realNow }));
    await app.start(null);
    await app.openLearn();
    await app.tickStep(app.learnSteps![0]!, 'learned');
    await app.tickStep(app.learnSteps![0]!, 'learned');
    await app.tickStep(app.learnSteps![0]!, 'seen', 'nur gelesen', true);
    const exercise = app.learnSteps![0]!;
    expect([exercise.key, exercise.needsResult]).toEqual(['borrow', true]);
    // No plain tick: the engine would refuse it (`learned needs a result`).
    await app.tickStep(exercise, 'learned');
    expect(fake.writes).toHaveLength(3);
    // The path opens with the sheet of the point, where the result is written.
    await app.openStepExercise(exercise);
    expect(app.screen).toBe('path');
    expect(app.pathView?.path.id).toBe('garden/lernpfad-rust');
    expect([pointResult.path, pointResult.key, pointResult.open]).toEqual(['garden/lernpfad-rust', 'borrow', true]);
    const point = app.pathView!.points.find((p) => p.key === 'borrow')!;
    await app.tickPoint(point, 'learned', undefined, 'https://example.org/commit/1');
    expect(fake.writes[3]?.op).toMatchObject({ op: 'node_set', point: 'borrow', state: 'learned', result: 'https://example.org/commit/1' });
    // Nothing of the path is left to learn.
    await app.openLearn();
    expect(app.learnSteps).toEqual([]);
  });

  it('a step whose path is not on the phone says where the result is entered instead of doing nothing', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake, { now: realNow }));
    await app.start(null);
    await app.openLearn();
    const exercise = { ...app.learnSteps![0]!, key: 'borrow', needsResult: true };
    app.paths = [];
    await app.openStepExercise(exercise);
    expect(app.screen).not.toBe('path');
    expect(app.notice).toEqual({ key: 'learn.step.exercise_gone', tone: 'info' });
    expect(fake.writes).toHaveLength(0);
  });

  it('a late answer of a period left since does not cover the one now chosen', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake, { now: realNow }));
    await app.start(null);
    await app.openLearn();
    const history = fake.learnHistory.bind(fake);
    let open: () => void = () => undefined;
    const gate = new Promise<void>((r) => (open = r));
    fake.learnHistory = async (since, until) => {
      if (since.endsWith('-01-01')) await gate;
      return history(since, until);
    };
    const slow = app.setLearnPeriod('year');
    await app.setLearnPeriod('week');
    expect(app.learnShown).not.toBeNull();
    open();
    await slow;
    expect(app.learnShown).not.toBeNull();
  });

  it('offline a step ticked waits in the queue and is not ticked twice', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake, { now: realNow }));
    await app.start(null);
    await app.openLearn();
    const step = app.learnSteps![0]!;
    fake.offline = true;
    await app.refresh();
    await app.tickStep(step, 'learned');
    await app.tickStep(step, 'learned');
    expect(app.pending.map((p) => p.state)).toEqual(['waiting']);
    expect(app.learnTicked.has(step.path)).toBe(true);
  });

  it('offers the page only with the learning paths of the engine (a hub that does not say: offered)', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake, { now: realNow }));
    expect(app.hasPaths).toBe(true);
    await app.start(null);
    app.capabilities = ['reorder'];
    expect(app.hasPaths).toBe(false);
  });
});

describe('the reminder of a task', () => {
  async function opened(id: string) {
    const fake = new FakeSource();
    const app = new App(deps(fake));
    await app.start(null);
    const brief = app.view!.tasks.find((t) => t.id === id)!;
    await app.openTask(brief);
    return { fake, app, brief };
  }

  it('reads the day and the time the hub sends', async () => {
    const { app } = await opened('garden/water-the-plants');
    expect(app.detail?.task).toMatchObject({ remind: '2099-06-01', remindAt: '09:30' });
  });

  it('sets a day and a time through the same write as the status, with the version it read', async () => {
    const { fake, app, brief } = await opened('kitchen/fix-the-tap');
    await app.setRemind(brief, { remind: '2026-12-24', remind_at: '07:05' });
    expect(fake.writes[0]?.op).toEqual({ op: 'set', id: brief.id, patch: { remind: '2026-12-24', remind_at: '07:05' }, if_match: 'e1' });
    expect(app.pending).toEqual([]);
    expect(app.detail?.task).toMatchObject({ remind: '2026-12-24', remindAt: '07:05' });
  });

  it('changes the time, and takes the day away with its time', async () => {
    const { app } = await opened('garden/water-the-plants');
    await app.setRemind(app.detail!.task, { remind_at: '18:00' });
    expect(app.detail?.task).toMatchObject({ remind: '2099-06-01', remindAt: '18:00' });
    await app.setRemind(app.detail!.task, { remind: null });
    expect(app.detail?.task.remind).toBeNull();
    expect(app.detail?.task).not.toHaveProperty('remindAt');
  });

  it('says the refusal of the engine of a time without a day in words, and changes nothing', async () => {
    const { app, brief } = await opened('kitchen/fix-the-tap');
    await app.setRemind(brief, { remind_at: '09:30' });
    expect(app.notice).toMatchObject({ key: 'remind.refused', tone: 'error' });
    expect(app.notice?.params?.['message']).toContain('needs a remind day');
    expect(app.remindRefusals).toBe(1);
    expect(app.pending[0]?.state).toBe('refused');
    expect(app.detail?.task.remind).toBeNull();
    expect(app.detail?.task).not.toHaveProperty('remindAt');
  });

  it('says that a hub which takes only the status from a phone is too old for it', async () => {
    const { fake, app, brief } = await opened('kitchen/fix-the-tap');
    fake.statusOnlyHub = true;
    await app.setRemind(brief, { remind: '2026-12-24' });
    expect(app.notice).toMatchObject({ key: 'remind.hub_too_old', tone: 'error' });
    expect(app.pending[0]).toMatchObject({ state: 'refused', code: 'not_for_devices' });
    expect(app.detail?.task.remind).toBeNull();
    // The status still goes through such a hub.
    await app.drop(app.pending[0]!.clientOpId);
    await app.setStatus(app.detail!.task, 'blocked');
    expect(app.detail?.task.status).toBe('blocked');
  });

  it('keeps a reminder offline and sends it with the version it read', async () => {
    const { fake, app, brief } = await opened('kitchen/fix-the-tap');
    fake.offline = true;
    await app.refresh();
    await app.setRemind(brief, { remind: '2026-12-24' });
    expect(app.pending.map((p) => p.state)).toEqual(['waiting']);
    fake.offline = false;
    await app.refresh();
    expect(app.pending).toEqual([]);
    expect((await fake.task(brief.id)).task.remind).toBe('2026-12-24');
  });

  it('a changed task on the PC is a conflict, never overwritten', async () => {
    const { fake, app, brief } = await opened('garden/water-the-plants');
    fake.touch(brief.id);
    await app.setRemind(brief, { remind: null });
    expect(app.notice).toMatchObject({ key: 'task.conflict' });
    expect((await fake.task(brief.id)).task.remind).toBe('2099-06-01');
  });
});

describe('the page Lists on the fake hub', () => {
  it('shows only the lists the hub releases: a private one and one with a broken class are not there', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake));
    await app.start(null);
    await app.openLists();
    expect(app.screen).toBe('checklists');
    expect(app.lists?.map((l) => l.id)).toEqual(['_list-einkauf', '_list-ideen']);
    expect(JSON.stringify(app.lists)).not.toMatch(/Aha|Kaputte/);
  });

  it('a private list answers like one that is not there, for the entries, a write and a photo', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake, { fileStore: memoryFileStore() }));
    await app.start(null);
    await app.openLists();
    await expect(fake.list('_list-aha')).rejects.toBeInstanceOf(HubRefused);
    await expect(fake.list('_list-kaputt')).rejects.toBeInstanceOf(HubRefused);
    await expect(fake.list('_list-gibt-es-nicht')).rejects.toMatchObject({ status: 404 });
    const out = await fake.write('c1', { op: 'entry_add', list: '_list-aha', id: '_list-aha/x', title: 'sneak' });
    expect(out).toMatchObject({ ok: false, code: 'not_found' });
    const set = await fake.write('c2', { op: 'entry_set', id: '_list-aha/geheim', done: true });
    expect(set).toMatchObject({ ok: false, code: 'not_found' });
    await expect(fake.upload('_list-aha/geheim', new Blob(['x']), 'a.jpg', 'image')).rejects.toBeInstanceOf(HubRefused);
  });

  it('sends two photos of one minute as two files: the second is not taken for the first sent again', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake));
    await app.start(null);
    await app.openLists();
    await app.openList(app.lists!.find((l) => l.id === '_list-einkauf')!);
    for (const text of ['one', 'second']) {
      expect(await entryPhoto(app, app.listView!.entries[0]!, { blob: new Blob([text], { type: 'image/jpeg' }), kind: 'photo' })).toBe(true);
    }
    expect(fake.uploads.map((u) => u.size)).toEqual([3, 6]);
    expect(new Set(fake.uploads.map((u) => u.name)).size).toBe(2);
  });

  it('adds an entry, ticks it and gives it a photo; each is sent at once and read back, none waits in the queue', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake, { fileStore: memoryFileStore() }));
    await app.start(null);
    await app.openLists();
    await app.openList(app.lists!.find((l) => l.id === '_list-einkauf')!);
    expect(app.listView?.entries.map((e) => e.title)).toEqual(['Milch', 'Brot']);
    expect(await addEntry(app, '  Eier \n  ')).toBe(true);
    expect(app.listView?.entries[0]?.title).toBe('Eier');
    const eier = app.listView!.entries[0]!;
    expect(await tickEntry(app, eier, true)).toBe(true);
    expect(app.listView?.entries[0]?.done).toBe(true);
    const ticked = app.listView!.entries[0]!;
    expect(fake.writes.map((w) => w.op.op)).toEqual(['entry_add', 'entry_set']);
    expect(fake.writes[1]!.op).toMatchObject({ op: 'entry_set', id: ticked.id, done: true, if_match: eier.etag });
    expect(app.pending).toHaveLength(0);
    const photo = new Blob(['jpeg'], { type: 'image/jpeg' });
    expect(await entryPhoto(app, ticked, { blob: photo, kind: 'photo' })).toBe(true);
    expect(fake.uploads.at(-1)).toMatchObject({ id: ticked.id, kind: 'image' });
    expect(app.pending).toHaveLength(0);
  });

  it('a phone never sends the class of a list, and an empty line is no entry', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake));
    await app.start(null);
    await app.openLists();
    await app.openList(app.lists![0]!);
    expect(await addEntry(app, '   ')).toBe(false);
    expect(await addEntry(app, 'x'.repeat(401))).toBe(false);
    expect(fake.writes).toHaveLength(0);
    await addEntry(app, 'Salz');
    for (const w of fake.writes) expect(Object.keys(w.op).sort()).not.toContain('class');
    expect(Object.keys(fake.writes[0]!.op).sort()).toEqual(['id', 'list', 'op', 'title']);
  });

  it('a phone below `create` or `change` writes nothing to a list', async () => {
    const fake = new FakeSource();
    fake.deviceLevel = 'read';
    const app = new App(deps(fake));
    await app.start(null);
    await app.openLists();
    await app.openList(app.lists![0]!);
    expect(await addEntry(app, 'Salz')).toBe(false);
    expect(app.notice?.key).toBe('task.not_allowed');
    expect(fake.writes).toHaveLength(0);
  });

  it('a hub that gives the phone no lists says so and shows none', async () => {
    const fake = new FakeSource();
    fake.lists = () => Promise.reject(new HubRefused(403, 'not_for_devices', 'not released'));
    const app = new App(deps(fake));
    await app.start(null);
    await app.openLists();
    expect(app.listsRefused).toBe(true);
    expect(app.lists).toBeNull();
  });

  it('a list that went private meanwhile is dropped from the view, with a word', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake));
    await app.start(null);
    await app.openLists();
    const einkauf = app.lists!.find((l) => l.id === '_list-einkauf')!;
    await app.openList(einkauf);
    fake.list = () => Promise.reject(new HubRefused(404, 'not_found', 'no such list'));
    await addEntry(app, 'Salz');
    expect(app.notice?.key).toBe('lists.gone');
    expect(app.screen).toBe('checklists');
  });
});

describe('the lists: what the hub gives, and the answers that come late', () => {
  it('reads the form the hub cuts: no class on a head, so a list without one is shown', () => {
    const cut = { kind: 'tasks.checklists', items: [{ id: '_list-a', title: 'A', created: '2026-12-01', total: 1, open: 1, etag: 'l1' }] };
    expect(listList(cut).lists.map((l) => l.id)).toEqual(['_list-a']);
    const one = { kind: 'tasks.checklist', list: cut.items[0], items: [] };
    expect(listDetail(one).list.id).toBe('_list-a');
  });

  it('the fake hub gives what the hub gives: the engine says the class, the hub does not pass it on', async () => {
    const fake = new FakeSource();
    const { lists } = await fake.lists();
    expect(lists.map((l) => l.id)).toEqual(['_list-einkauf', '_list-ideen']);
    for (const l of lists) expect(Object.keys(l)).not.toContain('class');
  });

  it('a late answer of a list left meanwhile does not replace the open one, and a write goes to the open one', async () => {
    const fake = new FakeSource();
    const app = new App(deps(fake));
    await app.start(null);
    await app.openLists();
    const [einkauf, ideen] = [app.lists!.find((l) => l.id === '_list-einkauf')!, app.lists!.find((l) => l.id === '_list-ideen')!];
    const real = fake.list.bind(fake);
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    // The first list answers late; the second at once.
    fake.list = async (id: string) => {
      if (id === einkauf.id) await gate;
      return real(id);
    };
    const slow = app.openList(einkauf);
    await app.openLists();
    await app.openList(ideen);
    expect(app.listView?.list.id).toBe('_list-ideen');
    release();
    await slow;
    expect(app.listView?.list.id).toBe('_list-ideen');
    await addEntry(app, 'Neu');
    expect(fake.writes.at(-1)?.op).toMatchObject({ op: 'entry_add', list: '_list-ideen' });
  });
});

describe('the lists without the PC: what is written waits', () => {
  const jpeg = (size = 4) => ({ blob: new Blob(['x'.repeat(size)], { type: 'image/jpeg' }), kind: 'photo' as const });
  async function opened(over: Partial<AppDeps> = {}) {
    const fake = new FakeSource();
    const d = deps(fake, { fileStore: memoryFileStore(), ...over });
    const app = new App(d);
    await app.start(null);
    await app.openLists();
    await app.openList(app.lists!.find((l) => l.id === '_list-einkauf')!);
    return { fake, app, d };
  }

  it('an entry, a tick and a photo wait over a restart and go out when the PC is back', async () => {
    const { fake, app, d } = await opened();
    const milch = app.listView!.entries[0]!;
    fake.offline = true;
    await app.refresh();
    expect(await addEntry(app, 'Eier')).toBe(true);
    expect(await tickEntry(app, milch, true)).toBe(true);
    expect(await entryPhoto(app, app.listView!.entries[1]!, jpeg())).toBe(true);
    expect(waitingFor(app, '_list-einkauf').map((i) => i.state)).toEqual(['waiting', 'waiting', 'waiting']);
    expect(pendingTick(app, milch)).toBe(true);
    expect(fake.writes).toHaveLength(0);

    const again = new App(d);
    await again.start(null);
    expect(again.pending).toHaveLength(3);
    fake.offline = false;
    await again.refresh();
    expect(again.pending).toEqual([]);
    expect(fake.writes.map((w) => w.op.op)).toEqual(['entry_add', 'entry_set']);
    expect(fake.uploads.map((u) => u.kind)).toEqual(['image']);
    const now = await fake.list('_list-einkauf');
    expect(now.entries.map((e) => [e.title, e.done])).toEqual([['Eier', false], ['Milch', true], ['Brot', true]]);
  });

  it('the open list is read again when the PC is back', async () => {
    const { fake, app } = await opened();
    fake.offline = true;
    await app.refresh();
    await addEntry(app, 'Eier');
    fake.offline = false;
    await app.refresh();
    expect(app.listView?.entries[0]?.title).toBe('Eier');
  });

  it('a tick taken back before it was sent leaves nothing to send; changed twice, only the last goes', async () => {
    const { fake, app } = await opened();
    const milch = app.listView!.entries[0]!;
    fake.offline = true;
    await app.refresh();
    await tickEntry(app, milch, true);
    await tickEntry(app, milch, false);
    expect(app.pending).toEqual([]);
    await tickEntry(app, milch, true);
    await tickEntry(app, milch, false);
    await tickEntry(app, milch, true);
    expect(app.pending).toHaveLength(1);
    fake.offline = false;
    await app.refresh();
    expect(fake.writes).toHaveLength(1);
    expect(app.pending).toEqual([]);
  });

  it('a list that went private meanwhile keeps the words in the queue, and no notice names them', async () => {
    const { fake, app } = await opened();
    fake.offline = true;
    await app.refresh();
    await addEntry(app, 'Geschenk');
    fake.offline = false;
    fake.write = async () => ({ ok: false, code: 'not_found', message: '', retryable: false });
    await app.refresh();
    expect(app.pending[0]).toMatchObject({ state: 'conflict', current: GONE, op: { title: 'Geschenk' } });
    expect(JSON.stringify(app.notice)).not.toContain('Geschenk');
  });

  it('a photo is refused before it is kept when too much waits or the phone has no room', async () => {
    const files = memoryFileStore();
    let free: number | null = 3;
    const { fake, app } = await opened({ fileStore: files, freeBytes: async () => free });
    fake.offline = true;
    await app.refresh();
    const brot = app.listView!.entries[1]!;
    expect(await entryPhoto(app, brot, jpeg())).toBe(false);
    expect(app.fileProblem).toBe('full');
    free = null; // a phone that does not say
    expect(await entryPhoto(app, brot, jpeg())).toBe(true);
    // The rest up to the limit, as one write that waits.
    await app.queue.addUpload(brot.id, '_list-einkauf', 'Brot', { key: 'file-0001', name: 'a.jpg', type: 'image/jpeg', size: MAX_WAITING_BYTES - 7, kind: 'photo' });
    expect(app.checkFile(jpeg(3), 0)).toBeNull();
    expect(app.checkFile(jpeg(4), 0)).toBe('full');
    expect(await entryPhoto(app, brot, jpeg())).toBe(false);
    expect(files.files.size).toBe(1);
  });

  it('kept writes that do not read back are counted and go only when the person drops them', async () => {
    const odd = { clientOpId: 'abcdefgh-1', op: { op: 'entry_later', title: 'Geheim' }, scope: '_list-a', label: 'A', queuedAt: '2026-01-01', state: 'waiting' };
    const queue = memoryStore<unknown[]>();
    queue.value = [odd];
    const app = new App(deps(new FakeSource(), { queueStore: { load: () => queue.load(), save: (v) => queue.save(v), clear: () => queue.clear() } }));
    await app.start(null);
    expect(app.unread).toBe(1);
    expect(JSON.stringify(app.notice)).not.toContain('Geheim');
    await app.dropUnread();
    expect([app.unread, queue.value]).toEqual([0, []]);
  });

  it('an entry whose answer was lost keeps its id and is there once after "send again"', async () => {
    const { fake, app } = await opened();
    const real = fake.write.bind(fake);
    fake.write = async (id, op) => {
      await real(id, op);
      throw new AnswerLost();
    };
    await addEntry(app, 'Eier #kuehl');
    expect(app.pending.map((i) => i.state)).toEqual(['unknown']);
    expect(app.pending[0]!.op).toMatchObject({ title: 'Eier', tags: ['kuehl'] });
    fake.write = real;
    await app.retry(app.pending[0]!.clientOpId);
    expect(app.pending).toEqual([]);
    expect((await fake.list('_list-einkauf')).entries.filter((e) => e.title === 'Eier')).toHaveLength(1);
  });

  it('an entry written while the page is reading the vault goes out with the run after it', async () => {
    const { fake, app } = await opened();
    const real = fake.vault.bind(fake);
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    let reading: () => void = () => {};
    const started = new Promise<void>((resolve) => (reading = resolve));
    fake.vault = async () => {
      reading();
      await gate;
      return real();
    };
    const run = app.refresh();
    await started; // what waited was sent already
    const added = addEntry(app, 'Eier');
    await new Promise((resolve) => setTimeout(resolve, 0));
    release();
    await Promise.all([run, added]);
    expect(app.pending).toEqual([]);
    expect(fake.writes).toHaveLength(1);
  });

  it('an older hub that takes no id from a phone: the entry stays, the reason is in words, and it arrives once after its update', async () => {
    const { fake, app } = await opened();
    fake.noEntryIds = true;
    await addEntry(app, 'Eier #kuehl');
    expect(app.notice?.key).toBe('lists.hub_too_old');
    expect(app.pending.map((i) => i.state)).toEqual(['refused']);
    const { op } = app.pending[0]!;
    expect(op).toMatchObject({ title: 'Eier', tags: ['kuehl'] });
    fake.noEntryIds = false;
    await app.retry(app.pending[0]!.clientOpId);
    expect(app.pending).toEqual([]);
    expect((await fake.list('_list-einkauf')).entries.filter((e) => e.id === (op as { id: string }).id)).toHaveLength(1);
  });

  it('a line of #tags only is no entry, and says so', async () => {
    const { fake, app } = await opened();
    expect(await addEntry(app, ' #sap  #hiva')).toBe(false);
    expect(app.notice?.key).toBe('lists.only_tags');
    expect(fake.writes).toHaveLength(0);
  });

  it('keeps ids and titles of the lists, no entry and no private list, and an entry can be written after a restart', async () => {
    const listStore = memoryStore<KeptLists>();
    const { fake, d } = await opened({ listStore });
    expect(listStore.value?.lists).toEqual([{ id: '_list-einkauf', title: 'Einkauf' }, { id: '_list-ideen', title: 'Ideen' }]);
    expect(JSON.stringify(listStore.value)).not.toMatch(/Milch|Aha|Kaputte/);

    fake.offline = true;
    const app = new App(d);
    await app.start(null);
    await app.openLists();
    expect([app.listsKept, app.lists?.map((l) => l.title)]).toEqual([true, ['Einkauf', 'Ideen']]);
    await app.openList(app.lists![0]!);
    expect(await addEntry(app, 'Eier')).toBe(true);
    expect(app.pending).toHaveLength(1);
    // A list this phone may not see any more goes from the copy with the next answer, without opening the lists.
    const lists = await fake.lists().catch(() => null);
    expect(lists).toBeNull();
    fake.offline = false;
    fake.lists = async () => ({ lists: [{ id: '_list-ideen', title: 'Ideen', total: 1, open: 1, etag: 'e' }] });
    await app.refresh();
    expect(app.listsKept).toBe(false);
    expect(listStore.value?.lists.map((l) => l.id)).toEqual(['_list-ideen']);
    await app.forget();
    expect([listStore.value, app.lists, app.listView]).toEqual([null, null, null]);
  });

  it('an answer that comes after the phone was disconnected leaves no title of a list on it', async () => {
    const listStore = memoryStore<KeptLists>();
    const { fake, app } = await opened({ listStore });
    const answer = await fake.lists();
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    fake.lists = async () => {
      await gate;
      return answer;
    };
    const reading = app.openLists();
    await app.forget();
    release();
    await reading;
    expect([listStore.value, app.lists]).toEqual([null, null]);
  });

  it('kept lists older than 14 days, or a phone the hub gives no lists, leave nothing kept', async () => {
    const listStore = memoryStore<KeptLists>();
    listStore.value = { at: '2025-12-17T00:00:00Z', lists: [{ id: '_list-a', title: 'Alt' }] };
    const fake = new FakeSource();
    const old = new App(deps(fake, { listStore }));
    await old.start(null);
    expect([old.lists, listStore.value]).toEqual([null, null]);
    listStore.value = { at: '2025-12-31T00:00:00Z', lists: [{ id: '_list-a', title: 'Neu' }] };
    fake.lists = () => Promise.reject(new HubRefused(403, 'not_for_devices', 'not released'));
    const refused = new App(deps(fake, { listStore }));
    await refused.start(null);
    expect([refused.lists, listStore.value]).toEqual([null, null]);
  });

  it('checks kept lists when they are read back', () => {
    const at = '2026-01-01T00:00:00Z';
    expect(restoreLists({ at, lists: [{ id: '_list-a', title: 'A', more: 1 }, { id: 'garden', title: 'x' }, { id: '_list-b', title: 5 }, null] })).toEqual({ at, lists: [{ id: '_list-a', title: 'A' }] });
    for (const bad of [null, 'x', {}, { at }, { at: 5, lists: [] }]) expect(restoreLists(bad)).toBeNull();
  });
});

describe('a photo or a voice note at a task that is there', () => {
  const PLANTS = 'garden/water-the-plants';
  const photo = (bytes = 3) => ({ blob: new Blob(['x'.repeat(bytes)], { type: 'image/jpeg' }), kind: 'photo' as const });
  const voice = () => ({ blob: new Blob(['sound'], { type: 'audio/webm' }), kind: 'voice' as const });

  async function opened(over: Partial<AppDeps> = {}) {
    const fake = new FakeSource();
    const files = memoryFileStore();
    const queue = memoryStore<unknown[]>();
    const view = memoryStore<KeptView>();
    const all: Partial<AppDeps> = { fileStore: files, viewStore: view, queueStore: { load: () => queue.load(), save: (v) => queue.save(v), clear: () => queue.clear() }, ...over };
    const app = new App(deps(fake, all));
    await app.start(null);
    const task = app.view!.tasks.find((t) => t.id === PLANTS)!;
    await app.openTask(task);
    return { fake, files, queue, view, app, task, all };
  }

  it('goes to the task at once, and the opened task has its new version', async () => {
    const { fake, files, app, task } = await opened();
    expect(await attachToTask(app, task, photo())).toBe(true);
    expect(await attachToTask(app, task, voice())).toBe(true);
    expect(fake.uploads.map((u) => [u.id, u.type, u.kind])).toEqual([[PLANTS, 'image/jpeg', undefined], [PLANTS, 'audio/webm', undefined]]);
    expect(app.pending).toEqual([]);
    expect(files.files.size).toBe(0);
    expect(app.notice).toMatchObject({ key: 'task.file_attached', params: { title: 'Water the plants' }, tone: 'info' });
    // A change after it names the version the file left, so it is no conflict.
    await app.setStatus(app.detail!.task, 'doing');
    expect(app.pending).toEqual([]);
    expect(fake.writes).toHaveLength(1);
  });

  it('two photos of one minute are two files', async () => {
    const { fake, app, task } = await opened();
    await attachToTask(app, task, photo());
    await attachToTask(app, task, photo());
    expect(new Set(fake.uploads.map((u) => u.name)).size).toBe(2);
  });

  it('offline it waits, outlives an end of the app and is sent later', async () => {
    const { fake, app, task, all } = await opened();
    fake.offline = true;
    await app.refresh();
    expect(await attachToTask(app, task, photo())).toBe(true);
    expect(app.notice).toMatchObject({ key: 'task.file_waits', tone: 'info' });
    expect(filesFor(app, PLANTS)).toMatchObject([{ state: 'waiting' }]);
    const again = new App(deps(fake, all));
    await again.start(null);
    expect(filesFor(again, PLANTS)).toHaveLength(1);
    fake.offline = false;
    await again.refresh();
    expect(again.pending).toEqual([]);
    expect(fake.uploads.map((u) => u.id)).toEqual([PLANTS]);
  });

  it('the notice follows the file that waited', async () => {
    const { fake, app, task } = await opened();
    fake.offline = true;
    await app.refresh();
    await attachToTask(app, task, photo());
    fake.offline = false;
    await app.refresh();
    expect(app.notice).toMatchObject({ key: 'task.file_attached' });
  });

  it('a change made after a file that waits is no conflict because of that file', async () => {
    const { fake, app, task } = await opened();
    fake.offline = true;
    await app.refresh();
    await attachToTask(app, task, photo());
    await app.setStatus(app.detail!.task, 'doing');
    expect(app.pending.map((i) => i.op.op)).toEqual(['set', 'upload']);
    fake.offline = false;
    await app.refresh();
    expect(app.pending).toEqual([]);
    expect(fake.uploads).toHaveLength(1);
  });

  it('a task finished on the PC meanwhile: the file stays with the reason', async () => {
    const { fake, files, app, task } = await opened();
    fake.offline = true;
    await app.refresh();
    await attachToTask(app, task, photo());
    fake.finish(PLANTS);
    fake.offline = false;
    await app.refresh();
    expect(app.pending).toMatchObject([{ state: 'refused', code: 'not_found', op: { op: 'upload', id: PLANTS } }]);
    expect(files.files.size).toBe(1);
    expect(fake.uploads).toEqual([]);
    expect(app.notice).toMatchObject({ key: 'task.file_left', tone: 'error' });
  });

  it('an area no longer released: the file stays, also after a restart, and then without the title and the id', async () => {
    const { fake, files, app, task, all, queue } = await opened();
    fake.offline = true;
    await app.refresh();
    await attachToTask(app, task, photo());
    // Another write of the area goes, as before.
    await app.setStatus(app.detail!.task, 'doing');
    fake.withdraw('garden');
    fake.offline = false;
    await app.refresh();
    expect(app.pending.find((i) => i.op.op === 'upload')).toMatchObject({ state: 'refused', code: 'not_found' });
    const again = new App(deps(fake, all));
    await again.start(null);
    expect(again.pending).toMatchObject([{ state: 'refused', code: 'not_found', label: '–', op: { op: 'upload', id: 'garden/unknown' } }]);
    expect(files.files.size).toBe(1);
    // "Send again" is refused again, and what is kept names the task no more.
    await again.retry(again.pending[0]!.clientOpId);
    expect(again.pending).toMatchObject([{ state: 'refused' }]);
    expect(JSON.stringify(queue.value)).not.toMatch(/plants/i);
    await again.drop(again.pending[0]!.clientOpId);
    expect(files.files.size).toBe(0);
  });

  it('a file over 25 MB, one of a wrong type and one without the right are not kept', async () => {
    const { fake, files, app, task } = await opened();
    expect(await attachToTask(app, task, { blob: { size: MAX_FILE_BYTES + 1, type: 'image/jpeg' } as Blob, kind: 'photo' })).toBe(false);
    expect(app.fileProblem).toBe('too_big');
    expect(await attachToTask(app, task, { blob: new Blob(['x'], { type: 'text/html' }), kind: 'photo' })).toBe(false);
    expect(app.fileProblem).toBe('wrong_type');
    fake.deviceLevel = 'create';
    await app.refresh();
    expect(await attachToTask(app, task, photo())).toBe(false);
    expect(app.notice).toMatchObject({ key: 'task.not_allowed' });
    expect([app.pending.length, files.files.size, fake.uploads.length]).toEqual([0, 0, 0]);
  });
});

describe('the kept working orders', () => {
  const shown = new Set(['garden', 'kitchen']);
  const read = (app: App, area: string): Promise<WorkOrder | null> =>
    app.workOrder(
      area,
      'default',
      (doc) => workOrder(doc, area, 'default', shown),
      (kept, order) => keepOrder(kept, order, app.now().toISOString()),
    );
  const areas = (kept: KeptOrders | null): string[] => (kept?.orders ?? []).map((o) => o.area);

  it('keep what was read, without a task of an area that stays on the PC, and go with a refusal and with the phone', async () => {
    const orderStore = memoryStore<KeptOrders>();
    const fake = new FakeSource();
    const app = new App(deps(fake, { orderStore }));
    await app.start(null);
    await read(app, 'garden');
    await read(app, 'kitchen');
    expect(areas(orderStore.value)).toEqual(['kitchen', 'garden']);
    expect(JSON.stringify(orderStore.value)).not.toMatch(/SECRET-MARKER|vault-secret/);

    fake.orderFails = true;
    await expect(read(app, 'garden')).rejects.toThrow();
    expect(areas(orderStore.value)).toEqual(['kitchen', 'garden']);
    fake.orderFails = false;
    fake.orderRoute = false;
    await expect(read(app, 'garden')).rejects.toThrow();
    expect(areas(orderStore.value)).toEqual(['kitchen']);

    await app.forget();
    expect(orderStore.value).toBeNull();
  });

  it('an answer that comes after the phone was disconnected is not kept', async () => {
    const orderStore = memoryStore<KeptOrders>();
    const fake = new FakeSource();
    const app = new App(deps(fake, { orderStore }));
    await app.start(null);
    let answer = (): void => {};
    const held = new Promise<void>((done) => (answer = done));
    const real = fake.workOrder.bind(fake);
    fake.workOrder = async (area, variant) => {
      const doc = await real(area, variant);
      await held;
      return doc;
    };
    const reading = read(app, 'garden');
    await app.forget();
    answer();
    await reading;
    expect(orderStore.value).toBeNull();
  });

  it('too old to show are deleted at the start, also without the hub', async () => {
    const orderStore = memoryStore<KeptOrders>();
    const kept = (area: string, at: string) => ({ area, variant: 'default', at, doc: {} });
    const fake = new FakeSource();
    fake.offline = true;
    orderStore.value = { orders: [kept('garden', '2025-12-31T00:00:00Z'), kept('kitchen', '2025-12-01T00:00:00Z')] };
    await new App(deps(fake, { orderStore })).start(null);
    expect(areas(orderStore.value)).toEqual(['garden']);

    orderStore.value = { orders: [kept('kitchen', '2025-12-01T00:00:00Z')] };
    await new App(deps(fake, { orderStore })).start(null);
    expect(orderStore.value).toBeNull();
  });

  it('of an area not shown any more, and one too old, are gone at the next read of the vault', async () => {
    const orderStore = memoryStore<KeptOrders>();
    const kept = (area: string, at: string) => ({ area, variant: 'default', at, doc: {} });
    orderStore.value = { orders: [kept('garden', '2025-12-31T00:00:00Z'), kept('was-shown', '2025-12-31T00:00:00Z'), kept('kitchen', '2025-12-01T00:00:00Z')] };
    const app = new App(deps(new FakeSource(), { orderStore }));
    await app.start(null);
    expect(areas(orderStore.value)).toEqual(['garden']);
  });
});

describe('the short report on the phone', () => {
  const RANGE = { from: 1_000, to: 2_000 };
  const KEY = 'tasks-mobile.brief';

  async function opened() {
    const held = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => held.get(k) ?? null,
      setItem: (k: string, v: string) => void held.set(k, v),
      removeItem: (k: string) => void held.delete(k),
    });
    const fake = new FakeSource();
    fake.briefOn = true;
    const app = new App(deps(fake));
    await app.start(null);
    return { held, fake, app };
  }

  it('is kept as read, and goes when the PC gives it no more', async () => {
    const { held, fake, app } = await opened();
    expect(app.briefOffered).toBe(true);
    // An answer in another form is not kept.
    await expect(app.brief(RANGE, () => false)).rejects.toThrow('not a report');
    expect(held.has(KEY)).toBe(false);
    await app.brief(RANGE, () => true);
    expect(JSON.parse(held.get(KEY)!)).toMatchObject({ ...RANGE, at: Date.parse('2026-01-01T00:00:00Z') });
    // Told with the level at the next load.
    fake.briefOn = false;
    await app.refresh();
    expect([app.briefOffered, held.has(KEY)]).toEqual([false, false]);

    // Told as the answer to the question itself.
    fake.briefOn = true;
    await app.brief(RANGE, () => true);
    fake.brief = () => Promise.reject(new HubRefused(404, 'brief_off', 'not for this phone'));
    await expect(app.brief(RANGE, () => true)).rejects.toBeInstanceOf(HubRefused);
    expect(held.has(KEY)).toBe(false);
    vi.unstubAllGlobals();
  });

  it('leaves nothing when the answer comes after the phone was disconnected', async () => {
    const { held, fake, app } = await opened();
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    fake.brief = async () => {
      await gate;
      return fake.briefDoc;
    };
    const reading = app.brief(RANGE, () => true);
    await app.forget();
    release();
    await expect(reading).rejects.toBeInstanceOf(Error);
    expect(held.has(KEY)).toBe(false);
    vi.unstubAllGlobals();
  });

  it('is deleted at the start when it is too old, also when nobody opens it', async () => {
    const { held, app } = await opened();
    held.set(KEY, JSON.stringify({ at: Date.parse('2025-12-01T00:00:00Z'), ...RANGE, doc: {}, decisions: null }));
    await app.start(null);
    expect(held.has(KEY)).toBe(false);
    vi.unstubAllGlobals();
  });
});

describe('the released calendars kept on the phone', () => {
  const kept = (at: Date) => `${at.getTime()} {"zone":"UTC","read":{}}`;
  const KEY = 'tasks-mobile.worktime-calendars';
  function withPrefs(value: string): { held: Map<string, string>; prefs: AppDeps['prefs'] } {
    const held = new Map([[KEY, value]]);
    return { held, prefs: { get: (k) => held.get(k) ?? null, set: (k, v) => void held.set(k, v) } };
  }

  it('go at a start after 14 days, also when the day is never opened', async () => {
    const d = deps(new FakeSource());
    const young = withPrefs(kept(new Date(d.now().getTime() - 13 * 86_400_000)));
    await new App({ ...d, prefs: young.prefs }).start(null);
    expect(young.held.get(KEY)).not.toBe('');
    const old = withPrefs(kept(new Date(d.now().getTime() - 15 * 86_400_000)));
    await new App({ ...deps(new FakeSource()), prefs: old.prefs }).start(null);
    expect(old.held.get(KEY)).toBe('');
  });

  it('go when the phone is disconnected here, and when the PC took the pairing back', async () => {
    const here = deps(new FakeSource());
    const mine = withPrefs(kept(here.now()));
    const app = new App({ ...here, prefs: mine.prefs });
    await app.start(null);
    expect(mine.held.get(KEY)).not.toBe('');
    await app.forget();
    expect(mine.held.get(KEY)).toBe('');

    // Taken back while the page is open, and before a start (the device key is refused, or gone).
    const device = fakeDevice(true);
    const dead = new Set<string | null>();
    const fake = new FakeSource();
    const there = deps(fake, { fake: false, device, source: sourceFor(fake, dead) });
    const lost = withPrefs(kept(there.now()));
    const open = new App({ ...there, prefs: lost.prefs });
    await open.start(null);
    expect(lost.held.get(KEY)).not.toBe('');
    dead.add(String(device.logins).padStart(64, '0'));
    device.revoked = true;
    await open.refresh();
    expect(open.screen).toBe('pair');
    expect(lost.held.get(KEY)).toBe('');

    const never = withPrefs(kept(there.now()));
    await new App({ ...deps(new FakeSource(), { fake: false, device: fakeDevice(false) }), prefs: never.prefs }).start(null);
    expect(never.held.get(KEY)).toBe('');
  });

  it('an answer under way while the phone is disconnected is given to no view', async () => {
    const fake = new FakeSource();
    let answer = (_doc: unknown): void => {};
    fake.released = () => new Promise((resolve) => (answer = resolve));
    const app = new App(deps(fake));
    await app.start(null);
    const read = app.released('').then(
      () => 'given',
      () => 'refused',
    );
    await app.forget();
    answer({});
    expect(await read).toBe('refused');
  });
});
