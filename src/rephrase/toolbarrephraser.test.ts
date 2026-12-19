import {describe, expect, it} from 'vitest';
import {MT} from '../core/common';
import {LastModeStore} from '../modes/lastmode';
import {ModesRepository} from '../modes/modesrepository';
import {FakeScriptInjector, FakeSelectionReader, FakeTabMessenger} from '../testing/fake-tabs';
import {MemoryStorage} from '../testing/memory-storage';
import {RephraseInjector} from './injector';
import {ToolbarRephraser} from './toolbarrephraser';

const setup = (opts: { selection?: { frameId: number; text: string } | null; stored?: Record<string, unknown>; denied?: number[] } = {}) => {
  const storage = new MemoryStorage(opts.stored);
  const reader = new FakeSelectionReader(opts.selection === undefined ? { frameId: 2, text: 'Hello there' } : opts.selection);
  const scripts = new FakeScriptInjector(opts.denied);
  const tabs = new FakeTabMessenger();
  const toolbar = new ToolbarRephraser(reader, new RephraseInjector(scripts, tabs), new ModesRepository(storage), new LastModeStore(storage));
  return { toolbar, reader, scripts, tabs };
};

describe('ToolbarRephraser', () => {
  it('rephrases the selection with the first mode when none was used yet', async () => {
    const { toolbar, scripts, tabs } = setup();

    expect(await toolbar.run(7)).toBe(true);
    expect(scripts.injected).toEqual([{ tabId: 7, frames: 2 }]); // the frame that holds the selection
    expect(tabs.sent).toHaveLength(1);
    expect(tabs.sent[0]).toMatchObject({ tabId: 7, frameId: 2, message: { type: MT.REPHRASE, modeId: 'corporate', modeName: 'Corporate', selectionText: 'Hello there' } });
    expect(tabs.sent[0].message.instruction).toEqual(expect.any(String));
  });

  it('uses the last used mode', async () => {
    const { toolbar, tabs } = setup({ stored: { lastMode: 'slang' } });

    await toolbar.run(7);
    expect(tabs.sent[0].message).toMatchObject({ modeId: 'slang', modeName: 'Youth slang' });
  });

  it('follows the user\'s edits: the first mode of a reordered list, a custom mode as the last one', async () => {
    const reordered = setup({ stored: { modes: { order: ['casual'] } } });
    await reordered.toolbar.run(7);
    expect(reordered.tabs.sent[0].message).toMatchObject({ modeId: 'casual' });

    const custom = setup({ stored: { lastMode: 'c1', modes: { custom: { c1: { name: 'Pirate', instruction: 'Talk like a pirate.' } } } } });
    await custom.toolbar.run(7);
    expect(custom.tabs.sent[0].message).toMatchObject({ modeId: 'c1', modeName: 'Pirate', instruction: 'Talk like a pirate.' });
  });

  it('falls back to the first mode when the last used one was deleted', async () => {
    const { toolbar, tabs } = setup({ stored: { lastMode: 'c9' } });

    await toolbar.run(7);
    expect(tabs.sent[0].message).toMatchObject({ modeId: 'corporate' });
  });

  it('does nothing without a selection: no injection, no message', async () => {
    const { toolbar, reader, scripts, tabs } = setup({ selection: null });

    expect(await toolbar.run(7)).toBe(false);
    expect(reader.reads).toEqual([7]);
    expect(scripts.injected).toEqual([]);
    expect(tabs.sent).toEqual([]);
  });

  it('reports false when the selection cannot be delivered (restricted page)', async () => {
    const { toolbar } = setup({ denied: [2, 0] });

    expect(await toolbar.run(7)).toBe(false);
  });
});
