import { describe, expect, it } from 'vitest';
import { partForKey, shownPart } from './parts';

const parts = ['text', 'remind', 'files'].map((id) => ({ id, label: id }));

describe('the parts of a view', () => {
  it('keeps the chosen part while it is there, else shows the first', () => {
    expect(shownPart(parts, 'remind')).toBe('remind');
    expect(shownPart(parts, 'questions')).toBe('text');
    expect(shownPart([], 'text')).toBe('');
  });

  it('goes round with the arrows, to the ends with Home and End, and leaves other keys alone', () => {
    expect(partForKey(parts, 'text', 'ArrowRight')).toBe('remind');
    expect(partForKey(parts, 'files', 'ArrowRight')).toBe('text');
    expect(partForKey(parts, 'text', 'ArrowLeft')).toBe('files');
    expect(partForKey(parts, 'remind', 'Home')).toBe('text');
    expect(partForKey(parts, 'text', 'End')).toBe('files');
    expect(partForKey(parts, 'text', 'Tab')).toBeNull();
    expect(partForKey([], '', 'End')).toBeNull();
  });
});
