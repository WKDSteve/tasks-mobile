// The texts of the decisions, in their own module: they are loaded with the view, not with the start of the page
// (tools/check-bundle-size.mjs). The name of the view stays in i18n.ts, since the list names it.

import { lookup } from 'appkit-ui/i18n';
import type { Lang } from './i18n';

const de = {
  'intro': 'Was eine KI-Sitzung selbst entschieden hat, eine nach der anderen. Weglegen oder Schließen antwortet nichts.',
  'back': 'Liste',
  'loading': 'Lädt …',
  'offline': 'Der PC ist nicht erreichbar. Entscheidungen gibt es nur mit ihm.',
  'refused': 'Dieser PC gibt dem Handy die Entscheidungen noch nicht. Ein neuerer Hub bringt sie mit.',
  'failed': 'Das ließ sich nicht lesen.',
  'retry': 'Nochmal versuchen',
  'partial': 'Ein Teil ließ sich am PC nicht lesen.',
  'none': 'Nichts offen.',
  'left': 'Noch offen: {n}',
  'important': 'Wichtig',
  'irreversible': 'Nicht umkehrbar',
  'did': 'Die KI hat gewählt:',
  'picked': 'Deine Wahl:',
  'why': 'Warum',
  'fits': 'Passt',
  'other': 'Anders',
  'later': 'Später',
  'choose': 'Was stattdessen? Eine andere Wahl macht nichts rückgängig, sie hinterlässt eine Folge-Task oder eine Notiz.',
  'own': 'Eigene Antwort in einem Satz',
  'send': 'Antwort senden',
  'cancel': 'Zurück',
  'task': 'Task öffnen',
  'answered': 'Beantwortet ({n})',
  'change': 'Ändern',
  'waits': 'Die Antwort wartet noch auf den PC.',
  'read_only': 'Dieses Handy darf nur lesen: geantwortet wird am PC.',
};

export type DecisionTextKey = keyof typeof de;

const en: Record<DecisionTextKey, string> = {
  'intro': 'What an AI session decided by itself, one at a time. Putting it aside or closing answers nothing.',
  'back': 'List',
  'loading': 'Loading …',
  'offline': 'The PC cannot be reached. Decisions need it.',
  'refused': 'This PC does not give the phone the decisions yet. A newer hub brings them.',
  'failed': 'This could not be read.',
  'retry': 'Try again',
  'partial': 'A part could not be read on the PC.',
  'none': 'Nothing open.',
  'left': 'Still open: {n}',
  'important': 'Important',
  'irreversible': 'Cannot be taken back',
  'did': 'The AI chose:',
  'picked': 'Your choice:',
  'why': 'Why',
  'fits': 'Fits',
  'other': 'Something else',
  'later': 'Later',
  'choose': 'What instead? Another choice undoes nothing, it leaves a follow-up task or a note.',
  'own': 'Your own answer, in one sentence',
  'send': 'Send answer',
  'cancel': 'Back',
  'task': 'Open the task',
  'answered': 'Answered ({n})',
  'change': 'Change',
  'waits': 'The answer still waits for the PC.',
  'read_only': 'This phone may only read: answer on the PC.',
};

export const DECISION_TEXTS = { de, en } as const;

export type DecisionTranslate = (key: DecisionTextKey, params?: Record<string, string | number>) => string;

/** The texts of the decisions in `lang`, `{name}` replaced by its parameter. */
export function decisionTranslator(lang: Lang): DecisionTranslate {
  const dictionary = DECISION_TEXTS[lang];
  return (key, params = {}) => lookup(dictionary, key, params);
}
