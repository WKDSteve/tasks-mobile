// "Update automatically": the choice of this device (off until it is made), what the page remembers of it, and when a
// newer page may be taken without a tap. What is taken is what the hub serves; the hub itself is updated on the PC.

import { formHolds } from './capture';
import type { App } from './app.svelte';

const CHOICE = 'tasks-mobile-auto-update';
const HINT = 'tasks-mobile-auto-update-hint';
const TRIED = 'tasks-mobile-auto-update-tried';

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Whether the browser kept it. */
function write(key: string, value: string | null): boolean {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export const isAuto = (): boolean => read(CHOICE) === '1';
export const setAuto = (on: boolean): boolean => write(CHOICE, on ? '1' : null);

/** The bar names the choice once: until it was answered, or the choice was made. */
export const hintDue = (): boolean => !isAuto() && read(HINT) === null;
export const hintSeen = (): void => void write(HINT, '1');

/**
 * Whether the page may take `version` (the built files of the newer page) by itself now, and notes that it does: each
 * version is tried once, so that a hub whose page does not arrive never makes the app reload again and again. A
 * browser that does not keep the note takes nothing by itself.
 */
export function mayTry(version: string): boolean {
  return read(TRIED) !== version && write(TRIED, version);
}

/** Whether the running page is the one taken by itself (said once). */
export function justTaken(running: readonly string[]): boolean {
  const tried = read(TRIED);
  if (!tried || !tried.split(' ').every((name) => running.includes(name))) return false;
  write(TRIED, null);
  return true;
}

/**
 * Nothing is in the way of a reload: the page shows Today, where it starts anyway, no text is typed anywhere, nothing is
 * being written or sent, nothing is being recorded, no dialog is open.
 */
export function atRest(app: Pick<App, 'screen' | 'busy' | 'form' | 'pending'>, typed: Record<string, unknown>, recordingOrDialog: boolean): boolean {
  return (
    app.screen === 'today' && !app.busy && !recordingOrDialog && Object.keys(typed).length === 0 && !formHolds(app.form) && !app.pending.some((p) => p.state === 'sending')
  );
}
