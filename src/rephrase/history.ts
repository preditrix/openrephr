// The variants of one rephrase session, for Undo / Redo: the original, every finished generation and
// every edit the user made by hand, in order. Lives as long as the window.

export interface Version {
  readonly text: string; // the variant (trimmed): what is on the page / shown, what Shorter/Longer send
  readonly source: string; // what Retry / Mode / Language rephrase: the original, or the user's edit it came from
}

export class History {
  private versions: Version[];
  private at = 0;

  /** v0 is the original: its own source. */
  constructor(original: string) {
    this.versions = [{ text: original, source: original }];
  }

  get current(): Version {
    return this.versions[this.at];
  }

  /** The version Undo (-1) / Redo (+1) would reach, or null at the ends; `floor` is the lowest one browsing may reach. */
  next(delta: -1 | 1, floor: number): Version | null {
    const i = this.at + delta;
    return i >= floor && i < this.versions.length ? this.versions[i] : null;
  }

  /** Move to `next(delta)` (once the page took it). */
  step(delta: -1 | 1): void {
    this.at += delta;
  }

  /** A new version on top of the current one: the undone versions above it are dropped. */
  push(version: Version): void {
    this.versions.splice(this.at + 1, Infinity, version);
    this.at++;
  }
}
