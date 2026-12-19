import {describe, expect, it} from 'vitest';
import {shortModeLabel} from './modelabel';

describe('shortModeLabel', () => {
  it('keeps a one-word name as is', () => {
    expect(shortModeLabel('Corporate')).toBe('Corporate');
  });

  it('cuts a longer name after the first word and adds an ellipsis', () => {
    expect(shortModeLabel('Youth slang')).toBe('Youth…');
    expect(shortModeLabel('Friendly to a colleague')).toBe('Friendly…');
  });

  it('ignores extra whitespace around and between words', () => {
    expect(shortModeLabel('  Casual  ')).toBe('Casual');
    expect(shortModeLabel('  Youth \t slang ')).toBe('Youth…');
  });
});
