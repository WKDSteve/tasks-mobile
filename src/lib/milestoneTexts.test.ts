import { describe, expect, it } from 'vitest';
import { MILESTONE_TEXTS, milestoneTranslator } from './milestoneTexts';

describe('the texts of a milestone', () => {
  it('has the same keys in both languages, none empty', () => {
    expect(Object.keys(MILESTONE_TEXTS.de).sort()).toEqual(Object.keys(MILESTONE_TEXTS.en).sort());
    for (const lang of ['de', 'en'] as const) for (const text of Object.values(MILESTONE_TEXTS[lang])) expect(text.trim()).not.toBe('');
  });

  it('fills the parameters', () => {
    expect(milestoneTranslator('de')('members', { done: 2, total: 3 })).toBe('2 von 3 Bestandteilen fertig');
  });
});
