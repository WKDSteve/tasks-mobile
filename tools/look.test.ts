// The colours of the areas (src/look.css) over the palette: every pair that is drawn can be read in both themes.
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const look = readFileSync('src/look.css', 'utf8');
const palette = readFileSync('src/palette.css', 'utf8');
const kit = readFileSync('node_modules/appkit-ui/src/tokens-core.css', 'utf8');

type Rgb = [number, number, number];
const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;

/** The value of a token for light (0) and dark (1), from the last file that sets it. */
function token(name: string, theme: 0 | 1): Rgb {
  for (const css of [look, palette, kit]) {
    const m = css.match(new RegExp(`--${name}: light-dark\\((#[0-9a-f]{6}), (#[0-9a-f]{6})\\)`));
    if (m) return rgb(m[theme + 1]!);
  }
  throw new Error(`no token --${name}`);
}

/** How much of the colour a soft tone holds, in percent. */
function share(name: 'tone-soft' | 'tone-faint', theme: 0 | 1): number {
  const line = look.split('\n').find((l) => l.includes(`--${name}: light-dark(`));
  return Number([...(line ?? '').matchAll(/ (\d+)%/g)][theme]?.[1]);
}

const mix = (a: Rgb, b: Rgb, percent: number): Rgb => a.map((v, i) => (v * percent + b[i]! * (100 - percent)) / 100) as Rgb;

function contrast(a: Rgb, b: Rgb): number {
  const light = (c: Rgb): number => {
    const [r, g, bl] = c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)) as Rgb;
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [light(a), light(b)].sort((m, n) => n - m) as [number, number];
  return (x + 0.05) / (y + 0.05);
}

const TONES = ['tone-start', 'tone-tasks', 'tone-lists', 'tone-office', 'tone-learn', 'muted'];

describe.each([
  ['light', 0],
  ['dark', 1],
] as const)('the colours of the areas, %s', (_, theme) => {
  const surface = token('surface', theme);

  it.each(TONES)('%s can be read on its soft grounds, and words can be read on it', (name) => {
    const tone = token(name, theme);
    const soft = mix(tone, surface, share('tone-soft', theme));
    const faint = mix(tone, surface, share('tone-faint', theme));
    for (const ground of [surface, soft, faint]) {
      expect(contrast(tone, ground)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(token('muted', theme), ground)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(token('text', theme), ground)).toBeGreaterThanOrEqual(7);
    }
    expect(contrast(token('tone-on', theme), tone)).toBeGreaterThanOrEqual(4.5);
  });

  it('a button that cannot be taken back can be read', () => {
    const bad = token('bad', theme);
    expect(contrast(bad, mix(bad, surface, share('tone-soft', theme)))).toBeGreaterThanOrEqual(4.5);
  });

  it('no two areas have the same colour', () => {
    expect(new Set(TONES.map((name) => token(name, theme).join())).size).toBe(TONES.length);
  });
});

// The corners of the look stand in look.css alone: a view names one, it does not set a number of its own.
describe('corners', () => {
  const views = ['src/App.svelte', ...readdirSync('src/views').map((name) => `src/views/${name}`)];
  it.each(views.filter((file) => file.endsWith('.svelte')))('%s takes every corner from a token', (file) => {
    const own = [...readFileSync(file, 'utf8').matchAll(/border-radius:\s*([^;]+);/g)].map((m) => m[1]!).filter((value) => /[1-9]\d*px/.test(value));
    expect(own).toEqual([]);
  });
});
