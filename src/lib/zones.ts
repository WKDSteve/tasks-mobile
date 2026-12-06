// Time zones of meetings: the engine hands `tz` on as written and reckons no zone; the page shows a meeting in the time
// of the phone with the original time beside it ("14:00 (08:00 New York)"), as the page of tasks-desktop does
// (`ui/src/lib/zones.ts` there, the same reckoning). It is `Intl.DateTimeFormat` (Baseline widely available; `Temporal`
// is not yet): a wall time of a zone is turned into an instant as `Temporal`'s `disambiguation: 'compatible'` does: a
// time the clock skipped (spring forward) is read with the offset before the change, so it comes out later; a time the
// clock repeated (fall back) is the earlier one. A zone this browser does not know is named as written and not reckoned.

import { wallMinutes } from './dayGrid';
import type { MeetingBrief } from './types';

const DAY_MS = 24 * 60 * 60 * 1000;

/** The formatter of the wall time of a zone, made once per zone, or null for a zone this browser does not know. */
const formatters = new Map<string, Intl.DateTimeFormat | null>();
function formatterOf(tz: string): Intl.DateTimeFormat | null {
  let format = formatters.get(tz);
  if (format === undefined) {
    try {
      format = new Intl.DateTimeFormat('en-CA', {
        timeZone: tz,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      });
    } catch {
      format = null;
    }
    // the zones come from the hub, a page of at most 100 meetings: the store stays small anyway
    if (formatters.size > 200) formatters.clear();
    formatters.set(tz, format);
  }
  return format;
}

/** The wall time `YYYY-MM-DDTHH:MM` of the instant `ms` in the zone `tz` (an IANA name), or in the phone's zone. */
export function wallTime(ms: number, tz?: string): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const format = tz ? formatterOf(tz) : null;
  if (format) {
    const parts = format.formatToParts(new Date(ms));
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
    return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`;
  }
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Whether this browser knows the zone `tz` (an IANA name). */
export function knownZone(tz: string | null | undefined): tz is string {
  return !!tz && formatterOf(tz) !== null;
}

/** The offset of `tz` (or the phone's zone) at the instant `ms`, in minutes: wall time minus UTC. */
function offsetAt(ms: number, tz?: string): number {
  return wallMinutes(wallTime(ms, tz)) - Math.floor(ms / 60000);
}

/**
 * The instant (ms since the epoch) of the wall time `at` (`YYYY-MM-DDTHH:MM`) in the zone `tz`, or in the phone's zone
 * without one; NaN for a time that is no wall time. A skipped time is read with the offset before the change (it comes
 * out later), a repeated time is the earlier of the two.
 */
export function instantOf(at: string, tz?: string): number {
  const wall = wallMinutes(at);
  if (Number.isNaN(wall)) return Number.NaN;
  const t = wall * 60000;
  const before = offsetAt(t - DAY_MS, tz);
  const after = offsetAt(t + DAY_MS, tz);
  const want = at.length >= 16 ? at.slice(0, 16) : `${at}T00:00`;
  const fits = [...new Set([before, after])]
    .map((o) => t - o * 60000)
    .filter((ms) => wallTime(ms, tz) === want)
    .sort((a, b) => a - b);
  return fits[0] ?? t - before * 60000;
}

/** The wall time `at` of the zone `tz` as wall time of `local` (the phone's zone without it); unknown: as it is. */
export function localWall(at: string, tz: string | null, local?: string): string {
  if (!knownZone(tz) || at.length < 16) return at;
  const ms = instantOf(at, tz);
  return Number.isNaN(ms) ? at : wallTime(ms, local);
}

/** The place a zone is named after: `America/New_York` is "New York", `UTC` stays. */
export function zoneName(tz: string): string {
  return (tz.split('/').pop() ?? tz).replaceAll('_', ' ');
}

/**
 * A meeting with its beginning and end in the phone's time (`local`; the phone's own zone without it): what the list,
 * the grid of the day and the meeting show. `zoned` keeps the beginning as written. An all-day meeting, one without a
 * zone, one in a zone this browser does not know, or one whose zone gives the same wall time stays as it is.
 */
export function localized(m: MeetingBrief, local?: string): MeetingBrief {
  if (m.zoned || m.allDay || !m.startsAt || m.startsAt.length < 16 || !knownZone(m.tz)) return m;
  const starts = localWall(m.startsAt, m.tz, local);
  const ends = m.endsAt && m.endsAt.length >= 16 ? localWall(m.endsAt, m.tz, local) : m.endsAt;
  if (starts === m.startsAt && ends === m.endsAt) return m;
  return {
    ...m,
    date: starts.slice(0, 10),
    time: starts.slice(11, 16),
    end: ends && ends.length >= 16 ? ends.slice(11, 16) : m.end,
    startsAt: starts,
    endsAt: ends,
    zoned: { startsAt: m.startsAt, tz: m.tz },
  };
}

/**
 * What stands beside the phone's time: the original time and its place (`08:00 New York`, with the day when it is
 * another one), the zone as written when this browser does not know it (its time was not reckoned), or ''.
 */
export function originalTime(m: Pick<MeetingBrief, 'startsAt' | 'zoned' | 'tz' | 'allDay'>): string {
  if (m.zoned) {
    const day = m.zoned.startsAt.slice(0, 10) !== m.startsAt?.slice(0, 10) ? `${m.zoned.startsAt.slice(0, 10)} ` : '';
    return `${day}${m.zoned.startsAt.slice(11, 16)} ${zoneName(m.zoned.tz)}`;
  }
  if (m.tz && !m.allDay && !knownZone(m.tz)) return m.tz;
  return '';
}
