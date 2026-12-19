// One rephrase session in the content script. An editable selection (input, textarea, editor) is
// rephrased in place: the result streams into the page as drafts, the finished text replaces the
// selection, and Stop / a failed stream put the previous text back. The window then only offers
// Undo / Redo over every variant of the session (`History`) and the next generation
// (Shorter/Longer/Retry/Mode/Language); what the user typed into the region by hand meanwhile is
// taken over as a variant of its own first. A selection that can't be replaced (plain page text,
// canvas…) — or an editor that refuses a write — gets the results in the window, to copy.
// Observable: the mini-window renders `state`.
// Everything it touches (server stream, messages, modes, the page, the clock) is injected, so the
// whole logic is unit-testable.
import {ApiError, RephraseReq} from '../api/api';
import {MT, Theme, UserPrefs} from '../core/common';
import {Mode, ResolvedMode} from '../modes/modebook';
import {ModesRepository} from '../modes/modesrepository';
import {Observable} from '../core/observable';
import {Messenger} from '../core/ports';
import {LastModeStore} from '../modes/lastmode';
import {PageTarget} from '../replace/pagetarget';
import {History} from './history';
import {SelectedText} from './selectedtext';
import {M} from '../core/strings';

export const MAX_TEXT_CHARS = 5000; // also enforced by the server (413 text_too_long)

export type Phase = 'generating' | 'done' | 'copy-only' | 'error';

export interface MiniState {
  phase: Phase; // done = the current variant is on the page; copy-only = it is only shown
  text: string; // the current variant (while streaming into the window: the partial result)
  inline?: true; // the result goes into the page (the compact window); absent: the window shows the result
  undo?: true; // done / copy-only: Undo can go back a variant
  redo?: true; // done / copy-only: Redo can go forward again
  message?: string; // error text / why the text could not be replaced
  hint?: string; // optional second line (e.g. "Sign in to increase your limits.")
  retryable?: boolean; // error: sending the same request again may work
  signIn?: boolean; // error: the user can lift the limit by signing in
}

/** What to rephrase and how. */
export interface RephraseParams {
  target: PageTarget; // the selection on the page (a NullTarget when it is not reachable)
  modeId: string;
  modeName: string; // shown on the window's mode button
  instruction: string;
}

/** POST /r/rephrase as a stream (api.ts `streamRephrase`, or a fake in tests). */
export type RephraseStream = (
  req: RephraseReq,
  token: string | undefined,
  signal: AbortSignal,
  onChunk: (text: string) => void,
) => Promise<unknown>;

export interface SessionDeps {
  modes: ModesRepository;
  messenger: Messenger;
  lastMode: LastModeStore; // remembers the mode for the toolbar button
  rephrase: RephraseStream;
  prefersDark: () => boolean; // the page's `prefers-color-scheme: dark`, for the 'system' theme
  now: () => number; // milliseconds, for throttling the drafts
}

/** One request to the server: `text` is the current variant (Shorter/Longer) or its source (Retry, Mode, Language). */
interface Job {
  text: string;
  source: string; // the source of the variant it makes
  adjust?: 'shorter' | 'longer';
  retry?: boolean;
}

/** User-facing text for a failed request. */
export function describeError(e: unknown, anonymous: boolean): Omit<MiniState, 'phase' | 'text'> {
  if (!(e instanceof ApiError)) return { message: M.network, retryable: true }; // e.g. the connection dropped mid-stream
  switch (e.code) {
    case 'network':
      return { message: M.network, retryable: true };
    case 'quota_exceeded':
      return { message: M.quota, hint: anonymous ? M.quotaHintAnon : undefined, signIn: anonymous };
    case 'text_too_long':
      return { message: M.tooLong };
    case 'auth_failed':
      return { message: M.authFailed };
    case 'empty_instruction':
    case 'instruction_too_long':
      return { message: M.badMode };
    case 'bad_request':
    case 'bad_lang':
    case 'bad_adjust':
    case 'unknown_provider':
    case 'empty_text':
      return { message: M.badRequest(e.message) };
    default: // internal, in-stream failures, anything unexpected
      return { message: M.unavailable, retryable: true };
  }
}

export class Session extends Observable<MiniState> {
  private selected: SelectedText; // the selection's padding, kept around every variant written to the page
  private history: History; // the original and every variant since, for Undo / Redo
  private mode: Mode;
  private whyNot: string | null; // why the result can't go into the page (the window shows it instead), or null
  private lastDraft = -Infinity; // deps.now() of the last draft written to the page
  private drafted = ''; // the (trimmed) text of that draft
  private chosenLang: string | null = null; // the output language of this window; the saved preference until the user picks one here
  private lastJob: Job | null = null;
  private isDark: boolean | null = null; // null until the prefs were read
  private abort = new AbortController();
  private closed = false;
  onClose: () => void = () => {};

