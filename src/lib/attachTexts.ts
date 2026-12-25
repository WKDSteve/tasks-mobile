// The texts of "attach to this task" and of a file the PC did not take, in their own module: loaded with their views,
// not with the start of the page (tools/check-bundle-size.mjs).

import { lookup } from 'appkit-ui/i18n';
import type { Lang } from './i18n';

const de = {
  'title': 'Foto oder Sprachnotiz anhängen',
  'limit': 'Je Datei höchstens {size}. Ohne PC wartet sie auf diesem Gerät und geht später hinaus.',
  'waiting': 'Noch nicht am PC',
  'look': 'Unter „Wartet“ ansehen',
  'photo': 'Foto, {size}',
  'voice': 'Sprachnotiz, {size}',
  'gone': 'Die Task ist am PC inzwischen erledigt, oder ihre Area ist für dieses Gerät nicht mehr freigegeben. Die Datei liegt noch hier: sichere sie oder verwirf sie.',
  'still_here': 'Die Datei liegt noch hier.',
  'save_photo': 'Foto sichern',
  'save_voice': 'Sprachnotiz sichern',
} as const;

const en = {
  'title': 'Attach a photo or a voice note',
  'limit': 'At most {size} per file. Without the PC it waits on this device and goes out later.',
  'waiting': 'Not on the PC yet',
  'look': 'Look under “Waiting”',
  'photo': 'Photo, {size}',
  'voice': 'Voice note, {size}',
  'gone': 'The task was finished on the PC meanwhile, or its area is no longer released for this device. The file is still here: save it or drop it.',
  'still_here': 'The file is still here.',
  'save_photo': 'Save the photo',
  'save_voice': 'Save the voice note',
} as const;

export const ATTACH_TEXTS: Record<Lang, Record<keyof typeof de, string>> = { de, en };

export type AttachTextKey = keyof typeof de;

/** The text in `lang`, `{name}` replaced by its parameter. */
export function attachText(lang: Lang, key: AttachTextKey, params: Record<string, string | number> = {}): string {
  return lookup(ATTACH_TEXTS[lang], key, params);
}
