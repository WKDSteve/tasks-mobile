// A synthetic vault in memory, behind the same interface as the hub (MTST-02). It is in the page only in the build
// `--mode fake` (browser tests, working on the page without a hub), never in the build a phone gets. It answers with
// raw documents of the hub's shape, which go through the same checks as the hub's (`parse.ts`), and it holds a
// hostile corpus (MTST-04): hidden characters, a link with a script scheme, an overlong title, an area that must
// stay on the PC, a task that claims a foreign area.
//
// The names are neutral (APP-01): nothing here is a real area or a real task.

import type { QuestionOp } from './questions';
import type { ReorderOp } from './reorder';
import { areaClasses, codePlaces, contactDetail, contactList, isEntryId, listDetail, listList, deviceLevel, donePreview, hubHello, learnSeries, learnSteps, meetingDetail, meetingList, milestoneDetail, testingRun, testingSheets, opOutcome, pathDetail, pathList, pathMapData, taskDetail, vaultView } from './parse';
import { AnswerLost, HubRefused, Unpaired, Unreachable, type DataSource } from './source';
import { hasBlock, needsResult } from './exercise';
import { isRemindDay, isRemindTime, type RemindPatch } from './remind';
import type { PushSubscriptionBody } from './push';
import type { Right } from './rights';
import type { CodePlace, ConfirmRequest, ContactBrief, ContactDetail, ContactFields, DataClass, DonePreview, ListBrief, ListDetail, HubHello, LearnSeries, LearnStep, MeetingBrief, MeetingDetail, MilestoneDetail, Op, OpOutcome, PathBrief, PathDetail, PathMapData, TaskDetail, TestingRun, UploadKind, VaultView } from './types';

interface FakeTask {
  id: string;
  area: string;
  title: string;
  status: string;
  prio?: number;
  due?: string;
  /** The reminder: its day and its time of day, as the engine writes them. */
  remind?: string;
  remindAt?: string;
  /** The days made, changed and started (the task calendar); `doneOn`: the day it was finished here. */
  created?: string;
  updated?: string;
  start?: string;
  doneOn?: string;
  /** A routine: one interval or a ladder (`1w,4w,12w`), its round, and what it waits for (no `due` yet). */
  repeat?: string;
  repeatStep?: number;
  repeatAfter?: string;
  /** The other plans it plays into (`touches`), as the engine writes them. */
  touches?: string[];
  /** The tags, as the engine writes them (`needs-live-test`: an acceptance list). */
  tags?: string[];
  body: string;
  etag: number;
  questions?: { key: string; title: string; options: { text: string; recommended?: boolean }[]; chosen?: number }[];
}

/** What a test can turn on, from the page's global `__fakeHub` (only in the fake build). */
export interface FakeWork {
  id: string;
  area: string;
  date: string;
  start: string;
  end?: string;
  open?: boolean;
  etag: string;
}

export interface FakeControls {
  /** The hub cannot be reached. */
  offline: boolean;
  /** The next write is carried out but its answer is lost. */
  loseNextAnswer: boolean;
  /** Reads of one task wait until `releaseTasks()` (a slow tunnel). */
  holdTasks: boolean;
  releaseTasks(): void;
  /** Change a task as another program would: its version moves on. */
  touch(id: string): void;
  /** The PC finishes the task: a phone may write to it no more. */
  finish(id: string): void;
  /** The PC takes the release of the area back (its class is `private` now). */
  withdraw(area: string): void;
  /** Somebody claims the task, as the hub sends a claim; `null`: given back. The status of the file stays. */
  claim(id: string, claim: Record<string, unknown> | null): void;
  /** The writes the fake received, in order. */
  readonly writes: { clientOpId: string; op: Op }[];
  /** The files the fake took, by task: name, type and size. */
  readonly uploads: { id: string; name: string; type: string; size: number; kind?: UploadKind }[];
  /** The next upload is refused by the hub (a vault that changed while the file was on its way). */
  refuseNextUpload: boolean;
  /** The next upload is attached but its answer is lost. */
  loseNextUploadAnswer: boolean;
  /** A hub from before reminders could be set on a phone: a `set` of a device takes the status only (`not_for_devices`). */
  statusOnlyHub: boolean;
  /** A hub from before a phone could choose the id of a new entry: it refuses `entry_add` with one (`not_for_devices`). */
  noEntryIds: boolean;
  /** Whether the hub takes an own sentence as the answer to a decision (`decision_other`), and those that arrived. */
  decisionOther: boolean;
  /** Whether the hub gives a phone the work time (an older one does not), and the entries of all days, with the private area. */
  worktimeRoute: boolean;
  /** The calendars released to phones; null: a hub without the route. */
  calendars: FakeCalendar[] | null;
  readonly workEntries: FakeWork[];
  readonly ownAnswers: string[];
  /** A hub without the route of a milestone for devices (before the hub gave it): reading one is refused. */
  milestoneRoute: boolean;
  /** A hub from before the competence map reached a phone: its cut of `tasks.paths` drops stage and requirements. */
  requiresCut: boolean;
  /** A hub from before the finished tasks reached a phone: `/api/tasks/finished` answers `not_for_devices`. */
  finishedRoute: boolean;
  /** The next read of the finished tasks meets a session the hub forgot (it restarted): it answers `Unpaired` once. */
  forgetSessionOnFinished: boolean;
  /** The finished tasks say the hub stopped its walk early (`partial: true`, more than 120 engine pages). */
  finishedPartial: boolean;
  /** How many of the next reads of the finished tasks answer `503 busy` (the finished tasks moved between pages). */
  busyOnFinished: number;
  /** The level the PC gave this device (`tasks-hub devices level`); `null`: a hub that does not tell it. */
  deviceLevel: Right | null;
  /** Whether this hub is paired with the testing hub (`tasks-hub testing link`). */
  testingLinked: boolean;
  /** The tasks hub and the testing hub speak no common version: its routes of testing answer `502` with this code. */
  testingProblem: 'testing_app_too_old' | 'testing_hub_too_old' | null;
  /** The runs started, by task, each with the confirmation it carried. */
  readonly testingStarts: { id: string; confirm: string }[];
  /** Whether the hub hands a phone the files a text links to; false: an older one, which names none. */
  linkedFiles: boolean;
  /** The parts of linked files asked for. */
  readonly linkedAsked: string[];
  /** The next parts of a linked file wait until this is false again. */
  linkedHeld: boolean;
  /** The hub gives a phone the questions of the self checks and takes its answers; false: an older one, which refuses both. */
  questionRoute: boolean;
  /** Whether the engine asks single questions (capability `learn_questions`). */
  questionEngine: boolean;
  /** Reading the questions fails with an error of the hub that is no refusal. */
  questionsFail: boolean;
  /** The next answer to a question never reaches the hub, and the phone cannot tell. */
  dropNextAnswer: boolean;
  /** The engine cuts its list of questions after this many (it does after 1000). */
  questionLimit: number;
  /** The answers to questions as they arrived. */
  readonly questionAnswers: QuestionOp[];
}

const HEAD = {
  schema: 1,
  plugin: 'tasks.nvim',
  generated_at: '2026-01-01T00:00:00Z',
  vault: { id: 'fake' },
  engine: { version: '0.0.0-fake', git: 'fake', nvim: 'none' },
};

function initialTasks(): FakeTask[] {
  return [
    {
      id: 'garden/water-the-plants',
      area: 'garden',
      title: 'Water the plants',
      // It plays into a plan of its area and into one of an area that stays on the PC (the page drops that one).
      touches: ['garden/plan-irrigation', 'vault-secret/plan-hidden'],
      status: 'open',
      prio: 2,
      due: '2026-01-10',
      // A reminder with a time of day, far ahead (not due on any day a test runs).
      remind: '2099-06-01',
      remindAt: '09:30',
      created: dayFrom(-2),
      updated: `${dayFrom(0)}T08:15:00Z`,
      start: dayFrom(0),
      body: 'Twice a week.\n\nSee https://example.org/plants and javascript:alert(1) for details.',
      etag: 1,
    },
    {
      id: 'garden/choose-a-fence',
      area: 'garden',
      title: 'Choose a fence',
      status: 'decision',
      // A tag that only starts like the one of an acceptance list: never hidden by the switch.
      tags: ['needs-live-test-ausblenden'],
      prio: 1,
      body: 'Two offers came in.',
      etag: 1,
      questions: [
        {
          key: 'q1',
          title: 'Which material?',
          options: [{ text: 'Wood', recommended: true }, { text: 'Metal' }],
        },
      ],
    },
    {
      id: 'kitchen/fix-the-tap',
      area: 'kitchen',
      title: 'Fix the tap',
      status: 'doing',
      prio: 3,
      created: dayFrom(-2),
      start: dayFrom(1),
      body: 'Washer is worn.',
      etag: 1,
    },
    {
      // A ladder in its second round of three.
      id: 'kitchen/descale-the-kettle',
      area: 'kitchen',
      title: 'Descale the kettle',
      status: 'open',
      due: '2026-03-01',
      repeat: '1w,4w,12w',
      repeatStep: 2,
      // An acceptance list: the switch of the list hides it.
      tags: ['routine', 'needs-live-test'],
      body: '',
      etag: 1,
    },
    {
      // The last round of a ladder: finishing it ends the routine.
      id: 'kitchen/descale-the-boiler',
      area: 'kitchen',
      title: 'Descale the boiler',
      status: 'open',
      due: '2026-03-02',
      repeat: '1w,4w',
      repeatStep: 2,
      body: '',
      etag: 1,
    },
    {
      // A routine that waits for a finish: no due date until `kitchen/fix-the-tap` is finished.
      id: 'kitchen/check-the-seals',
      area: 'kitchen',
      title: 'Check the seals',
      status: 'open',
      repeat: '2w',
      repeatAfter: 'kitchen/fix-the-tap',
      body: '',
      etag: 1,
    },
    {
      // Hidden characters in a title (bidi override, zero width): shown, but made visible (MSEC-05).
      id: 'kitchen/hidden-characters',
      area: 'kitchen',
      title: 'Invoice \u202Etxt.exe\u202C \u200Bcheck',
      status: 'open',
      body: '<img src=x onerror=alert(1)> stays text.',
      etag: 1,
    },
    {
      id: 'kitchen/overlong-title',
      area: 'kitchen',
      title: 'Long '.repeat(400),
      status: 'parked',
      body: '',
      etag: 1,
    },
    {
      // An area of the class that never leaves the PC: neither shown nor kept (MOB-02).
      id: 'vault-secret/must-not-show',
      area: 'vault-secret',
      title: 'SECRET-MARKER must never reach the phone',
      status: 'open',
      created: dayFrom(-2),
      start: dayFrom(0),
      body: 'SECRET-MARKER',
      etag: 1,
    },
    {
      // An area the hub names without a class: hidden too (fail closed).
      id: 'loose/without-class',
      area: 'loose',
      title: 'UNCLASSIFIED-MARKER',
      status: 'open',
      body: '',
      etag: 1,
    },
  ];
}

const CLASSES: Record<string, DataClass | undefined> = {
  garden: 'public',
  kitchen: 'internal',
  'vault-secret': 'private',
  loose: undefined,
};

/** A learning point of the fake vault: `parent` is the index (1-based) of the point above it. */
interface FakePoint {
  key: string;
  label: string;
  parent?: number;
  link?: string;
  /** A relative link of the label: the hub gives it only with the files it hands on. */
  file?: string;
  note?: string;
  state: string;
  reason?: string;
  /** Under `{safety}`: closed only with `ack` (the engine's rule). */
  safety?: true;
}

