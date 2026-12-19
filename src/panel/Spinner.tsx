import {S} from '../core/strings';

export function Spinner({ size = 14 }: { size?: number }) {
  return <span class="spinner" style={{ width: `${size}px`, height: `${size}px` }} role="progressbar" aria-label={S.loading} />;
}
