<script lang="ts">
  import { tick as settled } from 'svelte';
  import { pathShown, pointReason, pointResult, showPoint } from '../lib/typed.svelte';
  import { hasBlock, parseExercise } from '../lib/exercise';
  import { pageLang } from '../lib/format';
  import { questionsTranslator } from '../lib/questionsTexts';
  import PointExercise from './PointExercise.svelte';
  import LearnText from './LearnText.svelte';
  import LinkedFile from './LinkedFile.svelte';
  import { forget, linked, tapped } from '../lib/linked.svelte';
  import { placeOf } from '../lib/linkedFiles';
  // One learning path, one part at a time (MUI-09): its points, or its own text. The points are a tree of lines; a tap
  // unfolds one (its note, its link, its steps) and folds the one before. Each stands with its state and, for a point with points below it, the state of
  // its leaves (the engine's, MOB-05). A leaf is ticked here: learned at once; seen or dropped with a reason (the engine
  // takes them only with one); a closed one opened again. Each tick is one `node_set` on the version seen (MOB-08),
  // through the queue; the tree shows it once the hub answered (MOB-07). Label, note and reason are text only, hidden
  // characters made visible (MSEC-05); a link is opened only as a web address, in a new tab without a referrer. The note
  // of an exercise point (its block: task, done when, proof) is not shown raw: a tap opens it as a sheet
  // (PointExercise), and learning a point the engine says needs a result (`needs_result`, capability
  // `path_needs_result`) goes through that sheet and its result.
  import { markHidden } from 'appkit-ui/text';
  import type { App } from '../lib/app.svelte';
  import type { Translate, TextKey } from '../lib/i18n';
  import type { PathPoint, PointState } from '../lib/types';
  import { shownPart, type Part } from '../lib/parts';
  import { partText } from '../lib/partTexts';
  import { areaText } from '../lib/areaTexts';
  import MirrorWords from './MirrorWords.svelte';
  import PartPanel from './PartPanel.svelte';
  import PartTabs from './PartTabs.svelte';

  let { app, t }: { app: App; t: Translate } = $props();

  const path = $derived(app.pathView?.path ?? app.openedPath);
  const points = $derived(app.pathView?.points ?? []);
  const canTick = $derived(app.may('change'));
  /** The point a reason is asked for, and the state it is to get. */
  // Kept outside this screen (typed.svelte.ts): left for another screen and back, the reason is still typed.
  const asking = $derived(pointReason.state !== null && pointReason.path === (path?.id ?? '') ? { key: pointReason.key, state: pointReason.state } : null);
  let attempted = $state(false);
  let reasonField: HTMLInputElement | undefined = $state();
  const reasonMissing = $derived(attempted && pointReason.text.trim() === '');

  // Another path, or another screen: what was loaded for the text is given back.
  // By its id alone: the same path read again (after a tick) keeps what is loaded.
  const shownId = $derived(path?.id);
  $effect(() => {
    void shownId;
    return forget;
  });

  const CLOSED = new Set(['learned', 'seen', 'dropped']);
  const shownState = (p: PathPoint) => (p.children > 0 ? p.derived : p.state);
  const closedCount = $derived(path ? path.progress.learned + path.progress.seen + path.progress.dropped : 0);

  const parts = $derived.by(() => {
    const out: Part[] = [];
    if (points.length > 0) out.push({ id: 'points', label: partText('points'), count: path ? path.progress.total - closedCount : 0 });
    if (app.pathView?.body) out.push({ id: 'about', label: partText('about') });
    return out;
  });
  const part = $derived(shownPart(parts, pathShown.path === path?.id ? pathShown.part : 'points'));
  const unfolded = $derived(pathShown.path === path?.id ? pathShown.key : '');
  /** The point whose further states (looked at, not needed) are shown. */
  let more = $state('');

  /** Whether a point has anything below its line. */
  const hasMore = (p: PathPoint) => !!(p.note || p.link || p.file || p.reason || p.promoted) || (canTick && p.children === 0);
  /** The leaves below a point and how many of them are closed, by the states the engine gave them. */
  function leavesOf(at: number): string {
    const end = points.findIndex((q, i) => i > at && q.depth <= points[at]!.depth);
    const leaves = points.slice(at + 1, end < 0 ? undefined : end).filter((q) => q.children === 0);
    return areaText(pageLang() === 'de' ? 'de' : 'en', 'of').replace('{n}', `${leaves.filter((q) => CLOSED.has(q.state)).length}`).replace('{all}', `${leaves.length}`);
  }

  function ask(p: PathPoint, state: 'seen' | 'dropped'): void {
    pointReason.path = path?.id ?? '';
    pointReason.key = p.key;
    pointReason.state = state;
    pointReason.text = '';
    attempted = false;
  }

  /** The exercise point whose sheet is open (kept across screens with what was typed: typed.svelte.ts). */
  const exercise = $derived(pointResult.open && pointResult.path === (path?.id ?? '') ? (points.find((p) => p.key === pointResult.key) ?? null) : null);

  function openExercise(p: PathPoint): void {
    if (pointResult.path !== (path?.id ?? '') || pointResult.key !== p.key) {
      pointResult.path = path?.id ?? '';
      pointResult.key = p.key;
      // The result already in the plan to begin with.
      pointResult.text = parseExercise(p.note).ergebnis ?? '';
    }
    pointReason.state = null;
    pointResult.open = true;
    showPoint(path?.id ?? '', p.key);
  }

  /** The button goes away with the tap: the focus moves on to the first of the states it uncovered. */
  async function showMore(p: PathPoint, row: HTMLElement | null): Promise<void> {
    more = p.key;
    await settled();
    row?.querySelectorAll<HTMLElement>('button')[1]?.focus();
  }

  async function tick(p: PathPoint, state: PointState, why?: string): Promise<void> {
    pointReason.state = null;
    more = '';
    await app.tickPoint(p, state, why);
  }
