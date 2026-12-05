import { useSyncExternalStore } from 'react';
import { getName, onNameChange } from './identity.ts';

/** Your remembered name, kept live across the home page, games and other tabs. */
export const useName = (): string => useSyncExternalStore(onNameChange, getName, getName);
