// The start page: which of its sections stand open (kept on the device), and what is due or to be decided.
import { dueTasks, type DueTask } from './today';
import type { TaskBrief } from './types';

export const LIST_FOLDS_PREF = 'tasks-mobile.list-folds';
export const FOLDS_PREF = 'tasks-mobile.home-folds';
export type SectionId = 'next' | 'meetings' | 'decide' | 'due' | 'remind' | 'learn' | 'counts';
const CLOSED: readonly SectionId[] = ['remind', 'learn', 'counts'];

/** What the person folded or opened; anything else in the kept text is dropped. */
export function readFolds(text: string | null): Partial<Record<string, boolean>> {
  try {
    const kept: unknown = JSON.parse(text ?? '{}');
    if (typeof kept !== 'object' || kept === null || Array.isArray(kept)) return {};
    return Object.fromEntries(Object.entries(kept).filter(([, v]) => typeof v === 'boolean'));
  } catch {
    return {};
  }
}

export const isOpen = (folds: Partial<Record<SectionId, boolean>>, id: SectionId): boolean => folds[id] ?? !CLOSED.includes(id);

/** Tasks that are due (`due:` has come) and tasks to be reminded of (`remind:` has come), the earliest first. */
export function dueAndReminders(tasks: readonly TaskBrief[], today: string): { due: DueTask[]; remind: DueTask[] } {
  return {
    due: dueTasks(tasks.map((t) => ({ ...t, remind: null })), today),
    remind: dueTasks(tasks.map((t) => ({ ...t, due: null })), today),
  };
}

/** The tasks that wait for the person: a decision, or an open question. */
export const toDecide = (tasks: readonly TaskBrief[]): TaskBrief[] => tasks.filter((t) => t.status === 'decision' || t.openQuestions > 0);

/** The tasks by priority, P1 first and those without one last; inside a group the engine's order stays. */
export function byPrio(tasks: readonly TaskBrief[]): { prio: number | null; tasks: TaskBrief[] }[] {
  const groups = new Map<number | null, TaskBrief[]>();
  for (const task of tasks) {
    const group = groups.get(task.prio);
    if (group) group.push(task);
    else groups.set(task.prio, [task]);
  }
  return [...groups].map(([prio, of]) => ({ prio, tasks: of })).sort((a, b) => (a.prio ?? Infinity) - (b.prio ?? Infinity));
}
