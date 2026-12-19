## Agent bootstrap

Before starting work, also read these files from the repository root if they exist:
- `AGENTS.local.md` — local/personal overrides and machine-specific notes (gitignored)
- Any other `*.md` files here in the project root or `.agents/` folder — feature-specific or workflow-specific agent guidance

# OpenRephR (repo and internal identifiers can be named as `airephr`)

Chrome extension (MV3) that rephrases selected text on any web page with AI.
Preact + Zustand + TypeScript, bundled with webpack. The backend API server is a separate project, not part of this repository (its contract: *API* below).

## Rules

- **Derived values** — never use `useState + useEffect` to sync a value that can be computed from existing store state or props. Use `useMemo` or inline computation. Violating this causes render cascades.
- **All hooks before any conditional return** — hooks must be called unconditionally at the top level.
- **Selector granularity** — use field-level selectors (`state => state.usagePct`) for primitives; subscribe to a whole object only when you need several of its fields.
- **Shadow DOM** — `MiniWindow` renders inside a closed Shadow DOM root so extension CSS doesn't conflict with page CSS. Never query `document` from that component — use shadow root refs. The shadow host is created lazily on first use; the content script creates no DOM until the user triggers a rephrase. `content.css` is bundled as a string and applied via `adoptedStyleSheets` (no runtime fetch, not web-accessible).
- **Extension key** — the manifest `key` pins the extension id (OAuth redirect URI). The private key lives in `.keys/` (gitignored) — never commit it.
- **Content script must stay tiny** — it is injected into every frame of every page (`all_frames: true`). No heavy deps (no `marked`, no `readability`). Budget: `content.js` ≤ 100 KB.
- **Bundle budgets (prod)** — `content.js` ≤ 100 KB, `sidepanel.js` ≤ 120 KB, `bg.js` ≤ 20 KB. Check sizes after each build that touches dependencies.
- **Framework lock-in** — Preact + Zustand only. Never add React, Vue, Angular, Redux, MobX, or a CSS framework (Tailwind/Bootstrap/CSS-in-JS). `bg.ts` is vanilla TS — do not import Preact there. New runtime dependencies need user approval; check bundlephobia first.
- **Vanilla DOM is allowed for tiny perf-critical surfaces** (e.g. the replacement engine in `src/replace/`). Default to Preact for UI. Never use vanilla DOM as a shortcut around hooks/state.
- **The style description is untrusted data** — the extension sends the mode's `instruction` (+ optional `modeId` label, text, lang, prov, adjust/retry); the server validates/normalizes it and frames it in its own prompt block. The system/user prompt *templates* and the security rules still live only on the server.
- **Modes are local, editing needs no sign-in** — everybody can edit modes in the panel; they live in `chrome.storage.local` and are never sent to the server except as the style description of the current request.
- **Limits are validated in the UI and on the server where the server can** — style description ≤ 300 chars and selected text ≤ 5000 chars (UI + server); mode name ≤ 40 and ≤ 10 custom modes (UI only: the server does not know modes).
- **In-place replacement must end as one undoable operation** — an editable selection is rephrased *in place while the result streams* (`PageTarget.draft`: the first visible text at once, then throttled by `target.draftInterval`: `DRAFT_INTERVAL_MS` 100 ms in fields, `EDITABLE_DRAFT_INTERVAL_MS` 1 s in contenteditable; fields write drafts silently, the final text goes in with `execCommand('insertText')` — keeps native Ctrl+Z, fires `input` events; contenteditable writes every draft with `execCommand`, so there Ctrl+Z walks back through the drafts — accepted, hence the rarer drafts; fallbacks are in `src/replace/`). Stop / close / a failed stream call `PageTarget.revert()` — never leave the page in a half-replaced state. If a write is refused or verification fails — undo our drafts and show the result in the full mini-window with Copy. Plain page text is never rewritten. ↶/↷ walk the session's variants (`History`); the user's own edits of the region are adopted as a variant (`PageTarget.adopt()`) before every window action.
- **`chrome.sidePanel.open()` must be called synchronously** inside the user-gesture handler (no `await` before it).
- **UI strings are localized via `chrome.i18n`** (only the `en` locale for now) — every UI text, incl. the built-in modes' names and instructions, is a message in `_locales/en/messages.json`; code reads them only through `S` / `M` (and `t()` for the built-in modes) in `src/core/strings.ts`, never a literal and never `chrome.i18n` directly. A new text = a new key in the locale + a field in `S` / `M`; `src/core/strings.test.ts` fails on a missing or unused key (the Vitest setup `src/testing/i18n-setup.ts` serves the locale and throws on unknown keys). Keep `S` / `M` pure IIFEs so each bundle drops the table it doesn't use. Language self-names (`langs.ts`) and brand names (`OpenAI`) are not translated. Output (rephrase) languages: `'auto'` + 54 languages in `src/core/langs.ts` (must match the server's whitelist).
- **Test hooks are dev/test-only** — `__airephrTest`, `TEST_*` messages, `test-harness.html` and the `data-airephr-state` attribute must be guarded by `process.env.APP_ENV` and absent from the prod bundle (grep `dist/` for `__airephrTest` after `npm run build`). Shadow roots are `open` only in the `build:e2e` build.
- **Object-oriented by default (frontend TypeScript)** — state and behaviour of one abstraction live together in a class; no module-level mutable state and no functions that take "the object to act on" as their first argument (make them methods). Dependencies are injected, so every class is unit-testable without a browser. Full rules: *Code design* below.
- **Keep code paths testable** — the context-menu click logic lives in `handleMenuClick(info, tab)` and the menu structure in `menuModel`; test hooks call these, never a parallel implementation.
- **Check your changes (feedback loop)** — after changes run `npm run build:dev` (and `npm run build` for anything that affects bundling) and make sure it is clean. Run `npm run test:unit` (Vitest) for every change in a class that has unit tests, and add tests for new/changed class behaviour. For any change in content script, replacement engine, mini-window, bg menu/auth or side panel: run `npm run test:e2e`; for visual/UI changes also do the Chrome DevTools MCP loop (see "Testing") and look at the screenshots before reporting done.
- **Keep `README.md` in sync** — layout, commands, API table.
- **Docs in English** — README, AGENTS .md files and code comments are written in English.
- **Ask before changing** `manifest.json` or `webpack.config.js`. Do not create new docs (CHANGELOG etc.) unless explicitly asked.
- **History log** - Append a concise dated summary of non-trivial work/changes to .claude/agent-history.local.md in desc order (latest - at the top).
- **Final simplification pass** (after every change): Now do a pass through this diff and look for any simplification opportunities (result in net less code). We want to avoid overdefensive validations that are already asserted ahead of time or result in acceptable errors downstream. We want to avoid overly generalized functions or small one-time-use helpers. We want to avoid tests that are redundant or not valuable enough. There may be none. If so, just say so.

## Source layout — `src/` (frontend TypeScript)

Feature folders, not type folders: everything that belongs to one capability (model classes, its UI, its tests) lives together.

```
src/
  bg.ts  content.tsx  sidepanel.tsx  test-harness.ts   entry points = composition roots (webpack entries; wiring only, no logic)
  css.d.ts
  core/       shared kernel, knows no feature: common.ts (types, MT, prefs), strings.ts, observable.ts, serialqueue.ts,
              ports.ts + chrome-adapters.ts, useObservable.ts, langs.ts (shared by the panel and the mini-window)
  api/        talking to the outside: api.ts (server, SSE), auth.ts (Google sign-in)
  modes/      modebook.ts (ModeBook, limits, built-ins), lastmode.ts (last used mode id), modedraft.ts, modeseditor.ts, modesrepository.ts, ModesList.tsx, ModeForm.tsx
  replace/    PageTarget hierarchy + capture.ts (the replacement engine)
  rephrase/   session.ts, history.ts (variants for ↶/↷), selectedtext.ts, injector.ts, toolbarrephraser.ts (toolbar click), MiniWindow.tsx, mount.tsx (the in-page rephrase flow)
  panel/      side panel UI: store.ts (Zustand), SidePanel.tsx, AccountCard, UsageBar, LangSelect, ProviderSelect, ThemeSwitcher, Spinner
  devtools/   dev/test builds only (testhooks.ts) — absent from the prod bundle
  testing/    unit-test doubles (MemoryStorage, FakeMessenger, MemoryTarget) — never imported by production code
  **/*.test.ts  Vitest unit tests, next to the class they test
```

Rules:
- **Group by feature, colocate.** A class, its Preact view and its `*.test.ts` share a folder (`modes/` holds `ModesEditor` and `ModesList.tsx`). No `components/`, `utils/`, `helpers/` or `types/` buckets. Create a folder when a capability has ≥ 2–3 related files; never one folder per class; keep the depth at one level under `src/`.
- **Dependency direction:** entry points → features → `core/`. `core/` imports nothing from features. A feature may use another feature's *model* classes (`rephrase/` uses `modes/modesrepository`), never its UI; no import cycles between folders. Shared code needed by two features moves down to `core/`.
- **Bundle hygiene (three separate JS realms):** whatever the content script imports (`rephrase/`, `replace/`, `modes/` models, `core/`) must not pull in `panel/`, `devtools/`, Zustand or other heavy code (budget `content.js` ≤ 100 KB); `bg.ts` stays free of `.tsx`/Preact. Check the bundle sizes after moving or adding files.
- **Import files directly, with relative paths; no barrel `index.ts` files** (they hide dependencies, invite import cycles and make tree-shaking and the content-script budget harder to reason about). Path aliases (`@/…`) would need `webpack.config.js`/`tsconfig`/`vitest` changes — not used; ask the user first.
- **Names:** folders lowercase; a class lives in a file named after it in lowercase (`modebook.ts` → `ModeBook`); Preact components in PascalCase `.tsx`; tests `<file>.test.ts`; one primary class per file.
- **Moving files:** `git mv` (keeps history), fix the imports, run `npm run typecheck`, `npm run test:unit`, `npm run test:e2e`, `npm run build` — and update the layout lists in this file and `README.md`. Entry points must stay where `webpack.config.js` expects them (`src/bg.ts`, `src/content.tsx`, `src/sidepanel.tsx`, `src/test-harness.ts`).

## Code design — object-oriented, encapsulated, testable (frontend TypeScript only)

Applies to everything under `src/`. Goal: maximise encapsulation, reuse and testability by modelling the code as classes.

**1. One abstraction = one class that owns its state.**
- If several functions share the same object/state (a snapshot, a store, a queue, a stream buffer, a menu model…), that is a class: the state is `private`, the operations are methods. Typical smell to fix: `doSomething(thing, …)`, `let current` / `let cache` at module level, closures that smuggle mutable state out of a function (`return { replace() { current = … } }`).
- Stay stateless where there is no subject: pure helpers (`normalizeText`, formatting, constants, `describeError`-style mappings) remain plain functions; do not wrap them in a class just to have a class, and do not create `XxxUtils` / `XxxManager` dumping grounds.
- Preact components stay **function components with hooks** (framework rule). They are thin views: the logic lives in a class, the component calls its methods and subscribes to its state (shared hook over a small `Observable`, see below). Never put business logic or `chrome.*` calls into a component.
- Data shapes that only carry values (`Mode`, `UserPrefs`, `Frame`) stay `interface`s; give them a class only when they gain behaviour or invariants (e.g. `ModeBook` validates and mutates a list of modes).

**2. Encapsulate.**
- Fields `private` / `readonly` (use the TypeScript keywords, **not** `#private` — the target is ES2020 and `#` is down-levelled to WeakMap helpers that bloat the content script). Expose intent (`undo()`, `move(id, +1)`), not fields. State changes happen only inside the class; observers get read-only views.
- Prefer immutable value objects for data that is passed around (methods return a new instance); use an observable class (`Observable<T>`: `state`, `subscribe`, protected `set`) for state the UI renders.
- Keep invariants in the constructor/factory (`static from…`), so an invalid instance cannot exist.

**3. Dependency injection — the key to unit tests.**
- A class never reaches for globals in its logic: `chrome.*`, `fetch`, `document`/`window`, `crypto`, time and randomness come in through the constructor as small interfaces (`KeyValueStorage`, `Messenger`, `HttpClient`, `Clock`…) with the real implementation as the default wiring at the edge (`new ApiClient(API_HOST, globalThis.fetch.bind(globalThis))`). Thin adapter classes at the edge (`ChromeStorage`, `ChromeMessenger`, `ChromeContextMenus`) are the only places that touch `chrome.*`.
- Wiring (creating the object graph) happens in the entry points (`bg.ts`, `content.tsx`, `sidepanel.tsx`, `testhooks`) — not inside domain classes.

**4. Reuse: composition first, inheritance where it is a true *is-a*.**
- Compose small collaborators (`SseFrameReader` inside `ApiClient`, `SerialQueue` inside `ContextMenuController`). Look for an existing class before writing a second one with the same shape; if two classes repeat the same skeleton, extract a base.
- Use inheritance for polymorphic families: an abstract base with a template method and concrete subclasses (e.g. replacement targets `FieldTarget` / `EditableTarget` / `NullTarget` behind one `PageTarget` contract; the same `TestApi` implemented by the bg and by the harness page). Max two levels; never inherit just to share code; prefer the Null Object (`NullTarget`) to `if (!x)` branches in the callers.
- Classes may be reused across contexts (bg / content / panel) only if they import nothing context-specific; mind the budgets (`content.js` ≤ 100 KB) — check sizes after adding a class to the content script.

**5. Testability.**
- Write every new class so it can be tested without a browser: constructor-injected fakes, no hidden globals, no timers/`Date.now()`/`Math.random()` inside (inject them). Behaviour that can be verified on a class (validation, state transitions, parsing, ordering, quota/limit rules) gets a **unit test** next to it (`src/**/<name>.test.ts`) (Vitest, `npm run test:unit`; config `vitest.config.mts`, node environment — no DOM in unit tests, so DOM-touching code is covered by Playwright); the Playwright specs stay for what needs a real browser (replacement in real DOM, menu, panel, mini-window).
- Public surface = what tests call. If you need to reach into a private field to test, the class is cut wrongly.

**6. Working rules.**
- One primary class per file, the file named after it (see *Source layout*: `rephrase/session.ts` for `Session`, `rephrase/MiniWindow.tsx` for a component); small related helper classes may share the file.
- When you change code that still has the old style (functions over a shared subject, module state), refactor that part into a class as part of the change if it is within reasonable reach; otherwise note it in the change description. Never add new code in the old style.
- A refactoring to classes changes structure, not behaviour: keep `npm run test:e2e` green at every step, one commit per step.

## Commands

```bash
npm run dev          # watch build (development) → dist/
npm run build:dev    # one-off development build
npm run build        # production build → dist/
npm run typecheck    # tsc --noEmit (webpack's ts-loader also type-checks every build)
npm run test:unit     # Vitest: src/**/*.test.ts (pure classes with injected fakes)
npm run build:e2e    # test build → dist-e2e/ (API :8083, test hooks on, open shadow roots)
npm run test:e2e     # build:e2e + Playwright E2E (needs the backend's test server on :8083)
npx playwright install chromium   # once per machine
```

Manual: load `dist/` as an unpacked extension in Chrome (`chrome://extensions`).

API hosts (`process.env.APP_ENV` via webpack `DefinePlugin`): dev `http://localhost:8081`, test `http://localhost:8083` (the backend's test environment: fake LLM + dev endpoints), prod `https://preditrix.ai/apirephr`.

## Testing (agent feedback loop)

Native browser UI (context menu, real side panel container, Google consent screen) can't be driven by CDP tools — use the dev-only hooks instead:
- bg: `globalThis.__airephrTest` → `getMenu()`, `clickMenu(menuItemId, {tabUrlMatch, frameId?, selectionText?})` (no `frameId` = broadcast to all frames, silent ones without a selection; canvas case: `frameId: 0` + `selectionText`), `setAuth(auth|null)`, `getState()` (prefs + modes);
- `chrome-extension://<id>/test-harness.html` → `window.harness` (same API, for MCP `evaluate_script`);
- content: `data-airephr-state="generating|done|error|copy-only"` on the shadow host + console `[airephr] state=…`;
- side panel UI: open `chrome-extension://<id>/sidepanel.html` in a regular tab;
- signed-in user: `POST http://localhost:8083/_/dev/login` → `harness.setAuth(resp)`; reset DB: `POST /_/dev/reset`;
- test page: `http://localhost:8083/_/dev/test-page/` (served by the test server from `ext-test-page/`).

The `fake` provider output is deterministic: `[<modeId>|<lang>|<adjust|retry|->] <input text>`; `__FAIL__` in the text → stream error, `__SLOW__` → slow stream (Stop).

**1. Regression — Playwright** (`e2e/`, bundled Chromium only; branded Chrome 137+ ignores `--load-extension`): `npm run test:e2e`. Specs: `smoke`, `menu`, `replace`, `miniwindow`, `sidepanel`, `quota`, `toolbar`. On failure read traces/screenshots in `test-results/`.

**2. Exploratory — Chrome DevTools MCP** (`chrome-devtools-mcp` with `--categoryExtensions --isolated`, configured in your own MCP settings).

**Backend for checks:** the backend's local test server on :8083 (fake LLM + dev endpoints) — deterministic output, `__FAIL__` / `__SLOW__`, sign-in, quota and the context-menu hook. The test build `dist-e2e/` and Playwright use it too.

Steps with the test hooks (local server):
1. `npm run build:e2e`; start the local server in the background.
2. `install_extension` (absolute path to `dist-e2e/`) once per session → `list_extensions` for the id; after rebuilds `reload_extension`.
3. Open the test page, select text via `evaluate_script`, dispatch `contextmenu`.
4. Open `test-harness.html`, `evaluate_script`: `await harness.clickMenu('mode:corporate', {tabUrlMatch: 'localhost:8083'})`.
5. Verify with `take_screenshot` / `take_snapshot` / `list_console_messages`. Stop the server you started when done.

For pure layout work the side panel opens as a regular tab (`chrome-extension://<id>/sidepanel.html`); a `dev:server` with a mocked `chrome.*` is optional and not built. `dist-e2e/`, `test-results/`, `playwright-report/` are gitignored.

## Architecture

Three independent contexts communicate via `chrome.runtime` messages and `chrome.storage`:

```
bg.ts          Service worker (vanilla TS)
               - Prefs in chrome.storage.local: lang ('auto'), prov ('openai'), theme, auth (modes live in their own key `modes`)
               - Auth: launchWebAuthFlow (Google OAuth code flow)
               - Reads the local modes (`ModesRepository` → `ModeBook`) → rebuildMenu() (contextMenus); no network
               - contextMenus.onClicked: mode:<id> → MT.REPHRASE to the tab/frame; open-settings → sidePanel.open
               - action.onClicked → `handleActionClick`: sidePanel.open (synchronously) + `ToolbarRephraser` (reads the selection, rephrases with the last used mode, `lastMode` in storage); `openPanelOnActionClick` is off — no default_popup

content.tsx    Content script (all frames); session.ts = one rephrase session (stream → draft into the page → replace → state; Shorter/Longer/Retry/Mode are further generations of the same session, ↶/↷ walk its variants in `history.ts`), mount.tsx = lazy shadow host
               - 'contextmenu' listener captures the selection as a `PageTarget` (input/textarea offsets or Range)
               - On MT.REPHRASE: `Session` (deps injected in content.tsx) → POST /r/rephrase (SSE) → editable target: `target.draft(partial)` per chunk (≥ `target.draftInterval` apart) then `target.replace(result)`; otherwise the stream is shown in the window
               - MiniWindow, two layouts (`MiniState.inline`): **compact one row** for in-place results (no result area, no Copy): Stop while generating; −/+ (Shorter/Longer icons), ↻ Retry, <current mode name> ▾ (modes read from storage on open), <language code> ▾ (saves `prefs.lang` via MT.SET_PREFS and re-generates), ↶ Undo / ↷ Redo (always shown after a result, disabled at the ends of the variant chain), ⚙ (opens the side panel via MT.OPEN_PANEL), ×; a click into the selection's field/editor keeps the window open (`session.holds(path)`), any other outside click closes it; **full window** for what can't be placed on the page: result area + Copy + the same controls + the reason; error: Retry / Sign in (→ MT.OPEN_PANEL)
               - The `PageTarget` tracks the result on the page: `draft(text)` / `replace(text)` / `revert()` refuse if the page text no longer matches what it inserted last
               - Sends MT.REPHRASE_DONE after success (side panel refreshes usage)

sidepanel.tsx  Side panel page (sidepanel.html)
               - Account (sign in/out), usage bar, output language, provider, theme
               - Modes list + form: `ModesEditor` (Observable model over `ModesRepository`) + `ModeDraft`; components `ModesList` / `ModeForm` are thin views (local CRUD/reset/reorder in chrome.storage.local, for everyone)
               - After mode changes sends MT.MODES_CHANGED → bg rebuilds the menu from storage
```

Content script and side panel react to pref changes via `chrome.storage.onChanged` (no `SYNC_PREFS` broadcast).

### Message types — `MT` in `src/core/common.ts`
`GET_PREFS`, `SET_PREFS`, `START_AUTH`, `REPHRASE` (bg→content), `REPHRASE_DONE` (content→runtime), `OPEN_PANEL` (content→bg), `MODES_CHANGED` (panel→bg).

### Shared state — `src/panel/store.ts`
Zustand store for the side panel only (content script keeps its own minimal state for the mini-window). Contexts are separate JS realms — stores are not shared.

### Replacement engine — `src/replace/`
```
pagetarget.ts     abstract PageTarget: original text, replace(text) / draft(text) = verify → write → remember (template method), revert() = the text from before the generation, adopt() = take over the user's edit (via protected locate()), holds(path), rect(); EditResult/fail
capture.ts        captureTarget(event) / targetFromSelection(): the selection on 'contextmenu' (capture phase) → the right PageTarget
fieldtarget.ts    FieldTarget — input/textarea: setSelectionRange + execCommand('insertText'); fallback setRangeText + InputEvent
editabletarget.ts EditableTarget — contenteditable: restore Range + execCommand('insertText'); fallback deleteContents/insertNode + input event; live Range tracks the result
nulltarget.ts     NullTarget — unreachable selection (canvas…) or plain page text: every write is refused → the full window with Copy
dom.ts            pure helpers: squash, normalizeWs, rangeRect
relocate.ts       relocate(): where the region is after the user's edit (prefix/suffix diff) — for PageTarget.adopt()
```
Other classes around it: `Session` (extends `Observable<MiniState>`; ports injected via `SessionDeps`), `SelectedText` (trimmed text + padding), `ModeBook` / `ModesRepository`, `Observable`, `SerialQueue`, ports `KeyValueStorage` / `Messenger` (`ports.ts`) with Chrome adapters (`chrome-adapters.ts`); test doubles in `src/testing/`.
Impossible cases (canvas editors like Google Docs, cross-origin iframes, closed shadow DOM, readonly fields, edited-meanwhile) → result shown in MiniWindow with Copy.

## Data flows

### Rephrase
1. User selects text → right click → OpenRephR → mode.
2. bg looks the mode up in the local store and sends `MT.REPHRASE {modeId, instruction, selectionText}` to `info.frameId`.
3. Content script validates length (≤ 5000), opens MiniWindow ("generating"), POSTs `/r/rephrase`.
4. SSE frames `{"i","c"}` are appended in the MiniWindow; parse robustly (buffer until `\n\n`). Final frame `{"i":N,"done":true,"pct":P}`.
5. Editable selection: chunks are written into the page as drafts while streaming; on completion `PageTarget.replace()` commits the final text (one undo step), MiniWindow → "done". A refused write (readonly, edited meanwhile, an editor that won't take it) or an unreachable / plain-text selection → "copy-only" in the full window (drafts undone, the page untouched). Stop / close / a stream error = `AbortController.abort()` + `PageTarget.revert()`.
6. Before every window action the session adopts the user's edits of the region as a variant of its own. Shorter/Longer send the *text on the page* with `adjust`; Retry (with `retry: true`), Mode and Language send the *source* (the original, or the user's edit the variant came from); each streams over the current text in the page and becomes a new variant (dropping the undone ones). ↶/↷ write the previous/next variant (the original is the bottom in place; v1 in the full window); a refused write → full window.

### Auth
1. Side panel → `MT.START_AUTH` → bg `launchWebAuthFlow` → returns `{code, redirectUri}`.
2. Side panel POSTs `/u/auth` → `AuthResponse {accessCode, userEmail, userName}`.
3. Saved to prefs. Sign out = remove `auth`. (Modes are local and unaffected by sign-in.)


`modes/modebook.ts` (`ModeBook`, immutable; persisted by `ModesRepository` in `chrome.storage.local.modes`) holds the 4 built-in modes (ids `corporate`, `conversational`, `casual`, `slang`; texts in `_locales/en/messages.json`) plus the user's overrides, order and custom modes (`c<n>`, ≤ 10) in `chrome.storage.local.modes`. There is no modes API: a request carries the mode's style description (`instruction`, ≤ 300 chars) and an optional `modeId` label.

## API (backend server)

```
GET    /_/health
POST   /u/auth            { code, redirectUri } → { accessCode, userEmail, userName }
GET    /r/usage           → { pct }
POST   /r/rephrase        SSE; { text, instruction, modeId?, lang, prov, adjust?, retry? }

# dev/test only (DEV_ENABLED=true)
POST   /_/dev/login       { email, name } → AuthResponse (no Google)
POST   /_/dev/reset       wipe RephrUsers (sessions cascade)
POST   /_/dev/set-usage   { userId, monthlyCostCents }
GET    /_/dev/test-page/  serves ext-test-page/
```

Auth header: `X-User-Token: <accessCode>` (a session token issued by the server; absent/unknown = anonymous user, identified by IP).
Errors before the stream are JSON `{code, message}`; the UI maps each code to a message (`session.ts`; 400 empty_instruction / instruction_too_long, 402 quota_exceeded, 413 text_too_long, …).