/** What the fake hub hands on of the files the texts link to, by text (synthetic, with what the hub lists for each). */
const LITERATURE = '../../../../Literatur/02_Programming/Rust/';
const LINKED: Record<string, { link: string; size?: number; github?: string; type?: string; bytes?: string }[]> = {
  'garden/lernpfad-rust': [
    {
      link: `${LITERATURE}The-Rust-Programming-Language_Klabnik-Nichols_2023_2ed.pdf`,
      github: 'https://github.com/example-garden/Literatur/blob/HEAD/02_Programming/Rust/The-Rust-Programming-Language_Klabnik-Nichols_2023_2ed.pdf',
      type: 'application/pdf',
      bytes: `%PDF-1.4\n${'% synthetic\n'.repeat(300)}%%EOF\n`,
    },
    { link: 'assets/states.svg', type: 'image/svg+xml', bytes: '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="40"><rect width="120" height="40" fill="#8ad"/></svg>' },
    { link: `${LITERATURE}Rustlings.pdf`, github: 'https://github.com/example-garden/Literatur/blob/HEAD/02_Programming/Rust/Rustlings.pdf' },
  ],
  'kitchen/fix-the-tap': [
    { link: 'assets/washer.html', type: 'text/html', bytes: '<script>document.title = "ran"</script>' },
    { link: 'assets/lost.pdf' },
    { link: 'assets/film.pdf', size: 900 * 1024 * 1024 },
  ],
};

function listed(id: string): Record<string, unknown> {
  const files = LINKED[id]?.map((f) => ({ link: f.link, ...(f.size !== undefined || f.bytes !== undefined ? { size: f.size ?? f.bytes!.length } : {}), ...(f.github ? { github: f.github } : {}) }));
  return files ? { linked_files: files } : {};
}

interface FakePath {
  id: string;
  area: string;
  title: string;
  etag: number;
  points: FakePoint[];
}

function initialPaths(): FakePath[] {
  return [
    {
      id: 'garden/lernpfad-rust',
      area: 'garden',
      title: 'Rust lernen',
      etag: 1,
      points: [
        { key: 'basics', label: 'Grundlagen', state: 'open' },
        { key: 'book', label: 'The Book lesen', parent: 1, link: 'https://doc.rust-lang.org/book/', note: '## Ziel\n\n- Ownership verstehen\n- `&str` leihen\n\nKapitel 1 bis 4 in [the book](https://doc.rust-lang.org/book/).', state: 'open' },
        { key: 'rustlings', label: 'Rustlings', parent: 1, file: `${LITERATURE}Rustlings.pdf`, state: 'open' },
        { key: 'async', label: 'Async verstehen', state: 'open', safety: true, note: 'Needs `garden/water-the-plants` first, then [Rustlings](#rustlings).\n\n[Klabnik](../../../../Literatur/02_Programming/Rust/The-Rust-Programming-Language_Klabnik-Nichols_2023_2ed.pdf#page=68)\n\n![Zustände](assets/states.svg)\n\n```toml\nedition = "2024"\n```' },
        // An exercise point (LP-21): its block asks for a proof, so the engine learns it only with a result.
        {
          key: 'borrow',
          label: 'Übung: Leihen',
          state: 'open',
          note: '**Aufgabe:** Schreibe eine Funktion, die einen `&str` leiht und **nicht** besitzt.\n**Fertig, wenn:** `cargo test` ist grün.\n**Nachweis:** Link zum Commit.\n**Ergebnis:**',
        },
      ],
    },
  ];
}

interface FakeQuestion {
  path: string;
  title: string;
  pathDone?: boolean;
  key: string;
  text: string;
  answer?: string;
  /** The answer that stands, and how often it was known in a row before that day. */
  answered?: string;
  known?: boolean;
  streak: number;
  before: number;
  due?: string;
}

/** The self checks of the fake vault: two due, two never answered, one of a finished path, and one that stays on the PC. */
function initialQuestions(): FakeQuestion[] {
  const rust = { path: 'garden/lernpfad-rust', title: 'Rust lernen', streak: 0, before: 0 };
  return [
    { ...rust, key: '00000000000000a1', text: 'Was heißt **Ownership**? <img src=x onerror=alert(1)>', answer: 'ANSWER-ONE: Jeder Wert hat genau einen Besitzer.\n\n- `move`\n- `borrow`', answered: dayFrom(-1), known: false, due: dayFrom(0) },
    { ...rust, key: '00000000000000a2', text: 'Wann ist ein `&mut` erlaubt?', answered: dayFrom(-7), known: true, streak: 1, before: 1, due: dayFrom(0) },
    { path: 'kitchen/lernpfad-brot', title: 'Brot backen', key: '00000000000000b1', text: 'Wie lange geht der Teig?', answer: 'ANSWER-BREAD: Bis er doppelt so groß ist.', streak: 0, before: 0 },
    { path: 'kitchen/lernpfad-brot', title: 'Brot backen', key: '00000000000000b2', text: 'Wozu dient das Salz?', answer: 'Geschmack und Struktur.', streak: 0, before: 0 },
    { path: 'garden/lernpfad-kompost', title: 'Kompost', pathDone: true, key: '00000000000000c1', text: 'Was gehört nicht hinein?', answer: 'Gekochtes.', answered: dayFrom(-3), known: true, streak: 2, before: 1, due: dayFrom(25) },
    { path: 'vault-secret/lernpfad', title: 'SECRET-MARKER', key: '00000000000000d1', text: 'SECRET-MARKER', answer: 'SECRET-MARKER', streak: 0, before: 0 },
  ];
}

const CLOSED = new Set(['learned', 'seen', 'dropped']);

/**
 * The note with its `**Ergebnis:**` part set to `text`, as the engine's `with_result` writes it (the fake's copy: the
 * page itself never writes a note). The part is replaced where it stands, or added at the end.
 */
function withResult(note: string, text: string): string {
  const lines = note.split('\n');
  const at = lines.findIndex((l) => /^\s*\*\*Ergebnis:\*\*/.test(l));
  const written = `**Ergebnis:**${text.trim() === '' ? '' : ` ${text.trim()}`}`.split('\n');
  if (at < 0) return [...lines, ...written].join('\n');
  let end = at + 1;
  while (end < lines.length && !/^\s*\*\*[^*]*:\*\*/.test(lines[end]!)) end += 1;
  return [...lines.slice(0, at), ...written, ...lines.slice(end)].join('\n');
}

/** A day `n` days from today, as the fake vault's series keeps it. */
function nextDay(day: string): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/** What the fake vault learned on the days before today: two points eight days ago, one three and two days ago. */
function initialLearnLog(): Map<string, { learned: number; seen: number; xp: number; doneH: number }> {
  return new Map([
    [dayFrom(-8), { learned: 2, seen: 0, xp: 20, doneH: 1 }],
    [dayFrom(-3), { learned: 1, seen: 1, xp: 15, doneH: 0.5 }],
    [dayFrom(-2), { learned: 1, seen: 0, xp: 10, doneH: 0.5 }],
  ]);
}

/** A contact of the fake vault. The hub gives the addresses and numbers of a public area only (here: garden). */
interface FakeContact {
  id: string;
  area: string;
  name: string;
  org?: string;
  role?: string;
  emails: string[];
  phones: string[];
  tags: string[];
  notes: string;
  etag: number;
}

function initialContacts(): FakeContact[] {
  return [
    { id: 'garden/anna-berger', area: 'garden', name: 'Anna Berger', org: 'Gartenbau Berger', role: 'Chefin', emails: ['anna@example.org'], phones: ['+49 170 1234567'], tags: ['zaun'], notes: 'Liefert Holz.', etag: 1 },
    { id: 'kitchen/ben-huber', area: 'kitchen', name: 'Ben Huber', org: 'Huber KG', emails: ['ben@example.org'], phones: ['+49 30 998877'], tags: [], notes: 'Nur intern.', etag: 1 },
    { id: 'vault-secret/geheim', area: 'vault-secret', name: 'SECRET-MARKER', emails: ['secret@example.org'], phones: ['+49 1'], tags: [], notes: 'SECRET-MARKER', etag: 1 },
  ];
}

/** A meeting of the fake vault, `inDays` from today; its minutes are lines `HH:MM text`. */
interface FakeMeeting {
  id: string;
  area: string;
  title: string;
  inDays: number;
  /** Absent: all day. */
  time?: string;
  end?: string;
  /** The zone the times are written in. */
  tz?: string;
  location?: string;
  online?: string;
  agenda: string[];
  minutes: string[];
  /** Who was asked to come and whether they are ticked; the hub gives them for a public area only (here: garden). */
  people?: { name: string; email?: string; present: boolean }[];
}

function initialMeetings(): FakeMeeting[] {
  return [
    {
      id: 'kitchen/einkauf-planen',
      area: 'kitchen',
      title: 'Einkauf planen',
      inDays: 0,
      time: '18:00',
      end: '19:00',
      location: 'Küche',
      agenda: ['Vorräte', 'Wochenplan'],
      minutes: ['17:55 Liste liegt bereit'],
    },
    {
      id: 'garden/zaun-besprechen',
      area: 'garden',
      title: 'Zaun besprechen',
      inDays: 2,
      time: '10:00',
      end: '11:00',
      online: 'https://meet.jit.si/zaun',
      agenda: ['Holz oder Metall'],
      minutes: [],
      people: [
        { name: 'Anna Berger', email: 'anna@example.org', present: false },
        { name: 'Ben Huber', present: true },
      ],
    },
    // overlaps the shopping: the two stand side by side in the grid of the day
    {
      id: 'kitchen/abwasch-absprechen',
      area: 'kitchen',
      title: 'Abwasch absprechen',
      inDays: 0,
      time: '18:30',
      end: '19:15',
      agenda: [],
      minutes: [],
    },
    { id: 'garden/gartentag', area: 'garden', title: 'Gartentag', inDays: 3, agenda: [], minutes: [] },
    // written in the time of Tokyo: the page shows it in the phone's time, the original beside it
    { id: 'garden/abstimmung-tokio', area: 'garden', title: 'Abstimmung Tokio', inDays: 4, time: '18:00', end: '19:00', tz: 'Asia/Tokyo', agenda: [], minutes: [] },
  ];
}

/** A finished task of the fake Backlogs, in the shape of `tasks.finished`. */
interface FinishedFake {
  id: string;
  area: string;
  title: string;
  done: string;
  prio?: number;
  created?: string;
  start?: string;
  due?: string;
  updated?: string;
  remind?: string;
}

interface FakeReport {
  id: string;
  kind: 'report' | 'reference';
  title: string;
  date: string;
  text: string;
  refs: Record<string, unknown>[];
}

