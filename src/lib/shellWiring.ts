// What `main.ts` takes instead of the browser's parts in the build `--mode shell`: the source, the device and the
// pairing link over the bridge to the shell. Loaded by that build only.

import type { DeviceAccess } from './app.svelte';
import { chooseLang } from './i18n';
import { Shell, tauriInvoke } from './shellBridge';
import { pairingLinkOf, shellDevice } from './shellDevice';
import { ShellSource } from './shellSource';
import { shellText } from './shellTexts';
import type { DataSource } from './source';

export interface ShellWiring {
  source: DataSource;
  device: DeviceAccess;
  linkOf(text: string): string | null;
  scan(): Promise<string | null>;
}

/** Outside the app (no bridge) the page says so in `target` and `null` is returned: it does not start. */
export function wireShell(target: HTMLElement | null, win: unknown = globalThis): ShellWiring | null {
  const invoke = tauriInvoke(win);
  if (invoke === null) {
    if (target) target.textContent = shellText(chooseLang(navigator.languages), 'outside');
    return null;
  }
  const shell = new Shell(invoke);
  return {
    source: new ShellSource(shell),
    device: shellDevice(shell),
    linkOf: pairingLinkOf,
    scan: () => shell.scan(),
  };
}
