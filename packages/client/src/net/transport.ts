import type { ClientMessage, Ruleset, ServerMessage } from '@hexaflex/engine';

/**
 * - connecting: looking for the server or the game's host
 * - open: messages flow
 * - no_host: (P2P only) nobody is hosting this game right now; we keep listening in case they come back
 * - closed: gone for good (only after close())
 */
export type Status = 'connecting' | 'open' | 'no_host' | 'closed';

export type TransportHandlers = {
  onMessage: (msg: ServerMessage) => void;
  onStatus: (status: Status) => void;
};

/** One game session. Both implementations speak the protocol from @hexaflex/engine. */
export type Transport = {
  send: (msg: ClientMessage) => void;
  close: () => void;
  /** True if this browser is the referee for the game (P2P host). */
  readonly isHost: boolean;
};

export type TransportFactory = (options: {
  game_id: string;
  create?: { ruleset: Ruleset; size: number };
  handlers: TransportHandlers;
}) => Transport;
