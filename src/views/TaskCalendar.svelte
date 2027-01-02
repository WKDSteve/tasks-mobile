<script lang="ts">
  // The task calendar on the phone: every task of the shown areas on the day of a date it carries, over a day, a week
  // or a month, one list per day (the PC draws tiles; the phone has the width for a list). Read only: a tap on an open
  // task opens it. The open tasks come from the snapshot (offline too, from the kept copy), the finished ones from
  // `tasks.finished` of the hub, only while it can be reached and only when it gives them to a phone; the dates and the
  // window are the engine's (MOB-05), this view only places them on their days (`lib/taskCalendar.ts`).
  import { markHidden } from 'appkit-ui/text';
  import type { App } from '../lib/app.svelte';
  import { dayText, weekdayText } from '../lib/format';
  import type { Lang, Translate } from '../lib/i18n';
  import { HubRefused } from '../lib/source';
  import {
    capsOf,
    choice,
    DATE_FIELDS,
    daysIn,
    FinishedAsked,
    finishedWindow,
    itemsByDay,
    periodOf,
    readFinished,
    SPANS,
    stepPeriod,
    type FinishedRead,
  } from '../lib/taskCalendar';
  import { calendarTranslator } from '../lib/taskCalendarTexts';

  let { app, t, lang }: { app: App; t: Translate; lang: Lang } = $props();

  const ct = $derived(calendarTranslator(lang));

  // The choice outlives the view while the page is open: back from a task opened here, it is as it was.
  let field = $state(choice.field);
  let span = $state(choice.span);
  // The day the view opens on: today when nothing was chosen (later days of the page do not move a chosen one).
  // svelte-ignore state_referenced_locally
  let anchor = $state(choice.anchor ?? app.day);
  let showFinished = $state(choice.finished);
  $effect(() => {
    Object.assign(choice, { field, span, anchor, finished: showFinished });
  });

  const period = $derived(periodOf(span, anchor));
  const caps = $derived(capsOf(app.capabilities));
  const ask = $derived(finishedWindow(field, period, caps));
  const shown = $derived(new Set((app.view?.areas ?? []).map((a) => a.name)));

  type Finished = { state: 'idle' } | { state: 'loading' } | { state: 'read'; read: FinishedRead } | { state: 'refused' | 'failed' | 'offline' | 'no_field' };
  let finished = $state<Finished>({ state: 'idle' });

  // Read the finished ones again when the question changes (a step within the same window asks the same: read once).
  const asked = new FinishedAsked();
  $effect(() => {
    const live = app.connection === 'live';
    const wanted = showFinished;
    const question = ask;
    const areas = shown;
    if (!wanted) {
      finished = { state: 'idle' };
      asked.forget();
      return;
    }
    if (question === null) {
      finished = { state: 'no_field' };
      asked.forget();
      return;
    }
    if (!live) {
      finished = { state: 'offline' };
      asked.forget();
      return;
    }
    const key = JSON.stringify([question, [...areas]]);
    if (!asked.ask(key)) return;
    finished = { state: 'loading' };
    readFinished((q) => app.finished(q), question, areas).then(
      (read) => {
        if (asked.current(key)) finished = { state: 'read', read };
      },
      (error: unknown) => {
        if (!asked.failed(key, error)) return;
        finished = { state: error instanceof HubRefused && (error.code === 'not_for_devices' || error.status === 404) ? 'refused' : 'failed' };
      },
    );
  });

  const placed = $derived(
    itemsByDay(app.view?.tasks ?? [], finished.state === 'read' ? finished.read.items : [], field, period, caps.dated),
  );
  const days = $derived(daysIn(period).filter((day) => placed.days.has(day)));
</script>

<p><button onclick={() => (app.screen = 'list')}>← {ct('back')}</button></p>

<h2>{t('calendar.title')}</h2>
<p class="muted">{ct('intro')}</p>

