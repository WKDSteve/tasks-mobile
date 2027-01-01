// The words of the area switcher and of the bars. English and German, like the rest of the page.
import type { Lang } from './i18n';
import type { Area, View } from './areas';

const en = {
  'area.tasks': 'Tasks',
  'area.office': 'Office',
  'area.learn': 'Learn',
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
  home: 'Home',
  task: 'Task',
  menu: 'Menu',
  search: 'Search',
  device: 'Waiting and device',
  close: 'Close',
};
type AreaTextKey = keyof typeof en;
const de: Record<AreaTextKey, string> = {
  'area.tasks': 'Tasks',
  'area.office': 'Büro',
  'area.learn': 'Lernen',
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
  home: 'Start',
  task: 'Task',
  menu: 'Menü',
  search: 'Suchen',
  device: 'Wartet und Gerät',
  close: 'Schließen',
};

export const areaText = (lang: Lang, key: AreaTextKey | `area.${Area}` | `view.${View}`): string => (lang === 'de' ? de : en)[key];
