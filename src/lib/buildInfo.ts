// What a build of the page knows about itself: the commit it was made from (told by who builds it, tasks-desktop's
// tools/build-mobile.py) and the kit it is built with. vite.config.ts puts it into the page as `__BUILD__`. A value that
// is not what it should be is `null`, and the page says "unknown". The date is the one of the commit, never the time of
// the build: the same commit gives the same files, and only other files are "a new version" (update.ts).

export interface BuildInfo {
  commit: string | null;
  /** When the commit was made (ISO 8601, UTC). */
  date: string | null;
  kit: { version: string | null; commit: string | null };
}

const only = (value: string | undefined, shape: RegExp): string | null => {
  const clean = value?.trim() ?? '';
  return shape.test(clean) ? clean : null;
};

/** `env`: `APP_COMMIT` and `APP_DATE`; neither on a developer's machine. */
export function buildInfo(env: Readonly<Record<string, string | undefined>>, files: { packageJson: string; pnpmLock: string }): BuildInfo {
  const tag = /"appkit-ui":\s*"github:WKDSteve\/appkit#(v\d+\.\d+\.\d+[\w.-]*)&path:ui-kit"/.exec(files.packageJson);
  const sha = /appkit-ui@https:\/\/codeload\.github\.com\/WKDSteve\/appkit\/tar\.gz\/([0-9a-f]{40})/.exec(files.pnpmLock);
  const commit = only(env['APP_COMMIT'], /^[0-9a-f]{40}$/);
  return {
    commit,
    date: commit && only(env['APP_DATE'], /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/),
    kit: { version: tag?.[1] ?? null, commit: sha?.[1] ?? null },
  };
}
