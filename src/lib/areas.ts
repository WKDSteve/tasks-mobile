// The three areas of the page (Tasks, Office, Learn) and the targets of their bottom bars. Which screen belongs where
// stands here alone: the bar, the address and the remembered area all ask this table.
//
// The address of a target is `#area=office&view=contacts`; `#area=office` is the first target of the area. A screen
// that lies deeper (a contact, a path) has the address of its target. A task, the queue and the pairing belong to no
// area: the one that was shown stays.
import { hasPairing, readRoute, routeHash } from 'appkit-ui/route';
import type { Screen } from './app.svelte';

export type Area = 'tasks' | 'office' | 'learn';
export const AREAS: readonly Area[] = ['tasks', 'office', 'learn'];
export type View = 'today' | 'list' | 'new' | 'decide' | 'day' | 'meetings' | 'clock' | 'contacts' | 'next' | 'paths' | 'map' | 'read';

export interface Place {
  area: Area;
  view: View;
}

/** The targets of each bar in their order, each with the screens it stands for (the first is the target itself). */
export const TARGETS: Readonly<Record<Area, readonly (readonly [View, ...Screen[]])[]>> = {
  tasks: [
    ['today', 'today', 'checklists', 'checklist', 'milestone', 'brief'],
    ['list', 'list', 'taskcalendar', 'workorder'],
    ['new', 'capture'],
    ['decide', 'decisions'],
  ],
  office: [
    ['day', 'meetingday'],
    ['meetings', 'meetings', 'meeting'],
    ['clock', 'worktime'],
    ['contacts', 'contacts', 'contact', 'contactform'],
  ],
  learn: [
    ['next', 'learn', 'questions'],
    ['paths', 'paths', 'path'],
    ['map', 'pathmap'],
    ['read', 'reports'],
  ],
};

/** The place of a screen; null: it belongs to no area. */
export function placeOf(screen: Screen): Place | null {
  for (const area of AREAS) for (const [view, ...screens] of TARGETS[area]) if (screens.includes(screen)) return { area, view };
  return null;
}

/** The screen a target opens with. */
export const screenOf = ({ area, view }: Place): Screen => TARGETS[area].find(([name]) => name === view)![1]!;

/** Whose colour a screen has: that of its area; the start page and the lists have one of their own; a task is a task
    wherever it was opened from; the queue, the device and the pairing have none. */
export type Tone = Area | 'start' | 'lists' | 'plain';
export function toneOf(screen: Screen): Tone {
  if (screen === 'today') return 'start';
  if (screen === 'checklists' || screen === 'checklist') return 'lists';
  return screen === 'task' ? 'tasks' : (placeOf(screen)?.area ?? 'plain');
}

/** The place two words name, or null. Without a view: the first target of the area. */
export function placeNamed(area: string | null | undefined, view?: string): Place | null {
  const known = AREAS.find((a) => a === area);
  if (!known) return null;
  const target = TARGETS[known].find(([name]) => name === view) ?? TARGETS[known][0]!;
  return { area: known, view: target[0] };
}

export function placeFromHash(hash: string): Place | null {
  const { area, view } = readRoute(hash);
  return placeNamed(area, view);
}

/** The fragment that names the place; null: the one there is a pairing's and stays alone. */
export const hashOfPlace = (place: Place, now: string): string | null => (hasPairing(now) ? null : routeHash({ area: place.area, view: place.view }));
