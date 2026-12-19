// The toolbar button: next to opening the side panel it rephrases the current selection (if any)
// with the mode used last, exactly like a context-menu click on that mode. The click grants
// `activeTab`, which is what lets bg read the selection and inject the content script.
import {SelectionReader} from '../core/ports';
import {Mode} from '../modes/modebook';
import {LastModeStore} from '../modes/lastmode';
import {ModesRepository} from '../modes/modesrepository';
import {RephraseInjector, rephraseMessage} from './injector';

export class ToolbarRephraser {
  constructor(
    private readonly selection: SelectionReader,
    private readonly injector: RephraseInjector,
    private readonly modes: ModesRepository,
    private readonly lastMode: LastModeStore,
  ) {}

  /** Resolves whether a request was delivered (`false`: nothing selected, restricted page, nobody listening). */
  async run(tabId: number): Promise<boolean> {
    const selected = await this.selection.read(tabId);
    if (!selected) return false;
    return this.injector.dispatch(tabId, rephraseMessage(await this.pickMode(), selected.text), selected.frameId);
  }

  /** The last used mode; the first one of the user's list when none was used yet or it was deleted. */
  private async pickMode(): Promise<Mode> {
    const book = await this.modes.load();
    const id = await this.lastMode.get();
    return (id ? book.get(id) : undefined) ?? book.list()[0];
  }
}
