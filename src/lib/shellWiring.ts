// What `main.ts` takes instead of the browser's parts in the build `--mode shell`: the source, the device and the
// pairing link over the bridge to the shell. Loaded by that build only.

import type { DeviceAccess } from './app.svelte';
import { chooseLang } from './i18n';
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
): Promise<ShellWiring | null> {
  const invoke = tauriInvoke(win);
  if (invoke === null) {
    if (target) target.textContent = shellText(chooseLang(navigator.languages), 'outside');
    return null;
  }
  const shell = new Shell(invoke);
  const hubs = new Hubs(prefs, factory);
  // Which data to open: the paired hub's. A shell that cannot say leaves the one opened last.
  const state = await shell.state().catch(() => null);
  hubs.select(state?.hub ?? null);
  return {
    source: new ShellSource(shell),
    device: shellDevice(shell, hubs, reload),
    linkOf: pairingLinkOf,
    scan: () => shell.scan(),
    paste: () => shell.clipboard(),
    suffix: hubs.suffix,
    hubs,
    elsewhere: await hubs.waitingElsewhere().catch(() => []),
  };
}
