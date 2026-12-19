import {describe, expect, it} from 'vitest';
import {LANG_AUTO, LANGUAGE_OPTIONS, languageOption, shortLangLabel} from './langs';

describe('languages', () => {
  it('"Same as source" comes first; codes are unique', () => {
    expect(LANGUAGE_OPTIONS[0].value).toBe(LANG_AUTO);
    const codes = LANGUAGE_OPTIONS.map((o) => o.value);
    expect(new Set(codes).size).toBe(codes.length);
    expect(codes).toHaveLength(55); // 'auto' + 54, the server whitelist
  });

  it('shortLangLabel keeps region variants apart and is never long', () => {
    expect(shortLangLabel('auto')).toBe('Auto');
    expect(shortLangLabel('en')).toBe('EN');
    expect(shortLangLabel('pt_BR')).toBe('PT-BR');
    expect(shortLangLabel('pt_PT')).toBe('PT-PT');
    expect(shortLangLabel('es_419')).toBe('ES-419');
    for (const o of LANGUAGE_OPTIONS) expect(shortLangLabel(o.value).length).toBeLessThanOrEqual(6);
  });

  it('languageOption finds a code and falls back to "Same as source"', () => {
    expect(languageOption('de').label).toBe('Deutsch');
    expect(languageOption('xx')).toBe(LANGUAGE_OPTIONS[0]);
  });
});
