// A place on the page that holds the selected text and can have it replaced — and replaced again.
// One object per rephrase session: it is captured from the selection, and every later write
// (the streamed drafts, the final result of Shorter/Longer/Retry/Mode, Undo) goes over what *we*
// put there last time.
//
// Template method: `replace` / `draft` = verify → write → remember. Subclasses (fields,
// contenteditable, "nothing reachable") only say how to verify and write. A write must verify
// itself and never leave the page half-replaced; a refused write returns the reason (strings.ts)
// and the session falls back to showing the result with Copy.
//
// A generation streams: `draft(partial)` … `draft(partial)` … then `replace(final)` commits.
// `revert()` puts the committed text (what the region held before the first draft) back — Stop,
// close, a failed stream. Between generations the user may edit the region by hand: `adopt()` takes
// the edit over, so later writes go over the user's text.

export interface Fail {
  ok: false;
  reason: string; // user-facing (strings.ts)
}

export type EditResult = { ok: true } | Fail;

/** `edited`: what the user made of the region since our last write, or null when it still holds that write. */
export type Adopted = { ok: true; edited: string | null } | Fail;

export const fail = (reason: string): Fail => ({ ok: false, reason });

/** Minimum time between two drafts written to the page; the final write always carries the whole text. */
export const DRAFT_INTERVAL_MS = 100;

export abstract class PageTarget {
  private text: string; // what the replaceable region holds now
  private written = false;
  private base: string | null = null; // the committed text while drafts of ours are on the page

  /** @param original the text that was selected */
  constructor(readonly original: string) {
    this.text = original;
  }

  /**
   * Put `text` in place of the selection (first call) or of the text we inserted earlier. Refuses
   * when the page no longer holds exactly that text — the user edited it meanwhile.
   */
  replace(text: string): EditResult {
    const next = this.fit(text);
    const reason = this.verify() ?? this.write(next);
    if (reason) return fail(reason);
    this.text = next;
    this.written = true;
    this.base = null;
    return { ok: true };
  }

  /** Write a partial result (a stream in progress) over the region; `revert()` undoes all drafts. */
  draft(text: string): EditResult {
    const next = this.fit(text);
    const reason = this.verify() ?? this.writeDraft(next);
    if (reason) return fail(reason);
    this.base ??= this.text;
    this.text = next;
    this.written = true;
    return { ok: true };
  }

  /**
   * Put the committed text back over the drafts (nothing is written without drafts). Refused like
   * any write — and so `ok: false` — when the region no longer holds our text (edited meanwhile).
   */
  revert(): EditResult {
    const reason = this.verify() ?? (this.base === null ? null : this.writeDraft(this.base));
    if (reason) return fail(reason);
    if (this.base !== null) this.text = this.base;
    this.base = null;
    return { ok: true };
  }

  /**
   * Take over the user's own edits of the region (between generations): the region is found again
   * around them and later writes go over the edited text. Refused when it can't be found, or is empty.
   */
  adopt(): Adopted {
    const found = this.locate(); // first: text typed right at the region's end leaves its old span intact
    const reason = this.verify();
    if (!reason || found === this.text) return { ok: true, edited: null }; // untouched, or only moved
    if (found === null || !found.trim()) return fail(reason);
    this.text = found;
    return { ok: true, edited: found };
  }

  /** Is a click with this `composedPath()` inside the region's field or editor? */
  holds(_path: readonly EventTarget[]): boolean {
    return false;
  }

  /** Why this selection can never be replaced (nothing reachable), or null. A blocked target gets the full window with Copy. */
  get blocked(): string | null {
    return null;
  }

  /** Minimum time between two `draft` calls (ms), for the session's throttle. */
  get draftInterval(): number {
    return DRAFT_INTERVAL_MS;
  }

  /** Viewport rect of the region (the selection, later our insertion) to anchor the mini-window to. */
  abstract rect(): DOMRect | null;

  /** What the region holds now: the original selection, or the text of our last successful write. */
  protected get current(): string {
    return this.text;
  }

  /** The text the region held before the current drafts (= `current` when there are none). */
  protected get committed(): string {
    return this.base ?? this.text;
  }

  /** True after the first successful write: the region is our own insertion, not the user's selection. */
  protected get placed(): boolean {
    return this.written;
  }

  /** Adapt `text` to what the region can hold (a single-line field has no line breaks). */
  protected fit(text: string): string {
    return text;
  }

  /** Why the region can't be replaced right now (gone, read-only, edited…), or null when it still holds `current`. */
  protected abstract verify(): string | null;

  /** Re-point the region at what it holds after the user edited it, and return that text; null if it is lost. */
  protected locate(): string | null {
    return null;
  }

  /** Put `text` in the (verified) region and re-point the region at it. Returns a failure reason, or null. */
  protected abstract write(text: string): string | null;

  /** Like `write`, for a draft: by default the same; a field writes drafts silently (no `input` event, no undo step). */
  protected writeDraft(text: string): string | null {
    return this.write(text);
  }
}
