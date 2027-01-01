<script lang="ts">
  // The work time on the phone is two buttons: "Work from now" and "End now", with the time that runs in sight. A press
  // counts with the time it was made at, also without the PC: it waits in the queue and arrives with that time. The last
  // reading of today is kept, so that work begun before can be ended without a connection.
  import { untrack } from 'svelte';
  import type { App } from '../lib/app.svelte';
  import type { Lang, Translate } from '../lib/i18n';
  import { partText } from '../lib/partTexts';
  import { shownPart, type Part } from '../lib/parts';
  import { HubRefused } from '../lib/source';
  import { beginOp, clockOf, coveredText, endAt, endOp, firstArea, keptEntries, lengthText, pressesOf, readKept, workDay, workEntries, type WorkEntry } from '../lib/worktime';
  import { worktimeTranslator } from '../lib/worktimeTexts';
  import PartPanel from './PartPanel.svelte';
  import PartTabs from './PartTabs.svelte';

  let { app, t, lang }: { app: App; t: Translate; lang: Lang } = $props();
  const wt = $derived(worktimeTranslator(lang));

  // The clock of the page: what is shown follows it, what is written reads the time at the press.
  let now = $state(untrack(() => app.now()));
  $effect(() => {
    const tick = () => (now = app.now());
    const timer = setInterval(tick, 10_000);
    // Android stops the timer of a page in the background: back in front, the time is right at once.
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  });
  const clock = $derived(clockOf(now));
  const day = $derived((void now, app.day));

  const areas = $derived((app.view?.areas ?? []).map((a) => a.name));
  const areaKey = $derived(areas.join('/'));
  let picked = $state<string | null>(untrack(() => app.keptWork('area')));
  const area = $derived(firstArea(areas, picked));

  let entries = $state.raw<WorkEntry[] | null>(null);
  let problem = $state<'refused' | 'failed' | null>(null);
  let again = $state(0);
  const live = $derived(app.connection === 'live');
  /** How many presses wait: one that left the queue is on the PC now, and the day is to be read again. */
  const inQueue = $derived(pressesOf(app.pending).length);
  /** A press just left the queue and the day is not read again yet: until then nothing is offered twice. */
  let settling = $state(false);
  let before = 0;
  /** The day `entries` are of. */
  let shownDay = '';

  $effect(() => {
    void again;
    void app.view?.rev;
    const count = inQueue;
    const online = live;
    const date = day;
    const shown = new Set(areaKey === '' ? [] : areaKey.split('/'));
    let current = true;
    untrack(() => {
      if (count < before) settling = true;
      before = count;
      entries = entries && shownDay === date ? entries.filter((e) => shown.has(e.area)) : readKept(app.keptWork('day'), shown, date, pressesOf(app.pending));
      shownDay = date;
      // A press made here waits beside the day that is kept: it may arrive while this view is closed.
      if (entries && !settling) app.keepWork('day', keptEntries(entries, date, pressesOf(app.pending)));
    });
    if (online) void read(date, shown, () => current);
    else untrack(unsettled);
    return () => {
      current = false;
    };
  });

  /**
   * A press arrived and the day could not be read after it: what was read before is not the day any more. It is said to be
   * unread, instead of "no work is running" beside work that runs.
   */
  function unsettled(): void {
    if (!settling) return;
    settling = false;
    entries = null;
    app.keepWork('day', '{}');
  }

  async function read(date: string, shown: ReadonlySet<string>, current: () => boolean): Promise<void> {
    let found: WorkEntry[] | null = null;
    let why: typeof problem = null;
    try {
      found = workEntries(await app.worktime(date), shown, date);
      if (!found) why = 'failed';
    } catch (error) {
      if (error instanceof HubRefused && (error.code === 'not_for_devices' || error.status === 404)) why = 'refused';
      else if (app.connection === 'live') why = 'failed';
    }
    if (!current()) return;
    problem = why;
    if (!found) return unsettled();
    settling = false;
    entries = found;
    app.keepWork('day', keptEntries(found, date, pressesOf(app.pending)));
  }

  const work = $derived(workDay(entries ?? [], app.pending, day));
  const running = $derived(work.running);
  const end = $derived(running ? endAt(running.start, clock) : null);
  const mayEnd = $derived(running?.entry ? app.may('change') : app.may('create'));
  const blocked = $derived(app.busy || settling);

  // One part at a time (MUI-09): the buttons, or what was worked today.
  let chosen = $state('now');
  const parts = $derived.by(() => {
    const out: Part[] = [];
    if (problem !== 'refused' || running) out.push({ id: 'now', label: partText('now') });
    if (work.rows.length > 0) out.push({ id: 'today', label: partText('today') });
    return out;
  });
  const part = $derived(shownPart(parts, chosen));
  const alone = $derived(parts.length === 1);

  function pick(name: string): void {
    picked = name;
    app.keepWork('area', name);
  }

  async function begin(): Promise<void> {
    if (area === '' || running || work.unclear) return;
    pick(area);
    const at = app.now();
    await app.writeWork(beginOp(area, app.day, clockOf(at)), area);
    now = app.now();
  }

  async function finish(): Promise<void> {
    if (!running || day !== app.day) return;
    const at = endAt(running.start, clockOf(app.now()));
    if (at === null) return;
    if (running.entry) await app.writeWork(endOp(running.entry, at), running.area);
    else if (running.clientOpId !== null) await app.endWaitingWork(running.clientOpId, at);
    now = app.now();
  }
