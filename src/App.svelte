<script lang="ts">
  import type { App, Screen } from './lib/app.svelte';
  import { chooseLang, reason, translator, type TextKey, type Translate } from './lib/i18n';
  import { shellText } from './lib/shellTexts';
  import { preloadViews } from './lib/preload';
  import type { Shared } from './lib/share';
  import type { Elsewhere, Hubs } from './lib/shellHubs';
  import { hashOfPlace, placeFromHash, toneOf } from './lib/areas';
  import { tick } from 'svelte';
  import { areaText } from './lib/areaTexts';
  import Icon from './views/Icon.svelte';
  import StatusBar from './views/StatusBar.svelte';
  import Pair from './views/Pair.svelte';
  import Queue from './views/Queue.svelte';
  import TaskView from './views/TaskView.svelte';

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
      () => import('./areas/TasksArea.svelte'),
      () => import('./areas/OfficeArea.svelte'),
      () => import('./areas/LearnArea.svelte'),
      () => import('./views/Menu.svelte'),
      () => import('./views/Learn.svelte'),
      () => import('./views/MeetingView.svelte'),
      () => import('./views/MeetingDay.svelte'),
      () => import('./views/Worktime.svelte'),
      () => import('./views/ContactList.svelte'),
      () => import('./views/ContactView.svelte'),
      () => import('./views/ContactForm.svelte'),
      () => import('./views/PathView.svelte'),
      () => import('./views/Lists.svelte'),
      () => import('./views/Device.svelte'),
      () => import('./views/QueueLeft.svelte'),
    ]);
  });

  const lang = chooseLang(typeof navigator === 'undefined' ? [] : navigator.languages);
  const words = translator(lang);
  // Without a PC no PC refuses anything: the vault from GitHub is only read, and that is what is said then.
  const t: Translate = __SHELL__
    ? (key, params) => (app.local && /^rights\..*_none$|^testing\.no_trigger$/.test(key) ? shellText(lang, 'github.read_only') : words(key, params))
    : words;
  if (typeof document !== 'undefined') document.documentElement.lang = lang;

  // A share opens the form with what was shared in it (once: the form keeps it from then on).
  // svelte-ignore state_referenced_locally
  if (shared) app.takeShare(shared);

  let menu = $state(false);

  const waiting = $derived(app.pending.length + app.unread);
  /** Whose colour the header and the view have. */
  const tone = $derived(toneOf(app.screen));
  /** The views that are no target of an area but have a name of their own: the one the menu or the view uses. */
  const NAMED: Partial<Record<Screen, TextKey>> = {
    queue: 'nav.queue',
    decisions: 'decisions.title',
    workorder: 'order.title',
    taskcalendar: 'calendar.title',
    brief: 'nav.brief',
    questions: 'questions.title',
  };
  /** What the header calls the place that is shown. */
  const named = $derived(NAMED[app.screen]);
  const title = $derived(
    named
      ? t(named)
      : app.screen === 'device'
      ? areaText(lang, 'device')
      : tone === 'lists'
        ? t('lists.open')
      : app.screen === 'task'
        ? areaText(lang, 'task')
        : app.screen === 'learn'
          ? areaText(lang, 'area.learn')
        : app.place.view === 'today'
          ? areaText(lang, 'home')
          : areaText(lang, `view.${app.place.view}`),
  );

  /** The symbol beside the title, the same as in the menu. */
  const sign = $derived(tone === 'start' ? 'home' : tone === 'plain' ? (app.screen === 'device' ? 'device' : null) : tone);

  async function search(): Promise<void> {
    app.goTo({ area: 'tasks', view: 'list' });
    // The list is loaded on its own: wait for its field.
    for (let i = 0; i < 50; i++) {
      await tick();
      const field = document.getElementById('list-search');
      if (field) return field.focus();
      await new Promise((r) => setTimeout(r, 20));
    }
  }

  // The address names the place, so a reload, a copied link and a shortcut of the phone open it. The shell has none.
  $effect(() => {
    if (__SHELL__ || app.screen === 'pair') return;
    const hash = hashOfPlace(app.place, location.hash);
    if (hash !== null && hash !== location.hash) history.replaceState(history.state, '', hash);
  });
  function followAddress(): void {
    const place = app.screen === 'pair' ? null : placeFromHash(location.hash);
    if (place && (place.area !== app.place.area || place.view !== app.place.view)) app.goTo(place);
  }

  // A refusal names its reason: the hub's words, or the page's for the code.
  function shownParams(params: Record<string, string | number> | undefined): Record<string, string | number> | undefined {
    if (!params || !('code' in params)) return params;
    return { ...params, message: reason(t, String(params['message'] ?? ''), String(params['code'])) };
  }
</script>

<svelte:window onhashchange={followAddress} />

