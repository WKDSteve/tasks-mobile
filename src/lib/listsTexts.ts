// The texts of the lists view, in their own module: they are loaded with the view, not with the start of the page
// (tools/check-bundle-size.mjs). The texts of the notices and of the button on Today stay in i18n.ts.

import { lookup } from 'appkit-ui/i18n';
import type { Lang } from './i18n';

const de = {
  'title': 'Listen',
  'back': 'Listen',
  'none': 'Keine Listen für das Handy.',
  'unread': 'Listen gibt es nur, solange der PC erreichbar ist.',
  'refused': 'Dieser PC gibt dem Handy keine Listen.',
  'count': '{open} offen von {total}',
  'empty': 'Noch nichts auf der Liste.',
  'new_entry': 'Neuer Eintrag',
  'add': 'Eintragen',
  'photo': 'Foto',
  'partial': 'Es gibt mehr Einträge, als hier stehen.',
} as const;

const en = {
  'title': 'Lists',
  'back': 'Lists',
  'none': 'No lists for the phone.',
  'unread': 'Lists are there only while the PC can be reached.',
  'refused': 'This PC gives the phone no lists.',
  'count': '{open} open of {total}',
  'empty': 'Nothing on the list yet.',
  'new_entry': 'New entry',
  'add': 'Add',
  'photo': 'Photo',
  'partial': 'There are more entries than shown here.',
} as const;

const LIST_TEXTS: Record<Lang, Record<keyof typeof de, string>> = { de, en };

export type ListTextKey = keyof typeof de;
export type ListTranslate = (key: ListTextKey, params?: Record<string, string | number>) => string;

/** The texts of the lists view in `lang`, `{name}` replaced by its parameter. */
export function listTranslator(lang: Lang): ListTranslate {
  const dictionary = LIST_TEXTS[lang];
  return (key, params = {}) => lookup(dictionary, key, params);
}
