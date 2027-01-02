<script lang="ts">
  // One task: its text (as text only, hidden characters made visible: MSEC-05), its status, its open questions, and
  // finishing it after the engine said what that sets off (MUI-01: a consequential step is confirmed).
  import { untrack } from 'svelte';
  import { markHidden } from 'appkit-ui/text';
  import { shownStatus } from '../lib/claims';
  import type { App } from '../lib/app.svelte';
  import { modal } from '../lib/modal';
  import { reason, type Translate, type TextKey } from '../lib/i18n';
  import { SETTABLE, type Status } from '../lib/types';
  import { everyOf, roundOf, waitsFor } from '../lib/routine';
  import { remindPatch } from '../lib/remind';
  import { dayText } from '../lib/format';
  import { shownPart, type Part } from '../lib/parts';
  import MirrorPart from './MirrorPart.svelte';
  import PartTabs from './PartTabs.svelte';

  let { app, t }: { app: App; t: Translate } = $props();

  const task = $derived(app.detail?.task ?? app.opened);
  /** The places in code by repo, in the order the task names them (the hub resolved them; read only here). */
  const codeRepos = $derived.by(() => {
    const out: { repo: string; github: string | null; places: NonNullable<typeof app.codePlaces> }[] = [];
    for (const p of app.codePlaces ?? []) {
      let group = out.find((g) => g.repo === p.repo);
      if (!group) {
        group = { repo: p.repo, github: p.github ?? null, places: [] };
        out.push(group);
      }
      group.github ??= p.github ?? null;
      group.places.push(p);
    }
    return out;
  });
  /** The plans the task plays into (`touches`, read only), by title where the snapshot names the plan, else by id. */
  const touched = $derived((task?.touches ?? []).map((id) => app.view?.plans?.find((p) => p.id === id)?.title ?? id));
  const round = $derived(task ? roundOf(task) : null);
  const waits = $derived(task ? waitsFor(task) : null);
  let chosen = $state<Status | ''>('');
  /** The dialog that confirms a run of the test sheets is open (MUI-01: a step on the PC is confirmed). */
  let askRun = $state(false);

  const mayChange = $derived(!!task && task.status !== 'done' && app.may('change'));
  const mayAttach = $derived(mayChange && (app.mirror || (!__SHELL__ && !app.fromFile)));
  const questions = $derived(app.detail?.questions ?? []);
  /** One part of the task at a time; a part with nothing in it has no tab. */
  const parts = $derived.by(() => {
    const out: Part[] = [{ id: 'text', label: t('task.text') }];
    if (questions.length > 0) out.push({ id: 'questions', label: t('task.questions'), count: questions.filter((q) => !q.answered).length });
    if (mayChange) out.push({ id: 'remind', label: t('remind.title') });
    if (mayAttach) out.push({ id: 'files', label: t('task.files') });
    if (codeRepos.length > 0) out.push({ id: 'code', label: t('code.title') });
    if (app.sheets !== null || app.sheetsProblem !== null) out.push({ id: 'sheets', label: t('testing.title') });
    return out;
  });
  /** What the person chose, for the task it was chosen in: another task starts with its text. */
  let picked = $state({ task: '', part: 'text' });
  const part = $derived(shownPart(parts, picked.task === task?.id ? picked.part : 'text'));

  // The run of this task, if the last look found one; another run is shown only as "another run".
  const run = $derived.by(() => {
    const r = app.testing?.run;
    if (!r || !task) return null;
    if (r.what === 'other') return r.running ? r : null;
    return r.task === task.id ? r : null;
  });

  // The choice follows the task's status when another task is shown or its status changed, not when the same task
  // is read again (a detail that arrives late must not undo what the user picked meanwhile), and after a conflict (the
  // PC changed the task: the choice goes back to what is true now).
  const statusKey = $derived(task ? `${task.id}:${task.status ?? ''}:${app.conflicts}` : '');
  $effect(() => {
    void statusKey;
    chosen = untrack(() => (task?.status && task.status !== 'done' ? task.status : ''));
  });

  // The form of the reminder: what the task has, again when another task is shown, its reminder changed, or the PC
  // refused a write (a conflict, or a reminder the hub or the engine did not take).
  let remindDay = $state('');
  let remindTime = $state('');
  const remindKey = $derived(task ? `${task.id}:${task.remind ?? ''}:${task.remindAt ?? ''}:${app.conflicts}:${app.remindRefusals}` : '');
  $effect(() => {
    void remindKey;
    untrack(() => {
      remindDay = task?.remind ?? '';
      remindTime = task?.remind ? (task.remindAt ?? '') : '';
    });
  });

  function saveRemind(event: SubmitEvent): void {
    event.preventDefault();
    if (!task) return;
    const patch = remindPatch(task, remindDay, remindTime);
    if (patch) void app.setRemind(task, patch);
  }
