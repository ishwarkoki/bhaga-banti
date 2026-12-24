import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    clearMocks: true,
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          environment: 'node',
          include: ['tests/*.test.ts'],
        },
      },
      {
        // HTTP characterization tests: real routes/controllers/services against PGlite.
        // The same test files are meant to run against the Hono app later.
        extends: true,
        test: {
          name: 'http',
          environment: 'node',
          include: ['tests/http/**/*.test.ts'],
          setupFiles: ['tests/http/setup.ts'],
          // worker threads share the WASM compile cache; ~40% faster than forks for PGlite
          pool: 'threads',
          testTimeout: 30_000,
          hookTimeout: 30_000,
        },
      },
    ],
  },
});
