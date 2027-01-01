// The part of the contract `tasks-export/1` / `tasks-ops/1` that the phone shows and writes. The engine (tasks.nvim)
// is the only one that knows the rules of a task; this page never computes a status, an order or a count of its own
// (MOB-05): it shows what the hub sent, and it sends operations.
//
// These are the shapes after `parse.ts` checked them: a document of the hub is untrusted until then (MSEC-13).

import type { RemindPatch } from './remind';

export type Status = 'doing' | 'decision' | 'blocked' | 'open' | 'parked' | 'done';

export const STATUSES: readonly Status[] = ['doing', 'decision', 'blocked', 'open', 'parked', 'done'];

/** The statuses a phone may set with `set` (finishing goes through `done` and its preview). */
export const SETTABLE: readonly Status[] = ['open', 'doing', 'blocked', 'parked', 'decision'];

/** The class of an area. Only `public` and `internal` ever reach this page's screen or storage (MOB-02). */
export type DataClass = 'public' | 'internal' | 'private' | 'unclassified';

export interface AreaInfo {
  name: string;
  dataClass: DataClass;
}

/** One task of a list. */
export interface TaskBrief {
  id: string;
  area: string;
  title: string;
  status: Status | null;
  prio: number | null;
  due: string | null;
  remind: string | null;
  /** The days it was made, last changed and starts (`YYYY-MM-DD`, for the task calendar); absent: none written. */
  created?: string;
  updated?: string;
  start?: string;
  /** The time of day of the reminder (`remind_at`, `HH:MM`, the zone of the hub); absent: none, or a hub that does not send it. */
  remindAt?: string;
  openQuestions: number;
  /** A routine (`repeat`): one interval (`8w`) or a ladder (`1w,4w,12w`), as the engine wrote it; absent: no routine. */
  repeat?: string;
  /** The round of a ladder this open task is (1-based); absent: not said (round 1). */
  repeatStep?: number;
  /** The task or path (or point of one) the routine waits for; with no `due` it has not started yet. */
  repeatAfter?: string;
  /** The task names places in code (`code:`): its section "Betrifft" asks the hub for them. */
  hasCode?: true;
  /**
   * The other plans it plays into (`touches`, capability `touches`; never a membership), by id: only plans of shown
   * areas, as the hub cut them and the page checks again (MOB-02). Absent: none, or a hub that does not send them.
   */
  touches?: string[];
  /**
   * The task is an acceptance list (it carries the tag `needs-live-test`): the list can hide it. Read from the tags
   * the hub sends, no rule of the engine; absent: not tagged, or a hub that sends no tags.
   */
  acceptanceList?: true;
  /**
   * Somebody works on it now: the claim while it holds, its parts unread (`claims.ts`, `claimWords.ts`); absent: free,
   * run out, or a hub that does not send it.
   */
  claim?: Record<string, unknown>;
  /** The version the engine read: every change sends it back (`if_match`), so a newer file is never overwritten. */
  etag: string | null;
}

/** How many open tasks the engine counted per status. */
export type StatusCounts = Partial<Record<Status, number>>;

/** A task the engine names as the next one to take (`tasks.next`), in the engine's order. */
export interface NextPick {
  id: string;
  area: string;
  title: string;
  status: Status | null;
  prio: number | null;
}

/** What the page shows of the vault. */
export interface VaultView {
  rev: string;
  /** Only tasks of shown areas. */
  tasks: TaskBrief[];
  /** The areas that may be shown here, by name. */
  areas: AreaInfo[];
  /** How many areas the hub named that this page does not show (no class, or a class that stays on the PC). */
  hiddenAreas: number;
  /** The engine's counts per status, added up over the shown areas only (`areas[].by_status` of the snapshot). */
  counts: StatusCounts;
  /** What the engine would take next, only the picks of shown areas. */
  next: NextPick[];
  /** The projects of shown areas (id and title), for the groups of the competence map; absent in an older copy. */
  projects?: { id: string; title: string }[];
  /** The plans of shown areas (id and title), for the names of the plans a task plays into; absent in an older copy. */
  plans?: { id: string; title: string }[];
}

export interface QuestionOption {
  n: number;
  text: string;
  recommended: boolean;
  chosen: boolean;
}

