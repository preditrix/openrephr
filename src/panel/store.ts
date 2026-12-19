// Zustand store of the side panel (the content script keeps its own minimal state — separate JS realm).
import {create} from 'zustand';
import {fetchUsagePct} from '../api/api';
import {signIn} from '../api/auth';
import {defPrefs, PrefsPatch, setPrefs, UserPrefs} from '../core/common';

interface Store {
  prefs: UserPrefs;
  loaded: boolean; // prefs have been read from bg
  usagePct: number | null; // null = unknown (not loaded yet or the server is unreachable)
  authInProgress: boolean;
  authFailed: boolean;

  /** Take over prefs that changed elsewhere (chrome.storage.onChanged, initial load). */
  applyPrefs: (patch: PrefsPatch) => void;
  /** User changed a pref: update the UI at once and persist through bg. */
  updatePrefs: (patch: PrefsPatch) => void;
  refreshUsage: () => Promise<void>;
  signIn: () => Promise<void>;
  signOut: () => void;
}

const merge = (prefs: UserPrefs, patch: PrefsPatch): UserPrefs => {
  const next: UserPrefs = { ...prefs };
  for (const [k, v] of Object.entries(patch) as [keyof UserPrefs, unknown][]) {
    if (v === null || v === undefined) {
      if (k === 'auth') delete next.auth;
      else (next as unknown as Record<string, unknown>)[k] = defPrefs[k];
    } else {
      (next as unknown as Record<string, unknown>)[k] = v;
    }
  }
  return next;
};

export const useStore = create<Store>((set, get) => {
  /** Set prefs; the quota belongs to the session, so a changed token means a new usage value. */
  const setPrefsState = (patch: PrefsPatch) => {
    const { loaded, prefs } = get();
    const before = prefs.auth?.accessCode;
    set({ prefs: merge(prefs, patch), loaded: true });
    // The initial load is followed by an explicit refresh (also for anonymous users).
    if (loaded && get().prefs.auth?.accessCode !== before) void get().refreshUsage();
  };

  return {
    prefs: defPrefs,
    loaded: false,
    usagePct: null,
    authInProgress: false,
    authFailed: false,

    applyPrefs: setPrefsState,

    updatePrefs: (patch) => {
      setPrefsState(patch);
      void setPrefs(patch);
    },

    refreshUsage: async () => {
      const token = get().prefs.auth?.accessCode;
      try {
        const pct = await fetchUsagePct(token);
        if (get().prefs.auth?.accessCode === token) set({ usagePct: pct }); // drop a stale answer
      } catch (e) {
        console.warn('[airephr] usage request failed:', e);
        if (get().prefs.auth?.accessCode === token) set({ usagePct: null });
      }
    },

    signIn: async () => {
      set({ authInProgress: true, authFailed: false });
      try {
        const auth = await signIn();
        if (auth) get().updatePrefs({ auth });
        else set({ authFailed: false }); // the user closed the window: not an error
      } catch (e) {
        console.error('[airephr] sign-in failed:', e);
        set({ authFailed: true });
      } finally {
        set({ authInProgress: false });
      }
    },

    signOut: () => {
      set({ authFailed: false });
      get().updatePrefs({ auth: null });
    },
  };
});
