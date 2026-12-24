import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    // Worker tests run in workerd via vitest.worker.config.ts.
    exclude: ['tests/worker/**', 'node_modules/**'],
    clearMocks: true,
  },
});
