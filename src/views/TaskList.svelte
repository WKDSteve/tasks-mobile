<script lang="ts">
  import { untrack } from 'svelte';
  // The open tasks of the shown areas, one line each, in groups by priority that fold; inside a group in the order the
  // engine sent them. Filtered by words here, and behind the filter symbol by area and the acceptance lists (a filter
  // of what is shown, no rule of the tasks).
  import { shownStatus } from '../lib/claims';
  import type { App } from '../lib/app.svelte';
  import { areaText } from '../lib/areaTexts';
  import { byPrio, LIST_FOLDS_PREF, readFolds } from '../lib/home';
  import type { Lang, Translate, TextKey } from '../lib/i18n';
  import Icon from './Icon.svelte';
  import TaskRow from './TaskRow.svelte';

  let { app, t, lang }: { app: App; t: Translate; lang: Lang } = $props();

  // The task calendar and the working order are loaded on their own (App.svelte): fetched now, so they open offline too
  // (the calendar with the open tasks only, the order as last read).
  $effect(() => {
    void import('./TaskCalendar.svelte').catch(() => {});
    void import('./WorkOrder.svelte').catch(() => {});
  });
  let area = $state('');
  let words = $state('');
  let filtering = $state(false);
  const folds = $state(readFolds(untrack(() => app.prefs?.get(LIST_FOLDS_PREF) ?? null)));

  // A search opens every group, so that no hit is folded away; what the person folded stays as it was.
  const searching = $derived(words.trim() !== '');
  function keep(key: string, open: boolean): void {
    if (searching || open === (folds[key] ?? true)) return;
    // This one alone: a new object would draw every section again, and one tapped this moment would fall back.
    folds[key] = open;
    app.prefs?.set(LIST_FOLDS_PREF, JSON.stringify(folds));
  }

  // Area and words first; then the acceptance lists (tag `needs-live-test`) if the switch hides them: how many it hid
  // is said, so nothing goes from the list unnoticed.
  const matching = $derived.by(() => {
    const all = app.view?.tasks ?? [];
    const query = words.trim().toLowerCase();
    return all.filter((task) => (area === '' || task.area === area) && (query === '' || task.title.toLowerCase().includes(query)));
  });
  const tasks = $derived(app.hideAcceptanceLists ? matching.filter((task) => !task.acceptanceList) : matching);
  const hidden = $derived(matching.length - tasks.length);
  // Counted when the list is shown, the vault moved or the PC came back.
  $effect(() => {
    void app.view?.rev;
    if (app.connection === 'live') untrack(() => void app.countDecisions());
  });

  // The switch is there while a task is an acceptance list, or while it is on (so it can be turned off again).
  const hasAcceptance = $derived(app.hideAcceptanceLists || (app.view?.tasks ?? []).some((task) => task.acceptanceList));
</script>

<div class="list">
<div class="filters">
  <label for="list-search" class="visually-hidden">{t('list.search')}</label>
  <input id="list-search" type="search" placeholder={t('list.search')} bind:value={words} />
  <button
    class:on={area !== '' || app.hideAcceptanceLists}
    aria-label={areaText(lang, 'filter')}
    aria-expanded={filtering}
    aria-controls="list-filter"
    data-testid="list-filter-toggle"
    onclick={() => (filtering = !filtering)}><Icon name="filter" /></button
  >
</div>

<div id="list-filter" class="filter" hidden={!filtering}>
  <label for="list-area" class="visually-hidden">{t('list.filter')}</label>
  <select id="list-area" bind:value={area}>
    <option value="">{t('list.all')}</option>
    {#each app.view?.areas ?? [] as a (a.name)}
      <option value={a.name}>{a.name}</option>
    {/each}
  </select>
  {#if hasAcceptance}
    <label class="switch">
      <input type="checkbox" checked={app.hideAcceptanceLists} onchange={(e) => app.setHideAcceptanceLists(e.currentTarget.checked)} data-testid="list-hide-acceptance" />
      {t('list.hideAcceptance')}
    </label>
  {/if}
</div>

{#if hidden > 0}
  <p class="muted note" data-testid="list-acceptance-hidden">
    {t('list.acceptanceHidden', { n: hidden })}
    <button onclick={() => app.setHideAcceptanceLists(false)}>{t('list.showAcceptance')}</button>
  </p>
{/if}

{#if tasks.length === 0}
  <p class="muted note">{t('list.empty')}</p>
{:else}
  <div data-testid="task-list">
    {#each byPrio(tasks) as group (group.prio)}
      {@const key = group.prio === null ? 'none' : `p${group.prio}`}
      <details class="plate" data-prio-group={key} open={searching || (folds[key] ?? true)} ontoggle={(e) => keep(key, e.currentTarget.open)}>
        <summary>
          <span class="head">{group.prio === null ? areaText(lang, 'noPrio') : `P${group.prio}`}</span>
          <span class="muted">{group.tasks.length}</span>
        </summary>
        <ul>
          {#each group.tasks as task (task.id)}
            <TaskRow
              id={task.id}
              title={task.title}
              prio={task.prio}
              status={task.status ? shownStatus(task) : null}
              statusText={task.status ? t(`status.${shownStatus(task)}` as TextKey) : ''}
              open={() => void app.openTask(task)}
            />
          {/each}
        </ul>
      </details>
    {/each}
  </div>
{/if}
{#if app.view && app.view.hiddenAreas > 0}
  <p class="muted note" data-testid="partial">{t('part.hidden', { n: app.view.hiddenAreas })}</p>
{/if}
</div>

<style>
  .list {
    margin: -8px -16px 0;
  }
  .filters,
  .filter {
    display: flex;
    gap: 8px;
    padding: 8px 16px;
    background: var(--surface);
    border-bottom: 1px solid var(--line);
  }
  .filter {
    flex-direction: column;
  }
  .filter[hidden] {
    display: none;
  }
  .filters button {
    flex: none;
    font-size: 1.3rem;
  }
  .filters button.on {
    border-color: var(--accent);
    color: var(--accent);
  }
  .switch {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 44px;
  }
  /* The whole box is the target of a finger (MUI-02: at least 48 px), as every control of the list. */
  .switch input {
    width: 48px;
    height: 48px;
    margin: 0;
    padding: 0;
    accent-color: var(--accent);
  }
  .note {
    margin: 0;
    padding: 10px 16px;
  }
  summary {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 48px;
    padding-inline: 12px;
    background: var(--tone-soft);
    cursor: pointer;
  }
  summary::before {
    content: '›' / '';
    width: 0.6em;
    color: var(--muted);
  }
  details[open] > summary::before {
    transform: rotate(90deg);
  }
  details[open] > summary {
    border-bottom: 1px solid var(--line);
  }
  summary .head {
    flex: 1;
    font-weight: 700;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
</style>
