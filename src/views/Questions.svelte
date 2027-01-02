<script lang="ts">
  // The question cards: a question of a self check, one's own answer in a field that stays on this phone, "Compare", then
  // whether it was known. What is due and when it comes again is the engine's (MOB-05); the page sends only yes or no,
  // at once and never queued (`lib/questions.ts`), and shows what the hub answered (MOB-07). When the confirmation is
  // lost, the questions are read again before anything can be sent again. Question and answer are untrusted text
  // (LearnText); the answer is not in the page before "Compare". The run stays in memory over a look at another screen.
  import { tick, untrack } from 'svelte';
  import { markHidden } from 'appkit-ui/text';
  import type { App } from '../lib/app.svelte';
  import { dayText } from '../lib/format';
  import type { Lang, Translate } from '../lib/i18n';
  import {
    answeredToday, answerOf, answerOp, changed, changeRun, completed, countRun, cutPaths, dueCount, dueQuestions, idOf, newQuestions, newRun, nextDay,
    onlyShown, questions, reread, withPath, type AskedQuestion, type Card, type CardRun, type Questions,
  } from '../lib/questions';
  import { questionsTranslator, type QuestionTextKey } from '../lib/questionsTexts';
  import { AnswerLost, HubRefused, Unreachable } from '../lib/source';
  import type { PathBrief } from '../lib/types';
  import LearnText from './LearnText.svelte';

  let { app, t, lang }: { app: App; t: Translate; lang: Lang } = $props();

  const qt = $derived(questionsTranslator(lang));
  const live = $derived(app.connection === 'live');
  const may = $derived(app.may('change'));
  const areaKey = $derived((app.view?.areas ?? []).map((a) => a.name).join('/'));
  const shown = $derived(new Set(areaKey === '' ? [] : areaKey.split('/')));

  type Read = { state: 'loading' | 'offline' | 'refused' | 'failed' } | { state: 'read'; doc: Questions };
  let read = $state.raw<Read>({ state: 'loading' });
  let again = $state(0);
  let sending = $state(false);
  /** Why the last answer was not written down. */
  let problem = $state<QuestionTextKey | null>(null);
  /** The run that just ended: its count, and the paths answered in it. */
  let ended = $state.raw<{ known: number; missed: number; open: number; paths: ReadonlySet<string> } | null>(null);

  let cardTitle: HTMLElement | undefined = $state();
  let answerTitle: HTMLElement | undefined = $state();
  let summary: HTMLElement | undefined = $state();

  $effect(() => {
    void again;
    void app.view?.rev;
    const online = live;
    const areas = shown;
    let current = true;
    untrack(() => {
      app.cards = onlyShown(app.cards, areas);
      if (read.state !== 'read') read = { state: 'loading' };
    });
    void ask(online, areas).then((r) => {
      if (!current) return;
      read = r;
      if (r.state === 'read') app.cards = reread(app.cards, r.doc);
      // Not given to phones any more: nothing of it stays.
      if (r.state === 'refused') app.cards = null;
    });
    return () => {
      current = false;
    };
  });

  async function ask(online: boolean, areas: ReadonlySet<string>): Promise<Read> {
    if (!online) return { state: 'offline' };
    try {
      let doc = questions(await app.questions(), areas);
      if (!doc) return { state: 'failed' };
      // A list the engine cut: the paths that are needed are asked for one by one.
      const running = new Set(untrack(() => app.cards)?.cards.map((c) => c.question.path));
      const due = new Set(doc.paths.filter((p) => p.due > 0).map((p) => p.path));
      for (const path of cutPaths(doc)) if (running.has(path) || due.has(path)) doc = (await whole(doc, path, areas)) ?? doc;
      return { state: 'read', doc };
    } catch (error) {
      if (error instanceof HubRefused && (error.code === 'not_for_devices' || error.status === 404)) return { state: 'refused' };
      return { state: app.connection === 'live' ? 'failed' : 'offline' };
    }
  }

  async function whole(doc: Questions, path: string, areas: ReadonlySet<string>): Promise<Questions | null> {
    const one = questions(await app.questions(path), areas);
    return one && withPath(doc, path, one);
  }

  const doc = $derived(read.state === 'read' ? read.doc : null);
  const run = $derived(app.cards);
  const card = $derived(run?.cards[run.at]);
  const last = $derived(run !== null && run.at === run.cards.length - 1);
  const due = $derived(doc ? dueCount(doc) : 0);
  const today = $derived(doc ? answeredToday(doc) : []);
  const fresh = $derived(doc ? doc.paths.filter((p) => p.new > 0) : []);
  const next = $derived(doc ? nextDay(doc) : null);
  const finished = $derived(doc && ended ? completed(doc, ended.paths) : []);

  async function focus(element: () => HTMLElement | undefined): Promise<void> {
    await tick();
    element()?.focus();
  }

  function start(next: CardRun): void {
    if (next.cards.length === 0) return;
    ended = null;
    problem = null;
    app.cards = next;
    void focus(() => cardTitle);
  }

  /** The questions of `path` never answered; of a cut list, that path is read whole first. */
  async function begin(path: string): Promise<void> {
    if (!doc) return;
    problem = null;
    try {
      const all = cutPaths(doc).includes(path) ? await whole(doc, path, shown) : doc;
      if (all) start(newRun(newQuestions(all, path), all.today));
      else problem = 'failed';
    } catch {
      problem = 'failed';
    }
  }

  function put(q: AskedQuestion, change: Partial<Omit<Card, 'question'>>): void {
    app.cards = changed(app.cards, idOf(q), change);
  }

  function reveal(q: AskedQuestion): void {
    put(q, { revealed: true });
    void focus(() => answerTitle);
  }

  function go(by: number): void {
    if (!run) return;
    problem = null;
    app.cards = { ...run, at: run.at + by };
    void focus(() => cardTitle);
  }

  function end(): void {
    if (!run) return;
    problem = null;
    ended = { ...countRun(run), paths: new Set(run.cards.filter((c) => c.given !== null).map((c) => c.question.path)) };
    app.cards = null;
    again += 1;
    void focus(() => summary);
  }

  async function say(q: AskedQuestion, known: boolean): Promise<void> {
    if (sending) return;
    sending = true;
    problem = null;
    put(q, { missed: false });
    const op = answerOp(q, known);
    try {
      const answer = answerOf(await app.answerQuestion(op), op);
      if (answer.ok) put(q, { given: answer.given ?? { known, due: null } });
      else problem = answer.code === 'not_found' ? 'gone' : 'send_failed';
    } catch (error) {
      if (error instanceof AnswerLost) put(q, { lost: known });
      else if (error instanceof Unreachable) problem = 'not_sent';
      else problem = error instanceof HubRefused && (error.code === 'not_for_devices' || error.code === 'level_too_low') ? 'not_taken' : 'send_failed';
    } finally {
      sending = false;
    }
    // What now stands at the PC: also whether an answer without a confirmation arrived.
    again += 1;
  }

  /** A path as it can be opened: the one read for the page Lernen, else its name until it is read (a finished one). */
  function openPath(q: { path: string; area: string; title: string }): void {
    const known = app.paths?.find((p) => p.id === q.path);
    const named: PathBrief = {
      id: q.path, area: q.area, title: q.title, status: '', summary: '', icon: null, progress: { learned: 0, seen: 0, dropped: 0, open: 0, blocked: 0, total: 0 },
      xp: null, level: null, etag: null, stage: null, project: null, requires: [], waitingOn: [],
    };
    void app.openPath(known ?? named, 'questions');
  }

  const oneLine = (text: string): string => markHidden(text.replace(/\s+/g, ' ').trim().slice(0, 120));
