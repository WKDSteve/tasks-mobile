// The texts of the screen of a milestone, in their own module: they load with the screen (a tapped notice), not with
// the start of the page (tools/check-bundle-size.mjs).

import { lookup } from 'appkit-ui/i18n';
import type { Lang } from './i18n';

const de = {
  title: 'Meilenstein',
  cheer: 'Geschafft!',
  reached: 'Meilenstein erreicht',
  reached_on: 'Erreicht am {date}',
  due: 'Ziel war der {date}',
  members: '{done} von {total} Bestandteilen fertig',
  member_done: 'fertig',
  member_open: 'offen',
  member_hidden: 'ein Bestandteil, der hier nicht freigegeben ist',
  not_reached: 'Dieser Meilenstein gilt nicht mehr als erreicht: ein Bestandteil ist wieder offen.',
  loading: 'Lädt …',
  offline: 'Die Einzelheiten kommen, sobald der PC erreichbar ist.',
  not_here: 'Die Einzelheiten zeigt der PC: dieses Handy bekommt sie nicht (ein älterer Hub, oder der Meilenstein ist nicht mehr da).',
  back: 'Heute',
};

export type MilestoneTextKey = keyof typeof de;

const en: Record<MilestoneTextKey, string> = {
  title: 'Milestone',
  cheer: 'Well done!',
  reached: 'Milestone reached',
  reached_on: 'Reached on {date}',
  due: 'The goal was {date}',
  members: '{done} of {total} parts finished',
  member_done: 'finished',
  member_open: 'open',
  member_hidden: 'a part that is not released here',
  not_reached: 'This milestone no longer counts as reached: a part is open again.',
  loading: 'Loading …',
  offline: 'The details come as soon as the PC can be reached.',
  not_here: 'The details are on the PC: this phone is not given them (an older hub, or the milestone is no longer there).',
  back: 'Today',
};

export const MILESTONE_TEXTS = { de, en } as const;

export type MilestoneTranslate = (key: MilestoneTextKey, params?: Record<string, string | number>) => string;

/** The texts of the milestone screen in `lang`, `{name}` replaced by its parameter. */
export function milestoneTranslator(lang: Lang): MilestoneTranslate {
  const dictionary = MILESTONE_TEXTS[lang];
  return (key, params = {}) => lookup(dictionary, key, params);
}
