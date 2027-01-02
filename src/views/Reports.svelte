<script lang="ts">
  // The reports and reference works of the areas this phone shows (the hub cut them, MOB-02): a list, newest first,
  // with a search and the filters area and kind, and a reader. Read only, and only while the PC can be reached. The
  // text is untrusted: the reader of the kit makes elements from it, never HTML (MSEC-05). A reference the engine knows
  // is a link: an open task opens here, another report in this reader; everything else stays text.
  import { tick, untrack } from 'svelte';
  import Blocks from 'appkit-ui/Blocks.svelte';
  import { parseMarkdown, type RefInline } from 'appkit-ui/markdown';
  import { markHidden } from 'appkit-ui/text';
  import type { App } from '../lib/app.svelte';
  import { dayText } from '../lib/format';
  import type { Lang } from '../lib/i18n';
  import { filterReports, place, refsOf, reportDetail, reportList, type ReportBrief, type ReportDetail } from '../lib/reports';
  import { reportsTranslator } from '../lib/reportsTexts';
  import { HubRefused } from '../lib/source';
  import { partText } from '../lib/partTexts';
  import Icon from './Icon.svelte';
  import RecordingPlayer from './RecordingPlayer.svelte';

  let { app, lang }: { app: App; lang: Lang } = $props();

  const rt = $derived(reportsTranslator(lang));

  let filter = $state({ ...place.filter });
  let trail = $state([...place.trail]);
  $effect(() => {
    place.filter = { ...filter };
    place.trail = [...trail];
  });

  /** The choices of area and kind stand behind the symbol beside the search; one that is set marks it. */
  let filtering = $state(false);

  type Unread = 'loading' | 'offline' | 'refused' | 'gone' | 'failed';
  type Read<T> = { state: Unread } | { state: 'read'; value: T };
  let list = $state.raw<Read<{ items: ReportBrief[]; partial: boolean }>>({ state: 'loading' });
  let doc = $state.raw<Read<ReportDetail>>({ state: 'loading' });
  let again = $state(0);
  // The place in a recording that was tapped: its player is open. `ask` counts, so the same place leads there again.
  let playing = $state.raw<{ report: string; file: string; start: number; ask: number } | null>(null);

  const opened = $derived(trail.at(-1) ?? null);
  const live = $derived(app.connection === 'live');
  // By its names: a refreshed snapshot with the same areas reads nothing again.
  const areaKey = $derived((app.view?.areas ?? []).map((a) => a.name).join('/'));
  const shown = $derived(new Set(areaKey === '' ? [] : areaKey.split('/')));

  function problem(error: unknown, one: boolean): Unread {
    if (!(error instanceof HubRefused)) return 'failed';
    // `not_found` for one report is about the report; a hub without the route for a phone says so for both.
    if (one && error.code === 'not_found') return 'gone';
    return error.code === 'not_for_devices' || error.status === 404 ? 'refused' : 'failed';
  }

  /**
   * A read that failed (a busy hub, an answer the page cannot read) leaves what was read before standing, as the
   * comment below says; `refused` and `gone` replace it, or the phone would show what is no longer released.
   * `same`: what stands is the answer to this very question (not the report that was open before).
   */
  function keepRead<T>(now: Read<T>, next: Read<T>, same: boolean): Read<T> {
    return next.state === 'failed' && now.state === 'read' && same ? now : next;
  }

  /** Ask the hub and hand the answer to `set`, unless the effect was run again meanwhile (the returned cleanup). */
  function read<T>(id: string | undefined, parse: (answer: unknown) => T | null, set: (r: Read<T>) => void): () => void {
    let current = true;
    app.reports(id).then(
      (answer) => {
        if (!current) return;
        const value = parse(answer);
        set(value === null ? { state: 'failed' } : { state: 'read', value });
      },
      (error: unknown) => {
        if (current) set({ state: problem(error, id !== undefined) });
      },
    );
    return () => {
      current = false;
    };
  }

  // What was read stays readable when the connection goes; it is read again when it is back.
  $effect(() => {
    void again;
    const areas = shown;
    if (untrack(() => list.state) !== 'read') list = { state: live ? 'loading' : 'offline' };
    if (!live) return;
    return read(undefined, (d) => reportList(d, areas), (r) => (list = keepRead(list, r, true)));
  });

  $effect(() => {
    void again;
    const id = opened;
    const areas = shown;
    if (id === null) return;
    const here = untrack(() => doc.state === 'read' && doc.value.report.id === id);
    if (!here) doc = { state: live ? 'loading' : 'offline' };
    if (!live) return;
    return read(id, (d) => reportDetail(d, areas), (r) => (doc = keepRead(doc, r, doc.state === 'read' && doc.value.report.id === id)));
  });

  const items = $derived(list.state === 'read' ? list.value.items : []);
  const areaNames = $derived([...new Set(items.map((r) => r.area))].sort());
  const matches = $derived(filterReports(items, filter));

  const table = $derived(doc.state === 'read' ? refsOf(doc.value.refs) : null);
  const blocks = $derived(doc.state === 'read' && table ? parseMarkdown(doc.value.text, { refs: table.refs, recordings: true }) : []);

  function show(id: string): void {
    if (trail.length === 0) place.scroll = window.scrollY;
    trail = [...trail, id];
    playing = null;
    window.scrollTo(0, 0);
  }

  async function back(all: boolean): Promise<void> {
    trail = all ? [] : trail.slice(0, -1);
    playing = null;
    await tick();
    window.scrollTo(0, trail.length === 0 ? place.scroll : 0);
  }

  function onrecording(file: string, start: number): void {
    if (opened !== null) playing = { report: opened, file, start, ask: (playing?.ask ?? 0) + 1 };
  }

  function onref(ref: RefInline): void {
    const found = table?.open(ref.href);
    if (!found) return;
    if (found.kind === 'report') return show(found.target);
    const id = found.target;
    const brief = app.view?.tasks.find((x) => x.id === id);
    void app.openTask(
      brief ?? { id, area: id.split('/')[0] ?? '', title: id, status: null, prio: null, due: null, remind: null, openQuestions: 0, etag: null },
    );
  }
