import {describe, expect, it, vi} from 'vitest';
import {MT} from '../core/common';
import {LIMITS, ModeBook, MODES_KEY} from './modebook';
import {ModesEditor} from './modeseditor';
import {ModesRepository} from './modesrepository';
import {S} from '../core/strings';
import {FakeMessenger} from '../testing/fake-messenger';
import {MemoryStorage} from '../testing/memory-storage';

async function setup(initial: ModeBook = ModeBook.empty()) {
  const storage = new MemoryStorage({ [MODES_KEY]: initial.toJSON() });
  const messenger = new FakeMessenger();
  const repo = new ModesRepository(storage);
  const editor = new ModesEditor(repo, messenger);
  await editor.start();
  const ids = () => editor.state.modes.map((m) => m.id);
  const stored = () => ModeBook.from(storage.peek(MODES_KEY));
  return { editor, storage, messenger, ids, stored };
}

const fill = (editor: ModesEditor, name: string, instruction: string) => {
  editor.setName(name);
  editor.setInstruction(instruction);
};

describe('ModesEditor: the list', () => {
  it('starts with the stored modes in menu order', async () => {
    const { editor } = await setup(ModeBook.empty().add({ name: 'Pirate', instruction: 'Arr.' }));
    expect(editor.state.modes.map((m) => [m.id, m.kind])).toEqual([
      ['c1', 'custom'], ['corporate', 'default'], ['conversational', 'default'], ['casual', 'default'], ['slang', 'default'],
    ]);
    expect(editor.state.draft).toBeNull();
    expect(editor.state.canAdd).toBe(true);
  });

  it('move saves the new order and tells bg', async () => {
    const { editor, messenger, ids, stored } = await setup();
    await editor.move('slang', -1);
    expect(ids()).toEqual(['corporate', 'conversational', 'slang', 'casual']);
    expect(stored().list().map((m) => m.id)).toEqual(ids());
    expect(messenger.types()).toEqual([MT.MODES_CHANGED]);
  });

  it('reset drops an override and keeps the position; delete removes a custom mode', async () => {
    const { editor, ids, stored } = await setup(
      ModeBook.empty().update('casual', { name: 'Chill', instruction: 'Chill.' }).add({ name: 'Pirate', instruction: 'Arr.' }).move('casual', -3),
    );
    expect(editor.state.modes[0]).toMatchObject({ id: 'casual', kind: 'customized' });

    await editor.reset('casual');
    expect(editor.state.modes[0]).toMatchObject({ id: 'casual', name: 'Casual', kind: 'default' });

    await editor.remove('c1');
    expect(ids()).toEqual(['casual', 'corporate', 'conversational', 'slang']);
    expect(stored().customCount).toBe(0);
  });

  it('a refused change (deleting a built-in) reports a failure and changes nothing', async () => {
    const { editor, messenger, ids } = await setup();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await editor.remove('corporate');
    expect(editor.state.failure).toBe(S.modeSaveFailed);
    expect(ids()).toHaveLength(4);
    expect(messenger.sent).toHaveLength(0);

    await editor.move('slang', -1); // the next successful change clears the message
    expect(editor.state.failure).toBeNull();
  });

  it('follows changes made by another context', async () => {
    const { editor, storage } = await setup();
    await storage.set({ [MODES_KEY]: ModeBook.empty().add({ name: 'From elsewhere', instruction: 'x' }).toJSON() });
    expect(editor.state.modes[0]).toMatchObject({ id: 'c1', name: 'From elsewhere' });
  });
});

describe('ModesEditor: the form', () => {
  it('adds a custom mode: blank form → typing → Save', async () => {
    const { editor, messenger, stored } = await setup();
    editor.add();
    expect(editor.state.draft?.isNew).toBe(true);
    expect(editor.state.draft?.isValid).toBe(false);

    await editor.save(); // invalid → nothing happens
    expect(editor.state.draft).not.toBeNull();
    expect(stored().customCount).toBe(0);

    fill(editor, '  Pirate ', ' Talk like a pirate. ');
    expect(editor.state.draft?.isValid).toBe(true);
    await editor.save();

    expect(editor.state.draft).toBeNull();
    expect(editor.state.modes[0]).toMatchObject({ id: 'c1', name: 'Pirate', instruction: 'Talk like a pirate.', kind: 'custom' });
    expect(stored().get('c1')?.name).toBe('Pirate');
    expect(messenger.types()).toEqual([MT.MODES_CHANGED]);
  });

  it('edits a built-in mode (a local override) and a custom mode', async () => {
    const { editor, stored } = await setup(ModeBook.empty().add({ name: 'Pirate', instruction: 'Arr.' }));

    editor.edit('corporate');
    expect(editor.state.draft).toMatchObject({ id: 'corporate', name: 'Corporate' });
    editor.setInstruction('Be brief.');
    await editor.save();
    expect(stored().get('corporate')).toMatchObject({ instruction: 'Be brief.', kind: 'customized' });

    editor.edit('c1');
    editor.setName('Captain');
    await editor.save();
    expect(stored().get('c1')?.name).toBe('Captain');
  });

  it('Save is impossible over the limits: 301 characters, empty name', async () => {
    const { editor, stored } = await setup();
    editor.add();
    fill(editor, 'Name', 'x'.repeat(LIMITS.instruction + 1));
    expect(editor.state.draft?.isValid).toBe(false);
    await editor.save();
    expect(stored().customCount).toBe(0);

    editor.setInstruction('x'.repeat(LIMITS.instruction));
    expect(editor.state.draft?.isValid).toBe(true);
    editor.setName('');
    expect(editor.state.draft?.isValid).toBe(false);
  });

  it('cancel closes the form without saving', async () => {
    const { editor, stored } = await setup();
    editor.add();
    fill(editor, 'Name', 'Text');
    editor.cancel();
    expect(editor.state.draft).toBeNull();
    expect(stored().customCount).toBe(0);
  });

  it('at the custom-mode limit the add form does not open', async () => {
    let book = ModeBook.empty();
    for (let i = 0; i < LIMITS.custom; i++) book = book.add({ name: `M${i}`, instruction: 'x' });
    const { editor } = await setup(book);
    expect(editor.state.canAdd).toBe(false);
    editor.add();
    expect(editor.state.draft).toBeNull();
  });

  it('deleting or resetting the mode being edited closes its form; unknown ids open nothing', async () => {
    const { editor } = await setup(ModeBook.empty().add({ name: 'Pirate', instruction: 'Arr.' }));
    editor.edit('c1');
    await editor.remove('c1');
    expect(editor.state.draft).toBeNull();

    editor.edit('nope');
    expect(editor.state.draft).toBeNull();
  });

  it('typing without an open form does nothing', async () => {
    const { editor } = await setup();
    editor.setName('x');
    expect(editor.state.draft).toBeNull();
  });
});
