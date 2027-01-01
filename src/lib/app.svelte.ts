// The state of the page and what the user can do. Everything outside the page (the hub, the phone's storage, the
// clock, the ids) comes in through `AppDeps`, so the tests run it without a browser (MTST-03).

import { forgetBrief, keepBrief, keptBrief, type Kept as KeptBrief } from './briefKept';
import type { CardRun, QuestionOp } from './questions';
import type { ReorderOp } from './reorder';
import { assetName, checkAttachment, MAX_WAITING_BYTES, ownName, type AttachmentProblem, type AttachmentRef, type FileStore, type NewAttachment } from './attach';
import { checkDraft, emptyForm, formHolds, restoreDraft, type CaptureForm, type Draft, type DraftProblem, type KeptDraft } from './capture';
import { ExportClassError, MAX_EXPORT_BYTES, phoneExport, ShapeError } from './parse';
import { PUSH_KINDS, type PushAccess, type PushState } from './push';
import { filesOf, WriteQueue, type Pending, type QueueStore } from './queue';
import { allows, DEFAULT_RIGHTS, rightsOf, type Right } from './rights';
import { AnswerLost, Blocked, HubBusy, HubRefused, NotStarted, Unpaired, Unreachable, type Blockade, type DataSource } from './source';
import { parsePeriod, periodFrame, type LearnPeriod, type PeriodFrame } from './learn';
import type { Shortcut } from './shortcut';
import type { LocalState, LocalWay } from './localWay';
import type { MirrorState, MirrorWay } from './mirrorWay';
import { type Area, type Place, placeNamed, placeOf, screenOf, TARGETS, type View } from './areas';
import { freshAt, isFresh, type KeptLists, type KeptOrders, type KeptView, keptMeeting } from './storage';
import { contactOp, type ContactForm, type ContactProblem } from './contactForm';
import { localDay } from './today';
import { addDays } from './dayGrid';
import { oneLine, RESULT_MAX } from './exercise';
import { pointReason, pointResult, showPoint } from './typed.svelte';
import type { RemindPatch } from './remind';
import type { CacheStore } from 'appkit-ui/cache';
import type { CaptureKind, CodePlace, ConfirmRequest, ContactBrief, ContactDetail, DonePreview, ListBrief, ListDetail, ListEntry, LearnSeries, LearnStep, MeetingBrief, MeetingDetail, MilestoneDetail, Op, PathBrief, PathDetail, PathMapData, PathPoint, PointState, Status, TaskBrief, TaskDetail, TestingRun, VaultView } from './types';
import type { TextKey } from './i18n';
import type { Shared } from './share';

/**
 * The settings of the competence map kept on this device (`hide-done`, `list`, each `1` or `0`), one prefix: the start
 * of the page is at its budget (tools/check-bundle-size.mjs), so this is written short.
 */
const MAP_PREF = 'tasks-mobile.pathmap-';
/** The switch of the list "hide acceptance lists", kept on this device (offline too). */
const HIDE_ACCEPTANCE_PREF = 'tasks-mobile.list-hide-acceptance';
const AREA_PREF = 'tasks-mobile.area';
/** What the view of the work time and the day of the meetings (the calendars of other programs) keep on this phone. */
const WORK_PREF = 'tasks-mobile.worktime-';

/** The way "Mirror" at work, loaded only where the page has it. */
const mirrorPart = () => import('./mirror');

export type Screen = 'worktime' | 'decisions' | 'workorder' | 'pair' | 'today' | 'list' | 'capture' | 'queue' | 'device' | 'task' | 'learn' | 'questions' | 'paths' | 'pathmap' | 'path' | 'milestone' | 'meetings' | 'meetingday' | 'meeting' | 'contacts' | 'contact' | 'contactform' | 'checklists' | 'checklist' | 'taskcalendar' | 'reports' | 'brief';
export type Connection = 'checking' | 'live' | 'offline';

export interface AppDeps {
  /** The source for a session token (`null` in the fake build, which needs none). */
  source(token: string | null): DataSource;
  /** This phone at the hub (`appkit-ui/device`): paired once with a key of its own, logged in on every start. */
  device: DeviceAccess;
  /** `true` in the fake build: no pairing, the synthetic vault. */
  fake: boolean;
  /** The way "folder or repository on the phone" (`localWay.ts`); without it the page offers nothing of that way. */
  localWay?: LocalWay;
  /** The way "Mirror" (`mirrorWay.ts`); without it the page offers nothing of that way. */
  mirrorWay?: MirrorWay | undefined;
  viewStore: CacheStore<KeptView>;
  queueStore: QueueStore;
  /** The ids and titles of the lists, so that an entry can be written without the PC after a restart. */
  listStore?: CacheStore<KeptLists>;
  /** The working orders as last read, to be looked at without the PC. */
  orderStore?: CacheStore<KeptOrders>;
  /** Where the files of a capture wait until they are sent (memory when not given). */
  fileStore?: FileStore;
  /** The bytes this phone still has for the page, if it says (`navigator.storage.estimate`). */
  freeBytes?(): Promise<number | null>;
  /** The draft of the capture form, kept across an end of the app (none: kept in memory only). */
  draftStore?: CacheStore<KeptDraft>;
  /** The files of the draft (apart from the queue's, whose start collects files no write names). */
  draftFiles?: FileStore;
  now(): Date;
  newId(): string;
  /** Timers for the next try while offline; without them (the tests that do not ask for it) no try is planned. */
  timer?: RetryTimer;
  /** Whether the page is shown; a page in the background asks nothing. */
  visible?(): boolean;
  /** Choices of this device (the period of the page Lernen); none: kept in memory only. */
  prefs?: { get(key: string): string | null; set(key: string, value: string): void };
  /** Notices from the hub (Web Push); without it the page offers none. */
  push?: PushAccess;
  /** Inside the Tauri shell only: what was typed or scanned as the pairing link it takes, else `null`. */
  linkOf?(text: string): string | null;
  /** Inside the Tauri shell only: the text of a QR code the shell scans; `null` when the person went back. */
  scan?(): Promise<string | null>;
  /** Inside the Tauri shell only: the text of the clipboard; `null` when there is none. */
  paste?(): Promise<string | null>;
}

