import { readFileSync } from 'node:fs';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vitest/config';
import { buildInfo } from './src/lib/buildInfo.ts';

// Two builds of the same page:
//
// * `vite build` (production): the page the hub serves under its own origin. It speaks to the hub only
//   (`src/lib/hubSource.ts`); the synthetic vault is not in the bundle (`__FAKE__` is false, so the
//   bundler drops the branch, and e2e/bundle.spec.ts checks that).
// * `vite build --mode fake` / `vite --mode fake`: the same page on a synthetic vault in memory, for the
//   browser tests and for working on the page without a hub. Never served to a phone.
// * `vite build --mode shell`: the page that goes into the Tauri shell (`dist-shell/`). Every request and the
//   pairing go over the bridge to the shell; no service worker, manifest or push, and nothing from `public/`.
//
// Nothing is inlined: the CSP of the hub allows 'self' only (no data: URL, no inline script or style).
export default defineConfig(({ mode }) => ({
  plugins: [
    svelte(),
    mode === 'shell' && {
      // Nothing of the installable page: the app is installed as an app.
      name: 'shell-page',
      transformIndexHtml: (html: string) => html.replace(/^ *<link rel="(?:manifest|icon|apple-touch-icon)".*\r?\n/gm, ''),
    },
  ],
  publicDir: mode === 'shell' ? false : 'public',
  base: './',
  define: {
    __FAKE__: JSON.stringify(mode === 'fake'),
    __SHELL__: JSON.stringify(mode === 'shell'),
    __VERSION__: JSON.stringify(process.env['npm_package_version'] ?? '0.0.0'),
    __BUILD__: JSON.stringify(
      buildInfo(process.env, { packageJson: readFileSync('package.json', 'utf8'), pnpmLock: readFileSync('pnpm-lock.yaml', 'utf8') }),
    ),
  },
  build: {
    outDir: mode === 'fake' ? 'dist-fake' : mode === 'shell' ? 'dist-shell' : 'dist',
    target: 'es2022',
    assetsInlineLimit: 0,
    modulePreload: { polyfill: false },
    sourcemap: false,
    // A phone loads the page over a tunnel: the budget is checked by tools/check-bundle-size.mjs, this is
    // only the warning of the bundler.
    chunkSizeWarningLimit: 200,
    // The start is one script: a group from the entry takes all it reaches statically (`includeDependenciesRecursively`),
    // so a module the start shares with only some later screens (`zones.ts`, `format.ts`, `dayGrid.ts` with the day of
    // meetings and the task calendar) is not split off into a part of its own, one more request over the tunnel.
    // A screen loaded by `import()` keeps its own modules (e2e/bundle.spec.ts checks the one script).
    rolldownOptions: { output: { codeSplitting: { groups: [{ name: 'index', test: /src[\\/]main\.ts$/ }] } } },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'tools/**/*.test.ts'],
  },
}));