<header data-tone={tone}>
  <div class="top">
    {#if app.screen !== 'pair'}
      <button class="icon" data-testid="menu" aria-label={areaText(lang, 'menu')} aria-haspopup="dialog" onclick={() => (menu = true)}><Icon name="menu" /></button>
    {/if}
    {#if sign}<span class="sign" data-sign={sign}><Icon name={sign} /></span>{/if}
    <h1 translate={app.screen === 'pair' ? 'no' : undefined}>{app.screen === 'pair' ? t('app.title') : title}</h1>
    {#if app.kind === 'fake'}
      <span class="fake" data-testid="fake-badge">{t('app.fake')}</span>
    {/if}
    {#if app.screen !== 'pair'}
      <button class="icon end" aria-label={areaText(lang, 'search')} onclick={() => void search()}><Icon name="search" /></button>
    {/if}
  </div>

  <StatusBar {app} {t} {lang} part="lines" />

  {#if storageMissing}
    <p class="notice bad" role="alert">{t('error.storage')}</p>
  {/if}

  {#if app.notice}
    <p class="notice" class:bad={app.notice.tone === 'error'} role={app.notice.tone === 'error' ? 'alert' : 'status'} data-testid="notice">
      {t(app.notice.key, shownParams(app.notice.params))}
    </p>
  {/if}
</header>

<main data-tone={tone}>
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
  {:else if app.screen === 'queue'}
    <Queue {app} {t} {lang} />
  {:else if app.screen === 'device'}
    {#await import('./views/Device.svelte') then view}<view.default {app} {t} {lang} />{:catch}<p role="alert" data-testid="screen-load-failed"
        >{t('screen.load_failed')}</p
      >{/await}
  {:else if app.screen === 'task'}
    <!-- Opened from every area; "back" leads there. -->
    <TaskView {app} {t} />
  {:else if app.area === 'office'}
    {#await import('./areas/OfficeArea.svelte') then area}<area.default {app} {t} {lang} />{:catch}<p role="alert" data-testid="screen-load-failed"
        >{t('screen.load_failed')}</p
      >{/await}
  {:else if app.area === 'learn'}
    {#await import('./areas/LearnArea.svelte') then area}<area.default {app} {t} {lang} />{:catch}<p role="alert" data-testid="screen-load-failed"
        >{t('screen.load_failed')}</p
      >{/await}
  {:else}
    {#await import('./areas/TasksArea.svelte') then area}<area.default {app} {t} {lang} />{:catch}<p role="alert" data-testid="screen-load-failed"
        >{t('screen.load_failed')}</p
      >{/await}
  {/if}
</main>

{#if menu}
  {#await import('./views/Menu.svelte') then view}<view.default {app} {t} {lang} onclose={() => (menu = false)} />{:catch}<p role="alert">{t('screen.load_failed')}</p>{/await}
{/if}

{#if app.screen !== 'pair' && !(__SHELL__ && app.local)}
  <button class="fab primary" aria-label={areaText(lang, 'view.new')} onclick={() => app.goTo({ area: 'tasks', view: 'new' })}>+</button>
{/if}

<footer class="strip">
  <StatusBar {app} {t} {lang} part="bar" />
  {#if app.screen !== 'pair'}
    <button class="waiting" aria-current={app.screen === 'queue' ? 'page' : undefined} onclick={() => (app.screen = 'queue')}>
      <span class:badge={waiting > 0} data-testid={waiting > 0 ? 'queue-count' : undefined}>{waiting}</span> {areaText(lang, 'waiting')}
    </button>
    {#if waiting > 0}<p class="visually-hidden">{t('nav.queue')}: {waiting}</p>{/if}
  {/if}
</footer>

<style>
  .top {
    display: flex;
    align-items: center;
    /* Narrow: "Arbeitsreihenfolge" beside three symbols on a phone of 320 px. */
    gap: 4px;
    padding: 4px 4px;
    min-height: 56px;
    background: var(--tone-soft);
  }
  h1 {
    color: var(--tone);
    font-size: 1.1rem;
    margin: 0;
    flex: 1;
  }
  .icon {
    border: 0;
    background: none;
    font-size: 1.4rem;
    padding: 0;
  }
  .fake {
    min-width: 0;
    font-size: 0.8rem;
    padding: 2px 8px;
    border-radius: var(--radius-pill);
    background: var(--surface-2);
    color: var(--warn);
    border: 1px solid var(--warn);
  }
  /* The mark of the test data takes a line of its own on a phone, so the name of the view keeps its room. */
  @media (width < 30rem) {
    .top {
      flex-wrap: wrap;
    }
    .fake {
      order: 1;
      flex-basis: 100%;
      text-align: center;
    }
  }
  .notice {
    margin: 8px 16px;
    padding: 10px 12px;
    border-radius: var(--radius);
    background: var(--surface);
    border: 1px solid var(--line);
  }
  main {
    padding: 8px 16px calc(136px + env(safe-area-inset-bottom));
  }
  .fab {
    position: fixed;
    right: calc(16px + env(safe-area-inset-right));
    bottom: calc(64px + env(safe-area-inset-bottom));
    width: 56px;
    height: 56px;
    border-radius: var(--radius-fab);
    font-size: 1.6rem;
    box-shadow: var(--shadow-fab);
  }
  .strip {
    position: fixed;
    inset: auto 0 0;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
    padding: 0 0 env(safe-area-inset-bottom) 12px;
    border-top: 1px solid var(--line);
    background: var(--surface);
  }
  .waiting {
    border: 0;
    background: none;
    font-size: 0.9rem;
  }
  .badge {
    margin-inline-start: 6px;
    padding: 0 6px;
    border-radius: var(--radius-pill);
    background: var(--accent);
    color: var(--accent-text);
  }
</style>
