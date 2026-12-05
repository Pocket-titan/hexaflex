import { DEFAULT_RULESET, isRuleset, RULESETS, type Ruleset } from '@hexaflex/engine';

/** Per-browser identity, kept in localStorage. Everything degrades gracefully if storage is blocked. */

const read = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

const write = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Private mode or blocked storage: fall back to an in-memory value for this session.
  }
};

let sessionPlayerId: string | undefined;

/** A secret id that lets this browser reclaim its seat after a reload or reconnect. */
export function getPlayerId(): string {
  const stored = read('hexaflex:player_id');
  if (stored) return stored;
  sessionPlayerId ??= crypto.randomUUID();
  write('hexaflex:player_id', sessionPlayerId);
  return sessionPlayerId;
}

// ---------- your name: one remembered value, shared by the home page and every game ----------

const NAME_KEY = 'hexaflex:name';
const nameListeners = new Set<() => void>();
let sessionName: string | undefined; // fallback when storage is blocked

export const getName = (): string => read(NAME_KEY) ?? sessionName ?? '';

/** Saves your name (on every edit) and tells everything showing it, in this tab, to update. */
export function setName(name: string): void {
  sessionName = name;
  write(NAME_KEY, name);
  for (const listener of nameListeners) listener();
}

/** Calls back when your name changes, in this tab or another one; returns an unsubscribe function. */
export function onNameChange(callback: () => void): () => void {
  nameListeners.add(callback);
  const fromOtherTab = (e: StorageEvent) => e.key === NAME_KEY && callback();
  window.addEventListener('storage', fromOtherTab);
  return () => {
    nameListeners.delete(callback);
    window.removeEventListener('storage', fromOtherTab);
  };
}

export const getPreferredRuleset = (): Ruleset => {
  const value = read('hexaflex:ruleset');
  return isRuleset(value) ? value : DEFAULT_RULESET;
};
export const setPreferredRuleset = (ruleset: Ruleset) => write('hexaflex:ruleset', ruleset);

/** Preferred board size per ruleset, falling back to the ruleset's default (or a size it no longer offers). */
export const getPreferredSize = (ruleset: Ruleset): number => {
  const value = Number(read(`hexaflex:size:${ruleset}`));
  return RULESETS[ruleset].sizes.includes(value) ? value : RULESETS[ruleset].defaultSize;
};
export const setPreferredSize = (ruleset: Ruleset, size: number) => write(`hexaflex:size:${ruleset}`, String(size));
