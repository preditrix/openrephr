import {describe, expect, it} from 'vitest';
import {ModeDraft} from './modedraft';
import {LIMITS} from './modebook';

describe('ModeDraft', () => {
  it('a blank draft is new and invalid; every change returns a new draft', () => {
    const blank = ModeDraft.blank();
    const named = blank.withName('Pirate');
    expect(blank.isNew).toBe(true);
    expect(blank.isValid).toBe(false);
    expect(named).not.toBe(blank);
    expect(blank.name).toBe('');
    expect(named.withInstruction('Talk like a pirate.').isValid).toBe(true);
  });

  it('is built from an existing mode', () => {
    const draft = ModeDraft.of({ id: 'casual', name: 'Casual', instruction: 'Chill.' });
    expect(draft).toMatchObject({ id: 'casual', isNew: false, isValid: true });
  });

  it('limits: the name 1–40, the description 1–300, counted on normalized text in characters', () => {
    const ok = ModeDraft.of({ id: 'x', name: 'n', instruction: 'i' });
    expect(ok.withInstruction('x'.repeat(LIMITS.instruction)).isValid).toBe(true);
    expect(ok.withInstruction('x'.repeat(LIMITS.instruction + 1)).isValid).toBe(false);
    expect(ok.withName('x'.repeat(LIMITS.name)).isValid).toBe(true);
    expect(ok.withName('x'.repeat(LIMITS.name + 1)).isValid).toBe(false);
    expect(ok.withName('   ').isValid).toBe(false);

    const emoji = ok.withInstruction('😀'.repeat(LIMITS.instruction));
    expect(emoji.instructionLength).toBe(LIMITS.instruction);
    expect(emoji.isValid).toBe(true);

    const spaced = ok.withInstruction('a \n\n  b'); // collapses to "a b" = 3
    expect(spaced.instructionLength).toBe(3);
  });

  it('toText is what gets saved: normalized and trimmed', () => {
    expect(ModeDraft.blank().withName('  Chill \n out ').withInstruction(' Be \t chill. ').toText()).toEqual({ name: 'Chill out', instruction: 'Be chill.' });
  });
});
