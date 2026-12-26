import path from 'node:path';
import { defineConfig } from 'vitest/config';
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';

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
        // HTTP tests against the Hono worker on D1 (inside workerd). Snapshots live in
        // tests/http/__snapshots__.
        extends: true,
        plugins: [workerd()],
        test: {
          name: 'http',
          include: ['tests/http/**/*.test.ts'],
          setupFiles: ['tests/http/setup.ts'],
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
