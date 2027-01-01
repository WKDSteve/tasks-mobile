<script module lang="ts">
  /** Kept while the page runs: coming back from a meeting shows the day as it was left. */
  let asGrid = $state(false);
</script>

<script lang="ts">
  // A day of the meetings of the shown areas as a list: the all-day ones above, the others by their beginning with time,
  // title and place, the one going on marked. The same day as a grid by the time of day is the other tab (MUI-09) (side by side
  // where they overlap, `dayGrid.ts`). Day before and after, today to come back; a tap opens the meeting. Loaded when it
  // is opened: it is not part of the start of the page.
  // The events of the calendars released on the PC (`released.ts`) stand among them by their time, with the name of their
  // calendar; a tap opens the time and the link in place. The last reading is kept for the time without the PC.
  import { untrack } from 'svelte';
  import { markHidden } from 'appkit-ui/text';
  import { addDays, dayGrid, isRunning, MIN_SPAN } from '../lib/dayGrid';
  import { dayText, weekdayText, dateTimeText } from '../lib/format';
  import { place } from '../lib/place';
  import { originalTime } from '../lib/zones';
  import type { App } from '../lib/app.svelte';
  import type { Lang, Translate } from '../lib/i18n';
  import { covers, foreignRows, keepText, keptReleased, readReleased, releasedQuery, type ForeignRow, type KeptReleased } from '../lib/released';
  import { meetingDayTranslator } from '../lib/meetingDayTexts';
  import { HubRefused } from '../lib/source';
  import type { MeetingBrief } from '../lib/types';
  import { partText } from '../lib/partTexts';
  import PartPanel from './PartPanel.svelte';
  import PartTabs from './PartTabs.svelte';

  let { app, t, lang }: { app: App; t: Translate; lang: Lang } = $props();
  const rt = $derived(meetingDayTranslator(lang));

  const day = $derived(app.meetingDay ?? app.day);
  const grid = $derived(dayGrid(app.dayMeetings ?? [], day));
  const hours = $derived(Array.from({ length: grid.last - grid.first }, (_, i) => grid.first + i));
  const pad = (n: number) => String(n).padStart(2, '0');
  // the minute of the day, for the meeting going on
  const minute = () => app.now().getHours() * 60 + app.now().getMinutes();
  let now = $state(minute());
  $effect(() => {
    void day;
    now = minute();
    const tick = setInterval(() => (now = minute()), 30_000);
    return () => clearInterval(tick);
  });
  const ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
  let foreign = $state.raw<KeptReleased | null>(untrack(() => keptReleased(app.keptWork('calendars'), app.now(), ZONE)));
  let foreignFailed = $state(false);
  $effect(() => {
    // Read again with every reading of the list.
    void app.viewAt;
    if (app.connection !== 'live') return;
    let current = true;
    untrack(() => void readForeign(() => current));
    return () => {
      current = false;
    };
  });

  async function readForeign(current: () => boolean): Promise<void> {
    try {
      const read = readReleased(await app.released(releasedQuery(app.day, ZONE)));
      if (!current()) return;
      foreignFailed = read === null;
      if (!read) return;
      foreign = { at: app.now().getTime(), zone: ZONE, read };
      app.keepWork('calendars', keepText(foreign));
    } catch (error) {
      if (!current()) return;
      // A hub without the route, or one that does not give it to this phone (any more): nothing of it stays here.
      const none = error instanceof HubRefused && (error.code === 'not_for_devices' || error.status === 404);
      foreignFailed = !none;
      if (!none) return;
      foreign = null;
      app.keepWork('calendars', '');
    }
  }

  const others = $derived(foreign ? foreignRows(foreign.read, day) : []);
  const othersAllDay = $derived(others.filter((r) => r.top === null));
  const othersTimed = $derived(others.filter((r) => r.top !== null));
  type Row = { at: number; block: (typeof grid.blocks)[number]; other: null } | { at: number; block: null; other: ForeignRow };
  const rows = $derived<Row[]>(
    [...grid.blocks.map((block) => ({ at: block.top, block, other: null })), ...othersTimed.map((other) => ({ at: other.top!, block: null, other }))].sort((a, b) => a.at - b.at),
  );
  const goesOn = (r: ForeignRow) => day === app.day && r.top !== null && r.top <= now && now < (r.till ?? r.top + MIN_SPAN);
  const parts = [
    { id: 'list', label: partText('list') },
    { id: 'grid', label: partText('grid') },
  ];
  const part = $derived(asGrid ? 'grid' : 'list');
  const where = (m: MeetingBrief) => [m.area, m.location ? markHidden(m.location) : null].filter((x) => x !== null).join(' · ');
