// The reminder of a task as the phone sets it: the day (`remind`, `YYYY-MM-DD`) and the time of day (`remind_at`,
// `HH:MM`, 24 hours, in the zone of the hub). The page only turns what the form holds into a `set` patch against what
// the task had; whether a time without a day holds is the engine's to say (it refuses it), not the page's (MOB-05).
// The format is the one the engine writes (tasks.nvim `docs/CONTRACT.md`, `set`), documented in `docs/USAGE.md`.

import { dayText } from './format';
import type { Translate } from './i18n';

/** A calendar day as the engine writes it. */
export const REMIND_DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
/** A time of day as the engine writes it: `00:00` to `23:59`. */
export const REMIND_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** What a `set` of the phone changes of a reminder; `null` removes the key. At least one key. */
export interface RemindPatch {
  remind?: string | null;
  remind_at?: string | null;
}

/** The reminder a task has now. */
export interface RemindNow {
  remind: string | null;
  remindAt?: string;
}

export function isRemindDay(value: unknown): value is string {
  return typeof value === 'string' && REMIND_DAY.test(value);
}

export function isRemindTime(value: unknown): value is string {
  return typeof value === 'string' && REMIND_TIME.test(value);
}

/** Whether a patch holds only the keys of a reminder, each a value of its form or `null`, and at least one. */
export function isRemindPatch(value: unknown): value is RemindPatch {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const p = value as Record<string, unknown>;
  const keys = Object.keys(p);
  if (keys.length === 0 || !keys.every((k) => k === 'remind' || k === 'remind_at')) return false;
  if ('remind' in p && p['remind'] !== null && !isRemindDay(p['remind'])) return false;
  if ('remind_at' in p && p['remind_at'] !== null && !isRemindTime(p['remind_at'])) return false;
  return true;
}

/**
 * The patch that turns the reminder `now` into what the form holds (`day` and `time` as the native inputs give them,
 * `''` for empty). Without a day the time counts as empty: the form offers no time without a day. `null`: the form
 * holds a value of the wrong form; `{}`: nothing to change.
 */
export function remindPatch(now: RemindNow, day: string, time: string): RemindPatch | null {
  if (day !== '' && !isRemindDay(day)) return null;
  const at = day === '' ? '' : time;
  if (at !== '' && !isRemindTime(at)) return null;
  const patch: RemindPatch = {};
  const wantDay = day === '' ? null : day;
  const wantAt = at === '' ? null : at;
  if (wantDay !== now.remind) patch.remind = wantDay;
  if (wantAt !== (now.remindAt ?? null)) patch.remind_at = wantAt;
  return patch;
}

/** The line of a reminder write under "Waiting": what it sets or takes away, its day in the words of the page. */
export function remindText(t: Translate, label: string, patch: RemindPatch, day: (iso: string) => string = dayText): string {
  if (patch.remind === null) return t('queue.op.remind_off', { label });
  if (typeof patch.remind === 'string') {
    return typeof patch.remind_at === 'string'
      ? t('queue.op.remind_at', { label, day: day(patch.remind), time: patch.remind_at })
      : t('queue.op.remind', { label, day: day(patch.remind) });
  }
  return typeof patch.remind_at === 'string' ? t('queue.op.remind_time', { label, time: patch.remind_at }) : t('queue.op.remind_time_off', { label });
}
