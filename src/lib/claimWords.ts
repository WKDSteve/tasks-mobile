// The words of a claim (who, on which machine, where, until when), loaded with the line that shows them. The claim is
// still as the hub sent it: every part is checked here, and one of another shape is left out.

import { markHidden } from 'appkit-ui/text';
import { dateTimeText } from './format';
import type { Lang } from './i18n';
import type { TaskBrief } from './types';

type Part = Record<string, unknown>;

const words = {
  de: { workstation: 'Workstation', private: 'privat', on: 'läuft auf', chat: 'Chat', until: 'bis' },
  en: { workstation: 'workstation', private: 'private', on: 'runs on', chat: 'chat', until: 'until' },
};

const text = (value: unknown): string => (typeof value === 'string' ? markHidden(value.slice(0, 200)) : '');
const part = (value: unknown): Part => (typeof value === 'object' && value !== null ? (value as Part) : {});

/** The parts of a claim that it says, in the order of the page of the PC. */
export function claimWords(claim: NonNullable<TaskBrief['claim']>, lang: Lang): string[] {
  const w = words[lang];
  const role = claim['role'] === 'workstation' || claim['role'] === 'private' ? w[claim['role']] : '';
  const host = text(claim['host']);
  const where = part(claim['where']);
  const place = text(where['text']) || [where['repo'], where['worktree'], where['branch']].map(text).filter(Boolean).join(', ');
  const on = text(claim['on']);
  const chat = text(part(claim['session'])['title']);
  return [
    text(claim['by']),
    host && role ? `${host} (${role})` : host || role,
    place,
    on && `${w.on} ${on}`,
    chat && `${w.chat} ${chat}`,
    `${w.until} ${dateTimeText(Date.parse(String(claim['until'])))}`,
  ].filter(Boolean);
}
