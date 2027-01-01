// A recording of a report, read from the hub in parts (`GET /api/tasks/media?kind=report`) and put together as one blob
// the player can play: a `<video src>` would not send the session. The hub answers a range with at most 4 MiB, so the
// read asks on from where the last part ended and names the version it began with (`If-Range`): a file that changed
// meanwhile is never put together from parts of two versions. Loaded with the reports, not with the start of the page.

import type { Chapter } from 'appkit-ui/video-time';
import { markHidden } from 'appkit-ui/text';
import { idParam } from './hubSource';

/** How long one part (4 MiB at most) may take, its bytes included, and the chapters. */
const PART_TIMEOUT_MS = 120_000;
const CHAPTERS_TIMEOUT_MS = 15_000;

/** What the page asks the hub with (`App.recording`). */
export type Ask = (query: string, init: RequestInit) => Promise<Response>;

/** The hub takes a name only fully escaped: `encodeURIComponent` leaves `!'()*~` as they are. */
const escaped = (part: string): string =>
  encodeURIComponent(part).replace(/[!'()*~]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/** The requests for the parts of the recording `file` (`assets/...`) of a report. */
export function partsOf(ask: Ask, report: string, file: string): PartRequest {
  return parts(ask, `media?kind=report&id=${idParam(report)}&file=${file.split('/').map(escaped).join('/')}`);
}

function parts(ask: Ask, query: string): PartRequest {
  return (headers, signal) => ask(query, { headers, signal: AbortSignal.any([signal, AbortSignal.timeout(PART_TIMEOUT_MS)]) });
}

/** The requests for the parts of a file the text of a task or a path links to (`link` as the hub lists it). */
export function linkedPartsOf(ask: Ask, kind: 'task' | 'path', id: string, link: string): PartRequest {
  return parts(ask, `linked_file?kind=${kind}&id=${idParam(id)}&link=${link.split('/').map(escaped).join('/')}`);
}

/** The chapters of the recording `file` of a report; none where the hub or the engine gives none. */
export async function askChapters(ask: Ask, report: string, file: string): Promise<Chapter[]> {
  try {
    const answer = await ask(`chapters?kind=report&id=${idParam(report)}`, { signal: AbortSignal.timeout(CHAPTERS_TIMEOUT_MS) });
    return answer.ok ? chaptersFor(await answer.json(), file) : [];
  } catch {
    // the recording plays all the same
    return [];
  }
}

/** One request for a part: the headers to send, and the signal that ends it. */
export type PartRequest = (headers: Record<string, string>, signal: AbortSignal) => Promise<Response>;

/** Why a recording could not be read. `not_here`: the PC gives this phone none; `changed`: written while it was read. */
export type RecordingProblem = 'not_here' | 'missing' | 'changed' | 'failed';

export class RecordingError extends Error {
  constructor(readonly problem: RecordingProblem) {
    super(problem);
  }
}

/** The largest recording this page takes into the memory of a phone, in bytes. */
export const MAX_PHONE_BYTES = 256 * 1024 * 1024;

/** `bytes 0-4194303/734003200` of a `206`: where the part lies and how large the whole is. */
function contentRange(header: string | null): { start: number; end: number; size: number } | null {
  const m = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(header ?? '');
  if (!m) return null;
  const [start, end, size] = [Number(m[1]), Number(m[2]), Number(m[3])];
  return Number.isSafeInteger(size) && start <= end && end < size ? { start, end, size } : null;
}

/**
 * Read the whole recording. `progress` hears the bytes read and the size before the bytes of a part are taken, so a
 * caller with a limit ends the read there (`signal`). Rejects with a `RecordingError`, or with what the request threw.
 */
export async function readRecording(
  request: PartRequest,
  signal: AbortSignal,
  progress: (done: number, total: number | null) => void = () => {},
): Promise<Blob> {
  const parts: ArrayBuffer[] = [];
  let done = 0;
  let tag: string | null = null;
  let size: number | null = null;
  for (;;) {
    signal.throwIfAborted();
    const response = await request({ Range: `bytes=${done}-`, ...(tag === null ? {} : { 'If-Range': tag }) }, signal);
    // The range of another version is ignored (`If-Range`), and what is too large for one answer is not sent whole.
    if (done > 0 && (response.status === 200 || response.status === 413)) throw new RecordingError('changed');
    if (response.status === 403) throw new RecordingError('not_here');
    if (response.status === 404) throw new RecordingError('missing');
    const type = response.headers.get('Content-Type') ?? '';
    if (response.status === 200) {
      const length = Number(response.headers.get('Content-Length'));
      progress(0, length > 0 ? length : null);
      signal.throwIfAborted();
      return new Blob([await response.arrayBuffer()], { type });
    }
    const range = response.status === 206 ? contentRange(response.headers.get('Content-Range')) : null;
    if (range === null || range.start !== done) throw new RecordingError('failed');
    const now = response.headers.get('ETag');
    if (size !== null && (now !== tag || range.size !== size)) throw new RecordingError('changed');
    tag = now;
    size = range.size;
    progress(done, size);
    signal.throwIfAborted();
    const part = await response.arrayBuffer();
    if (part.byteLength !== range.end - range.start + 1) throw new RecordingError('failed');
    parts.push(part);
    done += part.byteLength;
    progress(done, size);
    if (done >= size) return new Blob(parts, { type });
  }
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The most chapters shown of one recording. */
const MAX_CHAPTERS = 1000;

/**
 * The chapters of the recording `file` in the engine's document (`tasks.chapters`), in seconds; none when it is not that
 * document or does not name the recording. One without an end runs to the next, the last one to the end of the
 * recording. A title is untrusted text: a hidden sign in it is shown as its code point.
 */
export function chaptersFor(doc: unknown, file: string): Chapter[] {
  if (!isObj(doc) || doc['kind'] !== 'tasks.chapters' || !Array.isArray(doc['recordings'])) return [];
  const found: unknown = doc['recordings'].find((r) => isObj(r) && r['asset'] === file);
  if (!isObj(found) || !Array.isArray(found['chapters'])) return [];
  const at = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
  const list = found['chapters'].slice(0, MAX_CHAPTERS).flatMap((c) =>
    isObj(c) && at(c['start_ms']) && typeof c['title'] === 'string' ? [{ start: c['start_ms'], end: c['end_ms'], title: c['title'].slice(0, 500) }] : [],
  );
  return list.map((c, i) => {
    const end = at(c.end) ? c.end : list[i + 1]?.start;
    return { start: c.start / 1000, end: end === undefined ? Number.POSITIVE_INFINITY : end / 1000, title: markHidden(c.title) };
  });
}

// The endings that hold a sound and never a picture (`ogg` and `webm` may hold either: they keep the picture).
const SOUNDS: readonly string[] = ['mp3', 'm4a', 'oga', 'opus', 'wav', 'flac'];

/** Whether a recording is a sound alone: the player then shows its controls and no empty picture. */
export function isSound(file: string): boolean {
  return SOUNDS.includes(file.slice(file.lastIndexOf('.') + 1).toLowerCase());
}
