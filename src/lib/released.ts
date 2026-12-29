// The calendars of other programs the person released to paired phones on the PC (`GET /api/tasks/calendar_released`): of
// each its name, and of its events the day, the times, the title and an https link. Read only, and no notice for them:
// the program an event belongs to reminds of it. The last reading is kept on the phone and read back through the same
// checks as an answer of the hub. Loaded with the day of the meetings, not with the start of the page.

import { addDays } from './dayGrid';
import { freshAt } from './storage';

/** The days asked for, today included: the most the hub answers. */
export const RELEASED_DAYS = 14;
/** The most events of one answer the page takes, and the longest title or name. */
const MAX_EVENTS = 2000;
const MAX_TEXT = 300;

/** An event on one day (one over several days is one per day), in the form of the hub, so what is kept reads back. */
export interface ReleasedEvent {
  key: string;
  date: string;
  all_day: boolean;
  start: string | null;
  end: string | null;
  title: string;
  link: string | null;
}

export interface ReleasedSource {
  id: string;
  name: string;
  /** False: the PC could not read it just now. */
  ok: boolean;
  events: ReleasedEvent[];
}

export interface Released {
  kind: 'hub.calendar_released';
  from: string;
  to: string;
  sources: ReleasedSource[];
}

/** A reading, when it was made, and the time zone its times are in. */
export interface KeptReleased {
  at: number;
  zone: string;
  read: Released;
}

/** An event as a day shows it. */
export interface ForeignRow {
  id: string;
  /** The name of its calendar. */
  source: string;
  title: string;
  /** Minutes since midnight; null: all day. */
  top: number | null;
  /** When it is over, minutes since midnight; null without an end. */
  till: number | null;
  start: string | null;
  end: string | null;
  link: string | null;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const CLOCK = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const record = (v: unknown): Record<string, unknown> | null => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? (v as unknown[]) : []);
const words = (v: unknown): string => (typeof v === 'string' ? v.slice(0, MAX_TEXT) : '');
const isDay = (v: unknown): v is string => typeof v === 'string' && DAY.test(v);
const minutes = (clock: string): number => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3));

/** An https address without a user in it, as it is opened; null for anything else (a calendar comes from outside). */
export function safeLink(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.username === '' && url.password === '' ? url.href : null;
  } catch {
    return null;
  }
}

function eventOf(raw: unknown): ReleasedEvent | null {
  const e = record(raw);
  if (!e || typeof e['key'] !== 'string' || !isDay(e['date'])) return null;
  const all_day = e['all_day'] === true;
  const start = !all_day && typeof e['start'] === 'string' && CLOCK.test(e['start']) ? e['start'] : null;
  if (!all_day && start === null) return null;
  const until = e['end'];
  const end = start !== null && typeof until === 'string' && (CLOCK.test(until) || until === '24:00') && until > start ? until : null;
  return { key: e['key'], date: e['date'], all_day, start, end, title: words(e['title']), link: safeLink(e['link']) };
}

/** The answer of the hub, only what the page shows of it; null when it is no such answer. */
export function readReleased(value: unknown): Released | null {
  const doc = record(value);
  if (doc?.['kind'] !== 'hub.calendar_released' || !isDay(doc['from']) || !isDay(doc['to']) || !Array.isArray(doc['sources'])) return null;
  let left = MAX_EVENTS;
  const sources: ReleasedSource[] = [];
  for (const raw of doc['sources'] as unknown[]) {
    const s = record(raw);
    if (!s || typeof s['id'] !== 'string' || sources.some((other) => other.id === s['id'])) continue;
    const events = list(s['events'])
      .map(eventOf)
      .filter((e) => e !== null)
      .slice(0, left);
    left -= events.length;
    sources.push({ id: s['id'], name: words(s['name']), ok: s['ok'] === true, events });
  }
  return { kind: 'hub.calendar_released', from: doc['from'], to: doc['to'], sources };
}

/** What the hub is asked for on `day`. */
export function releasedQuery(day: string, zone: string): string {
  return new URLSearchParams({ from: day, to: addDays(day, RELEASED_DAYS - 1), tz: zone }).toString();
}

/** What is kept: the time of the reading first, so that the start of the page drops one too old without this module. */
export function keepText({ at, zone, read }: KeptReleased): string {
  return `${at} ${JSON.stringify({ zone, read })}`;
}

/** What was kept; null when it is too old, does not read back, or its times are those of another time zone. */
export function keptReleased(text: string | null, now: Date, zone: string): KeptReleased | null {
  const cut = text?.indexOf(' ') ?? -1;
  if (text === null || cut < 0) return null;
  const at = Number(text.slice(0, cut));
  if (!freshAt(at, now)) return null;
  try {
    const doc = record(JSON.parse(text.slice(cut + 1)));
    const read = readReleased(doc?.['read']);
    return read && doc?.['zone'] === zone ? { at, zone, read } : null;
  } catch {
    return null;
  }
}

/** Whether `day` lies in the days that were read. */
export const covers = (read: Released, day: string): boolean => read.from <= day && day <= read.to;

/** The events of `day`: the all-day ones first, then by their beginning. */
export function foreignRows(read: Released, day: string): ForeignRow[] {
  const rows = new Map<string, ForeignRow>();
  for (const source of read.sources) {
    for (const e of source.events) {
      if (e.date !== day) continue;
      const id = `${source.id}/${e.key}`;
      rows.set(id, { id, source: source.name, title: e.title, top: e.start === null ? null : minutes(e.start), till: e.end === null ? null : minutes(e.end), start: e.start, end: e.end, link: e.link });
    }
  }
  return [...rows.values()].sort((a, b) => (a.top ?? -1) - (b.top ?? -1) || a.title.localeCompare(b.title) || a.id.localeCompare(b.id));
}
