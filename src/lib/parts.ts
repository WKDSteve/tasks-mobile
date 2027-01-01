// The parts of a view that shows one at a time: a part that is gone leads back to the first, and the keys of the tab list.
export interface Part {
  id: string;
  label: string;
  /** What waits in it; 0 and nothing are not shown. */
  count?: number | undefined;
}

/** The part that is shown: the chosen one while it is there, else the first. */
export const shownPart = (parts: readonly Part[], chosen: string): string => (parts.some((p) => p.id === chosen) ? chosen : (parts[0]?.id ?? ''));

/** Where a key leads from `current`; null: the key is none of the tab list. Left and right go round. */
export function partForKey(parts: readonly Part[], current: string, key: string): string | null {
  const at = parts.findIndex((p) => p.id === current);
  const to = key === 'ArrowRight' ? at + 1 : key === 'ArrowLeft' ? at - 1 : key === 'Home' ? 0 : key === 'End' ? parts.length - 1 : null;
  return to === null || parts.length === 0 ? null : parts[(to + parts.length) % parts.length]!.id;
}
