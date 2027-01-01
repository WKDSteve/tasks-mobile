<script lang="ts">
  // "A new version is there", with a button that reloads: what is typed is kept over the reload (keptTyped.ts, the draft
  // of the new task), and when something would be lost it says so first. The page reloads by itself only where the
  // person chose it (autoUpdate.ts), and then only when it is opened or left and nothing is going on.
  import { untrack } from 'svelte';
  import type { App } from '../lib/app.svelte';
  import { atRest, hintDue, hintSeen, isAuto, justTaken, mayTry } from '../lib/autoUpdate';
  import type { Lang } from '../lib/i18n';
  import { keepTyped, typedNow, wouldLose } from '../lib/keptTyped';
  import { EVERY_MS, GAP_MS, fetchWorker, look, reloadPage, runningFiles } from '../lib/update';

  let { app, lang }: { app: App; lang: Lang } = $props();

  const texts = $derived(
    lang === 'de'
      ? {
          there: 'Eine neue Version der App ist da.',
          lose: 'Hier steht etwas, das noch nicht gesendet ist und beim Aktualisieren verloren geht.',
          reload: 'Aktualisieren',
          anyway: 'Trotzdem aktualisieren',
          later: 'Später',
          hint: 'Die App kann das von selbst: im Menü unter „Optionen und Gerät“, „Aktualisieren“.',
          taken: 'Die App hat sich aktualisiert.',
          ok: 'OK',
        }
      : {
          there: 'A new version of the app is there.',
          lose: 'Something here is not sent yet and would be lost by the update.',
          reload: 'Update',
          anyway: 'Update anyway',
          later: 'Later',
          hint: 'The app can do this by itself: in the menu under Options and device, Updates.',
          taken: 'The app has updated itself.',
          ok: 'OK',
        },
  );

  /** The built files of the newer page; '': there is none. */
  let newer = $state('');
  let later = $state(false);
  let losing = $state(false);
  let reloading = $state(false);
  let hint = $state(hintDue());
  let taken = $state(justTaken(runningFiles()));
  const shown = $derived(newer !== '' && !later);

  // A touch or a key since the page was opened, left or came to the front: the person is at work here.
  let touched = false;

  /** Nobody is at work here and nothing would be lost. */
  function calm(): boolean {
    const going = document.querySelector('.recording, dialog[open]') !== null || [...typedInto].some((f) => f.isConnected && f.value.trim() !== '');
    return !touched && atRest(app, typedNow(), going);
  }

  /** Takes the newer page without a tap where that was chosen and nothing is in the way; else the bar stays. */
  async function byItself(): Promise<void> {
    if (!newer || reloading || !isAuto() || app.connection !== 'live' || !calm() || !mayTry(newer)) return;
    reloading = true;
    await reloadPage(calm);
    reloading = false;
  }

  let lookedAt = -GAP_MS;
  let looking = false;
  /** A screen could not be loaded and no look has answered since: the next one does not wait for the gap. */
  let missing = false;

  /** Without the hub nothing is asked: a failed look is no news. */
  async function check(): Promise<void> {
    if (newer || looking || app.connection !== 'live' || document.visibilityState !== 'visible') return;
    if (!missing && performance.now() - lookedAt < GAP_MS) return;
    looking = true;
    const other = await look();
    looking = false;
    if (other === null) return;
    missing = false;
    lookedAt = performance.now();
    newer = other;
    if (!other) return;
    fetchWorker();
    await byItself();
  }

  /** What was found before (also while the page still asked whether the hub answers) is taken now, where that was chosen. */
  function takeOrLook(): void {
    void (newer ? byItself() : check());
  }

  // The hub answers (again): after its restart it may serve a newer page. The return to the front reads again too.
  $effect(() => {
    if (app.connection === 'live') untrack(takeOrLook);
  });

  $effect(() => {
    const timer = setInterval(() => void check(), EVERY_MS);
    return () => clearInterval(timer);
  });

  function visible(): void {
    touched = false;
    if (document.visibilityState !== 'visible') {
      void byItself();
      return;
    }
    later = false;
    takeOrLook();
  }

  // A screen that could not be loaded: the hub may not have its file any more. Said at once, also after "Later".
  $effect(() => {
    const failed = (): void => {
      later = false;
      missing = true;
      void check();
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

  function answered(): void {
    hintSeen();
    hint = false;
  }

  async function reload(): Promise<void> {
    answered();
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

<svelte:document onvisibilitychange={visible} oninput={typed} onpointerdown={() => (touched = true)} onkeydown={() => (touched = true)} />

<!-- The live region is there before its text, so that a screen reader says it. -->
<div class="update" class:shown={shown || taken} role="status" data-testid="update">
  {#if shown}
    <p>{losing ? texts.lose : texts.there}{#if hint && !losing}{' '}<span data-testid="update-hint">{texts.hint}</span>{/if}</p>
    <div>
      <button class="primary" onclick={() => void reload()} disabled={reloading} data-testid="update-reload">{losing ? texts.anyway : texts.reload}</button>
      <button onclick={() => { answered(); later = true; }} disabled={reloading} data-testid="update-later">{texts.later}</button>
    </div>
  {:else if taken}
    <p data-testid="update-taken">{texts.taken}</p>
    <div><button onclick={() => (taken = false)}>{texts.ok}</button></div>
  {/if}
</div>

<style>
  .update.shown {
    position: fixed;
    inset: auto max(8px, env(safe-area-inset-right)) calc(128px + env(safe-area-inset-bottom)) max(8px, env(safe-area-inset-left));
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px 12px;
    padding: 10px 12px;
    max-height: 60vh;
    overflow: auto;
    border: 1px solid var(--accent);
    border-radius: var(--radius);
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
