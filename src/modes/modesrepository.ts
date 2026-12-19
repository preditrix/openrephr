// Persists the ModeBook in chrome.storage.local (key MODES_KEY) and tells observers about changes
// made anywhere (this context, the side panel, bg). Edits are serialized read-modify-write cycles,
// so two quick edits can't overwrite each other.
import {ModeBook, MODES_KEY} from './modebook';
import {Observable} from '../core/observable';
import {KeyValueStorage} from '../core/ports';
import {SerialQueue} from '../core/serialqueue';

export class ModesRepository extends Observable<ModeBook> {
  private queue = new SerialQueue();

  constructor(private storage: KeyValueStorage) {
    super(ModeBook.empty());
  }

  /** Read the book from storage (always fresh: a service worker may have been restarted) and publish it. */
  async load(): Promise<ModeBook> {
    const stored = await this.storage.get(MODES_KEY);
    const book = ModeBook.from(stored[MODES_KEY]);
    this.setState(book);
    return book;
  }

  /** Apply `change` to the stored book and save the result. Resolves with the saved book. */
  update(change: (book: ModeBook) => ModeBook): Promise<ModeBook> {
    return this.queue.run(async () => {
      const book = change(await this.load());
      await this.storage.set({ [MODES_KEY]: book.toJSON() });
      this.setState(book);
      return book;
    });
  }

  /**
   * Follow changes of the stored book (made by other contexts — and by our own `update`): `state`
   * is refreshed, observers are notified and `onChange` (if given) is called. Unlike `subscribe`,
   * a plain `load()` never triggers it, so it is safe to `load()` from `onChange`. Returns unsubscribe.
   */
  watch(onChange?: (book: ModeBook) => void): () => void {
    return this.storage.subscribe((changes) => {
      if (!(MODES_KEY in changes)) return;
      const book = ModeBook.from(changes[MODES_KEY].newValue);
      this.setState(book);
      onChange?.(book);
    });
  }
}
