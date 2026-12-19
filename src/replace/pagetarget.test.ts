import {describe, expect, it} from 'vitest';
import {M} from '../core/strings';
import {MemoryPage, MemoryTarget} from '../testing/memory-target';
import {NullTarget} from './nulltarget';

const target = (page: MemoryPage, start: number, end: number) => new MemoryTarget(page, start, end);

describe('PageTarget (template method, via MemoryTarget)', () => {
  it('knows the selected text and replaces it', () => {
    const page = { text: 'Hello world, again' };
    const t = target(page, 0, 11);
    expect(t.original).toBe('Hello world');

    expect(t.replace('Hi')).toEqual({ ok: true });
    expect(page.text).toBe('Hi, again');
  });

  it('later replacements go over our own insertion, and Undo is just replace(original)', () => {
    const page = { text: 'Hello world, again' };
    const t = target(page, 0, 11);

    t.replace('Greetings, dear world');
    t.replace('Hi');
    expect(page.text).toBe('Hi, again');
    t.replace(t.original);
    expect(page.text).toBe('Hello world, again');
  });

  it('refuses when the page text was edited meanwhile and leaves the page alone', () => {
    const page = { text: 'Hello world, again' };
    const t = target(page, 0, 11);
    t.replace('Hi');

    page.text = 'Ho, again'; // the user edited our insertion
    const result = t.replace('Yo');

    expect(result).toEqual({ ok: false, reason: M.textChanged });
    expect(page.text).toBe('Ho, again');
  });

  it('a refusal keeps the region: when the text matches again the next replacement works', () => {
    const page = { text: 'Hello world, again' };
    const t = target(page, 0, 11);
    t.replace('Hi');
    page.text = 'Ho, again';
    expect(t.replace('Yo').ok).toBe(false);

    page.text = 'Hi, again'; // the user undid their edit
    expect(t.replace('Yo').ok).toBe(true);
    expect(page.text).toBe('Yo, again');
  });

  it('a read-only region refuses with its reason', () => {
    const page = { text: 'Hello world', readOnly: true };
    expect(target(page, 0, 5).replace('Hi')).toEqual({ ok: false, reason: M.readOnly });
    expect(page.text).toBe('Hello world');
  });
});

describe('PageTarget drafts (a streamed generation)', () => {
  it('drafts go over each other; revert puts the committed text back, replace commits', () => {
    const page = { text: 'Hello world, again' };
    const t = target(page, 0, 11);

    expect(t.draft('Hi')).toEqual({ ok: true });
    expect(t.draft('Hi there')).toEqual({ ok: true });
    expect(page.text).toBe('Hi there, again');
    expect(t.revert()).toEqual({ ok: true });
    expect(page.text).toBe('Hello world, again');

    t.draft('Greetings');
    t.replace('Greetings, world');
    t.revert(); // nothing to revert after the commit
    expect(page.text).toBe('Greetings, world, again');
  });

  it('a draft over a committed result reverts to that result, not to the original', () => {
    const page = { text: 'Hello world, again' };
    const t = target(page, 0, 11);
    t.replace('First');

    t.draft('Sec');
    t.revert();

    expect(page.text).toBe('First, again');
  });

  it('refuses drafts and revert when the page was edited, and leaves the page alone', () => {
    const page = { text: 'Hello world, again' };
    const t = target(page, 0, 11);
    t.draft('Hi');

    page.text = 'Ho, again';
    expect(t.draft('Hi there')).toEqual({ ok: false, reason: M.textChanged });
    expect(t.revert()).toEqual({ ok: false, reason: M.textChanged });
    expect(page.text).toBe('Ho, again');
  });
});

describe('PageTarget.adopt (the user edits the region between generations)', () => {
  it('takes the edit over: later writes go over the edited text', () => {
    const page = { text: 'Hello world, again' };
    const t = target(page, 0, 11);
    expect(t.adopt()).toEqual({ ok: true, edited: null }); // untouched
    t.replace('Hi there');

    page.text = 'Hi dear there, again';
    expect(t.adopt()).toEqual({ ok: true, edited: 'Hi dear there' });
    expect(t.replace('Yo').ok).toBe(true);
    expect(page.text).toBe('Yo, again');
  });

  it('text typed right at the end of the region (its old span still holds our text) is taken over', () => {
    const page = { text: 'Hello world, again' };
    const t = target(page, 0, 11);
    t.replace('Hi');

    page.text = 'Hi there, again';
    expect(t.adopt()).toEqual({ ok: true, edited: 'Hi there' });
  });

  it('an edit outside the region only moves it: nothing to take over', () => {
    const page = { text: 'So, Hello world, again' };
    const t = target(page, 4, 15);
    t.replace('Hi');

    page.text = 'And so, Hi, again';
    expect(t.adopt()).toEqual({ ok: true, edited: null });
    t.replace('Yo');
    expect(page.text).toBe('And so, Yo, again');
  });

  it('refuses when the region was deleted, and NullTarget never finds it', () => {
    const page = { text: 'Hello world, again' };
    const t = target(page, 0, 11);
    t.replace('Hi');

    page.text = ', again';
    expect(t.adopt()).toEqual({ ok: false, reason: M.textChanged });
    expect(new NullTarget('x').adopt()).toEqual({ ok: false, reason: M.noSelection });
  });
});

describe('NullTarget', () => {
  it('knows the text but refuses every replacement', () => {
    const t = new NullTarget('from Chrome');
    expect(t.original).toBe('from Chrome');
    expect(t.rect()).toBeNull();
    expect(t.replace('anything')).toEqual({ ok: false, reason: M.noSelection });
    expect(t.replace('again')).toEqual({ ok: false, reason: M.noSelection });
  });

  it('refuses with the reason it was given (regular page text)', () => {
    const t = new NullTarget('plain text', null, M.plainText);
    expect(t.blocked).toBe(M.plainText);
    expect(t.replace('anything')).toEqual({ ok: false, reason: M.plainText });
  });
});
