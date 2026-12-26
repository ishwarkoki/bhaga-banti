import { Hono } from 'hono';
import { Scalar } from '@scalar/hono-api-reference';
import { eq } from 'drizzle-orm';
import { users } from '@bhaga/db/sqlite';
import { createAuth } from './auth.js';
import { createDb, db, runWithDb } from './db.js';
import type { AppEnv } from './env.js';
import { AppError, notFound, onError } from './errors.js';
import { rateLimit, requireAuth } from './middleware.js';
import { expenseRoutes } from './routes/expenses.js';
import { groupRoutes } from './routes/groups.js';
import { buildOpenApi } from './openapi.js';
import { requestLogger } from './request-logger.js';
import { corsPolicy, securityHeaders } from './security.js';
import { groupInviteRoutes, inviteRoutes } from './routes/invites.js';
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
  c.set('auth', createAuth(c.env, database));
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
  .get('/api/me', requireAuth, async (c) => {
    // Reads through the request-scoped `db` proxy to prove services can keep
    // importing a module-level `db`.
    const [user] = await db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        emailVerified: users.emailVerified,
        image: users.image,
        phone: users.phone,
        preferredLanguage: users.preferredLanguage,
        timezone: users.timezone,
        upiId: users.upiId,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(eq(users.id, c.var.user.id))
      .limit(1);
    if (!user) {
      throw new AppError('User not found / ବ୍ୟବହାରକାରୀ ମିଳିଲେ ନାହିଁ', 404);
    }
    return c.json({ success: true as const, data: { user } });
  })
  // Domain sub-apps (chained so AppType carries their routes for `hc`).
  .route('/api/groups', groupRoutes)
  .route('/api/groups', groupInviteRoutes)
  .route('/api/groups', groupBalanceRoutes)
  .route('/api/balances', balanceRoutes)
  .route('/api/expenses', expenseRoutes)
  .route('/api/settlements', settlementRoutes)
  .route('/api/invites', inviteRoutes);

export type AppType = typeof routes;

export default routes;
