<script lang="ts">
  import type { App } from './lib/app.svelte';
  import { chooseLang, reason, translator } from './lib/i18n';
  import { preloadViews } from './lib/preload';
  import type { Shared } from './lib/share';
  import type { Elsewhere, Hubs } from './lib/shellHubs';
  import StatusBar from './views/StatusBar.svelte';
  import Pair from './views/Pair.svelte';
  import Today from './views/Today.svelte';
  import TaskList from './views/TaskList.svelte';
  import Capture from './views/Capture.svelte';
  import Queue from './views/Queue.svelte';
  import TaskView from './views/TaskView.svelte';
  import PathList from './views/PathList.svelte';
  import MeetingList from './views/MeetingList.svelte';

  let {
    app,
    shared,
    storageMissing,
    hubs,
    elsewhere = [],
  }: { app: App; shared: Shared | null; storageMissing: boolean; hubs?: Hubs; elsewhere?: Elsewhere[] } = $props();

  // The views loaded on their own that have data on the phone: fetched once the page is at rest after the first live
  // start, so the service worker has them and they open offline also when they were never opened online.
  let preloaded = false;
  $effect(() => {
    if (app.connection !== 'live' || preloaded) return;
    preloaded = true;
    preloadViews([
      // The shell's page comes from the app itself: nothing to look for.
      ...(__SHELL__ ? [] : [() => import('./lib/update').then((m) => m.startUpdateNotice(app, lang))]),
      () => import('./views/Learn.svelte'),
      () => import('./views/MeetingView.svelte'),
      () => import('./views/MeetingDay.svelte'),
      () => import('./views/Worktime.svelte'),
      () => import('./views/ContactList.svelte'),
      () => import('./views/ContactView.svelte'),
      () => import('./views/ContactForm.svelte'),
      () => import('./views/PathView.svelte'),
      () => import('./views/Lists.svelte'),
      () => import('./views/UpdateSetting.svelte'),
      () => import('./views/Versions.svelte'),
      () => import('./views/QueueLeft.svelte'),
    ]);
  });

  const lang = chooseLang(typeof navigator === 'undefined' ? [] : navigator.languages);
  const t = translator(lang);
  if (typeof document !== 'undefined') document.documentElement.lang = lang;

  // A share opens the form with what was shared in it (once: the form keeps it from then on).
  // svelte-ignore state_referenced_locally
  if (shared) app.takeShare(shared);

  const waiting = $derived(app.pending.length + app.unread);

  // A refusal names its reason: the hub's words, or the page's for the code.
  function shownParams(params: Record<string, string | number> | undefined): Record<string, string | number> | undefined {
    if (!params || !('code' in params)) return params;
    return { ...params, message: reason(t, String(params['message'] ?? ''), String(params['code'])) };
  }
</script>

