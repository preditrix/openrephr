// Modes live only in the extension: 4 built-in modes + per-user overrides, order and
// custom modes. The server only receives a mode's style description. `ModeBook` is the whole
// aggregate (an immutable value: every change returns a new book); `ModesRepository` persists it.
// Imported by bg (menu), the side panel (editor) and the content script (mode list) —
// keep it free of heavy dependencies.
import {t} from '../core/strings';

export const MODES_KEY = 'modes';

/** UI limits. `instruction` is also enforced by the server. */
export const LIMITS = { instruction: 300, name: 40, custom: 10 } as const;

export interface Mode {
  id: string; // 'corporate' … or 'c<n>' for custom modes; also sent as the informational `modeId`
  name: string;
  instruction: string; // style description
}

export type ModeKind = 'default' | 'customized' | 'custom';

export interface ResolvedMode extends Mode {
  kind: ModeKind;
}

/** What the user can edit about a mode. */
export interface ModeText {
  name: string;
  instruction: string;
}

/** What is kept in chrome.storage.local under MODES_KEY. */
export interface ModesStore {
  order: string[]; // ids in menu order; unknown ids are dropped, missing ones are appended
  overrides: Record<string, ModeText>; // edited built-in modes
  custom: Record<string, ModeText>; // user-defined modes, ids 'c<n>'
}

// Texts are in the UI locale: _locales/<lang>/messages.json.
export const BUILTIN_MODES: readonly Mode[] = [
  { id: 'corporate', name: t('modeCorporateName'), instruction: t('modeCorporateInstruction') },
  { id: 'conversational', name: t('modeConversationalName'), instruction: t('modeConversationalInstruction') },
  { id: 'casual', name: t('modeCasualName'), instruction: t('modeCasualInstruction') },
  { id: 'slang', name: t('modeSlangName'), instruction: t('modeSlangInstruction') },
];

const CUSTOM_ID = /^c\d+$/;

/** Same idea as the server's normalization: any run of whitespace/control/invisible characters → one space. */
export const normalizeText = (s: string): string => s.replace(/[\p{C}\p{Z}\s]+/gu, ' ').trim();

const runes = (s: string): number => [...s].length;

export const isValidInstruction = (s: string): boolean => runes(s) >= 1 && runes(s) <= LIMITS.instruction;
export const isValidName = (s: string): boolean => runes(s) >= 1 && runes(s) <= LIMITS.name;

/** Why a change to the book was refused (the editor validates first, so these are programming errors). */
export class ModeBookError extends Error {
  constructor(
    readonly code: 'invalid' | 'limit' | 'unknown' | 'builtin',
    message: string,
  ) {
    super(message);
    this.name = 'ModeBookError';
  }
}

/** Normalized text, or null when it breaks the limits. */
function cleanText(raw: unknown): ModeText | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { name, instruction } = raw as Record<string, unknown>;
  if (typeof name !== 'string' || typeof instruction !== 'string') return null;
  const text = { name: normalizeText(name), instruction: normalizeText(instruction) };
  return isValidName(text.name) && isValidInstruction(text.instruction) ? text : null;
}

const builtin = (id: string): Mode | undefined => BUILTIN_MODES.find((m) => m.id === id);

export class ModeBook {
  private constructor(private readonly store: ModesStore) {}

  /** The 4 built-ins, untouched. */
  static empty(): ModeBook {
    return new ModeBook({ order: [], overrides: {}, custom: {} });
  }

  /**
   * Validate what was read from storage like the server would: invalid overrides fall back to the
   * built-in defaults, invalid custom modes are dropped, custom modes are clamped to LIMITS.custom.
   * Missing or corrupt storage → no overrides (the 4 built-ins).
   */
  static from(raw: unknown): ModeBook {
    const store: ModesStore = { order: [], overrides: {}, custom: {} };
    if (typeof raw === 'object' && raw !== null) {
      const { order, overrides, custom } = raw as Record<string, unknown>;

      if (Array.isArray(order)) store.order = order.filter((id): id is string => typeof id === 'string');

      if (typeof overrides === 'object' && overrides !== null) {
        for (const mode of BUILTIN_MODES) {
          const text = cleanText((overrides as Record<string, unknown>)[mode.id]);
          if (text) store.overrides[mode.id] = text;
        }
      }

      if (typeof custom === 'object' && custom !== null) {
        for (const [id, value] of Object.entries(custom as Record<string, unknown>)) {
          if (Object.keys(store.custom).length >= LIMITS.custom) break;
          const text = cleanText(value);
          if (CUSTOM_ID.test(id) && text) store.custom[id] = text;
        }
      }
    }
    return new ModeBook(store);
  }

