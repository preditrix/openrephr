// Shared types, constants and message types (bg, side panel, content script). Keep it tiny:
// the content script imports this file.

// 'PROD' | 'dev' | 'test' — replaced at build time (webpack DefinePlugin).
export const APP_ENV = process.env.APP_ENV;

// A plain ternary on the build-time constant: the dev/test hosts vanish from the prod bundle.
export const API_HOST =
  process.env.APP_ENV === 'PROD'
    ? 'https://preditrix.ai/apirephr'
    : process.env.APP_ENV === 'test'
      ? 'http://localhost:8083'
      : 'http://localhost:8081';
export const apiUrl = (path: string): string => API_HOST + path;

/** Header carrying the session token of a signed-in user (absent = anonymous, identified by IP). */
export const XH_TOKEN = 'X-User-Token';

export type Theme = 'light' | 'dark' | 'system';

/** Response of POST /u/auth (and /_/dev/login). `accessCode` is the server's session token. */
export interface AuthResponse {
  accessCode: string;
  userEmail: string;
  userName: string;
}

/** Body of POST /u/auth. */
export interface AuthRequest {
  code: string;
  redirectUri: string;
}

/** Prefs kept in chrome.storage.local, one key per field. Modes live in their own key (modes/modebook.ts). */
export interface UserPrefs {
  lang: string; // 'auto' or a code of langs.ts
  prov: string; // provider id sent as "prov"; only 'openai' in v1
  theme: Theme;
  auth?: AuthResponse;
}

export const defPrefs: UserPrefs = { lang: 'auto', prov: 'openai', theme: 'system' };

/** SET_PREFS payload: `null` removes a key (e.g. `auth` on sign-out). */
export type PrefsPatch = { [K in keyof UserPrefs]?: UserPrefs[K] | null };

/** Message types (chrome.runtime messages). */
export const MT = {
  GET_PREFS: 'GET_PREFS', // panel/content → bg: reply UserPrefs
  SET_PREFS: 'SET_PREFS', // panel → bg: {msg: PrefsPatch}, reply boolean
  START_AUTH: 'START_AUTH', // panel → bg: reply {result: AuthRequest | null}
  REPHRASE: 'REPHRASE', // bg → content
  REPHRASE_DONE: 'REPHRASE_DONE', // content → runtime: usage changed
  OPEN_PANEL: 'OPEN_PANEL', // content → bg: open the side panel (the mini-window's "Sign in")
  MODES_CHANGED: 'MODES_CHANGED', // panel → bg: rebuild the context menu
} as const;

export interface PrefsMessage {
  type: typeof MT.GET_PREFS | typeof MT.SET_PREFS;
  msg?: PrefsPatch;
}

export const getPrefs = (): Promise<UserPrefs> =>
  chrome.runtime.sendMessage({ type: MT.GET_PREFS } satisfies PrefsMessage);

export const setPrefs = (msg: PrefsPatch): Promise<boolean> =>
  chrome.runtime.sendMessage({ type: MT.SET_PREFS, msg } satisfies PrefsMessage);
