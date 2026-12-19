// Test double (unit tests only — never imported by production code, so it stays out of the bundles).
import {KeyValueStorage, StorageChanges} from '../core/ports';

export class MemoryStorage implements KeyValueStorage {
  private data = new Map<string, unknown>();
  private listeners = new Set<(changes: StorageChanges) => void>();

  constructor(initial: Record<string, unknown> = {}) {
    Object.entries(initial).forEach(([k, v]) => this.data.set(k, v));
  }

  async get(keys: string | string[]): Promise<Record<string, unknown>> {
    const out: Record<string, unknown> = {};
    for (const key of [keys].flat()) if (this.data.has(key)) out[key] = this.data.get(key);
    return out;
  }

  async set(items: Record<string, unknown>): Promise<void> {
    const changes: StorageChanges = {};
    for (const [key, value] of Object.entries(items)) {
      this.data.set(key, structuredClone(value)); // like chrome.storage: a copy, never the caller's object
      changes[key] = { newValue: value };
    }
    this.emit(changes);
  }

  async remove(keys: string | string[]): Promise<void> {
    const changes: StorageChanges = {};
    for (const key of [keys].flat()) if (this.data.delete(key)) changes[key] = {};
    this.emit(changes);
  }

  subscribe(listener: (changes: StorageChanges) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Test helper: what is stored under `key` right now. */
  peek(key: string): unknown {
    return this.data.get(key);
  }

  private emit(changes: StorageChanges): void {
    if (Object.keys(changes).length) this.listeners.forEach((l) => l(changes));
  }
}
