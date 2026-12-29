// The texts of the day of the meetings and of the calendars of other programs in it, in their own module: loaded with
// that view, not with the start of the page (tools/check-bundle-size.mjs).

import { lookup } from 'appkit-ui/i18n';
import type { Lang } from './i18n';

const de = {
  'prev': 'Tag davor',
  'next': 'Tag danach',
  'today': 'Heute',
  'all_day': 'Ganztägig',
  'none': 'An diesem Tag keine Meetings.',
  'unread': 'Die Meetings dieses Tages gibt es nur, solange der PC erreichbar ist.',
  'grid': 'Meetings nach Uhrzeit',
  'as_grid': 'Stundenraster',
  'now': 'jetzt',
  'from': 'aus {name}',
  'untitled': 'Ohne Titel',
  'whole_day': 'ganztägig',
  'open': 'Öffnen bei {host}',
  'no_link': 'Kein Link im Kalender.',
  'others': 'Aus anderen Kalendern',
  'as_of': 'Andere Kalender: Stand {at}',
  'failed': 'Die anderen Kalender ließen sich nicht lesen.',
  'source_failed': '{name}: am PC gerade nicht lesbar.',
  'window': 'Termine anderer Kalender gibt es am Handy nur für heute und die nächsten 13 Tage.',
} as const;

export type MeetingDayTextKey = keyof typeof de;

const en: Record<MeetingDayTextKey, string> = {
  'prev': 'Day before',
  'next': 'Day after',
  'today': 'Today',
  'all_day': 'All day',
  'none': 'No meetings on this day.',
  'unread': 'The meetings of this day are there only while the PC can be reached.',
  'grid': 'Meetings by time of day',
  'as_grid': 'Hour grid',
  'now': 'now',
  'from': 'from {name}',
  'untitled': 'Without a title',
  'whole_day': 'all day',
  'open': 'Open at {host}',
  'no_link': 'No link in the calendar.',
  'others': 'From other calendars',
  'as_of': 'Other calendars: as of {at}',
  'failed': 'The other calendars could not be read.',
  'source_failed': '{name}: not readable on the PC right now.',
  'window': 'Events of other calendars are on the phone for today and the next 13 days only.',
};

export const MEETING_DAY_TEXTS = { de, en } as const;

/** These texts in `lang`, `{name}` replaced by its parameter. */
export function meetingDayTranslator(lang: Lang): (key: MeetingDayTextKey, params?: Record<string, string | number>) => string {
  const dictionary = MEETING_DAY_TEXTS[lang];
  return (key, params = {}) => lookup(dictionary, key, params);
}
