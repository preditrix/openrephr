import {LIMITS, ResolvedMode} from './modebook';
import {ModesEditor} from './modeseditor';
import {S} from '../core/strings';
import {ModeForm} from './ModeForm';
import {useObservable} from '../core/useObservable';

interface RowProps {
  editor: ModesEditor;
  mode: ResolvedMode;
  first: boolean;
  last: boolean;
}

/** One mode: name, badge, collapsed style description and its actions. */
function ModeRow({ editor, mode, first, last }: RowProps) {
  return (
    <>
      <div class="mode-head">
        <span class="mode-name" data-testid="mode-name-text">
          {mode.name}
        </span>
        <span class={`badge badge-${mode.kind}`} data-testid="mode-badge">
          {S.badge[mode.kind]}
        </span>
      </div>
      <p class="mode-text" title={mode.instruction} data-testid="mode-text">
        {mode.instruction}
      </p>
      <div class="mode-actions">
        <button type="button" class="icon-btn" aria-label={S.moveUp} title={S.moveUp} disabled={first} onClick={() => void editor.move(mode.id, -1)} data-testid="mode-up">
          ↑
        </button>
        <button type="button" class="icon-btn" aria-label={S.moveDown} title={S.moveDown} disabled={last} onClick={() => void editor.move(mode.id, 1)} data-testid="mode-down">
          ↓
        </button>
        <button type="button" class="btn btn-small" onClick={() => editor.edit(mode.id)} data-testid="mode-edit">
          {S.editMode}
        </button>
        {mode.kind === 'customized' && (
          <button type="button" class="btn btn-small" onClick={() => void editor.reset(mode.id)} data-testid="mode-reset">
            {S.resetMode}
          </button>
        )}
        {mode.kind === 'custom' && (
          <button type="button" class="btn btn-small btn-danger" onClick={() => void editor.remove(mode.id)} data-testid="mode-delete">
            {S.deleteMode}
          </button>
        )}
      </div>
    </>
  );
}

/** The panel's "Modes" section: "Add mode" (or the new-mode form) on top, then the list in menu order. */
export function ModesList({ editor }: { editor: ModesEditor }) {
  const { modes, canAdd, draft, failure } = useObservable(editor);

  return (
    <section class="card" aria-label={S.modes} data-testid="modes">
      <h2 class="section-title">{S.modes}</h2>
      <p class="hint">{S.modesHint}</p>

      {draft?.isNew ? (
        <div class="mode mode-new">
          <ModeForm editor={editor} draft={draft} />
        </div>
      ) : (
        <button type="button" class="btn" onClick={() => editor.add()} disabled={!canAdd} title={canAdd ? undefined : S.addModeLimit(LIMITS.custom)} data-testid="mode-add">
          {S.addMode}
        </button>
      )}
      {!canAdd && !draft?.isNew && <p class="hint">{S.addModeLimit(LIMITS.custom)}</p>}

      <ul class="modes" data-testid="modes-list">
        {modes.map((mode, i) => (
          <li class="mode" key={mode.id} data-testid="mode-item" data-mode-id={mode.id}>
            {draft?.id === mode.id ? (
              <ModeForm editor={editor} draft={draft} />
            ) : (
              <ModeRow editor={editor} mode={mode} first={i === 0} last={i === modes.length - 1} />
            )}
          </li>
        ))}
      </ul>

      {failure && (
        <p class="error" role="alert">
          {failure}
        </p>
      )}
    </section>
  );
}
