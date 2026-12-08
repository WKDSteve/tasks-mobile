// The task calendar of the phone: every task of the shown areas, open and finished, on the day of a date it carries
// (made, finished, due, start, changed, reminder), over a day, a week or a month, as a list per day. A reading view;
// the dates are the engine's (the snapshot for the open tasks, `tasks.finished` for the finished ones, MOB-05). This
// file only says which days a period has and on which of them each task stands, as `ui/src/lib/taskCalendar.ts` of
// tasks-desktop does (the same placing; the year and the range of one's own stay on the PC).
//
// Loaded with the view only, not with the start of the page (tools/check-bundle-size.mjs).

import { addDays } from './dayGrid';
import { isAreaName, isTaskId } from './parse';
import type { TaskBrief } from './types';
import { HubRefused } from './source';

export type DateField = 'created' | 'done' | 'due' | 'start' | 'updated' | 'remind';
export const DATE_FIELDS: readonly DateField[] = ['created', 'done', 'due', 'start', 'updated', 'remind'];

export type Span = 'day' | 'week' | 'month';
export const SPANS: readonly Span[] = ['day', 'week', 'month'];

/** A period: its first and last day, both included. */
export interface Period {
  from: string;
  to: string;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The day of a value (`YYYY-MM-DD`, or the day of a timestamp); none for anything else. */
function dayOf(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const day = value.slice(0, 10);
  return DAY.test(day) && !Number.isNaN(Date.parse(`${day}T00:00:00Z`)) ? day : undefined;
}

/** The Monday of the week of `day`. */
export function startOfWeek(day: string): string {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return addDays(day, -((weekday + 6) % 7));
}

/** The first day of the month `n` months after the month of `day`. */
export function addMonths(day: string, n: number): string {
  const d = new Date(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1 + n, 1));
  return d.toISOString().slice(0, 10);
}

/** The period of `span` around `anchor`. */
export function periodOf(span: Span, anchor: string): Period {
  switch (span) {
    case 'day':
      return { from: anchor, to: anchor };
    case 'week': {
      const from = startOfWeek(anchor);
      return { from, to: addDays(from, 6) };
    }
    case 'month':
      return { from: addMonths(anchor, 0), to: addDays(addMonths(anchor, 1), -1) };
  }
}

/** The anchor after a step forward (`1`) or back (`-1`). */
export function stepPeriod(span: Span, anchor: string, direction: 1 | -1): string {
  switch (span) {
    case 'day':
      return addDays(anchor, direction);
    case 'week':
      return addDays(anchor, 7 * direction);
    case 'month':
      return addMonths(anchor, direction);
  }
}

/** Every day of a period, in order. */
export function daysIn(period: Period): string[] {
  const out: string[] = [];
  for (let day = period.from; day <= period.to && out.length < 32; day = addDays(day, 1)) out.push(day);
  return out;
}

/** A finished task as `tasks.finished` gives it to the calendar (after `finishedPage` checked it). */
export interface FinishedEntry {
  id: string;
  area: string;
  title: string;
  prio: number | null;
  done?: string;
  created?: string;
  start?: string;
  due?: string;
  updated?: string;
  remind?: string;
}

/** A task as the calendar lists it: open (its entry of the snapshot) or finished. */
export interface CalendarItem {
  id: string;
  title: string;
  area: string;
  done: boolean;
  day: string;
  prio: number | null;
  /** The open task, to open it; finished ones are not in the snapshot. */
  task?: TaskBrief;
}

/** The day an open task stands on for `field`; none for `done` (an open task is not finished). */
export function openDay(task: TaskBrief, field: DateField): string | undefined {
  if (field === 'done') return undefined;
  return dayOf(task[field] ?? undefined);
}

/**
 * The fields a finished task carries: `created` and `done`; with the capability `finished_dates` also start, due,
 * changed and reminder.
 */
export function finishedFields(dated: boolean): ReadonlySet<DateField> {
  return new Set<DateField>(dated ? DATE_FIELDS : ['created', 'done']);
}

/**
 * The tasks on the days of `period` by `field`, by day (only days that have one). Inside a day: open before finished,
 * then the more urgent (prio), then the title. A task without the date is counted in `undated`, not listed.
 */
