import { describe, expect, it } from 'vitest';
import { byPrio, dueAndReminders, isOpen, readFolds, toDecide } from './home';
import type { TaskBrief } from './types';

const task = (id: string, over: Partial<TaskBrief> = {}): TaskBrief => ({
  id, area: 'garden', title: id, status: 'open', prio: null, due: null, remind: null, openQuestions: 0, etag: null, ...over,
});

describe('home', () => {
  it('keeps only true and false of the folded sections', () => {
    expect(readFolds(null)).toEqual({});
    expect(readFolds('{')).toEqual({});
    expect(readFolds('[true]')).toEqual({});
    expect(readFolds('{"next":false,"learn":"yes"}')).toEqual({ next: false });
  });

  it('opens what has to be done and folds the rest until the person says otherwise', () => {
    expect(isOpen({}, 'next')).toBe(true);
    expect(isOpen({}, 'learn')).toBe(false);
    expect(isOpen({ next: false, learn: true }, 'next')).toBe(false);
    expect(isOpen({ next: false, learn: true }, 'learn')).toBe(true);
  });

  it('tells due days from reminder days', () => {
    const tasks = [task('a', { due: '2026-01-02', remind: '2026-01-01' }), task('b', { remind: '2027-01-01' }), task('c', { due: '2026-01-01' })];
    const { due, remind } = dueAndReminders(tasks, '2026-06-01');
    expect(due.map((d) => d.task.id)).toEqual(['c', 'a']);
    expect(remind.map((d) => d.task.id)).toEqual(['a']);
  });

  it('groups by priority, those without one last, the order inside kept', () => {
    const tasks = [task('a'), task('b', { prio: 2 }), task('c', { prio: 1 }), task('d', { prio: 2 })];
    expect(byPrio(tasks).map((g) => [g.prio, g.tasks.map((t) => t.id)])).toEqual([[1, ['c']], [2, ['b', 'd']], [null, ['a']]]);
  });

  it('counts decisions and open questions as waiting for the person', () => {
    const tasks = [task('a', { status: 'decision' }), task('b', { openQuestions: 1 }), task('c')];
    expect(toDecide(tasks).map((t) => t.id)).toEqual(['a', 'b']);
  });
});
