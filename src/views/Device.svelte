<script lang="ts">
  // The options of this phone and the ways to the vault, as an overview (MUI-09): one line each with its state, and a
  // tap opens that one alone. What waits for the PC stands apart, under Waiting (Queue.svelte).
  import { tick } from 'svelte';
  import type { App } from '../lib/app.svelte';
  import { isAuto } from '../lib/autoUpdate';
  import type { Lang, TextKey, Translate } from '../lib/i18n';
  import { chosenWay } from '../lib/linked.svelte';
  import { linkedTranslator } from '../lib/linkedTexts';
  import { localWayTexts } from '../lib/localWayTexts';
  import { mirrorTexts } from '../lib/mirrorTexts';
  import { modal } from '../lib/modal';
  import { deviceText } from '../lib/partTexts';
  import ExportPick from './ExportPick.svelte';
  import LinkedSetting from './LinkedSetting.svelte';
  import MirrorPart from './MirrorPart.svelte';
  import UpdateSetting from './UpdateSetting.svelte';
  import Versions from './Versions.svelte';

  let { app, t, lang }: { app: App; t: Translate; lang: Lang } = $props();

  type Id = 'push' | 'update' | 'linked' | 'mirror' | 'export' | 'local';
  let chosen = $state<Id | null>(null);
  let forgetting = $state(false);
  let versions = $state(false);
  let page: HTMLDivElement | undefined = $state();

  const onOff = (on: boolean) => deviceText(on ? 'on' : 'off');
  /** What this phone offers, with the state as it is now: the choices are read again each time the overview shows. */
  const rows = $derived.by(() => {
    const out: { id: Id; label: string; state: string }[] = [];
    if (!__SHELL__) {
      const push = app.pushState;
      out.push({ id: 'push', label: t('push.title'), state: push === 'on' || push === 'off' ? onOff(push === 'on') : deviceText(push) });
      out.push({ id: 'update', label: deviceText('update'), state: chosen === null ? onOff(isAuto()) : '' });
      out.push({ id: 'linked', label: linkedTranslator(lang)('setting'), state: chosen === null ? linkedTranslator(lang)(`way.${chosenWay()}`) : '' });
    }
    if (app.mirrorWay && !app.local) out.push({ id: 'mirror', label: mirrorTexts(lang)('card.title'), state: app.mirror ? deviceText('used') : '' });
    out.push({ id: 'export', label: deviceText('export'), state: '' });
    // A vault from GitHub is looked after here too: get the new state, disconnect.
    if (app.localWay && (__SHELL__ || !app.local) && !app.mirror) out.push({ id: 'local', label: localWayTexts(lang)('card.title'), state: '' });
    return out;
  });
  /** A way that is not offered any more (it is in use now) leads back to the overview. */
  const open = $derived(rows.some((r) => r.id === chosen) ? chosen : null);

  async function show(id: Id): Promise<void> {
    chosen = id;
    await tick();
    page?.querySelector('button')?.focus();
  }
  async function back(): Promise<void> {
    const from = chosen;
    chosen = null;
    await tick();
    page?.querySelector<HTMLElement>(`[data-device="${from}"]`)?.focus();
  }
</script>

<div class="flat" bind:this={page} data-testid="device">
{#if open === null}
  {#if app.fromFile && !app.paired}
    <p class="flat-pad"><button class="primary" onclick={() => (app.screen = 'pair')} data-testid="file-pair">{t('file.pair')}</button></p>
  {/if}
  <ul class="flat-rows">
    {#each rows as row (row.id)}
      <li>
        <button class="option" data-device={row.id} onclick={() => void show(row.id)}>
          <span class="label">{row.label}</span>{#if row.state}{' '}<span class="muted">{row.state}</span>{/if}<span class="muted" aria-hidden="true">›</span>
        </button>
      </li>
    {/each}
    <li>
      <button class="option" data-testid="versions" aria-haspopup="dialog" onclick={() => (versions = true)}>
        <span class="label">{deviceText('versions')}</span> <span class="muted" translate="no">{__VERSION__}</span><span class="muted" aria-hidden="true">›</span>
      </button>
    </li>
    <li><button class="option danger" aria-haspopup="dialog" onclick={() => (forgetting = true)}>{t('pair.forget')}</button></li>
  </ul>
{:else}
  <button class="flat-back" onclick={() => void back()} data-testid="device-back">← {deviceText('back')}</button>
  <div class="one plate">
    {#if open === 'push'}
      <section data-testid="push">
        <h2>{t('push.title')}</h2>
        <p class="muted">{t('push.help')}</p>
        <p data-testid="push-state">{t(`push.state.${app.pushState}` as TextKey)}</p>
        {#if app.pushState === 'off'}
          <button onclick={() => void app.enablePush()} disabled={app.busy}>{t('push.enable')}</button>
        {:else if app.pushState === 'on'}
          <button onclick={() => void app.disablePush()} disabled={app.busy}>{t('push.disable')}</button>
        {/if}
      </section>
    {:else if open === 'update'}
      <UpdateSetting {lang} />
    {:else if open === 'linked'}
      <LinkedSetting {lang} />
    {:else if open === 'mirror'}
      <!-- The ways without a connection to the PC: each loaded only where the page offers it. -->
      <MirrorPart {app} part="card" />
    {:else if open === 'export'}
      <h2>{deviceText('export')}</h2>
      <ExportPick {app} {t} />
    {:else if __SHELL__}
      {#await import('./GithubPart.svelte') then view}<view.default {app} {lang} />{:catch}<p role="alert">{t('screen.load_failed')}</p>{/await}
    {:else}
      {#await import('./LocalWayCard.svelte') then view}<view.default {app} {lang} />{:catch}<p role="alert">{t('screen.load_failed')}</p>{/await}
    {/if}
  </div>
{/if}
</div>

{#if versions}<Versions hub={app.hubVersion} {lang} onclose={() => (versions = false)} />{/if}
{#if forgetting}
  <!-- Esc and the back gesture close it as "cancel": nothing is deleted. Cancel is first, so the modal focuses it. -->
  <dialog class="confirm" aria-labelledby="forget-text" data-testid="forget-confirm" use:modal onclose={() => (forgetting = false)}>
    <p id="forget-text">{t('pair.forget_confirm')}</p>
    <div class="actions">
      <button onclick={() => (forgetting = false)}>{t('task.cancel')}</button>
      <button class="danger" onclick={() => { forgetting = false; void app.forget(); }}>{t('pair.forget')}</button>
    </div>
  </dialog>
{/if}

<style>
  .flat-rows > li > .option {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 52px;
  }
  .label {
    flex: 1;
  }
  .one {
    padding: 14px 16px 16px;
  }
  /* Alone on its page a setting needs no line above it. */
  .one > :global(section),
  .one > :global(fieldset) {
    margin-top: 0;
    padding-top: 0;
    border-top: 0;
  }
  .one :global(h2),
  .one :global(legend) {
    margin: 0 0 6px;
    font-size: 1.25rem;
  }
  .confirm {
    width: min(92vw, 28rem);
    padding: 12px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--text);
  }
  .actions {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }
</style>