export interface Question {
  n: number;
  key: string | null;
  title: string;
  answered: boolean;
  options: QuestionOption[];
}

/**
 * A place in code a task names (`code:`), as the hub resolves it (`/api/tasks/code`): its repo, whether the docmap map
 * of the repo still names it, and its addresses on GitHub (only `https://github.com/...`; anything else is left out).
 */
export interface CodePlace {
  /** As the task writes it, untrusted text. */
  place: string;
  repo: string;
  /** Repo-relative; empty: the root of the repo. */
  path: string;
  name?: string;
  docmap: 'found' | 'stale' | 'no_map';
  github?: string;
  githubFile?: string;
}

/**
 * A file on the PC the text of a task or a path links to, as the hub lists it (`linked_files`): only what the text really
 * links to and the PC may hand on. Everything else a text links to stays a name.
 */
export interface LinkedFile {
  /** The link as the text has it, without its place (`#page=68`). */
  link: string;
  /** Null: the file is not on the PC (GitHub may have it). */
  size: number | null;
  /** Its page on GitHub; null where its checkout is none of GitHub. */
  github: string | null;
}

export interface TaskDetail {
  task: TaskBrief;
  /** Untrusted text, shown as text only. */
  body: string;
  bodyTruncated: boolean;
  questions: Question[];
  linked: LinkedFile[];
}

/** How a learning point is closed, or open again: what a phone may set (`node_set`; blocked is the PC's). */
export type PointState = 'open' | 'learned' | 'seen' | 'dropped';
export const POINT_STATES: readonly PointState[] = ['open', 'learned', 'seen', 'dropped'];

/** The progress of a path or a point, over its leaves (the engine counts; the page shows). */
export interface PathProgress {
  learned: number;
  seen: number;
  dropped: number;
  open: number;
  blocked: number;
  total: number;
}

/** A learning path as the list shows it (the hub's cut, `tasks.paths`). */
export interface PathBrief {
  id: string;
  area: string;
  title: string;
  status: string;
  summary: string;
  /** An emoji of the path; a file is never shown on the phone. */
  icon: string | null;
  progress: PathProgress;
  /** XP earned of the possible ones, when the path carries XP. */
  xp: { earned: number; possible: number } | null;
  /** The level reached, when the path has levels. */
  level: { level: number; name: string } | null;
  /** The version the page saw; a tick goes out with it (MOB-08). */
  etag: string | null;
  /** The engine's stage for the competence map (capability `requires`); null: the hub did not send it. */
  stage: PathStage | null;
  /** The project the path belongs to, when the hub released it. */
  project: string | null;
  /** What the path builds on (`requires`), as the engine judged it; empty when it names nothing or the hub cut it. */
  requires: PathRequire[];
  /** The open hard requirements it waits on (also inherited from its project, `via`). */
  waitingOn: PathWait[];
}

/** The stage of a path for the competence map, as the engine names it (MOB-05: the page never derives it). */
export type PathStage = 'done' | 'parked' | 'waiting' | 'doing' | 'idle';

/**
 * One requirement of a path. `id` is null when it names something this phone may not see (another area, another vault,
 * a broken entry): the page then says "not released" instead of a name.
 */
export interface PathRequire {
  id: string | null;
  gate: 'soft' | 'hard';
  kind: 'path' | 'project' | 'unknown' | 'foreign' | 'bad';
  met: boolean;
}

/** An open hard requirement a path waits on; `via` the project it is inherited from. Ids null as in `PathRequire`. */
export interface PathWait {
  id: string | null;
  via: string | null;
}

/** The learning paths for the competence map: the finished ones too, with the circles and finished projects. */
export interface PathMapData {
  paths: PathBrief[];
  partial: boolean;
  /** Circles of requirements among the paths (ids of shown areas only). */
  cycles: string[][];
  /** Finished projects a requirement names: id and title. */
  doneProjects: { id: string; title: string }[];
}

/** One member of a milestone; `id` and `title` null for one of an area this phone may not see. */
export interface MilestoneMember {
  id: string | null;
  title: string | null;
  kind: string;
  done: boolean;
}

