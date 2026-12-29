// The texts of the way "folder or repository on the phone", in their own module: loaded with its card, its status
// line and its question, not with the start of the page (tools/check-bundle-size.mjs).

import { lookup } from 'appkit-ui/i18n';
import type { Lang } from './i18n';

const de = {
  'card.title': 'Ordner oder Repo am Handy',
  'card.hint': 'Der Vault liegt dann auf diesem Handy, ohne PC. Die bisherigen Wege bleiben.',
  'card.folder': 'Ordner wählen',
  'card.github': 'Von GitHub laden',
  'card.failed': 'Das ließ sich nicht einrichten: {message}',
  'status.way': 'Ordner am Handy',
  'status.github': 'GitHub',
  'status.folder': 'nur am Handy',
  'status.at': 'Stand {at}',
  'status.changes_one': '1 Änderung nicht gesendet',
  'status.changes': '{n} Änderungen nicht gesendet',
  'ask.title': 'Gespeichert. Jetzt senden?',
  'ask.one': '1 Änderung liegt nur auf diesem Handy.',
  'ask.many': '{n} Änderungen liegen nur auf diesem Handy.',
  'ask.send': 'Senden',
  'ask.later': 'Später',
  'ask.sending': 'Wird gesendet …',
  'ask.failed': 'Das Senden ging nicht. Die Änderungen bleiben auf dem Handy und sind nicht verloren.',
} as const;

export type LocalWayTextKey = keyof typeof de;

const en: Record<LocalWayTextKey, string> = {
  'card.title': 'Folder or repository on the phone',
  'card.hint': 'The vault then lives on this phone, without the PC. The other ways stay as they are.',
  'card.folder': 'Choose a folder',
  'card.github': 'Load from GitHub',
  'card.failed': 'That could not be set up: {message}',
  'status.way': 'Folder on the phone',
  'status.github': 'GitHub',
  'status.folder': 'on the phone only',
  'status.at': 'as of {at}',
  'status.changes_one': '1 change not sent',
  'status.changes': '{n} changes not sent',
  'ask.title': 'Saved. Send now?',
  'ask.one': '1 change is on this phone only.',
  'ask.many': '{n} changes are on this phone only.',
  'ask.send': 'Send',
  'ask.later': 'Later',
  'ask.sending': 'Sending …',
  'ask.failed': 'Sending did not work. The changes stay on the phone and are not lost.',
};

const DICTIONARIES = { de, en } as const;

export type LocalWayTranslate = (key: LocalWayTextKey, params?: Record<string, string | number>) => string;

export function localWayTexts(lang: Lang): LocalWayTranslate {
  const dictionary = DICTIONARIES[lang];
  return (key, params = {}) => lookup(dictionary, key, params);
}

/** The line of the status bar: the way, where it came from, from when it is, and what has not been sent. */
export function statusLine(t: LocalWayTranslate, origin: 'folder' | 'github', at: string, changes: number): string {
  const parts = [t('status.way'), t(origin === 'github' ? 'status.github' : 'status.folder'), t('status.at', { at })];
  if (changes === 1) parts.push(t('status.changes_one'));
  else if (changes > 1) parts.push(t('status.changes', { n: changes }));
  return parts.join(' · ');
}
