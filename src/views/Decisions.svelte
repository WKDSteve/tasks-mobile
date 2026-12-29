<script lang="ts">
  // What AI sessions decided by themselves, one at a time with the thumb: "Fits" confirms what the session did,
  // "Something else" picks one of the options that are there or, where the hub takes it, one sentence of the person's
  // own, "Later" writes nothing. Leaving the view never answers. Read live: there is nothing to answer without the PC.
  import { untrack } from 'svelte';
  import { markHidden } from 'appkit-ui/text';
  import type { App } from '../lib/app.svelte';
  import { decisions, type Decision, type Decisions } from '../lib/decisions';
  import { decisionTranslator } from '../lib/decisionsTexts';
  import type { Lang, Translate } from '../lib/i18n';
  import { MAX_OWN_ANSWER } from '../lib/queue';
  import { HubRefused } from '../lib/source';

  let { app, t, lang }: { app: App; t: Translate; lang: Lang } = $props();

  const dt = $derived(decisionTranslator(lang));

  const areaKey = $derived((app.view?.areas ?? []).map((a) => a.name).join('/'));
  const byId = $derived(new Map((app.view?.tasks ?? []).map((task) => [task.id, task])));

  type Read = { state: 'loading' | 'offline' | 'refused' | 'failed' } | { state: 'read'; doc: Decisions };
  let read = $state.raw<Read>({ state: 'loading' });
  let again = $state(0);
  /** The ones put aside for now, and the one picked to be changed. */
  let later = $state<string[]>([]);
  let changing = $state<string | null>(null);
  /** The decision whose options are open: it stays on screen when the PC answers it meanwhile, so that no choice and no
   *  sentence meant for it goes to the one that would come next. */
  let choosing = $state<string | null>(null);
  /** The own sentence being written; kept when the connection drops meanwhile. */
  let own = $state('');
  /** Kept here: the list of the answered ones stays open over a new read. */
  let showAnswered = $state(false);
  const live = $derived(app.connection === 'live');

  $effect(() => {
    void again;
    void app.view?.rev;
    const online = live;
    const shown = new Set(areaKey === '' ? [] : areaKey.split('/'));
    let current = true;
    untrack(() => {
      if (read.state !== 'read') read = { state: 'loading' };
    });
    void ask(online, shown).then((r) => {
      // A sentence half written stays on screen when the PC drops out of reach: it is sent later.
      if (current && !(r.state === 'offline' && own.trim() !== '')) read = r;
    });
    return () => {
      current = false;
    };
  });

  async function ask(online: boolean, shown: ReadonlySet<string>): Promise<Read> {
    if (!online) return { state: 'offline' };
    try {
      const doc = decisions(await app.decisions(), shown);
      return doc ? { state: 'read', doc } : { state: 'failed' };
    } catch (error) {
      if (error instanceof HubRefused && (error.code === 'not_for_devices' || error.status === 404)) return { state: 'refused' };
      return { state: app.connection === 'live' ? 'failed' : 'offline' };
    }
  }

  const items = $derived(read.state === 'read' ? read.doc.items : []);
  /** An answer of this phone that has not arrived: the decision is not asked about again meanwhile. */
  const waiting = $derived(new Set(app.pending.flatMap((i) => (i.op.op === 'decision_answer' && (i.state === 'waiting' || i.state === 'sending') ? [i.op.id] : []))));
  const open = $derived(items.filter((d) => d.status === 'open' && !waiting.has(d.id) && !later.includes(d.id)));
  const answered = $derived(items.filter((d) => d.status !== 'open'));
  const card = $derived(items.find((d) => d.id === (changing ?? choosing)) ?? open[0]);
  const may = $derived(app.may('change'));
  const takesOwn = $derived(app.capabilities?.includes('decision_other') ?? false);

  function putAside(d: Decision): void {
    choosing = null;
    own = '';
    if (changing === d.id) changing = null;
    else later = [...later, d.id];
  }

  async function answer(d: Decision, choice: { ok: true } | { option: number } | { other: string }): Promise<void> {
    // Not queued (the queue is full): the words stay, the notice says why.
    if (!(await app.answerDecision(d, choice))) return;
    choosing = null;
    own = '';
    changing = null;
    again += 1;
  }

  function sendOwn(event: SubmitEvent, d: Decision): void {
    event.preventDefault();
    const sentence = own.trim();
    if (sentence !== '') void answer(d, { other: sentence });
  }

  function change(d: Decision): void {
    own = '';
    changing = d.id;
    choosing = d.id;
    window.scrollTo(0, 0);
  }
</script>

<p><button onclick={() => (app.screen = 'list')}>← {dt('back')}</button></p>

