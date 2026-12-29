// What the window "Versions" shows, out of what the build knows (`buildInfo.ts`).

import type { Versions } from 'appkit-ui/versions';
import type { BuildInfo } from './buildInfo';

/** The operating system the browser names, where it does (Chromium); null elsewhere, never a guess from the agent string. */
export function systemOf(nav: object): string | null {
  const platform = (nav as { userAgentData?: { platform?: unknown } }).userAgentData?.platform;
  return typeof platform === 'string' && platform !== '' ? platform : null;
}

/** The page has no engine and no lock file of one: the hub on the PC runs it, and is named beside the panel. */
export function versionsOf(version: string, build: BuildInfo, system: string | null): Versions {
  return {
    app: {
      name: 'tasks-mobile',
      // 0.0.0: no release gave the page a version, its commit is its name
      version: version === '0.0.0' ? null : version,
      commit: build.commit,
      date: build.date,
      channel: null,
      tag: null,
      repo: 'https://github.com/WKDSteve/tasks-mobile',
    },
    parts: [{ name: 'appkit', ...build.kit, repo: 'https://github.com/WKDSteve/appkit' }],
    engines: [],
    env: { variant: 'mobile', os: system, arch: null },
  };
}
