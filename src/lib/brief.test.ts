import { describe, expect, it } from 'vitest';
import { decisionsIn, readBrief, span, spanOk, stretchesIn } from './brief';

const HOUR = 3_600_000;
const at = (text: string): number => Date.parse(text);
const file = { name: '2026-03-04.md', text: '# R\n\ntz: +01:00\n\n## 22:00 bis 23:00\n\nZahlen: releases=1\n**One.**\n\n## 23:00 bis 00:00\nTwo.\n\n## Tag\nWhole day.\n' };

describe('the short report of the phone', () => {
  it('cuts the hours of a file to the span, newest first, without their figures, also over midnight', () => {
    const got = stretchesIn([file], at('2026-03-04T21:00:00Z'), at('2026-03-05T00:00:00Z'));
    expect(got.map((s) => s.text)).toEqual(['Two.', '**One.**']);
    expect(got[0]).toMatchObject({ from: at('2026-03-04T22:00:00Z'), to: at('2026-03-04T23:00:00Z') });
    expect(stretchesIn([file], at('2026-03-05T00:00:00Z'), at('2026-03-05T01:00:00Z'))).toEqual([]);
    expect(stretchesIn([{ name: 'Woche-2026-W10.md', text: '## 22:00 bis 23:00\nx' }], 0, at('2027-01-01T00:00:00Z'))).toEqual([]);
  });

  it('adds up the repos of an answer and takes nothing else for one', () => {
    const repo = { counts: { feat: 1, fix: 2, perf: 1, docs: 0, other: 3 } };
    expect(readBrief({ kind: 'hub.brief', repos: [repo, repo], tasks: { new: 2, done: 1 }, files: [file] })).toMatchObject({ commits: 14, feat: 2, fix: 4, tasks: { new: 2, done: 1 } });
    expect(readBrief({ kind: 'other' })).toBeNull();
  });

  it('takes the decisions of the span, with their task', () => {
    const doc = { kind: 'tasks.decisions', items: [{ id: 'a', title: 'A', by: 'chat', decided: '2026-03-04T10:00:00Z', task: 'x/y' }, { id: 'b', title: 'B', by: 'chat', decided: '2026-03-01T10:00:00Z' }] };
    expect(decisionsIn(doc, at('2026-03-04T00:00:00Z'), at('2026-03-05T00:00:00Z'))).toEqual([{ id: 'a', title: 'A', by: 'chat', at: at('2026-03-04T10:00:00Z'), task: 'x/y' }]);
  });

  it('keeps a span in order and no longer than the hub answers', () => {
    const now = at('2026-03-04T10:00:00Z');
    expect(span('4h', now)).toEqual({ from: now - 4 * HOUR, to: now });
    expect(span('today', now).to).toBe(now);
    expect([spanOk(1, 2), spanOk(2, 1), spanOk(0, 33 * 24 * HOUR)]).toEqual([true, false, false]);
  });
});
