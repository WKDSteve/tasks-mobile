// The documents of the way "Mirror", checked before anything of them is used. What the PC leaves is the export file
// (`tasks.phone_export`, read by the same `phoneExport`), with one optional part more: `documents`, the answers the hub
// gives a phone for its routes, each in the shape of that route. The whole document is refused when any part of it names
// an area that is not among its released ones (fail closed, MOB-02).
//
// The part `documents` and the result of a wish are this page's proposal: no hub writes them yet.

import { contactDetail, dataClassOf, ExportClassError, isTaskId, MAX_EXPORT_BYTES, pathDetail, phoneExport, ShapeError, taskDetail } from './parse';
import type { QueueOp } from './queue';
import { isRemindTime } from './remind';
import { STATUSES, type DataClass, type TaskBrief, type VaultView } from './types';

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The parts of `documents` that hold one document each. */
export type Single = 'paths' | 'meetings' | 'contacts' | 'learn_next';
/** Those that hold one per entry; the head of each stands under the same name in it. */
const MANY = ['task', 'path', 'meeting', 'contact'] as const;
export type Many = (typeof MANY)[number];

export interface MirrorDoc {
  view: VaultView;
  /** When the PC wrote it (ISO time). */
  at: string;
  classes: Map<string, DataClass>;
  /** The hub's document, or `undefined` where the mirror has none. Unchecked but for its areas: `parse.ts` reads it. */
  one(part: Single): Obj | undefined;
  of(part: Many, id: string): Obj | undefined;
}

/** Keys that name an area, and keys that name an entry by its id (`area/slug`), wherever they stand. */
const AREA_KEYS = new Set(['area', 'areas']);
const ID_KEYS = new Set(['id', 'path', 'project', 'promoted', 'touches', 'done_projects', 'requires_cycles', 'via', 'task']);

/** Refuse everything as soon as one place names an area that is not released. */
function onlyReleased(value: unknown, classes: ReadonlyMap<string, DataClass>, key = ''): void {
  if (Array.isArray(value)) {
    for (const entry of value) onlyReleased(entry, classes, key);
  } else if (isObj(value)) {
    for (const [k, entry] of Object.entries(value)) onlyReleased(entry, classes, k);
  } else if (typeof value === 'string') {
    const area = AREA_KEYS.has(key) ? value : ID_KEYS.has(key) && isTaskId(value) ? value.split('/')[0]! : null;
    if (area !== null && !classes.has(area)) throw new ExportClassError('a document of an area without a class');
  }
}

/** The text of the mirror's document, checked whole. Throws `ExportClassError` or `ShapeError`; nothing of it is used then. */
export function mirrorDoc(text: string): MirrorDoc {
  if (text.length > MAX_EXPORT_BYTES) throw new ShapeError('mirror size');
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch {
    throw new ShapeError('mirror');
  }
  const { view, exportedAt } = phoneExport(doc);
  // `phoneExport` refused every area that is not public or internal, and every one without a name.
  const classes = new Map((doc as { areas: { name: string; data_class: unknown }[] }).areas.map((a) => [a.name, dataClassOf(a.data_class)]));
  const documents = (doc as Obj)['documents'] ?? {};
  if (!isObj(documents)) throw new ShapeError('mirror documents');
  onlyReleased(documents, classes);
  const byId = new Map<string, Obj>();
  for (const part of MANY) {
    const list = documents[part] ?? [];
    if (!Array.isArray(list)) throw new ShapeError(`mirror ${part}`);
    for (const entry of list) {
      const id = isObj(entry) && isObj(entry[part]) ? entry[part]['id'] : null;
      if (isTaskId(id)) byId.set(`${part} ${id}`, entry as Obj);
    }
  }
  return {
    view,
    at: exportedAt,
    classes,
    one: (part) => (isObj(documents[part]) ? documents[part] : undefined),
    of: (part, id) => byId.get(`${part} ${id}`),
  };
}

/** What the PC has now of the entry a change was meant for, as far as the conflict in the list shows it. */
export interface PcState {
  title: string;
  /** When the mirror's document that says so was written; null: the result of the wish itself said it. */
  at: string | null;
  status?: string;
  remind?: string;
  remindAt?: string;
  /** The option chosen on the PC, for an answer. */
  answer?: string;
  /** The mark of the learning point, for a tick. */
  point?: { label: string; state: string };
}

/** The status and the reminder of a task, as far as it has them. */
function taskState(task: TaskBrief, at: string | null): PcState {
  return {
    title: task.title,
    at,
    ...(task.status ? { status: task.status } : {}),
    ...(task.remind ? { remind: task.remind } : {}),
    ...(task.remind && task.remindAt ? { remindAt: task.remindAt } : {}),
  };
}

