// The names of the parts of the views that show one part at a time (MUI-09), loaded with the first of those views.
import { pageLang } from './format';

const en = {
  next: 'Next',
  questions: 'Questions',
  figures: 'Figures',
  points: 'Points',
  about: 'About the path',
  more: 'More …',
  openLink: 'Open',
  minutes: 'Minutes',
  agenda: 'Agenda',
  people: 'People',
  followups: 'Follow-ups',
  notes: 'Notes',
  meetings: 'Meetings',
  list: 'List',
  grid: 'Hours',
  now: 'Now',
  today: 'Today',
  parts: 'Parts of this view',
  filter: 'Filter',
};
type Key = keyof typeof en;
const de: Record<Key, string> = {
  next: 'Weiter',
  questions: 'Fragen',
  figures: 'Zahlen',
  points: 'Punkte',
  about: 'Über den Pfad',
  more: 'Mehr …',
  openLink: 'Öffnen',
  minutes: 'Mitschrift',
  agenda: 'Agenda',
  people: 'Teilnehmer',
  followups: 'Folgepunkte',
  notes: 'Notizen',
  meetings: 'Meetings',
  list: 'Liste',
  grid: 'Stunden',
  now: 'Jetzt',
  today: 'Heute',
  parts: 'Teile dieser Ansicht',
  filter: 'Filter',
};

export const partText = (key: Key): string => (pageLang() === 'de' ? de : en)[key];
