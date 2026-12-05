// The competence map on the phone, as a list (concept "Kompetenzkarte", section Liste): one group per project, the
// paths without a project after them, the paths of a circle of requirements last. Every stage and every "met" is the
// engine's (MOB-05); this only groups, looks up titles and turns the edges round for "needed for" (display alone).

import type { PathBrief, PathMapData, PathRequire } from './types';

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
