import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const serverPort = process.env.PORT ?? '3004';

export default defineConfig({
  plugins: [react()],
  server: {
    // In dev, the client talks to the Bun game server through this proxy, so the
    // socket URL is the same (/ws on the page's own host) in dev and production.
    proxy: { '/ws': { target: `ws://localhost:${serverPort}`, ws: true } },
  },
});