</script>

<div class="flat">
  {#if app.pathFrom === 'pathmap'}
    <button class="flat-back" onclick={() => void app.openPathMap()}>← {t('pathmap.title')}</button>
  {:else if app.pathFrom === 'questions'}
    <button class="flat-back" onclick={() => (app.screen = 'questions')} data-testid="path-back-questions">← {questionsTranslator(pageLang() === 'de' ? 'de' : 'en')('title')}</button>
  {:else}
    <button class="flat-back" onclick={() => void app.openPaths()}>← {t('paths.back')}</button>
  {/if}

{#if path}
  <div class="flat-head">
  <h2 class="untrusted" data-testid="path-title">{#if path.icon}<span aria-hidden="true">{path.icon} </span>{/if}{markHidden(path.title)}</h2>
  <p class="muted">
    {path.area} · {t('paths.progress', {
      done: closedCount,
      total: path.progress.total,
    })}{#if path.xp}{' · '}{t('paths.xp', { earned: path.xp.earned, possible: path.xp.possible })}{/if}
  </p>
  <progress max={Math.max(path.progress.total, 1)} value={closedCount} aria-hidden="true"></progress>
  {#if !canTick}
    <p class="muted" data-testid="no-tick">{t('rights.change_none', { level: app.level ?? '' })}</p>
  {/if}
  </div>
  {#if app.pathView === null && app.mirror}
    <div class="flat-pad"><MirrorWords say="missing" /></div>
  {:else if app.pathView === null}
    {#if app.connection === 'live'}<p class="muted flat-pad" role="status">{t('paths.loading')}</p>{:else}<p class="muted flat-pad">{t('paths.offline')}</p>{/if}
  {:else}
    {#if parts.length > 1}<PartTabs name="path" label={partText('parts')} {parts} current={part} onselect={(id) => { pathShown.key = unfolded; pathShown.path = path.id; pathShown.part = id; }} />{/if}
    {#if app.pathView.body}
      <PartPanel name="path" id="about" current={part} alone={parts.length < 2}>
        <div class="body untrusted" data-testid="path-body"><LearnText {app} {t} text={app.pathView.body} area={path.area} /></div>
      </PartPanel>
    {/if}
    <PartPanel name="path" id="points" current={part} alone={parts.length < 2} flush>
    <ul class="flat-rows" data-testid="points">
      {#each points as p, at (p.index)}
        {@const state = shownState(p)}
        {@const book = p.file === null ? null : placeOf(app.pathView.linked, p.file)}
        {@const open = unfolded === p.key}
        <li class:open style:--depth={Math.min(p.depth, 6)} tabindex="-1" data-point={p.key} data-state={state}>
          {#snippet line()}
            <span class="mark" aria-hidden="true">{CLOSED.has(state) ? '✓' : '○'}</span>
            <span class="label untrusted">{markHidden(p.label)}</span>
            {#if p.children > 0}<span class="state muted">{leavesOf(at)}</span>{/if}
            <span class={state === 'seen' || state === 'dropped' || state === 'blocked' ? 'state muted' : 'visually-hidden'}>{t(`point.${state}` as TextKey)}</span>
          {/snippet}
          {#if hasMore(p)}
            <button class="line" aria-expanded={open} aria-controls={open ? `path-point-${p.index}` : undefined} onclick={() => showPoint(path.id, open ? '' : p.key)} data-testid="point-line"
              >{@render line()}<span class="turn" aria-hidden="true">›</span></button
            >
          {:else}
            <p class="line">{@render line()}</p>
          {/if}
          {#if open && hasMore(p)}
          <div class="below" id="path-point-{p.index}">
          {#if hasBlock(p.note)}
            <p><button class="exercise-open" aria-haspopup="dialog" onclick={() => openExercise(p)} data-testid="exercise-open">{t('ex.open')}</button></p>
          {:else if p.note}<div class="rendered untrusted" data-testid="point-note"><LearnText {app} {t} text={p.note} area={path.area} /></div>{/if}
          {#if p.link}
            <p><a class="hit" href={p.link} target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">{partText('openLink')}<span class="visually-hidden">: {markHidden(p.label)}</span> <span aria-hidden="true">›</span></a></p>
          {:else if book}
            <p><button aria-haspopup="dialog" onclick={() => tapped({ owner: { kind: 'path', id: path.id }, ...book, inText: false })} data-testid="point-file">{partText('openLink')}<span class="visually-hidden">: {markHidden(p.label)}</span></button></p>
          {/if}
          {#if p.reason}<p class="untrusted muted">{t('point.reason')}: {markHidden(p.reason)}</p>{/if}
          {#if p.promoted}<p class="muted" translate="no">{t('point.promoted', { id: p.promoted })}</p>{/if}
          {#if canTick && p.children === 0 && !p.promoted}
            <div class="actions">
              {#if CLOSED.has(p.state)}
                <button disabled={app.busy} onclick={() => void tick(p, 'open')}>{t('point.reopen')}</button>
              {:else}
                <!-- A point whose block asks for a proof is learned with its result: through the sheet. -->
                <button class="primary" disabled={app.busy} onclick={() => (p.needsResult ? openExercise(p) : void tick(p, 'learned'))}>{t('point.learned')}</button>
                {#if more === p.key || asking?.key === p.key}
                  <button disabled={app.busy} onclick={() => ask(p, 'seen')}>{t('point.seen')}</button>
                  <button disabled={app.busy} onclick={() => ask(p, 'dropped')}>{t('point.dropped')}</button>
                {:else}
                  <button onclick={(e) => showMore(p, e.currentTarget.parentElement)} data-testid="point-more">{partText('more')}</button>
                {/if}
              {/if}
            </div>
            {#if asking?.key === p.key}
              {@const to = asking.state}
              <form class="reason" onsubmit={async (e) => {
                e.preventDefault();
                if (pointReason.text.trim() === '') {
                  attempted = true;
                  await settled();
                  reasonField?.focus();
                  return;
                }
                void tick(p, to, pointReason.text);
              }}>
                <label>
                  <span>{t('point.reason_for', { state: t(`point.${to}` as TextKey) })}</span>
                  <input bind:this={reasonField} bind:value={pointReason.text} maxlength="500" data-testid="point-reason" aria-invalid={reasonMissing ? 'true' : undefined} aria-describedby={reasonMissing ? 'point-reason-error' : undefined} />
                </label>
                {#if reasonMissing}<p class="bad" id="point-reason-error">{t('form.missing')}</p>{/if}
                <div class="actions">
                  <button class="primary" type="submit" disabled={app.busy}>{t('point.save')}</button>
                  <button type="button" onclick={() => (pointReason.state = null)}>{t('task.cancel')}</button>
                </div>
              </form>
            {/if}
          {/if}
          </div>
          {/if}
        </li>
      {/each}
    </ul>
    </PartPanel>
    {#if exercise}<PointExercise {app} {t} point={exercise} />{/if}
    {#if linked.asked}<LinkedFile {app} asked={linked.asked} />{/if}
  {/if}
{/if}
</div>

<style>
  progress {
    display: block;
    width: 100%;
    height: 6px;
    margin-top: 8px;
    accent-color: var(--accent);
  }
  li.open {
    box-shadow: inset 3px 0 var(--accent);
  }
  .line,
  .flat-rows > li > .line {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 52px;
    margin: 0;
    padding: 8px 16px 8px calc(16px + var(--depth) * 16px);
  }
  .label {
    flex: 1;
    overflow-wrap: anywhere;
  }
  .open .label {
    font-weight: 600;
  }
  [data-state='learned'] .mark {
    color: var(--ok);
  }
  .state {
    font-size: 0.85rem;
  }
  .turn {
    color: var(--muted);
    font-size: 1.2rem;
  }
  .open .turn {
    transform: rotate(90deg);
  }
  .below {
    display: grid;
    gap: 8px;
    padding: 0 16px 14px calc(42px + var(--depth) * 16px);
    overflow-wrap: anywhere;
  }
  .below p {
    margin: 0;
  }
  .body,
  .rendered {
    line-height: 1.5;
    max-width: 60ch;
    min-width: 0;
    text-wrap: pretty;
    overflow-wrap: anywhere;
    /* Drawn as elements: the line breaks between them are no empty lines. */
    white-space: normal;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .reason {
    display: grid;
    gap: 6px;
  }
  .reason label {
    display: grid;
    gap: 4px;
    margin: 0;
  }
</style>
