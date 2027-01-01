// The edge of the page: every document of the hub (and everything read back from the phone's storage) is untrusted
// until it went through here (MSEC-13). What does not have the expected shape is left out, never guessed; a
// document that is not the expected kind at all is an error the page shows (MOB-09), not an empty list.

import type {
  AreaInfo,
  CodePlace,
  DataClass,
  DonePreview,
  HubHello,
  NextPick,
  OpErrorCode,
  OpOutcome,
  ContactBrief,
  ListBrief,
  ListDetail,
  ListEntry,
  ContactDetail,
  MeetingBrief,
  MeetingDetail,
  MilestoneDetail,
  MilestoneMember,
  MinuteLine,
  PathBrief,
  PathDetail,
  PathMapData,
  PathRequire,
  PathStage,
  PathPoint,
  PathProgress,
  RoutineStarted,
  Question,
  Status,
  StatusCounts,
  TaskBrief,
  TaskDetail,
  TestingRun,
  RunBlock,
  RunVerdict,
  VaultView,
  LearnDay,
  LearnSeries,
  LearnStep, LinkedFile,
} from './types';
import { STATUSES } from './types';
import { heldClaim } from './claims';
import { isRemindTime } from './remind';
import { LEVELS, type Right } from './rights';
import { localized } from './zones';

/** The hub sent something this page cannot read. */
export class ShapeError extends Error {
  constructor(what: string) {
    super(`unexpected document: ${what}`);
    this.name = 'ShapeError';
  }
}

/** The longest text taken for one line (a title, an id); longer ones are cut, not refused. */
export const MAX_LINE = 500;
/** The longest body taken; the rest is dropped and the page says so. */
export const MAX_BODY = 64 * 1024;
/**
 * The most capabilities kept from `hello`. Only a bound against a hostile or broken hub: the real set is a few hundred
 * short tokens. It must stay well above the engine's own capability count PLUS the ones the hub appends after them
 * (e.g. `decision_other`), because this is a head slice and an appended capability is the first to fall off when the
 * list is too long. It was 200, just under the live count, so a few new engine capabilities dropped `decision_other`
 * and the phone's "own answer" field vanished.
 */
export const MAX_CAPS = 512;

type Obj = Record<string, unknown>;

function isObj(value: unknown): value is Obj {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function str(value: unknown, max = MAX_LINE): string | null {
  return typeof value === 'string' ? value.slice(0, max) : null;
}

function int(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) ? value : null;
}

/** A day as the engine writes it (`YYYY-MM-DD`); anything else is no day. */
function day(value: unknown): string | null {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
}

function status(value: unknown): Status | null {
  return typeof value === 'string' && (STATUSES as readonly string[]).includes(value) ? (value as Status) : null;
}

const CLASSES: readonly DataClass[] = ['public', 'internal', 'private', 'unclassified'];

/** Fail closed: a class this page does not know is `unclassified`, which is never shown. */
export function dataClassOf(value: unknown): DataClass {
  return typeof value === 'string' && (CLASSES as readonly string[]).includes(value)
    ? (value as DataClass)
    : 'unclassified';
}

/** May data of this class be shown on the phone or kept on it? Only `public` and `internal` (MOB-02, MSEC-12). */
export function shownClass(dataClass: DataClass): boolean {
  return dataClass === 'public' || dataClass === 'internal';
}

/** An id of a task as the engine makes them: `area/slug`, printable, no path tricks. */
const ID = /^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/;

export function isTaskId(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 200 && ID.test(value) && !value.split('/').includes('..');
}

/** An area name as the engine makes them. */
/** The id of a decision of a session: `<area>/dec/<file name>`. */
export function isDecisionId(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 300) return false;
  const [area, dec, name, rest] = value.split('/');
  return isAreaName(area) && dec === 'dec' && name !== undefined && /^[A-Za-z0-9._-]+$/.test(name) && name !== '..' && rest === undefined;
}

export function isAreaName(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9._-]{1,100}$/.test(value) && value !== '.' && value !== '..';
}

/** The most plans a task is taken to play into (the engine allows as many entries as any list). */
export const MAX_TOUCHES = 50;

/**
 * The plans a task plays into (`touches`): ids of plans of areas `shown` lets through, each once, in their order; none
 * when there is none of them (MOB-02: a plan of a hidden area is never named on the phone).
 */
export function touchesOf(value: unknown, shown: (area: string) => boolean): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const id of value) {
    if (!isTaskId(id) || out.includes(id) || !shown(id.split('/')[0]!)) continue;
    out.push(id);
    if (out.length === MAX_TOUCHES) break;
  }
  return out;
}

/** The task with only the plans it plays into that `shown` lets through (the field gone when none stays). */
function withTouches(task: TaskBrief, raw: unknown, shown: (area: string) => boolean): TaskBrief {
  const touches = touchesOf(raw, shown);
  return touches.length > 0 ? { ...task, touches } : task;
}

/** The tag of an acceptance list (a hand run still to do): the list of the phone can hide those tasks. */
export const ACCEPTANCE_TAG = 'needs-live-test';

export function taskBrief(value: unknown): TaskBrief | null {
  if (!isObj(value)) return null;
  const id = value['id'];
  const area = value['area'];
  const title = str(value['title']);
  if (!isTaskId(id) || !isAreaName(area) || title === null) return null;
  // The id starts with its area: a task that claims another area than its id is not taken (it would slip past the
  // filter of the classes).
  if (!id.startsWith(`${area}/`)) return null;
  const questions = int(value['open_questions']);
  const step = int(value['repeat_step']);
  const repeat = routineWord(value['repeat']);
  const after = str(value['repeat_after'], 200);
  return {
    id,
    area,
    title,
    status: status(value['status']),
    prio: int(value['prio']),
    due: day(value['due']),
    remind: day(value['remind']),
    ...taskDates(value),
    ...(isRemindTime(value['remind_at']) ? { remindAt: value['remind_at'] } : {}),
    openQuestions: questions !== null && questions > 0 ? questions : 0,
    ...(repeat !== null ? { repeat } : {}),
    ...(step !== null && step >= 1 ? { repeatStep: step } : {}),
    ...(after !== null ? { repeatAfter: after } : {}),
    ...(Array.isArray(value['code']) && value['code'].some((c) => typeof c === 'string' && c !== '') ? { hasCode: true as const } : {}),
    ...(Array.isArray(value['tags']) && value['tags'].includes(ACCEPTANCE_TAG) ? { acceptanceList: true as const } : {}),
    ...heldClaim(value['claim']),
    etag: str(value['etag'], 200),
  };
}

