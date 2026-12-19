// Ports: the small interfaces through which domain classes reach the browser. The only
// implementations that touch `chrome.*` are the adapters in chrome-adapters.ts; tests use the
// in-memory fakes from src/testing/.

/** Changed keys of a storage area: the new value, `undefined` when the key was removed. */
export type StorageChanges = Record<string, { newValue?: unknown }>;

export interface KeyValueStorage {
  get(keys: string | string[]): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(keys: string | string[]): Promise<void>;
  /** Call `listener` after every change made by anyone (this context, bg, the panel…). Returns unsubscribe. */
  subscribe(listener: (changes: StorageChanges) => void): () => void;
}

/** A `chrome.runtime` message: `type` is one of `MT`. */
export interface Message {
  type: string;
  [field: string]: unknown;
}

export interface Messenger {
  /** Send to the extension's other contexts (bg, side panel) and resolve with the reply, if any. */
  send<R = void>(message: Message): Promise<R>;
}

/** Puts the content script into a tab's frames (one frame id, or every frame). Rejects when not allowed. */
export interface ScriptInjector {
  inject(tabId: number, frames: number | 'all'): Promise<void>;
}

/** The text selected in a tab, and the frame that holds it. */
export interface FrameSelection {
  frameId: number;
  text: string;
}

/** Reads the current selection of a tab (a toolbar click grants `activeTab`). Resolves `null` when there is none or the page is off limits. */
export interface SelectionReader {
  read(tabId: number): Promise<FrameSelection | null>;
}

/** Sends a message to the content script of a tab: to one frame, or to every frame. Rejects when nobody answers. */
export interface TabMessenger {
  send(tabId: number, message: Message, frameId?: number): Promise<void>;
}
