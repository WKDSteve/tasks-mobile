<script lang="ts">
  // A text of a learning path (lib/learnText.ts): Markdown, a tap on a task or a path the phone knows opens it here, and
  // the files on the PC it names stand below it. Untrusted text: elements, never HTML, hidden characters made visible.
  import { tick } from 'svelte';
  import Blocks from 'appkit-ui/Blocks.svelte';
  import type { RefInline } from 'appkit-ui/markdown';
  import { markHidden } from 'appkit-ui/text';
  import { highlight } from 'appkit-ui/highlight';
  import type { App } from '../lib/app.svelte';
  import type { Translate } from '../lib/i18n';
  import { learnText, openedBy } from '../lib/learnText';
  import { pointResult } from '../lib/typed.svelte';

  let { app, t, text, area, headingBase = 1 }: { app: App; t: Translate; text: string; area: string; headingBase?: number } = $props();

  /** The paths this phone read, from the list or from the competence map (which also holds the finished ones). */
  const paths = $derived([...(app.paths ?? []), ...(app.pathMap?.paths ?? [])]);
  const read = $derived(
    learnText(text, {
      area,
      tasks: new Set(app.view?.tasks.map((x) => x.id)),
      paths: new Set(paths.map((x) => x.id)),
      // Only the page of the path has its points to go to.
      points: new Set(app.screen === 'path' ? app.pathView?.points.map((x) => x.key) : []),
    }),
  );

  /** To a point of this path: the sheet of an exercise closes, and the focus goes along, so that a key goes on there. */
  async function toPoint(key: string): Promise<void> {
    pointResult.open = false;
    await tick();
    const row = document.querySelector<HTMLElement>(`li[data-point="${CSS.escape(key)}"]`);
    row?.focus({ preventScroll: true });
    row?.scrollIntoView({ block: 'center' });
  }

  function onref(ref: RefInline): void {
    const to = openedBy(ref.href);
    if (to?.kind === 'point') void toPoint(to.id);
    if (to?.kind === 'task') void app.openById(to.id);
    const path = to?.kind === 'path' ? paths.find((x) => x.id === to.id) : undefined;
    if (path) void app.openPath(path, app.screen === 'questions' ? 'questions' : app.pathFrom);
  }
</script>

<Blocks blocks={read.blocks} {headingBase} {onref} {highlight} images={{ url: () => null, missing: t('learn.no_image') }} />
{#if read.files.length > 0}
  <div class="files" data-testid="pc-files">
    <p>{t('learn.pc_files')}</p>
    <ul>
      {#each read.files as file (`${file.path}#${file.page}`)}
        <li><span translate="no">{markHidden(file.path)}</span>{#if file.page !== null}, {t('learn.pc_page', { n: file.page })}{/if}</li>
      {/each}
    </ul>
  </div>
{/if}

<style>
  .files {
    margin: 0.4em 0;
    padding-left: 0.6em;
    border-left: 2px solid var(--line);
    font-size: 0.85rem;
    color: var(--muted);
  }
  .files p {
    margin: 0;
  }
  .files ul {
    margin: 0;
    padding-left: 1.1em;
  }
  .files li {
    overflow-wrap: anywhere;
  }
</style>
