// Where the vault comes from (MOB-06). The page speaks only this interface; behind it is the hub (over an SSH
// tunnel today, over Tailscale Serve later, `docs/USAGE.md`) or, in the browser tests, a synthetic vault in memory.
// No implementation computes a rule of the tasks: the engine behind the hub does (MOB-05).

import type { QuestionOp } from './questions';
import type { ReorderOp } from './reorder';
import type { PushSubscriptionBody } from './push';
import type { Right } from './rights';
import type { CodePlace, ConfirmRequest, ContactBrief, ContactDetail, DonePreview, ListBrief, ListDetail, HubHello, LearnSeries, LearnStep, MeetingBrief, MeetingDetail, MilestoneDetail, Op, OpOutcome, PathBrief, PathDetail, PathMapData, TaskDetail, TestingRun, UploadKind, VaultView } from './types';

/** The hub could not be reached at all (no tunnel, no network): the page is offline, the write waits. */
export class Unreachable extends Error {
  constructor(cause?: unknown) {
    super('hub not reachable', { cause });
    this.name = 'Unreachable';
  }
}

/** The hub refused the session (401): the phone has to pair again. */
export class Unpaired extends Error {
  constructor() {
    super('not paired');
    this.name = 'Unpaired';
  }
}

/** The hub answered with an error of its own (not the engine's verdict on a write). */
export class HubRefused extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'HubRefused';
  }
}

/**
 * The hub is there but takes no more pairings or logins right now (429: appkit allows 10 a minute for all devices
 * together). Not a refusal of this code or device: the same step works again a minute later.
 */
export class HubBusy extends Error {
  constructor() {
    super('the hub has too many pairings and logins right now');
    this.name = 'HubBusy';
  }
}

/**
 * A write went out but no answer came back: the hub may have written it or not. The page never sends such a write
 * again by itself (a second `new` would make a second task); the user decides (MOB-07, MOB-09).
 */
/** A start that was stopped on the phone before anything was sent (the shell: cancelled, no key, no login). */
export class NotStarted extends Error {
  constructor(readonly kind: string) {
    super(kind);
  }
}

/** Why the shell could not sign in: the person is told, "not reached" would hide it for good. Nothing was sent. */
export type Blockade = 'app_too_old' | 'hub_too_old' | 'refused';

export class Blocked extends Error {
  constructor(readonly why: Blockade) {
    super(why);
  }
}

export class AnswerLost extends Error {
  constructor(cause?: unknown) {
    super('the answer to a write was lost', { cause });
    this.name = 'AnswerLost';
  }
}

