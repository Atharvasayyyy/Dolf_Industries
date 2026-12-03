import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
const shareHost = process.env.DOLF_SHARE_HOST;
const authProxy = process.env.VITE_DEV_AUTH_PROXY_TARGET;
if (authProxy && !['localhost', '127.0.0.1'].includes(new URL(authProxy).hostname)) throw new Error('Preview Auth proxy must target localhost');
export default defineConfig({
  plugins: [react()],
  test: { environment: 'jsdom', setupFiles: ['./src/test-setup.ts'], exclude: ['e2e/**', 'node_modules/**'] },
  server: {
    allowedHosts: ['moving-appreciation-basic-alpine.trycloudflare.com', 'element-informational-immediate-drug.trycloudflare.com', 'won-pieces-procurement-where.trycloudflare.com', ...(shareHost ? [shareHost] : [])],
    ...(shareHost ? {hmr: {host: shareHost, protocol: 'wss' as const, clientPort: 443}} : {}),
    proxy: {
      '/api': process.env.VITE_DEV_API_TARGET || 'http://127.0.0.1:8000',
      ...(authProxy ? {'/supabase': {target: authProxy, changeOrigin: true, rewrite: (path: string) => path.replace(/^\/supabase(?=\/|$)/, '')}} : {}),
    },
  },
});
