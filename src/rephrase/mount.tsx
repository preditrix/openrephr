// Lazily created Shadow DOM host for the mini-window. The page's CSS can't reach in, ours can't
// leak out. Nothing is added to the page until the user triggers a rephrase.
import {render} from 'preact';
import css from '../../content.css';
import {MiniWindow} from './MiniWindow';
import {Session} from './session';

const HOST_STYLE = 'all:initial;position:absolute;top:0;left:0;width:0;height:0;z-index:2147483647;';

let current: { session: Session; host: HTMLElement; shadow: ShadowRoot; cleanup: () => void } | null = null;

/** Close the current window (aborting its stream) and remove its host from the page. */
export function unmount(): void {
  if (!current) return;
  const { session, host, shadow, cleanup } = current;
  current = null;
  cleanup();
  render(null, shadow); // a closed shadow root is not reachable through host.shadowRoot
  host.remove();
  session.close();
}

export function mount(session: Session): void {
  unmount();

  const host = document.createElement('div');
  host.setAttribute('data-airephr-host', '');
  host.style.cssText = HOST_STYLE;
  // Closed in prod/dev builds; open in the e2e build so Playwright/MCP can reach the window.
  const shadow = host.attachShadow({ mode: process.env.APP_ENV === 'test' ? 'open' : 'closed' });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  shadow.adoptedStyleSheets = [sheet];
  document.documentElement.appendChild(host);

  // A click outside the window and outside the field/editor holding the result, or Esc, closes the window
  // (and stops a running stream); the user may edit the result by hand and then press a button.
  const onPointerDown = (e: PointerEvent) => {
    const path = e.composedPath();
    if (e.button === 0 && !path.includes(host) && !session.holds(path)) unmount();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') unmount();
  };
  document.addEventListener('pointerdown', onPointerDown, true);
  document.addEventListener('keydown', onKeyDown, true);

  let unsubscribe = () => {};
  if (process.env.APP_ENV !== 'PROD') {
    // Test hook: the state is visible to Playwright / DevTools MCP.
    const publish = () => {
      host.setAttribute('data-airephr-state', session.state.phase);
      console.log(`[airephr] state=${session.state.phase}`);
    };
    publish();
    unsubscribe = session.subscribe(publish);
  }

  current = {
    session,
    host,
    shadow,
    cleanup: () => {
      unsubscribe();
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
    },
  };
  session.onClose = () => {
    if (current?.session === session) unmount();
  };

  render(<MiniWindow session={session} />, shadow);
}