/** The days made, changed and started of a task (`updated` may carry a time: its day); only those that are days. */
export function taskDates(value: Obj): Pick<TaskBrief, 'created' | 'updated' | 'start'> {
  const out: Pick<TaskBrief, 'created' | 'updated' | 'start'> = {};
  for (const key of ['created', 'updated', 'start'] as const) {
    const d = day(str(value[key])?.slice(0, 10));
    if (d) out[key] = d;
  }
  return out;
}

/** `repeat`: one interval or a ladder (`1w,4w,12w`), as the engine writes it; anything else is no routine. */
function routineWord(value: unknown): string | null {
  return typeof value === 'string' && /^\d{1,4}[dwmy](,\d{1,4}[dwmy]){0,11}$/.test(value) ? value : null;
}

/** `/api/tasks/areas`: the areas with the class the hub gives them. */
export function areaClasses(doc: unknown): Map<string, DataClass> {
  if (!isObj(doc) || !Array.isArray(doc['areas'])) throw new ShapeError('areas');
  const classes = new Map<string, DataClass>();
  for (const entry of doc['areas']) {
    if (!isObj(entry) || !isAreaName(entry['name'])) continue;
    classes.set(entry['name'], dataClassOf(entry['data_class']));
  }
  return classes;
}

/**
 * The snapshot, cut to what this phone may show: areas whose class is `public` or `internal`, and their tasks. An
 * area the snapshot names but the class list does not is hidden (fail closed), and counted, so the page can say
 * that it shows a part (MUI-06).
 */
export function vaultView(doc: unknown, classes: Map<string, DataClass>, nextDoc?: unknown): VaultView {
  if (!isObj(doc) || doc['kind'] !== 'tasks.snapshot') throw new ShapeError('snapshot');
  const rev = str(doc['rev'], 200);
  if (rev === null || !Array.isArray(doc['tasks']) || !Array.isArray(doc['areas'])) throw new ShapeError('snapshot');
  const named = new Set<string>();
  const byArea = new Map<string, unknown>();
  for (const entry of doc['areas']) {
    if (!isObj(entry) || !isAreaName(entry['name'])) continue;
    named.add(entry['name']);
    byArea.set(entry['name'], entry['by_status']);
  }
  for (const name of classes.keys()) named.add(name);
  const areas: AreaInfo[] = [];
  let hiddenAreas = 0;
  for (const name of [...named].sort()) {
    const dataClass = classes.get(name) ?? 'unclassified';
    if (shownClass(dataClass)) areas.push({ name, dataClass });
    else hiddenAreas += 1;
  }
  const shown = new Set(areas.map((a) => a.name));
  const tasks: TaskBrief[] = [];
  for (const entry of doc['tasks']) {
    const brief = taskBrief(entry);
    if (brief && shown.has(brief.area)) tasks.push(withTouches(brief, isObj(entry) ? entry['touches'] : undefined, (a) => shown.has(a)));
  }
  // The engine counts per area; the page only adds up the areas it shows, so a hidden area adds nothing (MOB-02).
  const counts: StatusCounts = {};
  for (const name of shown) {
    const add = statusCounts(byArea.get(name));
    for (const s of STATUSES) if (add[s] !== undefined) counts[s] = (counts[s] ?? 0) + add[s];
  }
  const next = nextDoc === undefined ? [] : nextPicks(nextDoc, shown);
  // The projects (titles for the groups of the competence map): of shown areas only, as the hub cut them.
  const projects = Array.isArray(doc['projects'])
    ? doc['projects'].slice(0, MAX_PATHS).flatMap((p) => {
        if (!isObj(p) || !isTaskId(p['id']) || !shown.has(p['id'].split('/')[0]!)) return [];
        const title = str(p['title']);
        return title === null ? [] : [{ id: p['id'], title }];
      })
    : [];
  // The plans (titles for the plans a task plays into): of shown areas only, as the hub cut them.
  const plans = Array.isArray(doc['plans'])
    ? doc['plans'].slice(0, MAX_PATHS).flatMap((p) => {
        if (!isObj(p) || !isTaskId(p['id']) || !shown.has(p['id'].split('/')[0]!)) return [];
        const title = str(p['title']);
        return title === null ? [] : [{ id: p['id'], title }];
      })
    : [];
  return { rev, tasks, areas, hiddenAreas, counts, next, projects, plans };
}

/** The kind of the file `tasks-hub phone export` writes: the vault as a paired phone is given it, read only. */
export const PHONE_EXPORT_KIND = 'tasks.phone_export';

/** The largest export file the page reads (a vault of some thousand tasks is well below). */
export const MAX_EXPORT_BYTES = 8 * 1024 * 1024;

/**
 * An export file that holds an area of another class than `public` or `internal`, or one it does not name with its
 * class, or that does not say the hub cut it by the classes: the whole file is refused (fail closed, MOB-02). Nothing of
 * it is shown or kept.
 */
export class ExportClassError extends Error {
  constructor(what: string) {
    super(`export refused: ${what}`);
    this.name = 'ExportClassError';
  }
}

export interface PhoneExport {
  view: VaultView;
  /** When the hub wrote the file (ISO time): the "as of" of what it shows. */
  exportedAt: string;
}

/**
 * A `tasks.phone_export` (the third way to the vault, a file): the snapshot and the picks of `next` the hub cut for a
 * phone, with the class of every area it holds. Checked like a document of the hub (MSEC-13), and stricter: an area
 * that is not `public`/`internal`, or a task or area of the snapshot the class list does not name, refuses the whole
 * file instead of being hidden, since a file that holds it was not cut for a phone.
 */
