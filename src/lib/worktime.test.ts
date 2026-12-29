import { describe, expect, it } from 'vitest';
import { restore, WriteQueue, type Pending, type QueueOp } from './queue';
import { DEFAULT_RIGHTS, allows, rightsOf } from './rights';
import { beginOp, clockOf, coveredText, endAt, endOp, firstArea, keptEntries, lengthText, readKept, workDay, workEntries } from './worktime';
import { WORKTIME_TEXTS } from './worktimeTexts';

const DAY = '2026-12-28';
const shown = new Set(['garden', 'kitchen']);
const entry = (over: Record<string, unknown> = {}) => ({ id: `garden/${DAY}#1`, area: 'garden', date: DAY, start: '08:00', end: '09:30', etag: 'w1', ...over });
const waiting = (op: QueueOp, state: Pending['state'] = 'waiting', clientOpId = 'aaaaaaaa-1'): Pending => ({ clientOpId, op, scope: 'garden', label: 'garden', queuedAt: '2026-12-28T08:00:00.000Z', state });

describe('the entries of a day', () => {
  it('are read field by field, only of the shown areas and the day asked for', () => {
    const read = (e: unknown) => workEntries({ items: [e] }, shown, DAY);
    expect(read(entry({ title: 'a case' }))).toEqual([{ id: `garden/${DAY}#1`, area: 'garden', start: '08:00', end: '09:30', etag: 'w1' }]);
    expect(read(entry({ open: true, end: undefined }))![0]!.end).toBeNull();
    expect(read(entry({ end: '24:00' }))![0]!.end).toBe('24:00');
    for (const bad of [{ area: 'secret', id: `secret/${DAY}#1` }, { id: `kitchen/${DAY}#1` }, { id: `garden/${DAY}#x` }, { id: `garden/STUDY/${DAY}#1` }, { date: '2026-12-27' }, { start: '8:00' }, { start: '24:00' }, { end: undefined }, { end: '25:00' }, { etag: '' }, { etag: 1 }])
      expect(read(entry(bad)), JSON.stringify(bad)).toEqual([]);
    expect(workEntries({}, shown, DAY)).toBeNull();
    expect(workEntries(null, shown, DAY)).toBeNull();
    expect(workEntries({ items: [entry(), entry()] }, shown, DAY)).toHaveLength(1);
  });

  it('come back from the phone as they were kept, of that day and the areas shown now only', () => {
    const entries = workEntries({ items: [entry(), entry({ id: `kitchen/${DAY}#1`, area: 'kitchen', open: true, end: undefined })] }, shown, DAY)!;
    const kept = keptEntries(entries, DAY, []);
    expect(readKept(kept, shown, DAY, [])).toEqual(entries);
    expect(readKept(kept, new Set(['garden']), DAY, [])).toHaveLength(1);
    expect(readKept(kept, shown, '2026-12-29', [])).toBeNull();
    expect(readKept(keptEntries([], DAY, []), shown, DAY, [])).toEqual([]);
    expect(readKept('{', shown, DAY, [])).toBeNull();
    expect(readKept(null, shown, DAY, [])).toBeNull();
    // a press that waited beside it has arrived since: that day is over
    const beside = keptEntries(entries, DAY, ['aaaaaaaa-1']);
    expect(readKept(beside, shown, DAY, ['aaaaaaaa-1', 'aaaaaaaa-2'])).toEqual(entries);
    expect(readKept(beside, shown, DAY, ['aaaaaaaa-2'])).toBeNull();
  });
});

describe('the day with what waits', () => {
  const runs = workEntries({ items: [entry({ open: true, end: undefined })] }, shown, DAY)!;

  it('names the entry that runs, the one begun last', () => {
    expect(workDay(runs, [], DAY).running).toMatchObject({ start: '08:00', waits: false, clientOpId: null, entry: { etag: 'w1' } });
    const two = [...runs, { ...runs[0]!, id: `garden/${DAY}#2`, start: '10:00' }];
    expect(workDay(two, [], DAY).running?.start).toBe('10:00');
    expect(workDay([], [], DAY)).toEqual({ rows: [], running: null, unclear: false, stuck: false });
  });

  it('runs from a beginning that waits, and no more once its end waits', () => {
    const begun = waiting(beginOp('garden', DAY, '11:00'));
    expect(workDay([], [begun], DAY).running).toMatchObject({ start: '11:00', waits: true, clientOpId: 'aaaaaaaa-1', entry: null });
    expect(workDay([], [begun], '2026-12-29').running).toBeNull();
    const ended = workDay(runs, [waiting(endOp(runs[0]!, '12:15'))], DAY);
    expect(ended.running).toBeNull();
    expect(ended.rows).toMatchObject([{ start: '08:00', end: '12:15', waits: true }]);
  });

  it('counts nothing as done that the hub did not take, and offers no second beginning while one is unclear', () => {
    const lost = workDay([], [waiting(beginOp('garden', DAY, '11:00'), 'unknown')], DAY);
    expect(lost).toMatchObject({ running: null, unclear: true, stuck: true });
    const conflict = workDay(runs, [waiting(endOp(runs[0]!, '12:15'), 'conflict')], DAY);
    expect(conflict).toMatchObject({ running: { start: '08:00' }, unclear: false, stuck: true });
  });
});

