// A vault out of a repository on GitHub, read by the app itself, without a PC (MOB-06). What signs in to GitHub, keeps
// the copy and answers the routes of the hub is a part the shell brings beside this page (`vault/vault.js`, built in
// tasks-desktop, ui/src/web/phone.ts: it holds the engine). This page knows it by the shape below only, and loads it at
// run time: an app without the part, or with one of another version, offers nothing of this way.
//
// Read only for now: the part says the level "read" and refuses every write.

import type { RepoActions, RepoInfo, RepoToken } from 'appkit-ui/repo';
import { HubSource } from './hubSource';
import type { LocalState, LocalWay } from './localWay';
import type { Shell } from './shellBridge';

/** The version of the shape; a part that says another one is not used. */
const VERSION = 1;

export interface Found {
  /** What can be loaded; areas the repository keeps closed are only counted. */
  areas: Array<{ name: string; files: number }>;
  closed: number;
  /** Who releases an area: the `areas.json` of the repository, or the person. */
  by: 'file' | 'person';
}

export interface PhoneVault {
  /** GitHub's prefilled page for a token that can only read. */
  readonly templateUrl: string;
  info(): Promise<(RepoInfo & { areas: string[] }) | null>;
  viewer(): Promise<RepoToken | null>;
  saveToken(token: string): Promise<RepoToken>;
  github: RepoActions['github'];
  look(repo: string, branch: string): Promise<Found>;
  load(repo: string, branch: string, areas: readonly string[]): Promise<void>;
  pull(): Promise<{ taken: string[]; conflicts: string[] }>;
  /** Delete the copy and the token. */
  forget(): Promise<void>;
  /** The routes of the hub over what is loaded. */
  fetch: typeof fetch;
}

interface Part {
  PHONE_VAULT_VERSION?: unknown;
  openPhoneVault?: (host: { tokens: { load(): Promise<string | null>; save(token: string): Promise<void>; forget(): Promise<void> } }) => PhoneVault;
}

const partOfShell = (): Promise<Part> => import(/* @vite-ignore */ new URL('vault/vault.js', document.baseURI).href) as Promise<Part>;

/** The part of this shell; `null` when it brings none (an older app) or one this page does not know. */
export async function openPhoneVault(shell: Shell, load: () => Promise<Part> = partOfShell): Promise<PhoneVault | null> {
  try {
    const part = await load();
    if (part.PHONE_VAULT_VERSION !== VERSION || !part.openPhoneVault) return null;
    return part.openPhoneVault({ tokens: { load: () => shell.githubToken(), save: (token) => shell.saveGithubToken(token), forget: () => shell.forgetGithubToken() } });
  } catch {
    return null;
  }
}

/** The way "repository on the phone" over the part. Its card shows the part's own view instead of a button that sets it up. */
export class GithubWay implements LocalWay {
  constructor(
    readonly vault: PhoneVault,
    /** Starts the page over: with another vault, nothing read before stays in memory, and the storage is its own. */
    readonly restart: () => void,
  ) {}

  async current(): Promise<LocalState | null> {
    const info = await this.vault.info();
    return info === null ? null : { origin: 'github', at: new Date(info.readAt ?? 0).toISOString(), changes: 0 };
  }

  setUp(): Promise<LocalState | null> {
    return this.current();
  }

  send(): Promise<LocalState> {
    return Promise.reject(new Error('read only'));
  }

  online(): boolean {
    return false;
  }

  forget(): Promise<void> {
    return this.vault.forget();
  }
}

/**
 * The answers of the part as the hub's. It has no network between, so there is no time limit (the first read starts the
 * engine, which takes a while on a phone), and what goes wrong in it is an answer with its words: it is not "offline".
 */
export function vaultFetch(vault: PhoneVault): typeof fetch {
  return async (input, init) => {
    try {
      return await vault.fetch(input, { ...init, signal: null });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return new Response(JSON.stringify({ error: { code: 'vault_failed', message } }), { status: 500, headers: { 'Content-Type': 'application/json' } });
    }
  };
}

/** The vault on the phone as the source of the page: the hub's routes, and no session to end. */
export class VaultSource extends HubSource {
  constructor(vault: PhoneVault) {
    super(vaultFetch(vault), '');
  }

  override signOut(): Promise<void> {
    return Promise.resolve();
  }
}
