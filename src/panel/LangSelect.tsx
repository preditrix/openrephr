import {LANGUAGE_OPTIONS} from '../core/langs';
import {useStore} from './store';
import {S} from '../core/strings';

export function LangSelect() {
  const lang = useStore((s) => s.prefs.lang);
  const updatePrefs = useStore((s) => s.updatePrefs);

  return (
    <label class="field">
      <span class="field-label">{S.language}</span>
      <select
        class="select"
        value={lang}
        onChange={(e) => updatePrefs({ lang: e.currentTarget.value })}
        data-testid="lang-select"
      >
        {LANGUAGE_OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}
