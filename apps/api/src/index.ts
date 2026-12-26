import { Hono } from 'hono';
import { Scalar } from '@scalar/hono-api-reference';
import { createAuth } from './auth.js';
import { createDb, runWithDb } from './db.js';
import type { AppEnv } from './env.js';
import { notFound, onError } from './errors.js';
import { rateLimit } from './middleware.js';
import { expenseRoutes } from './routes/expenses.js';
import { activityRoutes } from './routes/activity.js';
import { groupExportRoutes } from './routes/exports.js';
import { groupRoutes } from './routes/groups.js';
import { buildOpenApi } from './openapi.js';
import { requestLogger } from './request-logger.js';
import { corsPolicy, securityHeaders } from './security.js';
import { groupInviteRoutes, inviteRoutes } from './routes/invites.js';
import { userRoutes } from './routes/users.js';
import { settlementRoutes } from './routes/settlements.js';
import { balanceRoutes, groupBalanceRoutes } from './routes/balances.js';

const app = new Hono<AppEnv>();

app.use('*', requestLogger);
app.use('*', securityHeaders);
app.use('*', corsPolicy);

// Per request: Drizzle over the D1 binding (exposed as `db` via
// AsyncLocalStorage) and a Better Auth instance built from c.env.
app.use('*', async (c, next) => {
  const database = createDb(c.env.DB);
  const waitUntil = (promise: Promise<unknown>) => {
    try {
      c.executionCtx.waitUntil(promise);
    } catch {
      // No execution context (unit tests): the promise still runs.
    }
  };
  c.set('auth', createAuth(c.env, database, waitUntil));
  await runWithDb(database, next);
});

app.onError(onError);
app.notFound(notFound);

const routes = app
  .get('/health', (c) =>
    c.json({
      success: true as const,
      data: { status: 'ok', runtime: 'workerd', timestamp: new Date().toISOString() },
    }),
  )
  .get('/api-docs/openapi.json', (c) => c.json(buildOpenApi(app.routes)))
  .get('/api-docs', Scalar({ url: '/api-docs/openapi.json', pageTitle: 'Bhaga-Banti API' }))
  .use('/api/auth/*', rateLimit('RATE_LIMIT_AUTH'))
  .on(['GET', 'POST'], '/api/auth/*', (c) => c.var.auth.handler(c.req.raw))
  .use('/api/*', rateLimit('RATE_LIMIT_GENERAL'))
  .route('/api/me', userRoutes)
  // Domain sub-apps (chained so AppType carries their routes for `hc`).
  .route('/api/groups', groupRoutes)
  .route('/api/groups', groupInviteRoutes)
  .route('/api/groups', groupBalanceRoutes)
  .route('/api/groups', groupExportRoutes)
  .route('/api/balances', balanceRoutes)
  .route('/api/expenses', expenseRoutes)
  .route('/api/settlements', settlementRoutes)
  .route('/api/invites', inviteRoutes)
  .route('/api/activity', activityRoutes);

export type AppType = typeof routes;

export default routes;
