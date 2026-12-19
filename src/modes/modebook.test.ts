import {describe, expect, it} from 'vitest';
import {BUILTIN_MODES, LIMITS, ModeBook, ModeBookError, normalizeText} from './modebook';

const ids = (book: ModeBook) => book.list().map((m) => m.id);
const text = (name: string, instruction = 'Say it nicely.') => ({ name, instruction });
const BUILTIN_IDS = BUILTIN_MODES.map((m) => m.id);

describe('normalizeText', () => {
  it('collapses whitespace, control and invisible characters', () => {
    expect(normalizeText('  a \n\t b​ c  ')).toBe('a b c');
  });
});

describe('ModeBook.from (reading storage)', () => {
  it('falls back to the built-ins on corrupt or missing storage', () => {
    for (const raw of [undefined, null, 'garbage', 42, []]) {
      expect(ids(ModeBook.from(raw))).toEqual(BUILTIN_IDS);
    }
  });

  it('drops invalid overrides and custom modes, keeps valid ones', () => {
    const book = ModeBook.from({
      overrides: { corporate: { name: 'Biz', instruction: 'Be brief.' }, casual: { name: '', instruction: 'x' }, nope: text('x') },
      custom: { c1: text('Pirate'), bad: text('Bad id'), c2: { name: 'No instruction', instruction: ' ' } },
    });
    expect(book.get('corporate')).toMatchObject({ name: 'Biz', kind: 'customized' });
    expect(book.get('casual')).toMatchObject({ kind: 'default' }); // the invalid override is ignored
    expect(ids(book)).toEqual([...BUILTIN_IDS, 'c1']);
  });

  it('keeps at most LIMITS.custom custom modes', () => {
    const custom = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`c${i + 1}`, text(`M${i}`)]));
    const book = ModeBook.from({ custom });
    expect(book.customCount).toBe(LIMITS.custom);
    expect(book.canAdd()).toBe(false);
  });

  it('orders by `order`, appends the missing modes and ignores unknown and duplicate ids', () => {
    const book = ModeBook.from({ order: ['slang', 'ghost', 'slang', 'corporate'], custom: { c1: text('Mine') } });
    expect(ids(book)).toEqual(['slang', 'corporate', 'conversational', 'casual', 'c1']);
  });

  it('clamps over-long text and normalizes whitespace', () => {
    const book = ModeBook.from({ overrides: { casual: text('  Chill\n\n out ', 'x'.repeat(LIMITS.instruction + 1)) } });
    expect(book.get('casual')?.kind).toBe('default');
    expect(ModeBook.from({ overrides: { casual: text('  Chill\n\n out ') } }).get('casual')?.name).toBe('Chill out');
  });
});

describe('ModeBook changes are immutable', () => {
  it('every change returns a new book and leaves the old one alone', () => {
    const empty = ModeBook.empty();
    const added = empty.add(text('Pirate'));
    expect(added).not.toBe(empty);
    expect(empty.customCount).toBe(0);
    expect(added.customCount).toBe(1);
    expect(empty.toJSON()).not.toBe(empty.toJSON()); // copies, never the internal object
  });

  it('add: ids c1, c2, … each new mode goes on top; ids of deleted modes are not reused while a higher one exists', () => {
    let book = ModeBook.empty().add(text('A')).add(text('B'));
    expect(ids(book)).toEqual(['c2', 'c1', ...BUILTIN_IDS]);
    book = book.remove('c1').add(text('C'));
    expect(ids(book)).toEqual(['c3', 'c2', ...BUILTIN_IDS]);
  });

  it('add: refuses the 11th custom mode and invalid text', () => {
    let book = ModeBook.empty();
    for (let i = 0; i < LIMITS.custom; i++) book = book.add(text(`M${i}`));
    expect(() => book.add(text('One more'))).toThrow(expect.objectContaining({ code: 'limit' }));
    expect(() => ModeBook.empty().add(text(''))).toThrow(ModeBookError);
    expect(() => ModeBook.empty().add(text('x'.repeat(LIMITS.name + 1)))).toThrow(expect.objectContaining({ code: 'invalid' }));
    expect(() => ModeBook.empty().add(text('ok', 'x'.repeat(LIMITS.instruction + 1)))).toThrow(expect.objectContaining({ code: 'invalid' }));
  });

  it('update: a built-in mode becomes "customized"; editing it back to the default clears the override', () => {
    const def = BUILTIN_MODES[0];
    const edited = ModeBook.empty().update(def.id, text('Biz', 'Be brief.'));
    expect(edited.get(def.id)).toMatchObject({ name: 'Biz', instruction: 'Be brief.', kind: 'customized' });
    expect(edited.update(def.id, { name: def.name, instruction: def.instruction }).get(def.id)?.kind).toBe('default');
  });

  it('update: custom modes are edited in place; unknown ids are refused', () => {
    const book = ModeBook.empty().add(text('A')).update('c1', text('B', 'Other.'));
    expect(book.get('c1')).toMatchObject({ name: 'B', instruction: 'Other.', kind: 'custom' });
    expect(() => book.update('c9', text('X'))).toThrow(expect.objectContaining({ code: 'unknown' }));
  });

  it('reset: drops the override but keeps the position', () => {
    const book = ModeBook.empty().update('casual', text('Chill')).move('casual', -1).reset('casual');
    expect(book.get('casual')?.kind).toBe('default');
    expect(ids(book)).toEqual(['corporate', 'casual', 'conversational', 'slang']);
    expect(() => book.reset('c1')).toThrow(expect.objectContaining({ code: 'unknown' }));
  });

  it('remove: only custom modes; built-ins can only be reset', () => {
    const book = ModeBook.empty().add(text('A'));
    expect(ids(book.remove('c1'))).toEqual(BUILTIN_IDS);
    expect(() => book.remove('corporate')).toThrow(expect.objectContaining({ code: 'builtin' }));
    expect(() => book.remove('c7')).toThrow(expect.objectContaining({ code: 'unknown' }));
  });

  it('move: up and down, stops at the ends, works for custom modes and survives a round trip through storage', () => {
    let book = ModeBook.empty().add(text('A'));
    book = book.move('c1', +1);
    expect(ids(book)).toEqual(['corporate', 'c1', 'conversational', 'casual', 'slang']);
    expect(ids(book.move('corporate', -5))).toEqual(ids(book)); // already first
    expect(ids(book.move('slang', +5))).toEqual(ids(book)); // already last
    expect(ids(ModeBook.from(JSON.parse(JSON.stringify(book))))).toEqual(ids(book));
    expect(() => book.move('ghost', 1)).toThrow(expect.objectContaining({ code: 'unknown' }));
  });
});
