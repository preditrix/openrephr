// Test double (unit tests only): a PageTarget over a plain string "page" — no DOM.
import {PageTarget} from '../replace/pagetarget';
import {relocate} from '../replace/relocate';
import {M} from '../core/strings';

export interface MemoryPage {
  text: string;
  readOnly?: boolean;
}

export class MemoryTarget extends PageTarget {
  private end: number;
  private seen: string; // the page after our last write

  constructor(
    readonly page: MemoryPage,
    private start: number,
    end: number,
  ) {
    super(page.text.slice(start, end));
    this.end = end;
    this.seen = page.text;
  }

  rect(): DOMRect | null {
    return null;
  }

  protected override locate(): string | null {
    [this.start, this.end] = relocate(this.seen, this.page.text, this.start, this.end);
    this.seen = this.page.text;
    return this.page.text.slice(this.start, this.end);
  }

  protected verify(): string | null {
    if (this.page.readOnly) return M.readOnly;
    return this.page.text.slice(this.start, this.end) === this.current ? null : M.textChanged;
  }

  protected write(text: string): string | null {
    const { page, start, end } = this;
    page.text = page.text.slice(0, start) + text + page.text.slice(end);
    this.end = start + text.length;
    this.seen = page.text;
    return null;
  }
}