</script>

<div class="page">
<button class="back" onclick={() => (app.screen = app.returnTo)}>← {t('task.back')}</button>

{#if task}
  <article>
    <h2 class="untrusted" data-testid="task-title">{markHidden(task.title)}</h2>
    <p class="muted facts" data-testid="task-facts">{#if task.prio !== null}<strong data-prio={task.prio}>P{task.prio}</strong>{/if}<span>{task.area}</span>{#if task.status && (!mayChange || shownStatus(task) !== task.status)}<span class="pill" data-pill={shownStatus(task)}>{t(`status.${shownStatus(task)}` as TextKey)}</span>{/if}</p>
    {#if task.claim}{#await import('./ClaimLine.svelte') then line}<line.default claim={task.claim} />{:catch}{/await}{/if}
    {#if task.status !== 'done' && !app.may('change')}
      <p class="muted" data-testid="no-change">{t('rights.change_none', { level: app.level ?? '' })}</p>
    {:else if task.status !== 'done'}
      <div class="status">
        <label for="task-status" class="visually-hidden">{t('task.status')}</label>
        <select id="task-status" bind:value={chosen}>
          {#each SETTABLE as s (s)}
            <option value={s}>{t(`status.${s}` as TextKey)}</option>
          {/each}
        </select>
        {#if chosen !== '' && chosen !== task.status}
          <button class="primary" disabled={app.busy} onclick={() => chosen !== '' && void app.setStatus(task, chosen)}>{t('task.set')}</button>
        {/if}
        <button class="finish" class:primary={chosen === '' || chosen === task.status} disabled={app.busy} onclick={() => void app.askFinish(task)}>{t('task.done')}</button>
      </div>
    {/if}

    {#if app.preview}
      <!-- Esc and the back gesture close it as "cancel": the preview is dropped, nothing is finished. -->
      <dialog class="confirm" aria-labelledby="done-title" data-testid="done-preview" use:modal onclose={() => (app.preview = null)}>
        <h3 id="done-title">{t('task.done_title')}</h3>
        {#if app.preview.already}
          <p>{t('task.done_already')}</p>
        {/if}
        {#if app.preview.closesPlan}<p translate="no">{t('task.done_closes_plan', { plan: app.preview.closesPlan })}</p>{/if}
        {#if app.preview.closesProject}<p translate="no">{t('task.done_closes_project', { project: app.preview.closesProject })}</p>{/if}
        {#if app.preview.freed.length > 0}<p>{t('task.done_frees', { n: app.preview.freed.length })}</p>{/if}
        {#if app.preview.endsRoutine}
          <!-- The last round of a ladder: no next round, the routine ends with this finish. -->
          <p data-testid="done-ends-routine">{t('task.done_ends_routine', { every: everyOf(task.repeat) })}</p>
        {:else if app.preview.nextDue}<p>{t('task.done_next', { day: app.preview.nextDue })}</p>{/if}
        <div class="actions">
          <!-- Cancel first: the modal focuses the first control, and that is the safe one. -->
          <button onclick={() => (app.preview = null)}>{t('task.cancel')}</button>
          {#if app.preview.confirm && !app.preview.already}
            <button class="primary" onclick={() => void app.finish(task)}>{t('task.done_confirm')}</button>
          {/if}
        </div>
      </dialog>
    {/if}

    <PartTabs name="task" label={t('task.parts')} {parts} current={part} onselect={(id) => (picked = { task: task.id, part: id })} />
    <div role="tabpanel" id="task-text" aria-labelledby="task-tab-text" hidden={part !== 'text'}>
      {#if app.detail}
      {#if app.detail.body.trim() !== ''}
        <div class="body untrusted" data-testid="task-body">{markHidden(app.detail.body)}</div>
      {/if}
      {#if app.detail.bodyTruncated}
        <p class="muted">{t('task.body_cut')}</p>
      {/if}
      {#if app.detail.linked.length > 0}
        {#await import('./LinkedFiles.svelte') then files}<files.default {app} id={task.id} files={app.detail.linked} />{:catch}<p role="alert">{t('screen.load_failed')}</p>{/await}
      {/if}
        {#if app.detail.body.trim() === ''}<p class="muted">{t('task.text_none')}</p>{/if}
      {/if}
    {#if touched.length > 0}
      <p class="muted untrusted" data-testid="task-touches">{t('task.touches', { plans: markHidden(touched.join(', ')) })}</p>
    {/if}
    {#if task.repeat}
      <!-- A routine: the round of a ladder, or the interval; one that waits for a finish names what it waits for. -->
      <p class="muted" data-testid="routine">
        {#if round}{t('task.round', { ...round, every: everyOf(task.repeat) })}{:else}{t('task.repeats', { every: everyOf(task.repeat) })}{/if}
      </p>
      {#if waits}<p class="muted untrusted" data-testid="routine-waits">{t('task.waits_for', { ref: markHidden(waits) })}</p>{/if}
    {/if}
    </div>
    {#if questions.length > 0}
    <div role="tabpanel" id="task-questions" aria-labelledby="task-tab-questions" hidden={part !== 'questions'}>
      {#if app.detail}
        {#if !app.may('create')}
          <p class="muted" data-testid="no-answer">{t('rights.answer_none', { level: app.level ?? '' })}</p>
        {/if}
        {#each app.detail.questions as q (q.n)}
          <fieldset>
            <legend class="untrusted">{markHidden(q.title)}{#if q.answered}{' · '}<span class="ok">{t('task.answered')}</span>{/if}</legend>
            {#each q.options as o (o.n)}
              <button
                class="option"
                class:chosen={o.chosen}
                disabled={app.busy || q.key === null || o.chosen || !app.may('create')}
                onclick={() => q.key !== null && void app.answer(task, q.key, o.n)}
              >
                <span class="untrusted">{markHidden(o.text)}</span>{#if o.recommended}{' '}<span class="muted">({t('task.recommended')})</span>{/if}
              </button>
            {/each}
          </fieldset>
        {/each}
      {/if}
    </div>
    {/if}
    {#if mayChange}
    <div role="tabpanel" id="task-remind" aria-labelledby="task-tab-remind" hidden={part !== 'remind'}>
      <form class="remind" aria-labelledby="task-tab-remind" data-testid="remind" onsubmit={saveRemind}>
        <p role="status" data-testid="remind-now">
          {#if task.remind}{t(task.remindAt ? 'remind.on_day_at' : 'remind.on_day', { day: dayText(task.remind), time: task.remindAt ?? '' })}{:else}{t('remind.none')}{/if}
        </p>
        <label for="remind-day">{t('remind.day')}</label>
        <input id="remind-day" name="remind" type="date" bind:value={remindDay} aria-describedby="remind-hint" />
        {#if remindDay !== ''}
          <label for="remind-time">{t('remind.time')}</label>
          <input id="remind-time" name="remind_at" type="time" step="60" bind:value={remindTime} aria-describedby="remind-hint" />
        {/if}
        <p id="remind-hint" class="muted">{t('remind.time_hint')}</p>
        <div class="actions">
          <button type="submit" class="primary" disabled={app.busy}>{t('remind.save')}</button>
          {#if task.remind || task.remindAt}
            <button type="button" disabled={app.busy} data-testid="remind-remove" onclick={() => void app.setRemind(task, { remind: null })}>{t('remind.remove')}</button>
          {/if}
        </div>
      </form>
    </div>
    {/if}
    {#if mayAttach}
    <div role="tabpanel" id="task-files" aria-labelledby="task-tab-files" hidden={part !== 'files'}>
      {#if app.mirror}
        <MirrorPart {app} part="files" />
      {:else if !__SHELL__ && !app.fromFile}
        {#await import('./TaskAttach.svelte') then attach}<attach.default {app} {t} {task} />{:catch}<p role="alert">{t('screen.load_failed')}</p>{/await}
      {/if}
    </div>
    {/if}
    {#if codeRepos.length > 0}
    <div role="tabpanel" id="task-code" aria-labelledby="task-tab-code" hidden={part !== 'code'}>
      <!-- The places in code the task names, read only: GitHub only (the docmap page opens on the PC). -->
      <section class="code" data-testid="code-places" aria-label={t('code.title')}>
        {#each codeRepos as group (group.repo)}
          <div class="repo" role="group" aria-label={t('code.repo', { repo: group.repo })} data-code-repo={group.repo}>
            <p class="repo-head">
              <span class="chip untrusted" translate="no">{markHidden(group.repo)}</span>
              {#if group.github}<a href={group.github} target="_blank" rel="noopener noreferrer" data-code-github>{t('code.github')}</a>{/if}
            </p>
            <ul>
              {#each group.places as p, i (i)}
                <li data-code-place={p.place}>
                  <code class="untrusted" translate="no">{markHidden((p.path === '' ? '/' : p.path) + (p.name ? `#${p.name}` : ''))}</code>
                  {#if p.docmap === 'stale'}<span class="stale" data-code-stale>{t('code.stale')}</span>{/if}
                  {#if p.githubFile && p.path !== ''}<a href={p.githubFile} target="_blank" rel="noopener noreferrer" data-code-file>{t('code.file')}</a>{/if}
                </li>
              {/each}
            </ul>
          </div>
        {/each}
        {#if app.codePlaces?.some((p) => p.docmap === 'stale')}
          <!-- what "outdated" means, as text: a phone has no hover for a title -->
          <p class="muted" data-code-stale-note>{t('code.stale')}: {t('code.stale_hint')}</p>
        {/if}
      </section>
    </div>
    {/if}
    {#if app.sheets !== null || app.sheetsProblem !== null}
    <div role="tabpanel" id="task-sheets" aria-labelledby="task-tab-sheets" hidden={part !== 'sheets'}>
      <section class="sheets" data-testid="sheets">
        {#if app.sheetsProblem === 'testing_not_linked'}
          <p class="muted">{t('testing.unlinked')}</p>
        {:else if app.sheetsProblem !== null}
          <p class="muted">{t('testing.unavailable', { code: reason(t, '', app.sheetsProblem) })}</p>
        {:else if app.sheets && app.sheets.length === 0}
          <p class="muted">{t('testing.none')}</p>
        {:else if app.sheets}
          <ul>
            {#each app.sheets as sheet (sheet)}
              <li class="untrusted">{markHidden(sheet)}</li>
            {/each}
          </ul>
          {#if run && run.what === 'task'}
            <p data-testid="run-state" data-verdict={run.verdict ?? ''}>
              {#if run.running}{t('testing.running')}{:else if run.verdict}{t(`testing.verdict.${run.verdict}` as TextKey)}{:else if run.word}{t('testing.verdict.unknown', { word: run.word })}{/if}
            </p>
            {#if !run.running && run.block}
              <p class="muted" data-testid="run-block">
                {t(run.block.written ? 'testing.block.written' : 'testing.block.not_written', { outcome: run.block.outcome })}
              </p>
            {/if}
            <p><button onclick={() => void app.refreshRun()} disabled={app.busy}>{t('testing.reload')}</button></p>
          {:else if run && run.what === 'other'}
            <p class="muted">{t('testing.other')}</p>
          {/if}
          {#if !app.may('trigger')}
            <p class="muted" data-testid="no-trigger">{t('testing.no_trigger', { level: app.level ?? '' })}</p>
          {:else if !app.confirmable}
            <p class="muted" data-testid="no-key">{t('testing.no_key')}</p>
          {:else if askRun}
            <dialog class="confirm" aria-labelledby="run-title" data-testid="run-confirm" use:modal onclose={() => (askRun = false)}>
              <p id="run-title">{t('testing.confirm')}</p>
              <div class="actions">
                <button onclick={() => (askRun = false)}>{t('task.cancel')}</button>
                <button class="primary" disabled={app.busy} onclick={() => { askRun = false; void app.startRun(task); }}>{t('testing.confirm_go')}</button>
              </div>
            </dialog>
          {:else}
            <p><button disabled={app.busy || (run?.running ?? false)} onclick={() => (askRun = true)}>{t('testing.start')}</button></p>
          {/if}
        {/if}
      </section>
    </div>
    {/if}
  </article>
{/if}
</div>

<style>
  /* The head from edge to edge in the soft colour of the area, the part below on the ground of the page. */
  .page {
    margin: -8px -16px 0;
  }
  .back {
    display: block;
    width: 100%;
    text-align: left;
    border: 0;
    border-radius: 0;
    background: var(--tone-faint);
    color: var(--muted);
    padding-inline: 16px;
  }
  article {
    background: var(--tone-faint);
  }
  article > :global(:not([role])),
  [role='tabpanel'] {
    padding-inline: 16px;
  }
  [role='tabpanel'] {
    padding-block: 14px;
    background: var(--bg);
  }
  [role='tabpanel'] > :global(:first-child),
  .sheets > :first-child {
    margin-top: 0;
  }
  h2 {
    margin: 0;
    font-size: 1.25rem;
  }
  .facts {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 10px;
    margin: 6px 0 12px;
  }
  [data-prio='1'] {
    color: var(--bad);
  }
  [data-prio='2'] {
    color: var(--warn);
  }
  .pill {
    padding: 1px 10px;
    border: 1px solid var(--line);
    border-radius: var(--radius-pill);
    font-size: 0.8rem;
    color: var(--text);
  }
  .pill[data-pill='doing'] {
    color: var(--accent);
    border-color: currentColor;
  }
  .pill[data-pill='decision'] {
    color: var(--tertiary);
    border-color: currentColor;
  }
  .pill[data-pill='blocked'] {
    color: var(--bad);
    border-color: currentColor;
  }
  legend {
    padding: 0;
  }
  .status {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    padding-bottom: 12px;
  }
  .status select {
    flex: 1;
    width: auto;
    min-width: 7.5rem;
  }
  .remind {
    display: grid;
    gap: 8px;
  }
  .remind > * {
    margin: 0;
  }
  .confirm {
    width: min(92vw, 28rem);
    padding: 12px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--text);
  }
  .confirm::backdrop {
    background: rgb(0 0 0 / 0.5);
  }
  .actions {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }
  fieldset {
    border: 0;
    margin: 0 0 12px;
    padding: 0;
    display: grid;
    gap: 6px;
  }
  .option {
    text-align: left;
  }
  .option.chosen {
    border-color: var(--ok);
    background: var(--accent-soft);
  }
  .code ul {
    list-style: none;
    margin: 4px 0 10px;
    padding: 0 0 0 10px;
  }
  .code li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 10px;
    min-height: 44px;
    overflow-wrap: anywhere;
  }
  .code a {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-height: 44px;
    min-width: 44px;
  }
  .repo-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
    margin: 0;
  }
  .chip {
    border: 1px solid var(--line);
    border-radius: var(--radius-pill);
    padding: 0 10px;
    font-weight: 600;
  }
  .stale {
    color: var(--warn);
    border: 1px solid var(--warn);
    border-radius: var(--radius-sm);
    padding: 0 6px;
  }
</style>
