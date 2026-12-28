// The shortcuts of the app icon (`shortcuts` of public/manifest.webmanifest): a long press on the icon of the installed
// app offers them where the browser can. They open the page with `?go=<name>`. Each place is in the page too: they are
// never the only way.

export const SHORTCUTS = ['new', 'day', 'next'] as const;
export type Shortcut = (typeof SHORTCUTS)[number];

/** The place the address asks for, or null: only a name of the list. */
export function shortcutFromAddress(search: string): Shortcut | null {
  const go = new URLSearchParams(search).get('go');
  return SHORTCUTS.find((s) => s === go) ?? null;
}