function fakeReports(): FakeReport[] {
  const beds = [
    '# The beds in autumn',
    '',
    'Next is `garden/water-the-plants`; `garden/mow-the-lawn` is done, `vault-secret/a-task` stays on the PC.',
    '',
    '## Figures',
    '',
    '| Bed | Litres |',
    '| --- | --- |',
    '| north | 12 |',
    '',
    'See [the soils](../nachschlagewerke/soils.md) and <img src=x onerror=alert(1)>.',
    '',
    'The frost damage is at [05:12](assets/videos/walk.webm#t=312), the gate at [00:20](assets/videos/gone.webm#t=20).',
  ];
  return [
    {
      id: 'garden/2026-11-02_beds',
      kind: 'report',
      title: 'The beds in autumn',
      date: '2026-11-02',
      text: beds.join('\n'),
      refs: [
        { raw: 'garden/water-the-plants', kind: 'task', target: 'garden/water-the-plants', done: false },
        { raw: 'garden/mow-the-lawn', kind: 'task', target: 'garden/mow-the-lawn', done: true },
        { raw: 'vault-secret/a-task', kind: 'task', target: 'vault-secret/a-task', done: false },
        { raw: '../nachschlagewerke/soils.md', kind: 'report', target: 'garden/ref/soils' },
      ],
    },
    { id: 'garden/ref/soils', kind: 'reference', title: 'Soils', date: '2026-10-01', text: 'Loam in the north.', refs: [] },
    { id: 'kitchen/2026-12-01_oven', kind: 'report', title: 'The oven', date: '2026-12-01', text: 'Clean.', refs: [] },
    { id: 'vault-secret/2026-12-02_plan', kind: 'report', title: 'SECRET-MARKER report', date: '2026-12-02', text: 'SECRET-MARKER', refs: [] },
  ];
}

function initialFinished(): FinishedFake[] {
  return [
    { id: 'garden/mow-the-lawn', area: 'garden', title: 'Mow the lawn', done: dayFrom(-1), created: dayFrom(-2), due: dayFrom(0), prio: 2 },
    { id: 'kitchen/clean-the-oven', area: 'kitchen', title: 'Clean the oven', done: dayFrom(0), created: dayFrom(-9), start: dayFrom(-3) },
    // A finished task of an area that stays on the PC, and one of an area without a class: never on the phone.
    { id: 'vault-secret/finished-secret', area: 'vault-secret', title: 'SECRET-MARKER finished', done: dayFrom(0), created: dayFrom(-2) },
    { id: 'loose/finished-loose', area: 'loose', title: 'UNCLASSIFIED-MARKER finished', done: dayFrom(0), created: dayFrom(-2) },
    // Long ago: a step back far enough finds it.
    { id: 'garden/plant-the-hedge', area: 'garden', title: 'Plant the hedge', done: '2025-04-12', created: '2025-03-01' },
  ];
}

/** The local day `days` from now, `YYYY-MM-DD`. */
export interface FakeCalendar {
  id: string;
  name: string;
  ok: boolean;
  events: { key: string; date: string; all_day: boolean; start?: string; end?: string; title: string; link?: string }[];
}

function dayFrom(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function slugOf(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'task'
  );
}

interface FakeList {
  id: string;
  title: string;
  /** What `list.md` says: nothing, a known word or anything else (a hub reads anything but the known words as `private`). */
  class?: unknown;
  entries: { slug: string; title: string; text?: string; done?: string; version: number }[];
}

function initialLists(): FakeList[] {
  return [
    { id: '_list-einkauf', title: 'Einkauf', entries: [{ slug: 'milch', title: 'Milch', version: 1 }, { slug: 'brot', title: 'Brot', done: '2026-12-20', version: 1 }] },
    { id: '_list-ideen', title: 'Ideen', class: 'public', entries: [{ slug: 'app', title: 'Eine kleine App', text: 'Nur eine Idee.', version: 1 }] },
    { id: '_list-aha', title: 'Aha', class: 'private', entries: [{ slug: 'geheim', title: 'Nur fuer mich', version: 1 }] },
    { id: '_list-kaputt', title: 'Kaputte Klasse', class: 'Internal ', entries: [{ slug: 'x', title: 'Auch nicht', version: 1 }] },
  ];
}

export class FakeSource implements DataSource, FakeControls {
  readonly kind = 'fake' as const;
  offline = false;
  deviceLevel: Right | null = 'change';
  testingLinked = true;
  testingProblem: FakeControls['testingProblem'] = null;
  readonly testingStarts: { id: string; confirm: string }[] = [];
  /** The places in code a task names, as the hub resolves them (`/api/tasks/code`). */
  private readonly code: Record<string, Record<string, unknown>[]> = {
    'garden/water-the-plants': [
      {
        place: 'src/pump.rs#start',
        repo: 'garden',
        path: 'src/pump.rs',
        name: 'start',
        docmap: 'found',
        github: 'https://github.com/example-garden/garden',
        github_file: 'https://github.com/example-garden/garden/blob/HEAD/src/pump.rs',
        open: true,
      },
      { place: 'src/old_valve.rs', repo: 'garden', path: 'src/old_valve.rs', docmap: 'stale', github: 'https://github.com/example-garden/garden', github_file: 'https://github.com/example-garden/garden/blob/HEAD/src/old_valve.rs' },
      { place: 'sensors:lib/moisture.c', repo: 'sensors', path: 'lib/moisture.c', docmap: 'no_map' },
      { place: 'evil:x', repo: 'evil', path: 'x', docmap: 'no_map', github: 'javascript:alert(1)', github_file: 'https://evil.example/x' },
    ],
  };

  /** The sheets that name a task, as a testing hub would find them. */
  private readonly sheets: Record<string, string[]> = { 'garden/water-the-plants': ['watering.sheet.lua', 'hoses.sheet.lua'] };
  private run: TestingRun['run'] = null;
  /** How the next run ends, in the words of the hub (`verdict`, `exit`, `block`, `sheets_red`). */
  runEnd: Record<string, unknown> = { verdict: 'green', exit: 0 };
  /** The ids of the task details read. */
  taskReads: string[] = [];
  loseNextAnswer = false;
  holdTasks = false;
  private held: (() => void)[] = [];

  releaseTasks(): void {
    this.holdTasks = false;
    for (const go of this.held.splice(0)) go();
  }
  readonly writes: { clientOpId: string; op: Op }[] = [];
  readonly uploads: { id: string; name: string; type: string; size: number; kind?: UploadKind }[] = [];
  refuseNextUpload = false;
  statusOnlyHub = false;
  noEntryIds = false;
  requiresCut = false;
  milestoneRoute = true;
  finishedRoute = true;
  /** Whether this fake hub gives a phone the reports; false: an older hub, which refuses them. */
  reportRoute = true;
  /** Whether this fake hub gives a phone the recordings of the reports; false: an older hub, which refuses them. */
  mediaRoute = true;
  /** The parts of recordings asked for (`Range`), and whether the next ones wait until `mediaHeld` is false again. */
  readonly mediaAsked: string[] = [];
  mediaHeld = false;
  /** Whether this fake hub gives a phone the working order; false: an older hub, which refuses it. */
  orderRoute = true;
  /** Whether the working order fails with an error of the hub that is no refusal (a busy hub). */
  orderFails = false;
  /** Whether the reports fail with an error of the hub that is neither a refusal nor a missing report (a busy hub). */
  reportFails = false;
  forgetSessionOnFinished = false;
  finishedPartial = false;
  busyOnFinished = 0;
  /** The finished tasks of the Backlogs, as `tasks.finished` gives them (with `finished_dates`). */
  private backlog = initialFinished();
  loseNextUploadAnswer = false;
  /** The subscription the fake hub keeps for this device (Web Push), or `null`. */
  pushed: PushSubscriptionBody | null = null;
  private tasks = initialTasks();
  private learning = initialPaths();
  /**
   * The series of the learning figures of the fake vault, by day (what changed that day): a few days of learning before
   * today, and every point ticked here counted today, as the engine's series would after its next record.
   */
  private learnLog = initialLearnLog();
  /** Whether this fake hub has the reads of the page Lernen (a test takes them away to see the page without them). */
  learnRoutes = true;
  /** Whether the engine of this fake hub writes the result of an exercise point (capability `node_result`). */
  nodeResult = true;
  /** Whether the engine of this fake hub says in the tree of a path which point needs a result (capability `path_needs_result`). */
  pathNeedsResult = true;
  private asked = initialQuestions();
  linkedFiles = true;
  readonly linkedAsked: string[] = [];
  linkedHeld = false;
  questionRoute = true;
  questionEngine = true;
  questionsFail = false;
  dropNextAnswer = false;
  questionLimit = 1000;
  readonly questionAnswers: QuestionOp[] = [];
  private gatherings = initialMeetings();
  private people = initialContacts();
  /** The lists of this fake vault with the class each says in its `list.md` (not always a word the hub knows). */
  private checklists = initialLists();
  private rev = 1;
  private seen = new Map<string, OpOutcome>();

  private classes(): Map<string, DataClass> {
    return areaClasses(this.areasDoc());
  }

  areasDoc(): { kind: string; areas: { name: string; data_class?: string }[] } {
    return {
      ...HEAD,
      kind: 'tasks.areas',
      areas: Object.entries(CLASSES).map(([name, cls]) => (cls ? { name, data_class: this.withdrawn.has(name) ? 'private' : cls } : { name })),
    };
  }

  private reachable(): void {
    if (this.offline) throw new Unreachable();
  }

  async pushKey(): Promise<string> {
    this.reachable();
    // A P-256 point in the shape of the hub's key; the fake sends no notices.
    return `B${'A'.repeat(86)}`;
  }

  async pushSubscribe(body: PushSubscriptionBody): Promise<void> {
    this.reachable();
    this.pushed = { ...body, kinds: [...body.kinds] };
  }

  async pushUnsubscribe(): Promise<void> {
    this.reachable();
    this.pushed = null;
  }

  /** How often a session was ended. */
  signedOut = 0;

  async signOut(): Promise<void> {
    this.reachable();
    this.signedOut += 1;
  }

  private entry(t: FakeTask): Record<string, unknown> {
    const open = (t.questions ?? []).filter((q) => q.chosen === undefined).length;
    return {
      id: t.id,
      area: t.area,
      title: t.title,
      status: t.status,
      ...(t.prio !== undefined ? { prio: t.prio } : {}),
      ...(t.due !== undefined ? { due: t.due } : {}),
      ...(t.remind !== undefined ? { remind: t.remind } : {}),
      ...(t.remindAt !== undefined ? { remind_at: t.remindAt } : {}),
      ...(t.created !== undefined ? { created: t.created } : {}),
      ...(t.updated !== undefined ? { updated: t.updated } : {}),
      ...(t.start !== undefined ? { start: t.start } : {}),
      ...(t.repeat !== undefined ? { repeat: t.repeat } : {}),
      ...(t.repeatStep !== undefined ? { repeat_step: t.repeatStep } : {}),
      ...(t.repeatAfter !== undefined ? { repeat_after: t.repeatAfter } : {}),
      ...(t.touches !== undefined ? { touches: t.touches } : {}),
      ...(t.tags !== undefined ? { tags: t.tags } : {}),
      ...(open > 0 ? { open_questions: open } : {}),
      ...(this.code[t.id] ? { code: this.code[t.id]!.map((p) => p['place']) } : {}),
      ...(this.claims.has(t.id) ? { claim: this.claims.get(t.id) } : {}),
      etag: `e${t.etag}`,
    };
  }

  private readonly claims = new Map<string, Record<string, unknown>>();

  claim(id: string, claim: Record<string, unknown> | null): void {
    if (claim) this.claims.set(id, claim);
    else this.claims.delete(id);
    this.rev += 1;
  }

  private readonly withdrawn = new Set<string>();

  withdraw(area: string): void {
    this.withdrawn.add(area);
    this.rev += 1;
  }

  finish(id: string): void {
    const t = this.tasks.find((x) => x.id === id);
    if (t) t.status = 'done';
    this.rev += 1;
  }

  touch(id: string): void {
    const t = this.tasks.find((x) => x.id === id);
    if (t) {
      t.etag += 1;
      this.rev += 1;
    }
  }

