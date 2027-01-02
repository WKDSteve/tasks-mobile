// What `main.ts` takes instead of the browser's parts in the build `--mode shell`: the source, the device and the
// pairing link over the bridge to the shell. Loaded by that build only.

import type { DeviceAccess } from './app.svelte';
import { chooseLang } from './i18n';
import { GithubWay, openPhoneVault, VaultSource, type PhoneVault } from './phoneVault';
import { Shell, tauriInvoke } from './shellBridge';
import { pairingLinkOf, shellDevice } from './shellDevice';
import { Hubs, type Elsewhere, type Prefs } from './shellHubs';
import { ShellSource } from './shellSource';
import { shellText } from './shellTexts';
import type { DataSource } from './source';

export interface ShellWiring {
  source: DataSource;
  device: DeviceAccess;
  linkOf(text: string): string | null;
  scan(): Promise<string | null>;
  paste(): Promise<string | null>;
  /** The way to a vault out of a repository on GitHub, where this app has it and is not paired. */
  localWay?: GithubWay;
  /** Added to the names of the databases: each hub has its own. */
  suffix: string;
  hubs: Hubs;
  /** The writes that wait for another hub, asked once at the start. */
  elsewhere: Elsewhere[];
}

/** Outside the app (no bridge) the page says so in `target` and `null` is returned: it does not start. */
export async function wireShell(
  target: HTMLElement | null,
  prefs: Prefs,
  factory: IDBFactory | undefined,
  win: unknown = globalThis,
  reload: () => void = () => window.location.reload(),
  open: (shell: Shell) => Promise<PhoneVault | null> = openPhoneVault,
): Promise<ShellWiring | null> {
  const invoke = tauriInvoke(win);
  if (invoke === null) {
    if (target) target.textContent = shellText(chooseLang(navigator.languages), 'outside');
    return null;
  }
  const shell = new Shell(invoke);
  // Which data to open: the paired hub's. A shell that cannot say leaves the one opened last.
  const state = await shell.state().catch(() => null);
  // Without a PC the vault may come from GitHub. A paired phone reads from its PC and never loads that part.
  const vault = state !== null && !state.paired ? await open(shell) : null;
  const loaded = vault !== null && (await vault.info().catch(() => null)) !== null;
  const hubs = new Hubs(prefs, factory, loaded);
  hubs.select(state?.hub ?? null);
  const device = shellDevice(shell, hubs, reload);
  let fromGithub = loaded;
  return {
    source: loaded ? new VaultSource(vault) : new ShellSource(shell),
    // The vault on the phone needs no login; once it is deleted, the phone is one that was never paired.
    device: loaded
      ? {
          ...device,
          login: async () => (fromGithub ? { kind: 'session', token: '' } : { kind: 'unpaired' }),
          forget: async () => {
            fromGithub = false;
            await device.forget();
          },
          canConfirm: async () => false,
        }
      : device,
    ...(vault ? { localWay: new GithubWay(vault, reload) } : {}),
    linkOf: pairingLinkOf,
    scan: () => shell.scan(),
    paste: () => shell.clipboard(),
    suffix: hubs.suffix,
    hubs,
    elsewhere: await hubs.waitingElsewhere().catch(() => []),
  };
}
