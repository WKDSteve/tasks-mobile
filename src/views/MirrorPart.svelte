<script lang="ts">
  // One part of the way "Mirror" (`MirrorParts.svelte`), loaded when it is first shown: the start of the page holds this
  // one import and little else of the way. The props are named one by one: a spread would bring its helper of the
  // Svelte runtime into the start.
  import type { App } from '../lib/app.svelte';
  import type { Pending } from '../lib/queue';

  let { app, part, item }: { app: App; part: 'status' | 'send' | 'card' | 'item' | 'files'; item?: Pending } = $props();
</script>

{#await import('./MirrorParts.svelte') then view}<view.default {app} {part} {item} />{/await}
