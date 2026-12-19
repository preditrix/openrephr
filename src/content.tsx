// Content script. There is no static injection: bg injects this file into the clicked frame after a
// context-menu click (`activeTab`), so it runs again on every click — the guard below keeps the
// listener single. Budget: content.js <= 100 KB — no heavy dependencies. Creates no DOM until the
// user triggers a rephrase (mount.tsx).
import {streamRephrase} from './api/api';
import {ChromeMessenger, ChromeStorage} from './core/chrome-adapters';
import {MT} from './core/common';
import {LastModeStore} from './modes/lastmode';
import {ModesRepository} from './modes/modesrepository';
import {mount} from './rephrase/mount';
import {targetFromSelection} from './replace/capture';
import {NullTarget} from './replace/nulltarget';
import {Session, SessionDeps} from './rephrase/session';

interface RephraseMsg {
  type: typeof MT.REPHRASE;
  modeId: string;
  modeName: string;
  instruction: string;
  selectionText?: string; // Chrome's info.selectionText (absent in test-hook broadcasts)
}

// Wiring: the real browser behind the session's ports.
const storage = new ChromeStorage();
const deps: SessionDeps = {
  modes: new ModesRepository(storage),
  lastMode: new LastModeStore(storage),
  messenger: new ChromeMessenger(),
  rephrase: streamRephrase,
  prefersDark: () => window.matchMedia('(prefers-color-scheme: dark)').matches,
  now: () => performance.now(),
};

function onRephrase(msg: RephraseMsg): void {
  // The selection is read now, right after the menu click: fields keep their selection range, an
  // editor keeps its Range. What Chrome saw (`selectionText`) is the fallback for anything unreachable.
  const chromeText = msg.selectionText ?? '';
  const target = targetFromSelection();

  const text = target?.original ?? chromeText;
  // Test broadcasts reach frames that have no selection: stay silent there. In the real flow bg
  // targets one frame and `selectionText` is always set (canvas editors → copy-only).
  if (!text.trim()) return;

  const session = new Session({ target: target ?? new NullTarget(text), modeId: msg.modeId, modeName: msg.modeName, instruction: msg.instruction }, deps);
  mount(session); // the window appears with the first state (once the theme is known)
  void session.run();
}

// bg injects this script on every menu click; the isolated world of the frame survives between
// injections, so a marker there says the listener is already registered.
const MARK = '__airephrContent';
const world = globalThis as unknown as Record<string, boolean | undefined>;
if (!world[MARK]) {
  world[MARK] = true;
  chrome.runtime.onMessage.addListener((msg: { type: string }, _sender, sendResponse) => {
    if (msg.type === MT.REPHRASE) {
      onRephrase(msg as RephraseMsg);
      sendResponse(true); // delivered — bg shows its "can't run on this page" badge only when nobody answers
    }
    return false;
  });
}
