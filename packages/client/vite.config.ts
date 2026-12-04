import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';
import { obfuscate } from './src/net/obfuscate.ts';

const envDir = '../..';

export default defineConfig(({ mode }) => {
  // Read all of the repo-root .env (not just VITE_* vars) so build-time-only settings stay out of
  // import.meta.env, which Vite would inline into the bundle as plain text.
  const env = loadEnv(mode, envDir, '');
  const serverPort = env.PORT ?? '3004';

  // TURN relay settings (optional). Accept the old VITE_-prefixed names too.
  const turnUrls = env.TURN_URLS ?? env.VITE_TURN_URLS;
  const turnConfig = turnUrls
    ? [
        {
          urls: turnUrls
            .split(',')
            .map(u => u.trim())
            .filter(Boolean),
          username: env.TURN_USERNAME ?? env.VITE_TURN_USERNAME,
          credential: env.TURN_CREDENTIAL ?? env.VITE_TURN_CREDENTIAL,
        },
      ]
    : undefined;

  return {
    plugins: [react()],
    envDir,
    define: {
      // Obfuscated, never plain text; see src/net/obfuscate.ts for what this does and doesn't protect.
      __TURN_CONFIG__: JSON.stringify(turnConfig ? obfuscate(turnConfig) : ''),
    },
    server: {
      // In server mode, the client talks to the Bun game server through this proxy, so the socket
      // URL is the same (/ws on the page's own host) in dev and production.
      proxy: { '/ws': { target: `ws://localhost:${serverPort}`, ws: true } },
    },
  };
});
