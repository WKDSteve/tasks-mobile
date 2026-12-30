// The writes of the phone, kept until the hub said yes or no (MOB-07, MOB-08). The queue itself is the kit's
// (`appkit-ui/queue`): nothing is shown as done before the engine said so, a write whose answer was lost is `unknown`
// and never sent again by itself, a conflict keeps the hub's words and is never sent again, every change carries
// `if_match`, and the queue survives the end of the app (MUI-04).
//
// What only tasks has is here: a new task may carry files (a photo, a voice note). They wait in the `FileStore`, named
// by the `new` (`files`); once the engine made the task, each becomes an `upload` of its own in the place of the `new`,
// to the id the engine gave. A file that could not be sent stays visible in the queue; the task stays as it is.
//
// A photo or a voice note of a meeting (`meeting_file`) is one write in the queue too: the file goes to the meeting with
// its kind (`image`, `audio`), and once the hub took it, the line of the minutes that names it (`meeting_capture` with
// `photo` or `audio`) follows in its place, the same way.
//
// A write to a list (`entry_add`, `entry_set`, the photo of an entry) has the id of its list as `scope`, which is no
// area. A list that went private or is gone meanwhile is a conflict (`GONE`): never sent again, and its words stay here
// for the person to copy. What does not read back is kept as it is and counted (`unread`), never dropped in silence.

import {
  WriteQueue as KitQueue,
  type FlushReport,
  type HubAnswer,
  type Pending as KitPending,
  type PendingState,
  type QueueStore,
  type SendOutcome,
} from 'appkit-ui/queue';
import { isMeetingAsset, meetingAsset, memoryFileStore, restoreRef, type AttachmentRef, type FileStore } from './attach';
import { isAreaName, isEntryId, isListId, isTaskId, isDecisionId } from './parse';
import { RESULT_MAX } from './exercise';
import { isRemindPatch } from './remind';
import { AnswerLost, HubRefused, Unpaired, Unreachable, type DataSource } from './source';
import type { Op, RoutineStarted } from './types';
import { CAPTURE_KINDS, MEDIA_CAPTURE_KINDS, POINT_STATES, STATUSES, type MediaCaptureKind } from './types';

export type { FlushReport, PendingState, QueueStore };

/** A new task with the files that are to follow it (kept in the `FileStore` already); `files` is never sent. */
export type NewOp = Extract<Op, { op: 'new' }> & { files?: AttachmentRef[] };

/** A file of a task the engine made, to send to the hub's upload route. */
export interface UploadOp {
  op: 'upload';
  id: string;
  file: AttachmentRef;
}

/** A photo or a voice note of a meeting: the file first, then the line of the minutes that names it. */
export interface MeetingFileOp {
  op: 'meeting_file';
  id: string;
  file: AttachmentRef;
  /** The time of the phone when it was taken (`HH:MM`), for the line of the minutes. */
  at?: string;
}

/** What the queue sends: an operation of the engine, or a file. */
export type QueueOp = Exclude<Op, { op: 'new' }> | NewOp | UploadOp | MeetingFileOp;

/** A write in the queue; its `scope` is the area the write goes to (a new task) or is in (a change). */
export type Pending = KitPending<QueueOp>;

/** `current` of a conflict whose list (or entry) the hub does not have for this phone any more. */
export const GONE = 'gone';

/** The longest line of a new entry. */
export const MAX_LINE = 400;

/**
 * The id a new entry of `list` is made under, chosen here once and kept with the write: the engine makes no second entry
 * under a taken id (`exists`), so an answer that was lost adds nothing twice. The hub takes exactly this form.
 */
const NEW_ENTRY = /^\d{8}-\d{6}-[0-9a-f]{32}$/;

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** An entry of the work time in its area: `<day>#<n>`. */
const WORK_ID = /^\d{4}-\d{2}-\d{2}#\d{1,6}$/;
const isClock = (v: unknown): boolean => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const isEnd = (v: unknown): boolean => v === '24:00' || isClock(v);

