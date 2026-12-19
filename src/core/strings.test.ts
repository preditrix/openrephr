import {describe, expect, it} from 'vitest';
import {MESSAGES, requestedKeys} from '../testing/i18n-setup';
import {BUILTIN_MODES} from '../modes/modebook';
import {M, S} from './strings';

/** Every string of a table; functions are called with a sample argument. */
const texts = (table: Record<string, unknown>): string[] =>
  Object.values(table).flatMap((v) =>
    typeof v === 'function' ? [String(v('X', 'Y'))] : typeof v === 'object' ? texts(v as Record<string, unknown>) : [String(v)],
  );

describe('UI strings from _locales/en/messages.json', () => {
  it('every string is non-empty and placeholders are filled', () => {
    for (const s of [...texts(S), ...texts(M), ...BUILTIN_MODES.flatMap((m) => [m.name, m.instruction])]) {
      expect(s.trim()).not.toBe('');
      expect(s).not.toMatch(/\$/);
    }
    expect(S.signedInAs('ann@example.com')).toBe('Signed in as ann@example.com');
    expect(S.usagePct(42)).toBe('42% used');
  });

  it('every message of the locale is used (the manifest ones aside)', () => {
    texts(S);
    texts(M);
    const unused = Object.keys(MESSAGES).filter((k) => !requestedKeys.has(k) && k !== 'appName' && k !== 'appDesc');
    expect(unused).toEqual([]);
  });
});
