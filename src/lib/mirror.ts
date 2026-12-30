// The way "Mirror" at work: a source of the page that reads the document the PC left (`mirrorDoc.ts`) and leaves the
// writes of the queue as wishes, and what the page does with it (use it, leave it, send, ask). Loaded only where the
// page has such a way (`mirrorWay.ts`), so the start of the page carries none of it.
//
// Nothing counts as done because it was sent (MOB-07): a write left as a wish is `sent`, and only the PC's result ends
// it. A wish that could not be left stays waiting; leaving it again is safe, the PC carries out each id once.

import type { App } from './app.svelte';
import { chooseLang } from './i18n';
import { mirrorDoc, pcState, wishResult, type MirrorDoc, type WishResult } from './mirrorDoc';
import { mirrorTexts, type MirrorTextKey } from './mirrorTexts';
import type { MirrorWay } from './mirrorWay';
import { contactDetail, contactList, ExportClassError, learnSteps, meetingDetail, meetingList, pathDetail, pathList, pathMapData, taskDetail } from './parse';
import type { Pending, QueueOp } from './queue';
import { HubRefused, Unreachable, type DataSource } from './source';
import { freshAt } from './storage';
import type { ContactBrief, ContactDetail, HubHello, LearnStep, MeetingBrief, MeetingDetail, Op, OpOutcome, PathBrief, PathDetail, PathMapData, TaskDetail, VaultView } from './types';

/** `on`: in use, asks before it sends; `always`: in use, sends at once; anything else: not in use. */
const PREF = 'tasks-mobile.mirror';

/** The writes the mirror takes. Finishing needs the engine's preview, the lists and the work time the hub itself. */
const TAKEN: ReadonlySet<QueueOp['op']> = new Set(['new', 'answer', 'set', 'node_set', 'meeting_capture', 'meeting_attend', 'contact_new', 'contact_set']);

/** The code of a refusal the page made itself: its words are for the person, no hub said them. */
export const MIRROR_CODE = 'mirror';

const words = (key: MirrorTextKey, params?: Record<string, string | number>): string =>
  mirrorTexts(chooseLang(typeof navigator === 'undefined' ? [] : navigator.languages))(key, params);

function refusal(key: MirrorTextKey, status = 404): HubRefused {
  return new HubRefused(status, MIRROR_CODE, words(key));
}
const none = (key: MirrorTextKey = 'missing.part'): Promise<never> => Promise.reject(refusal(key));
const needsPc = (): Promise<never> => Promise.reject(refusal('needs_pc', 403));

export class MirrorSource implements DataSource {
  readonly kind = 'mirror';
  private doc: MirrorDoc | null = null;

  constructor(
    private readonly way: MirrorWay,
    private readonly app: App,
  ) {}

  /** When the PC wrote what this source gives. */
  get asOf(): string | undefined {
    return this.doc?.at;
  }

  /** What the PC answered to the wishes, then its newest document; both are the state of now, like a hub's answer. */
  async hello(): Promise<HubHello> {
    // The answers first: a document read after them is at least as new. They count also when the document does not.
    const answers = await this.answers();
    let failed: unknown = null;
    try {
      this.doc = this.checked(await this.way.read());
    } catch (error) {
      failed = error;
    }
    for (const answer of answers) await this.settle(answer);
    if (failed !== null) throw failed;
    return { version: '', engineReady: true, engineProblem: null, capabilities: this.doc?.one('paths') ? ['paths'] : [] };
  }

  private checked(text: string): MirrorDoc {
    let doc: MirrorDoc;
    try {
      doc = mirrorDoc(text);
    } catch (error) {
      throw refusal(error instanceof ExportClassError ? 'read.classes' : 'read.shape', 403);
    }
    const now = this.app.now();
    // Old is no fault (the PC may be off for weeks) and is said in the status bar; later than now is a wrong clock.
    if (Date.parse(doc.at) > now.getTime() && !freshAt(Date.parse(doc.at), now)) throw refusal('read.future', 403);
    return doc;
  }

  private async answers(): Promise<WishResult[]> {
    const asked = new Set(this.app.queue.items.filter((i) => i.state === 'sent').map((i) => i.clientOpId));
    if (asked.size === 0) return [];
    const texts = await this.way.results([...asked]);
    return texts.flatMap((text) => wishResult(text, asked) ?? []);
  }

  private async settle(result: WishResult): Promise<void> {
    const { app } = this;
    const item = app.queue.items.find((i) => i.clientOpId === result.id);
    if (!item) return;
    if (app.notice?.params?.['wish'] === item.clientOpId) app.notice = null;
    if (result.outcome === 'applied') {
      await app.queue.answered(item.clientOpId, { kind: 'done' });
      return;
    }
    // Before the queue changes: a refused write gets another id there, and a notice that follows the old one would take
    // it for done.
    if (app.notice?.op === item.clientOpId) app.notice = { key: 'capture.not_taken', params: app.notice.params, tone: 'error' };
    const current = result.outcome === 'conflict' ? pcState(item.op, result.current, this.doc) : null;
    await app.queue.answered(
      item.clientOpId,
      result.outcome === 'conflict'
        ? { kind: 'conflict', message: result.message, ...(current ? { current } : {}) }
        : { kind: 'refused', code: result.code, message: result.message },
    );
  }

