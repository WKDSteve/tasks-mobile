// The competence map on the phone, as a list (concept "Kompetenzkarte", section Liste): one group per project, the
// paths without a project after them, the paths of a circle of requirements last. Every stage and every "met" is the
// engine's (MOB-05); this only groups, looks up titles and turns the edges round for "needed for" (display alone).

import type { MapTranslate } from './pathMapTexts';
import type { PathBrief, PathMapData, PathRequire } from './types';

/**
 * How a requirement is named, by its kind, the same on the drawing, in the list of its boxes and in the list:
 * `unknown` names nothing or is broken (`unknown`, `foreign`, `bad`; with its id where the phone may see it),
 * `hidden` is of an area this phone may not see (never named), `project` and `path` by their title.
 */
export type NeedKind = 'unknown' | 'hidden' | 'project' | 'path';

export function needKind(r: { id: string | null; kind: PathRequire['kind'] }): NeedKind {
  if (r.kind === 'unknown' || r.kind === 'foreign' || r.kind === 'bad') return 'unknown';
  if (r.id === null) return 'hidden';
  return r.kind;
}

/** The name of a requirement in a sentence ("Needs: ..."). */
export function needName(n: { id: string | null; title: string | null; kind: PathRequire['kind'] }, mt: MapTranslate): string {
  switch (needKind(n)) {
    case 'unknown':
      return n.id === null ? mt('unknown') : `${mt('unknown')} ${n.id}`;
    case 'hidden':
      return mt('hidden');
    case 'project':
      return `${mt('box_project')}: ${n.title ?? n.id}`;
    default:
      return n.title ?? n.id ?? '';
  }
}

/** `hard, met` and the like. */
export const needState = (n: { gate: PathRequire['gate']; met: boolean }, mt: MapTranslate): string =>
  `${mt(n.gate === 'hard' ? 'hard' : 'soft')}, ${mt(n.met ? 'met' : 'open')}`;

/** What a path waits on, a hidden one as "not released". */
export const waitNames = (row: MapRow, mt: MapTranslate): string => row.waitingOn.map((n) => (n === '' ? mt('hidden') : n)).join(', ');

/**
 * What a path's box says beyond its name and stage, for those who do not see the drawing: what it needs (with hard or
 * soft, met or open), what it is required for, an open soft requirement, a circle.
 */
export function describeRow(row: MapRow, mt: MapTranslate, cycle: boolean): string {
  const parts: string[] = [];
  if (row.needs.length > 0) parts.push(`${mt('needs')}: ${row.needs.map((n) => `${needName(n, mt)} (${needState(n, mt)})`).join('; ')}.`);
  if (row.neededBy.length > 0) parts.push(`${mt('needed_by')}: ${row.neededBy.map((n) => `${n.title} (${mt(n.gate === 'hard' ? 'hard' : 'soft')})`).join('; ')}.`);
  if (row.softOpen) parts.push(mt('soft_open'));
  if (cycle) parts.push(mt('in_cycle'));
  return parts.join(' ');
}

/** One requirement of a path as the list names it: its title where the phone may see it. */
export interface MapNeed {
  id: string | null;
  title: string | null;
  gate: PathRequire['gate'];
  kind: PathRequire['kind'];
  met: boolean;
}

/** A path this one is a requirement for. */
export interface MapNeededBy {
  id: string;
  title: string;
  gate: PathRequire['gate'];
}

export interface MapRow {
  path: PathBrief;
  needs: MapNeed[];
  neededBy: MapNeededBy[];
  /** Titles of what it waits on (open hard requirements, also of its project). */
  waitingOn: string[];
  /** An open soft requirement: a hint only, the stage stays. */
  softOpen: boolean;
}

export interface MapGroup {
  kind: 'project' | 'none' | 'cycle';
  /** The project's id (`project`), null otherwise. */
  id: string | null;
  /** The project's title; for a circle the chain of titles (`A → B → A`); empty for the paths without a project. */
  title: string;
  rows: MapRow[];
}

export interface PathMapList {
  groups: MapGroup[];
  /** The hub sent the stages and requirements (a hub before them cuts them away). */
  knowsRequires: boolean;
  /** Every path is finished and the finished ones are hidden. */
  allDoneHidden: boolean;
  /** No path at all. */
  empty: boolean;
}

/** The list of the competence map. `projects`: id and title of the projects of the snapshot. */
export function pathMapList(data: PathMapData, projects: readonly { id: string; title: string }[], hideDone: boolean): PathMapList {
  const titles = new Map<string, string>();
  for (const p of projects) titles.set(p.id, p.title);
  for (const p of data.doneProjects) titles.set(p.id, p.title);
  for (const p of data.paths) titles.set(p.id, p.title);
  const neededBy = new Map<string, MapNeededBy[]>();
  for (const p of data.paths) {
    for (const r of p.requires) {
      if (r.id === null || r.kind !== 'path') continue;
      const list = neededBy.get(r.id) ?? [];
      list.push({ id: p.id, title: p.title, gate: r.gate });
      neededBy.set(r.id, list);
    }
  }
  const inCycle = new Set(data.cycles.flat());
  const knowsRequires = data.paths.some((p) => p.stage !== null);
  const rowOf = (path: PathBrief): MapRow => ({
    path,
    needs: path.requires.map((r) => ({ id: r.id, title: r.id === null ? null : (titles.get(r.id) ?? null), gate: r.gate, kind: r.kind, met: r.met })),
    neededBy: neededBy.get(path.id) ?? [],
    waitingOn: path.waitingOn.map((w) => (w.id === null ? '' : (titles.get(w.id) ?? w.id))),
    softOpen: path.requires.some((r) => r.gate === 'soft' && !r.met),
  });
  const shown = data.paths.filter((p) => !(hideDone && p.stage === 'done'));
  const groups: MapGroup[] = [];
  const byProject = new Map<string, MapGroup>();
  const loose: MapGroup = { kind: 'none', id: null, title: '', rows: [] };
  for (const path of shown) {
    if (inCycle.has(path.id)) continue;
    if (path.project === null) {
      loose.rows.push(rowOf(path));
      continue;
    }
    let group = byProject.get(path.project);
    if (!group) {
      group = { kind: 'project', id: path.project, title: titles.get(path.project) ?? path.project, rows: [] };
      byProject.set(path.project, group);
      groups.push(group);
    }
    group.rows.push(rowOf(path));
  }
  if (loose.rows.length > 0) groups.push(loose);
  // A path in two circles stands in the first one only.
  const placed = new Set<string>();
  for (const cycle of data.cycles) {
    const rows = shown.filter((p) => cycle.includes(p.id) && !placed.has(p.id)).map(rowOf);
    for (const r of rows) placed.add(r.path.id);
    if (rows.length === 0) continue;
    const names = cycle.map((id) => titles.get(id) ?? id);
    groups.push({ kind: 'cycle', id: null, title: [...names, names[0]].join(' → '), rows });
  }
  return {
    groups,
    knowsRequires,
    allDoneHidden: hideDone && data.paths.length > 0 && shown.length === 0,
    empty: data.paths.length === 0,
  };
}
