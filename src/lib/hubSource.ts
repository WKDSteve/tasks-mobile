// The hub of tasks-desktop as the data source. The transport (the bearer token, no cookie, no cache, no referrer) is
// the kit's `HubClient`; this file maps the routes and turns every failure into one of the errors of `source.ts`.

import type { QuestionOp } from './questions';
import type { ReorderOp } from './reorder';
import { HubClient } from 'appkit-ui/client';
import { areaClasses, codePlaces, contactDetail, contactList, listDetail, listList, deviceLevel, donePreview, hubHello, learnSeries, learnSteps, meetingDetail, meetingList, milestoneDetail, OP_ERROR_CODES, opOutcome, pathDetail, pathList, pathMapData, taskDetail, testingRun, testingSheets, vaultView } from './parse';
import { pushKey, type PushSubscriptionBody } from './push';
import type { Right } from './rights';
import { AnswerLost, HubRefused, Unpaired, Unreachable, type DataSource } from './source';
import type { CodePlace, ConfirmRequest, ContactBrief, ContactDetail, DataClass, ListBrief, ListDetail, DonePreview, HubHello, LearnSeries, LearnStep, MeetingBrief, MeetingDetail, MilestoneDetail, Op, OpErrorCode, OpOutcome, PathBrief, PathDetail, PathMapData, TaskDetail, TestingRun, UploadKind, VaultView } from './types';

/** How long a read may take before the page calls the hub unreachable (MSEC-08). */
export const READ_TIMEOUT_MS = 15_000;
/** How long a write may take; after that its fate is unknown (`AnswerLost`). */
export const WRITE_TIMEOUT_MS = 30_000;
/** How long the calendars of other programs may take: the hub asks their links first, for up to 50 s. */
export const CALENDAR_TIMEOUT_MS = 60_000;
/** How long a file may take on its way (a voice note over a slow tunnel); after that its fate is unknown. */
export const UPLOAD_TIMEOUT_MS = 120_000;
/** How many alternatives the page asks `next` for (the hub allows 0 to 10). */
export const NEXT_ASKED = 10;
/** The contacts of one page asked of the hub. */
export const CONTACT_PAGE_SIZE = 100;
/** The pages of contacts read at most (as the list of the desktop page, `CONTACT_PAGES`); `partial` says if more is left. */
export const CONTACT_PAGES = 10;
/** The entries of one list asked of the hub (it sends one page; `partial` says if more is left). */
export const LIST_ENTRIES_ASKED = 200;

/** An id in a query: its `/` stays plain, the hub refuses an escaped one (`400 bad_query`). */
export function idParam(id: string): string {
  return encodeURIComponent(id).replace(/%2F/gi, '/');
}

/** The engine's refusal in the hub's error body, or `null` when the body is the hub's own (`bad_request`, ...). */
async function engineVerdict(response: Response): Promise<OpOutcome | null> {
  let doc: unknown;
  try {
    doc = await response.clone().json();
  } catch {
    return null;
  }
  if (typeof doc !== 'object' || doc === null) return null;
  const error = (doc as { error?: unknown }).error;
  if (typeof error !== 'object' || error === null) return null;
  const { code, message, retryable } = error as { code?: unknown; message?: unknown; retryable?: unknown };
  if (typeof code !== 'string' || !(OP_ERROR_CODES as readonly string[]).includes(code)) return null;
  return {
    ok: false,
    code: code as OpErrorCode,
    message: typeof message === 'string' ? message.slice(0, 500) : '',
    retryable: retryable === true,
  };
}

export class HubSource implements DataSource {
  readonly kind = 'hub' as const;
  private readonly client: HubClient;
  /** The classes of the areas, from the last `vault()`; a task of an area not in it is not shown. */
  private classes = new Map<string, DataClass>();

  constructor(fetchFn: typeof fetch, token: string, base = '') {
    this.client = new HubClient(fetchFn, '/api/tasks', base);
    this.client.setToken(token);
  }

  private async read(path: string, limit = READ_TIMEOUT_MS): Promise<unknown> {
    let response: Response;
    try {
      response = await this.client.request(path, { signal: AbortSignal.timeout(limit) });
    } catch (error) {
      throw new Unreachable(error);
    }
    return this.body(response);
  }

