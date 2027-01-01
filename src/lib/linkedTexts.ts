// The words of the linked files (`views/LinkedFile.svelte`, its list below a task, its setting), loaded with those
// views and not with the start (tools/check-bundle-size.mjs).

import { lookup } from 'appkit-ui/i18n';
import type { Lang } from './i18n';

const de = {
  'size': '{size}, auf deinem PC',
  'page': 'Seite {n}',
  'question': 'Die Datei liegt nicht auf dem Handy. Wie willst du sie öffnen?',
  'github': 'Auf GitHub öffnen',
  'load': 'Vom PC laden ({size})',
  'load_hint': 'Geladenes bleibt nur, solange dieser Text offen ist.',
  'cancel': 'Abbrechen',
  'close': 'Schließen',
  'loading': 'Wird geladen',
  'ready': 'Geladen.',
  'open': 'Öffnen',
  'save': 'Auf dem Handy speichern',
  'again': 'Nochmal versuchen',
  'no.missing': 'Auf dem PC gibt es diese Datei nicht (mehr).',
  'no.too_large': 'Die Datei ist zu groß, um sie aufs Handy zu laden.',
  'no.offline': 'Laden geht erst, wenn der PC erreichbar ist.',
  'no.no_way': 'Diese App kann keine Dateien vom PC laden.',
  'problem.not_here': 'Dein PC gibt diesem Handy keine verlinkten Dateien.',
  'problem.missing': 'Auf dem PC gibt es diese Datei nicht mehr, oder der Text verlinkt sie nicht mehr.',
  'problem.changed': 'Die Datei hat sich beim Laden geändert.',
  'problem.too_large': 'Die Datei ist zu groß, um sie aufs Handy zu laden.',
  'problem.failed': 'Die Datei ließ sich nicht laden. Ist der PC erreichbar?',
  'list': 'Verlinkte Dateien',
  'picture.load': 'Bild laden: {name}',
  'picture.open': 'Bild öffnen: {name}',
  'setting': 'Verlinkte Dateien',
  'setting.help': 'Was ein Tipp auf ein Buch oder Bild tut, das auf deinem PC liegt. Geht der gewählte Weg nicht, fragt die App.',
  'way.ask': 'Immer fragen',
  'way.github': 'Auf GitHub öffnen',
  'way.load': 'Vom PC laden',
  'setting.lost': 'Dieser Browser merkt sich die Wahl nicht.',
};

export type LinkedTextKey = keyof typeof de;

const en: Record<LinkedTextKey, string> = {
  'size': '{size}, on your PC',
  'page': 'page {n}',
  'question': 'The file is not on the phone. How do you want to open it?',
  'github': 'Open on GitHub',
  'load': 'Load from the PC ({size})',
  'load_hint': 'What is loaded stays only while this text is open.',
  'cancel': 'Cancel',
  'close': 'Close',
  'loading': 'Loading',
  'ready': 'Loaded.',
  'open': 'Open',
  'save': 'Save on the phone',
  'again': 'Try again',
  'no.missing': 'This file is not on the PC (any more).',
  'no.too_large': 'The file is too large to load onto the phone.',
  'no.offline': 'Loading works once the PC can be reached.',
  'no.no_way': 'This app cannot load files from the PC.',
  'problem.not_here': 'Your PC gives this phone no linked files.',
  'problem.missing': 'This file is no longer on the PC, or the text links to it no more.',
  'problem.changed': 'The file changed while it was loading.',
  'problem.too_large': 'The file is too large to load onto the phone.',
  'problem.failed': 'The file could not be loaded. Can the PC be reached?',
  'list': 'Linked files',
  'picture.load': 'Load the picture: {name}',
  'picture.open': 'Open the picture: {name}',
  'setting': 'Linked files',
  'setting.help': 'What a tap on a book or picture does that lies on your PC. Where the chosen way is not possible, the app asks.',
  'way.ask': 'Always ask',
  'way.github': 'Open on GitHub',
  'way.load': 'Load from the PC',
  'setting.lost': 'This browser does not keep the choice.',
};

export const LINKED_TEXTS = { de, en } as const;

export type LinkedTranslate = (key: LinkedTextKey, params?: Record<string, string | number>) => string;

/** The texts of the linked files in `lang`, `{name}` replaced by its parameter. */
export function linkedTranslator(lang: Lang): LinkedTranslate {
  const dictionary = LINKED_TEXTS[lang];
  return (key, params = {}) => lookup(dictionary, key, params);
}
