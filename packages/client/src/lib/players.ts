import type { Player } from '@hexaflex/engine';

/**
 * Display name and CSS class per player. Colours themselves live in styles.css as --p1 / --p2,
 * so a palette change is CSS-only.
 */
export const PLAYERS: Record<Player, { name: string; cls: 'p1' | 'p2' }> = {
  player_1: { name: 'Purple', cls: 'p1' },
  player_2: { name: 'Cyan', cls: 'p2' },
};

export const playerName = (p: Player) => PLAYERS[p].name;
export const playerCls = (p: Player) => PLAYERS[p].cls;
