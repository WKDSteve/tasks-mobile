// The words of the area switcher and of the bars. English and German, like the rest of the page.
import type { Lang } from './i18n';
import type { Area, View } from './areas';

const en = {
  'area.tasks': 'Tasks',
  'area.office': 'Office',
  'area.learn': 'Learn',
  'hint.tasks': 'Today, list, new task, decisions',
  'hint.office': 'Day, meetings, work time, contacts',
  'hint.learn': 'Next step, paths, map, reports',
  'view.today': 'Today',
  'view.list': 'List',
  'view.new': 'New',
  'view.decide': 'Decide',
  'view.day': 'Day',
  'view.meetings': 'Meetings',
  'view.clock': 'Clock',
  'view.contacts': 'Contacts',
  'view.next': 'Next',
  'view.paths': 'Paths',
  'view.map': 'Map',
  'view.read': 'Read',
  switch: 'Switch the area',
  close: 'Close',
};
type AreaTextKey = keyof typeof en;
const de: Record<AreaTextKey, string> = {
  'area.tasks': 'Tasks',
  'area.office': 'Büro',
  'area.learn': 'Lernen',
  'hint.tasks': 'Heute, Liste, neue Task, Entscheidungen',
  'hint.office': 'Tag, Meetings, Arbeitszeit, Kontakte',
  'hint.learn': 'Nächster Schritt, Pfade, Karte, Berichte',
  'view.today': 'Heute',
  'view.list': 'Liste',
  'view.new': 'Neu',
  'view.decide': 'Fragen',
  'view.day': 'Tag',
  'view.meetings': 'Meetings',
  'view.clock': 'Zeit',
  'view.contacts': 'Kontakte',
  'view.next': 'Weiter',
  'view.paths': 'Pfade',
  'view.map': 'Karte',
  'view.read': 'Lesen',
  switch: 'Bereich wechseln',
  close: 'Schließen',
};

export const areaText = (lang: Lang, key: AreaTextKey | `area.${Area}` | `hint.${Area}` | `view.${View}`): string => (lang === 'de' ? de : en)[key];
