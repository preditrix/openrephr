import {useEffect, useRef} from 'preact/hooks';
import {ModeDraft} from './modedraft';
import {ModesEditor} from './modeseditor';
import {S} from '../core/strings';

/** The open form of a mode: name, style description with a counter, Save / Cancel. */
export function ModeForm({ editor, draft }: { editor: ModesEditor; draft: ModeDraft }) {
  const nameRef = useRef<HTMLInputElement>(null);
  useEffect(() => nameRef.current?.focus(), []); // focus the field when the form opens

  const nameOver = draft.nameLength > draft.nameLimit;
  const instructionOver = draft.instructionLength > draft.instructionLimit;

  return (
    <form
      class="mode-form"
      onSubmit={(e) => {
        e.preventDefault();
        void editor.save();
      }}
    >
      <label class="field">
        <span class="field-row">
          <span class="field-label">{S.modeName}</span>
          <span class={`counter${nameOver ? ' is-over' : ''}`} data-testid="name-counter">
            {S.counter(draft.nameLength, draft.nameLimit)}
          </span>
        </span>
        <input
          ref={nameRef}
          class="input"
          type="text"
          value={draft.name}
          onInput={(e) => editor.setName(e.currentTarget.value)}
          aria-invalid={nameOver}
          data-testid="mode-name"
        />
      </label>

      <label class="field">
        <span class="field-row">
          <span class="field-label">{S.modeInstruction}</span>
          <span class={`counter${instructionOver ? ' is-over' : ''}`} data-testid="instruction-counter">
            {S.counter(draft.instructionLength, draft.instructionLimit)}
          </span>
        </span>
        <textarea
          class="input textarea"
          rows={5}
          value={draft.instruction}
          onInput={(e) => editor.setInstruction(e.currentTarget.value)}
          aria-invalid={instructionOver}
          data-testid="mode-instruction"
        />
      </label>
      <p class="hint">{S.modeInstructionHint}</p>

      <div class="mode-form-actions">
        <button type="submit" class="btn btn-primary" disabled={!draft.isValid} data-testid="mode-save">
          {S.save}
        </button>
        <button type="button" class="btn" onClick={() => editor.cancel()} data-testid="mode-cancel">
          {S.cancel}
        </button>
      </div>
    </form>
  );
}