</script>

<p><button onclick={() => void app.openLearn()} data-testid="questions-back">← {qt('back')}</button></p>

<h2>{t('questions.title')}</h2>

<div role="status">
  {#if read.state === 'loading'}
    <p class="muted">{qt('loading')}</p>
  {:else if read.state === 'offline'}
    <p class="note" data-testid="questions-offline">{qt(card ? 'needs_pc' : 'offline')}</p>
  {:else if read.state !== 'read'}
    <p class="note" data-testid="questions-{read.state}">{qt(read.state)}</p>
  {:else if read.doc.partial}
    <p class="note" data-testid="questions-partial">{qt('partial')}</p>
  {/if}
</div>
{#if read.state === 'failed'}<p><button onclick={() => (again += 1)}>{qt('retry')}</button></p>{/if}
{#if problem}<p class="note bad" role="alert" data-testid="questions-problem">{qt(problem)}</p>{/if}

{#if run && card}
  {@const q = card.question}
  {#key idOf(q)}
    <article data-testid="question-card" aria-labelledby="question-at">
      <h3 id="question-at" tabindex="-1" bind:this={cardTitle}>{qt('at', { n: run.at + 1, total: run.cards.length })}</h3>
      <p class="muted untrusted">{q.area} · {markHidden(q.title)}{#if q.pathDone}{' '}({qt('path_done')}){/if}</p>
      <div class="text" data-testid="question-text"><LearnText {app} {t} text={q.text} area={q.area} headingBase={3} /></div>

      <label for="question-own">{qt('own')}</label>
      <p class="muted how" id="question-own-how">{qt('own_how')}</p>
      <textarea
        id="question-own"
        class="own"
        rows="3"
        autocomplete="off"
        aria-describedby="question-own-how"
        value={card.draft}
        oninput={(e) => put(q, { draft: e.currentTarget.value })}
        data-testid="question-own"></textarea>

      {#if !card.revealed}
        <p><button class="primary" onclick={() => reveal(q)} data-testid="question-compare">{qt('compare')}</button></p>
      {:else}
        <h4 tabindex="-1" bind:this={answerTitle}>{qt('answer')}</h4>
        {#if q.answer !== null}
          <div class="text" data-testid="question-answer"><LearnText {app} {t} text={q.answer} area={q.area} headingBase={4} /></div>
        {:else}
          <p data-testid="question-no-answer">{qt('no_answer')}</p>
        {/if}
        <p><button class="untrusted" onclick={() => openPath(q)} data-testid="question-path">{qt('open_path', { path: markHidden(q.title) })}</button></p>

        {#if !may}
          <p class="muted" data-testid="question-read-only">{qt('read_only')}</p>
        {:else}
          <fieldset disabled={sending || !live || card.lost !== null}>
            <legend>{qt('how')}</legend>
            <button aria-pressed={card.given?.known === true} onclick={() => void say(q, true)} data-testid="question-known"><span aria-hidden="true">✓</span> {qt('known')}</button>
            <button aria-pressed={card.given?.known === false} onclick={() => void say(q, false)} data-testid="question-missed"><span aria-hidden="true">✕</span> {qt('missed')}</button>
          </fieldset>
        {/if}
      {/if}

      <div role="status" data-testid="question-state">
        {#if sending}<p class="muted">{qt('sending')}</p>
        {:else if card.lost !== null}<p class="note">{qt('lost')}</p>
        {:else}
          {#if card.missed}<p class="note">{qt('not_arrived')}</p>{/if}
          {#if card.given && card.revealed}<p>{card.given.due === null ? qt('again_unknown') : qt('again', { day: dayText(card.given.due, lang) })}</p>{/if}
        {/if}
      </div>
      {#if card.lost !== null && live && !sending}<p><button onclick={() => (again += 1)} data-testid="question-look">{qt('retry')}</button></p>{/if}

      <div class="row">
        {#if run.at > 0}<button disabled={sending} onclick={() => go(-1)}>{qt('previous')}</button>{/if}
        <button class:primary={card.given !== null} disabled={sending} onclick={() => (last ? end() : go(1))} data-testid="question-next"
          >{qt(last ? 'finish' : card.given || (card.revealed && !may) ? 'next' : 'skip')}</button
        >
        {#if !last}<button disabled={sending} onclick={end} data-testid="question-stop">{qt('stop')}</button>{/if}
      </div>
    </article>
  {/key}
{:else}
  {#if ended}
    <p tabindex="-1" bind:this={summary} data-testid="questions-summary">{qt('summary', { known: ended.known, missed: ended.missed, open: ended.open })}</p>
    {#each finished as p (p.path)}
      <div class="done" data-testid="questions-path-done">
        <p class="untrusted">{qt('all_answered', { path: markHidden(p.title) })}</p>
        <button class="untrusted" onclick={() => openPath(p)}>{qt('open_path', { path: markHidden(p.title) })}</button>
      </div>
    {/each}
  {/if}
  {#if doc}
    <p class="muted">{qt('intro')}</p>
    {#if doc.paths.length === 0}
      <p data-testid="questions-none">{qt('none')}</p>
    {:else}
      <p data-testid="questions-due">
        <strong>{due === 0 ? qt('due_none') : due === 1 ? qt('due_one') : qt('due', { n: due })}</strong>
        {#if due === 0 && next}{qt('next_day', { day: dayText(next, lang) })}{/if}
      </p>
      {#if due > 0}
        <p><button class="primary" onclick={() => start(newRun(dueQuestions(doc), doc.today))} data-testid="questions-start">{qt('start')}</button></p>
      {/if}
      {#if fresh.length > 0}
        <h3>{qt('new')}</h3>
        <p class="muted">{qt('new_how')}</p>
        <ul data-testid="questions-new">
          {#each fresh as p (p.path)}
            <li data-path={p.path}>
              <span class="untrusted">{markHidden(p.title)}{#if p.pathDone}{' '}<span class="muted">({qt('path_done')})</span>{/if}</span>
              <span class="muted">{p.new === 1 ? qt('new_count_one') : qt('new_count', { n: p.new })}</span>
              <button aria-label={qt('begin_of', { path: markHidden(p.title) })} onclick={() => void begin(p.path)}>{qt('begin')}</button>
            </li>
          {/each}
        </ul>
      {/if}
      {#if today.length > 0}
        <h3>{qt('today')}</h3>
        <ul data-testid="questions-today">
          {#each today as q (idOf(q))}
            <li>
              <span class="untrusted">{oneLine(q.text)}</span>
              <span class="muted">{qt(q.known ? 'known' : 'missed')}</span>
              {#if may}<button aria-label={qt('change_of', { question: oneLine(q.text) })} onclick={() => start(changeRun(q, doc.today))}>{qt('change')}</button>{/if}
            </li>
          {/each}
        </ul>
      {/if}
    {/if}
  {/if}
{/if}

<style>
  article,
  .done {
    padding: 12px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--surface);
  }
  .done {
    margin: 0 0 14px;
  }
  h3 {
    margin: 0 0 6px;
    font-size: 1rem;
  }
  h4 {
    margin: 14px 0 6px;
    font-size: 1rem;
  }
  ul {
    list-style: none;
    margin: 0 0 14px;
    padding: 0;
  }
  li {
    display: grid;
    gap: 6px;
    padding: 10px 0;
    border-bottom: 1px solid var(--line);
  }
  li button {
    justify-self: start;
  }
  .text {
    overflow-wrap: anywhere;
  }
  .how {
    margin: 0 0 6px;
  }
  /* Grows with the text where the browser can; elsewhere it keeps its rows and scrolls. */
  .own {
    field-sizing: content;
    max-height: 50vh;
  }
  fieldset {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin: 14px 0 0;
    padding: 0;
    border: 0;
  }
  legend {
    padding: 0 0 6px;
    font-weight: 600;
  }
  button[aria-pressed='true'] {
    border-color: var(--accent);
    background: var(--accent-soft);
    font-weight: 600;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 14px;
  }
</style>