export function phoneExport(doc: unknown): PhoneExport {
  if (!isObj(doc) || doc['kind'] !== PHONE_EXPORT_KIND || doc['schema'] !== 1) throw new ShapeError('export');
  if (doc['classes_asked'] !== true) throw new ExportClassError('classes not asked');
  const at = str(doc['exported_at'], 40);
  if (at === null || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(at) || Number.isNaN(Date.parse(at))) {
    throw new ShapeError('export time');
  }
  if (!Array.isArray(doc['areas'])) throw new ShapeError('export areas');
  const classes = new Map<string, DataClass>();
  for (const entry of doc['areas']) {
    if (!isObj(entry) || !isAreaName(entry['name'])) throw new ExportClassError('an area without a name');
    const dataClass = dataClassOf(entry['data_class']);
    if (!shownClass(dataClass)) throw new ExportClassError(`area ${entry['name']} is ${dataClass}`);
    classes.set(entry['name'], dataClass);
  }
  const snapshot = doc['snapshot'];
  if (!isObj(snapshot) || !Array.isArray(snapshot['areas']) || !Array.isArray(snapshot['tasks'])) {
    throw new ShapeError('export snapshot');
  }
  for (const entry of snapshot['areas']) {
    if (isObj(entry) && typeof entry['name'] === 'string' && !classes.has(entry['name'])) {
      throw new ExportClassError('an area without a class');
    }
  }
  for (const entry of snapshot['tasks']) {
    if (isObj(entry) && typeof entry['area'] === 'string' && !classes.has(entry['area'])) {
      throw new ExportClassError('a task of an area without a class');
    }
  }
  const view = vaultView(snapshot, classes, doc['next']);
  return { view, exportedAt: new Date(at).toISOString() };
}

/** `by_status` of one area: a count is a whole number of at least 0 under a status word; anything else is left out. */
export function statusCounts(value: unknown): StatusCounts {
  const counts: StatusCounts = {};
  if (!isObj(value)) return counts;
  for (const s of STATUSES) {
    const n = int(value[s]);
    if (n !== null && n >= 0) counts[s] = n;
  }
  return counts;
}

/** The most picks of `tasks.next` the page keeps. */
export const MAX_NEXT = 5;

function nextPick(value: unknown): NextPick | null {
  if (!isObj(value)) return null;
  const id = value['id'];
  const title = str(value['title']);
  if (!isTaskId(id) || title === null) return null;
  return { id, area: id.slice(0, id.indexOf('/')), title, status: status(value['status']), prio: int(value['prio']) };
}

/**
 * `/api/tasks/next`: the engine's pick and its alternatives, in its order, only those of shown areas (the area is
 * the start of the id, the way the engine makes ids), each task once.
 */
export function nextPicks(doc: unknown, shown: ReadonlySet<string>): NextPick[] {
  if (!isObj(doc) || doc['kind'] !== 'tasks.next') throw new ShapeError('next');
  const raw = [doc['task'], ...(Array.isArray(doc['alternatives']) ? doc['alternatives'] : [])];
  const picks: NextPick[] = [];
  for (const entry of raw) {
    const pick = nextPick(entry);
    if (!pick || !shown.has(pick.area) || picks.some((p) => p.id === pick.id)) continue;
    picks.push(pick);
    if (picks.length === MAX_NEXT) break;
  }
  return picks;
}

function question(value: unknown): Question | null {
  if (!isObj(value)) return null;
  const n = int(value['n']);
  const title = str(value['title']);
  if (n === null || title === null || !Array.isArray(value['options'])) return null;
  const key = str(value['key'], 20);
  const options = value['options'].flatMap((o) => {
    if (!isObj(o)) return [];
    const on = int(o['n']);
    const text = str(o['text']);
    if (on === null || text === null) return [];
    return [{ n: on, text, recommended: o['recommended'] === true, chosen: o['chosen'] === true }];
  });
  return { n, key: key !== null && /^q\d+$/.test(key) ? key : null, title, answered: value['answered'] === true, options };
}

/** The most linked files of one text taken (the hub lists at most as many). */
const MAX_LINKED = 300;

/** `linked_files` of a task or a path; an older hub sends none. */
function linkedFiles(value: unknown): LinkedFile[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, MAX_LINKED).flatMap((f) => {
    const link = isObj(f) ? f['link'] : undefined;
    if (!isObj(f) || typeof link !== 'string' || link === '' || link.length > 500) return [];
    const size = f['size'];
    return [{ link, size: Number.isSafeInteger(size) && (size as number) >= 0 ? (size as number) : null, github: githubUrl(f['github'], true) }];
  });
}

/** `/api/tasks/task`: one task with its body, only when its area may be shown. */
export function taskDetail(doc: unknown, classes: Map<string, DataClass>): TaskDetail {
  if (!isObj(doc) || doc['kind'] !== 'tasks.task') throw new ShapeError('task');
  const task = taskBrief(doc['task']);
  if (task === null) throw new ShapeError('task');
  if (!shownClass(classes.get(task.area) ?? 'unclassified')) throw new ShapeError('task of a hidden area');
  const rawBody = typeof doc['body'] === 'string' ? doc['body'] : '';
  const questions = Array.isArray(doc['questions'])
    ? doc['questions'].map(question).filter((q): q is Question => q !== null)
    : [];
  return {
    task: withTouches(task, isObj(doc['task']) ? doc['task']['touches'] : undefined, (a) => shownClass(classes.get(a) ?? 'unclassified')),
    body: rawBody.slice(0, MAX_BODY),
    bodyTruncated: doc['body_truncated'] === true || rawBody.length > MAX_BODY,
    questions,
    linked: linkedFiles(doc['linked_files']),
  };
}

/** The longest list of paths and of points of one path taken; the rest is dropped (the hub sends far fewer). */
export const MAX_PATHS = 200;
export const MAX_POINTS = 1000;

function count(value: unknown): number {
  const n = int(value);
  return n !== null && n >= 0 ? n : 0;
}

function progress(value: unknown): PathProgress {
  const p = isObj(value) ? value : {};
  return {
    learned: count(p['learned']),
    seen: count(p['seen']),
    dropped: count(p['dropped']),
    open: count(p['open']),
    blocked: count(p['blocked']),
    total: count(p['total']),
  };
}

