import { describe, expect, it } from 'vitest';
import { chooseLang, DICTIONARIES, reason, translator } from './i18n';

describe('i18n (WEB-24)', () => {
  it('has the same keys in both languages, none empty', () => {
    const de = Object.keys(DICTIONARIES.de).sort();
    const en = Object.keys(DICTIONARIES.en).sort();
    expect(en).toEqual(de);
    for (const dictionary of Object.values(DICTIONARIES)) {
      for (const text of Object.values(dictionary)) expect(text.trim()).not.toBe('');
    }
  });

  it('uses the same holes in both languages', () => {
    const holes = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    for (const key of Object.keys(DICTIONARIES.de) as (keyof typeof DICTIONARIES.de)[]) {
      expect(holes(DICTIONARIES.en[key]), key).toEqual(holes(DICTIONARIES.de[key]));
    }
  });

  it('picks the language of the phone, English otherwise', () => {
    expect(chooseLang(['de-AT', 'en'])).toBe('de');
    expect(chooseLang(['fr'])).toBe('en');
    expect(translator('de')('list.questions', { n: 2 })).toBe('2 offene Fragen');
  });
});

describe('the reason of a refusal', () => {
  const t = translator('en');
  it('takes the words of the hub, else the page words for the code, else the code', () => {
    expect(reason(t, 'the file changed', 'conflict')).toBe('the file changed');
    expect(reason(t, '', 'not_for_devices')).toBe('only on the PC');
    expect(reason(t, '   ', 'level_too_low')).toBe('this device may not do that (change its level on the PC)');
    expect(reason(t, '', 'something_new')).toBe('something_new');
    expect(reason(t, undefined, undefined)).toBe('');
    // a code is not a way into the dictionary: only the code.* words are used
    expect(reason(t, '', 'refused')).toBe('refused');
  });

  it('says which side needs an update when the tasks hub and the testing hub speak no common version', () => {
    expect(reason(t, '', 'testing_app_too_old')).toBe('the testing hub no longer takes this tasks-desktop: update tasks-desktop on the PC');
    expect(reason(t, '', 'testing_hub_too_old')).toBe('the testing hub is too old: update testing-hub on the PC');
    const de = translator('de');
    expect(reason(de, '', 'testing_app_too_old')).toBe('der testing-Hub nimmt dieses tasks-desktop nicht mehr: tasks-desktop am PC aktualisieren');
    expect(reason(de, '', 'testing_hub_too_old')).toBe('der testing-Hub ist zu alt: testing-hub am PC aktualisieren');
    // a refused run names the words of its code, not the code
    expect(t('testing.refused', { code: 'level_too_low', message: 'x' })).toBe('The PC refused the run (x).');
  });
});
