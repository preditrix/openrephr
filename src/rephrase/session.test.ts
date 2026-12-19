import {describe, expect, it, vi} from 'vitest';
import {ApiError, RephraseReq} from '../api/api';
import {defPrefs, MT, UserPrefs} from '../core/common';
import {ModesRepository} from '../modes/modesrepository';
import {NullTarget} from '../replace/nulltarget';
import {PageTarget} from '../replace/pagetarget';
import {MiniState, RephraseStream, Session} from './session';
import {M} from '../core/strings';
import {LastModeStore} from '../modes/lastmode';
import {FakeMessenger} from '../testing/fake-messenger';
import {MemoryPage, MemoryTarget} from '../testing/memory-target';
import {MemoryStorage} from '../testing/memory-storage';

const AUTH = { accessCode: 'tok', userEmail: 'a@b.c', userName: 'A' };

/** Fake server: answers every request with `[tag] text`; a function result of type Error fails the request. */
function setup(opts: { page?: MemoryPage; prefs?: Partial<UserPrefs> | null; answer?: (req: RephraseReq) => string | Error; prefersDark?: boolean; stream?: RephraseStream; draftEveryMs?: number } = {}) {
  const page = opts.page ?? { text: 'Hello world, again' };
  const requests: { req: RephraseReq; token?: string; signal: AbortSignal }[] = [];
  const pageAfterChunk: string[] = []; // what the page held after each streamed chunk
  const rephrase: RephraseStream =
    opts.stream ??
    (async (req, token, signal, onChunk) => {
      requests.push({ req, token, signal });
      const out = (opts.answer ?? ((r) => `[${r.adjust ?? (r.retry ? 'retry' : '-')}] ${r.text}`))(req);
      if (out instanceof Error) throw out;
      for (const word of out.split(' ')) {
        onChunk(word + ' ');
        pageAfterChunk.push(page.text);
      }
    });
  let clock = 0;
  const messenger = new FakeMessenger((m) => (m.type === MT.GET_PREFS ? (opts.prefs === null ? Promise.reject(new Error('bg gone')) : { ...defPrefs, ...opts.prefs }) : undefined));
  const storage = new MemoryStorage();
  const modes = new ModesRepository(storage);
  const lastMode = new LastModeStore(storage);
  const deps = { modes, messenger, lastMode, rephrase, prefersDark: () => opts.prefersDark ?? false, now: () => (clock += opts.draftEveryMs ?? 1000) };
  const make = (target: PageTarget = new MemoryTarget(page, 0, 11), modeId = 'corporate') => {
    const session = new Session({ target, modeId, modeName: 'Corporate style', instruction: 'Be formal.' }, deps);
    const states: MiniState[] = [];
    session.subscribe(() => states.push(session.state));
    return { session, states };
  };
  return { page, requests, pageAfterChunk, messenger, lastMode, make };
}

/** A stream that sends `first`, waits for `release()`, then sends `rest` (for tests that act while a generation is running). */
function pausedStream(first: string, rest = '') {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const signals: AbortSignal[] = [];
  const stream: RephraseStream = async (_req, _token, signal, onChunk) => {
    signals.push(signal);
    onChunk(first);
    await gate;
    if (rest) onChunk(rest);
  };
  return { stream, release, signals };
}

