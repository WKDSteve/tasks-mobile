import { describe, expect, it } from 'vitest';
import { decisions } from './decisions';
import { isDecisionId } from './parse';
import { restore } from './queue';
import { rightFor } from './rights';

const one = (over: Record<string, unknown> = {}) => ({
  id: 'a/dec/2026-12-20_x',
  area: 'a',
  title: 'T',
  question: 'Q',
  why: 'W',
  weight: 'normal',
  status: 'open',
  etag: 'e',
  options: [{ n: 1, text: 'x', ai: true, chosen: false }],
  ...over,
});
const doc = (...items: unknown[]) => ({ kind: 'tasks.decisions', items });
const shown = new Set(['a']);

describe('decisions', () => {
  it('takes the important ones first, then the oldest', () => {
    const got = decisions(
      doc(
        one({ id: 'a/dec/new', decided: '2026-12-21' }),
        one({ id: 'a/dec/old', decided: '2026-12-01' }),
        one({ id: 'a/dec/big', decided: '2026-12-25', weight: 'important' }),
      ),
      shown,
    );
    expect(got?.items.map((d) => d.id)).toEqual(['a/dec/big', 'a/dec/old', 'a/dec/new']);
  });

  it('shows nothing of an area that is not shown, and nothing that cannot be answered', () => {
    const got = decisions(
      doc(
        one({ id: 'b/dec/x', area: 'b' }),
        one({ id: 'b/dec/y' }),
        one({ id: 'a/dec/no-etag', etag: '' }),
        one({ id: 'a/dec/no-option', options: [] }),
        one({ id: 'a/not-a-decision' }),
        one({ task: 'b/t' }),
      ),
      shown,
    );
    expect(got?.items.map((d) => d.id)).toEqual(['a/dec/2026-12-20_x']);
    expect(got?.items[0]).not.toHaveProperty('task');
    expect(decisions({ kind: 'tasks.work_order', items: [] }, shown)).toBeNull();
  });

  it('knows its ids, and an answer needs the level change', () => {
    expect(isDecisionId('a/dec/x')).toBe(true);
    for (const bad of ['a/x', 'a/dec/..', 'a/dec/x/y', 'a/b/x', '/dec/x', 1]) expect(isDecisionId(bad)).toBe(false);
    expect(rightFor({ op: 'decision_answer', id: 'a/dec/x', choice: { ok: true } })).toBe('change');
  });
});

describe('a kept answer', () => {
  const kept = (over: Record<string, unknown>) => ({
    clientOpId: 'id-00000079',
    scope: 'a',
    label: 'T',
    state: 'waiting',
    queuedAt: '2026-12-20T10:00:00.000Z',
    op: { op: 'decision_answer', id: 'a/dec/x', choice: { option: 2 }, if_match: 'e', ...over },
  });

  it('is read back only as a picked or worded answer on a version', () => {
    expect(restore([kept({})], shown)).toHaveLength(1);
    expect(restore([kept({ choice: { other: 'words' } })], shown)).toHaveLength(1);
    for (const bad of [{ choice: { other: '  ' } }, { choice: { other: 'x'.repeat(2001) } }, { choice: { other: 1 } }, { choice: { other: 'x', ok: true } }, { choice: { option: 1, text: 'x' } }, { choice: { ok: false } }, { choice: null }, { if_match: undefined }, { id: 'a/x' }, { id: 'b/dec/x' }]) {
      expect(restore([kept(bad)], shown), JSON.stringify(bad)).toHaveLength(0);
    }
  });
});
