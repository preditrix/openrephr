// DEV/TEST BUILDS ONLY. Imported by bg.ts behind `process.env.APP_ENV !== 'PROD'`; the
// whole file must be absent from the prod bundle (grep dist/ for __airephrTest after `npm run build`).
import {AuthResponse, UserPrefs} from '../core/common';
import {ResolvedMode} from '../modes/modebook';

export const TEST_MT = {
  SET_AUTH: 'TEST_SET_AUTH',
  GET_STATE: 'TEST_GET_STATE',
  GET_MENU: 'TEST_GET_MENU',
  CLICK_MENU: 'TEST_CLICK_MENU',
  CLICK_ACTION: 'TEST_CLICK_ACTION',
} as const;

/** One entry of bg's in-memory copy of the context menu. */
export interface MenuItemModel {
  id: string;
  title: string;
  parentId?: string;
  type?: 'separator';
}

export interface MenuClickOpts {
  /** Substring of the tab's URL (bg has no `tabs` permission; `tab.url` is visible via the test builds' localhost host permission). */
  tabUrlMatch: string;
  /** Frame to deliver to; omit to broadcast to every frame (frames without a selection stay silent). */
  frameId?: number;
  /** Chrome's info.selectionText; omit when the page holds a real selection. */
  selectionText?: string;
}

export interface ActionClickOpts {
  /** Substring of the tab's URL, like `MenuClickOpts.tabUrlMatch`. */
  tabUrlMatch: string;
}

/** What bg exposes to tests. */
export interface TestApi {
  setAuth(auth: AuthResponse | null): Promise<void>;
  getState(): Promise<{ prefs: UserPrefs; modes: ResolvedMode[] }>;
  getMenu(): Promise<MenuItemModel[]>;
  /** Runs the same code as contextMenus.onClicked (handleMenuClick). */
  clickMenu(menuItemId: string, opts: MenuClickOpts): Promise<void>;
  /** Runs the same code as action.onClicked (handleActionClick); resolves whether a rephrase request was delivered. */
  clickAction(opts: ActionClickOpts): Promise<boolean>;
}

/** `globalThis.__airephrTest` (Playwright: sw.evaluate) + TEST_* messages (test-harness page, MCP). */
export function installTestHooks(api: TestApi): void {
  (globalThis as unknown as { __airephrTest: TestApi }).__airephrTest = api;

  chrome.runtime.onMessage.addListener(
    (event: { type: string; auth?: AuthResponse | null; menuItemId?: string; opts?: MenuClickOpts & ActionClickOpts }, _sender, sendResponse) => {
      switch (event.type) {
        case TEST_MT.SET_AUTH:
          void api.setAuth(event.auth ?? null).then(() => sendResponse(true));
          return true;
        case TEST_MT.GET_STATE:
          void api.getState().then(sendResponse);
          return true;
        case TEST_MT.GET_MENU:
          void api.getMenu().then(sendResponse);
          return true;
        case TEST_MT.CLICK_MENU:
          api.clickMenu(event.menuItemId!, event.opts!).then(
            () => sendResponse({ ok: true }),
            (e) => sendResponse({ ok: false, error: String(e) }),
          );
          return true;
        case TEST_MT.CLICK_ACTION:
          api.clickAction(event.opts!).then(
            (delivered) => sendResponse({ ok: true, delivered }),
            (e) => sendResponse({ ok: false, error: String(e) }),
          );
          return true;
      }
      return false;
    },
  );
}
