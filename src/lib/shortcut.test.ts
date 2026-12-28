import { describe, expect, it } from 'vitest';
import { SHORTCUTS, shortcutFromAddress } from './shortcut';

describe('the shortcuts of the app icon', () => {
  it('takes only a name it knows out of the address', () => {
    expect(SHORTCUTS.map((s) => shortcutFromAddress(`?go=${s}`))).toEqual([...SHORTCUTS]);
    for (const search of ['', '?go=', '?go=queue', '?go=toString', '?new']) expect(shortcutFromAddress(search), search).toBeNull();
  });
});
