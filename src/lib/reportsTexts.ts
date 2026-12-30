// The texts of the reports, in their own module: they are loaded with the view, not with the start of the page
// (tools/check-bundle-size.mjs). The name of the view stays in i18n.ts, since Today names it.

import { lookup } from 'appkit-ui/i18n';
import type { Lang } from './i18n';

const de = {
  'title': 'Reports',
  'today': 'Heute',
  'list': 'Alle Reports',
  'back': 'Voriger Report',
  'search': 'Suchen',
  'area': 'Bereich',
  'area.all': 'alle Bereiche',
  'kind': 'Art',
  'kind.all': 'alle',
  'kind.report': 'Report',
  'kind.reference': 'Nachschlagewerk',
  'loading': 'Lädt …',
  'none': 'Keine Reports in den gezeigten Bereichen.',
  'none_filter': 'Kein Report passt zur Auswahl.',
  'count': '{n} von {total}',
  'partial': 'Der PC konnte nicht alle Reports lesen: hier fehlen welche.',
  'offline': 'Reports gibt es nur, solange der PC erreichbar ist.',
  'refused': 'Dieser PC gibt dem Handy keine Reports.',
  'gone': 'Diesen Report gibt es nicht (mehr), oder sein Bereich ist für das Handy nicht freigegeben.',
  'failed': 'Das ließ sich nicht lesen.',
  'retry': 'Nochmal versuchen',
  'truncated': 'Der Text ist länger: der Rest steht am PC.',
  'recording.not_here': 'Dein PC gibt diesem Handy keine Aufnahmen. Öffne diesen Report am PC, dort ist die Stelle {at}.',
  'recording.missing': 'Diese Aufnahme gibt es am PC nicht mehr.',
  'recording.changed': 'Die Aufnahme hat sich beim Lesen geändert. Tippe die Stelle noch einmal an.',
  'recording.too_large': 'Die Aufnahme ist zu groß für das Handy. Öffne diesen Report am PC, dort ist die Stelle {at}.',
  'recording.failed': 'Die Aufnahme ließ sich nicht lesen. Ist der PC erreichbar? Tippe die Stelle dann noch einmal an.',
  'player.close': 'Player schließen',
  'player.chapters': 'Kapitel',
  'player.loading': 'Aufnahme wird gelesen',
  'player.loading_percent': 'Aufnahme wird gelesen: {percent} %',
  'player.position': 'Stelle',
  'player.now': 'Kapitel: {title}',
};

export type ReportsTextKey = keyof typeof de;

const en: Record<ReportsTextKey, string> = {
  'title': 'Reports',
  'today': 'Today',
  'list': 'All reports',
  'back': 'Previous report',
  'search': 'Search',
  'area': 'Area',
  'area.all': 'all areas',
  'kind': 'Kind',
  'kind.all': 'all',
  'kind.report': 'Report',
  'kind.reference': 'Reference',
  'loading': 'Loading …',
  'none': 'No reports in the shown areas.',
  'none_filter': 'No report matches the choice.',
  'count': '{n} of {total}',
  'partial': 'The PC could not read every report: some are missing here.',
  'offline': 'Reports are there only while the PC can be reached.',
  'refused': 'This PC gives the phone no reports.',
  'gone': 'This report does not exist (any more), or its area is not released for the phone.',
  'failed': 'This could not be read.',
  'retry': 'Try again',
  'truncated': 'The text is longer: the rest is on the PC.',
  'recording.not_here': 'Your PC gives this phone no recordings. Open this report on the PC, the place is {at}.',
  'recording.missing': 'This recording is no longer on the PC.',
  'recording.changed': 'The recording changed while it was read. Tap the place again.',
  'recording.too_large': 'The recording is too large for the phone. Open this report on the PC, the place is {at}.',
  'recording.failed': 'The recording could not be read. Can the PC be reached? Then tap the place again.',
  'player.close': 'Close the player',
  'player.chapters': 'Chapters',
  'player.loading': 'Reading the recording',
  'player.loading_percent': 'Reading the recording: {percent} %',
  'player.position': 'Position',
  'player.now': 'Chapter: {title}',
};

export const REPORTS_TEXTS = { de, en } as const;

/** The texts of the reports in `lang`, `{name}` replaced by its parameter. */
export function reportsTranslator(lang: Lang): (key: ReportsTextKey, params?: Record<string, string | number>) => string {
  const dictionary = REPORTS_TEXTS[lang];
  return (key, params = {}) => lookup(dictionary, key, params);
}
