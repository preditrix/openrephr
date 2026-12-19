import {useStore} from './store';
import {S} from '../core/strings';

export function UsageBar() {
  const pct = useStore((s) => s.usagePct);
  const signedIn = useStore((s) => s.prefs.auth !== undefined);

  // Derived values: computed inline, never synced through state.
  const width = pct === null ? 0 : Math.min(100, Math.max(0, pct));
  const full = width >= 100;

  return (
    <section class="card" aria-label={S.usage}>
      <div class="field-row">
        <span class="field-label">{S.usage}</span>
        <span class="usage-value" data-testid="usage-text">
          {pct === null ? '—' : S.usagePct(width)}
        </span>
      </div>
      <div
        class="progress"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={width}
        data-testid="usage-bar"
      >
        <div class={`progress-fill${full ? ' progress-fill--full' : ''}`} style={{ width: `${width}%` }} />
      </div>
      {pct === null && <p class="hint">{S.usageUnavailable}</p>}
      {pct !== null && !signedIn && <p class="hint">{S.usageHintAnon}</p>}
    </section>
  );
}
