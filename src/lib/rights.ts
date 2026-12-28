// The levels of what a phone may do (MOB-03): read, create (a task, an answer to a question), change (a status,
// finishing) and trigger (a run of something; never offered by this page). The hub is where they are enforced, per
// device and tells the page the level it has now (`/api/tasks/device`); the page then offers only that. It is not a
// protection: the hub judges every request at the level the device has at that moment.

import type { Op } from './types';

export type Right = 'read' | 'create' | 'change' | 'trigger';

/** What a newly paired phone may do: read, create and change (decided 2026-11-08); triggering stays off. */
export const DEFAULT_RIGHTS: ReadonlySet<Right> = new Set<Right>(['read', 'create', 'change']);

/** The right an operation needs. */
export function rightFor(op: Op): Right {
  switch (op.op) {
    case 'new':
    case 'answer':
    case 'contact_new':
    case 'entry_add':
    case 'time_add':
      return 'create';
    case 'set':
    case 'done':
    case 'node_set':
    case 'meeting_capture':
    case 'meeting_attend':
    case 'contact_set':
    case 'entry_set':
    case 'decision_answer':
    case 'time_set':
      return 'change';
  }
}

/** The levels in their order: each holds the ones before it. */
export const LEVELS: readonly Right[] = ['read', 'create', 'change', 'trigger'];

/** What a device at `level` may do: that level and every one below it. */
export function rightsOf(level: Right): ReadonlySet<Right> {
  return new Set(LEVELS.slice(0, LEVELS.indexOf(level) + 1));
}

export function allows(rights: ReadonlySet<Right>, op: Op): boolean {
  return rights.has('read') && rights.has(rightFor(op));
}
