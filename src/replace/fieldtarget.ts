// <input> / <textarea>: the final text goes in with execCommand('insertText'), which keeps the native
// undo stack (Ctrl+Z) and fires a real `input` event, so React/Vue controlled fields stay in sync.
// Fallback: setRangeText + a synthetic InputEvent. Streamed drafts are written silently with
// setRangeText (no event, no undo step); the final write first puts the committed text back, so one
// Ctrl+Z returns to the text before the whole generation. The region is [start, end) of the value,
// checked against `current`; after the user's edits it is found again by diffing the value with the
// one our last write left (`relocate`).
import {M} from '../core/strings';
import {PageTarget} from './pagetarget';
import {relocate} from './relocate';

export type FieldEl = HTMLInputElement | HTMLTextAreaElement;

export class FieldTarget extends PageTarget {
  private end: number;
  private seen: string; // the field's value after our last write (or at the selection)

  constructor(
    private el: FieldEl,
    private start: number,
    end: number,
  ) {
    super(el.value.slice(start, end));
    this.end = end;
    this.seen = el.value;
  }

  rect(): DOMRect | null {
    return this.el.isConnected ? this.el.getBoundingClientRect() : null;
  }

  override holds(path: readonly EventTarget[]): boolean {
    return path.includes(this.el);
  }

  protected override locate(): string | null {
    const { el } = this;
    if (!el.isConnected) return null;
    [this.start, this.end] = relocate(this.seen, el.value, this.start, this.end);
    this.seen = el.value;
    return el.value.slice(this.start, this.end);
  }

  /** A single-line <input> has no line breaks: they would be dropped or glued together. */
  protected override fit(text: string): string {
    return this.el instanceof HTMLInputElement ? text.replace(/\s*\n+\s*/g, ' ') : text;
  }

  protected verify(): string | null {
    const { el, start, end } = this;
    if (!el.isConnected) return M.fieldGone;
    if (el.readOnly || el.disabled) return M.readOnly;
    if (el.value.slice(start, end) !== this.current) return M.textChanged;
    return null;
  }

  protected override writeDraft(text: string): string | null {
    const { el, start, end } = this;
    el.setRangeText(text, start, end, 'end');
    this.end = start + text.length;
    this.seen = el.value;
    return null;
  }

  protected write(text: string): string | null {
    const draft = this.current;
    const drafted = draft !== this.committed;
    if (drafted) this.writeDraft(this.committed); // drafts were silent: the native undo step must start from the committed text
    const failure = this.insert(text);
    if (failure && drafted) this.writeDraft(draft); // keep the region consistent with what the target remembers
    return failure;
  }

  private insert(text: string): string | null {
    const { el, start, end } = this;
    const before = el.value.slice(start, end);
    const written = () => el.value.slice(start, start + text.length) === text;

    el.focus({ preventScroll: true });
    el.setSelectionRange(start, end);
    let ok = document.execCommand('insertText', false, text) && written();

    if (!ok && el.value.slice(start, end) === before) {
      // execCommand refused and left the field untouched: set the text directly.
      el.setRangeText(text, start, end, 'end');
      el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
      ok = written();
    }
    if (!ok) return M.replaceFailed;
    this.end = start + text.length;
    this.seen = el.value;
    return null;
  }
}
