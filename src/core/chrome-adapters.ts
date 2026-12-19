// Thin adapters from the ports (ports.ts) to the Chrome extension APIs. No logic here — keep it
// that way, this is the part that unit tests do not cover.
import {
    FrameSelection,
    KeyValueStorage,
    Message,
    Messenger,
    ScriptInjector,
    SelectionReader,
    StorageChanges,
    TabMessenger
} from './ports';

/** `chrome.storage.local`. */
export class ChromeStorage implements KeyValueStorage {
  get(keys: string | string[]): Promise<Record<string, unknown>> {
    return chrome.storage.local.get(keys);
  }

  set(items: Record<string, unknown>): Promise<void> {
    return chrome.storage.local.set(items);
  }

  remove(keys: string | string[]): Promise<void> {
    return chrome.storage.local.remove(keys);
  }

  subscribe(listener: (changes: StorageChanges) => void): () => void {
    const onChanged = (changes: StorageChanges, area: string) => {
      if (area === 'local') listener(changes);
    };
    chrome.storage.onChanged.addListener(onChanged);
    return () => chrome.storage.onChanged.removeListener(onChanged);
  }
}

/** `chrome.runtime.sendMessage`. */
export class ChromeMessenger implements Messenger {
  send<R = void>(message: Message): Promise<R> {
    return chrome.runtime.sendMessage(message);
  }
}

/** `chrome.scripting.executeScript` with the bundled content script (allowed by `activeTab` after a menu click). */
export class ChromeScriptInjector implements ScriptInjector {
  async inject(tabId: number, frames: number | 'all'): Promise<void> {
    const target = frames === 'all' ? { tabId, allFrames: true } : { tabId, frameIds: [frames] };
    await chrome.scripting.executeScript({ target, files: ['content.js'] });
  }
}

/** Runs inside the page (serialized by `executeScript`, so it must not use anything from this module). */
function selectedTextInPage(): string {
  const field = document.activeElement;
  if ((field instanceof HTMLInputElement && field.type !== 'password') || field instanceof HTMLTextAreaElement) {
    try {
      const { selectionStart: from, selectionEnd: to } = field;
      if (from !== null && to !== null && from !== to) return field.value.slice(from, to); // a field's selection is not in getSelection() everywhere
    } catch {
      // input types without a selection range (email, number…): fall through to the document selection
    }
  }
  return window.getSelection()?.toString() ?? '';
}

/** `chrome.scripting.executeScript` with a one-line function (allowed by `activeTab` after a toolbar click). */
export class ChromeSelectionReader implements SelectionReader {
  async read(tabId: number): Promise<FrameSelection | null> {
    const results = await this.execute({ tabId, allFrames: true }).catch(() => this.execute({ tabId, frameIds: [0] })).catch(() => []);
    for (const { frameId, result } of results) {
      if (typeof result === 'string' && result.trim()) return { frameId, text: result };
    }
    return null;
  }

  private execute(target: chrome.scripting.InjectionTarget) {
    return chrome.scripting.executeScript({ target, func: selectedTextInPage });
  }
}

/** `chrome.tabs.sendMessage`. */
export class ChromeTabMessenger implements TabMessenger {
  async send(tabId: number, message: Message, frameId?: number): Promise<void> {
    await chrome.tabs.sendMessage(tabId, message, frameId === undefined ? {} : { frameId });
  }
}
