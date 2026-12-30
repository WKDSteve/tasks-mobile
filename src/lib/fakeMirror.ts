// The way "Mirror" of the fake build: a place that exists only in memory, beside the synthetic vault. It reaches no
// network and knows no account. The synthetic vault plays the PC: it writes its document there, and carries out the
// wishes when a test says so (`work`), never by itself. Only in `--mode fake` (e2e/bundle.spec.ts).

import type { FakeSource } from './fakeSource';
import type { MirrorWay, Wish } from './mirrorWay';
import { Unreachable } from './source';

/** What a test sets on the fake mirror. */
export interface FakeMirrorControls {
  /** The phone has no network. */
  offline: boolean;
  /** The next wish cannot be left. */
  failNextLeave: boolean;
  /** The person goes back out of the next setting up. */
  cancelNextSetUp: boolean;
  /** The next setting up fails with these words. */
  failNextSetUp: string | null;
  /** The next deleting of what the way keeps fails. */
  failNextForget: boolean;
  /** Wishes with these operations are refused by the PC. */
  refuse: string[];
  /** The PC writes no `documents`, as a hub that only knows the export file. */
  exportOnly: boolean;
  /** Merged over the document the next readings give (a tampered one). */
  over: Record<string, unknown> | null;
}

type Obj = Record<string, unknown>;

export class FakeMirror implements MirrorWay, FakeMirrorControls {
  offline = false;
  failNextLeave = false;
  cancelNextSetUp = false;
  failNextSetUp: string | null = null;
  failNextForget = false;
  refuse: string[] = [];
  exportOnly = false;
  over: Record<string, unknown> | null = null;
  /** Every wish left, in order; one left twice is there once. */
  readonly wishes: Wish[] = [];
  private readonly answers = new Map<string, string>();
  private written: Obj | null = null;
  /** The age of the document in minutes when it is written: the PC writes it now and then, not at every reading. */
  ageMinutes = 5;

  constructor(
    private readonly vault: FakeSource,
    private readonly now: () => Date,
  ) {}

  async setUp(): Promise<boolean> {
    if (this.cancelNextSetUp) {
      this.cancelNextSetUp = false;
      return false;
    }
    if (this.failNextSetUp !== null) {
      const message = this.failNextSetUp;
      this.failNextSetUp = null;
      throw new Error(message);
    }
    return true;
  }

  private reached(): void {
    if (this.offline) throw new Unreachable();
  }

  async read(): Promise<string> {
    this.reached();
    this.written ??= this.write(this.ageMinutes);
    return JSON.stringify({ ...this.written, ...this.over });
  }

  async leave(wish: Wish): Promise<void> {
    this.reached();
    if (this.failNextLeave) {
      this.failNextLeave = false;
      throw new Error('not taken');
    }
    if (!this.wishes.some((w) => w.id === wish.id)) this.wishes.push(JSON.parse(JSON.stringify(wish)) as Wish);
  }

  async results(ids: readonly string[]): Promise<string[]> {
    this.reached();
    return ids.flatMap((id) => this.answers.get(id) ?? []);
  }

  online(): boolean {
    return !this.offline;
  }

  async forget(): Promise<void> {
    if (this.failNextForget) {
      this.failNextForget = false;
      throw new Error('not deleted');
    }
  }

  /** The PC looks at the mirror: carries out every new wish once, leaves the results, and writes its document anew. */
  async work(): Promise<void> {
    for (const wish of this.wishes) {
      if (this.answers.has(wish.id)) continue;
      const outcome = this.refuse.includes(wish.op.op)
        ? ({ ok: false, code: 'forbidden', message: '' } as const)
        : await this.vault.write(wish.id, wish.op);
      this.answers.set(
        wish.id,
        JSON.stringify({
          kind: 'tasks.wish_result',
          schema: 1,
          id: wish.id,
          ...(outcome.ok ? { outcome: 'applied' } : { outcome: outcome.code === 'conflict' ? 'conflict' : 'refused', code: outcome.code, message: outcome.message }),
        }),
      );
    }
    this.publish();
  }

  /** The PC writes its document anew. */
  publish(ageMinutes = 0): void {
    this.written = this.write(ageMinutes);
  }

  /** The export file of the released areas, with the documents of the routes a phone reads, cut the same way. */
  private write(ageMinutes: number): Obj {
    const v = this.vault;
    const areas = v.areasDoc().areas.filter((a) => a.data_class === 'public' || a.data_class === 'internal');
    const names = new Set(areas.map((a) => a.name));
    const cut = (value: unknown): unknown => {
      if (Array.isArray(value)) return value.filter((x) => released(x)).map(cut);
      if (typeof value !== 'object' || value === null) return value;
      return Object.fromEntries(Object.entries(value).map(([k, x]) => [k, cut(x)]));
    };
    const released = (x: unknown): boolean => {
      if (typeof x === 'string') return !/^[\w.-]+\/[\w.-]+$/.test(x) || names.has(x.split('/')[0]!);
      if (typeof x !== 'object' || x === null) return true;
      const { area, id, name, path, by_status: counts } = x as Obj;
      if (typeof area === 'string' && !names.has(area)) return false;
      if (counts !== undefined) return names.has(String(name));
      return [id, path].every((y) => typeof y !== 'string' || released(y));
    };
    const snapshot = cut(v.snapshotDoc()) as { tasks: { id: string; area: string }[] };
    snapshot.tasks = snapshot.tasks.filter((t) => t.id.startsWith(`${t.area}/`));
    const next = v.nextDoc() as { task?: unknown; alternatives: unknown[] };
    const [task, ...alternatives] = [next.task, ...next.alternatives].filter((x) => x !== undefined && released(x));
    const meetings = cut(v.meetingsDoc()) as { items: { id: string }[] };
    const contacts = cut(v.contactsDoc()) as { items: { id: string }[] };
    const paths = cut(v.pathsDoc()) as { items: { id: string }[] };
    const each = (list: { id: string }[], doc: (id: string) => unknown) => list.map((x) => cut(doc(x.id)));
    return {
      kind: 'tasks.phone_export',
      schema: 1,
      classes_asked: true,
      exported_at: new Date(this.now().getTime() - ageMinutes * 60_000).toISOString(),
      areas,
      snapshot,
      next: { ...next, task, alternatives },
      ...(this.exportOnly
        ? {}
        : {
            documents: {
              task: each(snapshot.tasks, (id) => v.taskDoc(id)),
              paths,
              path: each(paths.items, (id) => v.pathDoc(id)),
              learn_next: cut(v.learnNextDoc()),
              meetings,
              meeting: each(meetings.items, (id) => v.meetingDoc(id)),
              contacts,
              contact: each(contacts.items, (id) => v.contactDoc(id)),
            },
          }),
    };
  }
}
