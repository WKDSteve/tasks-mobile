// The texts of the task calendar, in their own module: they are loaded with the view, not with the start of the page
// (tools/check-bundle-size.mjs). The name of the view stays in i18n.ts, since the list names it.

import { lookup } from 'appkit-ui/i18n';
import type { Lang } from './i18n';

const de = {
  'intro': 'Alle Tasks nach einem Datum, je Tag eine Liste. Nur lesen; ein Tipp auf eine offene Task öffnet sie.',
  'back': 'Liste',
  'field': 'Datum',
  'field.created': 'angelegt',
  'field.done': 'erledigt',
  'field.due': 'fällig',
  'field.start': 'Start',
  'field.updated': 'geändert',
  'field.remind': 'Erinnerung',
  'span': 'Zeitraum',
  'span.day': 'Tag',
  'span.week': 'Woche',
  'span.month': 'Monat',
  'step': 'Blättern',
  'prev': 'Zurück',
  'next': 'Weiter',
  'today': 'Heute',
  'period': 'Zeitraum: {from} bis {to}',
  'show_finished': 'Erledigte zeigen',
  'loading': 'Lädt die erledigten …',
  'empty': 'In diesem Zeitraum steht keine Task auf diesem Datum.',
  'undated': '{n} ohne dieses Datum (nicht gezeigt).',
  'open': 'offen',
  'finished': 'erledigt',
  'day_count': '{n} Tasks',
  'day_count_one': '1 Task',
  'no_finished_route': 'Der Hub gibt diesem Handy die erledigten Tasks noch nicht: hier stehen nur die offenen. Ein neuerer Hub bringt sie mit.',
  'finished_offline': 'Erledigte Tasks gibt es nur, solange der PC erreichbar ist: hier stehen nur die offenen.',
  'finished_failed': 'Die erledigten Tasks ließen sich nicht lesen: hier stehen nur die offenen.',
  'finished_no_field': 'Erledigte Tasks tragen dieses Datum bei diesem Hub nicht: hier stehen nur die offenen.',
  'finished_partial': 'Es gibt {total} erledigte, gelesen sind die neuesten {n}.',
  'finished_cut': 'Der Hub hat nur die neuesten erledigten Tasks gelesen: ältere fehlen hier.',
  'done_open_none': 'Offene Tasks sind nicht erledigt: unter „erledigt“ stehen nur erledigte.',
};

export type CalendarTextKey = keyof typeof de;

const en: Record<CalendarTextKey, string> = {
  'intro': 'Every task by a date, one list per day. Read only; tapping an open task opens it.',
  'back': 'List',
  'field': 'Date',
  'field.created': 'made',
  'field.done': 'finished',
  'field.due': 'due',
  'field.start': 'start',
  'field.updated': 'changed',
  'field.remind': 'reminder',
  'span': 'Period',
  'span.day': 'Day',
  'span.week': 'Week',
  'span.month': 'Month',
  'step': 'Move through the periods',
  'prev': 'Back',
  'next': 'Next',
  'today': 'Today',
  'period': 'Period: {from} to {to}',
  'show_finished': 'Show finished',
  'loading': 'Reading the finished ones …',
  'empty': 'No task stands on this date in this period.',
  'undated': '{n} without this date (not shown).',
  'open': 'open',
  'finished': 'finished',
  'day_count': '{n} tasks',
  'day_count_one': '1 task',
  'no_finished_route': 'The hub does not give this phone the finished tasks yet: only the open ones are here. A newer hub brings them.',
  'finished_offline': 'Finished tasks are there only while the PC can be reached: only the open ones are here.',
  'finished_failed': 'The finished tasks could not be read: only the open ones are here.',
  'finished_no_field': 'Finished tasks do not carry this date with this hub: only the open ones are here.',
  'finished_partial': 'There are {total} finished, the newest {n} were read.',
  'finished_cut': 'The hub read only the newest finished tasks: older ones are missing here.',
  'done_open_none': 'Open tasks are not finished: under “finished” only finished ones stand.',
};

export const CALENDAR_TEXTS = { de, en } as const;

export type CalendarTranslate = (key: CalendarTextKey, params?: Record<string, string | number>) => string;

/** The texts of the calendar in `lang`, `{name}` replaced by its parameter. */
export function calendarTranslator(lang: Lang): CalendarTranslate {
  const dictionary = CALENDAR_TEXTS[lang];
  return (key, params = {}) => lookup(dictionary, key, params);
}
