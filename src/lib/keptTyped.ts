// What was typed and not sent yet, carried over the reload that a new version asks for: the texts of typed.svelte.ts
// and the forms that register here. It lies in the storage of this tab only from the tap on "Update" until the new page
// has read it. The new-task form has its own, longer-lived draft (`draftStore`).

import { minutesLine, pointReason, pointResult } from './typed.svelte';

const KEY = 'tasks-mobile-typed';

const stores: Record<string, Record<string, unknown>> = { minutesLine, pointReason, pointResult };
const forms = new Map<string, () => Record<string, unknown>>();

/** `base` with the fields of `kept` that have the same type (what the storage holds is not taken on trust). */
export function laidOver<T extends object>(base: T, kept: unknown): T {
  const out = { ...base };
  if (typeof kept !== 'object' || kept === null) return out;
  for (const key of Object.keys(base) as (keyof T)[]) {
    const value = (kept as T)[key];
    if (typeof value === typeof base[key] && typeof value !== 'object') out[key] = value;
  }
  return out;
}

function readBack(): Record<string, unknown> {
  try {
    const text = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
    const kept: unknown = JSON.parse(text ?? '{}');
    return typeof kept === 'object' && kept !== null ? (kept as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

const back = readBack();
for (const [name, store] of Object.entries(stores)) {
  // Typed again before this part of the page was there: the newer text stays.
  if (store['text'] !== '') continue;
  const { state } = (back[name] ?? {}) as { state?: unknown };
  Object.assign(store, laidOver(store, back[name]));
  if (name === 'pointReason' && (state === 'seen' || state === 'dropped')) store['state'] = state;
}
// The sheet of an exercise opens by a tap, with the text in it.
pointResult.open = false;

/** What the form `name` held before the reload (once), laid over `base`. */
export function takeKept<T extends object>(name: string, base: T): T {
  const kept = back[name];
  delete back[name];
  return laidOver(base, kept);
}

/** The form `name` is open: `read` gives what is in it. Returns the end of it. */
export function keepsForm(name: string, read: () => object): () => void {
  forms.set(name, read as () => Record<string, unknown>);
  return () => forms.delete(name);
}

/** Every text a reload keeps right now, by its store or form. */
export function typedNow(): Record<string, Record<string, unknown>> {
  // Read back and not shown yet (its form was not opened again): kept over the next reload too.
  const now: Record<string, Record<string, unknown>> = {};
  for (const [name, kept] of Object.entries(back)) if (!(name in stores)) now[name] = kept as Record<string, unknown>;
  for (const [name, store] of Object.entries(stores)) if (store['text'] !== '') now[name] = { ...store };
  for (const [name, read] of forms) now[name] = { ...read() };
  return now;
}

/** Puts the typed texts into the storage of the tab; false: it takes nothing, a reload would lose them. */
export function keepTyped(typed: Record<string, unknown>): boolean {
  try {
    if (Object.keys(typed).length > 0) sessionStorage.setItem(KEY, JSON.stringify(typed));
    return true;
  } catch {
    return false;
  }
}

/** Whether a reload would lose the text of one of `fields` (typed into since the page runs, still shown, not kept). */
export function wouldLose(fields: Iterable<{ value: string; isConnected: boolean }>, kept: readonly string[]): boolean {
  for (const field of fields) if (field.isConnected && field.value.trim() !== '' && !kept.includes(field.value)) return true;
  return false;
}
