import { defineConfig, devices } from '@playwright/test';

// The page built on the synthetic vault (`pnpm build:fake`), served with the hub's CSP (tools/serve.mjs), in the
// system's Chrome (nothing is downloaded) with the screen and touch of a phone. `pnpm e2e` builds first.
const port = Number(process.env['E2E_PORT'] ?? '4317');
/** How long Playwright waits for `tools/serve.mjs` to answer (see `webServer`). */
export const WEB_SERVER_TIMEOUT_MS = 60_000;

export default defineConfig({
  testDir: './e2e',
  testMatch: /.*\.spec\.ts/,
  workers: 1,
  fullyParallel: false,
  timeout: 30_000,
  reporter: 'list',
  use: {
    ...devices['Pixel 7'],
    channel: 'chrome',
    baseURL: `http://127.0.0.1:${port}`,
    locale: 'en-US',
    trace: 'retain-on-failure',
    screenshot: 'off',
    video: 'off',
    // A microphone that plays a tone, granted without a prompt: the voice note is recorded for real.
    permissions: ['microphone'],
    launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
  },
  // The build for the Tauri shell beside it (e2e/shell.spec.ts), under the stricter policy of that build.
  webServer: [{
    command: `node tools/serve.mjs dist-fake ${port}`,
    url: `http://127.0.0.1:${port}/`,
    reuseExistingServer: false,
    // The server answers in under a second on a quiet machine. A run aborted from outside (its starter killed, not
    // its tree) leaves Playwright, its workers and their Chromes running; under them the start of this node took 7.6 s
    // and once more than 20 s (2026-12-06). The wait is for the server, not a test: a long one costs nothing.
    timeout: WEB_SERVER_TIMEOUT_MS,
  }, {
    command: `node tools/serve.mjs dist-shell ${port + 1} shell`,
    url: `http://127.0.0.1:${port + 1}/`,
    reuseExistingServer: false,
    timeout: WEB_SERVER_TIMEOUT_MS,
  }],
});
