<script module lang="ts">
  /** Kept while the page runs: coming back from a meeting shows the day as it was left. */
  let asGrid = $state(false);
</script>

<script lang="ts">
  // A day of the meetings of the shown areas as a list: the all-day ones above, the others by their beginning with time,
  // title and place, the one going on marked. The same day as a grid by the time of day is one button away (side by side
  // where they overlap, `dayGrid.ts`). Day before and after, today to come back; a tap opens the meeting. Loaded when it
  // is opened: it is not part of the start of the page.
  import { markHidden } from 'appkit-ui/text';
  import { addDays, dayGrid, isRunning } from '../lib/dayGrid';
  import { dayText, weekdayText, dateTimeText } from '../lib/format';
  import { place } from '../lib/place';
  import { originalTime } from '../lib/zones';
  import type { App } from '../lib/app.svelte';
  import type { Translate } from '../lib/i18n';
  import type { MeetingBrief } from '../lib/types';

  let { app, t }: { app: App; t: Translate } = $props();

  const day = $derived(app.meetingDay ?? app.day);
  const grid = $derived(dayGrid(app.dayMeetings ?? [], day));
  const hours = $derived(Array.from({ length: grid.last - grid.first }, (_, i) => grid.first + i));
  const pad = (n: number) => String(n).padStart(2, '0');
  // the minute of the day, for the meeting going on
  const minute = () => app.clock().getHours() * 60 + app.clock().getMinutes();
  let now = $state(minute());
  $effect(() => {
    void day;
    now = minute();
    const tick = setInterval(() => (now = minute()), 30_000);
    return () => clearInterval(tick);
  });
  const where = (m: MeetingBrief) => [m.area, m.location ? markHidden(m.location) : null].filter((x) => x !== null).join(' · ');
</script>