</script>
<div class="flat">
<h2 class="visually-hidden">{t('worktime.title')}</h2>

<div role="status">
  {#if problem === 'refused'}
    <p class="note" data-testid="worktime-refused">{wt('refused')}</p>
  {:else if app.connection === 'offline'}
    <p class="note" data-testid="worktime-offline">{wt('offline')}</p>
  {:else if problem === 'failed'}
    <p class="note" data-testid="worktime-failed">{wt('failed')}</p>
  {/if}
</div>
{#if problem === 'failed' && live}
  <p class="flat-pad"><button onclick={() => (again += 1)}>{wt('retry')}</button></p>
{/if}
{#if work.stuck}
  <p class="note" data-testid="worktime-stuck">{wt('stuck')} <button onclick={() => (app.screen = 'queue')}>{wt('look')}</button></p>
{/if}

{#if parts.length > 1}<PartTabs name="worktime" label={partText('parts')} {parts} current={part} onselect={(id) => (chosen = id)} />{/if}
{#if problem !== 'refused' || running}
  <PartPanel name="worktime" id="now" current={part} {alone}>
  <section class="card" aria-labelledby="worktime-now" data-testid="worktime-now">
    {#if running}
      <p id="worktime-now">{wt('runs', { start: running.start })} <span class="muted">· {running.area}{running.waits ? ` · ${wt('waits')}` : ''}</span></p>
      <!-- Not a live region: a screen reader would read out every minute. -->
      <p class="time" data-testid="worktime-length">{lengthText(running.start, clock)}</p>
      <div class="thumb">
        <button class="primary" disabled={blocked || !mayEnd || end === null} aria-describedby="worktime-why" onclick={() => void finish()}>{wt('end')}</button>
      </div>
      <p class="muted" id="worktime-why">{!mayEnd ? wt('no_end') : end === null ? wt('just_begun') : ''}</p>
    {:else}
      <p id="worktime-now">{entries === null && (!live || problem === 'failed') ? wt('unread') : wt('none')}</p>
      {#if areas.length > 1}
        <label for="worktime-area">{wt('area')}</label>
        <select id="worktime-area" value={area} onchange={(e) => pick(e.currentTarget.value)}>
          {#if area === ''}<option value="" disabled>{wt('area_pick')}</option>{/if}
          {#each areas as name (name)}<option value={name}>{name}</option>{/each}
        </select>
      {/if}
      <div class="thumb">
        <button class="primary" disabled={blocked || !app.may('create') || area === '' || work.unclear} aria-describedby="worktime-why" onclick={() => void begin()}>{wt('begin')}</button>
      </div>
      <p class="muted" id="worktime-why">{!app.may('create') ? wt('no_begin') : area === '' ? wt('area_pick') : ''}</p>
    {/if}
  </section>
  </PartPanel>
{/if}

{#if work.rows.length > 0}
  <PartPanel name="worktime" id="today" current={part} {alone} flush>
  <section aria-labelledby="worktime-day">
    <h3 id="worktime-day" class:visually-hidden={!alone}>{wt('today')}</h3>
    <ul class="flat-rows" data-testid="worktime-rows">
      {#each work.rows as row (row.key)}
        <li>
          <span>{row.start} – {row.end ?? wt('open_end')}</span>
          <span class="muted">{row.area}{row.waits ? ` · ${wt('waits')}` : ''}</span>
          <span class="length">{lengthText(row.start, row.end ?? clock)}</span>
        </li>
      {/each}
    </ul>
    <p class="sum" data-testid="worktime-sum">{wt('sum', { hours: coveredText(work.rows, clock) })}</p>
    {#if (app.view?.hiddenAreas ?? 0) > 0}<p class="muted flat-pad">{wt('part')}</p>{/if}
  </section>
  </PartPanel>
{/if}
</div>

<style>
  h3 {
    font-size: 1rem;
    margin: 0;
    padding: 12px 16px 6px;
  }
  .card {
    overflow-wrap: anywhere;
  }
  .card > p {
    margin: 0 0 6px;
  }
  .time {
    font-size: 2.6rem;
    font-variant-numeric: tabular-nums;
    line-height: 1.1;
  }
  .note {
    margin: 0;
    padding: 10px 16px;
    border-bottom: 1px solid var(--line);
    background: var(--surface);
  }
  label {
    display: block;
    margin-bottom: 4px;
  }
  select {
    width: 100%;
    min-height: 48px;
  }
  .thumb button {
    width: 100%;
    min-height: 56px;
    margin: 8px 0;
  }
  li {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 10px;
    padding: 12px 16px;
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }
  .sum {
    margin: 0;
    padding: 12px 16px;
    text-align: right;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .length {
    margin-left: auto;
  }
</style>