/** A milestone as a tapped notice opens it (`tasks.milestone`, cut by the hub). */
export interface MilestoneDetail {
  id: string;
  title: string;
  /** The day it was reached (`YYYY-MM-DD`); null: not reached (or reached and opened again since). */
  reached: string | null;
  due: string | null;
  summary: string;
  progress: { members: number; membersDone: number };
  members: MilestoneMember[];
}

/** One point of the tree of a path (`tasks.path`, cut by the hub). Label, note and reason are untrusted text. */
export interface PathPoint {
  index: number;
  key: string;
  parent: number | null;
  depth: number;
  /** Its own mark (`state`) and, for a point with children, the one from its leaves (`derived`). */
  state: string;
  derived: string;
  children: number;
  label: string;
  note: string | null;
  reason: string | null;
  /** A web address only (`http`, `https`): the hub drops any other. */
  link: string | null;
  /** A relative link of its label, to a file the hub lists (`PathDetail.linked`). */
  file: string | null;
  /** The task the point was made into. */
  promoted: string | null;
  xp: number | null;
  /**
   * An exercise learned with its result (the engine's `needs_result`, capability `path_needs_result`): no plain tick,
   * "Learned" opens its sheet. Without the capability it is false: the tick is sent, and an engine that wants a result
   * refuses it with its reason, which the page shows (the page keeps no copy of the rule, MOB-05).
   */
  needsResult: boolean;
}

export interface PathDetail {
  path: PathBrief;
  body: string;
  points: PathPoint[];
  linked: LinkedFile[];
}

/** The next point to learn of a running path (the hub's cut, `tasks.learn_next`; the engine chose it). */
export interface LearnStep {
  path: string;
  area: string;
  /** The title of the path; label and stage are untrusted text too. */
  title: string;
  icon: string | null;
  /** The point to tick (`node_set`); null: the engine named none, the step can only be opened in its path. */
  key: string | null;
  label: string;
  stage: string;
  /** Planned hours, a span or one number. */
  hMin: number | null;
  hMax: number | null;
  xp: number | null;
  /** Under `{safety}`: closing it is confirmed first. */
  safety: boolean;
  /** A web address only. */
  link: string | null;
  /**
   * An exercise learned with its result (the engine's `needs_result`, capability `learn_next_needs_result`): no plain
   * tick, the page leads to its sheet in the path.
   */
  needsResult: boolean;
}

/** A day of the series of the learning figures: what changed that day (the engine's differences, may be below 0). */
export interface LearnDay {
  date: string;
  learned: number;
  seen: number;
  xp: number;
  doneH: number;
  /** A learning day: a point was learned or seen (the engine's word, `days`). */
  learning: boolean;
}

/** `tasks.learn_history` asked by day, as the hub cut it: its first day, the streak, the days. */
export interface LearnSeries {
  /** The first day of the series; null: no day written yet. */
  first: string | null;
  streak: { current: number; longest: number } | null;
  days: LearnDay[];
  partial: boolean;
}

/** A meeting as the phone shows it (the hub's cut, `tasks.meetings`): time, place, and how to join. */
export interface MeetingBrief {
  id: string;
  area: string;
  title: string;
  /** `planned`, `done` or `cancelled`. */
  status: string;
  /** `YYYY-MM-DD`, and `HH:MM` when it is not all day. */
  date: string;
  time: string | null;
  end: string | null;
  /** All day (`all_day` of the entry, or no `time`). */
  allDay: boolean;
  /**
   * Beginning and end as `YYYY-MM-DDTHH:MM` (an all-day meeting: its first and last day), as the engine derived them
   * (`starts_at`, `ends_at`); null when the hub sent none.
   */
  startsAt: string | null;
  endsAt: string | null;
  /** The IANA zone the times are written in (`tz`, as written; the engine converts nothing); null: the hub's time. */
  tz: string | null;
  /**
   * The beginning as written in its zone, when the page moved the meeting into the phone's time (`zones.ts`): then
   * `date`, `time`, `end`, `startsAt` and `endsAt` are the phone's. Null: shown as written.
   */
  zoned: { startsAt: string; tz: string } | null;
  location: string | null;
  /** The address to join: only when the hub let it out (a public area, or the PC's choice for an internal one). */
  online: string | null;
  onlineService: string | null;
  icon: string | null;
}

