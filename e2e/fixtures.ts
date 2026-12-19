import {
    type BrowserContext,
    chromium,
    expect,
    type Frame,
    type Page,
    test as base,
    type Worker
} from '@playwright/test';
import path from 'node:path';

export const API = 'http://localhost:8083';
export const TEST_PAGE = `${API}/_/dev/test-page/`;
const EXT_PATH = path.resolve(__dirname, '..', 'dist-e2e');

export interface AuthResponse {
  accessCode: string;
  userEmail: string;
  userName: string;
}

interface Fixtures {
  context: BrowserContext;
  sw: Worker; // the extension's service worker (`sw.evaluate` reaches globalThis.__airephrTest)
  extId: string;
  /** Open the side panel UI in a regular tab (the real panel container can't be driven by CDP). */
  openPanel: () => Promise<Page>;
  /** Sign in without Google: the test server's /_/dev/login + the bg test hook. */
  loginAs: (email: string, name?: string) => Promise<AuthResponse>;
}

export const test = base.extend<Fixtures>({
  // Playwright's bundled Chromium only: branded Chrome 137+ ignores --load-extension.
  context: async ({}, use) => {
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      args: [`--disable-extensions-except=${EXT_PATH}`, `--load-extension=${EXT_PATH}`],
    });
    await use(context);
    await context.close();
  },

  sw: async ({ context }, use) => {
    const sw = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
    await use(sw);
  },

  extId: async ({ sw }, use) => {
    await use(new URL(sw.url()).host);
  },

  openPanel: async ({ context, extId }, use) => {
    await use(async () => {
      const page = await context.newPage();
      await page.goto(`chrome-extension://${extId}/sidepanel.html`);
      return page;
    });
  },

  loginAs: async ({ sw, request }, use) => {
    await use(async (email, name = 'E2E User') => {
      const res = await request.post(`${API}/_/dev/login`, { data: { email, name } });
      expect(res.ok()).toBeTruthy();
      const auth = (await res.json()) as AuthResponse;
      await sw.evaluate((a) => (globalThis as any).__airephrTest.setAuth(a), auth);
      return auth;
    });
  },
});

export { expect };

/** Fresh server state: wipes users/sessions of the rsrv test DB (SQLite only — never run against MariaDB). */
export async function resetServer(): Promise<void> {
  const res = await fetch(`${API}/_/dev/reset`, { method: 'POST' });
  if (!res.ok) throw new Error(`/_/dev/reset failed: ${res.status}`);
}

/** Set a user's monthly spend (dev endpoint); no `userId` = the caller's own anonymous key. */
export async function setUsage(monthlyCostCents: number, userId = ''): Promise<void> {
  const res = await fetch(`${API}/_/dev/set-usage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId, monthlyCostCents }),
  });
  if (!res.ok) throw new Error(`/_/dev/set-usage failed: ${res.status}`);
}

/** The shared anonymous key may be exhausted by quota specs; put it back. */
export const resetAnonUsage = (): Promise<void> => setUsage(0);

/** Substring of the test page's URL: how bg's test hook finds the tab (`tab.url` is readable through the test builds' localhost host permission). */
export const TAB_MATCH = new URL(API).host;

type PageOrFrame = Page | Frame;

/**
 * Select [start, end) of a target's text and fire `contextmenu` on it, like a right click does
 * (page handlers see the same events as on a real right click). Returns the selected text. The
 * selection simply stays in place: the content script is injected and reads it after the menu click.
 */
export async function selectRange(where: PageOrFrame, id: string, start: number, end: number): Promise<string> {
  return where.evaluate(
    ({ id, start, end }) => {
      const el = document.getElementById(id)!;
      let selected: string;
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
        el.focus();
        el.setSelectionRange(start, end);
        selected = el.value.slice(start, end);
      } else {
        const text = document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode()!;
        const range = document.createRange();
        range.setStart(text, start);
        range.setEnd(text, end);
        const sel = window.getSelection()!;
        sel.removeAllRanges();
        sel.addRange(range);
        selected = range.toString();
      }
      el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 }));
      return selected;
    },
    { id, start, end },
  );
}

/**
 * Click a context-menu item through bg's test hook (the same code path as contextMenus.onClicked).
 * Retries briefly: right after navigation the tab may not be known to bg yet.
 */
export async function clickMenu(
  sw: Worker,
  menuItemId: string,
  opts: { frameId?: number; selectionText?: string } = {},
): Promise<void> {
  let last: unknown;
  for (let attempt = 0; attempt < 20; attempt++) {
    try {
      await sw.evaluate(
        ({ menuItemId, opts, tabUrlMatch }) => (globalThis as any).__airephrTest.clickMenu(menuItemId, { tabUrlMatch, ...opts }),
        { menuItemId, opts, tabUrlMatch: TAB_MATCH },
      );
      return;
    } catch (e) {
      last = e;
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  throw last;
}

/** Click the toolbar button through bg's test hook (the same code path as action.onClicked); resolves whether a request was delivered. */
export function clickAction(sw: Worker): Promise<boolean> {
  return sw.evaluate((tabUrlMatch) => (globalThis as any).__airephrTest.clickAction({ tabUrlMatch }) as Promise<boolean>, TAB_MATCH);
}

/** The mini-window's host element; its `data-airephr-state` mirrors the state (test builds). */
export const miniHost = (where: PageOrFrame) => where.locator('[data-airephr-host]');

export const expectState = (where: PageOrFrame, state: 'generating' | 'done' | 'error' | 'copy-only') =>
  expect(miniHost(where)).toHaveAttribute('data-airephr-state', state);

/** A button of the mini-window by its accessible name. */
export const miniButton = (where: PageOrFrame, name: string) => where.locator('.mw').getByRole('button', { name, exact: true });

/** What the fake LLM backend returns (rsrv/src/llm.rs FakeAdapter). */
export const fake = (modeId: string, text: string, lang = 'auto', tag = '-') => `[${modeId}|${lang}|${tag}] ${text}`;
