import { defineConfig } from 'vitest/config';
export default defineConfig({
  base: './',
  worker: { format: 'es' },
  test: { globals: true, environment: 'node', include: ['tests/**/*.test.ts'], setupFiles: ['tests/setup.ts'] },
});
