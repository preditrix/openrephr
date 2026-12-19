// DEV/TEST BUILDS ONLY — entry of test-harness.html (webpack adds it only when not PROD).
// An extension page that exposes the bg test API as `window.harness`: Chrome DevTools MCP's
// evaluate_script runs in pages, not in the service worker.
import {AuthResponse} from './core/common';
import {ActionClickOpts, MenuClickOpts, TEST_MT, TestApi} from './devtools/testhooks';

const harness: TestApi = {
  setAuth: (auth: AuthResponse | null) => chrome.runtime.sendMessage({ type: TEST_MT.SET_AUTH, auth }),
  getState: () => chrome.runtime.sendMessage({ type: TEST_MT.GET_STATE }),
  getMenu: () => chrome.runtime.sendMessage({ type: TEST_MT.GET_MENU }),
  clickMenu: async (menuItemId: string, opts: MenuClickOpts) => {
    const reply = await chrome.runtime.sendMessage({ type: TEST_MT.CLICK_MENU, menuItemId, opts });
    if (!reply?.ok) throw new Error(reply?.error ?? 'clickMenu failed');
  },
  clickAction: async (opts: ActionClickOpts) => {
    const reply = await chrome.runtime.sendMessage({ type: TEST_MT.CLICK_ACTION, opts });
    if (!reply?.ok) throw new Error(reply?.error ?? 'clickAction failed');
    return reply.delivered;
  },
};

(window as unknown as { harness: TestApi }).harness = harness;
document.getElementById('status')!.textContent = 'harness ready';
