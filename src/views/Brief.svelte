<script lang="ts">
  // The short report, read only: a range, a few figures, the decisions, and what was written about the hours.
  import { untrack } from 'svelte';
  import Blocks from 'appkit-ui/Blocks.svelte';
  import { parseMarkdown } from 'appkit-ui/markdown';
  import { markHidden } from 'appkit-ui/text';
  import type { App } from '../lib/app.svelte';
  import { decisionsIn, keepBrief, keptBrief, PRESETS, readBrief, span, spanOk, stretchesIn, type Kept, type Preset } from '../lib/brief';
  import { briefTranslator } from '../lib/briefTexts';
  import type { Lang } from '../lib/i18n';
  import { HubRefused } from '../lib/source';

  let { app, lang }: { app: App; lang: Lang } = $props();
  const bt = $derived(briefTranslator(lang));

  let chosen = $state<Preset | null>('8h');
  let from = $state('');
  let to = $state('');
  let only = $state(false);
  let read = $state<Kept | null>(null);
  let problem = $state<'bad_range' | 'failed' | 'off' | 'offline' | null>(null);
  let loading = $state(false);
  let stale = $state(false);
  let asked = 0;

  async function load(range: { from: number; to: number }): Promise<void> {
    const mine = ++asked;
    loading = true;
    problem = null;
    try {
      const [doc, decisions] = await Promise.all([app.brief(range.from / 1000, range.to / 1000), app.decisions().catch(() => null)]);
      if (mine !== asked) return;
      if (!readBrief(doc)) throw new Error('not a report');
      read = { at: Date.now(), ...range, doc, decisions };
      stale = false;
      keepBrief(read);
    } catch (error) {
      if (mine !== asked) return;
      if (error instanceof HubRefused) {
        read = null;
        problem = error.code === 'brief_off' ? 'off' : 'failed';
      } else {
        read = keptBrief();
        stale = read !== null;
        if (!read) problem = 'offline';
      }
    } finally {
      if (mine === asked) loading = false;
    }
  }

  function pick(preset: Preset): void {
    chosen = preset;
    void load(span(preset, Date.now()));
  }

  function own(event: Event): void {
    event.preventDefault();
    const range = { from: new Date(from).getTime(), to: new Date(to).getTime() };
    chosen = null;
    if (spanOk(range.from, range.to)) void load(range);
    else problem = 'bad_range';
  }

  // Once on opening, and again when the PC is there again.
  $effect(() => {
    void app.connection;
    untrack(() => chosen && pick(chosen));
  });

  const brief = $derived(read && readBrief(read.doc));
  const hours = $derived(read && brief ? stretchesIn(brief.files, read.from, read.to) : []);
  const decisions = $derived(read ? decisionsIn(read.decisions, read.from, read.to) : []);
  const tiles = $derived(
    brief
      ? (
          [
            ['commits', brief.commits],
            ['feat', brief.feat],
            ['fix', brief.fix],
            ['done', brief.tasks?.done ?? 0],
            ['new', brief.tasks?.new ?? 0],
          ] as const
        ).filter(([, n]) => n > 0)
      : [],
  );
  const when = (at: number): string => new Date(at).toLocaleString(lang, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  const taskOf = (id: string | null) => (id === null ? undefined : app.view?.tasks.find((t) => t.id === id));
</script>

<h2>{bt('title')} <small>{bt('experimental')}</small></h2>

<div class="ranges" role="group" aria-label={bt('title')}>
  {#each PRESETS as preset (preset)}
    <button aria-pressed={chosen === preset} onclick={() => pick(preset)}>
      {preset === 'today' || preset === 'week' ? bt(preset) : bt('h', { n: Number.parseInt(preset, 10) })}
    </button>
  {/each}
</div>
<details>
  <summary>{bt('own')}</summary>
  <form onsubmit={own}>
    <label>{bt('from')} <input type="datetime-local" bind:value={from} required /></label>
    <label>{bt('to')} <input type="datetime-local" bind:value={to} required /></label>
    <button type="submit">{bt('show')}</button>
  </form>
</details>

{#if problem}<p role="alert">{bt(problem)}</p>{/if}
{#if loading}<p role="status">{bt('loading')}</p>{/if}

{#if read && brief}
  {#if stale}<p class="stale" role="status">{bt('stale', { at: when(read.at) })}</p>{/if}
  <p class="note">{when(read.from)} – {when(read.to)}</p>
  <label class="only"><input type="checkbox" bind:checked={only} /> {bt('only_decisions')}</label>
  {#if !only && tiles.length}
    <ul class="tiles">
      {#each tiles as [key, n] (key)}<li><span>{bt(key)}</span><strong>{n}</strong></li>{/each}
    </ul>
  {/if}
  {#if decisions.length}
    <h3>{bt('decisions', { n: decisions.length })}</h3>
    <ul class="decisions">
      {#each decisions as decision (decision.id)}
        {@const task = taskOf(decision.task)}
        <li>
          <span>{markHidden(decision.title)}</span>
          <span class="note">{when(decision.at)} · {markHidden(decision.by)}</span>
          {#if task}<button onclick={() => void app.openTask(task)}>{bt('task')}</button>{/if}
        </li>
      {/each}
    </ul>
  {/if}
  {#if !only}
    {#each hours as hour (`${hour.from}-${hour.to}`)}
      <section>
        <h3>{when(hour.from)} – {when(hour.to)}</h3>
        <Blocks blocks={parseMarkdown(hour.text)} headingBase={3} />
      </section>
    {/each}
  {/if}
  {#if !decisions.length && (only || (!tiles.length && !hours.length))}<p>{bt('none')}</p>{/if}
{/if}

<style>
  .ranges {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .ranges button {
    min-height: 44px;
    min-width: 56px;
  }
  .ranges [aria-pressed='true'] {
    border-color: var(--accent);
    font-weight: 600;
  }
  form {
    display: grid;
    gap: 8px;
  }
  form label {
    display: grid;
    gap: 4px;
    min-width: 0;
  }
  input[type='datetime-local'] {
    width: 100%;
    min-width: 0;
  }
  .only input {
    width: 24px;
    min-height: 24px;
    height: 24px;
    flex: none;
  }
  .only {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 44px;
  }
  ul {
    list-style: none;
    padding: 0;
    margin: 0;
    display: grid;
    gap: 6px;
  }
  .tiles {
    grid-template-columns: repeat(auto-fill, minmax(96px, 1fr));
  }
  .tiles li,
  .decisions li {
    display: grid;
    gap: 2px;
    padding: 8px 10px;
    border: 1px solid var(--line);
    border-radius: 8px;
    overflow-wrap: anywhere;
  }
  .tiles strong {
    font-size: 1.4rem;
  }
  section {
    overflow-wrap: anywhere;
  }
  .note,
  .stale {
    color: var(--muted);
    font-size: 0.85rem;
  }
</style>
