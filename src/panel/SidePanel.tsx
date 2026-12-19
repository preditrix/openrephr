import {useEffect} from 'preact/hooks';
import {ModesEditor} from '../modes/modeseditor';
import {useStore} from './store';
import {AccountCard} from './AccountCard';
import {LangSelect} from './LangSelect';
import {ModesList} from '../modes/ModesList';
import {ProviderSelect} from './ProviderSelect';
import {ThemeSwitcher} from './ThemeSwitcher';
import {UsageBar} from './UsageBar';

export function SidePanel({ editor }: { editor: ModesEditor }) {
  // All hooks before any conditional return.
  const theme = useStore((s) => s.prefs.theme);
  const loaded = useStore((s) => s.loaded);

  // The theme lives on <html>: the stylesheet switches its variables by this attribute
  // ('system' follows prefers-color-scheme in CSS).
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  if (!loaded) return null;

  return (
    <main class="panel">
      <AccountCard />
      <UsageBar />
      <section class="card">
        <LangSelect />
        <ProviderSelect />
        <ThemeSwitcher />
      </section>
      <ModesList editor={editor} />
    </main>
  );
}