function validOp(value: unknown): value is QueueOp {
  if (typeof value !== 'object' || value === null) return false;
  const op = value as Record<string, unknown>;
  const ifMatch = op['if_match'] === undefined || typeof op['if_match'] === 'string';
  switch (op['op']) {
    case 'new':
      return (
        isAreaName(op['area']) &&
        typeof op['title'] === 'string' &&
        (op['body'] === undefined || typeof op['body'] === 'string') &&
        (op['files'] === undefined || Array.isArray(op['files']))
      );
    case 'set': {
      const patch = op['patch'] as Record<string, unknown> | undefined;
      if (!isTaskId(op['id']) || typeof patch !== 'object' || patch === null || !ifMatch) return false;
      // A status (and nothing else), or the keys of a reminder (`remind.ts`).
      return (Object.keys(patch).length === 1 && (STATUSES as readonly unknown[]).includes(patch['status'])) || isRemindPatch(patch);
    }
    case 'answer':
      return isTaskId(op['id']) && typeof op['question'] === 'string' && Number.isInteger(op['option']) && ifMatch;
    case 'done':
      return isTaskId(op['id']) && typeof op['confirm'] === 'string';
    case 'node_set':
      return (
        isTaskId(op['id']) &&
        typeof op['point'] === 'string' &&
        /^[A-Za-z0-9._-]{1,64}$/.test(op['point']) &&
        (POINT_STATES as readonly unknown[]).includes(op['state']) &&
        (op['reason'] === undefined || (typeof op['reason'] === 'string' && op['reason'].length <= 500)) &&
        // The proof of an exercise point, written with its state in the same call (capability `node_result`).
        (op['result'] === undefined || (typeof op['result'] === 'string' && op['result'].length <= RESULT_MAX)) &&
        ifMatch
      );
    case 'meeting_capture': {
      // A line of the minutes is appended, never a rewrite: it needs no version (two devices at once lose nothing).
      const entry = op['entry'] as Record<string, unknown> | undefined;
      if (!isTaskId(op['id']) || typeof entry !== 'object' || entry === null || !validAt(entry['at'])) return false;
      // A photo or a voice note names its file of the meeting, in the folder of its kind, and nothing else.
      if ((MEDIA_CAPTURE_KINDS as readonly unknown[]).includes(entry['kind']))
        return isMeetingAsset(entry['kind'] as MediaCaptureKind, entry['asset']) && entry['text'] === undefined;
      return (
        (CAPTURE_KINDS as readonly unknown[]).includes(entry['kind']) &&
        entry['asset'] === undefined &&
        typeof entry['text'] === 'string' &&
        entry['text'].length > 0 &&
        entry['text'].length <= 2000
      );
    }
    case 'meeting_attend':
      // A tick by name: no version, a second tick of the same person changes nothing.
      return (
        isTaskId(op['id']) &&
        typeof op['name'] === 'string' &&
        op['name'].length > 0 &&
        op['name'].length <= 200 &&
        typeof op['present'] === 'boolean'
      );
    case 'contact_new':
      return isAreaName(op['area']) && validName(op['name']) && (op['fields'] === undefined || validFields(op['fields']));
    case 'contact_set': {
      const patch = op['patch'] as Record<string, unknown> | undefined;
      return (
        isTaskId(op['id']) &&
        typeof patch === 'object' &&
        patch !== null &&
        Object.keys(patch).length > 0 &&
        (patch['name'] === undefined || validName(patch['name'])) &&
        validFields({ ...patch, name: undefined }) &&
        ifMatch
      );
    }
    case 'meeting_file':
      return isTaskId(op['id']) && restoreRef(op['file']) !== null && validAt(op['at']);
    case 'upload':
      return isTaskId(op['id']) && restoreRef(op['file']) !== null;
    case 'entry_add': {
      const { title, id, list, tags } = op;
      if (typeof id !== 'string' || !id.startsWith(`${String(list)}/`) || !NEW_ENTRY.test(id.slice(String(list).length + 1))) return false;
      if (tags !== undefined && !(Array.isArray(tags) && tags.length <= MAX_LINE && tags.every((x) => typeof x === 'string' && x.length <= MAX_LINE))) return false;
      return isListId(list) && typeof title === 'string' && title.trim() !== '' && title.length <= MAX_LINE && !/\p{Cc}/u.test(title) && op['body'] === undefined;
    }
    case 'entry_set':
      return isEntryId(op['id']) && typeof op['done'] === 'boolean' && ifMatch;
    case 'decision_answer':
      return isDecisionId(op['id']) && validChoice(op['choice']) && ifMatch;
    case 'time_add': {
      const entry = op['entry'] as Record<string, unknown> | null | undefined;
      if (!isAreaName(op['area']) || typeof op['date'] !== 'string' || !DAY.test(op['date']) || typeof entry !== 'object' || entry === null) return false;
      return Object.keys(entry).length === 3 && entry['type'] === 'work' && isClock(entry['start']) && (entry['open'] === true || isEnd(entry['end']));
    }
    case 'time_set': {
      const patch = op['patch'] as Record<string, unknown> | null | undefined;
      const [area, rest] = String(op['id']).split('/');
      return isAreaName(area) && WORK_ID.test(rest ?? '') && typeof patch === 'object' && patch !== null && Object.keys(patch).length === 1 && isEnd(patch['end']) && ifMatch;
    }
    default:
      return false;
  }
}

