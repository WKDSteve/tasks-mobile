<script lang="ts">
  // The part of the question cards on the page Lernen: how many questions are due today (the engine's count, MOB-05) and
  // the way to them. A hub that does not give them to a phone is named as such.
  import type { App } from '../lib/app.svelte';
  import { pageLang } from '../lib/format';
  import { dueCount, questions, type Questions } from '../lib/questions';
  import { questionsTranslator } from '../lib/questionsTexts';
  import { HubRefused } from '../lib/source';

  let { app, ondue }: { app: App; ondue: (n: number) => void } = $props();

  const qt = questionsTranslator(pageLang() === 'de' ? 'de' : 'en');
  const areaKey = $derived((app.view?.areas ?? []).map((a) => a.name).join('/'));
  let doc = $state.raw<Questions | null>(null);
  let problem = $state<'refused' | 'failed' | null>(null);

  let again = $state(0);

  $effect(() => {
    void again;
    void app.view?.rev;
    const shown = new Set(areaKey === '' ? [] : areaKey.split('/'));
    if (app.connection !== 'live') return;
    let current = true;
    app.questions().then(
      (answer) => {
        if (!current) return;
        doc = questions(answer, shown);
        problem = doc ? null : 'failed';
      },
      (error: unknown) => {
        if (!current) return;
        doc = null;
        problem = error instanceof HubRefused && (error.code === 'not_for_devices' || error.status === 404) ? 'refused' : 'failed';
      },
    );
    return () => {
      current = false;
    };
  });

  const due = $derived(doc ? dueCount(doc) : 0);
  $effect(() => ondue(due));
</script>

{#if app.connection === 'live'}
  <div class="tile" data-testid="learn-questions">
    <p role="status">
      {#if problem}{qt(problem)}
      {:else if !doc}<span class="muted">{qt('loading')}</span>
      {:else if doc.paths.length === 0}<span class="muted">{qt('none')}</span>
      {:else}<strong>{due === 0 ? qt('due_none') : due === 1 ? qt('due_one') : qt('due', { n: due })}</strong>{/if}
    </p>
    {#if problem === 'failed'}<button onclick={() => (again += 1)}>{qt('retry')}</button>{/if}
    {#if doc && doc.paths.length > 0}
      <button onclick={() => (app.screen = 'questions')} data-testid="learn-questions-open">{qt('open')} →</button>
    {/if}
  </div>
{:else}
  <p class="muted" role="status" data-testid="learn-questions-offline">{qt('offline')}</p>
{/if}

<style>
  .tile {
    display: grid;
    gap: 10px;
  }
  p {
    margin: 0;
  }
  button {
    justify-self: start;
  }
</style>