describe('the times', () => {
  it('are the minutes of the phone, and an end stands after its beginning', () => {
    expect(clockOf(new Date(2026, 11, 28, 7, 5))).toBe('07:05');
    expect(endAt('08:00', '08:00')).toBeNull();
    expect(endAt('08:00', '07:59')).toBeNull();
    expect(endAt('08:00', '08:01')).toBe('08:01');
    expect(lengthText('08:00', '09:05')).toBe('1:05');
    expect(lengthText('23:00', '24:00')).toBe('1:00');
    expect(lengthText('23:00', '00:00')).toBe('1:00');
    expect(lengthText('09:00', '08:00')).toBe('0:00');
  });

  it('add up over the day, a shared time once, a running one up to now', () => {
    expect(coveredText([], '12:00')).toBe('0:00');
    expect(coveredText([{ start: '08:00', end: '09:30' }, { start: '10:00', end: null }], '12:00')).toBe('3:30');
    // one within another, and one that begins before another ends
    expect(coveredText([{ start: '10:00', end: '11:00' }, { start: '08:00', end: '12:00' }, { start: '11:30', end: '12:30' }], '13:00')).toBe('4:30');
    expect(coveredText([{ start: '23:00', end: '24:00' }], '23:10')).toBe('1:00');
  });

  it('go to the area used before, the only one or the one named for it, never to a guess', () => {
    expect(firstArea(['a', 'b'], 'b')).toBe('b');
    expect(firstArea(['a', 'b'], 'gone')).toBe('');
    expect(firstArea(['a'], null)).toBe('a');
    expect(firstArea(['a', 'Zeit'], null)).toBe('Zeit');
    expect(firstArea([], null)).toBe('');
  });
});

describe('a press in the queue', () => {
  const kept = (op: unknown, scope = 'garden') => ({ clientOpId: 'aaaaaaaa-1', scope, label: 'garden', queuedAt: '2026-12-28T08:00:00Z', state: 'waiting', op });
  const add = (rest: object, over: object = {}) => ({ op: 'time_add', area: 'garden', date: DAY, entry: { type: 'work', start: '08:00', ...rest }, ...over });
  const set = (over: object = {}) => ({ op: 'time_set', id: `garden/${DAY}#1`, patch: { end: '09:00' }, if_match: 'w1', ...over });

  it('is read back only as times of the work, in its own area', () => {
    for (const good of [add({ open: true }), add({ end: '24:00' }), set()]) expect(restore([kept(good)], shown), JSON.stringify(good)).toHaveLength(1);
    for (const bad of [
      add({}), add({ open: false }), add({ open: true, end: '09:00' }), add({ open: true, start: '24:00' }), add({ open: true, type: 'absence' }), add({ open: true }, { date: 'today' }), add({ open: true }, { area: 'kitchen' }), add({}, { entry: null }),
      set({ if_match: undefined }), set({ patch: {} }), set({ patch: null }), set({ patch: { end: '9' } }), set({ patch: { end: '09:00', title: 'x' } }), set({ id: `garden/STUDY/${DAY}#1` }), set({ id: `kitchen/${DAY}#1` }), set({ id: `garden/${DAY}` }),
    ])
      expect(restore([kept(bad)], shown), JSON.stringify(bad)).toHaveLength(0);
  });

  it('takes the end into a beginning that waits, and into nothing else', async () => {
    let saved: unknown[] = [];
    let n = 0;
    const queue = new WriteQueue({ load: async () => null, save: async (v) => void (saved = structuredClone(v)), clear: async () => {} }, () => `aaaaaaaa-${++n}`, () => new Date(0));
    const item = await queue.add(beginOp('garden', DAY, '08:00'), 'garden', 'garden');
    expect(await queue.endWork('aaaaaaaa-9', '09:00')).toBe(false);
    item.state = 'unknown';
    expect(await queue.endWork(item.clientOpId, '09:00')).toBe(false);
    item.state = 'waiting';
    expect(await queue.endWork(item.clientOpId, '09:00')).toBe(true);
    expect(saved).toMatchObject([{ op: { entry: { type: 'work', start: '08:00', end: '09:00' } } }]);
    expect(restore(saved, shown)).toHaveLength(1);
    // ended already: a second press does not move the end
    expect(await queue.endWork(item.clientOpId, '10:00')).toBe(false);
  });

  it('needs the levels the hub asks for', () => {
    const begin = beginOp('garden', DAY, '08:00');
    const end = endOp({ id: `garden/${DAY}#1`, area: 'garden', start: '08:00', end: null, etag: 'w1' }, '09:00');
    expect([allows(rightsOf('read'), begin), allows(rightsOf('create'), begin), allows(rightsOf('create'), end), allows(DEFAULT_RIGHTS, end)]).toEqual([false, true, false, true]);
  });
});

it('has every text in both languages, with the same parameters', () => {
  const names = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
  for (const [key, text] of Object.entries(WORKTIME_TEXTS.de)) expect(names(WORKTIME_TEXTS.en[key as keyof typeof WORKTIME_TEXTS.en]), key).toEqual(names(text));
});
