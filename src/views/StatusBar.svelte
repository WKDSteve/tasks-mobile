<script lang="ts">
  import { ageText, dateTimeText } from '../lib/format';
  // Whether the phone speaks to the hub right now, and how old what it shows is (MUI-05). That it shows only a part of the
  // vault stands at the end of the start page and of the list. A hub with too many logins at once (429) is said as such, not as offline.
  import type { App } from '../lib/app.svelte';
  import type { Lang, Translate } from '../lib/i18n';
  import MirrorPart from './MirrorPart.svelte';

  /** `bar`: the line of the connection at the foot of the page; `lines`: what is wrong or missing, under the header. */
  let { app, t, lang, part }: { app: App; t: Translate; lang: Lang; part: 'bar' | 'lines' } = $props();

  const at = $derived(app.viewAt ? dateTimeText(new Date(app.viewAt).getTime()) : null);

  /** The age of what is shown, counted on while the page stands. */
  let tick = $state(0);
  $effect(() => {
    const timer = setInterval(() => tick++, 10_000);
    return () => clearInterval(timer);
  });
  const age = $derived.by(() => {
    void tick;
    return app.viewAt ? ageText(app.now().getTime() - new Date(app.viewAt).getTime(), lang) : '';
  });
</script>

{#if part === 'bar'}
<div class="bar" data-testid="connection" data-state={app.connection === 'offline' && app.loginBusy ? 'busy' : app.connection}>
  {#if app.local}
    <!-- The vault is on the phone: the line names that way (MOB-06), not a connection to a PC. -->
    {#await import('./LocalWayStatus.svelte') then view}<view.default way={app.local} {lang} />{/await}
  {:else if app.fromFile && at}
    <span class="muted" data-testid="from-file">▤ {t('conn.file', { at })}</span>
  {:else if app.mirror}
    <!-- The mirror is a place beside the PC: from when it is, and what is still on its way. -->
    <MirrorPart {app} part="status" />
  {:else if app.connection === 'live'}
    <span class="ok">● {t('conn.live')}{age && `, ${age}`}</span>
  {:else if app.connection === 'checking'}
    <span class="muted">◌ {t('conn.checking')}</span>
  {:else if app.loginBusy}
    <!-- the hub is there, it refused the login for now (429): not "offline", and the page asks again by itself -->
    <span class="muted" data-testid="login-busy">◌ {at ? t('conn.busy', { at }) : t('conn.busy_none')}</span>
  {:else if at}
    <span class="bad">○ {t('conn.offline', { at })}</span>
  {:else}
    <span class="bad">○ {t('conn.offline_none')}</span>
  {/if}
  {#if app.canRetry && app.connection !== 'checking'}
    <button class="again" aria-label={t('conn.refresh')} onclick={() => void app.refresh()}>↻</button>
  {/if}
</div>
{:else}
{#if app.engineProblem}
  <p class="line bad" role="alert">{t('conn.engine', { problem: app.engineProblem })}</p>
{/if}
{/if}

<style>
  .bar {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 48px;
    font-size: 0.9rem;
  }
  .again {
    border: 0;
    background: none;
    font-size: 1.2rem;
  }
  .line {
    margin: 0 16px 4px;
    font-size: 0.9rem;
  }
</style>