<p><button onclick={() => (app.screen = 'meetings')}>← {t('meetings.back')}</button></p>
<section aria-labelledby="meetday-title" data-testid="meeting-day" data-day={day}>
  <h2 id="meetday-title">{day === app.day ? `${t('meetday.today')}, ` : ''}{weekdayText(day)} <span class="muted">{dayText(day)}</span></h2>
  <nav class="steps" aria-label={t('meetday.grid')}>
    <button data-testid="meetday-prev" onclick={() => void app.openMeetingDay(addDays(day, -1))}>‹ {t('meetday.prev')}</button>
    <button data-testid="meetday-today" disabled={day === app.day} onclick={() => void app.openMeetingDay(app.day)}>{t('meetday.today')}</button>
    <button data-testid="meetday-next" onclick={() => void app.openMeetingDay(addDays(day, 1))}>{t('meetday.next')} ›</button>
    <button data-testid="meetday-view" aria-pressed={asGrid} onclick={() => (asGrid = !asGrid)}>{t('meetday.as_grid')}</button>
  </nav>

  {#if app.connection !== 'live' && app.viewAt && app.dayMeetings !== null}
    <p class="note" role="status" data-testid="meetday-as-of">{t('today.as_of', { at: dateTimeText(Date.parse(app.viewAt)) })}</p>
  {/if}
  {#if app.dayMeetings === null}
    <p class="muted" role="status">{t('meetday.unread')}</p>
  {:else}
    {#if grid.allDay.length > 0}
      <h3 class="label">{t('meetday.all_day')}</h3>
      <ul class="all-day" data-testid="meetday-all-day">
        {#each grid.allDay as m (m.id)}
          <li>
            <button class="row" class:cancelled={m.status === 'cancelled'} data-meeting={m.id} onclick={() => void app.openMeeting(m, 'meetingday')}>
              <span class="title untrusted">{#if m.icon}<span aria-hidden="true">{m.icon} </span>{/if}{markHidden(m.title)}</span>
              <span class="muted">{where(m)}{#if m.status === 'cancelled'} · {t('meeting.cancelled')}{/if}</span>
            </button>
          </li>
        {/each}
      </ul>
    {/if}
    {#if grid.blocks.length === 0 && grid.allDay.length === 0}
      <p class="muted">{t('meetday.none')}</p>
    {/if}
    {#if !asGrid && grid.blocks.length > 0}
      <ul class="list" data-testid="meetday-list">
        {#each grid.blocks as b (b.meeting.id)}
          {@const running = day === app.day && isRunning(b, now)}
          <li>
            <button class="row" class:cancelled={b.meeting.status === 'cancelled'} class:running aria-current={running ? 'time' : undefined} data-meeting={b.meeting.id} onclick={() => void app.openMeeting(b.meeting, 'meetingday')}>
              <span class="when">{b.from}{#if b.to}–{b.to}{/if}{#if originalTime(b.meeting)}
                  <span data-testid="original-time">({markHidden(originalTime(b.meeting))})</span>{/if}{#if running} · <strong>{t('meetday.now')}</strong>{/if}</span
              >
              <span class="title untrusted">{#if b.meeting.icon}<span aria-hidden="true">{b.meeting.icon} </span>{/if}{markHidden(b.meeting.title)}</span>
              <span class="muted">{where(b.meeting)}{#if b.meeting.status === 'cancelled'} · {t('meeting.cancelled')}{/if}</span>
            </button>
          </li>
        {/each}
      </ul>
    {:else if asGrid}
    <div class="grid" use:place={{ hours: grid.last - grid.first }} data-testid="meetday-grid">
      <ol class="hours" aria-hidden="true">
        {#each hours as h (h)}
          <li use:place={{ at: h - grid.first }}>{pad(h)}:00</li>
        {/each}
      </ol>
      <ul class="blocks" aria-label={t('meetday.grid')}>
        {#each grid.blocks as b (b.meeting.id)}
          <li
            use:place={{ top: (b.top - grid.first * 60) / 60, len: (b.bottom - b.top) / 60, col: b.col, cols: b.cols }}
            data-col={b.col}
            data-cols={b.cols}
          >
            <button class="block" class:cancelled={b.meeting.status === 'cancelled'} data-meeting={b.meeting.id} onclick={() => void app.openMeeting(b.meeting, 'meetingday')}>
              <span class="when">{b.from}{#if b.to}–{b.to}{/if}{#if originalTime(b.meeting)}
                  <span data-testid="original-time">({markHidden(originalTime(b.meeting))})</span>{/if}</span
              >
              <span class="title untrusted">{#if b.meeting.icon}<span aria-hidden="true">{b.meeting.icon} </span>{/if}{markHidden(b.meeting.title)}</span>
              <span class="muted">{where(b.meeting)}{#if b.meeting.status === 'cancelled'} · {t('meeting.cancelled')}{/if}</span>
            </button>
          </li>
        {/each}
      </ul>
    </div>
    {/if}
    {#if app.dayMeetingsPartial}<p class="muted" role="status">{t('meetings.partial')}</p>{/if}
  {/if}
</section>

<style>
  h2 {
    margin-block-end: 6px;
  }
  .steps {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-block-end: 10px;
  }
  .label {
    font-size: 0.95rem;
    margin: 10px 0 4px;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .all-day {
    display: grid;
    gap: 6px;
    margin-block-end: 10px;
  }
  .row {
    inline-size: 100%;
    display: grid;
    text-align: start;
  }
  .list {
    display: grid;
    gap: 6px;
    margin-block-end: 10px;
  }
  .running {
    border-inline-start: 6px solid var(--accent);
    background: color-mix(in srgb, var(--accent) 14%, var(--surface));
  }
  .title {
    font-weight: 600;
  }
  /* The hours: one line an hour (`--hour` high), the label in the gutter at the start. */
  .grid {
    --hour: 4.5rem;
    --gutter: 3.2rem;
    position: relative;
    block-size: calc(var(--hours) * var(--hour));
    margin-block: 8px 12px;
    background: repeating-linear-gradient(to bottom, var(--line) 0 1px, transparent 1px var(--hour));
  }
  .hours {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .hours li {
    position: absolute;
    inset-inline-start: 0;
    inset-block-start: calc(var(--at) * var(--hour) + 2px);
    font-size: 0.8rem;
    font-variant-numeric: tabular-nums;
    color: var(--muted);
  }
  .blocks {
    position: absolute;
    inset-block: 0;
    inset-inline: var(--gutter) 0;
  }
  .blocks li {
    position: absolute;
    inset-block-start: calc(var(--top) * var(--hour) + 1px);
    block-size: calc(var(--len) * var(--hour) - 2px);
    inset-inline-start: calc(var(--col) / var(--cols) * 100%);
    inline-size: calc(100% / var(--cols) - 3px);
  }
  .block {
    display: flex;
    flex-direction: column;
    align-items: start;
    inline-size: 100%;
    block-size: 100%;
    min-block-size: 0;
    min-inline-size: 0;
    min-height: 0;
    min-width: 0;
    padding: 2px 6px;
    text-align: start;
    overflow: clip;
    border-inline-start: 4px solid var(--accent);
    background: color-mix(in srgb, var(--accent) 14%, var(--surface));
    font-size: 0.85rem;
    line-height: 1.2;
  }
  .block > span {
    max-inline-size: 100%;
    white-space: nowrap;
    overflow: clip;
    text-overflow: ellipsis;
  }
  .when {
    font-variant-numeric: tabular-nums;
  }
  .cancelled .title {
    text-decoration: line-through;
  }
  .cancelled {
    border-inline-start-color: var(--muted);
  }
</style>
