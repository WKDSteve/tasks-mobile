// The texts of the way "Mirror", in their own module: loaded with the way, not with the start of the page
// (tools/check-bundle-size.mjs).

import { lookup } from 'appkit-ui/i18n';
import type { Lang } from './i18n';

const de = {
  'card.title': 'Spiegel',
  'card.hint': 'Ohne Verbindung zum PC: Er legt die freigegebenen Bereiche an einem Ort ab, den auch dieses Handy erreicht. Hier siehst du den letzten Stand, und Änderungen liegen dort für den PC bereit, bis er sie ausführt.',
  'card.go': 'Spiegel einrichten',
  'card.failed': 'Das ließ sich nicht einrichten: {message}',
  'card.used': 'Der Spiegel ist in Gebrauch. Was du änderst, gilt erst als erledigt, wenn der PC es ausgeführt hat.',
  'card.always': 'Immer sofort senden',
  'card.always_help': 'Sonst fragt die App nach dem Anlegen, und Änderungen warten, bis du sie unter „Heute“ sendest.',
  'card.lost': 'Dieser Browser merkt sich die Wahl nicht über den Neustart.',
  'card.leave': 'Zurück zum PC',
  'status.way': 'Spiegel',
  'status.at': 'Stand {at}',
  'status.none': 'noch kein Stand auf diesem Gerät',
  'status.offline': 'gerade nicht erreichbar',
  'status.waiting': '{n} nicht gesendet',
  'status.sent': '{n} gesendet, noch keine Antwort',
  'send.one': '1 Wunsch senden',
  'send.many': '{n} Wünsche senden',
  'send.sending': 'Wird gesendet …',
  'send.failed': 'Das Senden ging nicht. Die Änderungen bleiben auf dem Handy und sind nicht verloren.',
  'said.kept': 'Gemerkt auf diesem Handy: „{label}“. Senden geht unter „Heute“; erledigt ist es erst, wenn der PC es ausgeführt hat.',
  'said.sent': 'Gesendet: „{label}“. Erledigt ist es erst, wenn der PC es ausgeführt hat.',
  'said.twice': 'Dazu wartet schon eine frühere Änderung. Der PC führt eine nach der anderen aus und kann die zweite als Konflikt melden.',
  'needs_pc': 'Das geht nur mit dem PC. Der Spiegel nimmt neue Tasks, Antworten, Status, Erinnerungen, Zeilen eines Protokolls, Lernpunkte und Kontakte.',
  'needs_pc.files': 'Dateien gehen nicht über den Spiegel. Nimm sie heraus, oder verbinde dich mit dem PC.',
  'files': 'Fotos und Sprachnotizen gehen nur mit Verbindung zum PC: Der Spiegel nimmt keine Dateien.',
  'missing': 'Davon liegt im Spiegel nicht mehr als in der Liste.',
  'missing.part': 'Das liegt nicht im Spiegel.',
  'read.classes': 'Der Spiegel enthält Bereiche, die nicht aufs Handy dürfen. Nichts davon wurde übernommen.',
  'read.shape': 'Was im Spiegel liegt, kann diese App nicht lesen. Nichts davon wurde übernommen.',
  'read.future': 'Der Spiegel trägt eine spätere Zeit als dieses Handy. Stimmt die Uhr von Handy und PC?',
  'read.unreached': 'der Spiegel ist gerade nicht erreichbar',
  'item.sent': 'Liegt für den PC bereit. Verwerfen nimmt es nur aus dieser Liste: Der PC kann es trotzdem noch ausführen.',
  'item.sent_away': 'Die Antwort kommt über den Spiegel, solange er in Gebrauch ist.',
  'now.title': 'Am PC jetzt',
  'now.at': 'Stand {at}',
  'now.status': 'Status: {status}',
  'now.remind': 'Erinnerung: {day}',
  'now.no_remind': 'keine Erinnerung',
  'now.answer': 'Antwort: {answer}',
  'now.no_answer': 'keine Antwort',
} as const;

export type MirrorTextKey = keyof typeof de;

const en: Record<MirrorTextKey, string> = {
  'card.title': 'Mirror',
  'card.hint': 'Without a connection to the PC: it leaves the released areas at a place this phone reaches too. Here you see the last state, and changes lie there for the PC until it carries them out.',
  'card.go': 'Set up the mirror',
  'card.failed': 'That could not be set up: {message}',
  'card.used': 'The mirror is in use. What you change counts as done only once the PC carried it out.',
  'card.always': 'Always send at once',
  'card.always_help': 'Otherwise the app asks after creating, and changes wait until you send them on Today.',
  'card.lost': 'This browser does not keep the choice over a restart.',
  'card.leave': 'Back to the PC',
  'status.way': 'Mirror',
  'status.at': 'as of {at}',
  'status.none': 'nothing kept on this device yet',
  'status.offline': 'not reachable right now',
  'status.waiting': '{n} not sent',
  'status.sent': '{n} sent, no answer yet',
  'send.one': 'Send 1 wish',
  'send.many': 'Send {n} wishes',
  'send.sending': 'Sending …',
  'send.failed': 'Sending did not work. The changes stay on the phone and are not lost.',
  'said.kept': 'Kept on this phone: “{label}”. Send it on Today; it is done only once the PC carried it out.',
  'said.sent': 'Sent: “{label}”. It is done only once the PC carried it out.',
  'said.twice': 'An earlier change of it still waits. The PC carries out one after the other and may report the second as a conflict.',
  'needs_pc': 'This needs the PC. The mirror takes new tasks, answers, a status, reminders, lines of minutes, learning points and contacts.',
  'needs_pc.files': 'Files do not go through the mirror. Take them out, or connect to the PC.',
  'files': 'Photos and voice notes need a connection to the PC: the mirror takes no files.',
  'missing': 'The mirror has no more of this than the list shows.',
  'missing.part': 'This is not in the mirror.',
  'read.classes': 'The mirror holds areas that may not be on the phone. Nothing of it was taken.',
  'read.shape': 'This app cannot read what is in the mirror. Nothing of it was taken.',
  'read.future': 'The mirror carries a later time than this phone. Are the clocks of the phone and the PC right?',
  'read.unreached': 'the mirror cannot be reached right now',
  'item.sent': 'It lies there for the PC. Dropping only takes it off this list: the PC may still carry it out.',
  'item.sent_away': 'The answer comes through the mirror while that is in use.',
  'now.title': 'On the PC now',
  'now.at': 'as of {at}',
  'now.status': 'Status: {status}',
  'now.remind': 'Reminder: {day}',
  'now.no_remind': 'no reminder',
  'now.answer': 'Answer: {answer}',
  'now.no_answer': 'no answer',
};

const DICTIONARIES = { de, en } as const;

export type MirrorTranslate = (key: MirrorTextKey, params?: Record<string, string | number>) => string;

export function mirrorTexts(lang: Lang): MirrorTranslate {
  const dictionary = DICTIONARIES[lang];
  return (key, params = {}) => lookup(dictionary, key, params);
}

/** The line of the status bar: the way, from when what is shown is, and what is on its way (MUI-05). */
export function mirrorLine(t: MirrorTranslate, at: string | null, offline: boolean, waiting: number, sent: number): string {
  return [
    t('status.way'),
    at === null ? t('status.none') : t('status.at', { at }),
    ...(offline ? [t('status.offline')] : []),
    ...(waiting > 0 ? [t('status.waiting', { n: waiting })] : []),
    ...(sent > 0 ? [t('status.sent', { n: sent })] : []),
  ].join(' · ');
}