/** The longest own answer to a decision, the limit of the engine. */
export const MAX_OWN_ANSWER = 2000;

/** As the session did, the number of an option, or an own sentence: exactly one of the three, and nothing else. */
function validChoice(value: unknown): boolean {
  if (typeof value !== 'object' || value === null || Object.keys(value).length !== 1) return false;
  const { ok, option, other } = value as { ok?: unknown; option?: unknown; other?: unknown };
  if (typeof other === 'string') return other.trim() !== '' && other.length <= MAX_OWN_ANSWER;
  return ok === true || (typeof option === 'number' && Number.isInteger(option) && option >= 1);
}

function validName(value: unknown): boolean {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= 200;
}

/** The fields of a contact the form writes: text or none (clears it), lists of short texts. Nothing else is queued. */
function validFields(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return false;
  const fields = value as Record<string, unknown>;
  for (const [key, v] of Object.entries(fields)) {
    if (v === undefined) continue;
    if (key === 'org' || key === 'role' || key === 'tz') {
      if (v !== null && (typeof v !== 'string' || v.length > 200)) return false;
    } else if (key === 'emails' || key === 'phones' || key === 'tags') {
      if (!Array.isArray(v) || v.length > 20 || !v.every((x) => typeof x === 'string' && x.length > 0 && x.length <= 254)) return false;
    } else return false;
  }
  return true;
}

/** A time of the phone, `HH:MM`, or none. */
function validAt(at: unknown): boolean {
  return at === undefined || (typeof at === 'string' && /^\d{2}:\d{2}$/.test(at));
}

/** A change of a task is queued only with the version the person saw (MOB-08); a new task and finishing need none. */
function needsIfMatch(op: QueueOp): boolean {
  return op.op === 'set' || op.op === 'answer' || op.op === 'node_set' || op.op === 'contact_set' || op.op === 'entry_set' || op.op === 'decision_answer' || op.op === 'time_set';
}

function ifMatchOf(op: QueueOp): string | undefined {
  return op.op === 'set' || op.op === 'answer' || op.op === 'node_set' || op.op === 'contact_set' || op.op === 'entry_set' || op.op === 'decision_answer' || op.op === 'time_set'
    ? op.if_match
    : undefined;
}

/**
 * An entry kept before the queue was the kit's: the area was `area`, the files of a new task beside the write. Taken
 * over in the kit's shape, then checked like any other (MSEC-13).
 */
function migrate(entry: unknown): unknown {
  if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) return entry;
  const e = { ...(entry as Record<string, unknown>) };
  if (e['scope'] === undefined && 'area' in e) e['scope'] = e['area'];
  delete e['area'];
  const op = e['op'];
  if ('files' in e) {
    if (typeof op === 'object' && op !== null && (op as Record<string, unknown>)['op'] === 'new')
      e['op'] = { ...(op as Record<string, unknown>), files: e['files'] };
    delete e['files'];
  }
  return e;
}

