import path from 'node:path';
import { defineConfig } from 'vitest/config';
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { honoTestFiles } from './tests/http/ported.js';

/** Runs tests inside workerd with wrangler.jsonc bindings and a local D1 (migrations applied in setup). */
const workerd = () =>
  cloudflareTest(async () => ({
    wrangler: { configPath: './wrangler.jsonc' },
    miniflare: {
      bindings: {
        TEST_MIGRATIONS: await readD1Migrations(path.join(import.meta.dirname, 'migrations')),
        BETTER_AUTH_SECRET: 'test-secret-at-least-32-characters-long!!',
      },
    },
  }));

const httpTimeouts = { testTimeout: 30_000, hookTimeout: 30_000 };

export default defineConfig({
  test: {
    clearMocks: true,
    projects: [
      {
        extends: true,
        test: { name: 'unit', environment: 'node', include: ['tests/*.test.ts'] },
      },
      {
        // HTTP characterization tests: real Express routes/controllers/services against PGlite.
        // Owns the snapshots in tests/http/__snapshots__ (the parity contract).
        extends: true,
        test: {
          name: 'http-express',
          environment: 'node',
          include: ['tests/http/**/*.test.ts'],
          setupFiles: ['tests/http/setup.ts'],
          // worker threads share the WASM compile cache; ~40% faster than forks for PGlite
          pool: 'threads',
          ...httpTimeouts,
        },
      },
      {
        // The SAME test files against the Hono worker on D1, for domains listed in
        // tests/http/ported.ts (PORTED_DOMAINS).
        extends: true,
        plugins: [workerd()],
        test: {
          name: 'http-hono',
          include: honoTestFiles(),
          setupFiles: ['tests/http/setup.hono.ts'],
          ...httpTimeouts,
        },
      },
      {
        // Worker-only tests (Better Auth, D1, email sender) inside workerd.
        extends: true,
        plugins: [workerd()],
        test: {
          name: 'worker',
          include: ['tests/worker/**/*.test.ts'],
          setupFiles: ['tests/worker/setup.ts'],
          // Better Auth's scrypt password hashing is slow when the machine is busy.
          ...httpTimeouts,
        },
      },
    ],
  },
});
