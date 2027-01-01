<script lang="ts">
  import { dateTimeText, dayText } from '../lib/format';
  // The start page "Home": three numbers, then sections that fold and stay as the person left them. Next, the
  // meetings, what waits for a decision, what is due, reminders, the next learning steps and the counts per status.
  // What the hub does not give is left out. Offline it shows the kept copy and says how old it is.
  import type { Snippet } from 'svelte';
  import { untrack } from 'svelte';
  import { markHidden } from 'appkit-ui/text';
  import type { App } from '../lib/app.svelte';
  import type { Area } from '../lib/areas';
  import { areaText } from '../lib/areaTexts';
  import { dueAndReminders, FOLDS_PREF, isOpen, readFolds, toDecide, type SectionId } from '../lib/home';
  import type { Lang, Translate, TextKey } from '../lib/i18n';
  import { todayOf } from '../lib/today';
  import type { Status, TaskBrief } from '../lib/types';
  import { clockOf, coveredText, pressesOf, readKept, workDay, workEntries, type WorkEntry } from '../lib/worktime';
  import Icon from './Icon.svelte';
  import MeetingList from './MeetingList.svelte';
  import MirrorPart from './MirrorPart.svelte';
  import TaskRow from './TaskRow.svelte';

  let { app, t, lang }: { app: App; t: Translate; lang: Lang } = $props();

  const today = $derived(todayOf(app.view, app.day));
  const days = $derived(dueAndReminders(app.view?.tasks ?? [], app.day));
  const decide = $derived(toDecide(app.view?.tasks ?? []));
  const openCount = $derived(today.counts.find((c) => c.status === 'open')?.n);
  const meetingsToday = $derived((app.meetings ?? []).filter((m) => m.date === app.day).length);
  const steps = $derived(app.learnSteps ?? []);
  const at = $derived(app.viewAt ? dateTimeText(new Date(app.viewAt).getTime()) : null);

  const folds = $state(readFolds(untrack(() => app.prefs?.get(FOLDS_PREF) ?? null)));

  function keep(id: SectionId, open: boolean): void {
    if (open === isOpen(folds, id)) return;
    // This one alone: a new object would draw every section again, and one tapped this moment would fall back.
    folds[id] = open;
    app.prefs?.set(FOLDS_PREF, JSON.stringify(folds));
  }

  /** The entries of today's work time; null: not known, so the number is left out. */
  let work = $state<WorkEntry[] | null>(null);
  const areaKey = $derived((app.view?.areas ?? []).map((a) => a.name).join('/'));
  const worked = $derived.by(() => {
    if (!work || !app.hasWorktime) return null;
    return coveredText(workDay(work, app.pending, app.day).rows, clockOf(app.now()));
  });

  $effect(() => {
    void app.view?.rev;
    const live = app.connection === 'live';
    const date = app.day;
    const shown = new Set(areaKey === '' ? [] : areaKey.split('/'));
    const offered = app.hasWorktime;
    let current = true;
    untrack(() => {
      if (!offered) return;
      work = readKept(app.keptWork('day'), shown, date, pressesOf(app.pending));
      if (!live) return;
      // A hub that refuses or cannot be read: what is kept stays, or the number is missing.
      app.worktime(date).then(
        (doc) => {
          if (current) work = workEntries(doc, shown, date) ?? work;
        },
        () => {},
      );
    });
    return () => {
      current = false;
    };
  });

  $effect(() => {
    if (app.connection !== 'live') return;
    untrack(() => {
      if (app.decisionCount === null) void app.countDecisions();
      void app.readHomeLearning();
    });
  });

  const statusText = (status: Status | null) => (status ? t(`status.${status}` as TextKey) : '');

  /** A pick of the engine opens like a task of the list: the brief of the list when it is there. */
  function open(id: string, fallback: TaskBrief): void {
    void app.openTask(app.view?.tasks.find((x) => x.id === id) ?? fallback);
  }

  function pickBrief(p: { id: string; area: string; title: string; status: TaskBrief['status']; prio: number | null }): TaskBrief {
    return { ...p, due: null, remind: null, openQuestions: 0, etag: null };
  }
</script>

