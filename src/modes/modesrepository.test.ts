import {describe, expect, it} from 'vitest';
import {ModeBook, MODES_KEY} from './modebook';
import {ModesRepository} from './modesrepository';
import {MemoryStorage} from '../testing/memory-storage';

const text = (name: string) => ({ name, instruction: 'Say it nicely.' });

describe('ModesRepository', () => {
  it('loads the built-ins from empty storage and publishes the book', async () => {
    const repo = new ModesRepository(new MemoryStorage());
    const seen: number[] = [];
    repo.subscribe(() => seen.push(repo.state.list().length));

    const book = await repo.load();

    expect(book.list()).toHaveLength(4);
    expect(seen).toEqual([4]);
  });

  it('update saves the changed book and publishes it', async () => {
    const storage = new MemoryStorage();
    const repo = new ModesRepository(storage);

    const book = await repo.update((b) => b.add(text('Pirate')));

    expect(book.get('c1')?.name).toBe('Pirate');
    expect(repo.state).toBe(book);
    expect(ModeBook.from(storage.peek(MODES_KEY)).get('c1')?.name).toBe('Pirate');
  });

  it('serializes concurrent updates: none is lost', async () => {
    const repo = new ModesRepository(new MemoryStorage());

    await Promise.all([1, 2, 3, 4, 5].map((i) => repo.update((b) => b.add(text(`M${i}`)))));

    expect((await repo.load()).list().map((m) => m.id)).toEqual(['c5', 'c4', 'c3', 'c2', 'c1', 'corporate', 'conversational', 'casual', 'slang']);
  });

  it('a refused change rejects its own update and leaves storage and later updates alone', async () => {
    const storage = new MemoryStorage();
    const repo = new ModesRepository(storage);

    await expect(repo.update((b) => b.remove('corporate'))).rejects.toThrow();
    expect(storage.peek(MODES_KEY)).toBeUndefined();
    await expect(repo.update((b) => b.add(text('Ok')))).resolves.toBeDefined();
  });

  it('watch follows changes made by another context', async () => {
    const storage = new MemoryStorage();
    const repo = new ModesRepository(storage);
    const stop = repo.watch();

    const other = ModeBook.empty().add(text('From the panel'));
    await storage.set({ [MODES_KEY]: other.toJSON() });
    expect(repo.state.get('c1')?.name).toBe('From the panel');

    stop();
    await storage.set({ [MODES_KEY]: ModeBook.empty().toJSON() });
    expect(repo.state.get('c1')?.name).toBe('From the panel'); // no longer followed
  });

  it('watch calls onChange only for changes made elsewhere', async () => {
    const storage = new MemoryStorage();
    const repo = new ModesRepository(storage);
    const changed: string[][] = [];
    repo.watch((book) => changed.push(book.list().map((m) => m.id)));

    await repo.update((b) => b.add(text('Local'))); // our own save also reaches storage listeners…
    expect(changed).toHaveLength(1); // …and is reported once, like any other change
    await repo.load(); // a plain read never triggers it
    expect(changed).toHaveLength(1);
  });

  it('a removed key means the built-ins again', async () => {
    const storage = new MemoryStorage({ [MODES_KEY]: ModeBook.empty().add(text('X')).toJSON() });
    const repo = new ModesRepository(storage);
    repo.watch();
    await storage.remove(MODES_KEY);
    expect(repo.state.list()).toHaveLength(4);
  });
});