<div class="choose">
  <div>
    <label for="cal-field">{ct('field')}</label>
    <select id="cal-field" bind:value={field} data-testid="cal-field">
      {#each DATE_FIELDS as f (f)}<option value={f}>{ct(`field.${f}`)}</option>{/each}
    </select>
  </div>
  <div>
    <label for="cal-span">{ct('span')}</label>
    <select id="cal-span" bind:value={span} data-testid="cal-span">
      {#each SPANS as s (s)}<option value={s}>{ct(`span.${s}`)}</option>{/each}
    </select>
  </div>
</div>

<div class="step" role="group" aria-label={ct('step')}>
  <button data-testid="cal-prev" onclick={() => (anchor = stepPeriod(span, anchor, -1))}>‹ {ct('prev')}</button>
  <button data-testid="cal-today" disabled={period.from <= app.day && app.day <= period.to} onclick={() => (anchor = app.day)}>{ct('today')}</button>
  <button data-testid="cal-next" onclick={() => (anchor = stepPeriod(span, anchor, 1))}>{ct('next')} ›</button>
</div>
<p class="period" data-testid="cal-period" aria-live="polite">
  {span === 'day' ? dayText(period.from, lang) : ct('period', { from: dayText(period.from, lang), to: dayText(period.to, lang) })}
</p>

<label class="finished">
  <input type="checkbox" checked={showFinished} onchange={(e) => (showFinished = e.currentTarget.checked)} data-testid="cal-show-finished" />
  {ct('show_finished')}
</label>

{#if finished.state === 'loading'}
  <p class="muted" role="status">{ct('loading')}</p>
{:else if finished.state === 'refused'}
  <p class="note" role="note" data-testid="cal-no-finished">{ct('no_finished_route')}</p>
{:else if finished.state === 'offline'}
  <p class="note" role="note" data-testid="cal-finished-offline">{ct('finished_offline')}</p>
{:else if finished.state === 'failed'}
  <p class="note" role="note" data-testid="cal-finished-failed">{ct('finished_failed')}</p>
{:else if finished.state === 'no_field'}
  <p class="note" role="note" data-testid="cal-finished-no-field">{ct('finished_no_field')}</p>
{:else if finished.state === 'read' && finished.read.partial}
  <p class="note" role="note" data-testid="cal-finished-cut">{ct('finished_cut')}</p>
{:else if finished.state === 'read' && finished.read.total > finished.read.items.length}
  <p class="note" role="note" data-testid="cal-finished-partial">{ct('finished_partial', { total: finished.read.total, n: finished.read.items.length })}</p>
{/if}

{#if days.length === 0}
  <p class="muted" data-testid="cal-empty">{field === 'done' && !showFinished ? ct('done_open_none') : ct('empty')}</p>
{:else}
  <div data-testid="cal-days">
    {#each days as day (day)}
      {@const items = placed.days.get(day) ?? []}
      <section class="day" data-day={day} aria-labelledby="cal-day-{day}">
        <h3 id="cal-day-{day}">
          {weekdayText(day, lang)}{#if day === app.day}{' · '}{ct('today')}{/if}
          <span class="muted count">{ct(items.length === 1 ? 'day_count_one' : 'day_count', { n: items.length })}</span>
        </h3>
        <ul>
          {#each items as item (`${item.done ? 'f' : 'o'}:${item.id}`)}
            <li data-id={item.id} data-done={item.done}>
              {#if item.task}
                {@const task = item.task}
                <button class="row" onclick={() => void app.openTask(task)}>
                  <span class="mark" aria-hidden="true">○</span>
                  <span class="title untrusted">{markHidden(item.title)}</span>
                  <span class="meta muted"><span class="visually-hidden">{ct('open')} · </span>{item.area}{#if item.prio !== null}{' · '}P{item.prio}{/if}</span>
                </button>
              {:else}
                <div class="row finished-row">
                  <span class="mark" aria-hidden="true">✓</span>
                  <span class="title untrusted">{markHidden(item.title)}</span>
                  <span class="meta muted"><span class="visually-hidden">{ct('finished')} · </span>{item.area}{#if item.prio !== null}{' · '}P{item.prio}{/if}</span>
                </div>
              {/if}
            </li>
          {/each}
        </ul>
      </section>
    {/each}
  </div>
{/if}
{#if placed.undated > 0}
  <p class="muted" data-testid="cal-undated">{ct('undated', { n: placed.undated })}</p>
{/if}

<style>
  h2 {
    font-size: 1.1rem;
    margin: 0 0 4px;
  }
  .choose {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
    margin: 10px 0;
  }
  .choose div {
    display: grid;
    gap: 4px;
  }
  .choose label {
    font-size: 0.9rem;
  }
  .step {
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    gap: 8px;
  }
  .period {
    margin: 8px 0;
    font-weight: 600;
  }
  .finished {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-height: 44px;
  }
  /* As the switch of the list: the box keeps its size, the words have the rest. */
  .finished input {
    flex: none;
    width: 48px;
  }
  .note {
    padding: 8px 10px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--line);
    background: var(--surface);
  }
  .day {
    margin-top: 14px;
  }
  h3 {
    font-size: 0.95rem;
    margin: 0 0 6px;
    display: flex;
    justify-content: space-between;
    gap: 8px;
  }
  .count {
    font-weight: normal;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 6px;
  }
  .row {
    width: 100%;
    text-align: left;
    display: grid;
    grid-template-columns: auto 1fr;
    column-gap: 8px;
    row-gap: 2px;
  }
  .finished-row {
    padding: 10px 12px;
    border-radius: var(--radius);
    border: 1px dashed var(--line);
  }
  .mark {
    grid-row: span 2;
  }
  .title {
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  .finished-row .title {
    font-weight: normal;
  }
  .meta {
    font-size: 0.88rem;
  }
</style>
