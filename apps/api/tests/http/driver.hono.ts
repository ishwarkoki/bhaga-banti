/**
 * Hono target: the real worker (`src/worker/index.ts`) called through `app.fetch`
 * inside workerd, data in the project's local D1 with the checked-in migrations.
 * Registered by tests/http/setup.hono.ts.
 */
import { env } from 'cloudflare:workers';
import { createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { drizzle } from 'drizzle-orm/d1';
import * as sqliteSchema from '@bhaga/db/sqlite';
import app from '../../src/worker/index.js';
import type { Bindings } from '../../src/worker/env.js';
import { TABLES, honoClient, type Driver, type TestDb, type TestSchema } from './harness.js';

/**
 * Bindings for the app under test: no rate limiters (the suite sends far more than
 * 100 req/min) and a non-development ENVIRONMENT so error bodies carry no `stack`,
 * matching Express under NODE_ENV=test.
 */
const testEnv: Bindings = {
  ...env,
  ENVIRONMENT: 'test',
  BETTER_AUTH_URL: 'http://api.test',
  FRONTEND_URL: 'http://frontend.test',
  RATE_LIMIT_GENERAL: undefined,
  RATE_LIMIT_AUTH: undefined,
  RATE_LIMIT_INVITE: undefined,
};

export const honoDriver: Driver = {
  target: 'hono',
  schema: sqliteSchema as unknown as TestSchema,

  async init() {
    return drizzle(env.DB, { schema: sqliteSchema }) as unknown as TestDb;
  },

  async createClient() {
    return honoClient(async (request) => {
      const ctx = createExecutionContext();
      const response = await app.fetch(request, testEnv, ctx);
      // Drain c.executionCtx.waitUntil work (emails) so tests see it deterministically.
      await waitOnExecutionContext(ctx);
      return response;
    });
  },

  async truncate() {
    await env.DB.batch(TABLES.map((t) => env.DB.prepare(`DELETE FROM "${t}"`)));
  },

  async close() {},
};
