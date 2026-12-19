// Vitest setup (vitest.config.mts → setupFiles): unit tests run in node without `chrome`, so this
// serves chrome.i18n.getMessage from the real English locale. Unlike Chrome (which returns ''), an
// unknown key throws — a typo in a key fails the tests.
import {readFileSync} from 'node:fs';

interface LocaleMessage {
  message: string;
  placeholders?: Record<string, { content: string }>;
}

export const MESSAGES: Record<string, LocaleMessage> = JSON.parse(
  readFileSync(new URL('../../_locales/en/messages.json', import.meta.url), 'utf8'),
);

/** Every key the code has asked for (strings.test.ts checks that none in the locale is unused). */
export const requestedKeys = new Set<string>();

function getMessage(key: string, subs: string | string[] = []): string {
  const entry = MESSAGES[key];
  if (!entry) throw new Error(`no message "${key}" in _locales/en/messages.json`);
  requestedKeys.add(key);
  const args = [subs].flat();
  return entry.message
    .replace(/\$(\w+)\$/g, (_, name: string) => entry.placeholders?.[name.toLowerCase()]?.content ?? '')
    .replace(/\$(\d)/g, (_, i: string) => args[Number(i) - 1] ?? '');
}

(globalThis as unknown as { chrome: unknown }).chrome = { i18n: { getMessage } };
