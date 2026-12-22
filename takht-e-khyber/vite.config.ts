import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({ base: './', plugins: [react()],
  // while developing, forward the room requests to the local server (npm run build:all && npm start)
  server: { proxy: { '/api': { target: 'http://localhost:8080' } } }, test: { environment: 'node', include: ['src/**/*.test.{ts,tsx}', 'server/**/*.test.ts'] } });
