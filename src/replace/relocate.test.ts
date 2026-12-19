import {describe, expect, it} from 'vitest';
import {relocate} from './relocate';

// The region is "cd" = [2, 4) of "abcdef".
const region = (after: string) => {
  const [start, end] = relocate('abcdef', after, 2, 4);
  return after.slice(start, end);
};

describe('relocate', () => {
  it('no edit: the region stays', () => {
    expect(relocate('abcdef', 'abcdef', 2, 4)).toEqual([2, 4]);
  });

  it('an edit before the region shifts it, one after it leaves it alone', () => {
    expect(relocate('abcdef', 'XXabcdef', 2, 4)).toEqual([4, 6]);
    expect(relocate('abcdef', 'bcdef', 2, 4)).toEqual([1, 3]);
    expect(relocate('abcdef', 'abcdeXXf', 2, 4)).toEqual([2, 4]);
  });

  it('an edit inside the region or touching it becomes part of it', () => {
    expect(region('abcXXdef')).toBe('cXXd');
    expect(region('abXcdef')).toBe('Xcd'); // typed right before it
    expect(region('abcdXef')).toBe('cdX'); // typed right after it
    expect(region('abYYef')).toBe('YY'); // retyped
    expect(region('aZZZf')).toBe('ZZZ'); // an edit across both ends
    expect(region('abef')).toBe(''); // deleted
  });

  it('text typed at the end of the region joins it even when it starts like what follows', () => {
    const [start, end] = relocate('ab cd', 'ab x cd', 0, 2);
    expect('ab x cd'.slice(start, end)).toBe('ab x');
  });
});
