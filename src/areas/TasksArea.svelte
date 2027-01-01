<script lang="ts">
  // The area Tasks: loaded when it is first opened, like the other two (App.svelte). Views that need the hub or are large
  // load on their own.
  import type { App } from '../lib/app.svelte';
  import type { Lang, Translate } from '../lib/i18n';
  import Today from '../views/Today.svelte';
  import Capture from '../views/Capture.svelte';
  import TaskList from '../views/TaskList.svelte';

  let { app, t, lang }: { app: App; t: Translate; lang: Lang } = $props();
</script>

{#if app.screen === 'today'}
  <Today {app} {t} {lang} />
{:else if app.screen === 'capture'}
  <Capture {app} {t} />
{:else if app.screen === 'decisions'}
  {#await import('../views/Decisions.svelte') then view}<view.default {app} {t} {lang} />{:catch}<p role="alert" data-testid="screen-load-failed"
      >{t('screen.load_failed')}</p
    >{/await}
{:else if app.screen === 'milestone'}
  <!-- Opened from a notice only: loaded then, like the competence map. -->
  {#await import('../views/Milestone.svelte') then view}<view.default {app} {lang} />{:catch}<p role="alert" data-testid="screen-load-failed"
      >{t('screen.load_failed')}</p
    >{/await}
{:else if app.screen === 'checklists' || app.screen === 'checklist'}
  <!-- The lists are read live, like the contacts: loaded when first opened, not with the start. -->
  {#await import('../views/Lists.svelte') then view}<view.default {app} {t} {lang} />{:catch}<p role="alert" data-testid="screen-load-failed"
      >{t('screen.load_failed')}</p
    >{/await}
{:else if app.screen === 'brief'}
  {#await import('../views/Brief.svelte') then view}<view.default {app} {lang} />{:catch}<p role="alert" data-testid="screen-load-failed"
      >{t('screen.load_failed')}</p
    >{/await}
{:else if app.screen === 'taskcalendar'}
  {#await import('../views/TaskCalendar.svelte') then view}<view.default {app} {t} {lang} />{:catch}<p role="alert" data-testid="screen-load-failed"
      >{t('screen.load_failed')}</p
    >{/await}
{:else if app.screen === 'workorder'}
  <!-- Like the calendar: the list fetches it ahead, so it opens offline too. -->
  {#await import('../views/WorkOrder.svelte') then view}<view.default {app} {t} {lang} />{:catch}<p role="alert" data-testid="screen-load-failed"
      >{t('screen.load_failed')}</p
    >{/await}
{:else}
  <TaskList {app} {t} {lang} />
{/if}
