import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
export default defineConfig({ plugins: [react()], test: { environment: 'jsdom', setupFiles: ['./src/test-setup.ts'] }, server: { allowedHosts: ['moving-appreciation-basic-alpine.trycloudflare.com', 'element-informational-immediate-drug.trycloudflare.com'], proxy: { '/api': 'http://127.0.0.1:8000' } } });
