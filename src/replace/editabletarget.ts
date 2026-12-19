// contenteditable (Gmail, Notion, Slack, …): restore the region's Range into the selection and
// execCommand('insertText') (one undo step). Fallback: delete the range contents and insert a text
// node + an input event. After a write the region is a live Range (the browser keeps its
// boundaries valid while the page changes) that must be verified against the inserted text; if it
// can't be trusted the region is dropped and later replacements are refused. The user's own edits
// between generations are found again in a snapshot of the editor's text (`locate`).
import {M} from '../core/strings';
import {rangeRect, squash} from './dom';
import {PageTarget} from './pagetarget';
import {relocate} from './relocate';

/**
 * Drafts in an editor are rarer than in a field: each one is a native undo step (Ctrl+Z walks back
 * through them), an `input` event for the editor and a jump of the focus back into it.
 */
export const EDITABLE_DRAFT_INTERVAL_MS = 1000;

export class EditableTarget extends PageTarget {
  private region: Range | null;
  private seen: { text: string; start: number; end: number } | null = null; // the editor's text after our last write, and the region in it

  /** @param root the editing host; @param range the selection */
  constructor(
    private root: HTMLElement,
    range: Range,
  ) {
    super(range.toString());
    this.region = range;
  }

  override get draftInterval(): number {
    return EDITABLE_DRAFT_INTERVAL_MS;
  }

  rect(): DOMRect | null {
    const r = this.region && rangeRect(this.region);
    if (r && (r.width || r.height)) return r;
    return this.root.isConnected ? this.root.getBoundingClientRect() : null;
  }

  override holds(path: readonly EventTarget[]): boolean {
    return path.includes(this.root);
  }

  /**
   * Find the region in the editor's text again (`relocate`). Not the live Range alone: it does not grow
   * over text typed right at its end — the usual way to add to our result.
   */
  protected override locate(): string | null {
    if (!this.root.isConnected || !this.region || !this.seen) return null;
    const now = this.root.textContent ?? '';
    if (now === this.seen.text) return this.region.toString(); // not edited: the live Range is still right
    const [start, end] = relocate(this.seen.text, now, this.seen.start, this.seen.end);
    const from = this.position(start);
    const to = this.position(end);
    if (!from || !to) return null;
    this.region = document.createRange();
    this.region.setStart(...from);
    this.region.setEnd(...to);
    this.remember();
    return this.region.toString();
  }

  /** Snapshot the editor's text and where the region is in it, for `locate`. */
  private remember(): void {
    const offset = (node: Node, at: number) => {
      const r = document.createRange();
      r.setStart(this.root, 0);
      r.setEnd(node, at);
      return r.toString().length;
    };
    const r = this.region;
    this.seen = r && { text: this.root.textContent ?? '', start: offset(r.startContainer, r.startOffset), end: offset(r.endContainer, r.endOffset) };
  }

  /** The DOM position `offset` characters into the editor's text, or null if the text is shorter. */
  private position(offset: number): [Node, number] | null {
    const walker = document.createTreeWalker(this.root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const length = (node as Text).length;
      if (offset <= length) return [node, offset];
      offset -= length;
    }
    return null;
  }

  protected verify(): string | null {
    if (!this.root.isConnected) return M.fieldGone;
    if (!this.region) return M.cantTrack;
    const now = this.region.toString();
    // The first region is the user's selection (exact text); afterwards it is our insertion, whose
    // line breaks became block/<br> nodes, so compare without whitespace.
    const same = this.placed ? squash(now) === squash(this.current) : now === this.current;
    return same ? null : M.textChanged;
  }

  protected write(text: string): string | null {
    const { root } = this;
    const range = this.region!; // verify() passed
    const sel = window.getSelection();
    if (!sel) return M.noSelection;

    const present = () => squash(root.textContent ?? '').includes(squash(text));
    const before = range.toString();
    const start = range.cloneRange(); // live marker: stays at the start of the inserted text
    start.collapse(true);

    root.focus({ preventScroll: true });
    sel.removeAllRanges();
    sel.addRange(range);

    let ok = document.execCommand('insertText', false, text) && present();
    let tracked: Range | null = null;

    if (ok) {
      const caret = sel.rangeCount ? sel.getRangeAt(0) : null; // collapsed right after the inserted text
      if (caret && root.contains(caret.endContainer)) {
        tracked = document.createRange();
        tracked.setStart(start.startContainer, start.startOffset);
        tracked.setEnd(caret.endContainer, caret.endOffset);
      }
    } else if (range.toString() === before) {
      // execCommand refused and left the text untouched.
      range.deleteContents();
      const node = document.createTextNode(text);
      range.insertNode(node);
      root.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
      ok = present();
      tracked = document.createRange();
      tracked.selectNode(node);
    }
    if (!ok) return M.replaceFailed;

    // Trust the range only if it really spans the new text (execCommand may split nodes in odd ways).
    this.region = tracked && squash(tracked.toString()) === squash(text) ? tracked : null;
    this.remember();
    return null;
  }
}
