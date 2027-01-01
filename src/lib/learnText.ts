// The text of a learning path (its introduction, the note of a point, a part of an exercise) as the page draws it: read
// as Markdown, with the references inside it. What the phone knows (an open task, a learning path of a shown area) is
// a link of the page. A link to a file on the PC (a book, a cheatsheet, a source file) cannot be followed here: a page
// in a browser reaches no folder of the phone or the PC. Its words stay, and the file is named below the text with its
// repository and page, instead of a link that leads nowhere. What the hub lists for this text (`linked_files`) is a
// reference of the page again: a tap asks how to open it (linked.svelte.ts).

import { parseMarkdown, type Block, type RefTarget } from 'appkit-ui/markdown';
import { markHidden } from 'appkit-ui/text';
import { pageOf, placeOf } from './linkedFiles';
import type { LinkedFile } from './types';

export interface PcFile {
  /** The path as it stands below the folder of the repositories, or below the vault: `Literatur/…/Book.pdf`. */
  path: string;
  /** The page of a PDF (`#page=68`). */
  page: number | null;
}

/** What the phone can open, by id. */
export interface Known {
  /** The area of the path the text belongs to: `../tasks/x.md` means a task of it. */
  area: string;
  tasks: ReadonlySet<string>;
  paths: ReadonlySet<string>;
  /** The keys of the points of the path the text belongs to: `#key` leads to one. */
  points: ReadonlySet<string>;
  /** The files of the PC the hub hands on for this text. */
  linked?: readonly LinkedFile[];
}

export interface LearnText {
  blocks: Block[];
  files: PcFile[];
  /** The pictures of the text the hub hands on: the address the text draws (`src`), the file, and its description. */
  pictures: { src: string; alt: string; file: LinkedFile }[];
}

function known(id: string, ids: Known): RefTarget | null {
  const kind = ids.tasks.has(id) ? 'task' : ids.paths.has(id) ? 'path' : null;
  return kind === null ? null : { kind, href: `#${kind}=${encodeURIComponent(id)}` };
}

/** What a tap on a drawn reference opens; null for a route that is none of these. */
export function openedBy(href: string): { kind: 'task' | 'path' | 'point' | 'file'; id: string } | null {
  const m = /^#(task|path|point|file)=(.+)$/.exec(href);
  if (!m) return null;
  try {
    return { kind: m[1] as 'task' | 'path' | 'point' | 'file', id: decodeURIComponent(m[2]!) };
  } catch {
    return null;
  }
}

/** A relative address taken apart; null for a web address, a place in this text or a path from the root. */
function relative(raw: string): { up: number; parts: string[]; hash: string } | null {
  if (/^([a-z][a-z0-9+.-]*:|\/|#)/i.test(raw) || raw.includes('\\')) return null;
  const at = raw.indexOf('#');
  const parts = (at < 0 ? raw : raw.slice(0, at)).split('/').filter((p) => p !== '.' && p !== '');
  let up = 0;
  while (parts[up] === '..') up += 1;
  const rest = parts.slice(up);
  return rest.length === 0 || rest.includes('..') ? null : { up, parts: rest, hash: at < 0 ? '' : raw.slice(at + 1) };
}

/** The ids the file of a task or a path may have: `[<area>/ROADMAP/](tasks|paths)/<name>.md`, or a file beside this one. */
function idsOf(parts: string[], area: string): string[] {
  const name = /^(.+)\.md$/.exec(parts.at(-1)!)?.[1];
  if (name === undefined) return [];
  const folder = parts.findIndex((p) => p === 'tasks' || p === 'paths');
  if (folder < 0) return parts.length === 1 ? [`${area}/${name}`] : [];
  const before = parts.slice(0, folder);
  if (before.at(-1) === 'ROADMAP') before.pop();
  return before.length > 1 ? [] : [`${before[0] ?? area}/${name}`];
}

export function learnText(source: string, ids: Known): LearnText {
  const linked = ids.linked ?? [];
  const files = new Map<string, PcFile>();
  const refs = (raw: string, where: 'text' | 'code' | 'link'): RefTarget | null => {
    const direct = known(raw, ids);
    if (direct !== null || where !== 'link') return direct;
    if (raw.startsWith('#') && ids.points.has(raw.slice(1))) return { kind: 'point', href: `#point=${encodeURIComponent(raw.slice(1))}` };
    const found = relative(raw);
    if (found === null) return null;
    for (const id of idsOf(found.parts, ids.area)) {
      const target = known(id, ids);
      if (target !== null) return target;
    }
    if (placeOf(linked, raw) !== null) return { kind: 'file', href: `#file=${encodeURIComponent(raw)}` };
    // A file beside the text (`assets/x.svg`) is no source of its own to look up.
    if (found.up > 0) {
      const file: PcFile = { path: found.parts.join('/'), page: pageOf(found.hash) };
      files.set(`${file.path}#${file.page ?? ''}`, file);
    }
    return null;
  };
  const blocks = parseMarkdown(markHidden(source), { refs, assets: true });
  return { blocks, files: [...files.values()], pictures: linked.length === 0 ? [] : picturesIn(blocks, linked) };
}

/** The pictures anywhere in the read text that the hub lists, each once. */
function picturesIn(blocks: Block[], linked: readonly LinkedFile[]): LearnText['pictures'] {
  const found = new Map<string, LearnText['pictures'][number]>();
  const look = (value: unknown): void => {
    if (typeof value !== 'object' || value === null) return;
    const { t, src, alt } = value as { t?: unknown; src?: unknown; alt?: unknown };
    if (t === 'image' && typeof src === 'string') {
      const file = placeOf(linked, src)?.file;
      if (file) found.set(src, { src, alt: typeof alt === 'string' ? alt : '', file });
    }
    Object.values(value).forEach(look);
  };
  look(blocks);
  return [...found.values()];
}
