// Runs async tasks strictly one after another (read-modify-write on storage, menu rebuilds that
// must not overlap). A failing task rejects its own promise only; the queue keeps going.

export class SerialQueue {
  private tail: Promise<unknown> = Promise.resolve();

  /** Run `task` once every earlier task has settled. */
  run<T>(task: () => Promise<T> | T): Promise<T> {
    const result = this.tail.then(task);
    this.tail = result.catch(() => {}); // a failure must not poison the tasks behind it
    return result;
  }

  /** Resolves when everything queued so far has settled. */
  idle(): Promise<void> {
    return this.tail.then(() => {});
  }
}