</script>

{#snippet foreignRow(r: ForeignRow)}
  {@const running = goesOn(r)}
  <details class="foreign" class:running data-foreign={r.id}>
    <summary aria-current={running ? 'time' : undefined}>
      <span class="lines">
        {#if r.start}<span class="when">{r.start}{#if r.end}–{r.end}{/if}{#if running} · <strong>{rt('now')}</strong>{/if}</span>{/if}
        <span class="title untrusted">{markHidden(r.title) || rt('untitled')}</span>
        <span class="muted untrusted">{rt('from', { name: markHidden(r.source) })}</span>
      </span>
    </summary>
    <p>{dayText(day)}, {r.start ? `${r.start}${r.end ? `–${r.end}` : ''}` : rt('whole_day')}</p>
    {#if r.link}
      <p><a class="hit" href={r.link} target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">{rt('open', { host: new URL(r.link).host })}</a></p>
    {:else}
      <p class="muted">{rt('no_link')}</p>
    {/if}
  </details>
{/snippet}
<section class="flat" aria-labelledby="meetday-title" data-testid="meeting-day" data-day={day}>
  <div class="flat-head day">
    <button aria-label={rt('prev')} data-testid="meetday-prev" onclick={() => void app.openMeetingDay(addDays(day, -1))}>‹</button>
    <h2 id="meetday-title" aria-live="polite">{day === app.day ? `${rt('today')}, ` : ''}{weekdayText(day)} <span class="muted">{dayText(day)}</span></h2>
    <button aria-label={rt('next')} data-testid="meetday-next" onclick={() => void app.openMeetingDay(addDays(day, 1))}>›</button>
  </div>
  {#if day !== app.day}
    <button class="flat-back" data-testid="meetday-today" onclick={() => void app.openMeetingDay(app.day)}>← {rt('today')}</button>
  {/if}
  <PartTabs name="meetday" label={partText('parts')} {parts} current={part} onselect={(id) => (asGrid = id === 'grid')} />
  <!-- One panel for both: what stands above and below the list is the same for the hours. -->
  <PartPanel name="meetday" id={part} current={part} flush>

  {#if app.connection !== 'live' && app.viewAt && app.dayMeetings !== null}
    <p class="note" role="status" data-testid="meetday-as-of">{t('today.as_of', { at: dateTimeText(Date.parse(app.viewAt)) })}</p>
  {/if}
  {#if app.dayMeetings === null}
    <p class="muted flat-pad" role="status">{rt('unread')}</p>
  {/if}
  {#if grid.allDay.length + othersAllDay.length > 0}
    <h3 class="label">{rt('all_day')}</h3>
    <ul class="flat-rows" data-testid="meetday-all-day">
      {#each grid.allDay as m (m.id)}
        <li>
          <button class="row" class:cancelled={m.status === 'cancelled'} data-meeting={m.id} onclick={() => void app.openMeeting(m, 'meetingday')}>
            <span class="title untrusted">{#if m.icon}<span aria-hidden="true">{m.icon} </span>{/if}{markHidden(m.title)}</span>
            <span class="muted">{where(m)}{#if m.status === 'cancelled'} · {t('meeting.cancelled')}{/if}</span>
          </button>
        </li>
      {/each}
      {#each othersAllDay as r (r.id)}<li>{@render foreignRow(r)}</li>{/each}
    </ul>
  {/if}
  {#if app.dayMeetings !== null && grid.blocks.length === 0 && grid.allDay.length === 0}
    <p class="muted flat-pad">{rt('none')}</p>
  {/if}
  {#if !asGrid && rows.length > 0}
    <ul class="flat-rows" data-testid="meetday-list">
      {#each rows as row (row.other ? `other:${row.other.id}` : row.block.meeting.id)}
        {#if row.other}
          <li>{@render foreignRow(row.other)}</li>
        {:else}
          {@const b = row.block}
          {@const running = day === app.day && isRunning(b, now)}
          <li>
            <button class="row" class:cancelled={b.meeting.status === 'cancelled'} class:running aria-current={running ? 'time' : undefined} data-meeting={b.meeting.id} onclick={() => void app.openMeeting(b.meeting, 'meetingday')}>
              <span class="when">{b.from}{#if b.to}–{b.to}{/if}{#if originalTime(b.meeting)}
                  <span data-testid="original-time">({markHidden(originalTime(b.meeting))})</span>{/if}{#if running} · <strong>{rt('now')}</strong>{/if}</span
              >
              <span class="title untrusted">{#if b.meeting.icon}<span aria-hidden="true">{b.meeting.icon} </span>{/if}{markHidden(b.meeting.title)}</span>
              <span class="muted">{where(b.meeting)}{#if b.meeting.status === 'cancelled'} · {t('meeting.cancelled')}{/if}</span>
            </button>
          </li>
        {/if}
      {/each}
    </ul>
  {:else if asGrid && app.dayMeetings !== null}
  <div class="grid" use:place={{ hours: grid.last - grid.first }} data-testid="meetday-grid">
    <ol class="hours" aria-hidden="true">
      {#each hours as h (h)}
        <li use:place={{ at: h - grid.first }}>{pad(h)}:00</li>
      {/each}
    </ol>
    <ul class="blocks" aria-label={rt('grid')}>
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
  {#if asGrid && othersTimed.length > 0}
    <h3 class="label">{rt('others')}</h3>
    <ul class="flat-rows" data-testid="meetday-others">
      {#each othersTimed as r (r.id)}<li>{@render foreignRow(r)}</li>{/each}
    </ul>
  {/if}
  {#if app.dayMeetingsPartial}<p class="muted flat-pad" role="status">{t('meetings.partial')}</p>{/if}
  <div role="status" data-testid="meetday-calendars">
    {#if foreignFailed && app.connection === 'live'}<p class="note">{rt('failed')}</p>{/if}
    {#if foreign && foreign.read.sources.length > 0}
      {#if foreignFailed || app.connection !== 'live'}<p class="note">{rt('as_of', { at: dateTimeText(foreign.at) })}</p>{/if}
      {#if !covers(foreign.read, day)}<p class="muted flat-pad">{rt('window')}</p>{/if}
      {#each foreign.read.sources.filter((s) => !s.ok) as s (s.id)}<p class="muted untrusted flat-pad">{rt('source_failed', { name: markHidden(s.name) })}</p>{/each}
    {/if}
  </div>
  </PartPanel>
</section>

<style>
  .day {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 4px;
    text-align: center;
  }
  .day h2 {
    margin: 0;
    font-size: 1.1rem;
  }
  .day button {
    flex: none;
    border: 0;
    background: none;
    font-size: 1.5rem;
  }
  .label {
    font-size: 0.85rem;
    margin: 0;
    padding: 10px 16px 4px;
  }
  .note {
    margin: 0;
    padding: 10px 16px;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .flat-rows > li > .running {
    border-inline-start: 4px solid var(--accent);
    background: color-mix(in srgb, var(--accent) 14%, var(--surface));
  }
  .title {
    font-weight: 600;
  }
  /* Of another program: a dashed line at its side, beside the name of its calendar. */
  .foreign {
    padding-inline: 12px 16px;
    border-inline-start: 4px dashed var(--muted);
    overflow-wrap: anywhere;
  }
  .foreign summary {
    gap: 8px;
    padding-block: 8px;
  }
  .foreign summary::before {
    content: '▸';
  }
  .foreign[open] > summary::before {
    content: '▾';
  }
  .lines {
    display: grid;
    min-inline-size: 0;
  }
  /* The hours: one line an hour (`--hour` high), the label in the gutter at the start. */
  .grid {
    --hour: 4.5rem;
    --gutter: 3.2rem;
    position: relative;
    block-size: calc(var(--hours) * var(--hour));
    margin: 8px 16px 12px;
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
