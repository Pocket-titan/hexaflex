import { joinRoom } from 'trystero';
import { deobfuscate } from './obfuscate.ts';
import { createP2PTransport, type JoinRoomFn } from './p2p.ts';
import { withLingeringSessions } from './sessions.ts';
import type { TransportFactory } from './transport.ts';
import { createWebSocketTransport } from './websocket.ts';

/**
 * Build-time choice of transport:
 * - `p2p` (default): static site, no server. Games are hosted in the creator's browser.
 * - `server`: talk to the Bun game server (packages/server) over a WebSocket.
 */
export const TRANSPORT: 'p2p' | 'server' = import.meta.env.VITE_TRANSPORT === 'server' ? 'server' : 'p2p';

/**
 * Optional TURN relay for players whose networks block direct WebRTC. Configured with TURN_URLS /
 * TURN_USERNAME / TURN_CREDENTIAL in the root .env and injected at build time, obfuscated.
 */
type TurnServer = { urls: string[]; username?: string; credential?: string };
const turnConfig = __TURN_CONFIG__ ? deobfuscate<TurnServer[]>(__TURN_CONFIG__) : undefined;

export const createTransport: TransportFactory =
  TRANSPORT === 'server'
    ? createWebSocketTransport
    : withLingeringSessions(options =>
        createP2PTransport({ ...options, joinRoom: joinRoom as unknown as JoinRoomFn, turnConfig })
      );

export type { Status, Transport } from './transport.ts';