/** The checked items in the shape this page uses: files and uploads rebuilt from what reads back, nothing else. */
function settle(items: Pending[]): Pending[] {
  const out: Pending[] = [];
  for (const item of items) {
    // The kit checked the shape; the area of a write is an area name, and an upload goes to a task of its own area.
    if (!isAreaName(item.scope)) continue;
    const op = item.op;
    if (op.op === 'entry_add' ? op.list !== item.scope : op.op === 'time_add' ? op.area !== item.scope : (op.op === 'entry_set' || op.op === 'decision_answer' || op.op === 'time_set') && !op.id.startsWith(`${item.scope}/`)) continue;
    if (op.op === 'upload') {
      if (!op.id.startsWith(`${item.scope}/`)) continue;
      out.push({ ...item, op: { op: 'upload', id: op.id, file: restoreRef(op.file)! } });
    } else if (op.op === 'meeting_file') {
      if (!op.id.startsWith(`${item.scope}/`)) continue;
      const kept: MeetingFileOp = { op: 'meeting_file', id: op.id, file: restoreRef(op.file)! };
      if (op.at !== undefined) kept.at = op.at;
      out.push({ ...item, op: kept });
    } else if (op.op === 'new') {
      // A file that does not read back is dropped (its blob is collected on load).
      const files = (op.files ?? []).map(restoreRef).filter((f): f is AttachmentRef => f !== null);
      const { files: _kept, ...rest } = op;
      out.push({ ...item, op: files.length > 0 ? { ...rest, files } : rest });
    } else {
      out.push(item);
    }
  }
  return out;
}

/** Where an entry read back says it goes; `undefined` when it does not say. */
function scopeOf(entry: unknown): unknown {
  return typeof entry === 'object' && entry !== null ? (entry as Record<string, unknown>)['scope'] : undefined;
}

/**
 * A file for a task whose area may not be shown any more (MOB-02): the file is the person's own and stays, to be saved
 * or dropped; the title and the id of the task go. Anything else is given back as it is.
 */
function withoutTask(entry: unknown, shownAreas: ReadonlySet<string> | null): unknown {
  const scope = scopeOf(entry);
  const op = (entry as { op?: UploadOp } | null)?.op;
  if (!shownAreas || !isAreaName(scope) || isListId(scope) || shownAreas.has(scope) || op?.op !== 'upload' || !String(op.id).startsWith(`${scope}/`)) return entry;
  return { ...(entry as Pending), op: { ...op, id: `${scope}/unknown` }, label: '–', state: 'refused', code: 'not_found', message: '' };
}

/**
 * What was read back from the phone's storage, checked like a document of the hub (MSEC-13). A list is no area: what
 * waits for one stays whatever areas are shown (the hub judges the list when it is sent).
 */
export function restore(raw: unknown, shownAreas: ReadonlySet<string> | null): Pending[] {
  const kit = new KitQueue<QueueOp>({
    store: { load: async () => null, save: async () => {}, clear: async () => {} },
    validOp,
    needsIfMatch,
    ifMatchOf,
    newId: () => '',
    now: () => new Date(0),
  });
  const entries = Array.isArray(raw) ? raw.map((e) => withoutTask(migrate(e), shownAreas)) : [];
  // The areas are held to here, not in the kit: a file stays (`withoutTask`), any other write of a hidden area goes.
  const kept = entries.filter((e) => {
    const scope = scopeOf(e);
    return !shownAreas || !isAreaName(scope) || isListId(scope) || shownAreas.has(scope) || (e as Pending).op?.op === 'upload';
  });
  return settle(kit.restore(kept, null));
}

/** The entries read back that are no write this page knows; not those of an area that may not be shown now (MOB-02). */
function unreadOf(raw: unknown, shownAreas: ReadonlySet<string> | null): unknown[] {
  if (!Array.isArray(raw)) return raw == null ? [] : [raw];
  return raw.filter((entry) => {
    const scope = scopeOf(migrate(entry));
    if (shownAreas && isAreaName(scope) && !isListId(scope) && !shownAreas.has(scope)) return false;
    return restore([entry], null).length === 0;
  });
}

/** The files a new write names (to be sent after it). */
export function filesOf(item: Pending): AttachmentRef[] {
  return item.op.op === 'new' ? (item.op.files ?? []) : [];
}

/** The keys of the files a write names. */
function keysOf(item: Pending): string[] {
  if (item.op.op === 'upload' || item.op.op === 'meeting_file') return [item.op.file.key];
  return filesOf(item).map((f) => f.key);
}