  protected async body(response: Response): Promise<unknown> {
    if (response.status === 401) throw new Unpaired();
    if (!response.ok) {
      let code = 'http_error';
      let message = `HTTP ${response.status}`;
      try {
        const doc = (await response.json()) as { error?: { code?: unknown; message?: unknown } };
        if (typeof doc.error?.code === 'string') code = doc.error.code;
        if (typeof doc.error?.message === 'string') message = doc.error.message.slice(0, 500);
      } catch {
        // not the hub's JSON: keep the status
      }
      throw new HubRefused(response.status, code, message);
    }
    return response.json();
  }

  async hello(): Promise<HubHello> {
    return hubHello(await this.read('/api/tasks/hello'));
  }

  private briefOffered = false;

  async level(): Promise<Right> {
    const doc = await this.read('/api/tasks/device');
    this.briefOffered = typeof doc === 'object' && doc !== null && 'brief' in doc && doc.brief === true;
    return deviceLevel(doc);
  }

  offersBrief(): boolean {
    return this.briefOffered;
  }

  brief(since: number, until: number): Promise<unknown> {
    return this.read(`/api/tasks/brief?since=${Math.floor(since)}&until=${Math.ceil(until)}`);
  }

  async vault(): Promise<VaultView> {
    // The classes first: the snapshot is cut by them, and without them nothing is shown (fail closed).
    this.classes = areaClasses(await this.read('/api/tasks/areas'));
    const snapshot = await this.read('/api/tasks/snapshot');
    // More picks than are shown: those of hidden areas are dropped on the page (`nextPicks`).
    const next = await this.read(`/api/tasks/next?n=${NEXT_ASKED}`);
    return vaultView(snapshot, this.classes, next);
  }

  async task(id: string): Promise<TaskDetail> {
    if (this.classes.size === 0) this.classes = areaClasses(await this.read('/api/tasks/areas'));
    return taskDetail(await this.read(`/api/tasks/task?id=${idParam(id)}`), this.classes);
  }

  async paths(): Promise<{ paths: PathBrief[]; partial: boolean }> {
    if (this.classes.size === 0) this.classes = areaClasses(await this.read('/api/tasks/areas'));
    return pathList(await this.read('/api/tasks/paths'), this.classes);
  }

  async milestone(id: string): Promise<MilestoneDetail> {
    if (this.classes.size === 0) this.classes = areaClasses(await this.read('/api/tasks/areas'));
    return milestoneDetail(await this.read(`/api/tasks/milestone?id=${idParam(id)}`), this.classes);
  }

  async pathMap(includeDone: boolean): Promise<PathMapData> {
    if (this.classes.size === 0) this.classes = areaClasses(await this.read('/api/tasks/areas'));
    return pathMapData(await this.read(`/api/tasks/paths${includeDone ? '?include_done=1' : ''}`), this.classes);
  }

  async meetings(since: string, until: string): Promise<{ meetings: MeetingBrief[]; partial: boolean }> {
    if (this.classes.size === 0) this.classes = areaClasses(await this.read('/api/tasks/areas'));
    return meetingList(await this.read(`/api/tasks/meetings?since=${since}&until=${until}&limit=100`), this.classes);
  }

  async meeting(id: string): Promise<MeetingDetail> {
    if (this.classes.size === 0) this.classes = areaClasses(await this.read('/api/tasks/areas'));
    return meetingDetail(await this.read(`/api/tasks/meeting?id=${idParam(id)}`), this.classes);
  }

  async contacts(): Promise<{ contacts: ContactBrief[]; partial: boolean }> {
    if (this.classes.size === 0) this.classes = areaClasses(await this.read('/api/tasks/areas'));
    // The hub pages a phone's contacts after its cut (`next_offset`); every page walks the engine from the start, so
    // the `partial` of the last page read says whether more is left (or files could not be read) for all of them.
    // A contact written between two pages shifts the next one: the same contact may come twice, and the list is keyed
    // by id. The first of an id is kept (a Map keeps the order of its first insert).
    const byId = new Map<unknown, unknown>();
    type Page = { items?: unknown; next_offset?: unknown } | null;
    let last: Page = null;
    let offset: number | null = 0;
    for (let page = 0; page < CONTACT_PAGES && offset !== null; page += 1) {
      const doc = (await this.read(`/api/tasks/contacts?limit=${CONTACT_PAGE_SIZE}&offset=${offset}`)) as Page;
      if (!doc) break;
      last = doc;
      for (const item of Array.isArray(doc.items) ? doc.items : []) {
        const id = (item as { id?: unknown } | null)?.id;
        if (!byId.has(id)) byId.set(id, item);
      }
      const next = doc.next_offset;
      offset = typeof next === 'number' && Number.isSafeInteger(next) && next > offset ? next : null;
    }
    // A page that is no document (null on the first) is refused by `contactList`.
    return contactList(last && { ...last, items: [...byId.values()] }, this.classes);
  }