export function itemsByDay(
  open: readonly TaskBrief[],
  finished: readonly FinishedEntry[],
  field: DateField,
  period: Period,
  dated = false,
): { days: Map<string, CalendarItem[]>; undated: number } {
  const days = new Map<string, CalendarItem[]>();
  let undated = 0;
  const put = (item: CalendarItem): void => {
    if (item.day < period.from || item.day > period.to) return;
    const list = days.get(item.day);
    if (list) list.push(item);
    else days.set(item.day, [item]);
  };
  for (const task of open) {
    const day = openDay(task, field);
    if (day === undefined) undated += field === 'done' ? 0 : 1;
    else put({ id: task.id, title: task.title, area: task.area, done: false, day, prio: task.prio, task });
  }
  for (const entry of finished) {
    const day = dayOf(entry[field]);
    if (day === undefined) undated += finishedFields(dated).has(field) ? 1 : 0;
    else put({ id: entry.id, title: entry.title, area: entry.area, done: true, day, prio: entry.prio });
  }
  for (const list of days.values()) {
    list.sort((a, b) => Number(a.done) - Number(b.done) || (a.prio ?? 9) - (b.prio ?? 9) || a.title.localeCompare(b.title));
  }
  return { days, undated };
}

/** What the engine can tell of the finished tasks (capabilities of `hello`). */
export interface FinishedCaps {
  /** `finished_dates`: a finished task carries every date of the calendar. */
  dated: boolean;
  /** `finished_window`: the window can look at the day made. */
  window: boolean;
  /** `finished_window_dates`: the window can look at start, due, changed and reminder. */
  dates: boolean;
}

export function capsOf(capabilities: readonly string[] | null): FinishedCaps {
  const has = (c: string): boolean => capabilities?.includes(c) ?? false;
  return { dated: has('finished_dates'), window: has('finished_window'), dates: has('finished_window_dates') };
}

/** A question for `tasks.finished`: the days and which day they look at. */
export interface FinishedAsk {
  since?: string;
  until?: string;
  window?: Exclude<DateField, 'done'>;
}

/**
 * The question for `tasks.finished` that holds every finished task of `period` by `field`, or null when they carry no
 * such date. The same as the PC's (`finishedWindow` of tasks-desktop).
 */
export function finishedWindow(field: DateField, period: Period, caps: FinishedCaps): FinishedAsk | null {
  if (field === 'done') return { since: period.from, until: period.to };
  // Without the window by the day made: a task is finished on or after the day it was made, so those made in the
  // period are among the ones finished from its first day on.
  if (field === 'created') return caps.window ? { since: period.from, until: period.to, window: 'created' } : { since: period.from };
  if (!caps.dated) return null;
  return caps.dates ? { since: period.from, until: period.to, window: field } : {};
}

/** The query of a page of `ask`. */
export function finishedQuery(ask: FinishedAsk, offset: number, limit = PAGE): string {
  const q = new URLSearchParams();
  if (ask.since) q.set('since', ask.since);
  if (ask.until) q.set('until', ask.until);
  if (ask.window) q.set('window', ask.window);
  q.set('limit', String(limit));
  q.set('offset', String(offset));
  return q.toString();
}

export const PAGE = 100;
/** Pages read at most; beyond that the view says that it read only the newest. */
export const MAX_PAGES = 10;

/**
 * One page of `tasks.finished`, checked (MSEC-13): only tasks of the shown areas (`shown`, the areas of the snapshot,
 * all `public` or `internal`), only fields that hold what they should. Null when it is not that document.
 */
export function finishedPage(doc: unknown, shown: ReadonlySet<string>): { items: FinishedEntry[]; total: number; next: number | null; partial: boolean } | null {
  if (typeof doc !== 'object' || doc === null) return null;
  const d = doc as Record<string, unknown>;
  if (d['kind'] !== 'tasks.finished' || !Array.isArray(d['items'])) return null;
  const items: FinishedEntry[] = [];
  for (const raw of d['items']) {
    if (typeof raw !== 'object' || raw === null) continue;
    const v = raw as Record<string, unknown>;
    const { id, area, title } = v;
    if (!isTaskId(id) || !isAreaName(area) || !id.startsWith(`${area}/`) || !shown.has(area) || typeof title !== 'string') continue;
    const entry: FinishedEntry = { id, area, title: title.slice(0, 500), prio: Number.isInteger(v['prio']) ? (v['prio'] as number) : null };
    for (const key of DATE_FIELDS) {
      const day = dayOf(v[key]);
      if (day) entry[key] = day;
    }
    items.push(entry);
  }
  const total = Number.isInteger(d['total']) && (d['total'] as number) >= 0 ? (d['total'] as number) : items.length;
  const next = Number.isInteger(d['next_offset']) && (d['next_offset'] as number) > 0 ? (d['next_offset'] as number) : null;
  // The hub stopped its walk over the engine's pages early: older finished tasks are missing even from `total`.
  return { items, total, next, partial: d['partial'] === true };
}