/** The hub's answer, or what went wrong on the way, as the kit's queue reads it. */
function outcomeOf(error: unknown): SendOutcome {
  if (error instanceof Unreachable) return { kind: 'unreachable' };
  if (error instanceof Unpaired) return { kind: 'unpaired' };
  if (error instanceof HubRefused && (error.status === 429 || error.status === 503)) return { kind: 'busy' };
  if (error instanceof HubRefused) return { kind: 'refused', code: error.code, message: error.message };
  if (error instanceof AnswerLost) return { kind: 'lost' };
  // Anything else (a reply this page cannot read): the write may have arrived.
  return { kind: 'lost' };
}

export class WriteQueue {
  private readonly kit: KitQueue<QueueOp>;
  /** What was read back and is no write this page knows: kept as it is, never sent, until the person drops it. */
  unread: unknown[] = [];
  private shown: ReadonlySet<string> | null = null;
  /** The routines a finish the hub took started, by the id of the finished task, until `takeStarted` reads them. */
  private readonly started = new Map<string, RoutineStarted[]>();

  /** The routines the finish of `id` started (the hub's answer to it), once; none when it was not answered yet. */
  takeStarted(id: string): RoutineStarted[] {
    const routines = this.started.get(id) ?? [];
    this.started.delete(id);
    return routines;
  }

  constructor(
    private readonly store: QueueStore,
    private readonly newId: () => string,
    private readonly now: () => Date,
    /** Called after every change of `items` (the page redraws). */
    private readonly changed: () => void = () => {},
    /** Where the files of the writes wait. */
    readonly fileStore: FileStore = memoryFileStore(),
  ) {
    this.kit = new KitQueue<QueueOp>({
      // What is read back is taken over (an entry of the old queue), checked and settled on the way in, before the kit
      // sets its items and the page is told: the page never sees an entry that `settle` would drop.
      store: {
        load: async () => {
          const raw = await store.load();
          this.unread = unreadOf(raw, this.shown);
          return restore(Array.isArray(raw) ? raw.filter((entry) => !this.unread.includes(entry)) : raw, this.shown);
        },
        save: (items) => store.save([...items, ...this.unread]),
        clear: () => store.clear(),
      },
      validOp,
      needsIfMatch,
      ifMatchOf,
      newId,
      now,
      changed,
    });
  }

  get items(): Pending[] {
    return this.kit.items;
  }

  get full(): boolean {
    return this.kit.full;
  }

  async load(shownAreas: ReadonlySet<string> | null): Promise<void> {
    this.shown = shownAreas;
    await this.kit.load(null);
    // A file no write names any more (dropped, sent, or of an area that is not shown now) does not stay (MSEC-12).
    const named = new Set(this.kit.items.flatMap(keysOf));
    const unread = JSON.stringify(this.unread);
    for (const key of await this.fileStore.keys()) if (!named.has(key) && !unread.includes(key)) await this.fileStore.delete(key);
  }

  /** The person drops what does not read back; its files go with it. */
  async dropUnread(): Promise<void> {
    const gone = JSON.stringify(this.unread);
    this.unread = [];
    const named = new Set(this.kit.items.flatMap(keysOf));
    this.changed();
    await this.store.save(this.kit.items);
    for (const key of await this.fileStore.keys()) if (gone.includes(key) && !named.has(key)) await this.fileStore.delete(key);
  }

  /** The bytes of the files that wait. */
  get fileBytes(): number {
    return this.kit.items.reduce((sum, { op }) => sum + (op.op === 'upload' || op.op === 'meeting_file' ? op.file.size : op.op === 'new' ? (op.files ?? []).reduce((n, f) => n + f.size, 0) : 0), 0);
  }

  /** A file for a task that is there (`scope`: its area) or an entry of a list (its list), in the `FileStore` already. */
  async addUpload(id: string, scope: string, label: string, file: AttachmentRef): Promise<Pending> {
    return this.kit.add({ op: 'upload', id, file }, scope, label);
  }

  /** What the hub's answer to a write to a list comes to: gone, changed meanwhile, or done already. */
  private async listOutcome(source: DataSource, op: QueueOp, code: string, message: string): Promise<SendOutcome | null> {
    if (code === 'not_found') return { kind: 'conflict', message, current: GONE };
    const added = code === 'exists' && op.op === 'entry_add';
    if (!added && (code !== 'conflict' || op.op !== 'entry_set')) return null;
    try {
      const entry = (await source.list(op.id.split('/')[0]!)).entries.find((e) => e.id === op.id);
      // The entry sent earlier, whose answer was lost: there under its id with its words. Other words are not taken for it.
      if (added) return entry ? (entry.title === op.title ? { kind: 'done' } : { kind: 'conflict', message }) : { kind: 'lost' };
      // A tick whose answer was lost, or one the PC did too: the entry is as it was wanted, nothing is left to do.
      if (op.op === 'entry_set' && entry?.done === op.done) return { kind: 'done' };
    } catch {
      // Not read: a tick stays a conflict, an entry stays unclear; the person looks.
      if (added) return { kind: 'lost' };
    }
    return null;
  }

