import { describe, expect, it } from 'vitest';
import { preloadViews } from './preload';

describe('preloadViews', () => {
  it('loads nothing before the page is at rest, then every loader in turn', async () => {
    const seen: string[] = [];
    let rest: () => void = () => {};
    preloadViews(
      [
        async () => void seen.push('a'),
        async () => void seen.push('b'),
      ],
      (run) => (rest = run),
    );
    expect(seen).toEqual([]);
    rest();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(seen).toEqual(['a', 'b']);
  });

  it('goes on after a loader that fails, and says nothing', async () => {
    const seen: string[] = [];
    preloadViews(
      [
        () => Promise.reject(new Error('offline')),
        async () => void seen.push('after'),
      ],
      (run) => run(),
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(seen).toEqual(['after']);
  });
});
