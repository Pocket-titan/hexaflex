import type { Status, Transport, TransportFactory, TransportHandlers } from './transport.ts';

/**
 * Keeps P2P transports alive across in-app navigation.
 *
 * Trystero can't reliably leave and rejoin the same room within one page (its relay subscriptions are
 * shared page-wide), and reconnecting is slow anyway. So when you leave a game page, its transport
 * keeps running in the background, with its UI handlers detached, for `lingerMs`. Coming back (Back,
 * or the link again) reattaches instantly. A host keeps refereeing meanwhile, so the opponent isn't
 * stranded. After `lingerMs` the transport really closes; returning to that game in the same page
 * then reloads the page, which gives Trystero a clean slate.
 */

type Session = {
  transport: Transport;
  handlers: TransportHandlers;
  status: Status;
  timer?: ReturnType<typeof setTimeout>;
};

const NOOP_HANDLERS: TransportHandlers = { onMessage: () => {}, onStatus: () => {} };

export function withLingeringSessions(
  create: TransportFactory,
  { lingerMs = 15 * 60 * 1000, reload = () => location.reload() }: { lingerMs?: number; reload?: () => void } = {}
): TransportFactory {
  const sessions = new Map<string, Session>();
  const closedInThisPage = new Set<string>();

  return options => {
    const { game_id } = options;
    let session = sessions.get(game_id);

    if (session) {
      // Reattach to the transport we kept alive, and tell the new UI where it stands.
      clearTimeout(session.timer);
      session.handlers = options.handlers;
      const s = session;
      queueMicrotask(() => s.handlers.onStatus(s.status));
    } else {
      if (closedInThisPage.has(game_id)) {
        reload();
        return { isHost: false, send: () => {}, close: () => {} };
      }
      const s: Session = { handlers: options.handlers, status: 'connecting', transport: undefined as never };
      s.transport = create({
        ...options,
        handlers: {
          onMessage: m => s.handlers.onMessage(m),
          onStatus: status => {
            s.status = status;
            s.handlers.onStatus(status);
          },
        },
      });
      sessions.set(game_id, s);
      session = s;
    }

    const s = session;
    return {
      get isHost() {
        return s.transport.isHost;
      },
      send: msg => s.transport.send(msg),
      close: () => {
        s.handlers = NOOP_HANDLERS;
        clearTimeout(s.timer);
        s.timer = setTimeout(() => {
          sessions.delete(game_id);
          closedInThisPage.add(game_id);
          s.transport.close();
        }, lingerMs);
      },
    };
  };
}