  /**
   * Put a write into the queue; a new task with the files that are to follow it (kept in the `FileStore` already). A
   * change without `if_match` is refused (`if_match required`): offline, a change is only kept with the version seen.
   */
  async add(op: Op, area: string, label: string, files: AttachmentRef[] = []): Promise<Pending> {
    const queued: QueueOp = op.op === 'new' && files.length > 0 ? { ...op, files } : op;
    const item = await this.kit.add(queued, area, label);
    // A file changes the version of its task: one that waits goes after the change that names the version the person saw,
    // else the page's own file would make that change a conflict.
    const isLater = (i: Pending) => needsIfMatch(op) && i.state === 'waiting' && i.op.op === 'upload' && 'id' in op && i.op.id === op.id;
    const later = this.kit.items.filter(isLater);
    if (later.length > 0) {
      this.kit.items = [...this.kit.items.filter((i) => !later.includes(i)), ...later];
      this.changed();
      await this.store.save([...this.kit.items, ...this.unread]);
    }
    return item;
  }

  /**
   * A photo or a voice note for the meeting `id` (kept in the `FileStore` already): sent to the meeting, then the line
   * of the minutes that names it.
   */
  async addMeetingFile(id: string, area: string, label: string, file: AttachmentRef, at?: string): Promise<Pending> {
    const op: MeetingFileOp = { op: 'meeting_file', id, file };
    if (at !== undefined) op.at = at;
    return this.kit.add(op, area, label);
  }

  /** The line of the minutes that names a file of a meeting the hub took, in the place of the file in the queue. */
  private captureOf(item: Pending, op: MeetingFileOp): Pending {
    const kind: MediaCaptureKind = op.file.kind === 'photo' ? 'photo' : 'audio';
    const entry: { kind: MediaCaptureKind; asset: string; at?: string } = { kind, asset: meetingAsset(op.file) };
    if (op.at !== undefined) entry.at = op.at;
    return {
      clientOpId: this.newId(),
      op: { op: 'meeting_capture', id: op.id, entry },
      scope: item.scope,
      label: item.label,
      queuedAt: this.now().toISOString(),
      state: 'waiting',
    };
  }

  /**
   * Work begun without the PC is ended before its beginning was sent: the end goes into that write (there is no entry
   * and no version yet that a second one could name). False: the beginning waits no more.
   */
  async endWork(clientOpId: string, end: string): Promise<boolean> {
    const item = this.kit.items.find((i) => i.clientOpId === clientOpId);
    if (item?.state !== 'waiting' || item.op.op !== 'time_add' || !('open' in item.op.entry)) return false;
    item.op = { ...item.op, entry: { type: 'work', start: item.op.entry.start, end } };
    this.changed();
    await this.store.save([...this.kit.items, ...this.unread]);
    return true;
  }

  /** The files of a new task become uploads to the id the engine gave, in its place in the queue. */
  private followers(item: Pending, id: string | null): Pending[] {
    return filesOf(item).map((file) => ({
      clientOpId: this.newId(),
      op: { op: 'upload', id: id ?? `${item.scope}/unknown`, file },
      scope: item.scope,
      label: item.label,
      queuedAt: this.now().toISOString(),
      // Without the id the engine gave, a file has no task to go to.
      ...(id !== null && id.startsWith(`${item.scope}/`)
        ? { state: 'waiting' as const }
        : { state: 'refused' as const, code: 'no_id', message: 'the engine named no task for the file' }),
    }));
  }

