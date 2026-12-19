// Service worker (vanilla TS — no Preact here). Owns the prefs in chrome.storage.local, runs the
// Google OAuth window, builds the context menu from the local modes, opens the side panel.
import {launchWebAuthFlow} from './api/auth';
import {defPrefs, MT, PrefsMessage, PrefsPatch, UserPrefs} from './core/common';
import {ChromeScriptInjector, ChromeSelectionReader, ChromeStorage, ChromeTabMessenger} from './core/chrome-adapters';
import {S} from './core/strings';
import {LastModeStore} from './modes/lastmode';
import {ModesRepository} from './modes/modesrepository';
import {RephraseInjector, rephraseMessage} from './rephrase/injector';
import {ToolbarRephraser} from './rephrase/toolbarrephraser';
import {ActionClickOpts, installTestHooks, MenuClickOpts, MenuItemModel} from './devtools/testhooks';

const storage = new ChromeStorage();
const modes = new ModesRepository(storage);
const injector = new RephraseInjector(new ChromeScriptInjector(), new ChromeTabMessenger());
const toolbar = new ToolbarRephraser(new ChromeSelectionReader(), injector, modes, new LastModeStore(storage));

const PREF_KEYS = [...Object.keys(defPrefs), 'auth'];

export async function readPrefs(): Promise<UserPrefs> {
  const stored = await chrome.storage.local.get(PREF_KEYS);
  return { ...defPrefs, ...stored };
}

/** Merge a patch into storage; `null` values remove their key. */
export async function savePrefs(patch: PrefsPatch): Promise<void> {
  const set: Record<string, unknown> = {};
  const remove: string[] = [];
  for (const [k, v] of Object.entries(patch)) {
    if (!PREF_KEYS.includes(k)) continue; // ignore unknown keys
    if (v === null || v === undefined) remove.push(k);
    else set[k] = v;
  }
  if (remove.length) await chrome.storage.local.remove(remove);
  if (Object.keys(set).length) await chrome.storage.local.set(set);
}

// ── Context menu ───────────────────────────────────────────────────────────────────────────────
// "<actionTitle>" ▸ one item per mode (in the user's order) ─── "Open settings…". Shown only for
// selected text on http(s) pages; the content script is injected on demand after the click (activeTab).

const MENU_ROOT = 'airephr'; // item id (internal name kept)
const MENU_SEPARATOR = 'airephr-separator';
const MENU_SETTINGS = 'open-settings';
const MODE_PREFIX = 'mode:';
const MENU_PAGES = ['http://*/*', 'https://*/*'];

/** chrome.contextMenus has no getter: the built menu is kept in memory (also served to test hooks). */
let menuModel: MenuItemModel[] = [];
let rebuilding: Promise<void> = Promise.resolve();

const createItem = (props: chrome.contextMenus.CreateProperties): Promise<void> =>
  new Promise((resolve, reject) =>
    chrome.contextMenus.create(props, () => {
      const err = chrome.runtime.lastError;
      err ? reject(new Error(err.message)) : resolve();
    }),
  );

async function doRebuild(): Promise<void> {
  const list = (await modes.load()).list();
  const items: MenuItemModel[] = [
    { id: MENU_ROOT, title: S.actionTitle }, // shared with action.default_title
    ...list.map((m) => ({ id: MODE_PREFIX + m.id, title: m.name, parentId: MENU_ROOT })),
    { id: MENU_SEPARATOR, title: '', parentId: MENU_ROOT, type: 'separator' as const },
    { id: MENU_SETTINGS, title: S.openSettingsMenu, parentId: MENU_ROOT },
  ];
  await chrome.contextMenus.removeAll();
  for (const { id, title, parentId, type } of items) {
    await createItem({ id, title, parentId, type, contexts: ['selection'], documentUrlPatterns: MENU_PAGES });
  }
  menuModel = items;
}

/** Rebuild the menu from storage. Calls are serialized: overlapping removeAll/create would collide on ids. */
export function rebuildMenu(): Promise<void> {
  const log = (e: unknown) => console.error('[airephr] menu rebuild failed:', e);
  rebuilding = rebuilding.then(doRebuild).catch(log);
  return rebuilding;
}

async function sendRephrase(modeId: string, info: MenuClickInfo, tab: chrome.tabs.Tab): Promise<void> {
  const mode = (await modes.load()).get(modeId);
  if (!mode || tab.id === undefined) return;
  const msg = rephraseMessage(mode, info.selectionText ?? '');
  // The content script is injected on demand into the right-clicked frame (`activeTab` is granted by
  // the menu click); without a frameId — every frame (test hook).
  if (await injector.dispatch(tab.id, msg, info.frameId)) return;
  // Nobody could be reached (a restricted page such as the Web Store or a PDF viewer).
  void chrome.action.setBadgeText({ tabId: tab.id, text: '!' });
  void chrome.action.setTitle({ tabId: tab.id, title: S.cantRunHere });
}

