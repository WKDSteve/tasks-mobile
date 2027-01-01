<script lang="ts">
  // The competence map on the phone: drawn (PathMapDrawn: boxes and arrows) or as the list of the concept (one group per project, the paths without a project
  // after them, a circle of requirements last): per path its stage in symbol and word, its progress, what it needs
  // and what it is required for. Read only: a tap opens the path. Every stage and every "met" is the engine's, cut by
  // the hub for this phone (MOB-02, MOB-05); a requirement this phone may not see is said as "not released", never
  // named. A hub that does not send the stages yet: the paths without them, and a sentence why.
  import { markHidden } from 'appkit-ui/text';
  import type { App } from '../lib/app.svelte';
  import type { Lang, Translate } from '../lib/i18n';
  import { mapTranslator } from '../lib/pathMapTexts';
  import { describeRow, needName, needState, pathMapList, waitNames, type MapRow } from '../lib/pathMap';
  import { layoutPathMap, mapTitles } from '../lib/pathMapLayout';
  import { partText } from '../lib/partTexts';
  import PartPanel from './PartPanel.svelte';
  import PartTabs from './PartTabs.svelte';
  import PathMapDrawn from './PathMapDrawn.svelte';
  import type { PathStage } from '../lib/types';

  let { app, t, lang }: { app: App; t: Translate; lang: Lang } = $props();

  const mt = $derived(mapTranslator(lang));

  const list = $derived(app.pathMap ? pathMapList(app.pathMap, app.view?.projects ?? [], app.pathMapHideDone) : null);
  const layout = $derived(app.pathMap && !app.pathMapAsList ? layoutPathMap(app.pathMap, mapTitles(app.pathMap, app.view?.projects ?? []), app.pathMapHideDone) : null);

  const parts = [
    { id: 'map', label: partText('map') },
    { id: 'list', label: partText('list') },
  ];
  const part = $derived(app.pathMapAsList ? 'list' : 'map');

  const SYMBOL: Record<PathStage, string> = { done: '✓', doing: '◐', waiting: '🔒', idle: '○', parked: '‖' };
  const done = (row: MapRow) => row.path.progress.learned + row.path.progress.seen + row.path.progress.dropped;

  // For the list of the boxes under the drawing: what each path's box says beyond its name and stage.
  const rows = $derived(new Map((list?.groups ?? []).flatMap((g) => g.rows.map((r) => [r.path.id, r] as const))));
  const describe = (id: string, cycle: boolean) => {
    const row = rows.get(id);
    return row ? describeRow(row, mt, cycle) : '';
  };
  const stageText = (row: MapRow) =>
    row.path.stage === 'waiting' && row.waitingOn.length > 0 ? mt('waiting_on', { names: waitNames(row, mt) }) : row.path.stage ? mt(`stage.${row.path.stage}`) : '';
</script>

