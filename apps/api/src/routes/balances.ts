import { Hono } from 'hono';
import { groupIdParamSchema } from '@bhaga/shared/validators';
import type { AppEnv } from '../env.js';
import { requireAuth } from '../middleware.js';
import { BalanceService } from '../services/balance.service.js';
import { validate } from '../validation.js';

/** Mounted at `/api/balances`. Port of src/routes/balances.routes.ts + controller (user total). */
export const balanceRoutes = new Hono<AppEnv>()
  .use('*', requireAuth)
  .get('/', async (c) => c.json(await BalanceService.getUserTotalBalance(c.var.user.id)));

/**
 * Mounted at `/api/groups`: `/:groupId/balances` and `/:groupId/simplify`. Express mounted
 * these on `/api` with full paths; groups routes own the other `/api/groups/*` paths.
 */
export const groupBalanceRoutes = new Hono<AppEnv>()
  .get('/:groupId/balances', requireAuth, validate('param', groupIdParamSchema), async (c) =>
    c.json(await BalanceService.getGroupBalances(c.req.valid('param').groupId, c.var.user.id)),
  )
  .get('/:groupId/simplify', requireAuth, validate('param', groupIdParamSchema), async (c) =>
    c.json(await BalanceService.getSimplifiedDebts(c.req.valid('param').groupId, c.var.user.id)),
  );
