import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  base: '/admin/',
  build: { assetsInlineLimit: 0, modulePreload: { polyfill: false } },
  // In development the API stays on its own port; the cookie works because the browser sees one address.
  server: { port: 5174, proxy: { '/v1': 'http://localhost:3000' } },
});
