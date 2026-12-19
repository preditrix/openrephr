import {describe, expect, it} from 'vitest';
import {History} from './history';

const v = (text: string, source = 'o') => ({ text, source });

describe('History', () => {
  it('starts at the original, which is its own source; nothing to undo or redo', () => {
    const h = new History('o');
    expect(h.current).toEqual(v('o'));
    expect(h.next(-1, 0)).toBeNull();
    expect(h.next(1, 0)).toBeNull();
  });

  it('walks back to the floor and forward to the top', () => {
    const h = new History('o');
    h.push(v('a'));
    h.push(v('b'));
    expect(h.next(1, 0)).toBeNull(); // at the top

    expect(h.next(-1, 0)).toEqual(v('a'));
    h.step(-1);
    expect(h.next(-1, 1)).toBeNull(); // the full window stops at v1
    expect(h.next(-1, 0)).toEqual(v('o'));
    h.step(-1);
    expect(h.current).toEqual(v('o'));
    expect(h.next(-1, 0)).toBeNull();

    h.step(1);
    h.step(1);
    expect(h.current).toEqual(v('b'));
  });

  it('a new version after Undo drops the undone ones', () => {
    const h = new History('o');
    h.push(v('a'));
    h.push(v('b'));
    h.step(-1);
    h.push(v('c'));
    expect(h.current).toEqual(v('c'));
    expect(h.next(1, 0)).toBeNull();
    expect(h.next(-1, 0)).toEqual(v('a'));
  });
});
