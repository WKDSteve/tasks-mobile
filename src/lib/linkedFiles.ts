// The files on the PC a text of the vault links to (`linked_files` of a task and a path), as the page reads them: which
// of them a link means, what it is called, and what the phone can do with it. No state and no request here
// (linked.svelte.ts).

import { MAX_PHONE_BYTES } from './recording';
import type { LinkedFile } from './types';

/** A link of a text that leads to a listed file: the file, and the place in it (`page=68`, empty: none). */
export interface FilePlace {
  file: LinkedFile;
  place: string;
}

/** `%20` and a space are the same link: the reader of Markdown writes one where the text has the other. */
function plain(link: string): string {
  try {
    return decodeURIComponent(link);
  } catch {
    return link;
  }
}

/** The listed file the link `raw` of a text means; null: none, the phone does not get it. */
export function placeOf(files: readonly LinkedFile[], raw: string): FilePlace | null {
  const at = raw.indexOf('#');
  const link = plain(at < 0 ? raw : raw.slice(0, at));
  const file = files.find((f) => plain(f.link) === link || plain(f.link) === `./${link}`);
  return file === undefined ? null : { file, place: at < 0 ? '' : raw.slice(at + 1) };
}

/** What the file is called: the last part of its link. */
export function nameOf(file: LinkedFile): string {
  return plain(file.link.slice(file.link.lastIndexOf('/') + 1));
}

/** The page of a PDF the place names (`page=68`), or null. */
export function pageOf(place: string): number | null {
  const page = /(?:^|&)page=(\d{1,5})(?:&|$)/.exec(place)?.[1];
  return page === undefined ? null : Number(page);
}

const PICTURES: readonly string[] = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'];

export function isPicture(file: LinkedFile): boolean {
  const name = nameOf(file);
  return PICTURES.includes(name.slice(name.lastIndexOf('.') + 1).toLowerCase());
}

/** Why the file cannot be loaded now; null: it can. `no_way`: this app never carries the bytes of a file. */
export type NoLoad = 'no_way' | 'missing' | 'too_large' | 'offline';

export function noLoad(file: LinkedFile, here: { shell: boolean; live: boolean }): NoLoad | null {
  if (here.shell) return 'no_way';
  if (file.size === null) return 'missing';
  if (file.size > MAX_PHONE_BYTES) return 'too_large';
  return here.live ? null : 'offline';
}

/**
 * The type a loaded file gets in the page, and whether the browser may open it as a page of its own. A page made of a
 * blob has the origin of this app, so only what cannot run a script is opened (a PDF, plain text, a pixel picture).
 * Everything else can only be saved: as bytes, so that its address opened in a tab is a download too. An SVG is
 * (`isDrawing`) shown as a pixel picture made of it: the address of an `<img>` can be opened in a tab by a long press,
 * and there an SVG is a page that runs its scripts without the policy of this one (measured in tasks-desktop,
 * `docs/SECURITY.md`, "An SVG of one's own").
 */
export function shownAs(type: string): { type: string; opens: boolean } {
  const kind = type.split(';')[0]!.trim().toLowerCase();
  if (kind === 'text/plain') return { type: 'text/plain;charset=utf-8', opens: true };
  if (['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(kind)) return { type: kind, opens: true };
  return { type: 'application/octet-stream', opens: false };
}

export const isDrawing = (type: string): boolean => type.split(';')[0]!.trim().toLowerCase() === 'image/svg+xml';