/** A path of the list; null when it is no path of a shown area (the hub cut already; the page checks again). */
export function pathBrief(value: unknown, classes: Map<string, DataClass>): PathBrief | null {
  if (!isObj(value)) return null;
  const id = value['id'];
  const area = value['area'];
  const title = str(value['title']);
  if (!isTaskId(id) || !isAreaName(area) || id.split('/')[0] !== area || title === null) return null;
  if (!shownClass(classes.get(area) ?? 'unclassified')) return null;
  const icon = isObj(value['icon']) && value['icon']['kind'] === 'emoji' ? str(value['icon']['value'], 16) : null;
  const xp = isObj(value['xp']) ? { earned: count(value['xp']['earned']), possible: count(value['xp']['possible']) } : null;
  const level =
    isObj(value['level']) && int(value['level']['level']) !== null
      ? { level: count(value['level']['level']), name: str(value['level']['name'], 80) ?? '' }
      : null;
  return {
    id,
    area,
    title,
    status: str(value['status'], 20) ?? '',
    summary: str(value['summary']) ?? '',
    icon,
    progress: progress(value['progress']),
    xp: xp && xp.possible > 0 ? xp : null,
    level,
    etag: str(value['etag'], 200),
    stage: pathStage(value['stage']),
    project: shownId(value['project'], classes),
    requires: Array.isArray(value['requires'])
      ? value['requires']
          .slice(0, MAX_EDGES)
          .map((r) => pathRequire(r, classes))
          .filter((r): r is PathRequire => r !== null)
      : [],
    waitingOn: Array.isArray(value['waiting_on'])
      ? value['waiting_on'].slice(0, MAX_EDGES).flatMap((w) => (isObj(w) ? [{ id: shownId(w['id'], classes), via: shownId(w['via'], classes) }] : []))
      : [],
  };
}

/** The most requirements of one path taken (a file names a handful). */
const MAX_EDGES = 50;
const PATH_STAGES: readonly PathStage[] = ['done', 'parked', 'waiting', 'doing', 'idle'];
const REQUIRE_KINDS: readonly PathRequire['kind'][] = ['path', 'project', 'unknown', 'foreign', 'bad'];

function pathStage(value: unknown): PathStage | null {
  return typeof value === 'string' && (PATH_STAGES as readonly string[]).includes(value) ? (value as PathStage) : null;
}

/** An id of a path or project this phone may name: `area/slug` of a shown area; anything else is null (MOB-02). */
function shownId(value: unknown, classes: Map<string, DataClass>): string | null {
  if (!isTaskId(value)) return null;
  return shownClass(classes.get(value.split('/')[0]!) ?? 'unclassified') ? value : null;
}

/** One requirement; its id kept only when it names a path or project of a shown area. */
function pathRequire(value: unknown, classes: Map<string, DataClass>): PathRequire | null {
  if (!isObj(value)) return null;
  const kind = typeof value['kind'] === 'string' && (REQUIRE_KINDS as readonly string[]).includes(value['kind']) ? (value['kind'] as PathRequire['kind']) : 'bad';
  return {
    id: kind === 'path' || kind === 'project' || kind === 'unknown' ? shownId(value['id'], classes) : null,
    gate: value['gate'] === 'hard' ? 'hard' : 'soft',
    kind,
    met: value['met'] === true,
  };
}

/** `tasks.paths` as the hub cut it for this phone; `partial`: some could not be read on the PC. */
export function pathList(doc: unknown, classes: Map<string, DataClass>): { paths: PathBrief[]; partial: boolean } {
  if (!isObj(doc) || doc['kind'] !== 'tasks.paths' || !Array.isArray(doc['items'])) throw new ShapeError('paths');
  const paths = doc['items']
    .slice(0, MAX_PATHS)
    .map((item) => pathBrief(item, classes))
    .filter((p): p is PathBrief => p !== null);
  return { paths, partial: doc['partial'] === true };
}

/**
 * `tasks.paths` with `include_done` for the competence map: the list, the circles (only those whose every id is of a
 * shown area) and the finished projects a requirement names (shown areas only).
 */
export function pathMapData(doc: unknown, classes: Map<string, DataClass>): PathMapData {
  const { paths, partial } = pathList(doc, classes);
  const d = doc as Obj;
  const cycles = Array.isArray(d['requires_cycles'])
    ? d['requires_cycles'].slice(0, MAX_EDGES).flatMap((c) => {
        if (!Array.isArray(c) || c.length === 0) return [];
        const ids = c.slice(0, MAX_EDGES).map((id) => shownId(id, classes));
        return ids.every((id): id is string => id !== null) ? [ids] : [];
      })
    : [];
  const doneProjects = Array.isArray(d['done_projects'])
    ? d['done_projects'].slice(0, MAX_PATHS).flatMap((p) => {
        if (!isObj(p)) return [];
        const id = shownId(p['id'], classes);
        const title = str(p['title']);
        return id !== null && title !== null ? [{ id, title }] : [];
      })
    : [];
  return { paths, partial, cycles, doneProjects };
}

/** The longest list of members of a milestone taken. */
const MAX_MEMBERS = 200;

/** `tasks.milestone` as the hub cut it for this phone; a milestone of an area not shown is refused. */
export function milestoneDetail(doc: unknown, classes: Map<string, DataClass>): MilestoneDetail {
  if (!isObj(doc) || doc['kind'] !== 'tasks.milestone' || !isObj(doc['milestone'])) throw new ShapeError('milestone');
  const m = doc['milestone'];
  const id = shownId(m['id'], classes);
  const title = str(m['title']);
  if (id === null || title === null) throw new ShapeError('milestone');
  const progress = isObj(m['progress']) ? m['progress'] : {};
  const members = Array.isArray(doc['members'])
    ? doc['members'].slice(0, MAX_MEMBERS).flatMap((x): MilestoneMember[] => {
        if (!isObj(x)) return [];
        const shown = shownId(x['id'], classes);
        return [{ id: shown, title: shown === null ? null : (str(x['title']) ?? shown), kind: str(x['kind'], 20) ?? '', done: x['state'] === 'done' }];
      })
    : [];
  return {
    id,
    title,
    reached: day(m['reached']),
    due: day(m['due']),
    summary: str(m['summary']) ?? '',
    progress: { members: count(progress['members']), membersDone: count(progress['members_done']) },
    members,
  };
}

/** A web address of a point, or null: the phone opens nothing else. */
function webLink(value: unknown): string | null {
  const link = str(value, 2000);
  return link !== null && (link.startsWith('https://') || link.startsWith('http://')) ? link : null;
}