/** The state of the entry `op` changes, out of one document of it; null when that is not to be had. */
function stateOf(op: QueueOp, doc: Obj, classes: Map<string, DataClass>, at: string | null): PcState | null {
  try {
    if (op.op === 'set' || op.op === 'answer') {
      const { task, questions } = taskDetail(doc, classes);
      if (task.id !== op.id) return null;
      const answer = op.op === 'answer' ? questions.find((q) => q.key === op.question)?.options.find((o) => o.chosen)?.text : undefined;
      return { ...taskState(task, at), ...(answer === undefined ? {} : { answer }) };
    }
    if (op.op === 'node_set') {
      const { path, points } = pathDetail(doc, classes);
      if (path.id !== op.id) return null;
      const point = points.find((p) => p.key === op.point);
      return { title: path.title, at, ...(point ? { point: { label: point.label, state: point.state } } : {}) };
    }
    if (op.op === 'contact_set') {
      const { contact } = contactDetail(doc, classes);
      return contact.id === op.id ? { title: contact.name, at } : null;
    }
  } catch {
    // a document this page cannot read says nothing
  }
  return null;
}

/** The PC's state for a conflict: what the result says, else what the mirror's document says, else none. */
export function pcState(op: QueueOp, said: unknown, mirror: MirrorDoc | null): PcState | null {
  if (!mirror) return null;
  if (isObj(said)) {
    try {
      onlyReleased(said, mirror.classes);
      const state = stateOf(op, said, mirror.classes, null);
      if (state) return state;
    } catch {
      // names what may not be here: not shown
    }
  }
  const part = op.op === 'node_set' ? 'path' : op.op === 'contact_set' ? 'contact' : 'task';
  const doc = 'id' in op ? mirror.of(part, op.id) : undefined;
  const state = doc ? stateOf(op, doc, mirror.classes, mirror.at) : null;
  if (state) return state;
  // Without its document, a task is still in the list.
  const task = op.op === 'set' || op.op === 'answer' ? mirror.view.tasks.find((t) => t.id === op.id) : undefined;
  return task ? taskState(task, mirror.at) : null;
}

const POINT_WORDS = ['open', 'learned', 'seen', 'dropped', 'blocked'];

/** A kept state read back (MSEC-13): what is not whole is no state. */
export function restorePcState(raw: unknown): PcState | null {
  if (!isObj(raw) || typeof raw['title'] !== 'string') return null;
  const at = raw['at'];
  if (at !== null && (typeof at !== 'string' || Number.isNaN(Date.parse(at)))) return null;
  const out: PcState = { title: raw['title'].slice(0, 500), at };
  if ((STATUSES as readonly unknown[]).includes(raw['status'])) out.status = raw['status'] as string;
  if (typeof raw['remind'] === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw['remind'])) out.remind = raw['remind'];
  if (out.remind !== undefined && isRemindTime(raw['remindAt'])) out.remindAt = raw['remindAt'];
  if (typeof raw['answer'] === 'string') out.answer = raw['answer'].slice(0, 500);
  const point = raw['point'];
  if (isObj(point) && typeof point['label'] === 'string' && POINT_WORDS.includes(String(point['state']))) {
    out.point = { label: point['label'].slice(0, 500), state: String(point['state']) };
  }
  return out;
}

/** What the PC said to a wish. */
export interface WishResult {
  id: string;
  outcome: 'applied' | 'conflict' | 'refused';
  code: string;
  message: string;
  /** For a conflict: the hub's document of the entry as it is now, if the PC put it in. */
  current?: unknown;
}

/** The largest result read (a conflict may hold the document of its task). */
const MAX_RESULT = 512 * 1024;

/** The result of one of the wishes `asked`; null for anything else: that wish stays "sent". */
export function wishResult(text: string, asked: ReadonlySet<string>): WishResult | null {
  if (text.length > MAX_RESULT) return null;
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObj(doc) || doc['kind'] !== 'tasks.wish_result' || doc['schema'] !== 1) return null;
  const { id, outcome, code, message, current } = doc;
  if (typeof id !== 'string' || !asked.has(id)) return null;
  if (outcome !== 'applied' && outcome !== 'conflict' && outcome !== 'refused') return null;
  return {
    id,
    outcome,
    code: typeof code === 'string' && /^[a-z0-9_]{1,48}$/.test(code) ? code : outcome,
    message: typeof message === 'string' ? message.slice(0, 500) : '',
    ...(current === undefined ? {} : { current }),
  };
}
