import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
export default defineConfig({ plugins: [react()], test: { environment: 'jsdom', setupFiles: ['./src/test-setup.ts'], exclude:['e2e/**','node_modules/**'] }, server: { allowedHosts: ['moving-appreciation-basic-alpine.trycloudflare.com', 'element-informational-immediate-drug.trycloudflare.com', 'won-pieces-procurement-where.trycloudflare.com'], proxy: { '/api': process.env.VITE_DEV_API_TARGET || 'http://127.0.0.1:8000' } } });