  async hello(): Promise<HubHello> {
    this.reachable();
    return hubHello({
      ...HEAD,
      kind: 'tasks.hello',
      version: 'fake',
      engine: {
        ready: true,
        problem: null,
        capabilities: ['paths', 'path', 'requires', ...(this.learnRoutes ? ['learn_next', 'learn_history'] : []), ...(this.nodeResult ? ['node_result'] : []), ...(this.learnRoutes ? ['learn_next_needs_result'] : []), ...(this.pathNeedsResult ? ['path_needs_result'] : []), 'finished_dates', 'finished_window', 'finished_window_dates', 'reports', 'work_order', 'decisions', ...(this.decisionOther ? ['decision_other'] : []), 'reorder_area', 'time_open_entries', ...(this.questionEngine ? ['learn_questions'] : [])],
      },
    });
  }

  /** Whether the invented PC gives the phone the short report (switched off, as a PC starts). */
  briefOn = false;
  briefDoc: unknown = { kind: 'hub.brief', repos: [], tasks: { new: 0, done: 0 }, files: [] };

  offersBrief(): boolean {
    return this.briefOn;
  }

  async brief(): Promise<unknown> {
    return this.briefDoc;
  }

  async level(): Promise<Right> {
    this.reachable();
    if (this.deviceLevel === null) throw new HubRefused(403, 'not_for_devices', 'this route is not released for devices');
    return deviceLevel({ ...HEAD, kind: 'tasks.device', level: this.deviceLevel });
  }

  private testing(): void {
    this.reachable();
    if (this.testingProblem) throw new HubRefused(502, this.testingProblem, 'the testing hub speaks no common version');
    if (!this.testingLinked) throw new HubRefused(409, 'testing_not_linked', 'this hub is not paired with the testing hub');
  }

  async testingSheets(id: string): Promise<string[] | null> {
    this.reachable();
    if (this.testingProblem) throw new HubRefused(502, this.testingProblem, 'the testing hub speaks no common version');
    // As the hub: no testing is no error, only `linked: false`.
    const doc = { kind: 'tasks.testing_sheets', schema: 1, id, linked: this.testingLinked, sheets: this.testingLinked ? (this.sheets[id] ?? []) : [] };
    return testingSheets(doc, id);
  }

  async codePlaces(id: string): Promise<CodePlace[]> {
    this.reachable();
    return codePlaces({ kind: 'tasks.code_places', schema: 1, id, places: this.code[id] ?? [] }, id);
  }

  async testingRun(): Promise<TestingRun> {
    this.testing();
    // A run has ended green by the next look (the synthetic testing hub is quick).
    const run = this.run;
    if (run?.what === 'task' && run.running) {
      this.run = testingRun({
        kind: 'tasks.testing_run',
        schema: 1,
        available: true,
        run: { what: 'task', task: run.task, running: false, ...this.runEnd },
      }).run;
    }
    return { available: true, run: this.run };
  }

  async testingStart(id: string, confirm: ConfirmRequest): Promise<TestingRun> {
    this.testing();
    const header = await confirm('POST', '/api/tasks/testing_start', JSON.stringify({ id }));
    if (this.deviceLevel !== 'trigger') throw new HubRefused(403, 'level_too_low', 'this device may not do this');
    if (!(this.sheets[id]?.length)) throw new HubRefused(404, 'no_sheet', 'no sheet names this task');
    if (this.run?.what === 'task' && this.run.running) throw new HubRefused(409, 'busy', 'a run is under way');
    this.testingStarts.push({ id, confirm: header });
    const started = testingRun({
      kind: 'tasks.testing_run',
      schema: 1,
      available: true,
      run: { what: 'task', task: id, running: true, verdict: null, exit: null },
    });
    this.run = started.run;
    return started;
  }

  async vault(): Promise<VaultView> {
    this.reachable();
    return vaultView(this.snapshotDoc(), this.classes(), this.nextDoc());
  }

  // The raw documents, as the hub would send them: read through the checks above and below, and cut into the document
  // of the fake mirror (`fakeMirror.ts`).
  snapshotDoc(): Record<string, unknown> {
    const open = this.tasks.filter((t) => t.status !== 'done');
    return {
      ...HEAD,
      kind: 'tasks.snapshot',
      rev: `r${this.rev}`,
      digest: 'fake',
      areas: Object.keys(CLASSES).map((name) => {
        const mine = open.filter((t) => t.area === name);
        const byStatus: Record<string, number> = {};
        for (const t of mine) byStatus[t.status] = (byStatus[t.status] ?? 0) + 1;
        return { name, open: mine.length, by_status: byStatus };
      }),
      // One entry claims an area its id does not start with: it is dropped by the check, not shown.
      tasks: [...open.map((t) => this.entry(t)), { id: 'vault-secret/claims-garden', area: 'garden', title: 'SECRET-MARKER' }],
      projects: [
        { id: 'garden/projekt-programmieren', title: 'Programmieren', areas: ['garden'], phase_order: [], valid: true },
        { id: 'vault-secret/projekt', title: 'SECRET-MARKER', areas: ['vault-secret'], phase_order: [], valid: true },
      ],
      plans: [
        { id: 'garden/plan-irrigation', title: 'Irrigation', areas: ['garden'], phase_order: [], valid: true },
        { id: 'vault-secret/plan-hidden', title: 'SECRET-MARKER plan', areas: ['vault-secret'], phase_order: [], valid: true },
      ],
    };
  }

  /**
   * Like the engine's `next`: the pick and its alternatives over the whole vault, by prio here (the fake's own
   * order). The task of the area that stays on the PC comes first, so the page has to drop it.
   */
  nextDoc(): Record<string, unknown> {
    const ranked = this.tasks
      .filter((t) => t.status === 'open' || t.status === 'doing')
      .sort((a, b) => (a.prio ?? 9) - (b.prio ?? 9) || a.id.localeCompare(b.id));
    const secret = ranked.filter((t) => t.area === 'vault-secret');
    const rest = ranked.filter((t) => t.area !== 'vault-secret');
    const [first, ...alternatives] = [...secret, ...rest].map((t) => ({
      id: t.id,
      title: t.title,
      status: t.status,
      ...(t.prio !== undefined ? { prio: t.prio } : {}),
    }));
    return { ...HEAD, kind: 'tasks.next', digest: 'fake', ...(first ? { task: first } : {}), alternatives };
  }

  async task(id: string): Promise<TaskDetail> {
    this.reachable();
    this.taskReads.push(id);
    if (this.holdTasks) await new Promise<void>((go) => this.held.push(go));
    return taskDetail(this.taskDoc(id), this.classes());
  }

  taskDoc(id: string): Record<string, unknown> {
    const t = this.tasks.find((x) => x.id === id);
    if (!t) throw new Error('not found');
    // Like the engine: a finished task is not served as a task any more.
    if (t.status === 'done') throw new HubRefused(404, 'not_found', `no such task: ${id}`);
    return {
      ...HEAD,
      kind: 'tasks.task',
      rev: `r${this.rev}`,
      digest: 'fake',
      task: this.entry(t),
      body: t.body,
      body_truncated: false,
      ...(this.linkedFiles ? listed(id) : {}),
      steps: [],
      questions: (t.questions ?? []).map((q, i) => ({
        n: i + 1,
        key: q.key,
        title: q.title,
        text: '',
        answered: q.chosen !== undefined,
        options: q.options.map((o, j) => ({
          n: j + 1,
          text: o.text,
          recommended: o.recommended === true,
          chosen: q.chosen === j + 1,
        })),
      })),
    };
  }

  /** The leaves below point `index` (1-based), or the point itself when it has none. */
  private leaves(p: FakePath, index: number): FakePoint[] {
    const kids = p.points.map((pt, i) => ({ pt, i: i + 1 })).filter((x) => x.pt.parent === index);
    const self = p.points[index - 1];
    if (kids.length === 0) return self ? [self] : [];
    return kids.flatMap((k) => this.leaves(p, k.i));
  }

  private progressOf(points: FakePoint[]): Record<string, number> {
    const n = (s: string) => points.filter((x) => x.state === s).length;
    return { learned: n('learned'), seen: n('seen'), dropped: n('dropped'), open: n('open'), blocked: 0, total: points.length };
  }

  private pathEntry(p: FakePath): Record<string, unknown> {
    const leaves = p.points.filter((_, i) => !p.points.some((x) => x.parent === i + 1));
    return {
      id: p.id,
      area: p.area,
      slug: p.id.split('/')[1],
      title: p.title,
      status: 'doing',
      summary: 'Ein Lernpfad des Test-Vaults',
      icon: { kind: 'emoji', value: '🦀' },
      progress: this.progressOf(leaves),
      etag: `e${p.etag}`,
      ...(this.requiresCut ? {} : this.mapFields(leaves)),
    };
  }

  /**
   * What the engine adds for the competence map (capability `requires`): the Rust path builds on the finished C path
   * (hard, met) and on a path of a private area (soft, open: the page must not name it); its stage as the engine names
   * it (a point closed: `doing`).
   */
  private mapFields(leaves: FakePoint[]): Record<string, unknown> {
    return {
      project: 'garden/projekt-programmieren',
      stage: leaves.some((x) => CLOSED.has(x.state)) ? 'doing' : 'idle',
      requires: [
        { id: 'garden/lernpfad-c', gate: 'hard', kind: 'path', met: true },
        { id: 'vault-secret/lernpfad-geheim', gate: 'soft', kind: 'path', met: false },
      ],
      waiting_on: [],
    };
  }

  /**
   * The one milestone of the fake vault, reached: a task, a path and a member of a private area (the page must not name
   * it). A milestone of another id is not there (404), as is any without the route (`milestoneRoute`).
   */
  async milestone(id: string): Promise<MilestoneDetail> {
    this.reachable();
    if (!this.milestoneRoute) throw new HubRefused(404, 'not_found', 'no such route');
    if (id !== 'garden/release-1') throw new HubRefused(404, 'not_found', 'no such milestone');
    const doc = {
      ...HEAD,
      kind: 'tasks.milestone',
      milestone: {
        id,
        area: 'garden',
        slug: 'release-1',
        title: 'Garten fertig',
        status: 'done',
        due: dayFrom(3),
        reached: dayFrom(0),
        close: 'auto',
        includes: [],
        progress: { members: 3, members_done: 3, done: 3, total: 3 },
        complete: true,
        overdue: false,
        summary: 'Zaun, Beete und der Lernpfad Rust',
        file: 'x',
        valid: true,
        problems: [],
      },
      body: '',
      body_truncated: false,
      members: [
        { id: 'garden/choose-a-fence', kind: 'task', state: 'done', title: 'Zaun aussuchen', done: 1, total: 1 },
        { id: 'garden/lernpfad-rust', kind: 'path', state: 'done', title: 'Rust lernen', done: 1, total: 1 },
        { id: 'vault-secret/x', kind: 'task', state: 'done', title: 'SECRET-MARKER', done: 1, total: 1 },
      ],
    };
    return milestoneDetail(doc, this.classes());
  }

  async pathMap(includeDone: boolean): Promise<PathMapData> {
    this.reachable();
    const done = {
      id: 'garden/lernpfad-c',
      area: 'garden',
      slug: 'lernpfad-c',
      title: 'C lernen',
      status: 'done',
      summary: '',
      progress: { learned: 3, seen: 0, dropped: 0, open: 0, blocked: 0, total: 3 },
      etag: 'e1',
      ...(this.requiresCut ? {} : { project: 'garden/projekt-programmieren', stage: 'done' }),
    };
    const doc = {
      ...HEAD,
      kind: 'tasks.paths',
      items: [
        ...this.learning.map((p) => this.pathEntry(p)),
        ...(includeDone ? [done] : []),
        { id: 'vault-secret/lernpfad-geheim', area: 'vault-secret', title: 'SECRET-MARKER', stage: 'idle' },
      ],
      partial: false,
      ...(this.requiresCut ? {} : { requires_cycles: [], done_projects: [] }),
    };
    return pathMapData(doc, this.classes());
  }

