// This phone at the hub inside the Tauri shell: the shell keeps the keys, the pairing and the session, so the page only
// asks it. The token the page is given is empty; it never holds one.

import type { DeviceAccess } from './app.svelte';
import { MAX_LINK, type Shell } from './shellBridge';

/**
 * A pairing link as typed or scanned: an address of a hub with its code in the fragment. A bare code is no use to the
 * shell (it does not say where the hub is). The shell reads and judges the link; the page only passes on what is one.
 */
export function pairingLinkOf(text: string): string | null {
  const t = text.trim();
  return t.length <= MAX_LINK && /^https?:\/\/[^\s#]+#\S+$/.test(t) ? t : null;
}

export function shellDevice(shell: Shell): DeviceAccess {
  return {
    pair: async (link, name) => {
      await shell.pair(link, name);
      return '';
    },
    login: async () => ((await shell.state()).paired ? { kind: 'session', token: '' } : { kind: 'unpaired' }),
    forget: () => shell.forget(),
    // The shell confirms a start itself (`ShellSource.testingStart`), so the page signs nothing.
    confirm: () => Promise.reject(new Error('confirmed by the shell')),
    canConfirm: async () => (await shell.state()).confirm,
  };
}
