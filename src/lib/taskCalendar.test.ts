import { describe, expect, it } from 'vitest';
import { HubRefused, Unpaired, Unreachable } from './source';
import {
  addMonths,
  BUSY_WAIT_MS,
  capsOf,
  daysIn,
  FinishedAsked,
  finishedPage,
  finishedQuery,
  finishedWindow,
  itemsByDay,
  MAX_PAGES,
  periodOf,
  readFinished,
  startOfWeek,
  stepPeriod,
  type FinishedEntry,
} from './taskCalendar';
import type { TaskBrief } from './types';

const task = (id: string, extra: Partial<TaskBrief> = {}): TaskBrief => ({
  id,
  area: id.split('/')[0]!,
  title: id,
  status: 'open',
  prio: null,
  due: null,
  remind: null,
  openQuestions: 0,
  etag: null,
  ...extra,
});

describe('the periods of the task calendar', () => {
  it('a week runs Monday to Sunday, a month from its first to its last day', () => {
    expect(startOfWeek('2026-12-07')).toBe('2026-12-07'); // a Monday
    expect(startOfWeek('2026-12-13')).toBe('2026-12-07'); // a Sunday
    expect(periodOf('week', '2026-12-10')).toEqual({ from: '2026-12-07', to: '2026-12-13' });
    expect(periodOf('month', '2026-02-14')).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    expect(periodOf('month', '2028-02-14')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
    expect(periodOf('day', '2026-12-07')).toEqual({ from: '2026-12-07', to: '2026-12-07' });
  });

  it('steps by a day, a week or a month, also over the end of a year', () => {
    expect(stepPeriod('day', '2026-12-31', 1)).toBe('2027-01-01');
    expect(stepPeriod('week', '2026-12-07', -1)).toBe('2026-11-30');
    expect(stepPeriod('month', '2026-01-31', -1)).toBe('2025-12-01');
    expect(addMonths('2026-12-15', 1)).toBe('2027-01-01');
  });

  it('lists every day of a period', () => {
    expect(daysIn({ from: '2026-12-30', to: '2027-01-02' })).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
  });
});

describe('placing the tasks on their days (the same as the PC)', () => {
  const week = periodOf('week', '2026-12-07');

  it('puts an open task on the day of the chosen field and counts those without it', () => {
    const open = [task('a/one', { due: '2026-12-08' }), task('a/two', { start: '2026-12-08' }), task('a/three', { due: '2027-01-01' })];
    const { days, undated } = itemsByDay(open, [], 'due', week);
    expect([...days.keys()]).toEqual(['2026-12-08']);
    expect(days.get('2026-12-08')!.map((i) => i.id)).toEqual(['a/one']);
    expect(undated).toBe(1); // a/two has no due day; a/three has one, outside the week
  });

  it('never puts an open task under "finished", and does not count it as undated there', () => {
    const { days, undated } = itemsByDay([task('a/one', { created: '2026-12-08' })], [], 'done', week);
    expect(days.size).toBe(0);
    expect(undated).toBe(0);
  });

  it('a day lists open before finished, then the more urgent, then by title', () => {
    const open = [task('a/zeta', { created: '2026-12-09', prio: 2 }), task('a/alpha', { created: '2026-12-09', prio: 2 }), task('a/low', { created: '2026-12-09' })];
    const finished: FinishedEntry[] = [{ id: 'a/first', area: 'a', title: 'a/first', prio: 1, created: '2026-12-09', done: '2026-12-10' }];
    const list = itemsByDay(open, finished, 'created', week).days.get('2026-12-09')!;
    expect(list.map((i) => [i.id, i.done])).toEqual([
      ['a/alpha', false],
      ['a/zeta', false],
      ['a/low', false],
      ['a/first', true],
    ]);
    expect(list[0]!.task?.id).toBe('a/alpha');
    expect(list[3]!.task).toBeUndefined();
  });

  it('counts a finished task without a start as undated only where the hub carries starts (finished_dates)', () => {
    const finished: FinishedEntry[] = [{ id: 'a/f', area: 'a', title: 'f', prio: null, done: '2026-12-08' }];
    expect(itemsByDay([], finished, 'start', week, false).undated).toBe(0);
    expect(itemsByDay([], finished, 'start', week, true).undated).toBe(1);
  });
});

describe('the question for the finished tasks', () => {
  const p = { from: '2026-12-01', to: '2026-12-31' };
  const none = capsOf(null);
  const all = capsOf(['finished_dates', 'finished_window', 'finished_window_dates']);

  it('asks as the PC does, by what the engine can tell', () => {
    expect(finishedWindow('done', p, none)).toEqual({ since: p.from, until: p.to });
    expect(finishedWindow('created', p, none)).toEqual({ since: p.from });
    expect(finishedWindow('created', p, all)).toEqual({ since: p.from, until: p.to, window: 'created' });
    expect(finishedWindow('due', p, none)).toBeNull();
    expect(finishedWindow('due', p, { dated: true, window: false, dates: false })).toEqual({});
    expect(finishedWindow('remind', p, all)).toEqual({ since: p.from, until: p.to, window: 'remind' });
  });

  it('writes the query of a page', () => {
    expect(finishedQuery({ since: '2026-12-01', until: '2026-12-31', window: 'due' }, 100)).toBe('since=2026-12-01&until=2026-12-31&window=due&limit=100&offset=100');
    expect(finishedQuery({}, 0)).toBe('limit=100&offset=0');
  });
});

describe('a page of the finished tasks (MSEC-13, MOB-02)', () => {
  const shown = new Set(['garden', 'kitchen']);

  it('keeps only tasks of the shown areas whose id starts with their area, and only real days', () => {
    const page = finishedPage(
      {
        kind: 'tasks.finished',
        items: [
          { id: 'garden/a', area: 'garden', title: 'A', done: '2026-12-01', created: '2026-11-30', due: 'soon', prio: 2, file: 'x' },
          { id: 'secret/b', area: 'secret', title: 'SECRET' },
          { id: 'secret/c', area: 'garden', title: 'claims garden' },
          { id: 'kitchen/../d', area: 'kitchen', title: 'D' },
          { id: 'kitchen/e', area: 'kitchen', title: 7 },
          'nonsense',
        ],
        total: 9,
        next_offset: 100,
      },
      shown,
    );
    expect(page?.items).toEqual([{ id: 'garden/a', area: 'garden', title: 'A', prio: 2, done: '2026-12-01', created: '2026-11-30' }]);
    expect(page?.total).toBe(9);
    expect(page?.next).toBe(100);
  });

  it('is no page when the hub sent another document', () => {
    expect(finishedPage({ kind: 'tasks.snapshot', items: [] }, shown)).toBeNull();
    expect(finishedPage(null, shown)).toBeNull();
  });

  it('reads page by page up to the last, and says how many there are in all', async () => {
    const asked: string[] = [];
    const read = async (q: string) => {
      asked.push(q);
      const offset = Number(new URLSearchParams(q).get('offset'));
      const item = { id: `garden/t${offset}`, area: 'garden', title: 't', done: '2026-12-01' };
      return { kind: 'tasks.finished', items: [item], total: 2, ...(offset === 0 ? { next_offset: 1 } : {}) };
    };
    const got = await readFinished(read, { since: '2026-12-01' }, shown);
    expect(got.items.map((i) => i.id)).toEqual(['garden/t0', 'garden/t1']);
    expect(got.total).toBe(2);
    expect(asked).toHaveLength(2);
  });

  it('takes a task that two pages both carry once (one finished between the reads moved the pages on)', async () => {
    const read = async (q: string) => {
      const offset = Number(new URLSearchParams(q).get('offset'));
      const items = offset === 0 ? [{ id: 'garden/a', area: 'garden', title: 'a' }, { id: 'garden/b', area: 'garden', title: 'b' }] : [{ id: 'garden/b', area: 'garden', title: 'b' }, { id: 'garden/c', area: 'garden', title: 'c' }];
      return { kind: 'tasks.finished', items, total: 3, ...(offset === 0 ? { next_offset: 2 } : {}) };
    };
    const got = await readFinished(read, {}, shown);
    expect(got.items.map((i) => i.id)).toEqual(['garden/a', 'garden/b', 'garden/c']);
    expect(got.total).toBe(3);
  });

  it('stops after the last page it may read; the total says there are more', async () => {
    let pages = 0;
    const read = async () => {
      pages += 1;
      return { kind: 'tasks.finished', items: [{ id: `garden/t${pages}`, area: 'garden', title: 't' }], total: 5000, next_offset: pages * 100 };
    };
    const got = await readFinished(read, {}, shown);
    expect(pages).toBe(MAX_PAGES);
    expect(got.total).toBe(5000);
  });

  it('a refusal of the first page reaches the view; one of a later page ends the reading', async () => {
    await expect(readFinished(() => Promise.reject(new HubRefused(403, 'not_for_devices', 'no')), {}, shown)).rejects.toBeInstanceOf(HubRefused);
    let calls = 0;
    const read = async () => {
      calls += 1;
      if (calls > 1) throw new Error('lost');
      return { kind: 'tasks.finished', items: [{ id: 'garden/a', area: 'garden', title: 'a' }], total: 3, next_offset: 1 };
    };
    const got = await readFinished(read, {}, shown);
    expect(got.items).toHaveLength(1);
    expect(got.total).toBe(3);
  });

  it('says when the hub stopped its walk early (partial): older finished tasks are missing', async () => {
    const page = (partial: boolean) => async () => ({ kind: 'tasks.finished', items: [{ id: 'garden/a', area: 'garden', title: 'a' }], total: 1, ...(partial ? { partial: true } : {}) });
    expect((await readFinished(page(true), {}, shown)).partial).toBe(true);
    expect((await readFinished(page(false), {}, shown)).partial).toBe(false);
    // Only a real true counts.
    expect(finishedPage({ kind: 'tasks.finished', items: [], partial: 'yes' }, shown)?.partial).toBe(false);
  });

  it('asks a busy hub (503 busy) once more after the wait, and a second busy reaches the view', async () => {
    const waited: number[] = [];
    const wait = async (ms: number) => {
      waited.push(ms);
    };
    let calls = 0;
    const once = async () => {
      calls += 1;
      if (calls === 1) throw new HubRefused(503, 'busy', 'the finished tasks moved while they were read');
      return { kind: 'tasks.finished', items: [{ id: 'garden/a', area: 'garden', title: 'a' }], total: 1 };
    };
    const got = await readFinished(once, {}, shown, wait);
    expect(got.items.map((i) => i.id)).toEqual(['garden/a']);
    expect(calls).toBe(2);
    expect(waited).toEqual([BUSY_WAIT_MS]);
    // Busy twice: the error of the first page reaches the view (`cal-finished-failed`).
    calls = 0;
    const always = async () => {
      calls += 1;
      throw new HubRefused(503, 'busy', 'busy');
    };
    await expect(readFinished(always, {}, shown, wait)).rejects.toBeInstanceOf(HubRefused);
    expect(calls).toBe(2);
    // Any other refusal is not asked again.
    calls = 0;
    const refused = async () => {
      calls += 1;
      throw new HubRefused(503, 'engine_unavailable', 'down');
    };
    await expect(readFinished(refused, {}, shown, wait)).rejects.toBeInstanceOf(HubRefused);
    expect(calls).toBe(1);
  });

  it('a first page that is not the document is an error, not an empty calendar', async () => {
    await expect(readFinished(async () => ({ kind: 'other' }), {}, shown)).rejects.toThrow();
  });
});

describe('FinishedAsked', () => {
  it('asks a question once, and again after it was forgotten', () => {
    const asked = new FinishedAsked();
    expect(asked.ask('a')).toBe(true);
    expect(asked.ask('a')).toBe(false);
    expect(asked.current('a')).toBe(true);
    asked.forget();
    expect(asked.ask('a')).toBe(true);
  });

  it('asks the same question again after its read met a session the hub forgot', () => {
    // The connection need not leave `live` in between: a quick new session does not always show it to the view.
    const asked = new FinishedAsked();
    asked.ask('a');
    expect(asked.failed('a', new Unpaired())).toBe(true);
    expect(asked.ask('a')).toBe(true);
  });

  it('keeps a question asked when its read failed for another reason, and drops the answer to an older one', () => {
    const asked = new FinishedAsked();
    asked.ask('a');
    expect(asked.failed('a', new Unreachable())).toBe(true);
    expect(asked.failed('a', new HubRefused(403, 'not_for_devices', 'no'))).toBe(true);
    expect(asked.ask('a')).toBe(false);
    asked.ask('b');
    expect(asked.current('a')).toBe(false);
    expect(asked.failed('a', new Unpaired())).toBe(false);
    expect(asked.ask('b')).toBe(false);
  });
});