  private get read(): MirrorDoc {
    if (!this.doc) throw new Unreachable();
    return this.doc;
  }

  async vault(): Promise<VaultView> {
    return this.read.view;
  }

  async task(id: string): Promise<TaskDetail> {
    const doc = this.read.of('task', id);
    return doc ? taskDetail(doc, this.read.classes) : none('missing');
  }

  async paths(): Promise<{ paths: PathBrief[]; partial: boolean }> {
    const doc = this.read.one('paths');
    return doc ? pathList(doc, this.read.classes) : none();
  }

  async pathMap(_includeDone: boolean): Promise<PathMapData> {
    const doc = this.read.one('paths');
    return doc ? pathMapData(doc, this.read.classes) : none();
  }

  async path(id: string): Promise<PathDetail> {
    const doc = this.read.of('path', id);
    return doc ? pathDetail(doc, this.read.classes) : none('missing');
  }

  async learnNext(): Promise<{ steps: LearnStep[]; partial: boolean }> {
    const doc = this.read.one('learn_next');
    return doc ? learnSteps(doc, this.read.classes) : none();
  }

  /** The meetings of the window asked; `partial` when the mirror holds a smaller one than that. */
  async meetings(since: string, until: string): Promise<{ meetings: MeetingBrief[]; partial: boolean }> {
    const doc = this.read.one('meetings');
    if (!doc) return none();
    const all = meetingList(doc, this.read.classes);
    const from = doc['since'];
    const to = doc['until'];
    return {
      meetings: all.meetings.filter((m) => (m.startsAt ?? m.date).slice(0, 10) <= until && (m.endsAt ?? m.startsAt ?? m.date).slice(0, 10) >= since),
      partial: all.partial || (typeof from === 'string' && from > since) || (typeof to === 'string' && to < until),
    };
  }

  async meeting(id: string): Promise<MeetingDetail> {
    const doc = this.read.of('meeting', id);
    return doc ? meetingDetail(doc, this.read.classes) : none('missing');
  }

  async contacts(): Promise<{ contacts: ContactBrief[]; partial: boolean }> {
    const doc = this.read.one('contacts');
    return doc ? contactList(doc, this.read.classes) : none();
  }

  async contact(id: string): Promise<ContactDetail> {
    const doc = this.read.of('contact', id);
    return doc ? contactDetail(doc, this.read.classes) : none('missing');
  }

  /**
   * Leave one write as a wish. Whatever keeps it from being left (no network, no room, a door that is shut), it stays
   * on the phone and waits: nothing was carried out, and the same id may be left again.
   */
  async write(clientOpId: string, op: Op): Promise<OpOutcome> {
    const item = this.app.queue.items.find((i) => i.clientOpId === clientOpId);
    const files = item?.op.op === 'new' && (item.op.files?.length ?? 0) > 0;
    if (files || !TAKEN.has(op.op)) throw refusal(files ? 'needs_pc.files' : 'needs_pc', 403);
    try {
      await this.way.leave({ id: clientOpId, op, at: item?.queuedAt ?? this.app.now().toISOString() });
    } catch (error) {
      throw new Unreachable(error);
    }
    return { ok: true, id: null, sent: true };
  }

  // What only the hub has.
  level = (): Promise<never> => needsPc();
  milestone = (): Promise<never> => none();
  learnHistory = (): Promise<never> => none();
  lists = (): Promise<never> => none();
  list = (): Promise<never> => Promise.reject(refusal('needs_pc', 403));
  finished = (): Promise<never> => none();
  reports = (): Promise<never> => none();
  workOrder = (): Promise<never> => needsPc();
  decisions = (): Promise<never> => none();
  worktime = (): Promise<never> => needsPc();
  released = (): Promise<never> => needsPc();
  reorder = (): Promise<never> => needsPc();
  questions = (): Promise<never> => none();
  answerQuestion = (): Promise<never> => needsPc();
  donePreview = (): Promise<never> => needsPc();
  upload = (): Promise<never> => Promise.reject(refusal('needs_pc.files', 403));
  testingRun = (): Promise<never> => needsPc();
  testingStart = (): Promise<never> => needsPc();
  pushKey = (): Promise<never> => needsPc();
  pushSubscribe = (): Promise<never> => needsPc();
  testingSheets = async (): Promise<null> => null;
  codePlaces = async (): Promise<never[]> => [];
  pushUnsubscribe = async (): Promise<void> => {};
  signOut = async (): Promise<void> => {};
}

/** At the start: the way as it was in use before. */
export function resumeMirror(app: App): void {
  const kept = app.prefs?.get(PREF);
  if (!app.mirrorWay || (kept !== 'on' && kept !== 'always')) return;
  app.mirror = { always: kept === 'always' };
  app.switchSource(new MirrorSource(app.mirrorWay, app));
}

