// A day of meetings as a grid by the time of day, like a day of a calendar: the all-day ones above, the others as
// blocks from their beginning to their end, side by side where they overlap. The page computes no rule of the tasks
// (MOB-05): what a meeting is and when it is comes from the hub (`starts_at`, `ends_at`, `all_day`); this only lays
// them out.

import { wallMinutes } from 'appkit-ui/zones';
import type { MeetingBrief } from './types';

/** The least a block takes in the grid, in minutes: a meeting without an end, or a short one, stays tappable. */
export const MIN_SPAN = 30;

/** The hours the grid shows at least (08:00 to 18:00); an earlier or later meeting widens it. */
export const FIRST_HOUR = 8;
export const LAST_HOUR = 18;

const DAY_MIN = 24 * 60;

/** A meeting with a time, placed in the grid of its day. */
export interface DayBlock {
  meeting: MeetingBrief;
  /** Where the block begins and ends, minutes since midnight of the day (cut to the day, at least `MIN_SPAN` long). */
  top: number;
  bottom: number;
  /** Its column and the columns of the meetings it overlaps with (directly or through another one). */
  col: number;
  cols: number;
  /** When it is over, minutes since midnight: its end, or `MIN_SPAN` after a beginning without one. */
  till: number;
  /** Beginning and end as written on the block (`HH:MM`); the end is null without one. */
  from: string;
  to: string | null;
}

export interface DayGrid {
  allDay: MeetingBrief[];
  /** In the order of their beginning: the order a reader of the page goes through them. */
  blocks: DayBlock[];
  /** The first and the last hour of the grid (the last one is where it ends: 18 is 18:00). */
  first: number;
  last: number;
}

/** The day `n` days after `day` (`YYYY-MM-DD`; `n` may be negative). */
export function addDays(day: string, n: number): string {
  const d = new Date(wallMinutes(day) * 60000 + n * DAY_MIN * 60000);
  return d.toISOString().slice(0, 10);
}

/** Beginning and end of a meeting as wall times; a hub without `starts_at` gives date and time. */
function spanOf(m: MeetingBrief): { start: string; end: string } {
  const start = m.startsAt ?? (m.time ? `${m.date}T${m.time}` : m.date);
  let end = m.endsAt ?? (m.end && /^\d{2}:\d{2}$/.test(m.end) && m.time ? `${m.date}T${m.end}` : start);
  // an end before the beginning is none (a broken file; the engine names it as a problem)
  if (!(wallMinutes(end) >= wallMinutes(start))) end = start;
  return { start, end };
}

/** Whether a meeting is all day: so marked, or one whose beginning names no time. */
function isAllDay(m: MeetingBrief, start: string): boolean {
  return m.allDay || start.length < 16;
}

/** The meetings of `day` laid out as a grid (see `DayGrid`). */
export function dayGrid(meetings: readonly MeetingBrief[], day: string): DayGrid {
  const midnight = wallMinutes(day);
  const allDay: MeetingBrief[] = [];
  const placed: Omit<DayBlock, 'col' | 'cols'>[] = [];
  for (const m of meetings) {
    const { start, end } = spanOf(m);
    if (isAllDay(m, start)) {
      if (start.slice(0, 10) <= day && day <= end.slice(0, 10)) allDay.push(m);
      continue;
    }
    const begins = wallMinutes(start) - midnight;
    const ends = wallMinutes(end) - midnight;
    const on = begins === ends ? begins >= 0 && begins < DAY_MIN : begins < DAY_MIN && ends > 0;
    if (!on) continue;
    const bottom = Math.min(DAY_MIN, Math.max(ends, begins + MIN_SPAN));
    const top = Math.max(0, Math.min(begins, bottom - MIN_SPAN));
    placed.push({
      meeting: m,
      top,
      bottom,
      till: ends > begins ? ends : begins + MIN_SPAN,
      from: start.slice(11, 16),
      to: end === start ? null : end.slice(11, 16),
    });
  }
  placed.sort((a, b) => a.top - b.top || b.bottom - a.bottom || a.meeting.id.localeCompare(b.meeting.id));

  // Columns: each block takes the first column free at its beginning; a run of blocks that overlap (one with the next,
  // or through another one) shares the count of columns, so they stand side by side at the same width.
  const blocks: DayBlock[] = [];
  let run: DayBlock[] = [];
  let colEnds: number[] = [];
  let runEnd = -1;
  const close = () => {
    for (const b of run) b.cols = colEnds.length;
    run = [];
    colEnds = [];
  };
  for (const p of placed) {
    if (p.top >= runEnd) close();
    let col = colEnds.findIndex((e) => e <= p.top);
    if (col < 0) col = colEnds.push(p.bottom) - 1;
    else colEnds[col] = p.bottom;
    const block: DayBlock = { ...p, col, cols: 1 };
    run.push(block);
    blocks.push(block);
    runEnd = Math.max(runEnd, p.bottom);
  }
  close();

  const first = Math.min(FIRST_HOUR, ...blocks.map((b) => Math.floor(b.top / 60)));
  const last = Math.max(LAST_HOUR, ...blocks.map((b) => Math.ceil(b.bottom / 60)));
  allDay.sort((a, b) => a.title.localeCompare(b.title) || a.id.localeCompare(b.id));
  return { allDay, blocks, first, last };
}

/** Whether a meeting of the day shown is going on at `minutes` since its midnight; a cancelled one never is. */
export function isRunning(block: DayBlock, minutes: number): boolean {
  return block.meeting.status !== 'cancelled' && block.top <= minutes && minutes < block.till;
}
