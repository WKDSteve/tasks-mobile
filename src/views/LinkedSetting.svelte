<script lang="ts">
  // What a tap on a linked file of the PC does on this device (`lib/linked.svelte.ts`), under "Options and device".
  import type { Lang } from '../lib/i18n';
  import { chosenWay, chooseWay, WAYS } from '../lib/linked.svelte';
  import { linkedTranslator } from '../lib/linkedTexts';

  let { lang }: { lang: Lang } = $props();
  const lt = $derived(linkedTranslator(lang));

  let way = $state(chosenWay());
  let lost = $state(false);
</script>

<fieldset aria-describedby="linked-help" data-testid="linked-setting">
  <legend>{lt('setting')}</legend>
  <p class="muted" id="linked-help">{lt('setting.help')}</p>
  {#each WAYS as w (w)}
    <label>
      <input
        type="radio"
        name="linked-files"
        value={w}
        checked={way === w}
        onchange={() => {
          lost = !chooseWay(w);
          way = chosenWay();
        }}
      />
      {lt(`way.${w}`)}
    </label>
  {/each}
  {#if lost}<p class="bad" role="alert">{lt('setting.lost')}</p>{/if}
</fieldset>

<style>
  fieldset {
    margin: 28px 0 0;
    padding: 14px 0 0;
    border: 0;
    border-top: 1px solid var(--line);
  }
  legend {
    float: left;
    width: 100%;
    padding: 0;
    font-weight: 700;
  }
  p {
    clear: both;
    margin: 4px 0;
  }
  label {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 48px;
  }
  input {
    width: 48px;
    height: 48px;
    margin: 0;
    padding: 0;
    accent-color: var(--accent);
  }
</style>
