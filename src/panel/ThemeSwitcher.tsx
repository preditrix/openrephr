import {Theme} from '../core/common';
import {useStore} from './store';
import {S} from '../core/strings';

const THEMES: { value: Theme; label: string }[] = [
  { value: 'light', label: S.themeLight },
  { value: 'dark', label: S.themeDark },
  { value: 'system', label: S.themeSystem },
];

export function ThemeSwitcher() {
  const theme = useStore((s) => s.prefs.theme);
  const updatePrefs = useStore((s) => s.updatePrefs);

  return (
    <div class="field" role="radiogroup" aria-label={S.appearance}>
      <span class="field-label">{S.appearance}</span>
      <div class="segmented">
        {THEMES.map((t) => (
          <button
            key={t.value}
            type="button"
            role="radio"
            aria-checked={theme === t.value}
            class={`segmented-item${theme === t.value ? ' is-active' : ''}`}
            onClick={() => updatePrefs({ theme: t.value })}
            data-testid={`theme-${t.value}`}
          >
            {t.label}
          </button>
        ))}
      </div>
    </div>
  );
}
