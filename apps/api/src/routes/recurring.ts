import { Hono } from 'hono';
import {
  createRecurringExpenseSchema,
  groupIdParamSchema,
  recurringParamSchema,
  updateRecurringExpenseSchema,
} from '@bhaga/shared/validators';
import type { AppEnv } from '../env.js';
import { requireAuth } from '../middleware.js';
import { RecurringExpenseService } from '../services/recurring.service.js';
import { validate } from '../validation.js';

/** /api/groups/:groupId/recurring: recurring expense templates (the scheduler lives in the service). */
export const groupRecurringRoutes = new Hono<AppEnv>()
  .use('*', requireAuth)
  .get('/:groupId/recurring', validate('param', groupIdParamSchema), async (c) => {
    return c.json(await RecurringExpenseService.list(c.req.valid('param').groupId, c.var.user.id));
  })
  .post(
    '/:groupId/recurring',
    validate('param', groupIdParamSchema),
    validate('json', createRecurringExpenseSchema),
    async (c) => {
      const result = await RecurringExpenseService.create(
        c.req.valid('param').groupId,
        c.var.user.id,
        c.req.valid('json'),
        { env: c.env, waitUntil: (p) => c.executionCtx.waitUntil(p) },
      );
      return c.json(result, 201);
    },
  )
  .put(
    '/:groupId/recurring/:id',
    validate('param', recurringParamSchema),
    validate('json', updateRecurringExpenseSchema),
    async (c) => {
      const { groupId, id } = c.req.valid('param');
      return c.json(
        await RecurringExpenseService.update(groupId, id, c.var.user.id, c.req.valid('json')),
      );
    },
  )
  .delete('/:groupId/recurring/:id', validate('param', recurringParamSchema), async (c) => {
    const { groupId, id } = c.req.valid('param');
    return c.json(await RecurringExpenseService.delete(groupId, id, c.var.user.id));
  })
  .post('/:groupId/recurring/:id/pause', validate('param', recurringParamSchema), async (c) => {
    const { groupId, id } = c.req.valid('param');
    return c.json(await RecurringExpenseService.setPaused(groupId, id, c.var.user.id, true));
  })
  .delete('/:groupId/recurring/:id/pause', validate('param', recurringParamSchema), async (c) => {
    const { groupId, id } = c.req.valid('param');
    return c.json(await RecurringExpenseService.setPaused(groupId, id, c.var.user.id, false));
  });
