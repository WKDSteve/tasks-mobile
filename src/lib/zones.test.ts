import { describe, expect, it } from 'vitest';
import { dayGrid } from './dayGrid';
import { localized, originalTime } from './zones';
import type { MeetingBrief } from './types';

// The zone of the phone is given in every test (`local`), never the zone of the machine that runs them.
const BERLIN = 'Europe/Berlin';
const NEW_YORK = 'America/New_York';

function meeting(startsAt: string, endsAt: string | null, tz: string | null, over: Partial<MeetingBrief> = {}): MeetingBrief {
  return {
    id: 'garden/call',
    area: 'garden',
    title: 'Call',
    status: 'planned',
    date: startsAt.slice(0, 10),
    time: startsAt.slice(11, 16) || null,
    end: endsAt ? endsAt.slice(11, 16) : null,
    allDay: startsAt.length < 16,
    startsAt,
    endsAt,
    tz,
    zoned: null,
    location: null,
    online: null,
    onlineService: null,
    icon: null,
    ...over,
  };
}

describe('meetings with a zone in the time of the phone', () => {
  it('shows the meeting in the phone time and the original time beside it, with its day when it is another one', () => {
    const m = localized(meeting('2026-03-10T08:00', '2026-03-10T09:30', NEW_YORK), BERLIN);
    expect([m.date, m.time, m.end, m.startsAt, m.endsAt]).toEqual(['2026-03-10', '13:00', '14:30', '2026-03-10T13:00', '2026-03-10T14:30']);
    expect(originalTime(m)).toBe('08:00 New York');
    // once is enough: a localized meeting holds the phone's time already
    expect(localized(m, BERLIN)).toBe(m);

    const late = localized(meeting('2026-12-07T07:00', null, 'Asia/Tokyo'), BERLIN);
    expect([late.date, late.time, late.endsAt]).toEqual(['2026-12-06', '23:00', null]);
    expect(originalTime(late)).toBe('2026-12-07 07:00 Tokyo');
  });

  it('names a zone it does not know as written and reckons nothing; no zone, the same time or all day stay as they are', () => {
    const mars = meeting('2026-12-07T10:00', null, 'Mars/Olympus_Mons');
    expect(localized(mars, BERLIN)).toBe(mars);
    expect(originalTime(mars)).toBe('Mars/Olympus_Mons');
    const plain = meeting('2026-12-07T10:00', null, null);
    expect(localized(plain, BERLIN)).toBe(plain);
    expect(originalTime(plain)).toBe('');
    const same = meeting('2026-12-07T10:00', null, 'Europe/Paris');
    expect(localized(same, BERLIN)).toBe(same);
    expect(originalTime(same)).toBe('');
    const allDay = meeting('2026-12-07', '2026-12-07', NEW_YORK);
    expect(localized(allDay, BERLIN)).toBe(allDay);
    expect(originalTime(allDay)).toBe('');
  });

  it('puts a meeting into the grid of the day it falls on in the phone time', () => {
    const call = localized(meeting('2026-12-07T07:00', '2026-12-07T08:00', 'Asia/Tokyo'), BERLIN);
    expect(dayGrid([call], '2026-12-07').blocks).toEqual([]);
    expect(dayGrid([call], '2026-12-06').blocks.map((b) => [b.from, b.to, b.top])).toEqual([['23:00', '00:00', 1380]]);
  });
});