/**
 * A contact as the phone shows it (the hub's cut, `tasks.contacts`): who the person is. The mail addresses and the
 * numbers are there only when the hub let them out (a public area, or the PC's choice for an internal one); the lists
 * are empty otherwise, and `data` says which of the two it is.
 */
export interface ContactBrief {
  id: string;
  area: string;
  name: string;
  org: string | null;
  role: string | null;
  tz: string | null;
  tags: string[];
  emails: string[];
  phones: string[];
  /** The hub gave this contact's addresses, numbers and notes (and takes writes for it). */
  data: boolean;
  /** The first paragraph of the text, only when `data`. */
  summary: string | null;
  /** The version the page read; a change of the contact names it (`if_match`). */
  etag: string | null;
}

export interface ContactDetail {
  contact: ContactBrief;
  /** The notes of the contact (`## Notizen`), only when `data`; empty otherwise. */
  notes: string;
  /** The meetings of the shown areas the contact was in. */
  history: { id: string; title: string; present: boolean }[];
}

/**
 * A list (checklist) as the phone shows it (the hub's cut, `tasks.checklists`): only lists of the class `public` or
 * `internal` reach the phone (the hub decides; a list that says anything else is not shown, MOB-02).
 */
export interface ListBrief {
  id: string;
  title: string;
  /** How many entries the list holds, and how many of them are open. */
  total: number;
  open: number;
  etag: string | null;
}

/** An entry of a list: a short note, ticked or not. */
export interface ListEntry {
  id: string;
  title: string;
  text: string;
  done: boolean;
  tags: string[];
  /** How deep it stands under other entries (0 at the top). */
  depth: number;
  /** The version the page read; a change of the entry names it (`if_match`). */
  etag: string | null;
}

export interface ListDetail {
  list: ListBrief;
  entries: ListEntry[];
  /** The page held more entries than shown. */
  partial: boolean;
}

/** The fields of the contact form: what a phone writes (`device_op_fields` of the hub says the same). */
export interface ContactFields {
  org?: string | null;
  role?: string | null;
  emails?: string[];
  phones?: string[];
  tz?: string | null;
  tags?: string[];
}

/** A line of the minutes, as the engine wrote it into `## Protokoll` (its time and its text). */
export interface MinuteLine {
  at: string;
  text: string;
}

export interface MeetingDetail {
  meeting: MeetingBrief;
  agenda: { n: number; text: string; ticked: boolean }[];
  minutes: MinuteLine[];
  followups: { n: number; text: string; ticked: boolean; task: string | null }[];
  /**
   * Who was asked to come, by name, and whether they are ticked present. Only when the hub let them out (a public area,
   * or the PC's choice for an internal one); never an address.
   */
  participants: Participant[];
}

/** A participant of a meeting as the phone shows it: the name and the tick, nothing else. */
export interface Participant {
  n: number;
  name: string;
  present: boolean;
}

/** What a line of the minutes written on the phone is: the engine writes it into its section too. */
export type CaptureKind = 'text' | 'task' | 'decision' | 'question';
export const CAPTURE_KINDS: readonly CaptureKind[] = ['text', 'task', 'decision', 'question'];

/** A line of the minutes that is a file of the meeting: a photo or a voice note, uploaded before the line is written. */
export type MediaCaptureKind = 'photo' | 'audio';
export const MEDIA_CAPTURE_KINDS: readonly MediaCaptureKind[] = ['photo', 'audio'];

/** The folder a file of a meeting is uploaded into (`kind` of the hub's upload route). */
export type UploadKind = 'image' | 'audio';