<header>
  <div class="top">
    <h1 translate="no">{t('app.title')}</h1>
    {#if app.kind === 'fake'}
      <span class="fake" data-testid="fake-badge">{t('app.fake')}</span>
    {/if}
  </div>

  <StatusBar {app} {t} {lang} />

  {#if storageMissing}
    <p class="notice bad" role="alert">{t('error.storage')}</p>
  {/if}

  {#if app.notice}
    <p class="notice" class:bad={app.notice.tone === 'error'} role={app.notice.tone === 'error' ? 'alert' : 'status'} data-testid="notice">
      {t(app.notice.key, shownParams(app.notice.params))}
    </p>
  {/if}
</header>

<main>
  {#if app.sendAsk !== null}
    {#await import('./views/SendNow.svelte') then view}<view.default {app} {lang} changes={app.sendAsk} />{/await}
  {/if}
  {#if __SHELL__ && hubs && elsewhere.length > 0}
    {#await import('./views/ElsewhereWaiting.svelte') then view}<view.default {app} {hubs} waiting={elsewhere} {lang} />{/await}
  {/if}
  {#if app.screen === 'pair' && __SHELL__}
    <!-- Inside the Tauri shell only; the build for the hub has no such part. -->
    {#await import('./views/PairShell.svelte') then view}<view.default {app} {t} {lang} />{:catch}<p role="alert" data-testid="screen-load-failed"
        >{t('screen.load_failed')}</p
      >{/await}
  {:else if app.screen === 'pair'}
    <Pair {app} {t} {lang} />
  {:else if app.screen === 'capture'}
    <Capture {app} {t} />
  {:else if app.screen === 'queue'}
    <Queue {app} {t} {lang} />
  {:else if app.screen === 'task'}
    <TaskView {app} {t} />
  {:else if app.screen === 'today'}
    <Today {app} {t} />
  {:else if app.screen === 'learn'}
    <!-- Fetched ahead at rest, so it opens at once and offline: not part of the start. -->
    {#await import('./views/Learn.svelte') then view}<view.default {app} {t} />{:catch}<p role="alert" data-testid="screen-load-failed"
        >{t('screen.load_failed')}</p
      >{/await}
  {:else if app.screen === 'questions'}
    <!-- Read live, like the decisions: loaded when first opened. -->
    {#await import('./views/Questions.svelte') then view}<view.default {app} {t} {lang} />{:catch}<p role="alert" data-testid="screen-load-failed"
        >{t('screen.load_failed')}</p
      >{/await}
  {:else if app.screen === 'paths'}
    <PathList {app} {t} />
  {:else if app.screen === 'pathmap'}
    <!-- Loaded when first opened: it is not part of the start, whose size the tunnel pays for (tools/check-bundle-size.mjs). -->
    {#await import('./views/PathMap.svelte') then view}<view.default {app} {t} {lang} />{:catch}<p role="alert" data-testid="screen-load-failed"
        >{t('screen.load_failed')}</p
      >{/await}
  {:else if app.screen === 'milestone'}
    <!-- Opened from a notice only: loaded then, like the competence map. -->
    {#await import('./views/Milestone.svelte') then view}<view.default {app} {lang} />{:catch}<p role="alert" data-testid="screen-load-failed"
        >{t('screen.load_failed')}</p
      >{/await}
  {:else if app.screen === 'path'}
    <!-- A path is read live, like the contacts: loaded when first opened. -->
    {#await import('./views/PathView.svelte') then view}<view.default {app} {t} />{:catch}<p role="alert" data-testid="screen-load-failed"
        >{t('screen.load_failed')}</p
      >{/await}
  {:else if app.screen === 'checklists' || app.screen === 'checklist'}
    <!-- The lists are read live, like the contacts: loaded when first opened, not with the start. -->
    {#await import('./views/Lists.svelte') then view}<view.default {app} {t} {lang} />{:catch}<p role="alert" data-testid="screen-load-failed"
        >{t('screen.load_failed')}</p
      >{/await}
  {:else if app.screen === 'meetings'}
    <MeetingList {app} {t} />
  {:else if app.screen === 'meetingday'}
    <!-- Loaded when it is opened, like the competence map: not part of the start of the page. -->
    {#await import('./views/MeetingDay.svelte') then view}<view.default {app} {t} {lang} />{:catch}<p role="alert" data-testid="screen-load-failed"
        >{t('screen.load_failed')}</p
      >{/await}
  {:else if app.screen === 'taskcalendar'}
    {#await import('./views/TaskCalendar.svelte') then view}<view.default {app} {t} {lang} />{:catch}<p role="alert" data-testid="screen-load-failed"
        >{t('screen.load_failed')}</p
      >{/await}
  {:else if app.screen === 'decisions'}
    {#await import('./views/Decisions.svelte') then view}<view.default {app} {t} {lang} />{:catch}<p role="alert" data-testid="screen-load-failed"
        >{t('screen.load_failed')}</p
      >{/await}
  {:else if app.screen === 'worktime'}
    <!-- Fetched ahead at rest: work is begun and ended without a connection too. -->
    {#await import('./views/Worktime.svelte') then view}<view.default {app} {t} {lang} />{:catch}<p role="alert" data-testid="screen-load-failed"
        >{t('screen.load_failed')}</p
      >{/await}
  {:else if app.screen === 'workorder'}
    <!-- Like the calendar: the list fetches it ahead, so it opens offline too. -->
    {#await import('./views/WorkOrder.svelte') then view}<view.default {app} {t} {lang} />{:catch}<p role="alert" data-testid="screen-load-failed"
        >{t('screen.load_failed')}</p
      >{/await}
  {:else if app.screen === 'meeting'}
    <!-- Like the page Lernen: fetched ahead, not part of the start. -->
    {#await import('./views/MeetingView.svelte') then view}<view.default {app} {t} />{:catch}<p role="alert" data-testid="screen-load-failed"
        >{t('screen.load_failed')}</p
      >{/await}
  {:else if app.screen === 'reports'}
    {#await import('./views/Reports.svelte') then view}<view.default {app} {lang} />{:catch}<p role="alert" data-testid="screen-load-failed"
        >{t('screen.load_failed')}</p
      >{/await}
  {:else if app.screen === 'brief'}
    {#await import('./views/Brief.svelte') then view}<view.default {app} {lang} />{:catch}<p role="alert" data-testid="screen-load-failed"
        >{t('screen.load_failed')}</p
      >{/await}
  {:else if app.screen === 'contacts'}
    <!-- The contacts need the hub (they are read live): loaded when first opened, not with the start. -->
    {#await import('./views/ContactList.svelte') then view}<view.default {app} {t} />{:catch}<p role="alert" data-testid="screen-load-failed"
        >{t('screen.load_failed')}</p
      >{/await}
  {:else if app.screen === 'contact' || app.screen === 'contactform'}
    <!-- A contact and its form need the hub (they are read live): loaded when first opened, not with the start. -->
    {#await app.screen === 'contact' ? import('./views/ContactView.svelte') : import('./views/ContactForm.svelte') then view}<view.default {app} {t} />{:catch}<p
        role="alert"
        data-testid="screen-load-failed">{t('screen.load_failed')}</p
      >{/await}
  {:else}
    <TaskList {app} {t} />
  {/if}
</main>

{#if app.screen !== 'pair'}
  <nav class="bottom" aria-label={t('app.title')}>
    <button aria-current={app.screen === 'today' ? 'page' : undefined} onclick={() => (app.screen = 'today')}>{t('nav.today')}</button>
    <button aria-current={app.screen === 'list' || app.screen === 'taskcalendar' || app.screen === 'workorder' || app.screen === 'decisions' ? 'page' : undefined} onclick={() => (app.screen = 'list')}>{t('nav.list')}</button>
    {#if app.hasPaths}
      <button aria-current={app.screen === 'learn' || app.screen === 'questions' || app.screen === 'paths' || app.screen === 'pathmap' || app.screen === 'path' ? 'page' : undefined} onclick={() => void app.openLearn()}
        >{t('nav.paths')}</button
      >
    {/if}
    {#if app.briefOffered}
      <button aria-current={app.screen === 'brief' ? 'page' : undefined} onclick={() => (app.screen = 'brief')}>{t('nav.brief')}</button>
    {/if}
    <button aria-current={app.screen === 'capture' ? 'page' : undefined} onclick={() => (app.screen = 'capture')}>{t('nav.capture')}</button>
    <button aria-current={app.screen === 'queue' ? 'page' : undefined} onclick={() => (app.screen = 'queue')}>
      {t('nav.queue')}{#if waiting > 0}<span class="badge" data-testid="queue-count">{waiting}</span>{/if}
    </button>
  </nav>
{/if}

<style>
  .top {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px 16px 0;
  }
  h1 {
    font-size: 1.2rem;
    margin: 0;
  }
  .fake {
    font-size: 0.8rem;
    padding: 2px 8px;
    border-radius: 999px;
    background: var(--surface-2);
    color: var(--warn);
    border: 1px solid var(--warn);
  }
  .notice {
    margin: 8px 16px;
    padding: 10px 12px;
    border-radius: 10px;
    background: var(--surface);
    border: 1px solid var(--line);
  }
  main {
    padding: 8px 16px calc(88px + env(safe-area-inset-bottom));
  }
  .bottom {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: minmax(0, 1fr);
    gap: 6px;
    padding: 8px max(8px, env(safe-area-inset-right)) calc(8px + env(safe-area-inset-bottom)) max(8px, env(safe-area-inset-left));
    background: var(--surface);
    border-top: 1px solid var(--line);
  }
  /* On a narrow phone the labels do not fit five equal columns: each takes what its word needs, with less padding
     (the text keeps its size, the targets keep their 48 px). */
  @media (max-width: 480px) {
    .bottom {
      grid-auto-columns: auto;
      justify-content: space-between;
      gap: 4px;
    }
    .bottom button {
      padding-inline: 4px;
    }
  }
  .bottom button[aria-current='page'] {
    background: var(--accent-soft);
    border-color: var(--accent);
    font-weight: 600;
  }
  .badge {
    display: inline-block;
    margin-left: 6px;
    min-width: 22px;
    padding: 0 6px;
    border-radius: 999px;
    background: var(--accent);
    color: var(--accent-text);
    font-size: 0.85rem;
  }
</style>