  async paths(): Promise<{ paths: PathBrief[]; partial: boolean }> {
    this.reachable();
    return pathList(this.pathsDoc(), this.classes());
  }

  pathsDoc(): Record<string, unknown> {
    return {
      ...HEAD,
      kind: 'tasks.paths',
      items: [...this.learning.map((p) => this.pathEntry(p)), { id: 'vault-secret/lernpfad', area: 'vault-secret', title: 'SECRET-MARKER' }],
      partial: false,
    };
  }

  private meetingEntry(m: FakeMeeting): Record<string, unknown> {
    return {
      id: m.id,
      area: m.area,
      slug: m.id.split('/')[1],
      title: m.title,
      status: 'planned',
      date: dayFrom(m.inDays),
      ...(m.time
        ? { time: m.time, starts_at: `${dayFrom(m.inDays)}T${m.time}`, ...(m.end ? { end: m.end, ends_at: `${dayFrom(m.inDays)}T${m.end}` } : {}) }
        : { all_day: true, starts_at: dayFrom(m.inDays), ends_at: dayFrom(m.inDays) }),
      ...(m.tz ? { tz: m.tz } : {}),
      ...(m.location ? { location: m.location } : {}),
      ...(m.online ? { online: m.online, online_service: 'jitsi' } : {}),
      etag: 'e1',
    };
  }

  /** The window is the hub's to apply; the fake vault's meetings lie around the day of the real clock, whatever the page's is. */
  async meetings(_since: string, _until: string): Promise<{ meetings: MeetingBrief[]; partial: boolean }> {
    this.reachable();
    return meetingList(this.meetingsDoc(), this.classes());
  }

  meetingsDoc(): Record<string, unknown> {
    return {
      ...HEAD,
      kind: 'tasks.meetings',
      items: [
        ...this.gatherings.map((m) => this.meetingEntry(m)),
        { id: 'vault-secret/geheim', area: 'vault-secret', title: 'SECRET-MARKER', date: dayFrom(1), time: '09:00' },
      ],
      partial: false,
    };
  }

  async meeting(id: string): Promise<MeetingDetail> {
    this.reachable();
    return meetingDetail(this.meetingDoc(id), this.classes());
  }

  meetingDoc(id: string): Record<string, unknown> {
    const m = this.gatherings.find((x) => x.id === id);
    if (!m) throw new HubRefused(404, 'not_found', `no such meeting: ${id}`);
    const body = `Kurz.\n\n## Protokoll\n\n${m.minutes.map((l) => `- ${l}`).join('\n')}\n`;
    return {
      ...HEAD,
      kind: 'tasks.meeting',
      meeting: this.meetingEntry(m),
      body,
      agenda: m.agenda.map((text, i) => ({ n: i + 1, text, ticked: false })),
      followups: [],
      // As the hub cuts it: the people of a public area, an internal one only when the PC released them (not here).
      participants: CLASSES[m.area] === 'public' ? (m.people ?? []).map((x, i) => ({ n: i + 1, ...x })) : [],
    };
  }

  /** A contact as the hub cuts it: the addresses, numbers and notes of a public area only, never `file`. */
  private contactEntry(c: FakeContact): Record<string, unknown> {
    const open = CLASSES[c.area] === 'public';
    return {
      id: c.id,
      area: c.area,
      slug: c.id.split('/')[1],
      name: c.name,
      ...(c.org ? { org: c.org } : {}),
      ...(c.role ? { role: c.role } : {}),
      tags: c.tags,
      ...(open ? { emails: c.emails, phones: c.phones, summary: c.notes } : {}),
      etag: `c${c.etag}`,
      valid: true,
    };
  }

  /** `tasks.finished` as the hub would give it to a phone: the window, newest first, page by page. */
  async finished(query: string): Promise<unknown> {
    this.reachable();
    if (!this.finishedRoute) throw new HubRefused(403, 'not_for_devices', 'this route is not released for devices');
    if (this.forgetSessionOnFinished) {
      this.forgetSessionOnFinished = false;
      throw new Unpaired();
    }
    if (this.busyOnFinished > 0) {
      this.busyOnFinished -= 1;
      throw new HubRefused(503, 'busy', 'the finished tasks moved while they were read');
    }
    const q = new URLSearchParams(query);
    const since = q.get('since') ?? '';
    const until = q.get('until') ?? '9999-12-31';
    const window = (q.get('window') ?? 'done') as keyof FinishedFake;
    const limit = Number(q.get('limit') ?? 100);
    const offset = Number(q.get('offset') ?? 0);
    const here: FinishedFake[] = this.tasks
      .filter((t) => t.status === 'done')
      .map((t) => ({ id: t.id, area: t.area, title: t.title, done: t.doneOn ?? dayFrom(0), ...(t.prio !== undefined ? { prio: t.prio } : {}), ...(t.created ? { created: t.created } : {}), ...(t.due ? { due: t.due } : {}) }));
    const all = [...here, ...this.backlog]
      .filter((f) => {
        const day = f[window];
        return typeof day === 'string' && day.slice(0, 10) >= since && day.slice(0, 10) <= until;
      })
      .sort((a, b) => b.done.localeCompare(a.done) || a.id.localeCompare(b.id));
    const items = all.slice(offset, offset + limit);
    const next = offset + limit < all.length ? offset + limit : undefined;
    return { ...HEAD, kind: 'tasks.finished', items: items.map((f) => ({ ...f, slug: f.id.split('/')[1], tags: [], file: `${f.area}/Backlog/TASKS/${f.done}_x.md` })), total: all.length, ...(next !== undefined ? { next_offset: next } : {}), ...(this.finishedPartial ? { partial: true } : {}) };
  }

  /**
   * `tasks.reports` and `tasks.report`. The entry of the area that stays on the PC and the reference to its task would
   * be cut by the hub; they are here so the page is seen to drop them too.
   */
  async reports(id?: string): Promise<unknown> {
    this.reachable();
    if (!this.reportRoute) throw new HubRefused(403, 'not_for_devices', 'this route is not released for devices');
    if (this.reportFails) throw new HubRefused(503, 'busy', 'the hub is busy');
    const entry = (r: FakeReport): Record<string, unknown> => ({ id: r.id, area: r.id.split('/')[0], kind: r.kind, title: r.title, date: r.date });
    if (id === undefined) return { ...HEAD, kind: 'tasks.reports', items: fakeReports().map(entry) };
    const report = fakeReports().find((r) => r.id === id);
    if (!report) throw new HubRefused(404, 'not_found', `no such report: ${id}`);
    return { ...HEAD, kind: 'tasks.report', report: entry(report), text: report.text, refs: report.refs };
  }

