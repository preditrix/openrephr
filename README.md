# OpenRephR

**AI rephrasing of selected text on any web page.** Select text → right click → *OpenRephR* → pick a mode
(Corporate, Conversational, Casual, Youth slang or your own) — the selection is replaced with the rephrased
text in one click, and a small mini-window lets you make it shorter/longer, retry, switch mode, undo or copy.

Available as a [Chrome extension for AI rephrasing](https://chromewebstore.google.com/detail/openrephr-%E2%80%94-ai-rephraser/ohnbkmjjakfjcoahnnhbinknfcbkfaja) in the Chrome Web Store - so also works in Edge, Brave, Opera, Vivaldi, Arc, Yandex and other Chromium-based browsers.

> **OpenRephR** = *Open Rephraser* (formerly *airephr*). Internal identifiers — repo/folder, `data-airephr-*`,
> `__airephrTest`, log prefix, package and menu-item ids, server DB/container names — keep the old `airephr` name.

This repository is the **Chrome extension (MV3)**: Preact + Zustand + TypeScript, bundled with webpack.
It talks to a backend API server for sign-in, quota, prompts, the LLM call etc.
its HTTP contract is documented [below](#http-api).

---

## Contents

- [Features](#features)
- [How it works](#how-it-works)
- [Repository layout](#repository-layout)
- [Prerequisites](#prerequisites)
- [Quick start](#quick-start)
- [Extension](#extension)
- [HTTP API](#http-api)
- [Testing](#testing)
- [Security and privacy](#security-and-privacy)
- [License](#license)

---

## Features

**Rephrasing**
- Toolbar icon with text selected: opens the side panel and rephrases the selection with the last used mode.
- Context menu on any text selection: *OpenRephR* (with the extension icon) → modes → *Open settings…*.
- Works in `<input>`/`<textarea>` (incl. React/Vue controlled fields), `contenteditable` editors (Gmail, Notion, Slack…) and plain page text.
- In editable fields the result **streams into the field in place** while it is generated, in a compact one-row window; when the stream completes the text is one undoable operation (native Ctrl+Z). Stop / × / a failed stream put the previous text back.
- Where replacement is impossible (plain page text, Google Docs/Sheets canvas, cross-origin iframes, read-only fields, text edited during generation) the result is shown in the full mini-window with **Copy** — the page is never left half-replaced.

**Compact window (editable fields):** − (shorter) · + (longer) · ↻ retry · <current mode> ▾ · <language> ▾ · ↶ undo · ↷ redo · ⚙ settings · ×  (Stop while generating).
↶ / ↷ walk all variants of the window (down to the original); the window stays open while you edit the result in the field by hand, and your edit becomes a variant that the next action works on.
**Full window (not replaceable):** the result area plus − · + · ↻ · Copy · mode · language · ↶ / ↷ (browse the variants); resizable by the bottom-right corner.

**Side panel (settings)** — opened from the toolbar icon or *Open settings…*:
- Google sign-in, monthly usage bar;
- output language: *Same as source* (default) or one of 54 languages;
- provider (OpenAI), theme (Light / Dark / System);
- modes list (stored locally in `chrome.storage.local`): anyone, signed in or not, can edit a mode's name and style description, reset built-ins, add/delete custom modes (up to 10) and reorder them.

**Limits:** selection ≤ 5000 chars, a mode's style description ≤ 300, mode name ≤ 40, ≤ 10 custom modes (the last two are UI-only). Monthly quota per user; anonymous users (identified by IP) pay a cost multiplier.

**Not yet supported:** Firefox, own API keys (BYOK), keyboard shortcuts, UI languages other than English, providers other than OpenAI, rephrasing history.

---

## How it works

```
 web page                          extension                                   API server                OpenAI
┌──────────────┐  right click  ┌───────────────────────┐
│ selection    │──────────────▶│ bg.ts (service worker)│  (no server call for the menu)
└──────────────┘               │ context menu, auth,   │
        ▲                      │ prefs, local modes    │
        │ replace (one undo)   └──────────┬────────────┘
        │                                 │ MT.REPHRASE {modeId, instruction}
┌───────┴──────────────────────┐          ▼
│ content.tsx (every frame)    │  POST /r/rephrase (SSE) ─────────▶ quota → validate → prompt ─▶ stream
│ selection snapshot,          │◀──────── data: {"i","c"} … {"done","pct"} ◀──────── cost + last texts
│ replacement engine,          │
│ MiniWindow (shadow DOM)      │
└──────────────────────────────┘
┌──────────────────────────────┐
│ sidepanel.tsx                │  /u/auth, /r/usage  (modes: local storage, no server)
└──────────────────────────────┘
```

- **Modes live in the extension, prompt templates on the server.** A mode is `{id, name, instruction}` kept in `chrome.storage.local` (4 built-in + up to 10 custom, editable by everyone, no sign-in). A request carries the mode's style description (`instruction`, ≤ 300 chars after normalization) and an optional `modeId` label; the server validates it, normalizes it to one line and puts it into its own `<<<STYLE>>>` block of a non-overridable system/user prompt that treats both that block and the user text as data. The defence is prompt-level, not absolute; abuse is bounded by the length cap and the monthly cost cap.
- **Identity:** header `X-User-Token` (session token from `/u/auth`); no/unknown token → anonymous user keyed by client IP (IPv6 by `/64`). Client IP is taken from `X-Real-IP` / `X-Forwarded-For` **only** when the peer is a trusted proxy.
- **Cost accounting** happens after the stream ends (× `ANON_COST_COEFF` for anonymous users); a Stop/disconnect is charged an estimate of what was already generated.

---

## Repository layout

```
openrephr/
  AGENTS.md            agent/developer rules for the extension
  README.md            this file

  manifest.json  package.json  webpack.config.js  playwright.config.ts  tsconfig.json
  sidepanel.html  sidepanel.css  test-harness.html (dev/test builds only)  images/  _locales/en/
  src/   bg.ts  content.tsx  sidepanel.tsx  test-harness.ts (dev/test)   entry points
         core/      common, strings, langs, observable, serialqueue, ports, chrome-adapters, useObservable
         api/       api (server + SSE), auth (Google sign-in)
         modes/     modebook, lastmode, modedraft, modeseditor, modesrepository, ModesList, ModeForm
         replace/   pagetarget, capture, fieldtarget, editabletarget, nulltarget, dom, relocate
         rephrase/  session, history, selectedtext, injector, toolbarrephraser, MiniWindow, mount
         panel/     store, SidePanel, AccountCard, UsageBar, LangSelect, ProviderSelect, ThemeSwitcher, Spinner
         devtools/  testhooks (dev/test builds only)     testing/  unit-test doubles
         *.test.ts = Vitest unit tests next to the classes (layout rules: AGENTS.md → Source layout)
  content.css      mini-window styles (bundled into content.js as a string)
  ext-test-page/   test page with all editable/static targets (served by the test server at /_/dev/test-page/)
  e2e/             Playwright fixtures and specs
  scripts/         make-icons.mjs (images/logo.svg → icon PNGs)
```

---

## Prerequisites

| Tool | Version | Needed for |
|---|---|---|
| Node.js / npm | 22 / 10 | extension |
| Google Chrome | 116+ (Side Panel API) | manual testing |
| Playwright Chromium | `npx playwright install chromium` (once; ~250 MB) | E2E |

---

## Quick start

```bash
npm install
npm run build:dev          # → dist/ (API http://localhost:8081)
npm run build:e2e          # → dist-e2e/ (API http://localhost:8083, the backend's test server)
```
Load the build folder in `chrome://extensions` → *Developer mode* → *Load unpacked*. The toolbar icon opens the
side panel (and rephrases the selected text, if any, with the last used mode).

Google sign-in needs an OAuth client whose authorized redirect URI is `https://<extension id>.chromiumapp.org`;
the client id in `src/api/auth.ts` belongs to the published extension — a fork needs its own.

---

## Extension

| Script | Description |
|---|---|
| `npm run dev` | watch build (development) → `dist/` |
| `npm run build:dev` | one-off development build |
| `npm run build` | production build → `dist/` |
| `npm run typecheck` | `tsc --noEmit` for `src/` and `e2e/` |
| `npm run build:e2e` | test build → `dist-e2e/` (API `:8083`, test hooks, open shadow roots) |
| `npm run test:unit` | Vitest unit tests (`src/**/*.test.ts`) |
| `npm run test:e2e` | `build:e2e` + Playwright (needs the backend's test server on `:8083`) |

API host by build: dev `http://localhost:8081`, test `http://localhost:8083`, prod `https://preditrix.ai/apirephr`.

Contexts: **bg.ts** (service worker, vanilla TS: prefs, Google OAuth via `launchWebAuthFlow`, side panel behaviour;
context menu built from the local modes), **content.tsx** (all frames: selection snapshot, replacement engine, MiniWindow in a
closed shadow DOM), **sidepanel.tsx** (settings UI, Zustand store). Messages: `GET_PREFS`, `SET_PREFS`, `START_AUTH`,
`REPHRASE`, `REPHRASE_DONE`, `OPEN_PANEL`, `MODES_CHANGED`.

Bundle budgets (prod): `content.js` ≤ 100 KB, `sidepanel.js` ≤ 120 KB, `bg.js` ≤ 20 KB.

Permissions: `contextMenus`, `sidePanel`, `storage`, `identity`, `activeTab`, `scripting`.

---

## HTTP API

Base URL: dev `http://localhost:8081`, test `http://localhost:8083`, prod `https://preditrix.ai/apirephr`.
Auth header: `X-User-Token: <accessCode>` (the session token from `/u/auth`; absent/unknown → anonymous by IP).
Errors before a stream starts are JSON: `{"code": "...", "message": "..."}`.

| Method | Path | Description |
|---|---|---|
| GET | `/_/health` | `{"status":"ok"}` |
| POST | `/u/auth` | `{code, redirectUri}` → `{accessCode, userEmail, userName}` (Google-verified email required) |
| GET | `/r/usage` | `{"pct": 0..100}` |
| POST | `/r/rephrase` | SSE; `{text, instruction, modeId?, lang, prov, adjust?, retry?}` — `instruction` is the mode's style description (1–300 chars), `modeId` an optional label |
| POST | `/_/dev/login` | dev/test; `{email, name}` → `AuthResponse` (no Google) |
| POST | `/_/dev/reset` | dev/test; wipe `RephrUsers` (sessions cascade) |
| POST | `/_/dev/set-usage` | dev/test; `{userId, monthlyCostCents}` (empty `userId` = caller's own anonymous key) |
| GET | `/_/dev/test-page/` | dev/test; serves `ext-test-page/` |

Rephrase stream frames: `data: {"i":0,"c":"chunk"}` … in-stream error `data: {"i":N,"err":"..."}`,
final `data: {"i":N,"done":true,"pct":42}`.

Error codes: `bad_request`, `bad_lang`, `bad_adjust`, `unknown_provider`, `empty_text`,
`empty_instruction`, `instruction_too_long` (400) · `auth_failed` (401) · `quota_exceeded` (402) ·
`not_found` (404) · `method_not_allowed` (405) · `text_too_long` (413) · `internal` (500).

---

## Testing

- `npm run test:unit` — Vitest (classes with injected fakes, no browser).
- `npm run test:e2e` — Playwright with bundled Chromium (branded Chrome 137+ ignores `--load-extension`).
  Specs: `smoke`, `menu`, `replace`, `miniwindow`, `sidepanel`, `quota`, `toolbar`. Runs against the backend's
  test server on `:8083` (dev endpoints on), whose `fake` provider returns deterministic output
  `[<modeId>|<lang>|<adjust|retry|->] <input text>` (`__FAIL__` in the text → stream error, `__SLOW__` → slow stream for Stop).
- Dev/test-only hooks (`__airephrTest` in bg, `test-harness.html`, `data-airephr-state` on the mini-window host)
  route around native browser UI; they are stripped from the prod bundle.
- Exploratory loop via Chrome DevTools MCP — see `AGENTS.md` → *Testing*.

---

## Security and privacy

- **No secrets in the extension.** The OAuth client secret and the OpenAI key live only on the server. An extension private key, if you use one, belongs in the gitignored `.keys/`.
- Dev/test-only features (test hooks, test harness page, open shadow roots) are compiled out of the prod build.
- The server treats the user text and the mode's style description as data inside its own prompt.
- **Stored data:** for every successful rephrase the server keeps the user's last original text, last result and mode id (anonymous users included), plus usage counters.

---

## License

[MIT](LICENSE)
