// Who works on a task now (`claim`, capability `claims`): the engine writes no status into the file for it. The rule is
// the engine's (`claims.shown_status` of tasks.nvim), the same as on the page of the PC: what the phone shows and counts
// as "doing" goes by it, what it writes stays the status of the file.

import type { Status, StatusCounts, TaskBrief } from './types';

/**
 * The claim of a task while it holds, to spread into its brief. The engine says `expired` for the time of its document;
 * a copy kept on the phone outlives that, so the end is compared with the clock too (the contract asks for it). The
 * rest of it is read where it is shown (`claimWords.ts`).
 */
export function heldClaim(value: unknown): Pick<TaskBrief, 'claim'> {
  const claim = value as TaskBrief['claim'] | null;
  return claim && !claim['expired'] && Date.parse(String(claim['until'])) > Date.now() ? { claim } : {};
}

/** The status a task shows: `doing` while it is claimed; a `decision` waits for an answer, whoever holds it. */
export function shownStatus(task: Pick<TaskBrief, 'status' | 'claim'>): Status | null {
  return task.claim && task.status !== 'decision' ? 'doing' : task.status;
}

/** The engine's counts (by the status of the files) as the tasks show it: a claimed task moves to `doing`. */
export function shownCounts(counts: StatusCounts, tasks: readonly TaskBrief[]): StatusCounts {
  const out = { ...counts };
  for (const task of tasks) {
    const from = task.status;
    const to = shownStatus(task);
    // A copy without counts shows none, never a guess.
    if (!from || !to || from === to || !out[from]) continue;
    out[from]--;
    out[to] = (out[to] ?? 0) + 1;
  }
  return out;
}
