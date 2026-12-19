// The mode the user used last (a menu click or a switch in the mini-window): the toolbar button
// rephrases the selection with it. Only the id is kept; a deleted mode just falls back to the first one.
import {KeyValueStorage} from '../core/ports';

export const LAST_MODE_KEY = 'lastMode';

export class LastModeStore {
  constructor(private storage: KeyValueStorage) {}

  async get(): Promise<string | undefined> {
    const id = (await this.storage.get(LAST_MODE_KEY))[LAST_MODE_KEY];
    return typeof id === 'string' ? id : undefined;
  }

  set(id: string): Promise<void> {
    return this.storage.set({ [LAST_MODE_KEY]: id });
  }
}
