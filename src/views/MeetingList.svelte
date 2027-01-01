<script lang="ts">
  import { weekdayText } from '../lib/format';
  // The coming meetings of the areas this phone shows (the hub cut them, MOB-02), by day, read with the list. A tap
  // opens one. `limit`: Today shows the first few and a way to all of them.
  import { markHidden } from 'appkit-ui/text';
  import type { App } from '../lib/app.svelte';
  import type { Translate, TextKey } from '../lib/i18n';
  import type { MeetingBrief } from '../lib/types';
  import { originalTime } from '../lib/zones';

  let { app, t, limit, bare = false }: { app: App; t: Translate; limit?: number; bare?: boolean } = $props();

  const shown = $derived(limit === undefined ? (app.meetings ?? []) : (app.meetings ?? []).slice(0, limit));
  const days = $derived.by(() => {
    const out: { day: string; items: MeetingBrief[] }[] = [];
    for (const m of shown) {
      const last = out[out.length - 1];
      if (last && last.day === m.date) last.items.push(m);
      else out.push({ day: m.date, items: [m] });
    }
    return out;
  });
  const dayName = (day: string) =>
    day === app.day ? t('meetings.today') : weekdayText(day);
</script>

<section aria-labelledby="meetings-title" data-testid="meetings" class:bare>
  <h2 id="meetings-title" class:visually-hidden={bare}>{t('meetings.title')}</h2>
  {#if app.meetings === null}
    <p class="muted">{t('meetings.unread')}</p>
  {:else if app.meetings.length === 0}
    <p class="muted">{t('meetings.none')}</p>
  {:else}
    {#each days as group (group.day)}
      <!-- On the start page today needs no line of its own: the menu and each meeting lead on. -->
      {#if !bare || group.day !== app.day}<h3 class="day">
        <button class="link" data-meeting-day={group.day} aria-label={t('meetings.day', { day: dayName(group.day) })} onclick={() => void app.openMeetingDay(group.day)}
          >{dayName(group.day)} ›</button
        >
      </h3>{/if}
      <ul>
        {#each group.items as m (m.id)}
          <li>
            <button class="row" data-meeting={m.id} onclick={() => void app.openMeeting(m)}>
              <span class="when">{m.time ?? '·'}</span>
              <span class="title untrusted">{#if m.icon}<span aria-hidden="true">{m.icon} </span>{/if}{markHidden(m.title)}</span>
              {#if !bare}<span class="muted">{#if originalTime(m)}<span data-testid="original-time">({markHidden(originalTime(m))})</span> · {/if}{m.area}{#if m.location} · {markHidden(m.location)}{/if}{#if m.onlineService} · {m.onlineService}{/if}{#if m.status === 'cancelled'} · {t('meeting.cancelled' as TextKey)}{/if}</span>{:else if originalTime(m) || m.status === 'cancelled'}<span class="muted">{#if originalTime(m)}<span data-testid="original-time">({markHidden(originalTime(m))})</span>{/if}{#if m.status === 'cancelled'} {t('meeting.cancelled' as TextKey)}{/if}</span>{/if}
            </button>
          </li>
        {/each}
      </ul>
    {/each}
    {#if app.meetingsPartial}<p class="muted" role="status">{t('meetings.partial')}</p>{/if}
    {#if limit !== undefined && (app.meetings?.length ?? 0) > limit}
      <p><button onclick={() => (app.screen = 'meetings')}>{t('meetings.all')}</button></p>
    {/if}
  {/if}
</section>

<style>
  ul {
    list-style: none;
    padding: 0;
    margin: 0 0 8px;
    display: grid;
    gap: 6px;
  }
  .day {
    font-size: 0.95rem;
    margin: 10px 0 4px;
  }
  .day .link {
    font: inherit;
    background: none;
    border: none;
    padding: 4px 0;
    color: inherit;
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .row {
    width: 100%;
    display: grid;
    grid-template-columns: 3.2rem 1fr;
    gap: 2px 8px;
    text-align: left;
    padding: 10px 12px;
  }
  /* On the start page: flat rows from edge to edge, as the tasks above them. */
  .bare ul {
    gap: 0;
    margin: 0;
  }
  .bare li:not(:first-child) {
    border-top: 1px solid var(--line);
  }
  .bare .row {
    border: 0;
    border-radius: 0;
    padding-inline: 16px;
  }
  .bare .title {
    font-weight: 400;
  }
  .bare .day {
    margin: 0;
    padding: 4px 16px;
    font-size: 0.85rem;
  }
  .bare :global(p) {
    margin-inline: 16px;
  }
  .when {
    font-variant-numeric: tabular-nums;
    grid-row: span 2;
  }
  .title {
    font-weight: 600;
  }
</style>
