// The selection can't be replaced: canvas editors like Google Docs, closed shadow DOM, a protected
// frame — only Chrome's `selectionText` is known — or regular page text, which the extension never
// rewrites. Every replacement is refused with `reason`, so the session shows the results with Copy —
// no special cases in the caller. An optional `anchor` range (plain page text) only positions the window.
import {M} from '../core/strings';
import {rangeRect} from './dom';
import {PageTarget} from './pagetarget';

export class NullTarget extends PageTarget {
  constructor(
    original: string,
    private readonly anchor: Range | null = null,
    private readonly reason: string = M.noSelection,
  ) {
    super(original);
  }

  override get blocked(): string {
    return this.reason;
  }

  rect(): DOMRect | null {
    return this.anchor && this.anchor.commonAncestorContainer.isConnected ? rangeRect(this.anchor) : null;
  }

  protected verify(): string {
    return this.reason;
  }

  protected write(): string {
    return this.reason; // unreachable: verify() always refuses
  }
}
