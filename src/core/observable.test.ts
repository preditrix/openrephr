import {describe, expect, it, vi} from 'vitest';
import {Observable} from './observable';

class Counter extends Observable<number> {
  constructor() {
    super(0);
  }
  increment(): void {
    this.setState(this.state + 1);
  }
}

describe('Observable', () => {
  it('exposes the state and notifies subscribers after each change', () => {
    const counter = new Counter();
    const seen: number[] = [];
    counter.subscribe(() => seen.push(counter.state)); // the state is already the new one when listeners run

    counter.increment();
    counter.increment();

    expect(counter.state).toBe(2);
    expect(seen).toEqual([1, 2]);
  });

  it('stops notifying after unsubscribe and supports several subscribers', () => {
    const counter = new Counter();
    const a = vi.fn();
    const b = vi.fn();
    const unsubscribeA = counter.subscribe(a);
    counter.subscribe(b);

    unsubscribeA();
    counter.increment();

    expect(a).not.toHaveBeenCalled();
    expect(b).toHaveBeenCalledTimes(1);
  });
});
