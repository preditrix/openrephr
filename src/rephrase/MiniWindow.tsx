import {useLayoutEffect, useRef, useState} from 'preact/hooks';
import {LANGUAGE_OPTIONS, languageOption, shortLangLabel} from '../core/langs';
import {ResolvedMode} from '../modes/modebook';
import {M} from '../core/strings';
import {shortModeLabel} from './modelabel';
import {Session} from './session';
import {useObservable} from '../core/useObservable';

// Icons of the action buttons (24×24 grid, stroke only; drawn so every stroke has the same weight at any zoom).
const ICONS = {
  minus: 'M5 12h14',
  plus: 'M5 12h14M12 5v14',
  retry: 'M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8M21 3v5h-5M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16M8 16H3v5',
  undo: 'M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5 5.5 5.5 0 0 1-5.5 5.5H11',
  redo: 'M15 14l5-5-5-5M20 9H9.5a5.5 5.5 0 0 0-5.5 5.5 5.5 5.5 0 0 0 5.5 5.5H13',
  gear: 'M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2zM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  copy: 'M10 8h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H10a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2zM4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2',
  check: 'M20 6 9 17l-5-5',
} as const;

function Icon({ icon }: { icon: keyof typeof ICONS }) {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
      <path d={ICONS[icon]} />
    </svg>
  );
}

/** A square icon button: the label is its tooltip and accessible name (there is no visible text). */
function IconButton({ icon, label, onClick, disabled }: { icon: keyof typeof ICONS; label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" class="mw-btn mw-btn-icon" aria-label={label} title={label} onClick={onClick} disabled={disabled}>
      <Icon icon={icon} />
    </button>
  );
}

/** The extension's logo (images/logo.svg), inline: no extra request, and a page's CSP (`img-src`) cannot block it. */
function Logo() {
  return (
    <svg class="mw-logo" viewBox="0 0 128 128" aria-hidden="true">
      <rect width="128" height="128" rx="30" fill="#FCCC00" />
      <g fill="#D50000" stroke="#D50000" stroke-linejoin="round" stroke-linecap="round">
        <path d="M37.3 50.4 A30 30 0 0 1 90.7 50.4" fill="none" stroke-width="11" />
        <path d="M99.6 45.8 L94.8 58.4 L81.8 54.9 Z" stroke-width="5" />
      </g>
      <g fill="#D50000" stroke="#D50000" stroke-linejoin="round" stroke-linecap="round" transform="rotate(180 64 64)">
        <path d="M37.3 50.4 A30 30 0 0 1 90.7 50.4" fill="none" stroke-width="11" />
        <path d="M99.6 45.8 L94.8 58.4 L81.8 54.9 Z" stroke-width="5" />
      </g>
    </svg>
  );
}

const GAP = 8; // between the window and the text
const MARGIN = 8; // from the viewport edge

/**
 * Place the window in document coordinates (it scrolls with the page): above the anchor, below it
 * if there is no room above. Written straight to the element's style — a measurement, not state.
 */
function place(el: HTMLElement, anchor: DOMRect | null): void {
  const w = el.offsetWidth;
  const h = el.offsetHeight;
  const vw = document.documentElement.clientWidth;
  const vh = window.innerHeight;
  const a = anchor ?? new DOMRect(vw / 2 - w / 2, vh / 3, 0, 0);

  let top = a.top - h - GAP;
  if (top < MARGIN) top = a.bottom + GAP; // no room above → below
  top = Math.min(top, vh - h - MARGIN); // stays visible even for tall anchors
  const left = Math.min(Math.max(a.left, MARGIN), Math.max(MARGIN, vw - w - MARGIN));

  el.style.top = `${Math.round(top + window.scrollY)}px`;
  el.style.left = `${Math.round(left + window.scrollX)}px`;
}

