import {describe, expect, it} from 'vitest';
import {SerialQueue} from './serialqueue';

const gate = () => {
  let open!: () => void;
  const promise = new Promise<void>((resolve) => (open = resolve));
  return { promise, open };
};

describe('SerialQueue', () => {
  it('never overlaps tasks and keeps the submission order', async () => {
    const queue = new SerialQueue();
    const log: string[] = [];
    const first = gate();

    const a = queue.run(async () => {
      log.push('a:start');
      await first.promise;
      log.push('a:end');
      return 'A';
    });
    const b = queue.run(async () => {
      log.push('b:start');
      return 'B';
    });

    await Promise.resolve();
    expect(log).toEqual(['a:start']); // b waits for a

    first.open();
    expect(await a).toBe('A');
    expect(await b).toBe('B');
    expect(log).toEqual(['a:start', 'a:end', 'b:start']);
  });

  it('a failing task rejects only itself', async () => {
    const queue = new SerialQueue();
    const failing = queue.run(async () => {
      throw new Error('boom');
    });
    const next = queue.run(() => 42);

    await expect(failing).rejects.toThrow('boom');
    await expect(next).resolves.toBe(42);
  });

  it('idle() resolves after everything queued so far', async () => {
    const queue = new SerialQueue();
    let done = false;
    void queue.run(async () => {
      await Promise.resolve();
      done = true;
    });
    await queue.idle();
    expect(done).toBe(true);
  });
});