function pathPoint(value: unknown): PathPoint | null {
  if (!isObj(value)) return null;
  const index = int(value['index']);
  const key = str(value['key'], 64);
  if (index === null || key === null || key === '') return null;
  const promoted = value['promoted'];
  return {
    index,
    key,
    parent: int(value['parent']),
    depth: count(value['depth']),
    state: str(value['state'], 20) ?? 'open',
    derived: str(value['derived'], 20) ?? str(value['state'], 20) ?? 'open',
    children: count(value['children']),
    label: str(value['label'], 1000) ?? key,
    note: str(value['note'], 4000),
    reason: str(value['reason']),
    link: webLink(value['link']),
    file: webLink(value['link']) === null ? str(value['link'], 2000) : null,
    promoted: isTaskId(promoted) ? promoted : null,
    xp: int(value['xp']),
    needsResult: value['needs_result'] === true,
  };
}

/** `tasks.path` as the hub cut it; a path of an area this phone does not show is refused. */
export function pathDetail(doc: unknown, classes: Map<string, DataClass>): PathDetail {
  if (!isObj(doc) || doc['kind'] !== 'tasks.path') throw new ShapeError('path');
  const path = pathBrief(doc['path'], classes);
  if (path === null) throw new ShapeError('path of a hidden area');
  const points = Array.isArray(doc['nodes'])
    ? doc['nodes']
        .slice(0, MAX_POINTS)
        .map(pathPoint)
        .filter((p): p is PathPoint => p !== null)
    : [];
  const rawBody = typeof doc['body'] === 'string' ? doc['body'] : '';
  return { path, body: rawBody.slice(0, MAX_BODY), points, linked: linkedFiles(doc['linked_files']) };
}

/** The longest list of contacts taken (the page reads at most 10 pages of 100 from the hub). */
export const MAX_CONTACTS = 1000;
/** The most addresses and numbers of one contact. */
const MAX_REACH = 20;

/** A mail address as the page links it: one `@`, no space, no control character, nothing that makes a link a script. */
export function plainEmail(value: unknown): string | null {
  const text = str(value, 254);
  return text !== null && /^[^\s@<>"'`\\?#%&]+@[^\s@<>"'`\\?#%&]+\.[^\s@<>"'`\\?#%&]+$/.test(text) ? text : null;
}

/** A phone number as the page links it: digits and the signs of a number, nothing else (no `;` that adds a command). */
export function plainPhone(value: unknown): string | null {
  const text = str(value, 40);
  return text !== null && /^\+?[0-9][0-9 ()./-]{2,38}$/.test(text) ? text : null;
}

function reach(value: unknown, one: (v: unknown) => string | null): string[] {
  return Array.isArray(value)
    ? value
        .slice(0, MAX_REACH)
        .map(one)
        .filter((v): v is string => v !== null)
    : [];
}

/** A contact of the list; null when it is no contact of a shown area (the hub cut already; the page checks again). */
export function contactBrief(value: unknown, classes: Map<string, DataClass>): ContactBrief | null {
  if (!isObj(value)) return null;
  const id = value['id'];
  const area = value['area'];
  const name = str(value['name'], 200);
  if (!isTaskId(id) || !isAreaName(area) || id.split('/')[0] !== area || name === null || name === '') return null;
  if (!shownClass(classes.get(area) ?? 'unclassified')) return null;
  // The hub leaves the fields out of a contact whose data it does not release: no `emails` at all says "not given".
  const data = Array.isArray(value['emails']) || Array.isArray(value['phones']);
  const tags = Array.isArray(value['tags']) ? value['tags'].map((x) => str(x, 40)).filter((x): x is string => x !== null && x !== '') : [];
  return {
    id,
    area,
    name,
    org: str(value['org'], 200),
    role: str(value['role'], 200),
    tz: str(value['tz'], 64),
    tags: tags.slice(0, 20),
    emails: reach(value['emails'], plainEmail),
    phones: reach(value['phones'], plainPhone),
    data,
    summary: data ? str(value['summary'], 500) : null,
    etag: str(value['etag'], 100),
  };
}

/** `tasks.contacts` as the hub cut it, by name; `partial`: the page held more. */
export function contactList(doc: unknown, classes: Map<string, DataClass>): { contacts: ContactBrief[]; partial: boolean } {
  if (!isObj(doc) || doc['kind'] !== 'tasks.contacts' || !Array.isArray(doc['items'])) throw new ShapeError('contacts');
  const contacts = doc['items']
    .slice(0, MAX_CONTACTS)
    .map((item) => contactBrief(item, classes))
    .filter((c): c is ContactBrief => c !== null)
    .sort((a, b) => a.name.localeCompare(b.name));
  return { contacts, partial: doc['partial'] === true };
}

/** `tasks.contact` as the hub cut it; a contact of an area this phone does not show is refused. */
export function contactDetail(doc: unknown, classes: Map<string, DataClass>): ContactDetail {
  if (!isObj(doc) || doc['kind'] !== 'tasks.contact') throw new ShapeError('contact');
  const contact = contactBrief(doc['contact'], classes);
  if (contact === null) throw new ShapeError('contact of a hidden area');
  const history = Array.isArray(doc['history']) ? doc['history'].filter(isObj) : [];
  return {
    contact,
    notes: contact.data && typeof doc['notes'] === 'string' ? doc['notes'].slice(0, MAX_BODY) : '',
    history: history
      .slice(0, 50)
      .map((h) => ({ id: h['id'], title: str(h['title']), present: h['present'] === true }))
      .filter((h): h is { id: string; title: string; present: boolean } => isTaskId(h.id) && h.title !== null),
  };
}

/** The longest list of meetings taken (the hub sends one page of at most 100). */
export const MAX_MEETINGS = 100;

/** `YYYY-MM-DDTHH:MM` or `YYYY-MM-DD` (the engine's `starts_at`, `ends_at`), or null. */
function stamp(value: unknown): string | null {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/.test(value) ? value : null;
}

/** A meeting of the list; null when it is no meeting of a shown area (the hub cut already; the page checks again). */
export function meetingBrief(value: unknown, classes: Map<string, DataClass>): MeetingBrief | null {
  if (!isObj(value)) return null;
  const id = value['id'];
  const area = value['area'];
  const title = str(value['title']);
  const date = day(value['date']);
  if (!isTaskId(id) || !isAreaName(area) || id.split('/')[0] !== area || title === null || date === null) return null;
  if (!shownClass(classes.get(area) ?? 'unclassified')) return null;
  const time = typeof value['time'] === 'string' && /^\d{2}:\d{2}$/.test(value['time']) ? value['time'] : null;
  const online = webLink(value['online']);
  // shown in the phone's time, the original beside it (zones.ts); a zone this browser does not know stays as written
  return localized({
    id,
    area,
    title,
    status: str(value['status'], 20) ?? 'planned',
    date,
    time,
    end: str(value['end'], 20),
    allDay: value['all_day'] === true || time === null,
    startsAt: stamp(value['starts_at']),
    endsAt: stamp(value['ends_at']),
    tz: str(value['tz'], 64),
    zoned: null,
    location: str(value['location'], 200),
    online,
    onlineService: online ? str(value['online_service'], 20) : null,
    icon: isObj(value['icon']) && value['icon']['kind'] === 'emoji' ? str(value['icon']['value'], 16) : null,
  });
}

/** `tasks.meetings` as the hub cut it, in the order of their time; `partial`: the window held more. */
export function meetingList(doc: unknown, classes: Map<string, DataClass>): { meetings: MeetingBrief[]; partial: boolean } {
  if (!isObj(doc) || doc['kind'] !== 'tasks.meetings' || !Array.isArray(doc['items'])) throw new ShapeError('meetings');
  const meetings = doc['items']
    .slice(0, MAX_MEETINGS)
    .map((item) => meetingBrief(item, classes))
    .filter((m): m is MeetingBrief => m !== null)
    .sort((a, b) => `${a.date} ${a.time ?? ''}`.localeCompare(`${b.date} ${b.time ?? ''}`));
  return { meetings, partial: doc['partial'] === true };
}

/** The lines of `## Protokoll` (or `## Minutes`) of a body, as the engine writes them: `- HH:MM text`. */
export function minutesOf(body: string): MinuteLine[] {
  const lines = body.split(/\r?\n/);
  const at = lines.findIndex((l) => /^## (Protokoll|Minutes)\s*$/.test(l));
  if (at < 0) return [];
  const out: MinuteLine[] = [];
  for (const line of lines.slice(at + 1)) {
    if (/^## /.test(line)) break;
    const m = /^- (\d{2}:\d{2}) (.+)$/.exec(line.trim());
    if (m) out.push({ at: m[1] ?? '', text: (m[2] ?? '').slice(0, MAX_LINE) });
  }
  return out;
}

/** `tasks.meeting` as the hub cut it; a meeting of an area this phone does not show is refused. */
export function meetingDetail(doc: unknown, classes: Map<string, DataClass>): MeetingDetail {
  if (!isObj(doc) || doc['kind'] !== 'tasks.meeting') throw new ShapeError('meeting');
  const meeting = meetingBrief(doc['meeting'], classes);
  if (meeting === null) throw new ShapeError('meeting of a hidden area');
  const items = (v: unknown) => (Array.isArray(v) ? v.filter(isObj) : []);
  return {
    meeting,
    agenda: items(doc['agenda'])
      .map((a) => ({ n: count(a['n']), text: str(a['text']) ?? '', ticked: a['ticked'] === true }))
      .filter((a) => a.text !== ''),
    minutes: minutesOf(typeof doc['body'] === 'string' ? doc['body'].slice(0, MAX_BODY) : ''),
    followups: items(doc['followups'])
      .map((f) => ({
        n: count(f['n']),
        text: str(f['text']) ?? '',
        ticked: f['ticked'] === true,
        task: isTaskId(f['task']) ? (f['task'] as string) : null,
      }))
      .filter((f) => f.text !== ''),
    // The name and the tick only: an address the hub let through for a public area stays out of the page.
    participants: items(doc['participants'])
      .slice(0, MAX_PARTICIPANTS)
      .map((p) => ({ n: count(p['n']), name: str(p['name'], 200) ?? '', present: p['present'] === true }))
      .filter((p) => p.name !== '' && p.n > 0),
  };
}

/** The most participants shown. */
export const MAX_PARTICIPANTS = 200;

/** A line of the minutes for the eye: a photo or a voice note the engine wrote as a link shows its name, not the link. */
export function minuteShown(text: string): { kind: 'text' | 'photo' | 'audio'; text: string } {
  const photo = /^!\[([^\]]*)\]\(assets\/[^)\s]+\)$/.exec(text);
  if (photo) return { kind: 'photo', text: photo[1] ?? '' };
  const audio = /^\[Audio: ([^\]]*)\]\(assets\/[^)\s]+\)$/.exec(text);
  if (audio) return { kind: 'audio', text: audio[1] ?? '' };
  return { kind: 'text', text };
}

