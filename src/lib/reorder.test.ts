import { describe, expect, it } from 'vitest';
import { moveOp, reordered, type ReorderOp } from './reorder';

const ids = ['a/x', 'a/y', 'a/z'];

describe('a move in the working order', () => {
  it('names the neighbour of the place, and nothing when the task stays', () => {
    expect(moveOp(ids, 'a/z', 0, 'a', 'e')).toEqual({ op: 'reorder', id: 'a/z', before: 'a/x', basis: 'work_order', area: 'a', if_match: 'e' });
    expect(moveOp(ids, 'a/x', 1, 'a', 'e')).toMatchObject({ after: 'a/y' });
    for (const to of [1, -1, 3]) expect(moveOp(ids, 'a/y', to, 'a', 'e')).toBeNull();
    expect(moveOp(ids, 'a/gone', 0, 'a', 'e')).toBeNull();
  });

  it('takes a way back only of the same task in the same area', () => {
    const op: ReorderOp = { op: 'reorder', id: 'a/z', before: 'a/x', basis: 'work_order', area: 'a', if_match: 'e' };
    const answer = (inverse: unknown) => reordered({ ok: true, results: [{ ok: true, writes: 2, inverse }] }, op);
    const back = { op: 'reorder', id: 'a/z', after: 'a/y', basis: 'work_order', area: 'a', if_match: 'f' };
    expect(answer(back)).toEqual({ ok: true, writes: 2, inverse: back });
    for (const bad of [{ ...back, op: 'set' }, { ...back, id: 'a/y' }, { ...back, area: 'b' }, { ...back, after: 'b/y' }, { ...back, if_match: '' }, null]) {
      expect(answer(bad)).toEqual({ ok: true, writes: 2, inverse: null });
    }
    expect(reordered({ ok: false, results: [{ ok: false, error: { code: 'conflict' } }] }, op)).toEqual({ ok: false, code: 'conflict' });
  });

  it('reads the reason of the engine, only for a task of the area', () => {
    const op: ReorderOp = { op: 'reorder', id: 'a/z', before: 'a/x', basis: 'work_order', area: 'a', if_match: 'e' };
    const no = (details: unknown) => reordered({ ok: false, results: [{ ok: false, error: { code: 'conflict', details } }] }, op);
    expect(no({ key: 'waits_for', task: 'a/y' })).toEqual({ ok: false, code: 'conflict', why: { rule: 'waits_for', task: 'a/y' } });
    expect(no({ key: 'before', task: 'a/y' })).toEqual({ ok: false, code: 'conflict', why: { rule: 'place', task: 'a/y' } });
    for (const bad of [{ key: 'group', task: 'a/y' }, { key: 'waits_for', task: 'b/y' }, { key: 'neighbours' }, null]) {
      expect(no(bad)).toEqual({ ok: false, code: 'conflict' });
    }
  });
});
