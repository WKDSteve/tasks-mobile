<script lang="ts">
  // The parts of the page the way "Mirror" has, behind one import (`MirrorPart.svelte`).
  import type { App } from '../lib/app.svelte';
  import { chooseLang } from '../lib/i18n';
  import type { Pending } from '../lib/queue';
  import MirrorCard from './MirrorCard.svelte';
  import MirrorItem from './MirrorItem.svelte';
  import MirrorSend from './MirrorSend.svelte';
  import MirrorStatus from './MirrorStatus.svelte';
  import MirrorWords from './MirrorWords.svelte';

  let { app, part, item }: { app: App; part: 'status' | 'send' | 'card' | 'item' | 'files'; item?: Pending | undefined } = $props();
  const lang = chooseLang(navigator.languages);
</script>

{#if part === 'status'}
  <MirrorStatus {app} {lang} />
{:else if part === 'send'}
  <MirrorSend {app} />
{:else if part === 'card'}
  <MirrorCard {app} {lang} />
{:else if part === 'files'}
  <MirrorWords say="files" testid="no-files" />
{:else if item}
  <MirrorItem {app} {lang} {item} />
{/if}
