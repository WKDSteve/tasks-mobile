import { describe, expect, it, vi } from 'vitest';
import { githubTexts, inWords } from './githubTexts';
import { GithubWay, openPhoneVault, VaultSource, type PhoneVault } from './phoneVault';
import { Shell, type Invoke } from './shellBridge';
import { Hubs } from './shellHubs';
import { wireShell } from './shellWiring';
import { HubRefused } from './source';

const A = 'a'.repeat(32);
const AT = Date.parse('2027-01-02T09:00:00Z');

function part(over: Partial<PhoneVault> = {}): PhoneVault {
  return {
    templateUrl: '',
    info: async () => ({ source: { kind: 'github', repo: 'sample/vault', branch: 'main' }, readAt: AT, conflicts: [], areas: ['garden'] }),
    viewer: async () => null,
    saveToken: async () => ({ login: 'sample', expiresAt: null }),
    github: () => null,
    look: async () => ({ areas: [], closed: 0, by: 'person' }),
    load: async () => {},
    pull: async () => ({ taken: [], conflicts: [] }),
    forget: async () => {},
    fetch: async () => new Response('{}'),
    ...over,
  };
}

const invokeOf = (paired: boolean): Invoke => async (cmd) => {
  if (cmd === 'phone_state') return { paired, confirm: true, hub: paired ? A : null };
  if (cmd === 'phone_forget') return null;
  throw { kind: 'failed' };
};
const wire = (paired: boolean, open: () => Promise<PhoneVault | null>, kept = new Map<string, string>()) =>
  wireShell(null, { get: (k) => kept.get(k) ?? null, set: (k, v) => void kept.set(k, v) }, undefined, { __TAURI_INTERNALS__: { invoke: invokeOf(paired) } }, () => {}, open);

describe('the part of the shell that loads a vault from GitHub', () => {
  it('is used only in the version this page knows; a shell without it offers nothing', async () => {
    const shell = new Shell(async () => null);
    const openPart = () => part();
    expect(await openPhoneVault(shell, async () => ({ PHONE_VAULT_VERSION: 1, openPhoneVault: openPart }))).not.toBeNull();
    expect(await openPhoneVault(shell, async () => ({ PHONE_VAULT_VERSION: 2, openPhoneVault: openPart }))).toBeNull();
    expect(await openPhoneVault(shell, async () => ({}))).toBeNull();
    expect(await openPhoneVault(shell, () => Promise.reject(new Error('404')))).toBeNull();
  });

  it('is not asked for while the phone is paired', async () => {
    const open = vi.fn(async () => part());
    const wired = await wire(true, open);
    expect(open).not.toHaveBeenCalled();
    expect(wired!.localWay).toBeUndefined();
    expect(wired!.suffix).toBe(`@${A}`);
  });

  it('with a vault loaded is the source of the page, in a place of its own; deleted, the phone is not paired', async () => {
    // a PC the phone was paired with before: what waits for it is not opened
    const wired = await wire(false, async () => part(), new Map([['tasks-mobile-hub', A], ['tasks-mobile-hubs', JSON.stringify([A])]]));
    expect(wired!.source).toBeInstanceOf(VaultSource);
    expect(wired!.suffix).toBe('@github');
    expect(await wired!.device.login()).toEqual({ kind: 'session', token: '' });
    expect(await wired!.device.canConfirm()).toBe(false);
    await wired!.device.forget();
    expect(await wired!.device.login()).toEqual({ kind: 'unpaired' });
  });

  it('without a vault loaded leaves the page as it is, and only offers the way', async () => {
    const wired = await wire(false, async () => part({ info: async () => null }));
    expect(wired!.source).not.toBeInstanceOf(VaultSource);
    expect(wired!.localWay).toBeInstanceOf(GithubWay);
    expect(wired!.suffix).toBe('');
  });

  it('says from when the copy is, and has nothing to send', async () => {
    const way = new GithubWay(part(), () => {});
    expect(await way.current()).toEqual({ origin: 'github', at: '2027-01-02T09:00:00.000Z', changes: 0 });
    await expect(way.send()).rejects.toThrow('read only');
  });

  it('a failure of the part is a refusal with its words, not a hub out of reach; no time limit goes to it', async () => {
    const source = new VaultSource(part({ fetch: () => Promise.reject(new Error('no engine')) }));
    await expect(source.hello()).rejects.toMatchObject(new HubRefused(500, 'vault_failed', 'no engine'));
    const seen = vi.fn(async () => new Response('{}', { status: 404 }));
    await new VaultSource(part({ fetch: seen as unknown as typeof fetch })).hello().catch(() => {});
    expect((seen.mock.calls[0] as unknown as [string, RequestInit])[1].signal).toBeNull();
  });

  it('a refusal gets the words of the page, another error keeps its kind for the panel', () => {
    const t = githubTexts('de');
    expect((inWords(t, Object.assign(new Error('x'), { code: 'refused-repo' })) as Error).message).toContain('gehört nicht auf ein Handy');
    const offline = Object.assign(new Error('x'), { kind: 'unreachable' });
    expect(inWords(t, offline)).toBe(offline);
  });
});

describe('the place of a vault from GitHub among the hubs', () => {
  it('makes every hub another one: pairing starts the page over, also with the hub used last', () => {
    const kept = new Map([['tasks-mobile-hub', A], ['tasks-mobile-hubs', JSON.stringify([A])]]);
    const prefs = { get: (k: string) => kept.get(k) ?? null, set: (k: string, v: string) => void kept.set(k, v) };
    expect(new Hubs(prefs, undefined, true).current).toBeNull();
    expect(new Hubs(prefs, undefined, true).select(A)).toBe(true);
    expect(new Hubs(prefs, undefined).select(A)).toBe(false);
  });
});