/** What was read live of another source is not of this one. */
function clearRead(app: App): void {
  app.detail = app.opened = app.preview = null;
  app.meetings = app.dayMeetings = app.openedMeeting = app.meetingView = null;
  app.contacts = app.openedContact = app.contactView = app.editingContact = null;
  app.contactsRefused = app.learnNoSteps = app.learnNoSeries = app.briefOffered = false;
  app.paths = app.openedPath = app.pathView = app.pathMap = app.learnSteps = app.learnSeries = null;
  app.lists = app.listView = app.decisionCount = null;
  app.listsKept = false;
  app.sheets = app.sheetsProblem = app.codePlaces = app.testing = null;
  app.fromFile = false;
  app.sendAsk = app.notice = null;
}

/**
 * Use the mirror from now on. The first reading decides: only once its document was read and checked does the page
 * leave the way it was on. `null`: in use, or the person went back; else the words of what went wrong, for the card.
 */
export async function useMirror(app: App): Promise<string | null> {
  const way = app.mirrorWay;
  if (!way) return null;
  const source = new MirrorSource(way, app);
  try {
    if (!(await way.setUp())) return null;
    await source.hello();
  } catch (error) {
    if (error instanceof Unreachable) return words('read.unreached');
    return error instanceof Error ? error.message : String(error);
  }
  app.mirror = { always: false };
  app.prefs?.set(PREF, 'on');
  app.switchSource(source);
  clearRead(app);
  app.screen = 'today';
  await app.refresh();
  return null;
}

/** Back to the PC: the hub of this phone, or the pairing screen where it has none. What waits goes to the hub then. */
export async function leaveMirror(app: App): Promise<void> {
  mirrorOff(app);
  app.switchSource(null);
  clearRead(app);
  await app.enter();
}

/** The way is not in use any more (left, or the phone was paired). */
export function mirrorOff(app: App): void {
  app.mirror = null;
  app.prefs?.set(PREF, '');
}

/** The setting "always send at once"; what waits goes out with it. False: this browser does not keep the choice. */
export async function setAlways(app: App, always: boolean): Promise<boolean> {
  if (!app.mirror) return false;
  app.mirror = { always };
  const value = always ? 'always' : 'on';
  app.prefs?.set(PREF, value);
  if (always) await sendMirror(app);
  return app.prefs?.get(PREF) === value;
}

/** How many changes are on this phone only. */
export function unsent(pending: readonly Pending[]): number {
  return pending.filter((i) => i.state === 'waiting' || i.state === 'sending').length;
}

/** "Send": what waits is left for the PC. False when something is still on this phone only. */
export async function sendMirror(app: App): Promise<boolean> {
  const source = app.source;
  if (!app.mirror || !source) return false;
  const { stopped } = await app.queue.flush(source);
  const gone = stopped === null && unsent(app.queue.items) === 0;
  if (gone) app.sendAsk = null;
  // "Kept on this phone" is not true any more; the state is in the status bar.
  if (gone && app.notice?.params?.['wish']) app.notice = null;
  // The PC may have answered to what was sent before.
  await app.refresh();
  return gone;
}

/** Whether the mirror takes this write; if not, the person is told why, and nothing is queued. */
export function takes(app: App, op: QueueOp['op'], files = 0): boolean {
  if (TAKEN.has(op) && files === 0) return true;
  app.notice = { key: 'error.say', params: { text: words(files > 0 ? 'needs_pc.files' : 'needs_pc') }, tone: 'info' };
  return false;
}

/** A write was queued: sent at once if the person chose so, else kept, with the question after something new. */
export async function queued(app: App, item: Pending): Promise<void> {
  const id = 'id' in item.op ? item.op.id : null;
  const before = item.op.op !== 'meeting_capture' && item.op.op !== 'meeting_attend' && app.queue.items.some((i) => i !== item && i.clientOpId !== item.clientOpId && 'id' in i.op && i.op.id === id && (i.state === 'waiting' || i.state === 'sending' || i.state === 'sent'));
  if (app.mirror?.always) await sendMirror(app);
  else if (item.op.op === 'new' || item.op.op === 'contact_new') askToSend(app);
  const now = app.queue.items.find((i) => i.clientOpId === item.clientOpId);
  // Answered already, or not taken: that is said where every such write is.
  if (now?.state !== 'waiting' && now?.state !== 'sent') return;
  const text = words(now.state === 'sent' ? 'said.sent' : 'said.kept', { label: item.label });
  app.notice = { key: 'error.say', params: { text: before ? `${text} ${words('said.twice')}` : text, wish: item.clientOpId }, tone: 'info' };
}

/** "Saved. Send now?" after something new was made: only with a network, else the changes just stay counted. */
function askToSend(app: App): void {
  let online = false;
  try {
    online = app.mirrorWay?.online() === true;
  } catch {
    // The way cannot say: no question.
  }
  app.sendAsk = online ? unsent(app.queue.items) : null;
}

/** The phone is disconnected: what the way keeps goes with the rest. False when it could not be deleted. */
export async function forgetMirror(app: App): Promise<boolean> {
  mirrorOff(app);
  try {
    await app.mirrorWay?.forget();
    return true;
  } catch {
    return false;
  }
}
