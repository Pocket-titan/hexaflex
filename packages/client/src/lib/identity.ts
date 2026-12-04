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

export const getName = (): string => read('hexaflex:name') ?? '';
export const setName = (name: string) => write('hexaflex:name', name);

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