export const OP_ERROR_CODES: readonly OpErrorCode[] = [
  'invalid_argument',
  'not_found',
  'conflict',
  'exists',
  'forbidden',
  'locked',
  'lock_stuck',
  'unsupported_schema',
  'payload_too_large',
  'rollback_incomplete',
  'io',
  'internal',
];

/** A word of the engine this page does not know counts as `internal` (the contract says so). */
function errorCode(value: unknown): OpErrorCode {
  return typeof value === 'string' && (OP_ERROR_CODES as readonly string[]).includes(value)
    ? (value as OpErrorCode)
    : 'internal';
}

/** `routines_started` of a finished write: the routines that waited for it and got their first due date. */
function routinesStarted(value: unknown): RoutineStarted[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 50).flatMap((entry) => {
    if (!isObj(entry)) return [];
    const due = day(entry['due']);
    const after = str(entry['after'], 200);
    return isTaskId(entry['id']) && due !== null && after !== null ? [{ id: entry['id'], due, after }] : [];
  });
}

/** `/api/tasks/ops` with one operation: what the engine said to it. */
export function opOutcome(doc: unknown): OpOutcome {
  if (!isObj(doc) || doc['kind'] !== 'tasks.result' || !Array.isArray(doc['results'])) throw new ShapeError('result');
  const entry = doc['results'][0];
  if (!isObj(entry)) throw new ShapeError('result');
  if (entry['ok'] === true && doc['ok'] === true) {
    const started = routinesStarted(entry['routines_started']);
    return { ok: true, id: isTaskId(entry['id']) ? entry['id'] : null, ...(started.length > 0 ? { routinesStarted: started } : {}) };
  }
  const error = isObj(entry['error']) ? entry['error'] : {};
  return {
    ok: false,
    code: errorCode(error['code']),
    message: str(error['message']) ?? '',
    retryable: error['retryable'] === true,
  };
}

