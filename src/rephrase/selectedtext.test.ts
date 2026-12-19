import {describe, expect, it} from 'vitest';
import {SelectedText} from './selectedtext';

describe('SelectedText', () => {
  it('keeps the padding of the selection around the result', () => {
    const text = new SelectedText('  Hello world\n');
    expect(text.core).toBe('Hello world');
    expect(text.wrap('Hi there')).toBe('  Hi there\n');
    expect(text.wrap('\n Hi there \n')).toBe('  Hi there\n'); // the result's own padding is dropped
  });

  it('no padding → the plain result', () => {
    expect(new SelectedText('abc').wrap('xyz')).toBe('xyz');
  });

  it('counts characters, not UTF-16 units', () => {
    const emoji = '😀'.repeat(5);
    expect(new SelectedText(emoji).exceeds(5)).toBe(false);
    expect(new SelectedText(emoji).exceeds(4)).toBe(true);
  });
});
