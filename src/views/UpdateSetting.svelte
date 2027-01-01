<script lang="ts">
  // The choice "Update automatically" of this device (`lib/autoUpdate.ts`), under "Options and device". Loaded when that is opened.
  import { isAuto, setAuto } from '../lib/autoUpdate';
  import type { Lang } from '../lib/i18n';

  let { lang }: { lang: Lang } = $props();

  const texts = $derived(
    lang === 'de'
      ? {
          title: 'Aktualisieren',
          auto: 'Automatisch aktualisieren',
          help: 'Liefert der PC eine neuere Version, nimmt die App sie von selbst: beim Öffnen oder Verlassen, nur auf „Heute“ und nur, wenn nichts eingegeben, gesendet oder aufgenommen wird. Sonst fragt sie wie bisher.',
          lost: 'Dieser Browser merkt sich die Wahl nicht.',
        }
      : {
          title: 'Updates',
          auto: 'Update automatically',
          help: 'When the PC serves a newer version, the app takes it by itself: when you open or leave it, only on Today and only while nothing is typed, sent or recorded. Otherwise it asks as before.',
          lost: 'This browser does not keep the choice.',
        },
  );

  let auto = $state(isAuto());
  let lost = $state(false);
</script>

<section data-testid="update-setting">
  <h2>{texts.title}</h2>
  <label>
    <input
      type="checkbox"
      bind:checked={auto}
      onchange={() => {
        lost = !setAuto(auto);
        if (lost) auto = false;
      }}
      aria-describedby="update-auto-help"
      data-testid="update-auto"
    />
    {texts.auto}
  </label>
  <p class="muted" id="update-auto-help">{texts.help}</p>
  {#if lost}<p class="bad" role="alert">{texts.lost}</p>{/if}
</section>

<style>
  section {
    margin-top: 28px;
    padding-top: 14px;
    border-top: 1px solid var(--line);
  }
  h2 {
    font-size: 1rem;
    margin: 0 0 4px;
  }
  label {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 48px;
  }
  /* The whole box is the target of a finger (MUI-02), as every control. */
  input {
    width: 48px;
    height: 48px;
    margin: 0;
    padding: 0;
    accent-color: var(--accent);
  }
</style>
