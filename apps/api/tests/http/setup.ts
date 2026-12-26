/**
 * Vitest setup for the `http` project (runs inside workerd): `x-test-user-id` auth,
 * captured emails, empty DB per test.
 */
import { env } from 'cloudflare:workers';
import { applyD1Migrations } from 'cloudflare:test';
import { afterAll, beforeAll, beforeEach, vi } from 'vitest';
import worker from '../../src/worker/index.js';
import { closeDb, initDb, registerWorker, resetDb } from './harness.js';

registerWorker(worker);

// Better Auth itself is covered by tests/worker; here sessions come from the
// x-test-user-id header.
vi.mock('../../src/worker/auth.js', async () => {
  const harness = await import('./mocks.js');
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
  const harness = await import('./mocks.js');
  return {
    ...original,
    sendEmail: async (_env: unknown, message: import('./mocks.js').SentEmail) => {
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
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
  await initDb();
});

beforeEach(async () => {
  await resetDb();
});

afterAll(() => {
  closeDb();
});
