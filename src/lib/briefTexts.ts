// The texts of the short report, loaded with its view; the name of the way to it is in i18n.ts.

import { lookup } from 'appkit-ui/i18n';
import type { Lang } from './i18n';

const de = {
  'title': 'Kurzbericht',
  'experimental': '(experimentell)',
  'h': '{n} h',
  'today': 'Heute',
  'week': 'Woche',
  'own': 'Eigener Zeitraum',
  'from': 'Von',
  'to': 'Bis',
  'show': 'Anzeigen',
  'bad_range': '„Von“ muss vor „Bis“ liegen, höchstens 32 Tage.',
  'loading': 'Lädt …',
  'failed': 'Das ließ sich nicht lesen.',
  'off': 'Der PC gibt diesem Handy den Kurzbericht nicht (mehr).',
  'offline': 'Der PC ist nicht erreichbar, und es ist nichts aufgehoben.',
  'stale': 'Ohne PC: Stand {at}.',
  'commits': 'Commits',
  'feat': 'Features',
  'fix': 'Fixes',
  'done': 'Tasks erledigt',
  'new': 'Tasks neu',
  'decisions': 'Entscheidungen ({n})',
  'only_decisions': 'Nur Entscheidungen',
  'task': 'Task öffnen',
  'none': 'In diesem Zeitraum ist nichts passiert.',
};
export type BriefTextKey = keyof typeof de;

const en: Record<BriefTextKey, string> = {
  'title': 'Short report',
  'experimental': '(experimental)',
  'h': '{n} h',
  'today': 'Today',
  'week': 'Week',
  'own': 'Own range',
  'from': 'From',
  'to': 'To',
  'show': 'Show',
  'bad_range': '"From" comes before "To", at most 32 days.',
  'loading': 'Loading …',
  'failed': 'That could not be read.',
  'off': 'The PC does not give this phone the short report (any more).',
  'offline': 'The PC cannot be reached, and nothing is kept.',
  'stale': 'Without the PC: as of {at}.',
  'commits': 'Commits',
  'feat': 'Features',
  'fix': 'Fixes',
  'done': 'Tasks finished',
  'new': 'Tasks new',
  'decisions': 'Decisions ({n})',
  'only_decisions': 'Decisions only',
  'task': 'Open task',
  'none': 'Nothing happened in this range.',
};

export const BRIEF_TEXTS = { de, en } as const;

export function briefTranslator(lang: Lang): (key: BriefTextKey, params?: Record<string, string | number>) => string {
  const dictionary = BRIEF_TEXTS[lang];
  return (key, params = {}) => lookup(dictionary, key, params);
}
