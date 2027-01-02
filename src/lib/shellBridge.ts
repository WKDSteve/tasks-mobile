// The bridge to the Tauri shell of tasks mobile (the build `--mode shell`). The page reaches only these commands; the
// shell holds the way to the hub, the device keys, the session and the pairing (appkit's mobile basis,
// `appkit-mobile`). Tauri's own `invoke` is taken from the page's global, so the page needs no package of Tauri. The
// command names are those of the shell of testing mobil.

import type { Bridge, BridgeRequest, BridgeResponse } from 'appkit-ui/mobile';

export type Invoke = (cmd: string, args?: Record<string, unknown>) => Promise<unknown>;

/** Tauri's `invoke`, or `null` outside the app (a browser). */
export function tauriInvoke(win: unknown = globalThis): Invoke | null {
  const internals = (win as { __TAURI_INTERNALS__?: { invoke?: Invoke } }).__TAURI_INTERNALS__;
  return typeof internals?.invoke === 'function' ? internals.invoke.bind(internals) : null;
}

/** What the shell knows of the pairing; never a key, a token or the code. */
export interface PhoneState {
  paired: boolean;
  /** This phone can confirm a start (a key behind its lock). */
  confirm: boolean;
  /** The id of the hub it is paired with (no secret): what is kept is kept per hub. `null` when unpaired. */
  hub: string | null;
}

export const HUB_ID = /^[0-9a-f]{32}$/;

/** A refusal of the shell, as a word; anything else is `failed`. */
export class ShellError extends Error {
  constructor(readonly kind: string) {
    super(kind);
  }
}

function kindOf(error: unknown): string {
  const kind = typeof error === 'string' ? error : (error as { kind?: unknown } | null)?.kind;
  return typeof kind === 'string' && /^[a-z_]{1,32}$/.test(kind) ? kind : 'failed';
}

function phoneState(value: unknown): PhoneState {
  const o = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>;
  const hub = o['hub'];
  return { paired: o['paired'] === true, confirm: o['confirm'] === true, hub: typeof hub === 'string' && HUB_ID.test(hub) ? hub : null };
}

/** The longest pairing link, and the longest text of a QR code, that are taken. */
export const MAX_LINK = 512;

/** The commands of the shell, typed and checked. */
export class Shell {
  constructor(private readonly invoke: Invoke) {}

  private async call(cmd: string, args?: Record<string, unknown>): Promise<unknown> {
    try {
      return await this.invoke(cmd, args);
    } catch (error) {
      throw new ShellError(kindOf(error));
    }
  }

  async state(): Promise<PhoneState> {
    return phoneState(await this.call('phone_state'));
  }

  /** The text of a QR code; `null` when the person went back. */
  async scan(): Promise<string | null> {
    const text = await this.call('phone_scan');
    return typeof text === 'string' && text.length <= MAX_LINK ? text : null;
  }

  async pair(link: string, name: string): Promise<PhoneState> {
    return phoneState(await this.call('phone_pair', { request: { link, name } }));
  }

  async forget(): Promise<void> {
    await this.call('phone_forget');
  }

  /** The text of the clipboard (a pairing link to paste); `null` when there is none that fits. */
  async clipboard(): Promise<string | null> {
    const text = await this.call('clipboard_text');
    return typeof text === 'string' && text.length <= MAX_LINK ? text : null;
  }

  /** The token a vault is loaded from GitHub with, kept sealed by the shell; `null` when there is none. */
  async githubToken(): Promise<string | null> {
    const token = await this.call('github_token');
    return typeof token === 'string' ? token : null;
  }

  async saveGithubToken(token: string): Promise<void> {
    await this.call('github_token_save', { token });
  }

  async forgetGithubToken(): Promise<void> {
    await this.call('github_token_forget');
  }

  /** The bridge `appkit-ui/mobile` `ipcFetch` turns into a `fetch`. */
  readonly bridge: Bridge = async (request: BridgeRequest): Promise<BridgeResponse> => {
    try {
      return (await this.invoke('link_fetch', { request })) as BridgeResponse;
    } catch (error) {
      throw { kind: kindOf(error) };
    }
  };

  /** Start something, confirmed on the phone by the shell: the status and the body of the hub's answer. */
  async trigger(path: string, body: string): Promise<{ status: number; body: string }> {
    const r = (await this.call('link_trigger', { request: { path, body } })) as { status?: unknown; body?: unknown } | null;
    const status = r?.status;
    if (typeof status !== 'number' || !Number.isInteger(status) || status < 200 || status > 599) throw new ShellError('answer_lost');
    return { status, body: typeof r?.body === 'string' ? r.body : '' };
  }
}
