// This phone at the hub inside the Tauri shell: the shell keeps the keys, the pairing and the session, so the page only
// asks it. The token the page is given is empty; it never holds one.

import type { DeviceAccess } from './app.svelte';
import { MAX_LINK, type Shell } from './shellBridge';
import type { Hubs } from './shellHubs';

/**
 * A pairing link as typed or scanned: an address of a hub with its code in the fragment. A bare code is no use to the
 * shell (it does not say where the hub is). The shell reads and judges the link; the page only passes on what is one.
 */
export function pairingLinkOf(text: string): string | null {
  const t = text.trim();
  return t.length <= MAX_LINK && /^https?:\/\/[^\s#]+#\S+$/.test(t) ? t : null;
}

/**
 * `reload` starts the page over, for another hub: nothing read from the one before stays in memory, and the storage it
 * opens is the new hub's (`Hubs`).
 */
export function shellDevice(shell: Shell, hubs: Hubs, reload: () => void): DeviceAccess {
  return {
    pair: async (link, name) => {
      const state = await shell.pair(link, name);
      if (hubs.select(state.hub)) {
        reload();
        // The page is being replaced: this one says nothing more.
        await new Promise<never>(() => {});
      }
      return '';
    },
    login: async () => ((await shell.state()).paired ? { kind: 'session', token: '' } : { kind: 'unpaired' }),
    // "Disconnect and delete the data" means every hub's, also when the shell cannot delete its own part.
    forget: async () => {
      await hubs.discardOthers();
      await shell.forget();
    },
    // The shell confirms a start itself (`ShellSource.testingStart`), so the page signs nothing.
    confirm: () => Promise.reject(new Error('confirmed by the shell')),
    canConfirm: async () => (await shell.state()).confirm,
  };
}