/** The operations this page sends. The engine checks every one of them. */
export type Op =
  | { op: 'new'; area: string; title: string; body?: string }
  | { op: 'set'; id: string; patch: { status: Status } | RemindPatch; if_match?: string }
  | { op: 'answer'; id: string; question: string; option: number; if_match?: string }
  | { op: 'done'; id: string; confirm: string }
  | { op: 'node_set'; id: string; point: string; state: PointState; reason?: string; ack?: true; result?: string; if_match?: string }
  | { op: 'meeting_capture'; id: string; entry: { kind: CaptureKind; text: string; at?: string } }
  | { op: 'meeting_capture'; id: string; entry: { kind: MediaCaptureKind; asset: string; at?: string } }
  | { op: 'meeting_attend'; id: string; name: string; present: boolean }
  | { op: 'contact_new'; area: string; name: string; fields?: ContactFields }
  | { op: 'contact_set'; id: string; patch: ContactFields & { name?: string }; if_match?: string }
  // An entry of a list: a new one, or ticked or opened again. The class of a list is never written by a phone.
  | { op: 'entry_add'; list: string; id: string; title: string; tags?: string[] }
  | { op: 'entry_set'; id: string; done: boolean; if_match?: string }
  // An answer to a decision of a session: as it did, another option that is there, or (`decision_other`) an own sentence.
  | { op: 'decision_answer'; id: string; choice: { ok: true } | { option: number } | { other: string }; if_match?: string }
  // The work time: begun now (open, or with its end when both were pressed without the PC), and ended. Times only.
  | { op: 'time_add'; area: string; date: string; entry: { type: 'work'; start: string } & ({ open: true } | { end: string }) }
  | { op: 'time_set'; id: string; patch: { end: string }; if_match?: string };

export type OpErrorCode =
  | 'invalid_argument'
  | 'not_found'
  | 'conflict'
  | 'exists'
  | 'forbidden'
  | 'locked'
  | 'lock_stuck'
  | 'unsupported_schema'
  | 'payload_too_large'
  | 'rollback_incomplete'
  | 'io'
  | 'internal';

/** What the engine said to one write. */
export type OpOutcome =
  /** `sent`: it lies where the PC looks later (`mirror.ts`); nothing was carried out yet. */
  | { ok: true; id: string | null; routinesStarted?: RoutineStarted[]; sent?: true }
  | { ok: false; code: OpErrorCode; message: string; retryable: boolean };

/** What finishing a task would do, and the word that confirms exactly that. */
export interface DonePreview {
  /** The task is finished already: nothing to confirm. */
  already: boolean;
  /** Missing when the engine offers no finish (then the page offers none either). */
  confirm: string | null;
  /** The plan and the project this finish would close. */
  closesPlan: string | null;
  closesProject: string | null;
  /** Open tasks that wait on nothing but this one. */
  freed: string[];
  /** A routine: the due date of the round the finish starts. */
  nextDue: string | null;
  /** The task is the last round of a ladder: the finish starts no next round, the routine ends. */
  endsRoutine: boolean;
}

/** A routine the finish started: it waited for what was finished and now has its first due date. */
export interface RoutineStarted {
  id: string;
  due: string;
  after: string;
}

/** `hello` of the hub: whether the engine is there, and its version. */
export interface HubHello {
  version: string;
  engineReady: boolean;
  engineProblem: string | null;
  /** What the engine can (`paths`, `learn_next`, `learn_history`, ...); null: the hub did not say. */
  capabilities: string[] | null;
}

/** How a run of the test sheets ended, as the testing hub says it. */
export type RunVerdict = 'green' | 'red' | 'not_written' | 'refused' | 'failed' | 'stopped';

/** What came of writing the block of the run into the task (`changed`, `unchanged`, `failed`, ...: the hub's word). */
export interface RunBlock {
  written: boolean;
  outcome: string;
}

/** Where the run of the testing hub stands (through the tasks hub, `/api/tasks/testing_run`). */
export interface TestingRun {
  /** Whether the testing hub can run anything (its engine is there). */
  available: boolean;
  /** The run of a task this phone may see; another run only as `other`; `null`: no run yet. */
  run:
    | null
    | { what: 'other'; running: boolean }
    | {
        what: 'task';
        task: string;
        running: boolean;
        /** A verdict this page knows; `word` holds one it does not know (never shown as green). */
        verdict: RunVerdict | null;
        word: string | null;
        exit: number | null;
        /** What came of the block in the task; `null`: none, or a testing hub that does not say. */
        block: RunBlock | null;
        /** Whether the sheets were red; `null`: not said. */
        sheetsRed: boolean | null;
      };
}

/** Signs one request for its confirmation on this device (`x-device-confirm`), after the person confirmed it. */
export type ConfirmRequest = (method: string, pathAndQuery: string, body: string) => Promise<string>;
