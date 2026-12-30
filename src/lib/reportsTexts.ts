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
  'recording': 'Das Video {file} ({at}) ist nicht auf dem Handy. Öffne diesen Report am PC.',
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
  'recording': 'The video {file} ({at}) is not on the phone. Open this report on the PC.',
};

export const REPORTS_TEXTS = { de, en } as const;

/** The texts of the reports in `lang`, `{name}` replaced by its parameter. */
export function reportsTranslator(lang: Lang): (key: ReportsTextKey, params?: Record<string, string | number>) => string {
  const dictionary = REPORTS_TEXTS[lang];
  return (key, params = {}) => lookup(dictionary, key, params);
}
