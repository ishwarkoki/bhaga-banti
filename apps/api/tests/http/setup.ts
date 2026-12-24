/**
 * Vitest setup for the `http-express` project. Runs before every test file, so each
 * file gets its own PGlite instance and these module mocks.
 */
import { afterAll, beforeAll, beforeEach, vi } from 'vitest';
import { closeDb, initDb, registerDriver, resetDb } from './harness.js';
import { expressDriver } from './driver.express.js';

registerDriver(expressDriver);

process.env.NODE_ENV = 'test';
process.env.FRONTEND_URL = 'http://frontend.test';
process.env.BETTER_AUTH_URL = 'http://api.test';
process.env.PORT = '3000';
process.env.EMAIL_USER = 'noreply@bhaga.test';

vi.mock('../../src/config/logger.js', () => ({
  logger: { error() {}, info() {}, warn() {}, debug() {}, log() {} },
  toLogError: (error: unknown) => ({
    message: error instanceof Error ? error.message : String(error),
  }),
}));

vi.mock('../../src/config/database.js', async () => {
  const harness = await import('./harness.js');
  return { db: await harness.initDb() };
});

vi.mock('../../src/config/auth.js', async () => {
  const harness = await import('./harness.js');
  return { auth: { api: { getSession: harness.getSessionMock } } };
});

vi.mock('better-auth/node', () => ({
  // Better Auth itself is out of scope; fall through to the 404 handler.
  toNodeHandler: () => (_req: unknown, _res: unknown, next: () => void) => next(),
}));

vi.mock('../../src/middleware/rate-limit.js', () => {
  const passthrough = (_req: unknown, _res: unknown, next: () => void) => next();
  return {
    generalRateLimiter: passthrough,
    authRateLimiter: passthrough,
    inviteRateLimiter: passthrough,
  };
});

vi.mock('../../src/config/email.js', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../src/config/email.js')>();
  const harness = await import('./harness.js');
  return {
    ...original,
    sendEmail: harness.sendEmailMock,
    verifyEmailConfig: async () => false,
  };
});

beforeAll(async () => {
  await initDb();
});

beforeEach(async () => {
  await resetDb();
});

afterAll(async () => {
  await closeDb();
});
