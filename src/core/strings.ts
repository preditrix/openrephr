// All UI strings. The texts live in _locales/<lang>/messages.json (English only for now); the code reads
// them only through `S` / `M` (and `t` for the built-in modes), never chrome.i18n directly.

/** A message of the UI locale; `subs` fill its $1…$9 placeholders. */
export const t = (key: string, ...subs: (string | number)[]): string => chrome.i18n.getMessage(key, subs.map(String));

// Each table is a pure IIFE: a bundle that doesn't import it (bg has no `M`, the content script no `S`)
// drops it whole — bare `t()` calls would be kept as side effects.
export const S = /*#__PURE__*/ (() => ({
  appName: t('brand'),
  actionTitle: t('actionTitle'),
  openSettingsMenu: t('openSettingsMenu'),
  cantRunHere: t('cantRunHere'),
  loading: t('loading'),

  signIn: t('signIn'),
  signingIn: t('signingIn'),
  signOut: t('signOut'),
  signInTitle: t('signInTitle'),
  signInFailed: t('signInFailed'),
  signedInAs: (name: string) => t('signedInAs', name),

  usage: t('usage'),
  usageHintAnon: t('usageHintAnon'),
  usageUnavailable: t('usageUnavailable'),
  usagePct: (pct: number) => t('usagePct', pct),

  language: t('outputLanguage'),
  provider: t('provider'),
  providers: { openai: 'OpenAI' } as Record<string, string>, // brand names, not translated

  appearance: t('appearance'),
  themeLight: t('themeLight'),
  themeDark: t('themeDark'),
  themeSystem: t('themeSystem'),

  modes: t('modes'),
  modesHint: t('modesHint'),
  badge: { default: t('badgeDefault'), customized: t('badgeCustomized'), custom: t('badgeCustom') } as Record<string, string>,
  addMode: t('addMode'),
  addModeLimit: (max: number) => t('addModeLimit', max),
  editMode: t('editMode'),
  resetMode: t('resetMode'),
  deleteMode: t('deleteMode'),
  moveUp: t('moveUp'),
  moveDown: t('moveDown'),
  modeName: t('modeName'),
  modeInstruction: t('modeInstruction'),
  modeInstructionHint: t('modeInstructionHint'),
  save: t('save'),
  cancel: t('cancel'),
  counter: (n: number, max: number) => `${n} / ${max}`,
  modeSaveFailed: t('modeSaveFailed'),
}) as const)();

/** Strings of the in-page mini-window (a separate export so the content script bundles only these). */
export const M = /*#__PURE__*/ (() => ({
  name: t('brand'),
  generating: t('generating'),
  copyOnly: t('copyOnly'),
  stop: t('stop'),
  copy: t('copy'),
  language: t('language'),
  languages: t('languages'),
  copied: t('copied'),
  copyResult: t('copyResult'), // the Copy button inside the copy-only note (the toolbar one is `copy`)
  close: t('close'),
  settings: t('openSettings'),
  shorter: t('shorter'),
  longer: t('longer'),
  retry: t('retry'),
  mode: t('mode'),
  modes: t('modes'),
  undo: t('undo'),
  redo: t('redo'),
  signIn: t('signIn'),
  langAuto: t('langAuto'),
  langAutoShort: t('langAutoShort'),

  // reasons why a result can't be placed on the page (shown with Copy)
  noSelection: t('noSelection'),
  plainText: t('plainText'),
  fieldGone: t('fieldGone'),
  readOnly: t('readOnly'),
  textChanged: t('textChanged'),
  replaceFailed: t('replaceFailed'),
  cantTrack: t('cantTrack'),

  // errors (server error codes)
  tooLong: t('tooLong'),
  quota: t('quota'),
  quotaHintAnon: t('quotaHintAnon'),
  network: t('network'),
  unavailable: t('unavailable'),
  authFailed: t('signInFailed'),
  badMode: t('badMode'),
  badRequest: (message: string) => t('badRequest', message),
}) as const)();
