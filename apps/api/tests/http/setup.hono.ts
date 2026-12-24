/**
 * Vitest setup for the `http-hono` project (runs inside workerd). Same contract as
 * setup.ts for Express: `x-test-user-id` auth, captured emails, empty DB per test.
 */
import { env } from 'cloudflare:workers';
import { applyD1Migrations } from 'cloudflare:test';
import { afterAll, beforeAll, beforeEach, expect, vi } from 'vitest';
import { closeDb, initDb, registerDriver, resetDb } from './harness.js';
import { honoDriver } from './driver.hono.js';

registerDriver(honoDriver);

// Better Auth itself is covered by tests/worker; here sessions come from the
// x-test-user-id header, exactly like the Express target.
vi.mock('../../src/worker/auth.js', async () => {
  const harness = await import('./harness.js');
  return {
    createAuth: () => ({
      api: { getSession: harness.getSessionMock },
      handler: () => new Response(null, { status: 404 }),
    }),
  };
});

// Capture instead of calling Resend; keep sendEmail's never-throws contract.
vi.mock('../../src/worker/email.js', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../src/worker/email.js')>();
  const harness = await import('./harness.js');
  return {
    ...original,
    sendEmail: async (_env: unknown, message: import('./harness.js').SentEmail) => {
      try {
        await harness.sendEmailMock(message);
        return { delivered: true };
      } catch (err) {
        return { delivered: false, error: String(err) };
      }
    },
  };
});

beforeAll(async () => {
  // Snapshots are owned by the Express target (they are the parity contract). Updating
  // them from here would drop keys only Express asserts.
  const state = expect.getState().snapshotState as unknown as { _updateSnapshot?: string };
  if (state?._updateSnapshot === 'all') {
    throw new Error('Do not run `-u` on http-hono; update snapshots with --project http-express');
  }
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
  await initDb();
});

beforeEach(async () => {
  await resetDb();
});

afterAll(async () => {
  await closeDb();
});
