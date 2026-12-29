// The copy of the short report that stays on the phone. The start of the page needs this part alone; how a report is
// read (`brief.ts`) comes with its view.

import { freshAt } from './storage';

const KEPT = 'tasks-mobile.brief';

/** The last answer read, for a phone without its PC; goes with the pairing, and when the PC gives none any more. */
export interface Kept {
  at: number;
  from: number;
  to: number;
  doc: unknown;
  decisions: unknown;
}

export function keepBrief(kept: Kept): void {
  try {
    localStorage.setItem(KEPT, JSON.stringify(kept));
  } catch {
    // Full or closed storage: nothing to show offline.
  }
}

/** The kept answer; one too old to show (MOB-08), or in another form, is deleted. */
export function keptBrief(now: Date): Kept | null {
  try {
    const kept = JSON.parse(localStorage.getItem(KEPT) ?? 'null') as Kept | null;
    if (kept && [kept.at, kept.from, kept.to].every(Number.isFinite) && freshAt(kept.at, now)) return kept;
  } catch {
    // Not readable: gone with the rest below.
  }
  forgetBrief();
  return null;
}

export function forgetBrief(): void {
  try {
    localStorage.removeItem(KEPT);
  } catch {
    // Nothing was kept there then.
  }
}
