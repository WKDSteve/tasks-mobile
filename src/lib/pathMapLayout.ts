// The competence map on the phone, drawn (concept "Kompetenzkarte"): every path a box, every `requires` an arrow from
// the requirement down to the path that builds on it. Top to bottom, since a phone is narrow: a row per step of the
// longest chain, two boxes side by side fit 360 px. Whether a requirement is met, the stage and the circles are the
// engine's (MOB-05); this file only places them. A requirement this phone may not see (`id` null) is a neutral box
// without title or id, one per requirement (two of them may be the same thing; the phone cannot know, and must not).

import type { PathBrief, PathMapData, PathRequire, PathStage } from './types';

export const BOX = { w: 148, h: 60 } as const;
const COL_GAP = 16;
const ROW_GAP = 52;
const PAD = 16;

/** What a box stands for: a path, a project or path it requires, one this phone may not see, one that names nothing. */
export type BoxKind = 'path' | 'project' | 'hidden' | 'unknown';

export interface MapBox {
  key: string;
  kind: BoxKind;
  /** The path of a `path` box (a tap opens it). */
  path: PathBrief | null;
  /** The title (empty for a hidden box). */
  title: string;
  stage: PathStage | null;
  /** An open soft requirement: a hint only. */
  softOpen: boolean;
  /** Part of a circle of requirements. */
  cycle: boolean;
  row: number;
  x: number;
  y: number;
}

export interface MapEdge {
  key: string;
  from: string;
  to: string;
  gate: PathRequire['gate'];
  met: boolean;
  /** Both ends in one circle: drawn red. */
  bad: boolean;
  d: string;
}

export interface MapLayout {
  boxes: MapBox[];
  edges: MapEdge[];
  width: number;
  height: number;
}

interface Node {
  box: MapBox;
  deps: string[];
}

/**
 * Lay out the map. `titles`: id to title of the projects and paths the phone knows; `hideDone`: finished paths left
 * out (no box, no arrow to them).
 */
