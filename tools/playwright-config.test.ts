import { describe, expect, it } from 'vitest';
import config, { WEB_SERVER_TIMEOUT_MS } from '../playwright.config';

describe('playwright.config', () => {
  it('waits for the test server longer than its slowest measured start on a loaded machine (over 20 s)', () => {
    const server = config.webServer;
    expect(server && !Array.isArray(server) ? server.timeout : undefined).toBe(WEB_SERVER_TIMEOUT_MS);
    expect(WEB_SERVER_TIMEOUT_MS).toBeGreaterThanOrEqual(60_000);
  });
});