export type MenuClickInfo = Pick<chrome.contextMenus.OnClickData, 'menuItemId' | 'selectionText'> & { frameId?: number };

/** The single click path: contextMenus.onClicked and the test hook both call this. */
export function handleMenuClick(info: MenuClickInfo, tab?: chrome.tabs.Tab): Promise<void> | void {
  const id = String(info.menuItemId);
  if (id === MENU_SETTINGS) {
    // Must be called synchronously inside the user-gesture handler — no await before it.
    if (tab?.id !== undefined) chrome.sidePanel.open({ tabId: tab.id }).catch((e) => console.warn('[airephr] sidePanel.open:', e));
    return;
  }
  if (id.startsWith(MODE_PREFIX) && tab) return sendRephrase(id.slice(MODE_PREFIX.length), info, tab);
}

// Top-level registration: the service worker is woken up by these events.
chrome.contextMenus.onClicked.addListener((info, tab) => void handleMenuClick(info, tab));
chrome.runtime.onInstalled.addListener(() => void rebuildMenu());
chrome.runtime.onStartup.addListener(() => void rebuildMenu());
modes.watch(() => void rebuildMenu());

// ── Toolbar button ─────────────────────────────────────────────────────────────────────────────
// There is no popup: a click opens the side panel and, when text is selected on the page,
// rephrases it with the mode used last (the click grants `activeTab` for that tab).

/** The single click path: action.onClicked and the test hook both call this. */
export function handleActionClick(tab: chrome.tabs.Tab): Promise<boolean> {
  if (tab.id === undefined) return Promise.resolve(false);
  // Must be called synchronously inside the user-gesture handler — no await before it.
  chrome.sidePanel.open({ tabId: tab.id }).catch((e) => console.warn('[airephr] sidePanel.open:', e));
  return toolbar.run(tab.id).catch((e) => {
    console.warn('[airephr] toolbar rephrase:', e);
    return false;
  });
}

chrome.action.onClicked.addListener((tab) => void handleActionClick(tab));
// `openPanelOnActionClick` would swallow action.onClicked; the setting persists in the browser, so
// it is switched off explicitly (older versions turned it on).
void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false });

// ── Messages ───────────────────────────────────────────────────────────────────────────────────
chrome.runtime.onMessage.addListener((event: PrefsMessage | { type: string }, sender, sendResponse) => {
  switch (event.type) {
    case MT.OPEN_PANEL:
      // The click in the mini-window is the user gesture: open synchronously, no await before it.
      if (sender.tab?.id !== undefined) {
        chrome.sidePanel.open({ tabId: sender.tab.id }).catch((e) => console.warn('[airephr] sidePanel.open:', e));
      }
      return false;

    case MT.GET_PREFS:
      void readPrefs().then(sendResponse);
      return true; // async response

    case MT.SET_PREFS:
      savePrefs((event as PrefsMessage).msg ?? {}).then(
        () => sendResponse(true),
        (e) => {
          console.error('[airephr] SET_PREFS failed:', e);
          sendResponse(false);
        },
      );
      return true;

    case MT.START_AUTH:
      launchWebAuthFlow().then(
        (result) => sendResponse({ result }),
        (e) => {
          console.error('[airephr] START_AUTH failed:', e);
          sendResponse({ result: null });
        },
      );
      return true;

    case MT.MODES_CHANGED: // the panel edited the modes (also caught by storage.onChanged)
      void rebuildMenu();
      return false;
  }
  return false;
});

// ── Test hooks ─────────────────────────────────────────────────────────────────────────────────
// Dev/test builds only: dead code in the prod bundle (APP_ENV is a build-time constant).
if (process.env.APP_ENV !== 'PROD') {
  /** bg has no `tabs` permission: `tab.url` is visible only for the test builds' localhost host permission. */
  const findTab = async (urlMatch: string): Promise<chrome.tabs.Tab> => {
    const tab = (await chrome.tabs.query({})).find((t) => t.id !== undefined && t.url?.includes(urlMatch));
    if (!tab) throw new Error(`no tab with a URL containing "${urlMatch}"`);
    return tab;
  };

  installTestHooks({
    setAuth: (auth) => savePrefs({ auth }),
    getState: async () => ({ prefs: await readPrefs(), modes: (await modes.load()).list() }),
    getMenu: async () => {
      await rebuilding; // an install/startup rebuild may still be running
      if (!menuModel.length) await rebuildMenu();
      return menuModel;
    },
    clickMenu: async (menuItemId: string, opts: MenuClickOpts) => {
      const tab = await findTab(opts.tabUrlMatch);
      await handleMenuClick({ menuItemId, frameId: opts.frameId, selectionText: opts.selectionText }, tab);
    },
    clickAction: async (opts: ActionClickOpts) => handleActionClick(await findTab(opts.tabUrlMatch)),
  });
}
