// The text the user selected, with the whitespace around it. A triple-click selects a trailing
// newline: when the result replaces the selection that padding must survive, or paragraphs glue
// together. The window and the server only ever see the trimmed text.

export class SelectedText {
  readonly core: string; // trimmed: what is sent to the server and shown
  private lead: string;
  private trail: string;

  constructor(readonly raw: string) {
    this.core = raw.trim();
    this.lead = /^\s*/.exec(raw)![0];
    this.trail = /\s*$/.exec(raw)![0];
  }

  /** The result with the original padding — what goes on the page. */
  wrap(result: string): string {
    return this.lead + result.trim() + this.trail;
  }

  /** Longer than `max` characters (code points, like the server counts)? */
  exceeds(max: number): boolean {
    return [...this.raw].length > max;
  }
}
