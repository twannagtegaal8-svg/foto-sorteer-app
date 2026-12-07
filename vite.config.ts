import { defineConfig } from 'vitest/config';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

/** Gives every build its own service-worker cache name, so old files are cleared after a new deploy. */
const stampServiceWorker = () => ({
  name: 'stamp-sw',
  closeBundle() {
    const file = 'dist/sw.js';
    if (existsSync(file)) writeFileSync(file, readFileSync(file, 'utf8').replace('__BUILD__', Date.now().toString(36)));
  },
});

export default defineConfig({
  base: './',
  worker: { format: 'es' },
  plugins: [stampServiceWorker()],
  test: { globals: true, environment: 'node', include: ['tests/**/*.test.ts'], setupFiles: ['tests/setup.ts'] },
});