describe('Session: in-place generation (an editable selection)', () => {
  it('streams the result into the page, then finishes in one write and reports the request', async () => {
    const { page, requests, pageAfterChunk, messenger, make } = setup({ page: { text: '  Hello world \nrest' }, prefs: { lang: 'de', auth: AUTH } });
    const { session, states } = make(new MemoryTarget(page, 0, 14));

    await session.run();

    expect(pageAfterChunk).toEqual(['  [-] \nrest', '  [-] Hello \nrest', '  [-] Hello world \nrest']); // the selection's padding survives every draft
    expect(page.text).toBe('  [-] Hello world \nrest');
    expect(states.map((s) => s.phase)).toEqual(['generating', 'done']); // the window is not re-rendered per chunk
    expect(session.state).toEqual({ phase: 'done', text: '[-] Hello world', inline: true, undo: true });
    expect(requests).toHaveLength(1);
    expect(requests[0].req).toEqual({
      text: 'Hello world', // trimmed
      instruction: 'Be formal.',
      modeId: 'corporate',
      lang: 'de',
      prov: 'openai',
      adjust: undefined,
      retry: undefined,
    });
    expect(requests[0].token).toBe('tok');
    expect(messenger.types()).toEqual([MT.GET_PREFS, MT.REPHRASE_DONE]);
  });

  it('writes drafts at most every 100 ms; the final write always carries the whole text', async () => {
    const { page, pageAfterChunk, make } = setup({ draftEveryMs: 10 });
    const { session } = make();

    await session.run();

    expect(pageAfterChunk).toEqual(['[-], again', '[-], again', '[-], again']); // only the first chunk was written
    expect(page.text).toBe('[-] Hello world, again');
  });

  it('the first visible text goes in at once: leading whitespace chunks do not start the draft interval', async () => {
    const page = { text: 'Hello world, again' };
    const seen: string[] = [];
    const stream: RephraseStream = async (_req, _token, _signal, onChunk) => {
      for (const chunk of [' ', '\n', 'Hi', ' ', 'there']) {
        onChunk(chunk);
        seen.push(page.text);
      }
    };
    const { make } = setup({ page, stream, draftEveryMs: 10 });

    await make().session.run();

    expect(seen).toEqual(['Hello world, again', 'Hello world, again', 'Hi, again', 'Hi, again', 'Hi, again']); // then the interval runs
    expect(page.text).toBe('Hi there, again');
  });

  it('Stop / closing mid-stream puts the original back', async () => {
    const { stream, release, signals } = pausedStream('partial ');
    const { page, make } = setup({ stream });
    const { session } = make();

    const running = session.run();
    await vi.waitFor(() => expect(page.text).toBe('partial, again'));
    session.close();
    release();
    await running;

    expect(page.text).toBe('Hello world, again');
    expect(signals[0].aborted).toBe(true);
  });

  it('a stream that breaks halfway puts the original back and shows a retryable error', async () => {
    const stream: RephraseStream = async (_req, _token, _signal, onChunk) => {
      onChunk('partial ');
      throw new ApiError(0, 'network', 'down');
    };
    const { page, make } = setup({ stream });
    const { session } = make();

    await session.run();

    expect(page.text).toBe('Hello world, again');
    expect(session.state).toMatchObject({ phase: 'error', message: M.network, retryable: true, inline: true });
    expect(session.state.undo).toBeUndefined();
  });

  it('Shorter/Longer/Retry/Mode stream over our previous result', async () => {
    const { page, requests, make } = setup();
    const { session } = make();
    await session.run();

    await session.adjust('shorter');
    expect(requests[1].req).toMatchObject({ text: '[-] Hello world', adjust: 'shorter', retry: undefined });
    expect(page.text).toBe('[shorter] [-] Hello world, again');
    expect(session.state).toEqual({ phase: 'done', text: '[shorter] [-] Hello world', inline: true, undo: true });

    await session.adjust('longer');
    expect(requests[2].req).toMatchObject({ text: '[shorter] [-] Hello world', adjust: 'longer' });

    await session.retry();
    expect(requests[3].req).toMatchObject({ text: 'Hello world', retry: true, adjust: undefined });
    expect(page.text).toBe('[retry] Hello world, again');

    expect(session.modeName).toBe('Corporate style');
    await session.switchMode({ id: 'casual', name: 'Casual', instruction: 'Be chill.' });
    expect(requests[4].req).toMatchObject({ text: 'Hello world', modeId: 'casual', instruction: 'Be chill.', retry: undefined, adjust: undefined });
    expect(session.modeId).toBe('casual');
    expect(session.modeName).toBe('Casual');
    expect(page.text).toBe('[-] Hello world, again');
  });

  it('Stop during a follow-up brings back the previous result, not the original', async () => {
    let calls = 0;
    const paused = pausedStream('longer ');
    const quick: RephraseStream = async (_req, _token, _signal, onChunk) => onChunk('first ');
    const { page, make } = setup({ stream: (...args) => (++calls === 1 ? quick(...args) : paused.stream(...args)) });
    const { session } = make();
    await session.run();
    expect(page.text).toBe('first, again');

    const follow = session.retry();
    await vi.waitFor(() => expect(page.text).toBe('longer, again'));
    session.close();
    paused.release();
    await follow;

    expect(page.text).toBe('first, again');
  });

  it('Undo walks back through every variant down to the original, Redo forward again; a new generation drops what Undo left', async () => {
    const { page, requests, make } = setup();
    const { session } = make();
    await session.run();
    await session.retry();
    await session.adjust('shorter');
    expect(page.text).toBe('[shorter] [retry] Hello world, again');
    expect(session.state).toEqual({ phase: 'done', text: '[shorter] [retry] Hello world', inline: true, undo: true });

    session.undo();
    expect(page.text).toBe('[retry] Hello world, again');
    expect(session.state).toEqual({ phase: 'done', text: '[retry] Hello world', inline: true, undo: true, redo: true });
    session.undo();
    session.undo();
    expect(page.text).toBe('Hello world, again');
    expect(session.state).toEqual({ phase: 'done', text: 'Hello world', inline: true, redo: true }); // the original: Undo disabled
    session.undo();
    expect(page.text).toBe('Hello world, again');

    session.redo();
    session.redo();
    session.redo();
    expect(page.text).toBe('[shorter] [retry] Hello world, again');
    expect(session.state).toEqual({ phase: 'done', text: '[shorter] [retry] Hello world', inline: true, undo: true }); // the top: Redo disabled

    session.undo();
    await session.adjust('longer'); // − / + work on what is on the page
    expect(requests.at(-1)?.req).toMatchObject({ text: '[retry] Hello world', adjust: 'longer' });
    expect(session.state).toEqual({ phase: 'done', text: '[longer] [retry] Hello world', inline: true, undo: true });
    session.undo();
    expect(page.text).toBe('[retry] Hello world, again');
  });

  it('at the original, Shorter shortens the original', async () => {
    const { page, requests, make } = setup();
    const { session } = make();
    await session.run();
    session.undo();

    await session.adjust('shorter');
    expect(requests[1].req).toMatchObject({ text: 'Hello world', adjust: 'shorter' });
    expect(page.text).toBe('[shorter] Hello world, again');
  });

  it('a manual edit of the result becomes a variant and the source of Retry / Mode; Shorter takes it as it is', async () => {
    const { page, requests, make } = setup();
    const { session } = make();
    await session.run();

    page.text = '[-] Hello there world, again'; // typed into our result
    await session.retry();
    expect(requests[1].req).toMatchObject({ text: '[-] Hello there world', retry: true });
    expect(page.text).toBe('[retry] [-] Hello there world, again');

    await session.switchMode({ id: 'casual', name: 'Casual', instruction: 'Be chill.' });
    expect(requests[2].req).toMatchObject({ text: '[-] Hello there world', modeId: 'casual' }); // still the edit

    page.text = '[-] Hi, again';
    await session.adjust('shorter');
    expect(requests[3].req).toMatchObject({ text: '[-] Hi', adjust: 'shorter' });

    session.undo();
    expect(page.text).toBe('[-] Hi, again');
    session.undo();
    session.undo();
    session.undo();
    expect(page.text).toBe('[-] Hello there world, again'); // the first edit
    session.undo();
    expect(page.text).toBe('[-] Hello world, again');
  });

  it('an edit elsewhere in the field only moves our result', async () => {
    const { page, requests, make } = setup({ page: { text: 'Hi. Hello world' } });
    const { session } = make(new MemoryTarget(page, 4, 15));
    await session.run();

    page.text = 'Hi there. [-] Hello world';
    session.undo();

    expect(page.text).toBe('Hi there. Hello world');
    expect(requests).toHaveLength(1);
    expect(session.state).toEqual({ phase: 'done', text: 'Hello world', inline: true, redo: true });
  });

  it('a click into the field holding the result is the user\'s (the window stays)', async () => {
    const { make } = setup();
    const target = new MemoryTarget({ text: 'Hello world, again' }, 0, 11);
    target.holds = () => true;
    const { session } = make(target);
    await session.run();
    expect(session.holds([])).toBe(true);
  });

  it('Language: starts with the saved preference; switching saves it and rephrases the original in the new language', async () => {
    const { requests, messenger, make } = setup({ prefs: { lang: 'de' } });
    const { session } = make();
    expect(session.lang).toBe('auto'); // not read yet
    await session.run();
    expect(session.lang).toBe('de');
    expect(requests[0].req.lang).toBe('de');

    await session.switchLanguage('fr');

    expect(session.lang).toBe('fr');
    expect(messenger.sent).toContainEqual({ type: MT.SET_PREFS, msg: { lang: 'fr' } });
    expect(requests[1].req).toMatchObject({ text: 'Hello world', lang: 'fr', adjust: undefined, retry: undefined });
    expect(session.state.phase).toBe('done');

    await session.retry(); // the window keeps its language for later generations
    expect(requests[2].req.lang).toBe('fr');
  });

  it('Language: choosing the current language does nothing; a failing save still rephrases in the chosen one', async () => {
    const { requests, messenger, make } = setup();
    const { session } = make();
    await session.run();

    await session.switchLanguage('auto');
    expect(requests).toHaveLength(1);
    expect(messenger.types()).not.toContain(MT.SET_PREFS);

    const send = messenger.send.bind(messenger);
    messenger.send = (m) => (m.type === MT.SET_PREFS ? Promise.reject(new Error('bg gone')) : send(m));
    await session.switchLanguage('ja');
    expect(requests[1].req.lang).toBe('ja');
    expect(session.state.phase).toBe('done');
  });

  it('rejects a selection over 5000 characters without calling the server', async () => {
    const { requests, make } = setup({ page: { text: 'x'.repeat(5001) } });
    const { session } = make(new MemoryTarget({ text: 'x'.repeat(5001) }, 0, 5001));
    await session.run();
    expect(session.state).toMatchObject({ phase: 'error', message: M.tooLong });
    expect(requests).toHaveLength(0);
  });

  it('theme: dark, or system + a dark page; unknown (no window) until the prefs are read, then known in every published state', async () => {
    for (const [theme, prefersDark, dark] of [['dark', false, true], ['light', true, false], ['system', true, true], ['system', false, false]] as const) {
      const { make } = setup({ prefs: { theme }, prefersDark });
      const { session } = make();
      const seen: (boolean | null)[] = [];
      session.subscribe(() => seen.push(session.dark));
      expect(session.dark).toBeNull();
      await session.run();
      expect(seen).toEqual([dark, dark]); // generating, done
    }
  });

  it('bg unreachable → a retryable error, in the page\'s theme', async () => {
    const { requests, make } = setup({ prefs: null, prefersDark: true });
    const { session } = make();
    await session.run();
    expect(session.state).toMatchObject({ phase: 'error', message: M.unavailable, retryable: true });
    expect(session.dark).toBe(true);
    expect(requests).toHaveLength(0);
  });
});