/** `/api/tasks/done_preview`. */
export function donePreview(doc: unknown): DonePreview {
  if (!isObj(doc) || doc['kind'] !== 'tasks.donepreview') throw new ShapeError('done preview');
  const freed = Array.isArray(doc['freed']) ? doc['freed'].filter(isTaskId) : [];
  const next = isObj(doc['next_round']) ? day(doc['next_round']['due']) : null;
  return {
    already: doc['already'] === true,
    confirm: str(doc['confirm'], 200),
    closesPlan: str(doc['closes_plan'], 200),
    closesProject: str(doc['closes_project'], 200),
    freed,
    nextDue: next,
    endsRoutine: doc['ends_routine'] === true,
  };
}

/** `/api/tasks/device`: the level this device has now; anything else is no level (the page keeps what it had). */
export function deviceLevel(doc: unknown): Right {
  if (!isObj(doc) || doc['kind'] !== 'tasks.device') throw new ShapeError('device');
  const level = doc['level'];
  if (typeof level !== 'string' || !(LEVELS as readonly string[]).includes(level)) throw new ShapeError('device level');
  return level as Right;
}

/**
 * `/api/tasks/testing_sheets`: the names of the sheets that name the task `id` (only for that id); `null` when the PC is
 * not paired with testing (`linked: false`), which is the usual case and nothing to show.
 */
const GITHUB_REPO = /^https:\/\/github\.com\/[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/;
const GITHUB_FILE = /^https:\/\/github\.com\/[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}(?:\/blob\/HEAD\/[A-Za-z0-9._~%/-]+)?$/;

/**
 * An address on GitHub as the hub gave it, or null: only a repository of github.com, and a file below it. The browser
 * reads a dot segment also when written with %2e (`%2e%2e`, `.%2E`): an address that it would change on the way (as
 * the kit does, appkit@192c06a) is not taken, so a link never leaves the repository it names.
 */
function githubUrl(value: unknown, file: boolean): string | null {
  if (typeof value !== 'string' || !(file ? GITHUB_FILE : GITHUB_REPO).test(value)) return null;
  try {
    return new URL(value).href === value ? value : null;
  } catch {
    return null;
  }
}

const DOCMAP_STATES: readonly CodePlace['docmap'][] = ['found', 'stale', 'no_map'];

/**
 * `/api/tasks/code`: the places in code of the task `id`, at most 50; a place without its repo or with a state the page
 * does not know is left out, an address that is not GitHub's too (`open` is the PC's: a phone opens nothing).
 */
export function codePlaces(doc: unknown, id: string): CodePlace[] {
  if (!isObj(doc) || doc['kind'] !== 'tasks.code_places' || doc['id'] !== id || !Array.isArray(doc['places'])) {
    throw new ShapeError('code places');
  }
  const out: CodePlace[] = [];
  for (const p of doc['places'].slice(0, 50)) {
    if (!isObj(p)) continue;
    const place = str(p['place'], 300);
    const repo = str(p['repo'], 300);
    const path = str(p['path'], 300);
    const docmap = DOCMAP_STATES.find((s) => s === p['docmap']);
    if (place === null || place === '' || repo === null || repo === '' || path === null || docmap === undefined) continue;
    const name = str(p['name'], 300);
    const github = githubUrl(p['github'], false);
    const githubFile = githubUrl(p['github_file'], true);
    out.push({
      place,
      repo,
      path,
      ...(name !== null && name !== '' ? { name } : {}),
      docmap,
      ...(github !== null ? { github } : {}),
      ...(githubFile !== null ? { githubFile } : {}),
    });
  }
  return out;
}

export function testingSheets(doc: unknown, id: string): string[] | null {
  if (!isObj(doc) || doc['kind'] !== 'tasks.testing_sheets' || doc['id'] !== id || !Array.isArray(doc['sheets'])) {
    throw new ShapeError('testing sheets');
  }
  if (doc['linked'] === false) return null;
  return doc['sheets']
    .map((s) => str(s, 200))
    .filter((s): s is string => s !== null && s !== '')
    .slice(0, 50);
}

const VERDICTS: readonly RunVerdict[] = ['green', 'red', 'not_written', 'refused', 'failed', 'stopped'];

/** A plain word of the hub (a verdict or an outcome this page may not know): lowercase letters and `_`, short. */
function word(v: unknown): string | null {
  return typeof v === 'string' && /^[a-z_]{1,32}$/.test(v) ? v : null;
}

function runBlock(v: unknown): RunBlock | null {
  if (!isObj(v) || typeof v['written'] !== 'boolean') return null;
  const outcome = word(v['outcome']);
  return outcome === null ? null : { written: v['written'], outcome };
}

/** `/api/tasks/testing_run` (and the answer of a start): where the run stands; a field of the wrong type is left out. */
export function testingRun(doc: unknown): TestingRun {
  if (!isObj(doc) || doc['kind'] !== 'tasks.testing_run') throw new ShapeError('testing run');
  const available = doc['available'] === true;
  const run = doc['run'];
  if (!isObj(run)) return { available, run: null };
  const running = run['running'] === true;
  if (run['what'] === 'task' && isTaskId(run['task'])) {
    const said = word(run['verdict']);
    const verdict = said !== null && (VERDICTS as readonly string[]).includes(said) ? (said as RunVerdict) : null;
    return {
      available,
      run: {
        what: 'task',
        task: run['task'],
        running,
        verdict,
        word: verdict === null ? said : null,
        exit: int(run['exit']),
        block: runBlock(run['block']),
        sheetsRed: typeof run['sheets_red'] === 'boolean' ? run['sheets_red'] : null,
      },
    };
  }
  return { available, run: { what: 'other', running } };
}

/** `hello` of the hub. */
export function hubHello(doc: unknown): HubHello {
  if (!isObj(doc) || !isObj(doc['engine'])) throw new ShapeError('hello');
  const caps = doc['engine']['capabilities'];
  return {
    version: str(doc['version'], 100) ?? '',
    engineReady: doc['engine']['ready'] === true,
    engineProblem: str(doc['engine']['problem']),
    capabilities: Array.isArray(caps)
      ? caps.filter((c): c is string => typeof c === 'string' && /^[a-z_]{1,64}$/.test(c)).slice(0, MAX_CAPS)
      : null,
  };
}

/** A number the engine wrote (a count or hours, may be below 0 as a difference); anything else is 0. */
function figure(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= 1e9 ? value : 0;
}

/** A number of hours or XP, or null. */
function amount(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1e6 ? value : null;
}

export const MAX_STEPS = 50;
export const MAX_DAYS = 800;

/** The first point of a path of `tasks.learn_next`; null when it is no path of a shown area (the hub cut already). */
function learnStep(value: unknown, classes: Map<string, DataClass>): LearnStep | null {
  if (!isObj(value)) return null;
  const path = value['path'];
  const area = value['area'];
  const title = str(value['title']);
  if (!isTaskId(path) || !isAreaName(area) || path.split('/')[0] !== area || title === null) return null;
  if (!shownClass(classes.get(area) ?? 'unclassified')) return null;
  const point = Array.isArray(value['points']) && isObj(value['points'][0]) ? value['points'][0] : null;
  if (point === null) return null;
  const key = str(point['key'], 64);
  const icon = isObj(value['icon']) && value['icon']['kind'] === 'emoji' ? str(value['icon']['value'], 16) : null;
  return {
    path,
    area,
    title,
    icon,
    key: key !== null && key !== '' ? key : null,
    label: str(point['label'], 1000) ?? '',
    stage: str(point['stage_label'], 1000) ?? '',
    hMin: amount(point['h_min']),
    hMax: amount(point['h_max']),
    xp: amount(point['xp']),
    safety: point['safety'] === true,
    link: webLink(point['link']),
    needsResult: point['needs_result'] === true,
  };
}

/** `tasks.learn_next` as the hub cut it for this phone: the next point of each running path. */
export function learnSteps(doc: unknown, classes: Map<string, DataClass>): { steps: LearnStep[]; partial: boolean } {
  if (!isObj(doc) || doc['kind'] !== 'tasks.learn_next' || !Array.isArray(doc['items'])) throw new ShapeError('learn_next');
  const steps = doc['items']
    .slice(0, MAX_STEPS)
    .map((item) => learnStep(item, classes))
    .filter((s): s is LearnStep => s !== null);
  return { steps, partial: doc['partial'] === true };
}

/** `tasks.learn_history` asked by day, as the hub cut it for this phone (over its released areas). */
export function learnSeries(doc: unknown): LearnSeries {
  if (!isObj(doc) || doc['kind'] !== 'tasks.learn_history' || !Array.isArray(doc['points'])) throw new ShapeError('learn_history');
  const streak = isObj(doc['streak']) ? { current: count(doc['streak']['current']), longest: count(doc['streak']['longest']) } : null;
  const days = doc['points']
    .slice(0, MAX_DAYS)
    .flatMap((p): LearnDay[] => {
      if (!isObj(p)) return [];
      const date = day(p['date']);
      if (date === null) return [];
      return [
        {
          date,
          learned: figure(p['learned']),
          seen: figure(p['seen']),
          xp: figure(p['xp']),
          doneH: figure(p['done_h']),
          learning: figure(p['days']) > 0,
        },
      ];
    });
  return { first: day(doc['first']), streak, days, partial: doc['partial'] === true };
}

// ── lists (checklists) ───────────────────────────────────────────────────────────────────────────────

/** The most lists and entries taken from one answer (the hub sends one page). */
export const MAX_LISTS = 200;
export const MAX_ENTRIES = 500;

const LIST_ID = /^_list-[a-z0-9]+(-[a-z0-9]+)*$/;

/** A list id as the engine makes them: `_list-` and a slug. */
export function isListId(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 130 && LIST_ID.test(value);
}

/** An entry id: the id of its list, a slash and its slug. */
export function isEntryId(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 260) return false;
  const [list, slug, ...rest] = value.split('/');
  return rest.length === 0 && isListId(list) && slug !== undefined && /^[A-Za-z0-9._-]{1,128}$/.test(slug) && !slug.startsWith('.');
}

