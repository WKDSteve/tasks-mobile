import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { heldClaim, shownCounts, shownStatus } from './claims';
import { claimWords } from './claimWords';
import { taskBrief } from './parse';
import { restoreView } from './storage';
import { todayOf } from './today';
import type { TaskBrief } from './types';

const claim = { by: 'cdx', since: '2026-12-24T04:00:00Z', until: '2026-12-24T08:00:00Z', expired: false };
const task = (over: Record<string, unknown>): TaskBrief => taskBrief({ id: 'garden/a', area: 'garden', title: 'A', status: 'open', ...over })!;

describe('the status a claimed task shows', () => {
  beforeEach(() => void vi.useFakeTimers({ now: new Date('2026-12-24T05:00:00Z') }));
  afterEach(() => void vi.useRealTimers());

  it('is doing while the claim holds, and the status of the file stays what it is', () => {
    const held = task({ claim });
    expect(shownStatus(held)).toBe('doing');
    expect(held.status).toBe('open');
    expect(shownStatus(task({ status: 'blocked', claim }))).toBe('doing');
  });

  it('stays the one of the file for a claim that ran out, by the word of the engine or by the clock', () => {
    expect(shownStatus(task({ claim: { ...claim, expired: true } }))).toBe('open');
    expect(shownStatus(task({ claim: { ...claim, until: '2026-12-24T04:59:59Z' } }))).toBe('open');
  });

  it('stays decision, whoever holds it, and doing by hand without a claim', () => {
    expect(shownStatus(task({ status: 'decision', claim }))).toBe('decision');
    expect(shownStatus(task({ status: 'doing' }))).toBe('doing');
  });

  it('takes nothing of another shape for a claim', () => {
    for (const bad of [null, undefined, true, 'cdx', [], {}, { until: 'soon' }]) expect(heldClaim(bad)).toEqual({});
  });

  it('is counted as it is shown, over the counts of the engine', () => {
    const tasks = [task({ claim }), task({ status: 'decision', claim }), task({ status: 'doing', claim }), task({})];
    const counts = { open: 4, decision: 1, doing: 1 };
    expect(shownCounts(counts, tasks)).toEqual({ open: 3, decision: 1, doing: 2 });
    expect(counts).toEqual({ open: 4, decision: 1, doing: 1 });
    // The last open one: the row stays, with 0. A copy without counts gets none.
    expect(shownCounts({ open: 1 }, tasks)).toEqual({ open: 0, doing: 1 });
    expect(shownCounts({}, tasks)).toEqual({});
    const view = { rev: 'r', tasks, areas: [], hiddenAreas: 0, counts, next: [] };
    expect(todayOf(view, '2026-12-24').counts.find((c) => c.status === 'doing')?.n).toBe(2);
  });

  it('is kept in the copy on the phone only until the claim runs out', () => {
    const kept = { at: '2026-12-24T05:00:00Z', view: { rev: 'r', tasks: [task({ claim })], areas: [{ name: 'garden', dataClass: 'public' }], counts: { open: 1 } } };
    expect(shownStatus(restoreView(kept)!.view.tasks[0]!)).toBe('doing');
    vi.setSystemTime(new Date('2026-12-24T08:00:01Z'));
    expect(shownStatus(restoreView(kept)!.view.tasks[0]!)).toBe('open');
  });
});

describe('the words of a claim', () => {
  it('names who, the machine with its role, the place, where it runs, the chat and the end', () => {
    const words = claimWords({ ...claim, host: 'box1', role: 'private', where: { repo: 'shed', worktree: 'w1', branch: 'b1' }, on: 'box2', session: { title: 'Paint it' } }, 'en');
    expect(words.slice(0, 5)).toEqual(['cdx', 'box1 (private)', 'shed, w1, b1', 'runs on box2', 'chat Paint it']);
    expect(words[5]).toMatch(/^until \d/);
  });

  it('takes the place said by hand, leaves out what is not said, and never shows an address or the id of a chat', () => {
    expect(claimWords({ ...claim, role: 'workstation', where: { text: 'at the desk', repo: 'shed' } }, 'de').slice(0, 3)).toEqual(['cdx', 'Workstation', 'at the desk']);
    const said = claimWords({ ...claim, by: 7, role: 'root', where: 'x', ip: '192.0.2.10', session: { id: 'CHAT-ID' } }, 'en').join(' ');
    expect(said).toMatch(/^until /);
    expect(said).not.toMatch(/192|CHAT-ID|root/);
  });

  it('makes hidden characters visible', () => {
    expect(claimWords({ ...claim, by: `a${String.fromCodePoint(0x202e)}b` }, 'en')[0]).not.toContain(String.fromCodePoint(0x202e));
  });
});
