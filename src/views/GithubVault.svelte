<script lang="ts">
  // Load the vault from a repository on GitHub, and what belongs to it afterwards (get the new state, a new token,
  // disconnect): the storage panel of the kit with its choice of a repository, for an app that only reads, and the
  // choice of the areas before anything is loaded.
  import { kitTexts, lookup } from 'appkit-ui/i18n';
  import { repoPanelLabels, type RepoInfo, type RepoToken } from 'appkit-ui/repo';
  import RepoPanel from 'appkit-ui/RepoPanel.svelte';
  import { onMount } from 'svelte';
  import type { App } from '../lib/app.svelte';
  import { githubTexts, inWords } from '../lib/githubTexts';
  import type { Lang } from '../lib/i18n';
  import { readLocal } from '../lib/localWay';
  import type { Found, GithubWay } from '../lib/phoneVault';
  import AreaChoice from './AreaChoice.svelte';

  let { app, way, lang }: { app: App; way: GithubWay; lang: Lang } = $props();
  const t = $derived(githubTexts(lang));
  // svelte-ignore state_referenced_locally
  const vault = way.vault;
  const labels = $derived(({ ...repoPanelLabels((key) => lookup(kitTexts[lang], key)), title: t('card.title'), setupIntro: t('card.hint') }));

  let info = $state.raw<(RepoInfo & { areas: string[] }) | null>(null);
  let token = $state.raw<RepoToken | null>(null);
  let ready = $state(false);
  let asking = $state.raw<{ found: Found; answer: (areas: string[] | null) => void } | null>(null);

  onMount(async () => {
    info = await vault.info().catch(() => null);
    ready = true;
    try {
      token ??= await vault.viewer();
    } catch {
      // Offline: a token is there, only its name is not known. The setup goes on to the list, which says what is wrong.
      if (info === null) token ??= { login: '', expiresAt: null };
    }
  });

  /** Run an action of the part; what it refuses is said in this page's words. */
  async function said<T>(run: () => Promise<T>): Promise<T> {
    try {
      return await run();
    } catch (error) {
      throw inWords(t, error);
    }
  }

  const choice = (found: Found): Promise<string[] | null> =>
    new Promise((resolve) => {
      asking = {
        found,
        answer: (areas) => {
          asking = null;
          resolve(areas);
        },
      };
    });

  async function load(repo: string, branch: string): Promise<void> {
    const areas = await choice(await vault.look(repo, branch));
    if (areas === null) return;
    await vault.load(repo, branch, areas);
    way.restart();
    // The page is being replaced: this one says nothing more.
    await new Promise<never>(() => {});
  }

  async function pull(): Promise<{ taken: string[]; conflicts: string[] }> {
    try {
      return await vault.pull();
    } finally {
      info = await vault.info();
      // Everything was closed on GitHub: nothing is left to show, so the phone forgets what it read of it.
      if (info === null) {
        await app.forget();
        app.notice = { key: 'error.say', params: { text: t('all-closed') }, tone: 'error' };
      } else {
        await readLocal(app);
        void app.refresh();
      }
    }
  }

  async function forget(): Promise<void> {
    if (info === null) await vault.forget();
    else await app.forget();
    info = null;
    token = null;
  }
</script>

{#if ready}
  <div class="repo" data-testid="github-vault">
    <RepoPanel
      {labels}
      {info}
      {token}
      canSend={false}
      templateUrl={vault.templateUrl}
      actions={{
        saveToken: async (value) => (token = await vault.saveToken(value)),
        github: (signal) => vault.github(signal),
        load: (repo, branch) => said(() => load(repo, branch)),
        pull: () => said(pull),
        commit: () => Promise.reject(new Error('read only')),
        resolve: () => Promise.resolve(),
        forget,
      }}
    />
    {#if info}<p class="muted" data-testid="github-areas">{t('shown', { areas: info.areas.join(', ') })}</p>{/if}
  </div>
{/if}
{#if asking}<AreaChoice found={asking.found} {t} onchoose={asking.answer} />{/if}