<div class="flat">
<h2 class="visually-hidden">{t('pathmap.title')}</h2>
{#if app.connection !== 'live'}
  <p class="muted flat-pad" data-testid="pathmap-offline">{mt('offline')}</p>
{/if}
{#if app.pathMap?.partial}
  <p class="muted flat-pad" role="status" data-testid="pathmap-partial">{t('paths.partial')}</p>
{/if}

{#if list === null}
  {#if app.connection === 'live'}<p class="muted flat-pad" role="status">{mt('loading')}</p>{/if}
{:else if list.empty}
  <p class="muted flat-pad" data-testid="pathmap-empty">{mt('none')}</p>
{:else}
  <PartTabs name="pathmap" label={mt('mode')} {parts} current={part} onselect={(id) => app.setPathMapAsList(id === 'list')} />
  <!-- One panel for both: what is said and chosen above them is the same for the map and the list. -->
  <PartPanel name="pathmap" id={part} current={part}>
  <p class="muted">{mt('intro')}</p>
  {#if !list.knowsRequires}
    <p class="note" role="note" data-testid="pathmap-no-requires">{mt('no_requires')}</p>
  {:else}
    <label class="hide">
      <input type="checkbox" checked={app.pathMapHideDone} onchange={(e) => app.setPathMapHideDone(e.currentTarget.checked)} data-testid="pathmap-hide-done" />
      {mt('hide_done')}
    </label>
  {/if}
  {#if list.allDoneHidden}
    <p class="muted" data-testid="pathmap-all-done">
      {mt('all_done_hidden')}
      <button onclick={() => app.setPathMapHideDone(false)}>{mt('show_done')}</button>
    </p>
  {/if}
  {#if layout && !list.allDoneHidden}
    <PathMapDrawn {app} {mt} {layout} {describe} stage={(id) => (rows.get(id) ? stageText(rows.get(id)!) : '')} />
  {:else if app.pathMapAsList}
  {#each list.groups as group, gi (group.kind + (group.id ?? '') + gi)}
    <section class="group" class:cycle={group.kind === 'cycle'} aria-labelledby="pathmap-group-{gi}" data-group={group.kind}>
      <h3 id="pathmap-group-{gi}" class="untrusted">
        {#if group.kind === 'project'}{markHidden(group.title)}{:else if group.kind === 'cycle'}<span aria-hidden="true">⟳ </span>{mt('cycle', { chain: markHidden(group.title) })}{:else}{mt('loose')}{/if}
      </h3>
      {#if group.kind === 'cycle'}<p class="muted">{mt('cycle_hint')}</p>{/if}
      <ul class="flat-rows">
        {#each group.rows as row (row.path.id)}
          {@const stage = row.path.stage}
          <li>
            <button class="row" data-stage={stage ?? 'none'} data-path={row.path.id} onclick={() => void app.openPath(row.path, 'pathmap')}>
              <span class="title untrusted">
                {#if row.path.icon}<span aria-hidden="true">{row.path.icon} </span>{/if}{markHidden(row.path.title)}
                {#if row.softOpen}<span class="plaque" aria-hidden="true">!</span>{/if}
              </span>
              {#if stage !== null}
                <span class="stage">
                  <span aria-hidden="true">{SYMBOL[stage]}</span>
                  {#if stage === 'waiting' && row.waitingOn.length > 0}{mt('waiting_on', { names: waitNames(row, mt) })}{:else}{mt(`stage.${stage}`)}{/if}
                </span>
              {/if}
              <span class="progress">
                <progress max={Math.max(row.path.progress.total, 1)} value={done(row)} aria-hidden="true"></progress>
                <span class="muted">{mt('progress', { done: done(row), total: row.path.progress.total })}</span>
              </span>
              {#if row.softOpen}<span class="muted">{mt('soft_open')}</span>{/if}
              {#if row.needs.length > 0}
                <span class="edges"
                  ><span class="label">{mt('needs')}:</span>
                  {#each row.needs as n, i (i)}<span class="untrusted" class:open={!n.met}>{markHidden(needName(n, mt))} ({needState(n, mt)}){i < row.needs.length - 1 ? '; ' : ''}</span>{/each}</span
                >
              {/if}
              {#if row.neededBy.length > 0}
                <span class="edges"
                  ><span class="label">{mt('needed_by')}:</span>
                  {#each row.neededBy as n, i (n.id)}<span class="untrusted">{markHidden(n.title)} ({mt(n.gate === 'hard' ? 'hard' : 'soft')}){i < row.neededBy.length - 1 ? '; ' : ''}</span>{/each}</span
                >
              {/if}
            </button>
          </li>
        {/each}
      </ul>
    </section>
  {/each}
  {/if}
  </PartPanel>
{/if}
</div>

<style>
  .note {
    border-left: 4px solid var(--warn);
    padding: 8px 12px;
    background: var(--surface-2);
  }
  .hide {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 48px;
  }
  .hide input {
    width: 22px;
    height: 22px;
    accent-color: var(--accent);
  }
  .group {
    margin-block: 16px;
  }
  .group.cycle {
    border: 2px dashed var(--bad);
    padding: 8px;
  }
  .group h3 {
    margin: 0 0 8px;
    color: var(--secondary);
  }
  .group.cycle h3 {
    color: var(--bad);
  }
  /* The rows go to the edge of the page; the panel has an inset for the words above them. */
  .flat-rows {
    margin-inline: -16px;
    border-top: 1px solid var(--line);
  }
  .group.cycle .flat-rows {
    margin-inline: -8px;
  }
  li > .row {
    gap: 4px;
    padding: 12px 16px 12px 12px;
    border-left: 4px solid var(--line);
  }
  li > .row[data-stage='done'] {
    border-left-color: var(--ok);
  }
  li > .row[data-stage='doing'] {
    border-left-color: var(--accent);
  }
  li > .row[data-stage='waiting'] {
    border-left-color: var(--warn);
  }
  li > .row[data-stage='parked'] {
    border-left-style: dashed;
  }
  .plaque {
    display: inline-block;
    min-width: 1.4em;
    margin-inline-start: 6px;
    border: 2px solid var(--warn);
    border-radius: 50%;
    color: var(--warn);
    text-align: center;
    font-weight: 700;
  }
  .stage {
    font-weight: 600;
  }
  .row[data-stage='done'] .stage {
    color: var(--ok);
  }
  .row[data-stage='doing'] .stage {
    color: var(--accent);
  }
  .row[data-stage='waiting'] .stage {
    color: var(--warn);
  }
  .row[data-stage='idle'] .stage,
  .row[data-stage='parked'] .stage {
    color: var(--muted);
  }
  .progress {
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: center;
    gap: 8px;
  }
  progress {
    width: 100%;
    height: 6px;
    accent-color: var(--accent);
  }
  .edges .label {
    color: var(--muted);
    margin-inline-end: 4px;
  }
  .edges .open {
    color: var(--warn);
  }
  @media (forced-colors: active) {
    .row,
    .group.cycle,
    .plaque {
      border-color: CanvasText;
    }
  }
</style>
