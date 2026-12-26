// The texts that only the build inside the Tauri shell shows. In their own module: the build for the hub does not
// carry them (its start is at its budget, tools/check-bundle-size.mjs).

import { lookup } from 'appkit-ui/i18n';
import type { Lang } from './i18n';

const de = {
  'pair.intro': 'Einmal koppeln: Lass dir am PC den Kopplungslink für diese App zeigen und scanne den QR-Code, oder füge den Link unten ein. Er gilt einmal und kurz. Danach meldet sich die App von selbst an.',
  'pair.scan': 'QR-Code scannen',
  'pair.field': 'Kopplungslink',
  'pair.bad': 'Das ist kein Kopplungslink. Er beginnt mit http und enthält den Code nach einem #.',
  'pair.scan_failed': 'Scannen ging nicht ({message}). Der Link lässt sich auch einfügen.',
  'outside': 'Diese Seite läuft nur in der App tasks mobil.',
  'no_files': 'Foto und Sprachnotiz gehen in dieser App noch nicht.',
} as const;

const en = {
  'pair.intro': 'Pair once: have the PC show the pairing link for this app and scan its QR code, or paste the link below. It works once, for a short time. After that the app signs in by itself.',
  'pair.scan': 'Scan the QR code',
  'pair.field': 'Pairing link',
  'pair.bad': 'That is not a pairing link. It starts with http and has the code after a #.',
  'pair.scan_failed': 'Scanning failed ({message}). The link can be pasted as well.',
  'outside': 'This page runs inside the app tasks mobile only.',
  'no_files': 'Photos and voice notes do not work in this app yet.',
} as const;

const TEXTS: Record<Lang, Record<keyof typeof de, string>> = { de, en };

export type ShellTextKey = keyof typeof de;

export function shellText(lang: Lang, key: ShellTextKey, params?: Record<string, string | number>): string {
  return lookup(TEXTS[lang], key, params);
}