/**
 * What the calendar read of the finished tasks: every entry, how many the engine counted in all, and whether the hub
 * said it read only the newest (`partial`).
 */
export interface FinishedRead {
  items: FinishedEntry[];
  total: number;
  partial: boolean;
}

/**
 * How long the calendar waits before it asks a busy hub again (`503 busy`, `Retry-After: 1`: the finished tasks moved
 * between the engine's pages three times in a row). Asked again once; a second busy is an error like any other.
 */
export const BUSY_WAIT_MS = 1000;

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** One read, asked once more after `BUSY_WAIT_MS` when the hub answers `503 busy`. */
async function readOnceMore(read: (query: string) => Promise<unknown>, query: string, wait: (ms: number) => Promise<void>): Promise<unknown> {
  try {
    return await read(query);
  } catch (error) {
    if (!(error instanceof HubRefused && error.status === 503 && error.code === 'busy')) throw error;
    await wait(BUSY_WAIT_MS);
    return read(query);
  }
}

/**
 * Read the finished tasks of `ask` page by page (at most `MAX_PAGES`). A refusal or a broken document of the first page
 * is thrown; one of a later page ends the reading with what was read (the view says it read only the newest).
 */
export async function readFinished(
  read: (query: string) => Promise<unknown>,
  ask: FinishedAsk,
  shown: ReadonlySet<string>,
  wait: (ms: number) => Promise<void> = pause,
): Promise<FinishedRead> {
  const items: FinishedEntry[] = [];
  const seen = new Set<string>();
  let total = 0;
  let partial = false;
  let offset: number | null = 0;
  for (let page = 0; page < MAX_PAGES && offset !== null; page += 1) {
    let doc: ReturnType<typeof finishedPage>;
    try {
      doc = finishedPage(await readOnceMore(read, finishedQuery(ask, offset), wait), shown);
      if (doc === null) throw new Error('not tasks.finished');
    } catch (error) {
      if (page === 0) throw error;
      break;
    }
    // A task finished between two reads moves the pages on: the one at the edge comes again. Taken once (the list is
    // keyed by id).
    for (const item of doc.items) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      items.push(item);
    }
    total = Math.max(doc.total, items.length);
    partial ||= doc.partial;
    offset = doc.next;
  }
  return { items, total, partial };
}

/** What the person chose in the calendar, kept while the page is open (the module lives as long as the page). */
export interface CalendarChoice {
  field: DateField;
  span: Span;
  anchor: string | null;
  finished: boolean;
}

export const choice: CalendarChoice = { field: 'due', span: 'week', anchor: null, finished: true };

/**
 * Which question of the finished tasks was asked last (a key), so a step within the same window does not read again.
 * A read that met a session the hub forgot is not kept as asked: the page opens a new session by itself
 * (`App.finished`), and the next run of the view asks that same question again. That must not hang on the view seeing
 * the connection leave `live` in between, which a quick new session does not always show.
 */
export class FinishedAsked {
  private key = '';

  /** Whether `key` is to be asked now; it is kept as asked then. */
  ask(key: string): boolean {
    if (key === this.key) return false;
    this.key = key;
    return true;
  }

  /** Whether `key` is still the question last asked (an answer to an older one is dropped). */
  current(key: string): boolean {
    return key === this.key;
  }

  /** Nothing is kept as asked (finished ones hidden, no window, offline). */
  forget(): void {
    this.key = '';
  }

  /** The read of `key` failed: false for an older question; a forgotten session is asked again on the next run. */
  failed(key: string, error: unknown): boolean {
    if (key !== this.key) return false;
    // By its name: importing `Unpaired` into this chunk would add an export to the start script, which holds the class.
    if (error instanceof Error && error.name === 'Unpaired') this.key = '';
    return true;
  }
}
