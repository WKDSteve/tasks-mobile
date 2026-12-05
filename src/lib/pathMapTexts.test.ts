import { describe, expect, it } from 'vitest';
import { MAP_TEXTS, mapTranslator } from './pathMapTexts';

describe('the texts of the competence map', () => {
  it('has the same keys in both languages, none empty', () => {
    expect(Object.keys(MAP_TEXTS.de).sort()).toEqual(Object.keys(MAP_TEXTS.en).sort());
    for (const lang of ['de', 'en'] as const) for (const text of Object.values(MAP_TEXTS[lang])) expect(text.trim()).not.toBe('');
  });

  it('fills the parameters', () => {
    expect(mapTranslator('en')('waiting_on', { names: 'C' })).toBe('waiting on C');
    expect(mapTranslator('de')('stage.doing')).toBe('läuft');
  });
});
