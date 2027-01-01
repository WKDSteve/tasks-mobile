// Moving a task in the working order of its area (`reorder` of `ops`, basis `work_order`): the operation the phone sends
// and what it reads of the answer. Whether a place is possible is the engine's to say. A move is sent at once and never
// kept in the queue: the version of the moved task (`if_match`) does not tell that the PC sorted the others anew, so the
// view reads the order again right before it sends, which only works while the PC is there.

import { isTaskId } from './parse';

export interface ReorderOp {
  op: 'reorder';
  id: string;
  before?: string;
  after?: string;
  basis: 'work_order';
  area: string;
  if_match: string;
}

/** More written files than this are named and confirmed first. */
export const CONFIRM_ABOVE = 5;

/** The move of `id` to the place `to` of the order `ids`; null when it stays where it is. */
export function moveOp(ids: readonly string[], id: string, to: number, area: string, etag: string): ReorderOp | null {
  const from = ids.indexOf(id);
  const neighbour = ids[to];
  if (from < 0 || neighbour === undefined || to === from) return null;
  return { op: 'reorder', id, ...(to < from ? { before: neighbour } : { after: neighbour }), basis: 'work_order', area, if_match: etag };
}

/** The rule that kept a task from a place, as the engine names it, and the task it is about. */
export interface Refused {
  rule: 'waits_for' | 'place';
  task: string;
}

export type Reordered = { ok: true; writes: number; inverse: ReorderOp | null } | { ok: false; code: string; why?: Refused };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The way back the hub names, only when it is a move of the same task in the same area. */
function inverseOf(v: unknown, of: ReorderOp): ReorderOp | null {
  if (!isObj(v) || v['op'] !== 'reorder' || v['id'] !== of.id || v['basis'] !== 'work_order' || v['area'] !== of.area) return null;
  const { before, after, if_match } = v;
  const near = (x: unknown): x is string => isTaskId(x) && x.startsWith(`${of.area}/`);
  if (typeof if_match !== 'string' || if_match === '' || (!near(before) && !near(after))) return null;
  return { op: 'reorder', id: of.id, ...(near(before) ? { before } : {}), ...(near(after) ? { after } : {}), basis: 'work_order', area: of.area, if_match };
}

/** The reason the hub passes on; null for one this page does not know or that names no task of the area. */
function whyOf(details: unknown, of: ReorderOp): Refused | null {
  if (!isObj(details)) return null;
  const { key, task } = details;
  const rule = key === 'waits_for' ? 'waits_for' : key === 'after' || key === 'before' ? 'place' : null;
  if (rule === null || !isTaskId(task) || !task.startsWith(`${of.area}/`)) return null;
  return { rule, task };
}

/** The answer of the hub to the move `of`. */
export function reordered(doc: unknown, of: ReorderOp): Reordered {
  if (!isObj(doc)) return { ok: false, code: 'shape' };
  const entry = Array.isArray(doc['results']) ? doc['results'][0] : undefined;
  if (doc['ok'] === true && isObj(entry) && entry['ok'] === true) {
    const writes = entry['writes'];
    return { ok: true, writes: typeof writes === 'number' && Number.isInteger(writes) && writes > 0 ? writes : 0, inverse: inverseOf(entry['inverse'], of) };
  }
  const error = isObj(entry) && isObj(entry['error']) ? entry['error'] : isObj(doc['error']) ? doc['error'] : {};
  const why = whyOf(error['details'], of);
  return { ok: false, code: typeof error['code'] === 'string' ? error['code'] : 'shape', ...(why ? { why } : {}) };
}