  constructor(
    private params: RephraseParams,
    private deps: SessionDeps,
  ) {
    super({ phase: 'generating', text: '' });
    this.selected = new SelectedText(params.target.original);
    this.history = new History(this.selected.core);
    this.whyNot = params.target.blocked;
    this.mode = { id: params.modeId, name: params.modeName, instruction: params.instruction };
  }

  get modeId(): string {
    return this.mode.id;
  }

  /** Output language code of this window ('auto' until the preferences are read). */
  get lang(): string {
    return this.chosenLang ?? 'auto';
  }

  /** Full name of the current mode. */
  get modeName(): string {
    return this.mode.name;
  }

  /** Dark theme for the window; null until the prefs were read (the window is not shown before). */
  get dark(): boolean | null {
    return this.isDark;
  }

  /** Viewport rect to anchor the window to: the inserted result, else the selection. */
  anchorRect(): DOMRect | null {
    return this.params.target.rect();
  }

  /** A click with this `composedPath()` lands in the field / editor our result is in: the user edits it, the window stays. */
  holds(path: readonly EventTarget[]): boolean {
    return this.whyNot === null && this.params.target.holds(path);
  }

  protected override setState(state: MiniState): void {
    if (!this.closed) super.setState(state);
  }

  /** Stop and close: the stream is aborted (the server charges an estimate), the page gets its previous text back. */
  close(): void {
    if (this.closed) return;
    this.abort.abort();
    this.params.target.revert(); // drafts of an unfinished generation; a no-op otherwise
    this.closed = true;
    this.onClose();
  }

  // ── Actions of the window ────────────────────────────────────────────────────────────────────

  /** First generation. */
  run(): Promise<void> {
    this.rememberMode();
    return this.generate(this.fromSource());
  }

  /** Shorter / Longer: rephrase the current variant (what is on the page) with the same mode. */
  adjust(direction: 'shorter' | 'longer'): Promise<void> {
    this.sync();
    const { text, source } = this.history.current;
    return this.generate({ text, source, adjust: direction });
  }

  private rememberMode(): void {
    this.deps.lastMode.set(this.mode.id).catch(() => {}); // a failed write only costs the toolbar button its memory
  }

  /** Retry: another variant from the source (the original, or the user's edit) with the same mode. */
  retry(): Promise<void> {
    this.sync();
    return this.generate({ ...this.fromSource(), retry: true });
  }

  /** Mode ▾: rephrase the source with another mode. */
  switchMode(mode: Mode): Promise<void> {
    this.mode = mode;
    this.rememberMode();
    this.sync();
    return this.generate(this.fromSource());
  }

  /** Language ▾: rephrase the source in another output language; the choice is saved as the preference. */
  switchLanguage(lang: string): Promise<void> {
    if (lang === this.lang) return Promise.resolve();
    this.chosenLang = lang;
    // Fire and forget: bg stores it and the side panel follows through chrome.storage.
    this.deps.messenger.send({ type: MT.SET_PREFS, msg: { lang } }).catch(() => {});
    this.sync();
    return this.generate(this.fromSource());
  }

  /** A request for the current variant's source. */
  private fromSource(): Job {
    const { source } = this.history.current;
    return { text: source, source };
  }

  /** The user's current modes (for the window's Mode ▾ menu), read fresh from storage. */
  async loadModes(): Promise<ResolvedMode[]> {
    return (await this.deps.modes.load()).list();
  }

  /** Error state → send the same request again. */
  again(): Promise<void> {
    return this.lastJob ? this.generate(this.lastJob) : Promise.resolve();
  }

  /** Back to the previous variant (down to the original on the page, to the first result in the window). */
  undo(): void {
    this.browse(-1);
  }

  /** Forward again to the variant Undo left. */
  redo(): void {
    this.browse(1);
  }

  private browse(delta: -1 | 1): void {
    this.sync(); // an edit becomes the newest variant: Undo goes back from it, Redo has nothing left
    const next = this.history.next(delta, this.floor);
    if (next) {
      const written = this.whyNot === null ? this.params.target.replace(this.selected.wrap(next.text)) : null;
      if (written && !written.ok) this.fallBack(written.reason);
      else this.history.step(delta);
    }
    this.showVariant();
  }

  /** The lowest variant Undo reaches: the original on the page; in the window, where it is not a result, the first one. */
  private get floor(): number {
    return this.whyNot === null ? 0 : 1;
  }

