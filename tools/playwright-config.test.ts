import { describe, expect, it } from 'vitest';
import config, { WEB_SERVER_TIMEOUT_MS } from '../playwright.config';

describe('playwright.config', () => {
  it('waits for the test server longer than its slowest measured start on a loaded machine (over 20 s)', () => {
    // One server per build under test (the fake page, the page of the Tauri shell).
    const servers = [config.webServer ?? []].flat();
    expect(servers).toHaveLength(2);
    for (const server of servers) expect(server.timeout).toBe(WEB_SERVER_TIMEOUT_MS);
    expect(WEB_SERVER_TIMEOUT_MS).toBeGreaterThanOrEqual(60_000);
  });
});