  async contact(id: string): Promise<ContactDetail> {
    if (this.classes.size === 0) this.classes = areaClasses(await this.read('/api/tasks/areas'));
    return contactDetail(await this.read(`/api/tasks/contact?id=${idParam(id)}`), this.classes);
  }

  async lists(): Promise<{ lists: ListBrief[] }> {
    return listList(await this.read('/api/tasks/checklists'));
  }

  async list(id: string): Promise<ListDetail> {
    return listDetail(await this.read(`/api/tasks/checklist?id=${idParam(id)}&state=all&limit=${LIST_ENTRIES_ASKED}`));
  }

  async path(id: string): Promise<PathDetail> {
    if (this.classes.size === 0) this.classes = areaClasses(await this.read('/api/tasks/areas'));
    return pathDetail(await this.read(`/api/tasks/path?id=${idParam(id)}`), this.classes);
  }

  async learnNext(): Promise<{ steps: LearnStep[]; partial: boolean }> {
    if (this.classes.size === 0) this.classes = areaClasses(await this.read('/api/tasks/areas'));
    return learnSteps(await this.read('/api/tasks/learn_next?n=1'), this.classes);
  }

  async learnHistory(since: string, until: string): Promise<LearnSeries> {
    const days = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '');
    return learnSeries(await this.read(`/api/tasks/learn_history?since=${days(since)}&until=${days(until)}&step=day`));
  }

  finished(query: string): Promise<unknown> {
    return this.read(`/api/tasks/finished?${query}`);
  }

  reports(id?: string): Promise<unknown> {
    return this.read(id === undefined ? '/api/tasks/reports' : `/api/tasks/report?id=${idParam(id)}`);
  }

  /** What `fetch` throws goes on as it is: the player says of every failure that is no answer the same. */
  async recording(query: string, init: RequestInit): Promise<Response> {
    const response = await this.client.request(`/api/tasks/${query}`, init);
    if (response.status === 401) throw new Unpaired();
    return response;
  }

  decisions(): Promise<unknown> {
    return this.read('/api/tasks/decisions');
  }

  worktime(date: string): Promise<unknown> {
    return this.read(`/api/tasks/worktime?date=${encodeURIComponent(date)}`);
  }

  released(query: string): Promise<unknown> {
    return this.read(`/api/tasks/calendar_released?${query}`, CALENDAR_TIMEOUT_MS);
  }

  workOrder(area: string, variant: string): Promise<unknown> {
    return this.read(`/api/tasks/work_order?area=${encodeURIComponent(area)}&variant=${encodeURIComponent(variant)}`);
  }

  /** Known before anything is asked: this request cannot leave the phone now. */
  protected cannotLeave(): boolean {
    return typeof navigator !== 'undefined' && navigator.onLine === false;
  }

  /**
   * A request that changes something (MOB-07). It may wait and be sent again only when it was never asked for: once it
   * was, `fetch` cannot tell a request that never left from one whose answer was lost, also when the phone says it is
   * offline by then, and the hub does not tell two posts of one write apart.
   */
  private async send(path: string, init: RequestInit): Promise<Response> {
    if (this.cannotLeave()) throw new Unreachable();
    try {
      return await this.client.request(path, init);
    } catch (error) {
      throw new AnswerLost(error);
    }
  }

  async write(clientOpId: string, op: Op): Promise<OpOutcome> {
    const response = await this.send('/api/tasks/ops', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_op_id: clientOpId, ops: [op] }),
      signal: AbortSignal.timeout(WRITE_TIMEOUT_MS),
    });
    // The engine's refusal of the whole request comes as `{error: {code, message, retryable}}` with 400/403/404/409
    // (`tasks-hub/src/server/answer.rs`); that is its verdict on the write, not a failure of the hub.
    if ([400, 403, 404, 409].includes(response.status)) {
      const verdict = await engineVerdict(response);
      if (verdict) return verdict;
    }
    return opOutcome(await this.body(response));
  }

  reorder(clientOpId: string, op: ReorderOp, dryRun: boolean): Promise<unknown> {
    return this.sendOp(clientOpId, op, dryRun);
  }

  questions(path?: string): Promise<unknown> {
    return this.read(`/api/tasks/learn_questions?all=1${path === undefined ? '' : `&path=${idParam(path)}`}`);
  }

  answerQuestion(clientOpId: string, op: QuestionOp): Promise<unknown> {
    return this.sendOp(clientOpId, op, false);
  }

  /** An operation sent at once whose answer its view reads; a refusal of the engine comes as such an answer. */
  private async sendOp(clientOpId: string, op: ReorderOp | QuestionOp, dryRun: boolean): Promise<unknown> {
    const response = await this.send('/api/tasks/ops', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_op_id: clientOpId, ...(dryRun ? { dry_run: true } : {}), ops: [op] }),
      signal: AbortSignal.timeout(WRITE_TIMEOUT_MS),
    });
    if ([400, 404, 409].includes(response.status)) {
      const verdict = await engineVerdict(response);
      if (verdict && !verdict.ok) return { ok: false, results: [{ ok: false, error: { code: verdict.code } }] };
    }
    return this.body(response);
  }

  async upload(id: string, file: Blob, name: string, kind?: UploadKind): Promise<OpOutcome> {
    // `exact=1`: a name the task has already is `exists`, not a second file with a counter (a file sent again after its
    // answer was lost arrives once); the desktop page keeps the counter.
    // `kind`: the folder of a photo or a voice note of a meeting (`assets/images`, `assets/audio`).
    const folder = kind ? `&kind=${kind}` : '';
    const response = await this.send(`/api/tasks/upload?id=${idParam(id)}&exact=1${folder}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream', 'X-Upload-Name': encodeURIComponent(name) },
      body: file,
      signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
    });
    // The engine's verdict on the attach comes as a result (200) or as its refusal in the hub's error body.
    if ([400, 403, 404, 409].includes(response.status)) {
      const verdict = await engineVerdict(response);
      if (verdict) return verdict;
    }
    return opOutcome(await this.body(response));
  }

  async pushKey(): Promise<string> {
    return pushKey(await this.read('/api/push/key'));
  }

  /**
   * A small POST whose answer says nothing but that it was taken. A change of the subscription is said again on the next
   * turn-on; a lost answer is a failure the page says.
   */
  private async post(path: string, body: unknown): Promise<void> {
    let response: Response;
    try {
      response = await this.client.request(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(READ_TIMEOUT_MS),
      });
    } catch (error) {
      throw new Unreachable(error);
    }
    await this.body(response);
  }

  pushSubscribe(body: PushSubscriptionBody): Promise<void> {
    return this.post('/api/push/subscribe', body);
  }

  pushUnsubscribe(): Promise<void> {
    return this.post('/api/push/unsubscribe', {});
  }

  signOut(): Promise<void> {
    return this.post('/api/session/logout', {});
  }

  async testingSheets(id: string): Promise<string[] | null> {
    return testingSheets(await this.read(`/api/tasks/testing_sheets?id=${idParam(id)}`), id);
  }

  async codePlaces(id: string): Promise<CodePlace[]> {
    return codePlaces(await this.read(`/api/tasks/code?id=${idParam(id)}`), id);
  }

  async testingRun(): Promise<TestingRun> {
    return testingRun(await this.read('/api/tasks/testing_run'));
  }

  async testingStart(id: string, confirm: ConfirmRequest): Promise<TestingRun> {
    const path = '/api/tasks/testing_start';
    // The very bytes that are sent are the bytes that are signed.
    const body = JSON.stringify({ id });
    const header = await confirm('POST', path, body);
    const response = await this.send(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Device-Confirm': header },
      body,
      signal: AbortSignal.timeout(WRITE_TIMEOUT_MS),
    });
    return testingRun(await this.body(response));
  }

  async donePreview(id: string): Promise<DonePreview> {
    return donePreview(await this.read(`/api/tasks/done_preview?id=${idParam(id)}`));
  }
}