  /**
   * Take over what the user typed into our region since our last write (in place only): it becomes
   * the newest variant and its own source. A region that can't be found any more ends the in-place mode.
   */
  private sync(): void {
    if (this.whyNot !== null) return;
    const found = this.params.target.adopt();
    if (!found.ok) return this.fallBack(found.reason);
    const text = found.edited?.trim();
    if (text && text !== this.history.current.text) this.history.push({ text, source: text });
  }

  /** Error state (quota) → open the side panel, where the user can sign in. */
  openSidePanel(): void {
    this.deps.messenger.send({ type: MT.OPEN_PANEL }).catch(() => {});
  }

  // ── Generation ───────────────────────────────────────────────────────────────────────────────

  private async generate(job: Job): Promise<void> {
    this.lastJob = job;
    this.abort = new AbortController();
    const { signal } = this.abort;

    // The theme comes with the prefs: every state is published after they are read, so the very
    // first window already has its theme (and layout) — the window stays hidden until then.
    const prefs = await this.deps.messenger.send<UserPrefs>({ type: MT.GET_PREFS }).catch(() => null);
    if (this.closed) return;
    this.isDark = prefs ? this.darkFor(prefs.theme) : this.deps.prefersDark();
    if (!prefs) return this.show({ phase: 'error', text: '', message: M.unavailable, retryable: true });
    this.chosenLang ??= prefs.lang;

    if (new SelectedText(job.text).exceeds(MAX_TEXT_CHARS)) {
      return this.show({ phase: 'error', text: '', message: M.tooLong });
    }
    this.show({ phase: 'generating', text: '' });

    let streamed = '';
    this.lastDraft = -Infinity;
    this.drafted = '';
    try {
      await this.deps.rephrase(
        {
          text: job.text,
          instruction: this.mode.instruction,
          modeId: this.mode.id,
          lang: this.lang,
          prov: prefs.prov,
          adjust: job.adjust,
          retry: job.retry,
        },
        prefs.auth?.accessCode,
        signal,
        (chunk) => {
          streamed += chunk;
          if (this.whyNot === null) this.draft(streamed); // may end the in-place mode (a refused write)
          if (this.whyNot !== null) this.show({ phase: 'generating', text: streamed }); // the window shows the stream
        },
      );
    } catch (e) {
      if (signal.aborted) return;
      this.params.target.revert(); // the page does not keep a half-written result
      return this.show({ phase: 'error', text: streamed, ...describeError(e, !prefs.auth) });
    }
    if (this.closed) return;

    if (this.whyNot === null) {
      const placed = this.params.target.replace(this.selected.wrap(streamed));
      if (!placed.ok) this.fallBack(placed.reason);
    }
    this.history.push({ text: streamed.trim(), source: job.source });
    this.showVariant();
    // The quota changed: let the side panel refresh its usage bar (no receiver if it is closed).
    this.deps.messenger.send({ type: MT.REPHRASE_DONE }).catch(() => {});
  }

  /**
   * A partial result goes into the page: the first visible text at once, then at most every
   * `target.draftInterval` ms. Chunks that add only whitespace change nothing on the page (`wrap` trims),
   * so they neither write nor start the interval. A refused write ends the in-place mode.
   */
  private draft(streamed: string): void {
    const text = streamed.trim();
    if (text === this.drafted) return;
    const now = this.deps.now();
    if (now - this.lastDraft < this.params.target.draftInterval) return;
    this.lastDraft = now;
    this.drafted = text;
    const written = this.params.target.draft(this.selected.wrap(text));
    if (!written.ok) this.fallBack(written.reason);
  }

  /** The page refused a write (edited, read-only, an editor that won't take it): undo our drafts; from now on the window shows the results. */
  private fallBack(reason: string): void {
    this.params.target.revert();
    this.whyNot = reason;
  }

  /** The current variant: on the page (the compact row) or in the window, with what Undo / Redo can reach. */
  private showVariant(): void {
    this.show({
      ...(this.whyNot === null ? { phase: 'done' as const } : { phase: 'copy-only' as const, message: this.whyNot }),
      text: this.history.current.text,
      ...(this.history.next(-1, this.floor) && { undo: true as const }),
      ...(this.history.next(1, this.floor) && { redo: true as const }),
    });
  }

  /** Publish a state; `inline` is added from what the session knows about the page. */
  private show(state: Omit<MiniState, 'inline'>): void {
    this.setState({ ...state, ...(this.whyNot === null && { inline: true as const }) });
  }

  private darkFor(theme: Theme): boolean {
    return theme === 'dark' || (theme === 'system' && this.deps.prefersDark());
  }
}
