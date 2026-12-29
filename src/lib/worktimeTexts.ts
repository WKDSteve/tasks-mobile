// The texts of the work time, in their own module: loaded with the view, not with the start of the page
// (tools/check-bundle-size.mjs). Its name and the lines of the queue stay in i18n.ts.

import { lookup } from 'appkit-ui/i18n';
import type { Lang } from './i18n';

const de = {
  'back': 'Heute',
  'area': 'Bereich',
  'area_pick': 'Bereich wählen',
  'begin': 'Arbeit ab jetzt',
  'end': 'Jetzt beenden',
  'runs': 'Läuft seit {start}',
  'none': 'Gerade läuft keine Arbeit.',
  'unread': 'Der Tag ist hier noch nicht gelesen: ob am PC schon Arbeit läuft, ist offen.',
  'just_begun': 'In dieser Minute begonnen: Beenden geht ab der nächsten.',
  'offline': 'Ohne Verbindung. Ein Druck zählt mit seiner Uhrzeit und geht an den PC, sobald er erreichbar ist.',
  'refused': 'Dieser PC nimmt die Arbeitszeit vom Handy noch nicht an. Ein neuerer Hub bringt sie mit.',
  'failed': 'Das ließ sich nicht lesen.',
  'retry': 'Nochmal versuchen',
  'stuck': 'Ein Druck von heute ist nicht sicher angekommen.',
  'look': 'Unter „Wartet“ ansehen',
  'no_begin': 'Dieses Handy darf keine Arbeit beginnen.',
  'no_end': 'Dieses Handy darf Arbeit nicht beenden.',
  'today': 'Heute',
  'open_end': 'jetzt',
  'sum': 'Zusammen {hours}',
  'part': 'Nur die freigegebenen Bereiche; was am PC bleibt, fehlt hier.',
  'waits': 'wartet auf den PC',
} as const;

export type WorktimeTextKey = keyof typeof de;

const en: Record<WorktimeTextKey, string> = {
  'back': 'Today',
  'area': 'Area',
  'area_pick': 'Choose an area',
  'begin': 'Work from now',
  'end': 'End now',
  'runs': 'Running since {start}',
  'none': 'No work is running.',
  'unread': 'The day is not read here yet: work may already be running on the PC.',
  'just_begun': 'Begun in this very minute: it can be ended from the next one on.',
  'offline': 'No connection. A press counts with its time and goes to the PC once it can be reached.',
  'refused': 'This PC does not take the work time from a phone yet. A newer hub brings it.',
  'failed': 'That could not be read.',
  'retry': 'Try again',
  'stuck': 'It is not certain that a press of today arrived.',
  'look': 'Look under "Waiting"',
  'no_begin': 'This phone may not begin work.',
  'no_end': 'This phone may not end work.',
  'today': 'Today',
  'open_end': 'now',
  'sum': 'Together {hours}',
  'part': 'Over the open areas only; what stays on the PC is missing here.',
  'waits': 'waits for the PC',
};

export const WORKTIME_TEXTS = { de, en } as const;

/** The texts of the work time in `lang`, `{name}` replaced by its parameter. */
export function worktimeTranslator(lang: Lang): (key: WorktimeTextKey, params?: Record<string, string | number>) => string {
  const dictionary = WORKTIME_TEXTS[lang];
  return (key, params = {}) => lookup(dictionary, key, params);
}
