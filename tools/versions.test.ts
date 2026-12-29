import { readFileSync } from 'node:fs';
import { coreTexts } from 'appkit-ui/i18n';
import { versionsGroups, versionsLabels } from 'appkit-ui/versions';
import { describe, expect, it } from 'vitest';
import { buildInfo } from '../src/lib/buildInfo';
import { systemOf, versionsOf } from '../src/lib/versions';
import { versionsTexts, wordOf } from '../src/lib/versionsTexts';

const files = { packageJson: readFileSync('package.json', 'utf8'), pnpmLock: readFileSync('pnpm-lock.yaml', 'utf8') };
const COMMIT = '0123456789abcdef0123456789abcdef01234567';

describe('what a build knows of itself', () => {
  it('reads the kit out of the real lock files', () => {
    const { kit } = buildInfo({}, files);
    expect(files.packageJson).toContain(`appkit#${kit.version}&path:ui-kit`);
    expect(kit.commit).toMatch(/^[0-9a-f]{40}$/);
  });

  it('takes a commit and its date only in their form, and no date without the commit', () => {
    const of = (env: Record<string, string>) => {
      const { commit, date } = buildInfo(env, files);
      return [commit, date];
    };
    const date = '2026-12-29T01:02:03Z';
    expect(of({ APP_COMMIT: COMMIT, APP_DATE: date })).toEqual([COMMIT, date]);
    expect(of({ APP_COMMIT: `${COMMIT}\n`, APP_DATE: 'today' })).toEqual([COMMIT, null]);
    expect(of({ APP_COMMIT: 'main', APP_DATE: date })).toEqual([null, null]);
    expect(of({})).toEqual([null, null]);
  });
});

describe('the window "Versions"', () => {
  const rows = (commit: string | undefined, lang: 'de' | 'en') =>
    versionsGroups(versionsOf('0.4.0', buildInfo({ APP_COMMIT: commit }, files), 'Android'), versionsLabels((key) => wordOf(lang, key)))
      .flatMap((g) => g.rows.map((r) => ({ at: `${g.key}.${r.key}`, value: r.value, href: r.href })));

  it('names the page, its commit with a link, the kit and the phone, in both languages without a bare key', () => {
    for (const lang of ['de', 'en'] as const) {
      const all = rows(COMMIT, lang);
      expect(all.find((r) => r.at === 'app.version')?.value).toBe('0.4.0');
      expect(all.find((r) => r.at === 'app.commit')?.href).toBe(`https://github.com/WKDSteve/tasks-mobile/commit/${COMMIT}`);
      expect(all.find((r) => r.at === 'parts.part-0')?.value).toMatch(/^v\d+\.\d+\.\d+ \([0-9a-f]{7,}\)$/);
      expect(all.find((r) => r.at === 'env.system')?.value).toBe('Android');
      expect(all.filter((r) => r.value.startsWith('kit.'))).toEqual([]);
    }
  });

  it('has the words of the kit, but for the day, which is the one of the commit', () => {
    for (const lang of ['de', 'en'] as const) {
      const kit = Object.entries(coreTexts[lang]).filter(([key]) => key.startsWith('kit.versions.') && key !== 'kit.versions.date');
      expect(kit.length).toBeGreaterThan(20);
      expect(kit.map(([key]) => [key, wordOf(lang, key)])).toEqual(kit);
    }
  });

  it('calls a build that names no commit a local one, and takes no version of nobody', () => {
    expect(rows(undefined, 'en').find((r) => r.at === 'app.release')?.value).toBe(versionsTexts.en.local_build);
    expect(versionsOf('0.0.0', buildInfo({}, files), null).app.version).toBeNull();
  });

  it('takes the system only from a browser that names it', () => {
    expect(systemOf({ userAgentData: { platform: 'Android' } })).toBe('Android');
    expect(systemOf({ userAgentData: { platform: '' } })).toBeNull();
    expect(systemOf({ userAgent: 'Mozilla/5.0 (Android 16)' })).toBeNull();
  });
});