describe('Session: the page refuses a write → the window shows the result', () => {
  it('a read-only field: the whole result is shown with the reason, the page is untouched', async () => {
    const { page, pageAfterChunk, make } = setup({ page: { text: 'Hello world, again', readOnly: true } });
    const { session, states } = make();

    await session.run();

    expect(page.text).toBe('Hello world, again');
    expect(pageAfterChunk).toEqual(['Hello world, again', 'Hello world, again', 'Hello world, again']);
    expect(session.state).toEqual({ phase: 'copy-only', text: '[-] Hello world', message: M.readOnly }); // not inline: the window has the result
    expect(states.some((s) => s.phase === 'generating' && s.text === '[-] Hello ' && !s.inline)).toBe(true); // it streamed into the window
  });

  it('the user edits the field while it streams: our drafts stop, their text stays, the result is shown', async () => {
    const page = { text: 'Hello world, again' };
    const stream: RephraseStream = async (_req, _token, _signal, onChunk) => {
      onChunk('one ');
      page.text = 'I typed something else';
      onChunk('two ');
    };
    const { make } = setup({ page, stream });
    const { session } = make();

    await session.run();

    expect(page.text).toBe('I typed something else');
    expect(session.state).toEqual({ phase: 'copy-only', text: 'one two', message: M.textChanged }); // nothing of ours is on the page: no Undo
  });

  it('our result deleted by the user: the next generation is shown in the window, the page is untouched', async () => {
    const { page, make } = setup();
    const { session } = make();
    await session.run();

    page.text = ', again';
    await session.retry();

    expect(page.text).toBe(', again');
    expect(session.state).toEqual({ phase: 'copy-only', text: '[retry] Hello world', message: M.textChanged, undo: true }); // back to our first result
    expect(session.holds([])).toBe(false);
  });

  it('Undo refused by the page: the current variant goes to the window', async () => {
    const page: MemoryPage = { text: 'Hello world, again' };
    const { make } = setup({ page });
    const { session } = make();
    await session.run();

    page.readOnly = true;
    session.undo();

    expect(page.text).toBe('[-] Hello world, again');
    expect(session.state).toEqual({ phase: 'copy-only', text: '[-] Hello world', message: M.readOnly });
  });

  it('an unreachable selection (NullTarget): every result is shown with Copy; Undo / Redo browse the results', async () => {
    const { make } = setup();
    const { session } = make(new NullTarget('from a canvas'));

    await session.run();
    expect(session.state).toEqual({ phase: 'copy-only', text: '[-] from a canvas', message: M.noSelection }); // the original is no result: no Undo

    await session.adjust('shorter');
    expect(session.state).toEqual({ phase: 'copy-only', text: '[shorter] [-] from a canvas', message: M.noSelection, undo: true });

    session.undo();
    expect(session.state).toEqual({ phase: 'copy-only', text: '[-] from a canvas', message: M.noSelection, redo: true });
    session.redo();
    expect(session.state.text).toBe('[shorter] [-] from a canvas');
  });

  it('loadModes returns the current modes; openSidePanel asks bg to open the panel', async () => {
    const { messenger, make } = setup();
    const { session } = make();
    expect((await session.loadModes()).map((m) => m.id)).toEqual(['corporate', 'conversational', 'casual', 'slang']);

    session.openSidePanel();
    expect(messenger.types()).toContain(MT.OPEN_PANEL);
  });
});