export function layoutPathMap(data: PathMapData, titles: ReadonlyMap<string, string>, hideDone: boolean): MapLayout {
  const shown = data.paths.filter((p) => !(hideDone && p.stage === 'done'));
  const all = new Set(data.paths.map((p) => p.id));
  const nodes = new Map<string, Node>();
  const order: string[] = [];
  const circle = new Map<string, number>();
  data.cycles.forEach((c, i) => {
    for (const id of c) if (!circle.has(id)) circle.set(id, i);
  });
  const add = (key: string, box: Omit<MapBox, 'key' | 'row' | 'x' | 'y'>): Node => {
    let node = nodes.get(key);
    if (!node) {
      node = { box: { key, ...box, row: 0, x: 0, y: 0 }, deps: [] };
      nodes.set(key, node);
      order.push(key);
    }
    return node;
  };
  for (const p of shown) {
    add(`p:${p.id}`, {
      kind: 'path',
      path: p,
      title: p.title,
      stage: p.stage,
      softOpen: p.requires.some((r) => r.gate === 'soft' && !r.met),
      cycle: circle.has(p.id),
    });
  }
  const edges: Omit<MapEdge, 'd'>[] = [];
  for (const p of shown) {
    const to = `p:${p.id}`;
    p.requires.forEach((r, i) => {
      let from: string;
      if (r.id === null) {
        from = `h:${p.id}:${i}`;
        add(from, { kind: 'hidden', path: null, title: '', stage: null, softOpen: false, cycle: false });
      } else if (r.kind === 'path' && all.has(r.id)) {
        from = `p:${r.id}`;
        // A finished path left out: no arrow to it.
        if (!nodes.has(from)) return;
      } else if (r.kind === 'project' || r.kind === 'path') {
        from = `j:${r.id}`;
        add(from, { kind: 'project', path: null, title: titles.get(r.id) ?? r.id, stage: null, softOpen: false, cycle: false });
      } else {
        from = `u:${r.id}`;
        add(from, { kind: 'unknown', path: null, title: r.id, stage: null, softOpen: false, cycle: false });
      }
      nodes.get(to)!.deps.push(from);
      const a = circle.get(r.id ?? '');
      edges.push({ key: `${from}>${to}:${i}`, from, to, gate: r.gate, met: r.met, bad: a !== undefined && a === circle.get(p.id) });
    });
  }

  // Rows: the longest chain from a root. An arrow back into the chain being followed (a circle) counts as none, so
  // the page never hangs on one, named by the engine or not.
  const row = new Map<string, number>();
  const busy = new Set<string>();
  const rowOf = (key: string): number => {
    const known = row.get(key);
    if (known !== undefined) return known;
    if (busy.has(key)) return -1;
    busy.add(key);
    let r = 0;
    for (const dep of nodes.get(key)!.deps) r = Math.max(r, rowOf(dep) + 1);
    busy.delete(key);
    row.set(key, r);
    return r;
  };
  const rows: string[][] = [];
  for (const key of order) {
    const r = rowOf(key);
    (rows[r] ??= []).push(key);
  }

  // Within a row: by the mean place of what they build on (fewer crossings), stable otherwise.
  const place = new Map<string, number>();
  rows.forEach((keys, r) => {
    if (r > 0) {
      const mean = (key: string) => {
        const deps = nodes.get(key)!.deps.filter((d) => place.has(d));
        return deps.length === 0 ? Number.POSITIVE_INFINITY : deps.reduce((s, d) => s + place.get(d)!, 0) / deps.length;
      };
      const means = new Map(keys.map((k) => [k, mean(k)] as const));
      keys.sort((a, b) => means.get(a)! - means.get(b)!);
    }
    keys.forEach((k, i) => place.set(k, i));
  });

  const widest = Math.max(1, ...rows.map((keys) => keys?.length ?? 0));
  const width = PAD * 2 + widest * BOX.w + (widest - 1) * COL_GAP;
  const boxes: MapBox[] = [];
  rows.forEach((keys, r) => {
    const used = keys.length * BOX.w + (keys.length - 1) * COL_GAP;
    const left = (width - used) / 2;
    keys.forEach((k, i) => {
      const box = nodes.get(k)!.box;
      box.row = r;
      box.x = left + i * (BOX.w + COL_GAP);
      box.y = PAD + r * (BOX.h + ROW_GAP);
      boxes.push(box);
    });
  });
  const height = rows.length === 0 ? 0 : PAD * 2 + rows.length * BOX.h + (rows.length - 1) * ROW_GAP;

  const at = new Map(boxes.map((b) => [b.key, b] as const));
  // Arrows into one box end side by side on its top edge, in the order of their start from left to right.
  const into = new Map<string, Omit<MapEdge, 'd'>[]>();
  for (const e of edges) into.set(e.to, [...(into.get(e.to) ?? []), e]);
  const shift = new Map<string, number>();
  for (const list of into.values()) {
    list.sort((a, b) => at.get(a.from)!.x - at.get(b.from)!.x);
    const step = Math.min(24, BOX.w / (list.length + 1));
    list.forEach((e, i) => shift.set(e.key, (i - (list.length - 1) / 2) * step));
  }
  return {
    boxes,
    edges: edges.map((e) => ({ ...e, d: curve(at.get(e.from)!, at.get(e.to)!, shift.get(e.key) ?? 0) })),
    width,
    height,
  };
}

/** An arrow from the bottom of `a` to the top of `b` (`shift` across); back up (a circle) it leaves at the side. */
function curve(a: MapBox, b: MapBox, shift: number): string {
  const x1 = a.x + BOX.w / 2;
  const x2 = b.x + BOX.w / 2 + shift;
  if (b.y > a.y) {
    const y1 = a.y + BOX.h;
    const y2 = b.y;
    const m = (y1 + y2) / 2;
    return `M${x1} ${y1} C${x1} ${m} ${x2} ${m} ${x2} ${y2}`;
  }
  const xa = a.x + BOX.w;
  const xb = b.x + BOX.w;
  const ya = a.y + BOX.h / 2;
  const yb = b.y + BOX.h / 2;
  const out = Math.max(xa, xb) + 40;
  return `M${xa} ${ya} C${out} ${ya} ${out} ${yb} ${xb} ${yb}`;
}

/** The ids and titles the map can name: the projects of the snapshot, finished projects and the paths. */
export function mapTitles(data: PathMapData, projects: readonly { id: string; title: string }[]): Map<string, string> {
  const titles = new Map<string, string>();
  for (const p of projects) titles.set(p.id, p.title);
  for (const p of data.doneProjects) titles.set(p.id, p.title);
  for (const p of data.paths) titles.set(p.id, p.title);
  return titles;
}