export interface DataSource {
  /** `hub` or `fake`: the page names it, so a test page is never mistaken for the real vault; `mirror`: `mirror.ts`. */
  readonly kind: 'hub' | 'fake' | 'mirror';
  /** From when what it gives is (ISO time), for a source that does not answer with the state of now. */
  readonly asOf?: string | undefined;
  hello(): Promise<HubHello>;
  /** The level this device has now (`HubRefused` from a hub that does not tell it). */
  level(): Promise<Right>;
  /** The vault, cut to the areas this phone may show. */
  vault(): Promise<VaultView>;
  task(id: string): Promise<TaskDetail>;
  /** The learning paths of the areas this phone may show; `partial`: some could not be read on the PC. */
  paths(): Promise<{ paths: PathBrief[]; partial: boolean }>;
  /**
   * The learning paths for the competence map: with `includeDone` (only where the engine has `requires`) the finished
   * ones too, with the circles of requirements and the finished projects they name.
   */
  pathMap(includeDone: boolean): Promise<PathMapData>;
  /** One milestone, as a tapped notice opens it (`HubRefused` from a hub that does not give it to this phone). */
  milestone(id: string): Promise<MilestoneDetail>;
  /** One learning path with its points. */
  path(id: string): Promise<PathDetail>;
  /** The next point to learn of each running path of the shown areas (`HubRefused` from a hub without the way). */
  learnNext(): Promise<{ steps: LearnStep[]; partial: boolean }>;
  /** The series of the learning figures of the shown areas, day by day from `since` to `until` (`YYYY-MM-DD`). */
  learnHistory(since: string, until: string): Promise<LearnSeries>;
  /** The meetings of the shown areas between two days (`YYYY-MM-DD`), in the order of their time. */
  meetings(since: string, until: string): Promise<{ meetings: MeetingBrief[]; partial: boolean }>;
  /** One meeting with its agenda, its minutes and its follow-ups. */
  meeting(id: string): Promise<MeetingDetail>;
  /** The contacts of the shown areas, by name (`HubRefused` from a hub that does not give them to this phone). */
  contacts(): Promise<{ contacts: ContactBrief[]; partial: boolean }>;
  /** One contact with its notes. */
  contact(id: string): Promise<ContactDetail>;
  /** The lists of a class the phone may see (the hub cuts by the class of each list, `HubRefused` from a hub that gives none). */
  lists(): Promise<{ lists: ListBrief[] }>;
  /** One list with its entries; a list the phone may not see is "not found", the same as one that is not there. */
  list(id: string): Promise<ListDetail>;
  /**
   * A page of the finished tasks (`/api/tasks/finished?<query>`), unchecked: the task calendar, which alone reads it,
   * checks it (`HubRefused` from a hub that does not give it to this phone).
   */
  finished(query: string): Promise<unknown>;
  /** The reports of the shown areas, or the one with `id`, unchecked like `finished`: their view checks them. */
  reports(id?: string): Promise<unknown>;
  /**
   * What the player of a report's recordings asks (`media?…`, `chapters?…`), as the hub answers it, refusals too:
   * `recording.ts` makes the question and reads the answer. Without it the source has no recordings.
   */
  recording?(query: string, init: RequestInit): Promise<Response>;
  /** Whether the PC gives this phone the short report, as the last `level()` said. */
  offersBrief?(): boolean;
  /** The short report of a span in seconds since 1970 (`hub.brief`), unchecked: its view reads it. */
  brief?(since: number, until: number): Promise<unknown>;
  /** The working order of a shown area (`tasks.work_order`), unchecked like `finished`: its view checks it. */
  workOrder(area: string, variant: string): Promise<unknown>;
  /** The decisions of AI sessions in the shown areas (`tasks.decisions`), unchecked: their view checks them. */
  decisions(): Promise<unknown>;
  /** The work entries of a day (`YYYY-MM-DD`) with their times, unchecked: the view of the work time checks them. */
  worktime(date: string): Promise<unknown>;
  /** The events of the calendars released to phones (`hub.calendar_released`), unchecked: `released.ts` reads them. */
  released(query: string): Promise<unknown>;
  /** Move a task in the working order (`dryRun`: only ask what it would write); the answer unchecked (`reorder.ts`). */
  reorder(clientOpId: string, op: ReorderOp, dryRun: boolean): Promise<unknown>;
  /** The questions of the self checks, or those of one path (`tasks.learn_questions`), unchecked: `questions.ts` reads them. */
  questions(path?: string): Promise<unknown>;
  /** Say whether a question was known (never queued); the answer unchecked (`questions.ts`). */
  answerQuestion(clientOpId: string, op: QuestionOp): Promise<unknown>;
  /** One operation, one request: its own `client_op_id`, so the hub can tell a repeat. */
  write(clientOpId: string, op: Op): Promise<OpOutcome>;
  donePreview(id: string): Promise<DonePreview>;
  /**
   * A file becomes an asset of the task `id` (the hub's upload route), under `name`. Sent once like a write: when
   * the answer is lost it is `AnswerLost`, and the user decides.
   */
  upload(id: string, file: Blob, name: string, kind?: UploadKind): Promise<OpOutcome>;
  /** The names of the test sheets that name the task `id` (the testing hub, through this hub); `null`: no testing. */
  testingSheets(id: string): Promise<string[] | null>;
  /** The places in code the task `id` names, resolved by the hub (its section "Betrifft", read only). */
  codePlaces(id: string): Promise<CodePlace[]>;
  /** Where the run of the testing hub stands. */
  testingRun(): Promise<TestingRun>;
  /**
   * Start the test sheets of the task `id` on the PC. `confirm` signs exactly the request that is sent, and is called
   * only here, after the person confirmed on the page. Sent once; a lost answer is `AnswerLost`.
   */
  testingStart(id: string, confirm: ConfirmRequest): Promise<TestingRun>;
  /** The hub's public key for Web Push (`GET /api/push/key`); `HubRefused` when the hub sends no notices. */
  pushKey(): Promise<string>;
  /** Subscribe this device for kinds of notices, in place of what it had. */
  pushSubscribe(body: PushSubscriptionBody): Promise<void>;
  /** Unsubscribe this device from every notice. */
  pushUnsubscribe(): Promise<void>;
  /** The hub ends the session of this source: its token is dead at once, not only when the hub restarts. */
  signOut(): Promise<void>;
}
