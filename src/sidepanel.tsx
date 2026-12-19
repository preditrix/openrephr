import {render} from 'preact';
import {ChromeMessenger, ChromeStorage} from './core/chrome-adapters';
import {defPrefs, getPrefs, MT, PrefsPatch, UserPrefs} from './core/common';
import {S} from './core/strings';
import {SidePanel} from './panel/SidePanel';
import {ModesEditor} from './modes/modeseditor';
import {ModesRepository} from './modes/modesrepository';
import {useStore} from './panel/store';

/** Prefs are owned by bg; the panel follows chrome.storage.onChanged (no SYNC_PREFS broadcast). */
function followStoragePrefs(): void {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    const patch: PrefsPatch = {};
    for (const key of Object.keys(defPrefs).concat('auth') as (keyof UserPrefs)[]) {
      if (key in changes) (patch as Record<string, unknown>)[key] = changes[key].newValue ?? null;
    }
    if (Object.keys(patch).length) useStore.getState().applyPrefs(patch);
  });
}

/** The content script reports a finished rephrase → the quota changed. */
function followRephraseDone(): void {
  chrome.runtime.onMessage.addListener((event: { type: string }) => {
    if (event.type === MT.REPHRASE_DONE) void useStore.getState().refreshUsage();
    return false;
  });
}

async function init(): Promise<void> {
  document.title = S.appName; // <title> in HTML can't be localized
  // Wiring: the modes editor over the real storage and messaging.
  const editor = new ModesEditor(new ModesRepository(new ChromeStorage()), new ChromeMessenger());
  render(<SidePanel editor={editor} />, document.getElementById('root')!);
  void editor.start();
  followStoragePrefs();
  followRephraseDone();

  useStore.getState().applyPrefs(await getPrefs());
  await useStore.getState().refreshUsage();
}

void init();
