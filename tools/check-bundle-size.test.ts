import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BUDGET, judge, measure } from './check-bundle-size.mjs';

describe('the size budget of the start', () => {
  it('passes at the budget and fails one byte over it, raw or gzip', () => {
    expect(judge([{ path: 'a.js', raw: BUDGET.rawBytes, gzip: BUDGET.gzipBytes }]).ok).toBe(true);
    expect(judge([{ path: 'a.js', raw: BUDGET.rawBytes + 1, gzip: 1 }]).ok).toBe(false);
    expect(judge([{ path: 'a.js', raw: 1, gzip: BUDGET.gzipBytes + 1 }]).ok).toBe(false);
  });

  it('adds the files up', () => {
    expect(judge([{ path: 'a', raw: 3, gzip: 1 }, { path: 'b', raw: 4, gzip: 2 }], { rawBytes: 7, gzipBytes: 3 })).toEqual({ raw: 7, gzip: 3, ok: true });
  });

  it('counts what index.html loads and its static imports, never a part loaded later by import()', () => {
    const dir = mkdtempSync(join(tmpdir(), 'bundle-size-'));
    try {
      mkdirSync(join(dir, 'assets'));
      writeFileSync(
        join(dir, 'index.html'),
        '<script type="module" crossorigin src="./assets/index-1.js"></script><link rel="modulepreload" href="./assets/shared-2.js"><link rel="stylesheet" href="./assets/index-3.css"><link rel="icon" href="./icons/x.svg">',
      );
      writeFileSync(join(dir, 'assets', 'index-1.js'), 'import{a as $b}from"./shared-2.js";import"./side-4.js";const v=()=>import("./Later-5.js");');
      writeFileSync(join(dir, 'assets', 'shared-2.js'), 'export const a=1;');
      writeFileSync(join(dir, 'assets', 'side-4.js'), 'console.log(1);');
      writeFileSync(join(dir, 'assets', 'Later-5.js'), 'import"./later-only-6.js";');
      writeFileSync(join(dir, 'assets', 'later-only-6.js'), '');
      writeFileSync(join(dir, 'assets', 'index-3.css'), 'a{}');
      writeFileSync(join(dir, 'assets', 'Later-5.css'), 'b{}');
      writeFileSync(join(dir, 'sw.js'), 'self;');
      const names = measure(dir).map((f) => f.path.replaceAll('\\', '/')).sort();
      expect(names).toEqual(['assets/index-1.js', 'assets/index-3.css', 'assets/shared-2.js', 'assets/side-4.js', 'index.html', 'sw.js']);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
