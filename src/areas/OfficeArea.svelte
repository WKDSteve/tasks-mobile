<script lang="ts">
  // The area Office: the day, the meetings, the work time and the contacts.
  import type { App } from '../lib/app.svelte';
  import type { Lang, Translate } from '../lib/i18n';
  import MeetingList from '../views/MeetingList.svelte';

  let { app, t, lang }: { app: App; t: Translate; lang: Lang } = $props();
</script>

{#if app.screen === 'meetings'}
  <MeetingList {app} {t} />
{:else if app.screen === 'meetingday'}
  <!-- Loaded when it is opened, like the competence map: not part of the start of the page. -->
  {#await import('../views/MeetingDay.svelte') then view}<view.default {app} {t} {lang} />{:catch}<p role="alert" data-testid="screen-load-failed"
      >{t('screen.load_failed')}</p
    >{/await}
{:else if app.screen === 'meeting'}
  <!-- Like the page Lernen: fetched ahead, not part of the start. -->
  {#await import('../views/MeetingView.svelte') then view}<view.default {app} {t} />{:catch}<p role="alert" data-testid="screen-load-failed"
      >{t('screen.load_failed')}</p
    >{/await}
{:else if app.screen === 'worktime'}
  <!-- Fetched ahead at rest: work is begun and ended without a connection too. -->
  {#await import('../views/Worktime.svelte') then view}<view.default {app} {t} {lang} />{:catch}<p role="alert" data-testid="screen-load-failed"
      >{t('screen.load_failed')}</p
    >{/await}
{:else if app.screen === 'contacts'}
  <!-- The contacts need the hub (they are read live): loaded when first opened, not with the start. -->
  {#await import('../views/ContactList.svelte') then view}<view.default {app} {t} />{:catch}<p role="alert" data-testid="screen-load-failed"
      >{t('screen.load_failed')}</p
    >{/await}
{:else if app.screen === 'contact' || app.screen === 'contactform'}
  <!-- A contact and its form need the hub (they are read live): loaded when first opened, not with the start. -->
  {#await app.screen === 'contact' ? import('../views/ContactView.svelte') : import('../views/ContactForm.svelte') then view}<view.default {app} {t} />{:catch}<p
      role="alert"
      data-testid="screen-load-failed">{t('screen.load_failed')}</p
    >{/await}
{/if}
