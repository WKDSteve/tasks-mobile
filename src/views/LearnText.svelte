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
  import { pageLang } from '../lib/format';
  import { learnText, openedBy } from '../lib/learnText';
  import { loadedOf, tapped, type Owner } from '../lib/linked.svelte';
  import { nameOf, placeOf } from '../lib/linkedFiles';
  import { linkedTranslator } from '../lib/linkedTexts';
  import { pointResult, showPoint } from '../lib/typed.svelte';

  let { app, t, text, area, headingBase = 1 }: { app: App; t: Translate; text: string; area: string; headingBase?: number } = $props();

  /** The paths this phone read, from the list or from the competence map (which also holds the finished ones). */
  const paths = $derived([...(app.paths ?? []), ...(app.pathMap?.paths ?? [])]);
  /** The page of the path: only it has points to go to and the files of its text. */
  const view = $derived(app.screen === 'path' ? app.pathView : null);
  const owner = $derived<Owner>({ kind: 'path', id: view?.path.id ?? '' });
  const lt = linkedTranslator(pageLang() === 'de' ? 'de' : 'en');
  const read = $derived(
    learnText(text, {
      area,
      tasks: new Set(app.view?.tasks.map((x) => x.id)),
      paths: new Set(paths.map((x) => x.id)),
      points: new Set(view?.points.map((x) => x.key)),
      linked: view?.linked ?? [],
    }),
  );

  /** To a point of this path: the sheet of an exercise closes, and the focus goes along, so that a key goes on there. */
  async function toPoint(key: string): Promise<void> {
    pointResult.open = false;
    showPoint(view?.path.id ?? '', key);
    await tick();
    const row = document.querySelector<HTMLElement>(`li[data-point="${CSS.escape(key)}"]`);
    row?.focus({ preventScroll: true });
    row?.scrollIntoView({ block: 'center' });
  }

  /** The address a picture of the text is drawn from: loaded, not loaded yet (its description stands there), or none. */
  function pictureUrl(src: string): string | null | undefined {
    const file = read.pictures.find((p) => p.src === src)?.file;
    return file ? loadedOf(owner, file.link)?.picture : null;
  }

  function onref(ref: RefInline): void {
    const to = openedBy(ref.href);
    const place = to?.kind === 'file' && view ? placeOf(view.linked, to.id) : null;
    if (place) tapped({ owner, ...place, inText: false });
    if (to?.kind === 'point') void toPoint(to.id);
    if (to?.kind === 'task') void app.openById(to.id);
    const path = to?.kind === 'path' ? paths.find((x) => x.id === to.id) : undefined;
    if (path) void app.openPath(path, app.screen === 'questions' ? 'questions' : app.pathFrom);
  }
</script>

<div class="text"><Blocks blocks={read.blocks} {headingBase} {onref} {highlight} images={{ url: pictureUrl, missing: t('learn.no_image') }} /></div>
{#each read.pictures as picture (picture.src)}
  {@const name = markHidden(picture.alt) || markHidden(nameOf(picture.file))}
  <p>
    <button aria-haspopup="dialog" onclick={() => tapped({ owner, file: picture.file, place: '', inText: true })} data-testid="linked-picture"
      >{lt(loadedOf(owner, picture.file.link) ? 'picture.open' : 'picture.load', { name })}</button
    >
  </p>
{/each}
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
  /* A book often stands alone on its line: a target for a finger (MUI-02), as `a.hit`. */
  .text :global(a[href^='#file=']) {
    display: inline-block;
    min-height: 44px;
    padding-block: 10px;
  }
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
