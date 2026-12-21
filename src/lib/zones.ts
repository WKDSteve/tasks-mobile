// Time zones of meetings: the engine hands `tz` on as written and reckons no zone; the page shows a meeting in the time
// of the phone with the original time beside it ("14:00 (08:00 New York)"). The reckoning itself is `appkit-ui/zones`
// (the same for tasks-desktop); here only what reads it onto a meeting of the phone. A zone this browser does not know
// is named as written and not reckoned.

import { knownZone, localWall, zoneName } from 'appkit-ui/zones';
import type { MeetingBrief } from './types';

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