export function MiniWindow({ session }: { session: Session }) {
  const [copiedText, setCopiedText] = useState<string | null>(null);
  const [menu, setMenu] = useState<'mode' | 'lang' | null>(null); // the open drop-down, one at a time
  const [modes, setModes] = useState<ResolvedMode[]>([]);
  const ref = useRef<HTMLDivElement>(null);

  const { phase, text, message, hint, retryable, signIn, undo, redo, inline } = useObservable(session);
  // Placed once, when the window first appears (it already has its final theme and layout then):
  // it never moves afterwards — not while the result streams, not when a menu opens.
  const placed = useRef(false);
  useLayoutEffect(() => {
    if (!ref.current || placed.current) return;
    place(ref.current, session.anchorRect());
    placed.current = true;
  });

  const copy = () => {
    navigator.clipboard.writeText(text).then(
      () => setCopiedText(text),
      () => {}, // clipboard unavailable (insecure frame): nothing sensible to do
    );
  };
  const copied = copiedText === text; // a new result is not "copied" yet

  // The mode list is read when the menu opens, so it is always the user's current one.
  const toggleModes = () => {
    if (menu !== 'mode') session.loadModes().then(setModes, () => {});
    setMenu(menu === 'mode' ? null : 'mode');
  };
  const chooseMode = (mode: ResolvedMode) => {
    setMenu(null);
    session.switchMode(mode);
  };
  const chooseLang = (lang: string) => {
    setMenu(null);
    session.switchLanguage(lang);
  };
  const act = (fn: () => void) => () => {
    setMenu(null);
    fn();
  };

  const hasResult = phase === 'done' || phase === 'copy-only';
  const dark = session.dark;
  if (dark === null) return null; // the prefs (theme) are not read yet: no light flash, no misplaced first frame

  return (
    <div
      ref={ref}
      class={`mw${dark ? ' dark' : ''}${inline ? ' inline' : ''}`}
      role="dialog"
      aria-label={M.name}
      data-phase={phase}
    >
      <div class="mw-head">
        <Logo />
        <span class="mw-title">
          {phase === 'generating' && <span class="mw-spinner" aria-hidden="true" />}
          {phase === 'generating' && M.generating}
          {phase === 'copy-only' && M.copyOnly}
          {phase === 'error' && message}
        </span>
        <div class="mw-head-actions">
          <button type="button" class="mw-x" onClick={() => session.openSidePanel()} aria-label={M.settings} title={M.settings}>
            <Icon icon="gear" />
          </button>
          <button type="button" class="mw-x" onClick={() => session.close()} aria-label={M.close} title={M.close}>
            ×
          </button>
        </div>
      </div>

      {phase === 'error' && hint && <p class="mw-note">{hint}</p>}
      {phase === 'copy-only' && message && (
        <p class="mw-note">
          {message}{' '}
          <button type="button" class="mw-btn mw-btn-icon mw-btn-inline" aria-label={copied ? M.copied : M.copyResult} title={copied ? M.copied : M.copy} onClick={act(copy)}>
            <Icon icon={copied ? 'check' : 'copy'} />
          </button>
        </p>
      )}
      {text && phase !== 'error' && !inline && (
        <div class="mw-text" data-testid="mw-text">
          {text}
        </div>
      )}

      <div class="mw-actions">
        {phase === 'generating' && (
          <button type="button" class="mw-btn" onClick={() => session.close()}>
            {M.stop}
          </button>
        )}
        {phase === 'error' && retryable && (
          <IconButton icon="retry" label={M.retry} onClick={act(() => session.again())} />
        )}
        {phase === 'error' && signIn && (
          <button
            type="button"
            class="mw-btn mw-btn-primary"
            onClick={() => session.openSidePanel()}
          >
            {M.signIn}
          </button>
        )}
        {hasResult && (
          <>
            <IconButton icon="minus" label={M.shorter} onClick={act(() => session.adjust('shorter'))} />
            <IconButton icon="plus" label={M.longer} onClick={act(() => session.adjust('longer'))} />
            <IconButton icon="retry" label={M.retry} onClick={act(() => session.retry())} />
            {!inline && <IconButton icon={copied ? 'check' : 'copy'} label={copied ? M.copied : M.copy} onClick={act(copy)} />}
            <button
              type="button"
              class="mw-btn mw-btn-mode"
              aria-haspopup="menu"
              aria-expanded={menu === 'mode'}
              aria-label={`${M.mode}: ${session.modeName}`}
              title={session.modeName}
              onClick={toggleModes}
            >
              <span class="mw-mode-label">{shortModeLabel(session.modeName)}</span>
              <span aria-hidden="true">▾</span>
            </button>
            <button
              type="button"
              class="mw-btn mw-btn-mode"
              aria-haspopup="menu"
              aria-expanded={menu === 'lang'}
              aria-label={`${M.language}: ${languageOption(session.lang).label}`}
              title={languageOption(session.lang).label}
              onClick={() => setMenu(menu === 'lang' ? null : 'lang')}
            >
              <span class="mw-mode-label">{shortLangLabel(session.lang)}</span>
              <span aria-hidden="true">▾</span>
            </button>
            <IconButton icon="undo" label={M.undo} disabled={!undo} onClick={act(() => session.undo())} />
            <IconButton icon="redo" label={M.redo} disabled={!redo} onClick={act(() => session.redo())} />
          </>
        )}
      </div>

      {hasResult && menu === 'lang' && (
        <div class="mw-menu" role="menu" aria-label={M.languages}>
          {LANGUAGE_OPTIONS.map((o) => (
            <button
              type="button"
              role="menuitemradio"
              aria-checked={o.value === session.lang}
              class="mw-menu-item"
              key={o.value}
              onClick={() => chooseLang(o.value)}
            >
              {o.label}
            </button>
          ))}
        </div>
      )}

      {hasResult && menu === 'mode' && (
        <div class="mw-menu" role="menu" aria-label={M.modes}>
          {modes.map((m) => (
            <button
              type="button"
              role="menuitemradio"
              aria-checked={m.id === session.modeId}
              class="mw-menu-item"
              key={m.id}
              onClick={() => chooseMode(m)}
            >
              {m.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
