<script lang="ts">
  // "A new version is there", with a button that reloads. The page never reloads by itself: what is typed is kept over
  // the reload (keptTyped.ts, the draft of the new task), and when something would be lost it says so first.
  import type { App } from '../lib/app.svelte';
  import type { Lang } from '../lib/i18n';
  import { keepTyped, typedNow, wouldLose } from '../lib/keptTyped';
  import { EVERY_MS, GAP_MS, fetchWorker, look, reloadPage } from '../lib/update';

  let { app, lang }: { app: App; lang: Lang } = $props();

  const texts = $derived(
    lang === 'de'
      ? {
          there: 'Eine neue Version der App ist da.',
          lose: 'Hier steht etwas, das noch nicht gesendet ist und beim Aktualisieren verloren geht.',
          reload: 'Aktualisieren',
          anyway: 'Trotzdem aktualisieren',
          later: 'Später',
        }
      : {
          there: 'A new version of the app is there.',
          lose: 'Something here is not sent yet and would be lost by the update.',
          reload: 'Update',
          anyway: 'Update anyway',
          later: 'Later',
        },
  );

  let newer = $state(false);
  let later = $state(false);
  let losing = $state(false);
  let reloading = $state(false);
  const shown = $derived(newer && !later);

  let lookedAt = -GAP_MS;
  let looking = false;

  /** Without the hub nothing is asked: a failed look is no news. */
  async function check(gap = GAP_MS): Promise<void> {
    if (newer || looking || app.connection !== 'live' || document.visibilityState !== 'visible') return;
    if (performance.now() - lookedAt < gap) return;
    looking = true;
    const other = await look();
    looking = false;
    if (other === null) return;
    lookedAt = performance.now();
    newer = other;
    if (other) fetchWorker();
  }

  // The hub answers (again): after its restart it may serve a newer page. The return to the front reads again too.
  $effect(() => {
    if (app.connection === 'live') void check();
  });

  $effect(() => {
    const timer = setInterval(() => void check(), EVERY_MS);
    return () => clearInterval(timer);
  });

  function visible(): void {
    if (document.visibilityState !== 'visible') return;
    later = false;
    void check();
  }

  // A screen that could not be loaded: the hub may not have its file any more. Said at once, also after "Later".
  $effect(() => {
    const failed = (): void => {
      later = false;
      void check(0);
    };
    window.addEventListener('vite:preloadError', failed);
    return () => window.removeEventListener('vite:preloadError', failed);
  });

  const typedInto = new Set<HTMLInputElement | HTMLTextAreaElement>();
  function typed(event: Event): void {
    for (const gone of typedInto) if (!gone.isConnected) typedInto.delete(gone);
    const field = event.target;
    if (field instanceof HTMLTextAreaElement || (field instanceof HTMLInputElement && !['search', 'checkbox', 'radio', 'file'].includes(field.type))) {
      typedInto.add(field);
    }
    losing = false;
  }

  async function reload(): Promise<void> {
    const kept = typedNow();
    const taken = keepTyped(kept);
    const texts = taken ? Object.values(kept).flatMap((form) => Object.values(form).map(String)) : [];
    const lost = document.querySelector('.recording') !== null || wouldLose(typedInto, [...texts, app.form.title, app.form.context]);
    if (lost && !losing) {
      losing = true;
      return;
    }
    reloading = true;
    await app.keepForm();
    await reloadPage();
  }
</script>

<svelte:document onvisibilitychange={visible} oninput={typed} />

<!-- The live region is there before its text, so that a screen reader says it. -->
<div class="update" class:shown role="status" data-testid="update">
  {#if shown}
    <p>{losing ? texts.lose : texts.there}</p>
    <div>
      <button class="primary" onclick={() => void reload()} disabled={reloading} data-testid="update-reload">{losing ? texts.anyway : texts.reload}</button>
      <button onclick={() => (later = true)} disabled={reloading} data-testid="update-later">{texts.later}</button>
    </div>
  {/if}
</div>

<style>
  .update.shown {
    position: fixed;
    inset: auto max(8px, env(safe-area-inset-right)) calc(76px + env(safe-area-inset-bottom)) max(8px, env(safe-area-inset-left));
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px 12px;
    padding: 10px 12px;
    max-height: 60vh;
    overflow: auto;
    border: 1px solid var(--accent);
    border-radius: 10px;
    background: var(--surface);
  }
  p {
    margin: 0;
    flex: 1 1 12rem;
  }
  div div {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
</style>