  /** What the player asks: the one recording there is, in parts smaller than the hub's (so it takes several), and its chapters. */
  async recording(query: string, init: RequestInit): Promise<Response> {
    this.reachable();
    const { pathname, searchParams } = new URL(query, 'http://hub.invalid/');
    if (pathname === '/linked_file') {
      if (!this.linkedFiles) return new Response('', { status: 403 });
      const range = new Headers(init.headers).get('Range') ?? '';
      this.linkedAsked.push(`${searchParams.get('kind')} ${searchParams.get('link')} ${range}`);
      const file = LINKED[searchParams.get('id') ?? '']?.find((f) => f.link === searchParams.get('link'));
      if (file?.bytes === undefined) return new Response('', { status: 404 });
      const at = Number(/^bytes=(\d+)-$/.exec(range)?.[1] ?? 0);
      while (this.linkedHeld && at > 0) {
        init.signal?.throwIfAborted();
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      const bytes = file.bytes.slice(at, at + 1024);
      const type = file.type === 'text/html' ? 'text/plain; charset=utf-8' : (file.type ?? '');
      return new Response(bytes, { status: 206, headers: { 'Content-Type': type, ETag: '"v1"', 'Content-Range': `bytes ${at}-${at + bytes.length - 1}/${file.bytes.length}` } });
    }
    if (!this.mediaRoute) return new Response('', { status: 403 });
    if (pathname === '/chapters') {
      const chapters = [{ start_ms: 0, title: 'The south beds' }, { start_ms: 300_000, title: 'The north bed' }];
      return Response.json({ ...HEAD, kind: 'tasks.chapters', recordings: [{ asset: 'assets/videos/walk.webm', chapters, problems: [] }] });
    }
    const range = new Headers(init.headers).get('Range') ?? '';
    this.mediaAsked.push(range);
    if (searchParams.get('id') !== 'garden/2026-11-02_beds' || searchParams.get('file') !== 'assets/videos/walk.webm') return new Response('', { status: 404 });
    const { fakeRecording } = await import('./fakeRecording');
    const whole = fakeRecording();
    const start = Number(/^bytes=(\d+)-$/.exec(range)?.[1] ?? 0);
    const part = whole.slice(start, start + 1024);
    while (this.mediaHeld && start > 0) {
      init.signal?.throwIfAborted();
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    const head = { 'Content-Type': 'video/webm', ETag: '"v1"', 'Content-Range': `bytes ${start}-${start + part.length - 1}/${whole.length}` };
    return new Response(part, { status: 206, headers: head });
  }

  /**
   * `tasks.work_order` of an area: a synthetic order (not the engine's rules), with what cannot be started. The entry
   * and the blocker of the area that stays on the PC would be cut by the hub; they are here so the page is seen to drop
   * them too.
   */
  async workOrder(area: string, variant: string): Promise<unknown> {
    this.reachable();
    if (!this.orderRoute) throw new HubRefused(403, 'not_for_devices', 'this route is not released for devices');
    if (this.orderFails) throw new HubRefused(503, 'busy', 'the hub is busy');
    const held: Record<string, Record<string, unknown>> = {
      'kitchen/check-the-seals': { code: 'blocked', waits_for: ['kitchen/fix-the-tap'] },
      'kitchen/descale-the-boiler': { code: 'external', waits_for: ['vault-secret/must-not-show'], hidden: true },
    };
    const here = this.tasks.filter((t) => t.area === area && t.status !== 'done');
    const reason = (t: FakeTask): Record<string, unknown> | undefined =>
      held[t.id] ?? (t.status === 'parked' || t.status === 'decision' ? { code: t.status } : undefined);
    const free = here.filter((t) => !reason(t)).sort((a, b) => (a.prio ?? 4) - (b.prio ?? 4) || a.id.localeCompare(b.id));
    if (variant === 'quick') free.reverse();
    const moved = variant === 'default' ? this.orders.get(area) : undefined;
    if (moved) free.sort((a, b) => moved.indexOf(a.id) - moved.indexOf(b.id));
    return {
      ...HEAD,
      kind: 'tasks.work_order',
      area,
      variant,
      entries: [
        ...free.map((t) => ({ id: t.id, why: [t.prio ? `prio ${t.prio}` : 'no prio, effort or value', ...(t.due ? [`due ${t.due}`] : []), ...(t.status === 'doing' ? ['in work'] : [])].join(', ') })),
        { id: 'vault-secret/must-not-show', why: 'SECRET-MARKER' },
      ],
      held: here.flatMap((t) => (reason(t) ? [{ id: t.id, ...reason(t) }] : [])),
      partial: false,
    };
  }

  async contacts(): Promise<{ contacts: ContactBrief[]; partial: boolean }> {
    this.reachable();
    return contactList(this.contactsDoc(), this.classes());
  }

  contactsDoc(): Record<string, unknown> {
    return { ...HEAD, kind: 'tasks.contacts', items: this.people.map((c) => this.contactEntry(c)), partial: false };
  }

  /**
   * What the engine gives of a list head: `class` always, `internal` where `list.md` has none, otherwise the value as
   * written.
   */
  private engineHead(l: FakeList): Record<string, unknown> {
    return { id: l.id, title: l.title, class: l.class === undefined ? 'internal' : l.class, created: '2026-12-01', total: l.entries.length, open: l.entries.filter((e) => !e.done).length, etag: `l${this.rev}` };
  }

  /** The hub's rule for a phone: only the words `public` and `internal` are released, anything else (or no key) is not. */
  private listReleased(list: FakeList | undefined): list is FakeList {
    if (list === undefined) return false;
    const head = this.engineHead(list);
    return head['class'] === 'public' || head['class'] === 'internal';
  }

  /** The head as the hub cuts it for a phone: the class is not given on. */
  private hubHead(l: FakeList): Record<string, unknown> {
    const { class: _class, ...cut } = this.engineHead(l);
    return cut;
  }

  async lists(): Promise<{ lists: ListBrief[] }> {
    this.reachable();
    const items = this.checklists
      .filter((l) => this.listReleased(l))
      .map((l) => this.hubHead(l));
    return listList({ ...HEAD, kind: 'tasks.checklists', items });
  }

  async list(id: string): Promise<ListDetail> {
    this.reachable();
    const l = this.checklists.find((x) => x.id === id);
    if (!this.listReleased(l)) throw new HubRefused(404, 'not_found', 'no such list');
    return listDetail({
      ...HEAD,
      kind: 'tasks.checklist',
      list: this.hubHead(l),
      state: 'all',
      total: l.entries.length,
      matching: l.entries.length,
      items: l.entries.map((e) => ({ id: `${l.id}/${e.slug}`, slug: e.slug, title: e.title, created: '2026-12-01', tags: [], text: e.text ?? '', depth: 0, etag: `e${e.version}`, ...(e.done ? { done: e.done } : {}) })),
    });
  }

  async contact(id: string): Promise<ContactDetail> {
    this.reachable();
    return contactDetail(this.contactDoc(id), this.classes());
  }

  contactDoc(id: string): Record<string, unknown> {
    const c = this.people.find((x) => x.id === id);
    if (!c || (CLASSES[c.area] !== 'public' && CLASSES[c.area] !== 'internal')) throw new HubRefused(404, 'not_found', `no such contact: ${id}`);
    const open = CLASSES[c.area] === 'public';
    return {
      ...HEAD,
      kind: 'tasks.contact',
      contact: this.contactEntry(c),
      body: '',
      notes: open ? c.notes : '',
      history: [{ id: 'garden/zaun-besprechen', title: 'Zaun besprechen', present: true }],
    };
  }

  /** The fields of a write as the fake keeps them (the engine's own checks are not repeated here). */
  private setFields(c: FakeContact, fields: ContactFields & { name?: string }): void {
    if (fields.name !== undefined) c.name = fields.name;
    if (fields.org !== undefined) c.org = fields.org ?? undefined;
    if (fields.role !== undefined) c.role = fields.role ?? undefined;
    if (fields.emails !== undefined) c.emails = fields.emails;
    if (fields.phones !== undefined) c.phones = fields.phones;
    if (fields.tags !== undefined) c.tags = fields.tags;
  }

  async learnNext(): Promise<{ steps: LearnStep[]; partial: boolean }> {
    this.reachable();
    if (!this.learnRoutes) throw new HubRefused(403, 'not_for_devices', 'this route is not released for devices');
    return learnSteps(this.learnNextDoc(), this.classes());
  }

  learnNextDoc(): Record<string, unknown> {
    const items = this.learning.flatMap((p) => {
      const leaves = p.points.filter((_, i) => !p.points.some((x) => x.parent === i + 1));
      const next = leaves.find((x) => !CLOSED.has(x.state));
      if (!next) return [];
      const stage = next.parent !== undefined ? p.points[next.parent - 1]!.label : '';
      return [
        {
          path: p.id,
          area: p.area,
          title: p.title,
          stage: 'doing',
          icon: { kind: 'emoji', value: '🦀' },
          points: [
            {
              index: p.points.indexOf(next) + 1,
              key: next.key,
              label: next.label,
              stage_index: 0,
              stage_label: stage,
              xp: 10,
              ...(next.link ? { link: next.link } : {}),
              ...(next.safety ? { safety: true } : {}),
              // the engine's word for an exercise learned with its result (`learn_next_needs_result`)
              ...(needsResult(next.note) ? { needs_result: true } : {}),
            },
          ],
        },
      ];
    });
    return {
      ...HEAD,
      kind: 'tasks.learn_next',
      items: [...items, { path: 'vault-secret/lernpfad', area: 'vault-secret', title: 'SECRET-MARKER', points: [{ index: 1, key: 'x', label: 'SECRET-MARKER' }] }],
      partial: false,
    };
  }

  async learnHistory(since: string, until: string): Promise<LearnSeries> {
    this.reachable();
    if (!this.learnRoutes) throw new HubRefused(403, 'not_for_devices', 'this route is not released for devices');
    const first = dayFrom(-20);
    const points: Record<string, unknown>[] = [];
    for (let d = since < first ? first : since; d <= until; d = nextDay(d)) {
      const f = this.learnLog.get(d) ?? { learned: 0, seen: 0, xp: 0, doneH: 0 };
      points.push({ date: d, learned: f.learned, seen: f.seen, dropped: 0, xp: f.xp, done_h: f.doneH, days: f.learned + f.seen > 0 ? 1 : 0, paths: [] });
    }
    // The streak as the engine counts it: learning days in a row up to today, or up to yesterday while today has none.
    const learns = (d: string) => {
      const f = this.learnLog.get(d);
      return f !== undefined && f.learned + f.seen > 0;
    };
    const back = learns(dayFrom(0)) ? 0 : 1;
    let current = 0;
    while (current < 400 && learns(dayFrom(-back - current))) current += 1;
    let longest = 0;
    for (let run = 0, n = -60; n <= 0; n += 1) {
      run = learns(dayFrom(n)) ? run + 1 : 0;
      longest = Math.max(longest, run);
    }
    const doc = { ...HEAD, kind: 'tasks.learn_history', since, until, step: 'day', first, streak: { current, longest }, points, paths: [], partial: false };
    return learnSeries(doc);
  }

  async path(id: string): Promise<PathDetail> {
    this.reachable();
    return pathDetail(this.pathDoc(id), this.classes());
  }

  pathDoc(id: string): Record<string, unknown> {
    const p = this.learning.find((x) => x.id === id);
    if (!p) throw new HubRefused(404, 'not_found', `no such path: ${id}`);
    const nodes = p.points.map((pt, i) => {
      const index = i + 1;
      const below = this.leaves(p, index);
      const children = p.points.filter((x) => x.parent === index).length;
      let depth = 0;
      for (let up = pt.parent; up !== undefined; up = p.points[up - 1]?.parent) depth += 1;
      return {
        index,
        key: pt.key,
        ...(pt.parent !== undefined ? { parent: pt.parent } : {}),
        depth,
        state: pt.state,
        derived: children > 0 ? (below.every((x) => CLOSED.has(x.state)) ? 'learned' : 'open') : pt.state,
        children,
        label: pt.label,
        progress: this.progressOf(below),
        ...(pt.link ? { link: pt.link } : pt.file && this.linkedFiles ? { link: pt.file } : {}),
        ...(pt.note ? { note: pt.note } : {}),
        ...(pt.reason ? { reason: pt.reason } : {}),
        // the engine's word for a leaf learned with its result (`path_needs_result`, `exercise.needs_result` there)
        ...(this.pathNeedsResult && children === 0 && needsResult(pt.note) ? { needs_result: true } : {}),
      };
    });
    return { ...HEAD, kind: 'tasks.path', path: this.pathEntry(p), body: 'Vom Einstieg bis Async.', nodes, ...(this.linkedFiles ? listed(id) : {}) };
  }

  /** A tick of today in the series: learned and seen count up, opening one again counts it down (a difference). */
  private countToday(was: string, now: string): void {
    const today = dayFrom(0);
    const f = this.learnLog.get(today) ?? { learned: 0, seen: 0, xp: 0, doneH: 0 };
    const step = (state: string, by: number) => {
      if (state === 'learned') {
        f.learned += by;
        f.xp += 10 * by;
      } else if (state === 'seen') {
        f.seen += by;
        f.xp += 5 * by;
      }
    };
    step(was, -1);
    step(now, 1);
    this.learnLog.set(today, f);
  }

  private result(ok: boolean, id: string | null, error?: { code: string; message: string }, started: unknown[] = []): unknown {
    return {
      ...HEAD,
      kind: 'tasks.result',
      digest: 'fake',
      dry_run: false,
      ok,
      results: [
        {
          n: 1,
          op: 'x',
          ok,
          ...(id ? { id } : {}),
          ...(started.length > 0 ? { routines_started: started } : {}),
          ...(error ? { error: { ...error, retryable: false } } : {}),
        },
      ],
    };
  }

  /** `tasks.decisions` of invented sessions; the one of the area that stays on the PC the hub cuts away. */
  async decisions(): Promise<unknown> {
    this.reachable();
    const items = this.decided.map((d) => ({
      id: d.id,
      area: d.area,
      title: d.title,
      question: d.question,
      why: d.why,
      weight: d.weight,
      reversible: true,
      decided: d.decided,
      status: d.answer === null ? 'open' : d.answer === 1 ? 'ok' : 'other',
      options: d.options.map((text, i) => ({ n: i + 1, text, ai: i === 0, chosen: d.answer === i + 1 })),
      etag: `d${d.version}`,
    }));
    return { ...HEAD, kind: 'tasks.decisions', items, open_count: items.filter((d) => d.status === 'open').length, partial: false };
  }

  /** The invented decisions; `answer` is the number of the picked option (1 is what the session did). */
  decided = [
    { id: 'kitchen/dec/2026-12-20_tap-washer', area: 'kitchen', title: 'Washer for the tap', question: 'Which washer?', why: 'The old one was this size.', weight: 'normal', decided: '2026-12-20T10:00:00+01:00', options: ['Rubber', 'Ceramic cartridge'], answer: null as number | null, version: 1 },
    { id: 'kitchen/dec/2026-12-21_boiler', area: 'kitchen', title: 'Descale the boiler now', question: 'Now or in spring?', why: 'The water is hard.', weight: 'important', decided: '2026-12-21T10:00:00+01:00', options: ['Now', 'In spring'], answer: null as number | null, version: 1 },
  ];

  calendars: FakeCalendar[] | null = [
    {
      id: 'cal-1',
      name: 'Team calendar',
      ok: true,
      events: [
        { key: 'a', date: dayFrom(0), all_day: false, start: '08:30', end: '09:00', title: 'Standup', link: 'https://meet.example.com/standup' },
        { key: 'b', date: dayFrom(0), all_day: false, start: '20:00', end: '21:00', title: 'Late call' },
        { key: 'c', date: dayFrom(1), all_day: true, title: 'Company day' },
      ],
    },
  ];

  /** `calendar_released`: the events of the window, with what the hub would never send, so the page drops it too. */
  async released(query: string): Promise<unknown> {
    this.reachable();
    if (!this.calendars) throw new HubRefused(403, 'not_for_devices', 'this route is not released for devices');
    const q = new URLSearchParams(query);
    const [from, to] = [q.get('from')!, q.get('to')!];
    const sources = this.calendars.map((s) => ({ ...s, path: 'SECRET-MARKER', events: s.events.filter((e) => e.date >= from && e.date <= to).map((e) => ({ ...e, description: 'SECRET-MARKER' })) }));
    return { ...HEAD, kind: 'hub.calendar_released', from, to, sources };
  }

  worktimeRoute = true;
  workEntries: FakeWork[] = [];

  /** `worktime`: the times of the work entries of a day. One of a private area the hub cuts; it is here so the page drops it too. */
  async worktime(date: string): Promise<unknown> {
    this.reachable();
    if (!this.worktimeRoute) throw new HubRefused(403, 'not_for_devices', 'this route is not released for devices');
    const secret: FakeWork = { id: `vault-secret/${date}#1`, area: 'vault-secret', date, start: '00:00', end: '00:01', etag: 'SECRET-MARKER' };
    return { ...HEAD, kind: 'tasks.time_entries', items: [secret, ...this.workEntries.filter((e) => e.date === date)] };
  }

  /** The version of a day is that of its file: every write to it makes a new one. */
  private workWritten(area: string, date: string): void {
    const etag = `w${this.newWork++}`;
    for (const e of this.workEntries) if (e.area === area && e.date === date) e.etag = etag;
  }
  private newWork = 1;

  /** Whether this hub takes an own sentence as the answer of a phone. */
  decisionOther = true;
  /** The own sentences that arrived. */
  ownAnswers: string[] = [];

  /** The working orders the phone moved in, by area. */
  orders = new Map<string, string[]>();
  /** How many files a move says it writes. */
  orderWrites = 1;
  /** The reason the fake engine refuses the next moves with, as the hub passes it on; null: it moves. */
  orderRefusal: { key: string; task: string } | null = null;
  /** The moves that were sent and written (not the dry runs). */
  moves: ReorderOp[] = [];

  /** `reorder` in the working order: like the engine, on the version of the moved task, with the way back. */
  async reorder(_clientOpId: string, op: ReorderOp, dryRun: boolean): Promise<unknown> {
    const doc = (await this.workOrder(op.area, 'default')) as { entries: { id: string }[] };
    const no = (code: string): unknown => ({ kind: 'tasks.result', ok: false, results: [{ ok: false, error: { code } }] });
    const task = this.tasks.find((t) => t.id === op.id);
    if (!task) return no('not_found');
    if (op.if_match !== `e${task.etag}`) return no('conflict');
    if (this.orderRefusal) return { kind: 'tasks.result', ok: false, results: [{ ok: false, error: { code: 'conflict', details: this.orderRefusal } }] };
    const ids = doc.entries.map((e) => e.id);
    const from = ids.indexOf(op.id);
    const next = ids.filter((id) => id !== op.id);
    const near = next.indexOf(op.before ?? op.after ?? '');
    if (from < 0 || near < 0) return no('invalid_argument');
    next.splice(op.before !== undefined ? near : near + 1, 0, op.id);
    const back = from > 0 ? { after: ids[from - 1] } : { before: ids[1] };
    if (!dryRun) {
      this.orders.set(op.area, next);
      this.moves.push(op);
      task.etag += 1;
      this.rev += 1;
    }
    return {
      kind: 'tasks.result',
      ok: true,
      results: [{ ok: true, writes: this.orderWrites, ...(dryRun ? {} : { inverse: { op: 'reorder', id: op.id, ...back, basis: 'work_order', area: op.area, if_match: `e${task.etag}` } }) }],
    };
  }

  async questions(path?: string): Promise<unknown> {
    this.reachable();
    if (!this.questionRoute) throw new HubRefused(403, 'not_for_devices', 'this route is not released for devices');
    if (this.questionsFail) throw new HubRefused(503, 'busy', 'the hub is busy');
    const today = dayFrom(0);
    const here = this.asked.filter((q) => path === undefined || q.path === path);
    const state = (q: FakeQuestion): string => (q.due === undefined ? 'new' : q.due <= today ? 'due' : 'later');
    const head = (q: FakeQuestion) => ({ path: q.path, area: q.path.split('/')[0], title: q.title, ...(q.pathDone ? { path_done: true } : {}) });
    const items = here.map((q) => ({
      ...head(q),
      index: this.asked.filter((x) => x.path === q.path).indexOf(q) + 1,
      key: q.key,
      text: q.text,
      ...(q.answer ? { answer: q.answer } : {}),
      state: state(q),
      ...(q.answered ? { answered: q.answered, known: q.known, due: q.due } : {}),
      streak: q.streak,
    }));
    const paths = [...new Map(here.map((q) => [q.path, q])).values()].map((first) => {
      const of = here.filter((q) => q.path === first.path);
      const later = of.flatMap((q) => (q.due && q.due > today ? [q.due] : [])).sort();
      return { ...head(first), total: of.length, due: of.filter((q) => state(q) === 'due').length, new: of.filter((q) => state(q) === 'new').length, ...(later[0] ? { next_due: later[0] } : {}) };
    });
    // The engine puts what is due first, then cuts.
    const order = ['due', 'later', 'new'];
    items.sort((a, b) => order.indexOf(a.state) - order.indexOf(b.state));
    const cut = path === undefined && items.length > this.questionLimit;
    return { ...HEAD, kind: 'tasks.learn_questions', today, items: cut ? items.slice(0, this.questionLimit) : items, paths, truncated: cut, partial: false };
  }

  async answerQuestion(_clientOpId: string, op: QuestionOp): Promise<unknown> {
    this.reachable();
    if (!this.questionRoute) throw new HubRefused(403, 'not_for_devices', 'this operation, or one of its fields, is not released for devices');
    if (this.dropNextAnswer) {
      this.dropNextAnswer = false;
      throw new AnswerLost();
    }
    this.questionAnswers.push(op);
    const q = this.asked.find((x) => x.path === op.id && x.key === op.key);
    if (!q) return { kind: 'tasks.result', ok: false, results: [{ ok: false, error: { code: 'not_found' } }] };
    const today = dayFrom(0);
    // The answer of the same day is replaced; an earlier one counts on.
    if (q.answered !== today) q.before = q.streak;
    q.answered = today;
    q.known = op.known;
    q.streak = op.known ? q.before + 1 : 0;
    q.due = dayFrom(op.known ? ([7, 28][q.streak - 1] ?? 84) : 1);
    this.rev += 1;
    if (this.loseNextAnswer) {
      this.loseNextAnswer = false;
      throw new AnswerLost();
    }
    return {
      kind: 'tasks.result',
      ok: true,
      results: [{ ok: true, id: q.path, outcome: 'changed', question: { key: q.key, text: q.text, state: 'later', answered: today, known: q.known, streak: q.streak, due: q.due } }],
    };
  }

  private apply(op: Op): unknown {
    if (op.op === 'time_add') {
      if (!this.worktimeRoute) return this.result(false, null, { code: 'not_for_devices', message: 'not for devices' });
      const n = this.workEntries.filter((e) => e.area === op.area && e.date === op.date).length + 1;
      const { type: _type, ...times } = op.entry;
      const id = `${op.area}/${op.date}#${n}`;
      this.workEntries.push({ id, area: op.area, date: op.date, ...times, etag: '' });
      this.workWritten(op.area, op.date);
      return this.result(true, id);
    }
    if (op.op === 'time_set') {
      const e = this.workEntries.find((x) => x.id === op.id);
      if (!e) return this.result(false, null, { code: 'not_found', message: 'no such entry' });
      if (op.if_match !== e.etag) return this.result(false, op.id, { code: 'conflict', message: 'the day changed' });
      e.end = op.patch.end;
      delete e.open;
      this.workWritten(e.area, e.date);
      return this.result(true, op.id);
    }
    if (op.op === 'decision_answer') {
      const d = this.decided.find((x) => x.id === op.id);
      if (!d) return this.result(false, null, { code: 'not_found', message: 'no such decision' });
      if (op.if_match !== `d${d.version}`) return this.result(false, op.id, { code: 'conflict', message: 'the decision changed' });
      if ('other' in op.choice) {
        if (!this.decisionOther) return this.result(false, op.id, { code: 'not_for_devices', message: 'no own words from a device' });
        this.ownAnswers.push(op.choice.other);
        // No option is ticked: the sentence is the answer.
        d.answer = 0;
        d.version += 1;
        return this.result(true, op.id);
      }
      const n = 'ok' in op.choice ? 1 : op.choice.option;
      if (n > d.options.length) return this.result(false, op.id, { code: 'invalid_argument', message: `there is no option ${n}` });
      d.answer = n;
      d.version += 1;
      return this.result(true, op.id);
    }
    if (op.op === 'entry_add' || op.op === 'entry_set') {
      const listId = op.op === 'entry_add' ? op.list : op.id.split('/')[0];
      const l = this.checklists.find((x) => x.id === listId);
      // A list the phone may not see is not there for it, like the hub's answer.
      if (!this.listReleased(l)) return this.result(false, null, { code: 'not_found', message: '' });
      if (op.op === 'entry_add') {
        // Like the engine: an id that is taken makes no second entry.
        const slug = op.id.slice(l.id.length + 1);
        if (l.entries.some((x) => x.slug === slug)) return this.result(false, null, { code: 'exists', message: `the id ${op.id} is taken` });
        l.entries.unshift({ slug, title: op.title, version: 1 });
        return this.result(true, `${l.id}/${slug}`);
      }
      const e = l.entries.find((x) => `${l.id}/${x.slug}` === op.id);
      if (!e) return this.result(false, null, { code: 'not_found', message: 'no such entry' });
      if (op.if_match !== undefined && op.if_match !== `e${e.version}`) return this.result(false, op.id, { code: 'conflict', message: 'the entry changed' });
      if (op.done) e.done = '2026-12-23';
      else delete e.done;
      e.version += 1;
      return this.result(true, op.id);
    }
    if (op.op === 'meeting_capture') {
      const m = this.gatherings.find((x) => x.id === op.id);
      if (!m) return this.result(false, null, { code: 'not_found', message: 'no such meeting' });
      const at = op.entry.at ?? '12:00';
      if ('asset' in op.entry) {
        // Like the engine: the file must be there, and the line is a link to it.
        const asset = op.entry.asset;
        if (!this.uploads.some((u) => u.id === m.id && `${u.kind === 'image' ? 'assets/images' : 'assets/audio'}/${u.name}` === asset))
          return this.result(false, m.id, { code: 'invalid_argument', message: `the meeting has no asset ${asset}` });
        const name = asset.split('/').pop() ?? asset;
        m.minutes.push(op.entry.kind === 'photo' ? `${at} ![${name}](${asset})` : `${at} [Audio: ${name}](${asset})`);
        return this.result(true, m.id);
      }
      const words: Record<string, string> = { task: 'Aufgabe: ', decision: 'Beschluss: ', question: 'Frage: ', text: '' };
      m.minutes.push(`${at} ${words[op.entry.kind] ?? ''}${op.entry.text}`);
      return this.result(true, m.id);
    }
    if (op.op === 'meeting_attend') {
      const m = this.gatherings.find((x) => x.id === op.id);
      // Like the hub: the people of an area that is not public are not for this phone.
      if (!m || CLASSES[m.area] !== 'public') return this.result(false, null, { code: 'not_found', message: 'no such meeting' });
      const person = m.people?.find((x) => x.name === op.name);
      if (!person) return this.result(false, m.id, { code: 'not_found', message: 'no such participant' });
      person.present = op.present;
      return this.result(true, m.id);
    }
    // Like the hub: a phone writes a contact only where its data is released (here: a public area).
    if (op.op === 'contact_new') {
      if (CLASSES[op.area] !== 'public') return this.result(false, null, { code: 'forbidden', message: 'area not open to this device' });
      let id = `${op.area}/${slugOf(op.name)}`;
      for (let n = 2; this.people.some((c) => c.id === id); n += 1) id = `${op.area}/${slugOf(op.name)}-${n}`;
      const c: FakeContact = { id, area: op.area, name: op.name, emails: [], phones: [], tags: [], notes: '', etag: 1 };
      this.setFields(c, op.fields ?? {});
      this.people.push(c);
      return this.result(true, id);
    }
    if (op.op === 'contact_set') {
      const c = this.people.find((x) => x.id === op.id);
      if (!c || CLASSES[c.area] !== 'public') return this.result(false, null, { code: 'not_found', message: 'no such contact' });
      if (op.if_match !== undefined && op.if_match !== `c${c.etag}`) return this.result(false, c.id, { code: 'conflict', message: 'the file changed since it was read' });
      this.setFields(c, op.patch);
      c.etag += 1;
      return this.result(true, c.id);
    }
    if (op.op === 'node_set') {
      const p = this.learning.find((x) => x.id === op.id);
      const pt = p?.points.find((x) => x.key === op.point);
      if (!p || !pt) return this.result(false, null, { code: 'not_found', message: 'no such point' });
      if (op.if_match !== undefined && op.if_match !== `e${p.etag}`)
        return this.result(false, p.id, { code: 'conflict', message: 'the file changed since it was read' });
      if ((op.state === 'seen' || op.state === 'dropped') && !op.reason)
        return this.result(false, p.id, { code: 'invalid_argument', message: 'node_set: seen and dropped need a reason' });
      if (pt.safety && (op.state === 'learned' || op.state === 'seen') && op.ack !== true)
        return this.result(false, p.id, { code: 'invalid_argument', message: 'node_set: a {safety} point needs ack' });
      // The engine writes the result first, then the state; a refused state leaves the note as it was (one call).
      let note = pt.note;
      if (op.result !== undefined) {
        if (!this.nodeResult) return this.result(false, p.id, { code: 'invalid_argument', message: 'node_set: unknown field result' });
        // Like the engine: a result is one line (a line of its own would stand in the block of the point).
        if (/[\r\n\v\f\u0085\u2028\u2029]/.test(op.result))
          return this.result(false, p.id, { code: 'invalid_argument', message: 'node_set: result must be one line' });
        if (!hasBlock(note)) return this.result(false, p.id, { code: 'invalid_argument', message: 'the point has no exercise block (a note with **Aufgabe:**)' });
        note = withResult(note!, op.result);
      }
      if (this.nodeResult && op.state === 'learned' && needsResult(note))
        return this.result(false, p.id, { code: 'invalid_argument', message: 'learned needs a result: write the **Ergebnis:** line under the point (LP-04)' });
      pt.note = note;
      const was = pt.state;
      pt.state = op.state;
      this.countToday(was, op.state);
      if (op.reason) pt.reason = op.reason;
      else delete pt.reason;
      p.etag += 1;
      return this.result(true, p.id);
    }
    if (op.op === 'new') {
      if (CLASSES[op.area] !== 'public' && CLASSES[op.area] !== 'internal')
        return this.result(false, null, { code: 'forbidden', message: 'area not open to this device' });
      let id = `${op.area}/${slugOf(op.title)}`;
      for (let n = 2; this.tasks.some((t) => t.id === id); n += 1) id = `${op.area}/${slugOf(op.title)}-${n}`;
      this.tasks.push({ id, area: op.area, title: op.title, status: 'open', body: op.body ?? '', etag: 1 });
      return this.result(true, id);
    }
    const t = this.tasks.find((x) => x.id === op.id);
    if (!t) return this.result(false, null, { code: 'not_found', message: 'no such task' });
    if (op.op === 'done') {
      if (op.confirm !== `done:${t.id}:e${t.etag}`)
        return this.result(false, t.id, { code: 'conflict', message: 'the task changed since the preview' });
      t.status = 'done';
      t.doneOn = dayFrom(0);
      t.etag += 1;
      // The routines that waited for this finish get their first due date, like the engine's `routines_started`.
      const started = this.tasks.filter((x) => x.repeatAfter === t.id && x.due === undefined);
      for (const r of started) {
        r.due = dayFrom(14);
        r.etag += 1;
      }
      return this.result(true, t.id, undefined, started.map((r) => ({ id: r.id, due: r.due, after: t.id })));
    }
    if (op.if_match !== undefined && op.if_match !== `e${t.etag}`)
      return this.result(false, t.id, { code: 'conflict', message: 'the file changed since it was read' });
    if (op.op === 'set') {
      if ('status' in op.patch) t.status = op.patch.status;
      else {
        const refused = remindSet(t, op.patch);
        if (refused !== null) return this.result(false, t.id, { code: 'invalid_argument', message: refused });
      }
    }
    if (op.op === 'answer') {
      const q = (t.questions ?? []).find((x) => x.key === op.question);
      if (!q || op.option < 1 || op.option > q.options.length)
        return this.result(false, t.id, { code: 'invalid_argument', message: 'no such option' });
      q.chosen = op.option;
    }
    t.etag += 1;
    return this.result(true, t.id);
  }

  async write(clientOpId: string, op: Op): Promise<OpOutcome> {
    this.reachable();
    this.writes.push({ clientOpId, op });
    // A hub that releases only the status of a `set` to a device refuses the whole request, like `device_refusal`.
    if ((this.statusOnlyHub && op.op === 'set' && !('status' in op.patch)) || (this.noEntryIds && op.op === 'entry_add'))
      throw new HubRefused(403, 'not_for_devices', 'this operation, or one of its fields, is not released for devices');
    // The same `client_op_id` twice gets the first answer again, like a hub that tells a repeat.
    const before = this.seen.get(clientOpId);
    if (before) return before;
    const outcome = opOutcome(this.apply(op));
    this.seen.set(clientOpId, outcome);
    if (outcome.ok) this.rev += 1;
    if (this.loseNextAnswer) {
      this.loseNextAnswer = false;
      throw new AnswerLost();
    }
    return outcome;
  }

  async upload(id: string, file: Blob, name: string, kind?: UploadKind): Promise<OpOutcome> {
    this.reachable();
    if (this.refuseNextUpload) {
      this.refuseNextUpload = false;
      throw new HubRefused(409, 'vault_changed', 'another vault was chosen while the file was on its way: nothing was attached');
    }
    const area = id.split('/')[0]!;
    // An entry of a list: a photo only, and only of a list the phone may see (the hub's `DeviceTarget::Entry`).
    if (isEntryId(id)) {
      const l = this.checklists.find((x) => id.startsWith(`${x.id}/`));
      const e = l?.entries.find((x) => `${l.id}/${x.slug}` === id);
      if (!this.listReleased(l) || !e || kind !== 'image') throw new HubRefused(404, 'not_found', 'no such task');
      if (this.uploads.some((u) => u.id === id && u.name === name)) return opOutcome(this.result(false, id, { code: 'exists', message: 'attach: the task has an asset of this name already' }));
      this.uploads.push({ id, name, type: file.type, size: file.size, kind });
      e.version += 1;
      return opOutcome(this.result(true, id));
    }
    // Like the hub: a phone attaches to a meeting only an image or an audio file (tasks-desktop, upload.rs).
    const meeting = this.gatherings.find((x) => x.id === id);
    if (meeting) {
      if (kind !== 'image' && kind !== 'audio') throw new HubRefused(403, 'not_for_devices', 'a phone attaches only to a task');
      if (this.uploads.some((u) => u.id === id && u.name === name && u.kind === kind))
        return opOutcome(this.result(false, id, { code: 'exists', message: 'attach: the task has an asset of this name already' }));
      this.uploads.push({ id, name, type: file.type, size: file.size, kind });
      const done = opOutcome(this.result(true, id));
      if (this.loseNextUploadAnswer) {
        this.loseNextUploadAnswer = false;
        throw new AnswerLost();
      }
      return done;
    }
    // As the hub answers a phone: an area that is not released is not there, a finished task is none any more.
    if (this.withdrawn.has(area)) throw new HubRefused(404, 'not_found', 'no such task');
    const t = this.tasks.find((x) => x.id === id && x.status !== 'done');
    if (!t) return opOutcome(this.result(false, null, { code: 'not_found', message: 'no such task' }));
    // Like the hub for an upload with `exact=1`, as this page sends it (tasks.nvim b32f653): a name the task has already is `exists`,
    // nothing is attached a second time.
    if (this.uploads.some((u) => u.id === id && u.name === name))
      return opOutcome(this.result(false, id, { code: 'exists', message: 'attach: the task has an asset of this name already' }));
    this.uploads.push({ id, name, type: file.type, size: file.size });
    t.etag += 1;
    this.rev += 1;
    const outcome = opOutcome(this.result(true, id));
    if (this.loseNextAnswer || this.loseNextUploadAnswer) {
      this.loseNextAnswer = false;
      this.loseNextUploadAnswer = false;
      throw new AnswerLost();
    }
    return outcome;
  }

  async donePreview(id: string): Promise<DonePreview> {
    this.reachable();
    const t = this.tasks.find((x) => x.id === id);
    if (!t) throw new Error('not found');
    return donePreview({
      ...HEAD,
      kind: 'tasks.donepreview',
      digest: 'fake',
      id,
      to: 'Backlog',
      ...(t.status === 'done' ? { already: true } : { confirm: `done:${t.id}:e${t.etag}` }),
      ...(t.id === 'kitchen/fix-the-tap' ? { freed: ['garden/water-the-plants'] } : {}),
      // A ladder: the last round starts no next one (`ends_routine`), any other round names the due date of the next.
      ...(t.repeat !== undefined && t.repeat.split(',').length === (t.repeatStep ?? 1) ? { ends_routine: true } : {}),
      ...(t.repeat !== undefined && t.due !== undefined && t.repeat.split(',').length !== (t.repeatStep ?? 1)
        ? { next_round: { due: dayFrom(7) } }
        : {}),
    });
  }
}

/**
 * A reminder changed as the engine does it (tasks.nvim `mutate.lua`): `null` removes a key, taking the day away takes
 * the time with it, and a time without a day is refused. The reason of a refusal, or `null` once it is written.
 */
function remindSet(t: FakeTask, patch: RemindPatch): string | null {
  if (patch.remind != null && !isRemindDay(patch.remind)) return `remind must be a date, got ${patch.remind}`;
  if (patch.remind_at != null && !isRemindTime(patch.remind_at)) return `remind_at must be a time of day (HH:MM), got ${patch.remind_at}`;
  const day = 'remind' in patch ? patch.remind : t.remind;
  if (patch.remind_at != null && day == null) return 'remind_at needs a remind day: set remind=<date> too';
  if ('remind' in patch) {
    if (patch.remind === null) {
      delete t.remind;
      if (!('remind_at' in patch)) delete t.remindAt;
    } else if (patch.remind !== undefined) t.remind = patch.remind;
  }
  if ('remind_at' in patch) {
    if (patch.remind_at == null) delete t.remindAt;
    else t.remindAt = patch.remind_at;
  }
  return null;
}
