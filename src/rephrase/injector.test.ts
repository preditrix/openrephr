import {describe, expect, it} from 'vitest';
import {FakeScriptInjector, FakeTabMessenger} from '../testing/fake-tabs';
import {RephraseInjector} from './injector';

const msg = { type: 'REPHRASE', selectionText: 'hello' };

const setup = (denied: ReadonlyArray<number | 'all'> = [], deaf: ReadonlyArray<number | undefined> = []) => {
  const scripts = new FakeScriptInjector(denied);
  const tabs = new FakeTabMessenger(deaf);
  return { scripts, tabs, injector: new RephraseInjector(scripts, tabs) };
};

describe('RephraseInjector', () => {
  it('injects the clicked frame and messages exactly that frame', async () => {
    const { scripts, tabs, injector } = setup();

    expect(await injector.dispatch(7, msg, 3)).toBe(true);
    expect(scripts.injected).toEqual([{ tabId: 7, frames: 3 }]);
    expect(tabs.sent).toEqual([{ tabId: 7, message: msg, frameId: 3 }]);
  });

  it('falls back to the top frame when the clicked frame refuses injection (cross-origin)', async () => {
    const { scripts, tabs, injector } = setup([3]);

    expect(await injector.dispatch(7, msg, 3)).toBe(true);
    expect(scripts.injected).toEqual([{ tabId: 7, frames: 0 }]);
    expect(tabs.sent).toEqual([{ tabId: 7, message: msg, frameId: 0 }]);
  });

  it('falls back to the top frame when the injected frame does not answer', async () => {
    const { tabs, injector } = setup([], [3]);

    expect(await injector.dispatch(7, msg, 3)).toBe(true);
    expect(tabs.sent.map((s) => s.frameId)).toEqual([0]);
  });

  it('does not retry the top frame twice', async () => {
    const { scripts, injector } = setup([0]);

    expect(await injector.dispatch(7, msg, 0)).toBe(false);
    expect(scripts.injected).toEqual([]);
  });

  it('reports false when nothing could be reached (restricted page)', async () => {
    const { tabs, injector } = setup([3, 0]);

    expect(await injector.dispatch(7, msg, 3)).toBe(false);
    expect(tabs.sent).toEqual([]);
  });

  it('without a frameId injects and messages every frame (test hook broadcast)', async () => {
    const { scripts, tabs, injector } = setup();

    expect(await injector.dispatch(7, msg)).toBe(true);
    expect(scripts.injected).toEqual([{ tabId: 7, frames: 'all' }]);
    expect(tabs.sent).toEqual([{ tabId: 7, message: msg, frameId: undefined }]);
  });
});
