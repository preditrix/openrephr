// Output (rephrase) languages, shared by the side panel and the mini-window. Codes must match the
// server whitelist ('auto' + 54 languages); labels are the languages' own names
// (not translated), except the UI-locale label of 'auto'.
import {M} from './strings';

export interface LanguageOption {
  value: string;
  label: string;
}

/** Keep the language of the selected text. */
export const LANG_AUTO = 'auto';

/** Compact form of a language code for a narrow button: "en" → "EN", "pt_BR" → "PT-BR", "auto" → "Auto". */
export function shortLangLabel(value: string): string {
  return value === LANG_AUTO ? M.langAutoShort : value.replace('_', '-').toUpperCase();
}

/** The option for a code (the first one — "Same as source" — for an unknown code). */
export function languageOption(value: string): LanguageOption {
  return LANGUAGE_OPTIONS.find((o) => o.value === value) ?? LANGUAGE_OPTIONS[0];
}

export const LANGUAGE_OPTIONS: LanguageOption[] = [
  { value: LANG_AUTO, label: M.langAuto },
  { value: 'en', label: 'English' },
  { value: 'es', label: 'Español' },
  { value: 'es_419', label: 'Español (Latinoamérica)' },
  { value: 'fr', label: 'Français' },
  { value: 'de', label: 'Deutsch' },
  { value: 'it', label: 'Italiano' },
  { value: 'pt_PT', label: 'Português' },
  { value: 'pt_BR', label: 'Português (Brasil)' },
  { value: 'nl', label: 'Nederlands' },
  { value: 'sv', label: 'Svenska' },
  { value: 'no', label: 'Norsk' },
  { value: 'da', label: 'Dansk' },
  { value: 'fi', label: 'Suomi' },
  { value: 'ca', label: 'Català' },
  { value: 'pl', label: 'Polski' },
  { value: 'cs', label: 'Čeština' },
  { value: 'sk', label: 'Slovenský' },
  { value: 'sl', label: 'Slovenščina' },
  { value: 'hr', label: 'Hrvatski' },
  { value: 'hu', label: 'Magyar' },
  { value: 'ro', label: 'Română' },
  { value: 'et', label: 'Eesti' },
  { value: 'lv', label: 'Latviešu' },
  { value: 'lt', label: 'Lietuvių' },
  { value: 'el', label: 'Ελληνικά' },
  { value: 'bg', label: 'Български' },
  { value: 'ru', label: 'Русский' },
  { value: 'uk', label: 'Українська' },
  { value: 'sr', label: 'Српски' },
  { value: 'tr', label: 'Türkçe' },
  { value: 'vi', label: 'Tiếng Việt' },
  { value: 'zh_CN', label: '中文 (简体)' },
  { value: 'zh_TW', label: '中文 (繁體)' },
  { value: 'hi', label: 'हिन्दी' },
  { value: 'ko', label: '한국어' },
  { value: 'th', label: 'ไทย' },
  { value: 'he', label: 'עברית' },
  { value: 'ar', label: 'العربية' },
  { value: 'fa', label: 'فارسی' },
  { value: 'ur', label: 'اردو' },
  { value: 'mr', label: 'मराठी' },
  { value: 'bn', label: 'বাংলা' },
  { value: 'gu', label: 'ગુજરાતી' },
  { value: 'ta', label: 'தமிழ்' },
  { value: 'te', label: 'తెలుగు' },
  { value: 'kn', label: 'ಕನ್ನಡ' },
  { value: 'ml', label: 'മലയാളം' },
  { value: 'ja', label: '日本語' },
  { value: 'id', label: 'Bahasa Indonesia' },
  { value: 'ms', label: 'Bahasa Melayu' },
  { value: 'fil', label: 'Filipino' },
  { value: 'sw', label: 'Kiswahili' },
  { value: 'am', label: 'አማርኛ' },
  { value: 'ka', label: 'ქართული' },
];
