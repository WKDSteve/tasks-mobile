// The work time of today for "Work from now" and "End now": what the hub's `worktime` says of the day (the times of the
// work entries of the released areas, nothing else), and what this phone wrote that has not arrived yet. The page adds
// up only what it shows, the times of the listed entries; what counts as paid work is for the PC to say (MOB-05).

import { isAreaName } from './parse';
import type { Pending } from './queue';
import type { Op } from './types';

export interface WorkEntry {
  id: string;
  area: string;
  start: string;
  /** Null while it runs. */
  end: string | null;
  /** The version of its day: what "End now" is judged on (MOB-08). */
  etag: string;
}

/** A beginning or an end that this phone wrote, or one the hub has. */
export interface WorkRow {
  key: string;
  area: string;
  start: string;
  end: string | null;
  /** Something of it still waits for the PC. */
  waits: boolean;
}

/** The entry that runs now, and what its end is written to: the entry of the hub, or the beginning still in the queue. */
export type Running = WorkRow & { entry: WorkEntry | null; clientOpId: string | null };

export interface WorkDay {
  rows: WorkRow[];
  running: Running | null;
  /** A beginning whose answer was lost: it may stand on the PC, so no second one is offered. */
  unclear: boolean;
  /** A write of today that the hub did not take, or whose answer was lost: the person looks under "Waiting". */
  stuck: boolean;
}

const MAX_ENTRIES = 200;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isClock = (v: unknown): v is string => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const isEnd = (v: unknown): v is string => v === '24:00' || isClock(v);

/** The minute of the day of `HH:MM`; an end at `00:00` is the end of the day. */
function minuteOf(clock: string, end = false): number {
  const n = Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5));
  return end && n === 0 ? 24 * 60 : n;
}

/** The time on the phone's clock, as the engine writes it. */
export function clockOf(now: Date): string {
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

/** Hours and minutes between two times of one day, `1:05`; `0:00` when the end is not after the beginning. */
export function lengthText(start: string, end: string): string {
  return hours(Math.max(0, minuteOf(end, true) - minuteOf(start)));
}

const hours = (n: number): string => `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`;

/** The time the listed entries cover together, one that runs up to `now`; a time two of them share counts once. */
export function coveredText(rows: readonly Pick<WorkRow, 'start' | 'end'>[], now: string): string {
  let sum = 0;
  let reached = 0;
  for (const row of rows.toSorted((a, b) => a.start.localeCompare(b.start))) {
    const from = Math.max(reached, minuteOf(row.start));
    const to = row.end === null ? minuteOf(now) : minuteOf(row.end, true);
    if (to <= from) continue;
    sum += to - from;
    reached = to;
  }
  return hours(sum);
}

/**
 * The work entries of `day` out of the hub's answer, or of what was kept from it, field by field; only of the areas shown
 * (MOB-02). Null: no answer of that kind.
 */
export function workEntries(doc: unknown, shown: ReadonlySet<string>, day: string): WorkEntry[] | null {
  if (!isObj(doc) || !Array.isArray(doc['items'])) return null;
  const seen = new Set<string>();
  return doc['items'].slice(0, MAX_ENTRIES).flatMap((e): WorkEntry[] => {
    if (!isObj(e)) return [];
    const { id, area, date, start, end, open, etag } = e;
    if (!isAreaName(area) || !shown.has(area) || date !== day || !isClock(start)) return [];
    if (typeof id !== 'string' || !id.startsWith(`${area}/${day}#`) || !/^\d{1,6}$/.test(id.slice(area.length + day.length + 2)) || seen.has(id)) return [];
    if (typeof etag !== 'string' || etag === '' || etag.length > 200) return [];
    const runs = open === true;
    if (!runs && !isEnd(end)) return [];
    seen.add(id);
    return [{ id, area, start, end: runs ? null : (end as string), etag }];
  });
}

/** The presses of this phone that are still in its queue. */
export function pressesOf(queue: readonly Pending[]): string[] {
  return queue.filter((i) => i.op.op === 'time_add' || i.op.op === 'time_set').map((i) => i.clientOpId);
}

/**
 * What is kept on the phone for a start without the PC, read back through `workEntries` like an answer of the hub, with
 * the presses that waited beside it: once one of them has left the queue, the day kept is not the day any more.
 */
export function keptEntries(entries: readonly WorkEntry[], day: string, presses: readonly string[]): string {
  return JSON.stringify({ day, presses, items: entries.map((e) => ({ ...e, date: day, open: e.end === null })) });
}

/** What was kept of `day`, also that it had no entry; null when it is of another day, does not read back, or a press arrived since. */
export function readKept(text: string | null, shown: ReadonlySet<string>, day: string, presses: readonly string[]): WorkEntry[] | null {
  if (!text) return null;
  try {
    const doc = JSON.parse(text) as { day?: unknown; presses?: unknown } | null;
    const waited = Array.isArray(doc?.presses) ? doc.presses : [];
    return doc?.day === day && waited.every((id) => presses.includes(id as string)) ? workEntries(doc, shown, day) : null;
  } catch {
    return null;
  }
}

/** The day as it stands once everything that waits has arrived. */
export function workDay(entries: readonly WorkEntry[], queue: readonly Pending[], day: string): WorkDay {
  const rows: (WorkRow & Partial<Running>)[] = entries.map((e) => ({ key: e.id, area: e.area, start: e.start, end: e.end, waits: false, entry: e }));
  let unclear = false;
  let stuck = false;
  for (const { clientOpId, op, state } of queue) {
    const isAdd = op.op === 'time_add' && op.date === day;
    if (!isAdd && !(op.op === 'time_set' && op.id.includes(`/${day}#`))) continue;
    if (state !== 'waiting' && state !== 'sending') {
      stuck = true;
      unclear ||= isAdd && state === 'unknown';
    } else if (op.op === 'time_add') {
      rows.push({ key: clientOpId, area: op.area, start: op.entry.start, end: 'end' in op.entry ? op.entry.end : null, waits: true, clientOpId });
    } else if (op.op === 'time_set') {
      const row = rows.find((r) => r.key === op.id);
      if (row) Object.assign(row, { end: op.patch.end, waits: true });
    }
  }
  rows.sort((a, b) => a.start.localeCompare(b.start));
  const last = rows.findLast((r) => r.end === null);
  return { rows, running: last ? { ...last, entry: last.entry ?? null, clientOpId: last.clientOpId ?? null } : null, unclear, stuck };
}

/** The minute an end pressed now is set to; null while it is not after the beginning (an entry of no length is none). */
export function endAt(start: string, now: string): string | null {
  return minuteOf(now) > minuteOf(start) ? now : null;
}

/** "Work from now": open, at the time of the press. */
export function beginOp(area: string, date: string, start: string): Op {
  return { op: 'time_add', area, date, entry: { type: 'work', start, open: true } };
}

/** "End now" of an entry the hub has, on the version that was read. */
export function endOp(entry: WorkEntry, end: string): Op {
  return { op: 'time_set', id: entry.id, patch: { end }, if_match: entry.etag };
}

/** The area chosen before when it is shown, the only one, or an area `Zeit` or `Time` (as on the PC); else none. */
export function firstArea(names: readonly string[], before: string | null): string {
  if (before !== null && names.includes(before)) return before;
  return names.length === 1 ? names[0]! : (['Zeit', 'Time'].find((n) => names.includes(n)) ?? '');
}
