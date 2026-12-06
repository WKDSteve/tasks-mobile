// The texts of the competence map, in their own module: they are loaded with the view, not with the start of the page
// (tools/check-bundle-size.mjs). The title stays in i18n.ts, since Lernen and the path name it.

import { lookup } from 'appkit-ui/i18n';
import type { Lang } from './i18n';

const de = {
  'intro': 'Welcher Lernpfad auf welchem aufbaut. Nur lesen; ein Tipp öffnet den Pfad.',
  'offline': 'Die Kompetenzkarte gibt es nur, solange der PC erreichbar ist.',
  'loading': 'Lädt …',
  'none': 'Noch keine Lernpfade in den freigegebenen Bereichen.',
  'no_requires': 'Der Hub schickt diesem Handy noch keine Voraussetzungen und keinen Stand: die Liste zeigt die Pfade ohne sie. Ein neuerer Hub bringt sie mit.',
  'all_done_hidden': 'Alle Pfade sind fertig und ausgeblendet.',
  'show_done': 'Fertige einblenden',
  'hide_done': 'Fertige ausblenden',
  'loose': 'Ohne Projekt',
  'cycle': 'Zyklus: {chain}',
  'cycle_hint': 'Diese Pfade setzen sich gegenseitig voraus. In den Dateien auflösen.',
  'stage.done': 'fertig',
  'stage.doing': 'läuft',
  'stage.waiting': 'wartet',
  'stage.idle': 'nicht begonnen',
  'stage.parked': 'pausiert',
  'waiting_on': 'wartet auf {names}',
  'progress': '{done} von {total}',
  'needs': 'Braucht',
  'needed_by': 'Voraussetzung für',
  'hard': 'hart',
  'soft': 'weich',
  'met': 'erfüllt',
  'open': 'offen',
  'hidden': 'nicht freigegeben',
  'unknown': 'unbekannte Voraussetzung',
  'soft_open': 'Eine weiche Voraussetzung ist noch offen.',
  'mode': 'Darstellung',
  'mode_map': 'Als Karte',
  'mode_list': 'Als Liste',
  'map_label': 'Gezeichnete Kompetenzkarte',
  'map_hint': 'Ein Finger verschiebt, zwei Finger zoomen, ein Tipp auf eine Box öffnet den Pfad.',
  'zoom_in': 'Vergrößern',
  'zoom_out': 'Verkleinern',
  'zoom_fit': 'Ganz zeigen',
  'boxes': 'Boxen der Karte',
  'box_project': 'Projekt',
  'box_hidden': 'nicht freigegebene Voraussetzung',
  'box_unknown': 'unbekannte Voraussetzung',
};

export type MapTextKey = keyof typeof de;

const en: Record<MapTextKey, string> = {
  'intro': 'Which learning path builds on which. Read only; a tap opens the path.',
  'offline': 'The competence map is there only while the PC can be reached.',
  'loading': 'Loading …',
  'none': 'No learning paths in the released areas yet.',
  'no_requires': 'The hub does not send this phone the requirements and stages yet: the list shows the paths without them. A newer hub brings them.',
  'all_done_hidden': 'Every path is finished and hidden.',
  'show_done': 'Show finished',
  'hide_done': 'Hide finished',
  'loose': 'Without a project',
  'cycle': 'Circle: {chain}',
  'cycle_hint': 'These paths require each other. Resolve it in the files.',
  'stage.done': 'finished',
  'stage.doing': 'running',
  'stage.waiting': 'waiting',
  'stage.idle': 'not started',
  'stage.parked': 'paused',
  'waiting_on': 'waiting on {names}',
  'progress': '{done} of {total}',
  'needs': 'Needs',
  'needed_by': 'Required for',
  'hard': 'hard',
  'soft': 'soft',
  'met': 'met',
  'open': 'open',
  'hidden': 'not released',
  'unknown': 'unknown requirement',
  'soft_open': 'A soft requirement is still open.',
  'mode': 'Shown as',
  'mode_map': 'As map',
  'mode_list': 'As list',
  'map_label': 'Drawn competence map',
  'map_hint': 'One finger moves, two fingers zoom, a tap on a box opens the path.',
  'zoom_in': 'Zoom in',
  'zoom_out': 'Zoom out',
  'zoom_fit': 'Show all',
  'boxes': 'Boxes of the map',
  'box_project': 'Project',
  'box_hidden': 'requirement not released',
  'box_unknown': 'unknown requirement',
};

export const MAP_TEXTS = { de, en } as const;

export type MapTranslate = (key: MapTextKey, params?: Record<string, string | number>) => string;

/** The texts of the map in `lang`, `{name}` replaced by its parameter. */
export function mapTranslator(lang: Lang): MapTranslate {
  const dictionary = MAP_TEXTS[lang];
  return (key, params = {}) => lookup(dictionary, key, params);
}