/**
 * Whether the class a list names lets the phone show it: none, `public` or `internal` (the hub sends none, MOB-02). A
 * list that names anything else is not shown, whoever sent it (fail closed).
 */
function listShown(value: Obj): boolean {
  const c = value['class'];
  return c === undefined || c === 'public' || c === 'internal';
}

function listCount(value: unknown): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 1_000_000 ? value : 0;
}

/** A list of the list of lists; null when it is none or not for this phone. */
export function listBrief(value: unknown): ListBrief | null {
  if (!isObj(value) || !isListId(value['id']) || !listShown(value)) return null;
  const title = str(value['title']);
  if (title === null) return null;
  return { id: value['id'], title, total: listCount(value['total']), open: listCount(value['open']), etag: str(value['etag'], 200) };
}

/** `tasks.checklists` as the hub cut it, by title. */
export function listList(doc: unknown): { lists: ListBrief[] } {
  if (!isObj(doc) || doc['kind'] !== 'tasks.checklists' || !Array.isArray(doc['items'])) throw new ShapeError('lists');
  const lists = doc['items']
    .slice(0, MAX_LISTS)
    .map(listBrief)
    .filter((l): l is ListBrief => l !== null)
    .sort((a, b) => a.title.localeCompare(b.title));
  return { lists };
}

function listEntry(value: unknown, list: string): ListEntry | null {
  if (!isObj(value) || !isEntryId(value['id']) || !value['id'].startsWith(`${list}/`)) return null;
  const title = str(value['title']);
  if (title === null) return null;
  const tags = Array.isArray(value['tags']) ? value['tags'].map((t) => str(t, 40)).filter((t): t is string => t !== null).slice(0, 20) : [];
  return {
    id: value['id'],
    title,
    text: str(value['text'], MAX_BODY) ?? '',
    done: typeof value['done'] === 'string' && value['done'] !== '',
    tags,
    depth: Math.min(listCount(value['depth']), 5),
    etag: str(value['etag'], 200),
  };
}

/** `tasks.checklist` as the hub cut it; a list that is not for this phone is refused, and so is an entry of another list. */
export function listDetail(doc: unknown): ListDetail {
  if (!isObj(doc) || doc['kind'] !== 'tasks.checklist' || !Array.isArray(doc['items'])) throw new ShapeError('list');
  const list = listBrief(doc['list']);
  if (list === null) throw new ShapeError('list not for this phone');
  const entries = doc['items']
    .slice(0, MAX_ENTRIES)
    .map((e) => listEntry(e, list.id))
    .filter((e): e is ListEntry => e !== null);
  const total = listCount(doc['matching']) || entries.length;
  return { list, entries, partial: doc['next_offset'] !== undefined && doc['next_offset'] !== null || total > entries.length };
}

