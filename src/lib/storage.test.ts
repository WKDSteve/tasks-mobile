import { describe, expect, it } from 'vitest';
import { restoreView } from './storage';

describe('the kept view (MSEC-13)', () => {
  const view = {
    rev: 'r1',
    areas: [
      { name: 'garden', dataClass: 'public' },
      { name: 'secret', dataClass: 'private' },
    ],
    tasks: [
      { id: 'garden/a', area: 'garden', title: 'A', status: 'open', prio: 1, due: null, remind: null, openQuestions: 0, etag: 'e1' },
      { id: 'secret/b', area: 'secret', title: 'B', status: 'open', openQuestions: 0 },
      { id: 'garden/../x', area: 'garden', title: 'C' },
    ],
    hiddenAreas: 1,
  };

  it('takes back only areas that may stay on the phone, and their good tasks', () => {
    const kept = restoreView({ at: '2026-01-01T00:00:00Z', view });
    expect(kept?.view.areas.map((a) => a.name)).toEqual(['garden']);
    expect(kept?.view.tasks.map((t) => t.id)).toEqual(['garden/a']);
  });

  it('takes back the plans a task plays into and the plans, only of areas that may stay on the phone', () => {
    const kept = restoreView({
      at: '2026-01-01T00:00:00Z',
      view: {
        ...view,
        tasks: [{ ...view.tasks[0], touches: ['garden/p', 'secret/hidden', 'garden/../x'] }],
        plans: [{ id: 'garden/p', title: 'Garten' }, { id: 'secret/hidden', title: 'SECRET' }, { id: 'garden/q', title: 3 }],
      },
    });
    expect(kept?.view.tasks[0]?.touches).toEqual(['garden/p']);
    expect(kept?.view.plans).toEqual([{ id: 'garden/p', title: 'Garten' }]);
    expect(JSON.stringify(kept)).not.toContain('secret/hidden');
  });

  it('takes back that a task is an acceptance list, so the list hides it offline too', () => {
    const kept = restoreView({
      at: '2026-01-01T00:00:00Z',
      view: { ...view, tasks: [{ ...view.tasks[0], acceptanceList: true }, { ...view.tasks[0], id: 'garden/c', acceptanceList: 'yes' }] },
    });
    expect(kept?.view.tasks.map((t) => [t.id, t.acceptanceList])).toEqual([
      ['garden/a', true],
      ['garden/c', undefined],
    ]);
  });

  it('takes back the days made, changed and started of a task, only when they are days', () => {
    const kept = restoreView({
      at: '2026-01-01T00:00:00Z',
      view: { ...view, tasks: [{ ...view.tasks[0], created: '2026-12-01', updated: '2026-12-05', start: 'soon' }] },
    });
    expect(kept?.view.tasks[0]).toMatchObject({ created: '2026-12-01', updated: '2026-12-05' });
    expect(kept?.view.tasks[0]).not.toHaveProperty('start');
  });

  it('takes back counts and picks only as the parser would, and nothing of a hidden area', () => {
    const kept = restoreView({
      at: '2026-01-01T00:00:00Z',
      view: {
        ...view,
        counts: { open: 3, doing: -1, parked: 1.5, nonsense: 4 },
        next: [
          { id: 'secret/b', area: 'secret', title: 'B' },
          { id: 'garden/a', area: 'secret', title: 'claims another area' },
          { id: 'garden/a', area: 'garden', title: 'A', status: 'open', prio: 1 },
        ],
      },
    });
    expect(kept?.view.counts).toEqual({ open: 3 });
    expect(kept?.view.next).toEqual([{ id: 'garden/a', area: 'garden', title: 'A', status: 'open', prio: 1 }]);
  });

  it('a copy kept before counts and picks existed shows none of them', () => {
    const kept = restoreView({ at: '2026-01-01T00:00:00Z', view });
    expect(kept?.view.counts).toEqual({});
    expect(kept?.view.next).toEqual([]);
  });

  it('is a miss for anything else', () => {
    expect(restoreView(null)).toBeNull();
    expect(restoreView({ view })).toBeNull();
    expect(restoreView({ at: 'x', view: { ...view, tasks: 'no' } })).toBeNull();
  });
});

describe('a kept view of an export file', () => {
  it('keeps that it came from a file, and nothing else in its place', () => {
    const view = { rev: 'r', tasks: [], areas: [], hiddenAreas: 0, counts: {}, next: [] };
    expect(restoreView({ at: '2026-01-01T00:00:00Z', view, from: 'file' })?.from).toBe('file');
    expect(restoreView({ at: '2026-01-01T00:00:00Z', view, from: 'hub' })?.from).toBeUndefined();
    expect(restoreView({ at: '2026-01-01T00:00:00Z', view })?.from).toBeUndefined();
  });
});
