// Model of the side panel's modes editor: the list of modes in menu order and the open form (if
// any). Every edit goes through the ModesRepository (local storage, no sign-in needed) and tells
// bg to rebuild the context menu. Observable: the components only render `state` and call methods.
import {MT} from '../core/common';
import {ModeDraft} from './modedraft';
import {ModeBook, ResolvedMode} from './modebook';
import {ModesRepository} from './modesrepository';
import {Observable} from '../core/observable';
import {Messenger} from '../core/ports';
import {S} from '../core/strings';

export interface EditorState {
  modes: ResolvedMode[]; // menu order
  canAdd: boolean; // fewer than LIMITS.custom custom modes
  draft: ModeDraft | null; // the open form
  failure: string | null; // the last change could not be saved
}

const view = (book: ModeBook): Pick<EditorState, 'modes' | 'canAdd'> => ({ modes: book.list(), canAdd: book.canAdd() });

export class ModesEditor extends Observable<EditorState> {
  constructor(
    private repo: ModesRepository,
    private messenger: Messenger,
  ) {
    super({ ...view(repo.state), draft: null, failure: null });
    // The list follows the repository: our own saves and changes made elsewhere (another panel).
    repo.subscribe(() => this.setState({ ...this.state, ...view(this.repo.state) }));
  }

  /** Read the stored modes and keep following them. */
  async start(): Promise<void> {
    await this.repo.load();
    this.repo.watch();
  }

  // ── The form ─────────────────────────────────────────────────────────────────────────────────

  /** Open the form for a new custom mode (refused at the limit). */
  add(): void {
    if (this.state.canAdd) this.setState({ ...this.state, draft: ModeDraft.blank(), failure: null });
  }

  edit(id: string): void {
    const mode = this.state.modes.find((m) => m.id === id);
    if (mode) this.setState({ ...this.state, draft: ModeDraft.of(mode), failure: null });
  }

  setName(name: string): void {
    this.changeDraft((d) => d.withName(name));
  }

  setInstruction(instruction: string): void {
    this.changeDraft((d) => d.withInstruction(instruction));
  }

  cancel(): void {
    this.setState({ ...this.state, draft: null, failure: null });
  }

  /** Save the open form; the form stays open (with an error) when the change is refused. */
  async save(): Promise<void> {
    const draft = this.state.draft;
    if (!draft?.isValid) return;
    const text = draft.toText();
    const saved = await this.commit((book) => (draft.isNew ? book.add(text) : book.update(draft.id!, text)));
    if (saved) this.setState({ ...this.state, draft: null });
  }

  // ── The list ─────────────────────────────────────────────────────────────────────────────────

  /** Drop the override of a built-in mode (its position stays). */
  async reset(id: string): Promise<void> {
    if (await this.commit((book) => book.reset(id))) this.closeDraftOf(id);
  }

  /** Delete a custom mode. */
  async remove(id: string): Promise<void> {
    if (await this.commit((book) => book.remove(id))) this.closeDraftOf(id);
  }

  /** Move a mode up (negative) or down (positive) in the menu. */
  async move(id: string, delta: number): Promise<void> {
    await this.commit((book) => book.move(id, delta));
  }

  // ── Internals ────────────────────────────────────────────────────────────────────────────────

  private changeDraft(change: (draft: ModeDraft) => ModeDraft): void {
    if (this.state.draft) this.setState({ ...this.state, draft: change(this.state.draft) });
  }

  private closeDraftOf(id: string): void {
    if (this.state.draft?.id === id) this.setState({ ...this.state, draft: null });
  }

  /** Apply a change to the stored book and tell bg. False (and a message) if the change was refused. */
  private async commit(change: (book: ModeBook) => ModeBook): Promise<boolean> {
    try {
      await this.repo.update(change);
    } catch (e) {
      console.warn('[airephr] mode change refused:', e);
      this.setState({ ...this.state, failure: S.modeSaveFailed });
      return false;
    }
    this.setState({ ...this.state, failure: null });
    this.messenger.send({ type: MT.MODES_CHANGED }).catch(() => {}); // bg also follows storage; this is the explicit nudge
    return true;
  }
}
