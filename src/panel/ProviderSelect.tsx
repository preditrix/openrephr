import {useStore} from './store';
import {S} from '../core/strings';

export function ProviderSelect() {
  const prov = useStore((s) => s.prefs.prov);
  const updatePrefs = useStore((s) => s.updatePrefs);

  return (
    <label class="field">
      <span class="field-label">{S.provider}</span>
      <select
        class="select"
        value={prov}
        onChange={(e) => updatePrefs({ prov: e.currentTarget.value })}
        data-testid="prov-select"
      >
        {Object.entries(S.providers).map(([id, name]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}
