<script lang="ts">
  // The reports and reference works of the areas this phone shows (the hub cut them, MOB-02): a list, newest first,
  // with a search and the filters area and kind, and a reader. Read only, and only while the PC can be reached. The
  // text is untrusted: the reader of the kit makes elements from it, never HTML (MSEC-05). A reference the engine knows
  // is a link: an open task opens here, another report in this reader; everything else stays text.
  import { tick, untrack } from 'svelte';
  import Blocks from 'appkit-ui/Blocks.svelte';
  import { parseMarkdown, type RefInline } from 'appkit-ui/markdown';
  import { markHidden } from 'appkit-ui/text';
  import { stampText } from 'appkit-ui/video-time';
  import type { App } from '../lib/app.svelte';
  import { dayText } from '../lib/format';
  import type { Lang } from '../lib/i18n';
  import { filterReports, place, refsOf, reportDetail, reportList, type ReportBrief, type ReportDetail } from '../lib/reports';
  import { reportsTranslator } from '../lib/reportsTexts';
  import { HubRefused } from '../lib/source';

  let { app, lang }: { app: App; lang: Lang } = $props();

  const rt = $derived(reportsTranslator(lang));

  let filter = $state({ ...place.filter });
  let trail = $state([...place.trail]);
  $effect(() => {
    place.filter = { ...filter };
    place.trail = [...trail];
  });

  type Unread = 'loading' | 'offline' | 'refused' | 'gone' | 'failed';
  type Read<T> = { state: Unread } | { state: 'read'; value: T };
  let list = $state.raw<Read<{ items: ReportBrief[]; partial: boolean }>>({ state: 'loading' });
  let doc = $state.raw<Read<ReportDetail>>({ state: 'loading' });
  let again = $state(0);
  // The place in a recording that was tapped. The phone gets no video from the PC, so the page says that.
  let missed = $state.raw<{ file: string; at: string } | null>(null);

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
    missed = null;
    window.scrollTo(0, 0);
  }

  async function back(all: boolean): Promise<void> {
    trail = all ? [] : trail.slice(0, -1);
    missed = null;
    await tick();
    window.scrollTo(0, trail.length === 0 ? place.scroll : 0);
  }

  function onrecording(file: string, start: number): void {
    missed = { file: file.slice(file.lastIndexOf('/') + 1), at: stampText(start) };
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
  <p class="muted" role="status" data-testid="reports-{state}">{rt(state)}</p>
  {#if state === 'failed'}<p><button onclick={() => (again += 1)}>{rt('retry')}</button></p>{/if}
{/snippet}

{#if opened === null}
  <p><button onclick={() => (app.screen = 'today')}>← {rt('today')}</button></p>
  <section aria-labelledby="reports-title" data-testid="reports">
    <h2 id="reports-title">{rt('title')}</h2>
    {#if list.state !== 'read'}
      {@render unread(list.state)}
    {:else}
      <div class="choose">
        <label class="search">{rt('search')} <input type="search" bind:value={filter.text} autocomplete="off" data-testid="reports-search" /></label>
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
      {#if list.value.partial}<p class="muted" role="note" data-testid="reports-partial">{rt('partial')}</p>{/if}
      {#if matches.length === 0}
        <p class="muted" role="status">{rt(items.length === 0 ? 'none' : 'none_filter')}</p>
      {:else}
        <p class="muted" role="status">{rt('count', { n: matches.length, total: items.length })}</p>
        <ul>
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
    <article aria-labelledby="report-title">
      <h2 id="report-title" class="untrusted" data-testid="report-title">{markHidden(report.title)}</h2>
      <p class="muted">{report.area} · {rt(`kind.${report.kind}`)}{#if report.date}{` · ${dayText(report.date, lang)}`}{/if}</p>
      <div class="text" data-testid="report-text"><Blocks {blocks} headingBase={2} {onref} {onrecording} /></div>
      {#if doc.value.truncated}<p class="muted" role="note" data-testid="report-truncated">{rt('truncated')}</p>{/if}
      <!-- Always in the page, so the change is announced; sticky, so it is seen from anywhere in a long report. -->
      <p class="recording-note untrusted" role="status" data-testid="report-recording">
        {#if missed}{rt('recording', { file: markHidden(missed.file), at: missed.at })}{/if}
      </p>
    </article>
  {/if}
{/if}

<style>
  ul {
    list-style: none;
    padding: 0;
    margin: 0;
    display: grid;
    gap: 6px;
  }
  .row {
    width: 100%;
    display: grid;
    gap: 2px;
    text-align: left;
    padding: 10px 12px;
    min-height: 48px;
  }
  .title {
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  .choose {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }
  .choose label {
    display: grid;
    gap: 4px;
    min-width: 0;
  }
  .choose select,
  .choose input {
    width: 100%;
    min-width: 0;
  }
  .search {
    grid-column: 1 / -1;
  }
  .ways {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .text {
    overflow-wrap: anywhere;
  }
  .recording-note {
    position: sticky;
    /* above the fixed bar of the page */
    bottom: calc(80px + env(safe-area-inset-bottom));
    overflow-wrap: anywhere;
    padding: 10px 12px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--surface);
  }
  .recording-note:empty {
    padding: 0;
    border: 0;
    margin: 0;
  }
</style>