export interface RetryTimer {
  set(run: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

/**
 * The waits before each new try while the page is offline in front: a tunnel that comes back changes nothing the page
 * would hear of (no `online`, no `visibilitychange`), so it asks again by itself, less often the longer it lasts.
 */
export const RETRY_MS = [5_000, 15_000, 60_000];

/** How many days ahead the coming meetings are read (today included). */
export const MEETING_DAYS = 14;

/** How long the start waits for the browser to say whether notices are on. */
export const PUSH_READ_MS = 2_000;

/** What a start finds at the hub for this device. */
export type DeviceLogin = { kind: 'session'; token: string } | { kind: 'unpaired' } | { kind: 'refused' } | { kind: 'busy' };

export interface DeviceAccess {
  /** Pair with a one-time code under a name; a first session token. */
  pair(code: string, name: string): Promise<string>;
  /** A session for the device kept here; throws when the hub cannot be reached (the device is kept then). */
  login(): Promise<DeviceLogin>;
  /** Forget the device on this phone (revoking it is the PC's). */
  forget(): Promise<void>;
  /** Sign one request for its confirmation (`x-device-confirm`); only after the person confirmed it on the page. */
  confirm: ConfirmRequest;
  /** Whether this device can confirm (it was paired with a confirmation key). */
  canConfirm(): Promise<boolean>;
}

/**
 * How long the page waits between two looks at a run of the test sheets (a sheet takes minutes, the hub has no event
 * stream for a run): often enough that the verdict shows soon after the end, rarely enough to spare the battery. The look
 * waits while the page is hidden and is taken up again on the return (`resumeRun`).
 */
export const RUN_POLL_MS = 3_000;

/** The name a phone is paired under when the person gives none. */
export const DEFAULT_DEVICE_NAME = 'Phone';

/** A message the page shows: a key of the dictionary and its values. */
export interface Notice {
  key: TextKey;
  params?: Record<string, string | number>;
  tone: 'info' | 'error';
  /** The queued write the notice speaks of ("waiting for the PC"): it follows that write until it is gone. */
  op?: string;
  /** The keys of the files of that write: once the task is made, the notice follows them until they are sent. */
  files?: string[];
}

const PAIR_CODE = /(?:^|[#&?])pair=([0-9a-f]{32,128})(?:&|$)/;

/** The code in a pasted link (`...#pair=<code>`) or the code itself; `null` when it is neither. */
export function pairingCodeOf(text: string): string | null {
  const t = text.trim();
  if (/^[0-9a-f]{32,128}$/.test(t)) return t;
  return PAIR_CODE.exec(t)?.[1] ?? null;
}

/** What is said when the shell may not sign in (`Blocked`). */
const BLOCKED_TEXT = { app_too_old: 'error.app_too_old', hub_too_old: 'error.hub_too_old', refused: 'error.login_refused' } as const satisfies Record<Blockade, string>;

export class App {
  #screen = $state<Screen>('today');
  /** The area that is shown, and the target of its bar (`areas.ts`); a screen of no area leaves it as it is. */
  place = $state.raw<Place>({ area: 'tasks', view: 'today' });

  /** The page starts on "Today" (what is next, open questions, what is due, the counts), or where `startAt` says. */
  get screen(): Screen {
    return this.#screen;
  }
  set screen(to: Screen) {
    this.#screen = to;
    const place = placeOf(to);
    if (!place) return;
    if (place.area !== this.place.area) this.deps.prefs?.set(AREA_PREF, place.area);
    this.place = place;
  }
  get area(): Area {
    return this.place.area;
  }

  /** What the bar of an area offers: nothing the hub does not have. None: the area is not offered. */
  targetsOf(area: Area): View[] {
    const offered = (view: View): boolean => {
      if (view === 'decide') return this.decisionCount !== null;
      if (view === 'clock') return this.hasWorktime;
      if (view === 'read') return this.capabilities === null || this.capabilities.includes('reports');
      return area !== 'learn' || this.hasPaths;
    };
    return TARGETS[area].map(([view]) => view).filter(offered);
  }

  /** Open an area at its first target. */
  goToArea(area: Area): void {
    const view = this.targetsOf(area)[0];
    if (view) this.goTo({ area, view });
  }

  /** Open a target and read what it shows. One the hub does not have: the first of its area, else Today. */
  goTo({ area, view }: Place): void {
    const targets = this.targetsOf(area);
    switch (targets.includes(view) ? view : targets[0]) {
      case 'list':
        this.screen = 'list';
        break;
      case 'new':
        this.screen = 'capture';
        break;
      case 'decide':
        this.screen = 'decisions';
        break;
      case 'day':
        void this.openMeetingDay(this.day);
        break;
      case 'meetings':
        this.screen = 'meetings';
        break;
      case 'clock':
        this.screen = 'worktime';
        break;
      case 'contacts':
        void this.openContacts();
        break;
      case 'next':
        void this.openLearn();
        break;
      case 'paths':
        void this.openPaths();
        break;
      case 'map':
        void this.openPathMap();
        break;
      case 'read':
        this.screen = 'reports';
        break;
      default:
        this.screen = 'today';
    }
  }

  private startPlace: Place | null = null;

  /** Before the start: show the place of the address, else the area used last, from the first moment. */
  startAt(asked: Place | null): void {
    this.startPlace = asked ?? placeNamed(this.deps.prefs?.get(AREA_PREF));
    if (this.startPlace) this.screen = screenOf(this.startPlace);
  }

  /** After the start: read what that place shows, unless the start or a person went elsewhere meanwhile. */
  arrive(): void {
    const at = this.startPlace;
    this.startPlace = null;
    if (at && this.screen === screenOf(at)) this.goTo(at);
  }
  connection = $state<Connection>('checking');

  /**
   * The hub to read from, or null without one; while the page asks whether it answers (each time the app comes back to
   * the front), once that is known: a screen opened then is read, not left empty until it is opened again. Not from
   * within `load` before it is live (`running` waits for it), and not for an action: what is tapped happens now or is
   * said not to.
   */
  private async online(): Promise<DataSource | null> {
    if (this.connection === 'checking') await this.running;
    return this.connection === 'live' ? this.source : null;
  }
  view = $state<VaultView | null>(null);
  viewAt = $state<string | null>(null);
  detail = $state<TaskDetail | null>(null);
  /** The task opened from the list, shown while its detail loads or when it cannot load. */
  opened = $state<TaskBrief | null>(null);
  preview = $state<DonePreview | null>(null);
  notice = $state<Notice | null>(null);
  engineProblem = $state<string | null>(null);
  problems = $state<DraftProblem[]>([]);
  /** Why a file of the capture was not taken. */
  fileProblem = $state<AttachmentProblem | 'store' | null>(null);
  pending = $state<WriteQueue['items']>([]);
  /** How many kept writes did not read back (their content is never in a message). */
  unread = $state(0);
  /** Notices of the hub on this phone: not offered, off, on, or refused in the browser's settings. */
  pushState = $state<PushState>('unsupported');
  /** The capture form as it was left, until it is created or discarded (see `CaptureForm`). */
  form = $state<CaptureForm>(emptyForm());
  /** What this device may do, as the hub told it at the last load (`/api/tasks/device`); the page offers only that. */
  rights = $state<ReadonlySet<Right>>(DEFAULT_RIGHTS);
  /** The level the hub told, `null` before it told one (or a hub that does not tell it). */
  level = $state<Right | null>(null);
  /** Counts the writes of the task page the PC refused as a conflict: the page sets its choices back to the new state. */
  conflicts = $state(0);
  /** Counts the reminders the hub or the engine refused: the form of the reminder goes back to what the task has. */
  remindRefusals = $state(0);
  busy = $state(false);
  /**
   * The hub is there but refused the login for now (429: too many logins at once, e.g. several devices starting
   * together). The page is offline in all it allows, says so, and tries again by itself (`planRetry`).
   */
  loginBusy = $state(false);
  /**
   * What is shown came from an export file (`tasks-hub phone export`), not from the hub: read only. Creating and
   * changing need the hub; the page says so instead of queueing. The next answer of the hub takes its place.
   */
  fromFile = $state(false);
  /** The test sheets that name the opened task (`null`: not asked, or no way to the testing hub: `sheetsProblem`). */
  sheets = $state<string[] | null>(null);
  /** Why there are no sheets to show: the code of the hub (`testing_not_linked`, ...). */
  sheetsProblem = $state<string | null>(null);
  /** The places in code of the opened task (`null`: none, not asked, or the hub could not say). */
  codePlaces = $state<CodePlace[] | null>(null);
  /** Where the run of the testing hub stands, as last asked. */
  testing = $state<TestingRun | null>(null);
  /** The version of the hub that answered last; empty before. */
  hubVersion = $state('');
  /** Whether this device can confirm a start (paired with a confirmation key). */
  confirmable = $state(false);

  /** The way "folder or repository on the phone" as set up on this phone (`null`: not set up, or not offered). */
  local = $state<LocalState | null>(null);
  /** The way "Mirror" as it is in use on this phone (`null`: not in use, or not offered). */
  mirror = $state<MirrorState | null>(null);
  /** Something new was just made in one of these ways and can go out: how many changes, for the question "send now?". */
  sendAsk = $state<number | null>(null);

  readonly queue: WriteQueue;
  private token: string | null = null;
  source: DataSource | null = null;

  constructor(private readonly deps: AppDeps) {
    this.queue = new WriteQueue(
      deps.queueStore,
      deps.newId,
      deps.now,
      () => {
        this.pending = this.queue.items.map((i) => ({ ...i }));
        this.unread = this.queue.unread.length;
        this.followQueued();
      },
      deps.fileStore,
    );
    this.hideAcceptanceLists = deps.prefs?.get(HIDE_ACCEPTANCE_PREF) === '1';
  }

  /** The list hides the acceptance lists (tag `needs-live-test`); kept on this device, shown unless chosen. */
  hideAcceptanceLists = $state(false);

  /** Hide or show the acceptance lists in the list: kept on this device. */
  setHideAcceptanceLists(hide: boolean): void {
    this.hideAcceptanceLists = hide;
    this.deps.prefs?.set(HIDE_ACCEPTANCE_PREF, `${+hide}`);
  }

  /**
   * "Waiting for the PC" stays true only while the write waits: sent, it says "created"; not taken, it says so. A
   * write dropped by the person, or a queue deleted on unpairing, takes the notice with it (see `drop`, `forget`).
   */
  private followQueued(): void {
    const notice = this.notice;
    if ((notice?.key !== 'capture.queued' && notice?.key !== 'task.file_waits') || notice.op === undefined) return;
    const left = this.queue.items.find((i) => i.clientOpId === notice.op);
    if (notice.key === 'task.file_waits') {
      if (!left) this.notice = { key: 'task.file_attached', params: notice.params, tone: 'info' };
      else if (left.state !== 'waiting' && left.state !== 'sending') this.notice = { key: 'task.file_left', params: notice.params, tone: 'error' };
      return;
    }
    if (left) {
      if (left.state !== 'waiting' && left.state !== 'sending' && left.state !== 'sent') {
        this.notice = { key: 'capture.not_taken', params: notice.params, tone: 'error' };
      }
      return;
    }
    // The task is made; its files went in its place. "Created" only once none of them is left; one the hub did not
    // take is said, never hidden behind "created" (MOB-09).
    const files = this.uploadsOf(notice.files ?? []);
    if (files.length === 0) this.notice = { key: 'capture.created', params: notice.params, tone: 'info' };
    else if (files.some((i) => i.state !== 'waiting' && i.state !== 'sending')) {
      this.notice = { key: 'capture.files_wait', params: notice.params, tone: 'error' };
    }
  }

  /** The uploads in the queue of the files with these keys. */
  private uploadsOf(keys: readonly string[]): Pending[] {
    return this.queue.items.filter((i) => i.op.op === 'upload' && keys.includes(i.op.file.key));
  }

  /** Inside the Tauri shell: the text of the clipboard (`null`: none to take). Throws what the shell refused. */
  pasteLink(): Promise<string | null> {
    return this.deps.paste?.() ?? Promise.resolve(null);
  }

  /** Inside the Tauri shell: scan the pairing link (`null`: gone back). Throws what the shell refused. */
  scanLink(): Promise<string | null> {
    return this.deps.scan?.() ?? Promise.resolve(null);
  }

  get kind(): 'hub' | 'fake' {
    return this.deps.fake ? 'fake' : 'hub';
  }

  /**
   * The way "folder or repository on the phone", where this page has one. What it does (`localWay.ts`) is loaded only
   * then: the start of the page carries none of it.
   */
  get localWay(): LocalWay | undefined {
    return this.deps.localWay;
  }

  /** The way "Mirror", where this page has one; what it does (`mirror.ts`) is loaded only then. */
  get mirrorWay(): MirrorWay | undefined {
    return this.deps.mirrorWay;
  }

  get prefs(): AppDeps['prefs'] {
    return this.deps.prefs;
  }

  /** Read from another source from now on (null: none yet); an answer of the one before is dropped. */
  switchSource(source: DataSource | null): void {
    this.deviceEpoch += 1;
    this.source = source;
  }

  /** The areas new tasks may go to. */
  get areas(): string[] {
    return this.view?.areas.map((a) => a.name) ?? [];
  }

  /**
   * Start: the copy kept on the phone first (so the page is useful offline at once), then the hub. `pairingCode` is
   * the code taken out of the address (`takePairingCode`), if the page was opened with one.
   */
  async start(pairingCode: string | null): Promise<void> {
    await this.restoreForm();
    if (this.deps.localWay) await (await import('./localWay')).readLocal(this);
    if (this.deps.mirrorWay) (await mirrorPart()).resumeMirror(this);
    // One too old goes, also when nobody opens it.
    keptBrief(this.deps.now());
    if (!freshAt(parseInt(this.keptWork('calendars') ?? ''), this.deps.now())) this.keepWork('calendars', '');
    let kept = await this.deps.viewStore.load();
    if (kept && !isFresh({ at: kept.readAt ?? kept.at }, this.deps.now())) {
      // Too old to stand for the vault: gone, not shown (MOB-08, MSEC-12).
      await this.deps.viewStore.clear();
      kept = null;
    }
    if (kept) {
      this.view = kept.view;
      this.viewAt = kept.at;
      this.fromFile = kept.from === 'file';
      // the meetings that are not over, as they were read with the list
      this.meetings = kept.meetings?.filter((m) => (m.endsAt ?? m.startsAt ?? m.date).slice(0, 10) >= this.day) ?? null;
    }
    const lists = (await this.deps.listStore?.load()) ?? null;
    if (lists && isFresh(lists, this.deps.now())) {
      this.lists = lists.lists.map((l) => ({ ...l, total: 0, open: 0, etag: null }));
      this.listsKept = true;
    } else await this.deps.listStore?.clear();
    // A kept order that is too old goes now, hub or not; the areas are judged when the vault is read (`pruneOrders`).
    await this.writeOrders((kept) => kept && { orders: kept.orders.filter((o) => isFresh(o, this.deps.now())) });
    await this.queue.load(kept ? new Set(kept.view.areas.map((a) => a.name)) : null);
    await this.readPush();
    if (pairingCode !== null && !this.deps.fake) await this.pair(pairingCode, DEFAULT_DEVICE_NAME);
    else await this.enter();
  }

  /** Read from the hub of this phone, unless another source is in use. */
  async enter(): Promise<void> {
    if (this.deps.fake && !this.source) this.connect(null);
    // No hub at the start: the device waits for its login, and the next try is planned like after any run.
    if (this.source || (await this.login())) await this.refresh();
    else this.planRetry();
  }

  /**
   * A session for the device kept on this phone, without a code. False when there is none: no device (the pairing
   * screen), a device the hub refused (revoked: the pairing screen, and said so), or no hub to ask (offline, with
   * the kept list; the next refresh asks again), or a hub with too many logins right now (`loginBusy`, asked again
   * the same way).
   */
  private async login(): Promise<boolean> {
    const epoch = this.deviceEpoch;
    let result: DeviceLogin;
    try {
      result = await this.deps.device.login();
    } catch {
      if (epoch !== this.deviceEpoch) return false;
      this.connection = 'offline';
      this.loginPending = true;
      this.loginBusy = false;
      return false;
    }
    // The device was forgotten while its login was under way: what the login found is about a device that is gone.
    if (epoch !== this.deviceEpoch) return false;
    this.loginBusy = result.kind === 'busy';
    if (result.kind === 'busy') {
      this.connection = 'offline';
      this.loginPending = true;
      return false;
    }
    this.loginPending = false;
    if (result.kind === 'session') {
      this.connect(result.token);
      return true;
    }
    // The PC took the pairing back: the events of other programs' calendars are not for this phone any more.
    this.keepWork('calendars', '');
    this.token = null;
    this.source = null;
    this.connection = 'offline';
    // A phone that reads an export file is not paired by intent: it stays on what the file shows.
    if (!this.fromFile || result.kind === 'refused') this.screen = 'pair';
    this.notice = result.kind === 'refused' ? { key: 'pair.revoked', tone: 'error' } : null;
    return false;
  }

  /** The device is kept but no session was opened yet (the hub was not reached at the start). */
  private loginPending = false;

  /** Counts the forgets of the device: a login that began before one has nothing to say after it. */
  private deviceEpoch = 0;

  private connect(token: string | null): void {
    this.loginBusy = false;
    this.token = token;
    this.source = this.deps.source(token);
  }

  /** Pair this phone with a code (once), and load the vault. */
  async pair(code: string, name: string = DEFAULT_DEVICE_NAME): Promise<boolean> {
    // Inside the shell a whole link goes to the shell (it says where the hub is); the hub's page takes the code.
    const clean = __SHELL__ ? (this.deps.linkOf?.(code) ?? null) : pairingCodeOf(code);
    if (clean === null) {
      this.notice = { key: 'pair.bad', tone: 'error' };
      this.screen = 'pair';
      return false;
    }
    try {
      const token = await this.deps.device.pair(clean, name.trim() === '' ? DEFAULT_DEVICE_NAME : name.trim());
      if (this.mirror) (await mirrorPart()).mirrorOff(this);
      this.connect(token);
      this.notice = null;
      this.screen = 'today';
      await this.refresh();
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      // A busy hub did not refuse the code: the person tries the same code again in a minute.
      this.notice = error instanceof HubBusy ? { key: 'pair.busy', tone: 'error' } : { key: 'pair.failed', params: { message }, tone: 'error' };
      this.screen = 'pair';
      return false;
    }
  }

  /** The session is gone (the hub restarted, or the device was revoked): back to pairing, nothing waiting is lost. */
  private unpaired(): void {
    this.token = null;
    this.source = null;
    this.connection = 'offline';
    this.screen = 'pair';
    this.notice = { key: 'pair.lost', tone: 'error' };
  }

  /** Say what went wrong (MOB-09): never an empty list in place of an error. */
  private failed(error: unknown): void {
    // A refused session outside a refresh: the refresh opens a new one for the device, or asks for pairing.
    if (error instanceof Unpaired) {
      void this.refresh();
      return;
    }
    if (error instanceof Unreachable) {
      this.connection = 'offline';
      // Not the network: the shell may not sign in, and the person has to know why (`error.*`, gone once it works).
      if (error.cause instanceof Blocked) this.notice = { key: BLOCKED_TEXT[error.cause.why], tone: 'error' };
      return;
    }
    if (error instanceof ShapeError) this.notice = { key: 'error.shape', tone: 'error' };
    // the page's own words (`mirror.ts`), not the PC's
    else if (error instanceof HubRefused && error.code === 'mirror') this.notice = { key: 'error.say', params: { text: error.message }, tone: 'error' };
    // the code goes with it: a phone gets no words of the engine (the hub cuts them), the page says the code in its own
    else if (error instanceof HubRefused) this.notice = { key: 'error.refused', params: { message: error.message, code: error.code }, tone: 'error' };
    else this.notice = { key: 'error.refused', params: { message: error instanceof Error ? error.message : String(error) }, tone: 'error' };
  }

  private running: Promise<void> | null = null;
  private again = false;

  /**
   * Load the vault from the hub; send what waits first, so the list shows the hub's answer to it. One run at a time
   * (WEB-08): a call during a run makes one more run after it, never a second one beside it.
   */
  refresh(): Promise<void> {
    this.resumeRun();
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = (async () => {
      try {
        do {
          this.again = false;
          await this.load();
        } while (this.again);
      } finally {
        this.running = null;
        this.planRetry();
      }
    })();
    return this.running;
  }

  private retryHandle: unknown = null;
  private retries = 0;

  /** Whether there is a hub to ask again: a session, or a device whose login is still to be made. */
  get canRetry(): boolean {
    return this.paired || this.loginPending || this.mirror !== null;
  }

  /** After a run: offline in front, the next try is set (one at a time); live, the waits start over. */
  private planRetry(): void {
    const timer = this.deps.timer;
    if (!timer) return;
    if (this.connection !== 'offline' || !this.canRetry) {
      this.retries = 0;
      this.stopRetry();
      return;
    }
    if (this.retryHandle !== null || !(this.deps.visible?.() ?? true)) return;
    const ms = RETRY_MS[Math.min(this.retries, RETRY_MS.length - 1)]!;
    this.retries += 1;
    this.retryHandle = timer.set(() => {
      this.retryHandle = null;
      if (this.deps.visible?.() ?? true) void this.refresh();
    }, ms);
  }

  private stopRetry(): void {
    if (this.retryHandle !== null) this.deps.timer?.clear(this.retryHandle);
    this.retryHandle = null;
  }

  /** The page went to the background: no tries until it is back (then `refresh` plans again). */
  pause(): void {
    this.stopRetry();
    // The app may be ended in the background: what is in the form is kept now.
    void this.keepForm();
  }

  /** A new session for the device after the hub refused the old one (it restarted); false: pair again. */
  private async renew(): Promise<boolean> {
    this.token = null;
    this.source = null;
    if (this.deps.fake) return false;
    const ok = await this.login();
    if (!ok && this.screen === 'pair' && this.notice === null) this.notice = { key: 'pair.lost', tone: 'error' };
    return ok;
  }

  private async load(retry = true): Promise<void> {
    if (!this.source && this.loginPending && !(await this.login())) return;
    const source = this.source;
    if (!source) return;
    // Unpaired, or on another source, while an answer was on its way: nothing of it is shown or kept.
    const epoch = this.deviceEpoch;
    this.connection = 'checking';
    try {
      const hello = await source.hello();
      this.hubVersion = hello.version;
      this.engineProblem = hello.engineReady ? null : (hello.engineProblem ?? '?');
      this.capabilities = hello.capabilities;
      await this.readLevel(source);
      // Through the mirror a change goes out when the person says so, or each at once if they chose that.
      const report = !this.mirror || this.mirror.always ? await this.queue.flush(source) : null;
      if (report?.stopped === 'unpaired') {
        if (retry && (await this.renew())) return this.load(false);
        // No hub to ask, or one with too many logins right now: the device is kept and asked again (`planRetry`).
        if (this.screen !== 'pair' && !this.loginPending) this.unpaired();
        return;
      }
      const view = await source.vault();
      if (epoch !== this.deviceEpoch) return;
      this.view = view;
      const readAt = this.deps.now().toISOString();
      this.viewAt = source.asOf ?? readAt;
      const kept: KeptView = { view, at: this.viewAt, ...(source.asOf ? { readAt } : {}) };
      this.fromFile = false;
      this.connection = 'live';
      // An error of the hub said before (`error.*`) is over once the hub answered in full. What a write came to (not
      // taken, a file that waits) stays until the person moves on: it is about the write, not about the hub.
      if (this.notice?.tone === 'error' && this.notice.key.startsWith('error.')) this.notice = null;
      await this.deps.viewStore.save(kept);
      await this.pruneOrders(view);
      await this.readMeetings(source);
      if (epoch !== this.deviceEpoch) return;
      if (this.meetings && !this.fromFile) await this.deps.viewStore.save({ ...kept, meetings: this.meetings.map(keptMeeting) });
      if (this.listsKept) await this.readLists();
      if (this.screen === 'checklist' && this.openedList) await this.readList(this.openedList);
      await this.renewPush(source);
    } catch (error) {
      if (error instanceof Unpaired) {
        if (retry && (await this.renew())) return this.load(false);
        // No hub to ask, or one with too many logins right now: the device is kept and asked again (`planRetry`).
        if (this.screen !== 'pair' && !this.loginPending) this.unpaired();
        return;
      }
      this.failed(error);
      if (this.connection === 'checking') this.connection = 'offline';
    }
  }

  /**
   * The level of this device as the hub says it now (the PC may have changed it). A hub that does not tell it, or an
   * answer that is no level, leaves what the page had: the hub judges every request anyway.
   */
  private async readLevel(source: DataSource): Promise<void> {
    try {
      const level = await source.level();
      this.level = level;
      this.rights = rightsOf(level);
      this.briefOffered = source.offersBrief?.() ?? false;
      if (!this.briefOffered) forgetBrief();
    } catch (error) {
      if (!(error instanceof HubRefused) && !(error instanceof ShapeError)) throw error;
    }
  }

  /** Whether the PC gives this phone the short report: then there is a way to it. */
  briefOffered = $state(false);

  /** The short report of a span (milliseconds) and the decisions, kept for the time without the PC if `valid`. */
  async brief(range: { from: number; to: number }, valid: (doc: unknown) => boolean): Promise<KeptBrief> {
    const epoch = this.deviceEpoch;
    try {
      const [doc, decisions] = await Promise.all([
        this.unchecked((source) => source.brief?.(range.from / 1000, range.to / 1000) ?? Promise.reject(new Unreachable())),
        this.decisions().catch(() => null),
      ]);
      // Disconnected meanwhile: nothing of it stays on the phone.
      if (epoch !== this.deviceEpoch) throw new Unreachable();
      if (!valid(doc)) throw new Error('not a report');
      const kept = { at: this.deps.now().getTime(), ...range, doc, decisions };
      keepBrief(kept);
      return kept;
    } catch (error) {
      if (error instanceof HubRefused && error.code === 'brief_off') forgetBrief();
      throw error;
    }
  }

  /** May this device do that now? */
  may(right: Right): boolean {
    return this.rights.has(right);
  }

  /** The screen a task was opened from ("Today" or the list): "back" and a finish go there. */
  returnTo = $state<'today' | 'list' | 'taskcalendar' | 'workorder' | 'reports' | 'decisions' | 'brief' | 'path' | 'questions'>('list');

  /** The meetings of the shown areas from today on (`MEETING_DAYS`), as last read; null: not read (offline, or a hub without them). */
  meetings = $state<MeetingBrief[] | null>(null);
  meetingsPartial = $state(false);
  /** The meeting opened, and its agenda and minutes once read. */
  openedMeeting = $state<MeetingBrief | null>(null);
  meetingView = $state<MeetingDetail | null>(null);

  /**
   * The coming meetings, read with the list. An optional signal (MOB-09): a hub that does not give them, or an answer
   * that is no list, leaves them unread and the rest of the page as it is.
   */
  private async readMeetings(source: DataSource): Promise<void> {
    const since = this.day;
    const end = new Date(`${since}T12:00:00`);
    end.setDate(end.getDate() + MEETING_DAYS);
    const until = `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, '0')}-${String(end.getDate()).padStart(2, '0')}`;
    const epoch = this.deviceEpoch;
    try {
      const read = await source.meetings(since, until);
      if (epoch !== this.deviceEpoch || this.fromFile) return;
      // The hub windows by the day as written; one written in another zone may end before today in the phone's time.
      this.meetings = read.meetings.filter((m) => (m.endsAt ?? m.startsAt ?? m.date).slice(0, 10) >= since);
      this.meetingsPartial = read.partial;
    } catch (error) {
      // A lost session is the hub's word for the whole page; anything else (a slow answer, a hub without the route)
      // leaves only the meetings unread: the list was read, the page stays live.
      if (error instanceof Unpaired) throw error;
      this.meetings = null;
    }
  }

  /** The day the grid of meetings shows (`YYYY-MM-DD`); null: none opened yet. */
  meetingDay = $state<string | null>(null);
  /** The meetings read for that day and the days around it; null: not read (offline, and not among the coming ones). */
  dayMeetings = $state<MeetingBrief[] | null>(null);
  dayMeetingsPartial = $state(false);
  /** The screen a meeting was opened from: "back" goes there. */
  meetingReturn = $state<'meetings' | 'meetingday'>('meetings');

  /**
   * The grid of the meetings of a day. The coming meetings already read stand there at once; the hub is then asked for
   * the day and the days beside it (a meeting moved into this day by its zone lies on the day before or after in its
   * file). Offline, or a hub that does not give them: what was read stays (MOB-09).
   */
  async openMeetingDay(day: string): Promise<void> {
    this.meetingDay = day;
    this.screen = 'meetingday';
    this.dayMeetings = this.meetings && day >= this.day && day < addDays(this.day, MEETING_DAYS) ? this.meetings : null;
    this.dayMeetingsPartial = false;
    const source = await this.online();
    if (!source) return;
    try {
      const read = await source.meetings(addDays(day, -1), addDays(day, 1));
      if (this.meetingDay !== day) return;
      this.dayMeetings = read.meetings;
      this.dayMeetingsPartial = read.partial;
    } catch (error) {
      if (error instanceof Unpaired) this.failed(error);
    }
  }

  async openMeeting(brief: MeetingBrief, from: 'meetings' | 'meetingday' = 'meetings'): Promise<void> {
    this.meetingReturn = from;
    this.openedMeeting = brief;
    this.meetingView = null;
    this.screen = 'meeting';
    await this.readMeeting();
  }

  private async readMeeting(): Promise<void> {
    const source = await this.online();
    if (!source) return;
    const brief = this.openedMeeting;
    if (!brief) return;
    try {
      const detail = await source.meeting(brief.id);
      if (this.openedMeeting?.id !== brief.id) return;
      this.meetingView = detail;
      this.openedMeeting = detail.meeting;
    } catch (error) {
      if (this.openedMeeting?.id === brief.id) this.failed(error);
    }
  }

  /**
   * A line of the minutes of the opened meeting: text, a task, a decision or a question, with the time of the phone (a
   * line sent later keeps it). Through the queue; the engine appends it, so it needs no version.
   */
  async captureLine(kind: CaptureKind, text: string): Promise<boolean> {
    const meeting = this.meetingView?.meeting;
    const line = text.replace(/[\r\n]+/g, ' ').trim().slice(0, 2000);
    if (!meeting || line === '') return false;
    const now = this.deps.now();
    const at = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    this.busy = true;
    try {
      const item = await this.enqueue({ op: 'meeting_capture', id: meeting.id, entry: { kind, text: line, at } }, meeting.area, meeting.title);
      if (!item) return false;
      await this.readMeeting();
      return true;
    } finally {
      this.busy = false;
    }
  }

  /**
   * A tapped notice of a meeting (`meeting`, `meeting_end`) opens it: from the list when it is there, else read from the
   * hub (the notice carries the id only, PWA-06). Offline, or a meeting the hub does not give this phone, is said.
   */
  async openMeetingById(id: string): Promise<void> {
    const brief = this.meetings?.find((m) => m.id === id);
    if (brief) return this.openMeeting(brief);
    const source = await this.online();
    if (!source) {
      this.notice = { key: 'push.meeting_gone', tone: 'info' };
      return;
    }
    try {
      const detail = await source.meeting(id);
      this.openedMeeting = detail.meeting;
      this.meetingView = detail;
      this.meetingReturn = 'meetings';
      this.screen = 'meeting';
    } catch (error) {
      if (error instanceof HubRefused && error.status === 404) this.notice = { key: 'push.meeting_gone', tone: 'info' };
      else this.failed(error);
    }
  }

  /** The milestone a tapped notice opened, once read; null while it is read or when it cannot be (`milestoneMissing`). */
  milestoneView = $state<MilestoneDetail | null>(null);
  /** Why the milestone of a notice is not shown in full: no connection, or the hub does not give it to this phone. */
  milestoneMissing = $state<'offline' | 'not_here' | null>(null);

  /**
   * A tapped notice of a milestone reached (`milestone`) opens it with its congratulation; the notice carries the id
   * only (PWA-06), the milestone is read from the hub. Offline, or a hub that does not give it to this phone: the
   * congratulation without the details, and why.
   */
  async openMilestoneById(id: string): Promise<void> {
    this.milestoneView = null;
    this.milestoneMissing = null;
    this.screen = 'milestone';
    const source = await this.online();
    if (!source) {
      this.milestoneMissing = 'offline';
      return;
    }
    try {
      this.milestoneView = await source.milestone(id);
    } catch (error) {
      if (error instanceof HubRefused && (error.status === 404 || error.status === 403)) this.milestoneMissing = 'not_here';
      else if (error instanceof Unreachable) this.milestoneMissing = 'offline';
      else this.failed(error);
    }
  }

  /** The time of the phone, `HH:MM`, for a line of the minutes. */
  private clockNow(): string {
    const now = this.deps.now();
    return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  }

  /**
   * A photo or a voice note into the minutes of the opened meeting: the file waits on the phone, goes to the meeting
   * (`upload` with its kind), and the line that names it follows (`meeting_capture` with `photo` or `audio`). Both
   * change the meeting: `change`.
   */
  async captureMedia(file: NewAttachment): Promise<boolean> {
    const meeting = this.meetingView?.meeting;
    if (!meeting) return false;
    if (this.fromFile) {
      this.notice = { key: 'file.read_only', tone: 'info' };
      return false;
    }
    if (this.mirror && !(await mirrorPart()).takes(this, 'meeting_file', 1)) return false;
    if (!this.may('change')) {
      this.notice = { key: 'task.not_allowed', tone: 'error' };
      return false;
    }
    if (this.checkFile(file, 0) !== null) return false;
    if (this.queue.full) {
      this.notice = { key: 'queue.full', tone: 'error' };
      return false;
    }
    this.busy = true;
    try {
      const refs = await this.keepFiles([file]);
      const kept = refs?.[0];
      if (!kept) return false;
      const ref = { ...kept, name: ownName(kept.name, kept.key) };
      try {
        await this.queue.addMeetingFile(meeting.id, meeting.area, meeting.title, ref, this.clockNow());
      } catch {
        await this.queue.fileStore.delete(ref.key);
        this.notice = { key: 'queue.full', tone: 'error' };
        return false;
      }
      if (this.source && this.connection !== 'offline') await this.refresh();
      await this.readMeeting();
      return true;
    } finally {
      this.busy = false;
    }
  }

  /**
   * Tick a participant of the opened meeting present (or not): by name, through the queue. Only offered when the hub
   * gave the participants (a public area, or an internal one the PC released); the hub judges it again.
   */
  async attend(name: string, present: boolean): Promise<boolean> {
    const meeting = this.meetingView?.meeting;
    if (!meeting || !this.meetingView?.participants.some((p) => p.name === name)) return false;
    this.busy = true;
    try {
      const item = await this.enqueue({ op: 'meeting_attend', id: meeting.id, name, present }, meeting.area, meeting.title);
      if (!item) return false;
      await this.readMeeting();
      return true;
    } finally {
      this.busy = false;
    }
  }

  /**
   * The contacts of the shown areas, as last read (on opening the page, not with the list: they are far from every
   * start); null: not read, or the hub gives none to this phone (`contactsRefused`).
   */
  contacts = $state<ContactBrief[] | null>(null);
  contactsPartial = $state(false);
  /** The hub answered that this phone gets no contacts (an older hub): the page says so and offers nothing. */
  contactsRefused = $state(false);
  /** The contact opened, with its notes once read. */
  openedContact = $state<ContactBrief | null>(null);
  contactView = $state<ContactDetail | null>(null);
  /** The contact the form edits; null: the form makes a new one. */
  editingContact = $state<ContactBrief | null>(null);

  async openContacts(): Promise<void> {
    this.screen = 'contacts';
    await this.readContacts();
  }

  private async readContacts(): Promise<void> {
    const source = await this.online();
    if (!source) return;
    try {
      const read = await source.contacts();
      this.contacts = read.contacts;
      this.contactsPartial = read.partial;
      this.contactsRefused = false;
    } catch (error) {
      // A hub without the contacts for this phone leaves them unread (MOB-09); a shape error or an offline hub is said.
      if (error instanceof HubRefused && (error.code === 'not_for_devices' || error.status === 404)) {
        this.contacts = null;
        this.contactsRefused = true;
      } else this.failed(error);
    }
  }

  /**
   * The lists the hub gives this phone (the class of each list is the hub's to judge, MOB-02), as last read; null: not
   * read, or the hub gives none (`listsRefused`). Lists are read while the PC can be reached; a write waits in the queue
   * like any other (`listWrites.ts`).
   */
  lists = $state<ListBrief[] | null>(null);
  listsRefused = $state(false);
  /** The list opened with its entries; null: none. */
  listView = $state<ListDetail | null>(null);
  /** The lists are the copy kept on the phone (ids and titles only), not what the hub said now. */
  listsKept = $state(false);
  /** The id of the list the page has open: an answer for another list (a slow one of a list left meanwhile) is dropped. */
  private openedList: string | null = null;

  async openLists(): Promise<void> {
    this.screen = 'checklists';
    this.listView = null;
    this.openedList = null;
    await this.readLists();
  }

  private async readLists(): Promise<void> {
    if (!this.source || this.connection !== 'live') return;
    try {
      const epoch = this.deviceEpoch;
      const { lists } = await this.source.lists();
      // The phone was disconnected meanwhile: nothing of the answer stays on it.
      if (epoch !== this.deviceEpoch) return;
      this.lists = lists;
      this.listsRefused = false;
      this.listsKept = false;
      // The copy is replaced as a whole: a list this phone may not see any more is gone from it too.
      await this.deps.listStore?.save({ at: this.deps.now().toISOString(), lists: this.lists.map(({ id, title }) => ({ id, title })) });
    } catch (error) {
      if (error instanceof HubRefused && (error.code === 'not_for_devices' || error.status === 404)) {
        this.lists = null;
        this.listsRefused = true;
        this.listsKept = false;
        await this.deps.listStore?.clear();
      } else this.failed(error);
    }
  }

  async openList(brief: ListBrief): Promise<void> {
    this.screen = 'checklist';
    // Without the PC the entries are not there, but one can be written (`partial`: there are more than shown).
    this.listView = this.connection === 'live' ? null : { list: brief, entries: [], partial: true };
    this.openedList = brief.id;
    await this.readList(brief.id);
  }

  private async readList(id: string): Promise<void> {
    const source = await this.online();
    if (!source) return;
    try {
      const read = await source.list(id);
      // Only what still belongs to the open list: the answer of a list left meanwhile must not replace another one.
      if (this.openedList === id) this.listView = read;
    } catch (error) {
      if (this.openedList !== id) return;
      // A list that is gone, or that the phone may not see (the hub says the same for both), is simply not there.
      if (error instanceof HubRefused && error.status === 404) {
        this.listView = null;
        this.notice = { key: 'lists.gone', tone: 'error' };
        await this.openLists();
      } else this.failed(error);
    }
  }

  /**
   * Send what waits and read the opened list again, without the whole vault: a tick is to be there at once. A run that
   * stopped (no hub, no session) is the refresh's to say and to plan again.
   */
  async sendList(): Promise<void> {
    // A refresh on its way may have sent already what waited then: one more follows it.
    if (!this.source || this.connection !== 'live') return this.refresh();
    if ((await this.queue.flush(this.source)).stopped) return this.refresh();
    if (this.openedList) await this.readList(this.openedList);
  }

  async openContact(brief: ContactBrief): Promise<void> {
    this.openedContact = brief;
    this.contactView = null;
    this.screen = 'contact';
    await this.readContact();
  }

  private async readContact(): Promise<void> {
    const source = await this.online();
    if (!source) return;
    const brief = this.openedContact;
    if (!brief) return;
    try {
      const detail = await source.contact(brief.id);
      if (this.openedContact?.id !== brief.id) return;
      this.contactView = detail;
      this.openedContact = detail.contact;
    } catch (error) {
      if (this.openedContact?.id === brief.id) this.failed(error);
    }
  }

  /** The form of a contact: a new one (`null`) or the opened one. */
  openContactForm(contact: ContactBrief | null): void {
    this.editingContact = contact;
    this.screen = 'contactform';
  }

  /**
   * Write the contact of the form through the queue (a new one creates, a change names the version read). The label of
   * the write is the name: no address and no number goes into a notice, the queue's list or a problem. The problems
   * name the field only.
   */
  async saveContact(form: ContactForm): Promise<{ ok: true } | { ok: false; problems: ContactProblem[] }> {
    const before = this.editingContact;
    const check = contactOp(form, before);
    if (!check.ok) return check;
    this.busy = true;
    try {
      const item = await this.enqueue(check.op, form.area, form.name.trim());
      if (!item) return { ok: false, problems: [] };
      await this.readContacts();
      this.screen = before ? 'contact' : 'contacts';
      if (before) await this.readContact();
      return { ok: true };
    } finally {
      this.busy = false;
    }
  }

  /** What the engine behind the hub can, as `hello` said it; null: not said (an older hub). */
  capabilities = $state<string[] | null>(null);

  /**
   * Whether the engine writes the result of an exercise point with its state (capability `node_result`): the field of
   * the result is offered only then (a hub that does not say: not offered, its engine would refuse the field).
   */
  get hasResults(): boolean {
    return this.capabilities?.includes('node_result') ?? false;
  }

  /** Whether the hub has the learning paths: the page Lernen is offered only then (a hub that does not say: offered). */
  get hasPaths(): boolean {
    return this.capabilities === null || this.capabilities.includes('paths');
  }

  /** The period of the tile My learning, kept on this device. */
  learnPeriod = $state<LearnPeriod>('week');
  private learnPeriodRead = false;
  /** The next steps of the running paths, as last read; null: not read, or the hub has none (`learnNoSteps`). */
  learnSteps = $state<LearnStep[] | null>(null);
  /** The series of the shown areas over the period and the one before, and the window it answers. */
  learnSeries = $state<{ key: string; series: LearnSeries } | null>(null);
  /** The hub does not give this phone the next steps or the series (an older hub, or one that keeps them on the PC). */
  learnNoSteps = $state(false);
  learnNoSeries = $state(false);
  learnPartial = $state(false);
  /** The paths whose step was ticked and not read again yet (offline it waits in the queue): not ticked twice. */
  learnTicked = $state<ReadonlySet<string>>(new Set());

  /** The day of this device, the frame of the period, and its window as a key. */
  get learnToday(): string {
    return localDay(this.deps.now());
  }
  get learnFrame(): PeriodFrame {
    return periodFrame(this.learnPeriod, this.learnToday);
  }

  /** The series that answers the period shown, or null while another is read. */
  get learnShown(): LearnSeries | null {
    const frame = this.learnFrame;
    return this.learnSeries?.key === `${frame.ask.since}..${frame.ask.until}` ? this.learnSeries.series : null;
  }

  /** The page Lernen: the tile and the next steps, read now (only with the hub there; not kept on the phone). */
  async openLearn(): Promise<void> {
    this.screen = 'learn';
    if (!this.learnPeriodRead) {
      this.learnPeriodRead = true;
      this.learnPeriod = parsePeriod(this.deps.prefs?.get('tasks-mobile.learn-period') ?? null);
    }
    await this.readLearn();
  }

  /** Another period: kept on this device, its series read. */
  async setLearnPeriod(period: LearnPeriod): Promise<void> {
    this.learnPeriod = period;
    this.deps.prefs?.set('tasks-mobile.learn-period', period);
    await this.readSeries();
  }

  private async readLearn(): Promise<void> {
    const source = await this.online();
    if (!source) return;
    try {
      const read = await source.paths();
      this.paths = read.paths;
      this.pathsPartial = read.partial;
    } catch (error) {
      this.failed(error);
      return;
    }
    await Promise.all([this.readSteps(), this.readSeries()]);
  }

  /** The next learning steps for the start page; a hub without the paths is not asked. */
  async readHomeLearning(): Promise<void> {
    if (this.hasPaths) await this.readSteps();
  }

  private async readSteps(): Promise<void> {
    const source = await this.online();
    if (!source) return;
    try {
      const read = await source.learnNext();
      this.learnSteps = read.steps;
      this.learnPartial = read.partial;
      this.learnNoSteps = false;
      // A tick that still waits for its answer is not in what was read: that path stays ticked.
      this.learnTicked = new Set(this.queue.items.flatMap(({ op, state }) => (op.op === 'node_set' && state !== 'conflict' && state !== 'refused' ? [op.id] : [])));
    } catch (error) {
      // A hub that keeps them on the PC: the page says so and shows the rest.
      if (error instanceof HubRefused) this.learnNoSteps = true;
      else this.failed(error);
    }
  }

  private async readSeries(): Promise<void> {
    const source = await this.online();
    if (!source) return;
    const { since, until } = this.learnFrame.ask;
    const key = `${since}..${until}`;
    try {
      const series = await source.learnHistory(since, until);
      // A late answer for a period left since does not cover the one now chosen.
      const shown = this.learnFrame.ask;
      if (key !== `${shown.since}..${shown.until}`) return;
      this.learnSeries = { key, series };
      this.learnNoSeries = false;
    } catch (error) {
      if (error instanceof HubRefused) this.learnNoSeries = true;
      else this.failed(error);
    }
  }

  /**
   * Tick the next point of a path from the page Lernen (`node_set` on the version of the path last read, MOB-08):
   * learned at once, seen with a reason; a point under `{safety}` only `confirmed` (the person said yes on the page),
   * and then with the engine's `ack`. Through the queue like every write; the steps and the tile are read again once
   * the hub answered (MOB-07).
   */
  async tickStep(step: LearnStep, state: 'learned' | 'seen', reason?: string, confirmed = false): Promise<void> {
    if (step.key === null || this.learnTicked.has(step.path)) return;
    // The engine learns this point only with its result: that is written in the sheet of the path (openStepExercise).
    if (step.needsResult && state === 'learned') return;
    if (step.safety && !confirmed) return;
    const etag = this.paths?.find((p) => p.id === step.path)?.etag ?? null;
    const why = reason?.trim();
    const op: Op = {
      op: 'node_set',
      id: step.path,
      point: step.key,
      state,
      ...(why ? { reason: why.slice(0, 500) } : {}),
      ...(step.safety ? { ack: true as const } : {}),
      ...(etag ? { if_match: etag } : {}),
    };
    this.busy = true;
    try {
      const item = await this.enqueue(op, step.area, `${step.title}: ${step.label}`.slice(0, 200));
      this.learnTicked = new Set([...this.learnTicked, step.path]);
      await this.readLearn();
      this.sayConflict(item);
    } finally {
      this.busy = false;
    }
  }

  /** The learning paths of the shown areas, as last read (not kept on the phone: they are read when the list opens). */
  paths = $state<PathBrief[] | null>(null);
  /** Some paths could not be read on the PC: the list is a part (MOB-08). */
  pathsPartial = $state(false);
  /** The path opened, and its points once read. */
  openedPath = $state<PathBrief | null>(null);
  pathView = $state<PathDetail | null>(null);

  /** Where the path opened came from: its back button returns there. */
  pathFrom = $state<'paths' | 'pathmap' | 'questions'>('paths');

  /** Whether the engine knows requirements between paths (capability `requires`): the competence map asks the finished ones too. */
  get hasRequires(): boolean {
    return this.capabilities?.includes('requires') ?? false;
  }

  /** The paths of the competence map, as last read (finished ones too where the engine has `requires`). */
  pathMap = $state<PathMapData | null>(null);
  /** The finished paths are hidden on the competence map (kept on this device). */
  pathMapHideDone = $state(false);
  /** The competence map as the list instead of drawn (boxes and arrows); kept on this device, drawn unless chosen. */
  pathMapAsList = $state(false);
  private pathMapPrefRead = false;

  /** The competence map, read now (only with the hub there). */
  async openPathMap(): Promise<void> {
    this.screen = 'pathmap';
    if (!this.pathMapPrefRead) {
      this.pathMapPrefRead = true;
      this.pathMapHideDone = this.deps.prefs?.get(`${MAP_PREF}hide-done`) === '1';
      this.pathMapAsList = this.deps.prefs?.get(`${MAP_PREF}list`) === '1';
    }
    const source = await this.online();
    if (!source) return;
    try {
      this.pathMap = await source.pathMap(this.hasRequires);
    } catch (error) {
      this.failed(error);
    }
  }

  /** Hide or show the finished paths on the competence map: kept on this device. */
  setPathMapHideDone(hide: boolean): void {
    this.pathMapHideDone = hide;
    this.deps.prefs?.set(`${MAP_PREF}hide-done`, `${+hide}`);
  }

  /** Draw the competence map or show it as the list: kept on this device. */
  setPathMapAsList(list: boolean): void {
    this.pathMapAsList = list;
    this.deps.prefs?.set(`${MAP_PREF}list`, `${+list}`);
  }

  /** The list of the learning paths, read now (only with the hub there). */
  async openPaths(): Promise<void> {
    this.screen = 'paths';
    const source = await this.online();
    if (!source) return;
    try {
      const read = await source.paths();
      this.paths = read.paths;
      this.pathsPartial = read.partial;
    } catch (error) {
      this.failed(error);
    }
  }

  /**
   * Lead from the page Lernen to the sheet of a step learned with its result (`needsResult`, the engine's word): its
   * path opens with the exercise of the point as a sheet, where the result is written (the text typed for that point
   * before is kept). A path that is not among the paths of the phone (not read yet, or no longer given) cannot be
   * opened: a notice says where the result is entered instead of a tap that does nothing.
   */
  async openStepExercise(step: LearnStep): Promise<void> {
    const brief = this.paths?.find((p) => p.id === step.path);
    if (!brief || step.key === null) {
      this.notice = { key: 'learn.step.exercise_gone', tone: 'info' };
      return;
    }
    if (pointResult.path !== step.path || pointResult.key !== step.key) {
      pointResult.path = step.path;
      pointResult.key = step.key;
      pointResult.text = '';
    }
    pointReason.state = null;
    pointResult.open = true;
    showPoint(step.path, step.key);
    await this.openPath(brief);
  }

  async openPath(brief: PathBrief, from: 'paths' | 'pathmap' | 'questions' = 'paths'): Promise<void> {
    this.pathFrom = from;
    this.openedPath = brief;
    this.pathView = null;
    this.screen = 'path';
    await this.readPath();
  }

  private async readPath(): Promise<void> {
    const source = await this.online();
    if (!source) return;
    const brief = this.openedPath;
    if (!brief) return;
    try {
      const detail = await source.path(brief.id);
      // Another path was opened while this one was read: it keeps its own.
      if (this.openedPath?.id !== brief.id) return;
      this.pathView = detail;
      this.openedPath = detail.path;
    } catch (error) {
      if (this.openedPath?.id === brief.id) this.failed(error);
    }
  }

  /**
   * Tick a point of the opened path (`node_set`, the version seen: MOB-08), or open it again. Seen and dropped need a
   * reason (the engine refuses them without); an exercise point is learned with its result (`result`, only where the
   * engine takes it). Through the queue like every write; the path is shown again only as the hub answers (MOB-07).
   * Returns whether the write was queued (false: refused on the phone, said in a notice).
   */
  async tickPoint(point: PathPoint, state: PointState, reason?: string, result?: string): Promise<boolean> {
    const path = this.pathView?.path;
    if (!path) return false;
    const why = reason?.trim();
    // One line: the engine refuses a result with a line break (a line of its own would stand in the block of the point).
    const proof = result === undefined ? undefined : oneLine(result);
    const op: Op = {
      op: 'node_set',
      id: path.id,
      point: point.key,
      state,
      ...(why ? { reason: why.slice(0, 500) } : {}),
      // The proof of an exercise point goes with its state in one call: the engine writes it first (`node_result`).
      ...(proof && this.hasResults ? { result: proof.slice(0, RESULT_MAX) } : {}),
      ...(path.etag ? { if_match: path.etag } : {}),
    };
    this.busy = true;
    try {
      const item = await this.enqueue(op, path.area, `${path.title}: ${point.label}`.slice(0, 200));
      await this.readPath();
      this.sayConflict(item);
      return item !== null;
    } finally {
      this.busy = false;
    }
  }

  /** A page of the finished tasks (`tasks.finished`) for the task calendar, which checks it; refused without the hub. */
  finished(query: string): Promise<unknown> {
    return this.unchecked((source) => source.finished(query));
  }

  /** The reports, or the one with `id` (`tasks.reports`, `tasks.report`), for their view, which checks them. */
  reports(id?: string): Promise<unknown> {
    return this.unchecked((source) => source.reports(id));
  }

  /** What the player of a report's recordings asks (`recording.ts`). */
  recording(query: string, init: RequestInit): Promise<Response> {
    return this.unchecked((source) => source.recording?.(query, init) ?? Promise.reject(new Unreachable()));
  }

  /** Whether the engine moves a task in the working order of an area. */
  get hasReorder(): boolean {
    return this.capabilities?.includes('reorder_area') ?? false;
  }

  /** Send one move (never queued, `reorder.ts`); the view checks the answer. */
  reorder(op: ReorderOp, dryRun: boolean): Promise<unknown> {
    return this.unchecked((source) => source.reorder(this.deps.newId(), op, dryRun));
  }

  /** Whether the engine asks the questions of the self checks one by one. */
  get hasQuestions(): boolean {
    return this.capabilities?.includes('learn_questions') ?? false;
  }

  /** The run through question cards, with what was typed: kept while the page runs, never stored or sent. */
  cards = $state.raw<CardRun | null>(null);

  /** The questions of the self checks, or those of one path, for their view, which checks them. */
  questions(path?: string): Promise<unknown> {
    return this.toKeep((source) => source.questions(path));
  }

  /** Say whether a question was known (never queued, `questions.ts`); the view checks the answer. */
  answerQuestion(op: QuestionOp): Promise<unknown> {
    return this.toKeep((source) => source.answerQuestion(this.deps.newId(), op));
  }

  /** How many decisions of sessions are open, for the way to them; null: none to be had (engine, hub or no connection). */
  decisionCount = $state<number | null>(null);

  /** Whether the way to the work time is there: the engine keeps open entries, or this phone read a day before. */
  get hasWorktime(): boolean {
    return this.capabilities?.includes('time_open_entries') ?? !!this.keptWork('day');
  }

  /** The work entries of a day, for their view, which checks them. */
  worktime(date: string): Promise<unknown> {
    return this.toKeep((source) => source.worktime(date));
  }

  /** The events of the calendars released to phones, for the day of the meetings, which checks them. */
  released(query: string): Promise<unknown> {
    return this.toKeep((source) => source.released(query));
  }

  /**
   * What views keep on this phone: the last reading of the work time of a day, the area chosen there, and the events of
   * the released calendars (`released.ts`).
   */
  keptWork(what: 'day' | 'area' | 'calendars'): string | null {
    return this.deps.prefs?.get(WORK_PREF + what) || null;
  }

  keepWork(what: 'day' | 'area' | 'calendars', value: string): void {
    this.deps.prefs?.set(WORK_PREF + what, value);
  }

  /** Begin or end work: queued like every write, with the time of the press in it. */
  async writeWork(op: Op, area: string): Promise<void> {
    this.busy = true;
    try {
      await this.enqueue(op, area, area);
    } finally {
      this.busy = false;
    }
  }

  /** End work whose beginning still waits in the queue. */
  async endWaitingWork(clientOpId: string, end: string): Promise<void> {
    this.busy = true;
    try {
      await this.queue.endWork(clientOpId, end);
      if (this.source && this.connection !== 'offline') await this.refresh();
    } finally {
      this.busy = false;
    }
  }

  /** The decisions, for their view, which checks them. */
  decisions(): Promise<unknown> {
    return this.unchecked((source) => source.decisions());
  }

  async countDecisions(): Promise<void> {
    if (!this.capabilities?.includes('decisions')) {
      this.decisionCount = null;
      return;
    }
    const epoch = this.deviceEpoch;
    try {
      const doc = (await this.decisions()) as { open_count?: unknown } | null;
      const count = doc?.open_count;
      if (epoch === this.deviceEpoch) this.decisionCount = typeof count === 'number' && Number.isInteger(count) && count >= 0 ? count : null;
    } catch {
      // A hub that does not give them to a phone, or none that answers: there is no way to them.
      this.decisionCount = null;
    }
  }

  /** Answer a decision on the version that was read (MOB-08): as the session did, another option that is there, or
   *  a sentence of the person's own (only offered when the hub takes one, `decision_other`). False: not even queued. */
  async answerDecision(decision: { id: string; area: string; title: string; etag: string }, choice: { ok: true } | { option: number } | { other: string }): Promise<boolean> {
    const op: Op = { op: 'decision_answer', id: decision.id, choice, if_match: decision.etag };
    this.busy = true;
    try {
      const item = await this.enqueue(op, decision.area, decision.title.slice(0, 200));
      this.sayConflict(item);
      await this.countDecisions();
      return item !== null;
    } finally {
      this.busy = false;
    }
  }

  /** Whether the engine has the working order; not known yet (no hub asked): yes, the kept ones can be looked at. */
  get hasWorkOrder(): boolean {
    return this.capabilities?.includes('work_order') ?? true;
  }

  /**
   * The working order of an area, read and kept: `check` and `keep` are those of its view (loaded with it). Null: an
   * answer that is none. A hub that does not give it to this phone (any more): the copy goes, and the refusal is thrown.
   */
  async workOrder<T>(
    area: string,
    variant: string,
    check: (doc: unknown) => T | null,
    keep: (kept: KeptOrders | null, order: T) => KeptOrders,
  ): Promise<T | null> {
    const epoch = this.deviceEpoch;
    try {
      const order = check(await this.unchecked((source) => source.workOrder(area, variant)));
      // Disconnected meanwhile: nothing of the answer stays on the phone.
      if (order !== null) await this.writeOrders((kept) => (epoch === this.deviceEpoch ? keep(kept, order) : kept));
      return order;
    } catch (error) {
      if (error instanceof HubRefused && (error.code === 'not_for_devices' || error.status === 404)) {
        await this.writeOrders((kept) => kept && { orders: kept.orders.filter((o) => o.area !== area) });
      }
      throw error;
    }
  }

  async keptOrders(): Promise<KeptOrders | null> {
    await this.ordersWriting;
    return (await this.deps.orderStore?.load()) ?? null;
  }

  private ordersWriting: Promise<void> = Promise.resolve();

  /** Change what is kept, one change after the other (null: nothing is kept). */
  private writeOrders(change: (kept: KeptOrders | null) => KeptOrders | null): Promise<void> {
    const store = this.deps.orderStore;
    if (!store) return Promise.resolve();
    const run = async (): Promise<void> => {
      const kept = await store.load();
      const next = change(kept);
      if (next === null || next.orders.length === 0) await store.clear();
      else if (next !== kept) await store.save(next);
    };
    this.ordersWriting = this.ordersWriting.then(run).catch(() => {});
    return this.ordersWriting;
  }

  /** An order of an area that is not shown any more, or one too old to show, does not stay on the phone (MSEC-12). */
  private pruneOrders(view: VaultView): Promise<void> {
    return this.writeOrders((kept) => {
      const orders = kept?.orders.filter((o) => isFresh(o, this.deps.now()) && view.areas.some((a) => a.name === o.area)) ?? [];
      return kept && orders.length === kept.orders.length ? kept : { orders };
    });
  }

  /** The same for an answer its view keeps: disconnected meanwhile, nothing goes back onto the phone just emptied. */
  private async toKeep(read: (source: DataSource) => Promise<unknown>): Promise<unknown> {
    const epoch = this.deviceEpoch;
    const doc = await this.unchecked(read);
    if (epoch !== this.deviceEpoch) throw new Unreachable();
    return doc;
  }

  private unchecked<T>(read: (source: DataSource) => Promise<T>): Promise<T> {
    if (!this.source || this.connection !== 'live') return Promise.reject(new Unreachable());
    // A refused session goes the way of every other read (a new session, or pairing); the view still hears of it.
    return read(this.source).catch((error: unknown) => {
      if (error instanceof Unpaired) this.failed(error);
      throw error;
    });
  }

  async openTask(brief: TaskBrief): Promise<void> {
    if (this.screen === 'today' || this.screen === 'list' || this.screen === 'taskcalendar' || this.screen === 'workorder' || this.screen === 'reports' || this.screen === 'decisions' || this.screen === 'brief' || this.screen === 'path' || this.screen === 'questions') this.returnTo = this.screen;
    this.opened = brief;
    this.detail = null;
    this.preview = null;
    this.screen = 'task';
    this.sheets = null;
    this.sheetsProblem = null;
    this.codePlaces = null;
    if (!this.source || this.connection === 'offline') return;
    let detail: TaskDetail;
    try {
      detail = await this.source.task(brief.id);
    } catch (error) {
      if (this.opened?.id === brief.id) this.failed(error);
      return;
    }
    // Another task was opened while this one was read: it keeps its own detail, and this read asks nothing more.
    if (this.opened?.id !== brief.id) return;
    this.detail = detail;
    // The sheets go through the testing hub and may take long: the places do not wait for them.
    await Promise.all([this.loadSheets(brief.id), this.loadCode(brief.id, detail.task.hasCode === true)]);
  }

  /**
   * The places in code of the task `id`, when its entry names some (`hasCode` of the detail read for that very task); a
   * hub that cannot say (an older one) leaves the section out.
   */
  private async loadCode(id: string, hasCode: boolean): Promise<void> {
    const source = await this.online();
    if (!source || !hasCode) return;
    try {
      const places = await source.codePlaces(id);
      if (this.opened?.id === id) this.codePlaces = places.length > 0 ? places : null;
    } catch (error) {
      if (!(error instanceof HubRefused) && !(error instanceof Unreachable)) this.failed(error);
    }
  }

  /** The test sheets of the task, and whether a run can be confirmed here; a hub without the way says why. */
  private async loadSheets(id: string): Promise<void> {
    const source = await this.online();
    if (!source) return;
    try {
      this.confirmable = await this.deps.device.canConfirm();
      const sheets = await source.testingSheets(id);
      if (this.opened?.id !== id) return;
      this.sheets = sheets;
      if (sheets && sheets.length > 0) this.testing = await source.testingRun();
    } catch (error) {
      if (error instanceof HubRefused) this.sheetsProblem = error.code;
      else if (!(error instanceof Unreachable)) this.failed(error);
    }
  }

  /**
   * Start the test sheets of the task on the PC, after the person confirmed it in the dialog: the device signs exactly
   * this request. Sent once: a lost answer is said, never sent again by itself (MOB-07).
   */
  async startRun(task: TaskBrief): Promise<void> {
    const source = this.source;
    if (!source || this.connection !== 'live' || this.fromFile) {
      this.notice = { key: 'testing.offline', tone: 'info' };
      return;
    }
    if (!this.may('trigger') || !this.confirmable) {
      this.notice = { key: 'task.not_allowed', tone: 'error' };
      return;
    }
    this.busy = true;
    try {
      this.testing = await source.testingStart(task.id, this.deps.device.confirm);
      this.notice = { key: 'testing.started', tone: 'info' };
      this.followRun();
    } catch (error) {
      if (error instanceof AnswerLost) this.notice = { key: 'testing.lost', tone: 'error' };
      else if (error instanceof HubRefused) this.notice = { key: 'testing.refused', params: { code: error.code }, tone: 'error' };
      else if (error instanceof NotStarted) {
        const why = error.kind;
        this.notice = Object.hasOwn(BLOCKED_TEXT, why) ? { key: BLOCKED_TEXT[why as Blockade], tone: 'error' } : { key: 'testing.not_started', tone: 'info' };
      }
      else this.failed(error);
    } finally {
      this.busy = false;
    }
  }

  private runAsk: Promise<void> | null = null;

  /** Look at the run again (the button, and the timer while it runs); a look under way is joined, not repeated. */
  refreshRun(): Promise<void> {
    this.runAsk ??= this.askRun().finally(() => (this.runAsk = null));
    return this.runAsk;
  }

  private async askRun(): Promise<void> {
    const source = this.source;
    if (!source || this.connection !== 'live') return;
    const before = this.testing?.run;
    try {
      this.testing = await source.testingRun();
    } catch (error) {
      if (!(error instanceof HubRefused) && !(error instanceof Unreachable)) this.failed(error);
      return;
    }
    // A run that wrote its block into the task changed it: the detail on the screen is read again.
    const now = this.testing.run;
    if (
      before?.what === 'task' &&
      before.running &&
      now?.what === 'task' &&
      !now.running &&
      now.block?.written === true &&
      this.opened?.id === now.task
    ) {
      await this.reopen();
    }
  }

  private runHandle: unknown = null;

  /**
   * Back in front (or online again) with the run of the opened task still running: look at once and follow it again.
   * The follow-up timer gives up for a page that is hidden and sets nothing new, so only a return starts it anew.
   */
  private resumeRun(): void {
    if (this.screen !== 'task' || this.runHandle !== null || !this.testing?.run?.running) return;
    void this.refreshRun().then(() => this.followRun());
  }

  /** While the run of the opened task runs and the page is in front, look again now and then. */
  private followRun(): void {
    const timer = this.deps.timer;
    if (!timer || this.runHandle !== null) return;
    const run = this.testing?.run;
    if (!run || !run.running) return;
    this.runHandle = timer.set(() => {
      this.runHandle = null;
      if (this.screen !== 'task' || !(this.deps.visible?.() ?? true)) return;
      void this.refreshRun().then(() => this.followRun());
    }, RUN_POLL_MS);
  }

  /** Queue a write and try to send it now; the list changes only with the hub's answer (MOB-07). */
  async enqueue(op: Op, area: string, label: string, files: NewAttachment[] = [], send = () => this.refresh()): Promise<Pending | null> {
    if (this.fromFile) {
      this.notice = { key: 'file.read_only', tone: 'info' };
      return null;
    }
    if (this.mirror && !(await mirrorPart()).takes(this, op.op, files.length)) return null;
    // A file of a new task is an upload, which changes the task: `change`.
    if (!allows(this.rights, op) || (files.length > 0 && !this.may('change'))) {
      this.notice = { key: 'task.not_allowed', tone: 'error' };
      return null;
    }
    if (this.queue.full) {
      this.notice = { key: 'queue.full', tone: 'error' };
      return null;
    }
    const refs = await this.keepFiles(files);
    if (refs === null) return null;
    let item: Pending;
    try {
      item = await this.queue.add(op, area, label, refs);
    } catch (error) {
      for (const ref of refs) await this.queue.fileStore.delete(ref.key);
      // A change without the version seen is never queued (MOB-08): the task is to be read again first.
      if (error instanceof Error && error.message === 'if_match required') this.notice = { key: 'task.no_version', tone: 'error' };
      else this.notice = { key: 'queue.full', tone: 'error' };
      return null;
    }
    if (this.mirror) await (await mirrorPart()).queued(this, item);
    else if (this.source && this.connection !== 'offline') await send();
    return item;
  }

  /**
   * The files of a capture into the phone's store, each under a key of its own, before the write that names them is
   * queued; `null` (and nothing kept) when one cannot be kept.
   */
  async keepFiles(files: NewAttachment[]): Promise<AttachmentRef[] | null> {
    const store = this.queue.fileStore;
    const at = this.deps.now();
    const refs: AttachmentRef[] = [];
    const bytes = files.reduce((sum, f) => sum + f.blob.size, 0);
    if (files.length > 0 && !(await this.hasRoom(bytes))) {
      this.fileProblem = 'full';
      return null;
    }
    try {
      for (const [i, file] of files.entries()) {
        const ref: AttachmentRef = {
          key: this.deps.newId(),
          name: assetName(file.kind, file.blob.type, at, i + 1),
          type: file.blob.type.slice(0, 100),
          size: file.blob.size,
          kind: file.kind,
        };
        await store.put(ref.key, file.blob);
        refs.push(ref);
      }
      return refs;
    } catch {
      for (const ref of refs) await store.delete(ref.key);
      this.fileProblem = 'store';
      return null;
    }
  }

  /** Is there room for `bytes` more of files that wait: under the limit, and on the phone as far as it says? */
  private async hasRoom(bytes: number): Promise<boolean> {
    return this.queue.fileBytes + bytes <= MAX_WAITING_BYTES && bytes < ((await this.deps.freeBytes?.()) ?? Infinity);
  }

  /** Check a file the person picked or recorded against those of the capture so far; the problem, if any. */
  checkFile(file: NewAttachment, count: number): AttachmentProblem | null {
    const problem = checkAttachment(file, count) ?? (this.queue.fileBytes + file.blob.size > MAX_WAITING_BYTES ? 'full' : null);
    this.fileProblem = problem;
    return problem;
  }

  async capture(draft: Draft, files: NewAttachment[] = []): Promise<boolean> {
    const checked = checkDraft(draft, this.areas);
    if (!checked.ok) {
      this.problems = checked.problems;
      return false;
    }
    this.problems = [];
    // The files again, as the form may not have been the only way in.
    for (const [i, file] of files.entries()) if (this.checkFile(file, i) !== null) return false;
    this.fileProblem = null;
    this.busy = true;
    try {
      const item = await this.enqueue(checked.op, checked.op.area, checked.op.title, files);
      if (!item) return false;
      // Say what became of it: taken by the engine (gone from the queue), still waiting, or not taken.
      const left = this.queue.items.find((i) => i.clientOpId === item.clientOpId);
      const params = { title: checked.op.title };
      const keys = filesOf(item).map((f) => f.key);
      // Made, but a file of it still waits (no answer yet, or refused): it is under "Waiting".
      const filesLeft = !left && this.uploadsOf(keys).length > 0;
      if (filesLeft) this.notice = { key: 'capture.files_wait', params, tone: 'error' };
      else if (!left) {
        this.notice = { key: 'capture.created', params, tone: 'info' };
        if (this.local) await (await import('./localWay')).askToSend(this);
      } else if (left.state === 'waiting' || left.state === 'sending' || left.state === 'sent') {
        this.notice = { key: 'capture.queued', params, tone: 'info', op: item.clientOpId, files: keys };
      }
      else this.notice = { key: 'capture.not_taken', params, tone: 'error' };
      return true;
    } finally {
      this.busy = false;
    }
  }

  /** Read the opened task again (a write of this page changed it). */
  async reopen(): Promise<void> {
    const brief = this.opened;
    if (!brief || !this.source || this.connection !== 'live') return;
    const fresh = this.view?.tasks.find((t) => t.id === brief.id);
    // A task that left the list (finished) is shown from what was opened; its detail is read again either way.
    this.opened = fresh ?? brief;
    try {
      const detail = await this.source.task(brief.id);
      // Another task was opened while this was read (a read the timer of a run started): it keeps its own detail.
      if (this.opened?.id !== brief.id) return;
      this.detail = detail;
      // The places may have changed on the PC, or were not read before (the task was opened offline).
      await this.loadCode(brief.id, detail.task.hasCode === true);
      if (this.opened?.id === brief.id && detail.task.hasCode !== true) this.codePlaces = null;
    } catch (error) {
      if (this.opened?.id === brief.id) this.failed(error);
    }
  }

  async setStatus(task: TaskBrief, status: Status): Promise<void> {
    const op: Op = { op: 'set', id: task.id, patch: { status }, ...(task.etag ? { if_match: task.etag } : {}) };
    this.busy = true;
    try {
      const item = await this.enqueue(op, task.area, task.title);
      await this.reopen();
      this.sayConflict(item);
    } finally {
      this.busy = false;
    }
  }

  /**
   * Set, change or take away the reminder of a task (`remind`, `remind_at`): the same write as the status, with the
   * version seen. Whether it holds is the engine's (a time without a day is refused); a refusal is said on the page.
   */
  async setRemind(task: TaskBrief, patch: RemindPatch): Promise<void> {
    if (Object.keys(patch).length === 0) return;
    const op: Op = { op: 'set', id: task.id, patch, ...(task.etag ? { if_match: task.etag } : {}) };
    this.busy = true;
    try {
      const item = await this.enqueue(op, task.area, task.title);
      await this.reopen();
      this.sayConflict(item);
      this.sayRemindRefused(item);
    } finally {
      this.busy = false;
    }
  }

  /** A reminder the hub or the engine did not take: why, in words (it stays under "Waiting" to be dropped). */
  private sayRemindRefused(item: Pending | null): void {
    const left = item ? this.queue.items.find((i) => i.clientOpId === item.clientOpId) : undefined;
    if (left?.state !== 'refused') return;
    this.remindRefusals += 1;
    this.notice =
      left.code === 'not_for_devices'
        ? { key: 'remind.hub_too_old', tone: 'error' }
        : { key: 'remind.refused', params: { message: left.message ?? left.code ?? '' }, tone: 'error' };
  }

  /**
   * A write of the task page the PC refused because the file changed there: said on the page itself (not only under
   * "Waiting"), with the new state loaded and the choices set back to it.
   */
  private sayConflict(item: Pending | null): void {
    if (!item || this.queue.items.find((i) => i.clientOpId === item.clientOpId)?.state !== 'conflict') return;
    this.notice = { key: 'task.conflict', tone: 'error' };
    this.conflicts += 1;
  }

  async answer(task: TaskBrief, question: string, option: number): Promise<void> {
    const op: Op = { op: 'answer', id: task.id, question, option, ...(task.etag ? { if_match: task.etag } : {}) };
    this.busy = true;
    try {
      const item = await this.enqueue(op, task.area, task.title);
      await this.reopen();
      this.sayConflict(item);
    } finally {
      this.busy = false;
    }
  }

  /** Ask the engine what finishing would do; only with a connection (the preview is the engine's). */
  async askFinish(task: TaskBrief): Promise<void> {
    if (this.fromFile) {
      this.notice = { key: 'file.read_only', tone: 'info' };
      return;
    }
    if (!this.source || this.connection !== 'live') {
      this.notice = { key: 'task.done_offline', tone: 'info' };
      return;
    }
    try {
      this.preview = await this.source.donePreview(task.id);
    } catch (error) {
      this.failed(error);
    }
  }

  async finish(task: TaskBrief): Promise<void> {
    const confirm = this.preview?.confirm;
    this.preview = null;
    if (!confirm) return;
    this.busy = true;
    try {
      const item = await this.enqueue({ op: 'done', id: task.id, confirm }, task.area, task.title);
      if (item && !this.queue.items.some((i) => i.clientOpId === item.clientOpId)) {
        // Taken by the engine: a finished task is no task to read any more ("no such task"), so back to the list.
        this.opened = null;
        this.detail = null;
        this.screen = this.returnTo;
        this.notice = this.doneNotice(task);
      } else {
        await this.reopen();
      }
    } finally {
      this.busy = false;
    }
  }

  /** "Done", and when the finish started routines (they waited for it), when the first is due. */
  private doneNotice(task: TaskBrief): Notice {
    const [first, ...more] = this.queue.takeStarted(task.id);
    if (!first) return { key: 'task.done_ok', params: { title: task.title }, tone: 'info' };
    const params = { title: task.title, id: first.id, day: first.due };
    return more.length === 0
      ? { key: 'task.done_ok_routine', params, tone: 'info' }
      : { key: 'task.done_ok_routines', params: { ...params, n: more.length + 1 }, tone: 'info' };
  }

  async sendNow(): Promise<void> {
    if (this.mirror) await (await mirrorPart()).sendMirror(this);
    else await this.refresh();
  }

  async retry(clientOpId: string): Promise<void> {
    await this.queue.retry(clientOpId);
    await this.sendNow();
  }

  async drop(clientOpId: string): Promise<void> {
    if (this.notice?.op === clientOpId) this.notice = null;
    await this.queue.drop(clientOpId);
  }

  /** A slug for a new entry that no other has: the time (UTC, as the engine writes it) and a whole random id. */
  newEntrySlug(): string {
    const time = this.deps.now().toISOString().replace(/[-:]/g, '').slice(0, 15).replace('T', '-');
    return `${time}-${this.deps.newId().replace(/-/g, '')}`;
  }

  /** Drop what was kept and did not read back. */
  dropUnread(): Promise<void> {
    return this.queue.dropUnread();
  }

  /** Unpair this phone: the session, the copy, the queue and the notices go (MSEC-12). */
  async forget(): Promise<void> {
    this.deviceEpoch += 1;
    if (this.pushState === 'on') await this.disablePush(false);
    // The hub ends the session too, else its token would live on there until a restart. Not waited for: what is on this
    // phone goes whether the hub answers or not.
    this.source?.signOut().catch(() => {});
    // A shell that could not delete its own part does not keep the copy and the queue here alive: said at the end.
    let left = false;
    try {
      await this.deps.device.forget();
    } catch {
      left = true;
    }
    if (this.notice?.op !== undefined) this.notice = null;
    this.token = null;
    this.source = this.deps.fake ? this.deps.source(null) : null;
    await this.deps.viewStore.clear();
    this.keepWork('day', '');
    this.keepWork('area', '');
    this.keepWork('calendars', '');
    forgetBrief();
    this.briefOffered = false;
    this.cards = null;
    await this.queue.clear();
    await this.deps.listStore?.clear();
    await this.writeOrders(() => null);
    this.lists = null;
    this.listView = null;
    this.openedList = null;
    this.listsKept = false;
    this.discardForm();
    this.view = null;
    this.viewAt = null;
    this.meetings = null;
    this.dayMeetings = null;
    this.fromFile = false;
    // The token and the working copy of the way "folder or repository on the phone" go with the rest.
    this.sendAsk = null;
    if (this.deps.mirrorWay && !(await (await mirrorPart()).forgetMirror(this))) left = true;
    if (this.deps.localWay && !(await (await import('./localWay')).forgetLocal(this))) left = true;
    this.rights = DEFAULT_RIGHTS;
    this.level = null;
    this.sheets = null;
    this.sheetsProblem = null;
    this.codePlaces = null;
    this.testing = null;
    this.confirmable = false;
    this.detail = null;
    this.opened = null;
    // No device left to log in: no login waits, and a busy hub is no longer this phone's concern.
    this.loginPending = false;
    this.loginBusy = false;
    this.connection = 'offline';
    this.screen = this.deps.fake ? 'today' : 'pair';
    if (left) this.notice = { key: 'pair.forget_failed', tone: 'error' };
  }

  /**
   * Open an export file (`tasks-hub phone export`, the third way): checked as strictly as a document of the hub, and
   * refused whole when it holds anything of another class (MOB-02). Shown read only, with the time of the file, and kept
   * like a list of the hub (the same 14 days, MOB-08), until the hub answers. False when it was not taken.
   */
  async openExport(file: Blob): Promise<boolean> {
    if (file.size > MAX_EXPORT_BYTES) {
      this.notice = { key: 'file.too_big', tone: 'error' };
      return false;
    }
    let taken;
    try {
      taken = phoneExport(JSON.parse(await file.text()));
    } catch (error) {
      this.notice = { key: error instanceof ExportClassError ? 'file.classes' : 'file.bad', tone: 'error' };
      return false;
    }
    const kept: KeptView = { view: taken.view, at: taken.exportedAt, from: 'file' };
    if (!isFresh(kept, this.deps.now())) {
      // Written later than the phone's now (more than the few minutes `isFresh` allows): the clock of one of them is off.
      const ahead = Date.parse(taken.exportedAt) > this.deps.now().getTime();
      this.notice = { key: ahead ? 'file.future' : 'file.old', tone: 'error' };
      return false;
    }
    this.view = taken.view;
    this.viewAt = taken.exportedAt;
    // a file holds no meetings, and those of an earlier reading are not of its time
    this.meetings = null;
    this.dayMeetings = null;
    this.fromFile = true;
    this.detail = null;
    this.opened = null;
    this.screen = 'today';
    this.notice = { key: 'file.opened', params: { n: taken.view.tasks.length }, tone: 'info' };
    await this.deps.viewStore.save(kept);
    return true;
  }

  /**
   * A share of another app fills the form; what was typed there already is not taken away (the shared title goes to
   * the context then).
   */
  takeShare(shared: Shared): void {
    this.shared = shared;
    this.applyShare(shared);
    this.screen = 'capture';
  }

  /** A share of this start (laid over a draft read back later, so the share is not lost under it). */
  private shared: Shared | null = null;

  private applyShare(shared: Shared): void {
    const form = this.form;
    const lines = (...parts: string[]) => parts.map((p) => p.trim()).filter((p) => p !== '').join('\n');
    if (form.title.trim() === '') form.title = shared.title;
    else form.context = lines(form.context, shared.title);
    form.context = lines(form.context, shared.context);
    form.fromShare = true;
  }

  /** Empty the form, the previews of its files given back, and the kept draft with it. */
  discardForm(): void {
    for (const file of this.form.files) if (typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(file.url);
    this.form = emptyForm();
    this.fileProblem = null;
    // In the same line as the keeps: a keep on its way is not written after the draft was taken away.
    this.keeping = this.keeping.then(() => this.forgetKeptForm()).catch(() => {});
  }

  private async forgetKeptForm(): Promise<void> {
    await this.deps.draftStore?.clear();
    await this.deps.draftFiles?.clear();
  }

  private keeping: Promise<void> = Promise.resolve();

  /** Settles when every keep and forget asked for so far is done (tests, and before the page is torn down). */
  get kept(): Promise<void> {
    return this.keeping;
  }

  /**
   * Keep the form so that it outlives an end of the app (Android ends a page in the background): its text and its
   * files. One keep after the other; an empty form keeps nothing.
   */
  keepForm(): Promise<void> {
    this.keeping = this.keeping.then(() => this.keepFormNow()).catch(() => {});
    return this.keeping;
  }

  private async keepFormNow(): Promise<void> {
    const store = this.deps.draftStore;
    const files = this.deps.draftFiles;
    if (!store || !files) return;
    const form = this.form;
    if (!formHolds(form)) {
      await store.clear();
      await files.clear();
      return;
    }
    for (const file of form.files) {
      if (file.key) continue;
      const key = this.deps.newId();
      await files.put(key, file.blob);
      file.key = key;
    }
    const named = new Set(form.files.map((f) => f.key));
    for (const key of await files.keys()) if (!named.has(key)) await files.delete(key);
    await store.save({
      area: form.area,
      title: form.title,
      context: form.context,
      fromShare: form.fromShare,
      files: form.files.flatMap((f) => (f.key ? [{ key: f.key, kind: f.kind }] : [])),
    });
  }

  /** The draft kept at the last end of the app, back in the form (a share of this start laid over it). */
  private async restoreForm(): Promise<void> {
    const store = this.deps.draftStore;
    const files = this.deps.draftFiles;
    if (!store || !files) return;
    let kept: KeptDraft | null = null;
    try {
      kept = restoreDraft(await store.load());
    } catch {
      kept = null;
    }
    if (!kept) return;
    const picked: CaptureForm['files'] = [];
    for (const [i, f] of kept.files.entries()) {
      const blob = await files.get(f.key).catch(() => null);
      if (blob) picked.push({ id: i + 1, blob, kind: f.kind, url: URL.createObjectURL(blob), key: f.key });
    }
    this.form = { area: kept.area, title: kept.title, context: kept.context, fromShare: kept.fromShare, files: picked };
    if (this.shared) this.applyShare(this.shared);
  }

  /** What the browser says about notices of this page (no question asked). */
  private async readPush(): Promise<void> {
    const push = this.deps.push;
    if (!push?.supported()) {
      this.pushState = 'unsupported';
      return;
    }
    if (push.permission() === 'denied') {
      this.pushState = 'denied';
      return;
    }
    try {
      // The start does not wait long on the browser: unanswered, notices count as off.
      const late = new Promise<boolean>((resolve) => setTimeout(() => resolve(false), PUSH_READ_MS));
      this.pushState = (await Promise.race([push.subscribed(), late])) ? 'on' : 'off';
    } catch {
      this.pushState = 'off';
    }
  }

  /**
   * Turn notices on: the browser asks for the permission now (on the button, never at the start), then the hub keeps
   * the subscription for reminders and decisions. Needs the hub: the key is the hub's.
   */
  async enablePush(): Promise<void> {
    const push = this.deps.push;
    if (!push?.supported()) return;
    if (!this.source || this.connection !== 'live') {
      this.notice = { key: 'push.offline', tone: 'info' };
      return;
    }
    this.busy = true;
    try {
      const key = await this.source.pushKey();
      const sub = await push.subscribe(key);
      if (!sub) {
        this.pushState = push.permission() === 'denied' ? 'denied' : 'off';
        this.notice = { key: 'push.refused', tone: 'error' };
        return;
      }
      try {
        await this.source.pushSubscribe({ ...sub, kinds: [...PUSH_KINDS] });
      } catch (error) {
        // The hub did not keep it: no subscription of the browser is left behind that nobody sends to.
        await push.unsubscribe().catch(() => {});
        throw error;
      }
      this.pushState = 'on';
      this.notice = { key: 'push.on', tone: 'info' };
    } catch (error) {
      if (error instanceof HubRefused && (error.status === 404 || error.status === 403)) {
        this.notice = { key: 'push.hub_none', tone: 'error' };
      } else {
        this.failed(error);
      }
    } finally {
      this.busy = false;
    }
  }

  /**
   * Turn notices off: the browser lets go of its subscription (a push service then tells the hub it is gone), and the
   * hub forgets it at once when it can be reached.
   */
  async disablePush(say = true): Promise<void> {
    const push = this.deps.push;
    if (!push) return;
    try {
      await push.unsubscribe();
    } catch {
      // Nothing to let go of.
    }
    this.pushState = push.permission() === 'denied' ? 'denied' : 'off';
    if (this.source && this.connection === 'live') {
      try {
        await this.source.pushUnsubscribe();
      } catch {
        // The browser's subscription is gone: the hub forgets it on the next notice (the push service says 410).
      }
    }
    if (say) this.notice = { key: 'push.off', tone: 'info' };
  }

  /** The kinds were told to the hub in this run of the page (once: the subscription of the browser stays the same). */
  private pushKindsTold = false;

  /**
   * Notices that are on keep the kinds of this page: a subscription made before a kind was added (the meetings) is
   * told to the hub again with all of them, once per run of the page, without asking anything (the permission is
   * there). A hub that does not take it leaves the notices as they were.
   */
  private async renewPush(source: DataSource): Promise<void> {
    const push = this.deps.push;
    if (this.pushKindsTold || this.pushState !== 'on' || !push?.current) return;
    this.pushKindsTold = true;
    try {
      const sub = await push.current();
      if (sub) await source.pushSubscribe({ ...sub, kinds: [...PUSH_KINDS] });
    } catch (error) {
      if (error instanceof Unpaired) throw error;
    }
  }

  /** A shortcut of the app icon: the form, the meetings of today, or Today with what is next. Not before the phone is paired. */
  async openShortcut(to: Shortcut): Promise<void> {
    if (this.screen === 'pair') return;
    if (to === 'day') await this.openMeetingDay(this.day);
    else this.screen = to === 'new' ? 'capture' : 'today';
  }

  /** A tapped notice opens its task; a task that is no longer in the list is said, not guessed. */
  async openById(id: string): Promise<void> {
    const brief = this.view?.tasks.find((t) => t.id === id);
    if (!brief) {
      this.notice = { key: 'push.task_gone', tone: 'info' };
      return;
    }
    await this.openTask(brief);
  }

  now(): Date {
    return this.deps.now();
  }

  /** The phone's day, against which a `due:` or `remind:` day has come or not. */
  get day(): string {
    return localDay(this.deps.now());
  }

  get paired(): boolean {
    return this.deps.fake || this.token !== null;
  }
}