  // ── Reading ──────────────────────────────────────────────────────────────────────────────────

  /** The effective list: built-ins (with overrides) + custom modes, sorted by `order`. */
  list(): ResolvedMode[] {
    const { overrides, custom, order } = this.store;
    const all: ResolvedMode[] = [
      ...BUILTIN_MODES.map((m): ResolvedMode => {
        const o = overrides[m.id];
        return o ? { id: m.id, ...o, kind: 'customized' } : { ...m, kind: 'default' };
      }),
      ...Object.entries(custom).map(([id, text]): ResolvedMode => ({ id, ...text, kind: 'custom' })),
    ];
    const byId = new Map(all.map((m) => [m.id, m]));
    const sorted: ResolvedMode[] = [];
    for (const id of order) {
      const m = byId.get(id);
      if (m) {
        sorted.push(m);
        byId.delete(id); // also drops duplicates in `order`
      }
    }
    return [...sorted, ...byId.values()]; // modes missing from `order` keep their natural position at the end
  }

  get(id: string): ResolvedMode | undefined {
    return this.list().find((m) => m.id === id);
  }

  get customCount(): number {
    return Object.keys(this.store.custom).length;
  }

  canAdd(): boolean {
    return this.customCount < LIMITS.custom;
  }

  /** The persisted shape (a copy: the book itself never changes). */
  toJSON(): ModesStore {
    return structuredClone(this.store);
  }

  // ── Changing: every method returns a new book ────────────────────────────────────────────────

  /** A new custom mode, put at the top of the menu. */
  add(text: ModeText): ModeBook {
    if (!this.canAdd()) throw new ModeBookError('limit', `at most ${LIMITS.custom} custom modes`);
    const clean = this.validText(text);
    const next = Math.max(0, ...Object.keys(this.store.custom).map((id) => Number(id.slice(1)))) + 1;
    return this.derive((s) => {
      s.custom[`c${next}`] = clean;
    });
  }

  /** Edit a mode: for a built-in one this is a local override (equal to the default → no override). */
  update(id: string, text: ModeText): ModeBook {
    const clean = this.validText(text);
    const def = builtin(id);
    if (!def && !(id in this.store.custom)) throw new ModeBookError('unknown', `no mode "${id}"`);
    return this.derive((s) => {
      if (!def) s.custom[id] = clean;
      else if (clean.name === def.name && clean.instruction === def.instruction) delete s.overrides[id];
      else s.overrides[id] = clean;
    });
  }

  /** Drop the override of a built-in mode; its position in the menu is kept. */
  reset(id: string): ModeBook {
    if (!builtin(id)) throw new ModeBookError('unknown', `"${id}" is not a built-in mode`);
    return this.derive((s) => {
      delete s.overrides[id];
    });
  }

  /** Delete a custom mode (built-ins can only be reset). */
  remove(id: string): ModeBook {
    if (builtin(id)) throw new ModeBookError('builtin', `"${id}" is a built-in mode`);
    if (!(id in this.store.custom)) throw new ModeBookError('unknown', `no mode "${id}"`);
    return this.derive((s) => {
      delete s.custom[id];
    });
  }

  /** Move a mode up (negative) or down (positive) in the menu; stops at the ends. */
  move(id: string, delta: number): ModeBook {
    const ids = this.list().map((m) => m.id);
    const from = ids.indexOf(id);
    if (from < 0) throw new ModeBookError('unknown', `no mode "${id}"`);
    const to = Math.min(ids.length - 1, Math.max(0, from + delta));
    ids.splice(to, 0, ...ids.splice(from, 1));
    return new ModeBook({ ...this.toJSON(), order: ids });
  }

  private validText(text: ModeText): ModeText {
    const clean = cleanText(text);
    if (!clean) throw new ModeBookError('invalid', `name 1–${LIMITS.name} and style description 1–${LIMITS.instruction} characters`);
    return clean;
  }

  /** Copy, apply `change`, and make `order` explicit: the current menu order without removed modes, new ones first. */
  private derive(change: (store: ModesStore) => void): ModeBook {
    const store = this.toJSON();
    const before = this.list().map((m) => m.id);
    change(store);
    const exists = (id: string) => !!builtin(id) || id in store.custom;
    const added = Object.keys(store.custom).filter((id) => !before.includes(id));
    store.order = [...added, ...before.filter(exists)];
    return new ModeBook(store);
  }
}
