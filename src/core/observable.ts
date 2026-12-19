// Base class for anything whose state a view renders: the state is private to the subclass (it
// changes it through `setState`), observers only read `state` and get notified.

export class Observable<S> {
  private listeners = new Set<() => void>();

  constructor(private current: S) {}

  get state(): S {
    return this.current;
  }

  /** Call `listener` after every state change. Returns the unsubscribe function. */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  protected setState(state: S): void {
    this.current = state;
    this.listeners.forEach((listener) => listener());
  }
}
