// A tap on a file of the PC a text links to: which file the page asks about, what of it is loaded, and the choice this
// device remembers. Nothing is read from the PC before a person said so, in the dialog (views/LinkedFile.svelte) or by
// the remembered choice "load". What is loaded lies in the memory of the page only, until the text is left.

import { sourceHolder, type SourceHolder } from 'appkit-ui/video-source';
import type { App } from './app.svelte';
import { isDrawing, isPicture, shownAs, type FilePlace } from './linkedFiles';
import { linkedPartsOf, MAX_PHONE_BYTES, readRecording, RecordingError, type RecordingProblem } from './recording';

/** What a tap does: ask each time, open GitHub, or load from the PC. */
export type Way = 'ask' | 'github' | 'load';
export const WAYS: readonly Way[] = ['ask', 'github', 'load'];
const CHOICE = 'tasks-mobile-linked-files';

export function chosenWay(): Way {
  try {
    const kept = localStorage.getItem(CHOICE);
    return WAYS.find((w) => w === kept) ?? 'ask';
  } catch {
    return 'ask';
  }
}

/** Whether the browser kept it. */
export function chooseWay(way: Way): boolean {
  try {
    if (way === 'ask') localStorage.removeItem(CHOICE);
    else localStorage.setItem(CHOICE, way);
    return true;
  } catch {
    return false;
  }
}

/** The text a link stands in. */
export interface Owner {
  kind: 'task' | 'path';
  id: string;
}

export interface Asked extends FilePlace {
  owner: Owner;
  /** A picture of the text: once loaded it is drawn where the text has it, and the dialog closes. */
  inText: boolean;
}

/**
 * A loaded file: its address in the page, whether the browser may open it as a page of its own, and the address of the
 * picture to draw (for an SVG one of pixels, `shownAs`), null for none.
 */
export interface Loaded {
  url: string;
  opens: boolean;
  picture: string | null;
}

export const linked = $state<{ asked: Asked | null; loaded: Record<string, Loaded> }>({ asked: null, loaded: {} });
const holders = new Map<string, { holder: SourceHolder; picture: boolean; drawing?: string }>();

const keyOf = (owner: Owner, link: string): string => `${owner.kind}\n${owner.id}\n${link}`;
export const loadedOf = (owner: Owner, link: string): Loaded | null => linked.loaded[keyOf(owner, link)] ?? null;

/** A tap on the file: GitHub at once where that is the choice and the file has a page there, else the dialog. */
export function tapped(asked: Asked): void {
  if (chosenWay() === 'github' && asked.file.github !== null && loadedOf(asked.owner, asked.file.link) === null) {
    const a = document.createElement('a');
    a.href = asked.file.github;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.click();
    return;
  }
  linked.asked = asked;
}

function drop(key: string): void {
  const held = holders.get(key);
  held?.holder.close();
  if (held?.drawing !== undefined) URL.revokeObjectURL(held.drawing);
  holders.delete(key);
  delete linked.loaded[key];
}

/** The longest side of the pixel picture of a drawing, in pixels. */
const DRAWN_SIDE = 2048;

/** A drawing (SVG) as a pixel picture, large enough to be read on a phone. */
async function drawn(svg: Blob): Promise<Blob> {
  const url = URL.createObjectURL(svg);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = DRAWN_SIDE / Math.max(image.naturalWidth, image.naturalHeight, 1);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve, reject) => canvas.toBlob((png) => (png ? resolve(png) : reject(new Error('not drawn'))), 'image/png'));
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Read the file from the PC; null: it is loaded (`loadedOf`), `gone`: the reading was stopped meanwhile. */
export async function load(app: Pick<App, 'recording'>, asked: Asked, progress: (done: number, total: number | null) => void): Promise<RecordingProblem | 'too_large' | 'gone' | null> {
  const key = keyOf(asked.owner, asked.file.link);
  const picture = isPicture(asked.file);
  // A book may be large: one at a time. Pictures of the text stay beside each other.
  for (const [other, held] of holders) if (other === key || (!picture && !held.picture)) drop(other);
  const holder = sourceHolder(URL, MAX_PHONE_BYTES);
  const mine: { holder: SourceHolder; picture: boolean; drawing?: string } = { holder, picture };
  holders.set(key, mine);
  let opens = false;
  let pixels: Blob | null = null;
  const request = linkedPartsOf((query, init) => app.recording(query, init), asked.owner.kind, asked.owner.id, asked.file.link);
  const answer = await holder.open(async (signal, heard) => {
    const read = await readRecording(request, signal, heard);
    const as = shownAs(read.type);
    opens = as.opens;
    // one the browser cannot draw can still be saved
    if (isDrawing(read.type)) pixels = await drawn(read).catch(() => null);
    return read.slice(0, read.size, as.type);
  }, progress);
  if (answer === 'gone') return answer;
  if (answer !== 'too_large' && 'url' in answer) {
    if (pixels !== null) mine.drawing = URL.createObjectURL(pixels);
    linked.loaded[key] = { url: answer.url, opens, picture: mine.drawing ?? (picture && opens ? answer.url : null) };
    return null;
  }
  holders.delete(key);
  if (answer === 'too_large') return answer;
  return answer.failed instanceof RecordingError ? answer.failed.problem : 'failed';
}

/** Stop reading the file; one that is loaded stays. */
export function stop(asked: Asked): void {
  const key = keyOf(asked.owner, asked.file.link);
  if (!(key in linked.loaded)) drop(key);
}

/** The text is left: nothing of its files stays in the memory. */
export function forget(): void {
  linked.asked = null;
  for (const key of [...holders.keys()]) drop(key);
}
