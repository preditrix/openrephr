// The mode form while it is open: what the user has typed, and whether it can be saved. Immutable —
// every change returns a new draft. Lengths are counted on the *normalized* text (the same text
// the book stores and the server receives), in characters, not UTF-16 units.
import {isValidInstruction, isValidName, LIMITS, Mode, ModeText, normalizeText} from './modebook';

const runes = (s: string): number => [...s].length;

export class ModeDraft {
  /** @param id the mode being edited; null for a new custom mode */
  constructor(
    readonly id: string | null,
    readonly name: string,
    readonly instruction: string,
  ) {}

  static blank(): ModeDraft {
    return new ModeDraft(null, '', '');
  }

  static of(mode: Mode): ModeDraft {
    return new ModeDraft(mode.id, mode.name, mode.instruction);
  }

  get isNew(): boolean {
    return this.id === null;
  }

  withName(name: string): ModeDraft {
    return new ModeDraft(this.id, name, this.instruction);
  }

  withInstruction(instruction: string): ModeDraft {
    return new ModeDraft(this.id, this.name, instruction);
  }

  get nameLength(): number {
    return runes(normalizeText(this.name));
  }

  get instructionLength(): number {
    return runes(normalizeText(this.instruction));
  }

  get nameLimit(): number {
    return LIMITS.name;
  }

  get instructionLimit(): number {
    return LIMITS.instruction;
  }

  get isValid(): boolean {
    return isValidName(normalizeText(this.name)) && isValidInstruction(normalizeText(this.instruction));
  }

  /** What is saved: normalized, trimmed. */
  toText(): ModeText {
    return { name: normalizeText(this.name), instruction: normalizeText(this.instruction) };
  }
}
