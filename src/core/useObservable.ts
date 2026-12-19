import {useLayoutEffect, useState} from 'preact/hooks';
import {Observable} from './observable';

/**
 * Re-render whenever `source` changes and return its current state. Subscribes in a layout effect
 * (not after paint) and re-renders once: a change that happened between the first render and the
 * subscription (e.g. an instant validation error) must not be missed.
 */
export function useObservable<S>(source: Observable<S>): S {
  const [, setTick] = useState(0);
  useLayoutEffect(() => {
    const unsubscribe = source.subscribe(() => setTick((n) => n + 1));
    setTick((n) => n + 1);
    return unsubscribe;
  }, [source]);
  return source.state;
}
