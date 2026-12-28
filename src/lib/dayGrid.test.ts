import { describe, expect, it } from 'vitest';
import { addDays, dayGrid, MIN_SPAN, isRunning } from './dayGrid';
import type { MeetingBrief } from './types';

function meeting(id: string, over: Partial<MeetingBrief>): MeetingBrief {
  return {
    id: `garden/${id}`,
    area: 'garden',
    title: id,
    status: 'planned',
    date: '2026-12-07',
    time: null,
    end: null,
    allDay: false,
    startsAt: null,
    endsAt: null,
    tz: null,
    zoned: null,
    location: null,
    online: null,
    onlineService: null,
    icon: null,
    ...over,
  };
}

const timed = (id: string, start: string, end: string | null) =>
  meeting(id, {
    date: start.slice(0, 10),
    time: start.slice(11, 16),
    startsAt: start,
    endsAt: end,
  });

const place = (grid: ReturnType<typeof dayGrid>) =>
  grid.blocks.map((b) => [b.meeting.title, b.top, b.bottom, b.col, b.cols]);

describe('the day of meetings as a grid by the time of day', () => {
  it('puts the all-day meetings above and lays the others out from beginning to end', () => {
    const grid = dayGrid(
      [
        timed('b', '2026-12-07T10:00', '2026-12-07T11:30'),
        meeting('fair', { allDay: true, startsAt: '2026-12-06', endsAt: '2026-12-08' }),
        timed('a', '2026-12-07T09:00', '2026-12-07T09:45'),
        timed('other-day', '2026-12-08T09:00', '2026-12-08T10:00'),
      ],
      '2026-12-07',
    );
    expect(grid.allDay.map((m) => m.title)).toEqual(['fair']);
    expect(place(grid)).toEqual([
      ['a', 540, 585, 0, 1],
      ['b', 600, 690, 0, 1],
    ]);
    expect(grid.blocks[1]?.from).toBe('10:00');
    expect(grid.blocks[1]?.to).toBe('11:30');
    expect([grid.first, grid.last]).toEqual([8, 18]);
  });

  it('stands overlapping meetings side by side, and a run of overlaps shares the count of columns', () => {
    const grid = dayGrid(
      [
        timed('a', '2026-12-07T09:00', '2026-12-07T10:00'),
        timed('b', '2026-12-07T09:30', '2026-12-07T11:00'),
        // overlaps b only, takes the column a left
        timed('c', '2026-12-07T10:00', '2026-12-07T10:30'),
        // after the run: alone again, full width
        timed('d', '2026-12-07T11:00', '2026-12-07T12:00'),
      ],
      '2026-12-07',
    );
    expect(place(grid)).toEqual([
      ['a', 540, 600, 0, 2],
      ['b', 570, 660, 1, 2],
      ['c', 600, 630, 0, 2],
      ['d', 660, 720, 0, 1],
    ]);
  });

  it('gives a meeting without an end, or a short one, the least span, and widens the hours for an early or late one', () => {
    const grid = dayGrid(
      [timed('early', '2026-12-07T06:15', null), timed('late', '2026-12-07T21:50', '2026-12-07T22:00')],
      '2026-12-07',
    );
    expect(place(grid)).toEqual([
      ['early', 375, 375 + MIN_SPAN, 0, 1],
      ['late', 1310, 1310 + MIN_SPAN, 0, 1],
    ]);
    expect(grid.blocks[0]?.to).toBeNull();
    expect([grid.first, grid.last]).toEqual([6, 23]);
  });

  it('cuts a meeting over midnight to each of its days', () => {
    const night = timed('night', '2026-12-07T23:00', '2026-12-08T01:00');
    expect(place(dayGrid([night], '2026-12-07'))).toEqual([['night', 1380, 1440, 0, 1]]);
    expect(place(dayGrid([night], '2026-12-08'))).toEqual([['night', 0, 60, 0, 1]]);
    expect(dayGrid([night], '2026-12-08').first).toBe(0);
    expect(place(dayGrid([night], '2026-12-09'))).toEqual([]);
    // a late one without an end stays within its day and tappable
    expect(place(dayGrid([timed('last', '2026-12-07T23:50', null)], '2026-12-07'))).toEqual([['last', 1410, 1440, 0, 1]]);
  });

  it('reads a hub without starts_at from date, time and end, and a meeting without a time as all day', () => {
    const old = meeting('old', { time: '14:00', end: '15:00' });
    const day = meeting('day', {});
    const grid = dayGrid([old, day], '2026-12-07');
    expect(place(grid)).toEqual([['old', 840, 900, 0, 1]]);
    expect(grid.allDay.map((m) => m.title)).toEqual(['day']);
    // an end before the beginning is no end
    expect(place(dayGrid([timed('broken', '2026-12-07T14:00', '2026-12-07T13:00')], '2026-12-07'))).toEqual([
      ['broken', 840, 840 + MIN_SPAN, 0, 1],
    ]);
  });

  it('counts days across the turn of a month and a year', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDays('2026-03-29', 1)).toBe('2026-03-30');
  });
});

describe('a meeting going on', () => {
  it('goes on from its beginning until its end, half an hour without one, and never when cancelled', () => {
    const of = (extra: object) => dayGrid([{ id: 'a/m', area: 'a', title: 't', status: 'planned', date: '2026-12-01', time: '09:00', end: null, allDay: false, startsAt: '2026-12-01T09:00', endsAt: null, ...extra } as never], '2026-12-01').blocks[0]!;
    const short = of({ endsAt: '2026-12-01T09:10' });
    expect([539, 540, 549, 550].map((m) => isRunning(short, m))).toEqual([false, true, true, false]);
    expect([569, 570].map((m) => isRunning(of({}), m))).toEqual([true, false]);
    expect(isRunning(of({ status: 'cancelled' }), 545)).toBe(false);
  });
});