{#snippet section(id: SectionId, title: string, side: string | number, body: Snippet, area: Area = 'tasks')}
  <details class="plate" data-tone={area} data-sec={id} open={isOpen(folds, id)} ontoggle={(e) => keep(id, e.currentTarget.open)}>
    <summary>
      <span class="sign"><Icon name={area} /></span>
      <span class="head">{title}</span>
      <span class="muted">{side}</span>
    </summary>
    {@render body()}
  </details>
{/snippet}

{#snippet nextRows()}
  {#if today.next.length === 0}
    <p class="muted none">{t('today.next_none')}</p>
  {:else}
    <ul data-testid="today-next">
      {#each today.next as pick (pick.id)}
        <TaskRow id={pick.id} title={pick.title} prio={pick.prio} status={pick.status} statusText={statusText(pick.status)} open={() => open(pick.id, pickBrief(pick))} />
      {/each}
    </ul>
  {/if}
{/snippet}

{#snippet meetingRows()}
  <MeetingList {app} {t} limit={3} bare />
{/snippet}

{#snippet decideRows()}
  {#if decide.length === 0}
    <p class="muted none">{t('today.questions_none')}</p>
  {:else}
    <ul data-testid="today-questions">
      {#each decide as task (task.id)}
        <TaskRow id={task.id} title={task.title} prio={task.prio} status={task.status} statusText={statusText(task.status)} open={() => void app.openTask(task)} />
      {/each}
    </ul>
  {/if}
{/snippet}

{#snippet dueRows()}
  <ul data-testid="today-due">
    {#each days.due as item (item.task.id)}
      <TaskRow id={item.task.id} title={item.task.title} prio={item.task.prio} note={t('today.due_day', { day: dayText(item.day) })} open={() => open(item.task.id, item.task)} />
    {/each}
  </ul>
{/snippet}

{#snippet remindRows()}
  <ul data-testid="today-reminders">
    {#each days.remind as item (item.task.id)}
      <TaskRow id={item.task.id} title={item.task.title} prio={item.task.prio} note={t('today.remind_day', { day: dayText(item.day) })} open={() => open(item.task.id, item.task)} />
    {/each}
  </ul>
{/snippet}

{#snippet learnRows()}
  <ul data-testid="today-learn">
    {#each steps as step (step.path)}
      <li>
        <button class="step" onclick={() => app.goTo({ area: 'learn', view: 'next' })}>
          <span class="untrusted">{markHidden(step.label)}</span>
          <span class="muted untrusted">{markHidden(step.title)}</span>
        </button>
      </li>
    {/each}
  </ul>
{/snippet}

{#snippet countRows()}
  {#if today.counts.length === 0}
    <p class="muted none">{t('today.counts_none')}</p>
  {:else}
    <dl data-testid="today-counts">
      {#each today.counts as row (row.status)}
        <div data-status={row.status}>
          <dt>{statusText(row.status)}</dt>
          <dd>{row.n}</dd>
        </div>
      {/each}
    </dl>
  {/if}
  {#if app.view && app.view.hiddenAreas > 0}
    <p class="muted none" data-testid="today-counts-part">{t('today.counts_part', { n: app.view.hiddenAreas })}</p>
  {/if}
{/snippet}

<div class="home">
  {#if app.connection === 'offline' && at}
    <p class="muted none" data-testid="today-as-of">{t('today.as_of', { at })}</p>
  {/if}

  {#if app.mirror}<div class="pad"><MirrorPart {app} part="send" /></div>{/if}

  <ul class="tiles" data-testid="today-tiles">
    <li data-tone="tasks" data-tile="due"><strong>{days.due.length}</strong><span class="muted">{areaText(lang, 'tile.due')}</span></li>
    {#if app.decisionCount !== null}
      <li data-tone="tasks" data-tile="decide"><strong>{app.decisionCount}</strong><span class="muted">{areaText(lang, 'tile.decide')}</span></li>
    {/if}
    {#if worked !== null}
      <li data-tone="office" data-tile="worked"><strong>{worked}</strong><span class="muted">{areaText(lang, 'tile.worked')}</span></li>
    {/if}
  </ul>

  {@render section('next', t('today.next'), openCount === undefined ? today.next.length : areaText(lang, 'of').replace('{n}', `${today.next.length}`).replace('{all}', `${openCount}`), nextRows)}
  {#if app.meetings !== null}
    {@render section('meetings', areaText(lang, 'sec.meetings'), meetingsToday, meetingRows, 'office')}
  {/if}
  {@render section('decide', areaText(lang, 'sec.decide'), decide.length, decideRows)}
  {#if days.due.length > 0}{@render section('due', t('today.due'), days.due.length, dueRows)}{/if}
  {#if days.remind.length > 0}{@render section('remind', areaText(lang, 'sec.remind'), days.remind.length, remindRows)}{/if}
  {#if steps.length > 0}{@render section('learn', areaText(lang, 'sec.learn'), steps.length, learnRows, 'learn')}{/if}
  {@render section('counts', t('today.counts'), '', countRows)}
  {#if app.view && app.view.hiddenAreas > 0}
    <p class="muted none" data-testid="partial">{t('part.hidden', { n: app.view.hiddenAreas })}</p>
  {/if}
</div>

<style>
  .home {
    margin: -8px -16px 0;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .tiles {
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: 1fr;
    gap: 8px;
    padding: 10px 12px 2px;
  }
  .tiles li {
    display: grid;
    padding: 10px 12px;
    border-radius: var(--radius-lg);
    background: var(--tone-soft);
  }
  .tiles strong {
    color: var(--tone);
  }
  strong {
    font-size: 1.4rem;
    font-variant-numeric: tabular-nums;
  }
  .tiles span {
    font-size: 0.8rem;
  }
  summary {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 52px;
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
  summary .muted {
    font-size: 0.85rem;
  }
  .step {
    width: 100%;
    display: grid;
    text-align: left;
    border: 0;
    border-radius: 0;
    padding-inline: 16px;
  }
  li + li > .step {
    border-top: 1px solid var(--line);
  }
  .none,
  .pad {
    margin: 0;
    padding: 10px 16px;
  }
  dl {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(96px, 1fr));
    gap: 8px;
    margin: 0;
    padding: 10px 16px;
  }
  dd {
    margin: 0;
    font-weight: 600;
  }
  dt {
    font-size: 0.85rem;
  }
</style>
