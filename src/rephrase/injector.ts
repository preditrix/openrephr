// Delivers a rephrase request to the page. There is no static content script: after a context-menu
// click (an `activeTab` gesture) the bundled content script is injected on demand, then it gets the
// message. Pure logic over two small ports, so it is unit-tested without a browser.
import {MT} from '../core/common';
import {Message, ScriptInjector, TabMessenger} from '../core/ports';
import {Mode} from '../modes/modebook';

/** The `MT.REPHRASE` request for the content script: the mode's style description + the text Chrome saw selected. */
export function rephraseMessage(mode: Mode, selectionText: string): Message {
  return { type: MT.REPHRASE, modeId: mode.id, modeName: mode.name, instruction: mode.instruction, selectionText };
}

export class RephraseInjector {
  constructor(
    private readonly scripts: ScriptInjector,
    private readonly tabs: TabMessenger,
  ) {}

  /**
   * Inject into the frame that was clicked and message it. `activeTab` does not cover cross-origin
   * frames (nor restricted pages), so when that fails the top frame gets the request instead — it
   * only has Chrome's `selectionText`, so the result is shown there with Copy.
   * Without a `frameId` (the test hook) every frame is injected and told; frames that hold no
   * selection stay silent. Resolves `false` when nobody could be reached.
   */
  async dispatch(tabId: number, message: Message, frameId?: number): Promise<boolean> {
    if (frameId === undefined) return this.tryFrames(tabId, message, 'all');
    if (await this.tryFrames(tabId, message, frameId)) return true;
    return frameId !== 0 && this.tryFrames(tabId, message, 0);
  }

  private async tryFrames(tabId: number, message: Message, frames: number | 'all'): Promise<boolean> {
    try {
      await this.scripts.inject(tabId, frames);
      await this.tabs.send(tabId, message, frames === 'all' ? undefined : frames);
      return true;
    } catch {
      return false;
    }
  }
}
