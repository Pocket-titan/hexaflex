import { existsSync } from 'node:fs';
import { join, normalize, resolve, sep } from 'node:path';
import { type ConnData, Games } from '@hexaflex/engine';

export function startServer({ port, staticDir }: { port: number; staticDir?: string }) {
  const games = new Games();
  const root = staticDir && existsSync(staticDir) ? resolve(staticDir) : undefined;
  const sweeper = setInterval(() => games.sweep(), 10 * 60 * 1000);

  const server = Bun.serve<ConnData>({
    port,
    async fetch(req, server) {
      const url = new URL(req.url);

      if (url.pathname === '/ws') {
        return server.upgrade(req, { data: {} }) ? undefined : new Response('Expected a WebSocket', { status: 400 });
      }
      if (url.pathname === '/health') return Response.json({ ok: true, games: games.size });
      if (!root) return new Response('Not found', { status: 404 });

      // Static client build, with SPA fallback so /some-game-id serves index.html.
      const path = normalize(join(root, decodeURIComponent(url.pathname)));
      if (path.startsWith(root + sep)) {
        const file = Bun.file(path);
        if (url.pathname !== '/' && (await file.exists())) return new Response(file);
      }
      return new Response(Bun.file(join(root, 'index.html')));
    },
    websocket: {
      maxPayloadLength: 16 * 1024,
      idleTimeout: 120,
      message: (ws, message) => games.handle(ws, String(message)),
      close: ws => games.disconnect(ws),
    },
  });

  return {
    server,
    games,
    stop: () => {
      clearInterval(sweeper);
      server.stop(true);
    },
  };
}

if (import.meta.main) {
  const port = Number(process.env.PORT ?? 3004);
  const staticDir = process.env.STATIC_DIR ?? resolve(import.meta.dir, '../../client/dist');
  const { server } = startServer({ port, staticDir });
  const serving = existsSync(staticDir) ? ` and serving ${staticDir}` : ' (no client build found; API only)';
  console.log(`🚀 Hexaflex server on http://localhost:${server.port}${serving}`);
}
