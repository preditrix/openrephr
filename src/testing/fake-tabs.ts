// Test doubles (unit tests only) for the injection ports.
import {FrameSelection, Message, ScriptInjector, SelectionReader, TabMessenger} from '../core/ports';

/** Records injections; frames listed in `denied` refuse (like a cross-origin frame without `activeTab`). */
export class FakeScriptInjector implements ScriptInjector {
  readonly injected: Array<{ tabId: number; frames: number | 'all' }> = [];

  constructor(private denied: ReadonlyArray<number | 'all'> = []) {}

  async inject(tabId: number, frames: number | 'all'): Promise<void> {
    if (this.denied.includes(frames)) throw new Error(`no access to frame ${frames}`);
    this.injected.push({ tabId, frames });
  }
}

/** Records messages; frames listed in `deaf` have nobody listening (the message is rejected). */
export class FakeTabMessenger implements TabMessenger {
  readonly sent: Array<{ tabId: number; message: Message; frameId?: number }> = [];

  constructor(private deaf: ReadonlyArray<number | undefined> = []) {}

  async send(tabId: number, message: Message, frameId?: number): Promise<void> {
    if (this.deaf.includes(frameId)) throw new Error('Could not establish connection');
    this.sent.push({ tabId, message, frameId });
  }
}

/** Answers with a fixed selection (or none). */
export class FakeSelectionReader implements SelectionReader {
  readonly reads: number[] = [];

  constructor(private selection: FrameSelection | null) {}

  async read(tabId: number): Promise<FrameSelection | null> {
    this.reads.push(tabId);
    return this.selection;
  }
}
