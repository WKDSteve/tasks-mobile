// The texts of the working order, in their own module: they are loaded with the view, not with the start of the page
// (tools/check-bundle-size.mjs). The name of the view stays in i18n.ts, since the list names it.

import { lookup } from 'appkit-ui/i18n';
import type { Lang } from './i18n';

const de = {
  'intro': 'Die offenen Tasks eines Bereichs in der Reihenfolge, in der sie dran sind.',
  'back': 'Liste',
  'area': 'Bereich',
  'variant': 'Zuerst',
  'variant.default': 'das Wichtigste',
  'variant.quick': 'schnelle Gewinne',
  'loading': 'Lädt …',
  'as_of': 'Stand {time}: der PC ist nicht erreichbar.',
  'as_of_failed': 'Stand {time}: neu lesen hat nicht geklappt.',
  'offline': 'Der PC ist nicht erreichbar, und für diesen Bereich liegt keine Reihenfolge auf dem Handy.',
  'refused': 'Dieser PC gibt dem Handy die Arbeitsreihenfolge noch nicht. Ein neuerer Hub bringt sie mit.',
  'failed': 'Das ließ sich nicht lesen.',
  'retry': 'Nochmal versuchen',
  'none': 'In diesem Bereich ist gerade nichts zu beginnen.',
  'partial': 'Der PC konnte nicht alles lesen: hier fehlt etwas.',
  'held': 'Kann noch nicht begonnen werden',
  'held.cycle': 'Wartet im Kreis: Tasks warten aufeinander.',
  'held.parked': 'Geparkt.',
  'held.decision': 'Wartet auf eine Entscheidung.',
  'held.unknown_status': 'Der Status ist nicht bekannt.',
  'held.unknown_blocker': 'Wartet auf eine Task, die es nicht gibt.',
  'held.external': 'Wartet auf eine Task aus einem anderen Bereich.',
  'held.start': 'Beginnt erst später.',
  'held.start_on': 'Beginnt am {day}.',
  'held.blocked': 'Wartet auf eine andere Task.',
  'held.unknown': 'Der Grund ist dieser Seite nicht bekannt.',
  'arrange': 'Reihenfolge ändern',
  'done': 'Fertig',
  'arrange_default': 'Verschoben wird in „das Wichtigste“.',
  'up_of': '{task}: eins nach oben',
  'down_of': '{task}: eins nach unten',
  'top_of': '{task}: ganz nach oben',
  'moved': 'Verschoben.',
  'undo': 'Rückgängig',
  'undone': 'Zurückgestellt.',
  'moved_on_pc': 'Am PC hat sich inzwischen etwas geändert. Hier steht jetzt sein Stand, nichts wurde verschoben.',
  'not_possible': 'Dort geht es nicht: die Engine lässt diesen Platz nicht zu.',
  'waits_first': 'Dort geht es nicht: was auf „{task}“ wartet, kann nicht davor stehen.',
  'no_place': 'Dort geht es nicht: neben „{task}“ lässt die Engine keinen Platz zu (andere Priorität, oder „{task}“ hat keinen Platz in der Reihenfolge).',
  'too_old': 'Dieser PC lässt das Handy noch nicht umsortieren.',
  'move_failed': 'Das Verschieben hat nicht geklappt. Hier steht der Stand, der sich lesen ließ.',
  'no_version': 'Die Task muss erst neu gelesen werden.',
  'confirm': 'Das schreibt {n} Dateien. Verschieben?',
  'move': 'Verschieben',
  'cancel': 'Abbrechen',
  'waits_for': 'Wartet auf: {tasks}',
};

export type WorkOrderTextKey = keyof typeof de;

const en: Record<WorkOrderTextKey, string> = {
  'intro': 'The open tasks of an area in the order they are due to be worked on.',
  'back': 'List',
  'area': 'Area',
  'variant': 'First',
  'variant.default': 'the most important',
  'variant.quick': 'quick wins',
  'loading': 'Loading …',
  'as_of': 'As of {time}: the PC cannot be reached.',
  'as_of_failed': 'As of {time}: reading it again failed.',
  'offline': 'The PC cannot be reached, and the phone holds no order of this area.',
  'refused': 'This PC does not give the phone the working order yet. A newer hub brings it.',
  'failed': 'This could not be read.',
  'retry': 'Try again',
  'none': 'Nothing can be started in this area right now.',
  'partial': 'The PC could not read everything: something is missing here.',
  'held': 'Cannot be started yet',
  'held.cycle': 'Waits in a circle: tasks wait for each other.',
  'held.parked': 'Parked.',
  'held.decision': 'Waits for a decision.',
  'held.unknown_status': 'Its status is not known.',
  'held.unknown_blocker': 'Waits for a task that does not exist.',
  'held.external': 'Waits for a task of another area.',
  'held.start': 'Starts later.',
  'held.start_on': 'Starts on {day}.',
  'held.blocked': 'Waits for another task.',
  'held.unknown': 'This page does not know the reason.',
  'arrange': 'Change the order',
  'done': 'Done',
  'arrange_default': 'Tasks are moved in “the most important”.',
  'up_of': '{task}: one up',
  'down_of': '{task}: one down',
  'top_of': '{task}: to the top',
  'moved': 'Moved.',
  'undo': 'Undo',
  'undone': 'Put back.',
  'moved_on_pc': 'The PC changed something meanwhile. This is its state now, nothing was moved.',
  'not_possible': 'Not there: the engine does not allow this place.',
  'waits_first': 'Not there: what waits for “{task}” cannot go before it.',
  'no_place': 'Not there: the engine allows no place beside “{task}” (another priority, or “{task}” has no place in the order).',
  'too_old': 'This PC does not let the phone change the order yet.',
  'move_failed': 'Moving did not work. This is the state that could be read.',
  'no_version': 'The task has to be read again first.',
  'confirm': 'This writes {n} files. Move?',
  'move': 'Move',
  'cancel': 'Cancel',
  'waits_for': 'Waits for: {tasks}',
};

export const WORK_ORDER_TEXTS = { de, en } as const;

export type WorkOrderTranslate = (key: WorkOrderTextKey, params?: Record<string, string | number>) => string;

/** The texts of the working order in `lang`, `{name}` replaced by its parameter. */
export function workOrderTranslator(lang: Lang): WorkOrderTranslate {
  const dictionary = WORK_ORDER_TEXTS[lang];
  return (key, params = {}) => lookup(dictionary, key, params);
}
