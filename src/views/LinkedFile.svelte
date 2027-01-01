<script lang="ts">
  // The question before a file of the PC is opened (lib/linked.svelte.ts): its name and size, then GitHub, load, or
  // cancel; only the ways there are. Loading shows how far it is and can be stopped. A loaded file is opened by the
  // browser (a PDF at the page of the link) or saved; a picture of the text is drawn there and the dialog closes. The
  // name is untrusted text: hidden characters made visible (MSEC-05).
  import { onDestroy, tick, untrack } from 'svelte';
  import { markHidden } from 'appkit-ui/text';
  import type { App } from '../lib/app.svelte';
  import { pageLang, sizeText } from '../lib/format';
  import { chosenWay, linked, load, loadedOf, stop, type Asked } from '../lib/linked.svelte';
  import { nameOf, noLoad, pageOf } from '../lib/linkedFiles';
  import { linkedTranslator, type LinkedTextKey } from '../lib/linkedTexts';
  import { modal } from '../lib/modal';

  let props: { app: App; asked: Asked } = $props();
  // One question for as long as the dialog is there; what the page asks next gets a dialog of its own.
  const { app, asked } = untrack(() => props);

  const lt = linkedTranslator(pageLang() === 'de' ? 'de' : 'en');
  const name = markHidden(nameOf(asked.file));
  const page = pageOf(asked.place);
  const no = $derived(noLoad(asked.file, { shell: __SHELL__, live: app.connection === 'live' && !app.fromFile }));
  const loaded = $derived(loadedOf(asked.owner, asked.file.link));

  let dialog: HTMLDialogElement | undefined = $state();
  let reading = $state(false);
  let done = $state<number | null>(null);
  let problem = $state<LinkedTextKey | null>(null);

  async function start(): Promise<void> {
    if (reading || no !== null) return;
    reading = true;
    done = problem = null;
    await tick();
    // The button that was tapped is gone: the focus goes to the one that stops the reading.
    dialog?.querySelector<HTMLElement>('[data-safe]')?.focus();
    const answer = await load(app, asked, (read, total) => (done = total ? read / total : null));
    if (answer === 'gone') return;
    reading = false;
    if (answer !== null) problem = `problem.${answer}`;
    else if (asked.inText) dialog?.close();
  }

  // The remembered choice "load" is the answer to the question; where loading is not possible, the page asks.
  if (untrack(() => chosenWay() === 'load' && loaded === null)) void start();
  onDestroy(() => stop(asked));
</script>

<dialog bind:this={dialog} class="linked" aria-labelledby="linked-title" data-testid="linked-file" use:modal onclose={() => (linked.asked = null)}>
  <h1 id="linked-title" class="untrusted">{name}</h1>
  {#if asked.file.size !== null}
    <p class="muted" data-testid="linked-size">{lt('size', { size: sizeText(asked.file.size) })}{#if page !== null}, {lt('page', { n: page })}{/if}</p>
  {/if}
  {#if loaded}
    {#if loaded.picture}<img src={loaded.picture} alt={name} />{/if}
    <p role="status">{lt('ready')}</p>
  {:else if reading}
    <label>{lt('loading')} <progress max="1" value={done}></progress></label>
  {:else}
    {#if problem}<p class="bad" role="alert">{lt(problem)}</p>{/if}
    {#if no !== null}<p data-testid="linked-no">{lt(`no.${no}`)}</p>{/if}
    {#if no === null && asked.file.github}<p>{lt('question')}</p>{/if}
    {#if no === null}<p class="muted">{lt('load_hint')}</p>{/if}
  {/if}
  <div class="actions">
    <!-- Cancel first: the modal focuses the first control, and that is the safe one. -->
    <button type="button" data-safe onclick={() => dialog?.close()}>{lt(loaded || (no !== null && !asked.file.github) ? 'close' : 'cancel')}</button>
    {#if loaded}
      {#if loaded.opens}
        <a class="way" href={`${loaded.url}${page === null ? '' : `#page=${page}`}`} target="_blank" rel="noopener" data-testid="linked-open">{lt('open')}</a>
      {/if}
      <a class="way" href={loaded.url} download={nameOf(asked.file)} data-testid="linked-save">{lt('save')}</a>
    {:else if !reading}
      {#if asked.file.github}
        <a class="way" href={asked.file.github} target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer" data-testid="linked-github">{lt('github')}</a>
      {/if}
      {#if no === null}
        <button type="button" class="primary" onclick={() => void start()} data-testid="linked-load">{problem ? lt('again') : lt('load', { size: sizeText(asked.file.size ?? 0) })}</button>
      {/if}
    {/if}
  </div>
</dialog>

<style>
  .linked {
    width: min(92vw, 30rem);
    padding: 12px;
    border: 2px solid var(--accent);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--text);
  }
  .linked::backdrop {
    background: rgb(0 0 0 / 0.5);
  }
  h1 {
    margin: 0 0 6px;
    font-size: 1.1rem;
  }
  img {
    display: block;
    max-width: 100%;
    max-height: 50dvh;
    margin: 8px auto;
    /* A drawing without a ground of its own is made for white paper. */
    background: #fff;
  }
  progress {
    display: block;
    width: 100%;
    accent-color: var(--accent);
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 12px;
  }
  .way {
    display: inline-flex;
    align-items: center;
    min-height: 48px;
    padding: 0 14px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
  }
</style>
