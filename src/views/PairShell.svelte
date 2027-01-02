<script lang="ts">
  // Pairing inside the Tauri shell: the link of the PC, scanned by the shell or pasted. The shell pairs (it holds the
  // keys); the page only passes the link on and never keeps it.
  import { tick } from 'svelte';
  import { DEFAULT_DEVICE_NAME, type App } from '../lib/app.svelte';
  import { focusFirstInvalid } from '../lib/formErrors';
  import type { Lang, Translate } from '../lib/i18n';
  import { GithubWay } from '../lib/phoneVault';
  import { pairingLinkOf } from '../lib/shellDevice';
  import { shellText, type ShellTextKey } from '../lib/shellTexts';
  import ExportPick from './ExportPick.svelte';
  import GithubPart from './GithubPart.svelte';
  import MirrorPart from './MirrorPart.svelte';

  let { app, t, lang }: { app: App; t: Translate; lang: Lang } = $props();
  const st = (key: ShellTextKey, params?: Record<string, string | number>) => shellText(lang, key, params);

  let link = $state('');
  let name = $state('');
  let sending = $state(false);
  let problem = $state<'missing' | 'empty' | 'bad' | null>(null);
  let scanFailed = $state<string | null>(null);
  let formEl: HTMLFormElement | undefined = $state();

  async function send(text: string): Promise<void> {
    sending = true;
    try {
      // The field is emptied either way: a code works once.
      link = '';
      await app.pair(text, name);
    } finally {
      sending = false;
    }
  }

  async function submit(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (sending) return;
    scanFailed = null;
    // Said at the field, not after the shell was asked; a link that is one is judged by the shell.
    problem = link.trim() === '' ? 'missing' : pairingLinkOf(link) === null ? 'bad' : null;
    if (problem) {
      await tick();
      focusFirstInvalid(formEl);
      return;
    }
    await send(link);
  }

  async function paste(): Promise<void> {
    if (sending) return;
    sending = true;
    scanFailed = null;
    problem = null;
    let text: string | null = null;
    try {
      text = await app.pasteLink();
    } catch (error) {
      scanFailed = error instanceof Error ? error.message : String(error);
    } finally {
      sending = false;
    }
    if (scanFailed !== null) return;
    link = text?.trim() ?? '';
    problem = link === '' ? 'empty' : pairingLinkOf(link) === null ? 'bad' : null;
    if (problem) {
      await tick();
      focusFirstInvalid(formEl);
      return;
    }
    await send(link);
  }

  async function scan(): Promise<void> {
    if (sending) return;
    sending = true;
    scanFailed = null;
    problem = null;
    let text: string | null = null;
    try {
      text = await app.scanLink();
    } catch (error) {
      scanFailed = error instanceof Error ? error.message : String(error);
    } finally {
      sending = false;
    }
    if (text !== null) await send(text);
  }
</script>

<section>
  <h2>{t('pair.title')}</h2>
  <p>{st('pair.intro')}</p>
  <p>
    <button class="primary" type="button" disabled={sending} onclick={() => void scan()} data-testid="pair-scan">{st('pair.scan')}</button>
    <button class="primary" type="button" disabled={sending} onclick={() => void paste()} data-testid="pair-paste">{st('pair.paste')}</button>
  </p>
  {#if scanFailed !== null}<p class="bad" role="alert">{st('pair.scan_failed', { message: scanFailed })}</p>{/if}
  <form onsubmit={submit} novalidate aria-busy={sending} bind:this={formEl}>
    <label for="pair-link">{st('pair.field')}</label>
    <input id="pair-link" type="url" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="go" bind:value={link} aria-invalid={problem ? 'true' : undefined} aria-describedby={problem ? 'pair-link-error' : undefined} />
    {#if problem}<p class="bad" id="pair-link-error">{problem === 'missing' ? t('form.missing') : problem === 'empty' ? st('pair.clipboard_empty') : st('pair.bad')}</p>{/if}
    <label for="pair-name">{t('pair.name')}</label>
    <input id="pair-name" type="text" maxlength="40" autocomplete="off" spellcheck="false" autocapitalize="words" translate="no" placeholder={DEFAULT_DEVICE_NAME} bind:value={name} />
    <p><button type="submit" disabled={sending}>{t('pair.go')}</button></p>
  </form>
  <GithubPart {app} {lang} ruled />
  {#if app.mirrorWay}
    <MirrorPart {app} part="card" />
  {/if}
  <ExportPick {app} {t} />
</section>