<h2>{t('decisions.title')}</h2>
<!-- Said until the first answer is there: after that the page speaks for itself. -->
{#if read.state !== 'read' || answered.length === 0}<p class="muted">{dt('intro')}</p>{/if}

<div role="status">
  {#if read.state === 'loading'}
    <p class="muted">{dt('loading')}</p>
  {:else if read.state !== 'read'}
    <p class="note" data-testid="decisions-{read.state}">{dt(read.state)}</p>
  {:else}
    {#if read.doc.partial}<p class="note">{dt('partial')}</p>{/if}
    {#if waiting.size > 0}<p class="note" data-testid="decisions-waiting">{dt('waits')}</p>{/if}
    <p class="muted" data-testid="decisions-left">{open.length === 0 ? dt('none') : dt('left', { n: open.length })}</p>
  {/if}
</div>
{#if read.state === 'failed'}
  <p><button onclick={() => (again += 1)}>{dt('retry')}</button></p>
{/if}

{#if card}
  {#key card.id}
    <article data-testid="decision" data-id={card.id}>
      <p class="muted">
        {card.area}{#if card.important}{' · '}<strong>{dt('important')}</strong>{/if}{#if card.irreversible}{' · '}<strong>{dt('irreversible')}</strong>{/if}
      </p>
      <h3 class="untrusted">{markHidden(card.title)}</h3>
      <p class="untrusted">{markHidden(card.question)}</p>
      {#each card.options.filter((o) => o.ai) as o (o.n)}
        <p class="untrusted"><span class="muted">{dt('did')}</span> {markHidden(o.text)}{#if o.effect}<br /><span class="muted">{markHidden(o.effect)}</span>{/if}</p>
      {/each}
      {#if card.status !== 'open'}
        {#each card.options.filter((o) => o.chosen) as o (o.n)}
          <p class="untrusted" data-testid="decision-picked"><span class="muted">{dt('picked')}</span> {markHidden(o.text)}</p>
        {/each}
      {/if}
      {#if card.why}
        <details>
          <summary>{dt('why')}</summary>
          <p class="untrusted why">{markHidden(card.why)}</p>
        </details>
      {/if}
      {#if card.task !== undefined}
        {@const task = byId.get(card.task)}
        {#if task}<p><button onclick={() => void app.openTask(task)}>{dt('task')}</button></p>{/if}
      {/if}

      {#if !may}
        <p class="note" data-testid="decisions-read-only">{dt('read_only')}</p>
        <div class="thumb"><button onclick={() => putAside(card)}>{dt('later')}</button></div>
      {:else if choosing === card.id}
        <p class="muted">{dt('choose')}</p>
        <ul>
          {#each card.options as o (o.n)}
            <li>
              <button class="option untrusted" disabled={app.busy || !live} onclick={() => void answer(card, o.ai ? { ok: true } : { option: o.n })}>
                <span>{markHidden(o.text)}</span>
                {#if o.effect}<span class="muted">{markHidden(o.effect)}</span>{/if}
              </button>
            </li>
          {/each}
        </ul>
        {#if takesOwn}
          <form onsubmit={(e) => sendOwn(e, card)}>
            <label for="decision-own">{dt('own')}</label>
            <textarea id="decision-own" rows="3" maxlength={MAX_OWN_ANSWER} enterkeyhint="enter" bind:value={own}></textarea>
            <div class="thumb"><button type="submit" disabled={app.busy || own.trim() === ''}>{dt('send')}</button></div>
          </form>
        {/if}
        <div class="thumb"><button type="button" onclick={() => ((choosing = null), (changing = null), (own = ''))}>{dt('cancel')}</button></div>
      {:else}
        <div class="thumb">
          <button class="primary" disabled={app.busy || !live} onclick={() => void answer(card, { ok: true })}>{dt('fits')}</button>
          <button onclick={() => ((choosing = card.id), (own = ''))}>{dt('other')}</button>
          <button onclick={() => putAside(card)}>{dt('later')}</button>
        </div>
      {/if}
    </article>
  {/key}
{/if}

{#if answered.length > 0}
  <details data-testid="decisions-answered" bind:open={showAnswered}>
    <summary>{dt('answered', { n: answered.length })}</summary>
    <ul>
      {#each answered as d (d.id)}
        <li class="row" data-id={d.id}>
          <span class="untrusted">{markHidden(d.title)}</span>
          {#if may}<button disabled={!live} onclick={() => change(d)}>{dt('change')}</button>{/if}
        </li>
      {/each}
    </ul>
  </details>
{/if}

<style>
  h2 {
    font-size: 1.1rem;
    margin: 0 0 4px;
  }
  h3 {
    font-size: 1rem;
    margin: 4px 0;
  }
  article {
    margin: 10px 0 20px;
    padding: 12px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--surface);
    overflow-wrap: anywhere;
  }
  article > :first-child {
    margin-top: 0;
  }
  /* A summary of this app is a flex line, which drops the marker of the browser: this one says that it opens. */
  summary {
    gap: 8px;
  }
  summary::before {
    content: '▸';
  }
  details[open] > summary::before {
    content: '▾';
  }
  .why {
    white-space: pre-wrap;
  }
  .note {
    padding: 8px 10px;
    border-radius: 8px;
    border: 1px solid var(--line);
    background: var(--surface);
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 6px;
  }
  .option {
    width: 100%;
    display: grid;
    gap: 2px;
    text-align: left;
    overflow-wrap: anywhere;
  }
  /* Each button as wide as its words ask, the rest shared; a word never breaks (the card lets long vault words break,
     which a button would inherit), and what does not fit in one line wraps as a whole button. */
  .thumb {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 12px;
  }
  .thumb button {
    flex: 1 0 auto;
    min-height: 48px;
    overflow-wrap: normal;
  }
  .row {
    display: flex;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
    min-width: 0;
  }
  .row span {
    overflow-wrap: anywhere;
    min-width: 0;
  }
</style>