  /** Send one write: a file is read from the phone's store first; a file that is gone is refused, never sent empty. */
  private async sendOne(source: DataSource, clientOpId: string, op: QueueOp): Promise<SendOutcome> {
    let outcome;
    const entry = op.op === 'entry_add' || op.op === 'entry_set' || (op.op === 'upload' && isEntryId(op.id));
    try {
      if (op.op === 'upload' || op.op === 'meeting_file') {
        const blob = await this.fileStore.get(op.file.key);
        if (!blob) return { kind: 'refused', code: 'file_gone', message: 'the file is no longer on this phone' };
        outcome =
          op.op === 'upload'
            ? await source.upload(op.id, blob, op.file.name, ...(entry ? (['image'] as const) : []))
            : await source.upload(op.id, blob, op.file.name, op.file.kind === 'photo' ? 'image' : 'audio');
      } else if (op.op === 'new') {
        const { files: _files, ...sent } = op;
        outcome = await source.write(clientOpId, sent);
      } else {
        outcome = await source.write(clientOpId, op);
      }
    } catch (error) {
      if (entry && error instanceof HubRefused && error.status === 404) return { kind: 'conflict', message: error.message, current: GONE };
      return outcomeOf(error);
    }
    // A file the task has under its name already arrived with an earlier try whose answer was lost: the page uploads with
    // `exact=1` (`hubSource.ts`, tasks.nvim b32f653), so the engine says `exists` instead of attaching it a second time.
    if (!outcome.ok && op.op === 'upload' && outcome.code === 'exists') {
      await this.fileStore.delete(op.file.key);
      return { kind: 'done' };
    }
    // A file of a meeting the hub took (now, or with a try whose answer was lost): its line of the minutes follows.
    if (op.op === 'meeting_file' && (outcome.ok || outcome.code === 'exists')) {
      await this.fileStore.delete(op.file.key);
      const at = this.kit.items.findIndex((i) => i.clientOpId === clientOpId);
      const item = this.kit.items[at];
      if (item) this.kit.items.splice(at + 1, 0, this.captureOf(item, op));
      return { kind: 'done' };
    }
    if (!outcome.ok) {
      const known = entry ? await this.listOutcome(source, op, outcome.code, outcome.message) : null;
      if (known) return known;
      return outcome.code === 'conflict'
        ? { kind: 'conflict', message: outcome.message }
        : { kind: 'refused', code: outcome.code, message: outcome.message };
    }
    if (outcome.sent) return { kind: 'sent' };
    if (op.op === 'upload') await this.fileStore.delete(op.file.key);
    if (op.op === 'done' && outcome.routinesStarted) this.started.set(op.id, outcome.routinesStarted);
    if (op.op === 'new') {
      // The files follow in the place of the new task (the kit takes the task out after this); the same run sends them.
      const at = this.kit.items.findIndex((i) => i.clientOpId === clientOpId);
      const item = this.kit.items[at];
      if (item) {
        const follow = this.followers(item, outcome.id);
        this.kit.items.splice(at + 1, 0, ...follow);
        for (const f of follow) if (f.state === 'refused' && f.op.op === 'upload') await this.fileStore.delete(f.op.file.key);
      }
    }
    return { kind: 'done' };
  }

  /**
   * Send what waits, one after the other, in the order it was queued; the uploads a new task leaves in its place
   * follow in the same run. Only one run at a time.
   */
  flush(source: DataSource): Promise<FlushReport> {
    return this.kit.flush((clientOpId, op) => this.sendOne(source, clientOpId, op));
  }

  /** The PC's answer to a write that was `sent` was read; false for a write that is not. */
  answered(clientOpId: string, answer: HubAnswer): Promise<boolean> {
    return this.kit.answered(clientOpId, answer);
  }

  /** The user looked and wants an `unknown` or refused write sent again (same id: a hub that tells a repeat can). */
  retry(clientOpId: string): Promise<void> {
    return this.kit.retry(clientOpId);
  }

  /** The user drops a write (it arrived after all, or it is not wanted any more); its files go with it. */
  async drop(clientOpId: string): Promise<void> {
    const keys = this.kit.items.filter((i) => i.clientOpId === clientOpId).flatMap(keysOf);
    await this.kit.drop(clientOpId);
    if (this.kit.items.some((i) => i.clientOpId === clientOpId)) return; // being sent: it stays, and so do its files
    for (const key of keys) await this.fileStore.delete(key);
  }

  /** Forget everything (the phone is unpaired: MSEC-12). */
  async clear(): Promise<void> {
    this.unread = [];
    await this.kit.clear();
    await this.fileStore.clear();
  }
}
