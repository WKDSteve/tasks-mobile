// The competence map on the phone, drawn (concept "Kompetenzkarte"): every path a box, every `requires` an arrow from
// the requirement down to the path that builds on it. Top to bottom, since a phone is narrow: a row per step of the
// longest chain, two boxes side by side fit 360 px. Whether a requirement is met, the stage and the circles are the
// engine's (MOB-05); this file only places them. A requirement this phone may not see (`id` null) is a neutral box
// without title or id, one per requirement (two of them may be the same thing; the phone cannot know, and must not),
// right above the path that needs it.

import { needKind } from './pathMap';
import type { PathBrief, PathMapData, PathRequire, PathStage } from './types';

export const BOX = { w: 148, h: 60 } as const;
const COL_GAP = 16;
const ROW_GAP = 52;
const PAD = 16;

/**
 * What a box stands for: a path on the map, or a requirement without a box of its own, named by its kind
 * (`needKind`): a project, a path that is not on the map (`absent`), one this phone may not see (`hidden`), one that
 * names nothing or is broken (`unknown`).
 */
export type BoxKind = 'path' | 'project' | 'absent' | 'hidden' | 'unknown';

export interface MapBox {
  key: string;
  kind: BoxKind;
  /** The path of a `path` box (a tap opens it). */
  path: PathBrief | null;
  /** The title, or the id of an `unknown` one; empty for a hidden box and an unknown one without an id. */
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
  // A path the answer holds twice is drawn once (its arrows too).
  const seen = new Set<string>();
  const shown = data.paths.filter((p) => !(hideDone && p.stage === 'done') && !seen.has(p.id) && seen.add(p.id));
  const all = new Set(data.paths.map((p) => p.id));
  const nodes = new Map<string, Node>();
  const order: string[] = [];
  // Every circle an id is part of (it may be in more than one).
  const circles = new Map<string, Set<number>>();
  data.cycles.forEach((c, i) => {
    for (const id of c) circles.set(id, (circles.get(id) ?? new Set()).add(i));
  });
  const together = (a: string | null, b: string) => {
    const of = circles.get(b);
    return a !== null && of !== undefined && [...(circles.get(a) ?? [])].some((i) => of.has(i));
  };
  const add = (key: string, box: Omit<MapBox, 'key' | 'row' | 'x' | 'y' | 'path' | 'stage' | 'softOpen' | 'cycle'> & Partial<MapBox>): Node => {
    let node = nodes.get(key);
    if (!node) {
      node = { box: { path: null, stage: null, softOpen: false, cycle: false, ...box, key, row: 0, x: 0, y: 0 }, deps: [] };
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
      cycle: circles.has(p.id),
    });
  }
  const edges: Omit<MapEdge, 'd'>[] = [];
  for (const p of shown) {
    const to = `p:${p.id}`;
    p.requires.forEach((r, i) => {
      // One box per requirement where the phone cannot tell two apart (no id); one per id otherwise.
      const own = `${p.id}:${i}`;
      let from: string;
      switch (needKind(r)) {
        case 'hidden':
          from = `h:${own}`;
          add(from, { kind: 'hidden', title: '' });
          break;
        case 'unknown':
          from = `u:${r.id ?? own}`;
          add(from, { kind: 'unknown', title: r.id ?? '' });
          break;
        case 'project':
          from = `j:${r.id}`;
          add(from, { kind: 'project', title: titles.get(r.id!) ?? r.id! });
          break;
        default:
          if (all.has(r.id!)) {
            from = `p:${r.id}`;
            // A finished path left out: no arrow to it.
            if (!nodes.has(from)) return;
          } else {
            from = `a:${r.id}`;
            add(from, { kind: 'absent', title: titles.get(r.id!) ?? r.id! });
          }
      }
      nodes.get(to)!.deps.push(from);
      edges.push({ key: `${from}>${to}:${i}`, from, to, gate: r.gate, met: r.met, bad: together(r.id, p.id) });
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
  for (const key of order) rowOf(key);
  // A requirement without a box of its own stands right above the highest path that needs it, not all of them in the
  // first row (they would make it wide and the whole map small).
  const lowest = new Map<string, number>();
  for (const key of order) {
    for (const dep of nodes.get(key)!.deps) {
      if (nodes.get(dep)!.box.kind !== 'path') lowest.set(dep, Math.min(lowest.get(dep) ?? Infinity, row.get(key)! - 1));
    }
  }
  for (const [key, r] of lowest) row.set(key, Math.max(0, r));
  const rows: string[][] = [];
  for (const key of order) (rows[row.get(key)!] ??= []).push(key);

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

  const filled = rows.filter((keys) => keys !== undefined);
  const widest = Math.max(1, ...filled.map((keys) => keys.length));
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

/**
 * An arrow from the bottom of `a` to the top of `b` (`shift` across); back up or across (a circle) it leaves at the
 * side, and a path that requires itself gets a loop at its right edge.
 */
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
  if (a === b) return `M${xa} ${a.y + 14} C${xa + 44} ${a.y - 16} ${xa + 44} ${a.y + BOX.h + 16} ${xa} ${a.y + BOX.h - 14}`;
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

/**
 * `text` cut to `n` characters as a person counts them (graphemes: an emoji of several code points, a letter with its
 * accent), with `…` in place of the rest; never in the middle of one.
 */
export function clipText(text: string, n: number): string {
  const parts = Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text), (s) => s.segment);
  return parts.length > n ? `${parts.slice(0, n - 1).join('')}…` : text;
}
