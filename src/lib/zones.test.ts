import { describe, expect, it } from 'vitest';
import { dayGrid } from './dayGrid';
import { instantOf, localized, localWall, originalTime, zoneName } from './zones';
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
  it('follows the clock changes of both zones: the US and the EU change on other days', () => {
    // 6 h apart in winter, 5 h in the weeks one of them changed already, 6 h again in summer
    expect(localWall('2026-03-05T08:00', NEW_YORK, BERLIN)).toBe('2026-03-05T14:00');
    expect(localWall('2026-03-10T08:00', NEW_YORK, BERLIN)).toBe('2026-03-10T13:00'); // US on summer time (8 Mar)
    expect(localWall('2026-03-30T08:00', NEW_YORK, BERLIN)).toBe('2026-03-30T14:00'); // EU too (29 Mar)
    expect(localWall('2026-10-27T08:00', NEW_YORK, BERLIN)).toBe('2026-10-27T13:00'); // EU back (25 Oct), US not yet
    expect(localWall('2026-11-02T08:00', NEW_YORK, BERLIN)).toBe('2026-11-02T14:00'); // US back (1 Nov)
  });

  it('reads a skipped time later and a repeated time as the earlier one, as Temporal does with compatible', () => {
    // 02:30 does not exist in New York on 8 Mar 2026: read with the offset before (-5 h), it is 03:30 there
    expect(instantOf('2026-03-08T02:30', NEW_YORK)).toBe(Date.UTC(2026, 2, 8, 7, 30));
    expect(localWall('2026-03-08T02:30', NEW_YORK, BERLIN)).toBe('2026-03-08T08:30');
    // 01:30 comes twice in New York on 1 Nov 2026: the first, still summer time (-4 h)
    expect(instantOf('2026-11-01T01:30', NEW_YORK)).toBe(Date.UTC(2026, 10, 1, 5, 30));
    expect(localWall('2026-11-01T01:30', NEW_YORK, BERLIN)).toBe('2026-11-01T06:30');
    // the phone's own clock skips: 10:00 in Tokyo on 29 Mar is 01:00 UTC, 03:00 in Berlin already
    expect(localWall('2026-03-29T10:00', 'Asia/Tokyo', BERLIN)).toBe('2026-03-29T03:00');
  });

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
    expect(zoneName('UTC')).toBe('UTC');
  });

  it('puts a meeting into the grid of the day it falls on in the phone time', () => {
    const call = localized(meeting('2026-12-07T07:00', '2026-12-07T08:00', 'Asia/Tokyo'), BERLIN);
    expect(dayGrid([call], '2026-12-07').blocks).toEqual([]);
    expect(dayGrid([call], '2026-12-06').blocks.map((b) => [b.from, b.to, b.top])).toEqual([['23:00', '00:00', 1380]]);
  });
});