describe('Session: the last used mode', () => {
  it('is remembered when a generation starts and when the mode is switched in the window', async () => {
    const { lastMode, make } = setup();
    const { session } = make(undefined, 'conversational');

    await session.run();
    expect(await lastMode.get()).toBe('conversational');

    await session.switchMode({ id: 'casual', name: 'Casual', instruction: 'Be chill.' });
    expect(await lastMode.get()).toBe('casual');
  });
});

describe('Session: errors', () => {
  it('quota: anonymous gets Sign in and a hint, a signed-in user does not; nothing is replaced', async () => {
    const quota = () => new ApiError(402, 'quota_exceeded', 'limit');

    const anon = setup({ answer: quota });
    const a = anon.make().session;
    await a.run();
    expect(a.state).toEqual({ phase: 'error', text: '', inline: true, message: M.quota, hint: M.quotaHintAnon, signIn: true });
    expect(anon.page.text).toBe('Hello world, again');

    const signedIn = setup({ answer: quota, prefs: { auth: AUTH } });
    const b = signedIn.make().session;
    await b.run();
    expect(b.state).toEqual({ phase: 'error', text: '', inline: true, message: M.quota, hint: undefined, signIn: false });
  });

  it('network and server errors are retryable; `again` re-sends the very same request', async () => {
    let fail = true;
    const { page, requests, make } = setup({ answer: (r) => (fail ? new ApiError(0, 'network', 'down') : `ok ${r.text}`) });
    const { session } = make();

    await session.run();
    expect(session.state).toMatchObject({ phase: 'error', message: M.network, retryable: true });

    fail = false;
    await session.again();
    expect(session.state.phase).toBe('done');
    expect(requests[1].req).toEqual(requests[0].req);
    expect(page.text).toBe('ok Hello world, again');
  });

  it('a failed follow-up leaves the page with the previous result; again repeats the follow-up', async () => {
    let fail = false;
    const { page, requests, make } = setup({ answer: (r) => (fail ? new ApiError(500, 'internal', 'x') : `[${r.adjust ?? '-'}] ${r.text}`) });
    const { session } = make();
    await session.run();

    fail = true;
    await session.adjust('shorter');
    expect(session.state).toMatchObject({ phase: 'error', message: M.unavailable, retryable: true });
    expect(page.text).toBe('[-] Hello world, again');

    fail = false;
    await session.again();
    expect(requests[2].req).toMatchObject({ adjust: 'shorter', text: '[-] Hello world' });
    expect(page.text).toBe('[shorter] [-] Hello world, again');
  });

  it('error codes map to messages; only network/server errors are retryable', async () => {
    const cases: [string, string, boolean][] = [
      ['text_too_long', M.tooLong, false],
      ['auth_failed', M.authFailed, false],
      ['instruction_too_long', M.badMode, false],
      ['empty_instruction', M.badMode, false],
      ['internal', M.unavailable, true],
    ];
    for (const [code, message, retryable] of cases) {
      const { make } = setup({ answer: () => new ApiError(400, code, 'm') });
      const { session } = make();
      await session.run();
      expect(session.state.message).toBe(message);
      expect(!!session.state.retryable).toBe(retryable);
    }
    const { make } = setup({ answer: () => new ApiError(400, 'bad_lang', 'xx') });
    const { session } = make();
    await session.run();
    expect(session.state.message).toBe(M.badRequest('xx'));
  });
});

describe('Session: closing', () => {
  it('aborts the running stream, leaves the page as it was and goes quiet', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const page = { text: 'Hello world, again' };
    const signals: AbortSignal[] = [];
    const session = new Session(
      { target: new MemoryTarget(page, 0, 11), modeId: 'corporate', modeName: 'Corporate', instruction: 'x' },
      {
        modes: new ModesRepository(new MemoryStorage()),
        lastMode: new LastModeStore(new MemoryStorage()),
        messenger: new FakeMessenger((m) => (m.type === MT.GET_PREFS ? defPrefs : undefined)),
        prefersDark: () => false,
        now: () => 0,
        rephrase: async (_req, _token, signal, onChunk) => {
          signals.push(signal);
          onChunk('partial ');
          await gate;
        },
      },
    );
    const onClose = vi.fn();
    session.onClose = onClose;
    const states: MiniState[] = [];
    session.subscribe(() => states.push(session.state));

    const running = session.run();
    await vi.waitFor(() => expect(page.text).toBe('partial, again'));
    session.close();
    session.close(); // idempotent
    release();
    await running;

    expect(signals[0].aborted).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(page.text).toBe('Hello world, again');
    expect(states.at(-1)?.phase).toBe('generating'); // no "done" after closing
  });
});