</script>

{#snippet unread(state: Unread)}
  <p class="muted flat-pad" role="status" data-testid="reports-{state}">{rt(state)}</p>
  {#if state === 'failed'}<p class="flat-pad"><button onclick={() => (again += 1)}>{rt('retry')}</button></p>{/if}
{/snippet}

{#if opened === null}
  <section class="flat" aria-labelledby="reports-title" data-testid="reports">
    <h2 id="reports-title" class="visually-hidden">{rt('title')}</h2>
    {#if list.state !== 'read'}
      {@render unread(list.state)}
    {:else}
      <div class="flat-tools">
        <input type="search" bind:value={filter.text} autocomplete="off" aria-label={rt('search')} placeholder={rt('search')} data-testid="reports-search" />
        <button
          class="filter"
          class:on={filter.area !== '' || filter.kind !== ''}
          aria-label={partText('filter')}
          aria-expanded={filtering}
          aria-controls="reports-filter"
          data-testid="reports-filter"
          onclick={() => (filtering = !filtering)}><Icon name="filter" /></button
        >
      </div>
      <div class="flat-tools" id="reports-filter" hidden={!filtering}>
        <label
          >{rt('area')}
          <select bind:value={filter.area} data-testid="reports-area">
            <option value="">{rt('area.all')}</option>
            {#each areaNames as area (area)}<option value={area}>{area}</option>{/each}
          </select>
        </label>
        <label
          >{rt('kind')}
          <select bind:value={filter.kind} data-testid="reports-kind">
            <option value="">{rt('kind.all')}</option>
            <option value="report">{rt('kind.report')}</option>
            <option value="reference">{rt('kind.reference')}</option>
          </select>
        </label>
      </div>
      {#if list.value.partial}<p class="muted flat-pad" role="note" data-testid="reports-partial">{rt('partial')}</p>{/if}
      {#if matches.length === 0}
        <p class="muted flat-pad" role="status">{rt(items.length === 0 ? 'none' : 'none_filter')}</p>
      {:else}
        <p class="muted count" role="status">{rt('count', { n: matches.length, total: items.length })}</p>
        <ul class="flat-rows">
          {#each matches as r (r.id)}
            <li>
              <button class="row" data-report={r.id} onclick={() => show(r.id)}>
                <span class="title untrusted">{markHidden(r.title)}</span>
                <span class="muted">{r.area} · {rt(`kind.${r.kind}`)}{#if r.date}{` · ${dayText(r.date, lang)}`}{/if}</span>
              </button>
            </li>
          {/each}
        </ul>
      {/if}
    {/if}
  </section>
{:else}
  <p class="ways">
    <button data-testid="reports-list" onclick={() => void back(true)}>← {rt('list')}</button>
    {#if trail.length > 1}<button data-testid="reports-back" onclick={() => void back(false)}>← {rt('back')}</button>{/if}
  </p>
  {#if doc.state !== 'read'}
    {@render unread(doc.state)}
  {:else}
    {@const report = doc.value.report}
    <article aria-labelledby="report-title" class:under-player={playing !== null}>
      <h2 id="report-title" class="untrusted" data-testid="report-title">{markHidden(report.title)}</h2>
      <p class="muted">{report.area} · {rt(`kind.${report.kind}`)}{#if report.date}{` · ${dayText(report.date, lang)}`}{/if}</p>
      <div class="text" data-testid="report-text"><Blocks {blocks} headingBase={2} {onref} {onrecording} /></div>
      {#if doc.value.truncated}<p class="muted" role="note" data-testid="report-truncated">{rt('truncated')}</p>{/if}
    </article>
    <RecordingPlayer {app} {lang} place={playing} onclose={() => (playing = null)} />
  {/if}
{/if}

<style>
  .filter {
    font-size: 1.3rem;
  }
  .filter.on {
    border-color: var(--accent);
    color: var(--accent);
  }
  .flat-tools[hidden] {
    display: none;
  }
  /* Side by side where both choices fit their words, else one below the other. */
  #reports-filter {
    flex-wrap: wrap;
  }
  .flat-tools label {
    display: grid;
    flex: 1 1 9.5rem;
    gap: 4px;
    min-width: 0;
  }
  select {
    width: 100%;
    min-width: 0;
  }
  .count {
    margin: 0;
    padding: 8px 16px;
    font-size: 0.85rem;
  }
  .ways {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  /* The player is a sheet over the lower part of the page (at most 70vh): the end of the text can be scrolled above it. */
  .under-player {
    padding-block-end: 70vh;
  }
  .text {
    overflow-wrap: anywhere;
  }
</style>
