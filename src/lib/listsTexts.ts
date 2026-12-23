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
  'kept': 'Ohne PC stehen hier nur die Titel der Listen; neue Einträge warten auf den PC.',
  'entries_need_pc': 'Die Einträge zeigt erst der PC. Neue lassen sich schon schreiben.',
  'hub_too_old': 'Der Hub am PC ist älter als diese Seite und nimmt neue Einträge so nicht an. Nach seinem Update erneut senden.',
  'waiting': 'Noch nicht am PC',
  'waits': 'wartet',
  'look': 'Unter „Wartet“ ansehen',
  'copy': 'Text kopieren',
  'copied': 'Kopiert.',
  'copy_failed': 'Kopieren ging nicht. Der Text lässt sich markieren.',
  'save_photo': 'Foto sichern',
  'unread_kept': 'Nicht lesbar: {n}. Sie liegen noch auf diesem Gerät und werden nicht gesendet.',
  'unread_drop': 'Nicht Lesbares verwerfen',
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
  'kept': 'Without the PC only the titles of the lists are here; new entries wait for it.',
  'entries_need_pc': 'The entries come from the PC. New ones can be written already.',
  'hub_too_old': 'The hub on the PC is older than this page and does not take new entries like this. Send it again once the hub is updated.',
  'waiting': 'Not on the PC yet',
  'waits': 'waiting',
  'look': 'Look under “Waiting”',
  'copy': 'Copy the text',
  'copied': 'Copied.',
  'copy_failed': 'Copying failed. The text can be selected.',
  'save_photo': 'Save the photo',
  'unread_kept': 'Not readable: {n}. They are still on this device and are not sent.',
  'unread_drop': 'Drop what is not readable',
} as const;

const LIST_TEXTS: Record<Lang, Record<keyof typeof de, string>> = { de, en };

export type ListTextKey = keyof typeof de;
export type ListTranslate = (key: ListTextKey, params?: Record<string, string | number>) => string;

/** The texts of the lists view in `lang`, `{name}` replaced by its parameter. */
export function listTranslator(lang: Lang): ListTranslate {
  const dictionary = LIST_TEXTS[lang];
  return (key, params = {}) => lookup(dictionary, key, params);
}
