<script lang="ts">
  import { untrack } from 'svelte';
  import { dayText } from '../lib/format';
  // The open tasks of the shown areas, in the order the engine sent them; filtered by area and words here (a filter
  // of what is shown, no rule of the tasks).
  import { markHidden } from 'appkit-ui/text';
  import { shownStatus } from '../lib/claims';
  import type { App } from '../lib/app.svelte';
  import type { Translate, TextKey } from '../lib/i18n';

  let { app, t }: { app: App; t: Translate } = $props();

  // The task calendar and the working order are loaded on their own (App.svelte): fetched now, so they open offline too
  // (the calendar with the open tasks only, the order as last read).
  $effect(() => {
    void import('./TaskCalendar.svelte').catch(() => {});
    void import('./WorkOrder.svelte').catch(() => {});
  });
  let area = $state('');
  let words = $state('');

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

<div class="filters">
  <label for="list-area" class="visually-hidden">{t('list.filter')}</label>
  <select id="list-area" bind:value={area}>
    <option value="">{t('list.all')}</option>
    {#each app.view?.areas ?? [] as a (a.name)}
      <option value={a.name}>{a.name}</option>
    {/each}
  </select>
  <label for="list-search" class="visually-hidden">{t('list.search')}</label>
  <input id="list-search" type="search" placeholder={t('list.search')} bind:value={words} />
</div>

{#if hasAcceptance}
  <label class="switch">
    <input type="checkbox" checked={app.hideAcceptanceLists} onchange={(e) => app.setHideAcceptanceLists(e.currentTarget.checked)} data-testid="list-hide-acceptance" />
    {t('list.hideAcceptance')}
  </label>
{/if}
{#if hidden > 0}
  <p class="muted" data-testid="list-acceptance-hidden">
    {t('list.acceptanceHidden', { n: hidden })}
    <button onclick={() => app.setHideAcceptanceLists(false)}>{t('list.showAcceptance')}</button>
  </p>
{/if}

<p><button data-testid="open-calendar" onclick={() => (app.screen = 'taskcalendar')}>{t('calendar.title')}</button>
  {#if app.hasWorkOrder}<button data-testid="open-order" onclick={() => (app.screen = 'workorder')}>{t('order.title')}</button>{/if}
  {#if app.decisionCount !== null}<button data-testid="open-decisions" onclick={() => (app.screen = 'decisions')}>{t('decisions.title')} ({app.decisionCount})</button>{/if}</p>

{#if tasks.length === 0}
  <p class="muted">{t('list.empty')}</p>
{:else}
  <ul data-testid="task-list">
    {#each tasks as task (task.id)}
      <li>
        <button class="row" onclick={() => void app.openTask(task)} data-id={task.id}>
          <span class="title untrusted">{markHidden(task.title)}</span>
          <span class="meta muted">
            {task.area}{#if task.status} · {t(`status.${shownStatus(task)}` as TextKey)}{/if}{#if task.prio !== null} · P{task.prio}{/if}{#if task.due} · {t('list.due', { day: dayText(task.due) })}{/if}{#if task.openQuestions > 0} · {t('list.questions', { n: task.openQuestions })}{/if}
          </span>
        </button>
      </li>
    {/each}
  </ul>
{/if}

<style>
  .filters {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
    margin-bottom: 10px;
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
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 8px;
  }
  .row {
    width: 100%;
    text-align: left;
    display: grid;
    gap: 2px;
  }
  .title {
    font-weight: 600;
    display: -webkit-box;
    -webkit-line-clamp: 3;
    line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .meta {
    font-size: 0.88rem;
  }
</style>
